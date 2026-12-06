/**
 * «Playlist da una descrizione»: una frase in italiano («rock tranquillo per
 * studiare la sera», «anni 80 da cantare in macchina», «come Vasco») diventa
 * parole da cercare su YouTube Music e generi da pescare tra i tuoi ascolti.
 * Niente intelligenza artificiale: un dizionario di generi, umori, momenti ed
 * epoche, e tutto quello che non riconosce si cerca così com'è.
 */

export type DescribeKind = 'genre' | 'mood' | 'moment' | 'era' | 'lang'

interface Entry {
  kind: DescribeKind
  /** come lo mostra Deep */
  label: string
  /** parole che lo fanno scattare (minuscole, senza accenti; prefissi con *) */
  words: string[]
  /** cosa si cerca su YouTube Music */
  search: string
  /** genere dei tuoi artisti (Deezer, in italiano) che corrisponde */
  genre?: RegExp
}

const DICT: Entry[] = [
  /* generi */
  { kind: 'genre', label: 'Rock', words: ['rock', 'rockettar*'], search: 'rock', genre: /rock|alternative/i },
  { kind: 'genre', label: 'Pop', words: ['pop'], search: 'pop', genre: /pop/i },
  { kind: 'genre', label: 'Rap', words: ['rap', 'hip hop', 'hiphop', 'trap'], search: 'rap hip hop', genre: /rap|hip/i },
  { kind: 'genre', label: 'Indie', words: ['indie'], search: 'indie', genre: /indie|alternative/i },
  { kind: 'genre', label: 'Elettronica', words: ['elettronic*', 'electro*', 'techno', 'house', 'edm'], search: 'electronic', genre: /elettronic|electro|dance|techno|house/i },
  { kind: 'genre', label: 'Dance', words: ['dance', 'disco', 'ballare', 'ballabil*'], search: 'dance hits', genre: /dance|disco/i },
  { kind: 'genre', label: 'Jazz', words: ['jazz', 'swing'], search: 'jazz', genre: /jazz/i },
  { kind: 'genre', label: 'Blues', words: ['blues'], search: 'blues', genre: /blues/i },
  { kind: 'genre', label: 'Soul', words: ['soul', 'funk', 'r&b', 'rnb'], search: 'soul r&b', genre: /soul|funk|r&b/i },
  { kind: 'genre', label: 'Classica', words: ['classic*', 'orchestr*', 'pianoforte', 'piano'], search: 'classical piano', genre: /classic/i },
  { kind: 'genre', label: 'Metal', words: ['metal', 'heavy'], search: 'metal', genre: /metal/i },
  { kind: 'genre', label: 'Punk', words: ['punk'], search: 'punk rock', genre: /punk|rock/i },
  { kind: 'genre', label: 'Reggae', words: ['reggae'], search: 'reggae', genre: /reggae/i },
  { kind: 'genre', label: 'Latina', words: ['latin*', 'reggaeton', 'salsa'], search: 'latin reggaeton', genre: /latin/i },
  { kind: 'genre', label: 'Country', words: ['country'], search: 'country', genre: /country/i },
  { kind: 'genre', label: 'Lo-fi', words: ['lofi', 'lo fi'], search: 'lofi beats' },
  { kind: 'genre', label: 'Acustica', words: ['acustic*', 'chitarra'], search: 'acoustic' },
  { kind: 'genre', label: 'Cantautori', words: ['cantautor*'], search: 'cantautori italiani' },
  { kind: 'genre', label: 'Colonne sonore', words: ['colonna sonora', 'colonne sonore', 'film', 'soundtrack'], search: 'soundtrack', genre: /film|colonn/i },

  /* umore */
  { kind: 'mood', label: 'Tranquilla', words: ['tranquill*', 'rilass*', 'calm*', 'chill', 'soft', 'dolc*', 'lent*', 'pace'], search: 'chill' },
  { kind: 'mood', label: 'Allegra', words: ['allegr*', 'felic*', 'solar*', 'buonumore', 'buon umore', 'positiv*', 'estat*'], search: 'happy feel good' },
  { kind: 'mood', label: 'Malinconica', words: ['trist*', 'malincon*', 'nostalgi*', 'piangere', 'cuore spezzato'], search: 'sad songs' },
  { kind: 'mood', label: 'Carica', words: ['caric*', 'energi*', 'grint*', 'potent*', 'veloc*', 'adrenalin*'], search: 'energetic' },
  { kind: 'mood', label: 'Romantica', words: ['romantic*', 'amore', 'innamorat*', 'san valentino'], search: 'love songs' },
  { kind: 'mood', label: 'Sognante', words: ['sogn*', 'atmosfer*', 'ambient'], search: 'dreamy ambient' },
  { kind: 'mood', label: 'Rabbiosa', words: ['rabbi*', 'arrabbiat*', 'sfogar*'], search: 'angry rock' },

  /* momenti */
  { kind: 'moment', label: 'Per studiare', words: ['studi*', 'concentra*', 'lavor*', 'leggere', 'focus'], search: 'focus study' },
  { kind: 'moment', label: 'Allenamento', words: ['palestr*', 'allena*', 'workout', 'sport'], search: 'workout' },
  { kind: 'moment', label: 'Corsa', words: ['corsa', 'correre', 'running', 'jogging'], search: 'running' },
  { kind: 'moment', label: 'Festa', words: ['fest*', 'party', 'serata', 'aperitiv*'], search: 'party' },
  { kind: 'moment', label: 'In viaggio', words: ['macchina', 'auto', 'viaggi*', 'strada', 'guidare'], search: 'road trip' },
  { kind: 'moment', label: 'Per dormire', words: ['dormire', 'sonno', 'nanna', 'addormentar*'], search: 'sleep' },
  { kind: 'moment', label: 'A cena', words: ['cena', 'cucinare', 'pranzo'], search: 'dinner' },
  { kind: 'moment', label: 'Mattina', words: ['mattin*', 'sveglia', 'colazione', 'buongiorno'], search: 'morning' },
  { kind: 'moment', label: 'Sera', words: ['sera', 'notte', 'notturn*', 'tramonto'], search: 'late night' },
  { kind: 'moment', label: 'Da cantare', words: ['cantare', 'karaoke', 'singalong'], search: 'sing along hits' },
  { kind: 'moment', label: 'Estate', words: ['mare', 'spiaggia', 'vacanz*'], search: 'summer hits' },
  { kind: 'moment', label: 'Pioggia', words: ['pioggia', 'piove', 'autunno'], search: 'rainy day' },
  { kind: 'moment', label: 'Natale', words: ['natal*', 'christmas'], search: 'christmas songs' },

  /* epoche */
  { kind: 'era', label: 'Anni 60', words: ['anni 60', 'anni sessanta', '60s'], search: '60s' },
  { kind: 'era', label: 'Anni 70', words: ['anni 70', 'anni settanta', '70s'], search: '70s' },
  { kind: 'era', label: 'Anni 80', words: ['anni 80', 'anni ottanta', '80s'], search: '80s' },
  { kind: 'era', label: 'Anni 90', words: ['anni 90', 'anni novanta', '90s'], search: '90s' },
  { kind: 'era', label: 'Anni 2000', words: ['anni 2000', 'duemila', '2000s'], search: '2000s' },
  { kind: 'era', label: 'Recenti', words: ['nuov*', 'recent*', 'ultim*', 'del momento', 'hit attual*'], search: 'new hits 2026' },
  { kind: 'era', label: 'Classici', words: ['vecchi*', 'senza tempo', 'evergreen', 'intramontabil*'], search: 'greatest hits classics' },

  /* lingua */
  { kind: 'lang', label: 'Italiana', words: ['italian*', 'in italiano'], search: 'italiana', genre: /italian/i },
  { kind: 'lang', label: 'Inglese', words: ['inglese', 'english', 'americana', 'britannic*'], search: 'english' },
  { kind: 'lang', label: 'Spagnola', words: ['spagnol*', 'in spagnolo'], search: 'spanish' },
  { kind: 'lang', label: 'Francese', words: ['frances*', 'in francese'], search: 'french' },
]

