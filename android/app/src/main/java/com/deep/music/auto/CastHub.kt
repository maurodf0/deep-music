package com.deep.music.auto

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.cast.CastPlayer
import androidx.media3.cast.SessionAvailabilityListener
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.mediarouter.media.MediaRouteSelector
import androidx.mediarouter.media.MediaRouter
import com.deep.music.JsEvents
import com.deep.music.node.NodeRuntime
import com.google.android.gms.cast.framework.CastContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * Chromecast: elenco dispositivi (mostrato dall'interfaccia Deep), passaggio
 * della riproduzione al CastPlayer e ritorno al telefono alla disconnessione.
 * Il Chromecast scarica l'audio dal motore del telefono sulla rete locale.
 */
@OptIn(UnstableApi::class)
object CastHub {
    private var ctx: CastContext? = null
    private var cast: CastPlayer? = null
    private var router: MediaRouter? = null
    private var selector: MediaRouteSelector? = null
    private val main = Handler(Looper.getMainLooper())
    private var scanning = false

    val isCasting: Boolean get() = cast?.isCastSessionAvailable == true

    fun init(context: Context) {
        if (ctx != null) return
        try {
            ctx = CastContext.getSharedInstance(context.applicationContext)
        } catch (e: Exception) {
            return // Google Play Services assenti: niente Cast
        }
        router = MediaRouter.getInstance(context.applicationContext)
        selector = ctx!!.mergedSelector
        cast = CastPlayer(ctx!!).apply {
            setSessionAvailabilityListener(object : SessionAvailabilityListener {
                override fun onCastSessionAvailable() = moveToCast()
                override fun onCastSessionUnavailable() = moveToPhone()
            })
        }
    }

    private fun lanIp(): String? = NetworkInterface.getNetworkInterfaces().toList()
        .filter { it.isUp && !it.isLoopback }
        .flatMap { it.inetAddresses.toList() }
        .firstOrNull { it is Inet4Address && !it.isLoopbackAddress }?.hostAddress

    /** URL locale → URL raggiungibile dal Chromecast (con token). */
    private fun castable(item: MediaItem): MediaItem {
        val uri = item.localConfiguration?.uri?.toString() ?: return item
        val id = uri.substringAfterLast("/api/stream/").substringBefore('?')
        val ip = lanIp() ?: return item
        return item.buildUpon()
            .setUri("http://$ip:${NodeRuntime.PORT}/cast/${NodeRuntime.CAST_TOKEN}/$id")
            .setMimeType("audio/mp4")
            .build()
    }

    private fun moveToCast() {
        val c = cast ?: return
        val local = PlayerHub.exo
        val item = local.currentMediaItem
        val pos = local.currentPosition
        val playing = local.playWhenReady
        local.pause()
        PlayerHub.swapTo(c)
        if (item != null) {
            c.setMediaItem(castable(item), pos)
            c.playWhenReady = playing
            c.prepare()
        }
        emitStatus()
    }

    private fun moveToPhone() {
        val c = cast ?: return
        val item = c.currentMediaItem
        val pos = c.currentPosition
        val playing = c.playWhenReady
        val local = PlayerHub.exo
        PlayerHub.swapTo(local)
        if (item != null) {
            val id = item.mediaId
            val localItem = item.buildUpon().setUri(Bridge.streamUrl(AutoTree.videoId(id))).build()
            local.setMediaItem(localItem, pos)
            local.prepare()
            local.playWhenReady = playing
        }
        emitStatus()
    }

    fun load(item: MediaItem, meta: JSONObject, autoplay: Boolean) {
        val c = cast ?: return
        c.setMediaItem(castable(item))
        c.prepare()
        c.playWhenReady = autoplay
    }

    /* ------------------------------------------- elenco dispositivi per JS */

    private val callback = object : MediaRouter.Callback() {
        override fun onRouteAdded(r: MediaRouter, route: MediaRouter.RouteInfo) = emitStatus()
        override fun onRouteRemoved(r: MediaRouter, route: MediaRouter.RouteInfo) = emitStatus()
        override fun onRouteChanged(r: MediaRouter, route: MediaRouter.RouteInfo) = emitStatus()
        override fun onRouteSelected(r: MediaRouter, route: MediaRouter.RouteInfo, reason: Int) = emitStatus()
    }

    fun startScan() = main.post {
        val r = router ?: return@post emitStatus()
        if (!scanning) r.addCallback(selector!!, callback, MediaRouter.CALLBACK_FLAG_PERFORM_ACTIVE_SCAN)
        scanning = true
        emitStatus()
    }

    fun stopScan() = main.post {
        router?.removeCallback(callback)
        scanning = false
    }

    fun select(routeId: String) = main.post {
        val r = router ?: return@post
        r.routes.firstOrNull { it.id == routeId }?.let { r.selectRoute(it) }
    }

    fun disconnect() = main.post {
        router?.unselect(MediaRouter.UNSELECT_REASON_DISCONNECTED)
        emitStatus()
    }

    fun emitStatus() {
        val r = router
        val routes = JSONArray()
        var device: String? = null
        if (r != null && selector != null) {
            for (route in r.routes) {
                if (route.isDefaultOrBluetooth || !route.matchesSelector(selector!!) || !route.isEnabled) continue
                routes.put(JSONObject().put("id", route.id).put("name", route.name).put("description", route.description ?: ""))
                if (route.isSelected) device = route.name
            }
        }
        JsEvents.send(
            "deepCast",
            JSONObject()
                .put("available", ctx != null)
                .put("casting", isCasting)
                .put("device", device ?: JSONObject.NULL)
                .put("routes", routes)
                .toString(),
        )
    }
}
