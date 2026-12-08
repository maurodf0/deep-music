package com.deep.music.modules

import android.content.Context
import com.deep.music.MainActivity
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.tasm.behavior.LynxContext

/**
 * Voce e microfono:
 * - `listen()`: ricerca a voce con il riconoscimento di sistema; il testo
 *   arriva come evento «deepVoice» { text } oppure { error }.
 * - `hear(seconds)`: registra qualche secondo dal microfono per riconoscere
 *   il brano che sta suonando intorno; evento «deepHeard» { state } durante
 *   l'ascolto, poi { path } (WAV 16 kHz mono) oppure { error }.
 */
class DeepVoiceModule(context: Context) : LynxModule(context) {
    private val act: MainActivity? get() = ((mContext as? LynxContext)?.context ?: mContext) as? MainActivity

    @LynxMethod
    fun listen() {
        act?.runOnUiThread { act?.startVoice() }
    }

    @LynxMethod
    fun hear(seconds: Double) {
        act?.runOnUiThread { act?.startHearing(seconds.toInt().coerceIn(4, 15)) }
    }

    @LynxMethod
    fun stopHearing() {
        act?.stopHearing()
    }
}