/** parole che non dicono niente su cosa cercare */
const STOP = new Set(
  'a ad al alla alle allo ai agli anche che chi con col come da dal dalla dei del della delle di e ed fa fare fammi gli i il in io la le lo mi mia mio musica canzoni canzone brani brano pezzi pezzo playlist per piu po poco qualcosa qualche quando questa questo roba se senza si sia su sul sulla ti tipo tra tu tuoi tue un una uno vorrei voglio metti mettimi dammi crea fai bella bello belle belli molto tanto tanta qualcuno amici amico amica'.split(
    ' ',
  ),
)

const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[àáâäã]/g, 'a')
    .replace(/[èéêë]/g, 'e')
    .replace(/[ìíîï]/g, 'i')
    .replace(/[òóôöõ]/g, 'o')
    .replace(/[ùúûü]/g, 'u')
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export interface Description {
  /** cosa ha capito Deep, nell'ordine della frase */
  found: { kind: DescribeKind; label: string }[]
  /** ricerche da fare su YouTube Music (la prima è la più completa) */
  queries: string[]
  /** generi dei tuoi artisti da includere */
  genres: RegExp[]
  /** «come Vasco», «tipo i Coldplay»: artisti da cui partire */
  artists: string[]
  /** nome proposto per la playlist */
  name: string
}

