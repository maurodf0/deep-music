package com.deep.music

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import com.deep.music.auto.Bridge

/**
 * Importazione della libreria in background: il lavoro lo fa il motore
 * (bridge/src/importall.ts); questo servizio tiene vivo il processo anche ad
 * app chiusa e mostra a che punto è. Finita, resta un avviso: aprendo Deep le
 * playlist entrano in Libreria.
 */
class ImportService : Service() {
    @Volatile private var running = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        manager().createNotificationChannel(NotificationChannel(CHANNEL, "Importazione della libreria", NotificationManager.IMPORTANCE_LOW))
        val first = progress(0, 0, false)
        val ok = runCatching {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, first, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(ID, first)
        }.isSuccess
        if (!ok) { stopSelf(); return START_NOT_STICKY }
        if (!running) {
            running = true
            Thread { follow() }.start()
        }
        return START_NOT_STICKY
    }

    private fun follow() {
        var misses = 0
        while (running) {
            val s = runCatching { Bridge.obj("/api/import/library") }.getOrNull()
            if (s == null) {
                if (++misses > 20) break
            } else {
                misses = 0
                when (s.optString("state")) {
                    "running" -> manager().notify(ID, progress(s.optInt("done"), s.optInt("total"), s.optBoolean("waiting")))
                    // con l'app aperta la libreria è già al suo posto: basta l'avviso dell'app
                    "done" -> { if (!JsEvents.isAlive) manager().notify(ID + 1, ready()); break }
                    else -> break
                }
            }
            Thread.sleep(3000)
        }
        finish()
    }

    private fun finish() {
        running = false
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    /** Android 15 concede poche ore al giorno: il motore riprende alla prossima apertura */
    override fun onTimeout(startId: Int, fgsType: Int) = finish()

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }

    private fun manager() = getSystemService(NotificationManager::class.java)

    private fun base(): Notification.Builder = Notification.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_deep)
        .setContentIntent(
            PendingIntent.getActivity(this, 2, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE),
        )

    private fun progress(done: Int, total: Int, waiting: Boolean): Notification = base()
        .setContentTitle("Importo la tua libreria")
        .setContentText(if (total == 0) "Preparo l'elenco dei brani" else if (waiting) "$done di $total · in pausa, riprendo da solo" else "$done di $total")
        .setProgress(total, done, total == 0)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        // subito visibile: di norma Android la mostra dopo dieci secondi
        .apply { if (Build.VERSION.SDK_INT >= 31) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE) }
        .build()

    private fun ready(): Notification = base()
        .setContentTitle("La tua libreria è pronta")
        .setContentText("Tocca per aprirla in Deep")
        .setAutoCancel(true)
        .build()

    companion object {
        private const val CHANNEL = "import"
        private const val ID = 4107
        fun start(ctx: Context) = runCatching { ctx.startForegroundService(Intent(ctx, ImportService::class.java)) }
    }
}
