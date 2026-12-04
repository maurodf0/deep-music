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
import { getYTAnon, renewYTAnon, resetYTAnon } from './yt.js'
import { MIN } from './cache.js'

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
 * - high: Opus ~146 kbps (itag 251), più fedele a parità di bitrate
 * - max: il bitrate più alto offerto (con YouTube Premium anche AAC 256 kbps)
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

/** Sceglie il formato in base alla qualità richiesta (con riserva su AAC). */
function pickFormat(all: any[], q: Quality, forceAac: boolean): any | undefined {
  const audio = all.filter((f) => f.has_audio && !f.has_video && (isAac(f) || (!forceAac && isOpus(f))))
  const byRate = (a: any, b: any) => b.bitrate - a.bitrate
  const aac = audio.filter(isAac).sort(byRate)
  const aac140 = aac.find((f) => f.itag === 140) ?? aac.find((f) => f.bitrate >= 100_000) ?? aac[0]
  if (forceAac || q === 'standard') return aac140
  if (q === 'max') return [...audio].sort(byRate)[0] ?? aac140
  const opus = audio.filter(isOpus).sort(byRate)[0]
  // "alta": Opus se è davvero migliore dell'AAC standard
  return opus && opus.bitrate >= (aac140?.bitrate ?? 0) ? opus : aac140
}

export async function resolveWith(
  videoId: string,
  client: string,
  forceAac: boolean,
  itag?: number,
): Promise<ResolvedStream | null> {
  const yt = await getYTAnon()
  const info = await yt.getBasicInfo(videoId, { client: client as any })
  const all: any[] = info.streaming_data?.adaptive_formats ?? []
  const f: any = itag != null ? all.find((x) => x.itag === itag) : pickFormat(all, quality, forceAac)
  if (!f) return null
  const url: string = f.url ?? (await f.decipher(yt.session.player))
  if (!url) return null
  const loud = Number((info as any).player_config?.audio_config?.loudness_db ?? f.loudness_db)
  return {
    url,
    mime: String(f.mime_type).split(';')[0],
    bitrate: f.bitrate,
    contentLength: f.content_length ? Number(f.content_length) : undefined,
    expires: expiryOf(url),
    client,
    ua: CLIENT_UA[client] ?? CLIENT_UA.IOS,
    itag: f.itag,
    loudnessDb: Number.isFinite(loud) ? loud : undefined,
  }
}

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
  for (const want of same ? [same, null] : [null]) {
    for (const client of CLIENTS) {
      if (skip?.has(client) && skip.size < CLIENTS.length) continue
      try {
        const s = await resolveWith(videoId, client, forceAac, want?.itag)
        if (!s) continue
        if (want?.len != null && s.contentLength != null && s.contentLength !== want.len) continue
        resolved.set(key, s)
        return s
      } catch (err) {
        lastError = err
      }
    }
  }
  resetYTAnon()
  throw lastError ?? new Error(`Nessuno stream audio disponibile per ${videoId}`)
}

/** googlevideo rifiuta i range aperti o troppo grandi: si scarica a blocchi. */
const CHUNK = 1024 * 1024

function fetchRange(s: ResolvedStream, from: number, to: number) {
  return fetch(s.url, { headers: { Range: `bytes=${from}-${to}`, 'User-Agent': s.ua } })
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

/**
 * Proxy dello stream con supporto Range (seek e buffering di ExoPlayer /
 * AVPlayer). La risposta è un unico flusso, alimentato da richieste a blocchi
 * verso googlevideo; se l'URL scade a metà si risolve di nuovo e si riprende.
 */
export async function proxyStream(videoId: string, range: string | undefined, forceAac = false): Promise<Response> {
  let s = await resolveStream(videoId, false, forceAac)
  let total = await totalLength(s)
  if (total == null) {
    s = await resolveStream(videoId, true, forceAac)
    total = await totalLength(s)
  }
  if (total == null) return new Response('stream non disponibile', { status: 502 })

  const r = parseRange(range, total)
  if (r && r[0] >= total) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } })
  }
  const [from, to] = r ?? [0, total - 1]

  // Blocchi crescenti (avvio rapido) con un blocco scaricato in anticipo.
  const sizes = [256 * 1024, 512 * 1024]
  let next = from
  let n = 0
  let retries = 0
  const plan = () => {
    if (next > to) return null
    const size = sizes[n++] ?? CHUNK
    const range: [number, number] = [next, Math.min(next + size - 1, to)]
    next = range[1] + 1
    return range
  }
  const load = async ([a, b]: [number, number]): Promise<Uint8Array> => {
    let up = await fetchRange(s, a, b)
    if ((up.status === 403 || up.status === 410) && retries < 2) {
      console.warn(`[stream] ${videoId}: ${s.client}/${s.itag} ${up.status} a ${a}-${b} di ${total}`)
      retries++
      s = await nextClient(videoId, s, forceAac)
      up = await fetchRange(s, a, b)
    }
    if (!up.ok) throw new Error(`upstream ${up.status}`)
    return new Uint8Array(await up.arrayBuffer())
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
  let s = await resolveStream(videoId)
  const total = await totalLength(s)
  if (total == null) throw new Error('lunghezza sconosciuta')
  let pos = 0
  let retries = 0
  while (pos < total) {
    const end = Math.min(pos + CHUNK - 1, total - 1)
    let up = await fetchRange(s, pos, end)
    if ((up.status === 403 || up.status === 410) && retries < 3) {
      retries++
      s = await nextClient(videoId, s)
      continue
    }
    if (!up.ok) throw new Error(`upstream ${up.status}`)
    const buf = new Uint8Array(await up.arrayBuffer())
    if (!buf.byteLength) break
    await write(buf)
    pos += buf.byteLength
    onProgress?.(pos, total)
  }
  return { bytes: pos, mime: s.mime, loudnessDb: s.loudnessDb }
}


/**
 * Cosa offre davvero YouTube al tuo account: bitrate massimo AAC e Opus su un
 * brano di prova. Senza Premium: AAC ~131 e Opus ~146 kbps; con Premium sale
 * fino a ~256 kbps (itag 141 / 774).
 */
export async function probeQuality(): Promise<{ aac: number; opus: number; premium: boolean }> {
  const yt = await getYTAnon()
  let aac = 0
  let opus = 0
  for (const client of ['VISIONOS', 'IOS', 'ANDROID_VR']) {
    try {
      const info = await yt.getBasicInfo('AmWqsuboukU', { client: client as any })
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
  const k = (b: number) => Math.round(b / 1000)
  return { aac: k(aac), opus: k(opus), premium: Math.max(aac, opus) > 200_000 }
}
