/**
 * Copertine che non si caricano (link scaduto, miniatura video sparita…):
 * Artwork e HeroArtwork segnalano qui l'errore definitivo e il player
 * chiede al bridge la copertina aggiornata del brano.
 */
type Listener = (src: string) => void
const listeners = new Set<Listener>()

export function onArtFailed(fn: Listener) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function artFailed(src: string | undefined) {
  if (!src) return
  for (const fn of listeners) fn(src)
}
