<script setup lang="ts">
import { ink } from '../utils/tokens'
import { useRouter } from 'vue-router'

import { usePrefsStore } from '../stores/prefs'
import { rgba } from '../utils/color'

import { useScheme } from '../composables/useSurface'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'
import type { IconName } from './icons'

/** Stati di caricamento / errore / vuoto, coerenti in tutta l'app. */
withDefaults(
  defineProps<{
    kind: 'loading' | 'error' | 'empty'
    title?: string
    message?: string
    icon?: IconName
    /** pulsante principale per gli stati vuoti (es. "Cerca musica") */
    action?: string
  }>(),
  {},
)
const emit = defineEmits<{ (e: 'retry'): void; (e: 'action'): void }>()
const router = useRouter()
const prefs = usePrefsStore()
const scheme = useScheme()
</script>

<template>
  <view class="state">
    <template v-if="kind === 'loading'">
      <view class="spinner" />
    </template>
    <template v-else>
      <!-- vuoto: biscotto M3 che ruota piano; errore: quadrifoglio fermo e neutro -->
      <view class="state-icon">
        <M3Shape
          :name="kind === 'empty' ? 'cookie9' : 'clover'"
          :size="104"
          :color="kind === 'empty' ? scheme.primaryContainer : scheme.surfaceContainerHigh"
          :spin="kind === 'empty' && !prefs.state.reduceMotion ? 28 : 0"
        />
        <view class="state-glyph">
          <Icon :name="icon ?? (kind === 'error' ? 'wifiOff' : 'note')" :size="36" :color="kind === 'empty' ? scheme.onPrimaryContainer : scheme.onSurfaceVariant" />
        </view>
      </view>
      <text class="state-title">{{ title ?? (kind === 'error' ? 'Qualcosa è andato storto' : 'Niente da mostrare') }}</text>
      <text v-if="message" class="state-msg">{{ message }}</text>
      <view v-if="kind === 'error'" class="row state-actions">
        <view class="state-btn m3s-md-round" :style="{ backgroundColor: scheme.primary }" @tap="emit('retry')"><text class="state-btn-t" :style="{ color: scheme.onPrimary }">Riprova</text></view>
        <view class="state-btn state-settings m3s-md-round" :style="{ backgroundColor: scheme.secondaryContainer }" @tap="router.push('/settings')"><text class="state-btn-t" :style="{ color: scheme.onSecondaryContainer }">Impostazioni</text></view>
      </view>
      <view v-else-if="action" class="row state-actions">
        <view class="state-btn m3s-md-round" :style="{ backgroundColor: scheme.primary }" @tap="emit('action')"><text class="state-btn-t" :style="{ color: scheme.onPrimary }">{{ action }}</text></view>
      </view>
    </template>
  </view>
</template>

<style>
.state {
  align-items: center;
  justify-content: center;
  padding: 64px 32px;
}
.state-icon {
  width: 104px;
  height: 104px;
  margin-bottom: 20px;
}
.state-glyph {
  position: absolute;
  left: 0;
  top: 0;
  width: 104px;
  height: 104px;
  align-items: center;
  justify-content: center;
}
.state-title {
  font-family: 'Deep Display';
  font-size: 24px;
  line-height: 28px;
  text-align: center;
}
.state-btn {
  height: 48px;
  padding: 0 24px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.22s cubic-bezier(0.2, 0, 0, 1), transform 0.22s cubic-bezier(0.2, 0, 0, 1);
}
.state-btn-t {
  font-size: 15px;
  font-weight: 600;
}
.state-msg {
  margin-top: 8px;
  max-width: 300px;
  font-size: 15px;
  line-height: 21px;
  color: var(--label-2);
  text-align: center;
}
.state-actions {
  margin-top: 20px;
}
.state-settings {
  margin-left: 12px;
}
.spinner {
  width: 30px;
  height: 30px;
  border-radius: 15px;
  border-width: 3px;
  border-style: solid;
  border-color: var(--hairline);
  border-top-color: var(--accent);
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