function matchWord(text: string, w: string): number {
  const re = w.endsWith('*') ? new RegExp(`(?:^| )${w.slice(0, -1).replace(/ /g, ' ')}[a-z]*(?= |$)`) : new RegExp(`(?:^| )${w}(?= |$)`)
  const m = re.exec(text)
  return m ? m.index : -1
}

export function describe(raw: string): Description {
  let text = ` ${fold(raw)} `
  const hits: { at: number; e: Entry }[] = []
  for (const e of DICT) {
    let at = -1
    for (const w of e.words) {
      const i = matchWord(text, w)
      if (i >= 0 && (at < 0 || i < at)) at = i
    }
    if (at >= 0) hits.push({ at, e })
  }
  hits.sort((a, b) => a.at - b.at)

  // «come X», «tipo X», «simile a X», «stile X»: un artista da cui partire
  const artists: string[] = []
  const like = /(?:^| )(?:come|tipo|simil[ei] a(?:i|gli|lla|l)?|stile|(?:canzoni|brani|pezzi|successi|musica) d(?:i|ei|egli|el|ella|ello))\s+(?:i |gli |le |la |il |lo )?(.+?)(?= per | da | con | e | ma |$)/g
  let m: RegExpExecArray | null
  while ((m = like.exec(text))) {
    const name = m[1].trim()
    if (name && !hits.some((h) => h.e.words.some((w) => matchWord(` ${name} `, w) >= 0))) artists.push(name)
  }
  for (const a of artists) text = text.replace(a, ' ')

  // parole che non conosce: si cercano così come sono
  for (const h of hits) for (const w of h.e.words) text = text.replace(new RegExp(` ${w.endsWith('*') ? w.slice(0, -1) + '[a-z]*' : w}(?= )`, 'g'), ' ')
  const rest = text
    .split(' ')
    .filter((w) => w.length > 2 && !STOP.has(w) && !/^(anni|come|tipo|simile|stile)$/.test(w))
    .slice(0, 4)

  const found = hits.map((h) => ({ kind: h.e.kind, label: h.e.label }))
  const terms = hits.map((h) => h.e.search)
  const queries: string[] = []
  const all = [...terms, ...rest].join(' ').trim()
  if (all) queries.push(all)
  // ricerche più strette: genere + momento, umore + epoca…
  const byKind = (k: DescribeKind) => hits.filter((h) => h.e.kind === k).map((h) => h.e.search)
  const g = byKind('genre')
  const others = [...byKind('mood'), ...byKind('moment'), ...byKind('era'), ...byKind('lang')]
  if (g.length && others.length) for (const o of others.slice(0, 2)) queries.push(`${g[0]} ${o}`)
  else if (terms.length > 1) for (const t of terms.slice(0, 2)) queries.push(t)
  if (rest.length && terms.length) queries.push(rest.join(' '))

  const label = raw.trim().replace(/\s+/g, ' ')
  const name = label ? label.charAt(0).toUpperCase() + label.slice(1, 40) : 'La tua playlist'
  return {
    found,
    queries: [...new Set(queries)].slice(0, 4),
    genres: hits.map((h) => h.e.genre).filter((x): x is RegExp => !!x),
    artists: artists.slice(0, 2),
    name,
  }
}

/** idee da toccare quando il campo è vuoto */
export const DESCRIBE_EXAMPLES = ['Rock tranquillo per studiare', 'Anni 80 da cantare in macchina', 'Musica italiana allegra per l’estate', 'Come i Coldplay ma più carica', 'Jazz per una cena tra amici', 'Elettronica per correre']
