/**
 * Sincronizzazione tra i tuoi dispositivi (Android, iPhone, Mac, Windows).
 *
 * Dove: un Gist segreto sul tuo account GitHub. Ogni dato (libreria,
 * ascolti, preferenze, facoltativamente l'accesso a YouTube Music) è un file
 * compresso e cifrato (AES-256-GCM) con una chiave che esiste solo sui tuoi
 * dispositivi: GitHub conserva byte illeggibili.
 *
 * Come: a ogni giro si legge il Gist, si uniscono i dati a tre vie con
 * l'ultima versione comune (merge.ts) e si riscrive solo ciò che è cambiato.
 * Un dispositivo nuovo si collega con un codice di 10 caratteri: le
 * credenziali passano cifrate dal relay, una volta sola.
 *
 * In tempo reale (relay cifrato, vedi relay.ts): cosa sta suonando ogni
 * dispositivo e i comandi «riproduci qui / passa a…», come Spotify Connect.
 */
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

import type { Track } from '../../shared/music.js'
import { getCookieInfo, setCookie } from './auth.js'
import { answerRequest, cancelJoin, joinState, pendingRequests, startJoin, watchAccount } from './accountlink.js'
import { merge, same } from './merge.js'
import { derive, publish, relayErrorText, subscribe, type Subscription } from './relay.js'
import { seal, unseal } from './secret.js'
import { isClear, lostData } from './shrink.js'
import { readState, writeState } from './store.js'
import { newCode, normalizeCode } from './together.js'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
// nomi che iniziano con _ : l'interfaccia non li può leggere da /api/state
const CONFIG_FILE = path.join(DIR, '_sync.json')
const BASE_FILE = path.join(DIR, '_sync-base.json')
const API = process.env.DEEP_GITHUB_API ?? 'https://api.github.com'
const GIST_DESC = 'Deep Music · sincronizzazione (cifrata)'

/** dati sincronizzati (chiavi di /api/state) */
export const SYNC_KEYS = ['library', 'history', 'genres', 'prefs'] as const
/** in `base`: dati svuotati apposta dall'utente e non ancora sincronizzati */
const CLEARED = '_cleared'
/** preferenze che restano del singolo dispositivo */
const LOCAL_PREFS = ['bridgeUrl', 'onboarded', 'audioQuality', 'alarm', 'autoDl']

const PERIOD_MS = 3 * 60_000
const AFTER_CHANGE_MS = 15_000
const ONLINE_MS = 6 * 60_000

interface Config {
  token: string
  gistId: string
  /** chiave dei dati, 32 byte in base64 */
  key: string
  deviceId: string
  deviceName: string
  platform: string
  /** sincronizza anche l'accesso a YouTube Music */
  account: boolean
  /** Gist leggero «in tempo reale» (presenza, brano in corso, comandi) */
  liveId?: string
}

export interface NowPlaying {
  track: Track
  pos: number
  playing: boolean
  /** prossimi brani (pochi: il messaggio deve restare piccolo) */
  queue?: Track[]
  /** ora (ms) a cui vale `pos` */
  at: number
  /** volume del dispositivo (0–1), se lo sa regolare */
  vol?: number
}

interface Device {
  name: string
  platform: string
  seen: number
  np?: NowPlaying
}

interface Meta {
  devices: Record<string, Device>
  /** id del Gist «in tempo reale», condiviso da tutti i dispositivi */
  liveId?: string
}

export interface Command {
  id: string
  from: string
  fromName: string
  action: CommandAction
  np?: NowPlaying
  /** posizione (seek) o volume (0–1) */
  value?: number
}

/**
 * play = passa qui la musica (chi manda smette); load = riproduci questo
 * elenco restando il dispositivo attivo (telecomando); enqueue = aggiungi
 * in coda; gli altri sono i tasti del telecomando.
 */
export type CommandAction = 'play' | 'pause' | 'resume' | 'next' | 'prev' | 'seek' | 'volume' | 'load' | 'enqueue' | 'enqueueNext'

/** file di un dispositivo nel Gist «in tempo reale» (d-<id>.deep, cifrato) */
interface LiveFile {
  name: string
  platform: string
  /** ultimo battito (ms) */
  seen: number
  np: NowPlaying | null
  /** ultima modifica dei dati: gli altri sincronizzano subito */
  drev: number
  /** comandi per gli altri dispositivi (restano un paio di minuti) */
  cmds: { id: string; to: string; action: Command['action']; np?: NowPlaying; value?: number; at: number }[]
}

/* ------------------------------------------------------------ stato */

