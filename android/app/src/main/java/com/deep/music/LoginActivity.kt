package com.deep.music

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity

/**
 * Login Google nella pagina ufficiale. A login completato (redirect su
 * music.youtube.com con cookie SAPISID) il cookie passa al motore locale,
 * che lo usa per Home personalizzata, cronologia, Mi piace e playlist.
 * La password non passa mai dall'app.
 */
class LoginActivity : ComponentActivity() {
    companion object {
        var pending: ((String) -> Unit)? = null
        private const val START =
            "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=" +
                "https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F"

        fun clearCookies() {
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
        }
    }

    private var done = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#0B0B10"))
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
                if (!url.startsWith("https://music.youtube.com")) return
                val cookie = CookieManager.getInstance().getCookie("https://music.youtube.com") ?: return
                if ("SAPISID" in cookie) finishWith(cookie)
            }
        }
        setContentView(web)
        web.loadUrl(START)
    }

    private fun finishWith(cookie: String) {
        if (done) return
        done = true
        pending?.invoke(cookie)
        pending = null
        finish()
    }

    override fun onDestroy() {
        if (!done) pending?.invoke("")
        pending = null
        super.onDestroy()
    }
}
