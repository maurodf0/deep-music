import { reactive, watch } from 'vue-lynx'

import { getAudioEngine } from '../services/audio'
import { onNativeEvent } from '../services/native'

/**
 * Livello della musica in riproduzione (0–1), per il player che respira con
 * il brano: `level` è l'energia complessiva, `bass` quella dei bassi.
 * Il motore lo misura solo mentre qualcuno lo chiede (`useAudioLevel`).
 */
export const audioLevel = reactive({ level: 0, bass: 0, supported: false })

let listening = false
let users = 0

function listen() {
  if (listening) return
  listening = true
  onNativeEvent('deepLevel', (p) => {
    try {
      const v = (typeof p === 'string' ? JSON.parse(p) : p) as { l?: number; b?: number }
      audioLevel.level = Math.max(0, Math.min(1, Number(v.l) || 0))
      audioLevel.bass = Math.max(0, Math.min(1, Number(v.b) || 0))
    } catch {
      /* evento non valido */
    }
  })
}

/** Accende la misura finché `active()` è vero (e il componente è montato). */
export function useAudioLevel(active: () => boolean) {
  listen()
  const engine = getAudioEngine()
  let on = false
  const set = (v: boolean) => {
    if (v === on) return
    on = v
    users += v ? 1 : -1
    audioLevel.supported = !!engine.setVisualizer?.(users > 0)
    if (users <= 0) {
      audioLevel.level = 0
      audioLevel.bass = 0
    }
  }
  const stop = watch(active, (v) => set(!!v), { immediate: true })
  return () => {
    stop()
    set(false)
  }
}
