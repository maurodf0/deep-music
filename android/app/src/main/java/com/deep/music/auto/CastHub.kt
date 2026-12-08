package com.deep.music.auto

import android.content.Context
import android.net.ConnectivityManager
import android.net.Uri
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.cast.CastPlayer
import androidx.media3.cast.SessionAvailabilityListener
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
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
    private var app: Context? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var wakeLock: PowerManager.WakeLock? = null

    val isCasting: Boolean get() = cast?.isCastSessionAvailable == true

    /** CastContext, MediaRouter e CastPlayer vanno creati sul thread principale. */
    fun init(context: Context) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            val c = context.applicationContext
            main.post { init(c) }
            return
        }
        if (ctx != null) return
        app = context.applicationContext
        // una sessione Cast già aperta (app riaperta mentre il Chromecast suona) chiama
        // subito moveToCast, che usa il player del telefono: deve esistere già
        PlayerHub.init(context.applicationContext)
        try {
            ctx = CastContext.getSharedInstance(context.applicationContext)
        } catch (e: Exception) {
            Log.w("DeepCast", "Cast non disponibile", e)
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

    /**
     * Indirizzo del telefono sulla rete del Chromecast: quello del Wi-Fi (o
     * Ethernet). Il primo indirizzo qualsiasi poteva essere quello dei dati
     * mobili o della VPN, che il Chromecast non raggiunge.
     */
    fun lanIp(): String? {
        val cm = app?.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (cm != null) {
            for (net in cm.allNetworks) {
                val caps = cm.getNetworkCapabilities(net) ?: continue
                if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && !caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) continue
                val ip = cm.getLinkProperties(net)?.linkAddresses
                    ?.map { it.address }
                    ?.firstOrNull { it is Inet4Address && !it.isLoopbackAddress }
                if (ip != null) return ip.hostAddress
            }
        }
        // ripiego: interfacce con nome da Wi-Fi/Ethernet/hotspot, mai dati mobili o VPN
        val ifaces = NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback && !it.isVirtual }
        val preferred = ifaces.filter { Regex("^(wlan|eth|ap|swlan|wifi)").containsMatchIn(it.name) }
        val others = ifaces.filterNot { Regex("^(rmnet|ccmni|tun|ppp|pdp|dummy|p2p|clat|v4-)").containsMatchIn(it.name) }
        for (group in listOf(preferred, others)) {
            group.flatMap { it.inetAddresses.toList() }
                .firstOrNull { it is Inet4Address && !it.isLoopbackAddress && !it.isLinkLocalAddress }
                ?.let { return it.hostAddress }
        }
        return null
    }

    /** Mentre il Chromecast suona, il telefono gli passa l'audio: Wi-Fi e CPU restano svegli anche a schermo spento. */
    @Suppress("DEPRECATION")
    private fun holdLocks(on: Boolean) {
        val c = app ?: return
        try {
            if (on) {
                if (wifiLock == null) {
                    val wm = c.getSystemService(Context.WIFI_SERVICE) as WifiManager
                    wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "deep:cast").apply { setReferenceCounted(false) }
                }
                if (wakeLock == null) {
                    val pm = c.getSystemService(Context.POWER_SERVICE) as PowerManager
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "deep:cast").apply { setReferenceCounted(false) }
                }
                wifiLock?.acquire()
                wakeLock?.acquire(6 * 60 * 60 * 1000L)
            } else {
                wifiLock?.takeIf { it.isHeld }?.release()
                wakeLock?.takeIf { it.isHeld }?.release()
            }
        } catch (e: Exception) {
            Log.w("DeepCast", "lock", e)
        }
    }

    /** copertina che il Chromecast può scaricare: mai content:// o indirizzi del telefono */
    private fun castArt(item: MediaItem): Uri? {
        val m = item.mediaMetadata
        val candidates = listOfNotNull(m.extras?.getString("art"), m.artworkUri?.toString())
        return candidates.firstOrNull { it.startsWith("https://") || (it.startsWith("http://") && !it.contains("127.0.0.1") && !it.contains("localhost")) }
            ?.let { Uri.parse(it) }
    }

    /**
     * URL locale → URL raggiungibile dal Chromecast (con token), copertina
     * scaricabile e tipo dichiarato (il motore manda AAC).
     */
    fun castable(item: MediaItem): MediaItem {
        val uri = item.localConfiguration?.uri?.toString() ?: return item
        if (uri.contains("/cast/")) return item
        val id = when {
            uri.contains("/api/stream/") -> Uri.decode(uri.substringAfterLast("/api/stream/").substringBefore('?'))
            else -> AutoTree.videoId(item.mediaId)
        }
        if (id.isBlank()) return item
        val ip = lanIp() ?: return item.also { Log.w("DeepCast", "nessun indirizzo Wi-Fi: il Chromecast non può raggiungere il telefono") }
        val meta = item.mediaMetadata.buildUpon().setArtworkUri(castArt(item)).build()
        return item.buildUpon()
            .setUri("http://$ip:${NodeRuntime.PORT}/cast/${NodeRuntime.CAST_TOKEN}/${Uri.encode(id)}")
            .setMimeType("audio/mp4")
            .setMediaMetadata(meta)
            .build()
    }

    /** tutta la coda di un player (non solo il brano in corso) */
    private fun queueOf(p: Player): List<MediaItem> = (0 until p.mediaItemCount).map { p.getMediaItemAt(it) }

    private fun moveToCast() {
        val c = cast ?: return
        val local = PlayerHub.exo
        val items = queueOf(local)
        val index = local.currentMediaItemIndex
        val pos = local.currentPosition
        val playing = local.playWhenReady
        local.pause()
        holdLocks(true)
        PlayerHub.swapTo(c)
        if (items.isNotEmpty()) {
            // la coda intera (Android Auto, prosecuzione senza interfaccia): non solo il brano in corso
            c.setMediaItems(items.map { castable(it) }, index.coerceIn(0, items.size - 1), pos)
            c.playWhenReady = playing
            c.prepare()
        }
        emitStatus()
    }

    private fun moveToPhone() {
        val c = cast ?: return
        val items = queueOf(c)
        val index = c.currentMediaItemIndex
        val pos = c.currentPosition
        val playing = c.playWhenReady
        val local = PlayerHub.exo
        holdLocks(false)
        PlayerHub.swapTo(local)
        if (items.isNotEmpty()) {
            val back = items.map { it.buildUpon().setUri(Bridge.streamUrl(AutoTree.videoId(it.mediaId))).setMimeType(null).build() }
            local.setMediaItems(back, index.coerceIn(0, back.size - 1), pos)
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
