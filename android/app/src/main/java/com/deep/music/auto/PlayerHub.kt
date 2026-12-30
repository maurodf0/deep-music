package com.deep.music.auto

import android.content.Context
import android.media.AudioManager
import android.media.audiofx.DynamicsProcessing
import android.media.audiofx.Equalizer
import android.os.Build
import android.util.Log
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.TeeAudioProcessor
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.MediaSession
import com.deep.music.JsEvents
import com.deep.music.widget.DeepWidget
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Unico player del processo.
 *
 * - Modo APP: la coda la gestisce l'interfaccia (Vue). Il player contiene un solo
 *   brano; avanti/indietro da notifica, cuffie o auto diventano eventi "remote".
 * - Modo NATIVE: coda nativa (Android Auto o interfaccia chiusa).
 *
 * Dissolvenza: due ExoPlayer che si alternano (A sfuma in uscita mentre B entra).
 * Chromecast: il player attivo diventa il CastPlayer (vedi CastHub).
 */
@OptIn(UnstableApi::class)
object PlayerHub {
    enum class Mode { APP, NATIVE }

    @Volatile var mode = Mode.APP
        private set

    private lateinit var appContext: Context
    /** player locale attivo e quello di riserva per la dissolvenza */
    lateinit var exo: ExoPlayer
        private set
    private lateinit var standby: ExoPlayer
    /** player esposto alla sessione (locale o Cast) */
    lateinit var player: Player
        private set
    /** player che suona davvero ora (exo o cast) */
    var active: Player? = null
        private set

    var session: MediaSession? = null
    private val main = Handler(Looper.getMainLooper())
    val io = Executors.newFixedThreadPool(4)
    private var ready = false
    private var audioSession = 0
    private var eq: Equalizer? = null
    private var dyn: DynamicsProcessing? = null

    /** secondi di dissolvenza (0 = disattivata) */
    var crossfade = 0
    private var fadeRequested = false
    private var fading = false

    private var codecRetried = false
    private fun isCodecError(code: Int) = code == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED ||
        code == PlaybackException.ERROR_CODE_DECODING_FAILED ||
        code == PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED ||
        code == PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED

    /** rete caduta o YouTube che non risponde: il flusso passa dal motore locale e può interrompersi in movimento */
    private var netRetries = 0
    private fun isNetworkError(code: Int) = code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
        code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
        code == PlaybackException.ERROR_CODE_IO_UNSPECIFIED ||
        code == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ||
        code == PlaybackException.ERROR_CODE_TIMEOUT

    /**
     * Blocco silenzioso: il player resta in buffering con la musica «in play» e non arriva nessun errore
     * (connessione piantata a metà). Passati STALL_MS senza che il buffer avanzi si riparte dallo stesso punto,
     * fino a 3 volte. Pausa, cambio brano o rete lenta ma viva (il buffer cresce) non fanno scattare niente.
     */
    private val STALL_MS = 10_000L
    private var stallRetries = 0
    private var stallFrom = 0L
    /** fermata tecnica tra stop() e prepare(): l'interfaccia non deve vederla */
    private var restarting = false
    private val stallCheck = object : Runnable {
        var lastBuffered = -1L
        var lastItem: String? = null
        override fun run() {
            val p = active as? ExoPlayer ?: return
            if (p.playbackState != Player.STATE_BUFFERING || !p.playWhenReady || p.currentMediaItem == null) return
            val item = p.currentMediaItem?.mediaId
            val buffered = p.bufferedPosition
            if (item == lastItem && buffered > lastBuffered) {
                // sta arrivando qualcosa: rete lenta ma viva, si ricontrolla dopo
                lastBuffered = buffered
                main.postDelayed(this, STALL_MS)
                return
            }
            val pos = p.currentPosition
            // un blocco più avanti nel brano è un problema nuovo: i tentativi ripartono
            if (pos > stallFrom + 15_000) stallRetries = 0
            if (stallRetries >= 3) {
                // meglio dirlo che restare in caricamento per sempre
                Log.w("Deep", "buffering ancora fermo dopo 3 tentativi")
                emit(JSONObject().put("type", "state").put("state", "error").put("error", "STALL"))
                return
            }
            stallRetries++
            stallFrom = pos
            Log.w("Deep", "buffering fermo da ${STALL_MS / 1000}s a ${pos / 1000}s: nuovo tentativo $stallRetries/3")
            // in buffering un seekTo sullo stesso punto non fa nulla e prepare() vale solo da fermo:
            // stop() chiude la connessione piantata e tiene brano e posizione, prepare() ne apre una nuova
            restarting = true
            p.stop()
            restarting = false
            p.prepare()
        }
        fun arm(p: ExoPlayer) {
            main.removeCallbacks(this)
            lastItem = p.currentMediaItem?.mediaId
            lastBuffered = p.bufferedPosition
            main.postDelayed(this, STALL_MS)
        }
        fun disarm() { main.removeCallbacks(this) }
    }
    private fun watchStall(p: Player) {
        if (p is ExoPlayer && p === active && p.playbackState == Player.STATE_BUFFERING && p.playWhenReady) stallCheck.arm(p)
        else stallCheck.disarm()
    }

