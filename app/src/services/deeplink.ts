import { LINK_BASE } from './share'

/**
 * Link condivisi: la pagina dei link di Deep (LINK_BASE), music.youtube.com
 * (brano, album, playlist, artista), youtu.be e lo schema deepmusic://. Restituisce cosa aprire in Deep.
 */
export type LinkTarget =
  | { type: 'track'; id: string }
  | { type: 'album'; id: string }
  | { type: 'playlist'; id: string }
  | { type: 'artist'; id: string }
  /** pagina interna: deepmusic://open/settings/appearance */
  | { type: 'route'; id: string }
  /** playlist, album o brano di Spotify: si importa (id = link completo) */
  | { type: 'spotify'; id: string }
  /** invito ad «Ascolta insieme» (id = codice della sessione) */
  | { type: 'together'; id: string }
  /** invito a un mix in comune (id = codice) */
  | { type: 'blend'; id: string }
  /** invito a una playlist con gli amici (id = codice, name = nome della playlist) */
  | { type: 'lista'; id: string; name: string }
  /** invito a vedere cosa ascolta un amico (id = suo codice) */
  | { type: 'friend'; id: string; name: string }
  /** scorciatoia dell'icona Android: deepmusic://action/resume|mix|search|liked */
  | { type: 'action'; id: string }
  /** dedica: un brano con un messaggio (id = brano) */
  | { type: 'dedica'; id: string; msg: string; from: string; title: string; artist: string }
  /** QR di accesso mostrato da un altro dispositivo (id = codice, pk = sua chiave pubblica) */
  | { type: 'login'; id: string; pk: string; name: string }

export function parseLink(raw: string): LinkTarget | null {
  const url = (raw ?? '').trim()
  if (!url) return null

  // invito: deepmusic://together/CODICE oppure un link di YouTube Music con &deeptogether=CODICE
  const invite = url.match(/^deepmusic:\/\/together\/([\w-]+)/i) ?? url.match(/[?&]deeptogether=([\w-]+)/i)
  if (invite) return { type: 'together', id: invite[1] }
  const blend = url.match(/^deepmusic:\/\/blend\/([\w-]+)/i)
  if (blend) return { type: 'blend', id: blend[1] }
  const action = url.match(/^deepmusic:\/\/action\/(resume|mix|search|liked)\b/i)
  if (action) return { type: 'action', id: action[1].toLowerCase() }
  const lista = url.match(/^deepmusic:\/\/lista\/([\w-]+)\??(.*)$/i)
  if (lista) return { type: 'lista', id: lista[1], name: decodeParam(lista[2] ?? '', 'n', 40) }
  const friend = url.match(/^deepmusic:\/\/amico\/([\w-]+)\??(.*)$/i)
  if (friend) return { type: 'friend', id: friend[1], name: decodeParam(friend[2] ?? '', 'n', 24) }
  const ded = url.match(/^deepmusic:\/\/dedica\/([\w-]+)\??(.*)$/i)
  if (ded) return dedica(ded[1], ded[2] ?? '')

  // pagina dei link di Deep: …/deep-music/?track=ID, ?together=CODICE…
  if (url.startsWith(LINK_BASE) || url.startsWith(LINK_BASE.replace(/\/$/, '?'))) {
    const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : ''
    const p = (k: string) => query.match(new RegExp(`(?:^|&)${k}=([\\w-]+)`))?.[1]
    const code = p('together')
    if (code) return { type: 'together', id: code }
    const blendCode = p('blend')
    if (blendCode) return { type: 'blend', id: blendCode }
    const listaCode = p('lista')
    if (listaCode) return { type: 'lista', id: listaCode, name: decodeParam(query, 'n', 40) }
    const friendCode = p('amico')
    if (friendCode) return { type: 'friend', id: friendCode, name: decodeParam(query, 'n', 24) }
    const dedicaId = p('dedica')
    if (dedicaId) return dedica(dedicaId, query)
    const login = p('login')
    const pk = p('pk')
    if (login && pk) return { type: 'login', id: login, pk, name: decodeParam(query, 'n') }
    for (const k of ['track', 'album', 'playlist', 'artist'] as const) {
      const id = p(k)
      if (id) return { type: k, id }
    }
    return null
  }

  // deepmusic://login/CODICE?pk=…&n=… (dalla pagina dei link)
  const qrLogin = url.match(/^deepmusic:\/\/login\/([\w-]+)\?(.*)$/i)
  if (qrLogin) {
    const pk = qrLogin[2].match(/(?:^|&)pk=([\w-]+)/)?.[1]
    return pk ? { type: 'login', id: qrLogin[1], pk, name: decodeParam(qrLogin[2], 'n') } : null
  }

  const route = url.match(/^deepmusic:\/\/open\/([\w/-]+)/i)
  if (route) return { type: 'route', id: route[1] }

  // schema proprio: deepmusic://track/ID
  const own = url.match(/^deepmusic:\/\/(track|album|playlist|artist)\/([\w-]+)/i)
  if (own) return { type: own[1].toLowerCase() as 'track' | 'album' | 'playlist' | 'artist', id: own[2] }

  if (/^(https?:\/\/open\.spotify\.com\/(intl-[a-z-]+\/)?(embed\/)?(playlist|album|track)\/|spotify:(playlist|album|track):)/i.test(url)) {
    return { type: 'spotify', id: url }
  }

  const short = url.match(/^https?:\/\/youtu\.be\/([\w-]{11})/i)
  if (short) return { type: 'track', id: short[1] }

  if (!/^https?:\/\/(music|www|m)\.youtube\.com\//i.test(url)) return null

  const path = url.replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0]
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : ''
  const q = (k: string) => query.match(new RegExp(`(?:^|&)${k}=([\\w-]+)`))?.[1]

  if (path.startsWith('/watch')) {
    const v = q('v')
    if (v) return { type: 'track', id: v }
    const l = q('list')
    return l ? { type: 'playlist', id: l } : null
  }
  if (path.startsWith('/playlist')) {
    const l = q('list')
    return l ? { type: 'playlist', id: l.replace(/^VL/, '') } : null
  }
  const browse = path.match(/^\/browse\/([\w-]+)/)
  if (browse) {
    const id = browse[1]
    if (id.startsWith('MPRE') || id.startsWith('OLAK')) return { type: 'album', id }
    if (id.startsWith('VL')) return { type: 'playlist', id: id.slice(2) }
    if (id.startsWith('UC')) return { type: 'artist', id }
    return null
  }
  const channel = path.match(/^\/channel\/(UC[\w-]+)/)
  if (channel) return { type: 'artist', id: channel[1] }
  return null
}

function dedica(id: string, query: string): LinkTarget {
  return { type: 'dedica', id, msg: decodeParam(query, 'm', 200), from: decodeParam(query, 'f'), title: decodeParam(query, 'n', 80), artist: decodeParam(query, 's', 80) }
}

/** valore di un parametro del link, decodificato (nomi con spazi e accenti) */
function decodeParam(query: string, k: string, max = 40): string {
  const raw = query.match(new RegExp(`(?:^|&)${k}=([^&#]*)`))?.[1] ?? ''
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' ')).slice(0, max)
  } catch {
    return ''
  }
}
