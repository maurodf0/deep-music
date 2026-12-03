/**
 * Accesso con il telefono (come WhatsApp Web): il PC mostra un QR, il telefono
 * dove Deep ha già l'accesso a YouTube Music lo inquadra, chi lo usa tocca
 * «Consenti» e il PC riceve l'accesso (e, se attiva, la sincronizzazione).
 *
 * Il QR contiene un codice casuale (l'argomento sul relay) e la chiave
 * pubblica X25519 del PC: il telefono cifra per quella chiave, quindi solo il
 * PC che mostra il QR può leggere quello che riceve. Il messaggio, compresso e
 * cifrato, viaggia a pezzi perché il relay accetta messaggi piccoli.
 */
import { createCipheriv, createDecipheriv, createHash, createPublicKey, diffieHellman, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'

import type { Creds } from './accountlink.js'
import { derive, publish, subscribe, type Subscription } from './relay.js'
import { newCode, normalizeCode } from './together.js'

export const LINK_BASE = 'https://maurodf0.github.io/deep-music/'
const WAIT_MS = 10 * 60_000
const CHUNK = 2400

export interface LoginGift {
  cookie: string
  at: number
  sync?: Creds
  from: string
}

type Part = { k: 'part'; id: string; i: number; n: number; d: string }

const channel = (code: string) => ({
  topic: `deep-${derive('login-topic', code).toString('hex').slice(0, 32)}`,
  key: derive('login-key', code),
})
const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
const sharedKey = (priv: KeyObject, pubDer: Buffer) =>
  createHash('sha256').update(diffieHellman({ privateKey: priv, publicKey: createPublicKey({ key: pubDer, type: 'spki', format: 'der' }) })).digest()

function seal(key: Buffer, obj: unknown): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(gzipSync(JSON.stringify(obj))), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
function open<T>(key: Buffer, b64: string): T | null {
  try {
    const raw = Buffer.from(b64, 'base64')
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    d.setAuthTag(raw.subarray(12, 28))
    return JSON.parse(gunzipSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString('utf8')) as T
  } catch {
    return null
  }
}

/* ------------------------------------------------- il PC (mostra il QR) */

export interface LoginState {
  state: 'waiting' | 'done' | 'timeout'
  url: string
  expires: number
  from?: string
}

let waiting: (LoginState & { sub: Subscription; timer: NodeJS.Timeout }) | null = null

export function loginState(): LoginState | null {
  if (!waiting) return null
  const { sub: _s, timer: _t, ...s } = waiting
  return s
}

export function cancelLogin() {
  if (!waiting) return
  waiting.sub.close()
  clearTimeout(waiting.timer)
  waiting = null
}

/** Nuovo QR. `onGift` riceve l'accesso quando il telefono consente. */
export function startLogin(deviceName: string, onGift: (g: LoginGift) => void): LoginState {
  cancelLogin()
  const code = newCode()
  const pair = generateKeyPairSync('x25519')
  const pub = pair.publicKey.export({ type: 'spki', format: 'der' })
  const { topic, key } = channel(code)
  const url = `${LINK_BASE}?login=${code}&pk=${b64url(pub)}&n=${encodeURIComponent(deviceName.slice(0, 30))}`
  const parts = new Map<string, string[]>()
  const sub = subscribe<Part>(topic, key, String(Math.floor(Date.now() / 1000)), (m) => {
    if (m.k !== 'part' || !waiting || waiting.state !== 'waiting' || m.n > 20 || m.i >= m.n) return
    const list = parts.get(m.id) ?? new Array<string>(m.n).fill('')
    list[m.i] = m.d
    parts.set(m.id, list)
    if (list.some((x) => !x)) return
    // la chiave condivisa si ricava dalla chiave pubblica del telefono, in testa al messaggio
    const [phonePub, box] = list.join('').split('.')
    let g: LoginGift | null = null
    try {
      g = phonePub && box ? open<LoginGift>(sharedKey(pair.privateKey, fromB64url(phonePub)), box) : null
    } catch {
      g = null
    }
    if (!g?.cookie || !g.cookie.includes('SAPISID')) return
    waiting.state = 'done'
    waiting.from = String(g.from ?? '').slice(0, 40)
    waiting.sub.close()
    clearTimeout(waiting.timer)
    onGift(g)
  })
  const timer = setTimeout(() => {
    if (waiting?.state === 'waiting') {
      waiting.state = 'timeout'
      waiting.sub.close()
    }
  }, WAIT_MS)
  waiting = { state: 'waiting', url, expires: Date.now() + WAIT_MS, sub, timer }
  return loginState()!
}

/* ----------------------------------------- il telefono (inquadra il QR) */

/** Legge il link del QR: codice e chiave pubblica del PC. */
export function parseLoginLink(code: string, pk: string) {
  const c = normalizeCode(code)
  let pub: Buffer | null = null
  try {
    pub = fromB64url(pk)
    createPublicKey({ key: pub, type: 'spki', format: 'der' })
  } catch {
    pub = null
  }
  return c && pub ? { code: c, pub } : null
}

/** Consegna l'accesso al PC che mostra il QR. */
export async function giveLogin(code: string, pk: string, gift: LoginGift): Promise<boolean> {
  const p = parseLoginLink(code, pk)
  if (!p) return false
  const mine = generateKeyPairSync('x25519')
  const myPub = mine.publicKey.export({ type: 'spki', format: 'der' })
  let payload: string
  try {
    payload = `${b64url(myPub)}.${seal(sharedKey(mine.privateKey, p.pub), gift)}`
  } catch {
    return false // chiave del QR non valida
  }
  const { topic, key } = channel(p.code)
  const id = randomBytes(6).toString('hex')
  const n = Math.ceil(payload.length / CHUNK)
  for (let i = 0; i < n; i++) {
    const ok = await publish(topic, key, { k: 'part', id, i, n, d: payload.slice(i * CHUNK, (i + 1) * CHUNK) } satisfies Part)
    if (!ok) return false
  }
  return true
}
