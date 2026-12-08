/**
 * Abbinamento con il telefono attraverso il relay pubblico (ntfy), con il
 * contenuto cifrato: la TV mostra un codice, il telefono le manda indirizzo
 * e chiave cifrati con quel codice. Stessi calcoli di bridge/src/tv.ts e
 * bridge/src/relay.ts (sha256 e AES-256-GCM).
 */
import type { Conn } from './api'

// ?relay=… solo per le prove in locale
const RELAYS = new URLSearchParams(location.search).get('relay')?.split(',') ?? ['https://ntfy.sh', 'https://ntfy.envs.net']
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function newCode(): string {
  const n = new Uint8Array(8)
  crypto.getRandomValues(n)
  return Array.from(n, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

const enc = new TextEncoder()
async function sha256(s: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')

/** chiave come derive(label, secret) del motore */
const derive = (label: string, secret: string) => sha256(`deep-together:${label}:${secret}`)

async function decrypt<T>(key: Uint8Array<ArrayBuffer>, b64: string): Promise<T | null> {
  try {
    const raw = Uint8Array.from(atob(b64.trim()), (c) => c.charCodeAt(0))
    const iv = raw.slice(0, 12)
    const tag = raw.slice(12, 28)
    const body = raw.slice(28)
    // WebCrypto vuole il tag in coda al testo cifrato
    const data = new Uint8Array(body.length + tag.length)
    data.set(body)
    data.set(tag, body.length)
    const k = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt'])
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, k, data)
    return JSON.parse(new TextDecoder().decode(plain)) as T
  } catch {
    return null
  }
}

/** ultimo messaggio leggibile sull'argomento (tutti i relay), o null */
async function latest<T>(topic: string, key: Uint8Array<ArrayBuffer>, since: string): Promise<T | null> {
  let best: { at: number; v: T } | null = null
  await Promise.all(
    RELAYS.map(async (relay) => {
      try {
        const r = await fetch(`${relay}/${topic}/json?poll=1&since=${since}`)
        if (!r.ok) return
        for (const line of (await r.text()).split('\n')) {
          if (!line.trim()) continue
          const m = JSON.parse(line) as { event?: string; time?: number; message?: string }
          if (m.event !== 'message' || !m.message) continue
          const v = await decrypt<T>(key, m.message)
          if (v && (!best || (m.time ?? 0) >= best.at)) best = { at: m.time ?? 0, v }
        }
      } catch {
        /* relay non raggiungibile: si prova l'altro */
      }
    }),
  )
  return (best as { at: number; v: T } | null)?.v ?? null
}

/** Attende il telefono finché non si chiama stop(). */
export function waitForPhone(code: string, onConn: (c: Conn) => void): () => void {
  let stopped = false
  let timer = 0
  const since = Math.floor(Date.now() / 1000) - 5
  const tick = async () => {
    if (stopped) return
    const topic = `deep-tvpair-${hex(await sha256(`deep-tv-topic:${code}`)).slice(0, 24)}`
    const msg = await latest<Conn>(topic, await derive('tv', code), String(since))
    if (stopped) return
    if (msg?.url && msg.token) {
      stopped = true
      onConn({ url: msg.url, token: msg.token, home: msg.home })
      return
    }
    timer = window.setTimeout(tick, 2500)
  }
  void tick()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}

/** Indirizzo nuovo del telefono (ripubblicato a ogni avvio dell'app), se c'è. */
export async function phoneMoved(c: Conn): Promise<string | null> {
  if (!c.home) return null
  const msg = await latest<{ url: string }>(c.home, await derive('tv-home', c.token), 'all')
  return msg?.url && msg.url !== c.url ? msg.url : null
}

export const canPair = () => !!(window.crypto && crypto.subtle)
