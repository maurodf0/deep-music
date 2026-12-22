import { defineStore } from 'pinia'
import { computed, ref } from 'vue-lynx'

import type { CollectionCard, Track } from '../../../shared/music'
import { api, type LibraryImport, type OpenedFile } from '../api/client'
import { importInBackground, openFile } from '../services/files'
import { askNotifications } from '../services/native'
import { usePrefsStore } from './prefs'
import { useLibraryStore } from './library'
import { useUiStore } from './ui'

/**
 * Importazione di una libreria intera: il motore cerca i brani in disparte
 * (anche a foglio chiuso), qui si segue l'avanzamento e alla fine si mette
 * tutto in Libreria: playlist, brani preferiti, album e artisti.
 */
export const useImportAllStore = defineStore('importAll', () => {
  const status = ref<LibraryImport>({ state: 'none' })
  /** ultima importazione finita, per il riepilogo nel foglio */
  const report = ref<{ playlists: number; tracks: number; saved: number; missing: string[] } | null>(null)
  /** file scelto e letto: si aspetta il «sì» prima di importare o ripristinare */
  const opened = ref<OpenedFile | null>(null)
  /** guida «come si fa»: passo aperto, null = chiusa */
  const guide = ref<number | null>(null)
  /** foglio della novità dopo l'aggiornamento */
  const newsOpen = ref(false)
  const tip = (t: string) => {
    const s = usePrefsStore().state
    if (!s.tips.includes(t)) s.tips = [...s.tips, t]
  }
  const newsSeen = () => tip('news-import')
  const guideSeen = () => tip('import-guide')
  const running = computed(() => status.value.state === 'running')
  const progress = computed(() => (status.value.total ? (status.value.done ?? 0) / status.value.total : 0))
  let timer: ReturnType<typeof setTimeout> | null = null
  let saving = false

  async function poll() {
    timer = null
    try {
      status.value = await api.import.library.status()
    } catch {
      /* motore occupato: si riprova */
    }
    if (status.value.state === 'done') return void finish()
    if (status.value.state === 'running') timer = setTimeout(() => void poll(), 1500)
  }

  async function finish() {
    const library = useLibraryStore()
    // la libreria salvata non è ancora stata letta: aggiungere adesso si perderebbe
    if (!library.loaded) {
      timer = setTimeout(() => void poll(), 1500)
      return
    }
    if (saving) return
    saving = true
    try {
      const r = await api.import.library.result()
      let tracks = 0
      // al contrario: ogni playlist nuova va in cima, così resta l'ordine del file
      for (const p of [...r.playlists].reverse()) {
        const same = library.state.playlists.find((x) => x.name === p.name && x.description?.startsWith('Importata'))
        const pl = same ?? library.createPlaylist(p.name)
        const have = new Set(pl.tracks.map((t: Track) => t.id))
        pl.tracks = [...pl.tracks, ...p.tracks.filter((t) => !have.has(t.id))]
        pl.description = `Importata · ${p.tracks.length} di ${p.total} brani`
        pl.updatedAt = Date.now()
        tracks += p.tracks.length
      }
      library.mergeLiked(r.liked)
      tracks += r.liked.length
      const saved = new Set(library.state.saved.map((c: CollectionCard) => c.id))
      const fresh = r.saved.filter((c) => !saved.has(c.id) && saved.add(c.id))
      if (fresh.length) library.state.saved = [...library.state.saved, ...fresh]
      report.value = { playlists: r.playlists.length, tracks, saved: r.saved.length, missing: r.missing }
      status.value = { state: 'none' }
      await api.import.library.drop()
      const ui = useUiStore()
      if (!ui.importOpen) ui.showToast('La tua libreria è arrivata', { icon: 'library', action: { label: 'Vedi', run: () => ui.openImport() } })
    } catch {
      timer = setTimeout(() => void poll(), 4000)
    } finally {
      saving = false
    }
  }

  /** @returns false se annullato */
  async function pick(): Promise<boolean> {
    const f = await openFile()
    if (!f) return false
    report.value = null
    opened.value = f
    return true
  }
  async function start() {
    report.value = null
    opened.value = null
    status.value = await api.import.library.start()
    if (!timer) timer = setTimeout(() => void poll(), 1000)
  }
  async function cancel() {
    if (timer) clearTimeout(timer)
    timer = null
    status.value = { state: 'none' }
    await api.import.library.drop().catch(() => {})
  }
  /** Foglio chiuso, lavoro che continua: su Android anche ad app chiusa. */
  function toBackground() {
    askNotifications()
    const free = importInBackground()
    const ui = useUiStore()
    ui.closeImport()
    ui.showToast(free ? 'Continuo in background: segui la notifica' : 'Continuo mentre usi Deep')
  }
  /** all'avvio: un'importazione lasciata a metà va avanti da sola */
  const resume = () => void poll()

  return { status, guide, newsOpen, newsSeen, guideSeen, toBackground, opened, pick, report, running, progress, start, cancel, resume }
})
