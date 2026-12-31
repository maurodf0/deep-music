import { serve } from '@hono/node-server'
import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { networkInterfaces, tmpdir } from 'node:os'
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type {
  ArtistDetail,
  CollectionCard,
  CollectionDetail,
  ExploreFeed,
  HomeFeed,
  MoodChip,
  SearchResults,
  Shelf,
  ShelfItem,
  Track,
  TrackCredits,
} from '../../shared/music.js'
import { cached, clearCache, HOUR, MIN, persisted } from './cache.js'
import { backupInfo, makeBackup, parseBackup, restoreBackup, type Backup } from './backup.js'
import { dropImport, importResult, importStatus, resumeImport, startImport } from './importall.js'
import { parseLibrary, type ForeignLibrary } from './libraryfile.js'
import { clearRecent, recentInfo, setRecentLimit } from './audiocache.js'
import { getCookie, getCookieInfo, setCookie } from './auth.js'
import { cancelLogin, giveLogin, loginState, startLogin } from './loginlink.js'
import { relayErrorText } from './relay.js'
import QRCode from 'qrcode'
import { allowedOrigin, guard, locked } from './guard.js'
import { podcastShow } from './podcast.js'
import { blendStatus, joinBlend, startBlend, type Taste } from './blend.js'
import { addFriend, friendsStatus, newFriendCode, sendHeart, shareDay, shareNow, shareWeek, type FriendTrack, type WeekShare } from './friends.js'
import { artworkOf, isPodcastShow, text, toCollection, upscale, toMood, toShelf, toShelfItem, toTrack } from './normalize.js'
import { fixArtworks, preferSongCounterpart } from './artwork.js'
import { artistGenres } from './genre.js'
import { getPalette, loadPalette } from './palette.js'
import { keepData } from './shrink.js'
import { isValidKey, readState, writeState } from './store.js'
import { checkStream, getQuality, keptLoudness, prepareStream, probeQuality, proxyStream, resolveStream, setQuality, type Quality } from './stream.js'
import { translate } from './translate.js'
import { accountJoin, accountJoinCancel, ackSync, onCookieFromSync, adoptCreds, currentCreds, defaultDeviceName, myDeviceName, answerAccountRequest, beforeLocalWrite, leaveSync, refreshAccount, useAccountId, pairJoin, pairStart, sendCommand, setNowPlaying, setupSync, syncNow, syncStatus, takeCommands, updateSync } from './sync.js'
import { answerRequest, hostState, joinSession, leaveSession, sendToSession, sessionStatus, setPartySearcher, startParty, startSession } from './together.js'
import { lyricsFromAll, searchByLyrics, PROVIDER_NAMES, type LyricsProvider, type ProviderLyrics } from './lyrics.js'
import * as lastfm from './lastfm.js'
import { listCode, newListCode, pullOps, pushOps, type SharedOp } from './sharedlist.js'
import { recognizeFile, recognizeStatus, setRecognizeToken } from './recognize.js'
import { enforceLimits, enqueue, isOffline, listOffline, setOfflineSettings, offlineLoudness, offlineLyrics, offlineMime, removeOffline, serveOffline, setLyricsFetcher } from './offline.js'
import { getYT, resetYT } from './yt.js'
import { applyUpdate, apkProgress, checkUpdate, downloadApk, markBootHealthy } from './update.js'
import { importSpotify, importText } from './import.js'
import { announceTvs, listTvs, pairTv, removeTv, renameTv, trustedRequests, tvAllowed, tvByToken, TV_CORS } from './tv.js'
import { addUsage, clearCreatorKey, sendSurvey, setCreatorKey, setUsageEnabled, usageDashboard, usageStatus } from './telemetry.js'

type Node = any

const port = Number(process.env.PORT ?? 8787)
const app = new Hono()
// Nelle app: solo 127.0.0.1, Host locale, origine propria e chiave di sessione (guard.ts).
app.use('*', guard(port))
// CORS: aperto in sviluppo (LynxExplorer, dev server); nelle app solo la pagina servita dal motore.
const appCors = locked ? cors({ origin: (o) => (allowedOrigin(o, port) ? o : null), allowHeaders: ['Content-Type', 'x-deep-key'] }) : cors()
// /cast/… ha le sue intestazioni CORS (il ricevitore del Chromecast non è un'origine dell'app)
app.use('*', (c, next) => (c.req.path.startsWith('/cast/') || c.req.path.startsWith('/tv/') ? next() : appCors(c, next)))
if (process.env.LOG !== '0') app.use('/api/*', logger())

app.onError((err, c) => {
  console.error(`[${c.req.method} ${c.req.path}]`, err)
  return c.json({ error: err.message ?? 'errore' }, 502)
})

/**
 * Su Android il motore ascolta anche sulla rete locale, ma solo per il
 * Chromecast: da fuori del telefono si raggiunge unicamente /cast/<token>/…
 * (il token cambia a ogni avvio; il filtro è in guard.ts).
 */
