/**
 * Testi da più fonti, provate in ordine fino al primo testo sincronizzato:
 *  - LRCLIB      archivio libero di file LRC (riga per riga)
 *  - Musixmatch  il catalogo più grande (token anonimo dell'app desktop)
 *  - NetEase     molto forte su pop asiatico, rap e brani poco noti
 *  - YouTube Music testo senza tempi, come riserva
 * Ogni risultato viene controllato su titolo, artista e durata, così un
 * testo di un altro brano omonimo non finisce sotto la canzone sbagliata.
 */
import { fold } from './fold.js'

export interface SyncedLine {
  /** secondi */
  t: number
  text: string
}

export type LyricsProvider = 'lrclib' | 'musixmatch' | 'netease' | 'youtube'
export const PROVIDER_NAMES: Record<LyricsProvider, string> = {
  lrclib: 'LRCLIB',
  musixmatch: 'Musixmatch',
  netease: 'NetEase',
  youtube: 'YouTube Music',
}

export interface ProviderLyrics {
  provider: LyricsProvider
  lines: SyncedLine[]
  plain?: string
  instrumental?: boolean
}

interface Query {
  title: string
  artist: string
  /** secondi */
  duration?: number
}

const UA = 'Deep/0.1 (app privata; https://lrclib.net)'
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

export function parseLrc(lrc: string): SyncedLine[] {
  const out: SyncedLine[] = []
  for (const raw of lrc.split('\n')) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)]
    if (!stamps.length) continue
    const text = raw.replace(/\[[^\]]*\]/g, '').trim()
    for (const m of stamps) out.push({ t: Number(m[1]) * 60 + Number(m[2].replace(':', '.')), text })
  }
  return out.sort((a, b) => a.t - b.t)
}

const clean = (s: string) =>
  fold(s)
    .replace(/\((feat|ft|con|with)[^)]*\)|\[[^\]]*\]|-\s*(official|audio|video|visualizer|lyric|remaster).*$/gi, '')
    .replace(/[^a-z0-9぀-ヿ㐀-鿿가-힯]+/g, ' ')
    .trim()

/** stesso brano? titolo simile, almeno un artista in comune, durata vicina */
function sameSong(q: Query, title: string, artist: string, duration?: number): boolean {
  const ct = clean(q.title)
  const rt = clean(title)
  if (!ct || !rt) return false
  if (!(rt === ct || rt.startsWith(ct) || ct.startsWith(rt))) return false
  const qa = clean(q.artist)
  const ra = clean(artist)
  const first = (s: string) => s.split(' ')[0]
  if (qa && ra && !(ra.includes(first(qa)) || qa.includes(first(ra)))) return false
  if (q.duration && duration && Math.abs(duration - q.duration) > 6) return false
  return true
}

async function getJson(url: string, init: RequestInit = {}, ms = 7000): Promise<any> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

const qs = (o: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '') as [string, string][]).toString()

/* --------------------------------------------------------------- LRCLIB */

interface LrcRecord {
  trackName: string
  artistName: string
  duration: number
  instrumental: boolean
  syncedLyrics: string | null
  plainLyrics: string | null
}

