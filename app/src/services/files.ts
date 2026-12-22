/**
 * File scelti o salvati dall'utente (libreria di altri servizi, copie di sicurezza).
 * Android: selettore di sistema, il file passa dal motore. Computer e iPhone:
 * lo fa la pagina (desktop/web/shell.js), che manda i byte al motore.
 */
import { api, type OpenedFile } from '../api/client'

const mod = () => {
  try {
    return typeof NativeModules !== 'undefined' ? NativeModules?.DeepFiles : undefined
  } catch {
    return undefined
  }
}

/** le app più vecchie non hanno il selettore: serve l'aggiornamento completo */
export const canPickFiles = () => !!mod()

/** Apre il selettore e fa leggere il file al motore; null se annullato. */
export async function openFile(): Promise<OpenedFile | null> {
  const m = mod()
  if (!m) return null
  const name = await new Promise<string>((resolve) => m.pick((n: string) => resolve(n || '')))
  if (!name) return null
  // la pagina (computer, iPhone) ha già consegnato il file: arriva la risposta
  if (name.startsWith('{')) {
    const r = JSON.parse(name) as OpenedFile & { error?: string }
    if (r.error) throw new Error(r.error)
    return r
  }
  return api.files.open(name)
}

/** L'importazione prosegue anche ad app chiusa; false dove basta tenerla aperta (computer, iPhone). */
export function importInBackground(): boolean {
  const m = mod()
  if (!m?.importInBackground) return false
  m.importInBackground()
  return true
}

/** Crea la copia di sicurezza e la salva dove vuole l'utente; false se annullato. */
export async function saveBackup(): Promise<boolean> {
  const m = mod()
  if (!m) return false
  const { name } = await api.backup.make()
  return (await new Promise<string>((resolve) => m.save(name, resolve))) === 'ok'
}
