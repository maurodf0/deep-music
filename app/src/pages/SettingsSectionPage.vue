<script setup lang="ts">
import M3Switch from '../components/m3/M3Switch.vue'
import { ink, status } from '../utils/tokens'
import { computed, onMounted, ref } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { api } from '../api/client'
import Artwork from '../components/Artwork.vue'
import DeepLogo from '../components/DeepLogo.vue'
import Icon from '../components/Icon.vue'
import M3Shape from '../components/M3Shape.vue'
import PageHeader from '../components/PageHeader.vue'
import { closeEqSheet, eqPresetLabel, openEqSheet } from '../services/eqSheet'
import { useNewsStore } from '../stores/news'
import { appVersion, isStandalone, platform } from '../config'
import { canAlarm } from '../services/native'
import { useAccountStore } from '../stores/account'
import { useOfflineStore } from '../stores/offline'
import { useLibraryStore } from '../stores/library'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { useUpdateStore } from '../stores/update'
import { mix, rgba } from '../utils/color'
import { nPlays, nTracks } from '../utils/format'
import { isCreator, refreshCreator, surveyOpen } from '../services/usage'
import { errorText } from '../utils/errors'
import { iconLabel } from '../utils/a11y'
import { diagLines, diagText } from '../services/diag'
import { copyText, shareRawText } from '../services/share'
import { canPickFiles, saveBackup } from '../services/files'
import { canSplitOutputs, forgetOutput, outputKey, outputLabel, outputs } from '../services/outputs'
import { useImportAllStore } from '../stores/importall'

export type SettingsSection = 'account' | 'playback' | 'offline' | 'lastfm' | 'data' | 'help' | 'about'
/** Le 4 pagine delle Impostazioni: ognuna raccoglie più sezioni. */
export type SettingsGroup = 'account' | 'listening' | 'help'

const props = defineProps<{ section: SettingsGroup }>()
const GROUPS: Record<SettingsGroup, SettingsSection[]> = {
  account: ['account', 'lastfm'],
  listening: ['playback', 'offline'],
  help: ['help', 'data', 'about'],
}
const has = (s: SettingsSection) => GROUPS[props.section].includes(s)

/** «G» ufficiale di Google, nei suoi quattro colori */
const GOOGLE_G = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>'

const prefs = usePrefsStore()
const library = useLibraryStore()
const stats = useStatsStore()
const player = usePlayerStore()
const ui = useUiStore()
const account = useAccountStore()
const offline = useOfflineStore()
const router = useRouter()

const TITLES: Record<SettingsGroup, { title: string; subtitle: string }> = {
  account: { title: 'Account', subtitle: 'YouTube Music, sincronizzazione e Last.fm' },
  listening: { title: 'Ascolto', subtitle: 'Qualità, dissolvenza, equalizzatore, download e statistiche' },
  help: { title: 'Aiuto e info', subtitle: 'Guida, privacy, versione e servizi usati' },
}
const head = computed(() => TITLES[props.section])

/* ----------------------------------------------------------- account */
async function login() {
  await account.login()
}
const confirmLogout = ref(false)
async function logout() {
  if (!confirmLogout.value) {
    confirmLogout.value = true
    return
  }
  confirmLogout.value = false
  await account.logout()
}
function syncNow() {
  account.sync()
}
const syncLabel = computed(() => {
  if (account.syncing) return 'Sincronizzo…'
  if (!account.lastSync) return 'Cronologia, Mi piace e playlist di YouTube Music'
  const min = Math.round((Date.now() - account.lastSync) / 60000)
  return min < 1 ? 'Sincronizzato ora' : `Sincronizzato ${min} min fa`
})

/* ---------------------------------------------------------- playback */
const CROSSFADE = [0, 3, 6, 9, 12]
const chipOn = computed(() => ({ backgroundColor: prefs.accent.colors[0] }))
const chipOnText = computed(() => ({ color: prefs.onAccent }))
const QUALITIES = [
  { key: 'standard', label: 'Standard', hint: 'AAC 131 kbps: compatibile con tutto, consuma meno dati.' },
  { key: 'high', label: 'Massima', hint: 'La versione più fedele di ogni brano: Opus fino a circa 150 kbps, o 256 kbps se accedi con un account Premium.' },
] as const
const currentQuality = computed(() => (prefs.state.audioQuality === 'standard' ? 'standard' : 'high'))
const qualityHint = computed(() => QUALITIES.find((q) => q.key === currentQuality.value)?.hint ?? '')
/** cosa offre davvero YouTube al tuo account (misurato dal motore) */
const available = ref<{ aac: number; opus: number; premium: boolean } | null>(null)
if (has('playback')) api.quality.get().then((r) => (available.value = r.available)).catch(() => {})
const availableText = computed(() => {
  const a = available.value
  return a ? `Disponibili per i tuoi brani: AAC ${a.aac} kbps · Opus ${a.opus} kbps.` : ''
})
function setQuality(k: (typeof QUALITIES)[number]['key']) {
  prefs.state.audioQuality = k
}
function setCrossfade(c: number) {
  prefs.state.crossfade = c
}
/* -------------------------------------------------- suono per uscita */
const splitOutputs = canSplitOutputs()
const outputRows = computed(() =>
  Object.entries(outputs.profiles)
    .map(([key, p]) => ({ key, label: p.label || 'Uscita', on: key === outputKey.value, sub: `${eqPresetLabel(p.eq)}${p.normalize ? ' · volume uniforme' : ''}${p.spatialAudio ? ' · audio spaziale' : ''}` }))
    .sort((a, b) => Number(b.on) - Number(a.on)),
)

