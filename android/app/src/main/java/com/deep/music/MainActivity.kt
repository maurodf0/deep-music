package com.deep.music

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import android.speech.RecognizerIntent
import org.json.JSONObject
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.deep.music.auto.PlaybackService
import com.deep.music.node.NodeRuntime
import com.google.common.util.concurrent.ListenableFuture
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder
import com.lynx.xelement.XElementBehaviors

class MainActivity : ComponentActivity() {
    private var lynxView: LynxView? = null
    private var controller: ListenableFuture<MediaController>? = null
    private var splashView: SplashView? = null
    /** link con cui l'app è stata aperta (tocco su un link o «Condividi → Deep») */
    private var pendingLink: String? = null
    private var startedAt = 0L
    private var insetsTop = 0f
    private var insetsBottom = 0f
    private var keyboardH = 0f

    private fun linkFrom(i: Intent?): String? {
        i ?: return null
        // riaperta dalle app recenti: Android ripassa il link con cui era partita,
        // che è già stato aperto (riaprirebbe inviti e fogli mai chiesti)
        if (i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        return when (i.action) {
            Intent.ACTION_VIEW -> i.dataString
            Intent.ACTION_SEND -> i.getStringExtra(Intent.EXTRA_TEXT)?.let { Regex("https?://\\S+").find(it)?.value }
            else -> null
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link = linkFrom(intent) ?: return
        // interfaccia già pronta: lo riceve come evento; altrimenti lo legge all'avvio
        if (JsEvents.isAlive) JsEvents.send("deepLink", link) else pendingLink = link
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // la notifica «Deep è aggiornata» non serve più: l'app è aperta
        runCatching { getSystemService(android.app.NotificationManager::class.java).cancel(com.deep.music.update.ApkInstaller.NOTIFY_ID) }
        // schermata ricreata dal sistema (app rimasta in memoria): il link era già stato aperto
        pendingLink = if (savedInstanceState == null) linkFrom(intent) else null
        // consumato: se Android ricrea la schermata non lo ripassa di nuovo
        if (pendingLink != null) setIntent(Intent(intent).setAction(Intent.ACTION_MAIN).setData(null).apply { removeExtra(Intent.EXTRA_TEXT) })
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = false

        val root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#07070B")) }
        setContentView(root)
        // animazione di avvio sopra a tutto, finché l'interfaccia non è pronta
        val splash = SplashView(this)
        root.addView(splash, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        splashView = splash
        startedAt = System.currentTimeMillis()

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val d = resources.displayMetrics.density
            insetsTop = bars.top / d
            insetsBottom = bars.bottom / d
            lynxView?.updateGlobalProps(globalProps())
            // tastiera: l'interfaccia solleva i drawer (la finestra non si ridimensiona da sola)
            val kb = maxOf(0, (insets.getInsets(WindowInsetsCompat.Type.ime()).bottom - bars.bottom)) / d
            if (kb != keyboardH) {
                keyboardH = kb
                if (JsEvents.isAlive) JsEvents.send("deepKeyboard", "{\"h\":${kb.toInt()}}")
            }
            insets
        }

        // il permesso per le notifiche lo chiede l'interfaccia (askNotifications) a guida finita,
        // così non copre il benvenuto al primo avvio

        // Avvia l'interfaccia appena il motore locale risponde.
        Thread {
            NodeRuntime.awaitReady()
            runOnUiThread { if (!isFinishing) startLynx(root) }
        }.start()
    }

    private fun globalProps(): Map<String, Any> = mapOf(
        "safeAreaTop" to insetsTop.toDouble(),
        "safeAreaBottom" to insetsBottom.toDouble(),
        "bridgeUrl" to NodeRuntime.BASE,
        "engineKey" to NodeRuntime.ENGINE_KEY,
        "standalone" to true,
        "link" to (pendingLink ?: ""),
        "appVersion" to (packageManager.getPackageInfo(packageName, 0).versionName ?: ""),
    )

    private fun startLynx(root: FrameLayout) {
        val view = LynxViewBuilder()
            .addBehaviors(XElementBehaviors().create())
            .setTemplateProvider(AssetTemplateProvider(this))
            .build(this)
        view.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT,
        )
        view.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        view.defaultFocusHighlightEnabled = false
        view.isFocusableInTouchMode = false
        root.addView(view, 0)
        lynxView = view
        // il logo resta almeno il tempo della sua animazione, poi si dissolve
        val wait = maxOf(600L, (splashView?.minDurationMs ?: 0L) - (System.currentTimeMillis() - startedAt))
        root.postDelayed({
            splashView?.dismiss {
                root.removeView(splashView)
                splashView = null
            }
        }, wait)
        JsEvents.attach(view)
        view.updateGlobalProps(globalProps())
        view.renderTemplateUrl("main.lynx.bundle", "")
    }

    override fun onStart() {
        super.onStart()
        // Collega la sessione multimediale: notifica, lock screen, cuffie, Android Auto.
        val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
        controller = MediaController.Builder(this, token).buildAsync()
        lynxView?.onEnterForeground()
    }

    override fun onStop() {
        lynxView?.onEnterBackground()
        controller?.let { MediaController.releaseFuture(it) }
        controller = null
        super.onStop()
    }

    /** Chiede il permesso per le notifiche del player (Android 13+), se manca. */
    fun askNotifications() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }

