<script setup lang="ts">
import { safeAreaBottom } from '../config'
import { christmasSheetOpen } from '../services/christmas'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'
import Garland from './Garland.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'
import Snowfall from './Snowfall.vue'

/** Avviso all'apertura: è arrivata la modalità Natale (una volta per stagione). */
const prefs = usePrefsStore()
const ui = useUiStore()
const bottom = safeAreaBottom()

function seen() {
  const tag = `christmas-${new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear()}`
  if (!prefs.state.tips.includes(tag)) prefs.state.tips = [...prefs.state.tips, tag]
}
function close() {
  seen()
  christmasSheetOpen.value = false
}
function turnOff() {
  prefs.state.christmas = false
  close()
  ui.showToast('Modalità Natale spenta: la riaccendi da Aspetto')
}
</script>

<template>
  <BottomSheet :open="christmasSheetOpen" :z="92" panel-class="dk-sheet xm-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="xm-top">
      <Snowfall :height="190" :count="8" />
      <view class="xm-lights"><Garland /></view>
      <view class="dk-center xm-center">
        <view class="xm-badge">
          <Icon name="tree" :size="34" color="#3ddc97" />
        </view>
        <text class="dk-title">È Natale su Deep</text>
        <text class="dk-sub">Fino al 6 gennaio trovi le playlist delle feste in cima alla Home, e l'app si veste a festa con un po' di neve e qualche luce.</text>
      </view>
    </view>
    <view class="dk-actions">
      <M3Button label="Spegni" variant="tonal" size="md" @tap="turnOff" />
      <view class="dk-gap" />
      <M3Button label="Che bello!" icon="tree" size="md" @tap="close" />
    </view>
    <text class="xm-foot">La spegni o riaccendi quando vuoi da Impostazioni, alla voce Aspetto</text>
  </BottomSheet>
</template>

<style>
.xm-top {
  position: relative;
  margin-left: -24px;
  margin-right: -24px;
  padding: 0 24px 4px;
  overflow: hidden;
}
.xm-lights {
  margin: 8px -24px 0 -24px;
}
.xm-center {
  margin-top: 6px;
}
.xm-badge {
  width: 64px;
  height: 64px;
  border-radius: var(--shape-card);
  align-items: center;
  justify-content: center;
  background-color: rgba(61, 220, 151, 0.14);
}
.xm-foot {
  margin-top: 14px;
  text-align: center;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
</style>
