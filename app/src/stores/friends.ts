import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import { api, type CircleNews, type FriendStatus } from '../api/client'
import { copyText, deepLink, shareRawText } from '../services/share'
import { usePlayerStore } from './player'
import { usePrefsStore } from './prefs'
import { prettyCode, useTogetherStore } from './together'
import { useUiStore } from './ui'

/**
 * Cosa ascoltano gli amici (vedi bridge/src/friends.ts). Spento finché non lo
 * attivi: da quel momento chi ha il tuo codice vede il brano che stai
 * ascoltando. Quando un amico aggiunge il tuo codice, Deep aggiunge il suo a
 * te: basta mandare un link.
 */
const POLL_MS = 120_000
/** un brano si mostra dopo un po' che suona: chi salta veloce non manda niente */
const SETTLE_MS = 20_000
/** pausa lunga: agli amici risulti fermo */
const PAUSE_MS = 90_000
const MIN_GAP_MS = 45_000

export const useFriendsStore = defineStore('friends', () => {
  const prefs = usePrefsStore()
  const ui = useUiStore()

  const on = computed(() => prefs.state.friendsOn && !!prefs.state.friendCode)
  const code = computed(() => prettyCode(prefs.state.friendCode))
  /** ultimo stato di ciascun amico (solo chi ha ascoltato qualcosa nelle ultime 24 ore) */
  const list = shallowRef<FriendStatus[]>([])
  /** brani del giorno, classifica e cuori appena arrivati (li tiene stores/circle.ts) */
  const news = shallowRef<CircleNews | null>(null)
  const loading = ref(false)
  const busy = ref(false)
  const error = ref('')
  const loadedOnce = ref(false)

  const myName = () => useTogetherStore().myName()

  /** stato di un amico aggiunto (null se non ha ascoltato niente di recente) */
  const statusOf = (id: string) => list.value.find((f) => f.code === id) ?? null
  /** per la Home: chi sta ascoltando ora o ha ascoltato da poco */
  const active = computed(() => list.value.filter((f) => f.track && prefs.state.friends.some((x) => x.id === f.code)))

  /* --------------------------------------------------- attiva e disattiva */
  async function enable() {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      if (!prefs.state.friendCode) prefs.state.friendCode = (await api.friends.code()).code
      prefs.state.friendsOn = true
      lastSent = ''
      schedule(0)
      void refresh()
    } catch {
      error.value = 'Il motore non risponde: riprova tra poco'
    } finally {
      busy.value = false
    }
  }

  async function disable() {
    // gli amici ti vedono fermo, poi non si manda più niente
    if (on.value) await send(null, false).catch(() => {})
    prefs.state.friendsOn = false
    if (timer) clearTimeout(timer)
  }

  /** nuovo codice: chi aveva quello vecchio non vede più cosa ascolti */
  async function rotate() {
    if (busy.value) return
    busy.value = true
    try {
      if (on.value) await send(null, false).catch(() => {})
      prefs.state.friendCode = (await api.friends.code()).code
      prefs.state.friends = []
      list.value = []
      lastSent = ''
      schedule(0)
      ui.showToast('Codice cambiato: manda il nuovo link agli amici', { icon: 'check' })
    } catch {
      ui.showToast('Il motore non risponde: riprova tra poco')
    } finally {
      busy.value = false
    }
  }

  /* --------------------------------------------------------------- amici */
  function invite() {
    const c = prefs.state.friendCode
    if (!c) return
    const url = deepLink('amico', c, { n: myName() }, 24)
    const text = `Vediamo cosa ascoltiamo su Deep Music\nIl mio codice: ${prettyCode(c)}\n${url}`
    if (!shareRawText('Cosa ascolto', text)) ui.showToast(copyText(text) ? 'Link copiato: incollalo dove vuoi' : 'Non riesco a condividere')
  }

  /** aggiunge un amico dal suo codice (a mano o da un link) */
  async function add(raw: string, name = ''): Promise<boolean> {
    if (busy.value) return false
    error.value = ''
    busy.value = true
    try {
      const r = await api.friends.add({ code: raw, mine: on.value ? prefs.state.friendCode : null, name: myName() })
      if (!r.code) {
        error.value = r.error || 'Codice non valido'
        return false
      }
      const id = r.code
      const nm = (r.name || name || 'Amico').slice(0, 24)
      prefs.state.friendsRemoved = prefs.state.friendsRemoved.filter((x) => x !== id)
      if (!prefs.state.friends.some((f) => f.id === id)) prefs.state.friends = [...prefs.state.friends, { id, name: nm, at: Date.now() }]
      ui.showToast(`Aggiunto ${nm}`, { icon: 'check' })
      void refresh(true)
      return true
    } catch {
      error.value = 'Il motore non risponde: riprova tra poco'
      return false
    } finally {
      busy.value = false
    }
  }

  function remove(id: string) {
    const f = prefs.state.friends.find((x) => x.id === id)
    if (!f) return
    prefs.state.friends = prefs.state.friends.filter((x) => x.id !== id)
    if (!prefs.state.friendsRemoved.includes(id)) prefs.state.friendsRemoved = [...prefs.state.friendsRemoved, id].slice(-50)
    ui.showToast(`Tolto ${f.name}`, {
      icon: 'trash',
      action: {
        label: 'Annulla',
        run: () => {
          prefs.state.friendsRemoved = prefs.state.friendsRemoved.filter((x) => x !== id)
          if (!prefs.state.friends.some((x) => x.id === id)) prefs.state.friends = [...prefs.state.friends, f]
        },
      },
    })
  }

  /* --------------------------------------------------- stato degli amici */
  async function refresh(force = false) {
    if (!on.value || (loading.value && !force)) return
    loading.value = true
    try {
      const r = await api.friends.status({ codes: prefs.state.friends.map((f) => f.id), mine: prefs.state.friendCode })
      list.value = r.friends
      news.value = { days: r.days ?? [], weeks: r.weeks ?? [], hearts: r.hearts ?? [] }
      // il nome può essere cambiato
      let changed = false
      const friends = prefs.state.friends.map((f) => {
        const s = r.friends.find((x) => x.code === f.id)
        if (s && s.name && s.name !== f.name) {
          changed = true
          return { ...f, name: s.name }
        }
        return f
      })
      // chi ha aggiunto il tuo codice entra tra i tuoi amici
      for (const h of r.hellos) {
        if (friends.some((f) => f.id === h.code) || prefs.state.friendsRemoved.includes(h.code)) continue
        friends.push({ id: h.code, name: h.name || 'Amico', at: Date.now() })
        changed = true
        ui.showToast(`${h.name || 'Un amico'} ora vede cosa ascolti, e tu vedi cosa ascolta`, { icon: 'together' })
      }
      if (changed) prefs.state.friends = friends
    } catch {
      /* rete: si riprova al giro dopo */
    } finally {
      loading.value = false
      loadedOnce.value = true
    }
  }

  /* --------------------------------------------------- cosa stai ascoltando */
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastSent = ''
  let lastAt = 0

  async function send(track: { id: string; title: string; artist: string; artwork?: string } | null, playing: boolean) {
    const key = `${track?.id ?? ''}|${playing}`
    if (key === lastSent) return
    const r = await api.friends.now({ code: prefs.state.friendCode, name: myName(), track, playing })
    if (r.ok) {
      lastSent = key
      lastAt = Date.now()
    }
  }

  function snapshot() {
    const player = usePlayerStore()
    const t = player.current
    // i podcast restano tuoi
    if (!t || t.podcast) return { track: null, playing: false }
    const artist = t.artists.map((a) => a.name).join(', ')
    return { track: { id: t.id, title: t.title, artist, artwork: t.artwork }, playing: player.isPlaying }
  }

  function schedule(delay: number) {
    if (timer) clearTimeout(timer)
    if (!on.value) return
    const wait = Math.max(delay, lastAt ? lastAt + MIN_GAP_MS - Date.now() : 0)
    timer = setTimeout(() => {
      timer = null
      if (!on.value) return
      const s = snapshot()
      void send(s.track, s.playing).catch(() => {})
    }, wait)
  }

  function start() {
    const player = usePlayerStore()
    watch(
      () => [on.value, player.current?.id, player.isPlaying] as const,
      ([isOn, id, playing], old) => {
        if (!isOn) return
        const trackChanged = id !== old?.[1]
        schedule(trackChanged || playing ? SETTLE_MS : PAUSE_MS)
      },
    )
    setInterval(() => {
      if (on.value && prefs.state.friends.length) void refresh()
    }, POLL_MS)
    watch(
      () => prefs.loaded,
      (ok) => ok && on.value && refresh(),
      { immediate: true },
    )
  }

  return { on, code, myName, news, list, active, loading, busy, error, loadedOnce, statusOf, enable, disable, rotate, invite, add, remove, refresh, start }
})
