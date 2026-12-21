/**
 * Player a schermo intero: copertina e comandi a sinistra, testo
 * sincronizzato (o la coda) a destra. Dopo 8 secondi senza tasti i comandi
 * spariscono e resta la copertina con il testo, come uno schermo ambiente.
 */
import { art, h, icon, time } from './dom'
import { focus } from './nav'
import { FX_LABEL, nextTrackFx } from './trackfx'
import { jump, next, onChange, onTime, player, prev, toggle, playList } from './player'

export interface NowPlaying {
  el: HTMLElement
  open(): void
  close(): void
  isOpen(): boolean
  /** un tasto: risveglia i comandi. true se il tasto va ignorato (serviva solo a risvegliare) */
  wake(): boolean
}

export function createNowPlaying(onVisible: (open: boolean) => void = () => {}, toast: (msg: string) => void = () => {}): NowPlaying {
  const cover = h('img', { class: 'np-cover', alt: '' })
  const title = h('div', { class: 'np-title' })
  const artist = h('div', { class: 'np-artist' })
  const fill = h('div', { class: 'np-bar-fill' })
  const tNow = h('div', { class: 'np-t' })
  const tEnd = h('div', { class: 'np-t np-t--end' })
  const playBtn = h('button', { class: 'f np-btn np-btn--main', 'aria-label': 'Riproduci o metti in pausa', onclick: toggle })
  const modeBtn = h('button', { class: 'f np-btn', 'aria-label': 'Testo o coda', onclick: () => setMode(mode === 'lyrics' ? 'queue' : 'lyrics') })
  const side = h('div', { class: 'np-side' })
  const lyricsBox = h('div', { class: 'np-lyrics' })
  side.append(lyricsBox)

  const controls = h(
    'div',
    { class: 'np-controls' },
    h('button', { class: 'f np-btn', 'aria-label': 'Precedente', onclick: prev }, icon('prev', 44)),
    playBtn,
    h('button', { class: 'f np-btn', 'aria-label': 'Successivo', onclick: () => void next() }, icon('next', 44)),
    h(
      'button',
      {
        class: 'f np-btn',
        'aria-label': 'Casuale',
        onclick: () => {
          const rest = player.queue.slice(player.index + 1)
          if (player.current && rest.length) {
            const cur = player.current
            playList([cur, ...rest.sort(() => Math.random() - 0.5)], 0)
          }
        },
      },
      icon('shuffle', 38),
    ),
    modeBtn,
    h('button', { class: 'f np-btn', 'aria-label': 'Animazione al cambio brano', onclick: () => toast(`Cambio brano: ${FX_LABEL[nextTrackFx()]}`) }, icon('fx', 38)),
  )

  const el = h(
    'div',
    { class: 'np', 'aria-hidden': 'true' },
    h('div', { class: 'np-left' }, cover, h('div', { class: 'np-info' }, title, artist), h('div', { class: 'np-ui' }, h('div', { class: 'np-bar' }, fill), h('div', { class: 'np-times' }, tNow, tEnd), controls)),
    side,
  )

  let mode: 'lyrics' | 'queue' = 'lyrics'
  let open = false
  let idle = 0
  let lines: HTMLElement[] = []
  let synced: { t: number; text: string }[] = []
  let shownId = ''
  let lyricsRef: unknown = null

  function setMode(m: typeof mode) {
    mode = m
    modeBtn.replaceChildren(icon(m === 'lyrics' ? 'queue' : 'lyrics', 38))
    modeBtn.setAttribute('aria-label', m === 'lyrics' ? 'Mostra la coda' : 'Mostra il testo')
    renderSide(true)
  }

  function renderSide(force = false) {
    if (mode === 'queue') {
      const up = player.queue.slice(player.index + 1, player.index + 9)
      lyricsBox.className = 'np-queue'
      lyricsBox.replaceChildren(
        h('div', { class: 'np-side-title', text: 'Prossimi brani' }),
        ...up.map((t, k) =>
          h(
            'button',
            { class: 'f np-q', onclick: () => jump(player.index + 1 + k) },
            t.artwork ? h('img', { src: art(t.artwork, 120), alt: '' }) : h('span'),
            h('div', { class: 'np-q-main' }, h('div', { class: 'np-q-title', text: t.title }), h('div', { class: 'np-q-sub', text: t.artists.map((a) => a.name).join(', ') })),
          ),
        ),
        ...(up.length ? [] : [h('div', { class: 'np-empty', text: 'Dopo questo brano parte la radio' })]),
      )
      lines = []
      return
    }
    if (!force && lyricsRef === player.lyrics) return
    lyricsRef = player.lyrics
    lyricsBox.className = 'np-lyrics'
    const l = player.lyrics
    synced = l?.synced ?? []
    if (!l) {
      lyricsBox.replaceChildren(h('div', { class: 'np-empty', text: 'Cerco il testo…' }))
      lines = []
      return
    }
    if (l.instrumental || (!synced.length && !l.text.trim())) {
      lyricsBox.replaceChildren(h('div', { class: 'np-empty', text: l.instrumental ? 'Brano strumentale' : 'Testo non disponibile' }))
      lines = []
      return
    }
    const texts = synced.length ? synced.map((s) => s.text) : l.text.split('\n')
    lines = texts.map((t) => h('div', { class: `np-line${synced.length ? '' : ' np-line--plain'}`, text: t.trim() || '♪' }))
    lyricsBox.replaceChildren(...lines)
    lyricsBox.scrollTop = 0
    lastLine = -1
  }

  let lastLine = -1
  function tick() {
    const d = player.duration
    const t = player.time
    fill.style.transform = `scaleX(${d ? Math.min(1, t / d) : 0})`
    tNow.textContent = time(t)
    tEnd.textContent = time(d)
    if (!synced.length || !lines.length || mode !== 'lyrics') return
    let i = -1
    for (let k = 0; k < synced.length; k++) if (synced[k].t <= t + 0.25) i = k
    if (i === lastLine) return
    lines[lastLine]?.classList.remove('np-line--on')
    lastLine = i
    const cur = lines[i]
    if (!cur) return
    cur.classList.add('np-line--on')
    // la riga in corso sta a un terzo dell'altezza
    lyricsBox.scrollTop = cur.offsetTop - lyricsBox.clientHeight * 0.33
  }

  function render() {
    const t = player.current
    if (!t) return
    if (t.id !== shownId) {
      shownId = t.id
      cover.src = art(t.artwork, 900)
      title.textContent = t.title
      artist.textContent = t.artists.map((a) => a.name).join(', ')
      lyricsRef = null
    }
    playBtn.replaceChildren(icon(player.playing || player.loading ? 'pause' : 'play', 56))
    playBtn.classList.toggle('np-btn--busy', player.loading)
    renderSide(mode === 'queue')
    tick()
  }

  onChange(() => open && render())
  onTime(() => open && tick())

  function armIdle() {
    clearTimeout(idle)
    el.classList.remove('np--ambient')
    idle = window.setTimeout(() => {
      if (open && player.playing) el.classList.add('np--ambient')
    }, 8000)
  }

  setMode('lyrics')

  return {
    el,
    open() {
      if (!player.current) return
      open = true
      el.classList.add('np--open')
      el.setAttribute('aria-hidden', 'false')
      render()
      armIdle()
      focus(playBtn, false)
      // la pagina sotto non si disegna mentre il player copre tutto (le TV sono lente)
      setTimeout(() => open && onVisible(true), 400)
    },
    close() {
      open = false
      clearTimeout(idle)
      el.classList.remove('np--open', 'np--ambient')
      el.setAttribute('aria-hidden', 'true')
      onVisible(false)
    },
    isOpen: () => open,
    wake() {
      const sleeping = el.classList.contains('np--ambient')
      armIdle()
      return sleeping
    },
  }
}
