interface Entry<T> {
  value: Promise<T>
  expires: number
}

const store = new Map<string, Entry<unknown>>()
const MAX_ENTRIES = 2000

/**
 * Memoizza una chiamata asincrona con TTL. Le richieste concorrenti con la
 * stessa chiave condividono la stessa Promise; gli errori non vengono cachati.
 */
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = store.get(key) as Entry<T> | undefined
  if (hit && hit.expires > now) return hit.value

  const value = load().catch((err) => {
    store.delete(key)
    throw err
  })
  store.set(key, { value, expires: now + ttlMs })

  if (store.size > MAX_ENTRIES) {
    for (const [k, e] of store) {
      if (e.expires <= now || store.size > MAX_ENTRIES) store.delete(k)
      if (store.size <= MAX_ENTRIES * 0.8) break
    }
  }
  return value
}

export function invalidate(key: string) {
  store.delete(key)
}

export const MIN = 60 * 1000
export const HOUR = 60 * MIN

/** Svuota tutto (es. dopo login/logout: Home e consigli cambiano). */
export function clearCache() {
  store.clear()
}
