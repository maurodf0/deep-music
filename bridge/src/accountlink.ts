/**
 * Collegamento dei dispositivi con lo stesso account Google, senza codice.
 *
 * Nell'account non si salva nulla. Il nuovo dispositivo (con l'accesso a
 * YouTube Music fatto) manda una richiesta su un canale del relay ricavato
 * dall'account; i dispositivi già sincronizzati con lo stesso account la
 * mostrano («Telefono Android vuole collegarsi · 4821 · Consenti?»). Solo se
 * qualcuno tocca Consenti, le credenziali partono cifrate con una chiave
 * concordata (X25519) che esiste solo sui due dispositivi: chi conosce
 * l'account può chiedere, ma non leggere né entrare senza il consenso.
 */
import { createHash, createPublicKey, diffieHellman, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto'

import { decrypt, derive, encrypt, publish, relayErrorText, subscribe, type Subscription } from './relay.js'

export interface Creds {
  token: string
  gistId: string
  key: string
  account: boolean
}

type Msg =
  | { k: 'ask'; rid: string; name: string; platform: string; pub: string }
  | { k: 'give'; rid: string; pub: string; box: string }
  | { k: 'deny'; rid: string }

export interface JoinRequest {
  rid: string
  name: string
  platform: string
  /** codice di verifica: uguale sui due schermi */
  code: string
  at: number
}

export interface JoinState {
  state: 'waiting' | 'denied' | 'timeout' | 'error'
  code: string
  error?: string
}

const ASK_EVERY_MS = 4000
const WAIT_MS = 3 * 60_000

const channel = (accountId: string) => ({
  topic: `deep-${derive('account-topic', accountId).toString('hex').slice(0, 32)}`,
  key: derive('account-key', accountId),
})
const keyPair = () => generateKeyPairSync('x25519')
const pubB64 = (k: KeyObject) => k.export({ type: 'spki', format: 'der' }).toString('base64')
const pubFrom = (b64: string) => createPublicKey({ key: Buffer.from(b64, 'base64'), type: 'spki', format: 'der' })
const sharedKey = (priv: KeyObject, pub: string) => createHash('sha256').update(diffieHellman({ privateKey: priv, publicKey: pubFrom(pub) })).digest()
/** 4 cifre dalla chiave pubblica di chi chiede: le due persone le confrontano */
const verifyCode = (pub: string) => String(createHash('sha256').update(pub).digest().readUInt32BE(0) % 10000).padStart(4, '0')

/* ------------------------------------- dispositivo già sincronizzato */

let watch: { id: string; sub: Subscription } | null = null
const requests = new Map<string, JoinRequest & { pub: string }>()

/** Ascolta le richieste dei nuovi dispositivi dello stesso account. */
export function watchAccount(accountId: string | null) {
  if (watch?.id === accountId) return
  watch?.sub.close()
  watch = null
  requests.clear()
  if (!accountId) return
  const { topic, key } = channel(accountId)
  const sub = subscribe<Msg>(topic, key, String(Math.floor(Date.now() / 1000) - 60), (m, at) => {
    if (m.k !== 'ask' || Date.now() - at > WAIT_MS) return
    try {
      pubFrom(m.pub)
    } catch {
      return
    }
    requests.set(m.rid, { rid: m.rid, name: String(m.name).slice(0, 40), platform: String(m.platform).slice(0, 16), code: verifyCode(m.pub), at, pub: m.pub })
  })
  watch = { id: accountId, sub }
}

export function pendingRequests(): JoinRequest[] {
  const now = Date.now()
  for (const [rid, r] of requests) if (now - r.at > WAIT_MS) requests.delete(rid)
  return [...requests.values()].map(({ pub: _p, ...r }) => r)
}

/** Consenti o rifiuta una richiesta. */
export async function answerRequest(accountId: string, rid: string, allow: boolean, creds: Creds | null) {
  const r = requests.get(rid)
  if (!r) return { ok: false, error: 'Richiesta scaduta' }
  requests.delete(rid)
  const { topic, key } = channel(accountId)
  if (!allow || !creds) {
    await publish(topic, key, { k: 'deny', rid } satisfies Msg)
    return { ok: true }
  }
  const mine = keyPair()
  const box = encrypt(sharedKey(mine.privateKey, r.pub), creds)
  const sent = await publish(topic, key, { k: 'give', rid, pub: pubB64(mine.publicKey), box } satisfies Msg)
  return sent ? { ok: true } : { ok: false, error: 'Invio non riuscito, riprova' }
}

/* ---------------------------------------------- nuovo dispositivo */

let joining: (JoinState & { stop: () => void }) | null = null

export function joinState(): JoinState | null {
  if (!joining) return null
  const { stop: _s, ...s } = joining
  return s
}

export function cancelJoin() {
  joining?.stop()
  joining = null
}

/**
 * Chiede le credenziali agli altri dispositivi dell'account. `onCreds` riceve
 * le credenziali quando uno di loro consente.
 */
export function startJoin(accountId: string, name: string, platform: string, onCreds: (c: Creds) => void): JoinState {
  cancelJoin()
  const { topic, key } = channel(accountId)
  const rid = randomBytes(8).toString('hex')
  const mine = keyPair()
  const pub = pubB64(mine.publicKey)
  const state: JoinState & { stop: () => void } = { state: 'waiting', code: verifyCode(pub), stop: () => {} }
  const sub = subscribe<Msg>(topic, key, String(Math.floor(Date.now() / 1000)), (m) => {
    if (!('rid' in m) || m.rid !== rid || state.state !== 'waiting') return
    if (m.k === 'deny') {
      state.state = 'denied'
      stop()
    } else if (m.k === 'give') {
      let creds: Creds | null = null
      try {
        creds = decrypt<Creds>(sharedKey(mine.privateKey, m.pub), m.box)
      } catch {
        creds = null
      }
      if (!creds?.token || !creds.gistId || !creds.key) {
        state.state = 'error'
        state.error = 'Risposta non valida'
      } else {
        joining = null
        onCreds(creds)
      }
      stop()
    }
  })
  const ask = () => void publish(topic, key, { k: 'ask', rid, name, platform, pub } satisfies Msg)
  const again = setInterval(ask, ASK_EVERY_MS)
  setTimeout(ask, 800)
  const timeout = setTimeout(() => {
    if (state.state === 'waiting') {
      state.state = 'timeout'
      state.error = relayErrorText() || undefined
    }
    stop()
  }, WAIT_MS)
  function stop() {
    clearInterval(again)
    clearTimeout(timeout)
    sub.close()
  }
  state.stop = stop
  joining = state
  return joinState()!
}