async function lrclib(q: Query): Promise<ProviderLyrics | null> {
  const h = { headers: { 'User-Agent': UA } }
  // 1) corrispondenza esatta (titolo, artista, durata ±2s)
  const exact = (await getJson(
    `https://lrclib.net/api/get?${qs({ track_name: q.title, artist_name: q.artist, duration: q.duration ? Math.round(q.duration) : undefined })}`,
    h,
  ).catch(() => null)) as LrcRecord | null
  if (exact?.instrumental) return { provider: 'lrclib', lines: [], instrumental: true }
  let rec: LrcRecord | null = exact?.syncedLyrics ? exact : null
  // 2) ricerca, scegliendo il risultato più vicino per durata
  if (!rec) {
    const list = ((await getJson(`https://lrclib.net/api/search?${qs({ track_name: clean(q.title), artist_name: q.artist })}`, h).catch(() => null)) ??
      []) as LrcRecord[]
    rec =
      list
        .filter((r) => r.syncedLyrics && sameSong(q, r.trackName, r.artistName, r.duration))
        .sort((a, b) => Math.abs(a.duration - (q.duration ?? a.duration)) - Math.abs(b.duration - (q.duration ?? b.duration)))[0] ?? null
  }
  if (rec?.syncedLyrics) return { provider: 'lrclib', lines: parseLrc(rec.syncedLyrics), plain: rec.plainLyrics ?? undefined }
  const plain = exact?.plainLyrics
  return plain ? { provider: 'lrclib', lines: [], plain } : null
}

/**
 * Cerca le canzoni che contengono una frase (LRCLIB cerca anche nei testi).
 * Restituisce titolo, artista e la riga che corrisponde, senza doppioni.
 */
