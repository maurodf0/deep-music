/**
 * Riproduzione sulla TV: l'audio arriva dal telefono (AAC) in un elemento
 * <audio>. Coda, radio quando la coda finisce, testi e colori del brano.
 */
import type { Lyrics, Palette, Track } from '../../shared/music'
import { api, streamUrl } from './api'
import { art } from './dom'

type Listener = () => void

const audio = new Audio()
audio.preload = 'auto'

export const player = {
  queue: [] as Track[],
  index: -1,
  /** coda originale (prima del casuale) */
  playing: false,
  loading: false,
  lyrics: null as Lyrics | null,
  palette: null as Palette | null,
  radioFrom: '' as string,
  get current(): Track | null {
    return this.queue[this.index] ?? null
  },
  get time() {
    return audio.currentTime || 0
  },
  get duration() {
    return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (this.current?.duration ?? 0)
  },
}

const listeners = new Set<Listener>()
const timeListeners = new Set<Listener>()
export const onChange = (fn: Listener) => (listeners.add(fn), () => listeners.delete(fn))
export const onTime = (fn: Listener) => (timeListeners.add(fn), () => timeListeners.delete(fn))
const emit = () => listeners.forEach((fn) => fn())

let onError: (msg: string) => void = () => {}
export const setErrorHandler = (fn: (msg: string) => void) => (onError = fn)

audio.addEventListener('timeupdate', () => timeListeners.forEach((fn) => fn()))
audio.addEventListener('playing', () => {
  player.playing = true
  player.loading = false
  emit()
})
audio.addEventListener('pause', () => {
  player.playing = false
  emit()
})
audio.addEventListener('waiting', () => {
  player.loading = true
  emit()
})
audio.addEventListener('ended', () => void next())
let errors = 0
audio.addEventListener('error', () => {
  if (!player.current) return
  errors++
  // tre errori di fila: il telefono non risponde, inutile scorrere tutta la coda
  if (errors >= 3) {
    player.playing = false
    player.loading = false
    emit()
    onError('Il telefono non riesce a mandare l\'audio. Controlla che Deep sia aperto.')
    return
  }
  onError(`«${player.current.title}» non è disponibile: passo al prossimo`)
  void next()
})
audio.addEventListener('canplay', () => (errors = 0))

let loadSeq = 0
function load(autoplay = true) {
  const t = player.current
  if (!t) return
  const seq = ++loadSeq
  audio.src = streamUrl(t.id)
  player.loading = true
  player.lyrics = null
  emit()
  if (autoplay) void audio.play().catch(() => {})
  void api
    .lyrics(t)
    .then((l) => {
      if (seq === loadSeq) {
        player.lyrics = l
        emit()
      }
    })
    .catch(() => {})
  if (t.artwork) {
    void api
      .palette(art(t.artwork, 226))
      .then((p) => {
        if (seq === loadSeq) {
          player.palette = p
          emit()
        }
      })
      .catch(() => {})
  }
  // la coda sta per finire: si aggiunge la radio dell'ultimo brano
  if (player.index >= player.queue.length - 2) void extendWithRadio()
}

async function extendWithRadio() {
  const last = player.queue[player.queue.length - 1]
  if (!last || player.radioFrom === last.id) return
  player.radioFrom = last.id
  try {
    const r = await api.radio(last.id)
    const have = new Set(player.queue.map((t) => t.id))
    const more = r.tracks.filter((t) => !have.has(t.id) && !t.isVideo).slice(0, 25)
    if (more.length) {
      player.queue = [...player.queue, ...more]
      emit()
    }
  } catch {
    /* senza radio la coda si ferma alla fine */
  }
}

function shuffled<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function playList(tracks: Track[], start = 0, shuffle = false) {
  const list = tracks.filter((t) => t && t.id)
  if (!list.length) return
  if (shuffle) {
    player.queue = shuffled(list)
    player.index = 0
  } else {
    player.queue = list
    player.index = Math.max(0, Math.min(start, list.length - 1))
  }
  player.radioFrom = ''
  errors = 0
  load()
}

/** un brano solo: parte la sua radio */
export async function playRadio(t: Track) {
  playList([t])
}

export function toggle() {
  if (!player.current) return
  if (audio.paused) void audio.play().catch(() => {})
  else audio.pause()
}
export const pause = () => audio.pause()
export const resume = () => player.current && void audio.play().catch(() => {})

export async function next() {
  if (player.index < player.queue.length - 1) {
    player.index++
    load()
  } else {
    await extendWithRadio()
    if (player.index < player.queue.length - 1) {
      player.index++
      load()
    } else {
      audio.pause()
      emit()
    }
  }
}

export function prev() {
  if (audio.currentTime > 4 || player.index <= 0) {
    audio.currentTime = 0
    return
  }
  player.index--
  load()
}

export function jump(i: number) {
  if (i < 0 || i >= player.queue.length) return
  player.index = i
  load()
}

export function seekBy(sec: number) {
  if (!player.current) return
  audio.currentTime = Math.max(0, Math.min(player.duration - 1, audio.currentTime + sec))
}
