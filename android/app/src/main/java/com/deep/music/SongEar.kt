package com.deep.music

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile

/**
 * Registra qualche secondo dal microfono in un WAV (16 kHz, mono, 16 bit):
 * il motore lo manda al servizio di riconoscimento dei brani.
 */
object SongEar {
    private const val RATE = 16000
    @Volatile private var stop = false
    @Volatile private var busy = false

    fun cancel() { stop = true }

    @SuppressLint("MissingPermission")
    fun record(dir: File, seconds: Int) {
        if (busy) return
        busy = true
        stop = false
        Thread {
            val file = File(dir, "heard.wav")
            try {
                val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
                val rec = AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE * 2))
                if (rec.state != AudioRecord.STATE_INITIALIZED) throw IllegalStateException("microfono non disponibile")
                val total = RATE * 2 * seconds
                val buf = ByteArray(4096)
                RandomAccessFile(file, "rw").use { out ->
                    out.setLength(0)
                    out.write(ByteArray(44))
                    rec.startRecording()
                    JsEvents.send("deepHeard", JSONObject().put("state", "listening").toString())
                    var done = 0
                    var lastLevel = 0L
                    while (done < total && !stop) {
                        val n = rec.read(buf, 0, minOf(buf.size, total - done))
                        if (n <= 0) break
                        out.write(buf, 0, n)
                        done += n
                        // livello del suono per l'animazione (ogni ~120 ms)
                        val now = System.currentTimeMillis()
                        if (now - lastLevel > 120) {
                            lastLevel = now
                            var peak = 0
                            var i = 0
                            while (i + 1 < n) {
                                val v = Math.abs((buf[i].toInt() and 0xff) or (buf[i + 1].toInt() shl 8))
                                if (v > peak) peak = v
                                i += 2
                            }
                            JsEvents.send("deepHeard", JSONObject().put("state", "level").put("level", (peak / 32768.0).coerceIn(0.0, 1.0)).put("progress", done.toDouble() / total).toString())
                        }
                    }
                    rec.stop()
                    rec.release()
                    if (stop) throw InterruptedException("annullato")
                    out.seek(0)
                    out.write(header(done))
                }
                JsEvents.send("deepHeard", JSONObject().put("path", file.absolutePath).toString())
            } catch (e: Exception) {
                JsEvents.send("deepHeard", JSONObject().put("error", if (stop) "cancel" else (e.message ?: "errore")).toString())
            } finally {
                busy = false
            }
        }.start()
    }

    private fun header(dataLen: Int): ByteArray {
        val b = java.nio.ByteBuffer.allocate(44).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        b.put("RIFF".toByteArray()); b.putInt(36 + dataLen); b.put("WAVE".toByteArray())
        b.put("fmt ".toByteArray()); b.putInt(16); b.putShort(1); b.putShort(1)
        b.putInt(RATE); b.putInt(RATE * 2); b.putShort(2); b.putShort(16)
        b.put("data".toByteArray()); b.putInt(dataLen)
        return b.array()
    }
}
