import { defineStore } from 'pinia'
import { ref, watch } from 'vue-lynx'

import { bedsideWatch, dimScreen, hasBedsideNative, keepAwake, onNativeEvent } from '../services/native'
import { usePlayerStore } from './player'
import { usePrefsStore } from './prefs'

export type Tilt = 'portrait' | 'left' | 'right' | 'flat'

/**
 * Modalità comodino: copertina, orologio e testo in grande. Si apre da sola
 * quando il telefono è in carica, girato in orizzontale e c'è un brano;
 * si chiude quando lo si stacca o lo si rimette in verticale. L'app resta
 * bloccata in verticale: è il contenuto a ruotare (vedi BedsideMode.vue).
 */
export const useBedsideStore = defineStore('bedside', () => {
  const player = usePlayerStore()
  const prefs = usePrefsStore()

  const open = ref(false)
  /** aperta da sola (si richiude da sola) o a mano (resta finché non la chiudi) */
  const auto = ref(false)
  const charging = ref(false)
  const tilt = ref<Tilt>('portrait')
  /** verso del contenuto: 0 verticale, -90 / 90 telefono girato a sinistra / destra */
  const rotation = ref<0 | 90 | -90>(0)

  const rotFor = (t: Tilt): 0 | 90 | -90 | null => (t === 'left' ? -90 : t === 'right' ? 90 : t === 'portrait' ? 0 : null)

  let portraitTimer: ReturnType<typeof setTimeout> | null = null
  onNativeEvent('deepBedside', (payload) => {
    try {
      const s = (typeof payload === 'string' ? JSON.parse(payload) : payload) as { charging: boolean; tilt: Tilt }
      charging.value = !!s.charging
      tilt.value = s.tilt
    } catch {
      return
    }
    const r = rotFor(tilt.value)
    if (open.value && r != null && r !== 0) rotation.value = r
    // apertura automatica
    if (!open.value && prefs.state.bedsideAuto && charging.value && r != null && r !== 0 && player.current) {
      rotation.value = r
      auto.value = true
      show()
    }
    // chiusura automatica: staccato dalla carica, o di nuovo in verticale per un attimo
    if (open.value && auto.value) {
      if (!charging.value) close()
      else if (tilt.value === 'portrait') {
        if (!portraitTimer) portraitTimer = setTimeout(() => (portraitTimer = null, tilt.value === 'portrait' && auto.value && close()), 1500)
      }
    }
  })

  function start() {
    if (hasBedsideNative()) bedsideWatch()
  }

  /** apertura a mano (dal player): segue come è girato il telefono adesso */
  function openManual() {
    const r = rotFor(tilt.value)
    rotation.value = r ?? 0
    auto.value = false
    show()
  }
  function show() {
    open.value = true
    keepAwake(true)
  }
  function close() {
    if (!open.value) return
    open.value = false
    auto.value = false
    keepAwake(false)
    dimScreen(-1)
  }
  /** il verso a mano (tocco sul pulsante di rotazione) */
  function rotate() {
    rotation.value = rotation.value === 0 ? -90 : rotation.value === -90 ? 90 : 0
  }

  // finita la musica e chiuso il player: niente da mostrare
  watch(
    () => player.current,
    (t) => {
      if (!t && open.value) close()
    },
  )

  return { open, auto, charging, tilt, rotation, start, openManual, close, rotate }
})
