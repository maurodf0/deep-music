package com.deep.music.auto

import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import org.json.JSONArray
import org.json.JSONObject

/**
 * Albero di navigazione per Android Auto (e altri client MediaBrowser).
 *
 *   root ─┬─ home     (sezioni della Home YT Music, raggruppate per titolo)
 *         ├─ recent   (ascolti recenti dalla cronologia locale)
 *         ├─ library  (Brani che ti piacciono, playlist, album/playlist salvati)
 *         └─ explore  (novità, tendenze, mood & generi)
 *
 * Id: "track:<videoId>[|<contesto>]", "album:<id>", "playlist:<id>",
 * "artist:<id>", "local:<id>", "liked", "mood:<id>|<params>".
 * Il contesto permette di riprodurre l'intero album/playlist dal brano scelto.
 */
object AutoTree {
    const val ROOT = "root"

    // Hint di stile (androidx.media.utils.MediaConstants)
    private const val STYLE_BROWSABLE = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT"
    private const val STYLE_PLAYABLE = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT"
    private const val STYLE_SINGLE = "android.media.browse.CONTENT_STYLE_SINGLE_ITEM_HINT"
    private const val GROUP_TITLE = "android.media.browse.CONTENT_STYLE_GROUP_TITLE_HINT"
    private const val LIST = 1
    private const val GRID = 2
    private const val CATEGORY_GRID = 4

    fun videoId(mediaId: String): String = mediaId.removePrefix("track:").substringBefore('|')

    private fun style(browsable: Int, playable: Int) = Bundle().apply {
        putInt(STYLE_BROWSABLE, browsable)
        putInt(STYLE_PLAYABLE, playable)
    }

