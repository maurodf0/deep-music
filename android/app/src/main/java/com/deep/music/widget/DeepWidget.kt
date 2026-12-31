package com.deep.music.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Log
import android.widget.RemoteViews
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import com.deep.music.MainActivity
import com.deep.music.R
import com.deep.music.auto.ArtProvider
import com.deep.music.auto.AutoTree
import com.deep.music.auto.Bridge
import com.deep.music.auto.PlayerHub
import okhttp3.Request

/** Widget: copertina, titolo, artista e comandi del brano in riproduzione. */
open class DeepWidget : AppWidgetProvider() {
    companion object {
        private const val ACTION = "com.deep.music.WIDGET"
        /* copertina pronta e quella in arrivo: si leggono e scrivono solo dal thread principale */
        private var artKey: String? = null
        private var artBitmap: Bitmap? = null
        private var loading: String? = null

        fun refresh(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            for ((cls, layout) in listOf(DeepWidget::class.java to R.layout.widget_deep, DeepWidgetLarge::class.java to R.layout.widget_deep_large)) {
                val ids = mgr.getAppWidgetIds(ComponentName(context, cls))
                if (ids.isNotEmpty()) update(context, mgr, ids, layout)
            }
        }

        private fun update(context: Context, mgr: AppWidgetManager, ids: IntArray, layout: Int) {
            val p = PlayerHub.active
            val m = p?.mediaMetadata
            val views = RemoteViews(context.packageName, layout)
            views.setTextViewText(R.id.w_title, m?.title ?: "Deep")
            views.setTextViewText(R.id.w_artist, m?.artist ?: "Tocca per aprire")
            if (layout == R.layout.widget_deep_large) {
                val next = if (p != null && p.hasNextMediaItem()) p.getMediaItemAt(p.nextMediaItemIndex).mediaMetadata.title else null
                views.setTextViewText(R.id.w_next_title, if (next != null) "Dopo: $next" else "")
            }
            views.setImageViewResource(R.id.w_play, if (p?.isPlaying == true) R.drawable.ic_w_pause else R.drawable.ic_w_play)
            views.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
            ))
            for ((id, cmd) in listOf(R.id.w_prev to "prev", R.id.w_play to "toggle", R.id.w_next to "next")) {
                val i = Intent(context, DeepWidget::class.java).setAction(ACTION).putExtra("cmd", cmd)
                views.setOnClickPendingIntent(id, PendingIntent.getBroadcast(context, cmd.hashCode(), i, PendingIntent.FLAG_IMMUTABLE))
            }
            val urls = artUrls(p?.currentMediaItem, m)
            val key = urls.firstOrNull()
            val art = artBitmap.takeIf { key != null && key == artKey }
            if (art != null) views.setImageViewBitmap(R.id.w_art, art)
            else views.setImageViewResource(R.id.w_art, R.drawable.ic_launcher_foreground)
            mgr.updateAppWidget(ids, views)
            if (key != null && art == null) loadArt(context.applicationContext, key, urls)
        }

        /** copertina del brano e, se manca o non si scarica, la miniatura del video */
        private fun artUrls(item: MediaItem?, m: MediaMetadata?): List<String> {
            val id = item?.mediaId?.let { AutoTree.videoId(it) }?.takeIf { it.isNotBlank() }
            return listOfNotNull(ArtProvider.webUrl(m?.artworkUri), id?.let { "https://i.ytimg.com/vi/$it/hqdefault.jpg" })
        }

        /**
         * Scarica fuori dal thread principale, ma ridisegna solo da lì: il player
         * letto da un altro thread lancia un'eccezione e la copertina non compariva.
         * Se il download fallisce si riprova al prossimo aggiornamento del widget.
         */
        private fun loadArt(context: Context, key: String, urls: List<String>) {
            if (loading == key) return
            loading = key
            PlayerHub.io.execute {
                val bitmap = urls.firstNotNullOfOrNull { url ->
                    runCatching { download(url) }.onFailure { Log.w("Deep", "copertina del widget", it) }.getOrNull()
                }
                PlayerHub.post {
                    // nel frattempo è partito un altro brano: questa copertina non serve più
                    if (loading != key) return@post
                    loading = null
                    if (bitmap == null) return@post
                    artKey = key
                    artBitmap = bitmap
                    refresh(context)
                }
            }
        }

        private fun download(url: String): Bitmap? =
            Bridge.http.newCall(Request.Builder().url(url).build()).execute().use { res ->
                val bytes = res.body?.takeIf { res.isSuccessful }?.bytes() ?: return null
                val b = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
                Bitmap.createScaledBitmap(b, 400, (400f * b.height / b.width).toInt().coerceAtLeast(1), true)
            }
    }

    override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) = refresh(context)

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action != ACTION) return
        val p = PlayerHub.active
        if (p == null) {
            context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        }
        val player = PlayerHub.player
        when (intent.getStringExtra("cmd")) {
            "prev" -> player.seekToPrevious()
            "next" -> player.seekToNext()
            "toggle" -> if (player.isPlaying) player.pause() else player.play()
        }
    }
}

/** Versione grande: copertina in grande, brano successivo e comandi. */
class DeepWidgetLarge : DeepWidget()
