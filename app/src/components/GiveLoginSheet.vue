<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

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
const error = ref('')
const req = computed(() => ui.giveLogin)
const target = computed(() => req.value?.name || 'il computer')

async function allow() {
  const r = req.value
  if (!r || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const res = await api.login.give(r.code, r.pk).catch(() => ({ ok: false, error: 'Invio non riuscito: controlla la connessione e riprova' }))
    if (res.ok) {
      ui.giveLogin = null
      ui.showToast(`Fatto: ${target.value} ora ha il tuo account`)
    } else error.value = res.error || 'Non riuscito, riprova'
  } finally {
    busy.value = false
  }
}
function close() {
  ui.giveLogin = null
  error.value = ''
}
</script>

<template>
  <BottomSheet :open="!!req" :z="93" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="dk-center">
      <view class="dk-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="desktop" :size="28" :color="prefs.onAccent" />
      </view>
      <text class="dk-title">Accedere su {{ target }}?</text>
      <template v-if="account.loggedIn">
        <text class="dk-sub">
          {{ target }} riceverà il tuo accesso a YouTube Music{{ sync.configured ? ', la libreria e le statistiche' : '' }}. Consenti solo se il codice
          che hai inquadrato è sul tuo schermo.
        </text>
        <text v-if="error" class="dk-sub gl-err">{{ error }}</text>
        <view class="dk-actions">
          <M3Button label="Annulla" variant="tonal" size="md" @tap="close" />
          <view class="dk-gap" />
          <M3Button :label="busy ? 'Invio…' : 'Consenti'" size="md" :disabled="busy" @tap="allow" />
        </view>
      </template>
      <template v-else>
        <text class="dk-sub">Prima accedi a YouTube Music su questo telefono: subito dopo qui compare «Consenti», senza inquadrare di nuovo il codice.</text>
        <view class="dk-actions">
          <M3Button :label="account.busy ? 'Accesso…' : 'Accedi con Google'" size="md" @tap="account.login()" />
        </view>
      </template>
    </view>
  </BottomSheet>
</template>

<style>
.gl-err {
  color: var(--md-error);
}
</style>
