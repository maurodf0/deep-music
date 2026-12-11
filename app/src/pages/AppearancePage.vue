<script setup lang="ts">
import M3Switch from '../components/m3/M3Switch.vue'
import { inChristmasSeason } from '../services/christmas'
import { computed } from 'vue-lynx'
import { ink } from '../utils/tokens'
import { useRouter } from 'vue-router'

import type { Palette } from '../../../shared/music'
import PageHeader from '../components/PageHeader.vue'
import Icon from '../components/Icon.vue'
import ButtonGroup from '../components/m3/ButtonGroup.vue'
import Slider from '../components/Slider.vue'
import { safeAreaTop, screenWidth, isDesktop } from '../config'
import { usePlayerStore } from '../stores/player'
import { ACCENTS, usePrefsStore, type AccentKey } from '../stores/prefs'
import { accentPair, hslToHex, mix, tileGradient } from '../utils/color'
import { imageFade, surfaceFrom } from '../utils/surface'

defineOptions({ name: 'AppearancePage' })

const prefs = usePrefsStore()
const router = useRouter()
const player = usePlayerStore()
const top = safeAreaTop()
const previewW = screenWidth() - 40

const accentKeys = Object.keys(ACCENTS) as AccentKey[]

/* ---------------------------------------------------- colore personalizzato */
const HUE_TRACK = `linear-gradient(90deg, ${[0, 45, 90, 135, 180, 225, 270, 315, 360].map((h) => hslToHex(h, 0.9, 0.56)).join(', ')})`
const satTrack = computed(
  () => `linear-gradient(90deg, ${hslToHex(prefs.state.customHue, 0.15, 0.5)}, ${hslToHex(prefs.state.customHue, 1, 0.56)})`,
)
const customColors = computed(() => accentPair(prefs.state.customHue, prefs.state.customSat))

function setHue(r: number | null) {
  if (r != null) {
    prefs.state.customHue = Math.round(r * 360)
    prefs.state.accentMode = 'custom'
  }
}
function setSat(r: number | null) {
  if (r != null) {
    prefs.state.customSat = Math.round((0.35 + r * 0.65) * 100) / 100
    prefs.state.accentMode = 'custom'
  }
}
const satValue = computed(() => (prefs.state.customSat - 0.35) / 0.65)

/* ------------------------------------------------------- anteprima dal vivo */
const DEMO: Palette = { primary: '#3b2a6b', secondary: '#c084fc', deep: '#120d1f', isLight: false, edge: '#5a3d8a', edgeIsLight: false }
const previewPalette = computed(() => (player.current ? player.palette : DEMO))
const previewArt = computed(() => player.current?.artwork)
const previewSurface = computed(() => surfaceFrom(previewPalette.value, prefs.state.surfaceStyle, prefs.state.gradientIntensity, undefined, prefs.state.colorStyle))
const previewFade = computed(() => imageFade(previewSurface.value.bg, prefs.state.gradientIntensity))
const previewRadius = computed(() => prefs.artRadius(8))
const previewBand = computed(() => ({
  backgroundImage: `linear-gradient(180deg, ${previewSurface.value.bg} 0%, ${previewSurface.value.bg} 55%, ${previewSurface.value.deep} 100%)`,
}))

