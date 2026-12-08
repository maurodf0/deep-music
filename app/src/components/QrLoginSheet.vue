<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue-lynx'

import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { useAccountStore } from '../stores/account'
import { usePrefsStore } from '../stores/prefs'
import { useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'

/**
 * Accesso sul computer con il telefono (come WhatsApp Web): QR da inquadrare
 * con la fotocamera del telefono dove Deep ha già l'accesso. Vedi
 * bridge/src/loginlink.ts.
 */
const account = useAccountStore()
const prefs = usePrefsStore()
const sync = useSyncStore()
const ui = useUiStore()
const bottom = safeAreaBottom()

const qr = ref('')
const state = ref<'loading' | 'waiting' | 'timeout' | 'error'>('loading')
let timer: ReturnType<typeof setInterval> | null = null

function stopPolling() {
  if (timer) clearInterval(timer)
  timer = null
}

async function newQr() {
  stopPolling()
  state.value = 'loading'
  qr.value = ''
  try {
    const r = await api.login.qr()
    qr.value = r.qr ?? ''
    state.value = 'waiting'
    timer = setInterval(poll, 2000)
  } catch {
    state.value = 'error'
  }
}

async function poll() {
  const r = await api.login.status().catch(() => null)
  if (!r || !account.qrOpen) return
  if (r.state === 'done') {
    stopPolling()
    const from = 'from' in r ? r.from : ''
    await account.qrFinished(true)
    void sync.refresh()
    ui.showToast(from ? `Fatto: accesso ricevuto da ${from}` : 'Accesso eseguito')
  } else if (r.state === 'timeout' || r.state === 'none') {
    stopPolling()
    state.value = 'timeout'
  }
}

watch(
  () => account.qrOpen,
  (open) => {
    if (open) void newQr()
    else stopPolling()
  },
  { immediate: true },
)
onUnmounted(stopPolling)

function close() {
  stopPolling()
  void api.login.cancel().catch(() => undefined)
  void account.qrFinished(false)
}

async function withWindow() {
  stopPolling()
  void api.login.cancel().catch(() => undefined)
  const ok = await account.loginWindow()
  await account.qrFinished(ok)
}

/** su Windows Google blocca l'accesso nelle finestre delle app: lì solo il QR */
const windowLogin = account.canWindowLogin() && !(typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent ?? ''))

const STEPS = ['Apri la fotocamera del telefono dove usi Deep', 'Inquadra questo codice e tocca il link che compare', 'Su Deep tocca «Consenti»: fatto']
</script>

<template>
  <BottomSheet :open="account.qrOpen" :z="92" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="row ql-head">
      <view class="dk-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="qr" :size="28" :color="prefs.onAccent" />
      </view>
      <view class="fill ql-head-text">
        <text class="dk-title ql-title">Accedi con il telefono</text>
        <text class="dk-sub">Il computer riceve il tuo account YouTube Music e la tua musica, senza password.</text>
      </view>
    </view>

    <view class="ql-body">
      <view class="ql-qr">
        <image v-if="qr && state === 'waiting'" :src="qr" class="ql-qr-img" mode="aspectFit" />
        <view v-else-if="state === 'timeout' || state === 'error'" class="ql-qr-msg">
          <text class="ql-qr-msg-t">{{ state === 'timeout' ? 'Codice scaduto' : 'Non riesco a creare il codice' }}</text>
          <M3Button class="ql-retry" label="Nuovo codice" icon="refresh" size="sm" @tap="newQr" />
        </view>
        <text v-else class="ql-qr-msg-t">Preparo il codice…</text>
      </view>
      <view class="ql-steps">
        <view v-for="(s, i) in STEPS" :key="i" class="row ql-step">
          <view class="ql-num" :style="{ backgroundColor: prefs.accent.colors[0] }">
            <text class="ql-num-t" :style="{ color: prefs.onAccent }">{{ i + 1 }}</text>
          </view>
          <text class="ql-step-t">{{ s }}</text>
        </view>
      </view>
    </view>

    <text class="set-help">Non hai ancora Deep sul telefono? Scaricala, accedi con Google e torna qui.</text>
    <view v-if="windowLogin" class="dk-actions">
      <M3Button label="Accedi con Google in una finestra" variant="tonal" size="md" @tap="withWindow" />
    </view>
  </BottomSheet>
</template>

<style>
.ql-head {
  align-items: center;
}
.ql-head-text {
  margin-left: 16px;
}
.ql-title {
  margin-top: 0;
}
.ql-body {
  margin-top: 22px;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
}
.ql-qr {
  width: 236px;
  height: 236px;
  margin-right: 28px;
  margin-bottom: 12px;
  border-radius: var(--shape-card);
  background-color: #ffffff;
  align-items: center;
  justify-content: center;
}
.ql-qr-img {
  width: 216px;
  height: 216px;
}
.ql-qr-msg {
  align-items: center;
}
.ql-qr-msg-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: #20202a;
  text-align: center;
}
.ql-retry {
  margin-top: 12px;
}
.ql-steps {
  flex: 1;
  min-width: 220px;
}
.ql-step {
  margin-bottom: 16px;
  align-items: center;
}
.ql-num {
  width: 30px;
  height: 30px;
  border-radius: 15px;
  margin-right: 14px;
  align-items: center;
  justify-content: center;
}
.ql-num-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.ql-step-t {
  flex: 1;
  font-size: var(--fs-body-l);
  line-height: 22px;
  color: var(--label);
}
</style>
