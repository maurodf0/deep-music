/**
 * Ascolta insieme: più telefoni ascoltano la stessa musica nello stesso momento.
 *
 * Niente server di Deep: i messaggi passano da un relay pubblico di notifiche
 * (ntfy.sh, o quello in DEEP_RELAY) su un argomento ricavato dal codice della
 * sessione. Il contenuto è cifrato (AES-256-GCM) con una chiave ricavata dallo
 * stesso codice: il relay vede solo byte illeggibili, e senza il codice non si
 * può né leggere né scrivere nella sessione.
 *
 * Chi avvia la sessione (host) decide cosa si ascolta: pubblica brano,
 * posizione e play/pausa quando cambiano (più un battito ogni minuto). Gli
 * ospiti seguono, salutano, mandano reazioni e propongono brani per la coda.
 */
import { randomBytes } from 'node:crypto'

import type { Track } from '../../shared/music.js'
import { derive, publish as relayPublish, subscribe, type Subscription } from './relay.js'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const HEARTBEAT_MS = 60_000
const MEMBER_TTL = 4 * 60_000

export type Role = 'host' | 'guest'

export interface SharedState {
  track: Track
  /** secondi */
  pos: number
  playing: boolean
  /** prossimi brani di chi conduce (solo id, titolo, artista: il messaggio deve restare piccolo) */
  next?: { id: string; title: string; artist: string; by?: string }[]
}

export interface TogetherEvent {
  id: number
  kind: 'join' | 'leave' | 'react' | 'suggest' | 'say' | 'end' | 'request'
  from: string
  name: string
  emoji?: string
  text?: string
  track?: Track
  web?: boolean
}

interface Msg {
  k: 'state' | 'hello' | 'bye' | 'react' | 'suggest' | 'say' | 'end' | 'ask' | 'found' | 'req' | 'ans'
  from: string
  name: string
  role: Role
  state?: SharedState
  emoji?: string
  text?: string
  track?: Track
  /** Serata via QR (pagina web, senza app): ricerca (`q`, `rid`), risultati (`items`), richiesta (`id`), risposta (`ok`) */
  q?: string
  rid?: string
  items?: { id: string; title: string; artist: string }[]
  id?: string
  ok?: boolean
  to?: string
  /** ospite dalla pagina web: propone brani ma non ascolta, e non manda battiti */
  web?: boolean
  /** ricerca non riuscita, oppure richiesta che non si può accettare (da rifare) */
  err?: boolean
}

/** Richiesta di un ospite della serata, in attesa che chi conduce la approvi */
export interface PartyRequest {
  /** id del brano */
  id: string
  track: Track
  /** chi l'ha chiesto (id ospite → nome): lo stesso brano può interessare a più persone */
  by: Map<string, string>
}

interface Session {
  code: string
  role: Role
  me: { id: string; name: string }
  topic: string
  key: Buffer
  members: Map<string, { name: string; role: Role; seen: number; web?: boolean }>
  state: SharedState | null
  /** quando è arrivato lo stato (ora locale): per stimare la posizione attuale */
  stateAt: number
  events: TogetherEvent[]
  nextEvent: number
  ended: boolean
  sub: Subscription | null
  /** serata via QR attiva: si risponde alle ricerche e alle richieste degli ospiti dal web */
  party: boolean
  /** risultati di ricerca recenti (id → brano): una richiesta porta solo l'id */
  found: Map<string, Track>
  requests: PartyRequest[]
  /** richieste e ricerche per ospite, per non farsi inondare */
  rate: Map<string, number[]>
  lastSent?: { id: string; playing: boolean; pos: number; at: number; next?: string }
  timer?: NodeJS.Timeout
}

let session: Session | null = null

/** Chi cerca per gli ospiti della serata (lo imposta index.ts: usa la ricerca di YouTube Music). */
let partySearcher: ((q: string) => Promise<Track[]>) | null = null
export function setPartySearcher(fn: (q: string) => Promise<Track[]>) {
  partySearcher = fn
}

/** max `n` messaggi di un tipo per ospite ogni minuto */
function allowed(s: Session, m: Msg, n: number): boolean {
  const from = `${m.k}:${m.from}`
  const now = Date.now()
  const hits = (s.rate.get(from) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= n) {
    s.rate.set(from, hits)
    return false
  }
  hits.push(now)
  s.rate.set(from, hits)
  return true
}

