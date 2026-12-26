<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { api, type ImportResult } from '../api/client'
import { safeAreaBottom } from '../config'
import { canPickFiles } from '../services/files'
import { openExternal } from '../services/native'
import { useImportAllStore } from '../stores/importall'
import { useLibraryStore } from '../stores/library'
import { useStatsStore } from '../stores/stats'
import { playContext, usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { artistNames } from '../utils/format'
import { ink } from '../utils/tokens'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import type { IconName } from './icons'
import M3Shape from './M3Shape.vue'
import type { ShapeName } from '../utils/shapes'
import { blockSheetDrag } from '../composables/sheetDrag'
import { errorText } from '../utils/errors'
import { iconLabel } from '../utils/a11y'

/**
 * Importa tutta la libreria in un colpo (il file con i tuoi dati di Spotify, o
 * CSV di altri servizi), una playlist da Spotify (link pubblico, anche da «Condividi → Deep»)
 * oppure da un elenco di testo. Il motore cerca ogni brano su YouTube Music;
 * qui si vede l'anteprima e si salva come playlist della Libreria.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const library = useLibraryStore()
const player = usePlayerStore()
const all = useImportAllStore()
const router = useRouter()
const bottom = safeAreaBottom()

type Mode = 'all' | 'spotify' | 'text'
const pickable = canPickFiles()
const mode = ref<Mode>(pickable ? 'all' : 'spotify')

/* ------------------------------------------------------ tutta la libreria */
const stats = useStatsStore()
const working = ref(false)
const allError = ref('')
/** pagina ufficiale da cui si chiede il file con i propri dati */
const SPOTIFY_DATA = 'https://www.spotify.com/account/privacy/'
const num = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const openedLines = computed(() => {
  const o = all.opened
  if (!o) return ''
  const parts = o.kind === 'library'
    ? [o.playlists && `${num(o.playlists, 'playlist', 'playlist')} (${num(o.tracks, 'brano', 'brani')})`, o.liked && num(o.liked, 'brano preferito', 'brani preferiti'), o.saved && `${o.saved} tra album e artisti`]
    : [o.playlists && num(o.playlists, 'playlist', 'playlist'), o.liked && num(o.liked, 'brano preferito', 'brani preferiti'), o.plays && num(o.plays, 'ascolto', 'ascolti')]
  return parts.filter(Boolean).join(' · ')
})
/* guida: si apre da sola la prima volta che si sceglie «Tutto» */
const GUIDE: Array<{ icon: IconName; shape: ShapeName; title: string; text: string }> = [
  { icon: 'spotify', shape: 'cookie9', title: 'Chiedi i tuoi dati a Spotify', text: 'Apri la pagina, accedi e scegli solo «Dati dell\'account»: è la richiesta più veloce. Se ti arriva una mail di conferma, aprila e conferma.' },
  { icon: 'clock', shape: 'clover', title: 'Aspetta la mail', text: 'Spotify prepara un file con tutta la tua libreria. Può volerci qualche giorno: quando è pronto ti scrive, e lo scarichi dal link nella mail.' },
  { icon: 'library', shape: 'flower', title: 'Aprilo in Deep', text: 'Torna qui, da Libreria → «Porta qui la tua musica», e scegli il file ZIP senza estrarlo. Al resto pensa Deep.' },
]
const step3 = computed(() => (all.guide === null ? null : GUIDE[all.guide]))
function endGuide() {
  all.guideSeen()
  all.guide = null
}
function guideNext() {
  const g = all.guide ?? 0
  if (g >= GUIDE.length - 1) endGuide()
  else all.guide = g + 1
}
function guideBack() {
  if (all.guide) all.guide--
  else endGuide()
}
const allPct = computed(() => `${Math.max(2, Math.round(all.progress * 100))}%`)
async function guard(fn: () => Promise<unknown>) {
  if (working.value) return
  working.value = true
  allError.value = ''
  try {
    await fn()
  } catch (e) {
    allError.value = errorText(e)
  } finally {
    working.value = false
  }
}
const pickFile = () => guard(() => all.pick())
const startAll = () => guard(() => all.start())
const restore = () =>
  guard(async () => {
    await api.backup.restore()
    all.opened = null
    // il motore ha unito la copia: l'app rilegge tutto
    await Promise.all([library.load(), stats.load(), prefs.load()])
    ui.closeImport()
    ui.showToast('Copia ripristinata', { icon: 'check' })
  })
function closeReport() {
  all.report = null
  ui.closeImport()
  router.push('/library')
}
const link = ref('')
const listText = ref('')
const busy = ref(false)
const error = ref('')
const result = ref<ImportResult | null>(null)
/** messaggi che scorrono mentre il motore lavora (le playlist lunghe richiedono un po') */
const STEPS = ['Leggo la playlist…', 'Cerco i brani su YouTube Music…', 'Confronto titoli e durate…', 'Quasi fatto…']
const step = ref(0)
let stepTimer: ReturnType<typeof setInterval> | null = null

watch(
  () => ui.importOpen,
  (open) => {
    if (!open) return
    result.value = null
    error.value = ''
    allError.value = ''
    if (pickable) {
      mode.value = 'all'
      all.newsSeen()
      if (!prefs.state.tips.includes('import-guide') && !all.opened && !all.running && !all.report && !ui.importLink) all.guide ??= 0
    }
    if (ui.importLink) {
      mode.value = 'spotify'
      link.value = ui.importLink
      run()
    }
  },
)

const canRun = computed(() => !busy.value && (mode.value === 'spotify' ? /spotify/i.test(link.value) : listText.value.trim().length > 2))

async function run() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  result.value = null
  step.value = 0
  stepTimer = setInterval(() => (step.value = Math.min(STEPS.length - 1, step.value + 1)), 3500)
  try {
    result.value = mode.value === 'spotify' ? await api.import.spotify(link.value.trim()) : await api.import.text(listText.value)
    if (!result.value.tracks.length) error.value = 'Nessun brano trovato su YouTube Music'
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
    if (stepTimer) clearInterval(stepTimer)
  }
}

