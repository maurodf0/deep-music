/**
 * Persistenza minimale lato bridge: un file JSON per chiave in ./data.
 * L'app ci salva libreria, playlist locali, cronologia ascolti (statistiche)
 * e layout della Home, così i dati sopravvivono a reinstallazioni e si
 * condividono fra dispositivi.
 */
import { mkdir, open, readFile, rename } from 'node:fs/promises'
import path from 'node:path'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i
/** una libreria importata per intero può avere migliaia di brani */
const MAX_BYTES = 40 * 1024 * 1024

export const isValidKey = (key: string) => KEY_RE.test(key)

/**
 * null = il dato non esiste. Un errore di lettura invece si propaga: chi legge
 * non deve scambiarlo per «vuoto» e salvarci sopra.
 */
export async function readState(key: string): Promise<unknown | null> {
  const file = path.join(DIR, `${key}.json`)
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
  try {
    return JSON.parse(text)
  } catch {
    // file rovinato: si riparte, ma l'originale resta da parte
    console.error(`[store] ${key}.json rovinato, conservato come ${key}.json.corrupt`)
    await rename(file, `${file}.corrupt`).catch(() => undefined)
    return null
  }
}

const queues = new Map<string, Promise<void>>()

export function writeState(key: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value)
  if (body.length > MAX_BYTES) return Promise.reject(new Error('stato troppo grande'))
  // Scritture serializzate per chiave + rename atomico.
  const prev = queues.get(key) ?? Promise.resolve()
  const next = prev.then(async () => {
    await mkdir(DIR, { recursive: true })
    const file = path.join(DIR, `${key}.json`)
    // sync prima del rename: se il telefono si spegne non resta un file vuoto
    const f = await open(`${file}.tmp`, 'w')
    try {
      await f.writeFile(body, 'utf8')
      await f.sync()
    } finally {
      await f.close()
    }
    await rename(`${file}.tmp`, file)
  })
  queues.set(key, next.catch(() => {}))
  return next
}