async function answerAsk(s: Session, m: Msg) {
  const q = String(m.q ?? '').trim().slice(0, 100)
  if (!q || !m.rid || !partySearcher || !allowed(s, m, 8)) return
  let tracks: Track[] = []
  let err: true | undefined
  try {
    tracks = (await partySearcher(q)).slice(0, 6)
  } catch {
    err = true // l'ospite legge «riprova», non «nessun risultato»
  }
  for (const t of tracks) s.found.set(t.id, slim(t))
  if (s.found.size > 200) for (const k of [...s.found.keys()].slice(0, s.found.size - 200)) s.found.delete(k)
  const items = tracks.map((t) => ({ id: t.id, title: t.title.slice(0, 70), artist: String(t.artists?.[0]?.name ?? '').slice(0, 40) }))
  await publish(s, { k: 'found', rid: m.rid, to: m.from, items, err })
}

/* -------------------------------------------------------------- codici */

export function newCode(): string {
  const b = randomBytes(10)
  let s = ''
  for (const x of b) s += ALPHABET[x % 32]
  return s
}

/** «abcde-fghjk», con o senza trattino o spazi → «ABCDEFGHJK» (o null) */
export function normalizeCode(raw: string): string | null {
  const c = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/O/g, '0')
    .replace(/I/g, '1')
  return c.length === 10 && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null
}

/** Il brano ridotto all'essenziale: il messaggio deve stare sotto i 4 KB del relay. */
function slim(t: Track): Track {
  return {
    id: t.id,
    title: t.title.slice(0, 200),
    artists: (t.artists ?? []).slice(0, 4).map((a) => ({ name: a.name.slice(0, 100), id: a.id })),
    album: t.album ? { name: t.album.name.slice(0, 120), id: t.album.id } : undefined,
    duration: t.duration,
    artwork: t.artwork,
    isVideo: t.isVideo,
  } as Track
}

/* ------------------------------------------------------------ relay */

async function publish(s: Session, m: Omit<Msg, 'from' | 'name' | 'role'>) {
  await relayPublish(s.topic, s.key, { ...m, from: s.me.id, name: s.me.name, role: s.role })
}

function pushEvent(s: Session, e: Omit<TogetherEvent, 'id'>) {
  s.events.push({ ...e, id: ++s.nextEvent })
  if (s.events.length > 60) s.events.splice(0, s.events.length - 60)
}

/** `sentAt`: ora (ms) in cui il relay ha ricevuto il messaggio, se è uno vecchio rimandato dalla cache */
function handle(s: Session, m: Msg, sentAt = Date.now()) {
  if (!m?.from || m.from === s.me.id) return
  const known = s.members.has(m.from)
  if (m.k === 'found' || m.k === 'ans') return
  if (m.k !== 'bye' && m.k !== 'end' && m.k !== 'ask' && m.k !== 'req') s.members.set(m.from, { name: String(m.name ?? 'Ospite').slice(0, 40), role: m.role, seen: Date.now(), web: !!m.web })
  switch (m.k) {
    case 'hello':
      if (!known) pushEvent(s, { kind: 'join', from: m.from, name: m.name, web: !!m.web })
      // la pagina web legge da sola gli ultimi 3 minuti: se lo stato è recente non serve un altro messaggio
      if (m.web && s.lastSent && Date.now() - s.lastSent.at < 2 * 60_000) break
      // chi arriva riceve subito lo stato attuale
      if (s.role === 'host' && s.lastSent && s.state) void publish(s, { k: 'state', state: s.state })
      break
    case 'state':
      if (m.role === 'host' && m.state?.track?.id && s.role === 'guest') {
        if (!known) pushEvent(s, { kind: 'join', from: m.from, name: m.name })
        s.state = m.state
        s.stateAt = sentAt
      }
      break
    case 'bye':
      if (s.members.delete(m.from)) pushEvent(s, { kind: 'leave', from: m.from, name: m.name })
      break
    case 'end':
      // solo chi conduce può chiudere: a chi conduce non lo può dire nessun altro
      if (m.role === 'host' && s.role === 'guest') {
        s.ended = true
        pushEvent(s, { kind: 'end', from: m.from, name: m.name })
      }
      break
    case 'react':
      if (m.emoji && m.emoji.length <= 8) pushEvent(s, { kind: 'react', from: m.from, name: m.name, emoji: m.emoji })
      break
    case 'say':
      if (m.text) pushEvent(s, { kind: 'say', from: m.from, name: m.name, text: String(m.text).slice(0, 140) })
      break
    case 'suggest':
      if (m.track?.id) pushEvent(s, { kind: 'suggest', from: m.from, name: m.name, track: m.track })
      break
    case 'ask':
      if (s.role === 'host' && s.party) void answerAsk(s, m)
      break
    case 'req': {
      // richiesta di un ospite dal web: chi conduce la approva con un tocco
      if (s.role !== 'host' || !s.party || !m.id || !allowed(s, m, 6)) break
      const track = s.found.get(String(m.id))
      const name = String(m.name ?? 'Ospite').slice(0, 40)
      // stesso brano già in attesa: una sola richiesta, con entrambi i nomi
      const same = track && s.requests.find((r) => r.id === track.id)
      if (same) {
        same.by.set(m.from, name)
        break
      }
      if (!track || s.requests.length >= 30) {
        void publish(s, { k: 'ans', to: m.from, id: String(m.id).slice(0, 20), ok: false, err: true })
        break
      }
      s.requests.push({ id: track.id, track, by: new Map([[m.from, name]]) })
      pushEvent(s, { kind: 'request', from: m.from, name, track })
      break
    }
  }
}

