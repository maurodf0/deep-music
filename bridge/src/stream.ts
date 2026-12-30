/**
 * Risoluzione e proxy dello stream audio.
 *
 * Gli URL di googlevideo sono legati all'IP che li ha richiesti: se il bridge
 * risolvesse l'URL e il telefono lo aprisse direttamente, otterrebbe 403.
 * Per questo il bridge fa anche da proxy (con supporto Range, così AVPlayer /
 * ExoPlayer possono fare seek e buffering normalmente).
 *
 * Client usati: IOS e ANDROID_VR restituiscono formati audio/mp4 (AAC)
 * riproducibili senza PO token; AAC è supportato nativamente da iOS e Android.
 */
import { BLOCK, forget, isWhole, keep, kept, readKept, storeKept, touch, type Kept } from './audiocache.js'
import { getCookie } from './auth.js'
import { getYT, getYTAnon, renewYTAnon, resetYTAnon } from './yt.js'
import { MIN } from './cache.js'
import { fetchBlock, StallError } from './idlefetch.js'

/**
 * Da fine 2025 googlevideo serve solo il primo MB senza PO token per la
 * maggior parte dei client; VISIONOS (con il suo User-Agent) serve il file
 * intero. Gli altri restano come riserva: YTMUSIC e TV_SIMPLY richiedono di
 * decifrare l'URL con il codice del player (interprete in yt.ts).
 */
export const CLIENTS = ['VISIONOS', 'IOS', 'YTMUSIC', 'TV_SIMPLY', 'ANDROID_VR'] as const
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const CLIENT_UA: Record<string, string> = {
  VISIONOS:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  YTMUSIC: BROWSER_UA,
  TV_SIMPLY: BROWSER_UA,
  IOS: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
  ANDROID_VR:
    'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
}
/** client che per un brano hanno dato 403 a metà file */
const failedClients = new Map<string, Set<string>>()

export interface ResolvedStream {
  url: string
  mime: string
  bitrate: number
  contentLength?: number
  expires: number
  client: string
  ua: string
  /** formato scelto: a metà file si può cambiare client solo verso lo stesso file */
  itag: number
  /**
   * Quanto il brano è più forte del riferimento di YouTube (circa -14 LUFS), in
   * dB: serve al volume uniforme. Assente se YouTube non lo indica.
   */
  loudnessDb?: number
}

const resolved = new Map<string, ResolvedStream>()

/**
 * Qualità audio:
 * - standard: AAC 131 kbps (itag 140), compatibile con tutto
 * - high (predefinita) e max: il meglio disponibile. Opus ~130-150 kbps per
 *   tutti; con YouTube Premium sull'account collegato i formati da 256 kbps
 */
export type Quality = 'standard' | 'high' | 'max'
let quality: Quality = 'high'
export const getQuality = () => quality
export function setQuality(q: Quality) {
  if (q !== quality) {
    quality = q
    resolved.clear()
  }
}

function expiryOf(url: string): number {
  const e = Number(new URL(url).searchParams.get('expire'))
  return Number.isFinite(e) && e > 0 ? e * 1000 - 5 * MIN : Date.now() + 60 * MIN
}

const isAac = (f: any) => String(f.mime_type).startsWith('audio/mp4')
const isOpus = (f: any) => String(f.mime_type).startsWith('audio/webm') && /opus/i.test(String(f.mime_type))

/** sopra questo bitrate c'è solo YouTube Premium (itag 141 e 774, ~256 kbps) */
const PREMIUM_RATE = 200_000
/** sotto, un Opus è una versione ridotta (itag 249 e 250), non quella piena (251) */
const OPUS_FULL = 90_000

/** Solo audio, senza le versioni con la dinamica compressa (DRC) né quelle doppiate. */
function audioFormats(all: any[]): any[] {
  const audio = all.filter((f) => f.has_audio && !f.has_video && !f.is_drc)
  const original = audio.filter((f) => !f.is_dubbed)
  return original.length ? original : audio
}

