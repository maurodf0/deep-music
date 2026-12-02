/** Rettangolo di un elemento rispetto alla vista dell'app (px logici). */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Misura un elemento per id (boundingClientRect). Restituisce null se
 * l'elemento non c'è o il runtime non risponde entro poco.
 */
export function measure(id: string): Promise<Rect | null> {
  return new Promise((resolve) => {
    let done = false
    const finish = (r: Rect | null) => {
      if (done) return
      done = true
      resolve(r)
    }
    try {
      lynx
        .createSelectorQuery()
        .select(`#${id}`)
        .invoke({
          method: 'boundingClientRect',
          params: { androidEnableTransformProps: true },
          success: (res: unknown) => {
            const r = res as { left?: number; top?: number; width?: number; height?: number } | null
            if (!r || r.width == null || !r.height) return finish(null)
            finish({ x: r.left ?? 0, y: r.top ?? 0, w: r.width, h: r.height })
          },
          fail: () => finish(null),
        })
        .exec()
    } catch {
      finish(null)
    }
    setTimeout(() => finish(null), 300)
  })
}

/** Attende il prossimo frame (layout aggiornato). */
export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16))

/** Anima un elemento per id con la Web Animations API di Lynx; false se non disponibile. */
export function animateById(id: string, keyframes: Array<Record<string, string | number>>, options: Record<string, unknown>): boolean {
  try {
    const el = lynx.getElementById(id) as unknown as { animate?: (k: unknown, o: unknown) => unknown } | null
    if (!el?.animate) return false
    el.animate(keyframes, options)
    return true
  } catch {
    return false
  }
}

/** Curve del movimento di Deep: morbide, senza rimbalzo. */
export const EASE_GLIDE = 'cubic-bezier(0.22, 0.8, 0.24, 1)'
export const EASE_GLIDE_OUT = 'cubic-bezier(0.45, 0, 0.2, 1)'
