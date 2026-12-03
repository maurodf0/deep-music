/**
 * Mix in comune con un amico. Ognuno manda i propri brani più ascoltati,
 * cifrati, sul relay sotto un codice casuale; l'app di ciascuno unisce i due
 * elenchi in una playlist. Il relay conserva i messaggi per qualche ora: chi
 * crea il codice può chiudere l'app e trovare la risposta più tardi.
 */
import { MAX_MESSAGE, RELAYS, decrypt, derive, encrypt, publish, relayErrorText } from './relay.js'
import { newCode, normalizeCode } from './together.js'

/** [id, titolo, artista] */
export type TasteTrack = [string, string, string]
export interface Taste {
  role: 'host' | 'guest'
  name: string
  tracks: TasteTrack[]
  artists: string[]
}

const topicOf = (code: string) => `deep-blend-${derive('blend-topic', code).toString('hex').slice(0, 32)}`
const keyOf = (code: string) => derive('blend-key', code)

/** riduce l'elenco finché il messaggio cifrato sta nel limite del relay */
function fit(t: Taste): Taste {
  const out: Taste = { ...t, tracks: t.tracks.slice(0, 40).map(([id, title, artist]) => [id, title.slice(0, 60), artist.slice(0, 40)]), artists: t.artists.slice(0, 15).map((a) => a.slice(0, 40)) }
  while (encrypt(keyOf('x'), out).length > MAX_MESSAGE - 200 && out.tracks.length > 5) out.tracks = out.tracks.slice(0, out.tracks.length - 3)
  return out
}

/** legge i messaggi già sul relay per questo codice */
async function poll(code: string): Promise<Taste[]> {
  const topic = topicOf(code)
  const key = keyOf(code)
  for (const relay of RELAYS) {
    try {
      const r = await fetch(`${relay}/${topic}/json?poll=1&since=all`, { headers: { 'User-Agent': 'Deep-Music' }, signal: AbortSignal.timeout(10_000) })
      if (!r.ok) continue
      const out: Taste[] = []
      for (const line of (await r.text()).split('\n')) {
        if (!line.trim()) continue
        try {
          const ev = JSON.parse(line) as { event?: string; message?: string }
          if (ev.event !== 'message' || !ev.message) continue
          const m = decrypt<Taste>(key, ev.message)
          if (m && Array.isArray(m.tracks)) out.push(m)
        } catch {
          /* riga non valida */
        }
      }
      if (out.length) return out
    } catch {
      /* prova il relay successivo */
    }
  }
  return []
}

/** crea il codice e pubblica i propri gusti */
export async function startBlend(t: Omit<Taste, 'role'>): Promise<{ code: string } | { error: string }> {
  const code = newCode()
  const ok = await publish(topicOf(code), keyOf(code), fit({ ...t, role: 'host' }))
  return ok ? { code } : { error: relayErrorText() || 'Non riesco a creare il codice, riprova' }
}

/** chi ha il codice: legge i gusti dell'altro e manda i propri */
export async function joinBlend(raw: string, t: Omit<Taste, 'role'>): Promise<{ partner: Taste } | { error: string }> {
  const code = normalizeCode(raw)
  if (!code) return { error: 'Codice non valido: sono 10 caratteri' }
  const host = (await poll(code)).find((m) => m.role === 'host')
  if (!host) return { error: 'Codice scaduto o non trovato: chiedi un codice nuovo' }
  const ok = await publish(topicOf(code), keyOf(code), fit({ ...t, role: 'guest' }))
  if (!ok) return { error: relayErrorText() || 'Invio non riuscito, riprova' }
  return { partner: host }
}

/** chi ha creato il codice: c'è la risposta dell'amico? */
export async function blendStatus(raw: string): Promise<{ partner: Taste | null } | { error: string }> {
  const code = normalizeCode(raw)
  if (!code) return { error: 'Codice non valido' }
  return { partner: (await poll(code)).find((m) => m.role === 'guest') ?? null }
}
