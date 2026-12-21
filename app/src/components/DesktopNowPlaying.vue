<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue-lynx'

import { LYRICS_LANGS, useLyrics } from '../composables/useLyrics'
import { useNav } from '../composables/useNav'
import { useSurface } from '../composables/useSurface'
import { DESKTOP_BAR_H, layout, SIDE_QUEUE_W, SIDEBAR_W, viewport } from '../config'
import { useLibraryStore } from '../stores/library'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore, type PlayerTab } from '../stores/ui'
import { mix, rgba } from '../utils/color'
import { artistNames, formatTime } from '../utils/format'
import { measure, nextFrame } from '../utils/measure'
import { ink } from '../utils/tokens'
import { audioLevel, useAudioLevel } from '../composables/useAudioLevel'
import Artwork from './Artwork.vue'
import TrackChange from './TrackChange.vue'
import Icon from './Icon.vue'
import LyricsSkeleton from './LyricsSkeleton.vue'
import QueuePanel from './QueuePanel.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Mac: schermata del brano a tutta finestra (tra barra laterale e barra del
 * player). Copertina grande a sinistra, a destra i testi già aperti, la coda
 * o le informazioni. I comandi stanno nella barra in basso.
 */
const player = usePlayerStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const library = useLibraryStore()
const nav = useNav()

const surface = useSurface(() => player.palette, { tintTabBar: false })
const tone = surface

/* misure: finestra meno barra laterale e barra in basso */
const sideW = computed(() => (layout.sideQueue ? SIDE_QUEUE_W : 0))
const W = computed(() => Math.max(440, viewport.w - SIDEBAR_W - sideW.value))
const H = computed(() => Math.max(400, viewport.h - DESKTOP_BAR_H))
const leftW = computed(() => Math.round(Math.min(520, W.value * 0.44)))
const artSize = computed(() => Math.round(Math.max(200, Math.min(leftW.value - 96, H.value - 260))))

/* la luce dietro la copertina pulsa con la musica */
const breathing = computed(() => !ui.reduceMotion && player.isPlaying)
onBeforeUnmount(useAudioLevel(() => breathing.value))

const rootStyle = computed(() => ({
  left: `${SIDEBAR_W}px`,
  right: `${sideW.value}px`,
  bottom: `${DESKTOP_BAR_H}px`,
  backgroundColor: surface.value.deep,
}))
/** colori del brano: al cambio passano con l'animazione scelta (vedi TrackChange) */
const look = computed(() => {
  const s = surface.value
  const glowA = 0.28 + audioLevel.level * 0.22
  return {
    backgroundColor: s.deep,
    backgroundImage: `radial-gradient(circle at 22% 38%, ${rgba(s.accent, glowA)} 0%, ${rgba(s.accent, 0)} 55%), linear-gradient(120deg, ${s.bg} 0%, ${mix(s.bg, s.deep, 0.65)} 55%, ${s.deep} 100%)`,
  }
})
const tint = computed(() => `${surface.value.accent}${surface.value.bg}`)
const accent = computed(() => surface.value.accent)
const liked = computed(() => (player.current ? library.isLiked(player.current.id) : false))

/* schede: sul Mac si parte dai testi */
const ALL_TABS: Array<{ key: PlayerTab; label: string }> = [
  { key: 'lyrics', label: 'Testi' },
  { key: 'queue', label: 'Coda' },
  { key: 'artwork', label: 'Info' },
]
/** con la coda fissa a destra la scheda «Coda» non serve */
const TABS = computed(() => (layout.sideQueue ? ALL_TABS.filter((t) => t.key !== 'queue') : ALL_TABS))
watch(
  () => layout.sideQueue,
  (on) => {
    if (on && ui.playerTab === 'queue') setTab('lyrics')
  },
  { immediate: true },
)
function setTab(t: PlayerTab) {
  ui.playerTab = t
  ui.desktopTab = t
}

/* testi */
const { lyrics, lines, blockTranslation, activeLine, isSynced } = useLyrics()
let userScrollUntil = 0
watch(activeLine, (i) => {
  if (i < 0 || ui.playerTab !== 'lyrics' || Date.now() < userScrollUntil) return
  try {
    lynx
      .createSelectorQuery()
      .select(`#dlyr-${i}`)
      .invoke({ method: 'scrollIntoView', params: { scrollIntoViewOptions: { block: 'center', behavior: 'smooth' } } })
      .exec()
  } catch {
    /* runtime senza scrollIntoView */
  }
})
function lineStyle(i: number) {
  if (!isSynced.value) return undefined
  const a = activeLine.value
  if (i === a) return { opacity: 1, textShadow: `0px 0px 24px ${rgba(accent.value, 0.6)}` }
  const d = Math.abs(i - a)
  const st: Record<string, string | number> = { opacity: Math.max(0.2, (i < a ? 0.5 : 0.42) - d * 0.05) }
  if (!ui.reduceMotion) st.filter = `blur(${Math.min(2.4, d * 0.6).toFixed(1)}px)`
  return st
}
const langLabel = computed(() => LYRICS_LANGS.find((l) => l.code === prefs.state.lyricsLang)?.label ?? '')

