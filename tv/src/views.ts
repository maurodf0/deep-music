/** Schermate dell'app TV. Ogni schermata è un elemento con classe .view. */
import type { ArtistDetail, CollectionCard, CollectionDetail, SearchResults, Shelf, ShelfItem, Track } from '../../shared/music'
import { api } from './api'
import { art, h, icon, time } from './dom'
import { focus, focusables } from './nav'
import { player, onChange, playList } from './player'

export interface View {
  el: HTMLElement
  /** ultimo elemento selezionato (si torna lì con Indietro) */
  last?: HTMLElement | null
  /** chiamata quando la schermata torna in primo piano */
  onShow?: () => void
  destroy?: () => void
}

export interface Nav {
  open(v: View): void
  openCollection(c: CollectionCard): void
  toast(msg: string): void
  showPlayer(): void
  fail(err: unknown, retry: () => void, into: HTMLElement): void
}

const names = (t: Track) => t.artists.map((a) => a.name).join(', ')

/* ------------------------------------------------------------------ pezzi */

function loading(): HTMLElement {
  return h('div', { class: 'loading' }, h('div', { class: 'spinner' }), h('div', { text: 'Carico dal telefono…' }))
}

export function stateBox(title: string, text: string, actions: { label: string; run: () => void }[]): HTMLElement {
  return h(
    'div',
    { class: 'state' },
    h('div', { class: 'state-title', text: title }),
    h('div', { class: 'state-text', text: text }),
    h(
      'div',
      { class: 'state-actions' },
      actions.map((a, i) => h('button', { class: `f btn${i === 0 ? ' btn--primary' : ''}`, onclick: a.run }, a.label)),
    ),
  )
}

function trackCard(t: Track, onPick: () => void, wide = false): HTMLElement {
  return h(
    'button',
    { class: `f card${wide ? ' card--wide' : ''}`, onclick: onPick, 'aria-label': `${t.title}, ${names(t)}` },
    h('div', { class: 'card-art' }, t.artwork ? h('img', { src: art(t.artwork, wide ? 720 : 400), alt: '', loading: 'lazy' }) : null),
    h('div', { class: 'card-title', text: t.title }),
    h('div', { class: 'card-sub', text: names(t) }),
  )
}

function collectionCard(c: CollectionCard, nav: Nav): HTMLElement {
  const round = c.kind === 'artist'
  return h(
    'button',
    { class: `f card${round ? ' card--round' : ''}`, onclick: () => nav.openCollection(c), 'aria-label': c.title },
    h('div', { class: 'card-art' }, c.artwork ? h('img', { src: art(c.artwork, 400), alt: '', loading: 'lazy' }) : null),
    h('div', { class: 'card-title', text: c.title }),
    c.subtitle ? h('div', { class: 'card-sub', text: c.subtitle }) : null,
  )
}

function shelf(title: string, cards: HTMLElement[], subtitle?: string): HTMLElement | null {
  if (!cards.length) return null
  return h(
    'section',
    { class: 'shelf' },
    h('div', { class: 'shelf-head' }, h('h2', { class: 'shelf-title', text: title }), subtitle ? h('div', { class: 'shelf-sub', text: subtitle }) : null),
    h('div', { class: 'shelf-row' }, cards),
  )
}

function shelfFrom(s: Shelf, nav: Nav): HTMLElement | null {
  const tracks: Track[] = []
  for (const i of s.items) if (i.type === 'track') tracks.push(i.track)
  const cards = s.items.map((i: ShelfItem) =>
    i.type === 'track'
      ? trackCard(i.track, () => playList(tracks, tracks.indexOf(i.track)), s.layout === 'videos')
      : collectionCard(i.collection, nav),
  )
  return shelf(s.title, cards, s.subtitle)
}

