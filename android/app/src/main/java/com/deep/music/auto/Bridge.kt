package com.deep.music.auto

import com.deep.music.node.NodeRuntime
import okhttp3.OkHttpClient
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/** Client del motore locale per il servizio nativo (Android Auto, coda in background). */
object Bridge {
    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(3, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    private fun get(path: String): String {
        NodeRuntime.awaitReady(15_000)
        http.newCall(Request.Builder().url(NodeRuntime.BASE + path).header("x-deep-key", NodeRuntime.ENGINE_KEY).build()).execute().use {
            if (!it.isSuccessful) throw IllegalStateException("HTTP ${it.code} $path")
            return it.body!!.string()
        }
    }

    private fun send(method: String, path: String, json: String) {
        NodeRuntime.awaitReady(15_000)
        val body = json.toRequestBody("application/json".toMediaType())
        http.newCall(Request.Builder().url(NodeRuntime.BASE + path).header("x-deep-key", NodeRuntime.ENGINE_KEY).method(method, body).build()).execute().use {
            if (!it.isSuccessful) throw IllegalStateException("HTTP ${it.code} $path")
        }
    }

    fun obj(path: String) = JSONObject(get(path))
    fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")
    fun streamUrl(id: String) = "${NodeRuntime.BASE}/api/stream/$id"

    fun home() = obj("/api/home")
    fun explore() = obj("/api/explore")
    fun mood(id: String) = obj("/api/mood/${enc(id)}")
    fun search(q: String) = obj("/api/search?q=${enc(q)}")
    fun album(id: String) = obj("/api/album/${enc(id)}")
    fun playlist(id: String) = obj("/api/playlist/${enc(id)}")
    fun artist(id: String) = obj("/api/artist/${enc(id)}")
    fun radio(id: String): JSONArray = JSONObject("{\"t\":${get("/api/radio/${enc(id)}")}}").let { w ->
        when (val t = w.get("t")) {
            is JSONArray -> t
            is JSONObject -> t.optJSONArray("tracks") ?: JSONArray()
            else -> JSONArray()
        }
    }
    fun saveState(key: String, value: JSONObject) = send("PUT", "/api/state/$key", value.toString())
    fun post(path: String, json: JSONObject) = send("POST", path, json.toString())

    /** Stato salvato dall'app (libreria, cronologia, preferenze). */
    fun state(key: String): Any? = obj("/api/state/$key").opt("value")
}
