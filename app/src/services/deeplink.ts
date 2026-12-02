/**
 * Link condivisi: music.youtube.com (brano, album, playlist, artista),
 * youtu.be e lo schema deepmusic://. Restituisce cosa aprire in Deep.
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

export function parseLink(raw: string): LinkTarget | null {
  const url = (raw ?? '').trim()
  if (!url) return null

  // invito: deepmusic://together/CODICE oppure un link di YouTube Music con &deeptogether=CODICE
  const invite = url.match(/^deepmusic:\/\/together\/([\w-]+)/i) ?? url.match(/[?&]deeptogether=([\w-]+)/i)
  if (invite) return { type: 'together', id: invite[1] }

  const route = url.match(/^deepmusic:\/\/open\/([\w/-]+)/i)
  if (route) return { type: 'route', id: route[1] }

  // schema proprio: deepmusic://track/ID
  const own = url.match(/^deepmusic:\/\/(track|album|playlist|artist)\/([\w-]+)/i)
  if (own) return { type: own[1].toLowerCase() as LinkTarget['type'], id: own[2] }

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