/** interruttori del player (la barra ondulata solo con i colori Material 3) */
const desktop = isDesktop()
/** barra di avanzamento: una sola scelta fra linea, linea ondulata (solo Material 3) e profilo del brano */
type ProgressStyle = 'line' | 'wavy' | 'waveform'
const PROGRESS_SUB: Record<ProgressStyle, string> = {
  line: 'Una linea dritta e sottile',
  wavy: 'La linea si muove a onda mentre suona',
  waveform: 'Barrette alte e basse come il volume del brano',
}
const progressOptions = computed(() =>
  [
    { key: 'line' as const, label: 'Linea' },
    prefs.state.colorStyle === 'material' && { key: 'wavy' as const, label: 'Ondulata' },
    { key: 'waveform' as const, label: 'Profilo' },
  ].filter((o): o is { key: ProgressStyle; label: string } => Boolean(o)),
)
const progressStyle = computed<ProgressStyle>({
  get: () =>
    prefs.state.waveformBar ? 'waveform' : prefs.state.wavyProgress && prefs.state.colorStyle === 'material' ? 'wavy' : 'line',
  set: (v) => {
    prefs.state.waveformBar = v === 'waveform'
    prefs.state.wavyProgress = v === 'wavy'
  },
})
/** colori animati: macchie della copertina dietro il player e alone sotto la copertina */
const animatedColors = computed<'on' | 'off'>({
  get: () => (prefs.state.meshBg ? 'on' : 'off'),
  set: (v) => {
    prefs.state.meshBg = v === 'on'
  },
})
/** comandi del player: una sola scelta fra normali, essenziali (solo icone) e raccolti in capsula */
type ControlsStyle = 'normal' | 'minimal' | 'drawer'
const CONTROLS_SUB: Record<ControlsStyle, string> = {
  normal: 'Pulsanti con le loro capsule e i loro cerchi',
  minimal: 'Solo icone, senza capsule né cerchi',
  drawer: 'Mentre suona, una capsula unisce i comandi',
}
const controlsStyle = computed<ControlsStyle>({
  get: () => (prefs.state.playerMinimal ? 'minimal' : prefs.state.controlsDrawer ? 'drawer' : 'normal'),
  set: (v) => {
    prefs.state.playerMinimal = v === 'minimal'
    prefs.state.controlsDrawer = v === 'drawer'
  },
})
const TRACK_SUB: Record<string, string> = {
  wave: 'Il colore nuovo si allarga dalla copertina',
  depth: 'Il brano nuovo emerge da dietro, i colori sfumano',
  slide: 'Il brano scorre di lato come una carta',
}
type ToggleKey = 'haptics' | 'smartByYear' | 'miniBreathe' | 'reduceMotion'
const toggles = computed(() =>
  (
    [
      { key: 'miniBreathe', title: 'Mini player che pulsa', sub: 'Un bordo colorato attorno al mini player si illumina a tempo di musica' },
      { key: 'smartByYear', title: 'Playlist per anno', sub: 'In Libreria una playlist «Il tuo 2026» per ogni anno' },
      { key: 'haptics', title: 'Vibrazione leggera', sub: 'Su play, pausa, Mi piace e cambio brano' },
      { key: 'reduceMotion', title: 'Riduci animazioni', sub: 'Niente voli, particelle e sfocature' },
    ] as Array<false | { key: ToggleKey; title: string; sub: string }>
  ).filter((t): t is { key: ToggleKey; title: string; sub: string } => !!t),
)

const accentSub = computed(() => {
  if (prefs.state.accentMode === 'artwork') return player.current ? 'Segue la copertina in riproduzione' : 'Segue la copertina quando suona un brano'
  if (prefs.state.accentMode === 'custom') return 'Scegli tonalità e vivacità'
  return ACCENTS[prefs.state.accent]?.name ?? ''
})

