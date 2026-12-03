package com.deep.music.modules

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.deep.music.MainActivity
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.tasm.behavior.LynxContext
import org.json.JSONObject

/** Condivisione di sistema, appunti, apertura link e tasto indietro. */
class DeepShareModule(context: Context) : LynxModule(context) {
    private val ctx: Context get() = (mContext as? LynxContext)?.context ?: mContext

    @LynxMethod
    fun share(payload: String) {
        val p = runCatching { JSONObject(payload) }.getOrDefault(JSONObject())
        val text = listOf(p.optString("text"), p.optString("url")).filter { it.isNotBlank() }.joinToString("\n")
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, p.optString("title"))
            putExtra(Intent.EXTRA_TEXT, text)
        }
        ctx.startActivity(Intent.createChooser(send, p.optString("title").ifEmpty { "Condividi" }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    @LynxMethod
    fun copy(text: String) {
        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("Deep", text))
    }

    @LynxMethod
    fun openUrl(url: String) {
        ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /**
     * Condivide come immagine ciò che è sullo schermo (es. il riepilogo annuale).
     * `cropTop`/`cropBottom` in dp tolgono barre di stato e comandi.
     */
    @LynxMethod
    fun shareScreen(title: String, cropTop: Double, cropBottom: Double) {
        val act = ctx as? MainActivity ?: return
        act.runOnUiThread {
            val window = act.window
            val view = window.decorView
            val full = android.graphics.Bitmap.createBitmap(view.width, view.height, android.graphics.Bitmap.Config.ARGB_8888)
            android.view.PixelCopy.request(window, full, { result ->
                if (result != android.view.PixelCopy.SUCCESS) return@request
                val d = act.resources.displayMetrics.density
                val top = (cropTop * d).toInt().coerceIn(0, full.height / 2)
                val bottom = (cropBottom * d).toInt().coerceIn(0, full.height / 2)
                val img = android.graphics.Bitmap.createBitmap(full, 0, top, full.width, full.height - top - bottom)
                val dir = java.io.File(act.cacheDir, "share").apply { mkdirs() }
                val file = java.io.File(dir, "deep-${System.currentTimeMillis()}.png")
                file.outputStream().use { img.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
                val uri = androidx.core.content.FileProvider.getUriForFile(act, "com.deep.music.files", file)
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "image/png"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_TEXT, title)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                act.startActivity(Intent.createChooser(send, title))
            }, android.os.Handler(android.os.Looper.getMainLooper()))
        }
    }

    /**
     * Card di condivisione disegnata dall'app (niente screenshot): copertina,
     * titolo nel carattere di Deep, colori della copertina, riga del marchio.
     * Si condivide l'immagine insieme al testo con il link.
     * payload: { kind, label, title, subtitle, artwork, text, bg, deep, accent, round, lines[] }
     */
    @LynxMethod
    fun shareCard(payload: String) {
        val p = runCatching { JSONObject(payload) }.getOrDefault(JSONObject())
        Thread {
            try {
                val file = DeepCard.render(ctx, p)
                val uri = androidx.core.content.FileProvider.getUriForFile(ctx, "com.deep.music.files", file)
                val text = listOf(p.optString("text"), p.optString("url")).filter { it.isNotBlank() }.joinToString("\n")
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "image/png"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_TEXT, text)
                    clipData = ClipData.newRawUri("Deep", uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                ctx.startActivity(Intent.createChooser(send, p.optString("title").ifEmpty { "Condividi" }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) {
                android.util.Log.w("Deep", "card non disegnata, condivido il testo", e)
                share(payload)
            }
        }.start()
    }

    /**
     * Card animata: video 9:16 con la copertina in movimento e (per i brani)
     * un pezzo della canzone. Avanzamento e esito arrivano all'app con
     * l'evento "deepCardVideo" { phase: progress|done|error, p }.
     * payload: come shareCard + { audioId, audioStart }
     */
    @LynxMethod
    fun shareVideo(payload: String) {
        val p = runCatching { JSONObject(payload) }.getOrDefault(JSONObject())
        fun emit(o: JSONObject) = com.deep.music.JsEvents.send("deepCardVideo", o.toString())
        Thread {
            try {
                val file = try {
                    DeepCardVideo.render(ctx, p) { emit(JSONObject().put("phase", "progress").put("p", it.toDouble())) }
                } catch (e: Exception) {
                    // senza audio (formato non copiabile): si riprova solo con il video
                    if (p.optString("audioId").isBlank()) throw e
                    android.util.Log.w("Deep", "card video con audio non riuscita, riprovo senza", e)
                    p.remove("audioId")
                    DeepCardVideo.render(ctx, p) { emit(JSONObject().put("phase", "progress").put("p", it.toDouble())) }
                }
                emit(JSONObject().put("phase", "done"))
                val uri = androidx.core.content.FileProvider.getUriForFile(ctx, "com.deep.music.files", file)
                val text = listOf(p.optString("text"), p.optString("url")).filter { it.isNotBlank() }.joinToString("\n")
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "video/mp4"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_TEXT, text)
                    clipData = ClipData.newRawUri("Deep", uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                ctx.startActivity(Intent.createChooser(send, p.optString("title").ifEmpty { "Condividi" }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Throwable) {
                android.util.Log.w("Deep", "card video non riuscita", e)
                emit(JSONObject().put("phase", "error").put("error", e.message ?: "errore"))
            }
        }.start()
    }

    /**
     * Impostazione di sistema "Apri link supportati": da Android 12 i link di
     * music.youtube.com si aprono in Deep solo se l'utente lo abilita qui.
     */
    @LynxMethod
    fun openLinkSettings() {
        val pkg = Uri.parse("package:${ctx.packageName}")
        val intent = if (android.os.Build.VERSION.SDK_INT >= 31) Intent(android.provider.Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS, pkg)
        else Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** Permesso notifiche: chiesto a guida iniziale finita, non all'avvio. */
    @LynxMethod
    fun askNotifications() {
        (ctx as? MainActivity)?.runOnUiThread { (ctx as MainActivity).askNotifications() }
    }

    /**
     * Vibrazione leggera di sistema (rispetta l'impostazione «Vibrazione al
     * tocco» del telefono, nessun permesso). `kind`: tap, like, tick, grab, off.
     */
    @LynxMethod
    fun haptic(kind: String) {
        val act = ctx as? MainActivity ?: return
        act.runOnUiThread {
            val v = act.window?.decorView ?: return@runOnUiThread
            val sdk = android.os.Build.VERSION.SDK_INT
            val c = when (kind) {
                "like" -> if (sdk >= 30) android.view.HapticFeedbackConstants.CONFIRM else android.view.HapticFeedbackConstants.LONG_PRESS
                "off" -> if (sdk >= 30) android.view.HapticFeedbackConstants.REJECT else android.view.HapticFeedbackConstants.VIRTUAL_KEY
                "tick" -> if (sdk >= 34) android.view.HapticFeedbackConstants.SEGMENT_TICK else android.view.HapticFeedbackConstants.CLOCK_TICK
                "grab" -> if (sdk >= 30) android.view.HapticFeedbackConstants.GESTURE_START else android.view.HapticFeedbackConstants.LONG_PRESS
                else -> android.view.HapticFeedbackConstants.VIRTUAL_KEY
            }
            v.performHapticFeedback(c)
        }
    }

    /** Nessuna schermata da chiudere: l'app va in background (la musica continua). */
    @LynxMethod
    fun background() {
        (ctx as? MainActivity)?.runOnUiThread { (ctx as MainActivity).moveToBack() }
    }

    /** Riapre l'app da capo (dopo un aggiornamento: motore e interfaccia nuovi). */
    @LynxMethod
    fun restartApp() {
        val act = ctx as? MainActivity ?: return
        act.runOnUiThread { com.deep.music.RestartActivity.restart(act) }
    }
}
