/**
 * Playlist con gli amici: chiunque abbia il codice aggiunge e toglie brani.
 * Ogni modifica è un'operazione cifrata pubblicata sul relay sotto un
 * argomento derivato dal codice (il relay non vede né brani né nomi).
 * Ogni app tiene la sua copia completa e unisce le operazioni degli altri:
 * per ogni brano vince l'operazione più recente (aggiunto / tolto).
 * Il relay conserva i messaggi per qualche ora, quindi chi apre la playlist
 * ripubblica ogni tanto l'intera copia (vedi app/src/services/sharedLists.ts).
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { MAX_MESSAGE, RELAYS, decrypt, derive, encrypt, publish, relayErrorText } from './relay.js'
import { newCode, normalizeCode } from './together.js'

/** operazione su una playlist condivisa (forma compatta, vedi app) */
export type SharedOp = Record<string, unknown> & { t: string; at: number }

const topicOf = (code: string) => `deep-list-${derive('list-topic', code).toString('hex').slice(0, 32)}`
const keyOf = (code: string) => derive('list-key', code)

const pack = (ops: SharedOp[]) => ({ z: deflateRawSync(Buffer.from(JSON.stringify(ops), 'utf8')).toString('base64') })
function unpack(m: unknown): SharedOp[] {
  try {
    const z = (m as { z?: string })?.z
    if (!z) return []
    const ops = JSON.parse(inflateRawSync(Buffer.from(z, 'base64')).toString('utf8'))
    return Array.isArray(ops) ? ops.filter((o) => o && typeof o.t === 'string' && typeof o.at === 'number') : []
  } catch {
    return []
  }
}

/** spezza le operazioni in messaggi che stanno nel limite del relay */
function chunks(ops: SharedOp[]): SharedOp[][] {
  const out: SharedOp[][] = []
  let cur: SharedOp[] = []
  const fits = (list: SharedOp[]) => encrypt(keyOf('x'), pack(list)).length <= MAX_MESSAGE - 100
  for (const op of ops) {
    if (fits([...cur, op])) cur.push(op)
    else {
      if (cur.length) out.push(cur)
      cur = fits([op]) ? [op] : []
    }
  }
  if (cur.length) out.push(cur)
  return out
}

export const newListCode = () => newCode()
export const listCode = (raw: string) => normalizeCode(raw)

export async function pushOps(rawCode: string, ops: SharedOp[]): Promise<{ ok: boolean; error?: string }> {
  const code = normalizeCode(rawCode)
  if (!code) return { ok: false, error: 'Codice non valido' }
  for (const c of chunks(ops.slice(0, 2000))) {
    const ok = await publish(topicOf(code), keyOf(code), pack(c))
    if (!ok) return { ok: false, error: relayErrorText() || 'Invio non riuscito' }
  }
  return { ok: true }
}

/** tutte le operazioni ancora sul relay per questo codice */
export async function pullOps(rawCode: string): Promise<{ ops: SharedOp[] } | { error: string }> {
  const code = normalizeCode(rawCode)
  if (!code) return { error: 'Codice non valido' }
  const topic = topicOf(code)
  const key = keyOf(code)
  const all: SharedOp[] = []
  // lo stesso messaggio può arrivare da più relay
  const seen = new Set<string>()
  let reached = false
  for (const relay of RELAYS) {
    try {
      const r = await fetch(`${relay}/${topic}/json?poll=1&since=all`, { headers: { 'User-Agent': 'Deep-Music' }, signal: AbortSignal.timeout(12_000) })
      if (!r.ok) continue
      reached = true
      for (const line of (await r.text()).split('\n')) {
        if (!line.trim()) continue
        try {
          const ev = JSON.parse(line) as { event?: string; message?: string }
          if (ev.event !== 'message' || !ev.message || seen.has(ev.message)) continue
          seen.add(ev.message)
          all.push(...unpack(decrypt(key, ev.message)))
        } catch {
          /* riga non valida */
        }
      }
    } catch {
      /* prova il relay successivo */
    }
  }
  if (!reached) return { error: 'Il servizio di collegamento non risponde: controlla la connessione' }
  return { ops: all }
}
