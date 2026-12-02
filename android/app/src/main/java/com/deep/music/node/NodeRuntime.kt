package com.deep.music.node

import android.content.Context
import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Motore Deep (YouTube Music, stream, testi, traduzioni, stato) in Node.js
 * incorporato. Dall'esterno del telefono risponde solo lo stream per il
 * Chromecast; in locale ogni richiesta API richiede ENGINE_KEY.
 * Node può essere avviato una sola volta per processo.
 */
object NodeRuntime {
    const val PORT = 8787
    const val BASE = "http://127.0.0.1:$PORT"

    /** youtube.com ora risponde con ~18 KB di header (cookie, origin-trial): oltre i
     *  16 KB di default di Node, fetch fallisce con UND_ERR_HEADERS_OVERFLOW e la
     *  sessione InnerTube non parte (niente stream: ERROR_CODE_IO_BAD_HTTP_STATUS). */
    private const val HEADER_FLAG = "--max-http-header-size=65536"
    /** token casuale per lo stream verso il Chromecast (cambia a ogni avvio) */
    val CAST_TOKEN: String = java.util.UUID.randomUUID().toString().replace("-", "")
    /** chiave di sessione per interfaccia e servizi nativi (cambia a ogni avvio) */
    val ENGINE_KEY: String = java.util.UUID.randomUUID().toString().replace("-", "") +
        java.util.UUID.randomUUID().toString().replace("-", "")

    @Volatile private var started = false

    init {
        System.loadLibrary("node")
        System.loadLibrary("native-lib")
    }

    private external fun startNode(arguments: Array<String>): Int

    @Synchronized
    fun ensureStarted(context: Context) {
        if (started) return
        started = true
        val app = context.applicationContext
        val project = File(app.filesDir, "nodejs-project")
        copyAssetsIfNeeded(app, project)
        val secret = SecretKeys.engineSecret(app)
        Thread(null, {
            Log.i("DeepNode", "avvio motore")
            val code = startNode(arrayOf("node", HEADER_FLAG, File(project, "main.mjs").absolutePath, app.filesDir.absolutePath,
                java.util.TimeZone.getDefault().id, CAST_TOKEN, ENGINE_KEY, secret))
            Log.e("DeepNode", "motore terminato ($code)")
        }, "deep-node", 8L * 1024 * 1024).start()
    }

    private fun copyAssetsIfNeeded(context: Context, dir: File) {
        val stamp = File(dir, ".version")
        val version = context.packageManager.getPackageInfo(context.packageName, 0).let {
            "${it.longVersionCode}-${it.lastUpdateTime}"
        }
        if (stamp.exists() && stamp.readText() == version) return
        dir.deleteRecursively()
        dir.mkdirs()
        for (name in context.assets.list("nodejs-project").orEmpty()) {
            context.assets.open("nodejs-project/$name").use { input ->
                File(dir, name).outputStream().use { input.copyTo(it) }
            }
        }
        stamp.writeText(version)
    }

    private val probe = OkHttpClient.Builder()
        .connectTimeout(400, TimeUnit.MILLISECONDS)
        .readTimeout(1, TimeUnit.SECONDS)
        .build()

    /** Attende che il motore risponda (bloccante: chiamare fuori dal main thread). */
    fun awaitReady(timeoutMs: Long = 20_000): Boolean {
        val end = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < end) {
            try {
                probe.newCall(Request.Builder().url("$BASE/health").build()).execute().use {
                    if (it.isSuccessful) return true
                }
            } catch (_: Exception) {
            }
            Thread.sleep(150)
        }
        return false
    }
}