/* ------------------------------------------------- copia di sicurezza */
const filesOk = canPickFiles()
const backupBusy = ref(false)
async function doBackup() {
  if (backupBusy.value) return
  backupBusy.value = true
  try {
    if (await saveBackup()) ui.showToast('Copia salvata', { icon: 'check' })
  } catch (e) {
    ui.showToast(errorText(e))
  } finally {
    backupBusy.value = false
  }
}
async function openBackup() {
  try {
    if (await useImportAllStore().pick()) ui.openImport()
  } catch (e) {
    ui.showToast(errorText(e))
  }
}
/* ------------------------------------------------------------ sveglia */
const alarmAvailable = canAlarm()
const alarm = computed(() => prefs.state.alarm)
const DAYS = [
  { n: 1, l: 'L', name: 'lunedì' },
  { n: 2, l: 'M', name: 'martedì' },
  { n: 3, l: 'M', name: 'mercoledì' },
  { n: 4, l: 'G', name: 'giovedì' },
  { n: 5, l: 'V', name: 'venerdì' },
  { n: 6, l: 'S', name: 'sabato' },
  { n: 7, l: 'D', name: 'domenica' },
]
const two = (n: number) => String(n).padStart(2, '0')
const alarmTime = computed(() => `${two(alarm.value.hour)}:${two(alarm.value.minute)}`)
function patchAlarm(p: Partial<typeof prefs.state.alarm>) {
  prefs.state.alarm = { ...prefs.state.alarm, ...p }
}
function stepHour(d: number) {
  patchAlarm({ hour: (alarm.value.hour + d + 24) % 24 })
}
function stepMinute(d: number) {
  const total = (alarm.value.hour * 60 + alarm.value.minute + d + 1440) % 1440
  patchAlarm({ hour: Math.floor(total / 60), minute: total % 60 })
}
function toggleDay(n: number) {
  const days = alarm.value.days.includes(n) ? alarm.value.days.filter((x) => x !== n) : [...alarm.value.days, n].sort()
  patchAlarm({ days })
}
const alarmDays = computed(() => {
  const d = [...alarm.value.days].sort()
  if (!d.length || d.length === 7) return 'Tutti i giorni'
  if (d.join() === '1,2,3,4,5') return 'Dal lunedì al venerdì'
  if (d.join() === '6,7') return 'Sabato e domenica'
  return d.map((n) => DAYS[n - 1].name).join(', ')
})
const alarmSources = computed(() => [
  { id: 'liked', label: 'Brani che ti piacciono' },
  { id: 'recent', label: 'Ascoltati di recente' },
  ...library.state.playlists.slice(0, 8).map((p) => ({ id: `local:${p.id}`, label: p.name })),
])

const engineLabel = computed(() =>
  player.engineKind === 'native' ? 'Nativo (Media3) · notifica, cuffie, Android Auto' : 'Simulato: nell\'anteprima non c\'è audio reale',
)

/* ----------------------------------------------------------- offline */
const offlineSummary = computed(() => `${nTracks(offline.list.tracks.length)} · ${offline.sizeLabel}`)
const spaceSummary = computed(() => {
  const st = offline.list.settings
  const rules = [prefs.state.autoDl.on ? 'scarico automatico acceso' : '', st?.limitMb ? `massimo ${st.limitMb >= 1024 ? st.limitMb / 1024 + ' GB' : st.limitMb + ' MB'}` : '', st?.cleanDays ? `pulizia dopo ${st.cleanDays} giorni` : '']
    .filter(Boolean)
    .join(' · ')
  return rules ? rules[0].toUpperCase() + rules.slice(1) : 'Brani scaricati da soli, limite e pulizia'
})
const hasOffline = computed(() => offline.list.tracks.length > 0)
const pendingCount = computed(() => offline.list.pending.filter((p) => !p.error).length)
function openDownloads() {
  router.push('/offline')
}
const confirmOffline = ref(false)
async function clearOffline() {
  if (!confirmOffline.value) {
    confirmOffline.value = true
    return
  }
  confirmOffline.value = false
  await offline.remove(offline.list.tracks.map((t) => t.id))
  ui.showToast('Download eliminati')
}

/* ---------------------------------------------------- che brano è? */
const audd = ref<{ hasToken: boolean }>({ hasToken: false })
const auddDraft = ref('')
onMounted(() => {
  if (has('lastfm')) api.recognize.status().then((r) => (audd.value = r)).catch(() => {})
})
async function saveAudd(token: string) {
  try {
    audd.value = await api.recognize.setToken(token)
    auddDraft.value = ''
  } catch {
    ui.showToast('Non sono riuscito a salvarla')
  }
}

/* ------------------------------------------------------------ lastfm */
const lfm = computed(() => account.lastfm)
const lfKey = ref('')
const lfSecret = ref('')
const lfUser = ref('')
const lfPass = ref('')
const lfBusy = ref(false)
const lfError = ref('')
async function lastfmLogin() {
  if (lfBusy.value || !lfUser.value || !lfPass.value) return
  lfBusy.value = true
  lfError.value = ''
  try {
    await account.lastfmLogin(lfUser.value.trim(), lfPass.value, lfKey.value || undefined, lfSecret.value || undefined)
    lfPass.value = ''
  } catch (e) {
    lfError.value = errorText(e)
  } finally {
    lfBusy.value = false
  }
}
function lastfmLogout() {
  account.lastfmLogout()
}

/* -------------------------------------------------------------- dati */
const playCount = computed(() => stats.plays.length)
const confirmClear = ref(false)
function clearHistory() {
  if (!confirmClear.value) {
    confirmClear.value = true
    return
  }
  stats.clear()
  confirmClear.value = false
  ui.showToast('Cronologia cancellata')
}
const confirmReset = ref(false)
function resetPrefs() {
  if (!confirmReset.value) {
    confirmReset.value = true
    return
  }
  confirmReset.value = false
  prefs.reset()
  ui.showToast('Preferenze ripristinate')
}

