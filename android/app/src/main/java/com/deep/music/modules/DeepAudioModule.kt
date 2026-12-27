package com.deep.music.modules

import android.content.Context
import com.deep.music.auto.PlayerHub
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.tasm.behavior.LynxContext
import org.json.JSONObject

/** Riproduzione nativa (Media3/ExoPlayer) — vedi docs/native-audio.md */
class DeepAudioModule(context: Context) : LynxModule(context) {
    init {
        PlayerHub.init((context as? LynxContext)?.context ?: context)
    }

    @LynxMethod
    fun load(url: String, meta: String, autoplay: Boolean) =
        PlayerHub.loadFromApp(url, runCatching { JSONObject(meta) }.getOrDefault(JSONObject()), autoplay)

    @LynxMethod fun setLiked(id: String, liked: Boolean) = com.deep.music.auto.Likes.setLiked(id, liked)
    @LynxMethod fun play() = PlayerHub.play()
    @LynxMethod fun pause() = PlayerHub.pause()
    @LynxMethod fun seek(seconds: Double) = PlayerHub.seek(seconds)
    @LynxMethod fun stop() = PlayerHub.stop()
    @LynxMethod fun setVolume(v: Double) = PlayerHub.setVolume(v.toFloat())
    @LynxMethod fun setGain(g: Double) = PlayerHub.setGain(g.toFloat())
    /** secondi di dissolvenza tra i brani (0 = disattivata) */
    @LynxMethod fun setCrossfade(sec: Double) { PlayerHub.crossfade = sec.toInt().coerceIn(0, 12) }
    /** flat | bass | vocal | treble | loud */
    @LynxMethod fun setEq(preset: String) = PlayerHub.setEq(preset)
    /** 10 bande in dB (JSON), con margine e limitatore */
    @LynxMethod fun setEqBands(gains: String) = PlayerHub.setEqBands(gains)
    @LynxMethod fun setSpatial(on: Boolean) = PlayerHub.setSpatial(on)
    /** livello della musica per il player animato (evento «deepLevel») */
    @LynxMethod fun setVisualizer(on: Boolean) { com.deep.music.auto.LevelMeter.setEnabled(on) }

    /** velocità (0,5–3) e salto dei silenzi, usati dai podcast */
    @LynxMethod fun setPlayback(rate: Double, skipSilence: Boolean) = PlayerHub.setPlayback(rate.toFloat(), skipSilence)
    /** timer di spegnimento: sfuma e mette in pausa */
    @LynxMethod fun fadeOutAndPause(sec: Double) = PlayerHub.fadeOutAndPause(sec)
    /** brano successivo già in fila, per passare senza pause; meta vuoto = nessuno */
    @LynxMethod fun setNext(url: String, meta: String) =
        PlayerHub.setNext(url, if (meta.isEmpty()) null else runCatching { JSONObject(meta) }.getOrNull())
    /** avvisa quando cambia l'uscita audio (evento «deepOutput»), subito e poi a ogni cambio */
    @LynxMethod fun watchOutput() = PlayerHub.watchOutput()
    /** brani che seguono quello in corso (JSON): servono se l'interfaccia viene chiusa */
    @LynxMethod fun setUpcoming(tracks: String, radio: Boolean) = PlayerHub.setUpcoming(tracks, radio)
}
