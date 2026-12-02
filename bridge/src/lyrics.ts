/**
 * Testi sincronizzati da LRCLIB (archivio libero, formato LRC). YouTube Music
 * dà quasi sempre testi senza tempi: li usiamo come riserva.
 */
import { fold } from './fold.js'

export interface SyncedLine {
  /** secondi */
  t: number
  text: string
}

const UA = 'Deep/0.1 (app privata; https://lrclib.net)'

function parseLrc(lrc: string): SyncedLine[] {
  const out: SyncedLine[] = []
  for (const raw of lrc.split('\n')) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]
    if (!stamps.length) continue
    const text = raw.replace(/\[[^\]]*\]/g, '').trim()
    for (const m of stamps) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text })
  }
  return out.sort((a, b) => a.t - b.t)
}

const clean = (s: string) =>
  fold(s)
    .replace(/\((feat|ft|con|with)[^)]*\)|\[[^\]]*\]|-\s*(official|audio|video|visualizer|lyric).*$/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

interface LrcRecord {
  trackName: string
  artistName: string
  duration: number
  instrumental: boolean
  syncedLyrics: string | null
  plainLyrics: string | null
}

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`lrclib ${res.status}`)
  return res.json()
}

export async function syncedLyrics(
  title: string,
  artist: string,
  duration?: number,
): Promise<{ lines: SyncedLine[]; plain?: string; instrumental?: boolean } | null> {
  if (!title || !artist) return null
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString()
  // 1) corrispondenza esatta (titolo, artista, durata ±2s)
  const exact = (await get(
    `https://lrclib.net/api/get?${q({
      track_name: title,
      artist_name: artist,
      ...(duration ? { duration: String(Math.round(duration)) } : {}),
    })}`,
  ).catch(() => null)) as LrcRecord | null
  let rec: LrcRecord | null = exact?.syncedLyrics ? exact : null

  // 2) ricerca, scegliendo il risultato più vicino per titolo/artista/durata
  if (!rec) {
    const list = ((await get(`https://lrclib.net/api/search?${q({ track_name: clean(title), artist_name: artist })}`).catch(
      () => null,
    )) ?? []) as LrcRecord[]
    const ct = clean(title)
    const ca = clean(artist)
    rec =
      list
        .filter((r) => r.syncedLyrics)
        .filter((r) => clean(r.trackName) === ct || clean(r.trackName).startsWith(ct) || ct.startsWith(clean(r.trackName)))
        .filter((r) => clean(r.artistName).includes(ca.split(' ')[0]) || ca.includes(clean(r.artistName).split(' ')[0]))
        .sort((a, b) => Math.abs(a.duration - (duration ?? a.duration)) - Math.abs(b.duration - (duration ?? b.duration)))[0] ??
      null
    if (rec && duration && Math.abs(rec.duration - duration) > 6) rec = null
  }
  if (!rec?.syncedLyrics) return exact?.instrumental ? { lines: [], instrumental: true } : null
  return { lines: parseLrc(rec.syncedLyrics), plain: rec.plainLyrics ?? undefined }
}