/** Sceglie il formato in base alla qualità richiesta (con riserva su AAC). */
export function pickFormat(all: any[], q: Quality, forceAac = false): any | undefined {
  const audio = audioFormats(all).filter((f) => isAac(f) || (!forceAac && isOpus(f)))
  const byRate = (a: any, b: any) => b.bitrate - a.bitrate
  const aac = audio.filter(isAac).sort(byRate)
  const aac140 = aac.find((f) => f.itag === 140) ?? aac.find((f) => f.bitrate >= 100_000) ?? aac[0]
  if (forceAac || q === 'standard') return aac140
  const best = [...audio].sort(byRate)[0]
  if (best?.bitrate >= PREMIUM_RATE) return best
  // Opus pieno anche quando ha un bitrate più basso dell'AAC: è variabile e nei
  // brani tranquilli gli basta meno per suonare uguale o meglio
  const opus = itagOr(audio.filter(isOpus).sort(byRate), 251)
  return opus && (opus.itag === 251 || opus.bitrate >= OPUS_FULL || !aac140) ? opus : aac140
}

const itagOr = (list: any[], itag: number) => list.find((f) => f.itag === itag) ?? list[0]

/** client chiesti con l'account collegato: «ACCOUNT:YTMUSIC» */
const ACCOUNT = 'ACCOUNT:'

export async function resolveWith(
  videoId: string,
  client: string,
  forceAac: boolean,
  itag?: number,
): Promise<ResolvedStream | null> {
  const personal = client.startsWith(ACCOUNT)
  const name = personal ? client.slice(ACCOUNT.length) : client
  const yt = await (personal ? getYT() : getYTAnon())
  const info = await yt.getBasicInfo(videoId, { client: name as any })
  const all: any[] = info.streaming_data?.adaptive_formats ?? []
  const f: any = itag != null ? audioFormats(all).find((x) => x.itag === itag) : pickFormat(all, quality, forceAac)
  if (!f) {
    const ps = (info as any).playability_status
    console.warn(`[stream] ${videoId}: ${name} formati=${all.map((x) => x.itag).join(',') || 'nessuno'} stato=${ps?.status ?? '?'} ${ps?.reason ?? ''}`)
    return null
  }
  const url: string = f.url ?? (await f.decipher(yt.session.player))
  if (!url) {
    console.warn(`[stream] ${videoId}: ${name} itag ${f.itag} senza indirizzo`)
    return null
  }
  const loud = Number((info as any).player_config?.audio_config?.loudness_db ?? f.loudness_db)
  return {
    url,
    mime: String(f.mime_type).split(';')[0],
    bitrate: f.bitrate,
    contentLength: f.content_length ? Number(f.content_length) : undefined,
    expires: expiryOf(url),
    client,
    ua: CLIENT_UA[name] ?? (personal ? BROWSER_UA : CLIENT_UA.IOS),
    itag: f.itag,
    loudnessDb: Number.isFinite(loud) ? loud : undefined,
  }
}

/* ------------------------------------------------------- YouTube Premium */
/*
 * Gli stream si chiedono in anonimo (vedi getYTAnon), e così chi paga Premium
 * non riceveva mai i 256 kbps. Con un account collegato si controlla una volta,
 * in disparte, se l'account li offre e se il file si scarica davvero anche a
 * metà; solo allora si usa. Al primo problema si torna ai flussi per tutti.
 */
const ACCOUNT_CLIENTS = [`${ACCOUNT}YTMUSIC`, `${ACCOUNT}TV`]
const PROBE_TRACK = 'AmWqsuboukU'
const PREMIUM_CHECK_MS = 6 * 60 * MIN
let premium: { cookie: string; at: number; run: Promise<ResolvedStream | null>; client: string | null } | null = null

async function reachable(s: ResolvedStream): Promise<boolean> {
  const at = Math.floor((s.contentLength ?? 0) / 2)
  const r = await fetchRange(s, at, at)
  await r.arrayBuffer().catch(() => {})
  return r.ok
}

