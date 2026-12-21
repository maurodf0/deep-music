import { useRouter } from 'vue-router'

import type { AlbumRef, ArtistRef, CollectionCard, ShelfItem, Track } from '../../../shared/music'
import { rememberPreview } from '../services/prefetch'
import { usePlayerStore, playContext } from '../stores/player'
import { useUiStore } from '../stores/ui'

/** Navigazione e azioni comuni (aprire album/artisti, riprodurre elementi di una shelf). */
export function useNav() {
  const router = useRouter()
  const player = usePlayerStore()
  const ui = useUiStore()

  function openCollection(c: CollectionCard) {
    ui.closeNowPlaying()
    rememberPreview(c)
    if (c.kind === 'artist') router.push(`/artist/${c.id}`)
    else if (c.kind === 'album') router.push(`/album/${c.id}`)
    else router.push(`/playlist/${c.id}`)
  }

  function openArtist(a: ArtistRef) {
    if (!a.id) return
    ui.closeNowPlaying()
    router.push(`/artist/${a.id}`)
  }

  function openAlbum(a: AlbumRef | undefined) {
    if (!a?.id) return
    ui.closeNowPlaying()
    router.push(`/album/${a.id}`)
  }

  /** Tocco su un elemento di una shelf: i brani partono con il resto della shelf in coda. */
  function openItem(item: ShelfItem, all: ShelfItem[], source: string) {
    if (item.type === 'collection') return openCollection(item.collection)
    const tracks = all.filter((i): i is { type: 'track'; track: Track } => i.type === 'track').map((i) => i.track)
    player.playQueue(tracks, tracks.indexOf(item.track), { context: playContext('shelf', source) })
  }

  return { router, openCollection, openArtist, openAlbum, openItem }
}
