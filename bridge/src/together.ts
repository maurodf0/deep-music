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
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

import type { Track } from '../../shared/music.js'

const RELAY = (process.env.DEEP_RELAY ?? 'https://ntfy.sh').replace(/\/$/, '')
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const HEARTBEAT_MS = 60_000
const MEMBER_TTL = 4 * 60_000

export type Role = 'host' | 'guest'

export interface SharedState {
  track: Track
  /** secondi */
  pos: number
  playing: boolean
}

export interface TogetherEvent {
  id: number
  kind: 'join' | 'leave' | 'react' | 'suggest' | 'end'
  from: string
  name: string
  emoji?: string
  track?: Track
}

interface Msg {
  k: 'state' | 'hello' | 'bye' | 'react' | 'suggest' | 'end'
  from: string
  name: string
  role: Role
  state?: SharedState
  emoji?: string
  track?: Track
}

interface Session {
  code: string
  role: Role
  me: { id: string; name: string }
  topic: string
  key: Buffer
  members: Map<string, { name: string; role: Role; seen: number }>
  state: SharedState | null
  /** quando è arrivato lo stato (ora locale): per stimare la posizione attuale */
  stateAt: number
  events: TogetherEvent[]
  nextEvent: number
  connected: boolean
  ended: boolean
  ctrl: AbortController
  lastSent?: { id: string; playing: boolean; pos: number; at: number }
  timer?: NodeJS.Timeout
}

let session: Session | null = null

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

const derive = (label: string, code: string) => createHash('sha256').update(`deep-together:${label}:${code}`).digest()

function encrypt(key: Buffer, obj: unknown): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}

