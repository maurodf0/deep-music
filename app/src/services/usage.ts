/**
 * Statistiche d'uso anonime: quante volte si usa ogni funzione e pagina.
 * Si contano solo nomi di funzioni (vedi shared/usage.ts), mai brani,
 * ricerche o account; ogni minuto i conteggi passano al motore, che li
 * riassume per giorno e li manda cifrati per il creatore (telemetry.ts).
 * Si spengono da Impostazioni → Aiuto e info → «Aiuta a migliorare Deep».
 */
import { ref, watch } from 'vue-lynx'
import type { Router } from 'vue-router'

import type { UsageFeature, UsagePage, UsageSetting } from '../../../shared/usage'
import { api } from '../api/client'
import { appVersion } from '../config'
import { useAccountStore } from '../stores/account'
import { useBedsideStore } from '../stores/bedside'
import { useCastStore } from '../stores/cast'
import { useLibraryStore } from '../stores/library'
import { useOfflineStore } from '../stores/offline'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import { useUpdateStore } from '../stores/update'

let counts: Record<string, number> = {}

/** Conta un uso di una funzione. */
export function track(name: UsageFeature | `p:${UsagePage}`) {
  counts[name] = (counts[name] ?? 0) + 1
}

/** Il sondaggio da proporre una volta (lo apre App.vue). */
export const surveyOpen = ref(false)
/** questo dispositivo ha la chiave del creatore: mostra il cruscotto */
export const isCreator = ref(false)

export function refreshCreator() {
  return api.usage
    .status()
    .then((s) => (isCreator.value = s.creator))
    .catch(() => {})
}

function pageOf(path: string): UsagePage | null {
  const seg = path.split('/').filter(Boolean)
  if (!seg.length) return null
  if (seg[0] === 'settings') return (seg[1] as UsagePage | undefined) ?? 'settings'
  if (seg[0] === 'home' && seg[1] === 'edit') return null
  return seg[0] as UsagePage
}

/** Impostazioni diverse da quelle iniziali (solo sì/no, nessun valore). */
function settingsSnapshot(): UsageSetting[] {
  const p = usePrefsStore().state
  const out: UsageSetting[] = []
  const add = (on: boolean, id: UsageSetting) => on && out.push(id)
  const account = useAccountStore()
  add(account.loggedIn, 'google')
  add(useSyncStore().configured, 'sync')
  add(!!account.lastfm.user, 'lastfm')
  add(p.friendsOn, 'friendsOn')
  add(p.friendsWeek, 'friendsWeek')
  add(p.autoDl.on, 'autoDl')
  add(p.accentMode !== 'artwork', 'accentFixed')
  add(p.colorStyle !== 'material', 'vivid')
  add(p.surfaceStyle !== 'adaptive', 'darkSurfaces')
  add(p.playerStyle === 'classic', 'classicPlayer')
  add(p.crossfade > 0, 'crossfade')
  add(p.eq !== 'flat', 'eq')
  add(!p.normalize, 'normalizeOff')
  add(p.audioQuality === 'standard', 'qualityStandard')
  add(p.spatialAudio, 'spatial')
  add(p.reduceMotion, 'reduceMotion')
  add(p.meshBg, 'animatedPlayer')
  add(p.pinnedMoods.length > 0 || p.homeHidden.length !== 4, 'homeChanged')
  add(!p.autoUpdate, 'autoUpdateOff')
  add(p.textSize === 'large', 'largeText')
  add(!!p.alarm?.on, 'alarmOn')
  add(p.christmas === false, 'christmasOff')
  return out
}

function flush() {
  const prefs = usePrefsStore()
  if (!prefs.state.shareUsage) {
    counts = {}
    return
  }
  const ev = counts
  if (!Object.keys(ev).length) return
  counts = {}
  const version = useUpdateStore().status?.current ?? appVersion()
  // la piattaforma la sa il motore (android, iphone, mac, windows)
  api.usage.hit(ev, { platform: '', version, settings: settingsSnapshot() }).catch(() => {
    // motore non raggiungibile: i conteggi tornano in attesa
    for (const [k, v] of Object.entries(ev)) counts[k] = (counts[k] ?? 0) + v
  })
}

/** Avvio: osserva pagine e funzioni. Da chiamare dopo il caricamento delle preferenze. */
export function startUsage(router: Router) {
  const ui = useUiStore()
  const prefs = usePrefsStore()
  const player = usePlayerStore()
  const library = useLibraryStore()
  const offline = useOfflineStore()
  const stats = useStatsStore()
  const cast = useCastStore()
  const bedside = useBedsideStore()

  router.afterEach((to) => {
    if (to.path === '/home/edit') return track('home-edit')
    const page = pageOf(to.path)
    if (page) track(`p:${page}`)
    if (page === 'wrapped') track('wrapped')
  })
  track('p:home')

  /** conta quando `get` diventa vero (o cambia valore, se non è booleano) */
  const on = (get: () => unknown, name: UsageFeature) =>
    watch(get, (v, old) => {
      if (v && v !== old) track(name)
    })
  on(() => ui.nowPlayingOpen, 'player')
  on(() => ui.nowPlayingOpen && ui.playerTab === 'lyrics', 'lyrics')
  on(() => ui.nowPlayingOpen && ui.playerTab === 'queue', 'queue')
  on(() => prefs.state.lyricsTranslate, 'lyrics-translate')
  on(() => player.shuffle, 'shuffle')
  on(() => (player.context?.kind === 'radio' ? player.context.id : ''), 'radio')
  on(() => (player.current?.podcast ? player.current.id : ''), 'podcast')
  on(() => prefs.state.recentSearches[0], 'search')
  on(() => !!ui.shareTarget, 'share')
  on(() => ui.importOpen, 'import')
  on(() => ui.togetherOpen, 'together')
  on(() => ui.blendOpen, 'blend')
  on(() => ui.dedica?.mode === 'send', 'dedica')
  on(() => ui.friendsOpen, 'friends')
  on(() => ui.devicesOpen, 'devices')
  on(() => bedside.open, 'bedside')
  on(() => cast.casting, 'cast')
  on(() => player.sleepAt !== null, 'sleep-timer')
  on(() => prefs.state.alarm?.on, 'alarm')
  // le liste che crescono di poco: un nuovo «Mi piace», una playlist, un download, un ascolto
  // (i salti grandi sono caricamenti o sincronizzazioni, non gesti di chi usa l'app)
  const grows = (get: () => number, name: UsageFeature) =>
    watch(get, (n, old) => {
      if (n > old && n - old <= 3) for (let i = old; i < n; i++) track(name)
    })
  grows(() => library.state.liked.length, 'like')
  grows(() => library.state.playlists.length, 'playlist')
  on(() => offline.loaded && offline.list.pending.length > 0, 'download')
  grows(() => stats.plays.length, 'play')
  // il motore sa se la preferenza è spenta (scarta anche quello che ha in coda)
  watch(
    () => prefs.state.shareUsage,
    (v) => api.usage.enabled(v).catch(() => {}),
    { immediate: true },
  )

  setTimeout(flush, 15_000)
  setInterval(flush, 60_000)
  void refreshCreator()
}
