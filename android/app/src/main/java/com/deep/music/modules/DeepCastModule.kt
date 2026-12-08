package com.deep.music.modules

import android.content.Context
import com.deep.music.auto.CastHub
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext

/** Chromecast: lo stato arriva a JS con l'evento globale "deepCast". */
class DeepCastModule(context: Context) : LynxModule(context) {
    init {
        CastHub.init((context as? LynxContext)?.context ?: context)
    }

    @LynxMethod fun startScan() = CastHub.startScan()
    @LynxMethod fun stopScan() = CastHub.stopScan()
    @LynxMethod fun select(routeId: String) = CastHub.select(routeId)
    @LynxMethod fun disconnect() = CastHub.disconnect()

    /** indirizzo del telefono sul Wi-Fi (per la TV), "" se non c'è */
    @LynxMethod fun lanIp(callback: Callback) {
        callback.invoke(try { CastHub.lanIp() ?: "" } catch (_: Exception) { "" })
    }
}
