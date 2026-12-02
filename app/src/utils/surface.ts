/**
 * "Superficie" delle pagine full-bleed in stile Apple Music: la copertina
 * occupa tutta la larghezza e sfuma nel colore del suo bordo inferiore, che
 * diventa lo sfondo dell'intera pagina. Da quel colore derivano testi,
 * pulsanti e icone (scuri se lo sfondo è chiaro, chiari altrimenti).
 */
import type { Palette } from '../../../shared/music'
import { mix, rgba } from './color'
import { m3Scheme, m3Vars, NEUTRAL_SEED, type ColorStyle, type M3Scheme } from './m3'

export type SurfaceStyle = 'adaptive' | 'dark'
export type Intensity = 'soft' | 'medium' | 'strong'

export interface Surface {
  /** colore subito sotto la copertina (tinta scurita) */
  bg: string
  /** colore verso cui la pagina sfuma scendendo: nero appena tinto */
  deep: string
  light: boolean
  text1: string
  text2: string
  text3: string
  /** pulsante principale (Riproduci) */
  primaryBg: string
  primaryText: string
  /** colore primario (accento) usato da pulsanti, barre e indicatori */
  accent: string
  /** pulsanti secondari tonali (secondary container M3) e loro contenuto */
  chipBg: string
  chipText: string
  /** separatori */
  hairline: string
  /** schema M3 completo, per i componenti che usano altri ruoli */
  scheme: M3Scheme
  /** stile del contenitore pagina: fondo + variabili CSS che cascano sui figli */
  pageStyle: Record<string, string>
}

/**
 * Superficie Material 3: tutti i colori sono ruoli dello schema M3 calcolato
 * dal colore in evidenza della copertina (variante Content, vedi utils/m3):
 * - fondo della pagina = surface (o surface container per "forte"), mai il colore pieno;
 * - pulsante principale = primary / on-primary;
 * - pulsanti secondari tonali = secondary container;
 * - testi = on-surface / on-surface-variant / outline.
 * Lo stile "dark" usa il fondo più scuro (surface container lowest).
 */
const BAND: Record<Intensity, keyof M3Scheme> = {
  soft: 'surfaceContainerLow',
  medium: 'surfaceContainer',
  strong: 'surfaceContainerHigh',
}

/** Schema M3 della copertina (o quello passato, se l'accento è scelto a mano). */
export function schemeOf(p: Palette, override?: M3Scheme, colorStyle: ColorStyle = 'material'): M3Scheme {
  return override ?? m3Scheme(p.accent ?? NEUTRAL_SEED, colorStyle)
}

/** Fondo scurissimo nella tinta di un colore (surface M3). */
export function deepTone(hex: string): string {
  return m3Scheme(hex).surface
}

export function surfaceFrom(
  p: Palette,
  style: SurfaceStyle,
  intensity: Intensity,
  override?: M3Scheme,
  colorStyle: ColorStyle = 'material',
): Surface {
  const m = schemeOf(p, override, colorStyle)
  const dark = style === 'dark'
  const deep = dark ? m.surfaceContainerLowest : m.surface
  const bg = dark ? m.surface : m[BAND[intensity]]

  const surface: Omit<Surface, 'pageStyle'> = {
    bg,
    deep,
    light: false,
    text1: m.onSurface,
    text2: m.onSurfaceVariant,
    text3: m.outline,
    primaryBg: m.primary,
    primaryText: m.onPrimary,
    accent: m.primary,
    chipBg: m.secondaryContainer,
    chipText: m.onSecondaryContainer,
    hairline: m.outlineVariant,
    scheme: m,
  }
  return {
    ...surface,
    pageStyle: {
      backgroundColor: deep,
      ...m3Vars(m),
      '--label': surface.text1,
      '--label-2': surface.text2,
      '--label-3': surface.text3,
      '--hairline': surface.hairline,
      '--surface-2': surface.chipBg,
      '--accent': m.primary,
      '--accent-2': m.primaryContainer,
      '--on-accent': m.onPrimary,
    },
  }
}

/** Fascia sotto la copertina: dalla tinta al quasi nero. */
export function bandGradient(s: Surface): Record<string, string> {
  return { backgroundImage: `linear-gradient(180deg, ${s.bg} 0%, ${mix(s.bg, s.deep, 0.55)} 45%, ${s.deep} 100%)` }
}

/** Da dove parte la sfumatura sulla copertina (in % dell'altezza). */
const FADE_START: Record<Intensity, number> = { soft: 58, medium: 46, strong: 34 }

/**
 * Sfumatura sopra la copertina, morbida come in Apple Music: parte
 * trasparente e arriva al colore della pagina con una curva "ease", così non
 * si vede mai il punto in cui l'immagine finisce.
 */
export function imageFade(bg: string, intensity: Intensity, start?: number): Record<string, string> {
  const s0 = start ?? FADE_START[intensity]
  const at = (k: number) => Math.round(s0 + (100 - s0) * k)
  const stops = [
    [0, 0],
    [0.2, 0.08],
    [0.4, 0.26],
    [0.6, 0.52],
    [0.78, 0.78],
    [0.9, 0.93],
    [1, 1],
  ]
    .map(([k, a]) => `${rgba(bg, a)} ${at(k)}%`)
    .join(', ')
  return { backgroundImage: `linear-gradient(180deg, ${rgba(bg, 0)} 0%, ${stops})` }
}

/** Velo leggero in cima alla copertina, per leggere i pulsanti sopra immagini chiare. */
export function topScrim(): Record<string, string> {
  return {
    backgroundImage:
      'linear-gradient(180deg, rgba(0, 0, 0, 0.58) 0%, rgba(0, 0, 0, 0.46) 34%, rgba(0, 0, 0, 0.24) 62%, rgba(0, 0, 0, 0.08) 84%, rgba(0, 0, 0, 0) 100%)',
  }
}

export const GLOW_SCALE: Record<Intensity, number> = { soft: 0.6, medium: 1, strong: 1.4 }

/** Colore di fondo dell'app, per tornare al tema scuro fuori dalle pagine colorate. */
export const APP_BG = m3Scheme(NEUTRAL_SEED).surface

export function tabBarFade(bg: string): Record<string, string> {
  return {
    backgroundImage: `linear-gradient(180deg, ${rgba(bg, 0)} 0%, ${rgba(bg, 0.88)} 34%, ${bg} 62%)`,
  }
}