    /** di ritorno da Impostazioni (es. permesso di installare gli aggiornamenti) */
    override fun onResume() {
        super.onResume()
        JsEvents.send("deepResume", "{}")
    }

    override fun onDestroy() {
        lynxView?.let { JsEvents.detach(it); it.destroy() }
        lynxView = null
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Il "indietro" lo gestisce l'app (router); se non c'è nulla da chiudere va in background.
        if (JsEvents.isAlive) JsEvents.send("deepBack", "{}") else super.onBackPressed()
    }

    fun moveToBack() = moveTaskToBack(true)

    /* ------------------------------------------------ voce e microfono */
    private val speech = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val text = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        val out = JSONObject()
        if (!text.isNullOrBlank()) out.put("text", text) else out.put("error", if (r.resultCode == RESULT_CANCELED) "cancel" else "none")
        JsEvents.send("deepVoice", out.toString())
    }

    /** Ricerca a voce: il riconoscimento vocale di sistema (Google), in italiano. */
    fun startVoice() {
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, java.util.Locale.getDefault().toLanguageTag())
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Cosa vuoi ascoltare?")
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        runCatching { speech.launch(i) }.onFailure { JsEvents.send("deepVoice", "{\"error\":\"unavailable\"}") }
    }

    /* ------------------------------------------------------------- file */
    /** cartella temporanea del motore (TMPDIR in android/node/main.mjs) */
    private val engineTmp get() = java.io.File(filesDir, "tmp").apply { mkdirs() }
    private var picked: ((String) -> Unit)? = null
    private val picker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val done = picked ?: return@registerForActivityResult
        picked = null
        if (uri == null) return@registerForActivityResult done("")
        Thread {
            val out = java.io.File(engineTmp, "import-${System.currentTimeMillis()}")
            val name = runCatching {
                contentResolver.openInputStream(uri)!!.use { i -> out.outputStream().use { i.copyTo(it) } }
                out.name
            }.getOrElse { out.delete(); "" }
            runOnUiThread { done(name) }
        }.start()
    }

    fun pickFile(done: (String) -> Unit) {
        picked?.invoke("")
        picked = done
        // i file scaricati dal browser arrivano con i tipi più vari
        runCatching { picker.launch(arrayOf("*/*")) }.onFailure { picked = null; done("") }
    }

    private var saving: Pair<java.io.File, (String) -> Unit>? = null
    private val saver = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val (file, done) = saving ?: return@registerForActivityResult
        saving = null
        if (uri == null) { file.delete(); return@registerForActivityResult done("") }
        Thread {
            val ok = runCatching { contentResolver.openOutputStream(uri, "wt")!!.use { o -> file.inputStream().use { it.copyTo(o) } } }.isSuccess
            file.delete()
            runOnUiThread { done(if (ok) "ok" else "") }
        }.start()
    }

    fun saveFile(name: String, done: (String) -> Unit) {
        val file = java.io.File(engineTmp, java.io.File(name).name)
        if (!file.isFile) return done("")
        saving = file to done
        runCatching { saver.launch(file.name) }.onFailure { saving = null; done("") }
    }

    private var hearSeconds = 8
    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) SongEar.record(cacheDir, hearSeconds) else JsEvents.send("deepHeard", "{\"error\":\"permission\"}")
    }

    /** Riconosci il brano: qualche secondo dal microfono (chiede il permesso la prima volta). */
    fun startHearing(seconds: Int) {
        hearSeconds = seconds
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) SongEar.record(cacheDir, seconds)
        else micPermission.launch(Manifest.permission.RECORD_AUDIO)
    }

    fun stopHearing() = SongEar.cancel()
}
