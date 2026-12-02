/**
 * Condivisione. I link puntano a YouTube Music, così chi li riceve può aprirli
 * anche senza Deep. Il foglio di condivisione di sistema e gli appunti
 * richiedono il modulo nativo `DeepShare` (vedi docs/native-audio.md): senza,
 * la UI mostra il link da copiare a mano.
 */
import type { Track } from '../../../shared/music'
import { artistNames } from '../utils/format'

export type ShareKind = 'track' | 'album' | 'playlist' | 'artist' | 'local' | 'recap'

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

export function shareUrl(t: ShareTarget): string | null {
  const base = 'https://music.youtube.com'
  switch (t.kind) {
    case 'track':
      return `${base}/watch?v=${t.id}`
    case 'album':
      return `${base}/browse/${t.id}`
    case 'playlist':
      return `${base}/playlist?list=${t.id.startsWith('VL') ? t.id.slice(2) : t.id}`
    case 'artist':
      return `${base}/channel/${t.id}`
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
}

/** Etichetta sulla card */
export const CARD_LABEL: Record<ShareKind, string> = {
  track: 'Brano',
  album: 'Album',
  playlist: 'Playlist',
  artist: 'Artista',
  local: 'Playlist',
  recap: 'Riepilogo',
}

export function shareText(t: ShareTarget): string {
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

/** Copia negli appunti. @returns false se non disponibile */
export function copyText(text: string): boolean {
  const mod = shareModule()
  if (!mod) return false
  mod.copy(text)
  return true
}
