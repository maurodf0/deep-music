package com.deep.music

import android.content.Context
import com.lynx.tasm.provider.AbsTemplateProvider
import java.io.File

/**
 * Carica l'interfaccia (main.lynx.bundle). Se il motore ha attivato un
 * aggiornamento scaricato (firma e hash verificati da android/node/main.mjs),
 * in <files>/ota/ui.path c'è il percorso del bundle nuovo; altrimenti si usa
 * quello dentro l'APK.
 */
class AssetTemplateProvider(context: Context) : AbsTemplateProvider() {
    private val ctx = context.applicationContext
    override fun loadTemplate(uri: String, callback: Callback) {
        Thread {
            try {
                callback.onSuccess(updatedBundle(uri) ?: ctx.assets.open(uri).use { it.readBytes() })
            } catch (e: Exception) {
                callback.onFailed(e.message ?: "errore")
            }
        }.start()
    }

    private fun updatedBundle(uri: String): ByteArray? = runCatching {
        if (uri != "main.lynx.bundle") return null
        val pointer = File(ctx.filesDir, "ota/ui.path")
        if (!pointer.exists()) return null
        val file = File(pointer.readText().trim())
        val ota = File(ctx.filesDir, "ota").canonicalPath + File.separator
        if (!file.canonicalPath.startsWith(ota) || !file.isFile) return null
        file.readBytes()
    }.getOrNull()
}
