/**
 * Cosa ascoltano gli amici (solo per chi lo attiva).
 *
 * Ognuno ha un codice personale: chi lo conosce può leggere cosa stai
 * ascoltando. Sul relay c'è un argomento derivato dal codice e messaggi
 * cifrati con una chiave derivata dallo stesso codice: il relay non vede né
 * nomi né brani. Cambiando codice, chi aveva quello vecchio non vede più nulla.
 *
 * Messaggi sull'argomento di un codice:
 * - `now`: il proprietario dice cosa sta ascoltando (o che ha smesso);
 * - `hello`: un amico che ha aggiunto il codice lascia il suo, così
 *   l'amicizia diventa reciproca senza scambiarsi due codici.
 */
import { RELAYS, decrypt, derive, publish, relayErrorText } from './relay.js'
import { newCode, normalizeCode } from './together.js'

export interface FriendTrack {
  id: string
  title: string
  artist: string
  artwork?: string
}
type Msg =
  | { t: 'now'; name: string; track: FriendTrack | null; playing: boolean; at: number }
  | { t: 'hello'; code: string; name: string; at: number }

export interface FriendStatus {
  code: string
  name: string
  track: FriendTrack | null
  playing: boolean
  /** quando l'ha mandato (ms) */
  at: number
}

const topicOf = (code: string) => `deep-friend-${derive('friend-topic', code).toString('hex').slice(0, 32)}`
const keyOf = (code: string) => derive('friend-key', code)

export const newFriendCode = () => newCode()

const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n)
function cleanTrack(t: FriendTrack | null | undefined): FriendTrack | null {
  if (!t?.id) return null
  return { id: clip(t.id, 20), title: clip(t.title, 80), artist: clip(t.artist, 60), artwork: t.artwork && t.artwork.length < 400 ? t.artwork : undefined }
}

/** messaggi sull'argomento di un codice nelle ultime 24 ore (si tiene per poco: il relay ha limiti) */
const cache = new Map<string, { at: number; msgs: Msg[] }>()
async function read(code: string): Promise<Msg[]> {
  const hit = cache.get(code)
  if (hit && Date.now() - hit.at < 40_000) return hit.msgs
  const topic = topicOf(code)
  const key = keyOf(code)
  for (const relay of RELAYS) {
    try {
      const r = await fetch(`${relay}/${topic}/json?poll=1&since=24h`, { headers: { 'User-Agent': 'Deep-Music' }, signal: AbortSignal.timeout(10_000) })
      if (!r.ok) continue
      const out: Msg[] = []
      for (const line of (await r.text()).split('\n')) {
        if (!line.trim()) continue
        try {
          const ev = JSON.parse(line) as { event?: string; message?: string }
          if (ev.event !== 'message' || !ev.message) continue
          const m = decrypt<Msg>(key, ev.message)
          if (m && (m.t === 'now' || m.t === 'hello')) out.push(m)
        } catch {
          /* riga non valida */
        }
      }
      cache.set(code, { at: Date.now(), msgs: out })
      return out
    } catch {
      /* prova il relay successivo */
    }
  }
  return hit?.msgs ?? []
}

/** Cosa stai ascoltando (track null = hai smesso). */
export async function shareNow(rawCode: string, name: string, track: FriendTrack | null, playing: boolean): Promise<{ ok: boolean; error?: string }> {
  const code = normalizeCode(rawCode)
  if (!code) return { ok: false, error: 'Codice non valido' }
  const msg: Msg = { t: 'now', name: clip(name, 24) || 'Un amico', track: cleanTrack(track), playing: !!playing && !!track, at: Date.now() }
  const ok = await publish(topicOf(code), keyOf(code), msg)
  if (ok) cache.delete(code)
  return ok ? { ok } : { ok, error: relayErrorText() || 'Invio non riuscito' }
}

/**
 * Aggiungi un amico dal suo codice: si legge il suo nome (se ha già
 * condiviso qualcosa) e gli si lascia il proprio codice.
 */
export async function addFriend(rawCode: string, mine: string | null, myName: string): Promise<{ code: string; name: string } | { error: string }> {
  const code = normalizeCode(rawCode)
  if (!code) return { error: 'Codice non valido: sono 10 caratteri' }
  const own = mine ? normalizeCode(mine) : null
  if (own && own === code) return { error: 'Questo è il tuo codice: serve quello di un amico' }
  const last = [...(await read(code))].reverse().find((m) => m.t === 'now')
  if (own) {
    const ok = await publish(topicOf(code), keyOf(code), { t: 'hello', code: own, name: clip(myName, 24) || 'Un amico', at: Date.now() } satisfies Msg)
    if (ok) cache.delete(code)
    if (!ok && !last) return { error: relayErrorText() || 'Non riesco a raggiungere il servizio, riprova' }
  }
  return { code, name: last?.t === 'now' ? last.name : '' }
}

/**
 * Stato degli amici e richieste ricevute sul proprio codice.
 * Un amico che non ha mandato nulla nelle ultime 24 ore non compare.
 */
export async function friendsStatus(codes: string[], mine: string | null): Promise<{ friends: FriendStatus[]; hellos: { code: string; name: string }[] }> {
  const list = [...new Set(codes.map((c) => normalizeCode(c)).filter((c): c is string => !!c))].slice(0, 30)
  const friends: FriendStatus[] = []
  await Promise.all(
    list.map(async (code) => {
      const last = [...(await read(code))].reverse().find((m) => m.t === 'now')
      if (last?.t === 'now') friends.push({ code, name: last.name, track: last.track, playing: last.playing, at: last.at })
    }),
  )
  friends.sort((a, b) => Number(b.playing) - Number(a.playing) || b.at - a.at)
  const own = mine ? normalizeCode(mine) : null
  const hellos: { code: string; name: string }[] = []
  if (own) {
    for (const m of await read(own)) {
      if (m.t !== 'hello') continue
      const c = normalizeCode(m.code)
      if (c && c !== own && !hellos.some((h) => h.code === c)) hellos.push({ code: c, name: m.name })
    }
  }
  return { friends, hellos }
}
