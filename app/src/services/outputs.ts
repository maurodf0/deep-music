/**
 * Suono per uscita: cuffie, auto e altoparlante hanno ognuno il proprio
 * equalizzatore, volume uniforme e audio spaziale. Cambiando uscita Deep
 * rimette quelli scelti lì; ogni modifica vale per l'uscita del momento.
 * Resta su questo dispositivo: le cuffie sono le sue.
 */
import { computed, reactive, ref, watch } from 'vue-lynx'

import { usePrefsStore } from '../stores/prefs'
import type { EqPreset } from './audio'
import { onNativeEvent } from './native'
import { loadState, saveState } from './storage'

type Kind = 'speaker' | 'bluetooth' | 'wired' | 'car'
interface Output {
  kind: Kind
  name: string
}
export interface SoundProfile {
  label: string
  eq: EqPreset
  eqBands: number[]
  normalize: boolean
  spatialAudio: boolean
}

const LABEL: Record<Kind, string> = { speaker: 'Altoparlante', bluetooth: 'Bluetooth', wired: 'Cuffie con filo', car: 'Auto' }

const audio = () => {
  try {
    return typeof NativeModules !== 'undefined' ? NativeModules?.DeepAudio : undefined
  } catch {
    return undefined
  }
}
export const canSplitOutputs = () => !!audio()?.watchOutput

export const outputs = reactive<{ on: boolean; profiles: Record<string, SoundProfile> }>({ on: false, profiles: {} })
const now = ref<Output | null>(null)
const keyOf = (o: Output) => (o.name ? `${o.kind}:${o.name}` : o.kind)
/** uscita del momento, da mostrare («Cuffie di Anna») */
export const outputLabel = computed(() => (now.value ? now.value.name || LABEL[now.value.kind] : ''))
export const outputKey = computed(() => (now.value ? keyOf(now.value) : ''))

let started = false
export async function startOutputs() {
  if (started || !canSplitOutputs()) return
  started = true
  const prefs = usePrefsStore()
  const saved = await loadState<typeof outputs>('outputs')
  if (saved) Object.assign(outputs, { on: !!saved.on, profiles: saved.profiles ?? {} })

  const current = (): SoundProfile => ({
    label: outputLabel.value,
    eq: prefs.state.eq,
    eqBands: [...(prefs.state.eqBands ?? [])],
    normalize: prefs.state.normalize,
    spatialAudio: prefs.state.spatialAudio,
  })
  const store = () => saveState('outputs', { on: outputs.on, profiles: outputs.profiles })
  /** uscita già nota: il suo suono; nuova: parte da quello che si sentiva */
  function apply() {
    if (!outputs.on || !now.value) return
    const p = outputs.profiles[outputKey.value]
    if (p) Object.assign(prefs.state, { eq: p.eq, eqBands: [...p.eqBands], normalize: p.normalize, spatialAudio: p.spatialAudio })
    else outputs.profiles[outputKey.value] = current()
    store()
  }
  onNativeEvent('deepOutput', (p) => {
    try {
      const o = JSON.parse(String(p)) as Output
      if (!(o.kind in LABEL)) return
      now.value = o
      apply()
    } catch {
      /* evento non valido */
    }
  })
  watch(
    () => [prefs.state.eq, (prefs.state.eqBands ?? []).join(), prefs.state.normalize, prefs.state.spatialAudio] as const,
    () => {
      if (!outputs.on || !now.value) return
      outputs.profiles[outputKey.value] = current()
      store()
    },
  )
  watch(
    () => outputs.on,
    () => {
      apply()
      store()
    },
  )
  audio()!.watchOutput!()
}

export function forgetOutput(key: string) {
  delete outputs.profiles[key]
  saveState('outputs', { on: outputs.on, profiles: outputs.profiles })
}