/* -------------------------------------------------------------- aiuto */
const FAQ = [
  {
    q: 'Come apro il player completo?',
    a: 'Tocca il mini player in basso. Dalla barra in fondo al player passi a copertina, testo, coda, pannello Audio e informazioni sul brano.',
  },
  {
    q: 'Come funzionano i testi?',
    a: 'Nel player tocca «Aa». Se il brano ha il testo sincronizzato la riga in corso si illumina e scorre da sola; tocca una riga per saltare in quel punto. «Traduci» apre la scelta della lingua.',
  },
  {
    q: 'Posso ascoltare senza connessione?',
    a: 'Sì: apri un album o una playlist e tocca il pulsante per scaricare, oppure scegli «Scarica» dal menu ⋯ di un brano. I brani scaricati sono in Libreria, alla voce Scaricati, e funzionano anche in Android Auto.',
  },
  {
    q: 'Come uso Android Auto?',
    a: 'Collega il telefono all\'auto: Deep compare tra le app multimediali con Home, Recenti, Libreria ed Esplora. Puoi anche dire «Ok Google, riproduci… su Deep».',
  },
  {
    q: 'Come trasmetto a un Chromecast?',
    a: 'Nel player tocca l\'icona Cast in alto e scegli il dispositivo. Telefono e Chromecast devono essere sulla stessa Wi‑Fi.',
  },
  {
    q: 'Da dove arrivano le statistiche?',
    a: 'Ogni brano ascoltato per almeno 30 secondi viene registrato sul telefono. Con l\'account Google si aggiunge la cronologia di YouTube Music; il genere arriva da Deezer.',
  },
  {
    q: 'Come cambio i colori?',
    a: 'In Impostazioni, poi Aspetto: accento fisso, personalizzato o preso dalla copertina in riproduzione, pagine colorate o scure, stile del player.',
  },
  {
    q: 'Come personalizzo la Home?',
    a: 'Tocca l\'icona dei cursori accanto al saluto: puoi riordinare e nascondere le sezioni e fissare i mood che preferisci.',
  },
]
const openFaq = ref<number | null>(0)
function toggleFaq(i: number) {
  openFaq.value = openFaq.value === i ? null : i
}
const guideStyle = computed(() => ({ backgroundColor: prefs.cardBg, borderColor: prefs.cardLine, borderWidth: '1px', borderStyle: 'solid' }))
const shareMod = typeof NativeModules !== 'undefined' ? NativeModules?.DeepShare : undefined
const canOpenLinkSettings = !!shareMod?.openLinkSettings
function openLinkSettings() {
  shareMod?.openLinkSettings?.()
}
function replayGuide() {
  ui.openOnboarding()
}

/* ----------------------------------------- sondaggio e statistiche dell'app */
const usageMore = ref(false)
function openSurvey() {
  surveyOpen.value = true
}
/** 7 tocchi sulla versione: compare il campo per la chiave del creatore */
const versionTaps = ref(0)
const creatorForm = ref(false)
/** registro delle pagine e degli errori: da mandare quando una pagina resta vuota */
const diagErrors = computed(() => diagLines.value.filter((l) => l.text.startsWith('ERRORE')).length)
function shareDiag() {
  const text = `Deep ${version.value} · ${platform}\n${diagText()}`
  if (shareRawText('Diagnostica di Deep', text)) return
  ui.showToast(copyText(text) ? 'Diagnostica copiata' : 'Non riesco a condividere la diagnostica')
}

function tapVersion() {
  if (isCreator.value) return
  versionTaps.value++
  if (versionTaps.value >= 7) creatorForm.value = true
}
const creatorDraft = ref('')
const creatorError = ref('')
const creatorBusy = ref(false)
async function saveCreator() {
  if (creatorBusy.value || !creatorDraft.value.trim()) return
  creatorBusy.value = true
  creatorError.value = ''
  try {
    const r = await api.usage.setCreator(creatorDraft.value).catch(() => ({ ok: false, error: 'Motore non raggiungibile' }))
    if (!r.ok) {
      creatorError.value = r.error || 'Chiave non valida'
      return
    }
    creatorDraft.value = ''
    creatorForm.value = false
    await refreshCreator()
  } finally {
    creatorBusy.value = false
  }
}
const confirmCreatorOff = ref(false)
async function removeCreator() {
  if (!confirmCreatorOff.value) {
    confirmCreatorOff.value = true
    return
  }
  confirmCreatorOff.value = false
  await api.usage.removeCreator().catch(() => {})
  await refreshCreator()
}

