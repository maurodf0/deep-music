import { reactive } from 'vue-lynx'

/** Piattaforma corrente: 'iOS' | 'Android' | 'web' (Lynx for Web) */
export const platform: string =
  (typeof SystemInfo !== 'undefined' && SystemInfo?.platform) || 'web'

function globalProps(): Record<string, unknown> {
  try {
    return (lynx as unknown as { __globalProps?: Record<string, unknown> }).__globalProps ?? {}
  } catch {
    return {}
  }
}

/**
 * Margine superiore per status bar / Dynamic Island. Lynx non espone
 * env(safe-area-inset-*): se l'host lo passa nei globalProps lo usiamo,
 * altrimenti valori ragionevoli per piattaforma.
 */
export function safeAreaTop(): number {
  const fromHost = Number(globalProps().safeAreaTop)
  if (Number.isFinite(fromHost) && fromHost > 0) return fromHost
  if (platform === 'iOS') return 54
  if (platform === 'Android') return 30
  return 12
}

export function safeAreaBottom(): number {
  const fromHost = Number(globalProps().safeAreaBottom)
  if (Number.isFinite(fromHost) && fromHost >= 0) return fromHost
  return platform === 'iOS' ? 24 : 8
}

/* ------------------------------------------------------------ finestra / layout */

/** Dimensioni della finestra (solo web: Mac, iPhone, browser); 0 = non note. */
export const viewport = reactive({ w: 0, h: 0 })
{
  const gp = globalProps()
  viewport.w = Number(gp.winW) || 0
  viewport.h = Number(gp.winH) || 0
}

/** Larghezza della barra laterale nel layout desktop. */
export const SIDEBAR_W = 232
/** Altezza della barra del player in basso nel layout desktop. */
export const DESKTOP_BAR_H = 88
/** Larghezza massima della colonna dei contenuti. */
const MAX_CONTENT = 1400
/** Da questa larghezza di finestra si passa al layout desktop (barra laterale). */
const DESKTOP_MIN = 900

/** Layout desktop: solo sulla versione web (Mac), con finestra larga. */
export function isDesktop(): boolean {
  return platform === 'web' && viewport.w >= DESKTOP_MIN
}

/** Larghezza dell'area dei contenuti (colonna principale). */
export function contentWidth(): number {
  // sul Mac i contenuti riempiono la finestra accanto alla barra laterale (fino a 1400 px)
  if (isDesktop()) return Math.min(MAX_CONTENT, viewport.w - SIDEBAR_W)
  return viewport.w > 0 ? viewport.w : 0
}

/** Larghezza dello schermo in px logici (nel desktop: della colonna dei contenuti). */
export function screenWidth(): number {
  const cw = contentWidth()
  if (cw > 0) return cw
  try {
    const w = SystemInfo?.pixelWidth
    const r = SystemInfo?.pixelRatio
    if (w && r) return Math.round(w / r)
  } catch {
    /* SystemInfo assente (web) */
  }
  return 390
}

/** Altezza dello schermo in px logici. */
export function screenHeight(): number {
  if (viewport.h > 0) return viewport.h
  try {
    const h = SystemInfo?.pixelHeight
    const r = SystemInfo?.pixelRatio
    if (h && r) return Math.round(h / r)
  } catch {
    /* SystemInfo assente (web) */
  }
  return 844
}

export function defaultBridgeUrl(): string {
  const fromHost = globalProps().bridgeUrl
  if (typeof fromHost === 'string' && fromHost) return fromHost
  return __BRIDGE_URL__
}

/** Chiave di sessione del motore interno (vuota in sviluppo). */
export function engineKey(): string {
  const v = globalProps().engineKey
  return typeof v === 'string' ? v : ''
}

/** App installata (APK/iOS) con motore interno: nessun bridge da configurare. */
export function isStandalone(): boolean {
  return globalProps().standalone === true
}

/** Versione dell'app installata (dall'host), altrimenti quella di sviluppo. */
export function appVersion(): string {
  const v = globalProps().appVersion
  return typeof v === 'string' && v ? v : 'sviluppo'
}

/** Link con cui l'app è stata aperta (condivisione / tocco su un link), se c'è. */
export function initialLink(): string {
  const v = globalProps().link
  return typeof v === 'string' ? v : ''
}
