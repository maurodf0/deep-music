import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue-lynx'

import type { CollectionCard } from '../../../shared/music'
import { api, type AccountInfo, type LastfmStatus } from '../api/client'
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
  const available = canLogin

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

  async function load() {
    try {
      info.value = await api.account.me()
    } catch {
      /* offline: resta ospite fino al prossimo tentativo */
    }
    api.lastfm.status().then(applyLastfm).catch(() => {})
    if (info.value.loggedIn) sync()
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

  async function login(): Promise<boolean> {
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

  return { lastfm, lastfmLogin, lastfmLogout, info, busy, syncing, lastSync, remote, loggedIn, initial, available, load, sync, login, logout, pushLike }
})