export async function searchByLyrics(phrase: string): Promise<{ title: string; artist: string; line: string }[]> {
  const list = ((await getJson(`https://lrclib.net/api/search?${qs({ q: phrase })}`, { headers: { 'User-Agent': UA } }).catch(() => null)) ?? []) as LrcRecord[]
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[!-/:-@[-`{-~‐-⁯¡-¿　-〿]/g, ' ').replace(/\s+/g, ' ').trim()
  const words = norm(phrase).split(' ').filter((w) => w.length > 1)
  const out: { title: string; artist: string; line: string; score: number }[] = []
  const seen = new Set<string>()
  for (const r of list) {
    const key = `${norm(r.trackName)}|${norm(r.artistName)}`
    if (seen.has(key)) continue
    const text = r.plainLyrics ?? (r.syncedLyrics ? r.syncedLyrics.replace(/\[[^\]]*\]/g, '') : '')
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    // riga con più parole della frase
    let best = ''
    let score = 0
    for (const l of lines) {
      const n = norm(l)
      const hit = words.filter((w) => n.includes(w)).length
      if (hit > score) {
        score = hit
        best = l
      }
    }
    if (!score) continue
    seen.add(key)
    out.push({ title: r.trackName, artist: r.artistName, line: best, score })
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ score: _s, ...x }) => x)
}

/* ----------------------------------------------------------- Musixmatch */

const MXM = 'https://apic-desktop.musixmatch.com/ws/1.1/'
const MXM_APP = 'web-desktop-app-v1.0'
const MXM_HEADERS = { 'User-Agent': BROWSER_UA, Cookie: 'AWSELBCORS=0; AWSELB=0', Authority: 'apic-desktop.musixmatch.com' }
let mxmToken: { value: string; at: number } | null = null

async function musixmatchToken(): Promise<string | null> {
  if (mxmToken && Date.now() - mxmToken.at < 6 * 3600_000) return mxmToken.value
  const j = await getJson(`${MXM}token.get?${qs({ app_id: MXM_APP, user_language: 'it', t: Date.now() })}`, { headers: MXM_HEADERS })
  const token = j?.message?.body?.user_token
  // senza token (o con «UpgradeOnlyUpgradeOnly…») Musixmatch chiede un captcha: si salta
  if (typeof token !== 'string' || /upgrade/i.test(token)) return null
  mxmToken = { value: token, at: Date.now() }
  return token
}

async function musixmatch(q: Query): Promise<ProviderLyrics | null> {
  const usertoken = await musixmatchToken()
  if (!usertoken) return null
  const call = (method: string, params: Record<string, string | number | undefined>) =>
    getJson(`${MXM}${method}?${qs({ ...params, app_id: MXM_APP, usertoken, format: 'json' })}`, { headers: MXM_HEADERS })
  const search = await call('track.search', {
    q_track: q.title,
    q_artist: q.artist,
    page_size: 5,
    page: 1,
    s_track_rating: 'desc',
    f_has_lyrics: 1,
  })
  if (search?.message?.header?.status_code === 401) mxmToken = null
  const list: any[] = search?.message?.body?.track_list ?? []
  const hit = list.map((x) => x?.track).find((t) => t && sameSong(q, t.track_name, t.artist_name, t.track_length))
  if (!hit) return null
  if (hit.instrumental) return { provider: 'musixmatch', lines: [], instrumental: true }
  if (hit.has_subtitles) {
    const sub = await call('track.subtitle.get', { track_id: hit.track_id, subtitle_format: 'lrc' })
    const body = sub?.message?.body?.subtitle?.subtitle_body
    if (typeof body === 'string' && body.trim()) return { provider: 'musixmatch', lines: parseLrc(body) }
  }
  const lyr = await call('track.lyrics.get', { track_id: hit.track_id })
  const plain = String(lyr?.message?.body?.lyrics?.lyrics_body ?? '')
    .replace(/\n*\*{3,}[\s\S]*$/, '') // nota di copyright in fondo
    .trim()
  return plain ? { provider: 'musixmatch', lines: [], plain } : null
}

/* -------------------------------------------------------------- NetEase */

/** righe di servizio di NetEase (crediti: 作词 : …, Producer : …) */
const NETEASE_CREDIT = /^\s*[^:：]{1,24}\s*[:：]\s*\S/

async function netease(q: Query): Promise<ProviderLyrics | null> {
  const h = { headers: { 'User-Agent': BROWSER_UA, Referer: 'https://music.163.com/' } }
  const search = await getJson(`https://music.163.com/api/search/get?${qs({ s: `${q.title} ${q.artist}`, type: 1, limit: 8 })}`, h)
  const songs: any[] = search?.result?.songs ?? []
  const hit = songs.find((s) =>
    sameSong(
      q,
      String(s.name ?? ''),
      (s.artists ?? []).map((a: any) => a?.name).join(' '),
      typeof s.duration === 'number' ? s.duration / 1000 : undefined,
    ),
  )
  if (!hit) return null
  const lyr = await getJson(`https://music.163.com/api/song/lyric?${qs({ id: hit.id, lv: 1, kv: 1, tv: -1 })}`, h)
  const lrc = String(lyr?.lrc?.lyric ?? '')
  if (!lrc.trim()) return null
  const lines = parseLrc(lrc)
  // i crediti stanno solo nelle prime righe
  let k = 0
  while (k < lines.length && k < 8 && (NETEASE_CREDIT.test(lines[k].text) || !lines[k].text)) k++
  const body = lines.slice(k)
  if (body.length < 3 || /纯音乐/.test(lrc)) return null
  return { provider: 'netease', lines: body }
}

/* ------------------------------------------------------------ orchestra */

const SYNCED: { id: LyricsProvider; fn: (q: Query) => Promise<ProviderLyrics | null> }[] = [
  { id: 'lrclib', fn: lrclib },
  { id: 'musixmatch', fn: musixmatch },
  { id: 'netease', fn: netease },
]

/**
 * Tutte le fonti in parallelo. Restituisce i risultati delle fonti che hanno
 * un testo (in ordine di preferenza): il primo sincronizzato vince.
 */
export async function lyricsFromAll(q: Query): Promise<ProviderLyrics[]> {
  if (!q.title || !q.artist) return []
  const res = await Promise.all(SYNCED.map((p) => p.fn(q).catch(() => null)))
  return res.filter((r): r is ProviderLyrics => !!r && (r.lines.length > 0 || !!r.plain || !!r.instrumental))
}

/** Solo LRCLIB (compatibilità con chi la usava direttamente). */
export async function syncedLyrics(title: string, artist: string, duration?: number) {
  const r = await lrclib({ title, artist, duration }).catch(() => null)
  return r && (r.lines.length || r.instrumental) ? r : null
}
