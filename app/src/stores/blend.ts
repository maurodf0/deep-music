import { defineStore } from 'pinia'
import { ref } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api, type BlendTaste, type TasteTrack } from '../api/client'
import { copyText, deepLink, shareRawText } from '../services/share'
import { loadState, saveState } from '../services/storage'
import router from '../router'
import { useLibraryStore } from './library'
import { usePrefsStore } from './prefs'
import { useStatsStore } from './stats'
import { prettyCode, useTogetherStore } from './together'
import { useUiStore } from './ui'
import { errorText } from '../utils/errors'

/**
 * Mix in comune con un amico: ognuno manda i suoi brani più ascoltati
 * (cifrati, tramite un codice) e Deep li unisce in una playlist con i gusti
 * di entrambi. Chi crea il codice riceve il mix quando l'amico risponde,
 * anche ore dopo.
 */
const POLL_MS = 15_000
const EXPIRE_MS = 12 * 3600_000
const MIX_SIZE = 40

interface Pending {
  code: string
  at: number
}

export const useBlendStore = defineStore('blend', () => {
  const pending = ref<Pending | null>(null)
  const busy = ref(false)
  const error = ref('')
  /** playlist appena creata (il foglio mostra «Apri il mix») */
  const lastMix = ref<{ id: string; name: string; affinity: number } | null>(null)
  let timer: ReturnType<typeof setInterval> | null = null

  function myName() {
    const prefs = usePrefsStore()
    return prefs.state.togetherName || prefs.state.displayName || useTogetherStore().myName()
  }

  /** i tuoi gusti: brani più ascoltati negli ultimi 90 giorni circa (o da sempre) */
  function myTaste(): { tracks: TasteTrack[]; artists: string[]; covers: Map<string, string> } {
    const stats = useStatsStore()
    let top = stats.topTracks('30d', 40)
    if (top.length < 20) top = stats.topTracks('all', 40)
    const artists = (stats.topArtists('30d', 15).length >= 5 ? stats.topArtists('30d', 15) : stats.topArtists('all', 15)).map((a) => a.artist.name)
    const covers = new Map<string, string>()
    for (const r of top) if (r.track.artwork) covers.set(r.track.id, r.track.artwork)
    return { tracks: top.map((r) => [r.track.id, r.track.title, r.track.artists[0]?.name ?? ''] as TasteTrack), artists, covers }
  }
  const hasTaste = () => useStatsStore().topTracks('all', 5).length >= 5

  async function load() {
    const p = await loadState<Pending>('blendPending')
    if (p && Date.now() - p.at < EXPIRE_MS) {
      pending.value = p
      watchPending()
    }
  }

  async function create() {
    if (busy.value) return
    error.value = ''
    busy.value = true
    try {
      const t = myTaste()
      const r = await api.blend.start({ name: myName(), tracks: t.tracks, artists: t.artists })
      if (!r.code) throw new Error(r.error || 'Non riesco a creare il codice')
      pending.value = { code: r.code, at: Date.now() }
      saveState('blendPending', pending.value)
      watchPending()
    } catch (e) {
      error.value = errorText(e)
    } finally {
      busy.value = false
    }
  }

  async function join(raw: string) {
    if (busy.value) return
    error.value = ''
    busy.value = true
    try {
      const t = myTaste()
      const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
      const r = await api.blend.join({ code, name: myName(), tracks: t.tracks, artists: t.artists })
      if (!r.partner) throw new Error(r.error || 'Codice non trovato')
      build(r.partner, t)
    } catch (e) {
      error.value = errorText(e)
    } finally {
      busy.value = false
    }
  }

  function cancel() {
    pending.value = null
    saveState('blendPending', null)
    stopWatch()
  }

  function invite() {
    const code = pending.value?.code
    if (!code) return
    const text = `Facciamo un mix con i nostri gusti su Deep Music\nCodice: ${prettyCode(code)}\n${deepLink('blend', code)}`
    if (!shareRawText('Mix in comune', text)) useUiStore().showToast(copyText(prettyCode(code)) ? 'Codice copiato' : `Codice: ${prettyCode(code)}`)
  }

  /* --------------------------------------------- attesa della risposta */
  function watchPending() {
    stopWatch()
    void check()
    timer = setInterval(() => void check(), POLL_MS)
  }
  function stopWatch() {
    if (timer) clearInterval(timer)
    timer = null
  }
  async function check() {
    const p = pending.value
    if (!p) return stopWatch()
    if (Date.now() - p.at > EXPIRE_MS) return cancel()
    try {
      const r = await api.blend.status(p.code)
      if (r.partner && pending.value?.code === p.code) {
        cancel()
        const mix = build(r.partner, myTaste())
        useUiStore().showToast(`Pronto il mix con ${r.partner.name || 'il tuo amico'}`, { icon: 'together', action: { label: 'Apri', run: () => void router.push(`/local/${mix.id}`) } })
      }
    } catch {
      /* si riprova al prossimo giro */
    }
  }

  /* -------------------------------------------------- unione dei gusti */
  /**
   * Prima i brani che ascoltate tutti e due, poi quelli degli artisti in
   * comune, poi uno a testa dai preferiti di ciascuno.
   */
  function build(partner: BlendTaste, mine: ReturnType<typeof myTaste>) {
    const norm = (s: string) => s.trim().toLowerCase()
    const theirs = partner.tracks
    const myIds = new Set(mine.tracks.map((t) => t[0]))
    const myArtists = new Set([...mine.artists, ...mine.tracks.map((t) => t[2])].map(norm))
    const theirArtists = new Set([...partner.artists, ...theirs.map((t) => t[2])].map(norm))
    const sharedArtists = [...myArtists].filter((a) => a && theirArtists.has(a))

    const out: TasteTrack[] = []
    const seen = new Set<string>()
    const add = (t: TasteTrack | undefined) => {
      if (!t || seen.has(t[0]) || out.length >= MIX_SIZE) return
      seen.add(t[0])
      out.push(t)
    }
    for (const t of theirs) if (myIds.has(t[0])) add(t)
    const shared = new Set(sharedArtists)
    const a = mine.tracks.filter((t) => shared.has(norm(t[2])))
    const b = theirs.filter((t) => shared.has(norm(t[2])))
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      add(a[i])
      add(b[i])
    }
    for (let i = 0; i < Math.max(mine.tracks.length, theirs.length); i++) {
      add(mine.tracks[i])
      add(theirs[i])
    }

    const union = new Set([...myArtists, ...theirArtists]).size || 1
    const sharedTracks = theirs.filter((t) => myIds.has(t[0])).length
    const affinity = Math.min(100, Math.round(((sharedArtists.length + sharedTracks) / union) * 100 * 2.5))

    const tracks: Track[] = out.map(([id, title, artist]) => ({
      id,
      title,
      artists: artist ? [{ name: artist }] : [],
      artwork: mine.covers.get(id) ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    }))
    const library = useLibraryStore()
    const who = partner.name?.trim() || 'un amico'
    const pl = library.createPlaylist(`Mix con ${who}`)
    pl.tracks = tracks
    pl.description = `Affinità ${affinity}%${sharedArtists.length ? ` · In comune: ${sharedArtists.slice(0, 3).map((x) => capital(x)).join(', ')}` : ''}`
    pl.updatedAt = Date.now()
    lastMix.value = { id: pl.id, name: pl.name, affinity }
    return pl
  }
  // iniziali maiuscole: non con \b, che dopo una lettera accentata vede un confine di parola («CittÀ»)
  const capital = (s: string) => s.replace(/(^|[\s\-(/.'’])(\S)/g, (_, sep: string, c: string) => sep + c.toUpperCase())

  return { pending, busy, error, lastMix, hasTaste, load, create, join, cancel, invite }
})
