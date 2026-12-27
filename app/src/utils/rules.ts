/**
 * Playlist con regole: un elenco che si ricalcola da solo dai tuoi brani e
 * dai tuoi ascolti. Funzioni pure, senza store (provate in app/test).
 */
import type { Track } from '../../../shared/music'
import { fold } from './fold'

export type RuleFrom = 'all' | 'liked' | 'playlists' | 'listened'
/** r = ascoltati negli ultimi N giorni · q = non ascoltati da N giorni (o mai) */
export type RuleWhen = 'any' | 'r7' | 'r30' | 'r90' | 'q30' | 'q90' | 'q180'
export type RuleLength = 'any' | 'short' | 'long'
export type RuleSort = 'most' | 'oldest' | 'recent' | 'random'

export interface PlaylistRule {
  from: RuleFrom
  when: RuleWhen
  /** ascolti minimi (0 = anche mai ascoltati) */
  minPlays: number
  length: RuleLength
  /** parte del nome dell'artista ('' = tutti) */
  artist: string
  /** genere dell'artista ('' = tutti) */
  genre: string
  sort: RuleSort
  limit: number
}

export const DEFAULT_RULE: PlaylistRule = { from: 'liked', when: 'q90', minPlays: 0, length: 'any', artist: '', genre: '', sort: 'random', limit: 50 }

/** ascolti di un brano, riassunti */
export interface PlayStat {
  n: number
  last: number
  track: Track
}

export interface RuleData {
  liked: Track[]
  playlists: Track[]
  plays: Map<string, PlayStat>
  genres: Record<string, string | null>
  hidden?: (t: Track) => boolean
}

const DAY = 86_400_000

/** numero stabile da un testo: ordina «a caso» allo stesso modo per tutto il giorno */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}

export function applyRule(rule: PlaylistRule, data: RuleData, now = Date.now()): Track[] {
  const heard = () => [...data.plays.values()].map((p) => p.track)
  const pool =
    rule.from === 'liked' ? data.liked : rule.from === 'playlists' ? data.playlists : rule.from === 'listened' ? heard() : [...data.liked, ...data.playlists, ...heard()]
  const days = Number(rule.when.slice(1)) * DAY
  const artist = fold(rule.artist.trim())
  const genre = fold(rule.genre)
  const seen = new Set<string>()
  const out: Track[] = []
  for (const t of pool) {
    if (seen.has(t.id) || t.podcast) continue
    seen.add(t.id)
    const p = data.plays.get(t.id)
    if ((p?.n ?? 0) < rule.minPlays) continue
    if (rule.when[0] === 'r' && !(p && p.last >= now - days)) continue
    if (rule.when[0] === 'q' && p && p.last >= now - days) continue
    if (rule.length !== 'any' && !t.duration) continue
    if (rule.length === 'short' && t.duration! > 180) continue
    if (rule.length === 'long' && t.duration! < 300) continue
    if (artist && !t.artists.some((a) => fold(a.name).includes(artist))) continue
    if (genre && !t.artists.some((a) => fold(data.genres[a.name] ?? '') === genre)) continue
    if (data.hidden?.(t)) continue
    out.push(t)
  }
  const n = (t: Track) => data.plays.get(t.id)?.n ?? 0
  const last = (t: Track) => data.plays.get(t.id)?.last ?? 0
  if (rule.sort === 'most') out.sort((a, b) => n(b) - n(a) || last(b) - last(a))
  else if (rule.sort === 'recent') out.sort((a, b) => last(b) - last(a))
  else if (rule.sort === 'oldest') out.sort((a, b) => last(a) - last(b))
  else {
    const day = new Date(now)
    const seed = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`
    const key = new Map(out.map((t) => [t.id, hash(seed + t.id)]))
    out.sort((a, b) => key.get(a.id)! - key.get(b.id)!)
  }
  return out.slice(0, rule.limit)
}

const FROM_TEXT: Record<RuleFrom, string> = { all: 'Tutti i tuoi brani', liked: 'Brani che ti piacciono', playlists: 'Brani delle tue playlist', listened: 'Brani che hai ascoltato' }
const WHEN_TEXT: Record<RuleWhen, string> = {
  any: '',
  r7: 'ascoltati negli ultimi 7 giorni',
  r30: 'ascoltati nell\'ultimo mese',
  r90: 'ascoltati negli ultimi 3 mesi',
  q30: 'che non ascolti da un mese',
  q90: 'che non ascolti da 3 mesi',
  q180: 'che non ascolti da 6 mesi',
}
const SORT_TEXT: Record<RuleSort, string> = { most: 'i più ascoltati prima', oldest: 'prima quelli lasciati da più tempo', recent: 'gli ultimi ascoltati prima', random: 'ordine nuovo ogni giorno' }

/** la regola a parole: «Brani che ti piacciono, che non ascolti da 3 mesi · ordine nuovo ogni giorno» */
export function ruleText(r: PlaylistRule): string {
  const parts = [FROM_TEXT[r.from], WHEN_TEXT[r.when]]
  if (r.artist.trim()) parts.push(`di ${r.artist.trim()}`)
  if (r.genre) parts.push(`genere ${r.genre}`)
  if (r.minPlays) parts.push(`almeno ${r.minPlays} ascolti`)
  if (r.length !== 'any') parts.push(r.length === 'short' ? 'fino a 3 minuti' : 'oltre 5 minuti')
  return `${parts.filter(Boolean).join(', ')} · ${SORT_TEXT[r.sort]}`
}
