/**
 * Estrae una palette "stile Apple Music" dalla copertina: un colore dominante
 * da usare come sfondo sfumato e un secondo colore più saturo per gli accenti.
 * Scarica una versione minuscola (64px, JPEG) della copertina e la decodifica
 * in puro JS con jpeg-js, così non servono dipendenze native.
 */
import jpeg from 'jpeg-js'
import type { Palette } from '../../shared/music.js'
import { cached, HOUR } from './cache.js'

type RGB = [number, number, number]

/** Palette neutra (grigia) quando la copertina manca o non si legge: mai un colore inventato. */
const FALLBACK: Palette = {
  primary: '#2c2c31',
  secondary: '#a1a1aa',
  deep: '#0c0c0e',
  isLight: false,
  edge: '#232327',
  edgeIsLight: false,
}

/** Luminanza relativa WCAG (0 = nero, 1 = bianco). */
function luminance([r, g, b]: RGB): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

/**
 * Colore della fascia inferiore (ultimo 15% delle righe): il bucket più
 * frequente, così un fondo bianco con una scritta nera resta "bianco".
 */
function edgeColor(data: Uint8Array, width: number, height: number): RGB {
  const from = Math.floor(height * 0.85)
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  let total = 0
  let sr = 0, sg = 0, sb = 0
  for (let y = from; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const r = data[i], g = data[i + 1], b = data[i + 2]
      sr += r; sg += g; sb += b; total++
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      const e = buckets.get(key)
      if (e) { e.n++; e.r += r; e.g += g; e.b += b } else buckets.set(key, { n: 1, r, g, b })
    }
  }
  if (!total) return [0, 0, 0]
  const top = [...buckets.values()].sort((a, b) => b.n - a.n)[0]
  // fascia molto variegata: meglio la media che un bucket minoritario
  if (!top || top.n < total * 0.2) return [sr / total, sg / total, sb / total]
  return [top.r / top.n, top.g / top.n, top.b / top.n]
}

function smallJpegUrl(url: string): string {
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    const base = url.replace(/=.*$/, '')
    return `${base}=w64-h64-l90-rj`
  }
  // mqdefault: 320×180 senza bande nere (default.jpg le ha e falserebbe i colori)
  if (/i\.ytimg\.com\/vi\//.test(url)) return url.replace(/\/[a-z0-9_]+\.(jpg|webp)(\?.*)?$/i, '/mqdefault.jpg')
  return url
}

const toHex = ([r, g, b]: RGB) =>
  '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h / 6, s, l]
}

function hslToRgb(h: number, s: number, l: number): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255]
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255]
}

