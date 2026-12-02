package com.deep.music.modules

import android.content.Context
import com.deep.music.auto.CastHub
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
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
}
