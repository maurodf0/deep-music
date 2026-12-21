/**
 * Deep per la TV: Samsung (Tizen) e Android TV / Google TV (dentro l'app
 * Android, TvActivity). Usa il motore di Deep sul telefono, sulla stessa
 * rete Wi-Fi: vedi bridge/src/tv.ts e tv/README.md.
 */
import { api, conn, OfflineError, setConn, UnpairedError, type Conn } from './api'
import { art, h, icon } from './dom'
import { focus, focusables, move, setScope } from './nav'
import { createNowPlaying } from './nowplaying'
import { fadeOutOld, playTrackFx } from './trackfx'
import { canPair, newCode, phoneMoved, waitForPhone } from './pair'
import { next, onChange, onTime, pause, player, prev, resume, seekBy, setErrorHandler, toggle } from './player'
import { collectionView, homeView, libraryView, searchView, stateBox, type Nav, type View } from './views'

declare const tizen:
  | {
      tvinputdevice?: { registerKeyBatch(keys: string[], ok?: () => void, err?: () => void): void }
      application?: { getCurrentApplication(): { exit(): void } }
    }
  | undefined

/** Android TV: l'app Android ospita questa pagina (TvActivity) */
declare const DeepAndroid: { exit(): void } | undefined

const root = document.getElementById('app')!

/* ----------------------------------------------------------- tasti del TV */

const MEDIA_KEYS = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'MediaTrackNext', 'MediaTrackPrevious', 'ChannelUp', 'ChannelDown']
try {
  tizen?.tvinputdevice?.registerKeyBatch(MEDIA_KEYS)
} catch {
  /* fuori dalla TV (anteprima nel browser) */
}

const KEY = {
  left: 37, up: 38, right: 39, down: 40, enter: 13, back: 10009, esc: 27, backspace: 8,
  playPause: 10252, play: 415, pause: 19, stop: 413, ff: 417, rw: 412, next: 10233, prev: 10232, chUp: 427, chDown: 428,
}

/* ---------------------------------------------------------- sfondo e colori */

const bgA = h('div', { class: 'bg-layer' })
const bgB = h('div', { class: 'bg-layer' })
let bgFront = bgA
let lastPalette: unknown = null
let lastBg = ''
onChange(() => {
  const p = player.palette
  if (!p || p === lastPalette) return
  lastPalette = p
  const back = bgFront === bgA ? bgB : bgA
  const bg = `radial-gradient(120% 90% at 18% 20%, ${p.primary} 0%, transparent 62%), radial-gradient(90% 80% at 85% 90%, ${p.secondary}66 0%, transparent 60%), ${p.deep}`
  back.style.background = bg
  np.el.style.setProperty('--np-bg', bg)
  if (lastBg && bg !== lastBg) {
    const color = p.accent ?? p.secondary
    playTrackFx(root, shell, color)
    // il fondo del player non sfuma da solo: sopra resta quello di prima
    fadeOutOld(np.el, np.el.firstChild, lastBg)
    playTrackFx(np.el, np.el.firstChild, color)
  }
  lastBg = bg
  back.classList.add('bg-layer--on')
  bgFront.classList.remove('bg-layer--on')
  bgFront = back
  document.documentElement.style.setProperty('--accent', p.accent ?? p.secondary)
})

/* --------------------------------------------------------------- struttura */

type Tab = 'home' | 'search' | 'library'
const TABS: { id: Tab; label: string; icon: string; make: (n: Nav) => View }[] = [
  { id: 'home', label: 'Home', icon: 'home', make: homeView },
  { id: 'search', label: 'Cerca', icon: 'search', make: searchView },
  { id: 'library', label: 'Libreria', icon: 'library', make: libraryView },
]
const stacks: Partial<Record<Tab, View[]>> = {}
let tab: Tab = 'home'

const stage = h('main', { class: 'stage' })
const toastEl = h('div', { class: 'toast', role: 'status' })
const np = createNowPlaying((open) => shell.classList.toggle('shell--hidden', open), (msg) => toast(msg))

const railItems = TABS.map((t) =>
  h('button', { class: 'f rail-item', 'data-tab': t.id, 'aria-label': t.label, onclick: () => showTab(t.id, true) }, icon(t.icon, 40), h('span', { class: 'rail-label', text: t.label })),
)
const npRail = h('button', { class: 'f rail-item rail-item--np', 'aria-label': 'In riproduzione', onclick: () => np.open() }, icon('play', 40), h('span', { class: 'rail-label', text: 'In riproduzione' }))
const rail = h('nav', { class: 'rail' }, h('div', { class: 'rail-logo', text: 'Deep' }), ...railItems, npRail)

