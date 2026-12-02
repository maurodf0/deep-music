/**
 * Rimozione degli accenti senza dipendere da ICU: il Node incorporato
 * nell'app Android è compilato senza Intl, quindi String.normalize('NFD')
 * non scompone i caratteri. Tabella per i caratteri latini più comuni.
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
