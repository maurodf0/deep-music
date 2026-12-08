package com.deep.music

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Deep su Android TV / Google TV. Mostra l'interfaccia per la TV (tv/, la
 * stessa dell'app Samsung) dagli asset: si abbina al telefono con il codice
 * di 8 caratteri e da lì usa il motore del telefono sulla stessa rete Wi-Fi
 * (bridge/src/tv.ts). Il telecomando si muove sulla pagina con le frecce;
 * Indietro e i tasti multimediali arrivano qui e si passano alla pagina.
 */
class TvActivity : Activity() {
    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        web = WebView(this).apply {
            setBackgroundColor(0xFF07070B.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            // pagina 1920 px di larghezza, adattata allo schermo
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.setSupportZoom(false)
            // pagina e caratteri sono negli asset dell'app
            settings.allowFileAccess = true
            @Suppress("DEPRECATION")
            settings.allowFileAccessFromFileURLs = true
            webViewClient = object : WebViewClient() {
                // la pagina non naviga altrove
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            }
            addJavascriptInterface(Host(), "DeepAndroid")
            isFocusable = true
            isFocusableInTouchMode = true
        }
        setContentView(web)
        web.loadUrl("file:///android_asset/tv/index.html")
        web.requestFocus()
    }

    inner class Host {
        /** «Premi di nuovo Indietro per uscire» */
        @JavascriptInterface
        fun exit() = runOnUiThread { finish() }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val name = when (event.keyCode) {
            KeyEvent.KEYCODE_BACK -> "back"
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> "toggle"
            KeyEvent.KEYCODE_MEDIA_PLAY -> "play"
            KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
            KeyEvent.KEYCODE_MEDIA_STOP -> "stop"
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "ff"
            KeyEvent.KEYCODE_MEDIA_REWIND -> "rw"
            KeyEvent.KEYCODE_MEDIA_NEXT, KeyEvent.KEYCODE_CHANNEL_UP -> "next"
            KeyEvent.KEYCODE_MEDIA_PREVIOUS, KeyEvent.KEYCODE_CHANNEL_DOWN -> "prev"
            else -> return super.dispatchKeyEvent(event)
        }
        if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) {
            web.evaluateJavascript("window.deepTvKey&&window.deepTvKey('$name')", null)
        }
        return true
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }
}
