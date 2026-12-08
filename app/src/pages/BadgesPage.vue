<script setup lang="ts">
import { computed } from 'vue-lynx'

import Icon from '../components/Icon.vue'
import M3Shape from '../components/M3Shape.vue'
import PageHeader from '../components/PageHeader.vue'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore, type Badge } from '../stores/stats'
import { mix, rgba } from '../utils/color'
import type { ShapeName } from '../utils/shapes'

defineOptions({ name: 'BadgesPage' })

/**
 * Traguardi: pagina a parte (prima erano una sezione delle Statistiche).
 * In alto quanti ne hai e il prossimo da raggiungere; poi i raggiunti, con
 * la loro forma colorata, e quelli ancora da sbloccare con l'avanzamento.
 * Colori in linea dallo schema in uso: seguono subito la copertina.
 */
const stats = useStatsStore()
const prefs = usePrefsStore()
const s = computed(() => prefs.scheme)

const all = computed(() => stats.badges())
const done = computed(() => all.value.filter((b) => b.progress >= 1))
const todo = computed(() => all.value.filter((b) => b.progress < 1).sort((a, b) => b.progress - a.progress))
const next = computed<Badge | null>(() => todo.value[0] ?? null)
const ratio = computed(() => (all.value.length ? done.value.length / all.value.length : 0))

const SHAPES: ShapeName[] = ['cookie9', 'clover', 'flower', 'cookie6', 'sun', 'gem', 'cookie12', 'cookie4']
const shapeOf = (i: number) => SHAPES[i % SHAPES.length]
const pct = (p: number) => `${Math.round(p * 100)}%`
</script>

<template>
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <PageHeader title="Traguardi" subtitle="Piccoli obiettivi che raggiungi ascoltando" />

      <!-- riepilogo -->
      <view class="row bg-hero" :style="{ backgroundColor: s.surfaceContainer }">
        <view class="bg-hero-shape">
          <M3Shape name="cookie12" :size="96" :color="s.primary" />
          <view class="bg-hero-in"><text class="bg-hero-num" :style="{ color: s.onPrimary }">{{ done.length }}</text></view>
        </view>
        <view class="fill bg-hero-text">
          <text class="bg-hero-t" :style="{ color: s.onSurface }">{{ done.length === 1 ? 'traguardo raggiunto' : 'traguardi raggiunti' }}</text>
          <text class="bg-hero-sub" :style="{ color: s.onSurfaceVariant }">su {{ all.length }} · {{ pct(ratio) }}</text>
          <view class="bg-bar" :style="{ backgroundColor: s.surfaceContainerHighest }">
            <view class="bg-bar-fill" :style="{ width: pct(ratio), backgroundColor: s.primary }" />
          </view>
        </view>
      </view>

      <!-- il prossimo -->
      <view v-if="next" class="bg-next" :style="{ backgroundColor: s.primaryContainer }">
        <text class="bg-cap" :style="{ color: s.onPrimaryContainer }">IL PROSSIMO</text>
        <view class="row bg-next-row">
          <view class="bg-next-icon" :style="{ backgroundColor: rgba(s.onPrimaryContainer, 0.12) }">
            <Icon :name="next.icon" :size="24" :color="s.onPrimaryContainer" />
          </view>
          <view class="fill">
            <text class="bg-next-t" :style="{ color: s.onPrimaryContainer }">{{ next.title }}</text>
            <text class="bg-next-d" :style="{ color: rgba(s.onPrimaryContainer, 0.78) }">{{ next.desc }}</text>
          </view>
        </view>
        <view class="bg-bar bg-bar--lg" :style="{ backgroundColor: rgba(s.onPrimaryContainer, 0.16) }">
          <view class="bg-bar-fill" :style="{ width: pct(next.progress), backgroundColor: s.onPrimaryContainer }" />
        </view>
        <text class="bg-next-l" :style="{ color: s.onPrimaryContainer }">{{ next.label }}</text>
      </view>

      <!-- raggiunti -->
      <text v-if="done.length" class="bg-label" :style="{ color: s.primary }">Raggiunti</text>
      <view v-if="done.length" class="row bg-grid">
        <view v-for="(b, i) in done" :key="b.key" class="bg-tile" :style="{ backgroundColor: s.surfaceContainer }">
          <view class="bg-badge">
            <M3Shape :name="shapeOf(i)" :size="56" :color="mix(s.primary, s.tertiary, (i % 3) * 0.25)" />
            <view class="bg-badge-icon"><Icon :name="b.icon" :size="22" :color="s.onPrimary" /></view>
          </view>
          <text class="bg-tile-t" text-maxline="2" :style="{ color: s.onSurface }">{{ b.title }}</text>
          <text class="bg-tile-d" text-maxline="3" :style="{ color: s.onSurfaceVariant }">{{ b.desc }}</text>
        </view>
      </view>

      <!-- da sbloccare -->
      <text v-if="todo.length" class="bg-label" :style="{ color: s.primary }">Da sbloccare</text>
      <view v-if="todo.length" class="row bg-grid">
        <view v-for="(b, i) in todo" :key="b.key" class="bg-tile" :style="{ backgroundColor: s.surfaceContainerLow }">
          <view class="bg-badge">
            <M3Shape :name="shapeOf(i + 3)" :size="56" :color="s.surfaceContainerHighest" />
            <view class="bg-badge-icon"><Icon :name="b.icon" :size="22" :color="s.onSurfaceVariant" /></view>
          </view>
          <text class="bg-tile-t" text-maxline="2" :style="{ color: s.onSurface }">{{ b.title }}</text>
          <text class="bg-tile-d" text-maxline="3" :style="{ color: s.onSurfaceVariant }">{{ b.desc }}</text>
          <view class="bg-bar" :style="{ backgroundColor: s.surfaceContainerHighest }">
            <view class="bg-bar-fill" :style="{ width: pct(b.progress), backgroundColor: s.primary }" />
          </view>
          <text class="bg-tile-l" :style="{ color: s.onSurfaceVariant }">{{ b.label }}</text>
        </view>
      </view>

      <view class="bottom-spacer" />
    </view>
  </scroll-view>
