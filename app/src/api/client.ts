import type {
  ArtistDetail,
  CollectionCard,
  CollectionDetail,
  ExploreFeed,
  HomeFeed,
  Lyrics,
  Palette,
  SearchResults,
  Shelf,
  ShelfItem,
  Track,
  TrackCredits,
} from '../../../shared/music'
import type { SurveyAnswers, UsageContext, UsageDashboard } from '../../../shared/usage'
import { defaultBridgeUrl, engineKey } from '../config'

let base = normalize(defaultBridgeUrl())

export interface RemoteNowPlaying {
  track: Track
  pos: number
  playing: boolean
  queue?: Track[]
  at: number
  /** volume del dispositivo (0–1) */
  vol?: number
}
export type SyncAction = 'play' | 'pause' | 'resume' | 'next' | 'prev' | 'seek' | 'volume' | 'load' | 'enqueue' | 'enqueueNext'
export interface SyncDevice {
  id: string
  name: string
  platform: string
  seen: number
  online: boolean
  /** ms da quando se ne sa qualcosa di nuovo (orologio di questo dispositivo) */
  age?: number
  np?: RemoteNowPlaying | null
}
export interface SyncStatus {
  configured: boolean
  suggestedName?: string
  device?: { id: string; name: string; platform: string }
  account?: boolean
  live?: boolean
  syncing?: boolean
  lastSync?: number
  lastError?: string
  rev?: number
  changed?: string[]
  devices?: SyncDevice[]
  commands?: { id: string; from: string; fromName: string; action: SyncAction; np?: RemoteNowPlaying; value?: number }[]
  /** richieste di collegamento da dispositivi con lo stesso account Google */
  requests?: SyncJoinRequest[]
  /** questo dispositivo sta chiedendo di collegarsi con l'account Google */
  join?: SyncJoinState | null
}
export interface LoginQr {
  state: 'waiting' | 'done' | 'timeout'
  url: string
  expires: number
  from?: string
  /** immagine del QR (data URI), solo alla creazione */
  qr?: string
}
export interface SyncJoinRequest {
  rid: string
  name: string
  platform: string
  code: string
  at: number
}
export interface SyncJoinState {
  state: 'waiting' | 'denied' | 'timeout' | 'error'
  code: string
  error?: string
}

export interface TogetherEvent {
  id: number
  kind: 'join' | 'leave' | 'react' | 'suggest' | 'say' | 'end' | 'request'
  from: string
  name: string
  emoji?: string
  text?: string
  track?: Track
  /** ospite dalla pagina web della serata */
  web?: boolean
}
export interface TogetherStatus {
  active: boolean
  role?: 'host' | 'guest'
  code?: string
  me?: { id: string; name: string }
  connected?: boolean
  ended?: boolean
  members?: { id: string; name: string; role: 'host' | 'guest' }[]
  state?: { track: Track; pos: number; playing: boolean; next?: { id: string; title: string; artist: string; by?: string }[] } | null
  /** serata via QR attiva e richieste degli ospiti dal web in attesa di approvazione */
  party?: boolean
  requests?: { id: string; name: string; track: Track }[]
  events?: TogetherEvent[]
  lastEvent?: number
}

function normalize(url: string) {
  return url.trim().replace(/\/+$/, '')
}

export function setBridgeUrl(url: string) {
  if (url) base = normalize(url)
}
export const bridgeUrl = () => base

/**
 * Risolve fetch pigramente (il thread principale/IFR non ce l'ha). A seconda
 * del runtime Lynx è globale oppure solo un metodo dell'oggetto `lynx`
 * (es. thread background di Lynx for Web).
 */
/** mix con un amico: [id, titolo, artista] */
export type TasteTrack = [string, string, string]
export interface BlendTaste {
  name: string
  tracks: TasteTrack[]
  artists: string[]
}

