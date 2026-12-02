package com.deep.music

import com.lynx.jsbridge.network.HttpRequest
import com.lynx.jsbridge.network.HttpResponse
import com.lynx.jsbridge.network.HttpStreamingDelegate
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.service.http.LynxHttpService
import com.lynx.tasm.service.ILynxHttpService
import com.lynx.tasm.service.LynxHttpRequestCallback
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Headers
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * fetch() dell'interfaccia. Il servizio standard di Lynx usa un OkHttpClient
 * con 10 secondi di attesa massima: le richieste lente al motore (prima Home
 * dopo l'avvio, download di un aggiornamento) fallivano con «Errore 499».
 * Qui l'attesa la decide l'interfaccia (ogni chiamata ha già il suo limite).
 */
object DeepHttpService : ILynxHttpService {
    /** codice che Lynx usa per «richiesta non riuscita» */
    private const val FAILED = 499

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(5, TimeUnit.MINUTES)
        .writeTimeout(5, TimeUnit.MINUTES)
        .build()

    override fun request(request: HttpRequest, callback: LynxHttpRequestCallback) {
        val response = HttpResponse().apply {
            url = request.url
            statusCode = FAILED
        }
        val call = try {
            client.newCall(build(request))
        } catch (e: Exception) {
            response.statusText = e.toString()
            callback.invoke(response)
            return
        }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                response.statusText = e.toString()
                callback.invoke(response)
            }

            override fun onResponse(call: Call, res: Response) {
                res.use {
                    try {
                        response.statusCode = it.code
                        response.statusText = it.message
                        response.httpHeaders = headers(it.headers)
                        response.httpBody = it.body?.bytes() ?: ByteArray(0)
                    } catch (e: IOException) {
                        response.statusCode = FAILED
                        response.statusText = e.toString()
                    }
                }
                callback.invoke(response)
            }
        })
    }

    /** lo streaming non lo usiamo: resta quello di Lynx */
    override fun requestStreaming(request: HttpRequest, callback: LynxHttpRequestCallback, delegate: HttpStreamingDelegate) =
        LynxHttpService.requestStreaming(request, callback, delegate)

    private fun build(request: HttpRequest): Request {
        val method = request.httpMethod?.uppercase() ?: "GET"
        val body = if (method == "GET" || method == "HEAD") null else (request.httpBody ?: ByteArray(0)).toRequestBody()
        val b = Request.Builder().url(request.url).method(method, body)
        request.httpHeaders?.forEach { (k, v) -> if (k != null && v != null) b.addHeader(k.toString(), v.toString()) }
        return b.build()
    }

    private fun headers(h: Headers): JavaOnlyMap {
        val out = JavaOnlyMap()
        for ((name, values) in h.toMultimap()) out[name] = values.joinToString(", ")
        return out
    }
}
