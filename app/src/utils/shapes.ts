/**
 * Forme di Material 3 Expressive (biscotto, sole, trifoglio, fiore, pillola…)
 * come path SVG in un viewBox 100×100. Generate in coordinate polari: il bordo
 * è un cerchio modulato da un'onda, così ogni forma resta morbida e "gonfia"
 * come quelle della libreria di forme M3.
 */
export type ShapeName = 'cookie4' | 'cookie6' | 'cookie9' | 'cookie12' | 'clover' | 'flower' | 'sun' | 'gem' | 'circle' | 'pill'

interface Wave {
  /** numero di lobi */
  n: number
  /** profondità dell'onda (0 = cerchio) */
  amp: number
  /** >1 rende le punte più strette e le valli più larghe */
  sharp?: number
  rot?: number
}

const WAVES: Record<Exclude<ShapeName, 'pill' | 'circle'>, Wave> = {
  cookie4: { n: 4, amp: 0.12, rot: 45 },
  cookie6: { n: 6, amp: 0.1 },
  cookie9: { n: 9, amp: 0.075 },
  cookie12: { n: 12, amp: 0.06 },
  clover: { n: 4, amp: 0.3, sharp: 0.6, rot: 45 },
  flower: { n: 8, amp: 0.2, sharp: 0.7 },
  sun: { n: 14, amp: 0.11, sharp: 1.6 },
  gem: { n: 5, amp: 0.1 },
}

const cache = new Map<ShapeName, string>()

function polar(w: Wave): string {
  const pts: string[] = []
  const steps = 144
  const rot = ((w.rot ?? -90) * Math.PI) / 180
  const sharp = w.sharp ?? 1
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2
    // onda in [0,1] con le punte regolabili
    const lobe = Math.pow((Math.cos(w.n * t) + 1) / 2, sharp)
    const r = 50 * (1 - w.amp + w.amp * lobe)
    pts.push(`${(50 + r * Math.cos(t + rot)).toFixed(2)} ${(50 + r * Math.sin(t + rot)).toFixed(2)}`)
  }
  return `M${pts.join('L')}Z`
}

export function shapePath(name: ShapeName): string {
  const hit = cache.get(name)
  if (hit) return hit
  let d: string
  if (name === 'circle') d = 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z'
  else if (name === 'pill') d = 'M30 8H70A28 28 0 0 1 70 92H30A28 28 0 0 1 30 8Z'
  else d = polar(WAVES[name])
  cache.set(name, d)
  return d
}

/** SVG completo da passare a `<svg :content>`. */
export function shapeSvg(name: ShapeName, fill: string, opts: { stroke?: string; strokeWidth?: number } = {}): string {
  const stroke = opts.stroke ? ` stroke="${opts.stroke}" stroke-width="${opts.strokeWidth ?? 2}"` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${shapePath(name)}" fill="${fill}"${stroke}/></svg>`
}

/** Sequenza ciclica di forme per decorazioni (ogni elemento ne prende una diversa). */
export const SHAPE_CYCLE: ShapeName[] = ['cookie9', 'clover', 'pill', 'sun', 'cookie4', 'flower', 'gem', 'cookie12']

/** forma fissa per un titolo (genere, mood): lo stesso nome ha sempre la stessa forma, ovunque */
export function shapeFor(title: string): ShapeName {
  let h = 0
  for (const ch of title) h = (h * 17 + ch.charCodeAt(0)) >>> 0
  return SHAPE_CYCLE[h % SHAPE_CYCLE.length]
}
