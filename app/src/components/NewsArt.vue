<script setup lang="ts">
import { computed } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { useLibraryStore } from '../stores/library'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import type { NewsSlide } from '../utils/news'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'

/**
 * Disegni delle schede «Novità»: un riquadro 300×220 fatto con i pezzi veri
 * dell'app e le copertine di chi guarda (se non ne ha, i segnaposto di Deep).
 */
const props = defineProps<{ art: NewsSlide['art']; tone: number }>()
const prefs = usePrefsStore()
const ui = useUiStore()
const stats = useStatsStore()
const library = useLibraryStore()

const TONES = ['primaryContainer', 'tertiaryContainer', 'secondaryContainer'] as const
const SHAPES = ['cookie9', 'flower', 'clover', 'sun'] as const
const bg = computed(() => prefs.scheme[TONES[props.tone % TONES.length]])
const c = computed(() => prefs.scheme)
const covers = computed<Pick<Track, 'id' | 'artwork'>[]>(() => {
  const seen = new Set<string>()
  const mine = [...library.state.liked.slice(0, 12), ...stats.recentTracks(12)].filter((t) => !!t.artwork && !seen.has(t.artwork) && !!seen.add(t.artwork))
  return [...mine, ...['uno', 'due', 'tre', 'quattro'].map((id) => ({ id: `news-${id}` }))].slice(0, 4)
})
const BARS = [0.92, 0.68, 0.44]
</script>

<template>
  <view class="na">
    <view class="na-shape"><M3Shape :name="SHAPES[tone % SHAPES.length]" :size="216" :color="bg" :spin="ui.reduceMotion ? 0 : 60" /></view>

    <!-- tre copertine già scaricate -->
    <template v-if="art === 'download'">
      <view class="na-abs na-tilt-l" style="left: 38px; top: 72px"><Artwork :src="covers[0].artwork" :seed="covers[0].id" :size="92" :radius="18" /></view>
      <view class="na-abs na-tilt-r" style="left: 170px; top: 72px"><Artwork :src="covers[1].artwork" :seed="covers[1].id" :size="92" :radius="18" /></view>
      <view class="na-abs" style="left: 90px; top: 44px"><Artwork :src="covers[2].artwork" :seed="covers[2].id" :size="120" :radius="22" /></view>
      <view class="na-abs na-badge" :style="{ left: '182px', top: '136px', backgroundColor: c.primary }"><Icon name="download" :size="26" :color="c.onPrimary" /></view>
    </template>

    <!-- le regole e i brani che ne escono -->
    <template v-else-if="art === 'rules'">
      <view class="na-abs row na-chip" :style="{ left: '26px', top: '26px', backgroundColor: c.primary }">
        <Icon name="heartFill" :size="18" :color="c.onPrimary" /><text class="na-chip-t" :style="{ color: c.onPrimary }">Mi piace</text>
      </view>
      <view class="na-abs row na-chip" :style="{ left: '112px', top: '72px', backgroundColor: c.surfaceContainerHighest }">
        <Icon name="clock" :size="18" :color="c.onSurface" /><text class="na-chip-t" :style="{ color: c.onSurface }">Non da 3 mesi</text>
      </view>
      <view v-for="(t, i) in covers" :key="t.id" class="na-abs" :style="{ left: `${26 + i * 64}px`, top: `${i % 2 ? 142 : 130}px` }"><Artwork :src="t.artwork" :seed="t.id" :size="56" :radius="14" /></view>
    </template>

    <!-- un biglietto attaccato alla copertina -->
    <template v-else-if="art === 'memory'">
      <view class="na-abs na-tilt-l" style="left: 44px; top: 30px"><Artwork :src="covers[1].artwork" :seed="covers[1].id" :size="128" :radius="22" /></view>
      <view class="na-abs na-card na-tilt-r" :style="{ left: '118px', top: '98px', backgroundColor: c.surfaceContainerHighest }">
        <text class="na-card-k" :style="{ color: c.primary }">Un anno fa</text>
        <text class="na-card-t" :style="{ color: c.onSurface }">Quella sera al mare, tutti a cantarla</text>
      </view>
      <view class="na-abs na-badge na-badge--s" :style="{ left: '248px', top: '84px', backgroundColor: c.primary }"><Icon name="edit" :size="20" :color="c.onPrimary" /></view>
    </template>

    <!-- il QR da inquadrare e il brano proposto -->
    <template v-else-if="art === 'party'">
      <view class="na-abs na-qr na-tilt-l" style="left: 44px; top: 34px"><Icon name="qr" :size="92" color="#0b0b10" /></view>
      <view class="na-abs na-tilt-r" style="left: 164px; top: 62px"><Artwork :src="covers[0].artwork" :seed="covers[0].id" :size="100" :radius="20" /></view>
      <view class="na-abs na-badge" :style="{ left: '222px', top: '134px', backgroundColor: c.primary }"><Icon name="plus" :size="26" :color="c.onPrimary" /></view>
      <view class="na-abs row na-chip" :style="{ left: '26px', top: '150px', backgroundColor: c.surfaceContainerHighest }"><text class="na-chip-t" :style="{ color: c.onSurface, marginLeft: '0px' }">Beta</text></view>
    </template>

    <!-- il brano di un amico, il cuore e la classifica -->
    <template v-else>
      <view class="na-abs" style="left: 34px; top: 40px"><Artwork :src="covers[2].artwork" :seed="covers[2].id" :size="116" :radius="22" /></view>
      <view class="na-abs na-badge" :style="{ left: '92px', top: '132px', backgroundColor: c.primary }"><Icon name="heartFill" :size="26" :color="c.onPrimary" /></view>
      <view class="na-abs na-card na-card--w" :style="{ left: '164px', top: '34px', backgroundColor: c.surfaceContainerHighest }">
        <view v-for="(w, i) in BARS" :key="i" class="row na-bar-row">
          <view class="na-face" :style="{ backgroundColor: i ? c.secondaryContainer : c.primary }"><Icon name="user" :size="14" :color="i ? c.onSecondaryContainer : c.onPrimary" /></view>
          <view class="na-bar" :style="{ width: `${Math.round(w * 56)}px`, backgroundColor: i ? c.outline : c.primary }" />
        </view>
      </view>
    </template>
  </view>