let config: Config | null = loadConfig()
let base: Record<string, unknown> = loadBase()
let meta: Meta = { devices: {} }
let rev = 0
const changedKeys = new Set<string>()
/** dati sostituiti dalla sincronizzazione che l'app non ha ancora ricaricato */
const applied = new Map<string, { from: unknown }>()
let lastSync = 0
let lastError = ''
let running: Promise<void> | null = null
let timer: NodeJS.Timeout | null = null
/* tempo reale: stato degli altri letto dal Gist leggero */
let liveOk = false
let liveTimer: NodeJS.Timeout | null = null
let liveEtag = ''
let lastPush = 0
let pushTimer: NodeJS.Timeout | null = null
let myDrev = 0
const seenDrev = new Map<string, number>()
const handledCmds = new Set<string>()
let myCmds: LiveFile['cmds'] = []
/** l'app è aperta (chiede lo stato): si legge più spesso */
let appSeen = 0
/** dispositivi visti in tempo reale (id → ultimo messaggio) */
const presence = new Map<string, { name: string; platform: string; seen: number; rx: number; np?: NowPlaying | null }>()
const commands: Command[] = []
let myNp: NowPlaying | null = null
let lastPublished: { id?: string; playing?: boolean; pos?: number; at: number } = { at: 0 }

