/**
 * Deep sulla TV (Samsung Tizen). La TV non può far girare il motore: usa
 * quello del telefono sulla stessa rete Wi-Fi.
 *
 * Abbinamento: la TV mostra un codice di 8 caratteri e ascolta sul relay
 * l'argomento ricavato dal codice. Sul telefono si scrive il codice: il
 * motore crea una chiave lunga e casuale per quella TV e gliela manda,
 * cifrata con il codice, insieme al suo indirizzo sulla rete di casa.
 *
 * Da quel momento la TV parla direttamente con il telefono su
 * http://<ip>:<porta>/tv/<chiave>/…, solo in lettura (Home, ricerca, album,
 * playlist, artisti, testi, colori, libreria, audio). Le altre API
 * (account, preferenze, sincronizzazione…) restano chiuse alla rete.
 *
 * Se l'indirizzo del telefono cambia, a ogni avvio l'app lo ripubblica per
 * ogni TV abbinata (argomento e chiave ricavati dalla sua chiave).
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import path from 'node:path'

import { derive, publish } from './relay.js'
import { seal, unseal } from './secret.js'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
const FILE = path.join(DIR, '_tv.json')

export interface PairedTv {
  id: string
  name: string
  token: string
  pairedAt: number
  /** ultima richiesta ricevuta */
  seenAt?: number
}

let tvs: PairedTv[] = load()

function load(): PairedTv[] {
  try {
    if (!existsSync(FILE)) return []
    return unseal<PairedTv[]>(readFileSync(FILE, 'utf8')).value ?? []
  } catch {
    return []
  }
}
function save() {
  try {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(FILE, seal(tvs))
  } catch (err) {
    console.warn('[tv] salvataggio:', err instanceof Error ? err.message : err)
  }
}

/** alfabeto del codice: niente 0/O, 1/I/L che in TV si confondono */
export const TV_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/

/** argomento e chiave dell'abbinamento (la TV calcola gli stessi) */
export const pairTopic = (code: string) => `deep-tvpair-${createHash('sha256').update(`deep-tv-topic:${code}`).digest('hex').slice(0, 24)}`
export const homeTopic = (token: string) => `deep-tvhome-${createHash('sha256').update(`deep-tv-home:${token}`).digest('hex').slice(0, 24)}`

/** indirizzo del telefono sulla rete di casa: dall'app (Android) o dalle interfacce */
function lanAddress(given?: string): string | null {
  if (given && /^\d{1,3}(\.\d{1,3}){3}$/.test(given)) return given
  try {
    const all = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? []).map((i) => ({ name, ...i })))
    const ok = all.filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    const pick = ok.find((i) => /^(wlan|eth|en|wi-?fi|ap)/i.test(i.name)) ?? ok.find((i) => !/^(rmnet|ccmni|tun|utun|ppp|v4-)/i.test(i.name))
    return pick?.address ?? null
  } catch {
    return null // Android 11+: interfacce non leggibili dal motore
  }
}

const baseUrl = (ip: string, port: number) => `http://${ip}:${port}`

export function listTvs() {
  return { tvs: tvs.map(({ id, name, pairedAt, seenAt }) => ({ id, name, pairedAt, seenAt })) }
}

export async function pairTv(rawCode: string, ip: string | undefined, port: number): Promise<{ ok: boolean; error?: string; tv?: { id: string; name: string } }> {
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!TV_CODE_RE.test(code)) return { ok: false, error: 'Il codice ha 8 caratteri: lettere e numeri come li vedi sulla TV' }
  const addr = lanAddress(ip)
  if (!addr) return { ok: false, error: 'Collega il telefono al Wi-Fi di casa, lo stesso della TV' }
  const tv: PairedTv = {
    id: randomBytes(6).toString('hex'),
    name: `TV ${tvs.length + 1}`,
    token: randomBytes(24).toString('base64url'),
    pairedAt: Date.now(),
  }
  const sent = await publish(pairTopic(code), derive('tv', code), { url: baseUrl(addr, port), token: tv.token, home: homeTopic(tv.token) })
  if (!sent) return { ok: false, error: 'Non riesco a raggiungere la TV: controlla la connessione e riprova' }
  tvs = [...tvs, tv]
  save()
  return { ok: true, tv: { id: tv.id, name: tv.name } }
}

export function removeTv(id: string) {
  tvs = tvs.filter((t) => t.id !== id)
  save()
  return listTvs()
}

export function renameTv(id: string, name: string) {
  const n = name.trim().slice(0, 40)
  if (n) tvs = tvs.map((t) => (t.id === id ? { ...t, name: n } : t))
  save()
  return listTvs()
}

/** All'avvio dell'app: ripubblica l'indirizzo per le TV abbinate (cambia con il DHCP). */
let lastAnnounced = ''
export async function announceTvs(ip: string | undefined, port: number) {
  const addr = lanAddress(ip)
  if (!addr || !tvs.length) return { ok: !!tvs.length && !!addr, count: 0 }
  const url = baseUrl(addr, port)
  if (url === lastAnnounced) return { ok: true, count: 0 }
  let count = 0
  for (const t of tvs) if (await publish(homeTopic(t.token), derive('tv-home', t.token), { url })) count++
  if (count) lastAnnounced = url
  return { ok: count > 0, count }
}

/** La chiave nell'indirizzo è di una TV abbinata? (confronto a tempo costante) */
export function tvByToken(token: string): PairedTv | null {
  const given = Buffer.from(token)
  for (const t of tvs) {
    const mine = Buffer.from(t.token)
    if (mine.length === given.length && timingSafeEqual(mine, given)) {
      if (!t.seenAt || Date.now() - t.seenAt > 60_000) {
        t.seenAt = Date.now()
        save()
      }
      return t
    }
  }
  return null
}

/** API raggiungibili dalla TV (solo queste) */
const TV_GET = [
  /^\/api\/home$/,
  /^\/api\/explore$/,
  /^\/api\/mood\/[^/]+$/,
  /^\/api\/suggest$/,
  /^\/api\/search$/,
  /^\/api\/album\/[^/]+$/,
  /^\/api\/playlist\/[^/]+$/,
  /^\/api\/artist\/[^/]+$/,
  /^\/api\/radio\/[^/]+$/,
  /^\/api\/lyrics\/[^/]+$/,
  /^\/api\/palette$/,
  /^\/api\/art$/,
  /^\/api\/account\/me$/,
  /^\/api\/account\/library$/,
  /^\/api\/state\/library$/,
]

export function tvAllowed(method: string, apiPath: string): boolean {
  return (method === 'GET' || method === 'HEAD') && TV_GET.some((re) => re.test(apiPath))
}

export const TV_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range, Content-Type',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
}

/** richieste interne create dal passaggio /tv/… → /api/… (il guard le lascia passare) */
export const trustedRequests = new WeakSet<Request>()
