package com.deep.music

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Avvio in stile Material 3 Expressive, lo stesso linguaggio dell'onboarding:
 * un cerchio nel colore di sistema arriva con una molla, ruotando diventa un
 * "biscotto" a nove lobi; dentro salgono il puntino e le tre barre del logo,
 * sotto compare "Deep" nel carattere display dell'app. All'uscita la forma si
 * allarga oltre lo schermo e si dissolve, scoprendo l'interfaccia.
 * Disegnato a mano: nessuna dipendenza.
 */
class SplashView(context: Context) : View(context) {
    private var t = 0f // millisecondi dall'inizio
    private var out = 0f // 0..1 durante l'uscita
    private val d = resources.displayMetrics.density
    private val bg = Color.parseColor("#07070B")

    /** tono chiaro del colore di sistema (Android 12+), altrimenti il ciano del marchio */
    private val primary = if (android.os.Build.VERSION.SDK_INT >= 31) context.getColor(android.R.color.system_accent1_200) else Color.parseColor("#7DDAF2")
    private val ink = Color.parseColor("#07070B")

    private val shapePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = primary }
    private val markPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink }
    private val word = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textAlign = Paint.Align.CENTER
        typeface = runCatching { Typeface.createFromAsset(context.assets, "nodejs-project/deep-display-800.ttf") }
            .getOrElse { Typeface.create("sans-serif-black", Typeface.BOLD) }
    }
    private val path = Path()

    val minDurationMs = 1500L
    private val anim = ValueAnimator.ofFloat(0f, 60_000f).apply {
        duration = 60_000
        interpolator = LinearInterpolator()
        addUpdateListener { t = it.animatedValue as Float; invalidate() }
    }

    init {
        setBackgroundColor(bg)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        anim.start()
    }

    override fun onDetachedFromWindow() {
        anim.cancel()
        super.onDetachedFromWindow()
    }

    private fun p(start: Float, dur: Float) = ((t - start) / dur).coerceIn(0f, 1f)
    private fun easeOut(x: Float) = 1f - (1f - x) * (1f - x) * (1f - x)
    /** molla smorzata: supera di poco il bersaglio e si assesta */
    private fun spring(x: Float) = if (x <= 0f) 0f else if (x >= 1f) 1f else (1f - exp(-6f * x) * cos(9f * x))
    private fun backOut(x: Float): Float {
        val c1 = 1.70158f
        val c3 = c1 + 1f
        return 1f + c3 * (x - 1f) * (x - 1f) * (x - 1f) + c1 * (x - 1f) * (x - 1f)
    }

    /** biscotto a [n] lobi: raggio r·(1 − a + a·(cos(nθ)+1)/2), come utils/shapes.ts */
    private fun cookie(cx: Float, cy: Float, r: Float, n: Int, amp: Float, rotDeg: Float) {
        path.reset()
        val steps = 180
        val rot = rotDeg * PI.toFloat() / 180f
        for (k in 0..steps) {
            val th = k / steps.toFloat() * 2f * PI.toFloat()
            val rr = r * (1f - amp + amp * ((cos(n * th) + 1f) / 2f))
            val x = cx + rr * cos(th + rot)
            val y = cy + rr * sin(th + rot)
            if (k == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val size = min(width, height) * 0.46f
        val cy = height * 0.44f
        val u = size / 108f // unità del viewBox del logo

        // uscita: la forma si allarga fino a superare gli angoli dello schermo
        val grow = out * out * out
        val cover = hypot(width.toDouble(), height.toDouble()).toFloat() / (size / 2f)
        val content = 1f - min(1f, out * 2.4f) // logo e scritta spariscono per primi

        // 1) la forma: entra con una molla, ruota piano e intanto mette i lobi
        val sIn = spring(p(0f, 900f))
        if (sIn > 0f) {
            val r = size / 2f * sIn * (1f + grow * cover)
            val amp = 0.085f * easeOut(p(220f, 700f))
            val rot = -120f * (1f - easeOut(p(0f, 1100f))) + t * 0.012f
            cookie(cx, cy, r, 9, amp, rot)
            shapePaint.alpha = (255 * (1f - max(0f, (out - 0.45f) / 0.55f))).toInt()
            canvas.drawPath(path, shapePaint)
        }

        // 2) il puntino e le barre del logo, scuri sulla forma
        if (content > 0f) {
            val dotK = backOut(p(360f, 360f))
            if (dotK > 0f) {
                markPaint.alpha = (255 * min(1f, dotK * 1.5f) * content).toInt()
                canvas.drawCircle(cx + (30.9f - 54f) * u, cy, 5.4f * u * dotK, markPaint)
            }
            val bars = listOf(Triple(46.3f, 62.4f, 10.8f), Triple(61.7f, 50.5f, 10.8f), Triple(77.1f, 30.6f, 10.8f))
            bars.forEachIndexed { i, (x, h, w) ->
                val k = backOut(p(520f + i * 110f, 440f))
                if (k <= 0f) return@forEachIndexed
                val hh = max(w, h * k) * u
                val left = cx + (x - 54f - w / 2f) * u
                markPaint.alpha = (255 * min(1f, k * 1.5f) * content).toInt()
                canvas.drawRoundRect(RectF(left, cy - hh / 2f, left + w * u, cy + hh / 2f), w / 2f * u, w / 2f * u, markPaint)
            }

            // 3) la parola, nel carattere display dell'app
            val kt = easeOut(p(820f, 560f))
            if (kt > 0f) {
                word.textSize = 44 * d
                word.letterSpacing = -0.01f
                word.alpha = (255 * kt * content).toInt()
                canvas.drawText("Deep", cx, cy + size / 2f + 76 * d + (1f - kt) * 22 * d, word)
            }
        }
    }

    /** La forma si allarga oltre lo schermo e si dissolve, poi la vista si rimuove. */
    fun dismiss(onDone: () -> Unit) {
        ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 520
            interpolator = LinearInterpolator()
            addUpdateListener { out = it.animatedValue as Float; invalidate() }
            start()
        }
        animate().alpha(0f).setStartDelay(260).setDuration(260).withEndAction(onDone).start()
    }
}
