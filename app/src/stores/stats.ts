import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue-lynx'

import type { ArtistRef, Track } from '../../../shared/music'
import { api } from '../api/client'
import { loadState, restoreState, saveState } from '../services/storage'
import { dayKey, dayLabel } from '../utils/format'

/** Un ascolto. La cronologia può contenere migliaia di eventi. */
export interface PlayEvent {
  id: string
  title: string
  artists: ArtistRef[]
  album?: string
  albumId?: string
  artwork?: string
  /** inizio ascolto (ms epoch) */
  at: number
  /** millisecondi effettivamente ascoltati */
  ms: number
  duration?: number
}

export interface SmartPlaylist {
  id: string
  title: string
  description: string
  color: string
  tracks: Track[]
}

export type StatsRange = '7d' | '30d' | 'year' | 'all'

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night'
/** mattino 5–12, pomeriggio 12–18, sera 18–23, notte 23–5 */
export function dayPartOf(hour: number): DayPart {
  return hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : hour >= 18 && hour < 23 ? 'evening' : 'night'
}

const MAX_EVENTS = 20000
/** Come Spotify: un ascolto "conta" dopo 30 secondi (o metà brano se più corto). */
const MIN_PLAY_MS = 30_000
const DAY = 86_400_000
const WEEKDAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']

function rangeBounds(r: StatsRange, now = Date.now()): { from: number; prevFrom?: number } {
  if (r === '7d') return { from: now - 7 * DAY, prevFrom: now - 14 * DAY }
  if (r === '30d') return { from: now - 30 * DAY, prevFrom: now - 60 * DAY }
  if (r === 'year') {
    const y = new Date(now).getFullYear()
    return { from: new Date(y, 0, 1).getTime(), prevFrom: new Date(y - 1, 0, 1).getTime() }
  }
  return { from: 0 }
}

export interface RankedTrack {
  track: Track
  plays: number
  minutes: number
}
export interface RankedArtist {
  artist: ArtistRef
  artwork?: string
  plays: number
  minutes: number
  /** titolo di un brano ascoltato: aiuta a distinguere gli omonimi per il genere */
  hint: string
}
export interface RankedAlbum {
  name: string
  id?: string
  artist: string
  artwork?: string
  plays: number
  minutes: number
}

/** Traguardo: qualcosa da raggiungere ascoltando (progress da 0 a 1). */
export interface Badge {
  key: string
  title: string
  desc: string
  icon: 'clock' | 'flame' | 'user' | 'note' | 'heart' | 'sparkle' | 'disc' | 'stats'
  progress: number
  /** a che punto sei, già formattato ("7 / 10 ore") */
  label: string
}

/** Riepilogo degli ultimi 7 giorni, per la scheda «La tua settimana». */
export interface WeekRecap {
  minutes: number
  plays: number
  delta: number | null
  topArtist?: ArtistRef
  topArtistArt?: string
  topTrack?: Track
  covers: string[]
  bestDay?: string
  newArtists: number
}

const artistKey = (a: ArtistRef) => a.id ?? a.name.toLowerCase()

