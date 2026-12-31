import vm from 'node:vm'
import { Innertube, Platform, UniversalCache } from 'youtubei.js'

import { getCookie } from './auth.js'

const LANG = process.env.YT_LANG ?? 'it'
const LOCATION = process.env.YT_LOCATION ?? 'IT'

/**
 * Interprete per il codice del player di YouTube (firma e parametro «n»).
 * Senza, youtubei.js decifra solo i client che danno URL in chiaro; con questo
 * funzionano anche YTMUSIC e TV_SIMPLY, usati come riserva in stream.ts.
 * Il codice gira in un contesto vm isolato, con un tempo massimo.
 */
Platform.shim.eval = (data: { output: string }, env: Record<string, string | undefined>) => {
  const args = [env.n ?? '', env.sp ?? '', env.sig ?? ''].map((v) => JSON.stringify(v)).join(',')
  return vm.runInNewContext(`(function(){${data.output}\nreturn process(${args})})()`, {}, { timeout: 5000 })
}

let instance: Promise<Innertube> | null = null
let createdAt = 0
/** La sessione InnerTube viene rinnovata periodicamente (visitor data, player). */
const MAX_AGE_MS = 6 * 60 * 60 * 1000

export function getYT(): Promise<Innertube> {
  if (!instance || Date.now() - createdAt > MAX_AGE_MS) {
    createdAt = Date.now()
    instance = Innertube.create({
      lang: LANG,
      location: LOCATION,
      cache: new UniversalCache(true, process.env.YT_CACHE_DIR ?? './.cache'),
      retrieve_player: true,
      // Account Google (facoltativo): Home personalizzata, cronologia, Mi piace.
      cookie: getCookie(),
    }).catch((err) => {
      instance = null
      throw err
    })
  }
  return instance
}

/** Forza la ricreazione della sessione (es. dopo errori 403 ripetuti). */
export function resetYT() {
  instance = null
}


/**
 * Sessione ANONIMA, usata solo per ottenere gli stream audio.
 * Con un account collegato youtubei.js aggiunge cookie e Authorization a ogni
 * richiesta, anche a quelle dei client IOS / VISIONOS / ANDROID_VR: YouTube
 * risponde senza flussi utilizzabili e le canzoni restano ferme. Gli stream
 * non hanno bisogno dell'account (le sezioni personali sì, e usano getYT).
 */
let anon: Promise<Innertube> | null = null
let anonAt = 0
let anonCache: UniversalCache | null = null

export function getYTAnon(): Promise<Innertube> {
  if (!anon || Date.now() - anonAt > MAX_AGE_MS) {
    anonAt = Date.now()
    anonCache = new UniversalCache(true, (process.env.YT_CACHE_DIR ?? './.cache') + '-anon')
    anon = Innertube.create({
      lang: LANG,
      location: LOCATION,
      cache: anonCache,
      // i dati di sessione salvati su disco invecchiano: YouTube poi blocca
      // gli stream dopo il primo MB (403). Si rinnovano a ogni nuova sessione.
      enable_session_cache: false,
      retrieve_player: true,
    }).catch((err) => {
      anon = null
      throw err
    })
  }
  return anon
}

export function resetYTAnon() {
  anon = null
}

/**
 * Ricerca nel catalogo, senza account. Con l'account collegato YouTube applica
 * alla ricerca le sue impostazioni: con la «modalità con restrizioni» i brani
 * espliciti spariscono dai risultati (i suggerimenti invece li mostrano) e al
 * loro posto escono brani che non c'entrano. Se la sessione anonima non
 * risponde si ripiega su quella con l'account.
 */
export async function searchMusic(query: string, type?: 'song' | 'album' | 'artist') {
  const run = async (session: Promise<Innertube>) => (await session).music.search(query, type ? { type } : undefined)
  try {
    return await run(getYTAnon())
  } catch (err) {
    if (!getCookie()) throw err
    console.warn('[search] sessione anonima:', err instanceof Error ? err.message : err)
    return run(getYT())
  }
}

/**
 * Sessione anonima completamente nuova: anche i dati salvati su disco
 * (visitor data) vengono buttati. Serve quando YouTube blocca a metà file
 * tutti i client: di solito è la sessione, non il brano.
 */
export async function renewYTAnon() {
  const cache = anonCache
  anon = null
  await cache?.remove('innertube_session_data').catch(() => {})
}