function bookmark() {
  const t = player.current
  if (!t) return
  const undo = library.addBookmark(t, player.position)
  ui.showToast(`Segnalibro a ${formatTime(player.position)}: lo ritrovi in Libreria`, { icon: 'bookmarkFill', action: { label: 'Annulla', run: undo } })
}

function like() {
  if (!player.current) return
  const liked0 = player.current
  const on = library.toggleLike(liked0)
  ui.showToast(on ? 'Aggiunto a Brani che ti piacciono' : 'Rimosso da Brani che ti piacciono', { icon: on ? 'heartFill' : 'heart', action: on ? undefined : { label: 'Annulla', run: () => void library.toggleLike(liked0) } })
}
function openArtist() {
  const a = player.current?.artists.find((x) => x.id)
  if (a) nav.openArtist(a)
}
function openAlbum() {
  nav.openAlbum(player.current?.album)
}

/* copertina che vola: atterra qui all'apertura, riparte da qui alla chiusura */
const flying = computed(() => ui.flight?.dir === 'open' && !ui.flight.landed)
onMounted(async () => {
  ui.playerArtId = 'dnp-art'
  ui.playerArtRadius = 12
  ui.playerArt = player.current?.artwork
  if (ui.flight?.dir !== 'open' || ui.flight.to) return
  await nextFrame()
  const r = await measure('dnp-art')
  if (r) ui.landFlight('open', r, 12)
})
watch(() => player.current?.artwork, (a) => (ui.playerArt = a))
onBeforeUnmount(() => {
  ui.playerArtId = ''
})
</script>