function loadConfig(): Config | null {
  try {
    if (!existsSync(CONFIG_FILE)) return null
    return unseal<Config>(readFileSync(CONFIG_FILE, 'utf8')).value
  } catch {
    return null
  }
}
function saveConfig(c: Config | null) {
  mkdirSync(DIR, { recursive: true })
  if (c) writeFileSync(CONFIG_FILE, seal(c), { mode: 0o600 })
  else rmSync(CONFIG_FILE, { force: true })
}
function loadBase(): Record<string, unknown> {
  try {
    return existsSync(BASE_FILE) ? (JSON.parse(readFileSync(BASE_FILE, 'utf8')) as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
const clearedKeys = () => (Array.isArray(base[CLEARED]) ? (base[CLEARED] as string[]) : [])
function saveBase() {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(BASE_FILE, JSON.stringify(base))
}

/* --------------------------------------------------------- cifratura */

function seal64(key: Buffer, value: unknown): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(gzipSync(Buffer.from(JSON.stringify(value), 'utf8'))), c.final()])
  return 'deep1:' + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
function open64<T>(key: Buffer, text: string): T | undefined {
  if (!text.startsWith('deep1:')) return undefined
  const raw = Buffer.from(text.slice(6), 'base64')
  const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  d.setAuthTag(raw.subarray(12, 28))
  return JSON.parse(gunzipSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString('utf8')) as T
}

/* ------------------------------------------------------------ GitHub */

async function gh(token: string, method: string, url: string, body?: unknown): Promise<any> {
  const res = await fetch(url.startsWith('http') ? url : API + url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Deep-Music',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.status === 401) throw new Error('Token GitHub non valido o scaduto')
  if (res.status === 404) throw new Error('Gist non trovato: è stato cancellato?')
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const type = res.headers.get('content-type') ?? ''
  return type.includes('json') ? res.json() : res.text()
}

async function readGist(c: Config): Promise<Record<string, string>> {
  const g = await gh(c.token, 'GET', `/gists/${c.gistId}`)
  const out: Record<string, string> = {}
  for (const [name, f] of Object.entries((g.files ?? {}) as Record<string, any>)) {
    // i file grandi arrivano troncati: si scaricano a parte
    out[name] = f.truncated ? String(await gh(c.token, 'GET', f.raw_url)) : String(f.content ?? '')
  }
  return out
}

/* ------------------------------------------------------- dati locali */

async function localValue(k: string): Promise<unknown> {
  const v = await readState(k)
  if (k === 'prefs' && v && typeof v === 'object') {
    const copy = { ...(v as Record<string, unknown>) }
    for (const p of LOCAL_PREFS) delete copy[p]
    return copy
  }
  return v ?? undefined
}

async function writeLocal(k: string, v: unknown) {
  if (k === 'prefs') {
    // le preferenze del dispositivo restano quelle di qui
    const mine = ((await readState('prefs')) ?? {}) as Record<string, unknown>
    const keep = Object.fromEntries(LOCAL_PREFS.filter((p) => p in mine).map((p) => [p, mine[p]]))
    v = { ...(v as Record<string, unknown>), ...keep }
  }
  await writeState(k, v)
}

/* ------------------------------------------------------- un giro */

async function runSync() {
  const c = config
  if (!c) return
  const key = Buffer.from(c.key, 'base64')
  const files = await readGist(c)
  const upload: Record<string, { content: string }> = {}
  // la base avanza solo a invio riuscito: altrimenti al giro dopo ciò che non è
  // arrivato sul Gist sembrerebbe tolto da un altro dispositivo
  const nextBase = { ...base }
  delete nextBase[CLEARED]
  const cleared = clearedKeys()

  for (const k of SYNC_KEYS) {
    const name = `${k}.deep`
    const remote = files[name] ? open64<unknown>(key, files[name]) : undefined
    const local = await localValue(k)
    // dati spariti di qui senza che l'utente li abbia tolti: si recuperano dal Gist,
    // invece di cancellarli anche sugli altri dispositivi
    const lost = !cleared.includes(k) && base[k] !== undefined && (local === undefined || lostData(k, base[k], local))
    const merged = merge(lost ? undefined : base[k], local, remote)
    if (merged === undefined) continue
    if (!same(merged, local)) {
      if (!applied.has(k)) applied.set(k, { from: local })
      await writeLocal(k, merged)
      changedKeys.add(k)
      // subito: l'app deve ricaricare anche se poi l'invio non riesce
      rev++
    }
    if (!same(merged, remote)) upload[name] = { content: seal64(key, merged) }
    nextBase[k] = merged
  }

  // accesso a YouTube Music: vince l'accesso più recente (l'uscita resta locale)
  if (c.account) {
    const remote = files['account.deep'] ? open64<{ cookie: string; at: number }>(key, files['account.deep']) : undefined
    const local = getCookieInfo()
    if (remote?.cookie && (!local || remote.at > local.at)) {
      setCookie(remote.cookie, remote.at)
      cookieChanged()
      changedKeys.add('account')
      rev++
    } else if (local && (!remote || local.at > remote.at)) upload['account.deep'] = { content: seal64(key, local) }
  }

  // dispositivi e ultimo brano di ognuno
  const m = (files['meta.deep'] ? open64<Meta>(key, files['meta.deep']) : undefined) ?? { devices: {} }
  // Gist «in tempo reale»: lo crea il primo dispositivo, gli altri lo leggono da qui
  let liveChanged = false
  if (m.liveId && m.liveId !== c.liveId) {
    c.liveId = m.liveId
    saveConfig(c)
    liveEtag = ''
  } else if (!m.liveId) {
    if (!c.liveId) {
      const g = await gh(c.token, 'POST', '/gists', {
        description: LIVE_DESC,
        public: false,
        files: { 'LEGGIMI.md': { content: '# Deep Music\n\nStato in tempo reale dei tuoi dispositivi (cifrato).\n' } },
      })
      c.liveId = String(g.id)
      saveConfig(c)
    }
    m.liveId = c.liveId
    liveChanged = true
  }
  const prev = m.devices[c.deviceId]
  const mine: Device = { name: c.deviceName, platform: c.platform, seen: Date.now(), np: myNp ?? prev?.np }
  const npChanged = myNp && (!prev?.np || prev.np.track.id !== myNp.track.id || Math.abs(prev.np.pos - myNp.pos) > 20)
  if (!prev || liveChanged || prev.name !== mine.name || Date.now() - prev.seen > 30 * 60_000 || npChanged || Object.keys(upload).length) {
    m.devices[c.deviceId] = mine
    upload['meta.deep'] = { content: seal64(key, m) }
  }
  meta = m

  if (Object.keys(upload).length) {
    await gh(c.token, 'PATCH', `/gists/${c.gistId}`, { files: upload })
    // avvisa gli altri dispositivi: sincronizzano subito invece di aspettare il giro
    if (Object.keys(upload).some((n) => n !== 'meta.deep')) {
      myDrev = Date.now()
      pushLive()
    }
  }
  // se intanto si è cambiata sincronizzazione, questa base non vale più
  if (config === c) {
    // svuotati durante questo giro: valgono per il prossimo
    const later = clearedKeys().filter((k) => !cleared.includes(k))
    base = later.length ? { ...nextBase, [CLEARED]: later } : nextBase
    saveBase()
  }
  lastSync = Date.now()
  lastError = ''
  startLive()
}

export function syncNow(): Promise<void> {
  running ??= runSync()
    .catch((e) => {
      lastError = (e as Error)?.message ?? 'errore di sincronizzazione'
    })
    .finally(() => {
      running = null
    })
  return running
}

function schedule(ms: number) {
  if (!config) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void syncNow().then(() => schedule(PERIOD_MS))
  }, ms)
  timer.unref?.()
}

/* ---------------------------------------------- scritture dell'app */

/**
 * L'app salva un dato. Se la sincronizzazione l'aveva appena sostituito e
 * l'app non l'ha ancora ricaricato, il valore che arriva è basato sul
 * vecchio: si unisce (vecchio → nuovo dell'app, vecchio → sincronizzato)
 * invece di sovrascrivere ciò che è arrivato dagli altri dispositivi.
 */
