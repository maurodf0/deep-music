import raw from '../../CHANGELOG.md?raw'

/** Le note di CHANGELOG.md (le stesse che l'app mostra all'aggiornamento), lette alla costruzione del sito. */
export interface Release { version: string; date: string; items: { lead: string; rest: string }[] }

export function releases(): Release[] {
  const out: Release[] = []
  for (const line of raw.split('\n')) {
    const h = line.match(/^## (\S+)\s+[—-]\s+(\d{4}-\d{2}-\d{2})/)
    if (h) {
      out.push({ version: h[1], date: h[2], items: [] })
      continue
    }
    const it = line.match(/^- (.+)/)
    if (it && out.length) {
      const text = it[1].trim()
      // «Titolo: spiegazione» → il titolo in evidenza, se è breve
      const i = text.indexOf(': ')
      out[out.length - 1].items.push(i > 0 && i < 48 ? { lead: text.slice(0, i), rest: text.slice(i + 2) } : { lead: '', rest: text })
    }
  }
  return out
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
export const giorno = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MESI[m - 1]} ${y}`
}
