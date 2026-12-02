package com.deep.music.modules

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.deep.music.update.ApkInstaller
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext
import org.json.JSONObject
import java.io.File

/**
 * Aggiornamenti dell'APK dall'app, senza passare dal browser: il motore
 * scarica e verifica il file, qui lo si installa con il PackageInstaller di
 * Android. Dopo il primo aggiornamento fatto così Deep diventa l'«installatore»
 * di se stessa e, da Android 12, gli aggiornamenti successivi non chiedono più
 * conferma.
 */
class DeepUpdateModule(context: Context) : LynxModule(context) {
    private val ctx: Context get() = (mContext as? LynxContext)?.context ?: mContext

    /** callback(json): { canInstall, silent } */
    @LynxMethod
    fun status(callback: Callback) {
        callback.invoke(
            JSONObject()
                .put("canInstall", ApkInstaller.canInstall(ctx))
                .put("silent", ApkInstaller.silent(ctx))
                .toString(),
        )
    }

    /** Impostazione di sistema «Installa app sconosciute» per Deep (serve una volta sola). */
    @LynxMethod
    fun allowInstalls() {
        val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** Installa l'APK scaricato dal motore (percorso nella cartella dell'app). */
    @LynxMethod
    fun install(path: String) {
        ApkInstaller.install(ctx.applicationContext, File(path))
    }
}
