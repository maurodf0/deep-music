/**
 * Statistiche d'uso anonime e sondaggio, leggibili solo dal creatore di Deep.
 *
 * Cosa parte dal telefono: un riassunto al giorno (quante volte si è usata
 * ogni funzione e pagina, piattaforma, versione, quali impostazioni sono
 * cambiate) con un id casuale dell'installazione; mai brani, nomi, account o
 * testi, salvo quelli scritti di proprio pugno nel sondaggio.
 *
 * Come: ogni messaggio è cifrato per la chiave pubblica X25519 del creatore
 * (CREATOR_PK, sotto) e passa dal relay (relay.ts). Un'azione di GitHub
 * (.github/workflows/usage-archive.yml) copia ogni poche ore i messaggi, così
 * come sono, nel ramo `telemetria`: chiunque vede solo byte illeggibili.
 * La chiave privata esiste solo sui dispositivi del creatore, che la
 * inseriscono una volta (Impostazioni → Aiuto e info): il cruscotto legge
 * archivio e messaggi recenti e li decifra qui, sul suo telefono.
 */
import { createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto'
import { createCipheriv, createDecipheriv } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

import {
  SURVEY_LIKES,
  SURVEY_PROBLEMS,
  SURVEY_TEXT_MAX,
  SURVEY_WISHES,
  USAGE_FEATURES,
  USAGE_PAGES,
  USAGE_SETTINGS,
  type SurveyAnswers,
  type UsageComment,
  type UsageContext,
  type UsageDashboard,
  type UsageRow,
} from '../../shared/usage.js'
import { decrypt, derive, lastRelayError, publish, RELAYS } from './relay.js'
import { seal, unseal } from './secret.js'
import { platformName } from './sync.js'
import { VERSION } from './update.js'

/** chiave pubblica del creatore (SPKI DER, base64url): solo chi ha la privata legge i dati */
const CREATOR_PK = process.env.DEEP_USAGE_PK ?? 'MCowBQYDK2VuAyEAOou-EFTma73ywpl2XQyqgqiZeL36EJFjQ_tpqycyuig'
const REPO = process.env.DEEP_REPO ?? 'maurodf0/deep-music'
/** archivio dei messaggi (ramo `telemetria`, un file .jsonl al mese) */
const ARCHIVE = process.env.DEEP_USAGE_ARCHIVE ?? `https://raw.githubusercontent.com/${REPO}/telemetria/telemetry`

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')

const creatorPub = fromB64url(CREATOR_PK)
/** argomento sul relay (fisso: lo legge anche l'azione di archivio) */
export const USAGE_TOPIC = `deep-usage-${createHash('sha256').update(creatorPub).digest('hex').slice(0, 24)}`
/** cifratura esterna del relay (la stessa di tutti i messaggi di Deep); quella che conta è dentro */
const relayKey = derive('usage', CREATOR_PK)

const DIR = process.env.DATA_DIR ?? path.resolve('data')
// nomi con _ : l'interfaccia non li legge da /api/state
const STATE_FILE = path.join(DIR, '_usage.json')
const CREATOR_FILE = path.join(DIR, '_creator.json')

/* ------------------------------------------------------------ cifratura */

const sharedKey = (priv: KeyObject, pubDer: Buffer) =>
  createHash('sha256').update(diffieHellman({ privateKey: priv, publicKey: createPublicKey({ key: pubDer, type: 'spki', format: 'der' }) })).digest()

function box(key: Buffer, obj: unknown): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(gzipSync(JSON.stringify(obj))), c.final()])
  return b64url(Buffer.concat([iv, c.getAuthTag(), body]))
}
function unbox<T>(key: Buffer, b64: string): T | null {
  try {
    const raw = fromB64url(b64)
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    d.setAuthTag(raw.subarray(12, 28))
    return JSON.parse(gunzipSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString('utf8')) as T
  } catch {
    return null
  }
}

/** Cifra per il creatore (chiave usa e getta + chiave pubblica del creatore) e pubblica sul relay. */
async function send(obj: Report): Promise<boolean> {
  const eph = generateKeyPairSync('x25519')
  const u = `${b64url(eph.publicKey.export({ type: 'spki', format: 'der' }))}.${box(sharedKey(eph.privateKey, creatorPub), obj)}`
  return publish(USAGE_TOPIC, relayKey, { u })
}

/* ------------------------------------------------------ dati inviati */

