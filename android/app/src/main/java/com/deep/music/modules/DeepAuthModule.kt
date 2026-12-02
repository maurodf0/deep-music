package com.deep.music.modules

import android.content.Context
import android.content.Intent
import com.deep.music.LoginActivity
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext

/** Accesso con l'account Google (YouTube Music) tramite pagina di login ufficiale. */
class DeepAuthModule(context: Context) : LynxModule(context) {
    private val ctx: Context get() = (mContext as? LynxContext)?.context ?: mContext

    /** callback(cookie) — stringa vuota se annullato. */
    @LynxMethod
    fun login(callback: Callback) {
        LoginActivity.pending = { cookie -> callback.invoke(cookie) }
        ctx.startActivity(Intent(ctx, LoginActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    @LynxMethod
    fun logout() = LoginActivity.clearCookies()
}
