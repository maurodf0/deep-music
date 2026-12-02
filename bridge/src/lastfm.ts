/**
 * Scrobbling su Last.fm: ogni ascolto valido (≥ 30 s e almeno metà brano o
 * 4 minuti) finisce nel profilo Last.fm. Serve una chiave API gratuita
 * (https://www.last.fm/api/account/create), impostabile da Impostazioni o
 * con LASTFM_KEY / LASTFM_SECRET. Gli scrobble fatti offline restano in coda.
 */
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { seal, unseal } from './secret.js'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
const FILE = path.join(DIR, 'lastfm.json')
const API = 'https://ws.audioscrobbler.com/2.0/'

interface Conf {
  key?: string
  secret?: string
  sk?: string
  user?: string
  queue: Scrobble[]
}
export interface Scrobble {
  artist: string
  track: string
  album?: string
  duration?: number
  /** secondi epoch dell'inizio ascolto */
  timestamp: number
}

let conf: Conf | null = null
function load(): Conf {
  if (conf) return conf
  try {
    const { value, migrate } = existsSync(FILE) ? unseal<Partial<Conf>>(readFileSync(FILE, 'utf8')) : { value: null, migrate: false }
    conf = { queue: [], ...value }
    if (migrate) save()
  } catch {
    conf = { queue: [] }
  }
  conf!.key ||= process.env.LASTFM_KEY
  conf!.secret ||= process.env.LASTFM_SECRET
  return conf!
}
function save() {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(FILE, seal(conf), { mode: 0o600 })
  chmodSync(FILE, 0o600)
}

function sign(params: Record<string, string>, secret: string) {
  const base = Object.keys(params)
    .filter((k) => k !== 'format' && k !== 'callback')
    .sort()
    .map((k) => k + params[k])
    .join('')
  return createHash('md5').update(base + secret, 'utf8').digest('hex')
}

async function call(method: string, params: Record<string, string>, signed = true) {
  const c = load()
  if (!c.key || !c.secret) throw new Error('chiave API Last.fm mancante')
  const p: Record<string, string> = { ...params, method, api_key: c.key }
  if (signed) p.api_sig = sign(p, c.secret)
  p.format = 'json'
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(p).toString(),
  })
  const data = (await res.json().catch(() => ({}))) as { error?: number; message?: string } & Record<string, any>
  if (data.error) throw Object.assign(new Error(data.message ?? 'errore Last.fm'), { code: data.error })
  return data
}

export function status() {
  const c = load()
  return { configured: !!(c.key && c.secret), user: c.sk ? c.user : undefined, queued: c.queue.length }
}

export async function login(username: string, password: string, key?: string, secret?: string) {
  const c = load()
  if (key && secret) {
    c.key = key.trim()
    c.secret = secret.trim()
  }
  const data = await call('auth.getMobileSession', { username, password })
  c.sk = data.session?.key
  c.user = data.session?.name ?? username
  save()
  flush().catch(() => {})
  return status()
}

export function logout() {
  const c = load()
  delete c.sk
  delete c.user
  c.queue = []
  save()
  return status()
}

export async function nowPlaying(s: Omit<Scrobble, 'timestamp'>) {
  const c = load()
  if (!c.sk) return
  await call('track.updateNowPlaying', {
    artist: s.artist,
    track: s.track,
    ...(s.album ? { album: s.album } : {}),
    ...(s.duration ? { duration: String(Math.round(s.duration)) } : {}),
    sk: c.sk,
  }).catch(() => {})
}

export async function scrobble(s: Scrobble) {
  const c = load()
  if (!c.sk) return
  c.queue.push(s)
  save()
  await flush()
}

/** Invia la coda (max 50 per richiesta, come da API). */
export async function flush() {
  const c = load()
  if (!c.sk) return
  while (c.queue.length) {
    const batch = c.queue.slice(0, 50)
    const p: Record<string, string> = { sk: c.sk }
    batch.forEach((s, i) => {
      p[`artist[${i}]`] = s.artist
      p[`track[${i}]`] = s.track
      p[`timestamp[${i}]`] = String(s.timestamp)
      if (s.album) p[`album[${i}]`] = s.album
      if (s.duration) p[`duration[${i}]`] = String(Math.round(s.duration))
    })
    try {
      await call('track.scrobble', p)
    } catch (err) {
      // sessione non valida: la si scarta; errori di rete: si riprova più tardi
      if ((err as { code?: number }).code === 9) logout()
      return
    }
    c.queue.splice(0, batch.length)
    save()
  }
}
