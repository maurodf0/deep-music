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
        p.optJSONObject("story")?.let { return save(ctx, renderStory(ctx, p, it)) }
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
        // card dai testi: copertina più piccola, righe grandi su più righe
        val lyric = p.optString("kind") == "lyrics"
        val size = if (lyric) 420 else if (hasLines) 520 else 700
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
            val linePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = if (lyric) 54f else 38f; if (lyric) isFakeBoldText = true }
            y += if (lyric) 40f else 24f
            for (i in 0 until minOf(lines!!.length(), 5)) y = drawBlock(c, lines.optString(i), linePaint, 90f, y + (if (lyric) 14f else 8f), if (lyric) 3 else 1)
        }
        // marchio in fondo
        val brand = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 44f; typeface = display }
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#00d8ff") }
        c.drawCircle(102f, H - 92f, 12f, dot)
        c.drawText("Deep Music", 130f, H - 76f, brand)

        return save(ctx, bmp)
    }

    private fun save(ctx: Context, bmp: Bitmap): File {
        val dir = File(ctx.cacheDir, "share").apply { mkdirs() }
        dir.listFiles()?.filter { it.name.startsWith("deep-card-") }?.forEach { it.delete() }
        val file = File(dir, "deep-card-${System.currentTimeMillis()}.png")
        file.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return file
    }

    /**
     * Riepilogo annuale in formato storia (1080×1920): foto dell'artista
     * dell'anno, classifiche, minuti e genere, nei colori della copertina.
     */
    private fun renderStory(ctx: Context, p: JSONObject, s: JSONObject): Bitmap {
        val sw = 1080
        val sh = 1920
        val bmp = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val primary = color(s.optString("primary"), p.optString("bg").ifBlank { "#1a1d26" })
        val deep = color(p.optString("deep"), "#08090c")
        val hi = color(s.optString("highlight"), p.optString("accent").ifBlank { "#e8c547" })
        val display = runCatching { Typeface.createFromAsset(ctx.assets, "nodejs-project/deep-display-800.ttf") }.getOrDefault(Typeface.DEFAULT_BOLD)
        val anti = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val art = p.optString("artwork").takeIf { it.isNotBlank() }?.let { load(it) }

        // fondo: tinta della copertina che scende verso il nero
        anti.shader = LinearGradient(0f, 0f, 0f, sh.toFloat(), intArrayOf(primary, deep, Color.parseColor("#050608")), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, sw.toFloat(), sh.toFloat(), anti)
        anti.shader = null
        // la foto, enorme e trasparente, fa da atmosfera nella metà alta
        if (art != null) {
            val side = minOf(art.width, art.height)
            val src = Rect((art.width - side) / 2, (art.height - side) / 2, (art.width + side) / 2, (art.height + side) / 2)
            anti.alpha = 70
            c.drawBitmap(art, src, RectF(-240f, -160f, sw + 240f, sw + 320f), anti)
            anti.alpha = 255
            anti.shader = LinearGradient(0f, 300f, 0f, 1300f, (deep and 0x00ffffff), deep, Shader.TileMode.CLAMP)
            c.drawRect(0f, 0f, sw.toFloat(), sh.toFloat(), anti)
            anti.shader = null
        }
        // aloni nell'accento
        anti.shader = RadialGradient(sw * 0.85f, 260f, 640f, (hi and 0x00ffffff) or 0x44000000, hi and 0x00ffffff, Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, sw.toFloat(), sh.toFloat(), anti)
        anti.shader = RadialGradient(0f, sh * 0.82f, 720f, (hi and 0x00ffffff) or 0x2a000000, hi and 0x00ffffff, Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, sw.toFloat(), sh.toFloat(), anti)
        anti.shader = null

        val pad = 90f
        // testata: DEEP REWIND · anno
        val kicker = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 32f; typeface = Typeface.DEFAULT_BOLD; letterSpacing = 0.22f }
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = hi }
        c.drawCircle(pad + 10f, 168f, 11f, dot)
        c.drawText("DEEP REWIND", pad + 38f, 180f, kicker)
        val yearPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = hi; textSize = 86f; typeface = display; textAlign = Paint.Align.RIGHT }
        c.drawText(s.optInt("year").toString(), sw - pad, 196f, yearPaint)

        // foto dell'artista dell'anno in un cerchio con l'anello nell'accento
        val r = 230f
        val cx = sw / 2f
        val cy = 300f + r
        val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 6f; color = hi }
        val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = deep; setShadowLayer(70f, 0f, 34f, 0xaa000000.toInt()) }
        c.drawCircle(cx, cy, r, shadow)
        if (art != null) {
            val side = minOf(art.width, art.height)
            val src = Rect((art.width - side) / 2, (art.height - side) / 2, (art.width + side) / 2, (art.height + side) / 2)
            c.save()
            c.clipPath(Path().apply { addCircle(cx, cy, r, Path.Direction.CW) })
            c.drawBitmap(art, src, RectF(cx - r, cy - r, cx + r, cy + r), anti)
            c.restore()
        }
        c.drawCircle(cx, cy, r + 22f, ring)

        // artista
        var y = cy + r + 110f
        val label = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xB3FFFFFF.toInt(); textSize = 30f; typeface = Typeface.DEFAULT_BOLD; letterSpacing = 0.2f }
        drawCentered(c, "ARTISTA DELL'ANNO", label, y, sw)
        y += 24f
        val name = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 104f; typeface = display }
        y = drawBox(c, s.optString("artist"), name, pad, y, sw - 2 * pad, 2, Layout.Alignment.ALIGN_CENTER)

        // classifiche su due colonne
        y = maxOf(y + 80f, 1150f)
        val colW = (sw - 2 * pad - 60f) / 2f
        val head = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xB3FFFFFF.toInt(); textSize = 28f; typeface = Typeface.DEFAULT_BOLD; letterSpacing = 0.2f }
        c.drawText("TOP ARTISTI", pad, y, head)
        c.drawText("TOP BRANI", pad + colW + 60f, y, head)
        val num = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = hi; textSize = 42f; typeface = display }
        val item = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 40f; typeface = Typeface.DEFAULT_BOLD }
        val artists = s.optJSONArray("artists")
        val songs = s.optJSONArray("songs")
        for (k in 0 until 5) {
            val ly = y + 34f + k * 66f
            artists?.optString(k)?.takeIf { it.isNotBlank() }?.let {
                c.drawText("${k + 1}", pad, ly + 42f, num)
                drawBox(c, it, item, pad + 46f, ly, colW - 46f, 1, Layout.Alignment.ALIGN_NORMAL)
            }
            songs?.optJSONObject(k)?.optString("title")?.takeIf { it.isNotBlank() }?.let {
                c.drawText("${k + 1}", pad + colW + 60f, ly + 42f, num)
                drawBox(c, it, item, pad + colW + 106f, ly, colW - 46f, 1, Layout.Alignment.ALIGN_NORMAL)
            }
        }

        // minuti e genere
        y += 34f + 5 * 66f + 70f
        val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x24FFFFFF; strokeWidth = 2f }
        c.drawLine(pad, y, sw - pad, y, line)
        y += 70f
        c.drawText("MINUTI", pad, y, head)
        c.drawText("GENERE", pad + colW + 60f, y, head)
        val bigNum = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = hi; textSize = 112f; typeface = display }
        c.drawText(s.optString("minutes"), pad, y + 118f, bigNum)
        val genre = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 50f; typeface = display }
        drawBox(c, s.optString("genre").ifBlank { "—" }, genre, pad + colW + 60f, y + 22f, colW, 1, Layout.Alignment.ALIGN_NORMAL)
        val persona = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xCCFFFFFF.toInt(); textSize = 34f; typeface = Typeface.DEFAULT_BOLD }
        drawBox(c, s.optString("persona"), persona, pad + colW + 60f, y + 88f, colW, 1, Layout.Alignment.ALIGN_NORMAL)

        // marchio
        val brand = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 46f; typeface = display }
        val cyan = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#00d8ff") }
        c.drawCircle(pad + 12f, sh - 112f, 13f, cyan)
        c.drawText("Deep Music", pad + 42f, sh - 96f, brand)
        val small = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99FFFFFF.toInt(); textSize = 30f; textAlign = Paint.Align.RIGHT }
        c.drawText("${s.optString("plays")} ascolti", sw - pad, sh - 98f, small)
        return bmp
    }

    private fun drawCentered(c: Canvas, text: String, paint: TextPaint, y: Float, width: Int) {
        val w = paint.measureText(text)
        c.drawText(text, (width - w) / 2f, y, paint)
    }

    /** Come drawBlock ma con larghezza e allineamento scelti. */
    private fun drawBox(c: Canvas, text: String, paint: TextPaint, x: Float, y: Float, width: Float, maxLines: Int, align: Layout.Alignment): Float {
        if (text.isBlank()) return y
        val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, width.toInt().coerceAtLeast(1))
            .setAlignment(align)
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
