/**
 * Podcast di YouTube Music: pagina del programma («MPSP…») con gli episodi.
 *
 * Si legge la risposta grezza: youtubei.js accetta nelle liste solo i brani
 * (MusicResponsiveListItem) e scarta gli episodi (musicMultiRowListItem), che
 * sono proprio il contenuto di queste pagine.
 */
import type { ArtistRef, CollectionDetail, Track } from '../../shared/music.js'
import { getPalette } from './palette.js'
import { parseLooseDuration, upscale } from './normalize.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any
interface YT {
  actions: { execute: (path: string, args: Record<string, unknown>) => Promise<unknown> }
}

const MAX_PAGES = 6

export async function podcastShow(yt: YT, id: string): Promise<CollectionDetail> {
  const first = await browse(yt, { browseId: id })
  const header: Raw = findKey(first, /^music(Responsive|Detail|Immersive|VisualHeader)HeaderRenderer$/)[0] ?? {}
  const title = runsText(header.title)
  const artwork = bestThumb(header.thumbnail)
  const raws: Raw[] = findKey(first, /^musicMultiRowListItemRenderer$/)
  let token = continuationOf(first)
  for (let i = 0; i < MAX_PAGES && token; i++) {
    try {
      const more = await browse(yt, { continuation: token })
      raws.push(...findKey(more, /^musicMultiRowListItemRenderer$/))
      token = continuationOf(more)
    } catch {
      break
    }
  }
  const tracks = raws.map((r) => episodeFromRaw(r, title, artwork)).filter(Boolean) as Track[]
  const unique = [...new Map(tracks.map((t) => [t.id, t])).values()]
  return {
    kind: 'playlist',
    id,
    title: title || 'Podcast',
    subtitle: runsText(header.subtitle) || undefined,
    description: descriptionOf(header) || undefined,
    artwork,
    artists: authorOf(header),
    meta: unique.length ? `${unique.length} episodi` : undefined,
    tracks: unique,
    palette: await getPalette(artwork),
  }
}

/** Episodio grezzo → brano riproducibile (id del video, titolo, durata, copertina). */
export function episodeFromRaw(r: Raw, show?: string, fallbackArtwork?: string): Track | null {
  const tap = r?.onTap ?? r?.navigationEndpoint
  let id: string | undefined = tap?.watchEndpoint?.videoId
  const b: string | undefined = tap?.browseEndpoint?.browseId
  if (!id && b?.startsWith('MPED')) id = b.slice(4)
  if (!id) return null
  const sub = runsText(r.subtitle)
  const name = show || runsText(r.secondTitle) || undefined
  return {
    id,
    title: runsText(r.title),
    artists: name ? [{ name }] : [],
    duration: parseLooseDuration(sub),
    artwork: bestThumb(r.thumbnail) ?? fallbackArtwork,
    podcast: true,
  }
}

/* ------------------------------------------------------------ utilità */

async function browse(yt: YT, args: Record<string, unknown>): Promise<Raw> {
  const res = (await yt.actions.execute('/browse', { ...args, client: 'YTMUSIC' })) as Raw
  return res?.data ?? res
}

const runsText = (t: Raw): string => (t?.runs ? t.runs.map((r: Raw) => r?.text ?? '').join('') : typeof t?.simpleText === 'string' ? t.simpleText : '').trim()

function bestThumb(t: Raw): string | undefined {
  const list: Raw[] = findKey(t, /^thumbnails$/).flat()
  const best = list.filter((x) => x?.url).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]
  return upscale(best?.url, 1080)
}

/** la descrizione può essere annidata (description → musicDescriptionShelfRenderer → description) */
function descriptionOf(header: Raw): string {
  let d: Raw = header?.description
  for (let i = 0; i < 3 && d && !d.runs; i++) d = findKey(d, /^description$/)[0]
  return runsText(d)
}

function authorOf(header: Raw): ArtistRef[] {
  const runs: Raw[] = header?.straplineTextOne?.runs ?? []
  const r = runs.find((x) => x?.text?.trim() && !/^[•·]$/.test(x.text.trim()))
  return r ? [{ id: r.navigationEndpoint?.browseEndpoint?.browseId, name: String(r.text) }] : []
}

/** valori delle chiavi che corrispondono a `re`, in tutto l'albero (senza scendere dentro i risultati) */
function findKey(root: unknown, re: RegExp, limit = 500): Raw[] {
  const out: Raw[] = []
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 60 || out.length >= limit) return
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1)
      return
    }
    for (const [k, x] of Object.entries(v)) {
      if (re.test(k)) out.push(x)
      else walk(x, depth + 1)
    }
  }
  walk(root, 0)
  return out
}

function continuationOf(res: Raw): string | undefined {
  const next = findKey(res, /^nextContinuationData$/, 1)[0]?.continuation
  if (typeof next === 'string') return next
  const cmd = findKey(res, /^continuationCommand$/, 1)[0]?.token
  return typeof cmd === 'string' ? cmd : undefined
}