const CAST_TOKEN = process.env.CAST_TOKEN
if (CAST_TOKEN) {
  if (!locked) {
    app.use('*', async (c, next) => {
      const addr = getConnInfo(c).remote.address ?? ''
      const local = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
      if (local || c.req.path.startsWith(`/cast/${CAST_TOKEN}/`) || c.req.path.startsWith('/tv/')) return next()
      return c.text('forbidden', 403)
    })
  }
  // il ricevitore di Google è una pagina web: può chiedere con CORS (e un preflight per Range)
  const CAST_CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
  }
  app.options(`/cast/${CAST_TOKEN}/:videoId`, () => new Response(null, { status: 204, headers: { ...CAST_CORS, 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' } }))
  app.get(`/cast/${CAST_TOKEN}/:videoId`, async (c) => {
    const id = c.req.param('videoId')
    const range = c.req.header('range')
    // Il Chromecast riceve AAC (l'app dichiara audio/mp4): prima il file scaricato
    // se è AAC, poi lo stream AAC (due tentativi: YouTube a volte rifiuta il
    // primo), solo alla fine un altro formato o il file scaricato qualunque sia.
    let res: Response | null = null
    const offline = offlineMime(id) === 'audio/mp4' ? serveOffline(id, range) : null
    if (offline) res = offline
    for (let i = 0; !res && i < 2; i++) {
      try {
        const r = await proxyStream(id, range, true)
        if (r.status !== 502) res = r
      } catch {
        /* riprova */
      }
    }
    if (!res) {
      try {
        res = serveOffline(id, range) ?? (await proxyStream(id, range, false))
      } catch (err) {
        console.warn(`[cast] ${id}:`, err instanceof Error ? err.message : err)
        res = new Response('stream non disponibile', { status: 502 })
      }
    }
    for (const [k, v] of Object.entries(CAST_CORS)) res.headers.set(k, v)
    return res
  })
}

app.get('/health', (c) => c.json({ ok: true }))

/* ------------------------------------------------------------------------ TV */

/**
 * Deep sulla TV (tv.ts): la TV abbinata raggiunge dalla rete di casa solo
 * /tv/<chiave>/…: l'audio (AAC, come il Chromecast) e le API in lettura.
 */
app.options('/tv/:token/*', () => new Response(null, { status: 204, headers: TV_CORS }))
app.all('/tv/:token/*', async (c) => {
  const token = c.req.param('token')
  const tv = tvByToken(token)
  if (!tv) return c.json({ error: 'TV non abbinata' }, 401, TV_CORS)
  const rest = c.req.path.slice(`/tv/${token}`.length)
  if (rest === '/ping') return c.json({ ok: true, name: tv.name }, 200, TV_CORS)
  const stream = /^\/stream\/([\w-]{6,24})$/.exec(rest)
  let res: Response
  if (stream) {
    const id = stream[1]
    const range = c.req.header('range')
    try {
      res = serveOffline(id, range) ?? (await proxyStream(id, range, true))
      if (res.status === 502) res = await proxyStream(id, range, false)
    } catch (err) {
      console.warn(`[tv] stream ${id}:`, err instanceof Error ? err.message : err)
      res = new Response('stream non disponibile', { status: 502 })
    }
  } else if (tvAllowed(c.req.method, rest)) {
    const inner = new Request(`http://127.0.0.1:${port}${rest}${new URL(c.req.url).search}`, {
      method: c.req.method,
      headers: { 'content-type': c.req.header('content-type') ?? 'application/json' },
      body: c.req.method === 'POST' ? await c.req.text() : undefined,
    })
    trustedRequests.add(inner)
    res = await app.fetch(inner, c.env)
  } else {
    return c.json({ error: 'non disponibile sulla TV' }, 403, TV_CORS)
  }
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(TV_CORS)) out.headers.set(k, v)
  return out
})

/* ------------------------------------------------------- modalità Natale */

/**
 * Playlist delle feste per la sezione «Natale su Deep» in Home (solo dall'8
 * dicembre al 6 gennaio, lo decide l'app). Si riusa la ricerca: poche
 * richieste, tenute in cache 12 ore.
 */
const CHRISTMAS_QUERIES = ['canzoni di natale', 'christmas hits', 'natale italiano', 'christmas jazz', 'christmas pop classics']
app.get('/api/christmas', async (c) => {
  const data = await cached('christmas', 12 * HOUR, async () => {
    const seen = new Set<string>()
    const out: CollectionCard[] = []
    for (const q of CHRISTMAS_QUERIES) {
      const req = new Request(`http://127.0.0.1:${port}/api/search?q=${encodeURIComponent(q)}`)
      trustedRequests.add(req)
      try {
        const r = (await (await app.fetch(req, c.env)).json()) as SearchResults
        for (const p of (r.playlists ?? []).slice(0, 3)) {
          if (seen.has(p.id)) continue
          seen.add(p.id)
          out.push(p)
        }
      } catch {
        /* una ricerca non riuscita: restano le altre */
      }
    }
    // senza risultati non si tiene in cache: si riprova alla prossima apertura
    if (!out.length) throw new Error('playlist di Natale non disponibili')
    return { playlists: out.slice(0, 12) }
  })
  return c.json(data)
})

app.get('/api/tv', (c) => c.json(listTvs()))
type TvBody = { code?: string; ip?: string; id?: string; name?: string }
const tvBody = (c: { req: { json: <T>() => Promise<T> } }) => c.req.json<TvBody>().catch(() => ({}) as TvBody)
app.post('/api/tv/pair', async (c) => {
  const b = await tvBody(c)
  return c.json(await pairTv(b.code ?? '', b.ip, port))
})
app.post('/api/tv/remove', async (c) => c.json(removeTv((await tvBody(c)).id ?? '')))
app.post('/api/tv/rename', async (c) => {
  const b = await tvBody(c)
  return c.json(renameTv(b.id ?? '', b.name ?? ''))
})
app.post('/api/tv/announce', async (c) => c.json(await announceTvs((await tvBody(c)).ip, port)))

/**
 * Caratteri dell'interfaccia (titoli): l'app li registra con lynx.addFont.
 * Cercati accanto all'interfaccia web (Mac/iOS), accanto al motore (Android)
 * o in shared/fonts durante lo sviluppo.
 */
const FONT_DIRS = [
  process.env.WEB_DIR && path.join(process.env.WEB_DIR, 'fonts'),
  process.argv[1] && path.dirname(process.argv[1]),
  path.resolve('../shared/fonts'),
].filter(Boolean) as string[]
app.get('/fonts/:file', (c) => {
  const file = c.req.param('file')
  if (!/^[a-z0-9-]+\.ttf$/.test(file)) return c.text('non trovato', 404)
  for (const dir of FONT_DIRS) {
    const p = path.join(dir, file)
    if (existsSync(p)) {
      return c.body(readFileSync(p), 200, { 'Content-Type': 'font/ttf', 'Cache-Control': 'public, max-age=31536000' })
    }
  }
  return c.text('non trovato', 404)
})

/**
 * Interfaccia web (Mac / iOS): il motore serve la shell di Lynx for Web da
 * /app/, così pagina e API stanno sulla stessa origine (niente CORS né mixed
 * content). WEB_DIR = cartella con index.html, static/ e main.web.bundle.
 */
const WEB_DIR = process.env.WEB_DIR
if (WEB_DIR) {
  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png',
    '.svg': 'image/svg+xml', '.bundle': 'application/octet-stream',
  }
  const serve = (rel: string) => {
    const file = path.normalize(path.join(WEB_DIR, rel || 'index.html'))
    if (!file.startsWith(path.normalize(WEB_DIR)) || !existsSync(file) || !statSync(file).isFile()) return null
    return new Response(readFileSync(file), {
      headers: { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' },
    })
  }
  app.get('/app', (c) => c.redirect('/app/' + new URL(c.req.url).search))
  app.get('/app/*', (c) => serve(decodeURIComponent(c.req.path.replace(/^\/app\/?/, ''))) ?? c.text('non trovato', 404))
}

/* ------------------------------------------------------------------ helpers */

/** Cerca ricorsivamente i nodi "shelf" in una risposta /browse generica. */
function collectSections(root: Node, out: Node[] = [], depth = 0): Node[] {
  if (!root || depth > 8 || typeof root !== 'object') return out
  // youtubei.js avvolge i risultati in SuperParsedResult: va "scartato".
  if (!root.type && typeof root.item === 'function') {
    let inner: Node
    try {
      inner = root.item()
    } catch {
      try {
        inner = root.array()
      } catch {
        return out
      }
    }
    return collectSections(inner, out, depth + 1)
  }
  if (Array.isArray(root)) {
    for (const n of root) collectSections(n, out, depth + 1)
    return out
  }
  const t = root.type
  if (t === 'MusicCarouselShelf' || t === 'MusicShelf' || t === 'MusicImmersiveCarouselShelf') {
    out.push(root)
    return out
  }
  if (t === 'Grid' && Array.isArray(root.items)) {
    out.push({ header: root.header, title: root.header?.title, contents: root.items })
    return out
  }
  for (const k of ['contents', 'content', 'tabs', 'sections', 'items', 'section_list']) {
    if (root[k]) collectSections(root[k], out, depth + 1)
  }
  return out
}

const shelvesOf = (sections: Node[]): Shelf[] => {
  const seen = new Set<string>()
  return sections
    .map(toShelf)
    .filter((s): s is Shelf => !!s)
    .map((s) => {
      let id = s.id
      for (let i = 2; seen.has(id); i++) id = `${s.id}-${i}`
      seen.add(id)
      return { ...s, id }
    })
}

/** Brani delle sezioni (esclusi i caroselli di video, che restano 16:9). */
const withCovers = async (tracks: Track[]) => {
  await fixArtworks(tracks, 80)
  return tracks
}

const shelfTracks = (shelves: Shelf[]): Track[] =>
  shelves
    .filter((s) => s.layout !== 'videos')
    .flatMap((s) => s.items.flatMap((i) => (i.type === 'track' ? [i.track] : [])))

function runsToArtists(t: Node) {
  const runs: Node[] = t?.runs ?? []
  const artists = runs
    .filter((r) => r.text && !/^\s*(•|&|,|e|and|x)\s*$/i.test(r.text))
    .map((r) => ({ name: r.text.trim(), id: r.endpoint?.payload?.browseId as string | undefined }))
  return artists.length ? artists : text(t) ? [{ name: text(t) }] : []
}

/* --------------------------------------------------------------------- home */

app.get('/api/home', async (c) => {
  const data = await cached('home', 15 * MIN, async (): Promise<HomeFeed> => {
    const yt = await getYT()
    let feed: Node = await yt.music.getHomeFeed()
    const chips: Node[] = feed.header?.chips ?? []
    const sections: Node[] = [...(feed.sections ?? [])]
    // Alcune continuazioni per avere più sezioni (Quick picks, mix, nuove uscite…)
    for (let i = 0; i < 3 && feed.has_continuation; i++) {
      try {
        feed = await feed.getContinuation()
        sections.push(...(feed.sections ?? []))
      } catch {
        break
      }
    }
    // Da ospite la home di YT Music è scarna e variabile: la arricchiamo con
    // le sezioni di Explore (Tendenze, Nuovi video…) che non siano già presenti.
    try {
      const ex: Node = await yt.music.getExplore()
      const titles = new Set(sections.map((s) => text(s.header?.title).toLowerCase()))
      for (const s of ex.sections ?? []) {
        const title = text(s.header?.title).toLowerCase()
        if (s.contents?.[0]?.type === 'MusicNavigationButton' || titles.has(title)) continue
        titles.add(title)
        sections.push(s)
      }
    } catch {
      /* explore facoltativo */
    }
    const moods = chips.map((ch: Node, i: number) => toMood({ title: ch.text, endpoint: ch.endpoint }, i)).filter(Boolean) as MoodChip[]
    const shelves = shelvesOf(sections)
    await fixArtworks(shelfTracks(shelves), 90)
    return { shelves, moods }
  })
  return c.json(data)
})

app.get('/api/explore', async (c) => {
  const data = await cached('explore', 30 * MIN, async (): Promise<ExploreFeed> => {
    const yt = await getYT()
    const ex: Node = await yt.music.getExplore()
    const out: ExploreFeed = { newReleases: [], moods: [], trending: [] }
    for (const s of ex.sections ?? []) {
      const contents: Node[] = s.contents ?? []
      if (contents[0]?.type === 'MusicNavigationButton') {
        out.moods = contents.map(toMood).filter(Boolean) as MoodChip[]
      } else if (contents[0]?.type === 'MusicResponsiveListItem' && !out.trending.length) {
        out.trending = contents.map((n) => toTrack(n)).filter(Boolean) as Track[]
        await fixArtworks(out.trending)
      } else if (!out.newReleases.length) {
        out.newReleases = contents.map(toCollection).filter(Boolean) as CollectionCard[]
      }
    }
    return out
  })
  return c.json(data)
})

/**
 * Nuove uscite degli artisti indicati: album e singoli di quest'anno (o
 * dell'anno scorso, a gennaio) dalle loro pagine, più quelli delle «Nuove
 * uscite» di YouTube Music che li citano. Dal più recente.
 */
/** Nuove uscite degli artisti indicati (album e singoli dell'anno), dalla più fresca. */
async function findReleases(artists: { id: string; name: string }[]): Promise<{ items: (CollectionCard & { artist: string })[] }> {
  const key = artists.map((a) => a.id).sort().join(',')
  const data = await cached(`releases:${key}`, 6 * HOUR, async () => {
    const yt = await getYT()
    const year = new Date().getFullYear()
    const years = new Set([String(year), ...(new Date().getMonth() === 0 ? [String(year - 1)] : [])])
    const out: (CollectionCard & { artist: string; fresh: number })[] = []
    // 1) «Nuove uscite» di YouTube Music che citano i tuoi artisti
    try {
      const ex: Node = await yt.music.getExplore()
      const names = artists.map((a) => a.name.toLowerCase())
      for (const s of ex.sections ?? []) {
        for (const n of s.contents ?? []) {
          const card = toCollection(n)
          if (!card || card.kind !== 'album') continue
          const sub = (card.subtitle ?? '').toLowerCase()
          const who = names.findIndex((x) => x && sub.includes(x))
          if (who >= 0) out.push({ ...card, artist: artists[who].name, fresh: 2 })
        }
      }
    } catch {
      /* facoltativo */
    }
    // 2) pagine degli artisti: album e singoli dell'anno
    await Promise.all(
      artists.map(async (a) => {
        try {
          const artist: Node = await yt.music.getArtist(a.id)
          const name = text(artist.header?.title) || a.name
          for (const sh of shelvesOf(artist.sections ?? [])) {
            for (const it of sh.items) {
              if (it.type !== 'collection' || it.collection.kind !== 'album') continue
              const yrs = (it.collection.subtitle ?? '').match(/\b(19|20)\d{2}\b/g) ?? []
              if (yrs.some((y) => years.has(y))) out.push({ ...it.collection, subtitle: `${it.collection.subtitle?.replace(/\s*•?\s*(19|20)\d{2}\s*$/, '') || 'Album'} · ${name}`, artist: name, fresh: 1 })
            }
          }
        } catch {
          /* artista non disponibile */
        }
      }),
    )
    const seen = new Set<string>()
    const items = out
      .sort((x, y) => y.fresh - x.fresh)
      .filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
      .slice(0, 20)
      .map(({ fresh: _f, ...card }) => card)
    return { items }
  })
  return data
}

app.post('/api/releases', async (c) => {
  const body = await c.req.json<{ artists?: { id?: string; name?: string }[] }>().catch(() => ({ artists: [] }))
  const artists = (body.artists ?? []).filter((a) => a?.id?.startsWith('UC')).slice(0, 12) as { id: string; name: string }[]
  if (!artists.length) return c.json({ items: [] })
  return c.json(await findReleases(artists))
})

/**
 * Riassunto per la notifica del venerdì (la chiede l'app Android anche a
 * interfaccia chiusa): uscite non ancora viste degli artisti che ascolti.
 * Quelle annunciate si segnano come viste, così l'app non le ripete.
 */
app.get('/api/releases/digest', async (c) => {
  const prefs = (await readState('prefs')) as { notifyReleases?: boolean } | null
  if (prefs?.notifyReleases === false) return c.json({ count: 0 })
  const artists = ((await readState('releaseArtists')) as { id: string; name: string }[] | null) ?? []
  const seen = new Set(((await readState('releasesSeen')) as string[] | null) ?? [])
  if (!artists.length || !seen.size) return c.json({ count: 0 })
  const { items } = await findReleases(artists.filter((a) => a?.id?.startsWith('UC')).slice(0, 12))
  const fresh = items.filter((i) => !seen.has(i.id))
  if (!fresh.length) return c.json({ count: 0 })
  for (const i of fresh) seen.add(i.id)
  await writeState('releasesSeen', [...seen].slice(-500))
  const first = fresh[0]
  return c.json({
    count: fresh.length,
    title: fresh.length === 1 ? `Nuova uscita di ${first.artist}` : `${fresh.length} nuove uscite dai tuoi artisti`,
    text: fresh.length === 1 ? first.title : fresh.slice(0, 3).map((i) => `${i.artist}: ${i.title}`).join(' · '),
    link: fresh.length === 1 ? `deepmusic://album/${first.id}` : 'deepmusic://open/home',
  })
})

app.get('/api/mood/:id', async (c) => {
  const browseId = c.req.param('id')
  const params = c.req.query('params')
  const data = await cached(`mood:${browseId}:${params}`, HOUR, async () => {
    const yt = await getYT()
    const res: Node = await yt.actions.execute('/browse', { browseId, params, client: 'YTMUSIC', parse: true })
    const title = text(res.header?.title ?? res.header?.item?.()?.title)
    const shelves = shelvesOf(collectSections(res.contents))
    await fixArtworks(shelfTracks(shelves))
    return { title, shelves }
  })
  return c.json(data)
})

/* ------------------------------------------------------------------- search */

app.get('/api/suggest', async (c) => {
  const q = (c.req.query('q') ?? '').trim()
  if (!q) return c.json({ queries: [], items: [] })
  const data = await cached(`suggest:${q.toLowerCase()}`, 10 * MIN, async () => {
    const yt = await getYT()
    const sections: Node[] = await yt.music.getSearchSuggestions(q)
    const queries: string[] = []
    const items: ShelfItem[] = []
    for (const s of sections) {
      for (const n of s.contents ?? []) {
        if (n.type === 'SearchSuggestion') queries.push(text(n.suggestion))
        else {
          const it = toShelfItem(n)
          if (it) items.push(it)
        }
      }
    }
    return { queries: queries.filter(Boolean).slice(0, 8), items: items.slice(0, 5) }
  })
  return c.json(data)
})

/** canzoni che contengono una frase del testo, già pronte da riprodurre */
app.get('/api/search/lyrics', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 200)
  if (q.length < 8) return c.json({ results: [] })
  const data = await cached(`lyricsearch:${q.toLowerCase()}`, HOUR, async () => {
    const found = await searchByLyrics(q)
    const yt = await getYT()
    const results = (
      await Promise.all(
        found.map(async (f) => {
          try {
            const res: Node = await yt.music.search(`${f.title} ${f.artist}`, { type: 'song' })
            const node = res.contents?.flatMap((s: Node) => s.contents ?? [])[0]
            const track = node ? toTrack(node) : null
            return track ? { track, line: f.line } : null
          } catch {
            return null
          }
        }),
      )
    ).filter(Boolean) as { track: Track; line: string }[]
    const seen = new Set<string>()
    const unique = results.filter((r) => (seen.has(r.track.id) ? false : (seen.add(r.track.id), true)))
    await fixArtworks(unique.map((r) => r.track))
    return { results: unique }
  })
  return c.json(data)
})