function trackRow(t: Track, i: number, onPick: () => void, showArt = false): HTMLElement {
  const row = h(
    'button',
    { class: 'f row', onclick: onPick, 'data-id': t.id, 'aria-label': `${t.title}, ${names(t)}` },
    showArt
      ? h('div', { class: 'row-art' }, t.artwork ? h('img', { src: art(t.artwork, 120), alt: '', loading: 'lazy' }) : null)
      : h('div', { class: 'row-n', text: String(i + 1) }),
    h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: t.title }), h('div', { class: 'row-sub', text: names(t) })),
    h('div', { class: 'row-time', text: t.duration ? time(t.duration) : '' }),
  )
  return row
}

/** evidenzia il brano in riproduzione nelle liste */
function markPlaying(root: HTMLElement): () => void {
  const update = () => {
    const id = player.current?.id
    root.querySelectorAll<HTMLElement>('.row').forEach((r) => r.classList.toggle('row--on', r.dataset.id === id))
  }
  update()
  return onChange(update)
}

/** dopo il caricamento: la selezione entra nella pagina, se non è già altrove */
function autofocus(el: HTMLElement) {
  const a = document.activeElement as HTMLElement | null
  if (!el.isConnected) return
  if (!a || a === document.body || el.contains(a) || a.closest('.rail')) focus(focusables(el)[0])
}

function greeting(): string {
  const hr = new Date().getHours()
  return hr < 6 ? 'Buonanotte' : hr < 13 ? 'Buongiorno' : hr < 18 ? 'Buon pomeriggio' : 'Buonasera'
}

/* ------------------------------------------------------------------- Home */

export function homeView(nav: Nav): View {
  const body = h('div', { class: 'scroll-body' })
  const el = h('div', { class: 'view scroll' }, h('header', { class: 'page-head' }, h('h1', { class: 'page-title', text: greeting() })), body)
  const load = () => {
    body.replaceChildren(loading())
    api
      .home()
      .then((feed) => {
        const shelves = feed.shelves.map((s) => shelfFrom(s, nav)).filter(Boolean) as HTMLElement[]
        body.replaceChildren(...shelves)
        autofocus(el)
      })
      .catch((err) => nav.fail(err, load, body))
  }
  load()
  return { el }
}

/* ------------------------------------------------------------------- Cerca */

const RECENT = 'deep-tv-recent'
const recent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? '[]') as string[]
  } catch {
    return []
  }
}

export function searchView(nav: Nav): View {
  const input = h('input', { class: 'f search-input', type: 'search', placeholder: 'Brani, artisti, album', 'aria-label': 'Cerca', autocomplete: 'off' })
  const chips = h('div', { class: 'chips' })
  const results = h('div', { class: 'scroll-body' })
  const el = h(
    'div',
    { class: 'view scroll' },
    h('header', { class: 'page-head' }, h('h1', { class: 'page-title', text: 'Cerca' })),
    h('div', { class: 'search-bar' }, icon('search', 40), input),
    chips,
    results,
  )

  const chip = (q: string) => h('button', { class: 'f chip', onclick: () => run(q) }, q)
  const showRecent = () => {
    const r = recent()
    chips.replaceChildren(...(r.length ? [h('div', { class: 'chips-label', text: 'Cercati di recente' }), ...r.map(chip)] : []))
  }

  let typing = 0
  input.addEventListener('input', () => {
    clearTimeout(typing)
    const q = input.value.trim()
    if (!q) return showRecent()
    typing = window.setTimeout(() => {
      api
        .suggest(q)
        .then((s) => {
          if (input.value.trim() === q) chips.replaceChildren(...s.queries.slice(0, 6).map(chip))
        })
        .catch(() => {})
    }, 300)
  })
  input.addEventListener('keydown', (e) => {
    if (e.keyCode === 13 && input.value.trim()) {
      e.preventDefault()
      input.blur()
      run(input.value.trim())
    }
  })

  function run(q: string) {
    input.value = q
    localStorage.setItem(RECENT, JSON.stringify([q, ...recent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)))
    chips.replaceChildren()
    results.replaceChildren(loading())
    api
      .search(q)
      .then((r) => {
        results.replaceChildren(...searchResults(r, nav))
        focus(focusables(results)[0])
      })
      .catch((err) => nav.fail(err, () => run(q), results))
  }

  showRecent()
  return { el }
}

