import { reactive, watch } from 'vue-lynx'

import { loadState, saveState } from '../services/storage'
import { usePlayerStore } from '../stores/player'
import { audioLevel } from './useAudioLevel'

/**
 * Profilo del brano per la barra «a forma d'onda».
 * YouTube non dà le ampiezze, quindi: prima del primo ascolto il disegno è
 * generato dall'id del brano (sempre uguale per lo stesso brano); mentre il
 * brano suona si misura il livello vero e lo si ricorda, così dal secondo
 * ascolto la forma segue davvero la musica.
 */
export const WAVE_BINS = 64
const KEEP = 80

const measured = reactive<Record<string, number[]>>({})
let loaded = false
function load() {
  if (loaded) return
  loaded = true
  void loadState<Record<string, number[]>>('waveforms').then((v) => {
    if (v) for (const [k, a] of Object.entries(v)) if (!measured[k]) measured[k] = a
  })
}

function rng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

/** disegno stabile: onde lente e un po' di rumore, come un brano vero */
export function seededWave(id: string, n = WAVE_BINS): number[] {
  const r = rng(id)
  const p1 = r() * 6.28
  const p2 = r() * 6.28
  const out: number[] = []
  let prev = 0.5
  for (let i = 0; i < n; i++) {
    const t = i / n
    const env = 0.55 + 0.3 * Math.sin(t * 6.28 * 1.5 + p1) + 0.15 * Math.sin(t * 6.28 * 4 + p2)
    prev = prev * 0.45 + r() * 0.55
    out.push(Math.max(0.16, Math.min(1, env * (0.5 + prev * 0.7))))
  }
  return out
}

export function waveFor(id: string): number[] {
  const base = seededWave(id)
  const m = measured[id]
  if (!m) return base
  const max = Math.max(0.05, ...m)
  return base.map((b, i) => {
    const v = m[i]
    return v > 0 ? Math.max(0.16, Math.min(1, 0.16 + 0.84 * (v / max))) : b * 0.8
  })
}

/** Da chiamare una volta (NowPlaying): registra il livello mentre suona. */
export function useWaveformRecorder(active: () => boolean) {
  load()
  const player = usePlayerStore()
  let lastSave = 0
  return watch(
    () => [player.progress, audioLevel.level] as const,
    ([p, l]) => {
      const t = player.current
      if (!active() || !t || !audioLevel.supported || !player.isPlaying) return
      const arr = measured[t.id] ?? (measured[t.id] = new Array(WAVE_BINS).fill(0))
      const i = Math.min(WAVE_BINS - 1, Math.floor(p * WAVE_BINS))
      arr[i] = arr[i] > 0 ? arr[i] * 0.6 + l * 0.4 : l
      const now = Date.now()
      if (now - lastSave > 8000) {
        lastSave = now
        const keys = Object.keys(measured)
        for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) delete measured[k]
        saveState('waveforms', { ...measured }, 1500)
      }
    },
  )
}