app.get('/api/search', async (c) => {
  const q = (c.req.query('q') ?? '').trim()
  if (!q) return c.json({ error: 'q mancante' }, 400)
  const data = await cached(`search:${q.toLowerCase()}`, 30 * MIN, async (): Promise<SearchResults> => {
    const yt = await getYT()
    // La ricerca generica omette spesso artista/album dei brani: quella filtrata
    // per "song" li ha completi, quindi le facciamo in parallelo.
    const [res, songsRes, artistsRes]: Node[] = await Promise.all([
      yt.music.search(q),
      yt.music.search(q, { type: 'song' }).catch(() => null),
      // un errore passeggero qui nascondeva gli artisti per 30 minuti: si riprova una volta
      yt.music.search(q, { type: 'artist' }).catch(() => yt.music.search(q, { type: 'artist' }).catch(() => null)),
    ])
    const out: SearchResults = { query: q, songs: [], videos: [], albums: [], artists: [], playlists: [] }
    const seen = new Set<string>()
    for (const s of songsRes?.contents ?? []) {
      for (const n of s.contents ?? []) {
        const t = toTrack(n)
        if (t && !seen.has(t.id)) {
          seen.add(t.id)
          out.songs.push(t)
        }
      }
    }
    const add = (n: Node) => {
      const it = toShelfItem(n)
      if (!it) return
      const key = it.type === 'track' ? it.track.id : it.collection.id
      if (seen.has(key)) return
      seen.add(key)
      // i video musicali non si mostrano (Deep per ora è solo musica)
      if (it.type === 'track') {
        if (!it.track.isVideo) out.songs.push(it.track)
      } else if (it.collection.kind === 'album') out.albums.push(it.collection)
      else if (it.collection.kind === 'artist') out.artists.push(it.collection)
      else out.playlists.push(it.collection)
    }
    for (const s of (res.contents ?? []) as Node[]) {
      if (s.type === 'MusicCardShelf') {
        const ep = s.on_tap?.payload ?? s.title?.endpoint?.payload ?? s.title?.runs?.[0]?.endpoint?.payload
        if (ep?.videoId) {
          const track = toTrack({ ...s, video_id: ep.videoId, item_type: 'song' })
          if (track) out.top = { type: 'track', track }
        } else if (ep?.browseId) {
          const col = toCollection({ id: ep.browseId, title: s.title, subtitle: s.subtitle, thumbnail: s.thumbnail })
          if (col) out.top = { type: 'collection', collection: col }
        }
      }
      for (const n of s.contents ?? []) add(n)
    }
    // Artisti: quelli della ricerca filtrata (ordinati da YouTube per rilevanza)
    // e, in cima, l'artista in evidenza. Gli omonimi poco seguiti e i profili
    // dei canali (non sono artisti musicali) restano in fondo.
    for (const sec of (artistsRes?.contents ?? []) as Node[]) for (const n of sec.contents ?? []) add(n)
    // Confronto tra nomi senza accenti e maiuscole, valido per ogni alfabeto
    // (prima il cirillico, il giapponese ecc. diventavano stringhe vuote e
    // gli artisti venivano scartati come «omonimi»).
    const norm = (v: string) => v.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '')
    // Gli artisti mostrati nei suggerimenti devono trovarsi anche nei risultati
    const fromSuggest = await yt.music
      .getSearchSuggestions(q)
      .then((secs: Node[]) => secs.flatMap((sec) => (sec.contents ?? []) as Node[]).filter((n) => n.type !== 'SearchSuggestion'))
      .catch(() => [] as Node[])
    for (const n of fromSuggest) {
      const it = toShelfItem(n)
      if (it?.type === 'collection' && it.collection.kind === 'artist') add(n)
    }
    const topArtist = out.top?.type === 'collection' && out.top.collection.kind === 'artist' ? out.top.collection : null
    const isProfile = (a: CollectionCard) => /^(profilo|profile|canale|channel)\b/i.test(a.subtitle ?? '')
    let artists = out.artists.filter((a) => !(topArtist && a.id !== topArtist.id && norm(a.title) === norm(topArtist.title)))
    artists = [...artists.filter((a) => !isProfile(a)), ...artists.filter(isProfile)]
    // il nome identico a quanto scritto viene prima di tutto il resto (stabile)
    const nq = norm(q)
    const exact = (a: CollectionCard) => norm(a.title) === nq && !isProfile(a)
    if (nq) artists = [...artists.filter(exact), ...artists.filter((a) => !exact(a))]
    if (topArtist) artists = [topArtist, ...artists.filter((a) => a.id !== topArtist.id)]
    out.artists = artists
    if (out.top?.type === 'track') await fixArtworks([out.top.track])
    return out
  })
  return c.json(data)
})

