import { reactive } from 'vue-lynx'

/**
 * Token dei colori per il codice (proprietà delle icone, stili calcolati).
 * Gli stessi valori esistono come variabili CSS in styles/tokens.css: nei
 * blocchi <style> si usano quelle, negli script questi.
 *
 * Il colore "vero" dell'app arriva dalla copertina in riproduzione (accento,
 * tinte, ombre): qui ci sono solo i neutri e i colori di stato.
 */

/**
 * Testo e icone su fondo scuro, dal più forte al più tenue. Reattivo: segue
 * i ruoli M3 dello schema dell'app (on-surface, on-surface-variant, outline,
 * outline-variant), così anche le icone prendono la tinta della copertina.
 */
export const ink = reactive({
  primary: '#e5e2e1',
  secondary: '#c4c7c7',
  tertiary: '#8e9192',
  faint: '#444748',
  /** testo sopra un fondo chiaro (accento chiaro, chip attiva) */
  onLight: '#0b0b10',
})

/** Allinea `ink` allo schema M3 corrente (chiamato dallo store delle preferenze). */
export function setInk(m: { onSurface: string; onSurfaceVariant: string; outline: string; outlineVariant: string }) {
  ink.primary = m.onSurface
  ink.secondary = m.onSurfaceVariant
  ink.tertiary = m.outline
  ink.faint = m.outlineVariant
}

/** Superfici neutre: fondo, card, elementi in rilievo, linee. */
export const surface = {
  base: '#08080c',
  card: '#101218',
  raise: '#181b23',
  line: 'rgba(255,255,255,0.08)',
  tint1: 'rgba(255,255,255,0.04)',
  tint2: 'rgba(255,255,255,0.07)',
  tint3: 'rgba(255,255,255,0.11)',
  scrim: 'rgba(0,0,0,0.55)',
} as const

/** Colori di stato (separati dall'accento). */
export const status = {
  danger: '#ff5a6e',
  success: '#10b981',
  warning: '#f59e0b',
} as const

/**
 * Scala tipografica Material 3 (px): dimensione, interlinea, peso.
 * display/headline grandi usano il carattere "Deep Display"; il resto quello di sistema (Roboto su Android).
 */
export const typescale = {
  displayLarge: { size: 57, line: 64, weight: 400 },
  displayMedium: { size: 45, line: 52, weight: 400 },
  displaySmall: { size: 36, line: 44, weight: 400 },
  headlineLarge: { size: 32, line: 40, weight: 400 },
  headlineMedium: { size: 28, line: 36, weight: 400 },
  headlineSmall: { size: 24, line: 32, weight: 400 },
  titleLarge: { size: 22, line: 28, weight: 400 },
  titleMedium: { size: 16, line: 24, weight: 500 },
  titleSmall: { size: 14, line: 20, weight: 500 },
  bodyLarge: { size: 16, line: 24, weight: 400 },
  bodyMedium: { size: 14, line: 20, weight: 400 },
  bodySmall: { size: 12, line: 16, weight: 400 },
  labelLarge: { size: 14, line: 20, weight: 500 },
  labelMedium: { size: 12, line: 16, weight: 500 },
  labelSmall: { size: 11, line: 16, weight: 500 },
} as const

/** Scorciatoie della scala (px), allineate a quella M3. */
export const type = { caption: 12, sub: 14, body: 16, headline: 16, title: 24, large: 36, display: 45 } as const

/**
 * Scala delle forme Material 3 (raggio degli angoli, px). M3 Expressive usa
 * forme molto arrotondate: pulsanti e chip a pillola (full), card large/xl.
 */
export const shape = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  lgPlus: 20,
  xl: 28,
  xlPlus: 32,
  xxl: 48,
  full: 999,
} as const

/** Scala delle spaziature (px). */
export const space = [2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const
