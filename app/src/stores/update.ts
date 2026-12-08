import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue-lynx'

import { api, type UpdateStatus } from '../api/client'
import { allowInstalls, canSelfInstall, installApk, installStatus, onNativeEvent, openExternal, restartApp } from '../services/native'
import { usePlayerStore } from './player'
import { usePrefsStore } from './prefs'
import { useUiStore } from './ui'
import { errorText } from '../utils/errors'

export type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'permission' | 'installing' | 'restarting' | 'error'

/**
 * Aggiornamenti dell'app (Android), sempre dall'app:
 * - solo interfaccia e motore (OTA): si scaricano i file firmati e si riavvia;
 * - anche parte nativa (APK): il motore scarica l'APK e ne verifica l'hash,
 *   poi Android lo installa sopra quello attuale (PackageInstaller). La prima
 *   volta serve il permesso «Installa app sconosciute» e una conferma; da
 *   Android 12 in poi gli aggiornamenti successivi non chiedono più nulla.
 * Con «Aggiornamenti automatici» tutto parte da solo all'apertura, senza
 * interrompere la musica.
 */
export const useUpdateStore = defineStore('update', () => {
  const status = shallowRef<UpdateStatus | null>(null)
  const open = ref(false)
  const phase = ref<UpdatePhase>('idle')
  const error = ref('')
  /** download dell'APK: 0–1 */
  const progress = ref(0)
  /** l'aggiornamento è partito da solo (aggiornamenti automatici) */
  const automatic = ref(false)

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

  /** All'apertura: con gli aggiornamenti automatici si aggiorna senza chiedere. */
  async function checkOnLaunch() {
    const prefs = usePrefsStore()
    const s = await check({ show: !prefs.state.autoUpdate })
    if (!s?.available || !prefs.state.autoUpdate) return
    automatic.value = true
    if (s.kind === 'apk' && !canSelfInstall()) {
      open.value = true // APK vecchio senza installatore: serve ancora il download a mano
      return
    }
    await apply({ background: true })
  }

  /** Aspetta che la musica sia ferma (non si riavvia l'app a metà brano). */
  function whenIdle(fn: () => void) {
    const player = usePlayerStore()
    if (!player.isPlaying) return fn()
    const t = setInterval(() => {
      if (!player.isPlaying) {
        clearInterval(t)
        fn()
      }
    }, 5000)
  }

  async function apply(opts: { background?: boolean } = {}) {
    const s = status.value
    if (!s?.available) return
    error.value = ''
    if (s.kind === 'apk') return applyApk(opts.background)
    phase.value = 'downloading'
    try {
      const r = await api.update.apply()
      if (!r.ok) throw new Error(r.error || 'aggiornamento non riuscito')
      const restart = () => {
        phase.value = 'restarting'
        open.value = true
        // breve pausa: il foglio mostra «Riavvio…» prima che l'app si chiuda
        setTimeout(() => {
          if (!restartApp()) {
            phase.value = 'idle'
            open.value = false
          }
        }, 900)
      }
      if (opts.background) {
        useUiStore().showToast(`Deep ${s.version} è pronta: si attiva appena la musica è ferma`)
        whenIdle(restart)
      } else restart()
    } catch (e) {
      fail(e, opts.background)
    }
  }

  let progressTimer: ReturnType<typeof setInterval> | null = null
  async function applyApk(background = false) {
    if (!canSelfInstall()) {
      // app installata prima della 0.17: l'ultima volta si scarica a mano
      if (status.value?.apk) openExternal(status.value.apk)
      return
    }
    const perm = await installStatus()
    if (!perm?.canInstall) {
      phase.value = 'permission'
      open.value = true
      return
    }
    phase.value = 'downloading'
    progress.value = 0
    progressTimer = setInterval(async () => {
      try {
        const p = await api.update.apkProgress()
        if (p.total) progress.value = Math.min(1, p.done / p.total)
      } catch {
        /* solo la barra */
      }
    }, 700)
    try {
      const r = await api.update.apk()
      if (!r.ok || !r.path) throw new Error(r.error || 'download non riuscito')
      progress.value = 1
      const path = r.path
      const go = () => {
        phase.value = 'installing'
        installApk(path)
      }
      // senza conferma di Android l'app si chiude e si riapre: meglio a musica ferma
      if (background && perm.silent) whenIdle(go)
      else {
        open.value = true
        go()
      }
    } catch (e) {
      fail(e, background)
    } finally {
      if (progressTimer) clearInterval(progressTimer)
      progressTimer = null
    }
  }

  function fail(e: unknown, background?: boolean) {
    phase.value = 'error'
    error.value = errorText(e)
    if (background) open.value = true
  }

  /** Apre l'impostazione di sistema per consentire a Deep di installare gli aggiornamenti. */
  function grant() {
    allowInstalls()
  }

  // di ritorno dalle Impostazioni con il permesso concesso: si riparte da soli
  onNativeEvent('deepResume', async () => {
    if (phase.value !== 'permission') return
    const perm = await installStatus()
    if (perm?.canInstall) applyApk()
  })
  // esito dell'installazione (dal PackageInstaller)
  onNativeEvent('deepUpdate', (raw) => {
    try {
      const e = JSON.parse(String(raw)) as { phase: string; error?: string }
      if (e.phase === 'error') fail(new Error(e.error))
      else if (e.phase === 'aborted') phase.value = 'idle'
      else if (e.phase === 'confirm' || e.phase === 'installing') phase.value = 'installing'
    } catch {
      /* evento non valido */
    }
  })

  function close() {
    if (phase.value === 'downloading' || phase.value === 'restarting' || phase.value === 'installing') return
    open.value = false
    if (phase.value === 'error' || phase.value === 'permission') phase.value = 'idle'
  }

  return { status, open, phase, error, progress, automatic, check, checkOnLaunch, apply, grant, close }
})