/* mini player */
const miniArt = h('img', { class: 'mini-art', alt: '' })
const miniTitle = h('div', { class: 'mini-title' })
const miniSub = h('div', { class: 'mini-sub' })
const miniFill = h('div', { class: 'mini-fill' })
const miniIcon = h('div', { class: 'mini-icon' })
const mini = h(
  'button',
  { class: 'f mini', 'aria-label': 'Apri il player', onclick: () => np.open() },
  miniArt,
  h('div', { class: 'mini-main' }, miniTitle, miniSub),
  miniIcon,
  h('div', { class: 'mini-bar' }, miniFill),
)
let miniId = ''
onChange(() => {
  const t = player.current
  shell.classList.toggle('shell--playing', !!t)
  npRail.classList.toggle('rail-item--hidden', !t)
  if (!t) return
  if (t.id !== miniId) {
    miniId = t.id
    miniArt.src = art(t.artwork, 160)
    miniTitle.textContent = t.title
    miniSub.textContent = t.artists.map((a) => a.name).join(', ')
  }
  miniIcon.replaceChildren(icon(player.playing || player.loading ? 'pause' : 'play', 40))
})
onTime(() => {
  const d = player.duration
  miniFill.style.transform = `scaleX(${d ? Math.min(1, player.time / d) : 0})`
})

const shell = h('div', { class: 'shell' }, rail, stage, mini)
npRail.classList.add('rail-item--hidden')
root.append(bgA, bgB, shell, np.el, toastEl)

/** schermata a tutto schermo (abbinamento, telefono non raggiungibile) */
let screen: HTMLElement | null = null
function showScreen(el: HTMLElement | null) {
  screen?.remove()
  screen = el
  if (el) {
    root.append(el)
    focus(focusables(el)[0], false)
  }
}

setScope(() => (screen ? screen : np.isOpen() ? np.el : shell))

/* ------------------------------------------------------------ navigazione */

const nav: Nav = {
  open(v) {
    const stack = stacks[tab]!
    const top = stack[stack.length - 1]
    if (top) top.last = document.activeElement as HTMLElement
    stack.push(v)
    mount()
  },
  openCollection(c) {
    nav.open(collectionView(c, nav))
  },
  toast,
  showPlayer: () => np.open(),
  fail(err, retry, into) {
    if (err instanceof UnpairedError) return startPairing('Questa TV non è più collegata al telefono. Collegala di nuovo.')
    if (err instanceof OfflineError) {
      into.replaceChildren(
        stateBox('Non trovo il telefono', 'Apri Deep sul telefono e tienilo sulla stessa rete Wi-Fi della TV.', [
          { label: 'Riprova', run: () => void reconnect().then(retry) },
          { label: 'Collega di nuovo', run: () => startPairing() },
        ]),
      )
    } else {
      into.replaceChildren(stateBox('Qualcosa non ha funzionato', friendly(err), [{ label: 'Riprova', run: retry }]))
    }
    if (into.isConnected && (shell.contains(document.activeElement) || document.activeElement === document.body)) focus(focusables(into)[0])
  },
}

/** errori del motore spiegati (i messaggi tecnici restano nei log del telefono) */
function friendly(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err)
  if (/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|network|socket/i.test(m)) return 'Il telefono non riesce a raggiungere YouTube Music: controlla la sua connessione a internet.'
  if (/timeout/i.test(m)) return 'Il telefono ci sta mettendo troppo a rispondere.'
  if (/^errore \d+$/.test(m) || !m) return 'Il telefono ha risposto con un errore.'
  return m
}

function mount() {
  const stack = stacks[tab]!
  const top = stack[stack.length - 1]
  stage.replaceChildren(top.el)
  railItems.forEach((b) => b.classList.toggle('rail-item--on', b.dataset.tab === tab))
  top.onShow?.()
  if (!focus(top.last && top.el.contains(top.last) ? top.last : null)) setTimeout(() => focus(focusables(top.el)[0]))
}

function showTab(id: Tab, fromRail = false) {
  if (id === tab && stacks[id] && fromRail) {
    // di nuovo la stessa voce: si torna all'inizio della sezione
    const s = stacks[id]!
    while (s.length > 1) s.pop()!.destroy?.()
  }
  tab = id
  if (!stacks[id]) stacks[id] = [TABS.find((t) => t.id === id)!.make(nav)]
  mount()
}

