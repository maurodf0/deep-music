/**
 * Cambio brano come sul telefono e sul computer: «Dissolvenza», «Onda» o
 * «Aurora». La scelta si fa dal player e resta sulla TV.
 */
import { h } from './dom'

export type TrackChangeFx = 'fade' | 'wave' | 'aurora'
export const FX_LABEL: Record<TrackChangeFx, string> = { fade: 'Dissolvenza', wave: 'Onda', aurora: 'Aurora' }
const ORDER: TrackChangeFx[] = ['fade', 'wave', 'aurora']
const KEY = 'deep.tv.trackChange'

export function trackFx(): TrackChangeFx {
  const v = localStorage.getItem(KEY) as TrackChangeFx | null
  return v && ORDER.includes(v) ? v : 'fade'
}

export function nextTrackFx(): TrackChangeFx {
  const v = ORDER[(ORDER.indexOf(trackFx()) + 1) % ORDER.length]
  localStorage.setItem(KEY, v)
  return v
}

/** un elemento di passaggio, che si toglie da solo a fine animazione */
function ghost(host: HTMLElement, before: Node | null, cls: string, background: string) {
  const el = h('div', { class: cls })
  el.style.background = background
  host.insertBefore(el, before)
  setTimeout(() => el.remove(), 1800)
}

/** onda o aloni del colore nuovo (esadecimale) sopra lo sfondo di `host` */
export function playTrackFx(host: HTMLElement, before: Node | null, color: string) {
  const kind = trackFx()
  if (kind === 'wave') ghost(host, before, 'fx-wave', `radial-gradient(circle, ${color}26 0%, ${color}40 40%, ${color}99 62%, ${color}00 70%)`)
  if (kind === 'aurora') {
    const halo = `radial-gradient(circle, ${color}8c 0%, ${color}54 45%, ${color}00 70%)`
    ghost(host, before, 'fx-blob fx-blob--0', halo)
    ghost(host, before, 'fx-blob fx-blob--1', halo)
  }
}

/** lo sfondo di prima che se ne va (dove il nuovo non sfuma da solo) */
export function fadeOutOld(host: HTMLElement, before: Node | null, background: string) {
  ghost(host, before, `fx-old fx-old--${trackFx()}`, background)
}