export async function beforeLocalWrite(k: string, value: unknown): Promise<unknown> {
  if (!config || !(SYNC_KEYS as readonly string[]).includes(k)) return value
  if (isClear(k, value) && !clearedKeys().includes(k)) {
    base = { ...base, [CLEARED]: [...clearedKeys(), k] }
    saveBase()
  }
  const pending = applied.get(k)
  let out = value
  if (pending) {
    const current = await readState(k)
    out = merge(pending.from, value, current)
    if (!same(out, value)) {
      changedKeys.add(k)
      rev++
    }
  }
  schedule(AFTER_CHANGE_MS)
  return out
}

/** L'app ha ricaricato i dati fino a questa revisione. */
export function ackSync(r: number) {
  if (r >= rev) {
    applied.clear()
    changedKeys.clear()
  }
  return { ok: true }
}

/* ------------------------------------------------------ tempo reale */
/*
 * Ogni dispositivo scrive il suo stato (brano in corso, battito, comandi per
 * gli altri) in un proprio file del Gist «in tempo reale» e legge quelli degli
 * altri ogni pochi secondi. Le letture usano l'ETag: se nulla è cambiato
 * GitHub risponde 304, senza contenuto e senza consumare il limite.
 */
const LIVE_DESC = 'Deep Music · in tempo reale (cifrato)'
const LIVE_FAST_MS = 4000
const LIVE_SLOW_MS = 45_000
const PUSH_MIN_MS = 4000
const HEARTBEAT_MS = 2 * 60_000
const PLAYING_BEAT_MS = 20_000
const IDLE_ACTIVE_BEAT_MS = 60_000
const CMD_TTL_MS = 2 * 60_000

const liveFileName = (id: string) => `d-${id}.deep`
const appActive = () => Date.now() - appSeen < 25_000

/** l'app ha chiesto lo stato: è aperta */
export function touchApp() {
  ensureCtl()
  const wasIdle = !appActive()
  appSeen = Date.now()
  // appena riaperta: si legge subito e si dice «ci sono»
  if (wasIdle && config?.liveId) {
    scheduleLive(200)
    pushLive()
  }
}

function startLive() {
  if (!config?.liveId || liveTimer) return
  scheduleLive(300)
  pushLive()
}

function stopLive() {
  if (liveTimer) clearTimeout(liveTimer)
  if (pushTimer) clearTimeout(pushTimer)
  liveTimer = null
  pushTimer = null
  liveOk = false
  liveEtag = ''
  presence.clear()
  closeCtl()
}

function scheduleLive(ms: number) {
  if (liveTimer) clearTimeout(liveTimer)
  liveTimer = setTimeout(() => {
    liveTimer = null
    void pollLive().finally(() => {
      if (config?.liveId) scheduleLive(appActive() ? LIVE_FAST_MS : LIVE_SLOW_MS)
    })
  }, ms)
  liveTimer.unref?.()
}

/** Mette in coda un comando per l'app (una volta sola: arriva da due strade). */
function pushCommand(cmd: Command) {
  if (handledCmds.has(cmd.id)) return
  handledCmds.add(cmd.id)
  if (handledCmds.size > 200) handledCmds.delete(handledCmds.values().next().value as string)
  commands.push(cmd)
  if (commands.length > 20) commands.shift()
}

/* Canale veloce: ntfy cifrato, per comandi e cambi di stato in circa un secondo
 * (il Gist resta per presenza, battito e come riserva se ntfy non risponde). */
type CtlMsg =
  | { k: 'cmd'; id: string; to: string; from: string; fromName: string; action: Command['action']; np?: NowPlaying; value?: number; at: number }
  | { k: 'np'; from: string; name: string; platform: string; np: NowPlaying | null; at: number }

let ctl: { sub: Subscription; topic: string; key: Buffer; deviceId: string } | null = null

function ctlParams(c: Config) {
  return { topic: `deep-ctl-${derive('ctl-topic', c.key).toString('hex').slice(0, 32)}`, key: derive('ctl-key', c.key) }
}

function ensureCtl() {
  const c = config
  if (!c) return
  if (ctl && ctl.deviceId === c.deviceId) return
  ctl?.sub.close()
  const { topic, key } = ctlParams(c)
  const sub = subscribe<CtlMsg>(topic, key, String(Math.floor(Date.now() / 1000) - 5), (m) => {
    const me = config
    if (!me || m.from === me.deviceId) return
    if (m.k === 'cmd') {
      if (m.to !== me.deviceId || Date.now() - m.at > 60_000) return
      pushCommand({ id: m.id, from: m.from, fromName: m.fromName, action: m.action, np: m.np, value: m.value })
    } else if (m.k === 'np') {
      const old = presence.get(m.from)
      // più vecchio di quello che già sappiamo: si ignora
      if (old && (old.np?.at ?? 0) > (m.np?.at ?? m.at) && Date.now() - old.seen < 5000) return
      presence.set(m.from, { name: m.name, platform: m.platform, seen: Math.max(old?.seen ?? 0, m.at), rx: Date.now(), np: m.np })
    }
  })
  ctl = { sub, topic, key, deviceId: c.deviceId }
}

