import {
  computed,
  inject,
  onMounted,
  onUnmounted,
  provide,
  watch,
  type ComputedRef,
  type InjectionKey,
} from 'vue-lynx'

import type { Palette } from '../../../shared/music'
import { onPageHide, onPageShow } from './pageActive'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import type { M3Scheme } from '../utils/m3'
import { surfaceFrom, type Surface } from '../utils/surface'

const DEFAULT_PALETTE: Palette = { primary: '#08080c', secondary: '#ffffff', deep: '#08080c', isLight: false, edge: '#08080c', edgeIsLight: false }
const DEFAULT_TONE: Surface = surfaceFrom(DEFAULT_PALETTE, 'dark', 'medium')

export const SURFACE_KEY: InjectionKey<ComputedRef<Surface>> = Symbol('surface')

let owners = 0

/**
 * Calcola la superficie di una pagina full-bleed dalla palette, la rende
 * disponibile ai figli (TrackRow, icone) e colora la tab bar finché la pagina
 * è visibile (anche quando torna in primo piano dalla pila delle pagine).
 */
export function useSurface(palette: () => Palette | undefined, opts: { tintTabBar?: boolean } = {}) {
  const prefs = usePrefsStore()
  const ui = useUiStore()
  const owner = ++owners

  const surface = computed(() => {
    const p = palette()
    // con un accento scelto a mano i pulsanti usano quello; altrimenti il colore della copertina
    const override = prefs.state.accentMode === 'artwork' ? undefined : prefs.scheme
    return p ? surfaceFrom(p, prefs.state.surfaceStyle, prefs.state.gradientIntensity, override, prefs.state.colorStyle) : DEFAULT_TONE
  })
  provide(SURFACE_KEY, surface)

  if (opts.tintTabBar !== false) {
    let visible = false
    const apply = () => visible && ui.setTint(owner, surface.value.deep, false)
    const show = () => {
      visible = true
      apply()
    }
    const hide = () => {
      visible = false
      ui.clearTint(owner)
    }
    onMounted(show)
    onPageShow(show)
    onPageHide(hide)
    onUnmounted(hide)
    watch(surface, apply)
  }

  return surface
}

/**
 * Toni della superficie in cui si trova il componente: quella della pagina
 * full-bleed, altrimenti quella dell'app (schema M3 della copertina in riproduzione).
 */
export function useTone(): ComputedRef<Surface> {
  const injected = inject(SURFACE_KEY, null)
  if (injected) return injected
  const prefs = usePrefsStore()
  return computed(() => surfaceFrom(DEFAULT_PALETTE, 'adaptive', 'medium', prefs.scheme))
}

/** Schema M3 del contesto (pagina full-bleed o app): per colorare icone e componenti. */
export function useScheme(): ComputedRef<M3Scheme> {
  const tone = useTone()
  return computed(() => tone.value.scheme)
}
