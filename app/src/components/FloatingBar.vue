<script setup lang="ts">
import { computed } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { useScheme } from '../composables/useSurface'
import { safeAreaTop } from '../config'
import { rgba } from '../utils/color'
import IconButton from './m3/IconButton.vue'

/**
 * Barra flottante sopra la copertina full-bleed (Material 3 Expressive):
 * indietro a sinistra come pulsante tonale, azioni a destra raccolte in una
 * pillola tonale (slot, con IconButton variant="tonal"). I colori sono quelli
 * dello schema della pagina, quindi della copertina.
 *
 * Con `progress` (0 → 1, dallo scroll della pagina) la barra diventa una top
 * app bar M3 piena, col titolo: il contenuto non passa più sotto i pulsanti.
 */
const props = withDefaults(defineProps<{ title?: string; progress?: number }>(), { title: '', progress: 0 })
const router = useRouter()
const top = safeAreaTop()
const scheme = useScheme()
const k = computed(() => Math.max(0, Math.min(1, props.progress)))
const barStyle = computed(() => ({
  paddingTop: `${top + 6}px`,
  height: `${top + 64}px`,
  backgroundColor: rgba(scheme.value.surfaceContainer, k.value),
}))
</script>

<template>
  <view class="fbar" :style="barStyle">
    <IconButton icon="chevronLeft" variant="tonal" label="Indietro" @tap="router.back()" />
    <view class="fill fbar-title-box">
      <text
        v-if="title"
        class="fbar-title"
        text-maxline="1"
        :style="{ color: scheme.onSurface, opacity: k.toFixed(2), transform: `translateY(${((1 - k) * 10).toFixed(1)}px)` }"
      >{{ title }}</text>
    </view>
    <view class="fbar-group">
      <slot />
    </view>
  </view>
</template>

<style>
.fbar {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  z-index: 20;
  padding-left: 16px;
  padding-right: 16px;
  display: flex;
  flex-direction: row;
  align-items: center;
}
.fbar-title-box {
  padding: 0 14px;
}
.fbar-title {
  font-size: var(--fs-title-l);
  line-height: 26px;
  font-weight: 500;
}
.fbar-group {
  display: flex;
  flex-direction: row;
  border-radius: var(--shape-card);
  overflow: hidden;
  background-color: var(--md-secondary-container);
}
</style>
