import { ref, watch, type Ref } from 'vue-lynx'

import { useUiStore } from '../stores/ui'

/**
 * Numero che "conta" fino al valore: parte da 0 e rallenta verso la fine
 * (curva esponenziale). Si riparte a ogni cambio del valore.
 */
export function useCountUp(target: () => number, ms = 1200): Ref<number> {
  const ui = useUiStore()
  const shown = ref(0)
  let run = 0
  watch(
    target,
    (end) => {
      const id = ++run
      if (ui.reduceMotion || !end) {
        shown.value = end
        return
      }
      const t0 = Date.now()
      const step = () => {
        if (id !== run) return
        const p = Math.min(1, (Date.now() - t0) / ms)
        shown.value = p >= 1 ? end : end * (1 - Math.pow(2, -10 * p))
        if (p < 1) setTimeout(step, 16)
      }
      step()
    },
    { immediate: true },
  )
  return shown
}
