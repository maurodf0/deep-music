import type { ArtistRef, Track } from '../../../shared/music'

export function formatTime(totalSeconds: number | undefined): string {
  if (totalSeconds == null || !isFinite(totalSeconds) || totalSeconds < 0) return '--:--'
  const s = Math.floor(totalSeconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** "2 h 14 min", "47 min" */
export function formatDuration(totalSeconds: number): string {
  const min = Math.round(totalSeconds / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

export function artistNames(artists: ArtistRef[] | undefined, fallback = 'Artista sconosciuto'): string {
  if (!artists?.length) return fallback
  if (artists.length === 1) return artists[0].name
  return artists
    .slice(0, -1)
    .map((a) => a.name)
    .join(', ') + ' e ' + artists[artists.length - 1].name
}

export function trackSubtitle(t: Track): string {
  const parts = [artistNames(t.artists, '')]
  if (t.album?.name && t.album.name !== t.title) parts.push(t.album.name)
  return parts.filter(Boolean).join(' · ')
}

export function greeting(date = new Date()): string {
  const h = date.getHours()
  if (h < 5) return 'Buonanotte'
  if (h < 12) return 'Buongiorno'
  if (h < 18) return 'Buon pomeriggio'
  return 'Buonasera'
}

export function compactNumber(n: number): string {
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '') + ' Mln'
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace('.0', '') + 'K'
  return String(n)
}

const DAYS = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab']
export const dayLabel = (d: Date) => DAYS[d.getDay()]

export function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
/** «27 dicembre 2026» */
export function longDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts) / 1000
  if (diff < 60) return 'ora'
  if (diff < 3600) return `${Math.floor(diff / 60)} min fa`
  if (diff < 86400) return `${Math.floor(diff / 3600)} h fa`
  const days = Math.floor(diff / 86400)
  return days === 1 ? 'ieri' : `${days} giorni fa`
}

/**
 * Dimensione del carattere per stare su una riga: i nomi lunghi si
 * rimpiccioliscono (fino a `min`) invece di andare a capo.
 * `chars` = numero di caratteri che entrano alla dimensione `base`.
 */
export function fitFont(text: string, base: number, min: number, chars: number): string {
  const len = Math.max(1, text.length)
  const size = len <= chars ? base : Math.max(min, Math.floor((base * chars) / len))
  return `${size}px`
}

/** "1 brano" / "3 brani" */
export const nTracks = (n: number) => `${n} ${n === 1 ? 'brano' : 'brani'}`

/** "1 ascolto" / "3 ascolti" */
export const nPlays = (n: number) => `${n} ${n === 1 ? 'ascolto' : 'ascolti'}`

/**
 * Versione grande di una copertina di Google (lh3/yt3 …=w544-h544…), per il
 * player a tutto schermo. Le miniature video (i.ytimg.com) restano com'erano.
 */
export function hiRes(url: string | undefined, px = 1080): string | undefined {
  if (!url || !/googleusercontent\.com|ggpht\.com/.test(url)) return url
  if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+/, `=w${px}-h${px}`)
  if (/=s\d+/.test(url)) return url.replace(/=s\d+/, `=s${px}`)
  return url
}
