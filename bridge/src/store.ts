/**
 * Persistenza minimale lato bridge: un file JSON per chiave in ./data.
 * L'app ci salva libreria, playlist locali, cronologia ascolti (statistiche)
 * e layout della Home, così i dati sopravvivono a reinstallazioni e si
 * condividono fra dispositivi.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i
const MAX_BYTES = 5 * 1024 * 1024

export const isValidKey = (key: string) => KEY_RE.test(key)

export async function readState(key: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(path.join(DIR, `${key}.json`), 'utf8'))
  } catch {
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
    await writeFile(`${file}.tmp`, body, 'utf8')
    await rename(`${file}.tmp`, file)
  })
  queues.set(key, next.catch(() => {}))
  return next
}
