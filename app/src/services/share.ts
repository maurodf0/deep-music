/**
 * Condivisione. I link aprono Deep (vedi LINK_BASE); chi non ha Deep può
 * ascoltare su YouTube Music dalla stessa pagina. Il foglio di condivisione di sistema e gli appunti
 * richiedono il modulo nativo `DeepShare` (vedi docs/native-audio.md): senza,
 * la UI mostra il link da copiare a mano.
 */
import type { Track } from '../../../shared/music'
import { artistNames } from '../utils/format'

export type ShareKind = 'track' | 'album' | 'playlist' | 'artist' | 'local' | 'recap' | 'week' | 'lyrics'

export interface ShareTarget {
  kind: ShareKind
  id: string
  title: string
  subtitle?: string
  artwork?: string
  /** solo playlist locali: brani da elencare nel testo */
  tracks?: Track[]
  /** riepilogo: righe da scrivere sulla card (top artista, minuti…) */
  lines?: string[]
  /** brani: durata in secondi (la card animata parte dal momento migliore) */
  duration?: number
  /** riepilogo: dati per la card in formato storia (9:16) disegnata dall'app nativa */
  story?: RecapStory
}

export interface RecapStory {
  year: number
  minutes: string
  plays: string
  genre?: string
  persona: string
  artist?: string
  artists: string[]
  songs: { title: string; artist: string; artwork?: string }[]
  /** colore in evidenza (numeri, classifiche) */
  highlight: string
  primary: string
}

/**
 * Pagina dei link di Deep (site/index.html, su GitHub Pages): apre subito
 * l'app Deep; chi non ce l'ha può scaricarla o ascoltare su YouTube Music.
 * I link di music.youtube.com invece li apre l'app YouTube Music.
 */
export const LINK_BASE = 'https://maurodf0.github.io/deep-music/'

/** Link condivisibile che apre Deep. `extra`: parametri aggiuntivi (es. invito). */
export function deepLink(kind: string, id: string, extra: Record<string, string | undefined> = {}, max = 80): string {
  const q = [`${kind}=${encodeURIComponent(id)}`]
  for (const [k, v] of Object.entries(extra)) if (v) q.push(`${k}=${encodeURIComponent(v.slice(0, max))}`)
  return `${LINK_BASE}?${q.join('&')}`
}

export function shareUrl(t: ShareTarget): string | null {
  const meta = { n: t.title, s: t.subtitle }
  switch (t.kind) {
    case 'track':
    case 'album':
    case 'artist':
      return deepLink(t.kind, t.id, meta)
    case 'lyrics':
      return deepLink('track', t.id, meta)
    case 'playlist':
      return deepLink('playlist', t.id.startsWith('VL') ? t.id.slice(2) : t.id, meta)
    default:
      return null // playlist locali: niente link pubblico
  }
}

const KIND_LABEL: Record<ShareKind, string> = {
  track: 'Ascolta',
  album: "Ascolta l'album",
  playlist: 'Ascolta la playlist',
  artist: 'Scopri',
  local: 'La mia playlist',
  recap: 'Il mio anno in musica',
  week: 'La mia settimana in musica',
  lyrics: 'Dal testo di',
}

/** Etichetta sulla card */
export const CARD_LABEL: Record<ShareKind, string> = {
  track: 'Brano',
  album: 'Album',
  playlist: 'Playlist',
  artist: 'Artista',
  local: 'Playlist',
  recap: 'Riepilogo',
  week: 'La mia settimana',
  lyrics: 'Testo',
}

export function shareText(t: ShareTarget): string {
  if (t.kind === 'lyrics' && t.lines?.length) {
    const url = shareUrl(t)
    return `«${t.lines.join(' / ')}»\n— ${t.title}${t.subtitle ? `, ${t.subtitle}` : ''}${url ? `\n${url}` : ''}`
  }
  const head = `${KIND_LABEL[t.kind]} «${t.title}»${t.subtitle ? ` di ${t.subtitle}` : ''}`
  if (t.kind === 'local' && t.tracks?.length) {
    const list = t.tracks
      .slice(0, 30)
      .map((x, i) => `${i + 1}. ${x.title} — ${artistNames(x.artists, '')}`)
      .join('\n')
    return `${head}\n\n${list}${t.tracks.length > 30 ? `\n… e altri ${t.tracks.length - 30}` : ''}`
  }
  const url = shareUrl(t)
  return url ? `${head}\n${url}` : head
}

function shareModule() {
  try {
    return typeof NativeModules !== 'undefined' ? NativeModules?.DeepShare : undefined
  } catch {
    return undefined
  }
}

export const canShareNatively = () => !!shareModule()

/** Apre il foglio di condivisione di sistema. @returns false se non disponibile */
export function nativeShare(t: ShareTarget): boolean {
  const mod = shareModule()
  if (!mod) return false
  mod.share(JSON.stringify({ title: t.title, text: shareText(t), url: shareUrl(t), image: t.artwork }))
  return true
}

/** Condivide un testo qualsiasi (es. un invito). @returns false se non disponibile */
export function shareRawText(title: string, text: string): boolean {
  const mod = shareModule()
  if (!mod) return false
  mod.share(JSON.stringify({ title, text }))
  return true
}

/** Colori della card (dalla copertina): sfondo, profondo, accento, in esadecimale. */
export interface CardColors {
  bg: string
  deep: string
  accent: string
}

/**
 * Condivide la card come immagine (disegnata dall'app, niente screenshot)
 * insieme al testo con il link. Se la card non è disponibile ripiega sul testo.
 * @returns false se non c'è nessun modo di condividere
 */
export function shareCard(t: ShareTarget, colors: CardColors): boolean {
  const mod = shareModule()
  if (!mod) return false
  if (!mod.shareCard) return nativeShare(t)
  mod.shareCard(
    JSON.stringify({
      kind: t.kind,
      label: CARD_LABEL[t.kind],
      title: t.title,
      subtitle: t.subtitle,
      artwork: t.artwork,
      round: t.kind === 'artist',
      lines: t.lines,
      story: t.story,
      text: shareText(t),
      ...colors,
    }),
  )
  return true
}

/** La card animata (video) c'è solo nelle app con il modulo nativo aggiornato. */
export const canShareVideo = () => !!shareModule()?.shareVideo

/**
 * Card animata: video 9:16 per le storie. Per i brani c'è anche l'audio, dal
 * suo momento migliore (circa un terzo del brano). Avanzamento con l'evento
 * nativo «deepCardVideo». @returns false se non disponibile
 */
export function shareVideoCard(t: ShareTarget, colors: CardColors): boolean {
  const mod = shareModule()
  if (!mod?.shareVideo) return false
  const d = t.duration ?? 0
  const start = d > 40 ? Math.min(d * 0.34, d - 14) : 0
  mod.shareVideo(
    JSON.stringify({
      kind: t.kind,
      label: t.kind === 'track' ? 'Ora in ascolto' : CARD_LABEL[t.kind],
      title: t.title,
      subtitle: t.subtitle,
      artwork: t.artwork,
      round: t.kind === 'artist',
      text: shareText(t),
      audioId: t.kind === 'track' ? t.id : undefined,
      audioStart: Math.round(start),
      ...colors,
    }),
  )
  return true
}

/** Copia negli appunti. @returns false se non disponibile */
export function copyText(text: string): boolean {
  const mod = shareModule()
  if (!mod) return false
  mod.copy(text)
  return true
}
