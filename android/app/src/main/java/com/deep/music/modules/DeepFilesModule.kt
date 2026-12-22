package com.deep.music.modules

import android.content.Context
import com.deep.music.MainActivity
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext

/**
 * File scelti dall'utente con il selettore di sistema (nessun permesso):
 * - `pick(cb)`: copia il file nella cartella temporanea del motore e ne
 *   restituisce il nome, "" se annullato;
 * - `save(name, cb)`: salva dove vuole l'utente un file preparato dal motore
 *   nella stessa cartella; "ok" oppure "";
 * - `importInBackground()`: l'importazione continua ad app chiusa (ImportService).
 */
class DeepFilesModule(context: Context) : LynxModule(context) {
    private val act: MainActivity? get() = ((mContext as? LynxContext)?.context ?: mContext) as? MainActivity

    @LynxMethod
    fun pick(callback: Callback) {
        val a = act ?: return callback.invoke("")
        a.runOnUiThread { a.pickFile { callback.invoke(it) } }
    }

    @LynxMethod
    fun importInBackground() {
        act?.let { com.deep.music.ImportService.start(it) }
    }

    @LynxMethod
    fun save(name: String, callback: Callback) {
        val a = act ?: return callback.invoke("")
        a.runOnUiThread { a.saveFile(name) { callback.invoke(it) } }
    }
}
