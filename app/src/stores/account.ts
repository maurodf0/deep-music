import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue-lynx'

import type { CollectionCard } from '../../../shared/music'
import { api, type AccountInfo, type LastfmStatus } from '../api/client'
import { platform } from '../config'
import { canLogin, googleLogin, googleLogout } from '../services/native'
import { useLibraryStore } from './library'
import { usePlayerStore } from './player'
import { useStatsStore } from './stats'

/**
 * Ospite oppure account Google. Con l'account: Home e consigli personalizzati,
 * cronologia YouTube Music nelle statistiche, Mi piace e playlist sincronizzati.
 */
export const useAccountStore = defineStore('account', () => {
  const info = ref<AccountInfo>({ loggedIn: false })
  const busy = ref(false)
  const syncing = ref(false)
  const lastSync = ref(0)
  const remote = shallowRef<{ playlists: CollectionCard[]; albums: CollectionCard[]; artists: CollectionCard[] }>({
    playlists: [],
    albums: [],
    artists: [],
  })

  const loggedIn = computed(() => info.value.loggedIn)
  const initial = computed(() => (info.value.name ?? '').trim().slice(0, 1).toUpperCase())
  /** sul computer (Windows, Mac, browser) l'accesso si fa anche con il QR inquadrato dal telefono */
  const qrLogin = platform === 'web'
  const available = () => canLogin() || qrLogin
  const qrOpen = ref(false)
  let qrDone: ((ok: boolean) => void) | null = null

  /* ------------------------------------------------------------ last.fm */
  const lastfm = ref<LastfmStatus>({ configured: false, queued: 0 })
  function applyLastfm(s: LastfmStatus) {
    lastfm.value = s
    usePlayerStore().lastfmUser = s.user
  }
  async function lastfmLogin(username: string, password: string, key?: string, secret?: string) {
    applyLastfm(await api.lastfm.login(username, password, key, secret))
  }
  async function lastfmLogout() {
    applyLastfm(await api.lastfm.logout())
  }

  let retry: ReturnType<typeof setTimeout> | null = null
  let retryMs = 1000
  /** @returns false se il motore non risponde (si riprova da soli) */
  async function load(): Promise<boolean> {
    if (retry) clearTimeout(retry)
    retry = null
    try {
      info.value = await api.account.me()
      retryMs = 1000
    } catch {
      // il motore non risponde: l'accesso c'è ancora, non si resta «ospite» fino al riavvio
      retry = setTimeout(() => void load(), retryMs)
      retryMs = Math.min(retryMs * 2, 30_000)
      return false
    }
    api.lastfm.status().then(applyLastfm).catch(() => {})
    if (info.value.loggedIn) sync()
    return true
  }

  /** Allinea statistiche, Mi piace e libreria con YouTube Music. */
  async function sync() {
    if (!info.value.loggedIn || syncing.value) return
    syncing.value = true
    const stats = useStatsStore()
    const library = useLibraryStore()
    try {
      const [history, lib, liked] = await Promise.allSettled([
        api.account.history(),
        api.account.library(),
        api.playlist('LM'),
      ])
      if (history.status === 'fulfilled') stats.importRemote(history.value.sections)
      if (lib.status === 'fulfilled') remote.value = lib.value
      if (liked.status === 'fulfilled') library.mergeLiked(liked.value.tracks)
      lastSync.value = Date.now()
    } finally {
      syncing.value = false
    }
  }

  /** Accesso a YouTube Music: sul computer con il QR, sul telefono con la pagina di Google. */
  async function login(): Promise<boolean> {
    if (qrLogin) {
      qrDone?.(false)
      qrOpen.value = true
      return new Promise<boolean>((resolve) => (qrDone = resolve))
    }
    return loginWindow()
  }

  /** Il foglio del QR si chiude: `ok` se il telefono ha consegnato l'accesso. */
  async function qrFinished(ok: boolean) {
    qrOpen.value = false
    if (ok) {
      await load()
    }
    qrDone?.(ok && info.value.loggedIn)
    qrDone = null
  }

  /** Pagina ufficiale di Google in una finestra dell'app. */
  async function loginWindow(): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    try {
      const cookie = await googleLogin()
      if (!cookie) return false
      info.value = await api.account.login(cookie)
      await sync()
      return info.value.loggedIn
    } finally {
      busy.value = false
    }
  }

  async function logout() {
    googleLogout()
    try {
      info.value = await api.account.logout()
    } catch {
      info.value = { loggedIn: false }
    }
    remote.value = { playlists: [], albums: [], artists: [] }
  }

  /** Riporta il Mi piace sull'account (in silenzio se ospite/offline). */
  function pushLike(id: string, like: boolean) {
    if (info.value.loggedIn) api.account.like(id, like).catch(() => {})
  }

  return { lastfm, lastfmLogin, lastfmLogout, info, busy, syncing, lastSync, remote, loggedIn, initial, available, qrOpen, qrFinished, canWindowLogin: canLogin, load, sync, login, loginWindow, logout, pushLike }
})