</template>

<style>
.na {
  position: relative;
  width: 300px;
  height: 220px;
}
.na-abs {
  position: absolute;
}
.na-shape {
  position: absolute;
  left: 42px;
  top: 2px;
}
.na-tilt-l {
  transform: rotate(-9deg);
}
.na-tilt-r {
  transform: rotate(7deg);
}
.na-badge {
  width: 56px;
  height: 56px;
  border-radius: 28px;
  align-items: center;
  justify-content: center;
}
.na-qr {
  width: 120px;
  height: 120px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
  background-color: #ffffff;
}
.na-badge--s {
  width: 42px;
  height: 42px;
  border-radius: 21px;
}
.na-chip {
  align-items: center;
  height: 38px;
  padding: 0 16px 0 12px;
  border-radius: 19px;
}
.na-chip-t {
  margin-left: 6px;
  font-size: var(--fs-body-m);
  font-weight: 600;
}
.na-card {
  width: 156px;
  padding: 14px;
  border-radius: var(--shape-l);
}
.na-card--w {
  width: 122px;
}
.na-card-k {
  font-size: var(--fs-label-m);
  font-weight: 600;
}
.na-card-t {
  margin-top: 3px;
  font-size: var(--fs-body-m);
  line-height: 19px;
  font-weight: 500;
}
.na-bar-row {
  align-items: center;
  height: 34px;
}
.na-face {
  width: 26px;
  height: 26px;
  margin-right: 8px;
  border-radius: 13px;
  align-items: center;
  justify-content: center;
}
.na-bar {
  height: 10px;
  border-radius: 5px;
}
</style>
