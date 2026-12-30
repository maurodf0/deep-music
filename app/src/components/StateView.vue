<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { usePrefsStore } from '../stores/prefs'
import { rgba } from '../utils/color'

import { useScheme } from '../composables/useSurface'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'
import type { IconName } from './icons'
import { friendlyError } from '../utils/errors'

/** Stati di caricamento / errore / vuoto, coerenti in tutta l'app. */
const props = withDefaults(
  defineProps<{
    kind: 'loading' | 'error' | 'empty'
    title?: string
    message?: string
    icon?: IconName
    /** pulsante principale per gli stati vuoti (es. "Cerca musica") */
    action?: string
    /** testo del pulsante di nuovo tentativo: dice cosa si ricarica (es. "Cerca di nuovo") */
    retryLabel?: string
  }>(),
  {},
)
const emit = defineEmits<{ (e: 'retry'): void; (e: 'action'): void }>()
const router = useRouter()
const prefs = usePrefsStore()
const scheme = useScheme()

/** errore spiegato: il testo tecnico non arriva mai sullo schermo */
const err = computed(() => (props.kind === 'error' ? friendlyError(props.message) : null))
const shownTitle = computed(() => {
  if (props.kind !== 'error') return props.title ?? 'Niente da mostrare'
  // offline o accesso scaduto: il titolo dice la causa; altrimenti quello della pagina
  return err.value!.action !== 'retry' ? err.value!.title : props.title ?? err.value!.title
})
const shownMessage = computed(() => (props.kind === 'error' ? err.value!.message : props.message))
const errIcon = computed<IconName>(() => (err.value?.action === 'login' ? 'user' : err.value?.action === 'offline' ? 'wifiOff' : 'refresh'))
const second = computed(() =>
  err.value?.action === 'offline'
    ? { label: 'Apri Scaricati', go: '/offline' }
    : err.value?.action === 'login'
      ? { label: 'Account', go: '/settings/account' }
      : null,
)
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
          <Icon :name="icon ?? (kind === 'error' ? errIcon : 'note')" :size="36" :color="kind === 'empty' ? scheme.onPrimaryContainer : scheme.onSurfaceVariant" />
        </view>
      </view>
      <text class="state-title">{{ shownTitle }}</text>
      <text v-if="shownMessage" class="state-msg">{{ shownMessage }}</text>
      <view v-if="kind === 'error'" class="row state-actions">
        <view class="state-btn m3s-md-round" :style="{ backgroundColor: scheme.primary }" @tap="emit('retry')"><text class="state-btn-t" :style="{ color: scheme.onPrimary }">{{ retryLabel ?? 'Riprova' }}</text></view>
        <view v-if="second" class="state-btn state-settings m3s-md-round" :style="{ backgroundColor: scheme.secondaryContainer }" @tap="router.push(second.go)"><text class="state-btn-t" :style="{ color: scheme.onSecondaryContainer }">{{ second.label }}</text></view>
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
  font-size: var(--fs-headline-s);
  line-height: 28px;
  text-align: center;
}
.state-btn {
  height: 48px;
  padding: 0 24px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.state-btn-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.state-msg {
  margin-top: 8px;
  max-width: 300px;
  font-size: var(--fs-body-l);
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