/* --------------------------------------------------------------- collections */

app.get('/api/album/:id', async (c) => {
  const id = c.req.param('id')
  const data = await persisted(`album:${id}`, 6 * HOUR, async (): Promise<CollectionDetail> => {
    const yt = await getYT()
    const album: Node = await yt.music.getAlbum(id)
    const h = album.header ?? {}
    const artwork = artworkOf(h, 1080)
    const subtitle = text(h.subtitle)
    const year = subtitle.match(/\b(19|20)\d{2}\b/)?.[0]
    const albumRef = { id, name: text(h.title) }
    const albumArtists = runsToArtists(h.strapline_text_one)
    const tracks = (album.contents ?? [])
      .map((n: Node) => toTrack(n, artworkOf(h)))
      .filter(Boolean)
      .map((t: Track) => ({
        ...t,
        artists: t.artists.length ? t.artists : albumArtists,
        album: t.album ?? albumRef,
        isVideo: undefined,
      })) as Track[]
    return {
      kind: 'album',
      id,
      title: text(h.title),
      subtitle,
      description: text(h.description?.description ?? h.description) || undefined,
      artwork,
      artists: albumArtists,
      year,
      meta: text(h.second_subtitle) || undefined,
      tracks,
      palette: await getPalette(artwork),
    }
  })
  return c.json(data)
})

app.get('/api/playlist/:id', async (c) => {
  const id = c.req.param('id')
  const data = await persisted(`playlist:${id}`, HOUR, async (): Promise<CollectionDetail> => {
    const yt = await getYT()
    if (isPodcastShow(id)) return podcastShow(yt, id)
    let pl: Node = await yt.music.getPlaylist(id)
    const h = pl.header ?? {}
    const items: Node[] = [...(pl.items ?? pl.contents ?? [])]
    for (let i = 0; i < 4 && pl.has_continuation; i++) {
      try {
        pl = await pl.getContinuation()
        items.push(...(pl.items ?? pl.contents ?? []))
      } catch {
        break
      }
    }
    const artwork = artworkOf(h, 1080) ?? artworkOf(items[0])
    return {
      kind: 'playlist',
      id,
      title: text(h.title),
      subtitle: text(h.subtitle) || undefined,
      description: text(h.description?.description ?? h.description) || undefined,
      artwork,
      artists: runsToArtists(h.strapline_text_one),
      meta: text(h.second_subtitle) || undefined,
      tracks: await withCovers(items.map((n) => toTrack(n)).filter(Boolean) as Track[]),
      palette: await getPalette(artwork),
    }
  })
  return c.json(data)
})

/* ------------------------------------------------------------ importazione */

/** Playlist, album o brano di Spotify da un link pubblico: brani abbinati su YouTube Music. */
app.get('/api/import/spotify', async (c) => {
  const url = c.req.query('url') ?? ''
  if (!url) return c.json({ error: 'url mancante' }, 400)
  try {
    return c.json(await importSpotify(url))
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : 'Importazione non riuscita' }, 400)
  }
})

/** Elenco di testo («Artista - Titolo» per riga). */
app.post('/api/import/text', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: string; title?: string }
  if (!body.text?.trim()) return c.json({ error: 'elenco vuoto' }, 400)
  try {
    return c.json(await importText(body.text, body.title))
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : 'Importazione non riuscita' }, 400)
  }
})

/* ------------------------------------ file: libreria di altri servizi e copie */

/**
 * File scelto dall'utente. Su Android lo copia l'app nella cartella temporanea
 * (?file=nome); su computer e iPhone la pagina manda direttamente i byte.
 */
const TMP = process.env.TMPDIR ?? tmpdir()
let picked: { library?: ForeignLibrary; backup?: Backup } = {}
app.post('/api/files/open', async (c) => {
  const file = c.req.query('file')
  const name = c.req.query('name') ?? file ?? ''
  try {
    let buf: Buffer
    if (file) {
      if (!/^import-[\w.-]+$/.test(file) || file.includes('..')) return c.json({ error: 'File non valido' }, 400)
      const full = path.join(TMP, file)
      buf = await readFile(full)
      await rm(full, { force: true })
    } else buf = Buffer.from(await c.req.arrayBuffer())
    if (!buf.length) return c.json({ error: 'Il file è vuoto' }, 400)
    const backup = buf[0] === 0x7b ? parseBackup(buf.toString('utf8')) : null
    if (backup) {
      picked = { backup }
      return c.json({ kind: 'backup', ...backupInfo(backup) })
    }
    const library = parseLibrary(name, buf)
    picked = { library }
    return c.json({
      kind: 'library',
      playlists: library.playlists.length,
      tracks: library.playlists.reduce((n, p) => n + p.tracks.length, 0),
      liked: library.liked.length,
      saved: library.albums.length + library.artists.length,
    })
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : 'File non leggibile' }, 400)
  }
})

app.post('/api/import/library', (c) => {
  if (!picked.library) return c.json({ error: 'Scegli prima il file' }, 400)
  const st = startImport(picked.library)
  picked = {}
  return c.json(st)
})
app.get('/api/import/library', (c) => c.json(importStatus()))
app.get('/api/import/library/result', (c) => c.json(importResult() ?? { error: 'non ancora pronta' }, importResult() ? 200 : 409))
app.delete('/api/import/library', (c) => c.json(dropImport()))

/** Copia di sicurezza: su Android un file da salvare dove vuoi, altrove si scarica. */
app.post('/api/backup', async (c) => {
  const b = await makeBackup()
  // data del posto in cui sei, non UTC
  const d = new Date()
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  const name = `Deep-copia-${day}.json`
  await mkdir(TMP, { recursive: true })
  await writeFile(path.join(TMP, name), JSON.stringify(b))
  return c.json({ name, ...backupInfo(b) })
})
app.get('/api/backup', async (c) => c.json(await makeBackup()))
app.post('/api/backup/restore', async (c) => {
  if (!picked.backup) return c.json({ error: 'Scegli prima il file' }, 400)
  const b = picked.backup
  picked = {}
  await restoreBackup(b, async (k, v) => writeState(k, await beforeLocalWrite(k, v)))
  return c.json({ ok: true })
})

