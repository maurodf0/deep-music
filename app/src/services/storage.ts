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

export async function loadState<T>(key: string): Promise<T | null> {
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
  try {
    const res = await api.getState<T>(key)
    return res.value
  } catch {
    return null
  }
}

const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** Salvataggio con debounce (le statistiche cambiano spesso durante l'ascolto). */
export function saveState(key: string, value: unknown, delayMs = 800) {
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