const fakeRows = [
  { title: 'Primo brano', w: '62%' },
  { title: 'Secondo brano', w: '48%' },
]
const xmasSeason = inChristmasSeason()
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader title="Aspetto" subtitle="Colori, superfici e stile del player" />

        <!-- anteprima -->
        <view class="ap2-preview" :style="{ backgroundColor: previewSurface.deep, ...previewBand }">
          <view class="ap2-prev-art" :style="tileGradient(previewPalette.primary, 150)">
            <image v-if="previewArt" :src="previewArt" mode="aspectFill" class="ap2-prev-img" :style="{ width: `${previewW}px`, height: '190px' }" />
            <view class="ap2-prev-fade" :style="previewFade" />
            <view class="ap2-prev-meta">
              <text class="ap2-prev-title" :style="{ color: previewSurface.text1 }">{{ player.current?.title ?? 'Anteprima album' }}</text>
              <text class="ap2-prev-sub" :style="{ color: previewSurface.text2 }">{{ player.current ? 'Il brano in riproduzione' : 'Avvia un brano per vederlo qui' }}</text>
            </view>
          </view>
          <view class="ap2-prev-actions">
            <view class="ap2-prev-round" :style="{ backgroundColor: previewSurface.chipBg }">
              <Icon name="shuffle" :size="13" :color="previewSurface.text1" />
            </view>
            <view class="ap2-prev-play" :style="{ backgroundColor: previewSurface.primaryBg }">
              <Icon name="play" :size="12" :color="previewSurface.primaryText" />
              <text class="ap2-prev-play-text" :style="{ color: previewSurface.primaryText }">Riproduci</text>
            </view>
            <view class="ap2-prev-round" :style="{ backgroundColor: previewSurface.chipBg }">
              <Icon name="plus" :size="13" :color="previewSurface.text1" />
            </view>
          </view>
          <view v-for="(r, i) in fakeRows" :key="r.title" class="ap2-prev-row">
            <view class="ap2-prev-thumb" :style="{ borderRadius: `${previewRadius / 2}px`, ...tileGradient(mix(previewPalette.primary, previewPalette.secondary, i * 0.5)) }" />
            <view class="fill">
              <text class="ap2-prev-row-title" :style="{ color: i === 0 ? prefs.accent.colors[0] : previewSurface.text1 }">{{ r.title }}</text>
              <view class="ap2-prev-bar" :style="{ width: r.w, backgroundColor: previewSurface.text3 }" />
            </view>
          </view>
          <view class="ap2-prev-tabs">
            <Icon name="home" :size="16" :color="prefs.accent.colors[0]" />
            <Icon name="search" :size="16" :color="previewSurface.text3" />
            <Icon name="library" :size="16" :color="previewSurface.text3" />
            <Icon name="stats" :size="16" :color="previewSurface.text3" />
          </view>
        </view>

        <!-- Natale: solo dall'8 dicembre al 6 gennaio -->
        <template v-if="xmasSeason">
          <text class="ap2-label">Feste</text>
          <view class="row ap2-item ap2-item--first ap2-item--last ap2-item--tap" @tap="prefs.state.christmas = !prefs.state.christmas">
            <view class="fill ap2-item-text">
              <text class="ap2-row-title">Modalità Natale</text>
              <text class="ap2-row-sub">Neve e luci in Home, saluti delle feste e playlist di Natale, fino al 6 gennaio</text>
            </view>
            <M3Switch :on="prefs.state.christmas !== false" />
          </view>
        </template>

        <!-- testo: per chi legge meglio con caratteri più grandi -->
        <text class="ap2-label">Testo</text>
        <view class="ap2-item ap2-item--first ap2-item--last">
          <text class="ap2-row-title">Dimensione testo</text>
          <text class="ap2-row-sub">{{ prefs.state.textSize === 'large' ? 'Testi e pulsanti più grandi in tutta l\'app' : 'Come pensata da Deep' }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.textSize"
              :options="[
                { key: 'normal', label: 'Normale' },
                { key: 'large', label: 'Grande' },
              ]"
            />
          </view>
        </view>

        <!-- colori: lista segmentata M3 Expressive (voci staccate di 2px) -->
        <text class="ap2-label">Colori</text>
        <view class="ap2-item ap2-item--first">
          <text class="ap2-row-title">Stile dei colori</text>
          <text class="ap2-row-sub">{{ prefs.state.colorStyle === 'material' ? 'Toni chiari e morbidi, come su Android' : 'Colore pieno su fondi quasi neri' }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.colorStyle"
              :options="[
                { key: 'material', label: 'Material 3' },
                { key: 'vivid', label: 'Accesi' },
              ]"
            />
          </view>
        </view>
        <view class="ap2-item ap2-item--last">
          <text class="ap2-row-title">Colore d'accento</text>
          <text class="ap2-row-sub">{{ accentSub }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.accentMode"
              :options="[
                { key: 'artwork', label: 'Copertina' },
                { key: 'preset', label: 'Tavolozza' },
                { key: 'custom', label: 'Tuo' },
              ]"
            />
          </view>

          <view v-if="prefs.state.accentMode === 'preset'" class="ap2-swatches">
            <view v-for="k in accentKeys" :key="k" class="ap2-swatch-cell" @tap="prefs.state.accent = k">
              <view
                class="ap2-swatch"
                :class="{ 'ap2-swatch--on': prefs.state.accent === k }"
                :style="{ backgroundColor: ACCENTS[k].colors[0] }"
              >
                <Icon v-if="prefs.state.accent === k" name="check" :size="20" :color="ink.onLight" />
              </view>
              <text class="ap2-swatch-name" :style="prefs.state.accent === k ? { color: prefs.scheme.primary } : undefined">{{ ACCENTS[k].name }}</text>
            </view>
          </view>

          <view v-else-if="prefs.state.accentMode === 'custom'" class="ap2-custom">
            <view class="row">
              <view class="ap2-dot" :style="{ backgroundColor: customColors[0] }" />
              <text class="ap2-row-sub ap2-custom-hex">{{ customColors[0].toUpperCase() }}</text>
            </view>
            <text class="ap2-slider-label">Tonalità</text>
            <Slider :value="prefs.state.customHue / 360" :height="12" :track-image="HUE_TRACK" thumb :thumb-color="customColors[0]" @scrub="setHue" @seek="setHue" />
            <text class="ap2-slider-label">Vivacità</text>
            <Slider :value="satValue" :height="12" :track-image="satTrack" thumb :thumb-color="customColors[0]" @scrub="setSat" @seek="setSat" />
          </view>
        </view>

        <!-- pagine -->
        <text class="ap2-label">Album, artisti e player</text>
        <view class="ap2-item ap2-item--first">
          <text class="ap2-row-title">Fondo delle pagine</text>
          <text class="ap2-row-sub">Il colore della copertina oppure un fondo quasi nero</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.surfaceStyle"
              :options="[
                { key: 'adaptive', label: 'Tinta' },
                { key: 'dark', label: 'Quasi nero' },
              ]"
            />
          </view>
        </view>
        <view class="ap2-item ap2-item--last">
          <text class="ap2-row-title">Intensità della tinta</text>
          <text class="ap2-row-sub">Quanto è acceso il colore sotto la copertina</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.gradientIntensity"
              :options="[
                { key: 'soft', label: 'Tenue' },
                { key: 'medium', label: 'Media' },
                { key: 'strong', label: 'Intensa' },
              ]"
            />
          </view>
        </view>

        <!-- player -->
        <text class="ap2-label">Player</text>
        <view class="ap2-item ap2-item--first">
          <text class="ap2-row-title">Posizione della copertina</text>
          <text class="ap2-row-sub">Dietro a tutto il player oppure in un riquadro al centro</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.playerStyle"
              :options="[
                { key: 'fullbleed', label: 'Tutto schermo' },
                { key: 'classic', label: 'Centrata' },
              ]"
            />
          </view>
        </view>
        <view class="ap2-item">
          <text class="ap2-row-title">Cambio brano</text>
          <text class="ap2-row-sub">{{ TRACK_SUB[prefs.state.trackChange] }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.trackChange"
              :options="[
                { key: 'wave', label: 'Onda' },
                { key: 'depth', label: 'Profondità' },
                { key: 'slide', label: 'Carta' },
              ]"
            />
          </view>
        </view>
        <view class="ap2-item">
          <text class="ap2-row-title">Barra di avanzamento</text>
          <text class="ap2-row-sub">{{ PROGRESS_SUB[progressStyle] }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup v-model="progressStyle" :options="progressOptions" />
          </view>
        </view>
        <view class="ap2-item">
          <text class="ap2-row-title">Colori animati</text>
          <text class="ap2-row-sub">{{ animatedColors === 'on' ? 'I colori della copertina si muovono dietro il player e pulsano con la musica' : 'Sfondo fermo, solo la tinta della copertina' }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="animatedColors"
              :options="[
                { key: 'on', label: 'Accesi' },
                { key: 'off', label: 'Spenti' },
              ]"
            />
          </view>
        </view>
        <view class="ap2-item">
          <text class="ap2-row-title">Comandi</text>
          <text class="ap2-row-sub">{{ CONTROLS_SUB[controlsStyle] }}</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="controlsStyle"
              :options="[
                { key: 'normal', label: 'Normali' },
                { key: 'minimal', label: 'Essenziali' },
                { key: 'drawer', label: 'In capsula' },
              ]"
            />
          </view>
        </view>
        <view
          v-for="(t, i) in toggles"
          :key="t.key"
          class="row ap2-item ap2-item--tap"
          :class="{ 'ap2-item--last': i === toggles.length - 1 }"
          @tap="prefs.state[t.key] = !prefs.state[t.key]"
        >
          <view class="fill ap2-item-text">
            <text class="ap2-row-title">{{ t.title }}</text>
            <text class="ap2-row-sub">{{ t.sub }}</text>
          </view>
          <M3Switch :on="prefs.state[t.key]" />
        </view>

        <!-- altro -->
        <text class="ap2-label">Altro</text>
        <view class="ap2-item ap2-item--first">
          <text class="ap2-row-title">Angoli delle copertine</text>
          <text class="ap2-row-sub">Copertine, card e miniature in tutta l'app</text>
          <view class="ap2-ctrl">
            <ButtonGroup
              v-model="prefs.state.artworkCorners"
              :options="[
                { key: 'rounded', label: 'Arrotondati' },
                { key: 'square', label: 'Squadrati' },
              ]"
            />
          </view>
        </view>
        <view class="row ap2-item ap2-item--last ap2-item--tap" @tap="router.push('/home/edit')">
          <view class="fill ap2-item-text">
            <text class="ap2-row-title">Sezioni della Home</text>
            <text class="ap2-row-sub">Ordine, sezioni nascoste e mood in alto</text>
          </view>
          <Icon name="chevronRight" :size="20" :color="ink.secondary" />
        </view>

        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.ap2-title {
  padding: 0 20px;
}
.ap2-preview {
  margin: 16px 20px 0 20px;
  border-radius: var(--shape-sheet);
  overflow: hidden;
  border-color: var(--hairline);
}
.ap2-prev-art {
  position: relative;
  height: 190px;
  justify-content: flex-end;
}
.ap2-prev-img {
  position: absolute;
  left: 0;
  top: 0;
}
.ap2-prev-fade {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.ap2-prev-meta {
  align-items: center;
  padding-bottom: 8px;
}
.ap2-prev-title {
  font-size: var(--fs-title-m);
  font-weight: 800;
}
.ap2-prev-sub {
  margin-top: 2px;
  font-size: var(--fs-label-s);
}
.ap2-prev-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  padding: 2px 0 8px 0;
}
.ap2-prev-round {
  width: 28px;
  height: 28px;
  border-radius: 14px;
  align-items: center;
  justify-content: center;
}
.ap2-prev-play {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 28px;
  margin: 0 12px;
  border-radius: 14px;
}
.ap2-prev-play-text {
  margin-left: 4px;
  font-size: var(--fs-label-s);
  font-weight: 700;
}
.ap2-prev-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 8px 16px;
}
.ap2-prev-thumb {
  width: 30px;
  height: 30px;
  margin-right: 12px;
}
.ap2-prev-row-title {
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.ap2-prev-bar {
  height: 5px;
  margin-top: 4px;
  border-radius: 3px;
}
.ap2-prev-tabs {
  display: flex;
  flex-direction: row;
  justify-content: space-around;
  padding: 12px 0 12px 0;
}
.ap2-label {
  margin: 28px 28px 8px 28px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  letter-spacing: 0.1px;
  color: var(--md-primary);
}
.ap2-item {
  margin: 2px 16px 0 16px;
  padding: 16px 20px;
  border-radius: var(--shape-xs);
  background-color: var(--md-surface-container);
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.ap2-item--first {
  margin-top: 0;
  border-top-left-radius: 20px;
  border-top-right-radius: 20px;
}
.ap2-item--last {
  border-bottom-left-radius: 20px;
  border-bottom-right-radius: 20px;
}
.ap2-item--tap {
  align-items: center;
}
.ap2-item--tap:active {
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-high);
}
.ap2-item-text {
  min-width: 0;
  margin-right: 16px;
}
.ap2-ctrl {
  margin-top: 12px;
}
.ap2-swatches {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  margin-top: 16px;
}
.ap2-swatch-cell {
  width: 20%;
  align-items: center;
  margin-bottom: 12px;
}
/* scelta: il cerchio si fa quadrato morbido (cambio di forma M3 Expressive) */
.ap2-swatch {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.25s cubic-bezier(0.34, 1.4, 0.64, 1);
}
.ap2-swatch--on {
  border-radius: var(--shape-m);
}
.ap2-swatch-name {
  margin-top: 6px;
  font-size: var(--fs-label-m);
  color: var(--md-on-surface-variant);
}
.ap2-custom {
  margin-top: 16px;
}
.ap2-dot {
  width: 24px;
  height: 24px;
  border-radius: 12px;
}
.ap2-custom-hex {
  margin-top: 0;
  margin-left: 12px;
}
.ap2-slider-label {
  margin-top: 12px;
  margin-bottom: 4px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.ap2-row-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
}
.ap2-row-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--md-on-surface-variant);
}
</style>