/** Numero tra "•" e "ascoltatori" nel sottotitolo del risultato artista ("36,2 Mln"). */
async function monthlyListeners(artistId: string, name: string): Promise<string | undefined> {
  try {
    const yt = await getYT()
    const res: Node = await yt.music.search(name, { type: 'artist' })
    for (const sec of (res?.contents ?? []) as Node[]) {
      for (const n of (sec.contents ?? []) as Node[]) {
        if ((n.id ?? n.endpoint?.payload?.browseId) !== artistId) continue
        const sub = text(n.subtitle)
        const m = sub.match(/([\d][\d.,\u00a0 ]*(?:\s?(?:K|M|Mln|Mld|B))?)\s+(?:ascoltatori|monthly listeners|listeners)/i)
        return m ? m[1].trim().replace(/\u00a0/g, ' ') : undefined
      }
    }
  } catch {
    /* le statistiche sono un di più */
  }
  return undefined
}

/** 8788871 → "8,8 Mln" (italiano). */
function compactCount(n: number): string {
  const f = (v: number, unit: string) => `${v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2).replace(/\.?0+$/, '').replace('.', ',')} ${unit}`
  if (n >= 1e9) return f(n / 1e9, 'Mld')
  if (n >= 1e6) return f(n / 1e6, 'Mln')
  if (n >= 1e3) return f(n / 1e3, 'K')
  return String(n)
}

/** Info di un brano: riproduzioni su YouTube Music e dati per aprirlo da un link condiviso. */
/**
 * Crediti dalla descrizione automatica dei brani "audio" ufficiali
 * («Provided to YouTube by …», «℗ …», «Composer: …»). Se non c'è niente di
 * riconoscibile ritorna undefined: l'app mostra solo quello che c'è.
 */
function parseCredits(desc: string): TrackCredits | undefined {
  if (!desc) return undefined
  const out: TrackCredits = {}
  const roles: Array<{ role: string; names: string }> = []
  const seen = new Set<string>()
  for (const raw of desc.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    let m = /^Provided to YouTube by\s+(.+)$/i.exec(line)
    if (m) { out.distributor = m[1].trim(); continue }
    m = /^[℗©]\s*(.+)$/.exec(line)
    if (m) { out.rights = out.rights ?? line; continue }
    m = /^Released on:\s*(.+)$/i.exec(line)
    if (m) { out.released = m[1].trim(); continue }
    m = /^([A-Za-z][A-Za-z &/-]{2,40}):\s*(.+)$/.exec(line)
    if (m && /(compos|lyric|writ|produc|arrang|mix|master|engineer|perform|vocal|guitar|bass|drum|piano|keyboard|record|author|conduct|featur)/i.test(m[1])) {
      const key = `${m[1].toLowerCase()}|${m[2].toLowerCase()}`
      if (!seen.has(key)) { seen.add(key); roles.push({ role: m[1].trim(), names: m[2].trim() }) }
    }
  }
  if (roles.length) out.roles = roles.slice(0, 16)
  return out.distributor || out.rights || out.released || out.roles ? out : undefined
}

app.get('/api/track/:id', async (c) => {
  const id = c.req.param('id')
  const data = await cached(`track:${id}`, 6 * HOUR, async () => {
    const yt = await getYT()
    const info: Node = await yt.music.getInfo(id)
    const b = info.basic_info ?? {}
    const track: Track = {
      id,
      title: text(b.title),
      artists: b.channel_id ? [{ id: b.channel_id, name: text(b.author).replace(/ - Topic$/, '') }] : b.author ? [{ name: text(b.author) }] : [],
      duration: b.duration || undefined,
      artwork: upscale(b.thumbnail?.[0]?.url),
    }
    await fixArtworks([track])
    const views = typeof b.view_count === 'number' ? b.view_count : undefined
    const credits = parseCredits(typeof b.short_description === 'string' ? b.short_description : '')
    return { track, views, viewsLabel: views != null ? compactCount(views) : undefined, likes: b.like_count || undefined, credits }
  })
  return c.json(data)
})

app.get('/api/artist/:id', async (c) => {
  const id = c.req.param('id')
  const data = await persisted(`artist:${id}`, 6 * HOUR, async (): Promise<ArtistDetail> => {
    const yt = await getYT()
    const artist: Node = await yt.music.getArtist(id)
    const h = artist.header ?? {}
    const sections: Node[] = artist.sections ?? []
    const songsShelf = sections.find((s) => s.type === 'MusicShelf')
    const artwork = artworkOf(h, 1080)
    const topTracks = (songsShelf?.contents ?? []).map((n: Node) => toTrack(n)).filter((t: Track | null): t is Track => !!t && !t.isVideo)
    const shelves = shelvesOf(sections.filter((s) => s !== songsShelf))
    await fixArtworks([...topTracks, ...shelfTracks(shelves)])
    const name = text(h.title)
    return {
      id,
      monthlyListeners: await monthlyListeners(id, name),
      name,
      artwork,
      description: text(h.description) || undefined,
      subscribers: text(h.subscription_button?.subscriber_count_text) || undefined,
      topTracks,
      shelves,
      palette: await getPalette(artwork),
    }
  })
  return c.json(data)
})

/* ---------------------------------------------------- recommendations/radio */

app.get('/api/radio/:videoId', async (c) => {
  const videoId = c.req.param('videoId')
  const data = await cached(`radio:${videoId}`, 30 * MIN, async () => {
    const yt = await getYT()
    const up: Node = await yt.music.getUpNext(videoId, true)
    const tracks = (up.contents ?? []).map((n: Node) => toTrack(preferSongCounterpart(n))).filter(Boolean) as Track[]
    await fixArtworks(tracks)
    return { title: text(up.title) || 'Radio', tracks }
  })
  return c.json(data)
})

app.get('/api/related/:videoId', async (c) => {
  const videoId = c.req.param('videoId')
  const data = await cached(`related:${videoId}`, HOUR, async () => {
    const yt = await getYT()
    const rel: Node = await yt.music.getRelated(videoId)
    const sections = Array.isArray(rel) ? rel : (rel.contents ?? rel.sections ?? [])
    const shelves = shelvesOf(collectSections(sections))
    await fixArtworks(shelfTracks(shelves))
    return { shelves }
  })
  return c.json(data)
})

/**
 * Testo del brano da più fonti (LRCLIB, Musixmatch, NetEase, YouTube Music).
 * ?title=&artist=&duration= servono alla ricerca; ?source= sceglie una fonte
 * precisa, altrimenti vince il primo testo sincronizzato. `providers` elenca
 * le fonti che hanno un testo, per poter passare dall'una all'altra.
 */
type LyricsList = (ProviderLyrics & { credit?: string })[]
/** Tutti i testi trovati per un brano (LRCLIB e gli altri, più quello di YouTube Music). */
async function fetchLyrics(videoId: string, title: string, artist: string, duration?: number): Promise<LyricsList> {
  const [found, yt] = await Promise.all([
    lyricsFromAll({ title, artist, duration }).catch(() => [] as ProviderLyrics[]),
    getYT()
      .then((y) => y.music.getLyrics(videoId))
      .then((l: Node) => ({ text: text(l?.description), footer: text(l?.footer) || undefined }))
      .catch(() => ({ text: '', footer: undefined as string | undefined })),
  ])
  const list = [...found]
  if (yt.text.trim()) list.push({ provider: 'youtube', lines: [], plain: yt.text, credit: yt.footer } as ProviderLyrics & { credit?: string })
  return list as (ProviderLyrics & { credit?: string })[]
}
// i brani scaricati si portano dietro il testo
setLyricsFetcher((t) => fetchLyrics(t.id, t.title, t.artists.map((a) => a.name).join(', '), t.duration))

app.get('/api/lyrics/:videoId', async (c) => {
  const videoId = c.req.param('videoId')
  const title = c.req.query('title') ?? ''
  const artist = c.req.query('artist') ?? ''
  const duration = Number(c.req.query('duration')) || undefined
  const want = c.req.query('source') as LyricsProvider | undefined
  // brano scaricato: il testo salvato con l'audio vale anche senza rete
  const all = offlineLyrics<LyricsList>(videoId) ?? (await cached(`lyrics2:${videoId}`, 24 * HOUR, () => fetchLyrics(videoId, title, artist, duration)))
  const providers = all
    .filter((r) => r.lines.length || r.plain)
    .map((r) => ({ id: r.provider, name: PROVIDER_NAMES[r.provider], synced: r.lines.length > 0 }))
  const pick =
    (want && all.find((r) => r.provider === want && (r.lines.length || r.plain))) ||
    all.find((r) => r.lines.length) ||
    all.find((r) => r.plain) ||
    null
  if (!pick) return c.json({ text: '', providers, instrumental: all.some((r) => r.instrumental) || undefined })
  const name = PROVIDER_NAMES[pick.provider]
  if (pick.lines.length) {
    return c.json({
      text: pick.lines.map((l) => l.text).join('\n'),
      synced: pick.lines,
      source: `Testo sincronizzato: ${name}`,
      provider: pick.provider,
      providers,
    })
  }
  return c.json({ text: pick.plain ?? '', source: pick.credit || `Testo: ${name}`, provider: pick.provider, providers })
})