function searchResults(r: SearchResults, nav: Nav): HTMLElement[] {
  const songs = r.songs.slice(0, 20)
  const out = [
    shelf('Brani', songs.map((t, i) => trackCard(t, () => playList(songs, i)))),
    shelf('Artisti', r.artists.map((c) => collectionCard(c, nav))),
    shelf('Album', r.albums.map((c) => collectionCard(c, nav))),
    shelf('Playlist', r.playlists.map((c) => collectionCard(c, nav))),
    shelf('Video', r.videos.slice(0, 12).map((t, i, all) => trackCard(t, () => playList(all, i), true))),
  ].filter(Boolean) as HTMLElement[]
  return out.length ? out : [h('div', { class: 'empty', text: `Nessun risultato per «${r.query}»` })]
}

/* --------------------------------------------------------------- Libreria */

export function libraryView(nav: Nav): View {
  const body = h('div', { class: 'scroll-body' })
  const el = h('div', { class: 'view scroll' }, h('header', { class: 'page-head' }, h('h1', { class: 'page-title', text: 'Libreria' })), body)
  const load = () => {
    body.replaceChildren(loading())
    Promise.all([api.library(), api.accountLibrary().catch(() => ({ playlists: [], albums: [], artists: [] }))])
      .then(([lib, acc]) => {
        const liked = (lib.liked ?? []).slice().reverse()
        const local = (lib.playlists ?? []).filter((p) => p.tracks?.length)
        const parts = [
          shelf('Brani che ti piacciono', liked.slice(0, 60).map((t, i) => trackCard(t, () => playList(liked, i))), liked.length ? `${liked.length} brani` : undefined),
          shelf(
            'Le tue playlist',
            local.map((p) =>
              h(
                'button',
                { class: 'f card', onclick: () => nav.open(localPlaylistView(p, nav)), 'aria-label': p.name },
                h(
                  'div',
                  { class: 'card-art card-art--mosaic', style: { backgroundColor: p.color ?? '#333' } },
                  p.tracks.slice(0, 4).map((t) => (t.artwork ? h('img', { src: art(t.artwork, 200), alt: '' }) : h('span'))),
                ),
                h('div', { class: 'card-title', text: p.name }),
                h('div', { class: 'card-sub', text: `${p.tracks.length} brani` }),
              ),
            ),
          ),
          shelf('Salvati', (lib.saved ?? []).map((c) => collectionCard(c, nav))),
          shelf('Playlist del tuo account', acc.playlists.map((c) => collectionCard(c, nav))),
          shelf('Album', acc.albums.map((c) => collectionCard(c, nav))),
          shelf('Artisti', acc.artists.map((c) => collectionCard(c, nav))),
        ].filter(Boolean) as HTMLElement[]
        body.replaceChildren(
          ...(parts.length
            ? parts
            : [stateBox('La libreria è vuota', 'Metti «Mi piace» ai brani o salva album e playlist sul telefono: li ritrovi qui.', [])]),
        )
        autofocus(el)
      })
      .catch((err) => nav.fail(err, load, body))
  }
  load()
  return { el, onShow: load }
}

/* -------------------------------------------------- album, playlist, artista */

function detailShell(cover: string | undefined, round: boolean): { el: HTMLElement; side: HTMLElement; list: HTMLElement } {
  const side = h('div', { class: 'detail-side' })
  const list = h('div', { class: 'detail-list scroll' })
  const el = h(
    'div',
    { class: 'view detail' },
    h('div', { class: 'detail-cover-wrap' }, cover ? h('img', { class: `detail-cover${round ? ' detail-cover--round' : ''}`, src: art(cover, 720), alt: '' }) : null, side),
    list,
  )
  return { el, side, list }
}