/** quota di brani trovati, per la barra */
const foundPct = computed(() => (result.value ? `${Math.round((result.value.tracks.length * 100) / Math.max(1, result.value.total))}%` : '0%'))

/* colori del blocco anteprima (come computed: vue-tsc non risolve bene gli store dentro lo slot) */
const accentColor = computed(() => prefs.accent.colors[0])
const onAccentColor = computed(() => prefs.onAccent)
const iconColor = computed(() => ink.primary)

function reset() {
  result.value = null
}

function save() {
  const r = result.value
  if (!r?.tracks.length) return
  const pl = library.createPlaylist(r.title)
  pl.tracks = r.tracks
  pl.description = r.source === 'spotify' ? `Importata da Spotify · ${r.tracks.length} di ${r.total} brani` : `Importata da un elenco · ${r.tracks.length} brani`
  ui.closeImport()
  router.push(`/local/${pl.id}`)
}

function play() {
  const r = result.value
  if (!r?.tracks.length) return
  player.playQueue(r.tracks, 0, { context: playContext('playlist', r.title), shuffle: false })
  ui.closeImport()
}
</script>

<template>
  <BottomSheet :open="ui.importOpen" :z="86" panel-class="imp-sheet" :panel-style="{ paddingBottom: `${bottom + 16}px` }" @close="ui.closeImport()">
        <view class="row imp-head">
          <view class="imp-logo"><Icon name="addList" :size="20" :color="prefs.onAccent" /></view>
          <view class="fill">
            <text class="imp-title">Importa la tua musica</text>
            <text class="imp-sub">Tutta insieme, o una playlist alla volta</text>
          </view>
        </view>

        <!-- scelta della sorgente -->
        <view v-if="!result" class="row imp-tabs">
          <view v-if="pickable" class="imp-tab" :style="mode === 'all' ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="mode = 'all'">
            <text class="imp-tab-t" :style="mode === 'all' ? { color: prefs.onAccent } : undefined">Tutto</text>
          </view>
          <view class="imp-tab" :style="mode === 'spotify' ? { backgroundColor: '#1ed760' } : undefined" @tap="mode = 'spotify'">
            <view class="row imp-tab-in">
              <Icon name="spotify" :size="16" :color="mode === 'spotify' ? '#08130b' : '#1ed760'" />
              <text class="imp-tab-t imp-tab-tl" :style="mode === 'spotify' ? { color: '#08130b' } : undefined">Link</text>
            </view>
          </view>
          <view class="imp-tab" :style="mode === 'text' ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="mode = 'text'">
            <text class="imp-tab-t" :style="mode === 'text' ? { color: prefs.onAccent } : undefined">Elenco</text>
          </view>
        </view>

        <!-- tutta la libreria -->
        <view v-if="!result && mode === 'all'" class="imp-form">
          <template v-if="all.running">
            <text class="imp-res-t">Cerco i tuoi brani</text>
            <text class="imp-res-s">{{ all.status.done ?? 0 }} di {{ all.status.total ?? 0 }}{{ all.status.missing ? ` · ${all.status.missing} non trovati` : '' }}</text>
            <view class="imp-meter"><view class="imp-meter-fill" :style="{ width: allPct, backgroundColor: accentColor }" /></view>
            <text class="imp-help">{{ all.status.waiting ? 'YouTube Music chiede di rallentare: aspetto un po\' e riprendo da solo. Non si perde niente.' : 'Ci vuole un po\': mandala in background e continua ad ascoltare, ti avviso quando è pronta.' }}</text>
            <view class="imp-go" :style="{ backgroundColor: accentColor }" @tap="all.toBackground()"><text class="imp-go-t" :style="{ color: onAccentColor }">Continua in background</text></view>
            <view class="imp-go imp-go--quiet" @tap="all.cancel()"><text class="imp-go-t imp-go-t--quiet">Annulla l'importazione</text></view>
          </template>
          <template v-else-if="all.report">
            <text class="imp-res-t">La tua libreria è qui</text>
            <text class="imp-res-s">{{ all.report.playlists }} playlist · {{ all.report.tracks }} brani{{ all.report.saved ? ` · ${all.report.saved} tra album e artisti` : '' }}</text>
            <scroll-view v-if="all.report.missing.length" class="imp-lost" scroll-orientation="vertical" @touchstart="blockSheetDrag">
              <text class="imp-missing-k">Non trovati su YouTube Music ({{ all.report.missing.length }})</text>
              <text v-for="m in all.report.missing.slice(0, 200)" :key="m" class="imp-missing-t" text-maxline="1">{{ m }}</text>
            </scroll-view>
            <view class="imp-go" :style="{ backgroundColor: accentColor }" @tap="closeReport"><text class="imp-go-t" :style="{ color: onAccentColor }">Vai alla Libreria</text></view>
          </template>
          <template v-else-if="all.opened">
            <text class="imp-res-t">{{ all.opened.kind === 'backup' ? 'Copia di Deep' : 'Ecco cosa ho trovato' }}</text>
            <text class="imp-res-s">{{ openedLines }}</text>
            <text class="imp-help">{{ all.opened.kind === 'backup' ? 'Si aggiunge a quello che hai già: non si perde niente.' : 'Cerco ogni brano su YouTube Music. Vado piano per non farmi bloccare: mille brani richiedono circa sei minuti, intanto usi l\'app.' }}</text>
            <text v-if="allError" class="imp-error">{{ allError }}</text>
            <view class="imp-go" :class="{ 'imp-go--off': working }" :style="{ backgroundColor: accentColor }" @tap="all.opened.kind === 'backup' ? restore() : startAll()">
              <text class="imp-go-t" :style="{ color: onAccentColor }">{{ all.opened.kind === 'backup' ? 'Ripristina' : 'Importa tutto' }}</text>
            </view>
            <view class="imp-go imp-go--quiet" @tap="all.opened = null"><text class="imp-go-t imp-go-t--quiet">Scegli un altro file</text></view>
          </template>
          <!-- come si fa: un passo alla volta -->
          <template v-else-if="step3">
            <view class="row imp-dots">
              <view v-for="(g, k) in GUIDE" :key="g.title" class="imp-dot" :style="{ width: k === all.guide ? '28px' : '8px', backgroundColor: k <= (all.guide ?? 0) ? accentColor : prefs.scheme.outlineVariant }" />
            </view>
            <view :key="all.guide ?? 0" class="imp-guide">
              <view class="imp-g-art">
                <M3Shape :name="step3.shape" :size="96" :color="prefs.scheme.secondaryContainer" :spin="ui.reduceMotion ? 0 : 36" />
                <view class="imp-g-icon"><Icon :name="step3.icon" :size="38" :color="prefs.scheme.onSecondaryContainer" /></view>
              </view>
              <text class="imp-g-title">{{ step3.title }}</text>
              <text class="imp-g-text">{{ step3.text }}</text>
              <view v-if="all.guide === 0" class="imp-link imp-link--mid" :style="{ backgroundColor: '#1ed760' }" @tap="openExternal(SPOTIFY_DATA)">
                <Icon name="spotify" :size="16" color="#08130b" />
                <text class="imp-tab-t imp-tab-tl" :style="{ color: '#08130b' }">Apri Spotify</text>
              </view>
            </view>
            <view class="row imp-actions">
              <view class="imp-go imp-go--half imp-go--tonal" @tap="guideBack"><text class="imp-go-t imp-go-t--quiet">{{ all.guide === 0 ? 'Chiudi' : 'Indietro' }}</text></view>
              <view class="imp-g-gap" />
              <view class="imp-go imp-go--half" :style="{ backgroundColor: accentColor }" @tap="guideNext"><text class="imp-go-t" :style="{ color: onAccentColor }">{{ all.guide === GUIDE.length - 1 ? 'Ho capito' : 'Avanti' }}</text></view>
            </view>
          </template>
          <template v-else>
            <text class="imp-res-t">Tutta la tua libreria, da un file</text>
            <text class="imp-g-lead">Scegli lo ZIP dei «Dati dell'account» che ti ha mandato Spotify, così com'è (non quello della cronologia). Vanno bene anche i CSV di altri servizi e le copie di Deep.</text>
            <text v-if="allError" class="imp-error">{{ allError }}</text>
            <view class="imp-go" :class="{ 'imp-go--off': working }" :style="{ backgroundColor: accentColor }" @tap="pickFile">
              <text class="imp-go-t" :style="{ color: onAccentColor }">{{ working ? 'Leggo il file…' : 'Scegli il file' }}</text>
            </view>
            <view class="imp-go imp-go--quiet" @tap="all.guide = 0"><text class="imp-go-t imp-go-t--quiet">Non hai il file? Ecco come si fa</text></view>
          </template>
        </view>

        <view v-if="!result && mode !== 'all'" class="imp-form">
          <template v-if="mode === 'spotify'">
            <input
              class="imp-input"
              :value="link"
              placeholder="https://open.spotify.com/playlist/…"
              confirm-type="go"
              @input="(e: any) => (link = e.detail.value)"
              @confirm="canRun && run()"
            />
            <text v-if="!pickable" class="imp-help">Per importare tutta la libreria in un colpo serve l'ultima versione dell'app.</text>
            <text class="imp-help">Playlist, album o brano pubblico. Dall'app Spotify: tocca Condividi e poi «Copia link», oppure scegli Deep Music.</text>
          </template>
          <template v-else>
            <textarea
              @touchstart="blockSheetDrag"
              class="imp-input imp-area"
              :value="listText"
              placeholder="Un brano per riga, es.&#10;Måneskin - Beggin&#10;The Weeknd - Blinding Lights"
              :maxlength="20000"
              @input="(e: any) => (listText = e.detail.value)"
            />
            <text class="imp-help">Funziona con elenchi copiati da Apple Music, Tidal, siti, appunti: «Artista - Titolo» o «Titolo by Artista».</text>
          </template>

          <view v-if="busy" class="row imp-busy">
            <view class="imp-spinner" :style="{ borderTopColor: prefs.accent.colors[0] }" />
            <text class="imp-busy-t">{{ STEPS[step] }}</text>
          </view>
          <text v-else-if="error" class="imp-error">{{ error }}</text>

          <view class="imp-go" :class="{ 'imp-go--off': !canRun }" :style="{ backgroundColor: prefs.accent.colors[0] }" @tap="canRun && run()">
            <text class="imp-go-t" :style="{ color: prefs.onAccent }">{{ busy ? 'Importazione…' : 'Importa' }}</text>
          </view>
        </view>

        <!-- anteprima -->
        <view v-if="result" class="imp-result anim-rise">
          <view class="row imp-res-head">
            <Artwork :src="result.artwork ?? result.tracks[0]?.artwork" :size="84" :seed="result.title" :radius="14" shadow />
            <view class="fill imp-res-text">
              <text class="imp-res-k">{{ result.source === 'spotify' ? 'Da Spotify' : 'Da elenco' }}</text>
              <text class="imp-res-t" text-maxline="2">{{ result.title }}</text>
              <text class="imp-res-s">{{ result.tracks.length }} di {{ result.total }} brani trovati</text>
            </view>
          </view>
          <view class="imp-meter">
            <view class="imp-meter-fill" :style="{ width: foundPct, backgroundColor: accentColor }" />
          </view>
          <scroll-view class="imp-list" scroll-orientation="vertical" @touchstart="blockSheetDrag">
            <view v-for="(t, k) in result.tracks.slice(0, 60)" :key="t.id" class="row imp-row">
              <text class="imp-row-n">{{ k + 1 }}</text>
              <Artwork :src="t.artwork" :size="40" :seed="t.id" :radius="6" />
              <view class="fill imp-row-text">
                <text class="imp-row-t" text-maxline="1">{{ t.title }}</text>
                <text class="imp-row-s" text-maxline="1">{{ artistNames(t.artists, '') }}</text>
              </view>
            </view>
            <view v-if="result.missing.length" class="imp-missing">
              <text class="imp-missing-k">Non trovati ({{ result.missing.length }})</text>
              <text v-for="m in result.missing.slice(0, 20)" :key="m" class="imp-missing-t" text-maxline="1">{{ m }}</text>
            </view>
          </scroll-view>
          <view class="row imp-actions">
            <view class="imp-go imp-go--half" :style="{ backgroundColor: accentColor }" @tap="save">
              <Icon name="plus" :size="18" :color="onAccentColor" />
              <text class="imp-go-t imp-go-t--icon" :style="{ color: onAccentColor }">Salva in Libreria</text>
            </view>
            <view class="imp-round" @tap="play" :accessibility-element="true" :accessibility-label="iconLabel('play')"><Icon name="play" :size="20" :color="iconColor" /></view>
            <view class="imp-round" @tap="reset" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="20" :color="iconColor" /></view>
          </view>
        </view>
  </BottomSheet>
