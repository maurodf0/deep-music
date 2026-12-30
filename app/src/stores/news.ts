import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue-lynx'

import { openSheets } from '../composables/sheetDrag'
import { NEWS } from '../news'
import { loadState, saveState } from '../services/storage'
import { newer, unseenSlides, type NewsSlide } from '../utils/news'
import { usePrefsStore } from './prefs'
import { useUiStore } from './ui'
import { useUpdateStore } from './update'

/**
 * Popup «Novità»: una volta sola, alla prima apertura dopo un aggiornamento.
 * Le schede (src/news.ts) sono dentro l'app, quindi si vedono anche senza rete.
 * L'ultima versione vista resta su questo dispositivo: ognuno si aggiorna per conto suo.
 */
const KEY = 'newsSeen'
const RETRY_MS = 15_000

export const useNewsStore = defineStore('news', () => {
  const current = __UI_VERSION__
  const open = ref(false)
  const slides = shallowRef<NewsSlide[]>([])
  /** le ultime novità con schede: si rivedono da Impostazioni → Aiuto e info */
  const latest = NEWS.find((r) => !newer(r.version, current))

  /** da chiamare all'avvio */
  async function checkOnLaunch(): Promise<void> {
    const prefs = usePrefsStore()
    // preferenze non ancora lette: non si sa se è una prima installazione
    if (!prefs.loaded) return void setTimeout(() => void checkOnLaunch(), RETRY_MS)
    // prima installazione: è tutto nuovo, ci pensa la guida iniziale
    if (!prefs.state.onboarded) return saveState(KEY, current)
    const list = unseenSlides(NEWS, current, await loadState<string>(KEY))
    if (list.length) present(list)
  }

  /** non sopra il player o un altro foglio: si riprova tra poco */
  function present(list: NewsSlide[]) {
    const ui = useUiStore()
    if (ui.nowPlayingOpen || ui.onboardingOpen || openSheets.value || useUpdateStore().open) return void setTimeout(() => present(list), RETRY_MS)
    slides.value = list
    open.value = true
    // segnate subito: se l'app si chiude con il popup aperto non ricompare
    saveState(KEY, current, 0)
  }

  function show() {
    if (!latest) return
    slides.value = latest.slides
    open.value = true
  }

  return { open, slides, latest, checkOnLaunch, show }
})
