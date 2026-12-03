package com.deep.music.modules

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.view.OrientationEventListener
import android.view.WindowManager
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.deep.music.JsEvents
import com.deep.music.MainActivity
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.tasm.behavior.LynxContext
import org.json.JSONObject

/**
 * Modalità comodino. L'app resta in verticale: l'interfaccia ruota da sola il
 * suo contenuto. Qui si dice a JS se il telefono è in carica e come è girato
 * (evento "deepBedside": {charging, tilt: portrait|left|right|flat}), e si
 * tiene acceso e attenuato lo schermo mentre la modalità è aperta.
 */
class DeepBedsideModule(context: Context) : LynxModule(context) {
    private val ctx: Context get() = (mContext as? LynxContext)?.context ?: mContext
    private val act: MainActivity? get() = ctx as? MainActivity

    @LynxMethod
    fun watch() {
        val a = act ?: return
        a.runOnUiThread { Watcher.start(a.applicationContext) }
    }

    @LynxMethod
    fun unwatch() {
        act?.runOnUiThread { Watcher.stop() }
    }

    /** schermo sempre acceso e barre di sistema nascoste (true) o di nuovo normali */
    @LynxMethod
    fun keepAwake(on: Boolean) {
        val a = act ?: return
        a.runOnUiThread {
            val w = a.window ?: return@runOnUiThread
            if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            val c = WindowCompat.getInsetsController(w, w.decorView)
            if (on) {
                c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                c.hide(WindowInsetsCompat.Type.systemBars())
            } else {
                c.show(WindowInsetsCompat.Type.systemBars())
            }
        }
    }

    /** luminosità della finestra: 0.01–1, oppure < 0 per tornare a quella di sistema */
    @LynxMethod
    fun dim(level: Double) {
        val a = act ?: return
        a.runOnUiThread {
            val w = a.window ?: return@runOnUiThread
            val p = w.attributes
            p.screenBrightness = if (level < 0) WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE else level.toFloat().coerceIn(0.01f, 1f)
            w.attributes = p
        }
    }

    /** Carica e inclinazione: il sensore lavora solo mentre il telefono è in carica. */
    private object Watcher {
        private var app: Context? = null
        private var receiver: BroadcastReceiver? = null
        private var orient: OrientationEventListener? = null
        private var charging = false
        private var tilt = "portrait"

        fun start(context: Context) {
            if (receiver != null) return emit()
            app = context
            receiver = object : BroadcastReceiver() {
                override fun onReceive(c: Context, i: Intent) = onBattery(i)
            }
            val sticky = ContextCompat.registerReceiver(context, receiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
            if (sticky != null) onBattery(sticky)
            emit()
        }

        fun stop() {
            receiver?.let { r -> runCatching { app?.unregisterReceiver(r) } }
            receiver = null
            orient?.disable()
            orient = null
        }

        private fun onBattery(i: Intent) {
            val status = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val plugged = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
            val now = plugged != 0 || status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
            if (now == charging && (orient != null) == now) return
            charging = now
            if (now) startOrientation() else {
                orient?.disable()
                orient = null
                tilt = "portrait"
            }
            emit()
        }

        private fun startOrientation() {
            val c = app ?: return
            if (orient != null) return
            orient = object : OrientationEventListener(c) {
                override fun onOrientationChanged(deg: Int) {
                    // con margini larghi, per non saltare tra un verso e l'altro
                    val next = when {
                        deg == ORIENTATION_UNKNOWN -> "flat"
                        deg in 65..115 -> "left"
                        deg in 245..295 -> "right"
                        deg >= 340 || deg <= 20 -> "portrait"
                        else -> tilt
                    }
                    if (next != tilt) {
                        tilt = next
                        emit()
                    }
                }
            }.also { if (it.canDetectOrientation()) it.enable() }
        }

        private fun emit() {
            JsEvents.send("deepBedside", JSONObject().put("charging", charging).put("tilt", tilt).toString())
        }
    }
}