</template>

<style>
.imp-input::placeholder {
  color: var(--md-on-surface-variant);
}
@keyframes imp-spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
.imp-sheet {
  padding-left: 20px;
  padding-right: 20px;
  background-color: var(--md-surface-container-high);
}
.imp-logo {
  width: 44px;
  height: 44px;
  border-radius: var(--shape-m);
  margin-right: 14px;
  align-items: center;
  justify-content: center;
  background-color: var(--accent);
}
.imp-title {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  font-weight: normal;
  letter-spacing: 0.3px;
  color: var(--label);
}
.imp-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  color: var(--label-2);
}
.imp-tabs {
  margin-top: 18px;
  padding: 4px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-highest);
}
.imp-tab {
  flex: 1;
  height: 44px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.imp-tab-in {
  align-items: center;
}
.imp-tab-tl {
  margin-left: 7px;
}
.imp-tab-t {
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--label-2);
}
.imp-form {
  margin-top: 14px;
}
.imp-input {
  height: 52px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  color: var(--label);
  background-color: var(--md-surface-container-highest);
}
.imp-area {
  height: 150px;
  padding: 14px 16px;
}
.imp-dots {
  align-items: center;
  justify-content: center;
  height: 8px;
  margin: 6px 0 14px 0;
}
.imp-dot {
  height: 8px;
  border-radius: 4px;
  margin: 0 3px;
  transition: width 0.3s cubic-bezier(0.2, 0, 0, 1), background-color 0.2s cubic-bezier(0.2, 0, 0, 1);
}
/* stessa altezza a ogni passo: il foglio non salta */
.imp-guide {
  height: 330px;
  align-items: center;
}
.imp-g-art {
  width: 96px;
  height: 96px;
}
.imp-g-icon {
  position: absolute;
  left: 29px;
  top: 29px;
}
.imp-g-title {
  margin-top: 16px;
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  text-align: center;
  color: var(--label);
}
.imp-g-text {
  margin-top: 8px;
  padding: 0 8px;
  font-size: var(--fs-body-l);
  line-height: 23px;
  text-align: center;
  color: var(--label-2);
}
.imp-g-lead {
  margin-top: 6px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--label-2);
}
.imp-g-gap {
  width: 10px;
}
.imp-go--tonal {
  background-color: var(--md-surface-container-highest);
}
.imp-link {
  display: flex;
  flex-direction: row;
  align-items: center;
  align-self: flex-start;
  height: 40px;
  margin-top: 10px;
  padding: 0 18px;
  border-radius: 20px;
}
.imp-link--mid {
  align-self: center;
}
.imp-lost {
  margin-top: 14px;
  height: 180px;
}
.imp-go--quiet {
  margin-top: 8px;
}
.imp-go-t--quiet {
  color: var(--label);
}
.imp-help {
  margin-top: 10px;
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--label-2);
}
.imp-busy {
  margin-top: 16px;
}
.imp-spinner {
  width: 18px;
  height: 18px;
  border-radius: 9px;
  border-width: 2.5px;
  border-style: solid;
  border-color: var(--label-4);
  animation: imp-spin 0.8s linear infinite;
}
.imp-busy-t {
  margin-left: 10px;
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--label-2);
}
.imp-error {
  margin-top: 14px;
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--danger);
}
.imp-go {
  margin-top: 18px;
  height: 56px;
  border-radius: 28px;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
}
.imp-go--off {
  opacity: 0.4;
}
.imp-go--half {
  flex: 1;
  margin-top: 0;
}
.imp-go-t {
  font-size: var(--fs-body-l);
  font-weight: 800;
}
.imp-go-t--icon {
  margin-left: 8px;
}
.imp-result {
  margin-top: 18px;
}
.imp-res-text {
  margin-left: 16px;
  min-width: 0;
}
.imp-res-k {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 1.4px;
  color: var(--label-3);
}
.imp-res-t {
  margin-top: 2px;
  font-size: var(--fs-title-l);
  font-weight: 800;
  color: var(--label);
}
.imp-res-s {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  color: var(--label-2);
}
.imp-meter {
  margin-top: 14px;
  height: 6px;
  border-radius: 3px;
  overflow: hidden;
  background-color: var(--label-4);
}
.imp-meter-fill {
  height: 6px;
  border-radius: 3px;
}
.imp-list {
  margin-top: 12px;
  height: 300px;
}
.imp-row {
  height: 52px;
}
.imp-row-n {
  width: 28px;
  font-size: var(--fs-body-s);
  font-weight: 700;
  color: var(--label-3);
}
.imp-row-text {
  margin-left: 12px;
  min-width: 0;
}
.imp-row-t {
  font-size: var(--fs-body-l);
  font-weight: 700;
  color: var(--label);
}
.imp-row-s {
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.imp-missing {
  margin-top: 12px;
  margin-bottom: 8px;
}
.imp-missing-k {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 1.2px;
  color: var(--label-3);
  margin-bottom: 4px;
}
.imp-missing-t {
  font-size: var(--fs-body-s);
  line-height: 20px;
  color: var(--label-3);
}
.imp-actions {
  margin-top: 14px;
}
.imp-round {
  width: 52px;
  height: 56px;
  border-radius: 28px;
  margin-left: 10px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
</style>
