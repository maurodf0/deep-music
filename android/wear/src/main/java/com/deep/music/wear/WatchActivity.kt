package com.deep.music.wear

import android.app.Activity
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import org.json.JSONArray
import org.json.JSONObject

/**
 * Deep sull'orologio: brano in corso con copertina, comandi (indietro,
 * play/pausa, avanti) e testo sincronizzato. Parla con Deep sul telefono
 * (WearHub) con i messaggi del Data Layer: «/deep/cmd» → telefono,
 * «/deep/state» e «/deep/lyrics» ← telefono.
 */
class WatchActivity : Activity(), MessageClient.OnMessageReceivedListener {
    private val main = Handler(Looper.getMainLooper())
    private lateinit var art: ImageView
    private lateinit var title: TextView
    private lateinit var artist: TextView
    private lateinit var play: ImageView
    private lateinit var lyricsBtn: TextView
    private lateinit var player: LinearLayout
    private lateinit var lyricsBox: LinearLayout
    private lateinit var lineNow: TextView
    private lateinit var lineNext: TextView

    private var playing = false
    private var pos = 0L
    private var posAt = 0L
    private var trackId = ""
    private var lyricsFor = ""
    private var lines: List<Pair<Double, String>> = emptyList()
    private var plain = ""
    private var showLyrics = false

    private val poll = object : Runnable {
        override fun run() {
            send("state")
            if (showLyrics) renderLyrics()
            main.postDelayed(this, if (showLyrics) 1000 else 2000)
        }
    }
    private val tick = object : Runnable {
        override fun run() {
            if (showLyrics) renderLyrics()
            main.postDelayed(this, 300)
        }
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun round(color: Int) = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }

    private fun button(icon: Int, size: Int, bg: Int, onTap: () -> Unit) = ImageView(this).apply {
        setImageResource(icon)
        background = round(bg)
        val p = size / 4
        setPadding(p, p, p, p)
        layoutParams = LinearLayout.LayoutParams(size, size).apply { setMargins(dp(4), 0, dp(4), 0) }
        setOnClickListener { onTap() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        art = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP; alpha = 0.35f }
        root.addView(art, FrameLayout.LayoutParams(-1, -1))

        player = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(22), dp(18), dp(22), dp(12))
        }
        title = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 16f; typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER; maxLines = 2; text = "Deep"
        }
        artist = TextView(this).apply {
            setTextColor(0xB3FFFFFF.toInt()); textSize = 13f; gravity = Gravity.CENTER; maxLines = 1
            text = "Apri Deep sul telefono"
        }
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(8))
        }
        val light = 0xFFE8E8F0.toInt()
        controls.addView(button(R.drawable.ic_w_prev, dp(42), light) { send("prev") })
        play = button(R.drawable.ic_w_play, dp(56), 0xFF7DDAF2.toInt()) {
            playing = !playing
            play.setImageResource(if (playing) R.drawable.ic_w_pause else R.drawable.ic_w_play)
            send("toggle")
        }
        controls.addView(play)
        controls.addView(button(R.drawable.ic_w_next, dp(42), light) { send("next") })
        lyricsBtn = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 13f; text = "Testo"; gravity = Gravity.CENTER
            background = GradientDrawable().apply { cornerRadius = dp(16).toFloat(); setColor(0x33FFFFFF) }
            setPadding(dp(14), dp(6), dp(14), dp(6))
            setOnClickListener { toggleLyrics(true) }
        }
        player.addView(title)
        player.addView(artist)
        player.addView(controls)
        player.addView(lyricsBtn)
        root.addView(player, FrameLayout.LayoutParams(-1, -1))

        lyricsBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(20), dp(20), dp(20), dp(20))
            visibility = View.GONE
            setOnClickListener { toggleLyrics(false) }
        }
        lineNow = TextView(this).apply { setTextColor(Color.WHITE); textSize = 18f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER }
        lineNext = TextView(this).apply { setTextColor(0x80FFFFFF.toInt()); textSize = 14f; gravity = Gravity.CENTER; setPadding(0, dp(8), 0, 0) }
        lyricsBox.addView(lineNow)
        lyricsBox.addView(lineNext)
        root.addView(lyricsBox, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
    }

    private fun toggleLyrics(on: Boolean) {
        showLyrics = on
        player.visibility = if (on) View.GONE else View.VISIBLE
        lyricsBox.visibility = if (on) View.VISIBLE else View.GONE
        if (on) {
            lineNow.text = "…"
            lineNext.text = ""
            if (lyricsFor != trackId) send("lyrics") else renderLyrics()
        }
    }

    override fun onResume() {
        super.onResume()
        Wearable.getMessageClient(this).addListener(this)
        main.post(poll)
        main.post(tick)
    }

    override fun onPause() {
        Wearable.getMessageClient(this).removeListener(this)
        main.removeCallbacks(poll)
        main.removeCallbacks(tick)
        super.onPause()
    }

    private fun send(cmd: String) {
        Wearable.getNodeClient(this).connectedNodes.addOnSuccessListener { nodes ->
            if (nodes.isEmpty()) main.post { artist.text = "Telefono non collegato" }
            for (n in nodes) Wearable.getMessageClient(this).sendMessage(n.id, "/deep/cmd", cmd.toByteArray())
        }
    }

    override fun onMessageReceived(e: MessageEvent) {
        val body = runCatching { JSONObject(String(e.data)) }.getOrNull() ?: return
        main.post {
            when (e.path) {
                "/deep/state" -> applyState(body)
                "/deep/lyrics" -> applyLyrics(body)
            }
        }
    }

    private fun applyState(s: JSONObject) {
        val id = s.optString("id")
        if (id.isEmpty()) {
            title.text = "Deep"
            artist.text = "Niente in riproduzione"
            return
        }
        title.text = s.optString("title")
        artist.text = s.optString("artist")
        playing = s.optBoolean("playing")
        play.setImageResource(if (playing) R.drawable.ic_w_pause else R.drawable.ic_w_play)
        pos = s.optLong("pos")
        posAt = System.currentTimeMillis()
        val img = s.optString("img")
        if (img.isNotEmpty()) runCatching {
            val b = Base64.decode(img, Base64.DEFAULT)
            art.setImageBitmap(BitmapFactory.decodeByteArray(b, 0, b.size))
        }
        if (id != trackId) {
            trackId = id
            if (showLyrics) send("lyrics")
        }
    }

    private fun applyLyrics(l: JSONObject) {
        lyricsFor = l.optString("id")
        val arr = l.optJSONArray("lines") ?: JSONArray()
        lines = (0 until arr.length()).map { i -> arr.getJSONArray(i).let { it.optDouble(0) to it.optString(1) } }
        plain = l.optString("text")
        renderLyrics()
    }

    private fun renderLyrics() {
        if (lines.isEmpty()) {
            lineNow.text = if (plain.isNotEmpty()) plain.lines().filter { it.isNotBlank() }.take(4).joinToString("\n") else "Testo non disponibile"
            lineNext.text = ""
            return
        }
        val now = (pos + if (playing) System.currentTimeMillis() - posAt else 0L) / 1000.0
        val i = lines.indexOfLast { it.first <= now + 0.2 }
        lineNow.text = if (i >= 0) lines[i].second.ifBlank { "♪" } else "♪"
        lineNext.text = lines.getOrNull(i + 1)?.second ?: ""
    }
}
