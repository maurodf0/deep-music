package com.deep.music.auto

import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.SessionCommand
import com.deep.music.JsEvents
import com.deep.music.R
import com.google.common.collect.ImmutableList
import org.json.JSONArray
import org.json.JSONObject

/**
 * Pulsante «Mi piace» accanto ai comandi della notifica, della schermata di blocco
 * e di Android Auto. Con l'interfaccia aperta il cuore passa dall'app (così la
 * libreria e l'account restano in ordine); a interfaccia chiusa si aggiorna
 * direttamente la libreria salvata dal motore.
 */
@OptIn(UnstableApi::class)
object Likes {
    const val ACTION = "deep.like"
    val command = SessionCommand(ACTION, Bundle.EMPTY)

    /** id dei brani che piacciono; null finché non si è letta la libreria */
    @Volatile private var ids: MutableSet<String>? = null

    private fun currentId(): String? =
        PlayerHub.active?.currentMediaItem?.mediaId?.let { AutoTree.videoId(it) }?.takeIf { it.isNotBlank() }

    fun button(): CommandButton {
        val on = currentId()?.let { ids?.contains(it) } == true
        return CommandButton.Builder(if (on) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
            .setCustomIconResId(if (on) R.drawable.ic_like_on else R.drawable.ic_like_off)
            .setDisplayName(if (on) "Non mi piace più" else "Mi piace")
            .setSessionCommand(command)
            .build()
    }

    fun layout(): ImmutableList<CommandButton> = ImmutableList.of(button())

    /** ridisegna il cuore per il brano in corso */
    fun refresh() {
        PlayerHub.session?.setCustomLayout(layout())
    }

    /** Cambio brano: a interfaccia chiusa si rilegge la libreria dal motore. */
    fun onTrackChanged() {
        refresh()
        if (ids == null || !JsEvents.isAlive) load()
    }

    private fun load() = PlayerHub.io.execute {
        try {
            val liked = library().optJSONArray("liked") ?: JSONArray()
            val set = HashSet<String>()
            for (i in 0 until liked.length()) liked.optJSONObject(i)?.optString("id")?.takeIf { it.isNotEmpty() }?.let(set::add)
            ids = set
            refresh()
        } catch (_: Exception) {
        }
    }

    private fun library(): JSONObject = Bridge.state("library") as? JSONObject ?: JSONObject()

    /** L'interfaccia comunica il Mi piace del brano in corso. */
    fun setLiked(id: String, liked: Boolean) {
        val set = ids ?: HashSet<String>().also { ids = it }
        if (liked) set.add(id) else set.remove(id)
        PlayerHub.post { refresh() }
    }

    /** Tocco sul cuore. */
    fun toggle() {
        if (JsEvents.isAlive) {
            PlayerHub.remote("like")
            return
        }
        val item = PlayerHub.active?.currentMediaItem ?: return
        val id = AutoTree.videoId(item.mediaId).takeIf { it.isNotBlank() } ?: return
        PlayerHub.io.execute {
            try {
                val lib = library()
                val old = lib.optJSONArray("liked") ?: JSONArray()
                val now = JSONArray()
                var was = false
                for (i in 0 until old.length()) {
                    val t = old.optJSONObject(i)
                    if (t != null && t.optString("id") == id) was = true else now.put(t)
                }
                val liked = !was
                val out = JSONArray()
                if (liked) {
                    val m = item.mediaMetadata
                    val artists = JSONArray()
                    (m.artist?.toString() ?: "").split(", ").filter { it.isNotBlank() }.forEach { artists.put(JSONObject().put("name", it)) }
                    val t = JSONObject().put("id", id).put("title", m.title?.toString() ?: "").put("artists", artists)
                    (m.extras?.getString("art") ?: m.artworkUri?.toString())?.takeIf { it.isNotBlank() }?.let { t.put("artwork", it) }
                    m.durationMs?.takeIf { it > 0 }?.let { t.put("duration", it / 1000) }
                    out.put(t)
                }
                for (i in 0 until now.length()) out.put(now.get(i))
                lib.put("liked", out)
                Bridge.saveState("library", lib)
                setLiked(id, liked)
                // sull'account (in silenzio se non si è collegati)
                try { Bridge.post("/api/account/like/${Bridge.enc(id)}", JSONObject().put("like", liked)) } catch (_: Exception) {}
            } catch (_: Exception) {
            }
        }
    }
}
