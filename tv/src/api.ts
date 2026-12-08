/**
 * Collegamento con il motore di Deep sul telefono (stessa rete Wi-Fi).
 * La TV conosce solo l'indirizzo del telefono e la sua chiave: tutto passa
 * da http://<telefono>/tv/<chiave>/…
 */
import type { ArtistDetail, CollectionCard, CollectionDetail, HomeFeed, Lyrics, Palette, SearchResults, Track } from '../../shared/music'

export interface Conn {
  url: string
  token: string
  /** argomento del relay dove il telefono ripubblica il suo indirizzo */
  home: string
}

const STORE = 'deep-tv-conn'
export let conn: Conn | null = (() => {
  try {
    const c = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Conn | null
    return c?.url && c.token ? c : null
  } catch {
    return null
  }
})()

export function setConn(c: Conn | null) {
  conn = c
  if (c) localStorage.setItem(STORE, JSON.stringify(c))
  else localStorage.removeItem(STORE)
}

/** il telefono ha detto che questa TV non è più abbinata */
export class UnpairedError extends Error {}
/** il telefono non risponde (spento, app chiusa, altra rete) */
export class OfflineError extends Error {}

const base = () => `${conn!.url}/tv/${conn!.token}`

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}, timeout = 20_000): Promise<T> {
  if (!conn) throw new UnpairedError('TV non abbinata')
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&')
  // AbortController manca sulle TV più vecchie: lì vale solo il timeout della corsa
  const ctl = typeof AbortController === 'function' ? new AbortController() : null
  let timer = 0
  let r: Response
  try {
    r = await Promise.race([
      fetch(`${base()}${path}${q ? `?${q}` : ''}`, ctl ? { signal: ctl.signal } : {}),
      new Promise<never>((_, rej) => {
        timer = window.setTimeout(() => {
          ctl?.abort()
          rej(new Error('timeout'))
        }, timeout)
      }),
    ])
  } catch {
    throw new OfflineError('Il telefono non risponde')
  } finally {
    clearTimeout(timer)
  }
  if (r.status === 401) throw new UnpairedError('TV non più abbinata')
  if (!r.ok) {
    const body = (await r.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `errore ${r.status}`)
  }
  return (await r.json()) as T
}

export const streamUrl = (id: string) => `${base()}/stream/${encodeURIComponent(id)}`

export interface LocalPlaylist {
  id: string
  name: string
  color?: string
  tracks: Track[]
}
export interface LibraryState {
  liked?: Track[]
  saved?: CollectionCard[]
  playlists?: LocalPlaylist[]
}

export const api = {
  ping: () => get<{ ok: boolean; name: string }>('/ping', {}, 5000),
  home: () => get<HomeFeed>('/api/home'),
  search: (q: string) => get<SearchResults>('/api/search', { q }),
  suggest: (q: string) => get<{ queries: string[] }>('/api/suggest', { q }, 6000),
  album: (id: string) => get<CollectionDetail>(`/api/album/${encodeURIComponent(id)}`),
  playlist: (id: string) => get<CollectionDetail>(`/api/playlist/${encodeURIComponent(id)}`),
  artist: (id: string) => get<ArtistDetail>(`/api/artist/${encodeURIComponent(id)}`),
  radio: (id: string) => get<{ title: string; tracks: Track[] }>(`/api/radio/${encodeURIComponent(id)}`),
  lyrics: (t: Track) =>
    get<Lyrics>(`/api/lyrics/${encodeURIComponent(t.id)}`, { title: t.title, artist: t.artists.map((a) => a.name).join(', '), duration: t.duration }),
  palette: (src: string) => get<Palette>('/api/palette', { src }, 8000),
  library: () => get<{ value: LibraryState | null }>('/api/state/library').then((r) => r.value ?? {}),
  me: () => get<{ loggedIn?: boolean; name?: string }>('/api/account/me'),
  accountLibrary: () => get<{ playlists: CollectionCard[]; albums: CollectionCard[]; artists: CollectionCard[] }>('/api/account/library'),
}