function decrypt(key: Buffer, b64: string): Msg | null {
  try {
    const raw = Buffer.from(b64, 'base64')
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    d.setAuthTag(raw.subarray(12, 28))
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')) as Msg
  } catch {
    return null // non è nostro o è alterato
  }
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
  const body = encrypt(s.key, { ...m, from: s.me.id, name: s.me.name, role: s.role })
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${RELAY}/${s.topic}`, { method: 'POST', body, headers: { 'User-Agent': 'Deep-Music' } })
      if (r.ok) return
      if (r.status === 429) break // troppi messaggi: il prossimo battito rimette tutto in pari
    } catch {
      /* riprova */
    }
    await new Promise((res) => setTimeout(res, 800 * (i + 1)))
  }
}

function pushEvent(s: Session, e: Omit<TogetherEvent, 'id'>) {
  s.events.push({ ...e, id: ++s.nextEvent })
  if (s.events.length > 60) s.events.splice(0, s.events.length - 60)
}

/** `sentAt`: ora (ms) in cui il relay ha ricevuto il messaggio, se è uno vecchio rimandato dalla cache */
function handle(s: Session, m: Msg, sentAt = Date.now()) {
  if (!m?.from || m.from === s.me.id) return
  const known = s.members.has(m.from)
  if (m.k !== 'bye' && m.k !== 'end') s.members.set(m.from, { name: String(m.name ?? 'Ospite').slice(0, 40), role: m.role, seen: Date.now() })
  switch (m.k) {
    case 'hello':
      if (!known) pushEvent(s, { kind: 'join', from: m.from, name: m.name })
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
      if (m.role === 'host') {
        s.ended = true
        pushEvent(s, { kind: 'end', from: m.from, name: m.name })
      }
      break
    case 'react':
      if (m.emoji && m.emoji.length <= 8) pushEvent(s, { kind: 'react', from: m.from, name: m.name, emoji: m.emoji })
      break
    case 'suggest':
      if (m.track?.id) pushEvent(s, { kind: 'suggest', from: m.from, name: m.name, track: m.track })
      break
  }
}

/** Ascolta l'argomento sul relay (flusso JSON una riga per messaggio), riconnettendosi da solo. */
async function listen(s: Session) {
  // l'ospite chiede anche i messaggi recenti: lo stato arriva subito
  let since = s.role === 'guest' ? '3m' : 'all'
  if (s.role === 'host') since = String(Math.floor(Date.now() / 1000))
  let wait = 1000
  while (!s.ctrl.signal.aborted) {
    try {
      const res = await fetch(`${RELAY}/${s.topic}/json?since=${since}`, { signal: s.ctrl.signal, headers: { 'User-Agent': 'Deep-Music' } })
      if (!res.ok || !res.body) throw new Error(`relay ${res.status}`)
      s.connected = true
      wait = 1000
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let nl: number
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim()
          buf = buf.slice(nl + 1)
          if (!line) continue
          try {
            const ev = JSON.parse(line) as { id?: string; event?: string; message?: string; time?: number }
            if (ev.event !== 'message' || !ev.message) continue
            if (ev.id) since = ev.id
            const m = decrypt(s.key, ev.message)
            // messaggi recuperati dalla cache del relay: conta l'ora in cui erano stati mandati
            const at = ev.time ? ev.time * 1000 : Date.now()
            if (m) handle(s, m, Date.now() - at > 5000 ? at : Date.now())
          } catch {
            /* riga non valida */
          }
        }
      }
    } catch {
      /* rete caduta: si riprova */
    }
    s.connected = false
    if (s.ctrl.signal.aborted) break
    await new Promise((res) => setTimeout(res, wait))
    wait = Math.min(wait * 2, 15_000)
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
    connected: false,
    ended: false,
    ctrl: new AbortController(),
  }
  session = s
  void listen(s)
  // battito: l'host ripubblica lo stato, gli ospiti dicono che ci sono ancora
  s.timer = setInterval(() => {
    const now = Date.now()
    for (const [id, m] of s.members) if (now - m.seen > MEMBER_TTL) {
      s.members.delete(id)
      pushEvent(s, { kind: 'leave', from: id, name: m.name })
    }
    if (s.role === 'host' && s.state && (!s.lastSent || now - s.lastSent.at >= HEARTBEAT_MS)) sendState(s, s.state, true)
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
  s.ctrl.abort()
  if (sayBye && !s.ended) void publish(s, s.role === 'host' ? { k: 'end' } : { k: 'bye' })
}

function sendState(s: Session, st: SharedState, force = false) {
  const now = Date.now()
  const prev = s.lastSent
  // si pubblica solo quando cambia qualcosa: brano, play/pausa o un salto nella posizione
  if (!force && prev) {
    const expected = prev.pos + (prev.playing ? (now - prev.at) / 1000 : 0)
    const same = prev.id === st.track.id && prev.playing === st.playing && Math.abs(expected - st.pos) < 3
    if (same && now - prev.at < HEARTBEAT_MS) return
  }
  s.lastSent = { id: st.track.id, playing: st.playing, pos: st.pos, at: now }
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

export function leaveSession() {
  close(true)
  return { ok: true }
}

export function hostState(st: { track?: Track; pos?: number; playing?: boolean }) {
  const s = session
  if (!s || s.role !== 'host' || !st.track?.id) return { ok: false }
  const state: SharedState = { track: slim(st.track), pos: Math.max(0, Number(st.pos) || 0), playing: !!st.playing }
  s.state = state
  s.stateAt = Date.now()
  sendState(s, state)
  return { ok: true }
}

export function sendToSession(m: { kind?: string; emoji?: string; track?: Track }) {
  const s = session
  if (!s || s.ended) return { ok: false }
  if (m.kind === 'react' && m.emoji) {
    void publish(s, { k: 'react', emoji: String(m.emoji).slice(0, 8) })
    pushEvent(s, { kind: 'react', from: s.me.id, name: s.me.name, emoji: String(m.emoji).slice(0, 8) })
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
    connected: s.connected,
    ended: s.ended,
    members: [...s.members.entries()].map(([id, m]) => ({ id, name: m.name, role: m.role })),
    // posizione stimata adesso: quella ricevuta più il tempo passato
    state: st ? { ...st, pos: st.pos + (st.playing ? (now - s.stateAt) / 1000 + (s.role === 'guest' ? 0.25 : 0) : 0) } : null,
    events: s.events.filter((e) => e.id > after),
    lastEvent: s.nextEvent,
  }
}
