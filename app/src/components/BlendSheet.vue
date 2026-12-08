<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { safeAreaBottom } from '../config'
import { useBlendStore } from '../stores/blend'
import { usePrefsStore } from '../stores/prefs'
import { prettyCode } from '../stores/together'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Foglio «Mix con un amico»: crea un codice da mandare oppure inserisce
 * quello ricevuto. Quando entrambi hanno mandato i propri gusti, Deep crea
 * la playlist «Mix con …» in Libreria.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const blend = useBlendStore()
const router = useRouter()
const bottom = safeAreaBottom()

const code = ref('')
const codeOk = computed(() => code.value.replace(/[^a-zA-Z0-9]/g, '').length === 10)
watch(
  () => ui.blendOpen,
  (open) => {
    if (!open) return
    blend.error = ''
    blend.lastMix = null
    if (ui.blendCode) {
      code.value = prettyCode(ui.blendCode.toUpperCase().replace(/[^A-Z0-9]/g, ''))
      ui.blendCode = ''
      // dal link: il mix si crea subito
      if (blend.hasTaste() && codeOk.value) void blend.join(code.value)
    }
  },
)
const pretty = computed(() => prettyCode(blend.pending?.code ?? ''))
const enough = computed(() => blend.hasTaste())

function close() {
  ui.blendOpen = false
}
function join() {
  if (codeOk.value) void blend.join(code.value)
}
function openMix() {
  const id = blend.lastMix?.id
  close()
  if (id) void router.push(`/local/${id}`)
}
</script>

<template>
  <BottomSheet :open="ui.blendOpen" :z="87" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="row bl-head">
      <view class="dk-badge bl-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="together" :size="26" :color="prefs.onAccent" />
      </view>
      <view class="fill">
        <text class="dk-title bl-title">Mix con un amico</text>
        <text class="dk-sub bl-sub">Una playlist con i gusti di tutti e due</text>
      </view>
    </view>

    <!-- mix pronto -->
    <view v-if="blend.lastMix" class="bl-done">
      <text class="bl-aff-k">AFFINITÀ</text>
      <text class="bl-aff">{{ blend.lastMix.affinity }}%</text>
      <text class="dk-sub">«{{ blend.lastMix.name }}» è in Libreria</text>
      <view class="dk-actions">
        <M3Button label="Apri il mix" icon="play" size="md" block @tap="openMix" />
      </view>
    </view>

    <!-- servono un po' di ascolti -->
    <view v-else-if="!enough" class="bl-body">
      <text class="dk-sub">Ascolta ancora un po' di musica su Deep: il mix si basa sui tuoi brani più ascoltati.</text>
      <view class="dk-actions">
        <M3Button label="Ho capito" variant="tonal" size="md" block @tap="close" />
      </view>
    </view>

    <!-- codice creato: in attesa dell'amico -->
    <view v-else-if="blend.pending" class="bl-body dk-center">
      <view class="dk-code"><text class="dk-code-t">{{ pretty }}</text></view>
      <text class="dk-sub bl-wait">Manda il codice al tuo amico. Quando lo inserisce, il mix compare in Libreria anche se hai chiuso l'app.</text>
      <view class="dk-actions">
        <M3Button label="Annulla" variant="text" size="md" @tap="blend.cancel()" />
        <view class="dk-gap" />
        <M3Button label="Invia il codice" icon="share" size="md" @tap="blend.invite()" />
      </view>
    </view>

    <!-- inizio: crea o inserisci -->
    <view v-else class="bl-body">
      <M3Button :label="blend.busy ? 'Un attimo…' : 'Crea un codice da mandare'" icon="plus" size="md" block @tap="!blend.busy && blend.create()" />
      <view class="row bl-or">
        <view class="bl-or-line" />
        <text class="bl-or-t">oppure inserisci quello ricevuto</text>
        <view class="bl-or-line" />
      </view>
      <view class="row bl-join">
        <view class="fill">
          <input
            class="bl-input"
            :value="code"
            placeholder="ABCDE-FGHJK"
            :maxlength="11"
            confirm-type="go"
            @input="(e: any) => (code = e.detail.value)"
            @confirm="join"
          />
        </view>
        <view class="bl-join-btn" :style="codeOk ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="join" :accessibility-element="true" :accessibility-label="iconLabel('chevronRight')">
          <Icon name="chevronRight" :size="22" :color="codeOk ? prefs.onAccent : 'rgba(255,255,255,0.4)'" />
        </view>
      </view>
      <text v-if="blend.busy" class="dk-sub">Creo il mix…</text>
    </view>

    <text v-if="blend.error" class="bl-err">{{ blend.error }}</text>
    <text v-if="!blend.lastMix" class="bl-note">Vengono scambiati solo i titoli dei brani più ascoltati, cifrati: senza il codice nessuno può leggerli.</text>
  </BottomSheet>
</template>

<style>
.bl-head {
  align-items: center;
  margin-bottom: 18px;
}
.bl-badge {
  margin-right: 16px;
}
.bl-title {
  margin-top: 0;
  font-size: var(--fs-headline-s);
}
.bl-sub {
  margin-top: 2px;
}
.bl-body {
  margin-top: 4px;
}
.bl-wait {
  margin-top: 14px;
}
.bl-or {
  align-items: center;
  margin: 18px 0 14px 0;
}
.bl-or-line {
  flex: 1;
  height: 1px;
  background-color: var(--md-surface-container-highest);
}
.bl-or-t {
  margin: 0 12px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.-join {
  align-items: center;
}
.bl-input {
  height: 50px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-title-m);
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.bl-join-btn {
  width: 48px;
  height: 48px;
  margin-left: 8px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.bl-done {
  align-items: center;
  margin-top: 6px;
}
.bl-aff-k {
  font-size: var(--fs-label-s);
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--label-2);
}
.bl-aff {
  font-family: 'Deep Display';
  font-size: 64px;
  color: var(--label);
}
.bl-err {
  margin-top: 12px;
  font-size: var(--fs-body-m);
  color: var(--md-error);
}
.bl-note {
  margin-top: 16px;
  font-size: var(--fs-label-m);
  line-height: 17px;
  color: var(--label-3);
}
</style>
