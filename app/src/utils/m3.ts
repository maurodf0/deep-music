/**
 * Material 3: schema di colori calcolato dal colore della copertina.
 *
 * Si usa la variante "Content" (quella dei player multimediali di Android):
 * il colore della copertina resta riconoscibile (primaryContainer è proprio
 * quel colore) e le copertine in bianco e nero danno uno schema grigio, mai
 * una tinta inventata. Per ora solo tema scuro.
 */
import { contrast } from './color'
import { argbFromHex, hexFromArgb, Hct, SchemeContent, TonalPalette } from '@material/material-color-utilities'

export interface M3Scheme {
  seed: string
  primary: string
  onPrimary: string
  primaryContainer: string
  onPrimaryContainer: string
  inversePrimary: string
  secondary: string
  onSecondary: string
  secondaryContainer: string
  onSecondaryContainer: string
  tertiary: string
  onTertiary: string
  tertiaryContainer: string
  onTertiaryContainer: string
  error: string
  onError: string
  errorContainer: string
  onErrorContainer: string
  surface: string
  surfaceDim: string
  surfaceBright: string
  surfaceContainerLowest: string
  surfaceContainerLow: string
  surfaceContainer: string
  surfaceContainerHigh: string
  surfaceContainerHighest: string
  onSurface: string
  onSurfaceVariant: string
  inverseSurface: string
  inverseOnSurface: string
  outline: string
  outlineVariant: string
  scrim: string
}

const ROLES = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'inversePrimary',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'tertiary',
  'onTertiary',
  'tertiaryContainer',
  'onTertiaryContainer',
  'error',
  'onError',
  'errorContainer',
  'onErrorContainer',
  'surface',
  'surfaceDim',
  'surfaceBright',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'onSurface',
  'onSurfaceVariant',
  'inverseSurface',
  'inverseOnSurface',
  'outline',
  'outlineVariant',
  'scrim',
] as const satisfies readonly (keyof M3Scheme)[]

/** Seme per le copertine in bianco e nero (o quando non suona niente). */
export const NEUTRAL_SEED = '#808080'

/**
 * Stile dei colori (impostazione in Aspetto): i componenti sono sempre M3,
 * cambia solo come si ricava lo schema dalla copertina.
 * - material: schema M3 standard, accento chiaro e pastello;
 * - vivid: accento acceso (il colore pieno della copertina), fondi quasi neri.
 */
export type ColorStyle = 'material' | 'vivid'

/** testo e contenitore su cui sta: contrasto minimo garantito */
const ON_CONTAINER = [
  ['onPrimaryContainer', 'primaryContainer'],
  ['onSecondaryContainer', 'secondaryContainer'],
  ['onTertiaryContainer', 'tertiaryContainer'],
  ['onPrimary', 'primary'],
] as const satisfies readonly (readonly [keyof M3Scheme, keyof M3Scheme])[]
const MIN_CONTRAST = 6

/** Stessa tinta, schiarita o scurita finché si legge bene sul fondo dato. */
function readableOn(fg: string, bg: string): string {
  if (contrast(fg, bg) >= MIN_CONTRAST) return fg
  const c = Hct.fromInt(argbFromHex(fg))
  const palette = TonalPalette.fromHueAndChroma(c.hue, c.chroma)
  const from = Math.round(c.tone)
  let best = fg
  for (const step of contrast('#ffffff', bg) >= contrast('#000000', bg) ? [2, -2] : [-2, 2]) {
    for (let t = from; t >= 0 && t <= 100; t += step) {
      const hex = hexFromArgb(palette.tone(t))
      if (contrast(hex, bg) > contrast(best, bg)) best = hex
      if (contrast(hex, bg) >= MIN_CONTRAST) return hex
    }
  }
  return best
}

const cache = new Map<string, M3Scheme>()

/** Schema scuro dal colore della copertina (memorizzato: si ricalcola solo per colori nuovi). */
export function m3Scheme(seed: string | undefined | null, style: ColorStyle = 'material'): M3Scheme {
  const hex = (seed && /^#[0-9a-f]{6}$/i.test(seed) ? seed : NEUTRAL_SEED).toLowerCase()
  const key = `${style}:${hex}`
  const hit = cache.get(key)
  if (hit) return hit
  const s = new SchemeContent(Hct.fromInt(argbFromHex(hex)), true, 0, '2025')
  const out = { seed: hex } as M3Scheme
  for (const r of ROLES) out[r] = hexFromArgb(s[r])
  if (style === 'vivid') vivify(out, hex)
  // «Content» lascia i testi sui contenitori poco staccati: si portano a un contrasto comodo
  for (const [fg, bg] of ON_CONTAINER) out[fg] = readableOn(out[fg], out[bg])
  if (cache.size > 300) cache.delete(cache.keys().next().value as string)
  cache.set(key, out)
  return out
}

/**
 * Variante "accesa": stessi ruoli, ma l'accento è il colore della copertina a
 * piena saturazione e le superfici sono quasi nere con appena la sua tinta.
 * Le copertine grigie restano grigie (croma bassa = nessuna tinta inventata).
 */
function vivify(out: M3Scheme, hex: string) {
  const seed = Hct.fromInt(argbFromHex(hex))
  const grey = seed.chroma < 10
  const hue = seed.hue
  const accent = TonalPalette.fromHueAndChroma(hue, grey ? seed.chroma : Math.max(seed.chroma, 60))
  const tint = TonalPalette.fromHueAndChroma(hue, grey ? 0 : 6)
  const tonal = TonalPalette.fromHueAndChroma(hue, grey ? 4 : 28)
  const t = (p: TonalPalette, tone: number) => hexFromArgb(p.tone(tone))

  out.primary = t(accent, 66)
  out.onPrimary = t(accent, 8)
  out.primaryContainer = t(accent, 46)
  out.onPrimaryContainer = '#ffffff'
  out.inversePrimary = t(accent, 40)
  out.secondaryContainer = t(tonal, 22)
  out.onSecondaryContainer = t(tonal, 92)
  out.surface = t(tint, 4)
  out.surfaceDim = t(tint, 4)
  out.surfaceContainerLowest = t(tint, 2)
  out.surfaceContainerLow = t(tint, 7)
  out.surfaceContainer = t(tint, 9)
  out.surfaceContainerHigh = t(tint, 13)
  out.surfaceContainerHighest = t(tint, 18)
  out.surfaceBright = t(tint, 22)
  out.onSurface = '#ffffff'
  out.onSurfaceVariant = t(tint, 76)
  out.outline = t(tint, 55)
  out.outlineVariant = t(tint, 24)
}

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** Variabili CSS `--md-<ruolo>` (es. --md-primary, --md-surface-container-high). */
export function m3Vars(s: M3Scheme): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const r of ROLES) vars[`--md-${kebab(r)}`] = s[r]
  return vars
}

/**
 * Velo di stato M3 (hover/pressione/trascinamento): il colore del contenuto
 * sopra il contenitore, con opacità fissa.
 */
export const STATE_LAYER = { hover: 0.08, focus: 0.1, pressed: 0.1, dragged: 0.16 } as const