/** Il formato Premium di un brano, solo se c'è e si scarica. */
async function resolvePremium(videoId: string, clients: string[]): Promise<ResolvedStream | null> {
  for (const client of clients) {
    try {
      const s = await resolveWith(videoId, client, false)
      if (s && s.bitrate >= PREMIUM_RATE && (await reachable(s))) return s
    } catch {
      /* questo client non va con l'account: si prova il prossimo */
    }
  }
  return null
}

/** Client dell'account con i 256 kbps, se già verificato. Non fa mai aspettare la musica. */
function premiumClient(): string | null {
  const cookie = getCookie()
  if (!cookie) {
    premium = null
    return null
  }
  if (!premium || premium.cookie !== cookie || Date.now() - premium.at > PREMIUM_CHECK_MS) {
    const mine = { cookie, at: Date.now(), client: null as string | null, run: Promise.resolve(null) as Promise<ResolvedStream | null> }
    premium = mine
    mine.run = resolvePremium(PROBE_TRACK, ACCOUNT_CLIENTS).then((s) => {
      mine.client = s?.client ?? null
      if (s) console.log(`[stream] account Premium: ${Math.round(s.bitrate / 1000)} kbps`)
      return s
    })
  }
  return premium.client
}

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((ok) => setTimeout(ok, ms, null).unref?.())])

/** richieste in corso: lo stream e il volume uniforme chiedono lo stesso brano insieme */
const inflight = new Map<string, Promise<ResolvedStream>>()

export function resolveStream(videoId: string, force = false, forceAac = false): Promise<ResolvedStream> {
  const key = forceAac ? `${videoId}:aac` : videoId
  const hit = resolved.get(key)
  if (!force && hit && hit.expires > Date.now()) return Promise.resolve(hit)
  if (!force) {
    const run = inflight.get(key)
    if (run) return run
  }
  const run = doResolve(videoId, key, hit, forceAac).finally(() => {
    if (inflight.get(key) === run) inflight.delete(key)
  })
  inflight.set(key, run)
  return run
}

async function doResolve(videoId: string, key: string, hit: ResolvedStream | undefined, forceAac: boolean): Promise<ResolvedStream> {
  let lastError: unknown
  const skip = failedClients.get(videoId)
  // URL scaduto o rinnovato: il lettore ha già byte di quel file, quindi si
  // cerca prima lo stesso formato con la stessa lunghezza
  const same = hit ? { itag: hit.itag, len: hit.contentLength } : null
  const wantBest = quality !== 'standard' && !forceAac
  const personal = wantBest ? premiumClient() : null
  if (personal && !same && !skip?.has(personal)) {
    const s = await within(resolvePremium(videoId, [personal]), 4000)
    if (s) {
      resolved.set(key, s)
      return s
    }
  }
  /** AAC trovato mentre si cerca Opus: alcuni client (iOS) non hanno Opus */
  let reserve: ResolvedStream | null = null
  for (const want of same ? [same, null] : [null]) {
    for (const client of CLIENTS) {
      if (skip?.has(client) && skip.size < CLIENTS.length) continue
      try {
        const s = await resolveWith(videoId, client, forceAac, want?.itag)
        if (!s) {
          console.warn(`[stream] ${videoId}: ${client} nessun formato audio${want ? ` (itag ${want.itag})` : ''}`)
          continue
        }
        if (want?.len != null && s.contentLength != null && s.contentLength !== want.len) continue
        if (!want && wantBest && s.mime !== 'audio/webm') {
          reserve ??= s
          continue
        }
        // Opus di un client il cui indirizzo YouTube rifiuta (403 senza token): meglio l'AAC di riserva
        if (!want && wantBest && !(await reachable(s).catch(() => false))) {
          console.warn(`[stream] ${videoId}: ${client}/${s.itag} non scarica, si prova un altro client`)
          continue
        }
        resolved.set(key, s)
        return s
      } catch (err) {
        lastError = err
        console.warn(`[stream] ${videoId}: ${client} errore ${(err as Error)?.message}`)
      }
    }
  }
  if (reserve) {
    resolved.set(key, reserve)
    return reserve
  }
  resetYTAnon()
  throw lastError ?? new Error(`Nessuno stream audio disponibile per ${videoId}`)
}

