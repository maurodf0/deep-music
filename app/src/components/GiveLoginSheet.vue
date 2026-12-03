<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { useAccountStore } from '../stores/account'
import { usePrefsStore } from '../stores/prefs'
import { useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'

/**
 * Il telefono ha inquadrato il QR di accesso di un computer: con «Consenti»
 * gli consegna l'accesso a YouTube Music e la sincronizzazione (cifrati per
 * quel computer soltanto, vedi bridge/src/loginlink.ts).
 */
const ui = useUiStore()
const account = useAccountStore()
const sync = useSyncStore()
const prefs = usePrefsStore()
const bottom = safeAreaBottom()
const busy = ref(false)
const req = computed(() => ui.giveLogin)
const target = computed(() => req.value?.name || 'il computer')

async function allow() {
  const r = req.value
  if (!r || busy.value) return
  busy.value = true
  try {
    const res = await api.login.give(r.code, r.pk).catch(() => ({ ok: false, error: 'Invio non riuscito, riprova' }))
    if (res.ok) {
      ui.giveLogin = null
      ui.showToast(`Fatto: ${target.value} ora ha il tuo account`)
    } else ui.showToast(res.error || 'Non riuscito')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BottomSheet :open="!!req" :z="93" panel-class="gl-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="ui.giveLogin = null">
    <text class="gl-emoji">💻</text>
    <text class="gl-title">Accedere su {{ target }}?</text>
    <template v-if="account.loggedIn">
      <text class="gl-sub">
        {{ target }} riceverà il tuo accesso a YouTube Music{{ sync.configured ? ', la libreria e le statistiche' : '' }}. Consenti solo se il codice
        che hai inquadrato è sul tuo schermo.
      </text>
      <view class="row gl-actions">
        <view class="gl-btn gl-btn--ghost" @tap="ui.giveLogin = null"><text class="gl-btn-t">Annulla</text></view>
        <view class="gl-btn" :style="{ backgroundColor: prefs.accent.colors[0] }" @tap="allow">
          <text class="gl-btn-t" :style="{ color: prefs.onAccent }">{{ busy ? 'Invio…' : 'Consenti' }}</text>
        </view>
      </view>
    </template>
    <template v-else>
      <text class="gl-sub">Prima accedi a YouTube Music su questo telefono: subito dopo qui compare «Consenti», senza inquadrare di nuovo il codice.</text>
      <view class="row gl-actions">
        <view class="gl-btn" :style="{ backgroundColor: prefs.accent.colors[0] }" @tap="account.login()">
          <text class="gl-btn-t" :style="{ color: prefs.onAccent }">Accedi con Google</text>
        </view>
      </view>
    </template>
  </BottomSheet>
</template>

<style>
.gl-sheet {
  padding-left: 22px;
  padding-right: 22px;
  align-items: center;
  background-image: linear-gradient(180deg, #1f1f28 0%, #141419 100%);
}
.gl-emoji {
  margin-top: 6px;
  font-size: 42px;
}
.gl-title {
  margin-top: 10px;
  font-size: 21px;
  font-weight: 800;
  color: #ffffff;
  text-align: center;
}
.gl-sub {
  margin-top: 8px;
  font-size: 14px;
  line-height: 20px;
  color: rgba(255, 255, 255, 0.7);
  text-align: center;
}
.gl-actions {
  margin-top: 22px;
  align-self: stretch;
}
.gl-btn {
  flex: 1;
  height: 50px;
  margin: 0 5px;
  border-radius: 25px;
  align-items: center;
  justify-content: center;
}
.gl-btn--ghost {
  background-color: rgba(255, 255, 255, 0.1);
}
.gl-btn-t {
  font-size: 16px;
  font-weight: 800;
  color: #ffffff;
}
</style>
