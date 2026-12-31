package com.deep.music.auto

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.media3.common.Player
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Deep sull'orologio (Wear OS): l'app dell'orologio manda comandi su
 * «/deep/cmd» (state, toggle, next, prev, lyrics) e riceve su «/deep/state»
 * brano, stato e copertina piccola, su «/deep/lyrics» il testo del brano.
 * Il player si comanda dal thread principale, come vuole Media3.
 */
class WearHub : WearableListenerService() {
    private val main = Handler(Looper.getMainLooper())
    private var artFor = ""
    private var artB64 = ""

    override fun onMessageReceived(e: MessageEvent) {
        if (e.path != CMD) return
        val cmd = String(e.data)
        val node = e.sourceNodeId
        when (cmd) {
            "toggle", "next", "prev" -> {
                onMain { p ->
                    when (cmd) {
                        "toggle" -> if (p.isPlaying) p.pause() else p.play()
                        "next" -> p.seekToNextMediaItem()
                        else -> p.seekToPrevious()
                    }
                }
                Thread.sleep(250)
                sendState(node)
            }
            "lyrics" -> sendLyrics(node)
            else -> sendState(node)
        }
    }

    /** esegue sul thread principale e aspetta (max 2 s) */
    private fun <T> onMain(fn: (Player) -> T): T? {
        var out: T? = null
        val done = CountDownLatch(1)
        main.post {
            try {
                out = fn(PlayerHub.player)
            } catch (_: Throwable) {
            } finally {
                done.countDown()
            }
        }
        done.await(2, TimeUnit.SECONDS)
        return out
    }

    private fun sendState(node: String) {
        val s = onMain { p ->
            val m = p.mediaMetadata
            JSONObject()
                .put("id", p.currentMediaItem?.mediaId ?: "")
                .put("title", m.title?.toString() ?: "")
                .put("artist", m.artist?.toString() ?: "")
                .put("art", ArtProvider.webUrl(m.artworkUri) ?: "")
                .put("playing", p.isPlaying)
                .put("pos", p.currentPosition.coerceAtLeast(0))
                .put("dur", p.duration.takeIf { it > 0 } ?: 0)
        } ?: return
        val art = s.optString("art")
        if (art.isNotEmpty() && art != artFor) {
            artFor = art
            artB64 = runCatching { smallArt(art) }.getOrDefault("")
        }
        s.put("img", if (art.isEmpty()) "" else artB64)
        s.remove("art")
        send(node, STATE, s.toString())
    }

    /** copertina 180 px in JPEG (i messaggi verso l'orologio devono restare piccoli) */
    private fun smallArt(url: String): String {
        val bytes = Bridge.http.newCall(Request.Builder().url(url).build()).execute().use { it.body?.bytes() } ?: return ""
        val src = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return ""
        val img = Bitmap.createScaledBitmap(src, 180, 180 * src.height / src.width.coerceAtLeast(1), true)
        val out = ByteArrayOutputStream()
        img.compress(Bitmap.CompressFormat.JPEG, 70, out)
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    private fun sendLyrics(node: String) {
        val cur = onMain { p ->
            Triple(p.currentMediaItem?.mediaId ?: "", p.mediaMetadata.title?.toString() ?: "", p.mediaMetadata.artist?.toString() ?: "") to (p.duration / 1000)
        } ?: return
        val (info, dur) = cur
        val (id, title, artist) = info
        val out = JSONObject().put("id", id)
        if (id.isNotEmpty()) runCatching {
            val l = Bridge.obj("/api/lyrics/${Bridge.enc(id)}?title=${Bridge.enc(title)}&artist=${Bridge.enc(artist)}&duration=${dur.coerceAtLeast(0)}")
            val lines = JSONArray()
            val synced = l.optJSONArray("synced")
            if (synced != null) for (i in 0 until minOf(synced.length(), 300)) {
                val x = synced.getJSONObject(i)
                lines.put(JSONArray().put(x.optDouble("t")).put(x.optString("text")))
            }
            out.put("lines", lines)
            if (lines.length() == 0) out.put("text", l.optString("text").take(6000))
        }
        send(node, LYRICS, out.toString())
    }

    private fun send(node: String, path: String, body: String) {
        Wearable.getMessageClient(this).sendMessage(node, path, body.toByteArray())
    }

    companion object {
        const val CMD = "/deep/cmd"
        const val STATE = "/deep/state"
        const val LYRICS = "/deep/lyrics"
    }
}