/** googlevideo rifiuta i range aperti o troppo grandi: si scarica a blocchi. */
const CHUNK = 1024 * 1024

function fetchRange(s: ResolvedStream, from: number, to: number) {
  // senza limite una connessione che non risponde più (rete mobile in movimento) bloccherebbe il lettore
  return fetch(s.url, { headers: { Range: `bytes=${from}-${to}`, 'User-Agent': s.ua }, signal: AbortSignal.timeout(20_000) })
}

/** Un blocco intero, con limite sul silenzio (vedi idlefetch.ts) invece che sul tempo totale. */
function fetchBlockRange(s: ResolvedStream, from: number, to: number) {
  return fetchBlock(s.url, { headers: { Range: `bytes=${from}-${to}`, 'User-Agent': s.ua } })
}

/**
 * Segna il client come non valido per il brano e passa a un altro che offra
 * lo stesso identico file (stesso formato e stessa lunghezza). A metà
 * riproduzione un formato diverso darebbe byte che non combaciano con quelli
 * già ricevuti: il lettore li legge come file rovinato e si ferma
 * (ERROR_CODE_IO_UNSPECIFIED, «No valid varint length mask found»).
 */
async function nextClient(videoId: string, s: ResolvedStream, forceAac = false): Promise<ResolvedStream> {
  const set = failedClients.get(videoId) ?? new Set<string>()
  const total = s.contentLength
  const key = forceAac ? `${videoId}:aac` : videoId
  const accept = async (alt: ResolvedStream | null) => {
    if (!alt) return false
    const len = alt.contentLength ?? (await totalLength(alt))
    return total == null || len === total
  }
  // prima un URL nuovo dallo stesso client (spesso il 403 è solo dell'URL),
  // poi gli altri client, sempre sullo stesso file
  const order = [s.client, ...CLIENTS.filter((c) => c !== s.client)]
  for (const client of order) {
    if (set.has(client)) continue
    try {
      const alt = await resolveWith(videoId, client, forceAac, s.itag)
      if (alt && alt.url !== s.url && (await accept(alt))) {
        // l'URL nuovo deve rispondere davvero a metà file, non solo all'inizio
        const probeAt = Math.max(0, Math.floor((total ?? 0) / 2))
        const r = await fetchRange(alt, probeAt, probeAt)
        await r.arrayBuffer().catch(() => {})
        if (r.ok) {
          console.warn(`[stream] ${videoId}: ${s.client} 403 → ${client}`)
          resolved.set(key, alt)
          return alt
        }
        console.warn(`[stream] ${videoId}: ${client} anche lui ${r.status}`)
      } else console.warn(`[stream] ${videoId}: ${client} non offre lo stesso file`)
    } catch (e) {
      console.warn(`[stream] ${videoId}: ${client} errore ${(e as Error)?.message}`)
    }
    set.add(client)
    failedClients.set(videoId, set)
  }
  if (s.client.startsWith(ACCOUNT)) {
    // il flusso Premium si è rotto: dal prossimo caricamento si usano quelli per tutti
    if (premium) premium.client = null
    resolved.delete(key)
    throw new Error(`flusso Premium interrotto per ${videoId}`)
  }
  // tutti bloccati: una volta per brano si riprova con una sessione nuova
  if (!renewed.has(videoId)) {
    renewed.add(videoId)
    console.warn(`[stream] ${videoId}: tutti i client 403, sessione YouTube nuova`)
    await renewYTAnon()
    failedClients.delete(videoId)
    return nextClient(videoId, { ...s, url: '' }, forceAac)
  }
  throw new Error(`nessun altro client offre lo stesso file per ${videoId}`)
}
/** brani per cui si è già rinnovata la sessione (evita giri infiniti) */
const renewed = new Set<string>()