stage.addEventListener('focusin', (e) => {
  const stack = stacks[tab]
  if (stack?.length) stack[stack.length - 1].last = e.target as HTMLElement
})

let lastBack = 0
function back() {
  if (screen) return
  if (np.isOpen()) {
    np.close()
    const stack = stacks[tab]!
    focus(stack[stack.length - 1]?.last ?? mini)
    return
  }
  const stack = stacks[tab]!
  if (stack.length > 1) {
    stack.pop()!.destroy?.()
    mount()
    return
  }
  if (tab !== 'home') return showTab('home')
  if (Date.now() - lastBack < 2500) {
    try {
      if (typeof DeepAndroid !== 'undefined') DeepAndroid.exit()
      else tizen?.application?.getCurrentApplication().exit()
    } catch {
      /* browser */
    }
    return
  }
  lastBack = Date.now()
  toast('Premi di nuovo Indietro per uscire')
}

let toastTimer = 0
function toast(msg: string) {
  toastEl.textContent = msg
  toastEl.classList.add('toast--on')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toastEl.classList.remove('toast--on'), 3500)
}
setErrorHandler(toast)

/**
 * Android TV: Indietro e i tasti multimediali del telecomando arrivano
 * dall'app (TvActivity), non come tasti della pagina.
 */
;(window as unknown as { deepTvKey: (name: string) => void }).deepTvKey = (name) => {
  if (name === 'back') {
    const active = document.activeElement as HTMLElement | null
    if (np.isOpen() && np.wake()) return
    if (active instanceof HTMLInputElement) return active.blur(), void focus(active, false)
    return back()
  }
  if (name === 'toggle') return toggle()
  if (name === 'play') return resume()
  if (name === 'pause' || name === 'stop') return pause()
  if (name === 'ff') return seekBy(15)
  if (name === 'rw') return seekBy(-15)
  if (name === 'next') return void next()
  if (name === 'prev') return prev()
}

document.addEventListener('keydown', (e) => {
  const k = e.keyCode
  const active = document.activeElement as HTMLElement | null
  const typing = active instanceof HTMLInputElement

  // tasti multimediali: ovunque
  if (k === KEY.playPause) return toggle()
  if (k === KEY.play) return resume()
  if (k === KEY.pause || k === KEY.stop) return pause()
  if (k === KEY.ff) return seekBy(15)
  if (k === KEY.rw) return seekBy(-15)
  if (k === KEY.next || k === KEY.chUp) return void next()
  if (k === KEY.prev || k === KEY.chDown) return prev()

  if (np.isOpen() && np.wake()) {
    e.preventDefault()
    return
  }

  if (k === KEY.back || k === KEY.esc || (k === KEY.backspace && !typing)) {
    e.preventDefault()
    if (typing) return active!.blur(), focus(active!, false)
    return back()
  }
  const dir = k === KEY.left ? 'left' : k === KEY.right ? 'right' : k === KEY.up ? 'up' : k === KEY.down ? 'down' : null
  if (dir) {
    // nel campo di ricerca destra/sinistra spostano il cursore
    if (typing && (dir === 'left' || dir === 'right')) {
      const inp = active as HTMLInputElement
      const atEdge = dir === 'left' ? inp.selectionStart === 0 : inp.selectionEnd === inp.value.length
      if (!atEdge) return
    }
    e.preventDefault()
    // dalla barra laterale verso destra: si torna dove si era nella pagina
    if (dir === 'right' && active && rail.contains(active)) {
      const stack = stacks[tab]!
      const top = stack[stack.length - 1]
      if (focus(top.last && top.el.contains(top.last) ? top.last : focusables(top.el)[0])) return
    }
    // nella barra laterale su e giù restano nella barra
    if ((dir === 'up' || dir === 'down') && active && rail.contains(active)) {
      const items = focusables(rail)
      focus(items[items.indexOf(active) + (dir === 'down' ? 1 : -1)] ?? active, false)
      return
    }
    move(dir)
    // entrando nella barra si parte dalla sezione in cui si è
    if (dir === 'left' && rail.contains(document.activeElement) && !(active && rail.contains(active))) {
      focus(railItems.find((b) => b.dataset.tab === tab), false)
    }
    return
  }
  if (k === KEY.enter && active && active.tagName === 'BUTTON') {
    e.preventDefault()
    active.click()
  }
})

// il mouse del telecomando (puntatore) sposta la selezione
document.addEventListener('mouseover', (e) => {
  const f = (e.target as HTMLElement).closest?.('.f') as HTMLElement | null
  if (f && f !== document.activeElement) f.focus({ preventScroll: true })
})

