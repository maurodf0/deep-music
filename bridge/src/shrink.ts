/**
 * Rete di sicurezza contro la perdita di ascolti e libreria.
 *
 * L'app salva sempre il dato intero: se per un errore parte vuota, il primo
 * salvataggio cancellerebbe tutto. Nessuna azione dell'utente toglie però di
 * colpo più di metà degli elementi (la cronologia si svuota solo per intero):
 * un calo così è un errore, e i dati vecchi si uniscono invece di sparire.
 */
import { merge } from './merge.js'

/** sotto questo numero di elementi persi non si interviene */
const MIN_LOST = 20

function count(key: string, v: unknown): number | null {
  if (key === 'history') return Array.isArray(v) ? v.length : null
  if (key === 'library' && v && typeof v === 'object' && !Array.isArray(v)) {
    return Object.values(v).reduce<number>((n, x) => n + (Array.isArray(x) ? x.length : 0), 0)
  }
  return null
}

/** «Cancella cronologia» nelle Impostazioni: l'unico svuotamento voluto. */
export const isClear = (key: string, v: unknown) => key === 'history' && Array.isArray(v) && v.length === 0

export function lostData(key: string, before: unknown, after: unknown): boolean {
  if (isClear(key, after)) return false
  const a = count(key, before)
  const b = count(key, after)
  return a !== null && b !== null && a - b >= MIN_LOST && b < a / 2
}

/** Valore da scrivere al posto di `current`: unito se `next` perderebbe i dati. */
export const keepData = (key: string, current: unknown, next: unknown): unknown =>
  lostData(key, current, next) ? merge(undefined, next, current) : next
