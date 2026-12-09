/**
 * Minuscolo e senza accenti, SENZA String.prototype.normalize né Intl.
 *
 * Il motore JavaScript di Lynx su Android (PrimJS) non ha `normalize`: chiamarlo
 * durante il disegno di una pagina lanciava un errore e Vue lasciava la pagina
 * vuota (Libreria, ricerca nella Libreria, mood della Home). Stessa tabella di
 * bridge/src/fold.ts, che risolve lo stesso problema nel motore.
 */
const MAP: Record<string, string> = {}
const GROUPS: Record<string, string> = {
  a: 'àáâãäåāăąǎ',
  c: 'çćĉċč',
  d: 'ďđ',
  e: 'èéêëēĕėęě',
  g: 'ĝğġģ',
  h: 'ĥħ',
  i: 'ìíîïĩīĭįı',
  j: 'ĵ',
  k: 'ķ',
  l: 'ĺļľŀł',
  n: 'ñńņňŉ',
  o: 'òóôõöøōŏőǒ',
  r: 'ŕŗř',
  s: 'śŝşšș',
  t: 'ţťŧț',
  u: 'ùúûüũūŭůűųǔ',
  w: 'ŵ',
  y: 'ýÿŷ',
  z: 'źżž',
  ae: 'æ',
  oe: 'œ',
  ss: 'ß',
}
for (const [base, chars] of Object.entries(GROUPS)) for (const ch of chars) MAP[ch] = base

/** minuscolo + senza accenti */
export function fold(s: string): string {
  return s.toLowerCase().replace(/[^\u0000-\u007f]/g, (ch) => MAP[ch] ?? ch)
}

/** confronto alfabetico che ignora maiuscole e accenti (senza localeCompare/Intl) */
export function compareFolded(a: string, b: string): number {
  const x = fold(a)
  const y = fold(b)
  return x < y ? -1 : x > y ? 1 : 0
}
