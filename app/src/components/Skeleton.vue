<script setup lang="ts">
import { screenWidth } from '../config'

/**
 * Segnaposto con la forma del contenuto in arrivo (al posto della rotellina).
 * I blocchi pulsano piano in opacità: niente vetro, solo toni del fondo.
 */
const props = withDefaults(
  defineProps<{ variant?: 'home' | 'list' | 'collection' | 'artist' | 'grid'; rows?: number; hero?: boolean }>(),
  { variant: 'list', rows: 8, hero: true },
)
const W = screenWidth()
/** griglia a righe esplicite (flex-wrap su Android sovrappone gli elementi) */
const gridRows = Math.ceil(props.rows / 2)
const tileW = Math.floor((W - 52) / 2)
</script>

<template>
  <view class="sk">
    <!-- Home: card in evidenza + sezioni a carosello -->
    <template v-if="variant === 'home'">
      <view v-if="hero" class="sk-b sk-hero" />
      <view v-for="s in 3" :key="s" class="sk-section">
        <view class="sk-b sk-title" />
        <view class="row sk-carousel">
          <view v-for="c in 3" :key="c" class="sk-card">
            <view class="sk-b sk-cover" />
            <view class="sk-b sk-line sk-line--w80" />
            <view class="sk-b sk-line sk-line--w50 sk-line--sm" />
          </view>
        </view>
      </view>
    </template>

    <!-- Album / playlist: copertina a tutta larghezza + brani -->
    <template v-else-if="variant === 'collection' || variant === 'artist'">
      <view class="sk-b sk-full" :style="{ height: `${Math.round(W * (variant === 'artist' ? 0.9 : 1))}px`, borderRadius: '0px' }" />
      <view class="sk-pad">
        <view class="sk-b sk-big" />
        <view class="sk-b sk-line sk-line--w50" />
        <view class="row sk-actions">
          <view class="sk-b sk-btn" />
          <view class="sk-b sk-btn sk-btn--main" />
          <view class="sk-b sk-btn" />
        </view>
      </view>
      <view v-for="r in rows" :key="r" class="row sk-row">
        <view class="sk-b sk-thumb" />
        <view class="fill">
          <view class="sk-b sk-line sk-line--w70" />
          <view class="sk-b sk-line sk-line--w40 sk-line--sm" />
        </view>
      </view>
    </template>

    <!-- Griglia (esplora / mood) -->
    <template v-else-if="variant === 'grid'">
      <view class="sk-grid">
        <view v-for="r in gridRows" :key="r" class="row sk-grid-row">
          <view class="sk-b sk-tile" :style="{ width: `${tileW}px` }" />
          <view class="sk-b sk-tile" :style="{ width: `${tileW}px` }" />
        </view>
      </view>
    </template>

    <!-- Lista di brani -->
    <template v-else>
      <view v-for="r in rows" :key="r" class="row sk-row">
        <view class="sk-b sk-thumb" />
        <view class="fill">
          <view class="sk-b sk-line" :class="r % 2 ? 'sk-line--w70' : 'sk-line--w50'" />
          <view class="sk-b sk-line sk-line--w40 sk-line--sm" />
        </view>
      </view>
    </template>
  </view>
</template>

<style>
@keyframes sk-pulse {
  0% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
  100% {
    opacity: 0.55;
  }
}
.sk {
  width: 100%;
}
.sk-b {
  flex-shrink: 0;
  background-color: var(--surface-2);
  background-image: linear-gradient(90deg, var(--surface-1) 0%, var(--surface-3) 50%, var(--surface-1) 100%);
  border-radius: var(--shape-s);
  animation: sk-pulse 1.4s cubic-bezier(0.2, 0, 0, 1) infinite;
}
.sk-hero {
  height: 180px;
  margin: 20px 20px 0 20px;
  border-radius: var(--shape-sheet);
}
.sk-section {
  margin-top: 32px;
}
.sk-title {
  width: 180px;
  height: 22px;
  margin: 0 20px 16px 20px;
  border-radius: var(--shape-s);
}
.sk-carousel {
  padding-left: 20px;
  overflow: hidden;
}
.sk-card {
  /* nel carosello (riga) le card non devono stringersi: le copertine a
     larghezza fissa finivano una sopra l'altra */
  flex-shrink: 0;
  width: 148px;
  margin-right: 16px;
}
.sk-cover {
  width: 148px;
  height: 148px;
  border-radius: var(--shape-m);
}
.sk-line {
  height: 14px;
  margin-top: 8px;
  border-radius: 7px;
  width: 60%;
}
.sk-line--sm {
  height: 11px;
  margin-top: 8px;
}
.sk-line--w80 {
  width: 80%;
}
.sk-line--w70 {
  width: 70%;
}
.sk-line--w50 {
  width: 50%;
}
.sk-line--w40 {
  width: 40%;
}
.sk-pad {
  padding: 20px 20px 8px 20px;
}
.sk-big {
  width: 70%;
  height: 30px;
  border-radius: var(--shape-s);
}
.sk-actions {
  margin-top: 24px;
  justify-content: space-between;
}
.sk-btn {
  width: 52px;
  height: 52px;
  border-radius: 26px;
}
.sk-btn--main {
  width: 150px;
  border-radius: var(--shape-card);
}
.sk-row {
  padding: 8px 20px;
  align-items: center;
}
.sk-thumb {
  width: 52px;
  height: 52px;
  border-radius: var(--shape-s);
  margin-right: 16px;
}
.sk-grid {
  padding: 16px 20px;
}
.sk-grid-row {
  justify-content: space-between;
}
.sk-tile {
  height: 96px;
  margin-bottom: 12px;
  border-radius: var(--shape-l);
}
</style>
