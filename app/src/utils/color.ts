import type { Palette } from '../../../shared/music'

type RGB = [number, number, number]

export function hexToRgb(hex: string): RGB {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
}

/** Mescola due colori: t=0 → a, t=1 → b */
export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t])
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const BG = '#08080c'

/**
 * Palette di riserva deterministica (finché il bridge non risponde o per
 * contenuti locali): una coppia di colori armoniosa scelta da un hash dell'id.
 */
const SEEDS: Array<[string, string]> = [
  ['#5b2a86', '#ff4d8d'],
  ['#1d3b6f', '#3dd5f3'],
  ['#6b2737', '#ff8a5b'],
  ['#1f4d3a', '#2ee59d'],
  ['#3d2a6b', '#a685ff'],
  ['#6b4a1f', '#ffc857'],
  ['#2a3d6b', '#7aa2ff'],
  ['#6b1f4d', '#ff6ad5'],
]

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Palette grigia per i brani senza copertina (uguale a quella del bridge): mai un colore inventato. */
export const neutralPalette: Palette = {
  primary: '#2c2c31',
  secondary: '#a1a1aa',
  deep: '#0c0c0e',
  isLight: false,
  edge: '#232327',
  edgeIsLight: false,
}

export function seedPalette(seed: string): Palette {
  const [primary, secondary] = SEEDS[hashString(seed) % SEEDS.length]
  return { primary, secondary, accent: secondary, deep: mix(primary, BG, 0.8), isLight: false, edge: primary, edgeIsLight: false }
}

/* ---------------------------------------------------------------------- HSL */

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h /= 6
  return [h * 360, s, l]
}

export function hslToHex(h: number, s: number, l: number): string {
  h = (((h % 360) + 360) % 360) / 360
  if (s === 0) return rgbToHex([l * 255, l * 255, l * 255])
  const f = (p: number, q: number, t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return rgbToHex([f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255])
}

/** Luminanza relativa WCAG. */
export function luminance(hex: string): number {
  const c = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

/** Rapporto di contrasto WCAG fra due colori (1–21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

/** Inchiostro più leggibile sopra un colore pieno: chiaro o quasi nero. */
export function inkOn(bg: string): string {
  return contrast(bg, '#ffffff') >= contrast(bg, '#141218') ? '#ffffff' : '#141218'
}

/** Coppia di accento (principale + chiaro) a partire da tonalità e vivacità. */
export function accentPair(hue: number, sat: number): [string, string] {
  return [hslToHex(hue, sat, 0.56), hslToHex(hue + 16, Math.min(1, sat + 0.05), 0.7)]
}

/** Rende "usabile" come accento un colore qualunque (es. preso dalla copertina). */
export function accentFrom(hex: string): [string, string] {
  const [h, s] = rgbToHsl(hexToRgb(hex))
  return accentPair(h, Math.max(0.6, Math.min(0.95, s)))
}

/* ------------------------------------------------------------------ gradienti */

/** Sfondo del player a schermo intero: colore dominante che sfuma nel nero. */
export function playerBackground(p: Palette): Record<string, string> {
  return {
    backgroundColor: p.deep,
    backgroundImage: `linear-gradient(180deg, ${mix(p.primary, '#ffffff', 0.06)} 0%, ${p.primary} 30%, ${mix(p.primary, p.deep, 0.6)} 68%, ${p.deep} 100%)`,
  }
}

/** Alone colorato dietro la copertina (solo gradiente radiale + opacità, niente blur). */
export function glow(color: string, alpha = 0.55): Record<string, string> {
  return {
    backgroundImage: `radial-gradient(circle at 50% 45%, ${rgba(color, alpha)} 0%, ${rgba(color, alpha * 0.35)} 38%, ${rgba(color, 0)} 70%)`,
  }
}

/** Testata delle pagine album/artista: colore → sfondo dell'app. */
export function headerBackground(p: Palette): Record<string, string> {
  return {
    backgroundImage: `linear-gradient(180deg, ${p.primary} 0%, ${mix(p.primary, BG, 0.55)} 55%, ${BG} 100%)`,
  }
}

/** Mini player: tinta della copertina, scurita e leggermente traslucida. */
export function miniPlayerBackground(p: Palette): Record<string, string> {
  return {
    backgroundColor: mix(p.primary, '#141419', 0.55),
    backgroundImage: `linear-gradient(90deg, ${mix(p.primary, '#141419', 0.35)} 0%, ${mix(p.primary, '#141419', 0.7)} 100%)`,
  }
}

/** Gradiente decorativo per tile (mood, playlist locali). */
export function tileGradient(color: string, angle = 135): Record<string, string> {
  return {
    backgroundColor: color,
    // quasi piatto: solo un'ombra leggerissima dello stesso tono verso il basso
    backgroundImage: `linear-gradient(${angle}deg, ${color} 0%, ${color} 55%, ${mix(color, '#000000', 0.14)} 100%)`,
  }
}

/**
 * Colore di un mood/genere: deciso dal nome, così "Relax" ha la stessa tinta
 * nella Home, in Cerca e in Personalizza. Tavolozza un po' più morbida dei
 * colori pieni di YouTube, pensata per stare su fondo scuro.
 */
const MOOD_TONES = ['#e0567a', '#8a6cf0', '#38b48a', '#ee8a4c', '#4f9cf0', '#d3a23c', '#c25ad4', '#2fb0b6', '#e06a52', '#6f7ff0']
export function moodColor(title: string): string {
  let h = 0
  for (const ch of title.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return MOOD_TONES[h % MOOD_TONES.length]
}

/** Riquadro di un mood in Cerca: tinta scurita con un bagliore del colore pieno, testo sempre leggibile. */
export function moodTile(color: string): Record<string, string> {
  const top = mix(color, '#0b0b10', 0.42)
  const bottom = mix(color, '#0b0b10', 0.7)
  return {
    backgroundColor: bottom,
    backgroundImage: `radial-gradient(circle at 100% 100%, ${rgba(color, 0.55)} 0%, ${rgba(color, 0)} 62%), linear-gradient(160deg, ${top} 0%, ${bottom} 100%)`,
  }
}
