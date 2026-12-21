/**
 * Persistenza dello stato dell'app (libreria, cronologia, preferenze).
 *
 * Ordine di preferenza:
 *  1. modulo nativo NativeLocalStorageModule, se l'app host lo registra;
 *  2. bridge (/api/state/:key) — funziona anche in LynxExplorer e sincronizza
 *     più dispositivi;
 *  3. solo memoria (nessuna persistenza), se nessuno dei due è disponibile.
 */
import { api } from '../api/client'

function nativeStorage() {
  try {
    return typeof NativeModules !== 'undefined' ? NativeModules?.NativeLocalStorageModule : undefined
  } catch {
    return undefined
  }
}

/** Legge un dato; null = non c'è. Se la lettura non riesce lancia un errore. */
async function readState<T>(key: string): Promise<T | null> {
  const native = nativeStorage()
  if (native) {
    const raw = await new Promise<string>((resolve) => native.getStorageItem(`deep:${key}`, resolve))
    if (raw) {
      try {
        return JSON.parse(raw) as T
      } catch {
        /* dato corrotto: ignora */
      }
    }
  }
  return (await api.getState<T>(key)).value
}

/** Per i dati di poco conto (cache, ultimo stato): se la lettura fallisce si parte da zero. */
export async function loadState<T>(key: string): Promise<T | null> {
  try {
    return await readState<T>(key)
  } catch {
    return null
  }
}

/** letti almeno una volta: da qui in poi si possono salvare */
const restored = new Set<string>()
/** lettura non riuscita: finché non riesce, salvare cancellerebbe i dati veri */
const unread = new Set<string>()
const QUICK_MS = [0, 300, 900]
const RETRY_MAX_MS = 15_000
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * Per i dati che non si possono perdere (ascolti, libreria, preferenze).
 * «Il motore non risponde» non vuol dire «non c'è niente»: la chiave resta
 * bloccata in scrittura e si riprova finché la lettura riesce. `apply` riceve
 * il dato e `late` = nel frattempo l'app era aperta senza (va unito a ciò che
 * l'utente ha fatto intanto).
 * @returns false se per ora non si è letto
 */
export async function restoreState<T>(key: string, apply: (value: T | null, late: boolean) => void): Promise<boolean> {
  const attempt = async () => {
    try {
      const value = await readState<T>(key)
      const late = unread.delete(key)
      restored.add(key)
      apply(value, late)
      return true
    } catch (e) {
      console.warn(`[storage] ${key} non letto`, e instanceof Error ? e.message : String(e))
      return false
    }
  }
  const started = Date.now()
  for (const ms of QUICK_MS) {
    // un motore lento (timeout) non deve tenere ferma l'apertura
    if (ms && Date.now() - started > 4000) break
    if (ms) await sleep(ms)
    if (await attempt()) return true
  }
  // ricarica non riuscita: in memoria ci sono già i dati veri
  if (restored.has(key)) return false
  if (!unread.has(key)) {
    unread.add(key)
    void (async () => {
      for (let ms = 1000; unread.has(key); ms = Math.min(ms * 2, RETRY_MAX_MS)) {
        await sleep(ms)
        if (unread.has(key)) await attempt()
      }
    })()
  }
  return false
}

const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** Salvataggio con debounce (le statistiche cambiano spesso durante l'ascolto). */
export function saveState(key: string, value: unknown, delayMs = 800) {
  if (unread.has(key)) return // vedi restoreState
  const prev = timers.get(key)
  if (prev) clearTimeout(prev)
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key)
      const native = nativeStorage()
      if (native) native.setStorageItem(`deep:${key}`, JSON.stringify(value))
      api.putState(key, value).catch(() => {
        /* bridge offline: resta in memoria / nativo */
      })
    }, delayMs),
  )
}
