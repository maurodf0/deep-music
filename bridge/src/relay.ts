/**
 * Relay pubblico di messaggi (ntfy.sh o DEEP_RELAY) con contenuto cifrato
 * AES-256-GCM: lo usano «Ascolta insieme» e il passaggio di brano tra i tuoi
 * dispositivi. Il relay vede solo un argomento casuale e byte illeggibili.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/**
 * Relay in ordine di preferenza: si pubblica sul primo che accetta e si
 * ascoltano tutti. Il secondo è un'istanza ntfy indipendente, di riserva per
 * quando ntfy.sh rifiuta (limite giornaliero di messaggi per connessione).
 */
export const RELAYS = (process.env.DEEP_RELAY ?? 'https://ntfy.sh,https://ntfy.envs.net').split(',').map((r) => r.trim().replace(/\/$/, '')).filter(Boolean)
export const RELAY = RELAYS[0]

/** perché l'ultimo invio non è partito (per i messaggi all'utente) */
export let lastRelayError: '' | 'limit' | 'network' | 'size' = ''
export function relayErrorText(): string {
  if (lastRelayError === 'limit') return 'Il servizio di collegamento ha raggiunto il limite per oggi: riprova più tardi o usa un\'altra rete (es. dati mobili)'
  if (lastRelayError === 'network') return 'Il servizio di collegamento non risponde: controlla la connessione e riprova'
  return ''
}
/** il relay accetta messaggi fino a 4 KB (oltre diventano allegati) */
export const MAX_MESSAGE = 4000

export const derive = (label: string, secret: string) => createHash('sha256').update(`deep-together:${label}:${secret}`).digest()

export function encrypt(key: Buffer, obj: unknown): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}

export function decrypt<T>(key: Buffer, b64: string): T | null {
  try {
    const raw = Buffer.from(b64, 'base64')
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    d.setAuthTag(raw.subarray(12, 28))
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')) as T
  } catch {
    return null // non è nostro o è alterato
  }
}

/** Pubblica un messaggio cifrato (primo relay che accetta). @returns false se troppo grande o non riuscito */
export async function publish(topic: string, key: Buffer, obj: unknown): Promise<boolean> {
  const body = encrypt(key, obj)
  if (body.length > MAX_MESSAGE) {
    lastRelayError = 'size'
    return false
  }
  let limited = false
  for (const relay of RELAYS) {
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(`${relay}/${topic}`, { method: 'POST', body, headers: { 'User-Agent': 'Deep-Music' }, signal: AbortSignal.timeout(10_000) })
        if (r.ok) {
          lastRelayError = ''
          return true
        }
        if (r.status === 429) {
          limited = true
          break // limite raggiunto: si passa al relay successivo
        }
      } catch {
        /* riprova */
      }
      await new Promise((res) => setTimeout(res, 700 * (i + 1)))
    }
  }
  lastRelayError = limited ? 'limit' : 'network'
  return false
}

export interface Subscription {
  readonly connected: boolean
  close(): void
}

/**
 * Ascolta l'argomento (flusso JSON una riga per messaggio) riconnettendosi da
 * solo. `since`: '3m', 'all', un id di messaggio o un orario unix.
 * `onMessage` riceve il messaggio decifrato e l'ora (ms) in cui il relay l'ha ricevuto.
 */
export function subscribe<T>(topic: string, key: Buffer, since: string, onMessage: (m: T, sentAt: number) => void): Subscription {
  const subs = RELAYS.map((r) => subscribeOne<T>(r, topic, key, since, onMessage))
  return {
    get connected() {
      return subs.some((x) => x.connected)
    },
    close: () => subs.forEach((x) => x.close()),
  }
}

function subscribeOne<T>(relay: string, topic: string, key: Buffer, since: string, onMessage: (m: T, sentAt: number) => void): Subscription {
  const ctrl = new AbortController()
  const state = { connected: false }
  void (async () => {
    let wait = 1000
    while (!ctrl.signal.aborted) {
      try {
        const res = await fetch(`${relay}/${topic}/json?since=${since}`, { signal: ctrl.signal, headers: { 'User-Agent': 'Deep-Music' } })
        if (!res.ok || !res.body) throw new Error(`relay ${res.status}`)
        state.connected = true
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
              const m = decrypt<T>(key, ev.message)
              // messaggi recuperati dalla cache del relay: conta l'ora in cui erano stati mandati
              const at = ev.time ? ev.time * 1000 : Date.now()
              if (m) onMessage(m, Date.now() - at > 5000 ? at : Date.now())
            } catch {
              /* riga non valida */
            }
          }
        }
      } catch {
        /* rete caduta: si riprova */
      }
      state.connected = false
      if (ctrl.signal.aborted) break
      await new Promise((res) => setTimeout(res, wait))
      wait = Math.min(wait * 2, 15_000)
    }
  })()
  return {
    get connected() {
      return state.connected
    },
    close: () => ctrl.abort(),
  }
}
