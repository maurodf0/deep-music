/**
 * Motore audio astratto.
 *
 * Lynx non ha un elemento <audio>: la riproduzione reale (AVPlayer su iOS,
 * Media3/ExoPlayer su Android, con controlli in lock screen e audio in
 * background) va fornita dall'app host come Native Module `DeepAudio`
 * (specifica in docs/native-audio.md). Gli eventi tornano a JS tramite il
 * GlobalEventEmitter di Lynx sull'evento "deepAudio".
 *
 * In LynxExplorer / Lynx for Web il modulo non c'è: si usa un motore simulato
 * che fa avanzare il tempo, così tutta la UI del player è utilizzabile.
 */

export interface NowPlayingMeta {
  id: string
  title: string
  artist: string
  album?: string
  artwork?: string
  duration?: number
}

export type AudioState = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'

export type AudioEvent =
  | { type: 'progress'; position: number; duration?: number; buffered?: number }
  | { type: 'state'; state: AudioState; error?: string }
  | { type: 'remote'; command: 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek'; position?: number; crossfade?: boolean }
  /** brano avviato fuori dall'app (Android Auto, coda nativa) */
  | { type: 'external'; track: { id: string; title: string; artist: string; artwork?: string } }

export interface AudioEngine {
  readonly kind: 'native' | 'simulated'
  load(url: string, meta: NowPlayingMeta, autoplay: boolean): void
  play(): void
  pause(): void
  seek(seconds: number): void
  stop(): void
  subscribe(listener: (e: AudioEvent) => void): () => void
  /** secondi di dissolvenza tra i brani (0 = off) */
  setCrossfade(sec: number): void
  /** preset dell'equalizzatore */
  setEq(preset: EqPreset): void
  /** timer di spegnimento: sfuma e mette in pausa */
  fadeOutAndPause(sec: number): void
  /**
   * Brani che seguono quello in corso: se il sistema chiude l'interfaccia, il
   * player nativo prosegue con questi (e con la radio solo se `radio`).
   */
  setUpcoming?(tracks: unknown[], radio: boolean): void
  /** velocità (1 = normale) e salto dei silenzi; se manca il supporto restituisce false */
  setPlayback?(rate: number, skipSilence: boolean): boolean
  /** volume del player (0–1): serve alle dissolvenze della colonna sonora del riepilogo */
  setVolume?(v: number): void
  /** volume uniforme: attenuazione del brano in corso (1 = nessuna), moltiplica il volume */
  setGain?(g: number): void
}

export type EqPreset = 'flat' | 'bass' | 'vocal' | 'treble' | 'loud'

class Emitter {
  private listeners = new Set<(e: AudioEvent) => void>()
  subscribe(l: (e: AudioEvent) => void) {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  emit(e: AudioEvent) {
    for (const l of this.listeners) l(e)
  }
}

/* ------------------------------------------------------------------ nativo */

class NativeAudioEngine extends Emitter implements AudioEngine {
  readonly kind = 'native' as const
  private mod = NativeModules!.DeepAudio!

  constructor() {
    super()
    const emitter = lynx.getJSModule('GlobalEventEmitter') as {
      addListener(name: string, cb: (payload: unknown) => void): void
    }
    emitter.addListener('deepAudio', (payload) => {
      const e = (typeof payload === 'string' ? JSON.parse(payload) : payload) as AudioEvent
      if (e && typeof e === 'object' && 'type' in e) this.emit(e)
    })
  }

  load(url: string, meta: NowPlayingMeta, autoplay: boolean) {
    this.emit({ type: 'state', state: 'loading' })
    this.mod.load(url, JSON.stringify(meta), autoplay)
  }
  play() {
    this.mod.play()
  }
  pause() {
    this.mod.pause()
  }
  seek(seconds: number) {
    this.mod.seek(seconds)
  }
  stop() {
    this.mod.stop()
  }
  setCrossfade(sec: number) {
    this.mod.setCrossfade?.(sec)
  }
  setEq(preset: EqPreset) {
    this.mod.setEq?.(preset)
  }
  fadeOutAndPause(sec: number) {
    if (this.mod.fadeOutAndPause) this.mod.fadeOutAndPause(sec)
    else this.mod.pause()
  }
  setUpcoming(tracks: unknown[], radio: boolean) {
    this.mod.setUpcoming?.(JSON.stringify(tracks), radio)
  }
  setVolume(v: number) {
    this.mod.setVolume?.(Math.max(0, Math.min(1, v)))
  }
  setGain(g: number) {
    this.mod.setGain?.(g)
  }
  setPlayback(rate: number, skipSilence: boolean) {
    if (!this.mod.setPlayback) return false
    this.mod.setPlayback(rate, skipSilence)
    return true
  }
}

/* --------------------------------------------------------------- simulato */

class SimulatedAudioEngine extends Emitter implements AudioEngine {
  readonly kind = 'simulated' as const
  private position = 0
  private duration = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private last = 0

  load(_url: string, meta: NowPlayingMeta, autoplay: boolean) {
    this.stopTimer()
    this.position = 0
    this.duration = meta.duration ?? 180
    this.emit({ type: 'state', state: 'loading' })
    this.emit({ type: 'progress', position: 0, duration: this.duration })
    // piccola latenza per mostrare lo stato di caricamento
    setTimeout(() => (autoplay ? this.play() : this.emit({ type: 'state', state: 'paused' })), 350)
  }

  play() {
    if (this.timer) return
    if (this.position >= this.duration) this.position = 0
    this.last = Date.now()
    this.timer = setInterval(() => this.tick(), 250)
    this.emit({ type: 'state', state: 'playing' })
  }

  pause() {
    this.stopTimer()
    this.emit({ type: 'state', state: 'paused' })
  }

  seek(seconds: number) {
    this.position = Math.max(0, Math.min(this.duration, seconds))
    this.emit({ type: 'progress', position: this.position, duration: this.duration })
  }

  stop() {
    this.stopTimer()
    this.position = 0
    this.emit({ type: 'state', state: 'idle' })
  }

  private rate = 1
  setPlayback(rate: number) {
    this.rate = rate
    return true
  }
  setCrossfade() {}
  setEq() {}
  fadeOutAndPause() {
    this.pause()
  }

  private tick() {
    const now = Date.now()
    this.position += ((now - this.last) / 1000) * this.rate
    this.last = now
    if (this.position >= this.duration) {
      this.position = this.duration
      this.stopTimer()
      this.emit({ type: 'progress', position: this.position, duration: this.duration })
      this.emit({ type: 'state', state: 'ended' })
      return
    }
    this.emit({ type: 'progress', position: this.position, duration: this.duration, buffered: this.duration })
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
}

let engine: AudioEngine | null = null

export function getAudioEngine(): AudioEngine {
  if (!engine) {
    const hasNative = typeof NativeModules !== 'undefined' && !!NativeModules?.DeepAudio
    engine = hasNative ? new NativeAudioEngine() : new SimulatedAudioEngine()
  }
  return engine
}
