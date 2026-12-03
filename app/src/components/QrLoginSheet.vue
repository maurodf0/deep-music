<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue-lynx'

import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { useAccountStore } from '../stores/account'
import { usePrefsStore } from '../stores/prefs'
import { useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'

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
  <BottomSheet :open="account.qrOpen" :z="92" panel-class="ql-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <text class="ql-title">Accedi con il telefono</text>
    <text class="ql-sub">Il computer riceve il tuo account YouTube Music e la tua musica, senza password.</text>

    <view class="ql-body">
      <view class="ql-qr">
        <image v-if="qr && state === 'waiting'" :src="qr" class="ql-qr-img" mode="aspectFit" />
        <view v-else-if="state === 'timeout' || state === 'error'" class="ql-qr-msg" @tap="newQr">
          <text class="ql-qr-msg-t">{{ state === 'timeout' ? 'Codice scaduto' : 'Non riesco a creare il codice' }}</text>
          <view class="ql-btn ql-btn--small" :style="{ backgroundColor: prefs.accent.colors[0] }">
            <text class="ql-btn-t" :style="{ color: prefs.onAccent }">Nuovo codice</text>
          </view>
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

    <text class="ql-note">Non hai ancora Deep sul telefono? Scaricala, accedi con Google e torna qui.</text>
    <view v-if="windowLogin" class="ql-btn ql-btn--ghost" @tap="withWindow">
      <text class="ql-btn-t">Accedi con Google in una finestra</text>
    </view>
  </BottomSheet>
</template>

<style>
.ql-sheet {
  padding-left: 24px;
  padding-right: 24px;
  background-image: linear-gradient(180deg, #1f1f28 0%, #141419 100%);
}
.ql-title {
  margin-top: 4px;
  font-size: 24px;
  font-weight: 800;
  color: #ffffff;
}
.ql-sub {
  margin-top: 6px;
  font-size: 14px;
  line-height: 20px;
  color: rgba(255, 255, 255, 0.7);
}
.ql-body {
  margin-top: 20px;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
}
.ql-qr {
  width: 236px;
  height: 236px;
  margin-right: 24px;
  margin-bottom: 12px;
  border-radius: 22px;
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
  font-size: 15px;
  font-weight: 700;
  color: #20202a;
  text-align: center;
}
.ql-steps {
  flex: 1;
  min-width: 220px;
}
.ql-step {
  margin-bottom: 14px;
  align-items: center;
}
.ql-num {
  width: 28px;
  height: 28px;
  border-radius: 14px;
  margin-right: 12px;
  align-items: center;
  justify-content: center;
}
.ql-num-t {
  font-size: 14px;
  font-weight: 800;
}
.ql-step-t {
  flex: 1;
  font-size: 15px;
  line-height: 21px;
  color: #ffffff;
}
.ql-note {
  margin-top: 6px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
}
.ql-btn {
  margin-top: 14px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
}
.ql-btn--small {
  height: 40px;
  margin-top: 12px;
  padding: 0 18px;
}
.ql-btn--ghost {
  background-color: rgba(255, 255, 255, 0.1);
}
.ql-btn-t {
  font-size: 15px;
  font-weight: 800;
  color: #ffffff;
}
</style>
