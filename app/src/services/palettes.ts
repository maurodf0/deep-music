/**
 * Cache condivisa delle palette delle copertine.
 *
 * Il colore del brano deve comparire subito, mai un colore provvisorio. Per
 * questo la palette si cerca qui prima di chiederla al bridge, e la cache si
 * riempie in anticipo: dalle pagine di album/playlist/artista (che la palette
 * la ricevono già), dai prossimi brani in coda e dal tocco su una riga. Resta
 * salvata fra un avvio e l'altro, così i brani già ascoltati partono colorati.
 */
import type { Palette } from '../../../shared/music'
import { ref } from 'vue-lynx'
import { api } from '../api/client'
import { loadState, saveState } from './storage'

const MAX = 400
const STORE_KEY = 'palettes'

const cache = new Map<string, Palette>()
const inflight = new Map<string, Promise<Palette>>()
/** Cresce a ogni palette nuova: rende reattiva la lettura della cache. */
const version = ref(0)

/**
 * Chiave stabile di una copertina: la stessa immagine arriva con dimensioni
 * diverse (=w120-h120, =w544-h544…, hqdefault/mqdefault), ma i colori sono gli stessi.
 */
export function artKey(url: string): string {
  if (/googleusercontent\.com|ggpht\.com/.test(url)) return url.replace(/=.*$/, '')
  const yt = url.match(/i\.ytimg\.com\/vi(?:_webp)?\/([^/]+)\//)
  if (yt) return `yt:${yt[1]}`
  return url
}

function store(key: string, p: Palette) {
  cache.delete(key)
  cache.set(key, p)
  if (cache.size > MAX) cache.delete(cache.keys().next().value as string)
  version.value++
  saveState(STORE_KEY, [...cache.entries()], 3000)
}

/** Palette già nota per questa copertina (nessuna richiesta di rete). */
export function cachedPalette(url: string | undefined): Palette | undefined {
  void version.value
  return url ? cache.get(artKey(url)) : undefined
}

/** Registra una palette ricevuta insieme ai dati di una pagina. */
export function rememberPalette(url: string | undefined, p: Palette | undefined) {
  if (!url || !p) return
  const key = artKey(url)
  if (cache.get(key) !== p) store(key, p)
}

/** Palette della copertina: dalla cache, altrimenti dal bridge (una sola richiesta per copertina). */
export function fetchPalette(url: string): Promise<Palette> {
  const key = artKey(url)
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  let req = inflight.get(key)
  if (!req) {
    req = api.palette(url).then(
      (p) => {
        inflight.delete(key)
        store(key, p)
        return p
      },
      (e) => {
        inflight.delete(key)
        throw e
      },
    )
    inflight.set(key, req)
  }
  return req
}

/**
 * Scarica in anticipo, senza aspettare né segnalare errori. Al massimo
 * PREFETCH_PARALLEL richieste insieme; le più recenti passano avanti (sono le
 * righe appena comparse a schermo) e le troppo vecchie si scartano.
 */
const PREFETCH_PARALLEL = 3
const PREFETCH_QUEUE = 40
const queue: string[] = []
let running = 0
export function prefetchPalette(url: string | undefined, urgent = false) {
  if (!url) return
  const key = artKey(url)
  if (cache.has(key) || inflight.has(key)) return
  if (urgent) {
    fetchPalette(url).catch(() => {})
    return
  }
  const at = queue.indexOf(url)
  if (at >= 0) queue.splice(at, 1)
  queue.push(url)
  if (queue.length > PREFETCH_QUEUE) queue.shift()
  pump()
}
function pump() {
  while (running < PREFETCH_PARALLEL && queue.length) {
    const url = queue.pop() as string
    if (cache.has(artKey(url))) continue
    running++
    fetchPalette(url)
      .catch(() => {})
      .finally(() => {
        running--
        pump()
      })
  }
}

let restored: Promise<void> | null = null
/** Ripristina la cache salvata (una volta sola). */
export function restorePalettes(): Promise<void> {
  restored ??= loadState<Array<[string, Palette]>>(STORE_KEY).then(
    (saved) => {
      if (!Array.isArray(saved)) return
      // quelle arrivate nel frattempo sono più recenti: non si sovrascrivono
      for (const [k, p] of saved) if (p?.primary && !cache.has(k)) cache.set(k, p)
      while (cache.size > MAX) cache.delete(cache.keys().next().value as string)
      version.value++
    },
    () => {},
  )
  return restored
}