/* ------------------------------------------------------------ abbinamento */

let stopPair: (() => void) | null = null
function startPairing(note?: string) {
  setConn(null)
  pause()
  stopPair?.()
  if (!canPair()) {
    showScreen(h('div', { class: 'screen' }, stateBox('TV non compatibile', 'Questa TV non supporta la cifratura necessaria per collegarsi al telefono (serve un modello del 2018 o più recente).', [])))
    return
  }
  const code = newCode()
  const codeEl = h('div', { class: 'pair-code', 'aria-label': `Codice ${code.split('').join(' ')}` }, code.slice(0, 4).split('').map((c) => h('span', { text: c })), h('i'), code.slice(4).split('').map((c) => h('span', { text: c })))
  const el = h(
    'div',
    { class: 'screen pair' },
    h('div', { class: 'pair-logo', text: 'Deep' }),
    h('h1', { class: 'pair-title', text: 'Collega la TV al telefono' }),
    note ? h('div', { class: 'pair-note', text: note }) : null,
    h(
      'ol',
      { class: 'pair-steps' },
      h('li', {}, 'Sul telefono apri ', h('b', { text: 'Deep' }), ' → ', h('b', { text: 'Impostazioni' }), ' → ', h('b', { text: 'TV' })),
      h('li', {}, 'Tocca ', h('b', { text: 'Collega una TV' }), ' e scrivi questo codice'),
    ),
    codeEl,
    h('div', { class: 'pair-foot' }, icon('tv', 32), h('span', { text: 'TV e telefono devono essere sulla stessa rete Wi-Fi. Il codice cambia ogni 10 minuti.' })),
    h('button', { class: 'f btn pair-hidden-focus', 'aria-label': 'In attesa del telefono' }, 'In attesa del telefono…'),
  )
  showScreen(el)
  const renew = window.setTimeout(() => startPairing(note), 10 * 60_000)
  stopPair = waitForPhone(code, (c) => {
    clearTimeout(renew)
    stopPair = null
    void connected(c, true)
  })
  const prevStop = stopPair
  stopPair = () => {
    clearTimeout(renew)
    prevStop()
  }
}

async function connected(c: Conn, fresh = false) {
  setConn(c)
  try {
    await api.ping()
  } catch (err) {
    if (fresh) {
      setConn(c)
      showScreen(
        h(
          'div',
          { class: 'screen' },
          stateBox('Il telefono non è raggiungibile', 'Il codice è arrivato, ma la TV non vede il telefono: controlla che siano sulla stessa rete Wi-Fi (non la rete ospiti).', [
            { label: 'Riprova', run: () => void connected(c, true) },
            { label: 'Nuovo codice', run: () => startPairing() },
          ]),
        ),
      )
      return
    }
    throw err
  }
  showScreen(null)
  if (fresh) {
    for (const k of Object.keys(stacks) as Tab[]) delete stacks[k]
    toast('TV collegata al telefono')
  }
  showTab(tab)
}

/** Il telefono non risponde: forse ha cambiato indirizzo (lo ripubblica all'avvio). */
async function reconnect(): Promise<boolean> {
  if (!conn) return false
  try {
    await api.ping()
    return true
  } catch (err) {
    if (err instanceof UnpairedError) {
      startPairing('Questa TV non è più collegata al telefono. Collegala di nuovo.')
      return false
    }
  }
  const url = await phoneMoved(conn)
  if (!url) return false
  setConn({ ...conn, url })
  try {
    await api.ping()
    return true
  } catch {
    return false
  }
}

function offlineScreen() {
  let timer = 0
  const retry = async () => {
    clearTimeout(timer)
    if (await reconnect()) {
      showScreen(null)
      showTab(tab)
    } else if (screen === el) timer = window.setTimeout(retry, 6000)
  }
  const el = h(
    'div',
    { class: 'screen' },
    h('div', { class: 'pair-logo', text: 'Deep' }),
    stateBox('Non trovo il telefono', 'Apri Deep sul telefono e tienilo sulla stessa rete Wi-Fi della TV. Riprovo da sola ogni pochi secondi.', [
      { label: 'Riprova', run: () => void retry() },
      { label: 'Collega di nuovo', run: () => startPairing() },
    ]),
  )
  showScreen(el)
  timer = window.setTimeout(retry, 6000)
}

/* ------------------------------------------------------------------ avvio */

async function boot() {
  if (!conn) return startPairing()
  if (await reconnect()) return connected(conn)
  if (conn) offlineScreen()
}
void boot()