/* ------------------------------------------------------ mix con un amico */
app.post('/api/blend/start', async (c) => {
  const body = await c.req.json<Omit<Taste, 'role'>>().catch(() => null)
  if (!body || !Array.isArray(body.tracks)) return c.json({ error: 'Richiesta non valida' }, 400)
  return c.json(await startBlend({ name: String(body.name ?? ''), tracks: body.tracks, artists: body.artists ?? [] }))
})
app.post('/api/blend/join', async (c) => {
  const body = await c.req.json<Omit<Taste, 'role'> & { code?: string }>().catch(() => null)
  if (!body || !Array.isArray(body.tracks)) return c.json({ error: 'Richiesta non valida' }, 400)
  return c.json(await joinBlend(body.code ?? '', { name: String(body.name ?? ''), tracks: body.tracks, artists: body.artists ?? [] }))
})
app.get('/api/blend/:code', async (c) => c.json(await blendStatus(c.req.param('code'))))

/* ------------------------------------------------ cosa ascoltano gli amici */
app.get('/api/friends/code', (c) => c.json({ code: newFriendCode() }))
app.post('/api/friends/now', async (c) => {
  const b = await c.req.json<{ code?: string; name?: string; track?: FriendTrack | null; playing?: boolean }>().catch(() => null)
  if (!b?.code) return c.json({ ok: false, error: 'Richiesta non valida' }, 400)
  return c.json(await shareNow(b.code, String(b.name ?? ''), b.track ?? null, !!b.playing))
})
app.post('/api/friends/add', async (c) => {
  const b = await c.req.json<{ code?: string; mine?: string | null; name?: string }>().catch(() => null)
  return c.json(await addFriend(b?.code ?? '', b?.mine ?? null, String(b?.name ?? '')))
})
app.post('/api/friends/status', async (c) => {
  const b = await c.req.json<{ codes?: string[]; mine?: string | null }>().catch(() => null)
  return c.json(await friendsStatus(Array.isArray(b?.codes) ? b!.codes : [], b?.mine ?? null))
})

/** Brano del giorno: { code, name, day: 'AAAA-MM-GG', track } */
app.post('/api/friends/day', async (c) => {
  const b = await c.req.json<{ code?: string; name?: string; day?: string; track?: FriendTrack }>().catch(() => null)
  if (!b?.code) return c.json({ ok: false, error: 'Richiesta non valida' }, 400)
  return c.json(await shareDay(b.code, String(b.name ?? ''), String(b.day ?? ''), b.track ?? null))
})
/** «Mi piace» al brano del giorno di un amico: { friend, mine, name, day, on } */
app.post('/api/friends/heart', async (c) => {
  const b = await c.req.json<{ friend?: string; mine?: string; name?: string; day?: string; on?: boolean }>().catch(() => null)
  if (!b?.friend || !b.mine) return c.json({ ok: false, error: 'Richiesta non valida' }, 400)
  return c.json(await sendHeart(b.friend, b.mine, String(b.name ?? ''), String(b.day ?? ''), !!b.on))
})
/** Classifica della settimana (solo chi partecipa): { code, name, week } */
app.post('/api/friends/week', async (c) => {
  const b = await c.req.json<{ code?: string; name?: string; week?: Partial<WeekShare> }>().catch(() => null)
  if (!b?.code || !b.week) return c.json({ ok: false, error: 'Richiesta non valida' }, 400)
  return c.json(await shareWeek(b.code, String(b.name ?? ''), b.week))
})

/* ------------------------------------------------------ ascolta insieme */
setPartySearcher(async (q) => {
  const yt = await getYT()
  const res: Node = await yt.music.search(q, { type: 'song' })
  const out: Track[] = []
  for (const s of res?.contents ?? []) for (const n of s.contents ?? []) {
    const t = toTrack(n)
    if (t && !t.isVideo) out.push(t)
  }
  return out
})
app.post('/api/together/start', async (c) => {
  const { name } = await c.req.json<{ name?: string }>().catch(() => ({ name: '' }))
  return c.json(startSession(name ?? ''))
})
app.post('/api/together/join', async (c) => {
  const { code, name } = await c.req.json<{ code?: string; name?: string }>().catch(() => ({ code: '', name: '' }))
  try {
    return c.json(joinSession(code ?? '', name ?? ''))
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400)
  }
})
app.post('/api/together/leave', (c) => c.json(leaveSession()))
app.post('/api/together/state', async (c) => c.json(hostState(await c.req.json().catch(() => ({})))))
app.post('/api/together/send', async (c) => c.json(sendToSession(await c.req.json().catch(() => ({})))))
/** Serata via QR: il QR porta gli amici su una pagina web dove cercano e propongono brani senza l'app. */
app.post('/api/together/qr', async (c) => {
  const p = startParty()
  if (!p) return c.json({ error: 'Nessuna sessione aperta' }, 400)
  const url = `https://maurodf0.github.io/deep-music/serata.html?c=${p.code}&n=${encodeURIComponent(p.name)}`
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 520, errorCorrectionLevel: 'M', color: { dark: '#0b0b10', light: '#ffffff' } })
  return c.json({ url, qr })
})
/** Chi conduce approva (ok) o rifiuta una richiesta degli ospiti: `track` è quello da mettere in coda. */
app.post('/api/together/request', async (c) => {
  const b = await c.req.json<{ id?: string; ok?: boolean }>().catch(() => ({}) as { id?: string; ok?: boolean })
  return c.json(answerRequest(String(b.id ?? ''), !!b.ok))
})
app.get('/api/together', (c) => c.json(sessionStatus(Number(c.req.query('after')) || 0)))

/** Traduzione di un testo (righe allineate). Body: { text, target } */
app.post('/api/translate', async (c) => {
  const { text, target } = await c.req.json<{ text?: string; target?: string }>()
  if (!text?.trim()) return c.json({ error: 'testo mancante' }, 400)
  const lang = /^[a-z]{2}(-[A-Z]{2})?$/.test(target ?? '') ? target! : 'it'
  return c.json(await translate(text.slice(0, 20000), lang))
})

/** Generi per artista. ?artists=Nome1~Titolo|Nome2 (titolo facoltativo, evita gli omonimi) */
app.get('/api/genres', async (c) => {
  const names = (c.req.query('artists') ?? '').split('|').map((s) => s.trim()).filter(Boolean)
  return c.json(await artistGenres(names))
})

/**
 * Copertina per la card di condivisione (Mac/iPhone): servita dalla stessa
 * origine della pagina, così il canvas può esportare l'immagine.
 */
const ART_HOSTS = /(^|\.)(googleusercontent\.com|ytimg\.com|ggpht\.com)$/
app.get('/api/art', async (c) => {
  let u: URL
  try {
    u = new URL(c.req.query('src') ?? '')
  } catch {
    return c.json({ error: 'indirizzo non valido' }, 400)
  }
  if (u.protocol !== 'https:' || !ART_HOSTS.test(u.hostname)) return c.json({ error: 'host non ammesso' }, 400)
  const r = await fetch(u)
  if (!r.ok) return c.json({ error: `copertina non disponibile (${r.status})` }, 502)
  return c.body(Buffer.from(await r.arrayBuffer()), 200, {
    'Content-Type': r.headers.get('content-type') ?? 'image/jpeg',
    'Cache-Control': 'private, max-age=86400',
  })
})

app.get('/api/palette', async (c) => {
  const src = c.req.query('src')
  if (!src) return c.json(await getPalette(undefined))
  // errore invece della palette neutra: l'app tiene il colore attuale e riprova
  try {
    return c.json(await loadPalette(src))
  } catch (err) {
    return c.json({ error: String((err as Error)?.message ?? err) }, 502)
  }
})

/* ------------------------------------------------------------------- stream */

app.get('/api/stream/:videoId', (c) => {
  const id = c.req.param('videoId')
  // ?aac=1: sempre AAC in MP4 (la card video copia l'audio senza ricodificarlo)
  if (c.req.query('aac') === '1') return proxyStream(id, c.req.header('range'), true)
  return serveOffline(id, c.req.header('range')) ?? proxyStream(id, c.req.header('range'))
})

/* ------------------------------------------------------------------ offline */

app.get('/api/offline', (c) => c.json(listOffline()))
/** Body: { tracks: Track[] } — scarica in coda (2 alla volta). */
app.post('/api/offline', async (c) => {
  const { tracks } = await c.req.json<{ tracks: Track[] }>()
  enqueue((tracks ?? []).filter((t) => t?.id))
  return c.json(listOffline())
})
/**
 * C'è una rete Wi-Fi o via cavo? Serve allo scarico automatico su iPhone e
 * computer (en0…); su Android lo dice la parte nativa.
 */