function getFetch(): typeof fetch {
  const g = globalThis as { fetch?: typeof fetch }
  if (typeof g.fetch === 'function') return g.fetch.bind(globalThis)
  if (typeof fetch === 'function') return fetch
  const l = (typeof lynx !== 'undefined' ? lynx : undefined) as unknown as { fetch?: typeof fetch } | undefined
  if (l && typeof l.fetch === 'function') return l.fetch.bind(l)
  throw new Error('fetch non disponibile in questo runtime')
}

const qs = (params: Record<string, string | undefined>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v as string)}`)
  return parts.length ? `?${parts.join('&')}` : ''
}

export class BridgeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new BridgeError('Connessione lenta: riprova')), ms)
    p.then(
      (v) => {
        clearTimeout(id)
        resolve(v)
      },
      (e) => {
        clearTimeout(id)
        reject(e)
      },
    )
  })
}

/** TV abbinata (Samsung): vedi bridge/src/tv.ts */
export interface PairedTv {
  id: string
  name: string
  pairedAt: number
  seenAt?: number
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  let res: Response
  try {
    const key = engineKey()
    const opts = key ? { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), 'x-deep-key': key } } : init
    res = await withTimeout(getFetch()(base + path, opts), timeoutMs)
  } catch (e) {
    if (e instanceof BridgeError) throw e
    console.warn('[bridge] fetch fallita', base + path, e instanceof Error ? e.message : String(e))
    throw new BridgeError('Nessuna connessione a internet')
  }
  if (!res.ok) {
    let msg = `Errore ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) msg = body.error
    } catch {
      /* corpo non JSON */
    }
    throw new BridgeError(msg, res.status)
  }
  return (await res.json()) as T
}

const get = <T>(path: string, timeoutMs?: number) => request<T>(path, undefined, timeoutMs)
const post = <T>(path: string, body: unknown, timeoutMs?: number) =>
  request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs)

export interface RecentCache {
  limitMb: number
  bytes: number
  tracks: number
}
/** file scelto dall'utente, già letto dal motore */
export type OpenedFile =
  | { kind: 'library'; playlists: number; tracks: number; liked: number; saved: number }
  | { kind: 'backup'; at: number; playlists: number; liked: number; saved: number; plays: number }
export interface LibraryImport {
  state: 'none' | 'running' | 'done'
  total?: number
  done?: number
  missing?: number
  /** YouTube rallenta: si riprova tra poco */
  waiting?: boolean
  playlists?: number
}
export interface LibraryImportResult {
  liked: Track[]
  playlists: { name: string; total: number; tracks: Track[] }[]
  saved: CollectionCard[]
  missing: string[]
}

export type AudioQuality = 'standard' | 'high' | 'max'

export interface OfflineList {
  tracks: Track[]
  bytes: number
  pending: { id: string; done: number; total: number; error?: string }[]
  /** dimensione e ultimo ascolto di ogni brano scaricato */
  items?: { id: string; bytes: number; at: number; played?: number }[]
  /** spazio libero sul telefono (byte) */
  free?: number
  settings?: { limitMb: number; cleanDays: number }
}

export interface LastfmStatus {
  configured: boolean
  user?: string
  queued: number
}

export interface AccountInfo {
  loggedIn: boolean
  name?: string
  handle?: string
  email?: string
  photo?: string
  stale?: boolean
}

export interface UpdateStatus {
  enabled: boolean
  current: string
  available: boolean
  version?: string
  date?: string
  kind?: 'ota' | 'apk'
  apk?: string
  releases?: { version: string; date: string; notes: string[] }[]
  size?: number
  error?: string
}

export interface ImportResult {
  source: 'spotify' | 'text'
  kind: 'playlist' | 'album' | 'track' | 'list'
  title: string
  description?: string
  artwork?: string
  total: number
  tracks: Track[]
  missing: string[]
}