function actions(tracks: Track[]): HTMLElement {
  return h(
    'div',
    { class: 'detail-actions' },
    h('button', { class: 'f btn btn--primary', onclick: () => playList(tracks) }, icon('play', 36), 'Riproduci'),
    h('button', { class: 'f btn', onclick: () => playList(tracks, 0, true) }, icon('shuffle', 32), 'Casuale'),
  )
}

export function collectionView(c: CollectionCard, nav: Nav): View {
  if (c.kind === 'artist') return artistView(c, nav)
  const shell = detailShell(c.artwork, false)
  const view: View = { el: shell.el }
  const load = () => {
    shell.list.replaceChildren(loading())
    ;(c.kind === 'album' ? api.album(c.id) : api.playlist(c.id))
      .then((d: CollectionDetail) => {
        shell.side.replaceChildren(
          h('div', { class: 'detail-kind', text: d.kind === 'album' ? 'Album' : 'Playlist' }),
          h('h1', { class: 'detail-title', text: d.title }),
          h('div', { class: 'detail-sub', text: [d.subtitle || d.artists.map((a) => a.name).join(', '), d.year].filter(Boolean).join(' · ') }),
          ...(d.meta ? [h('div', { class: 'detail-meta', text: d.meta })] : []),
          actions(d.tracks),
        )
        shell.list.replaceChildren(...d.tracks.map((t, i) => trackRow(t, i, () => playList(d.tracks, i), d.kind === 'playlist')))
        view.destroy = markPlaying(shell.list)
        focus(shell.side.querySelector<HTMLElement>('.btn--primary'))
      })
      .catch((err) => nav.fail(err, load, shell.list))
  }
  load()
  return view
}

function localPlaylistView(p: { name: string; tracks: Track[] }, nav: Nav): View {
  void nav
  const shell = detailShell(p.tracks[0]?.artwork, false)
  shell.side.append(
    h('div', { class: 'detail-kind', text: 'Playlist' }),
    h('h1', { class: 'detail-title', text: p.name }),
    h('div', { class: 'detail-sub', text: `${p.tracks.length} brani` }),
    actions(p.tracks),
  )
  shell.list.append(...p.tracks.map((t, i) => trackRow(t, i, () => playList(p.tracks, i), true)))
  const view: View = { el: shell.el, destroy: markPlaying(shell.list) }
  setTimeout(() => focus(shell.side.querySelector<HTMLElement>('.btn--primary')))
  return view
}

function artistView(c: CollectionCard, nav: Nav): View {
  const shell = detailShell(c.artwork, true)
  const view: View = { el: shell.el }
  const load = () => {
    shell.list.replaceChildren(loading())
    api
      .artist(c.id)
      .then((a: ArtistDetail) => {
        const top = a.topTracks
        shell.side.replaceChildren(
          h('div', { class: 'detail-kind', text: 'Artista' }),
          h('h1', { class: 'detail-title', text: a.name }),
          ...(a.monthlyListeners ? [h('div', { class: 'detail-sub', text: `${a.monthlyListeners} ascoltatori mensili` })] : []),
          actions(top),
        )
        shell.list.replaceChildren(
          h('h2', { class: 'shelf-title shelf-title--list', text: 'Brani più ascoltati' }),
          ...top.slice(0, 10).map((t, i) => trackRow(t, i, () => playList(top, i), true)),
          ...(a.shelves.map((s) => shelfFrom(s, nav)).filter(Boolean) as HTMLElement[]),
        )
        view.destroy = markPlaying(shell.list)
        focus(shell.side.querySelector<HTMLElement>('.btn--primary'))
      })
      .catch((err) => nav.fail(err, load, shell.list))
  }
  load()
  return view
}
