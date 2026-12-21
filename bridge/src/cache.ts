import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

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
  void rm(fileOf(key), { force: true }).catch(() => undefined)
}

export const MIN = 60 * 1000
export const HOUR = 60 * MIN

/** Svuota tutto (es. dopo login/logout: Home e consigli cambiano). */
export function clearCache() {
  generation++
  store.clear()
  void rm(DIR, { recursive: true, force: true }).catch(() => undefined)
}

/* ------------------------------------------------- pagine salvate su disco */

const DIR = path.join(process.env.DATA_DIR ?? path.resolve('data'), 'pages')
const MAX_FILES = 80
/** oltre questa età non si mostra più: si aspetta quella nuova */
const MAX_STALE = 3 * 24 * 60 * MIN
const fileOf = (key: string) => path.join(DIR, `${createHash('sha1').update(key).digest('hex')}.json`)
/** cambia con l'account: ciò che è partito prima non si salva */
let generation = 0

/**
 * Come `cached`, ma l'ultima risposta resta anche su disco: riaprendo l'app
 * album, playlist e artisti già visti si mostrano subito, e intanto si
 * rinfrescano per la volta dopo.
 */
export function persisted<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key) as Entry<T> | undefined
  if (hit && hit.expires > Date.now()) return hit.value
  const born = generation
  const fresh = () =>
    load().then((data) => {
      if (born === generation) void save(key, data)
      return data
    })
  return cached(key, ttlMs, async () => {
    const saved = await read<T>(key)
    if (!saved || Date.now() - saved.at > MAX_STALE) return fresh()
    if (Date.now() - saved.at > ttlMs) {
      fresh().then(
        (data) => {
          if (born === generation) store.set(key, { value: Promise.resolve(data), expires: Date.now() + ttlMs })
        },
        () => undefined,
      )
    }
    return saved.data
  })
}

async function read<T>(key: string): Promise<{ at: number; data: T } | null> {
  try {
    return JSON.parse(await readFile(fileOf(key), 'utf8')) as { at: number; data: T }
  } catch {
    return null
  }
}

async function save(key: string, data: unknown) {
  try {
    await mkdir(DIR, { recursive: true })
    const file = fileOf(key)
    await writeFile(`${file}.tmp`, JSON.stringify({ at: Date.now(), data }))
    await rename(`${file}.tmp`, file)
    const names = await readdir(DIR)
    if (names.length <= MAX_FILES) return
    const aged = await Promise.all(names.map(async (n) => ({ n, at: (await stat(path.join(DIR, n))).mtimeMs })))
    aged.sort((a, b) => a.at - b.at)
    for (const { n } of aged.slice(0, names.length - MAX_FILES)) await rm(path.join(DIR, n), { force: true })
  } catch {
    // disco pieno o sola lettura: resta la memoria
  }
}
