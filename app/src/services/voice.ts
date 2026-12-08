/**
 * Voce e microfono (solo Android, modulo DeepVoice):
 * - listenVoice(): ricerca a voce, restituisce il testo detto (null se annullata)
 * - hearSong(): registra qualche secondo per «Che brano è?» e restituisce il
 *   percorso del file; `onLevel` riceve il volume per l'animazione
 */
import { onNativeEvent } from './native'

const mod = () => {
  try {
    return typeof NativeModules !== 'undefined' ? NativeModules?.DeepVoice : undefined
  } catch {
    return undefined
  }
}
export const hasVoice = () => !!mod()

type Payload = Record<string, unknown>
const parse = (p: unknown): Payload => {
  try {
    return (typeof p === 'string' ? JSON.parse(p) : p) as Payload
  } catch {
    return {}
  }
}

let voiceWait: ((p: Payload) => void) | null = null
let heardWait: ((p: Payload) => void) | null = null
let levelCb: ((level: number, progress: number) => void) | null = null
let wired = false
function wire() {
  if (wired) return
  wired = true
  onNativeEvent('deepVoice', (p) => {
    const w = voiceWait
    voiceWait = null
    w?.(parse(p))
  })
  onNativeEvent('deepHeard', (p) => {
    const d = parse(p)
    if (d.state === 'level') return levelCb?.(Number(d.level) || 0, Number(d.progress) || 0)
    if (d.state === 'listening') return levelCb?.(0, 0)
    const w = heardWait
    heardWait = null
    w?.(d)
  })
}

/** Testo detto; null se annullato. Errore se il riconoscimento vocale manca. */
export function listenVoice(): Promise<string | null> {
  const m = mod()
  if (!m) return Promise.reject(new Error('Ricerca a voce non disponibile qui'))
  wire()
  return new Promise((resolve, reject) => {
    voiceWait = (d) => {
      if (typeof d.text === 'string' && d.text.trim()) resolve(d.text.trim())
      else if (d.error === 'unavailable') reject(new Error('Su questo telefono manca il riconoscimento vocale di Google'))
      else resolve(null)
    }
    m.listen()
  })
}

/** Percorso del WAV registrato; null se annullato. */
export function hearSong(seconds: number, onLevel?: (level: number, progress: number) => void): Promise<string | null> {
  const m = mod()
  if (!m) return Promise.reject(new Error('Il riconoscimento dei brani funziona nell\'app Android'))
  wire()
  levelCb = onLevel ?? null
  return new Promise((resolve, reject) => {
    heardWait = (d) => {
      levelCb = null
      if (typeof d.path === 'string') resolve(d.path)
      else if (d.error === 'cancel') resolve(null)
      else if (d.error === 'permission') reject(new Error('Serve il permesso del microfono: dallo nelle impostazioni di Android'))
      else reject(new Error(String(d.error ?? 'Microfono non disponibile')))
    }
    m.hear(seconds)
  })
}

export function stopHearing() {
  mod()?.stopHearing()
}
