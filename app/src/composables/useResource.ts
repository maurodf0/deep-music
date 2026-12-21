import { isIfrMainThread, onScopeDispose, ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue-lynx'

import { loadState, saveState } from '../services/storage'

interface CacheEntry {
  data: unknown
  at: number
}

/** Cache di modulo: tornando su una pagina i dati compaiono subito (stale-while-revalidate). */
const cache = new Map<string, CacheEntry>()
/** nome della copia salvata (il motore accetta solo lettere, cifre, . _ -) */
const storeKey = (k: string) => `res-${k.replace(/[^a-z0-9._-]/gi, '_')}`.slice(0, 64)

/** richieste in corso: la pagina si aggancia a quella partita al tocco */
const inflight = new Map<string, Promise<unknown>>()
function request<T>(k: string, loader: () => Promise<T>): Promise<T> {
  let req = inflight.get(k) as Promise<T> | undefined
  if (!req) {
    req = loader().then(
      (value) => {
        inflight.delete(k)
        cache.set(k, { data: value, at: Date.now() })
        return value
      },
      (e) => {
        inflight.delete(k)
        throw e
      },
    )
    inflight.set(k, req)
  }
  return req
}

/** Prepara in anticipo i dati di una pagina (se non ci sono già, freschi). */
export function prefetchResource<T>(k: string, loader: () => Promise<T>, staleMs: number): Promise<void> {
  const hit = cache.get(k)
  if (hit && Date.now() - hit.at < staleMs) return Promise.resolve()
  return request(k, loader).then(
    () => undefined,
    () => undefined, // ci riprova la pagina, che mostra l'errore
  )
}

export interface Resource<T> {
  data: ShallowRef<T | undefined>
  loading: Ref<boolean>
  error: Ref<string>
  reload: (force?: boolean) => Promise<void>
}

/**
 * Carica dati dal bridge in modo reattivo alla `key`.
 * - key null → nessun caricamento
 * - mostra subito i dati in cache e li rinfresca se più vecchi di `staleMs`
 * - `persist`: l'ultimo risultato resta anche sul telefono, così alla riapertura
 *   dell'app la pagina nasce già completa invece di riempirsi (e spostarsi) dopo
 */
export function useResource<T>(
  key: () => string | null,
  loader: (key: string) => Promise<T>,
  opts: { staleMs?: number; persist?: boolean } = {},
): Resource<T> {
  const staleMs = opts.staleMs ?? 5 * 60_000
  const data = shallowRef<T | undefined>()
  const loading = ref(false)
  const error = ref('')
  let token = 0
  let disposed = false

  async function run(k: string, force = false) {
    let hit = cache.get(k)
    if (!hit && opts.persist) {
      // primo avvio della sessione: l'ultima copia salvata, vecchia (si rinfresca subito)
      const saved = await loadState<T>(storeKey(k)).catch(() => null)
      if (saved != null && !cache.has(k)) {
        hit = { data: saved, at: 0 }
        cache.set(k, hit)
      }
      hit = cache.get(k)
    }
    if (hit) data.value = hit.data as T
    if (hit && !force && Date.now() - hit.at < staleMs) return
    const my = ++token
    loading.value = !hit
    error.value = ''
    try {
      const value = await request(k, () => loader(k))
      if (opts.persist) saveState(storeKey(k), value, 2500)
      if (my === token && !disposed) data.value = value
    } catch (e) {
      if (my === token && !disposed) error.value = e instanceof Error ? e.message : String(e)
    } finally {
      if (my === token && !disposed) loading.value = false
    }
  }

  // Il thread principale (IFR) non ha fetch: si carica solo in background.
  if (!isIfrMainThread()) {
    watch(
      key,
      (k) => {
        if (k) run(k)
        else data.value = undefined
      },
      { immediate: true },
    )
  }

  onScopeDispose(() => {
    disposed = true
  })

  return {
    data,
    loading,
    error,
    reload: async (force = true) => {
      const k = key()
      if (k) await run(k, force)
    },
  }
}