</template>

<style>
.bg-hero {
  margin: 12px 16px 0 16px;
  padding: 18px;
  border-radius: var(--shape-card);
  align-items: center;
}
.bg-hero-shape {
  width: 96px;
  height: 96px;
  align-items: center;
  justify-content: center;
}
.bg-hero-in {
  position: absolute;
  top: 0;
  left: 0;
  width: 96px;
  height: 96px;
  align-items: center;
  justify-content: center;
}
.bg-hero-num {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-l);
}
.bg-hero-text {
  margin-left: 18px;
}
.bg-hero-t {
  font-family: 'Deep Display';
  font-size: var(--fs-title-l);
}
.bg-hero-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
}
.bg-bar {
  margin-top: 12px;
  height: 6px;
  border-radius: 3px;
  overflow: hidden;
}
.bg-bar--lg {
  height: 10px;
  border-radius: 5px;
  margin-top: 16px;
}
.bg-bar-fill {
  height: 100%;
  border-radius: 5px;
}
.bg-next {
  margin: 12px 16px 0 16px;
  padding: 18px;
  border-radius: var(--shape-card);
}
.bg-cap {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 0.8px;
}
.bg-next-row {
  margin-top: 12px;
  align-items: center;
}
.bg-next-icon {
  width: 52px;
  height: 52px;
  border-radius: 18px;
  margin-right: 14px;
  align-items: center;
  justify-content: center;
}
.bg-next-t {
  font-size: var(--fs-title-m);
  font-weight: 600;
}
.bg-next-d {
  margin-top: 2px;
  font-size: var(--fs-body-m);
}
.bg-next-l {
  margin-top: 8px;
  font-size: var(--fs-label-l);
  font-weight: 600;
}
.bg-label {
  margin: 26px 20px 10px 20px;
  font-size: var(--fs-label-l);
  font-weight: 600;
}
.bg-grid {
  flex-wrap: wrap;
  padding: 0 12px;
}
.bg-tile {
  width: 46%;
  margin: 0 2% 12px 2%;
  padding: 16px;
  border-radius: var(--shape-card);
}
.bg-badge {
  width: 56px;
  height: 56px;
  margin-bottom: 12px;
}
.bg-badge-icon {
  position: absolute;
  top: 0;
  left: 0;
  width: 56px;
  height: 56px;
  align-items: center;
  justify-content: center;
}
.bg-tile-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.bg-tile-d {
  margin-top: 4px;
  font-size: var(--fs-body-s);
  line-height: 17px;
}
.bg-tile-l {
  margin-top: 6px;
  font-size: var(--fs-label-m);
  font-weight: 500;
}
</style>
