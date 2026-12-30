/**
 * Copia di sicurezza in un file: libreria, playlist, cronologia, preferenze.
 * Niente accessi né chiavi: il file si può tenere ovunque. Ripristinando si
 * unisce a ciò che c'è già, senza togliere niente.
 */
import { merge } from './merge.js'
import { readState, writeState } from './store.js'

const APP = 'deep-music'
/** dati della copia (chiavi di /api/state) */
const KEYS = ['library', 'history', 'genres', 'prefs', 'episodes'] as const
/** preferenze legate a questo dispositivo o personali: non si copiano */
const PRIVATE_PREFS = ['bridgeUrl', 'onboarded', 'alarm', 'friendCode', 'tips', 'autoDl']

export interface Backup {
  app: typeof APP
  v: 1
  at: number
  data: Partial<Record<(typeof KEYS)[number], unknown>>
}

const prefsOut = (v: unknown) => {
  const copy = { ...(v as Record<string, unknown>) }
  for (const k of PRIVATE_PREFS) delete copy[k]
  return copy
}

export async function makeBackup(): Promise<Backup> {
  const data: Backup['data'] = {}
  for (const k of KEYS) {
    const v = await readState(k)
    if (v != null) data[k] = k === 'prefs' ? prefsOut(v) : v
  }
  return { app: APP, v: 1, at: Date.now(), data }
}

/** Il contenuto di un file, se è una copia di Deep. */
export function parseBackup(text: string): Backup | null {
  try {
    const b = JSON.parse(text) as Backup
    return b?.app === APP && b.data && typeof b.data === 'object' ? b : null
  } catch {
    return null
  }
}

type Counted = { liked?: unknown[]; playlists?: unknown[]; saved?: unknown[] }
export function backupInfo(b: Backup) {
  const lib = (b.data.library ?? {}) as Counted
  return {
    at: b.at,
    playlists: lib.playlists?.length ?? 0,
    liked: lib.liked?.length ?? 0,
    saved: lib.saved?.length ?? 0,
    plays: Array.isArray(b.data.history) ? b.data.history.length : 0,
  }
}

/** `write`: dove passano le scritture (index.ts avvisa anche la sincronizzazione). */
export async function restoreBackup(b: Backup, write: (k: string, v: unknown) => Promise<void> = writeState) {
  for (const k of KEYS) {
    const old = b.data[k]
    if (old == null || typeof old !== 'object') continue
    const now = await readState(k)
    // preferenze: valgono quelle della copia; il resto si unisce
    if (k === 'prefs') await write(k, { ...((now ?? {}) as object), ...prefsOut(old) })
    else if (Array.isArray(old) !== Array.isArray(now ?? old)) continue
    else await write(k, merge(undefined, now ?? undefined, old))
  }
}