function closeCtl() {
  ctl?.sub.close()
  ctl = null
}

function ctlPublish(m: CtlMsg) {
  const c = config
  if (!c) return Promise.resolve(false)
  ensureCtl()
  return publish(ctl!.topic, ctl!.key, m)
}

/** Legge lo stato degli altri dispositivi. */
async function pollLive() {
  const c = config
  if (!c?.liveId) return
  try {
    const res = await fetch(`${API}/gists/${c.liveId}`, {
      headers: {
        Authorization: `Bearer ${c.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Deep-Music',
        ...(liveEtag ? { 'If-None-Match': liveEtag } : {}),
      },
    })
    if (res.status === 304) {
      liveOk = true
      return
    }
    if (res.status === 404 && config === c) {
      // Gist cancellato: al prossimo giro se ne crea un altro
      c.liveId = undefined
      saveConfig(c)
      stopLive()
      return
    }
    if (!res.ok) throw new Error(`GitHub ${res.status}`)
    liveEtag = res.headers.get('etag') ?? ''
    const g = (await res.json()) as { files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }> }
    const key = Buffer.from(c.key, 'base64')
    for (const [name, f] of Object.entries(g.files ?? {})) {
      const m = name.match(/^d-(\w+)\.deep$/)
      if (!m || m[1] === c.deviceId) continue
      const text = f.truncated && f.raw_url ? String(await gh(c.token, 'GET', f.raw_url)) : String(f.content ?? '')
      let d: LiveFile | undefined
      try {
        d = open64<LiveFile>(key, text)
      } catch {
        d = undefined
      }
      if (!d) continue
      const dev = m[1]
      const was = presence.get(dev)
      presence.set(dev, { name: d.name, platform: d.platform, seen: d.seen, rx: was && was.seen === d.seen ? was.rx : Date.now(), np: was && (was.np?.at ?? 0) > (d.np?.at ?? 0) && Date.now() - was.rx < 5000 ? was.np : d.np })
      // dati cambiati su quel dispositivo: si sincronizza subito
      const before = seenDrev.get(dev)
      seenDrev.set(dev, d.drev)
      if (before !== undefined && d.drev > before) schedule(1000)
      for (const cmd of d.cmds ?? []) {
        if (cmd.to !== c.deviceId || Date.now() - cmd.at > 90_000) continue
        pushCommand({ id: cmd.id, from: dev, fromName: d.name, action: cmd.action, np: cmd.np, value: cmd.value })
      }
    }
    liveOk = true
  } catch {
    liveOk = false
  }
}

/** Scrive lo stato di questo dispositivo (al massimo ogni pochi secondi). */
function pushLive(): Promise<boolean> {
  const c = config
  if (!c?.liveId) return Promise.resolve(false)
  const wait = Math.max(0, lastPush + PUSH_MIN_MS - Date.now())
  return new Promise((resolve) => {
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(async () => {
      pushTimer = null
      lastPush = Date.now()
      resolve(await writeLive())
    }, wait)
    pushTimer.unref?.()
  })
}

async function writeLive(): Promise<boolean> {
  const c = config
  if (!c?.liveId) return false
  myCmds = myCmds.filter((x) => Date.now() - x.at < CMD_TTL_MS)
  const file: LiveFile = { name: c.deviceName, platform: c.platform, seen: Date.now(), np: myNp, drev: myDrev, cmds: myCmds }
  lastPublished = { id: myNp?.track.id, playing: myNp?.playing, pos: myNp?.pos, at: Date.now() }
  try {
    await gh(c.token, 'PATCH', `/gists/${c.liveId}`, { files: { [liveFileName(c.deviceId)]: { content: seal64(Buffer.from(c.key, 'base64'), file) } } })
    return true
  } catch {
    return false
  }
}

setInterval(() => {
  // battito: si resta «online» per gli altri (più di rado se l'app è chiusa).
  // Chi sta suonando batte spesso: gli altri se ne accorgono se si spegne.
  if (!config?.liveId) return
  const every = myNp?.playing ? PLAYING_BEAT_MS : myNp ? IDLE_ACTIVE_BEAT_MS : appActive() ? HEARTBEAT_MS : 10 * 60_000
  if (Date.now() - lastPublished.at > every) void pushLive()
}, 10_000).unref?.()

const slimTrack = (t: Track): Track =>
  ({
    id: t.id,
    title: String(t.title ?? '').slice(0, 120),
    artists: (t.artists ?? []).slice(0, 3).map((a) => ({ name: String(a.name).slice(0, 60), id: a.id })),
    album: t.album ? { name: String(t.album.name).slice(0, 80), id: t.album.id } : undefined,
    duration: t.duration,
    artwork: t.artwork,
  }) as Track

function slimNp(np: { track: Track; pos: number; playing: boolean; queue?: Track[] }, maxQueue: number): NowPlaying {
  return {
    track: slimTrack(np.track),
    pos: Math.max(0, Number(np.pos) || 0),
    playing: !!np.playing,
    vol: typeof (np as { vol?: number }).vol === 'number' ? Math.max(0, Math.min(1, (np as { vol?: number }).vol!)) : undefined,
    queue: (np.queue ?? []).slice(0, maxQueue).map(slimTrack),
    at: Date.now(),
  }
}

/** Il player di questo dispositivo è cambiato (l'app lo manda ogni pochi secondi). */
export function setNowPlaying(np: { track?: Track; pos?: number; playing?: boolean; queue?: Track[]; vol?: number } | null) {
  if (!np?.track?.id) {
    const had = !!myNp
    myNp = null
    // non suona più niente qui (es. è diventato telecomando): gli altri lo sanno subito
    if (had && config) {
      void ctlPublish({ k: 'np', from: config.deviceId, name: config.deviceName, platform: config.platform, np: null, at: Date.now() })
      void pushLive()
    }
    return { ok: true }
  }
  const prev = myNp
  myNp = slimNp(np as { track: Track; pos: number; playing: boolean; queue?: Track[] }, 6)
  if (!config) return { ok: true }
  const p = lastPublished
  const expected = (p.pos ?? 0) + (p.playing ? (Date.now() - p.at) / 1000 : 0)
  // si pubblica solo quando cambia qualcosa: brano, play/pausa, volume o un salto
  const changed = p.id !== myNp.track.id || p.playing !== myNp.playing || Math.abs(expected - myNp.pos) > 8 || (prev?.vol ?? -1) !== (myNp.vol ?? -1)
  if (changed) {
    void pushLive()
    // canale veloce: i telecomandi vedono il cambio in circa un secondo
    void ctlPublish({ k: 'np', from: config.deviceId, name: config.deviceName, platform: config.platform, np: { ...myNp, queue: myNp.queue?.slice(0, 3) }, at: Date.now() })
  }
  return { ok: true }
}

/**
 * Manda un comando a un altro dispositivo: riproduci qui (con brano e coda),
 * telecomando (pausa, avanti, posizione, volume, elenco da riprodurre…).
 * Parte subito dal canale veloce e, come riserva, dal Gist.
 */
export async function sendCommand(to: string, action: Command['action'], np?: { track: Track; pos: number; playing: boolean; queue?: Track[] }, value?: number) {
  const c = config
  if (!c) return { ok: false, error: 'sincronizzazione non attiva' }
  if (!c.liveId) await syncNow()
  const cmd = { id: randomBytes(6).toString('hex'), to, action, np: np ? slimNp(np, 20) : undefined, value: typeof value === 'number' ? value : undefined, at: Date.now() }
  myCmds.push(cmd)
  if (action === 'play') myNp = null // la musica passa all'altro dispositivo
  // il Gist è la riserva: parte comunque, ma senza aspettarlo se il canale veloce ha funzionato
  lastPush = 0
  const gist = pushLive()
  let fast = await ctlPublish({ k: 'cmd', id: cmd.id, to, from: c.deviceId, fromName: c.deviceName, action, np: cmd.np, value: cmd.value, at: cmd.at })
  if (!fast && cmd.np) {
    // messaggio troppo grande per ntfy: si riprova con un elenco più corto
    const slim = { ...cmd.np, queue: (cmd.np.queue ?? []).slice(0, 4) }
    fast = await ctlPublish({ k: 'cmd', id: cmd.id, to, from: c.deviceId, fromName: c.deviceName, action, np: slim, value: cmd.value, at: cmd.at })
  }
  if (fast) return { ok: true }
  return (await gist) ? { ok: true } : { ok: false, error: 'Il comando non è partito: sei online?' }
}

export function takeCommands(ids: string[]) {
  for (const id of ids) {
    const i = commands.findIndex((c) => c.id === id)
    if (i >= 0) commands.splice(i, 1)
  }
  return { ok: true }
}

/* ------------------------------------------------- stato per l'app */

export function syncStatus() {
  touchApp()
  const c = config
  if (!c) return { configured: false, suggestedName: defaultDeviceName(), join: joinState() }
  const now = Date.now()
  const devices = new Map<string, { id: string; name: string; platform: string; seen: number; online: boolean; age?: number; np?: NowPlaying | null }>()
  for (const [id, d] of Object.entries(meta.devices)) {
    if (id === c.deviceId) continue
    devices.set(id, { id, name: d.name, platform: d.platform, seen: d.seen, online: false, np: d.np })
  }
  for (const [id, p] of presence) {
    const old = devices.get(id)
    const online = now - p.seen < ONLINE_MS
    devices.set(id, { id, name: p.name, platform: p.platform, seen: Math.max(p.seen, old?.seen ?? 0), online, age: now - p.rx, np: p.np === undefined ? old?.np : p.np })
  }
  return {
    configured: true,
    requests: pendingRequests(),
    device: { id: c.deviceId, name: c.deviceName, platform: c.platform },
    account: c.account,
    live: liveOk,
    syncing: !!running,
    lastSync,
    lastError,
    rev,
    changed: [...changedKeys],
    devices: [...devices.values()].sort((a, b) => Number(b.online) - Number(a.online) || b.seen - a.seen),
    commands: [...commands],
  }
}

/* -------------------------------------------- attivazione e abbinamento */

export function platformName() {
  const p = process.env.DEEP_PLATFORM
  if (p) return p
  const map: Record<string, string> = { win32: 'windows', darwin: 'mac', ios: 'iphone', android: 'android' }
  return map[process.platform as string] ?? 'web'
}

/** nome proposto per questo dispositivo */
export function defaultDeviceName() {
  return { windows: 'PC Windows', mac: 'Mac', iphone: 'iPhone', android: 'Telefono Android' }[platformName()] ?? 'Browser'
}

function activate(c: Config) {
  config = c
  saveConfig(c)
  base = {}
  saveBase()
  meta = { devices: {} }
  startLive()
  schedule(500)
  void refreshAccount()
}

/** Primo dispositivo: crea il Gist segreto con il token GitHub. */
export async function setupSync(token: string, deviceName: string, force = false) {
  const t = String(token ?? '').trim()
  if (!t) throw new Error('Serve un token GitHub')
  const me = await gh(t, 'GET', '/user')
  if (!force) {
    const list = (await gh(t, 'GET', '/gists?per_page=100')) as any[]
    if (list.some((g) => String(g.description ?? '').startsWith(GIST_DESC))) {
      return { ok: false, existing: true, error: 'La sincronizzazione esiste già su un altro dispositivo: collegalo con un codice da lì' }
    }
  }
  const g = await gh(t, 'POST', '/gists', {
    description: GIST_DESC,
    public: false,
    files: {
      'LEGGIMI.md': {
        content:
          '# Deep Music\n\nQuesti file sono la sincronizzazione di Deep Music tra i tuoi dispositivi.\nSono cifrati con una chiave che esiste solo sui tuoi dispositivi: qui non si possono leggere.\n',
      },
    },
  })
  activate({
    token: t,
    gistId: String(g.id),
    key: randomBytes(32).toString('base64'),
    deviceId: randomBytes(6).toString('hex'),
    deviceName: (deviceName || 'Dispositivo').trim().slice(0, 40),
    platform: platformName(),
    account: true,
  })
  return { ok: true, user: String(me.login ?? '') }
}

/* abbinamento: il dispositivo già attivo mostra un codice, il nuovo lo inserisce */
let pairing: { code: string; sub: Subscription; until: number } | null = null

type PairMsg = { k: 'hello'; name: string } | { k: 'creds'; token: string; gistId: string; key: string; account: boolean }

export function pairStart() {
  const c = config
  if (!c) throw new Error('Attiva prima la sincronizzazione')
  pairing?.sub.close()
  const code = newCode()
  const topic = `deep-${derive('pair-topic', code).toString('hex').slice(0, 32)}`
  const key = derive('pair-key', code)
  const sub = subscribe<PairMsg>(topic, key, String(Math.floor(Date.now() / 1000)), (m) => {
    if (m.k !== 'hello' || !config || !pairing || Date.now() > pairing.until) return
    void publish(topic, key, { k: 'creds', token: config.token, gistId: config.gistId, key: config.key, account: config.account } satisfies PairMsg)
  })
  pairing = { code, sub, until: Date.now() + 10 * 60_000 }
  setTimeout(() => {
    if (pairing?.code === code) {
      pairing.sub.close()
      pairing = null
    }
  }, 10 * 60_000).unref?.()
  return { code, expires: pairing.until }
}

/** Nuovo dispositivo: chiede le credenziali a quello che mostra il codice. */
export async function pairJoin(raw: string, deviceName: string) {
  const code = normalizeCode(raw)
  if (!code) throw new Error('Codice non valido: sono 10 caratteri')
  const topic = `deep-${derive('pair-topic', code).toString('hex').slice(0, 32)}`
  const key = derive('pair-key', code)
  const creds = await new Promise<Extract<PairMsg, { k: 'creds' }> | null>((resolve) => {
    const sub = subscribe<PairMsg>(topic, key, String(Math.floor(Date.now() / 1000)), (m) => {
      if (m.k === 'creds') {
        clearTimeout(t)
        clearInterval(again)
        sub.close()
        resolve(m)
      }
    })
    const hello = () => void publish(topic, key, { k: 'hello', name: deviceName } satisfies PairMsg)
    // il primo saluto può partire prima che l'ascolto sia pronto: si ripete
    const again = setInterval(hello, 3000)
    setTimeout(hello, 800)
    const t = setTimeout(() => {
      clearInterval(again)
      sub.close()
      resolve(null)
    }, 40_000)
  })
  if (!creds) throw new Error(relayErrorText() || 'Nessuna risposta: il codice è giusto e sull\'altro dispositivo la pagina Dispositivi è aperta?')
  activate({
    token: creds.token,
    gistId: creds.gistId,
    key: creds.key,
    deviceId: randomBytes(6).toString('hex'),
    deviceName: (deviceName || 'Dispositivo').trim().slice(0, 40),
    platform: platformName(),
    account: creds.account,
  })
  return { ok: true }
}

export function updateSync(p: { deviceName?: string; account?: boolean }) {
  if (!config) return { ok: false }
  if (typeof p.deviceName === 'string' && p.deviceName.trim()) config.deviceName = p.deviceName.trim().slice(0, 40)
  if (typeof p.account === 'boolean') config.account = p.account
  saveConfig(config)
  schedule(1000)
  return { ok: true }
}

/** Spegne la sincronizzazione su questo dispositivo (i dati restano qui e sugli altri). */
export function leaveSync() {
  watchAccount(null)
  stopLive()
  config = null
  saveConfig(null)
  rmSync(BASE_FILE, { force: true })
  presence.clear()
  if (timer) clearTimeout(timer)
  return { ok: true }
}

/* ------------------------------------- collegamento con l'account Google */

/** accesso arrivato da un altro dispositivo: index.ts rinnova la sessione YouTube */
let cookieChanged: () => void = () => {}
export function onCookieFromSync(fn: () => void) {
  cookieChanged = fn
}

/** Identità dell'account Google collegato (fornita da index.ts), null se non c'è. */
let accountIdOf: () => Promise<string | null> = async () => null

export function useAccountId(fn: () => Promise<string | null>) {
  accountIdOf = fn
  void refreshAccount()
}

/** Dopo accesso/uscita da Google: i dispositivi sincronizzati ascoltano le richieste dell'account. */
export async function refreshAccount() {
  const id = config ? await accountIdOf().catch(() => null) : null
  watchAccount(config ? id : null)
}

/** Nuovo dispositivo: chiede di collegarsi a quelli con lo stesso account Google. */
export async function accountJoin(deviceName: string) {
  if (config) return { ok: true, joined: true }
  const id = await accountIdOf().catch(() => null)
  if (!id) return { ok: false, error: 'Accedi prima a YouTube Music con il tuo account Google' }
  const name = (deviceName || defaultDeviceName()).trim().slice(0, 40)
  const state = startJoin(id, name, platformName(), (creds) => {
    if (config) return
    activate({
      token: creds.token,
      gistId: creds.gistId,
      key: creds.key,
      deviceId: randomBytes(6).toString('hex'),
      deviceName: name,
      platform: platformName(),
      account: creds.account,
    })
  })
  return { ok: true, ...state }
}

/** Credenziali di questo dispositivo, da consegnare a un altro (accesso con QR). */
export function currentCreds() {
  const c = config
  return c ? { token: c.token, gistId: c.gistId, key: c.key, account: c.account } : undefined
}
export function myDeviceName() {
  return config?.deviceName ?? defaultDeviceName()
}

/** Collega questo dispositivo con credenziali ricevute (accesso con QR). */
export function adoptCreds(creds: { token: string; gistId: string; key: string; account: boolean }, deviceName = '') {
  if (config) return
  activate({
    token: creds.token,
    gistId: creds.gistId,
    key: creds.key,
    deviceId: randomBytes(6).toString('hex'),
    deviceName: (deviceName || defaultDeviceName()).trim().slice(0, 40),
    platform: platformName(),
    account: creds.account,
  })
}

export function accountJoinCancel() {
  cancelJoin()
  return { ok: true }
}

/** Il dispositivo già attivo consente (o rifiuta) la richiesta. */
export async function answerAccountRequest(rid: string, allow: boolean) {
  const c = config
  if (!c) return { ok: false, error: 'Sincronizzazione non attiva' }
  const id = await accountIdOf().catch(() => null)
  if (!id) return { ok: false, error: 'Accesso a Google scaduto' }
  return answerRequest(id, rid, allow, { token: c.token, gistId: c.gistId, key: c.key, account: c.account })
}

// all'avvio: si riprende da dove si era
if (config) {
  startLive()
  schedule(4000)
}
