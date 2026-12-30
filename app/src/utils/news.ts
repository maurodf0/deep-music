/** Popup «Novità» dopo un aggiornamento. Funzioni pure (provate in app/test). */
export interface NewsSlide {
  /** disegno della scheda (components/NewsArt.vue) */
  art: 'download' | 'rules' | 'memory' | 'circle' | 'party'
  title: string
  text: string
  /** pagina da aprire per provare subito, oppure «together» per il foglio Ascolta insieme */
  to: string
  cta: string
}
export interface NewsRelease {
  version: string
  slides: NewsSlide[]
}

/** più schede di così non le guarda nessuno */
const MAX_SLIDES = 6

export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0
  }
  return false
}

/**
 * Schede delle versioni arrivate dopo l'ultima vista (la più recente per
 * prima). `seen` assente: chi aggiorna da una versione senza questo popup vede
 * solo quelle della versione in uso.
 */
export function unseenSlides(all: NewsRelease[], current: string, seen: string | null): NewsSlide[] {
  return all
    .filter((r) => (seen ? newer(r.version, seen) && !newer(r.version, current) : r.version === current))
    .flatMap((r) => r.slides)
    .slice(0, MAX_SLIDES)
}