function open(code: string, role: Role, name: string): Session {
  close(false)
  const s: Session = {
    code,
    role,
    me: { id: randomBytes(6).toString('hex'), name: (name || 'Ospite').trim().slice(0, 40) },
    topic: `deep-${derive('topic', code).toString('hex').slice(0, 32)}`,
    key: derive('key', code),
    members: new Map(),
    state: null,
    stateAt: 0,
    events: [],
    nextEvent: 0,
    ended: false,
    sub: null,
    party: false,
    found: new Map(),
    requests: [],
    rate: new Map(),
  }
  session = s
  // l'ospite chiede anche i messaggi recenti: lo stato arriva subito
  const since = role === 'guest' ? '3m' : String(Math.floor(Date.now() / 1000))
  s.sub = subscribe<Msg>(s.topic, s.key, since, (m, at) => handle(s, m, at))
  // battito: l'host ripubblica lo stato, gli ospiti dicono che ci sono ancora
  s.timer = setInterval(() => {
    const now = Date.now()
    for (const [id, m] of s.members) if (!m.web && now - m.seen > MEMBER_TTL) {
      s.members.delete(id)
      pushEvent(s, { kind: 'leave', from: id, name: m.name })
    }
    // il battito serve a chi ascolta con l'app; senza nessuno che ascolta si risparmiano messaggi (il relay ne concede pochi al giorno)
    const listeners = [...s.members.values()].some((m) => !m.web)
    if (listeners && s.role === 'host' && s.state && (!s.lastSent || now - s.lastSent.at >= HEARTBEAT_MS)) sendState(s, s.state, true)
    if (s.role === 'guest' && !s.ended) void publish(s, { k: 'hello' })
  }, HEARTBEAT_MS)
  s.timer.unref?.()
  return s
}

function close(sayBye = true) {
  const s = session
  if (!s) return
  session = null
  if (s.timer) clearInterval(s.timer)
  s.sub?.close()
  if (sayBye && !s.ended) void publish(s, s.role === 'host' ? { k: 'end' } : { k: 'bye' })
}

const nextKey = (st: SharedState) => (st.next ?? []).map((t) => `${t.id}${t.by ?? ''}`).join(',')

function sendState(s: Session, st: SharedState, force = false) {
  const now = Date.now()
  const prev = s.lastSent
  // si pubblica solo quando cambia qualcosa: brano, play/pausa o un salto nella posizione
  if (!force && prev) {
    const expected = prev.pos + (prev.playing ? (now - prev.at) / 1000 : 0)
    const same = prev.id === st.track.id && prev.playing === st.playing && Math.abs(expected - st.pos) < 3 && prev.next === nextKey(st)
    if (same) return // il battito lo manda il timer della sessione
  }
  s.lastSent = { id: st.track.id, playing: st.playing, pos: st.pos, at: now, next: nextKey(st) }
  void publish(s, { k: 'state', state: st })
}