/** Riporta luminosità/saturazione in un range piacevole su fondo scuro. */
function tame(rgb: RGB, lMin: number, lMax: number, sMin = 0, sMax = 1): RGB {
  const [h, s, l] = rgbToHsl(rgb)
  return hslToRgb(h, Math.min(sMax, Math.max(sMin, s)), Math.min(lMax, Math.max(lMin, l)))
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * Colore "in evidenza": quello che l'occhio nota per primo, non il più
 * esteso. Conta solo chi è davvero colorato (i grigi non entrano, quindi un
 * grigio-bluastro non diventa mai un viola); i caldi (rosso, arancio, giallo)
 * risaltano più dei blu/viola a parità di area e saturazione.
 */
function standoutColor(data: Uint8Array): RGB | null {
  const SECTORS = 24
  const sectors = Array.from({ length: SECTORS }, () => ({ w: 0, n: 0, r: 0, g: 0, b: 0, s: 0 }))
  let total = 0
  for (let i = 0; i < data.length; i += 4) {
    const rgb: RGB = [data[i], data[i + 1], data[i + 2]]
    total++
    const [h, s, l] = rgbToHsl(rgb)
    if (s < 0.3 || l < 0.12 || l > 0.9) continue
    // più vivace e più "medio" per luminosità = più vistoso
    const vivid = s * s * (1 - Math.abs(l - 0.5) * 0.9)
    const k = Math.min(SECTORS - 1, Math.floor(h * SECTORS))
    const e = sectors[k]
    e.w += vivid
    e.n++
    e.r += rgb[0]; e.g += rgb[1]; e.b += rgb[2]; e.s += s
  }
  // un settore deve coprire almeno lo 0,7% dell'immagine, altrimenti è rumore
  const min = Math.max(5, total * 0.007)
  const hueBoost = (h: number) => {
    const deg = h * 360
    if (deg < 25 || deg >= 340) return 1.35 // rossi
    if (deg < 70) return 1.25 // arancio, giallo
    if (deg < 170) return 1.0 // verdi
    if (deg < 205) return 0.95 // ciano
    if (deg < 290) return 0.62 // blu, viola
    return 1.05 // magenta, rosa
  }
  let best: { score: number; rgb: RGB } | null = null
  sectors.forEach((e, k) => {
    if (e.n < min) return
    // somma con i settori vicini: un rosso a cavallo di due settori non si disperde
    const prev = sectors[(k + SECTORS - 1) % SECTORS]
    const next = sectors[(k + 1) % SECTORS]
    const w = e.w + 0.5 * (prev.w + next.w)
    const score = Math.sqrt(w) * hueBoost((k + 0.5) / SECTORS)
    if (!best || score > best.score) best = { score, rgb: [e.r / e.n, e.g / e.n, e.b / e.n] }
  })
  return best ? (best as { rgb: RGB }).rgb : null
}

export function paletteFromPixels(data: Uint8Array, width: number, height: number): Palette {
  // Istogramma su 4 bit per canale (4096 bucket), con media reale per bucket.
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i < width * height * 4; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const e = buckets.get(key)
    if (e) { e.n++; e.r += r; e.g += g; e.b += b } else buckets.set(key, { n: 1, r, g, b })
  }
  const colors = [...buckets.values()].map((e) => {
    const rgb: RGB = [e.r / e.n, e.g / e.n, e.b / e.n]
    const [, s, l] = rgbToHsl(rgb)
    // Penalizza quasi-nero e quasi-bianco: fanno sfondi spenti.
    const lightPenalty = l < 0.08 || l > 0.92 ? 0.15 : 1
    return { rgb, n: e.n, s, l, score: e.n * lightPenalty * (0.35 + s) }
  })
  colors.sort((a, b) => b.score - a.score)
  if (!colors.length) return FALLBACK

  const dominant = colors[0]
  const accent = colors
    .filter((c) => dist(c.rgb, dominant.rgb) > 70)
    .sort((a, b) => b.n * (0.2 + b.s * 2) - a.n * (0.2 + a.s * 2))[0] ?? dominant

  const primary = tame(dominant.rgb, 0.22, 0.38, 0.12, 0.75)
  const secondary = tame(accent.rgb, 0.5, 0.68, 0.45, 0.95)
  const deep = tame(dominant.rgb, 0.05, 0.08, 0.1, 0.45)
  const edge = edgeColor(data, width, height)
  const standout = standoutColor(data)
  return {
    accent: standout ? toHex(tame(standout, 0.46, 0.58, 0.66, 0.95)) : undefined,
    primary: toHex(primary),
    secondary: toHex(secondary),
    deep: toHex(deep),
    isLight: dominant.l > 0.72,
    edge: toHex(edge),
    edgeIsLight: luminance(edge) > 0.45,
  }
}

/** Palette della copertina; se non si riesce a scaricarla, quella neutra (per le pagine). */
export function getPalette(artworkUrl: string | undefined): Promise<Palette> {
  if (!artworkUrl) return Promise.resolve(FALLBACK)
  return loadPalette(artworkUrl).catch(() => FALLBACK)
}

/**
 * Come getPalette, ma se la copertina non si scarica rifiuta invece di
 * rispondere con la palette neutra. Gli errori non restano in cache: un
 * problema di rete passeggero non deve fissare un colore sbagliato per 24 ore.
 */
export function loadPalette(artworkUrl: string): Promise<Palette> {
  const url = smallJpegUrl(artworkUrl)
  return cached(`palette:${url}`, 24 * HOUR, async () => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`copertina non disponibile (${res.status})`)
    const buf = new Uint8Array(await res.arrayBuffer())
    const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 2 })
    return paletteFromPixels(img.data, img.width, img.height)
  })
}
