/**
 * Cifratura dei file con credenziali (cookie Google, sessione Last.fm).
 *
 * La chiave (SECRET_KEY, 32 byte in esadecimale) vive nel Keychain (Mac,
 * iPhone) o nel Keystore (Android): l'app la legge all'avvio e la passa al
 * motore. Sul disco restano solo dati cifrati (AES-256-GCM).
 * Senza chiave (sviluppo) i file restano in chiaro come prima.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const hex = process.env.SECRET_KEY ?? ''
delete process.env.SECRET_KEY
const KEY = /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, 'hex') : null

export const canSeal = KEY !== null

interface Sealed {
  sealed: 1
  iv: string
  tag: string
  data: string
}

const isSealed = (v: unknown): v is Sealed => !!v && typeof v === 'object' && (v as Sealed).sealed === 1

/** Oggetto → testo da scrivere su disco (cifrato se c'è la chiave). */
export function seal(value: unknown): string {
  const plain = JSON.stringify(value)
  if (!KEY) return plain
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', KEY, iv)
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  const out: Sealed = { sealed: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }
  return JSON.stringify(out)
}

/**
 * Testo letto da disco → oggetto. `migrate` = il file era in chiaro e va
 * riscritto cifrato. Restituisce null se non si può decifrare (chiave
 * cambiata o assente): l'utente dovrà accedere di nuovo.
 */
export function unseal<T>(text: string): { value: T | null; migrate: boolean } {
  const raw = JSON.parse(text) as unknown
  if (!isSealed(raw)) return { value: raw as T, migrate: canSeal }
  if (!KEY) return { value: null, migrate: false }
  try {
    const d = createDecipheriv('aes-256-gcm', KEY, Buffer.from(raw.iv, 'base64'))
    d.setAuthTag(Buffer.from(raw.tag, 'base64'))
    const plain = Buffer.concat([d.update(Buffer.from(raw.data, 'base64')), d.final()]).toString('utf8')
    return { value: JSON.parse(plain) as T, migrate: false }
  } catch {
    return { value: null, migrate: false }
  }
}
