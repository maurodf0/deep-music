import { inject, watch, type InjectionKey, type Ref } from 'vue-lynx'

/**
 * Pagina in primo piano o nascosta. Le pagine visitate restano montate nella
 * pila (vedi PageStack): al posto di onActivated / onDeactivated di KeepAlive
 * si ascolta questo valore, che ogni pagina riceve da PageSlot.
 */
export const PAGE_ACTIVE: InjectionKey<Readonly<Ref<boolean>>> = Symbol('pageActive')

/** true finché la pagina che contiene il componente è quella in primo piano */
export function usePageActive(): Readonly<Ref<boolean>> | null {
  return inject(PAGE_ACTIVE, null)
}

/** la pagina torna in primo piano (non al primo montaggio: per quello c'è onMounted) */
export function onPageShow(fn: () => void) {
  const active = usePageActive()
  if (active) watch(active, (v) => v && fn())
}

/** la pagina passa dietro a un'altra (resta montata) */
export function onPageHide(fn: () => void) {
  const active = usePageActive()
  if (active) watch(active, (v) => !v && fn())
}
