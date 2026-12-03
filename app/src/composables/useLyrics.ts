import { computed } from 'vue-lynx'

import type { Lyrics } from '../../../shared/music'
import { api } from '../api/client'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { useResource } from './useResource'

export const LYRICS_LANGS = [
  { code: 'it', label: 'Italiano' },
  { code: 'en', label: 'Inglese' },
  { code: 'es', label: 'Spagnolo' },
  { code: 'fr', label: 'Francese' },
  { code: 'de', label: 'Tedesco' },
  { code: 'pt', label: 'Portoghese' },
  { code: 'ja', label: 'Giapponese' },
  { code: 'ko', label: 'Coreano' },
]

export interface LyricLine {
  text: string
  translation?: string
  /** inizio della riga in secondi (testo sincronizzato) */
  t?: number
}

/**
 * Testo del brano corrente con traduzione facoltativa. Se la traduzione ha lo
 * stesso numero di righe dell'originale le affianchiamo riga per riga
 * (vista interlineare, come Apple Music); altrimenti la mostriamo in blocco.
 */
/** `always`: carica il testo anche se la scheda dei testi del player è chiusa (modalità comodino) */
export function useLyrics(opts: { always?: () => boolean } = {}) {
  const player = usePlayerStore()
  const prefs = usePrefsStore()
  const ui = useUiStore()

  const lyrics = useResource<Lyrics>(
    () => ((ui.playerTab === 'lyrics' || opts.always?.()) && player.current && !player.current.podcast ? `lyrics:${player.current.id}:${prefs.state.lyricsSource}` : null),
    () => api.lyrics(player.current!, prefs.state.lyricsSource),
    { staleMs: 24 * 3600_000 },
  )

  const translation = useResource(
    () => {
      const text = lyrics.data.value?.text
      if (!prefs.state.lyricsTranslate || !text || !player.current) return null
      return `tr:${prefs.state.lyricsLang}:${player.current.id}:${lyrics.data.value?.provider ?? ''}`
    },
    () => api.translate(lyrics.data.value!.text, prefs.state.lyricsLang),
    { staleMs: 24 * 3600_000 },
  )

  /** true se il testo è già nella lingua scelta (non serve tradurre) */
  const sameLanguage = computed(() => translation.data.value?.source === prefs.state.lyricsLang)

  const lines = computed<LyricLine[]>(() => {
    const text = lyrics.data.value?.text ?? ''
    if (!text) return []
    const orig = text.split('\n')
    const tr = translation.data.value
    const useTr = prefs.state.lyricsTranslate && tr && tr.aligned && !sameLanguage.value
    const synced = lyrics.data.value?.synced
    return orig.map((line, i) => ({
      text: line,
      translation: useTr && line.trim() ? tr.lines[i] : undefined,
      t: synced?.[i]?.t,
    }))
  })

  /** riga in corso (testo sincronizzato), -1 se prima dell'inizio o non sincronizzato */
  const activeLine = computed(() => {
    const synced = lyrics.data.value?.synced
    if (!synced?.length) return -1
    // piccolo anticipo: la riga si accende mentre inizia, non dopo
    const pos = player.position + 0.25
    let lo = -1
    for (let i = 0; i < synced.length; i++) {
      if (synced[i].t <= pos) lo = i
      else break
    }
    return lo
  })
  const isSynced = computed(() => !!lyrics.data.value?.synced?.length)

  /** traduzione non allineabile: la mostriamo come blocco unico sotto al testo */
  const blockTranslation = computed(() => {
    const tr = translation.data.value
    return prefs.state.lyricsTranslate && tr && !tr.aligned && !sameLanguage.value ? tr.lines.join('\n') : ''
  })

  return { lyrics, translation, lines, blockTranslation, sameLanguage, activeLine, isSynced }
}
