/**
 * Account Google (facoltativo). Il cookie di music.youtube.com arriva
 * dall'app (login nella pagina ufficiale Google) e resta solo sul dispositivo,
 * nella cartella dati privata dell'app, cifrato con la chiave del
 * Keychain / Keystore (vedi secret.ts).
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { seal, unseal } from './secret.js'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
const FILE = path.join(DIR, 'auth.json')

let cookie: string | null | undefined

export function getCookie(): string | undefined {
  if (cookie === undefined) {
    try {
      const { value, migrate } = existsSync(FILE)
        ? unseal<{ cookie?: string }>(readFileSync(FILE, 'utf8'))
        : { value: null, migrate: false }
      cookie = value?.cookie ?? null
      if (migrate && cookie) setCookie(cookie) // file in chiaro di una versione precedente → cifrato
    } catch {
      cookie = null
    }
  }
  return cookie || process.env.YT_COOKIE || undefined
}

/** Cookie e ora dell'accesso (per la sincronizzazione tra dispositivi). */
export function getCookieInfo(): { cookie: string; at: number } | null {
  try {
    if (!existsSync(FILE)) return null
    const { value } = unseal<{ cookie?: string; at?: number }>(readFileSync(FILE, 'utf8'))
    return value?.cookie ? { cookie: value.cookie, at: value.at ?? 0 } : null
  } catch {
    return null
  }
}

export function setCookie(value: string | null, at = Date.now()) {
  cookie = value
  mkdirSync(DIR, { recursive: true })
  if (value) {
    writeFileSync(FILE, seal({ cookie: value, at }), { mode: 0o600 })
    chmodSync(FILE, 0o600)
  } else rmSync(FILE, { force: true })
}
