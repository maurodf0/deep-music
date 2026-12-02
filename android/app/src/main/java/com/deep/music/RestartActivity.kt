package com.deep.music

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Process

/**
 * Riavvio dell'app dopo un aggiornamento: Node può partire una sola volta per
 * processo, quindi per caricare motore e interfaccia nuovi serve un processo
 * nuovo. Questa activity gira in un processo separato (":restart"): attende
 * che quello principale sia chiuso, riapre l'app e termina.
 */
class RestartActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val oldPid = intent.getIntExtra(EXTRA_PID, -1)
        if (oldPid > 0) Process.killProcess(oldPid)
        window.decorView.postDelayed({
            packageManager.getLaunchIntentForPackage(packageName)?.let {
                startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            }
            finish()
            Process.killProcess(Process.myPid())
        }, 250)
    }

    companion object {
        const val EXTRA_PID = "pid"

        /** Chiude il processo corrente e riapre l'app da capo. */
        fun restart(activity: Activity) {
            activity.startActivity(
                Intent(activity, RestartActivity::class.java)
                    .putExtra(EXTRA_PID, Process.myPid())
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            activity.finishAffinity()
            Runtime.getRuntime().exit(0)
        }
    }
}
