package com.deep.music.auto

import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.TeeAudioProcessor
import com.deep.music.JsEvents
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentLinkedDeque
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Livello della musica per il player che «respira» con il brano.
 *
 * Legge il PCM che ExoPlayer manda all'uscita (nessun permesso del microfono):
 * ogni 25 ms calcola l'energia totale e quella dei bassi (filtro passa-basso
 * a ~140 Hz). Il PCM arriva prima che si senta (buffer dell'uscita), quindi i
 * valori si mandano all'interfaccia con un ritardo pari alla latenza stimata.
 * Spento finché l'interfaccia non lo chiede: niente calcoli né eventi.
 */
@OptIn(UnstableApi::class)
object LevelMeter : TeeAudioProcessor.AudioBufferSink {
    /** quanto il PCM anticipa il suono (ns) */
    private const val LATENCY_NS = 280_000_000L
    private const val TICK_MS = 50L

    @Volatile private var enabled = false
    @Volatile private var rate = 44100
    @Volatile private var channels = 2
    @Volatile private var encoding = C.ENCODING_PCM_16BIT

    private var lp = 0f
    private var sumSq = 0.0
    private var sumBass = 0.0
    private var frames = 0

    /** [istante (ns), rms, rms dei bassi] */
    private val queue = ConcurrentLinkedDeque<DoubleArray>()

    private val main = Handler(Looper.getMainLooper())
    private var level = 0f
    private var bass = 0f
    private var sentL = -1f
    private var sentB = -1f

    fun setEnabled(on: Boolean) = main.post {
        if (on == enabled) return@post
        enabled = on
        queue.clear()
        if (on) main.postDelayed(ticker, TICK_MS)
        else {
            main.removeCallbacks(ticker)
            level = 0f; bass = 0f
            send()
        }
    }

    override fun flush(sampleRateHz: Int, channelCount: Int, encoding: Int) {
        rate = sampleRateHz
        channels = channelCount.coerceAtLeast(1)
        this.encoding = encoding
        sumSq = 0.0; sumBass = 0.0; frames = 0; lp = 0f
        queue.clear()
    }

    override fun handleBuffer(buffer: ByteBuffer) {
        if (!enabled) return
        val enc = encoding
        if (enc != C.ENCODING_PCM_16BIT && enc != C.ENCODING_PCM_FLOAT) return
        val b = buffer.duplicate().order(ByteOrder.nativeOrder())
        val ch = channels
        val bytes = if (enc == C.ENCODING_PCM_16BIT) 2 else 4
        val window = (rate / 40).coerceAtLeast(1)
        // passa-basso a un polo: ~140 Hz
        val alpha = (2 * Math.PI * 140 / rate).toFloat().coerceIn(0.001f, 1f)
        while (b.remaining() >= ch * bytes) {
            var x = 0f
            for (c in 0 until ch) x += if (enc == C.ENCODING_PCM_16BIT) b.short / 32768f else b.float
            x /= ch
            lp += alpha * (x - lp)
            sumSq += (x * x).toDouble()
            sumBass += (lp * lp).toDouble()
            if (++frames >= window) {
                queue.addLast(doubleArrayOf(System.nanoTime().toDouble(), sqrt(sumSq / frames), sqrt(sumBass / frames)))
                sumSq = 0.0; sumBass = 0.0; frames = 0
                while (queue.size > 120) queue.pollFirst()
            }
        }
    }

    /** -50 dBFS → 0, 0 dBFS → 1 */
    private fun norm(rms: Double, boostDb: Double = 0.0): Float {
        if (rms <= 1e-6) return 0f
        return (((20 * log10(rms)) + boostDb + 50) / 50).toFloat().coerceIn(0f, 1f)
    }

    private val ticker = object : Runnable {
        override fun run() {
            if (!enabled) return
            val target = System.nanoTime() - LATENCY_NS
            var last: DoubleArray? = null
            while (true) {
                val head = queue.peekFirst() ?: break
                if (head[0] > target) break
                last = queue.pollFirst()
            }
            val l = last?.let { norm(it[1]) } ?: 0f
            // i bassi pesano meno in energia: si alzano un po' per vederli pulsare
            val bb = last?.let { norm(it[2], 6.0) } ?: 0f
            // sale svelto, scende piano
            level += (l - level) * (if (l > level) 0.6f else 0.18f)
            bass += (bb - bass) * (if (bb > bass) 0.7f else 0.2f)
            send()
            main.postDelayed(this, TICK_MS)
        }
    }

    private fun send() {
        if (Math.abs(level - sentL) < 0.01f && Math.abs(bass - sentB) < 0.01f) return
        sentL = level; sentB = bass
        if (JsEvents.isAlive) JsEvents.send("deepLevel", "{\"l\":${"%.3f".format(java.util.Locale.US, level)},\"b\":${"%.3f".format(java.util.Locale.US, bass)}}")
    }
}
