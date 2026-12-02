import { fold } from './fold.js'
/**
 * Genere musicale di un artista. YouTube Music non lo espone, quindi lo
 * ricaviamo dagli album dell'artista su Deezer (API pubblica, senza chiave):
 * il genere più frequente fra i suoi album. Modulo portabile (solo fetch).
 */
import { cached, HOUR } from './cache.js'

const DAY = 24 * HOUR
const API = 'https://api.deezer.com'

const norm = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'Accept-Language': 'it' } })
  if (!res.ok) throw new Error(`deezer ${res.status}`)
  return (await res.json()) as T
}

/** Mappa id → nome (in italiano) dei generi Deezer. */
function genreNames(): Promise<Map<number, string>> {
  return cached('deezer:genres', 30 * DAY, async () => {
    const d = await getJson<{ data: Array<{ id: number; name: string }> }>(`${API}/genre`)
    return new Map(d.data.filter((g) => g.id !== 0).map((g) => [g.id, g.name]))
  })
}

/** Pulisce il titolo per la ricerca: via "(Official Video)", "(con …)", "[…]". */
const cleanTitle = (t: string) => t.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim()

/**
 * Trova l'id Deezer dell'artista. Con un titolo di brano come indizio si
 * evitano gli omonimi (es. "Alfa" il cantautore vs un progetto electro).
 */
async function findArtistId(name: string, hintTitle?: string): Promise<number | null> {
  if (hintTitle) {
    const q = `artist:"${name}" track:"${cleanTitle(hintTitle)}"`
    const r = await getJson<{ data: Array<{ artist: { id: number; name: string } }> }>(
      `${API}/search?q=${encodeURIComponent(q)}&limit=5`,
    )
    const hit = r.data?.find((t) => norm(t.artist.name) === norm(name)) ?? r.data?.[0]
    if (hit) return hit.artist.id
  }
  const search = await getJson<{ data: Array<{ id: number; name: string; nb_fan?: number }> }>(
    `${API}/search/artist?q=${encodeURIComponent(name)}&limit=5`,
  )
  // a parità di nome vince l'artista con più fan
  const same = (search.data ?? []).filter((a) => norm(a.name) === norm(name))
  same.sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0))
  return same[0]?.id ?? null
}

export function artistGenre(name: string, hintTitle?: string): Promise<string | null> {
  return cached(`genre:${norm(name)}`, 30 * DAY, async () => {
    try {
      const id = await findArtistId(name, hintTitle)
      if (id == null) return null
      const albums = await getJson<{ data: Array<{ genre_id?: number }> }>(`${API}/artist/${id}/albums?limit=15`)
      const counts = new Map<number, number>()
      for (const a of albums.data ?? []) {
        if (a.genre_id && a.genre_id > 0) counts.set(a.genre_id, (counts.get(a.genre_id) ?? 0) + 1)
      }
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
      if (!top) return null
      return (await genreNames()).get(top[0]) ?? null
    } catch {
      return null
    }
  })
}

/**
 * Generi per più artisti, con concorrenza limitata (Deezer limita ~50 req/5s).
 * Ogni voce è "Nome" oppure "Nome~Titolo di un brano" (indizio anti-omonimi).
 */
export async function artistGenres(entries: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {}
  const queue = [...new Set(entries)].slice(0, 25)
  const workers = Array.from({ length: 4 }, async () => {
    for (let e = queue.shift(); e != null; e = queue.shift()) {
      const [name, hint] = e.split('~')
      out[name] = await artistGenre(name, hint)
    }
  })
  await Promise.all(workers)
  return out
}
