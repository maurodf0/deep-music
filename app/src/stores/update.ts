import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue-lynx'

import { api, type UpdateStatus } from '../api/client'
import { openExternal, restartApp } from '../services/native'

/**
 * Aggiornamenti dell'app (Android). All'apertura il motore controlla l'ultima
 * versione su GitHub: se ce n'è una nuova compare il foglio con le novità.
 * «Aggiorna» scarica interfaccia e motore nuovi (firmati) e riavvia l'app;
 * se serve anche codice nativo nuovo si apre il download dell'APK.
 */
export const useUpdateStore = defineStore('update', () => {
  const status = shallowRef<UpdateStatus | null>(null)
  const open = ref(false)
  const phase = ref<'idle' | 'checking' | 'downloading' | 'restarting' | 'error'>('idle')
  const error = ref('')

  async function check(opts: { force?: boolean; show?: boolean } = {}) {
    phase.value = 'checking'
    try {
      status.value = await api.update.check(!!opts.force)
      phase.value = 'idle'
      if (status.value.available && opts.show !== false) open.value = true
    } catch {
      phase.value = 'idle'
    }
    return status.value
  }

  async function apply() {
    const s = status.value
    if (!s?.available) return
    error.value = ''
    if (s.kind === 'apk') {
      if (s.apk) openExternal(s.apk)
      return
    }
    phase.value = 'downloading'
    try {
      const r = await api.update.apply()
      if (!r.ok) throw new Error(r.error || 'aggiornamento non riuscito')
      phase.value = 'restarting'
      // breve pausa: il foglio mostra «Riavvio…» prima che l'app si chiuda
      setTimeout(() => {
        if (!restartApp()) {
          phase.value = 'idle'
          open.value = false
        }
      }, 600)
    } catch (e) {
      phase.value = 'error'
      error.value = (e as Error)?.message || 'Download non riuscito'
    }
  }

  function close() {
    if (phase.value === 'downloading' || phase.value === 'restarting') return
    open.value = false
    if (phase.value === 'error') phase.value = 'idle'
  }

  return { status, open, phase, error, check, apply, close }
})
