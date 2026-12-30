import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api, type TogetherEvent, type TogetherStatus } from '../api/client'
import { copyText, deepLink, shareRawText } from '../services/share'
import { useAccountStore } from './account'
import { useCastStore } from './cast'
import { playContext, usePlayerStore } from './player'
import { usePrefsStore } from './prefs'
import { useUiStore } from './ui'
import { errorText } from '../utils/errors'

/** reazione che vola sopra il player */
export interface FloatingReaction {
  id: number
  emoji: string
  name: string
  /** posizione orizzontale 0–1 */
  x: number
}

export const REACTIONS = ['❤️', '🔥', '🎉', '😂', '😭', '🕺']

/** «ABCDEFGHJK» → «ABCDE-FGHJK» */
export const prettyCode = (c?: string) => (c && c.length === 10 ? `${c.slice(0, 5)}-${c.slice(5)}` : c ?? '')

/**
 * Ascolta insieme (vedi bridge/src/together.ts). Chi avvia la sessione
 * comanda: gli altri seguono brano, play/pausa e posizione. Tutti possono
 * mandare reazioni e proporre brani, che finiscono nella coda di chi comanda.
 */
export const useTogetherStore = defineStore('together', () => {
  const player = usePlayerStore()
  const prefs = usePrefsStore()
  const ui = useUiStore()

  const status = shallowRef<TogetherStatus>({ active: false })
  const busy = ref(false)
  /** QR della serata (immagine) e link: vuoto finché chi conduce non lo mostra */
  const qr = ref('')
  const error = ref('')
  const reactions = ref<FloatingReaction[]>([])
  /** messaggi della sessione (gli ultimi 30) */
  const chat = ref<{ id: number; name: string; text: string; mine: boolean }[]>([])
  /** chi conduce: chi ha proposto cosa (id brano → nome) */
  const suggestedBy: Record<string, string> = {}

  const active = computed(() => !!status.value.active && !status.value.ended)
  const isHost = computed(() => active.value && status.value.role === 'host')
  const isGuest = computed(() => active.value && status.value.role === 'guest')
  /** richieste degli amici dal web, in attesa del tuo ok */
  const answering = ref<string[]>([])
  const requests = computed(() => (isHost.value ? (status.value.requests ?? []).filter((r) => !answering.value.includes(r.id)) : []))
  const host = computed(() => status.value.members?.find((m) => m.role === 'host'))
  /** tutti i partecipanti, io compreso */
  const people = computed(() => {
    const me = status.value.me
    const others = status.value.members ?? []
    return me ? [{ id: me.id, name: me.name, role: status.value.role ?? 'guest', me: true }, ...others.map((o) => ({ ...o, me: false }))] : []
  })

  function myName() {
    const account = useAccountStore()
    return prefs.state.togetherName.trim() || account.info.name?.split(' ')[0] || 'Ospite'
  }

  /* -------------------------------------------------- avvio e uscita */
  async function start() {
    busy.value = true
    error.value = ''
    try {
      await api.together.start(myName())
      await refresh()
      pushState(true)
      run()
    } catch {
      error.value = 'Non riesco ad avviare la sessione: sei online?'
    } finally {
      busy.value = false
    }
  }

  /** Serata via QR: avvia la sessione se serve e prepara il QR da far inquadrare. */
  async function openParty() {
    if (busy.value) return
    if (!active.value) await start()
    if (!isHost.value) return
    try {
      qr.value = (await api.together.qr()).qr
    } catch {
      ui.showToast('Non riesco a creare il QR: riprova')
    }
  }

  /** Approva (in coda per tutti) o rifiuta la richiesta di un amico. */
  async function answer(id: string, ok: boolean) {
    // sparisce subito dall'elenco, senza aspettare il motore
    if (answering.value.includes(id)) return
    answering.value = [...answering.value, id]
    try {
      const r = await api.together.answer(id, ok)
      if (ok && r.track) {
        if (r.by) suggestedBy[r.track.id] = r.by
        player.addToQueue(r.track)
        ui.showToast('Aggiunto alla coda di tutti')
      }
      await refresh()
    } catch {
      ui.showToast('Non sono riuscito a rispondere: riprova')
    } finally {
      answering.value = answering.value.filter((x) => x !== id)
    }
  }

  async function join(code: string) {
    busy.value = true
    error.value = ''
    try {
      const r = await api.together.join(code, myName())
      if (r.error) throw new Error(r.error)
      ui.togetherCode = ''
      await refresh()
      run()
    } catch (e) {
      error.value = errorText(e)
    } finally {
      busy.value = false
    }
  }

  async function leave() {
    stop()
    await api.together.leave().catch(() => undefined)
    status.value = { active: false }
    qr.value = ''
    reactions.value = []
    chat.value = []
    for (const k of Object.keys(suggestedBy)) delete suggestedBy[k]
  }

  function say(text: string) {
    const t = text.trim().slice(0, 140)
    if (!t) return
    void api.together.say(t).catch(() => undefined)
  }

  function invite() {
    const code = status.value.code
    if (!code) return
    const t = player.current
    // apre Deep direttamente; chi non ce l'ha può scaricarla o ascoltare il brano su YouTube Music
    const url = deepLink('together', code, { track: t?.id, n: t?.title })
    const text = `Ascolta con me su Deep Music\nCodice: ${prettyCode(code)}\n${url}`
    if (!shareRawText('Ascolta insieme', text)) copyCode()
  }

  function copyCode() {
    const code = prettyCode(status.value.code)
    ui.showToast(copyText(code) ? 'Codice copiato' : `Codice: ${code}`)
  }

  function react(emoji: string) {
    void api.together.react(emoji).catch(() => undefined)
  }

  function suggest(t: Track) {
    if (isHost.value) {
      player.addToQueue(t)
      ui.showToast('Aggiunto alla coda di tutti')
    } else {
      void api.together.suggest(t).catch(() => undefined)
      ui.showToast(`Proposto a ${host.value?.name ?? 'chi conduce'}`)
    }
  }

  /* ------------------------------------------------------- ciclo */
  let timer: ReturnType<typeof setInterval> | null = null
  let lastEvent = 0
  let lastSeek = 0
  let tick = 0

  function run() {
    stop()
    timer = setInterval(() => {
      tick++
      void refresh()
      if (isHost.value && tick % 2 === 0) pushState()
    }, 1500)
  }
  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  async function refresh() {
    let s: TogetherStatus
    try {
      s = await api.together.status(lastEvent)
    } catch {
      return
    }
    const wasEnded = status.value.ended
    status.value = s
    if (!s.active) return stop()
    for (const e of s.events ?? []) onEvent(e)
    lastEvent = s.lastEvent ?? lastEvent
    if (s.ended && !wasEnded) {
      ui.showToast(`${host.value?.name ?? 'Chi conduceva'} ha chiuso la sessione`)
      void leave()
      return
    }
    if (s.role === 'guest' && s.state) follow(s.state)
  }

  function onEvent(e: TogetherEvent) {
    const mine = e.from === status.value.me?.id
    if (e.kind === 'react' && e.emoji) {
      const r: FloatingReaction = { id: Date.now() + Math.random(), emoji: e.emoji, name: mine ? 'Tu' : e.name, x: 0.15 + Math.random() * 0.7 }
      reactions.value = [...reactions.value.slice(-12), r]
      setTimeout(() => (reactions.value = reactions.value.filter((x) => x.id !== r.id)), 2600)
      if (!mine && !ui.nowPlayingOpen) ui.showToast(`${e.name} ${e.emoji}`)
    } else if (e.kind === 'join' && !mine) {
      ui.showToast(e.web ? `${e.name} partecipa alla serata` : `${e.name} ascolta con te`)
    } else if (e.kind === 'leave') {
      ui.showToast(`${e.name} è uscito dalla sessione`)
    } else if (e.kind === 'say' && e.text) {
      chat.value = [...chat.value.slice(-29), { id: e.id, name: mine ? 'Tu' : e.name, text: e.text, mine }]
      if (!mine && !ui.togetherOpen) ui.showToast(`${e.name}: ${e.text}`, { icon: 'together' })
    } else if (e.kind === 'request' && e.track && isHost.value) {
      ui.showToast(`${e.name} vorrebbe «${e.track.title}»`, { icon: 'together' })
    } else if (e.kind === 'suggest' && e.track && isHost.value) {
      suggestedBy[e.track.id] = e.name
      player.addToQueue(e.track)
      ui.showToast(`${e.name} ha aggiunto «${e.track.title}»`)
    }
  }

  /** Ospite: segue brano, play/pausa e posizione di chi conduce. */
  function follow(st: NonNullable<TogetherStatus['state']>) {
    if (player.current?.id !== st.track.id) {
      player.playQueue([st.track], 0, { context: playContext('single', `Ascolta insieme con ${host.value?.name ?? 'amici'}`) })
      lastSeek = Date.now()
      return
    }
    if (player.isLoading) return
    if (st.playing && !player.isPlaying) player.play()
    else if (!st.playing && player.isPlaying) player.pause()
    // fuori tempo di più di 2 secondi: si salta al punto giusto (non troppo spesso);
    // su Chromecast la posizione arriva in ritardo, quindi si tollera di più
    const casting = useCastStore().casting
    const slack = casting ? 4 : 2
    if (player.duration > 0 && Math.abs(st.pos - player.position) > slack && Date.now() - lastSeek > (casting ? 10000 : 4000)) {
      lastSeek = Date.now()
      player.seek(Math.min(st.pos, player.duration - 1))
    }
  }

  /** Chi conduce: manda lo stato (il motore pubblica solo i cambiamenti). */
  function pushState(force = false) {
    const t = player.current
    if (!t || (!force && !isHost.value)) return
    void api.together.state(t, player.position, player.isPlaying || player.isLoading, player.upNext.slice(0, 5), suggestedBy).catch(() => undefined)
  }
  // cambi immediati: brano e play/pausa
  watch(
    () => [player.current?.id, player.isPlaying, player.upNext.slice(0, 5).map((t) => t.id).join(',')] as const,
    () => isHost.value && pushState(),
  )
  /** ospite: i prossimi brani di chi conduce */
  const upNext = computed<{ id: string; title: string; artist: string; by?: string }[]>(() => (isGuest.value ? (status.value.state?.next ?? []) : []))

  /** All'avvio: se il motore ha ancora una sessione aperta, si riprende. */
  async function resume() {
    await refresh()
    if (status.value.active) run()
  }

  return { status, busy, qr, requests, openParty, answer, error, reactions, chat, say, active, isHost, isGuest, host, people, upNext, start, join, leave, invite, copyCode, react, suggest, resume, myName }
})