    private val listener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) { emitState(); DeepWidget.refresh(appContext) }
        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) { active?.let { watchStall(it) } }
        override fun onPlaybackStateChanged(state: Int) {
            if (restarting) return
            if (state == Player.STATE_READY) {
                codecRetried = false; netRetries = 0
                active?.let { if (it.currentPosition > stallFrom + 15_000) stallRetries = 0 }
            }
            active?.let { watchStall(it) }
            emitState()
            if (state == Player.STATE_ENDED && mode == Mode.APP && !JsEvents.isAlive) continueNatively()
        }
        override fun onPlayerError(error: PlaybackException) {
            // il decoder audio si è inceppato (succede con Android Auto, focus audio conteso):
            // un solo nuovo tentativo dallo stesso punto prima di mostrare l'errore
            val p = active
            if (p is ExoPlayer && !codecRetried && isCodecError(error.errorCode) && p.currentMediaItem != null) {
                codecRetried = true
                val pos = p.currentPosition
                val wasPlaying = p.playWhenReady
                p.seekTo(pos)
                p.prepare()
                p.playWhenReady = wasPlaying
                return
            }
            // errore di sorgente («Source error»): fino a 3 nuovi tentativi dallo stesso punto, con pause crescenti.
            // Non si ripete all'infinito: finiti i tentativi l'errore arriva all'interfaccia (e all'avviso se YouTube rifiuta)
            if (p is ExoPlayer && isNetworkError(error.errorCode) && p.currentMediaItem != null) {
                if (netRetries < 3) {
                    netRetries++
                    val n = netRetries
                    val id = p.currentMediaItem?.mediaId
                    val pos = p.currentPosition
                    val wasPlaying = p.playWhenReady
                    main.postDelayed({
                        if (active === p && p.currentMediaItem?.mediaId == id && p.playerError != null) {
                            Log.w("Deep", "nuovo tentativo $n/3 dopo ${error.errorCodeName}")
                            p.seekTo(pos)
                            p.prepare()
                            p.playWhenReady = wasPlaying
                        }
                    }, 1500L * n)
                    return
                }
                // in auto (coda nativa) meglio passare al brano dopo che restare fermi con l'errore a schermo
                if (mode == Mode.NATIVE && p.hasNextMediaItem()) {
                    Log.w("Deep", "brano saltato dopo ${error.errorCodeName}")
                    netRetries = 0
                    p.seekToNextMediaItem()
                    p.prepare()
                    p.playWhenReady = true
                    return
                }
            }
            Log.w("Deep", "errore di riproduzione ${error.errorCodeName}", error)
            emit(JSONObject().put("type", "state").put("state", "error").put("error", error.errorCodeName))
        }
        override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
            netRetries = 0; stallRetries = 0; stallFrom = 0
            if (mode == Mode.NATIVE && item != null) {
                // coda nativa: il guadagno del brano precedente non vale per questo
                if (gain != 1f) { gain = 1f; if (!fading && active === exo) exo.volume = userVolume }
                emitExternal(item)
            }
            if (mode == Mode.APP && item != null && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) advanced(item)
            DeepWidget.refresh(appContext)
            Likes.onTrackChanged()
        }
    }

    /* ------------------------------------------------ passaggi senza pause */
    /**
     * Il brano dopo è già nella fila del player: finito quello in corso parte
     * senza vuoti (dischi dal vivo, album mixati). La coda resta dell'interfaccia:
     * qui c'è al massimo un brano in più, e al passaggio la si avvisa.
     */
    private var nextGain = 1f

    fun setNext(url: String, meta: JSONObject?) = main.post {
        if (!ready || mode != Mode.APP || CastHub.isCasting || active !== exo) return@post
        val at = exo.currentMediaItemIndex + 1
        if (exo.mediaItemCount > at) exo.removeMediaItems(at, exo.mediaItemCount)
        // con la dissolvenza il brano dopo entra dall'altro player
        if (meta == null || crossfade > 0 || exo.mediaItemCount == 0 || exo.playbackState == Player.STATE_ENDED) return@post
        nextGain = meta.optDouble("gain", 1.0).toFloat().coerceIn(0.1f, 1f)
        exo.addMediaItem(itemFor(url, meta))
    }

    private fun advanced(item: MediaItem) {
        if (active === exo) {
            gain = nextGain
            if (!fading) exo.volume = userVolume * gain
            if (exo.currentMediaItemIndex > 0) exo.removeMediaItems(0, exo.currentMediaItemIndex)
        }
        fadeRequested = false
        val id = AutoTree.videoId(item.mediaId)
        if (JsEvents.isAlive) {
            emit(JSONObject().put("type", "advanced").put("id", id))
            return
        }
        // interfaccia chiusa: questo brano è già partito, la coda nativa continua dal seguente
        runCatching {
            val q = org.json.JSONArray(upcoming)
            if (q.length() > 0 && q.getJSONObject(0).optString("id") == id) {
                q.remove(0)
                upcoming = q.toString()
            }
        }
    }

    /* ------------------------------------------------------ uscita audio */
    private var outputs: android.media.AudioDeviceCallback? = null
    private var lastOutput = ""

    fun watchOutput() = main.post {
        if (!ready) return@post
        val am = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        lastOutput = ""
        if (outputs == null) {
            val cb = object : android.media.AudioDeviceCallback() {
                // appena collegate le cuffie il sistema ci mette un attimo a spostare l'audio
                override fun onAudioDevicesAdded(d: Array<out android.media.AudioDeviceInfo>?) { main.postDelayed({ emitOutput(am) }, 400) }
                override fun onAudioDevicesRemoved(d: Array<out android.media.AudioDeviceInfo>?) { main.postDelayed({ emitOutput(am) }, 400) }
            }
            am.registerAudioDeviceCallback(cb, main)
            outputs = cb
        }
        emitOutput(am)
    }

    private fun kindOf(type: Int): String = when (type) {
        android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, android.media.AudioDeviceInfo.TYPE_HEARING_AID,
        26 /* BLE_HEADSET */, 27 /* BLE_SPEAKER */, 30 /* BLE_BROADCAST */ -> "bluetooth"
        android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES, android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET,
        android.media.AudioDeviceInfo.TYPE_USB_HEADSET, android.media.AudioDeviceInfo.TYPE_USB_DEVICE,
        android.media.AudioDeviceInfo.TYPE_LINE_ANALOG, android.media.AudioDeviceInfo.TYPE_LINE_DIGITAL,
        android.media.AudioDeviceInfo.TYPE_AUX_LINE, android.media.AudioDeviceInfo.TYPE_DOCK -> "wired"
        android.media.AudioDeviceInfo.TYPE_BUS, 25 /* REMOTE_SUBMIX: Android Auto */ -> "car"
        else -> "speaker"
    }

    private fun emitOutput(am: AudioManager) {
        val found = runCatching {
            if (Build.VERSION.SDK_INT >= 33) {
                val a = android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC).build()
                am.getAudioDevicesForAttributes(a)
            } else am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).toList()
        }.getOrDefault(emptyList())
        // prima di Android 13 il sistema elenca tutto: vince ciò che è collegato
        val order = listOf("bluetooth", "wired", "car", "speaker")
        val d = found.minByOrNull { order.indexOf(kindOf(it.type)) }
        val kind = d?.let { kindOf(it.type) } ?: "speaker"
        val name = if (kind == "bluetooth") d?.productName?.toString().orEmpty() else ""
        if ("$kind|$name" == lastOutput) return
        lastOutput = "$kind|$name"
        JsEvents.send("deepOutput", JSONObject().put("kind", kind).put("name", name).toString())
    }

    private fun newExo(): ExoPlayer {
        val ds = OkHttpDataSource.Factory(Bridge.http)
        // uscita con un «rubinetto» che misura il livello (vedi LevelMeter)
        val renderers = object : DefaultRenderersFactory(appContext) {
            init { setEnableDecoderFallback(true) }
            override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): AudioSink =
                DefaultAudioSink.Builder(context)
                    .setEnableFloatOutput(enableFloatOutput)
                    .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                    .setAudioProcessors(arrayOf<AudioProcessor>(TeeAudioProcessor(LevelMeter)))
                    .build()
        }
        return ExoPlayer.Builder(appContext, renderers)
            .setMediaSourceFactory(DefaultMediaSourceFactory(appContext).setDataSourceFactory(ds))
            .setAudioAttributes(attributes(), false)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
            .also { it.audioSessionId = audioSession; it.playbackParameters = PlaybackParameters(speed); it.skipSilenceEnabled = skipSilence }
    }

    fun init(context: Context) {
        if (ready) return
        ready = true
        appContext = context.applicationContext
        audioSession = (appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager).generateAudioSessionId()
        exo = newExo()
        standby = newExo()
        // solo il player attivo gestisce il focus audio (telefonate, navigatore…)
        exo.setAudioAttributes(exo.audioAttributes, true)
        exo.addListener(listener)
        active = exo
        player = HubPlayer(exo)
        tick()
    }

    /** Cambia il player esposto alla sessione (dissolvenza o Cast). */
    fun swapTo(next: Player) {
        active?.removeListener(listener)
        next.addListener(listener)
        active = next
        player = HubPlayer(next)
        session?.player = player
        emitState()
        Likes.refresh()
    }

    private fun tick() {
        main.postDelayed({
            val p = active
            if (p != null && p.isPlaying) {
                val dur = p.duration
                emit(
                    JSONObject().put("type", "progress")
                        .put("position", p.currentPosition / 1000.0)
                        .put("duration", if (dur > 0) dur / 1000.0 else JSONObject.NULL)
                        .put("buffered", p.bufferedPosition / 1000.0),
                )
                // dissolvenza: a pochi secondi dalla fine chiede il brano successivo
                if (crossfade > 0 && p === exo && mode == Mode.APP && JsEvents.isAlive && !fadeRequested && !fading &&
                    dur > crossfade * 3000L && dur - p.currentPosition <= crossfade * 1000L
                ) {
                    fadeRequested = true
                    emit(JSONObject().put("type", "remote").put("command", "next").put("crossfade", true))
                }
            }
            tick()
        }, 500)
    }

    private fun emitState() {
        val p = active ?: return
        val s = when {
            p.playbackState == Player.STATE_BUFFERING && p.playWhenReady -> "loading"
            p.isPlaying -> "playing"
            p.playbackState == Player.STATE_ENDED -> "ended"
            p.playbackState == Player.STATE_IDLE -> "idle"
            else -> "paused"
        }
        // onPlaybackStateChanged e onIsPlayingChanged arrivano insieme a fine brano:
        // "ended" ripetuto farebbe avanzare la coda di due brani
        if (s == "ended" && lastState == "ended") return
        lastState = s
        emit(JSONObject().put("type", "state").put("state", s))
    }
    private var lastState = ""

    private fun emit(o: JSONObject) = JsEvents.send("deepAudio", o.toString())

    /** In modo nativo l'interfaccia viene informata del brano in corso. */
    private fun emitExternal(item: MediaItem) {
        val m = item.mediaMetadata
        emit(
            JSONObject().put("type", "external").put(
                "track",
                JSONObject().put("id", AutoTree.videoId(item.mediaId))
                    .put("title", m.title?.toString() ?: "")
                    .put("artist", m.artist?.toString() ?: "")
                    .put("artwork", m.extras?.getString("art") ?: ""),
            ),
        )
    }

    /** La coda arriva da un client esterno (Android Auto): avanti/indietro nativi. */
    fun markNative() { mode = Mode.NATIVE }

    fun post(block: () -> Unit) { main.post(block) }

    fun remote(command: String) =
        emit(JSONObject().put("type", "remote").put("command", command))

    /* ------------------------------------------------------- comandi da JS */

    fun itemFor(url: String, meta: JSONObject): MediaItem {
        val art = meta.optString("artwork")
        return MediaItem.Builder()
            .setMediaId("track:" + meta.optString("id"))
            .setUri(url)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(meta.optString("title"))
                    .setArtist(meta.optString("artist"))
                    .setAlbumTitle(meta.optString("album").ifEmpty { null })
                    .setArtworkUri(if (art.isNotEmpty()) Uri.parse(art) else null)
                    .setDurationMs(meta.optDouble("duration", 0.0).takeIf { it > 0 }?.let { (it * 1000).toLong() })
                    .setIsPlayable(true)
                    .setIsBrowsable(false)
                    .build(),
            )
            .build()
    }

    fun loadFromApp(url: String, meta: JSONObject, autoplay: Boolean) = main.post {
        mode = Mode.APP
        val item = itemFor(url, meta)
        if (CastHub.isCasting) {
            fadeRequested = false
            CastHub.load(item, meta, autoplay)
            return@post
        }
        if (fadeRequested && autoplay && exo.isPlaying) {
            fadeRequested = false
            crossfadeTo(item)
            return@post
        }
        fadeRequested = false
        exo.setMediaItem(item)
        exo.prepare()
        userVolume = 1f
        exo.volume = gain
        exo.playWhenReady = autoplay
    }

    /** A (exo) sfuma in uscita mentre B (standby) parte ed entra. */
    private fun crossfadeTo(item: MediaItem) {
        val out = exo
        val inn = standby
        fading = true
        inn.setMediaItem(item)
        inn.volume = 0f
        inn.prepare()
        inn.play()
        out.setAudioAttributes(out.audioAttributes, false)
        inn.setAudioAttributes(inn.audioAttributes, true)
        exo = inn
        standby = out
        swapTo(inn)
        val steps = maxOf(10, crossfade * 20)
        val stepMs = crossfade * 1000L / steps
        val outStart = out.volume
        for (i in 1..steps) {
            main.postDelayed({
                val f = i.toFloat() / steps
                // il guadagno del brano nuovo può arrivare durante la dissolvenza
                inn.volume = f * gain
                out.volume = (1f - f) * outStart
                if (i == steps) {
                    out.stop()
                    out.clearMediaItems()
                    out.volume = 1f
                    fading = false
                }
            }, i * stepMs)
        }
    }

    fun play() = main.post { val p = active ?: return@post; if (p.playbackState == Player.STATE_IDLE) p.prepare(); p.play() }
    fun pause() = main.post { active?.pause() }
    fun seek(sec: Double) = main.post { active?.seekTo((sec * 1000).toLong()) }
    fun stop() = main.post { active?.stop() }
    /** velocità di riproduzione e salto dei silenzi (podcast): valgono per entrambi i player della dissolvenza */
    private var speed = 1f
    private var skipSilence = false
    fun setPlayback(rate: Float, skip: Boolean) = main.post {
        speed = rate.coerceIn(0.5f, 3f)
        skipSilence = skip
        if (!ready) return@post
        for (p in listOf(exo, standby)) applyPlayback(p)
    }
    private fun applyPlayback(p: ExoPlayer) {
        p.playbackParameters = PlaybackParameters(speed)
        p.skipSilenceEnabled = skipSilence
    }

    /** volume chiesto dall'interfaccia (dissolvenze del riepilogo) */
    private var userVolume = 1f
    /** volume uniforme: attenuazione del brano in corso (1 = nessuna) */
    private var gain = 1f

    fun setVolume(v: Float) = main.post {
        userVolume = v.coerceIn(0f, 1f)
        if (active === exo) exo.volume = userVolume * gain else active?.volume = v
    }

    /** Volume uniforme: guadagno del brano in corso (0.1–1), solo sul player locale. */
    fun setGain(g: Float) = main.post {
        gain = g.coerceIn(0.1f, 1f)
        if (!fading && active === exo) exo.volume = userVolume * gain
    }

    /** Timer di spegnimento: abbassa il volume in `sec` secondi, poi mette in pausa. */
    fun fadeOutAndPause(sec: Double) = main.post {
        val p = active ?: return@post
        val steps = 30
        val start = p.volume
        for (i in 1..steps) {
            main.postDelayed({
                p.volume = start * (1f - i.toFloat() / steps)
                if (i == steps) {
                    p.pause()
                    p.volume = start
                }
            }, (sec * 1000 / steps * i).toLong())
        }
    }

    /* ----------------------------------------------------- equalizzatore */

    /** preset: flat | bass | vocal | treble | loud */
    fun setEq(preset: String) = main.post {
        try {
            dyn?.enabled = false
            if (preset == "flat") {
                eq?.enabled = false
                return@post
            }
            val e = eq ?: Equalizer(0, audioSession).also { eq = it }
            val (min, max) = e.bandLevelRange.let { it[0].toInt() to it[1].toInt() }
            for (b in 0 until e.numberOfBands) {
                val hz = e.getCenterFreq(b.toShort()) / 1000
                val db = when (preset) {
                    "bass" -> when { hz < 150 -> 6.0; hz < 400 -> 4.0; hz < 1000 -> 1.0; else -> 0.0 }
                    "vocal" -> when { hz < 250 -> -2.0; hz < 1000 -> 1.0; hz < 4000 -> 4.0; else -> 2.0 }
                    "treble" -> when { hz < 1000 -> 0.0; hz < 4000 -> 2.0; else -> 5.0 }
                    "loud" -> when { hz < 250 -> 5.0; hz < 2000 -> 0.0; hz < 6000 -> 2.0; else -> 4.0 }
                    else -> 0.0
                }
                e.setBandLevel(b.toShort(), (db * 100).toInt().coerceIn(min, max).toShort())
            }
            e.enabled = true
        } catch (_: Exception) {
            // alcuni dispositivi non espongono l'equalizzatore
        }
    }

    /* ------------------------------------------------------ audio spaziale */
    private var spatial = false

    private fun attributes(): AudioAttributes =
        AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            // spento: stereo com'è registrato; acceso: il sistema spazializza con le cuffie compatibili
            .setSpatializationBehavior(if (spatial) C.SPATIALIZATION_BEHAVIOR_AUTO else C.SPATIALIZATION_BEHAVIOR_NEVER)
            .build()

    fun setSpatial(on: Boolean) = main.post {
        if (on == spatial || !ready) { spatial = on; return@post }
        spatial = on
        // solo il player attivo gestisce il focus audio
        exo.setAudioAttributes(attributes(), true)
        standby.setAudioAttributes(attributes(), false)
    }

    /* ------------------------------------------- equalizzatore a 10 bande */
    private val EQ_HZ = floatArrayOf(31f, 62f, 125f, 250f, 500f, 1000f, 2000f, 4000f, 8000f, 16000f)

    /**
     * 10 bande (dB). Su Android 9+ DynamicsProcessing: equalizzatore prima,
     * guadagno d'ingresso negativo quanto la banda più alta (margine) e un
     * limitatore a -1 dB, così le bande alzate non distorcono. Tutto a zero:
     * effetto spento, il segnale passa intatto. Prima di Android 9 si usa
     * l'equalizzatore di sistema con le sue bande.
     */
    fun setEqBands(json: String) = main.post {
        val g = try {
            val a = org.json.JSONArray(json)
            FloatArray(EQ_HZ.size) { i -> a.optDouble(i, 0.0).toFloat().coerceIn(-12f, 12f) }
        } catch (_: Exception) { return@post }
        val flat = g.all { it == 0f }
        try {
            if (Build.VERSION.SDK_INT >= 28) {
                eq?.enabled = false
                if (flat) { dyn?.enabled = false; return@post }
                val d = dyn ?: DynamicsProcessing(
                    0, audioSession,
                    DynamicsProcessing.Config.Builder(
                        DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION, 2,
                        true, EQ_HZ.size, false, 0, false, 0, true,
                    ).build(),
                ).also { dyn = it }
                for (i in EQ_HZ.indices) {
                    // ogni banda copre fino a metà strada (geometrica) dalla successiva
                    val cut = if (i < EQ_HZ.size - 1) Math.sqrt((EQ_HZ[i] * EQ_HZ[i + 1]).toDouble()).toFloat() else 20000f
                    d.setPreEqBandAllChannelsTo(i, DynamicsProcessing.EqBand(true, cut, g[i]))
                }
                val headroom = g.fold(0f) { a, b -> maxOf(a, b) }
                d.setInputGainAllChannelsTo(-headroom)
                d.setLimiterAllChannelsTo(DynamicsProcessing.Limiter(true, true, 0, 1f, 60f, 10f, -1f, 0f))
                d.enabled = true
            } else {
                if (flat) { eq?.enabled = false; return@post }
                val e = eq ?: Equalizer(0, audioSession).also { eq = it }
                val (min, max) = e.bandLevelRange.let { it[0].toInt() to it[1].toInt() }
                // margine: si toglie a tutte le bande quanto alzata la più alta
                val headroom = g.fold(0f) { a, b -> maxOf(a, b) }
                for (b in 0 until e.numberOfBands) {
                    val hz = e.getCenterFreq(b.toShort()) / 1000f
                    // banda del sistema → la nostra più vicina (in ottave)
                    val i = EQ_HZ.indices.minByOrNull { Math.abs(Math.log((EQ_HZ[it] / hz).toDouble())) } ?: 0
                    e.setBandLevel(b.toShort(), (((g[i] - headroom / 2) * 100).toInt()).coerceIn(min, max).toShort())
                }
                e.enabled = true
            }
        } catch (_: Exception) {
            // alcuni dispositivi non espongono gli effetti audio
        }
    }

    /* --------------------------------------------------- coda nativa (Auto) */

    fun playNative(items: List<MediaItem>, start: Int) = main.post {
        mode = Mode.NATIVE
        val p = active ?: exo
        // sul Chromecast gli indirizzi del telefono (127.0.0.1) non valgono: si usa /cast/<token>/
        val list = if (CastHub.isCasting) items.map { CastHub.castable(it) } else items
        p.setMediaItems(list, start, 0)
        p.prepare()
        p.play()
        items.getOrNull(start)?.let { emitExternal(it) }
    }

    /* Brani che l'interfaccia ha in coda dopo quello in corso (con la ripetizione già applicata). */
    @Volatile private var upcoming: String = "[]"
    @Volatile private var upcomingRadio = false

    fun setUpcoming(tracks: String, radio: Boolean) {
        upcoming = tracks
        upcomingRadio = radio
    }

    /**
     * L'interfaccia non c'è più: si prosegue con la coda che aveva. Si aggiunge
     * la radio solo se la riproduzione era una radio; altrimenti a fine coda ci si ferma.
     */
    fun continueNatively() {
        val id = AutoTree.videoId(active?.currentMediaItem?.mediaId ?: return)
        val queued = runCatching { AutoTree.tracksToItems(org.json.JSONArray(upcoming), null) }.getOrDefault(emptyList())
        if (queued.isNotEmpty()) {
            upcoming = "[]"
            playNative(queued, 0)
            return
        }
        if (!upcomingRadio) return
        io.execute {
            try {
                val radio = AutoTree.tracksToItems(Bridge.radio(id), null).filter { AutoTree.videoId(it.mediaId) != id }
                if (radio.isNotEmpty()) playNative(radio, 0)
            } catch (_: Exception) {
            }
        }
    }

    /** Player esposto alla sessione: in modo APP avanti/indietro vanno all'interfaccia. */
    private class HubPlayer(p: Player) : ForwardingPlayer(p) {
        private val extra = listOf(
            Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
            Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
        )

        override fun getAvailableCommands(): Player.Commands =
            super.getAvailableCommands().buildUpon().addAll(*extra.toIntArray()).build()

        override fun isCommandAvailable(command: Int) = command in extra || super.isCommandAvailable(command)

        private fun appNext(): Boolean {
            if (mode != Mode.APP) return false
            if (JsEvents.isAlive) remote("next") else continueNatively()
            return true
        }

        private fun appPrev(): Boolean {
            if (mode != Mode.APP) return false
            if (JsEvents.isAlive && currentPosition < 4000) remote("previous") else seekTo(0)
            return true
        }

        override fun seekToNext() { if (!appNext()) super.seekToNext() }
        override fun seekToNextMediaItem() { if (!appNext()) super.seekToNextMediaItem() }
        override fun seekToPrevious() { if (!appPrev()) super.seekToPrevious() }
        override fun seekToPreviousMediaItem() { if (!appPrev()) super.seekToPreviousMediaItem() }
    }
}