/* ------------------------------------------------------------ API */

export function startSession(name: string) {
  const s = open(newCode(), 'host', name)
  return { code: s.code }
}

export function joinSession(raw: string, name: string) {
  const code = normalizeCode(raw)
  if (!code) throw new Error('Codice non valido: sono 10 caratteri')
  const s = open(code, 'guest', name)
  void publish(s, { k: 'hello' })
  return { code }
}

/** Serata via QR: accende le risposte agli ospiti dal web e restituisce il link da mostrare nel QR. */
export function startParty(): { code: string; name: string } | null {
  const s = session
  if (!s || s.role !== 'host' || s.ended) return null
  s.party = true
  return { code: s.code, name: s.me.name }
}

const names = (r: PartyRequest) => [...new Set(r.by.values())].join(', ')

/** Chi conduce approva o rifiuta una richiesta: l'ospite sul web lo vede subito. */
export function answerRequest(id: string, ok: boolean) {
  const s = session
  if (!s || s.role !== 'host') return { ok: false }
  const i = s.requests.findIndex((r) => r.id === id)
  if (i < 0) return { ok: false }
  const [r] = s.requests.splice(i, 1)
  // un solo messaggio per tutti quelli che l'avevano chiesto
  void publish(s, { k: 'ans', id: r.id, ok })
  return { ok: true, track: ok ? r.track : undefined, by: names(r) }
}

export function leaveSession() {
  close(true)
  return { ok: true }
}

export function hostState(st: { track?: Track; pos?: number; playing?: boolean; next?: Track[]; by?: Record<string, string> }) {
  const s = session
  if (!s || s.role !== 'host' || !st.track?.id) return { ok: false }
  const next = (Array.isArray(st.next) ? st.next : [])
    .filter((t) => t?.id)
    .slice(0, 5)
    .map((t) => ({ id: String(t.id), title: String(t.title ?? '').slice(0, 80), artist: String(t.artists?.[0]?.name ?? '').slice(0, 50), by: st.by?.[t.id] ? String(st.by[t.id]).slice(0, 30) : undefined }))
  const state: SharedState = { track: slim(st.track), pos: Math.max(0, Number(st.pos) || 0), playing: !!st.playing, next }
  s.state = state
  s.stateAt = Date.now()
  sendState(s, state)
  return { ok: true }
}

export function sendToSession(m: { kind?: string; emoji?: string; text?: string; track?: Track }) {
  const s = session
  if (!s || s.ended) return { ok: false }
  if (m.kind === 'react' && m.emoji) {
    void publish(s, { k: 'react', emoji: String(m.emoji).slice(0, 8) })
    pushEvent(s, { kind: 'react', from: s.me.id, name: s.me.name, emoji: String(m.emoji).slice(0, 8) })
  } else if (m.kind === 'say' && m.text?.trim()) {
    const text = String(m.text).trim().slice(0, 140)
    void publish(s, { k: 'say', text })
    pushEvent(s, { kind: 'say', from: s.me.id, name: s.me.name, text })
  } else if (m.kind === 'suggest' && m.track?.id) {
    void publish(s, { k: 'suggest', track: slim(m.track) })
  } else return { ok: false }
  return { ok: true }
}

export function sessionStatus(after = 0) {
  const s = session
  if (!s) return { active: false }
  const now = Date.now()
  const st = s.state
  return {
    active: true,
    role: s.role,
    code: s.code,
    me: s.me,
    connected: s.sub?.connected ?? false,
    ended: s.ended,
    members: [...s.members.entries()].map(([id, m]) => ({ id, name: m.name, role: m.role })),
    // posizione stimata adesso: quella ricevuta più il tempo passato
    state: st ? { ...st, pos: st.pos + (st.playing ? (now - s.stateAt) / 1000 + (s.role === 'guest' ? 0.25 : 0) : 0) } : null,
    party: s.party,
    requests: s.requests.map((r) => ({ id: r.id, name: names(r), track: r.track })),
    events: s.events.filter((e) => e.id > after),
    lastEvent: s.nextEvent,
  }
}