<template>
  <view class="dnp" :style="rootStyle">
    <TrackChange base :look="look" :tint="tint" :color="mix(surface.bg, accent, 0.45)" :origin="[22, 38]" />
    <view v-if="player.current" class="dnp-row">
      <!-- copertina e brano -->
      <view class="dnp-left" :style="{ width: `${leftW}px` }">
        <view
          id="dnp-art"
          class="dnp-art"
          :class="{ 'dnp-art--paused': !player.isPlaying && !player.isLoading }"
          :style="{ visibility: flying ? 'hidden' : 'visible' }"
        >
          <Artwork :src="player.current.artwork" :size="artSize" :seed="player.current.id" :radius="12" shadow />
        </view>
        <text class="dnp-title" text-maxline="2" :style="{ width: `${artSize}px` }">{{ player.current.title }}</text>
        <text class="dnp-artist" text-maxline="1" :style="{ width: `${artSize}px`, color: tone.text2 }" @tap="openArtist">
          {{ artistNames(player.current.artists, '') }}
        </text>
        <text v-if="player.source" class="dnp-from" :style="{ width: `${artSize}px`, color: tone.text3 }">Da: {{ player.source }}</text>
        <view class="dnp-actions" :style="{ width: `${artSize}px` }">
          <view class="dnp-btn" @tap="like" :accessibility-element="true" :accessibility-label="iconLabel(liked ? 'heartFill' : 'heart')">
            <Icon :name="liked ? 'heartFill' : 'heart'" :size="20" :color="liked ? accent : ink.primary" />
          </view>
          <view v-if="player.current.podcast" class="dnp-btn" @tap="bookmark" :accessibility-element="true" :accessibility-label="iconLabel('bookmark')"><Icon name="bookmark" :size="20" /></view>
          <view v-else class="dnp-btn" @tap="player.startRadio(player.current)" :accessibility-element="true" :accessibility-label="iconLabel('radio')"><Icon name="radio" :size="20" /></view>
          <view class="dnp-btn" @tap="openAlbum" :accessibility-element="true" :accessibility-label="iconLabel('disc')"><Icon name="disc" :size="20" /></view>
          <view class="dnp-btn" @tap="player.current && ui.openTrackSheet(player.current)" :accessibility-element="true" :accessibility-label="iconLabel('more')"><Icon name="more" :size="20" /></view>
        </view>
      </view>

      <!-- testi / coda / info -->
      <view class="dnp-right">
        <view class="dnp-tabs">
          <view
            v-for="t in TABS"
            :key="t.key"
            class="dnp-tab"
            :style="ui.playerTab === t.key ? { backgroundColor: rgba(ink.primary, 0.14) } : undefined"
            @tap="setTab(t.key)"
          >
            <text class="dnp-tab-text" :style="{ color: ui.playerTab === t.key ? ink.primary : ink.secondary }">{{ t.label }}</text>
          </view>
          <view class="fill" />
          <view class="dnp-btn" @tap="ui.closeNowPlaying()" :accessibility-element="true" :accessibility-label="iconLabel('chevronDown')"><Icon name="chevronDown" :size="20" /></view>
        </view>

        <scroll-view
          v-if="ui.playerTab === 'lyrics'"
          class="dnp-panel"
          scroll-orientation="vertical"
          @touchstart="userScrollUntil = Date.now() + 4000"
        >
          <view class="dnp-lyrics">
            <LyricsSkeleton v-if="lyrics.loading.value" :color="rgba(tone.text1, 0.14)" :size="30" />
            <template v-else-if="lines.length">
              <view v-for="(l, i) in lines" :id="`dlyr-${i}`" :key="i" class="dnp-line" :style="lineStyle(i)" @tap="l.t != null && player.seek(l.t)">
                <text v-if="l.text.trim()" class="dnp-line-text">{{ l.text }}</text>
                <view v-else class="dnp-line-gap" />
                <text v-if="l.translation" class="dnp-line-tr" :style="{ color: tone.text2 }">{{ l.translation }}</text>
              </view>
              <text v-if="blockTranslation" class="dnp-line-tr" :style="{ color: tone.text2 }">{{ blockTranslation }}</text>
              <text v-if="lyrics.data.value?.source" class="dnp-src" :style="{ color: tone.text3 }">
                {{ lyrics.data.value.source }}{{ prefs.state.lyricsTranslate ? ` · traduzione in ${langLabel.toLowerCase()}` : '' }}
              </text>
            </template>
            <text v-else class="dnp-empty" :style="{ color: tone.text2 }">Testo non disponibile per questo brano</text>
          </view>
        </scroll-view>

        <QueuePanel v-else-if="ui.playerTab === 'queue'" class="dnp-panel" :text2="tone.text2" :text3="tone.text3" :panel="{ borderColor: rgba(ink.primary, 0.14) }" />

        <view v-else class="dnp-panel dnp-info">
          <text class="dnp-info-k" :style="{ color: tone.text3 }">BRANO</text>
          <text class="dnp-info-v">{{ player.current.title }}</text>
          <template v-if="player.current.album?.name">
            <text class="dnp-info-k" :style="{ color: tone.text3 }">ALBUM</text>
            <text class="dnp-info-v dnp-link" @tap="openAlbum">{{ player.current.album.name }}</text>
          </template>
          <text class="dnp-info-k" :style="{ color: tone.text3 }">ARTISTI</text>
          <text class="dnp-info-v dnp-link" @tap="openArtist">{{ artistNames(player.current.artists, '') }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style>
.dnp {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 55;
  overflow: hidden;
}
.dnp-row {
  flex: 1;
  display: flex;
  flex-direction: row;
  padding: 40px 0 24px 0;
}
.dnp-left {
  align-items: center;
  justify-content: center;
  padding: 0 48px;
}
.dnp-art {
  transform: scale(1);
  transition: transform 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}
.dnp-art--paused {
  transform: scale(0.92);
}
.dnp-title {
  margin-top: 24px;
  font-family: 'Deep Display';
  font-size: var(--fs-headline-l);
  line-height: 36px;
  color: var(--label);
}
.dnp-artist {
  margin-top: 4px;
  font-size: var(--fs-title-m);
}
.dnp-from {
  margin-top: 4px;
  font-size: var(--fs-body-s);
}
.dnp-actions {
  display: flex;
  flex-direction: row;
  margin-top: 16px;
  margin-left: -8px;
}
.dnp-btn {
  width: 40px;
  height: 40px;
  margin: 0 4px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.dnp-right {
  flex: 1;
  min-width: 0;
  padding-right: 32px;
}
.dnp-tabs {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding-bottom: 12px;
}
.dnp-tab {
  height: 32px;
  padding: 0 16px;
  margin-right: 8px;
  border-radius: 16px;
  justify-content: center;
}
.dnp-tab-text {
  font-size: var(--fs-body-s);
  font-weight: 700;
}
.dnp-panel {
  flex: 1;
  width: 100%;
}
.dnp-lyrics {
  padding: 24px 8px 120px 8px;
}
.dnp-line {
  margin-bottom: 12px;
}
.dnp-line-text {
  font-size: var(--fs-title-l);
  font-weight: 700;
  line-height: 30px;
  letter-spacing: -0.3px;
  color: var(--label);
}
.dnp-line-gap {
  height: 16px;
}
.dnp-line-tr {
  margin-top: 4px;
  font-size: var(--fs-body-l);
  line-height: 20px;
}
.dnp-src {
  margin-top: 24px;
  font-size: var(--fs-label-s);
}
.dnp-empty {
  margin-top: 40px;
  font-size: var(--fs-body-l);
}
.dnp-info {
  padding: 16px 8px;
}
.dnp-info-k {
  margin-top: 16px;
  font-size: var(--fs-label-s);
  font-weight: 700;
  letter-spacing: 1px;
}
.dnp-info-v {
  margin-top: 4px;
  font-size: var(--fs-title-l);
  color: var(--label);
}
.dnp-link {
  text-decoration: underline;
}
</style>
