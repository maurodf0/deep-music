/** Drawer dell'equalizzatore (components/EqSheet.vue), aperto da Impostazioni e dal player. */
import { ref } from 'vue-lynx'

import type { EqPreset } from './audio'

export const eqSheetOpen = ref(false)

export const EQ_PRESETS: Array<{ key: EqPreset; label: string }> = [
  { key: 'flat', label: 'Normale' },
  { key: 'bass', label: 'Bassi' },
  { key: 'vocal', label: 'Voce' },
  { key: 'treble', label: 'Acuti' },
  { key: 'loud', label: 'Loudness' },
  { key: 'rock', label: 'Rock' },
  { key: 'electronic', label: 'Elettronica' },
  { key: 'acoustic', label: 'Acustica' },
  { key: 'custom', label: 'Personalizzato' },
]

export const eqPresetLabel = (k: EqPreset | undefined) => EQ_PRESETS.find((p) => p.key === k)?.label ?? 'Normale'
export const openEqSheet = () => (eqSheetOpen.value = true)
export const closeEqSheet = () => (eqSheetOpen.value = false)