/* --------------------------------------------------------- informazioni */
const standalone = isStandalone()
const updates = useUpdateStore()
const news = useNewsStore()
/** versione in uso: quella aggiornata dall'app se c'è, altrimenti quella dell'APK */
const version = computed(() => updates.status?.current ?? appVersion())
if (has('about')) updates.check({ show: false })
async function checkUpdates() {
  if (updates.phase === 'checking') return
  const s = await updates.check({ force: true })
  if (!s) ui.showToast('Non riesco a controllare gli aggiornamenti')
  else if (s.error) ui.showToast('Controllo non riuscito: riprova più tardi')
  else if (!s.available) ui.showToast(`Hai già l'ultima versione (${s.current})`)
}
const bridgeDraft = ref(prefs.state.bridgeUrl)
const testing = ref<'idle' | 'busy' | 'ok' | 'fail'>('idle')
async function testBridge() {
  prefs.setBridge(bridgeDraft.value)
  testing.value = 'busy'
  try {
    await api.health()
    testing.value = 'ok'
  } catch {
    testing.value = 'fail'
  }
}
const SERVICES = [
  { name: 'YouTube Music', what: 'catalogo, Home, ricerca, audio, testi' },
  { name: 'LRCLIB', what: 'testi sincronizzati' },
  { name: 'Deezer', what: 'generi degli artisti' },
  { name: 'Google Traduttore', what: 'traduzione dei testi' },
  { name: 'Last.fm', what: 'scrobbling (facoltativo)' },
]
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader :title="head.title" :subtitle="head.subtitle" />

        <!-- ============================================== account -->
        <template v-if="has('account')">
          <view class="set-card set-card--first">
            <template v-if="account.loggedIn">
              <view class="row set-row">
                <Artwork v-if="account.info.photo" :src="account.info.photo" :size="52" round />
                <view v-else class="set-avatar" :style="prefs.accentGradient"><text class="set-avatar-text">{{ account.initial || 'G' }}</text></view>
                <view class="fill set-account-text">
                  <text class="set-row-title" text-maxline="1">{{ account.info.name }}</text>
                  <text class="set-row-sub" text-maxline="1">{{ account.info.email || account.info.handle || 'Account Google' }}</text>
                </view>
              </view>
              <view class="row set-row hairline-top" @tap="syncNow">
                <view class="fill">
                  <text class="set-row-title">Sincronizza ora</text>
                  <text class="set-row-sub">{{ syncLabel }}</text>
                </view>
                <Icon name="refresh" :size="20" :color="ink.secondary" />
              </view>
              <view class="row set-row hairline-top" @tap="logout">
                <text class="set-row-title fill set-danger">{{ confirmLogout ? 'Tocca di nuovo per uscire' : 'Esci dall\'account' }}</text>
              </view>
            </template>
            <template v-else>
              <view class="row set-row">
                <view class="set-avatar set-avatar--shape">
                  <M3Shape class="set-tile-shape" name="cookie12" :size="46" :color="prefs.scheme.secondaryContainer" />
                  <Icon name="user" :size="22" :color="prefs.scheme.onSecondaryContainer" />
                </view>
                <view class="fill set-account-text">
                  <text class="set-row-title">Ospite</text>
                  <text class="set-row-sub">Ascolti, statistiche e libreria restano su questo telefono</text>
                </view>
              </view>
              <view v-if="account.available()" class="set-google" @tap="login">
                <svg :content="GOOGLE_G" style="width: 20px; height: 20px" />
                <text class="set-google-text">{{ account.busy ? 'Accesso in corso…' : 'Accedi con Google' }}</text>
              </view>
            </template>
          </view>
          <text class="set-label">Cosa cambia con l'account</text>
          <view class="set-card set-card--pad">
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Home e consigli personalizzati da YouTube Music</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">La cronologia di YouTube Music entra nelle statistiche</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">I «Mi piace» e le playlist si sincronizzano in entrambe le direzioni</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">La password resta su Google: Deep riceve solo il permesso di accesso</text></view>
          </view>
        </template>

        <!-- ============================================ riproduzione -->
        <template v-if="has('playback')">
          <text class="set-label set-label--first">Dissolvenza tra i brani</text>
          <view class="set-card set-card--pad">
            <text class="set-row-sub">Il brano successivo entra mentre quello attuale sfuma. Non si applica con «Ripeti brano» e con il Chromecast.</text>
            <view class="row set-chips">
              <view v-for="c in CROSSFADE" :key="c" class="set-chip" :style="prefs.state.crossfade === c ? chipOn : undefined" @tap="setCrossfade(c)">
                <text class="set-chip-text" :style="prefs.state.crossfade === c ? chipOnText : undefined">{{ c ? c + ' s' : 'No' }}</text>
              </view>
            </view>
          </view>

          <text class="set-label">Equalizzatore</text>
          <view class="set-card">
            <view class="row set-row" @tap="openEqSheet">
              <view class="fill">
                <text class="set-row-title">{{ eqPresetLabel(prefs.state.eq) }}</text>
                <text class="set-row-sub">Vale per tutta la musica di Deep, anche in cuffia e in auto. Tocca per scegliere un preset o regolare le 10 bande.</text>
              </view>
              <Icon name="chevronRight" :size="20" :color="prefs.scheme.onSurfaceVariant" />
            </view>
          </view>

          <template v-if="splitOutputs">
            <text class="set-label">Suono per uscita</text>
            <view class="set-card">
              <view class="row set-row" @tap="outputs.on = !outputs.on">
                <view class="fill">
                  <text class="set-row-title">Diverso per cuffie, auto e altoparlante</text>
                  <text class="set-row-sub">Equalizzatore, volume uniforme e audio spaziale cambiano da soli quando colleghi qualcosa.{{ outputLabel ? ` Ora: ${outputLabel}.` : '' }}</text>
                </view>
                <M3Switch :on="outputs.on" />
              </view>
              <template v-if="outputs.on">
                <view v-for="o in outputRows" :key="o.key" class="row set-row hairline-top">
                  <view class="fill">
                    <text class="set-row-title" text-maxline="1">{{ o.label }}</text>
                    <text class="set-row-sub">{{ o.on ? 'In uso · ' : '' }}{{ o.sub }}</text>
                  </view>
                  <view v-if="!o.on" class="set-hid-x" @tap="forgetOutput(o.key)" :accessibility-element="true" accessibility-label="Dimentica questa uscita"><Icon name="close" :size="20" :color="ink.secondary" /></view>
                </view>
              </template>
            </view>
          </template>

          <text class="set-label">Radio infinita</text>
          <view class="set-card">
            <view class="row set-row" @tap="prefs.state.endlessPlay = !prefs.state.endlessPlay">
              <view class="fill">
                <text class="set-row-title">Continua con brani simili</text>
                <text class="set-row-sub">Finita una playlist o un album la musica non si ferma: Deep prosegue con brani simili. Con i pollici nel player scegli cosa arriva dopo.</text>
              </view>
              <M3Switch :on="prefs.state.endlessPlay" />
            </view>
          </view>

          <text class="set-label">Volume uniforme</text>
          <view class="set-card">
            <view class="row set-row" @tap="prefs.state.normalize = !prefs.state.normalize">
              <view class="fill">
                <text class="set-row-title">Stesso volume per tutti i brani</text>
                <text class="set-row-sub">Niente sbalzi di volume tra una canzone e l'altra. Abbassa solo i brani più forti, la qualità non cambia.</text>
              </view>
              <M3Switch :on="prefs.state.normalize" />
            </view>
          </view>

          <template v-if="platform === 'Android'">
            <text class="set-label">Audio spaziale</text>
            <view class="set-card">
              <view class="row set-row" @tap="prefs.state.spatialAudio = !prefs.state.spatialAudio">
                <view class="fill">
                  <text class="set-row-title">Suono che ti avvolge in cuffia</text>
                  <text class="set-row-sub">La musica arriva da intorno a te (cuffie compatibili, Android 13 e successivi)</text>
                </view>
                <M3Switch :on="prefs.state.spatialAudio" />
              </view>
            </view>
          </template>

          <template v-if="alarmAvailable">
            <text class="set-label">Sveglia con la musica</text>
            <view class="set-card">
              <view class="row set-row" @tap="patchAlarm({ on: !alarm.on })">
                <view class="fill">
                  <text class="set-row-title">{{ alarm.on ? `Suona alle ${alarmTime}` : 'Svegliati con la tua musica' }}</text>
                  <text class="set-row-sub">{{ alarm.on ? alarmDays : 'La musica parte piano e sale in un minuto' }}</text>
                </view>
                <M3Switch :on="alarm.on" />
              </view>
              <template v-if="alarm.on">
                <view class="row al-time hairline-top">
                  <view class="al-step" accessibility-element="true" accessibility-label="Un'ora prima" @tap="stepHour(-1)"><text class="al-step-t">−</text></view>
                  <text class="al-big">{{ two(alarm.hour) }}</text>
                  <view class="al-step" accessibility-element="true" accessibility-label="Un'ora dopo" @tap="stepHour(1)"><text class="al-step-t">+</text></view>
                  <text class="al-big al-colon">:</text>
                  <view class="al-step" accessibility-element="true" accessibility-label="Cinque minuti prima" @tap="stepMinute(-5)"><text class="al-step-t">−</text></view>
                  <text class="al-big">{{ two(alarm.minute) }}</text>
                  <view class="al-step" accessibility-element="true" accessibility-label="Cinque minuti dopo" @tap="stepMinute(5)"><text class="al-step-t">+</text></view>
                </view>
                <view class="row al-days">
                  <view
                    v-for="d in DAYS"
                    :key="d.n"
                    class="al-day"
                    :style="alarm.days.includes(d.n) ? chipOn : undefined"
                    accessibility-element="true"
                    :accessibility-label="d.name"
                    @tap="toggleDay(d.n)"
                  >
                    <text class="set-chip-text" :style="alarm.days.includes(d.n) ? chipOnText : undefined">{{ d.l }}</text>
                  </view>
                </view>
                <text class="set-field-label al-src-label">Cosa suona</text>
                <view class="row set-chips al-src">
                  <view v-for="src in alarmSources" :key="src.id" class="set-chip" :style="alarm.source === src.id ? chipOn : undefined" @tap="patchAlarm({ source: src.id })">
                    <text class="set-chip-text" :style="alarm.source === src.id ? chipOnText : undefined">{{ src.label }}</text>
                  </view>
                </view>
                <view class="row set-row hairline-top" @tap="patchAlarm({ shuffle: !alarm.shuffle })">
                  <text class="set-row-title fill">In ordine casuale</text>
                  <M3Switch :on="alarm.shuffle" />
                </view>
              </template>
            </view>
          </template>

          <template v-if="alarmAvailable">
            <text class="set-label">Notifiche</text>
            <view class="set-card">
              <view class="row set-row" @tap="prefs.state.notifyReleases = !prefs.state.notifyReleases">
                <view class="fill">
                  <text class="set-row-title">Nuove uscite del venerdì</text>
                  <text class="set-row-sub">Un avviso quando gli artisti che ascolti pubblicano un album o un singolo</text>
                </view>
                <M3Switch :on="prefs.state.notifyReleases" />
              </view>
            </view>
          </template>

          <text class="set-label">Timer di spegnimento</text>
          <view class="set-card set-card--pad">
            <text class="set-row-sub">Si imposta dal player: tocca il pulsante con i cursori e scegli il Timer. Negli ultimi secondi il volume scende piano prima della pausa.</text>
          </view>

          <text class="set-label">Qualità e motore</text>
          <view class="set-card">
            <view class="set-row">
              <text class="set-row-title">Qualità audio</text>
              <text class="set-row-sub">{{ qualityHint }}</text>
              <text v-if="availableText" class="set-row-sub set-quality-av">{{ availableText }}</text>
              <view class="row set-chips">
                <view v-for="q in QUALITIES" :key="q.key" class="set-chip" :style="currentQuality === q.key ? chipOn : undefined" @tap="setQuality(q.key)">
                  <text class="set-chip-text" :style="currentQuality === q.key ? chipOnText : undefined">{{ q.label }}</text>
                </view>
              </view>
            </view>
            <view class="row set-row hairline-top">
              <view class="fill">
                <text class="set-row-title">Motore audio</text>
                <text class="set-row-sub">{{ engineLabel }}</text>
              </view>
              <text class="set-badge">{{ platform }}</text>
            </view>
          </view>
        </template>

        <template v-if="has('playback')">
          <text class="set-label">Non propormi</text>
          <view class="set-card set-card--pad">
            <text v-if="!library.state.hiddenTracks.length && !library.state.hiddenArtists.length" class="set-row-sub">Nessun brano o artista nascosto. Dal menu ⋯ di un brano scegli «Non propormi…»: non comparirà più in radio, mix e riproduzione casuale.</text>
            <view v-for="(h, i) in library.state.hiddenArtists" :key="'a' + h.id" class="row set-row" :class="{ 'hairline-top': i > 0 }">
              <view class="set-hid-icon"><Icon name="user" :size="20" :color="ink.secondary" /></view>
              <view class="fill">
                <text class="set-row-title" text-maxline="1">{{ h.name }}</text>
                <text class="set-row-sub">Artista</text>
              </view>
              <view class="set-hid-x" @tap="library.unhideArtist(h.id)" :accessibility-element="true" accessibility-label="Torna a propormelo"><Icon name="close" :size="20" :color="ink.secondary" /></view>
            </view>
            <view v-for="(h, i) in library.state.hiddenTracks" :key="'t' + h.id" class="row set-row" :class="{ 'hairline-top': i > 0 || library.state.hiddenArtists.length > 0 }">
              <Artwork :src="h.artwork" :size="40" :seed="h.id" :radius="8" />
              <view class="fill set-hid-text">
                <text class="set-row-title" text-maxline="1">{{ h.name }}</text>
                <text class="set-row-sub" text-maxline="1">{{ h.sub || 'Brano' }}</text>
              </view>
              <view class="set-hid-x" @tap="library.unhideTrack(h.id)" :accessibility-element="true" accessibility-label="Torna a propormelo"><Icon name="close" :size="20" :color="ink.secondary" /></view>
            </view>
          </view>
        </template>

        <!-- =============================================== offline -->
        <template v-if="has('offline')">
          <text class="set-group">Download</text>
          <view class="set-card">
            <view class="row set-row" @tap="openDownloads">
              <view class="set-tile">
                <M3Shape class="set-tile-shape" name="clover" :size="44" :color="prefs.scheme.tertiaryContainer" />
                <Icon name="download" :size="20" :color="prefs.scheme.onTertiaryContainer" />
              </view>
              <view class="fill">
                <text class="set-row-title">Brani scaricati</text>
                <text class="set-row-sub">{{ offlineSummary }}{{ pendingCount ? ' · ' + pendingCount + ' in download' : '' }}</text>
              </view>
              <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
            </view>
            <view class="row set-row hairline-top" @tap="router.push('/offline/space')">
              <view class="fill">
                <text class="set-row-title">Spazio e scarico automatico</text>
                <text class="set-row-sub">{{ spaceSummary }}</text>
              </view>
              <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
            </view>
            <view v-if="hasOffline" class="row set-row hairline-top" @tap="clearOffline">
              <text class="set-row-title fill set-danger">{{ confirmOffline ? 'Tocca di nuovo per eliminare tutto' : 'Elimina tutti i download' }}</text>
            </view>
          </view>
          <text class="set-label">Come funziona</text>
          <view class="set-card set-card--pad">
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Apri un album o una playlist e tocca il pulsante per scaricare, oppure scegli «Scarica» dal menu ⋯ di un brano</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Un brano occupa circa 3–4 MB</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">I brani scaricati suonano senza rete, anche in Android Auto e con il Chromecast</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Se un download non riesce, Deep riprova da solo fino a tre volte</text></view>
          </view>
        </template>

        <!-- ================================================ last.fm -->
        <template v-if="has('playback')">
          <text class="set-group">Statistiche</text>
          <view class="set-card">
            <view class="row set-row" @tap="prefs.state.recapPreview = !prefs.state.recapPreview">
              <view class="fill">
                <text class="set-row-title">Anteprima riepilogo annuale</text>
                <text class="set-row-sub">Di solito compare a dicembre nelle Statistiche</text>
              </view>
              <M3Switch :on="prefs.state.recapPreview" />
            </view>
            <view v-if="prefs.recapAvailable" class="row set-row hairline-top" @tap="router.push('/wrapped')">
              <view class="fill">
                <text class="set-row-title">Apri il riepilogo</text>
                <text class="set-row-sub">Il tuo anno in musica</text>
              </view>
              <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
            </view>
          </view>
        </template>

        <template v-if="has('lastfm')">
          <text class="set-group">Last.fm</text>
          <view class="set-card" :class="{ 'set-card--pad': !lfm.user }">
            <view v-if="lfm.user" class="row set-row">
              <view class="set-avatar" :style="{ backgroundColor: '#d51007' }"><Icon name="scrobble" :size="22" :color="ink.primary" /></view>
              <view class="fill set-account-text">
                <text class="set-row-title">{{ lfm.user }}</text>
                <text class="set-row-sub">Scrobbling attivo{{ lfm.queued ? ' · ' + lfm.queued + ' in attesa di rete' : '' }}</text>
              </view>
              <view class="pill set-btn" @tap="lastfmLogout"><text class="pill-text">Esci</text></view>
            </view>
            <template v-else>
              <template v-if="!lfm.configured">
                <text class="set-field-label">Chiave API (gratuita, da last.fm/api/account/create)</text>
                <input class="set-input" :value="lfKey" placeholder="API key" @input="(e: any) => (lfKey = e.detail.value)" />
                <input class="set-input set-input--gap" :value="lfSecret" placeholder="Shared secret" @input="(e: any) => (lfSecret = e.detail.value)" />
              </template>
              <input class="set-input set-input--gap" :value="lfUser" placeholder="Nome utente Last.fm" @input="(e: any) => (lfUser = e.detail.value)" />
              <input class="set-input set-input--gap" :value="lfPass" placeholder="Password" type="password" @input="(e: any) => (lfPass = e.detail.value)" />
              <view class="row set-bridge-row">
                <view class="pill pill--accent" @tap="lastfmLogin"><text class="pill-text">{{ lfBusy ? 'Accesso…' : 'Collega Last.fm' }}</text></view>
                <text v-if="lfError" class="set-status set-danger">{{ lfError }}</text>
              </view>
            </template>
          </view>
          <text class="set-label">Cos'è lo scrobbling</text>
          <view class="set-card set-card--pad">
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Ogni brano ascoltato per almeno metà (o 4 minuti) finisce sul tuo profilo Last.fm</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Statistiche a vita su tutte le app e i dispositivi, consigli e classifiche con gli amici</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Senza connessione gli scrobble restano in coda e partono appena torna la rete</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">La chiave API si crea una volta sola, gratis; puoi condividerla con i tuoi amici</text></view>
          </view>
        </template>

        <!-- «Che brano è?»: chiave facoltativa del servizio di riconoscimento -->
        <template v-if="has('lastfm') && platform === 'Android'">
          <text class="set-group">Che brano è?</text>
          <view class="set-card">
            <view class="row set-row">
              <view class="fill">
                <text class="set-row-title">Riconoscimento dei brani</text>
                <text class="set-row-sub">{{ audd.hasToken ? 'Chiave AudD salvata: niente limite giornaliero' : 'Senza chiave funziona per poche ricerche al giorno' }}</text>
              </view>
              <view v-if="audd.hasToken" class="pill set-btn" @tap="saveAudd('')"><text class="pill-text">Togli</text></view>
            </view>
            <template v-if="!audd.hasToken">
              <text class="set-field-label">Chiave API AudD (da dashboard.audd.io)</text>
              <input class="set-input" :value="auddDraft" placeholder="api_token" type="password" @input="(e: any) => (auddDraft = e.detail.value)" @confirm="saveAudd(auddDraft)" />
              <view class="row set-bridge-row">
                <view class="pill pill--accent" @tap="saveAudd(auddDraft)"><text class="pill-text">Salva la chiave</text></view>
              </view>
            </template>
          </view>
        </template>

        <!-- ================================================= aiuto -->
        <template v-if="has('help')">
          <view class="set-guide" :style="guideStyle" @tap="replayGuide">
            <view class="fill">
              <text class="set-guide-t">Rivedi la guida</text>
              <text class="set-guide-s">Il tour iniziale con tutte le funzioni di Deep</text>
            </view>
            <view class="set-guide-go" :style="{ backgroundColor: prefs.accent.colors[0] }"><Icon name="play" :size="16" :color="prefs.onAccent" /></view>
          </view>
          <view class="set-card set-card--gap">
            <view class="row set-row" @tap="openSurvey">
              <view class="fill">
                <text class="set-row-title">Dicci la tua</text>
                <text class="set-row-sub">Cosa ti piace, cosa non va e cosa vorresti trovare in Deep: un minuto, risposte anonime</text>
              </view>
              <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
            </view>
          </view>
          <view v-if="canOpenLinkSettings" class="set-card set-card--gap">
            <view class="row set-row" @tap="openLinkSettings">
              <view class="fill">
                <text class="set-row-title">Apri i link con Deep</text>
                <text class="set-row-sub">Attiva «Apri link supportati»: i link di YouTube Music condivisi con te si apriranno qui.</text>
              </view>
              <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
            </view>
          </view>
          <text class="set-label">Domande frequenti</text>
          <view class="set-card">
            <view v-for="(f, i) in FAQ" :key="f.q" class="set-faq" :class="{ 'hairline-top': i > 0 }" @tap="toggleFaq(i)">
              <view class="row">
                <text class="set-row-title fill">{{ f.q }}</text>
                <Icon :name="openFaq === i ? 'chevronUp' : 'chevronDown'" :size="16" :color="ink.secondary" />
              </view>
              <text v-if="openFaq === i" class="set-faq-a">{{ f.a }}</text>
            </view>
          </view>
        </template>

        <!-- ================================================== dati -->
        <template v-if="has('data')">
          <text class="set-group">Privacy e dati</text>
          <text class="set-label set-label--first">Cosa salva Deep</text>
          <view class="set-card set-card--pad">
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Cronologia degli ascolti ({{ nPlays(playCount) }}), libreria, playlist e preferenze</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Tutto resta nella memoria privata dell'app su questo telefono</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Nessun server di Deep: le richieste vanno direttamente a YouTube Music e agli altri servizi</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Con l'account Google, il permesso di accesso resta solo sul telefono</text></view>
          </view>
          <template v-if="filesOk">
            <text class="set-label">Copia di sicurezza</text>
            <view class="set-card">
              <view class="row set-row" @tap="doBackup">
                <view class="fill">
                  <text class="set-row-title">{{ backupBusy ? 'Preparo la copia…' : 'Salva una copia' }}</text>
                  <text class="set-row-sub">Libreria, playlist, cronologia e preferenze in un file. Senza accessi né password.</text>
                </view>
                <Icon name="download" :size="20" :color="ink.secondary" />
              </view>
              <view class="row set-row hairline-top" @tap="openBackup">
                <view class="fill">
                  <text class="set-row-title">Ripristina da un file</text>
                  <text class="set-row-sub">Si aggiunge a quello che hai già</text>
                </view>
                <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
              </view>
            </view>
          </template>
          <text class="set-label">Statistiche d'uso anonime</text>
          <view class="set-card">
            <view class="row set-row" @tap="prefs.state.shareUsage = !prefs.state.shareUsage">
              <view class="fill">
                <text class="set-row-title">Aiuta a migliorare Deep</text>
                <text class="set-row-sub">Statistiche anonime e cifrate, solo per chi ha creato Deep</text>
              </view>
              <M3Switch :on="prefs.state.shareUsage" />
            </view>
            <view class="row set-more" @tap="usageMore = !usageMore">
              <text class="set-more-t" :style="{ color: prefs.accent.colors[0] }">{{ usageMore ? 'Meno dettagli' : 'Scopri di più' }}</text>
              <Icon :name="usageMore ? 'chevronUp' : 'chevronDown'" :size="16" :color="prefs.accent.colors[0]" />
            </view>
            <template v-if="usageMore">
              <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Una volta al giorno: quali funzioni e pagine hai usato e quante volte</text></view>
              <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Piattaforma, versione e quali impostazioni hai cambiato (solo sì o no)</text></view>
              <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Mai brani, ricerche, nomi, account o posizione</text></view>
              <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Cifrato sul telefono: lo legge solo chi ha creato l'app</text></view>
            </template>
          </view>
          <view class="set-card set-card--gap">
            <view class="row set-row" @tap="clearHistory">
              <view class="fill">
                <text class="set-row-title set-danger">{{ confirmClear ? 'Tocca di nuovo per confermare' : 'Cancella cronologia ascolti' }}</text>
                <text class="set-row-sub">Azzera statistiche, riepilogo e playlist automatiche</text>
              </view>
              <Icon name="trash" :size="20" :color="prefs.scheme.error" />
            </view>
            <view class="row set-row hairline-top" @tap="resetPrefs">
              <view class="fill">
                <text class="set-row-title set-danger">{{ confirmReset ? 'Tocca di nuovo per confermare' : 'Ripristina le preferenze' }}</text>
                <text class="set-row-sub">Colori, Home, audio e lingua tornano come all'inizio</text>
              </view>
            </view>
          </view>
        </template>

        <!-- ========================================== informazioni -->
        <template v-if="has('about')">
          <text class="set-group">Informazioni</text>
          <view class="set-about">
            <DeepLogo :size="96" />
            <text class="set-about-name">DEEP Music</text>
            <text class="set-about-ver" @tap="tapVersion">Versione {{ version }} · {{ platform }}</text>
          </view>
          <template v-if="isCreator">
            <text class="set-label">Creatore</text>
            <view class="set-card">
              <view class="row set-row" @tap="router.push('/settings/usage')">
                <view class="fill">
                  <text class="set-row-title">Statistiche dell'app</text>
                  <text class="set-row-sub">Chi usa Deep, cosa usa e cosa no, risposte al sondaggio</text>
                </view>
                <Icon name="stats" :size="20" :color="prefs.accent.colors[0]" />
              </view>
              <view class="row set-row hairline-top" @tap="removeCreator">
                <text class="set-row-title fill set-danger">{{ confirmCreatorOff ? 'Tocca di nuovo per rimuovere' : 'Rimuovi la chiave da questo dispositivo' }}</text>
              </view>
            </view>
          </template>
          <template v-else-if="creatorForm">
            <text class="set-label">Chiave del creatore</text>
            <view class="set-card set-card--pad">
              <text class="set-field-label">Incolla la chiave privata delle statistiche (43 caratteri). Resta cifrata su questo dispositivo.</text>
              <input class="set-input" :value="creatorDraft" placeholder="Chiave" type="password" @input="(e: any) => (creatorDraft = e.detail.value)" @confirm="saveCreator" />
              <view class="row set-bridge-row">
                <view class="pill pill--accent" @tap="saveCreator"><text class="pill-text">{{ creatorBusy ? 'Verifico…' : 'Sblocca' }}</text></view>
                <text v-if="creatorError" class="set-status set-danger">{{ creatorError }}</text>
              </view>
            </view>
          </template>
          <view class="set-card set-card--gap">
            <view class="row set-row" @tap="shareDiag">
              <view class="fill">
                <text class="set-row-title">Diagnostica pagine</text>
                <text class="set-row-sub">{{ diagLines.length }} righe{{ diagErrors ? ` · ${diagErrors} errori` : '' }} · se una pagina resta vuota, condividi il registro</text>
              </view>
              <Icon name="share" :size="18" :color="ink.tertiary" />
            </view>
          </view>
          <view v-if="news.latest" class="set-card set-card--gap">
            <view class="row set-row" @tap="news.show()">
              <view class="fill">
                <text class="set-row-title">Novità</text>
                <text class="set-row-sub">Le funzioni arrivate con la {{ news.latest.version }}</text>
              </view>
              <Icon name="sparkle" :size="18" :color="ink.tertiary" />
            </view>
          </view>
          <view v-if="updates.status?.enabled" class="set-card set-card--gap">
            <view class="row set-row" @tap="updates.status?.available ? (updates.open = true) : checkUpdates()">
              <view class="fill">
                <text class="set-row-title">{{ updates.status?.available ? `Aggiorna alla ${updates.status.version}` : 'Cerca aggiornamenti' }}</text>
                <text class="set-row-sub">{{ updates.phase === 'checking' ? 'Controllo in corso…' : 'Le novità si installano dall\'app: niente APK da scaricare a mano' }}</text>
              </view>
              <Icon name="download" :size="18" :color="updates.status?.available ? prefs.accent.colors[0] : ink.tertiary" />
            </view>
            <view class="row set-row hairline-top" @tap="prefs.state.autoUpdate = !prefs.state.autoUpdate">
              <view class="fill">
                <text class="set-row-title">Aggiornamenti automatici</text>
                <text class="set-row-sub">Scarica e installa le nuove versioni da sola, anche quando cambia l'app intera, senza interrompere la musica</text>
              </view>
              <M3Switch :on="prefs.state.autoUpdate" />
            </view>
          </view>
          <text class="set-label">Servizi usati</text>
          <view class="set-card">
            <view v-for="(s, i) in SERVICES" :key="s.name" class="row set-row" :class="{ 'hairline-top': i > 0 }">
              <view class="fill">
                <text class="set-row-title">{{ s.name }}</text>
                <text class="set-row-sub">{{ s.what }}</text>
              </view>
            </view>
          </view>
          <text class="set-label">Motore</text>
          <view class="set-card set-card--pad">
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Interfaccia: Vue Lynx</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Motore YouTube Music integrato nell'app (nessun server esterno)</text></view>
            <view class="row set-bl"><view class="set-dot" /><text class="set-bullet">Audio: Media3 / ExoPlayer, Android Auto, Chromecast</text></view>
          </view>

          <template v-if="!standalone">
            <text class="set-label">Server bridge (sviluppo)</text>
            <view class="set-card set-card--pad">
              <text class="set-field-label">Indirizzo del bridge YouTube Music</text>
              <input class="set-input" :value="bridgeDraft" placeholder="http://192.168.1.10:8787" @input="(e: any) => (bridgeDraft = e.detail.value)" @confirm="testBridge" />
              <view class="row set-bridge-row">
                <view class="pill pill--accent" @tap="testBridge"><text class="pill-text">Salva e verifica</text></view>
                <text v-if="testing === 'busy'" class="set-status">Verifico…</text>
                <text v-else-if="testing === 'ok'" class="set-status set-ok">● Connesso</text>
                <text v-else-if="testing === 'fail'" class="set-status set-danger">● Non raggiungibile</text>
              </view>
            </view>
          </template>
        </template>

        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
/* area di tocco di 48dp per la X di «Non propormi» (l'icona resta da 20) */
.set-hid-x {
  width: 48px;
  height: 48px;
  margin-right: -12px;
  align-items: center;
  justify-content: center;
}
.set-hid-icon {
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
}
.set-hid-text {
  margin-left: 12px;
}
.al-time {
  align-items: center;
  justify-content: center;
  padding: 16px 0 8px 0;
}
.al-big {
  min-width: 64px;
  text-align: center;
  font-family: 'Deep Display';
  font-size: var(--fs-display);
  color: var(--md-on-surface);
}
.al-colon {
  min-width: 16px;
}
.al-step {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.al-step-t {
  font-size: var(--fs-title-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.al-days {
  justify-content: space-between;
  padding: 8px 0;
}
.al-day {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.al-src-label {
  margin-top: 12px;
}
.al-src {
  flex-wrap: wrap;
}
.set-more {
  align-items: center;
  min-height: 40px;
}
.set-more-t {
  margin-right: 4px;
  font-size: var(--fs-label-l);
  font-weight: 600;
}
</style>