app.get('/api/offline/network', (c) => {
  const wifi = Object.entries(networkInterfaces()).some(
    ([name, addrs]) => !/^(pdp_ip|rmnet|ccmni|utun|tun|ppp|ipsec|bridge|awdl|llw|lo)/i.test(name) && (addrs ?? []).some((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')),
  )
  return c.json({ wifi })
})
/** Body: { limitMb?, cleanDays? } — regole dello spazio dei download. */
app.put('/api/offline/settings', async (c) => {
  setOfflineSettings(await c.req.json<{ limitMb?: number; cleanDays?: number }>())
  return c.json(listOffline())
})
app.post('/api/offline/remove', async (c) => {
  const { ids } = await c.req.json<{ ids: string[] }>()
  removeOffline(ids ?? [])
  return c.json(listOffline())
})

app.get('/api/stream/:videoId/info', async (c) => {
  const s = await resolveStream(c.req.param('videoId'))
  return c.json({ mime: s.mime, bitrate: s.bitrate, contentLength: s.contentLength, client: s.client, quality: getQuality() })
})

/**
 * Volume uniforme: di quanti dB il brano supera il riferimento di YouTube.
 * Usa la stessa risoluzione dello stream (nessuna richiesta in più); per i
 * brani offline il dato salvato al download.
 */
app.get('/api/stream/:videoId/check', async (c) => c.json({ result: await checkStream(c.req.param('videoId')) }))

app.get('/api/stream/:videoId/loudness', async (c) => {
  const id = c.req.param('videoId')
  const off = offlineLoudness(id)
  if (off !== null) return c.json({ loudnessDb: off ?? null })
  const mem = keptLoudness(id)
  if (mem !== undefined) return c.json({ loudnessDb: mem })
  try {
    const s = await resolveStream(id)
    return c.json({ loudnessDb: s.loudnessDb ?? null })
  } catch {
    return c.json({ loudnessDb: null })
  }
})

/** Memoria degli ultimi ascolti (audiocache.ts): spazio usato, limite, svuota. */
app.get('/api/recent', (c) => c.json(recentInfo()))
app.put('/api/recent', async (c) => c.json(setRecentLimit((await c.req.json<{ limitMb: number }>()).limitMb)))
app.delete('/api/recent', (c) => c.json(clearRecent()))

/** Il prossimo brano, o il primo di un album aperto: pronto prima del tocco. */
app.post('/api/stream/:videoId/prepare', async (c) => {
  const id = c.req.param('videoId')
  if (isOffline(id)) return c.json({ ok: true })
  return c.json({ ok: await prepareStream(id).then(() => true, () => false) })
})

/** Qualità audio del motore: standard | high | max (vale anche per Android Auto). */
app.get('/api/quality', async (c) => {
  // cambia con l'account: il login svuota la cache
  const available = await cached('quality:probe', 30 * MIN, probeQuality).catch(() => null)
  return c.json({ quality: getQuality(), available })
})
app.put('/api/quality', async (c) => {
  const { quality } = await c.req.json<{ quality: Quality }>()
  if (!['standard', 'high', 'max'].includes(quality)) return c.json({ error: 'qualità non valida' }, 400)
  setQuality(quality)
  return c.json({ quality: getQuality() })
})

/* -------------------------------------------------------------------- state */

app.get('/api/state/:key', async (c) => {
  const key = c.req.param('key')
  if (!isValidKey(key)) return c.json({ error: 'chiave non valida' }, 400)
  return c.json({ key, value: await readState(key) })
})

app.put('/api/state/:key', async (c) => {
  const key = c.req.param('key')
  if (!isValidKey(key)) return c.json({ error: 'chiave non valida' }, 400)
  let value: unknown = await c.req.json()
  // ascolti e libreria: un salvataggio quasi vuoto non cancella quello che c'era (shrink.ts)
  if (key === 'history' || key === 'library') value = keepData(key, await readState(key), value)
  // con la sincronizzazione attiva si uniscono le modifiche arrivate dagli altri dispositivi
  await writeState(key, await beforeLocalWrite(key, value))
  return c.json({ ok: true })
})

/* ------------------------------------------------------- sincronizzazione */
app.get('/api/sync', (c) => c.json(syncStatus()))
app.post('/api/sync/setup', async (c) => {
  const b = await c.req.json<{ token?: string; name?: string; force?: boolean }>().catch(() => ({}) as { token?: string; name?: string; force?: boolean })
  try {
    return c.json(await setupSync(b.token ?? '', b.name ?? '', !!b.force))
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message }, 400)
  }
})
app.post('/api/sync/pair', (c) => {
  try {
    return c.json(pairStart())
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400)
  }
})
app.post('/api/sync/join', async (c) => {
  const b = await c.req.json<{ code?: string; name?: string }>().catch(() => ({}) as { code?: string; name?: string })
  try {
    return c.json(await pairJoin(b.code ?? '', b.name ?? ''))
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message }, 400)
  }
})
app.post('/api/sync/now', async (c) => {
  await syncNow()
  return c.json(syncStatus())
})
app.post('/api/sync/ack', async (c) => c.json(ackSync(Number((await c.req.json<{ rev?: number }>().catch(() => ({}) as { rev?: number })).rev) || 0)))
app.post('/api/sync/update', async (c) => c.json(updateSync(await c.req.json().catch(() => ({})))))
app.post('/api/sync/leave', (c) => c.json(leaveSync()))
app.post('/api/sync/np', async (c) => c.json(setNowPlaying(await c.req.json().catch(() => null))))
app.post('/api/sync/command', async (c) => {
  const b = await c.req.json<{ to?: string; action?: string; np?: any; value?: number }>().catch(() => ({}) as { to?: string; action?: string; np?: any; value?: number })
  if (!b.to || !b.action) return c.json({ ok: false, error: 'comando non valido' }, 400)
  return c.json(await sendCommand(b.to, b.action as Parameters<typeof sendCommand>[1], b.np, b.value))
})
app.post('/api/sync/account', async (c) => {
  const b = await c.req.json<{ name?: string }>().catch(() => ({}) as { name?: string })
  return c.json(await accountJoin(b.name ?? ''))
})
app.post('/api/sync/account/cancel', (c) => c.json(accountJoinCancel()))
app.post('/api/sync/answer', async (c) => {
  const b = await c.req.json<{ rid?: string; allow?: boolean }>().catch(() => ({}) as { rid?: string; allow?: boolean })
  if (!b.rid) return c.json({ ok: false, error: 'richiesta non valida' }, 400)
  return c.json(await answerAccountRequest(b.rid, !!b.allow))
})
app.post('/api/sync/commands/done', async (c) => c.json(takeCommands((await c.req.json<{ ids?: string[] }>().catch(() => ({}) as { ids?: string[] })).ids ?? [])))

/* ------------------------------------------------------------------ account */

/** Login: cookie di music.youtube.com dalla pagina ufficiale Google. */
app.post('/api/account/login', async (c) => {
  const { cookie } = await c.req.json<{ cookie?: string }>()
  if (!cookie || !cookie.includes('SAPISID')) return c.json({ error: 'cookie non valido' }, 400)
  setCookie(cookie)
  resetYT()
  clearCache()
  void refreshAccount()
  return c.json(await accountInfo())
})

/**
 * Accesso con il telefono (vedi loginlink.ts): questo dispositivo mostra un
 * QR, il telefono con Deep lo inquadra e consente.
 */
app.post('/api/login/qr', async (c) => {
  const st = startLogin(myDeviceName(), (gift) => {
    setCookie(gift.cookie, gift.at || Date.now())
    resetYT()
    clearCache()
    if (gift.sync) adoptCreds(gift.sync, defaultDeviceName())
    void refreshAccount()
  })
  const qr = await QRCode.toDataURL(st.url, { margin: 1, width: 520, errorCorrectionLevel: 'M', color: { dark: '#0b0b10', light: '#ffffff' } })
  return c.json({ ...st, qr })
})
app.get('/api/login/qr', (c) => c.json(loginState() ?? { state: 'none' }))
app.post('/api/login/qr/cancel', (c) => {
  cancelLogin()
  return c.json({ ok: true })
})
/** Il telefono consegna l'accesso (e la sincronizzazione) al dispositivo del QR. */
app.post('/api/login/give', async (c) => {
  const b = await c.req.json<{ code?: string; pk?: string }>().catch(() => ({}) as { code?: string; pk?: string })
  const info = getCookieInfo()
  if (!info) return c.json({ ok: false, error: 'Prima accedi a YouTube Music su questo telefono' })
  const ok = await giveLogin(b.code ?? '', b.pk ?? '', { cookie: info.cookie, at: info.at, sync: currentCreds(), from: myDeviceName() })
  return c.json(ok ? { ok: true } : { ok: false, error: relayErrorText() || 'QR non valido o scaduto: inquadrane uno nuovo' })
})

app.post('/api/account/logout', (c) => {
  setCookie(null)
  resetYT()
  clearCache()
  void refreshAccount()
  return c.json({ loggedIn: false })
})