/** Lunghezza totale del file (dal formato o con una richiesta di 1 byte). */
async function totalLength(s: ResolvedStream): Promise<number | null> {
  if (s.contentLength) return s.contentLength
  const r = await fetchRange(s, 0, 0)
  if (!r.ok) return null
  await r.arrayBuffer()
  const total = Number(r.headers.get('content-range')?.split('/')[1])
  if (Number.isFinite(total) && total > 0) {
    s.contentLength = total
    return total
  }
  return null
}

function parseRange(range: string | undefined, total: number): [number, number] | null {
  const m = range?.match(/bytes=(\d*)-(\d*)/)
  if (!m) return null
  let from = m[1] ? Number(m[1]) : NaN
  let to = m[2] ? Number(m[2]) : total - 1
  if (Number.isNaN(from)) {
    // suffisso: bytes=-N
    from = Math.max(0, total - to)
    to = total - 1
  }
  return [from, Math.min(to, total - 1)]
}

/* ------------------------------------------------- brani pronti in anticipo */

const HEAD = BLOCK
const MAX_HEADS = 6
const heads = new Map<string, { itag: number; total: number; data: Promise<Uint8Array> }>()

/**
 * Prepara un brano che sta per servire: trova il flusso e ne tiene in memoria
 * l'inizio, così al cambio la musica parte senza aspettare YouTube.
 */
export async function prepareStream(videoId: string): Promise<void> {
  if (isWhole(kept(videoId, quality))) return
  const s = await resolveStream(videoId)
  const total = await totalLength(s)
  const old = heads.get(videoId)
  if (total == null || (old && old.itag === s.itag && old.total === total)) return
  const data = fetchRange(s, 0, Math.min(HEAD, total) - 1).then(async (r) => {
    if (!r.ok) throw new Error(`upstream ${r.status}`)
    return new Uint8Array(await r.arrayBuffer())
  })
  heads.set(videoId, { itag: s.itag, total, data })
  while (heads.size > MAX_HEADS) heads.delete(heads.keys().next().value as string)
  await data.catch((e) => {
    heads.delete(videoId)
    throw e
  })
}

/** L'inizio già scaricato, se è proprio dello stesso file e dello stesso pezzo. */
async function readyHead(videoId: string, s: ResolvedStream, a: number, b: number, total: number): Promise<Uint8Array | null> {
  const h = a === 0 ? heads.get(videoId) : undefined
  if (!h || h.itag !== s.itag || h.total !== total) return null
  const buf = await h.data.catch(() => null)
  return buf && buf.byteLength === b + 1 ? buf : null
}

