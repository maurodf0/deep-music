package com.deep.music.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.widget.RemoteViews
import com.deep.music.MainActivity
import com.deep.music.R
import com.deep.music.auto.Bridge
import com.deep.music.auto.PlayerHub
import okhttp3.Request

/** Widget: copertina, titolo, artista e comandi del brano in riproduzione. */
class DeepWidget : AppWidgetProvider() {
    companion object {
        private const val ACTION = "com.deep.music.WIDGET"
        private var lastArt: String? = null
        private var artBitmap: Bitmap? = null

        fun refresh(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, DeepWidget::class.java))
            if (ids.isEmpty()) return
            val p = PlayerHub.active
            val m = p?.mediaMetadata
            val views = RemoteViews(context.packageName, R.layout.widget_deep)
            views.setTextViewText(R.id.w_title, m?.title ?: "Deep")
            views.setTextViewText(R.id.w_artist, m?.artist ?: "Tocca per aprire")
            views.setImageViewResource(R.id.w_play, if (p?.isPlaying == true) R.drawable.ic_w_pause else R.drawable.ic_w_play)
            views.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
            ))
            for ((id, cmd) in listOf(R.id.w_prev to "prev", R.id.w_play to "toggle", R.id.w_next to "next")) {
                val i = Intent(context, DeepWidget::class.java).setAction(ACTION).putExtra("cmd", cmd)
                views.setOnClickPendingIntent(id, PendingIntent.getBroadcast(context, cmd.hashCode(), i, PendingIntent.FLAG_IMMUTABLE))
            }
            val art = m?.artworkUri?.toString()
            if (art != null && art == lastArt && artBitmap != null) views.setImageViewBitmap(R.id.w_art, artBitmap)
            else views.setImageViewResource(R.id.w_art, R.drawable.ic_launcher_foreground)
            mgr.updateAppWidget(ids, views)
            if (art != null && art != lastArt) {
                lastArt = art
                PlayerHub.io.execute {
                    try {
                        Bridge.http.newCall(Request.Builder().url(art).build()).execute().use { res ->
                            val bytes = res.body?.bytes() ?: return@use
                            val b = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return@use
                            artBitmap = Bitmap.createScaledBitmap(b, 240, (240f * b.height / b.width).toInt(), true)
                            refresh(context)
                        }
                    } catch (_: Exception) {
                    }
                }
            }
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