async function accountInfo() {
  if (!getCookie()) return { loggedIn: false }
  return cached('account:me', 30 * MIN, async () => {
    const yt = await getYT()
    try {
      const info: Node = await yt.account.getInfo()
      const items: Node[] = info?.contents?.contents ?? []
      const a: Node = items.find((n) => n?.account_name) ?? items[0] ?? {}
      const photo = a.account_photo?.[0]?.url ?? a.account_photo?.url
      return {
        loggedIn: true,
        name: text(a.account_name) || 'Account Google',
        handle: text(a.channel_handle) || undefined,
        email: text(a.email) || undefined,
        photo: photo ? String(photo).replace(/=s\d+[^/]*$/, '=s240-c') : undefined,
      }
    } catch (err) {
      console.error('[account] info', err)
      // il cookie c'è ma non è (più) valido
      return { loggedIn: true, name: 'Account Google', stale: true }
    }
  })
}

app.get('/api/account/me', async (c) => c.json(await accountInfo()))

/**
 * Identità stabile dell'account Google per collegare i dispositivi (vedi
 * accountlink.ts): l'email, o in mancanza l'handle del canale.
 */
onCookieFromSync(() => {
  resetYT()
  clearCache()
  void refreshAccount()
})
useAccountId(async () => {
  if (!getCookie()) return null
  const info = (await accountInfo()) as { email?: string; handle?: string; stale?: boolean }
  const id = info.email || info.handle
  return id ? id.trim().toLowerCase() : null
})

/**
 * Cronologia di YouTube Music, divisa nelle sezioni del sito
 * ("Oggi", "Ieri", "Questa settimana"…): alimenta le statistiche.
 */
app.get('/api/account/history', async (c) => {
  if (!getCookie()) return c.json({ sections: [] })
  const data = await cached('account:history', 10 * MIN, async () => {
    const yt = await getYT()
    const res: Node = await yt.actions.execute('/browse', { browseId: 'FEmusic_history', client: 'YTMUSIC', parse: true })
    const sections = collectSections(res.contents).map((sec: Node) => ({
      title: text(sec.title ?? sec.header?.title),
      tracks: ((sec.contents ?? []) as Node[]).map((n) => toTrack(n)).filter(Boolean) as Track[],
    }))
    await fixArtworks(sections.flatMap((s) => s.tracks), 120)
    return { sections: sections.filter((s) => s.tracks.length) }
  })
  return c.json(data)
})

/** Libreria dell'account: playlist salvate/create, album e artisti seguiti. */
app.get('/api/account/library', async (c) => {
  if (!getCookie()) return c.json({ playlists: [], albums: [], artists: [] })
  const data = await cached('account:library', 10 * MIN, async () => {
    const yt = await getYT()
    const grab = async (browseId: string) => {
      try {
        const res: Node = await yt.actions.execute('/browse', { browseId, client: 'YTMUSIC', parse: true })
        return shelvesOf(collectSections(res.contents))
          .flatMap((s) => s.items)
          .flatMap((i) => (i.type === 'collection' ? [i.collection] : []))
      } catch (err) {
        console.error('[account] library', browseId, err)
        return [] as CollectionCard[]
      }
    }
    const [playlists, albums, artists] = await Promise.all([
      grab('FEmusic_liked_playlists'),
      grab('FEmusic_liked_albums'),
      grab('FEmusic_library_corpus_track_artists'),
    ])
    return { playlists: playlists.filter((p) => p.id !== 'LM' && !/^Nuova playlist$/i.test(p.title)), albums, artists }
  })
  return c.json(data)
})

/** Mi piace / non mi piace sincronizzato con l'account. */
app.post('/api/account/like/:id', async (c) => {
  if (!getCookie()) return c.json({ ok: false, reason: 'guest' })
  const { like } = await c.req.json<{ like: boolean }>()
  const yt = await getYT()
  if (like) await yt.interact.like(c.req.param('id'))
  else await yt.interact.removeRating(c.req.param('id'))
  return c.json({ ok: true })
})

/* ------------------------------------------------- playlist con gli amici */
app.post('/api/shared/new', (c) => c.json({ code: newListCode() }))
/** Body: { code, ops } — pubblica operazioni (aggiunte, rimozioni, nome, copia intera). */
app.post('/api/shared/push', async (c) => {
  const { code, ops } = await c.req.json<{ code: string; ops: SharedOp[] }>()
  const r = await pushOps(code, Array.isArray(ops) ? ops : [])
  return r.ok ? c.json(r) : c.json(r, 502)
})
/** Body: { code } — operazioni ancora sul relay. */
app.post('/api/shared/pull', async (c) => {
  const { code } = await c.req.json<{ code: string }>()
  const r = await pullOps(code)
  return 'error' in r ? c.json(r, 502) : c.json({ code: listCode(code), ...r })
})

/* ---------------------------------------------------------- che brano è? */
app.get('/api/recognize', (c) => c.json(recognizeStatus()))
app.put('/api/recognize/token', async (c) => {
  const { token } = await c.req.json<{ token: string }>()
  return c.json(setRecognizeToken(token ?? ''))
})
/** Body: { path } — il WAV registrato dall'app (vedi android SongEar.kt). */
app.post('/api/recognize', async (c) => {
  const { path: file } = await c.req.json<{ path: string }>()
  try {
    const r = await recognizeFile(String(file ?? ''))
    if (r?.track) await fixArtworks([r.track])
    return c.json({ result: r })
  } catch (err) {
    return c.json({ error: String((err as Error)?.message ?? err) }, 502)
  } finally {
    try {
      if (/\/heard\.wav$/.test(String(file))) rmSync(String(file), { force: true })
    } catch {
      /* già tolto */
    }
  }
})

/* ------------------------------------------------------------------- lastfm */

app.get('/api/lastfm', (c) => c.json(lastfm.status()))
app.post('/api/lastfm/login', async (c) => {
  const b = await c.req.json<{ username: string; password: string; key?: string; secret?: string }>()
  try {
    return c.json(await lastfm.login(b.username, b.password, b.key, b.secret))
  } catch (err) {
    return c.json({ error: (err as Error).message }, 400)
  }
})
app.post('/api/lastfm/logout', (c) => c.json(lastfm.logout()))
app.post('/api/lastfm/nowplaying', async (c) => {
  await lastfm.nowPlaying(await c.req.json())
  return c.json({ ok: true })
})
app.post('/api/lastfm/scrobble', async (c) => {
  await lastfm.scrobble(await c.req.json())
  return c.json(lastfm.status())
})

/* ------------------------------------------------------------ aggiornamenti */

/** Nuova versione su GitHub? (Android: interfaccia e motore senza APK, vedi update.ts) */
/* statistiche d'uso anonime e sondaggio (telemetry.ts): leggibili solo dal creatore */
app.get('/api/usage', (c) => c.json(usageStatus()))
app.post('/api/usage/hit', async (c) => c.json(addUsage(await c.req.json().catch(() => ({})))))
app.post('/api/usage/enabled', async (c) => c.json(setUsageEnabled(!!(await c.req.json<{ on?: boolean }>().catch(() => ({}) as { on?: boolean })).on)))
app.post('/api/usage/survey', async (c) => c.json(await sendSurvey(await c.req.json().catch(() => ({})))))
app.post('/api/usage/creator', async (c) => c.json(setCreatorKey((await c.req.json<{ key?: string }>().catch(() => ({}) as { key?: string })).key ?? '')))
app.post('/api/usage/creator/remove', (c) => c.json(clearCreatorKey()))
app.get('/api/usage/dashboard', async (c) => {
  const d = await usageDashboard(c.req.query('force') === '1')
  return d ? c.json(d) : c.json({ error: 'Solo il creatore di Deep vede queste statistiche' }, 403)
})

app.get('/api/update', async (c) => c.json(await checkUpdate(c.req.query('force') === '1')))
app.post('/api/update/apk', async (c) => {
  try {
    return c.json(await downloadApk())
  } catch (e) {
    return c.json({ ok: false, error: e instanceof Error ? e.message : 'download non riuscito' })
  }
})
app.get('/api/update/apk/progress', (c) => c.json(apkProgress))
app.post('/api/update/apply', async (c) => {
  try {
    return c.json(await applyUpdate())
  } catch (err) {
    return c.json({ ok: false, error: String((err as Error)?.message ?? err) }, 500)
  }
})

/* -------------------------------------------------------------------- start */

// Nelle app sempre 127.0.0.1, tranne Android con Chromecast (0.0.0.0, filtrato da guard.ts).
resumeImport()
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? (locked ? '127.0.0.1' : '0.0.0.0') }, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address
  markBootHealthy()
  // pulizia dei download non ascoltati da tempo (regole in Spazio dei download)
  try {
    enforceLimits()
  } catch {
    /* cartella non ancora pronta */
  }
  console.log(`\n  ♪ Deep bridge in ascolto`)
  console.log(`    locale:  http://localhost:${port}`)
  if (lan) console.log(`    rete:    http://${lan}:${port}   ← usa questo nell'app sul telefono\n`)
})