    fun folder(id: String, title: String, subtitle: String? = null, art: String? = null, extras: Bundle? = null, group: String? = null): MediaItem {
        val ex = extras ?: Bundle()
        if (group != null) ex.putString(GROUP_TITLE, group)
        return MediaItem.Builder()
            .setMediaId(id)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setArtworkUri(ArtProvider.uri(art))
                    .setIsBrowsable(true)
                    .setIsPlayable(false)
                    .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
                    .setExtras(ex)
                    .build(),
            )
            .build()
    }

    private fun artists(t: JSONObject): String {
        val a = t.optJSONArray("artists") ?: return ""
        return (0 until a.length()).mapNotNull { a.optJSONObject(it)?.optString("name")?.takeIf { n -> n.isNotBlank() } }
            .joinToString(", ")
    }

    fun track(t: JSONObject, context: String?, group: String? = null): MediaItem {
        val id = t.getString("id")
        val art = t.optString("artwork").ifEmpty { null }
        val extras = Bundle().apply {
            putString("art", art)
            if (group != null) putString(GROUP_TITLE, group)
        }
        val dur = t.optDouble("duration", 0.0)
        return MediaItem.Builder()
            .setMediaId("track:$id" + (context?.let { "|$it" } ?: ""))
            .setUri(Bridge.streamUrl(id))
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(t.optString("title"))
                    .setArtist(artists(t))
                    .setAlbumTitle(t.optJSONObject("album")?.optString("name"))
                    .setArtworkUri(ArtProvider.uri(art))
                    .setDurationMs(if (dur > 0) (dur * 1000).toLong() else null)
                    .setIsPlayable(true)
                    .setIsBrowsable(false)
                    .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
                    .setExtras(extras)
                    .build(),
            )
            .build()
    }

    fun tracksToItems(arr: JSONArray?, context: String?, group: String? = null): List<MediaItem> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
            .filter { it.optString("id").isNotEmpty() }
            .map { track(it, context, group) }
    }

    fun collection(c: JSONObject, group: String? = null): MediaItem? {
        val kind = c.optString("kind")
        val prefix = when (kind) {
            "album", "single", "ep" -> "album"
            "playlist" -> "playlist"
            "artist" -> "artist"
            else -> return null
        }
        return folder(
            "$prefix:${c.getString("id")}", c.optString("title"), c.optString("subtitle").replace(" • ", " · "),
            c.optString("artwork").ifEmpty { null },
            Bundle().apply { putInt(STYLE_PLAYABLE, LIST) }, group,
        )
    }

    private fun shelfItem(it: JSONObject, group: String?): MediaItem? = when (it.optString("type")) {
        "track" -> track(it.getJSONObject("track"), null, group)
        "collection" -> collection(it.getJSONObject("collection"), group)
        else -> null
    }

    fun root(): List<MediaItem> = listOf(
        folder("home", "Home", extras = style(GRID, LIST)),
        folder("recent", "Recenti", extras = style(LIST, LIST)),
        folder("library", "Libreria", extras = style(GRID, LIST)),
        folder("explore", "Esplora", extras = style(GRID, LIST)),
    )

    /** Figli di un nodo (chiamata bloccante, da thread di I/O). */
    fun children(parent: String): List<MediaItem> = when {
        parent == ROOT -> root()
        parent == "home" -> home()
        parent == "recent" -> recent()
        parent == "library" -> library()
        parent == "explore" -> explore()
        parent == "liked" -> tracksToItems(stateArray("library", "liked"), "liked")
        parent.startsWith("local:") -> localPlaylist(parent.removePrefix("local:"))
        parent.startsWith("album:") -> tracksToItems(Bridge.album(parent.removePrefix("album:")).optJSONArray("tracks"), parent)
        parent.startsWith("playlist:") -> tracksToItems(Bridge.playlist(parent.removePrefix("playlist:")).optJSONArray("tracks"), parent)
        parent.startsWith("artist:") -> artist(parent.removePrefix("artist:"))
        parent.startsWith("mood:") -> mood(parent.removePrefix("mood:"))
        else -> emptyList()
    }

    private fun home(): List<MediaItem> {
        val shelves = Bridge.home().optJSONArray("shelves") ?: return emptyList()
        val out = mutableListOf<MediaItem>()
        for (i in 0 until shelves.length()) {
            val s = shelves.optJSONObject(i) ?: continue
            val title = s.optString("title")
            val items = s.optJSONArray("items") ?: continue
            for (j in 0 until minOf(items.length(), 12)) shelfItem(items.getJSONObject(j), title)?.let(out::add)
        }
        return out
    }

    private fun stateArray(key: String, field: String? = null): JSONArray? = try {
        val v = Bridge.state(key)
        if (field == null) v as? JSONArray else (v as? JSONObject)?.optJSONArray(field)
    } catch (_: Exception) {
        null
    }

    private fun recent(): List<MediaItem> {
        val h = stateArray("history") ?: return emptyList()
        val seen = LinkedHashMap<String, JSONObject>()
        for (i in h.length() - 1 downTo 0) {
            val e = h.optJSONObject(i) ?: continue
            val id = e.optString("id")
            if (id.isEmpty() || seen.containsKey(id)) continue
            seen[id] = JSONObject()
                .put("id", id).put("title", e.optString("title"))
                .put("artists", e.optJSONArray("artists") ?: JSONArray())
                .put("artwork", e.optString("artwork"))
                .put("album", JSONObject().put("name", e.optString("album")))
            if (seen.size >= 60) break
        }
        return seen.values.map { track(it, "recent") }
    }

    private fun library(): List<MediaItem> {
        val lib = (try { Bridge.state("library") } catch (_: Exception) { null }) as? JSONObject
        val out = mutableListOf<MediaItem>()
        val liked = lib?.optJSONArray("liked")
        out += folder(
            "liked", "Brani che ti piacciono", "${liked?.length() ?: 0} brani",
            liked?.optJSONObject(0)?.optString("artwork"), style(LIST, LIST), "Playlist",
        )
        lib?.optJSONArray("playlists")?.let { pl ->
            for (i in 0 until pl.length()) {
                val p = pl.getJSONObject(i)
                val tracks = p.optJSONArray("tracks")
                out += folder(
                    "local:${p.getString("id")}", p.optString("name"), "${tracks?.length() ?: 0} brani",
                    tracks?.optJSONObject(0)?.optString("artwork"), style(LIST, LIST), "Playlist",
                )
            }
        }
        lib?.optJSONArray("saved")?.let { s ->
            for (i in 0 until s.length()) collection(s.getJSONObject(i), "Salvati")?.let(out::add)
        }
        return out
    }

    private fun localPlaylist(id: String): List<MediaItem> {
        val pl = stateArray("library", "playlists") ?: return emptyList()
        for (i in 0 until pl.length()) {
            val p = pl.getJSONObject(i)
            if (p.optString("id") == id) return tracksToItems(p.optJSONArray("tracks"), "local:$id")
        }
        return emptyList()
    }

    private fun explore(): List<MediaItem> {
        val e = Bridge.explore()
        val out = mutableListOf<MediaItem>()
        out += tracksToItems(e.optJSONArray("trending"), null, "Di tendenza").take(20)
        e.optJSONArray("newReleases")?.let { n ->
            for (i in 0 until minOf(n.length(), 16)) collection(n.getJSONObject(i), "Nuove uscite")?.let(out::add)
        }
        e.optJSONArray("moods")?.let { m ->
            for (i in 0 until m.length()) {
                val c = m.getJSONObject(i)
                out += folder(
                    "mood:${c.getString("id")}|${c.optString("params")}", c.optString("title"),
                    extras = style(GRID, LIST), group = "Mood e generi",
                )
            }
        }
        return out
    }

    private fun mood(key: String): List<MediaItem> {
        val id = key.substringBefore('|')
        val params = key.substringAfter('|', "")
        val res = Bridge.obj("/api/mood/${Bridge.enc(id)}" + if (params.isNotEmpty()) "?params=${Bridge.enc(params)}" else "")
        val shelves = res.optJSONArray("shelves") ?: return emptyList()
        val out = mutableListOf<MediaItem>()
        for (i in 0 until shelves.length()) {
            val s = shelves.getJSONObject(i)
            val items = s.optJSONArray("items") ?: continue
            for (j in 0 until minOf(items.length(), 12)) shelfItem(items.getJSONObject(j), s.optString("title"))?.let(out::add)
        }
        return out
    }

    private fun artist(id: String): List<MediaItem> {
        val a = Bridge.artist(id)
        val out = tracksToItems(a.optJSONArray("topTracks"), "artist:$id", "Brani più popolari").toMutableList()
        a.optJSONArray("shelves")?.let { sh ->
            for (i in 0 until sh.length()) {
                val s = sh.getJSONObject(i)
                val items = s.optJSONArray("items") ?: continue
                for (j in 0 until minOf(items.length(), 10)) {
                    val it = items.getJSONObject(j)
                    if (it.optString("type") == "collection") collection(it.getJSONObject("collection"), s.optString("title"))?.let(out::add)
                }
            }
        }
        return out
    }

    fun search(query: String): List<MediaItem> {
        val r = Bridge.search(query)
        val out = mutableListOf<MediaItem>()
        out += tracksToItems(r.optJSONArray("songs"), null, "Brani").take(15)
        for ((key, group) in listOf("artists" to "Artisti", "albums" to "Album", "playlists" to "Playlist")) {
            r.optJSONArray(key)?.let { a -> for (i in 0 until minOf(a.length(), 6)) collection(a.getJSONObject(i), group)?.let(out::add) }
        }
        return out
    }

    /**
     * Coda da riprodurre per un elemento scelto in auto: se il brano ha un
     * contesto (album, playlist, preferiti…) si riproduce tutto a partire da lì,
     * altrimenti brano + radio. Una cartella si riproduce dall'inizio.
     */
    fun queueFor(mediaId: String): Pair<List<MediaItem>, Int> {
        if (mediaId.startsWith("track:")) {
            val vid = videoId(mediaId)
            val ctx = mediaId.substringAfter('|', "")
            if (ctx.isNotEmpty()) {
                val list = children(ctx).filter { it.mediaMetadata.isPlayable == true }
                val idx = list.indexOfFirst { videoId(it.mediaId) == vid }
                if (idx >= 0) return list to idx
            }
            val radio = tracksToItems(Bridge.radio(vid), null)
            val idx = radio.indexOfFirst { videoId(it.mediaId) == vid }
            return if (idx >= 0) radio to idx else radio to 0
        }
        val list = children(mediaId).filter { it.mediaMetadata.isPlayable == true }
        return list to 0
    }

    /** "Ok Google, riproduci X su Deep" */
    fun queueForSearch(query: String): Pair<List<MediaItem>, Int> {
        if (query.isBlank()) {
            val recent = recent()
            if (recent.isNotEmpty()) return recent to 0
            return home().filter { it.mediaMetadata.isPlayable == true } to 0
        }
        val first = Bridge.search(query).optJSONArray("songs")?.optJSONObject(0) ?: return emptyList<MediaItem>() to 0
        return queueFor("track:${first.getString("id")}")
    }
}