/** Risposta dal disco; null se il file non si legge (si torna alla rete). */
async function serveKept(videoId: string, k: Kept, range: string | undefined): Promise<Response | null> {
  const r = parseRange(range, k.total)
  if (r && r[0] >= k.total) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${k.total}` } })
  const [from, to] = r ?? [0, k.total - 1]
  const piece = (at: number) => readKept(videoId, k, at, Math.min(at + BLOCK - 1, to))
  const first = await piece(from)
  if (!first) {
    forget(videoId)
    return null
  }
  touch(k)
  let next = from + first.length
  let sent = false
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!sent) {
        sent = true
        return controller.enqueue(first)
      }
      if (next > to) return controller.close()
      const buf = await piece(next)
      if (!buf) return controller.error(new Error('memoria degli ascolti non leggibile'))
      next += buf.length
      controller.enqueue(buf)
    },
  })
  const headers = new Headers({ 'Content-Type': k.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': String(to - from + 1) })
  if (r) headers.set('Content-Range', `bytes ${from}-${to}/${k.total}`)
  return new Response(body, { status: r ? 206 : 200, headers })
}

/** Volume uniforme di un brano in memoria (undefined = non è in memoria). */
export function keptLoudness(videoId: string): number | null | undefined {
  const k = kept(videoId, quality)
  return isWhole(k) ? (k.loudnessDb ?? null) : undefined
}

/**
 * Proxy dello stream con supporto Range (seek e buffering di ExoPlayer /
 * AVPlayer). La risposta è un unico flusso, alimentato da richieste a blocchi
 * verso googlevideo; se l'URL scade a metà si risolve di nuovo e si riprende.
 */
export async function proxyStream(videoId: string, range: string | undefined, forceAac = false): Promise<Response> {
  // già ascoltato per intero: suona dal disco, senza chiedere niente a YouTube
  const known = forceAac ? null : kept(videoId, quality)
  if (isWhole(known)) {
    const whole = await serveKept(videoId, known, range)
    if (whole) return whole
  }
  let s = await resolveStream(videoId, false, forceAac)
  let total = await totalLength(s)
  if (total == null) {
    s = await resolveStream(videoId, true, forceAac)
    total = await totalLength(s)
  }
  if (total == null && !forceAac) {
    // l'Opus scelto non risponde: si ripiega sull'AAC, che è quello che suona ovunque
    return proxyStream(videoId, range, true)
  }
  if (total == null) return new Response('stream non disponibile', { status: 502 })
  const mem = forceAac ? null : keep(videoId, { itag: s.itag, total, mime: s.mime, loudnessDb: s.loudnessDb, quality })

  const r = parseRange(range, total)
  if (r && r[0] >= total) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } })
  }
  const [from, to] = r ?? [0, total - 1]

  // Blocchi crescenti (avvio rapido) con un blocco scaricato in anticipo.
  const sizes = [HEAD, 512 * 1024]
  let next = from
  let n = 0
  let retries = 0
  const plan = () => {
    if (next > to) return null
    const size = sizes[n++] ?? CHUNK
    // si finisce su un confine di blocco: i pezzi si possono tenere (audiocache.ts)
    const range: [number, number] = [next, Math.min(Math.floor((next + size) / BLOCK) * BLOCK - 1, to)]
    next = range[1] + 1
    return range
  }
  const length = total
  const load = async ([a, b]: [number, number]): Promise<Uint8Array> => {
    const saved = mem && (await readKept(videoId, mem, a, b))
    if (saved) return saved
    const ready = await readyHead(videoId, s, a, b, length)
    if (ready) {
      if (mem) void storeKept(videoId, mem, a, ready)
      return ready
    }
    // rete che cade o 5xx di YouTube: fino a 2 nuovi tentativi con una breve pausa, prima di chiudere il flusso
    // (i 4xx no: un rifiuto non passa da solo, e se ne occupa nextClient)
    let buf: Uint8Array | null = null
    for (let attempt = 0; ; attempt++) {
      try {
        let up = await fetchBlockRange(s, a, b)
        if ((up.status === 403 || up.status === 410) && retries < 2) {
          console.warn(`[stream] ${videoId}: ${s.client}/${s.itag} ${up.status} a ${a}-${b} di ${total}`)
          retries++
          s = await nextClient(videoId, s, forceAac)
          up = await fetchBlockRange(s, a, b)
        }
        if (!up.ok) throw new Error(`upstream ${up.status}`)
        buf = up.buf
        break
      } catch (err) {
        const msg = String((err as Error)?.message ?? err)
        if (attempt >= 2 || /upstream 4\d\d/.test(msg)) throw err
        console.warn(`[stream] ${videoId}: blocco ${a}-${b} non arrivato (${msg}), nuovo tentativo ${attempt + 1}/2`)
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
      }
    }
    if (mem && buf.length === b - a + 1) void storeKept(videoId, mem, a, buf)
    return buf
  }
  const first = plan()
  let pending: Promise<Uint8Array> | null = first ? load(first) : null
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!pending) return controller.close()
      try {
        const buf = await pending
        const r2 = plan()
        pending = r2 ? load(r2) : null
        pending?.catch(() => {})
        controller.enqueue(buf)
      } catch (err) {
        controller.error(err)
      }
    },
    cancel() {
      pending = null
    },
  })

  const headers = new Headers({
    'Content-Type': s.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Length': String(to - from + 1),
  })
  if (r) headers.set('Content-Range', `bytes ${from}-${to}/${total}`)
  return new Response(body, { status: r ? 206 : 200, headers })
}

/** Scarica l'intero file audio (download offline), a blocchi come il proxy. */
export async function downloadAudio(
  videoId: string,
  write: (chunk: Uint8Array) => Promise<void>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ bytes: number; mime: string; loudnessDb?: number }> {
  // appena ascoltato: si copia dal disco invece di riscaricarlo
  const mem = kept(videoId, quality)
  if (isWhole(mem)) {
    let at = 0
    while (at < mem.total) {
      const buf = await readKept(videoId, mem, at, Math.min(at + CHUNK, mem.total) - 1)
      if (!buf) break
      await write(buf)
      at += buf.length
      onProgress?.(at, mem.total)
    }
    if (at >= mem.total) return { bytes: at, mime: mem.mime, loudnessDb: mem.loudnessDb }
    throw new Error('memoria degli ascolti non leggibile')
  }
  let s = await resolveStream(videoId)
  const total = await totalLength(s)
  if (total == null) throw new Error('lunghezza sconosciuta')
  let pos = 0
  let retries = 0
  let stalls = 0
  while (pos < total) {
    const end = Math.min(pos + CHUNK - 1, total - 1)
    let up: Awaited<ReturnType<typeof fetchBlockRange>>
    try {
      up = await fetchBlockRange(s, pos, end)
    } catch (err) {
      // blocco fermo: un solo nuovo tentativo per blocco, poi l'errore arriva a chi scarica
      if (!(err instanceof StallError) || stalls++ >= 2) throw err
      continue
    }
    if ((up.status === 403 || up.status === 410) && retries < 3) {
      retries++
      s = await nextClient(videoId, s)
      continue
    }
    if (!up.ok) throw new Error(`upstream ${up.status}`)
    const buf = up.buf
    if (!buf.byteLength) break
    await write(buf)
    pos += buf.byteLength
    onProgress?.(pos, total)
  }
  return { bytes: pos, mime: s.mime, loudnessDb: s.loudnessDb }
}


/**
 * Cosa offre davvero YouTube al tuo account: bitrate massimo AAC e Opus su un
 * brano di prova. Senza Premium: AAC ~131 e Opus ~146 kbps; con Premium
 * sull'account collegato ~256 kbps (itag 141 / 774).
 */
export async function probeQuality(): Promise<{ aac: number; opus: number; premium: boolean }> {
  const yt = await getYTAnon()
  let aac = 0
  let opus = 0
  for (const client of ['VISIONOS', 'IOS', 'ANDROID_VR']) {
    try {
      const info = await yt.getBasicInfo(PROBE_TRACK, { client: client as any })
      for (const f of (info.streaming_data?.adaptive_formats ?? []) as any[]) {
        if (!f.has_audio || f.has_video) continue
        if (isAac(f)) aac = Math.max(aac, f.bitrate)
        else if (isOpus(f)) opus = Math.max(opus, f.bitrate)
      }
      if (aac && opus) break
    } catch {
      /* prova il client successivo */
    }
  }
  premiumClient()
  const best = premium ? await within(premium.run, 10_000) : null
  if (best) {
    if (best.mime === 'audio/webm') opus = Math.max(opus, best.bitrate)
    else aac = Math.max(aac, best.bitrate)
  }
  const k = (b: number) => Math.round(b / 1000)
  return { aac: k(aac), opus: k(opus), premium: Math.max(aac, opus) >= PREMIUM_RATE }
}

/**
 * Perché un brano non parte: YouTube rifiuta l'audio a questa rete (VPN, rete aziendale), manca
 * internet, oppure il flusso c'è. Serve all'app per dirlo a chi ascolta invece di restare muta.
 */
export async function checkStream(videoId: string): Promise<'ok' | 'refused' | 'offline'> {
  let s: ResolvedStream
  try {
    s = await resolveStream(videoId, true)
  } catch (err) {
    return /Nessuno stream/i.test(String((err as Error)?.message)) ? 'refused' : 'offline'
  }
  try {
    const r = await fetchRange(s, 0, 0)
    await r.arrayBuffer().catch(() => {})
    return r.ok ? 'ok' : 'refused'
  } catch {
    return 'offline'
  }
}