export const api = {
  /** memoria degli ultimi ascolti */
  recent: {
    get: () => get<RecentCache>('/api/recent'),
    limit: (limitMb: number) => request<RecentCache>('/api/recent', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limitMb }) }),
    clear: () => request<RecentCache>('/api/recent', { method: 'DELETE' }),
  },
  files: {
    /** file copiato dall'app nella cartella del motore */
    open: (name: string) => post<OpenedFile>(`/api/files/open?file=${encodeURIComponent(name)}`, {}, 60000),
  },
  backup: {
    make: () => post<{ name: string }>('/api/backup', {}, 60000),
    restore: () => post<{ ok: boolean }>('/api/backup/restore', {}, 60000),
  },
  import: {
    library: {
      start: () => post<LibraryImport>('/api/import/library', {}, 30000),
      status: () => get<LibraryImport>('/api/import/library'),
      result: () => get<LibraryImportResult>('/api/import/library/result', 60000),
      drop: () => request<{ ok: boolean }>('/api/import/library', { method: 'DELETE' }),
    },
    spotify: (url: string) => get<ImportResult>(`/api/import/spotify${qs({ url })}`, 240000),
    text: (text: string, title?: string) => post<ImportResult>('/api/import/text', { text, title }, 240000),
  },
  sync: {
    status: () => get<SyncStatus>('/api/sync', 5000),
    setup: (token: string, name: string, force = false) =>
      post<{ ok: boolean; error?: string; existing?: boolean; user?: string }>('/api/sync/setup', { token, name, force }, 30000),
    pair: () => post<{ code?: string; expires?: number; error?: string }>('/api/sync/pair', {}),
    join: (code: string, name: string) => post<{ ok: boolean; error?: string }>('/api/sync/join', { code, name }, 60000),
    now: () => post<SyncStatus>('/api/sync/now', {}, 60000),
    ack: (rev: number) => post<{ ok: boolean }>('/api/sync/ack', { rev }),
    update: (p: { deviceName?: string; account?: boolean }) => post<{ ok: boolean }>('/api/sync/update', p),
    leave: () => post<{ ok: boolean }>('/api/sync/leave', {}),
    np: (np: { track: Track; pos: number; playing: boolean; queue: Track[]; vol?: number } | null) => post<{ ok: boolean }>('/api/sync/np', np, 5000),
    command: (to: string, action: SyncAction, np?: { track: Track; pos: number; playing: boolean; queue: Track[] }, value?: number) =>
      post<{ ok: boolean; error?: string }>('/api/sync/command', { to, action, np, value }, 20000),
    account: (name: string) => post<{ ok: boolean; error?: string; joined?: boolean } & Partial<SyncJoinState>>('/api/sync/account', { name }, 20000),
    accountCancel: () => post<{ ok: boolean }>('/api/sync/account/cancel', {}),
    answer: (rid: string, allow: boolean) => post<{ ok: boolean; error?: string }>('/api/sync/answer', { rid, allow }, 20000),
    commandsDone: (ids: string[]) => post<{ ok: boolean }>('/api/sync/commands/done', { ids }),
  },
  /** il motore tiene pronto l'inizio del brano */
  prepareStream: (id: string) => post<{ ok: boolean }>(`/api/stream/${encodeURIComponent(id)}/prepare`, {}, 20000),
  /** perché un brano non parte: flusso ok, rifiutato da YouTube o senza rete */
  checkStream: (id: string) => get<{ result: 'ok' | 'refused' | 'offline' }>(`/api/stream/${encodeURIComponent(id)}/check`, 25000),
  /** volume uniforme: dB sopra il riferimento di YouTube (null = non si sa) */
  loudness: (id: string) => get<{ loudnessDb: number | null }>(`/api/stream/${encodeURIComponent(id)}/loudness`, 20000),
  searchLyrics: (q: string) => get<{ results: { track: Track; line: string }[] }>(`/api/search/lyrics${qs({ q })}`, 60000),
  releases: (artists: { id: string; name: string }[]) =>
    post<{ items: (CollectionCard & { artist: string })[] }>('/api/releases', { artists }, 60000),
  friends: {
    code: () => get<{ code: string }>('/api/friends/code', 5000),
    now: (b: { code: string; name: string; track: FriendTrack | null; playing: boolean }) => post<{ ok: boolean; error?: string }>('/api/friends/now', b, 30000),
    add: (b: { code: string; mine: string | null; name: string }) => post<{ code?: string; name?: string; error?: string }>('/api/friends/add', b, 30000),
    status: (b: { codes: string[]; mine: string | null }) => post<{ friends: FriendStatus[]; hellos: { code: string; name: string }[] } & CircleNews>('/api/friends/status', b, 30000),
    day: (b: { code: string; name: string; day: string; track: FriendTrack }) => post<{ ok: boolean; error?: string }>('/api/friends/day', b, 30000),
    heart: (b: { friend: string; mine: string; name: string; day: string; on: boolean }) => post<{ ok: boolean; error?: string }>('/api/friends/heart', b, 30000),
    week: (b: { code: string; name: string; week: WeekShare }) => post<{ ok: boolean; error?: string }>('/api/friends/week', b, 30000),
  },
  blend: {
    start: (b: { name: string; tracks: TasteTrack[]; artists: string[] }) => post<{ code?: string; error?: string }>('/api/blend/start', b, 30000),
    join: (b: { code: string; name: string; tracks: TasteTrack[]; artists: string[] }) => post<{ partner?: BlendTaste; error?: string }>('/api/blend/join', b, 30000),
    status: (code: string) => get<{ partner?: BlendTaste | null; error?: string }>(`/api/blend/${encodeURIComponent(code)}`, 20000),
  },
  together: {
    status: (after = 0) => get<TogetherStatus>(`/api/together?after=${after}`, 5000),
    start: (name: string) => post<{ code: string }>('/api/together/start', { name }),
    join: (code: string, name: string) => post<{ code?: string; error?: string }>('/api/together/join', { code, name }),
    leave: () => post<{ ok: boolean }>('/api/together/leave', {}),
    state: (track: Track, pos: number, playing: boolean, next: Track[] = [], by: Record<string, string> = {}) => post<{ ok: boolean }>('/api/together/state', { track, pos, playing, next, by }, 5000),
    say: (text: string) => post<{ ok: boolean }>('/api/together/send', { kind: 'say', text }),
    react: (emoji: string) => post<{ ok: boolean }>('/api/together/send', { kind: 'react', emoji }),
    suggest: (track: Track) => post<{ ok: boolean }>('/api/together/send', { kind: 'suggest', track }),
    qr: () => post<{ url: string; qr: string }>('/api/together/qr', {}),
    answer: (id: string, ok: boolean) => post<{ ok: boolean; track?: Track; by?: string }>('/api/together/request', { id, ok }),
  },
  update: {
    check: (force = false) => get<UpdateStatus>(`/api/update${force ? '?force=1' : ''}`, 15000),
    apply: () => post<{ ok: boolean; version?: string; error?: string }>('/api/update/apply', {}, 180000),
    apk: () => post<{ ok: boolean; version?: string; path?: string; error?: string }>('/api/update/apk', {}, 11 * 60_000),
    apkProgress: () => get<{ done: number; total: number }>('/api/update/apk/progress', 5000),
  },
  health: () => get<{ ok: boolean }>('/health', 4000),
  home: () => get<HomeFeed>('/api/home', 30000),
  explore: () => get<ExploreFeed>('/api/explore'),
  mood: (id: string, params?: string) => get<{ title: string; shelves: Shelf[] }>(`/api/mood/${encodeURIComponent(id)}${qs({ params })}`),
  search: (q: string) => get<SearchResults>(`/api/search${qs({ q })}`),
  suggest: (q: string) => get<{ queries: string[]; items: ShelfItem[] }>(`/api/suggest${qs({ q })}`, 8000),
  album: (id: string) => get<CollectionDetail>(`/api/album/${encodeURIComponent(id)}`),
  playlist: (id: string) => get<CollectionDetail>(`/api/playlist/${encodeURIComponent(id)}`),
  artist: (id: string) => get<ArtistDetail>(`/api/artist/${encodeURIComponent(id)}`),
  radio: (videoId: string) => get<{ title: string; tracks: Track[] }>(`/api/radio/${encodeURIComponent(videoId)}`),
  related: (videoId: string) => get<{ shelves: Shelf[] }>(`/api/related/${encodeURIComponent(videoId)}`),
  lyrics: (t: Track, source?: string) =>
    get<Lyrics>(
      `/api/lyrics/${encodeURIComponent(t.id)}${qs({
        source: source || undefined,
        title: t.title,
        artist: t.artists[0]?.name,
        duration: t.duration ? String(Math.round(t.duration)) : undefined,
      })}`,
      20000,
    ),
  offline: {
    list: () => get<OfflineList>('/api/offline', 8000),
    add: (tracks: Track[]) => post<OfflineList>('/api/offline', { tracks }),
    remove: (ids: string[]) => post<OfflineList>('/api/offline/remove', { ids }),
    network: () => get<{ wifi: boolean }>('/api/offline/network', 5000),
    settings: (s: { limitMb?: number; cleanDays?: number }) =>
      request<OfflineList>('/api/offline/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) }, 8000),
  },
  shared: {
    new: () => post<{ code: string }>('/api/shared/new', {}),
    push: (code: string, ops: unknown[]) => post<{ ok: boolean }>('/api/shared/push', { code, ops }, 30000),
    pull: (code: string) => post<{ code: string; ops: unknown[] }>('/api/shared/pull', { code }, 20000),
  },
  recognize: {
    status: () => get<{ hasToken: boolean }>('/api/recognize', 8000),
    file: (path: string) => post<{ result: { title: string; artist: string; album?: string; track?: Track } | null }>('/api/recognize', { path }, 30000),
    setToken: (token: string) =>
      request<{ hasToken: boolean }>('/api/recognize/token', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }, 8000),
  },
  lastfm: {
    status: () => get<LastfmStatus>('/api/lastfm', 8000),
    login: (username: string, password: string, key?: string, secret?: string) =>
      post<LastfmStatus>('/api/lastfm/login', { username, password, key, secret }, 20000),
    logout: () => post<LastfmStatus>('/api/lastfm/logout', {}),
    nowPlaying: (s: { artist: string; track: string; album?: string; duration?: number }) => post('/api/lastfm/nowplaying', s),
    scrobble: (s: { artist: string; track: string; album?: string; duration?: number; timestamp: number }) =>
      post<LastfmStatus>('/api/lastfm/scrobble', s),
  },
  translate: (text: string, target: string) =>
    request<{ source: string; target: string; lines: string[]; aligned: boolean }>('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, target }),
    }),
  /** voci "Nome" o "Nome~Titolo brano" (il titolo evita gli omonimi) */
  genres: (entries: string[]) => get<Record<string, string | null>>(`/api/genres${qs({ artists: entries.join('|') })}`, 30000),
  palette: (src: string) => get<Palette>(`/api/palette${qs({ src })}`, 8000),
  /** accesso con il telefono: QR su questo dispositivo, consenso dall'altro */
  /** statistiche d'uso anonime, sondaggio e cruscotto del creatore */
  usage: {
    status: () => get<{ creator: boolean; on: boolean; pending: number }>('/api/usage', 5000),
    hit: (ev: Record<string, number>, ctx: UsageContext) => post<{ ok: boolean }>('/api/usage/hit', { ev, ctx }, 8000),
    enabled: (on: boolean) => post<{ ok: boolean }>('/api/usage/enabled', { on }, 5000),
    survey: (a: SurveyAnswers) => post<{ ok: boolean; error?: string }>('/api/usage/survey', a, 30000),
    setCreator: (key: string) => post<{ ok: boolean; error?: string }>('/api/usage/creator', { key }, 8000),
    removeCreator: () => post<{ ok: boolean }>('/api/usage/creator/remove', {}, 5000),
    dashboard: (force = false) => get<UsageDashboard>(`/api/usage/dashboard${force ? '?force=1' : ''}`, 60000),
  },
  /** playlist delle feste (modalità Natale) */
  christmas: () => get<{ playlists: CollectionCard[] }>('/api/christmas', 60000),
  tv: {
    list: () => get<{ tvs: PairedTv[] }>('/api/tv', 5000),
    pair: (code: string, ip: string) => post<{ ok: boolean; error?: string; tv?: { id: string; name: string } }>('/api/tv/pair', { code, ip }, 30000),
    remove: (id: string) => post<{ tvs: PairedTv[] }>('/api/tv/remove', { id }),
    rename: (id: string, name: string) => post<{ tvs: PairedTv[] }>('/api/tv/rename', { id, name }),
    announce: (ip: string) => post<{ ok: boolean; count: number }>('/api/tv/announce', { ip }, 30000),
  },
  login: {
    qr: () => post<LoginQr>('/api/login/qr', {}, 15000),
    status: () => get<LoginQr | { state: 'none' }>('/api/login/qr', 5000),
    cancel: () => post<{ ok: boolean }>('/api/login/qr/cancel', {}),
    give: (code: string, pk: string) => post<{ ok: boolean; error?: string }>('/api/login/give', { code, pk }, 30000),
  },
  account: {
    me: () => get<AccountInfo>('/api/account/me', 15000),
    login: (cookie: string) => post<AccountInfo>('/api/account/login', { cookie }, 30000),
    logout: () => post<AccountInfo>('/api/account/logout', {}),
    history: () => get<{ sections: { title: string; tracks: Track[] }[] }>('/api/account/history', 40000),
    library: () =>
      get<{ playlists: CollectionCard[]; albums: CollectionCard[]; artists: CollectionCard[] }>('/api/account/library', 40000),
    like: (id: string, like: boolean) => post<{ ok: boolean }>(`/api/account/like/${encodeURIComponent(id)}`, { like }),
  },
  /** riproduzioni ufficiali e dati di un brano (anche per aprirlo da un link condiviso) */
  track: (id: string) => get<{ track: Track; views?: number; viewsLabel?: string; likes?: number; credits?: TrackCredits }>(`/api/track/${encodeURIComponent(id)}`, 15000),
  quality: {
    get: () => get<{ quality: AudioQuality; available: { aac: number; opus: number; premium: boolean } | null }>('/api/quality', 15000),
    set: (quality: AudioQuality) => request<{ quality: AudioQuality }>('/api/quality', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quality }) }, 8000),
  },
  getState: <T>(key: string) => get<{ key: string; value: T | null }>(`/api/state/${key}`, 8000),
  putState: (key: string, value: unknown) =>
    request<{ ok: boolean }>(`/api/state/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    }),
}

/** brano mostrato agli amici */
export interface FriendTrack {
  id: string
  title: string
  artist: string
  artwork?: string
}
export interface FriendStatus {
  code: string
  name: string
  track: FriendTrack | null
  playing: boolean
  at: number
}

/** brano del giorno di un amico */
export interface DayPick {
  code: string
  name: string
  at: number
  /** AAAA-MM-GG */
  day: string
  track: FriendTrack
}
/** ultimi 7 giorni di chi partecipa alla classifica: [id, titolo, artista, ascolti] e [artista, minuti] */
export interface WeekShare {
  minutes: number
  plays: number
  tracks: [string, string, string, number][]
  artists: [string, number][]
}
export interface CircleNews {
  days: DayPick[]
  weeks: ({ code: string; name: string; at: number } & WeekShare)[]
  hearts: { code: string; name: string; day: string; on: boolean; at: number }[]
}

/** URL dello stream audio proxato dal bridge (supporta Range). */
export const streamUrl = (videoId: string) => `${base}/api/stream/${encodeURIComponent(videoId)}`
