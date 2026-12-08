package com.deep.music.modules

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.deep.music.MainActivity
import com.deep.music.auto.PlaybackService
import com.google.common.util.concurrent.MoreExecutors
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.Callback
import com.lynx.jsbridge.LynxModule
import com.lynx.tasm.behavior.LynxContext
import org.json.JSONObject
import java.util.Calendar

/**
 * Sveglia con la musica. L'interfaccia passa un JSON
 * {on, hour, minute, days: [1..7, lunedì = 1], source: id di AutoTree, label}.
 * Qui si salva, si programma la prossima suonata con AlarmManager.setAlarmClock
 * (compare l'icona della sveglia nella barra di stato) e, quando suona, si
 * chiede al servizio di riproduzione di partire con il volume che sale piano.
 */
class DeepAlarmModule(context: Context) : LynxModule(context) {
    private val ctx: Context get() = (mContext as? LynxContext)?.context ?: mContext

    @LynxMethod
    fun set(json: String) {
        Alarm.save(ctx.applicationContext, json)
        Alarm.schedule(ctx.applicationContext)
    }

    /** prossima suonata (ms), 0 se spenta */
    @LynxMethod
    fun next(callback: Callback) {
        callback.invoke(Alarm.nextAt(ctx.applicationContext).toDouble())
    }

    object Alarm {
        private const val PREFS = "deep_alarm"
        private const val RAMP_MS = 60_000L

        fun save(c: Context, json: String) {
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("cfg", json).apply()
        }

        private fun cfg(c: Context): JSONObject? = try {
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("cfg", null)?.let { JSONObject(it) }
        } catch (_: Exception) {
            null
        }

        /** prossimo orario utile (ms) secondo ora, minuti e giorni scelti */
        fun nextAt(c: Context): Long {
            val j = cfg(c) ?: return 0
            if (!j.optBoolean("on")) return 0
            val days = j.optJSONArray("days")?.let { a -> (0 until a.length()).map { a.optInt(it) }.toSet() } ?: emptySet()
            val now = Calendar.getInstance()
            val t = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, j.optInt("hour", 7))
                set(Calendar.MINUTE, j.optInt("minute", 0))
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            for (i in 0..7) {
                if (t.after(now)) {
                    // Calendar: domenica = 1 … sabato = 7 → lunedì = 1 … domenica = 7
                    val dow = (t.get(Calendar.DAY_OF_WEEK) + 5) % 7 + 1
                    if (days.isEmpty() || dow in days) return t.timeInMillis
                }
                t.add(Calendar.DAY_OF_MONTH, 1)
            }
            return 0
        }

        private fun pending(c: Context): PendingIntent = PendingIntent.getBroadcast(
            c, 4711, Intent(c, Receiver::class.java).setAction("com.deep.music.ALARM"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        fun schedule(c: Context) {
            val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.cancel(pending(c))
            val at = nextAt(c)
            if (at <= 0) return
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                // senza permesso di sveglia esatta: suona comunque, con qualche minuto di margine
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c))
                return
            }
            val show = PendingIntent.getActivity(c, 4712, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            am.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), pending(c))
        }

        /** Suona: coda dalla fonte scelta, volume da 0.1 a 1 in un minuto. */
        fun ring(c: Context) {
            val j = cfg(c) ?: return
            val source = j.optString("source").ifEmpty { "liked" }
            val token = SessionToken(c, ComponentName(c, PlaybackService::class.java))
            val future = MediaController.Builder(c, token).buildAsync()
            future.addListener({
                val ctl = try { future.get() } catch (_: Exception) { return@addListener }
                ctl.volume = 0.1f
                ctl.shuffleModeEnabled = j.optBoolean("shuffle", true)
                ctl.setMediaItem(MediaItem.Builder().setMediaId(source).build())
                ctl.prepare()
                ctl.play()
                val h = Handler(Looper.getMainLooper())
                val start = System.currentTimeMillis()
                h.post(object : Runnable {
                    override fun run() {
                        val k = ((System.currentTimeMillis() - start).toFloat() / RAMP_MS).coerceIn(0f, 1f)
                        ctl.volume = 0.1f + 0.9f * k
                        if (k < 1f) h.postDelayed(this, 2_000) else ctl.release()
                    }
                })
            }, MoreExecutors.directExecutor())
        }
    }

    /** Suonata della sveglia e riavvio del telefono (la sveglia va riprogrammata). */
    class Receiver : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
            val app = c.applicationContext
            if (intent.action == "com.deep.music.ALARM") Alarm.ring(app)
            Alarm.schedule(app)
        }
    }
}
