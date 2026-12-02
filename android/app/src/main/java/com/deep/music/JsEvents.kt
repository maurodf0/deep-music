package com.deep.music

import android.os.Handler
import android.os.Looper
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.tasm.LynxView
import java.lang.ref.WeakReference

/** Eventi nativo → JS (GlobalEventEmitter di Lynx). */
object JsEvents {
    private var view: WeakReference<LynxView>? = null
    private val main = Handler(Looper.getMainLooper())

    fun attach(v: LynxView) { view = WeakReference(v) }
    fun detach(v: LynxView) { if (view?.get() === v) view = null }
    val isAlive: Boolean get() = view?.get() != null

    fun send(name: String, json: String) {
        main.post { view?.get()?.sendGlobalEvent(name, JavaOnlyArray.of(json)) }
    }
}
