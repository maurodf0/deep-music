package com.deep.music.update

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import com.deep.music.JsEvents
import com.deep.music.MainActivity
import com.deep.music.R
import org.json.JSONObject
import java.io.File

/** Installazione dell'APK nuovo con il PackageInstaller di sistema. */
object ApkInstaller {
    private const val ACTION_STATUS = "com.deep.music.UPDATE_STATUS"
    private const val PREFS = "deep_update"
    const val NOTIFY_ID = 4711

    /** Android permette a Deep di installare app? (si concede una volta in Impostazioni) */
    fun canInstall(ctx: Context): Boolean = ctx.packageManager.canRequestPackageInstalls()

    /** Aggiornamento senza conferma: Android 12+ e Deep è già l'installatore di se stessa. */
    fun silent(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 31) return false
        return runCatching { ctx.packageManager.getInstallSourceInfo(ctx.packageName).installingPackageName == ctx.packageName }.getOrDefault(false)
    }

    fun install(ctx: Context, apk: File) = Thread {
        try {
            require(apk.isFile && apk.length() > 0) { "file dell'aggiornamento mancante" }
            val installer = ctx.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setAppPackageName(ctx.packageName)
                setSize(apk.length())
                if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                if (Build.VERSION.SDK_INT >= 34) setRequestUpdateOwnership(true)
            }
            val id = installer.createSession(params)
            installer.openSession(id).use { session ->
                session.openWrite("deep.apk", 0, apk.length()).use { out ->
                    apk.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                // al riavvio dopo l'aggiornamento l'app si riapre da sola
                ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("relaunch", true).apply()
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                val status = PendingIntent.getBroadcast(ctx, id, Intent(ctx, UpdateReceiver::class.java).setAction(ACTION_STATUS), flags)
                session.commit(status.intentSender)
            }
            emit(JSONObject().put("phase", "installing"))
        } catch (e: Exception) {
            Log.w("Deep", "installazione non riuscita", e)
            emit(JSONObject().put("phase", "error").put("error", e.message ?: "installazione non riuscita"))
        }
    }.start()

    fun emit(o: JSONObject) = JsEvents.send("deepUpdate", o.toString())

    /** Esito della sessione e riapertura dopo l'aggiornamento. */
    class UpdateReceiver : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            when (intent.action) {
                ACTION_STATUS -> when (val s = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                    PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                        // prima volta (o Android < 12): Android chiede una conferma
                        @Suppress("DEPRECATION")
                        val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                        if (confirm != null) ctx.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        emit(JSONObject().put("phase", "confirm"))
                    }
                    PackageInstaller.STATUS_SUCCESS -> emit(JSONObject().put("phase", "done"))
                    else -> {
                        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("relaunch", false).apply()
                        val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                        emit(JSONObject().put("phase", if (s == PackageInstaller.STATUS_FAILURE_ABORTED) "aborted" else "error").put("error", msg ?: "installazione non riuscita ($s)"))
                    }
                }
                Intent.ACTION_MY_PACKAGE_REPLACED -> relaunch(ctx)
            }
        }

        /** Dopo l'aggiornamento: si riapre l'app; se Android non lo consente, una notifica la riapre al tocco. */
        private fun relaunch(ctx: Context) {
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            if (!prefs.getBoolean("relaunch", false)) return
            prefs.edit().putBoolean("relaunch", false).apply()
            val open = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
            runCatching { ctx.startActivity(open) }
            runCatching {
                val nm = ctx.getSystemService(NotificationManager::class.java)
                nm.createNotificationChannel(NotificationChannel("updates", "Aggiornamenti", NotificationManager.IMPORTANCE_DEFAULT))
                val pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
                val n = android.app.Notification.Builder(ctx, "updates")
                    .setSmallIcon(R.drawable.ic_stat_deep)
                    .setContentTitle("Deep Music è aggiornata")
                    .setContentText("Tocca per aprire la nuova versione")
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build()
                nm.notify(NOTIFY_ID, n)
            }
        }
    }
}
