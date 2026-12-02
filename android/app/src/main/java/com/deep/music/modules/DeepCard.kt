package com.deep.music.modules

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import com.deep.music.auto.Bridge
import okhttp3.Request
import org.json.JSONObject
import java.io.File

/** Disegna la card di condivisione (1080×1350, formato verticale dei social). */
object DeepCard {
    private const val W = 1080
    private const val H = 1350

    fun render(ctx: Context, p: JSONObject): File {
        val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val bg = color(p.optString("bg"), "#1a1d26")
        val deep = color(p.optString("deep"), "#08090c")
        val accent = color(p.optString("accent"), "#e8c547")
        val display = runCatching { Typeface.createFromAsset(ctx.assets, "nodejs-project/deep-display-800.ttf") }.getOrDefault(Typeface.DEFAULT_BOLD)
        val anti = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

        // fondo: tinta della copertina che scende verso il nero, con un alone in alto
        anti.shader = LinearGradient(0f, 0f, 0f, H.toFloat(), intArrayOf(bg, deep, Color.parseColor("#050608")), floatArrayOf(0f, 0.7f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, W.toFloat(), H.toFloat(), anti)
        anti.shader = RadialGradient(W / 2f, 360f, 720f, (accent and 0x00ffffff) or 0x55000000, accent and 0x00ffffff, Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, W.toFloat(), H.toFloat(), anti)
        anti.shader = null

        val lines = p.optJSONArray("lines")
        val hasLines = lines != null && lines.length() > 0
        val size = if (hasLines) 520 else 700
        val left = (W - size) / 2f
        val top = 110f
        val art = p.optString("artwork").takeIf { it.isNotBlank() }?.let { load(it) }
        val round = p.optBoolean("round")
        val box = RectF(left, top, left + size, top + size)
        // ombra della copertina
        val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = deep; setShadowLayer(60f, 0f, 30f, 0x99000000.toInt()) }
        if (round) c.drawOval(box, shadow) else c.drawRoundRect(box, 36f, 36f, shadow)
        if (art != null) {
            val clip = Path().apply { if (round) addOval(box, Path.Direction.CW) else addRoundRect(box, 36f, 36f, Path.Direction.CW) }
            c.save()
            c.clipPath(clip)
            val s = minOf(art.width, art.height)
            val src = Rect((art.width - s) / 2, (art.height - s) / 2, (art.width + s) / 2, (art.height + s) / 2)
            c.drawBitmap(art, src, box, anti)
            c.restore()
        }

        var y = top + size + 96f
        // etichetta (BRANO, ALBUM…) nell'accento
        val label = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = accent; textSize = 30f; typeface = Typeface.DEFAULT_BOLD; letterSpacing = 0.18f }
        c.drawText(p.optString("label").uppercase(), 90f, y, label)
        y += 24f
        // titolo nel carattere di Deep, al massimo due righe
        val title = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = if (hasLines) 80f else 96f; typeface = display }
        y = drawBlock(c, p.optString("title"), title, 90f, y, 2)
        // sottotitolo
        val sub = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xB3FFFFFF.toInt(); textSize = 40f }
        if (p.optString("subtitle").isNotBlank()) y = drawBlock(c, p.optString("subtitle"), sub, 90f, y + 10f, 1)
        // righe del riepilogo
        if (hasLines) {
            val linePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 38f }
            y += 24f
            for (i in 0 until minOf(lines!!.length(), 5)) y = drawBlock(c, lines.optString(i), linePaint, 90f, y + 8f, 1)
        }
        // marchio in fondo
        val brand = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 44f; typeface = display }
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#00d8ff") }
        c.drawCircle(102f, H - 92f, 12f, dot)
        c.drawText("Deep Music", 130f, H - 76f, brand)

        val dir = File(ctx.cacheDir, "share").apply { mkdirs() }
        dir.listFiles()?.filter { it.name.startsWith("deep-card-") }?.forEach { it.delete() }
        val file = File(dir, "deep-card-${System.currentTimeMillis()}.png")
        file.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return file
    }

    /** Testo a capo su più righe, con i puntini oltre il limite; restituisce la y sotto il blocco. */
    private fun drawBlock(c: Canvas, text: String, paint: TextPaint, x: Float, y: Float, maxLines: Int): Float {
        if (text.isBlank()) return y
        val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, (W - 2 * x).toInt())
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setMaxLines(maxLines)
            .setEllipsize(TextUtils.TruncateAt.END)
            .setLineSpacing(0f, 0.95f)
            .build()
        c.save()
        c.translate(x, y)
        layout.draw(c)
        c.restore()
        return y + layout.height
    }

    private fun load(url: String): Bitmap? = runCatching {
        Bridge.http.newCall(Request.Builder().url(url).build()).execute().use { res ->
            res.body?.bytes()?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        }
    }.getOrNull()

    private fun color(hex: String, fallback: String): Int = runCatching { Color.parseColor(hex) }.getOrDefault(Color.parseColor(fallback))
}
