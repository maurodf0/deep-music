import { isIfrMainThread, onScopeDispose, ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue-lynx'

interface CacheEntry {
  data: unknown
  at: number
}

/** Cache di modulo: tornando su una pagina i dati compaiono subito (stale-while-revalidate). */
const cache = new Map<string, CacheEntry>()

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
 */
export function useResource<T>(
  key: () => string | null,
  loader: (key: string) => Promise<T>,
  opts: { staleMs?: number } = {},
): Resource<T> {
  const staleMs = opts.staleMs ?? 5 * 60_000
  const data = shallowRef<T | undefined>()
  const loading = ref(false)
  const error = ref('')
  let token = 0
  let disposed = false

  async function run(k: string, force = false) {
    const hit = cache.get(k)
    if (hit) data.value = hit.data as T
    if (hit && !force && Date.now() - hit.at < staleMs) return
    const my = ++token
    loading.value = !hit
    error.value = ''
    try {
      const value = await loader(k)
      cache.set(k, { data: value, at: Date.now() })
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