export const useStatsStore = defineStore('stats', () => {
  // shallowRef: la lista viene sostituita, mai mutata in profondità.
  const plays = shallowRef<PlayEvent[]>([])
  /** genere per nome artista (null = sconosciuto) */
  const genres = ref<Record<string, string | null>>({})
  const loaded = ref(false)

  /** cronologia dell'account arrivata prima degli ascolti salvati: si importa dopo */
  let pendingImport: { title: string; tracks: Track[] }[] | null = null

  /** @returns false se gli ascolti salvati per ora non si leggono (si riprova da soli) */
  async function load(): Promise<boolean> {
    const done = await Promise.all([
      restoreState<PlayEvent[]>('history', (saved, late) => {
        const meanwhile = late ? plays.value : []
        if (Array.isArray(saved)) plays.value = [...saved, ...meanwhile].sort((a, b) => a.at - b.at).slice(-MAX_EVENTS)
        loaded.value = true
        if (meanwhile.length) saveState('history', plays.value, 500)
        if (pendingImport) {
          const sections = pendingImport
          pendingImport = null
          importRemote(sections)
        }
        void checkBadges()
      }),
      restoreState<Record<string, string | null>>('genres', (g, late) => {
        if (g) genres.value = late ? { ...g, ...genres.value } : g
      }),
    ])
    return done.every(Boolean)
  }

  function record(track: Track, listenedMs: number, startedAt: number) {
    // gli episodi dei podcast non entrano nelle statistiche musicali (artisti, generi, riepilogo)
    if (track.podcast) return
    const threshold = Math.min(MIN_PLAY_MS, ((track.duration ?? 60) * 1000) / 2)
    if (listenedMs < threshold) return
    const ev: PlayEvent = {
      id: track.id,
      title: track.title,
      artists: track.artists,
      album: track.album?.name,
      albumId: track.album?.id,
      artwork: track.artwork,
      at: startedAt,
      ms: Math.round(listenedMs),
      duration: track.duration,
    }
    const next = [...plays.value, ev]
    plays.value = next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next
    saveState('history', plays.value, 2000)
    void checkBadges()
  }

  /**
   * Importa la cronologia dell'account YouTube Music. Le sezioni del sito
   * ("Oggi", "Ieri", "Questa settimana", mesi…) danno una data stimata; un
   * brano già presente (ascoltato qui o importato) in quel periodo non viene
   * duplicato.
   */
  function importRemote(sections: { title: string; tracks: Track[] }[]): number {
    if (!loaded.value) {
      // senza gli ascolti salvati non si riconoscono i doppioni
      pendingImport = sections
      return 0
    }
    const now = Date.now()
    const DAY = 86400000
    const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
    const windowOf = (title: string): [number, number] | null => {
      const t = title.toLowerCase()
      if (/oggi|today/.test(t)) return [now - DAY / 2, now - DAY / 2]
      if (/ieri|yesterday/.test(t)) return [now - DAY, now - DAY]
      if (/questa settimana|this week/.test(t)) return [now - 6 * DAY, now - 2 * DAY]
      if (/settimana scorsa|last week/.test(t)) return [now - 13 * DAY, now - 7 * DAY]
      const m = MONTHS.findIndex((name) => t.includes(name))
      if (m >= 0) {
        const y = Number(t.match(/\d{4}/)?.[0]) || new Date(now).getFullYear() - (m > new Date(now).getMonth() ? 1 : 0)
        const start = new Date(y, m, 1).getTime()
        return [start, Math.min(new Date(y, m + 1, 0).getTime(), now - 14 * DAY)]
      }
      return null
    }
    const added: PlayEvent[] = []
    for (const sec of sections) {
      const w = windowOf(sec.title)
      if (!w) continue
      sec.tracks.forEach((track, i) => {
        // distribuisce i brani nel periodo, dal più recente al più vecchio
        const at = Math.round(w[1] - ((w[1] - w[0]) * i) / Math.max(1, sec.tracks.length))
        const dup = [...plays.value, ...added].some((p) => p.id === track.id && Math.abs(p.at - at) < Math.max(DAY * 1.5, w[1] - w[0]))
        if (dup) return
        added.push({
          id: track.id,
          title: track.title,
          artists: track.artists,
          album: track.album?.name,
          albumId: track.album?.id,
          artwork: track.artwork,
          at,
          ms: Math.round((track.duration ?? 180) * 1000 * 0.9),
          duration: track.duration,
        })
      })
    }
    if (added.length) {
      plays.value = [...plays.value, ...added].sort((a, b) => a.at - b.at).slice(-MAX_EVENTS)
      saveState('history', plays.value, 500)
    }
    return added.length
  }

  const inWindow = (from: number, to = Infinity) => plays.value.filter((p) => p.at >= from && p.at < to)
  const inRange = (r: StatsRange) => inWindow(rangeBounds(r).from)
  const minutesOf = (list: PlayEvent[]) => list.reduce((s, p) => s + p.ms, 0) / 60000

  /* ------------------------------------------------------------- riepilogo */
  function summary(r: StatsRange) {
    const { from, prevFrom } = rangeBounds(r)
    const list = inWindow(from)
    const minutes = minutesOf(list)
    const prevMinutes = prevFrom != null ? minutesOf(inWindow(prevFrom, from)) : null
    const days = new Set(list.map((p) => dayKey(p.at)))
    const spanDays = r === 'all'
      ? Math.max(1, Math.ceil((Date.now() - (plays.value[0]?.at ?? Date.now())) / DAY))
      : Math.max(1, Math.ceil((Date.now() - from) / DAY))
    return {
      minutes,
      hours: minutes / 60,
      plays: list.length,
      tracks: new Set(list.map((p) => p.id)).size,
      artists: new Set(list.flatMap((p) => p.artists.map(artistKey))).size,
      activeDays: days.size,
      spanDays,
      avgPerActiveDay: days.size ? minutes / days.size : 0,
      /** variazione % rispetto al periodo precedente di pari durata (null se non calcolabile) */
      delta: prevMinutes ? ((minutes - prevMinutes) / prevMinutes) * 100 : null,
    }
  }

  const toTrack = (p: PlayEvent): Track => ({
    id: p.id,
    title: p.title,
    artists: p.artists,
    album: p.album ? { id: p.albumId, name: p.album } : undefined,
    artwork: p.artwork,
    duration: p.duration,
  })

  /* --------------------------------------------------------------- classifiche */
  function topTracks(r: StatsRange, n = 10): RankedTrack[] {
    const map = new Map<string, RankedTrack>()
    for (const p of inRange(r)) {
      const e = map.get(p.id) ?? { track: toTrack(p), plays: 0, minutes: 0 }
      e.plays++
      e.minutes += p.ms / 60000
      map.set(p.id, e)
    }
    return [...map.values()].sort((a, b) => b.plays - a.plays || b.minutes - a.minutes).slice(0, n)
  }

  function topArtists(r: StatsRange, n = 10): RankedArtist[] {
    const map = new Map<string, RankedArtist>()
    for (const p of inRange(r)) {
      // il primo artista è il principale; gli altri sono "feat."
      const a = p.artists[0]
      if (!a) continue
      const key = artistKey(a)
      const e = map.get(key) ?? { artist: a, artwork: p.artwork, plays: 0, minutes: 0, hint: p.title }
      e.plays++
      e.minutes += p.ms / 60000
      map.set(key, e)
    }
    return [...map.values()].sort((a, b) => b.minutes - a.minutes).slice(0, n)
  }

  function topAlbums(r: StatsRange, n = 10): RankedAlbum[] {
    const map = new Map<string, RankedAlbum>()
    for (const p of inRange(r)) {
      if (!p.album || p.album === p.title) continue // i singoli omonimi non sono "album"
      const key = p.albumId ?? `${p.album}|${p.artists[0]?.name}`
      const e = map.get(key) ?? { name: p.album, id: p.albumId, artist: p.artists[0]?.name ?? '', artwork: p.artwork, plays: 0, minutes: 0 }
      e.plays++
      e.minutes += p.ms / 60000
      map.set(key, e)
    }
    return [...map.values()].sort((a, b) => b.minutes - a.minutes).slice(0, n)
  }

  /* ----------------------------------------------------------------- generi */
  /** Chiede al bridge i generi degli artisti più ascoltati che ancora mancano. */
  async function ensureGenres(artists: RankedArtist[]) {
    const missing = artists.filter((a) => !(a.artist.name in genres.value)).slice(0, 25)
    if (!missing.length) return
    try {
      const res = await api.genres(missing.map((a) => `${a.artist.name}~${a.hint}`))
      genres.value = { ...genres.value, ...res }
      saveState('genres', genres.value, 500)
    } catch {
      /* offline: riproveremo */
    }
  }

  /** Minuti per genere (top 5 + "Altro"), dal primo artista di ogni ascolto. */
  function genreBreakdown(r: StatsRange) {
    const totals = new Map<string, number>()
    let known = 0
    for (const p of inRange(r)) {
      const g = p.artists[0] ? genres.value[p.artists[0].name] : null
      if (!g) continue
      const m = p.ms / 60000
      totals.set(g, (totals.get(g) ?? 0) + m)
      known += m
    }
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1])
    const top = sorted.slice(0, 5).map(([genre, minutes]) => ({ genre, minutes }))
    const rest = sorted.slice(5).reduce((s, [, m]) => s + m, 0)
    if (rest > 0) top.push({ genre: 'Altro', minutes: rest })
    return { items: top.map((x) => ({ ...x, pct: known ? (x.minutes / known) * 100 : 0 })), knownMinutes: known }
  }

  /* --------------------------------------------------------------- tempo */
  /** Minuti per giorno sugli ultimi `days` giorni (oggi incluso). */
  function daily(days = 7) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const buckets = Array.from({ length: days }, (_, i) => {
      const d = new Date(today.getTime() - (days - 1 - i) * DAY)
      return { key: dayKey(d.getTime()), label: days <= 7 ? dayLabel(d) : String(d.getDate()), minutes: 0 }
    })
    const index = new Map(buckets.map((b, i) => [b.key, i]))
    for (const p of plays.value) {
      const i = index.get(dayKey(p.at))
      if (i != null) buckets[i].minutes += p.ms / 60000
    }
    return buckets
  }

  /** Minuti per mese sugli ultimi 12 mesi. */
  function monthly() {
    const MONTHS = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D']
    const now = new Date()
    const buckets = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)
      return { key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTHS[d.getMonth()], minutes: 0 }
    })
    const index = new Map(buckets.map((b, i) => [b.key, i]))
    for (const p of plays.value) {
      const d = new Date(p.at)
      const i = index.get(`${d.getFullYear()}-${d.getMonth()}`)
      if (i != null) buckets[i].minutes += p.ms / 60000
    }
    return buckets
  }

  /** Minuti per ora del giorno (0–23). */
  function hourly(r: StatsRange) {
    const out = Array.from({ length: 24 }, (_, h) => ({ hour: h, minutes: 0 }))
    for (const p of inRange(r)) out[new Date(p.at).getHours()].minutes += p.ms / 60000
    return out
  }

  /** Minuti per giorno della settimana (Lunedì … Domenica). */
  function weekdays(r: StatsRange) {
    const out = WEEKDAYS.map((label) => ({ label, short: label.slice(0, 3), minutes: 0 }))
    for (const p of inRange(r)) out[(new Date(p.at).getDay() + 6) % 7].minutes += p.ms / 60000
    return out
  }

  /* ------------------------------------------------------------- curiosità */
  /** Giorni consecutivi (fino a oggi o ieri) con almeno un ascolto. */
  function streak(): number {
    const days = new Set(plays.value.map((p) => dayKey(p.at)))
    let count = 0
    let t = Date.now()
    if (!days.has(dayKey(t))) t -= DAY // la serie resta valida se oggi non hai ancora ascoltato
    while (days.has(dayKey(t))) {
      count++
      t -= DAY
    }
    return count
  }

  /** Serie più lunga di sempre. */
  function bestStreak(): number {
    const days = [...new Set(plays.value.map((p) => dayKey(p.at)))].sort()
    let best = 0
    let cur = 0
    let prev = 0
    for (const d of days) {
      const t = new Date(`${d}T12:00:00`).getTime()
      cur = prev && Math.round((t - prev) / DAY) === 1 ? cur + 1 : 1
      best = Math.max(best, cur)
      prev = t
    }
    return best
  }

  /** Artisti ascoltati per la prima volta nel periodo. */
  function discoveries(r: StatsRange): ArtistRef[] {
    const { from } = rangeBounds(r)
    if (!from) return []
    const first = new Map<string, { a: ArtistRef; at: number }>()
    for (const p of plays.value) {
      const a = p.artists[0]
      if (a && !first.has(artistKey(a))) first.set(artistKey(a), { a, at: p.at })
    }
    return [...first.values()].filter((x) => x.at >= from).map((x) => x.a)
  }

  /** Il brano ascoltato più volte in un solo giorno. */
  function loopTrack(r: StatsRange): { track: Track; plays: number; day: number } | null {
    const map = new Map<string, { p: PlayEvent; n: number }>()
    for (const p of inRange(r)) {
      const k = `${dayKey(p.at)}|${p.id}`
      const e = map.get(k) ?? { p, n: 0 }
      e.n++
      map.set(k, e)
    }
    const best = [...map.values()].sort((a, b) => b.n - a.n)[0]
    return best && best.n >= 2 ? { track: toTrack(best.p), plays: best.n, day: best.p.at } : null
  }

  /* ------------------------------------------------------- la tua settimana */
  function week(): WeekRecap {
    const sum = summary('7d')
    const tracks = topTracks('7d', 4)
    const artists = topArtists('7d', 1)
    const days = weekdays('7d')
    const best = [...days].sort((a, b) => b.minutes - a.minutes)[0]
    return {
      minutes: sum.minutes,
      plays: sum.plays,
      delta: sum.delta,
      topArtist: artists[0]?.artist,
      topArtistArt: artists[0]?.artwork,
      topTrack: tracks[0]?.track,
      covers: [...new Set(tracks.map((t) => t.track.artwork).filter(Boolean) as string[])].slice(0, 3),
      bestDay: best && best.minutes > 0 ? best.label.toLowerCase() : undefined,
      newArtists: discoveries('7d').length,
    }
  }

  /* -------------------------------------------------------------- traguardi */
  function badges(): Badge[] {
    const all = plays.value
    const hours = minutesOf(all) / 60
    const artists = new Set(all.flatMap((p) => p.artists[0] ? [artistKey(p.artists[0])] : [])).size
    const best = bestStreak()
    const byHour = (from: number, to: number) => all.filter((p) => {
      const h = new Date(p.at).getHours()
      return h >= from && h < to
    }).length
    const perTrack = new Map<string, number>()
    for (const p of all) perTrack.set(p.id, (perTrack.get(p.id) ?? 0) + 1)
    const topTrackPlays = Math.max(0, ...perTrack.values())
    const fmt = (n: number) => String(Math.floor(n))
    const b = (key: string, title: string, desc: string, icon: Badge['icon'], have: number, goal: number, unit: string): Badge => ({
      key, title, desc, icon,
      progress: Math.min(1, have / goal),
      label: have >= goal ? 'Raggiunto' : `${fmt(have)} / ${goal} ${unit}`,
    })
    return [
      b('h10', 'Prime 10 ore', '10 ore di musica su Deep', 'clock', hours, 10, 'ore'),
      b('h100', 'Cento ore', '100 ore di musica su Deep', 'clock', hours, 100, 'ore'),
      b('p1000', 'Mille ascolti', '1000 brani ascoltati', 'note', all.length, 1000, 'ascolti'),
      b('s7', 'Una settimana di fila', 'Musica ogni giorno per 7 giorni', 'flame', best, 7, 'giorni'),
      b('s30', 'Un mese di fila', 'Musica ogni giorno per 30 giorni', 'flame', best, 30, 'giorni'),
      b('a50', 'Esploratore', '50 artisti diversi', 'user', artists, 50, 'artisti'),
      b('a250', 'Giramondo', '250 artisti diversi', 'user', artists, 250, 'artisti'),
      b('loop', 'Fedelissimo', 'Lo stesso brano ascoltato 50 volte', 'heart', topTrackPlays, 50, 'volte'),
      b('night', 'Nottambulo', '30 ascolti tra mezzanotte e le 4', 'sparkle', byHour(0, 4), 30, 'ascolti'),
      b('early', 'Mattiniero', '30 ascolti tra le 5 e le 8', 'sparkle', byHour(5, 8), 30, 'ascolti'),
    ]
  }

  /** traguardi già festeggiati (per avvisare solo di quelli nuovi) */
  const seenBadges = ref<string[] | null>(null)
  /** ultimo traguardo appena raggiunto: App mostra un avviso */
  const newBadge = ref<Badge | null>(null)
  async function checkBadges() {
    if (!loaded.value) return
    if (seenBadges.value == null) seenBadges.value = (await loadState<string[]>('badges')) ?? null
    const reached = badges().filter((x) => x.progress >= 1)
    // la prima volta si segnano senza avvisi (chi aggiorna l'app non riceve dieci avvisi insieme)
    if (seenBadges.value == null) {
      seenBadges.value = reached.map((x) => x.key)
      saveState('badges', seenBadges.value)
      return
    }
    const fresh = reached.filter((x) => !seenBadges.value!.includes(x.key))
    if (!fresh.length) return
    seenBadges.value = [...seenBadges.value, ...fresh.map((x) => x.key)]
    saveState('badges', seenBadges.value)
    newBadge.value = fresh[0]
  }

  /** Brani unici più recenti. */
  /* ----------------------------------------------- playlist automatiche */
  /**
   * Playlist create dai tuoi ascolti (si aggiornano da sole). Restano solo
   * quelle con abbastanza brani da avere senso.
   */
  function smartPlaylists(byYear = false): SmartPlaylist[] {
    const DAY = 86400000
    const now = Date.now()
    const out: SmartPlaylist[] = []
    const rank = (list: PlayEvent[], min = 1) => {
      const m = new Map<string, { p: PlayEvent; n: number }>()
      for (const p of list) {
        const e = m.get(p.id) ?? { p, n: 0 }
        e.n++
        e.p = p
        m.set(p.id, e)
      }
      return [...m.values()].filter((e) => e.n >= min).sort((a, b) => b.n - a.n).map((e) => toTrack(e.p))
    }
    const push = (id: string, title: string, description: string, color: string, tracks: Track[], min = 5) => {
      if (tracks.length >= min) out.push({ id, title, description, color, tracks: tracks.slice(0, 60) })
    }
    push('loop', 'In loop', 'I brani che non riesci a smettere di ascoltare (ultime 2 settimane)', '#fa2d48', rank(inWindow(now - 14 * DAY), 2))
    push('month', 'Le tue top del mese', 'I più ascoltati negli ultimi 30 giorni', '#ff7a18', rank(inWindow(now - 30 * DAY)))
    const firstSeen = new Map<string, number>()
    for (const p of plays.value) if (!firstSeen.has(p.id)) firstSeen.set(p.id, p.at)
    push(
      'new',
      'Scoperte recenti',
      'Brani entrati nei tuoi ascolti nelle ultime 2 settimane',
      '#10b981',
      rank(inWindow(now - 14 * DAY)).filter((t) => (firstSeen.get(t.id) ?? 0) >= now - 14 * DAY),
    )
    const recentIds = new Set(inWindow(now - 30 * DAY).map((p) => p.id))
    push(
      'rediscover',
      'Da riscoprire',
      'Li ascoltavi spesso, poi li hai lasciati: bentornati',
      '#8b5cf6',
      rank(inWindow(0, now - 30 * DAY), 3).filter((t) => !recentIds.has(t.id)),
    )
    push(
      'night',
      'Notte fonda',
      'Quello che ascolti tra le 22 e le 4',
      '#2f80ed',
      rank(plays.value.filter((p) => {
        const h = new Date(p.at).getHours()
        return h >= 22 || h < 4
      })),
    )
    push('forever', 'Le tue di sempre', 'I brani più ascoltati da quando usi Deep', '#e8a400', rank(plays.value, 2), 8)
    if (byYear) {
      // una playlist per anno d'ascolto (opzione): i brani che hanno fatto il tuo anno
      const YEAR_COLORS = ['#e11d74', '#06b6d4', '#e8a400', '#5b5bf0', '#10b981']
      const years = [...new Set(plays.value.map((p) => new Date(p.at).getFullYear()))].sort((a, b) => b - a)
      years.forEach((y, i) => {
        const list = plays.value.filter((p) => new Date(p.at).getFullYear() === y)
        push(`year-${y}`, `Il tuo ${y}`, `I brani che hai ascoltato di più nel ${y}`, YEAR_COLORS[i % YEAR_COLORS.length], rank(list), 8)
      })
    }
    return out
  }

  /* ---------------------------------------------- mix per momento del giorno */
  /**
   * I brani che ascolti in quel momento della giornata (ultimi 90 giorni, i
   * più recenti pesano di più). Si rimescola ogni giorno: stessi gusti, ordine
   * e scelta un po' diversi. Vuoto se gli ascolti in quella fascia sono pochi.
   */
  function dayMix(part: DayPart, n = 30): Track[] {
    const now = Date.now()
    const score = new Map<string, { p: PlayEvent; s: number }>()
    for (const p of inWindow(now - 90 * DAY)) {
      if (dayPartOf(new Date(p.at).getHours()) !== part || p.ms < 30_000) continue
      const e = score.get(p.id) ?? { p, s: 0 }
      e.s += Math.pow(0.5, (now - p.at) / (30 * DAY))
      e.p = p
      score.set(p.id, e)
    }
    if (score.size < 6) return []
    const day = Math.floor((now - new Date().getTimezoneOffset() * 60000) / DAY)
    let seed = (day * 2654435761 + part.length * 97) >>> 0
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    // ordine per gusto, con un po' di caso ogni giorno
    return [...score.values()]
      .map((e) => ({ e, k: e.s * (0.6 + rnd() * 0.8) }))
      .sort((a, b) => b.k - a.k)
      .slice(0, n)
      .map((x) => toTrack(x.e.p))
  }

  /**
   * Cosa ascoltavi in questi giorni un anno fa (o due, tre…): prima il giorno
   * esatto, allargando di poco se quel giorno la musica era poca.
   */
  function yearAgo(n = 14): { years: number; exact: boolean; tracks: Track[] } | null {
    const first = plays.value[0]?.at
    if (!first) return null
    const today = new Date()
    for (let years = 1; years <= 5; years++) {
      const day = (offset: number) => new Date(today.getFullYear() - years, today.getMonth(), today.getDate() + offset).getTime()
      if (day(4) < first) return null
      for (const around of [0, 3]) {
        const rows = new Map<string, { p: PlayEvent; ms: number }>()
        for (const p of inWindow(day(-around), day(around + 1))) {
          const r = rows.get(p.id)
          if (r) r.ms += p.ms
          else rows.set(p.id, { p, ms: p.ms })
        }
        if (rows.size >= 4) {
          const tracks = [...rows.values()].sort((a, b) => b.ms - a.ms).slice(0, n).map((r) => toTrack(r.p))
          return { years, exact: around === 0, tracks }
        }
      }
    }
    return null
  }

  function recentTracks(n = 12): Track[] {
    const seen = new Set<string>()
    const out: Track[] = []
    for (let i = plays.value.length - 1; i >= 0 && out.length < n; i--) {
      const p = plays.value[i]
      if (seen.has(p.id)) continue
      seen.add(p.id)
      out.push(toTrack(p))
    }
    return out
  }

  function clear() {
    plays.value = []
    saveState('history', [], 0)
  }

  return {
    plays,
    genres,
    loaded,
    load,
    record,
    importRemote,
    smartPlaylists,
    summary,
    topTracks,
    topArtists,
    topAlbums,
    ensureGenres,
    genreBreakdown,
    daily,
    monthly,
    hourly,
    weekdays,
    streak,
    bestStreak,
    discoveries,
    loopTrack,
    week,
    badges,
    newBadge,
    checkBadges,
    recentTracks,
    yearAgo,
    dayMix,
    clear,
  }
})
