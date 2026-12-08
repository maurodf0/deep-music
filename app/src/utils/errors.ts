/**
 * Errori spiegati in italiano: nessun testo tecnico («fetch failed», codici
 * HTTP, messaggi in inglese) arriva sullo schermo. Ogni errore diventa titolo,
 * spiegazione e l'azione che lo risolve.
 */
export type ErrorAction = 'retry' | 'offline' | 'login'

export interface FriendlyError {
  title: string
  message: string
  action: ErrorAction
}

const OFFLINE: FriendlyError = { title: 'Sei offline', message: 'Controlla la connessione. Intanto puoi ascoltare i brani scaricati.', action: 'offline' }
const SLOW: FriendlyError = { title: 'YouTube non risponde', message: 'Di solito passa in un minuto: riprova.', action: 'retry' }
const LOGIN: FriendlyError = { title: 'Accedi di nuovo', message: 'L\'accesso a Google è scaduto: rientra dalle impostazioni dell\'account.', action: 'login' }
const UNKNOWN: FriendlyError = { title: 'Qualcosa non ha funzionato', message: 'Riprova. Se continua, scrivicelo da Aiuto e info → Dicci la tua.', action: 'retry' }

/** Testo d'errore (anche tecnico) → spiegazione per chi usa l'app. */
export function friendlyError(raw: unknown): FriendlyError {
  const msg = (raw instanceof Error ? raw.message : String(raw ?? '')).trim()
  const low = msg.toLowerCase()
  if (!msg) return UNKNOWN
  if (/nessuna connessione|offline|fetch failed|failed to fetch|network|enotfound|eai_again|econnrefused|internet/.test(low)) return OFFLINE
  if (/lenta|timeout|timed out|etimedout|econnreset|socket hang up|aborted|errore 50[234]/.test(low)) return SLOW
  if (/401|403|login|sign in|accesso scaduto|cookie/.test(low)) return LOGIN
  // un messaggio già scritto in italiano dal motore resta com'è
  if (/^[A-ZÀ-Ü][^]*[a-zà-ü]/.test(msg) && /\b(il|la|non|di|un|una|riprova|brano|playlist)\b/i.test(msg) && !/error|failed|undefined|null|cannot/i.test(msg)) {
    return { ...UNKNOWN, message: msg }
  }
  return UNKNOWN
}

/** Una riga sola, per i toast: il titolo, o il messaggio del motore se era già in italiano. */
export function errorText(raw: unknown): string {
  const e = friendlyError(raw)
  return e.action === 'retry' && e.title === UNKNOWN.title && e.message !== UNKNOWN.message ? e.message : e.title
}