interface DayReport {
  k: 'day'
  /** id casuale dell'installazione */
  id: string
  /** giorno (locale) a cui si riferiscono i conteggi */
  d: string
  /** primo giorno d'uso */
  first: string
  p: string
  v: string
  ev: Record<string, number>
  set: string[]
}
interface SurveyReport {
  k: 'survey'
  id: string
  /** id della risposta (un invio ripetuto non conta due volte) */
  sid: string
  at: number
  p: string
  v: string
  a: SurveyAnswers
}
type Report = DayReport | SurveyReport

interface State {
  id: string
  first: string
  day: string
  ev: Record<string, number>
  ctx: UsageContext | null
  pending: DayReport[]
  /** ultima istantanea del giorno in corso mandata in coda */
  snapAt: number
  off?: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`
const today = () => dayOf(new Date())

function loadState(): State {
  try {
    const s = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as State
    if (s && typeof s.id === 'string') return { ...s, ev: s.ev ?? {}, pending: s.pending ?? [], snapAt: s.snapAt ?? 0 }
  } catch {
    /* primo avvio */
  }
  return { id: randomBytes(9).toString('hex'), first: today(), day: today(), ev: {}, ctx: null, pending: [], snapAt: 0 }
}
let state = loadState()

let saveTimer: NodeJS.Timeout | null = null
function save(now = false) {
  if (saveTimer) clearTimeout(saveTimer)
  const write = () => {
    saveTimer = null
    try {
      mkdirSync(DIR, { recursive: true })
      writeFileSync(STATE_FILE, JSON.stringify(state))
    } catch {
      /* disco non scrivibile: si riprova al prossimo cambio */
    }
  }
  if (now) write()
  else saveTimer = setTimeout(write, 4000)
}

const SNAP_MS = 4 * 3600_000
const MAX_PENDING = 20

function report(): DayReport {
  const ctx = state.ctx
  return { k: 'day', id: state.id, d: state.day, first: state.first, p: ctx?.platform || platformName(), v: ctx?.version || VERSION, ev: { ...state.ev }, set: ctx?.settings ?? [] }
}
/** in coda una sola voce per giorno: l'ultima istantanea sostituisce quella prima */
function enqueue(r: DayReport) {
  state.pending = [...state.pending.filter((p) => p.d !== r.d), r].slice(-MAX_PENDING)
}

/** Giorno nuovo: il riassunto di ieri va in coda, i conteggi ripartono. */
function rollover() {
  const d = today()
  if (state.day === d) return
  if (Object.keys(state.ev).length) enqueue(report())
  state.day = d
  state.ev = {}
  state.snapAt = 0
}

const EVENT_RE = /^(p:)?[a-z0-9-]{1,32}$/

/** Conteggi dall'interfaccia (a gruppi, ogni minuto circa). */
export function addUsage(body: { ev?: Record<string, unknown>; ctx?: Partial<UsageContext> }) {
  if (state.off) return { ok: false }
  rollover()
  let n = 0
  for (const [k, v] of Object.entries(body.ev ?? {})) {
    const c = Math.floor(Number(v))
    if (!EVENT_RE.test(k) || !(c > 0) || ++n > 100) continue
    if (!(k in state.ev) && Object.keys(state.ev).length >= 120) continue
    state.ev[k] = Math.min(100_000, (state.ev[k] ?? 0) + Math.min(c, 1000))
  }
  const ctx = body.ctx
  if (ctx) {
    state.ctx = {
      platform: String(ctx.platform ?? '').slice(0, 20),
      version: String(ctx.version ?? '').slice(0, 20),
      settings: (Array.isArray(ctx.settings) ? ctx.settings : []).filter((s) => typeof s === 'string' && s in USAGE_SETTINGS).slice(0, 40),
    }
  }
  // il giorno in corso parte ogni qualche ora (il cruscotto non aspetta domani)
  if (Object.keys(state.ev).length && Date.now() - state.snapAt > SNAP_MS) {
    state.snapAt = Date.now()
    enqueue(report())
  }
  save()
  void flush()
  return { ok: true }
}

let sending = false
let retryAt = 0
/** Manda quello che è in coda (dal più vecchio); se il relay non risponde si riprova più tardi. */
export async function flush(force = false) {
  if (sending || state.off || !state.pending.length) return
  if (!force && Date.now() < retryAt) return
  sending = true
  try {
    while (state.pending.length) {
      const r = state.pending[0]
      const ok = await send(r)
      // troppo grande non passerà mai: si scarta
      if (ok || lastRelayError === 'size') {
        state.pending = state.pending.filter((p) => p !== r)
        save()
      } else {
        retryAt = Date.now() + 15 * 60_000
        break
      }
    }
  } finally {
    sending = false
  }
}

/** Statistiche d'uso accese o spente (dall'interfaccia, preferenza «Aiuta a migliorare Deep»). */
export function setUsageEnabled(on: boolean) {
  state.off = !on
  if (!on) {
    state.ev = {}
    state.pending = []
  }
  save(true)
  return { ok: true, on }
}

const pick = (list: unknown, allowed: object) => (Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === 'string' && x in allowed))] : [])
const clip = (s: unknown) => (typeof s === 'string' ? s.trim().slice(0, SURVEY_TEXT_MAX) : '') || undefined

/** Sondaggio: parte subito (anche con le statistiche d'uso spente: l'hai scritto tu). */
export async function sendSurvey(body: Partial<SurveyAnswers>): Promise<{ ok: boolean; error?: string }> {
  const rating = Math.round(Number(body.rating))
  const a: SurveyAnswers = {
    rating: rating >= 1 && rating <= 5 ? rating : 0,
    likes: pick(body.likes, SURVEY_LIKES),
    problems: pick(body.problems, SURVEY_PROBLEMS),
    wishes: pick(body.wishes, SURVEY_WISHES),
    bad: clip(body.bad),
    idea: clip(body.idea),
  }
  if (!a.rating && !a.likes.length && !a.problems.length && !a.wishes.length && !a.bad && !a.idea) return { ok: false, error: 'Rispondi almeno a una domanda' }
  const ctx = state.ctx
  const r: SurveyReport = { k: 'survey', id: state.id, sid: randomBytes(6).toString('hex'), at: Date.now(), p: ctx?.platform || platformName(), v: ctx?.version || VERSION, a }
  const ok = await send(r)
  if (!ok) return { ok: false, error: lastRelayError === 'size' ? 'Il testo è troppo lungo: accorcialo un po\'' : 'Invio non riuscito: controlla la connessione e riprova' }
  if (!state.off) addUsage({ ev: { survey: 1 } })
  return { ok: true }
}

// all'avvio: riassunto di ieri (se l'app è rimasta chiusa) e coda rimasta indietro
setTimeout(() => {
  rollover()
  save()
  void flush(true)
}, 20_000).unref?.()
setInterval(() => {
  rollover()
  void flush()
}, 30 * 60_000).unref?.()

/* ======================================================== il creatore */

/** chiave privata X25519 grezza (32 byte, base64url) → oggetto chiave */
function privateFromRaw(raw: string): KeyObject | null {
  const clean = raw.trim().replace(/\s+/g, '')
  if (!/^[A-Za-z0-9_-]{43}$/.test(clean)) return null
  try {
    const der = Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), fromB64url(clean)])
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })
  } catch {
    return null
  }
}
const matchesCreator = (k: KeyObject) => createPublicKey(k).export({ type: 'spki', format: 'der' }).equals(creatorPub)

function loadCreator(): KeyObject | null {
  try {
    if (!existsSync(CREATOR_FILE)) return null
    const { value } = unseal<{ key: string }>(readFileSync(CREATOR_FILE, 'utf8'))
    const k = value?.key ? privateFromRaw(value.key) : null
    return k && matchesCreator(k) ? k : null
  } catch {
    return null
  }
}
let creatorKey = loadCreator()

export const usageStatus = () => ({ creator: !!creatorKey, on: !state.off, pending: state.pending.length })

/** Il creatore inserisce la sua chiave privata: d'ora in poi questo dispositivo vede il cruscotto. */
export function setCreatorKey(raw: string): { ok: boolean; error?: string } {
  const k = privateFromRaw(String(raw ?? ''))
  if (!k) return { ok: false, error: 'Chiave non valida: incollala per intero (43 caratteri)' }
  if (!matchesCreator(k)) return { ok: false, error: 'Questa chiave non è quella del creatore di Deep' }
  try {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(CREATOR_FILE, seal({ key: raw.trim() }))
  } catch {
    return { ok: false, error: 'Non riesco a salvare la chiave' }
  }
  creatorKey = k
  cache = null
  return { ok: true }
}

export function clearCreatorKey() {
  creatorKey = null
  cache = null
  rmSync(CREATOR_FILE, { force: true })
  return { ok: true }
}

/** messaggi grezzi: archivio degli ultimi mesi + quelli ancora sul relay */
async function collect(months: number): Promise<{ messages: string[]; archiveOk: boolean; liveOk: boolean }> {
  const now = new Date()
  const files: string[] = []
  for (let i = 0; i < months; i++) {
    const t = new Date(now.getFullYear(), now.getMonth() - i, 1)
    files.push(`${t.getFullYear()}-${pad(t.getMonth() + 1)}.jsonl`)
  }
  let archiveOk = false
  const fromArchive = await Promise.all(
    files.map(async (f) => {
      try {
        const r = await fetch(`${ARCHIVE}/${f}`, { headers: { 'User-Agent': 'Deep-Music' }, signal: AbortSignal.timeout(20_000) })
        if (r.status === 404) {
          archiveOk = true
          return []
        }
        if (!r.ok) return []
        archiveOk = true
        return (await r.text()).split('\n').flatMap((line) => {
          try {
            const m = (JSON.parse(line) as { m?: string }).m
            return m ? [m] : []
          } catch {
            return []
          }
        })
      } catch {
        return []
      }
    }),
  )
  let liveOk = false
  const fromRelay = await Promise.all(
    RELAYS.map(async (relay) => {
      try {
        const r = await fetch(`${relay}/${USAGE_TOPIC}/json?poll=1&since=all`, { headers: { 'User-Agent': 'Deep-Music' }, signal: AbortSignal.timeout(15_000) })
        if (!r.ok) return []
        liveOk = true
        return (await r.text()).split('\n').flatMap((line) => {
          try {
            const ev = JSON.parse(line) as { event?: string; message?: string }
            return ev.event === 'message' && ev.message ? [ev.message] : []
          } catch {
            return []
          }
        })
      } catch {
        return []
      }
    }),
  )
  return { messages: [...new Set([...fromArchive.flat(), ...fromRelay.flat()])], archiveOk, liveOk }
}

function openReport(key: KeyObject, message: string): Report | null {
  const outer = decrypt<{ u?: string }>(relayKey, message)
  const [pub, sealed] = (outer?.u ?? '').split('.')
  if (!pub || !sealed) return null
  try {
    return unbox<Report>(sharedKey(key, fromB64url(pub)), sealed)
  } catch {
    return null
  }
}

const DAYS = 30

function rows(ids: string[], labels: Record<string, string>, usersOf: (id: string) => { users: number; count: number }, base: number): UsageRow[] {
  return ids
    .map((id) => {
      const { users, count } = usersOf(id)
      return { id, label: labels[id] ?? id, users, count, pct: base ? Math.round((users / base) * 100) : 0 }
    })
    .sort((a, b) => b.users - a.users || b.count - a.count || a.label.localeCompare(b.label))
}

function aggregate(reports: Report[]): Omit<UsageDashboard, 'updatedAt' | 'archiveOk' | 'liveOk'> {
  // un giorno per installazione: le istantanee dello stesso giorno si uniscono (i conteggi crescono soltanto)
  const days = new Map<string, DayReport>()
  const surveys = new Map<string, SurveyReport>()
  for (const r of reports) {
    if (r?.k === 'survey' && r.sid) surveys.set(r.sid, r)
    if (r?.k !== 'day' || !r.id || !r.d || !r.ev) continue
    const key = `${r.id}|${r.d}`
    const prev = days.get(key)
    if (!prev) {
      days.set(key, r)
      continue
    }
    const ev = { ...prev.ev }
    for (const [k, v] of Object.entries(r.ev)) ev[k] = Math.max(ev[k] ?? 0, v)
    const total = (x: DayReport) => Object.values(x.ev).reduce((a, b) => a + b, 0)
    days.set(key, { ...(total(r) >= total(prev) ? r : prev), ev })
  }

  const now = new Date()
  const window: string[] = []
  for (let i = DAYS - 1; i >= 0; i--) window.push(dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)))
  const inWindow = new Set(window)
  const week = new Set(window.slice(-7))
  const todayStr = window[window.length - 1]

  const first = new Map<string, string>()
  const latest = new Map<string, DayReport>()
  const active = new Set<string>()
  const activeWeek = new Set<string>()
  const activeToday = new Set<string>()
  const perDay = new Map<string, Set<string>>()
  const recent: DayReport[] = []
  for (const r of days.values()) {
    const f = [r.first, r.d].filter(Boolean).sort()[0]
    if (!first.has(r.id) || f < first.get(r.id)!) first.set(r.id, f)
    const l = latest.get(r.id)
    if (!l || r.d > l.d) latest.set(r.id, r)
    if (!inWindow.has(r.d)) continue
    recent.push(r)
    active.add(r.id)
    if (week.has(r.d)) activeWeek.add(r.id)
    if (r.d === todayStr) activeToday.add(r.id)
    if (!perDay.has(r.d)) perDay.set(r.d, new Set())
    perDay.get(r.d)!.add(r.id)
  }
  const base = active.size

  const usage = (key: string) => {
    const users = new Set<string>()
    let count = 0
    for (const r of recent) {
      const c = r.ev[key] ?? 0
      if (c > 0) {
        users.add(r.id)
        count += c
      }
    }
    return { users: users.size, count }
  }
  const seen = new Set(recent.flatMap((r) => Object.keys(r.ev)))
  const featureIds = [...new Set([...Object.keys(USAGE_FEATURES), ...[...seen].filter((k) => !k.startsWith('p:'))])]
  const pageIds = [...new Set([...Object.keys(USAGE_PAGES), ...[...seen].filter((k) => k.startsWith('p:')).map((k) => k.slice(2))])]

  const latestActive = [...active].map((id) => latest.get(id)!).filter(Boolean)
  const tally = (f: (r: DayReport) => string) => {
    const m = new Map<string, number>()
    for (const r of latestActive) m.set(f(r) || '?', (m.get(f(r) || '?') ?? 0) + 1)
    return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n)
  }
  const plays = recent.reduce((a, r) => a + (r.ev.play ?? 0), 0)

  // sondaggio
  const answers = [...surveys.values()].sort((a, b) => b.at - a.at)
  const rated = answers.filter((s) => s.a.rating >= 1)
  const ratings = [1, 2, 3, 4, 5].map((n) => rated.filter((s) => s.a.rating === n).length)
  const chips = (field: 'likes' | 'problems' | 'wishes', labels: Record<string, string>) =>
    rows(Object.keys(labels), labels, (id) => {
      const n = answers.filter((s) => s.a[field]?.includes(id)).length
      return { users: n, count: n }
    }, answers.length)
  const comments: UsageComment[] = answers
    .filter((s) => s.a.bad || s.a.idea)
    .slice(0, 100)
    .map((s) => ({ at: s.at, rating: s.a.rating, bad: s.a.bad, idea: s.a.idea, platform: s.p, version: s.v }))

  return {
    days: DAYS,
    devices: {
      total: first.size,
      today: activeToday.size,
      week: activeWeek.size,
      month: base,
      newMonth: [...first.values()].filter((d) => d >= window[0]).length,
    },
    daily: window.map((d) => ({ label: String(Number(d.slice(8))), value: perDay.get(d)?.size ?? 0 })),
    platforms: tally((r) => r.p),
    versions: tally((r) => r.v),
    listening: { plays, perDeviceDay: recent.length ? Math.round((plays / recent.length) * 10) / 10 : 0 },
    features: rows(featureIds, USAGE_FEATURES, usage, base),
    pages: rows(pageIds, USAGE_PAGES, (id) => usage(`p:${id}`), base),
    settings: rows(Object.keys(USAGE_SETTINGS), USAGE_SETTINGS, (id) => {
      const n = latestActive.filter((r) => r.set?.includes(id)).length
      return { users: n, count: n }
    }, base),
    survey: {
      count: answers.length,
      avg: rated.length ? Math.round((rated.reduce((a, s) => a + s.a.rating, 0) / rated.length) * 10) / 10 : 0,
      ratings,
      likes: chips('likes', SURVEY_LIKES),
      problems: chips('problems', SURVEY_PROBLEMS),
      wishes: chips('wishes', SURVEY_WISHES),
      comments,
    },
  }
}

let cache: { at: number; data: UsageDashboard } | null = null

/** Cruscotto del creatore (solo con la chiave privata su questo dispositivo). */
export async function usageDashboard(force = false): Promise<UsageDashboard | null> {
  const key = creatorKey
  if (!key) return null
  if (!force && cache && Date.now() - cache.at < 2 * 60_000) return cache.data
  // il proprio riassunto di oggi entra subito
  if (!state.off && Object.keys(state.ev).length) {
    state.snapAt = Date.now()
    enqueue(report())
    await flush(true)
  }
  const { messages, archiveOk, liveOk } = await collect(3)
  const reports = messages.map((m) => openReport(key, m)).filter((r): r is Report => !!r)
  const data: UsageDashboard = { updatedAt: Date.now(), archiveOk, liveOk, ...aggregate(reports) }
  cache = { at: Date.now(), data }
  return data
}
