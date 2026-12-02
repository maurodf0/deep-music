package com.deep.music.modules

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import com.deep.music.auto.Bridge
import com.deep.music.node.NodeRuntime
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * Card animata: un video 9:16 (720×1280, 12 secondi) per le storie, con la
 * copertina che respira, il disco che esce e gira, l'onda sonora che balla e,
 * per i brani, il pezzo migliore della canzone come audio.
 *
 * I fotogrammi si disegnano con un Canvas direttamente sulla superficie
 * d'ingresso del codificatore H.264; l'audio AAC del motore (?aac=1) si copia
 * nel file così com'è, senza ricodificarlo.
 */
object DeepCardVideo {
    private const val W = 720
    private const val H = 1280
    private const val FPS = 30
    private const val SECONDS = 12
    private const val FRAME_US = 1_000_000L / FPS

    fun render(ctx: Context, p: JSONObject, progress: (Float) -> Unit): File {
        val dir = File(ctx.cacheDir, "share").apply { mkdirs() }
        dir.listFiles()?.filter { it.name.startsWith("deep-card-") && it.name.endsWith(".mp4") }?.forEach { it.delete() }
        val file = File(dir, "deep-card-${System.currentTimeMillis()}.mp4")
        val scene = Scene(ctx, p)

        // audio: il brano dal suo momento migliore (facoltativo)
        val audio = openAudio(p)

        val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, W, H).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, 6_000_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        }
        val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val surface = enc.createInputSurface()
        enc.start()
        val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        var videoTrack = -1
        var audioTrack = -1
        var started = false
        var written = 0
        val info = MediaCodec.BufferInfo()

        fun drain(end: Boolean) {
            var idle = 0
            while (true) {
                val idx = enc.dequeueOutputBuffer(info, if (end) 10_000L else 0L)
                when {
                    idx == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                        if (!end || ++idle > 300) return
                    }
                    idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        videoTrack = muxer.addTrack(enc.outputFormat)
                        audio?.let { audioTrack = runCatching { muxer.addTrack(it.format) }.getOrDefault(-1) }
                        muxer.start()
                        started = true
                    }
                    idx >= 0 -> {
                        val buf = enc.getOutputBuffer(idx)
                        if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
                        if (buf != null && info.size > 0 && started) {
                            // tempi regolari: i fotogrammi si disegnano più in fretta del tempo reale
                            info.presentationTimeUs = written * FRAME_US
                            written++
                            buf.position(info.offset)
                            buf.limit(info.offset + info.size)
                            muxer.writeSampleData(videoTrack, buf, info)
                        }
                        enc.releaseOutputBuffer(idx, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
                    }
                }
            }
        }

        try {
            val frames = SECONDS * FPS
            for (i in 0 until frames) {
                val c = surface.lockHardwareCanvas()
                try {
                    scene.draw(c, i / FPS.toFloat())
                } finally {
                    surface.unlockCanvasAndPost(c)
                }
                drain(false)
                if (i % 6 == 0) progress(i / frames.toFloat() * 0.92f)
            }
            enc.signalEndOfInputStream()
            drain(true)
            if (!started) throw IllegalStateException("codificatore video senza uscita")

            // audio dopo il video: il contenitore li allinea per tempo
            if (audio != null && audioTrack >= 0) {
                runCatching { copyAudio(audio.extractor, muxer, audioTrack, SECONDS * 1_000_000L) }
            }
            progress(1f)
        } finally {
            audio?.extractor?.release()
            runCatching { enc.stop() }
            enc.release()
            surface.release()
            runCatching { if (started) muxer.stop() }
            muxer.release()
        }
        return file
    }

    private class Audio(val extractor: MediaExtractor, val format: MediaFormat)

    private fun openAudio(p: JSONObject): Audio? {
        val id = p.optString("audioId").takeIf { it.isNotBlank() } ?: return null
        return runCatching {
            NodeRuntime.awaitReady(5_000)
            val ex = MediaExtractor()
            ex.setDataSource("${NodeRuntime.BASE}/api/stream/${Bridge.enc(id)}?aac=1", mapOf("x-deep-key" to NodeRuntime.ENGINE_KEY))
            var track = -1
            for (i in 0 until ex.trackCount) {
                val mime = ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/mp4a")) { track = i; break }
            }
            if (track < 0) { ex.release(); return null }
            ex.selectTrack(track)
            val start = (p.optDouble("audioStart", 0.0) * 1_000_000).toLong()
            if (start > 0) ex.seekTo(start, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
            Audio(ex, ex.getTrackFormat(track))
        }.getOrNull()
    }

    private fun copyAudio(ex: MediaExtractor, muxer: MediaMuxer, track: Int, maxUs: Long) {
        val buf = ByteBuffer.allocate(512 * 1024)
        val info = MediaCodec.BufferInfo()
        var first = -1L
        while (true) {
            val n = ex.readSampleData(buf, 0)
            if (n < 0) break
            val t = ex.sampleTime
            if (first < 0) first = t
            val rel = t - first
            if (rel > maxUs) break
            val flags = if (ex.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
            info.set(0, n, rel, flags)
            muxer.writeSampleData(track, buf, info)
            ex.advance()
        }
    }

    /* ---------------------------------------------------------------- scena */

    private class Scene(ctx: Context, p: JSONObject) {
        private val bg = color(p.optString("bg"), "#1a1d26")
        private val deep = color(p.optString("deep"), "#08090c")
        private val accent = color(p.optString("accent"), "#e8c547")
        private val display = runCatching { Typeface.createFromAsset(ctx.assets, "nodejs-project/deep-display-800.ttf") }.getOrDefault(Typeface.DEFAULT_BOLD)
        private val art: Bitmap? = p.optString("artwork").takeIf { it.isNotBlank() }?.let { load(it) }
        private val artSrc = art?.let { val s = min(it.width, it.height); Rect((it.width - s) / 2, (it.height - s) / 2, (it.width + s) / 2, (it.height + s) / 2) }
        private val round = p.optBoolean("round")
        private val pad = 64f

        private val anti = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
        private val backdrop = LinearGradient(0f, 0f, 0f, H.toFloat(), intArrayOf(bg, deep, Color.parseColor("#050608")), floatArrayOf(0f, 0.62f, 1f), Shader.TileMode.CLAMP)

        private val label = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = accent; textSize = 22f; typeface = Typeface.DEFAULT_BOLD; letterSpacing = 0.2f }
        private val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 58f; typeface = display }
        private val subPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xB3FFFFFF.toInt(); textSize = 30f }
        private val brand = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 32f; typeface = display }
        private val small = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99FFFFFF.toInt(); textSize = 22f; typeface = Typeface.DEFAULT_BOLD }
        private val labelText = p.optString("label").uppercase()
        private val title = layout(p.optString("title"), titlePaint, 2)
        private val sub = p.optString("subtitle").takeIf { it.isNotBlank() }?.let { layout(it, subPaint, 1) }
        private val withAudio = p.optString("audioId").isNotBlank()

        private fun layout(text: String, paint: TextPaint, lines: Int) =
            StaticLayout.Builder.obtain(text, 0, text.length, paint, (W - 2 * pad).toInt())
                .setMaxLines(lines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .setLineSpacing(0f, 0.95f)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .build()

        private fun ease(x: Float): Float { val k = x.coerceIn(0f, 1f); return 1f - (1f - k) * (1f - k) * (1f - k) }
        private fun alpha(c: Int, a: Float) = (c and 0x00ffffff) or ((a.coerceIn(0f, 1f) * 255).toInt() shl 24)

        fun draw(c: Canvas, t: Float) {
            // fondo e aloni che si muovono piano
            anti.shader = backdrop
            c.drawRect(0f, 0f, W.toFloat(), H.toFloat(), anti)
            for (k in 0 until 3) {
                val x = W * (0.5f + 0.38f * sin(t * 0.42f + k * 2.1f))
                val y = H * (0.3f + 0.22f * cos(t * 0.33f + k * 1.7f)) + k * 120f
                val r = 420f + 60f * sin(t * 0.7f + k)
                val tint = if (k == 1) bg else accent
                anti.shader = RadialGradient(x, y, r, alpha(tint, if (k == 1) 0.5f else 0.22f), alpha(tint, 0f), Shader.TileMode.CLAMP)
                c.drawCircle(x, y, r, anti)
            }
            anti.shader = null

            val intro = ease(t / 0.9f)
            val size = 440f
            val cx = W / 2f - 50f * ease((t - 0.6f) / 0.9f)
            val cy = 430f + sin(t * 1.3f) * 7f
            val scale = (0.84f + 0.16f * intro) * (1f + 0.018f * sin(t * 2.2f))
            val half = size / 2f * scale

            // disco che esce da dietro la copertina e gira
            val slide = ease((t - 0.6f) / 0.9f)
            if (slide > 0f && !round) {
                val dx = cx + 150f * slide
                val dr = half * 0.96f
                fill.shader = null
                fill.color = Color.parseColor("#0c0c0f")
                fill.alpha = (255 * intro).toInt()
                c.drawCircle(dx, cy, dr, fill)
                fill.style = Paint.Style.STROKE
                fill.strokeWidth = 1.5f
                for (g in 1..7) {
                    fill.color = alpha(Color.WHITE, 0.05f + 0.02f * (g % 2))
                    c.drawCircle(dx, cy, dr * (0.42f + g * 0.075f), fill)
                }
                fill.style = Paint.Style.FILL
                // riflesso che ruota
                val ang = t * 2.4f
                fill.shader = LinearGradient(dx + cos(ang) * dr, cy + sin(ang) * dr, dx - cos(ang) * dr, cy - sin(ang) * dr,
                    intArrayOf(alpha(Color.WHITE, 0.12f), alpha(Color.WHITE, 0f), alpha(Color.WHITE, 0.08f)), null, Shader.TileMode.CLAMP)
                c.drawCircle(dx, cy, dr, fill)
                fill.shader = null
                // etichetta: la copertina in piccolo che gira
                if (art != null && artSrc != null) {
                    val lr = dr * 0.34f
                    c.save()
                    c.rotate(t * 80f, dx, cy)
                    c.clipPath(Path().apply { addCircle(dx, cy, lr, Path.Direction.CW) })
                    c.drawBitmap(art, artSrc, RectF(dx - lr, cy - lr, dx + lr, cy + lr), anti)
                    c.restore()
                }
                fill.color = Color.parseColor("#0c0c0f")
                c.drawCircle(dx, cy, 7f, fill)
            }

            // ombra morbida e copertina
            fill.shader = RadialGradient(cx, cy + half * 0.25f, half * 1.35f, alpha(Color.BLACK, 0.55f * intro), alpha(Color.BLACK, 0f), Shader.TileMode.CLAMP)
            c.drawCircle(cx, cy + half * 0.25f, half * 1.35f, fill)
            fill.shader = null
            val box = RectF(cx - half, cy - half, cx + half, cy + half)
            val clip = Path().apply { if (round) addOval(box, Path.Direction.CW) else addRoundRect(box, 28f, 28f, Path.Direction.CW) }
            c.save()
            c.clipPath(clip)
            if (art != null && artSrc != null) {
                anti.alpha = (255 * intro).toInt()
                c.drawBitmap(art, artSrc, box, anti)
                anti.alpha = 255
                // luce che scorre sulla copertina ogni 4 secondi
                val sweep = ((t % 4f) / 4f) * (box.width() * 3f) - box.width()
                fill.shader = LinearGradient(box.left + sweep, box.top, box.left + sweep + 180f, box.bottom,
                    intArrayOf(alpha(Color.WHITE, 0f), alpha(Color.WHITE, 0.16f), alpha(Color.WHITE, 0f)), null, Shader.TileMode.CLAMP)
                c.drawRect(box, fill)
                fill.shader = null
            } else {
                fill.color = bg
                c.drawRect(box, fill)
            }
            c.restore()

            // testi che salgono
            val tx = ease((t - 0.45f) / 0.8f)
            var y = 780f + (1f - tx) * 40f
            label.alpha = (255 * tx).toInt()
            c.drawText(labelText, pad, y, label)
            y += 18f
            titlePaint.alpha = (255 * tx).toInt()
            c.save(); c.translate(pad, y); title.draw(c); c.restore()
            y += title.height + 8f
            sub?.let {
                val ts = ease((t - 0.65f) / 0.8f)
                subPaint.alpha = (179 * ts).toInt()
                c.save(); c.translate(pad, y + (1f - ts) * 20f); it.draw(c); c.restore()
            }

            // onda sonora
            val bars = 32
            val bw = (W - 2 * pad) / bars
            val base = 1080f
            val wave = ease((t - 0.8f) / 0.8f)
            fill.color = accent
            for (i in 0 until bars) {
                val e = abs(sin(t * 3.4f + i * 0.52f) * sin(t * 1.9f + i * 0.23f)) * 0.8f + 0.12f + 0.08f * sin(t * 6f + i)
                val h = (8f + 70f * e) * wave
                val x = pad + i * bw + bw * 0.2f
                fill.alpha = (255 * (0.55f + 0.45f * e)).toInt()
                c.drawRoundRect(RectF(x, base - h, x + bw * 0.6f, base), bw * 0.3f, bw * 0.3f, fill)
            }
            fill.alpha = 255

            // avanzamento
            val prog = (t / SECONDS).coerceIn(0f, 1f)
            fill.color = alpha(Color.WHITE, 0.18f)
            c.drawRoundRect(RectF(pad, base + 26f, W - pad, base + 31f), 3f, 3f, fill)
            fill.color = Color.WHITE
            c.drawRoundRect(RectF(pad, base + 26f, pad + (W - 2 * pad) * prog, base + 31f), 3f, 3f, fill)
            c.drawCircle(pad + (W - 2 * pad) * prog, base + 28.5f, 8f, fill)

            // marchio
            fill.color = Color.parseColor("#00d8ff")
            c.drawCircle(pad + 9f, H - 92f, 9f, fill)
            c.drawText("Deep Music", pad + 30f, H - 81f, brand)
            if (withAudio) {
                small.textAlign = Paint.Align.RIGHT
                c.drawText("♪ IN ASCOLTO", W - pad, H - 84f, small)
            }
        }

        private fun load(url: String): Bitmap? = runCatching {
            Bridge.http.newCall(Request.Builder().url(url).build()).execute().use { res ->
                res.body?.bytes()?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
            }
        }.getOrNull()

        private fun color(hex: String, fallback: String): Int = runCatching { Color.parseColor(hex) }.getOrDefault(Color.parseColor(fallback))
    }
}
