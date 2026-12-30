<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { keyboard, safeAreaBottom, safeAreaTop, screenHeight } from '../config'
import { blockSheetDrag } from '../composables/sheetDrag'
import { useCastStore } from '../stores/cast'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { prettyCode, REACTIONS, useTogetherStore } from '../stores/together'
import { useUiStore } from '../stores/ui'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Foglio «Ascolta insieme»: avvia una sessione o entra con un codice; a
 * sessione aperta mostra il codice da condividere, chi c'è e le reazioni.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const player = usePlayerStore()
const together = useTogetherStore()
const cast = useCastStore()
/** Chromecast: si chiude il foglio e si apre la scelta del dispositivo nel player */
function openCast() {
  ui.togetherOpen = false
  ui.openNowPlaying()
  setTimeout(() => cast.openPicker(), 350)
}
const castSub = computed(() => {
  if (cast.casting) return together.isHost ? `Su ${cast.device ?? 'TV'}: gli altri ascoltano dal telefono` : `Ascolti su ${cast.device ?? 'TV'}`
  return together.isHost ? 'Tutti sentono la musica, anche chi è con te in stanza' : 'Ascolta su una TV o un altoparlante'
})
const bottom = safeAreaBottom()
/** sessione aperta: quello che non sta nello schermo (QR, richieste, chat) scorre, l'intestazione resta ferma */
const bodyMax = computed(() => Math.max(200, screenHeight() - keyboard.h - safeAreaTop() - bottom - 130))

const code = ref('')
const name = ref('')
const codeOk = computed(() => code.value.replace(/[^a-zA-Z0-9]/g, '').length === 10)
/** aperto da un link d'invito: si entra da soli, senza scrivere il codice */
const joining = ref(false)
watch(
  () => [ui.togetherOpen, ui.togetherCode] as const,
  async ([open, invite]) => {
    if (!open) {
      joining.value = false
      return
    }
    name.value = prefs.state.togetherName || together.myName()
    if (!invite) {
      if (!together.active) void together.resume()
      return
    }
    const clean = invite.toUpperCase().replace(/[^A-Z0-9]/g, '')
    code.value = prettyCode(clean)
    ui.togetherCode = ''
    // già dentro questa sessione: niente da fare
    if (together.active && together.status.code === clean) return
    joining.value = true
    await together.join(clean)
    if (together.active) joining.value = false
  },
  { immediate: true },
)
const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
const accent = computed(() => prefs.accent.colors[0])
const onAccent = computed(() => prefs.onAccent)
const pretty = computed(() => prettyCode(together.status.code))
const title = computed(() => {
  if (!together.active) return 'Ascolta insieme'
  return together.isHost ? 'Conduci tu' : `Con ${together.host?.name ?? '…'}`
})
const sub = computed(() => {
  if (!together.active) return 'La stessa musica nello stesso istante, ognuno dal suo telefono, anche lontani'
  if (!together.status.connected) return 'Mi ricollego…'
  return together.isHost ? 'Gli altri sentono quello che suoni tu, al secondo' : 'Segui la musica di chi conduce: proponi brani dal menu ⋯'
})

function openParty() {
  saveName()
  if (!player.current && !together.active) {
    ui.showToast('Fai partire un brano, poi mostra il QR')
    return
  }
  void together.openParty()
}
function saveName() {
  prefs.state.togetherName = name.value.trim().slice(0, 30)
}
function start() {
  saveName()
  if (!player.current) {
    ui.showToast('Fai partire un brano, poi avvia la sessione')
    return
  }
  void together.start()
}
async function join() {
  saveName()
  if (!codeOk.value || together.busy) return
  await together.join(code.value)
  if (together.active) joining.value = false
}
const msg = ref('')
function sendMsg() {
  together.say(msg.value)
  msg.value = ''
}
function initial(n: string) {
  return (n.trim()[0] ?? '?').toUpperCase()
}
const HUES = ['#7dd3fc', '#f9a8d4', '#fcd34d', '#86efac', '#c4b5fd', '#fdba74']
const hue = (id: string) => HUES[[...id].reduce((a, c, i) => a + c.charCodeAt(0) * (i + 1), 0) % HUES.length]
</script>

<template>
  <BottomSheet :open="ui.togetherOpen" :z="87" panel-class="tg-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="ui.togetherOpen = false">
    <view class="row tg-head">
      <view class="tg-logo" :style="{ backgroundColor: accent }"><Icon name="together" :size="22" :color="onAccent" /></view>
      <view class="fill">
        <text class="tg-title">{{ title }}</text>
        <text class="tg-sub">{{ sub }}</text>
      </view>
    </view>

    <!-- arrivato da un invito: entra da solo -->
    <view v-if="!together.active && joining" class="tg-body tg-joining">
      <text class="tg-joining-t">{{ together.busy ? 'Entro nella sessione…' : 'Non sono riuscito a entrare' }}</text>
      <text v-if="together.error" class="tg-err">{{ together.error }}</text>
      <view v-if="!together.busy" class="row tg-actions">
        <view class="tg-act" :style="{ backgroundColor: accent }" @tap="join">
          <Icon name="refresh" :size="18" :color="onAccent" />
          <text class="tg-act-t" :style="{ color: onAccent }">Riprova</text>
        </view>
        <view class="tg-act tg-act--ghost" @tap="joining = false">
          <text class="tg-act-t">Indietro</text>
        </view>
      </view>
    </view>

    <!-- nessuna sessione: entra con un codice o avviane una -->
    <view v-else-if="!together.active" class="tg-body">
      <text class="tg-label">Il tuo nome</text>
      <input class="tg-input" :value="name" placeholder="Come ti vedono gli altri" :maxlength="30" @input="(e: any) => (name = e.detail.value)" @blur="saveName" />

      <text class="tg-label tg-label--gap">Hai ricevuto un codice?</text>
      <view>
        <input
          class="tg-input tg-code-in"
          :value="code"
          placeholder="ABCDE-FGHJK"
          :maxlength="11"
          confirm-type="go"
          @input="(e: any) => (code = e.detail.value)"
          @confirm="join"
        />
      </view>
      <view class="tg-cta" :class="{ 'tg-cta--busy': together.busy, 'tg-cta--off': !codeOk }" :style="codeOk ? { backgroundColor: accent } : undefined" @tap="join">
        <Icon name="together" :size="20" :color="codeOk ? onAccent : 'rgba(255,255,255,0.45)'" />
        <text class="tg-cta-t" :style="{ color: codeOk ? onAccent : 'rgba(255,255,255,0.45)' }">{{ together.busy ? 'Un attimo…' : 'Entra nella sessione' }}</text>
      </view>
      <text v-if="together.error" class="tg-err">{{ together.error }}</text>

      <view class="row tg-or">
        <view class="tg-or-line" />
        <text class="tg-or-t">oppure fai ascoltare tu</text>
        <view class="tg-or-line" />
      </view>
      <view class="tg-cta tg-cta--ghost" :class="{ 'tg-cta--busy': together.busy }" @tap="!together.busy && start()">
        <Icon name="play" :size="20" color="#ffffff" />
        <text class="tg-cta-t">Avvia una nuova sessione</text>
      </view>
      <view class="tg-cta tg-cta--ghost tg-cta--next" :class="{ 'tg-cta--busy': together.busy }" @tap="!together.busy && openParty()">
        <Icon name="qr" :size="20" color="#ffffff" />
        <text class="tg-cta-t">Serata con gli amici</text>
        <view class="tg-beta"><text class="tg-beta-t">Beta</text></view>
      </view>
      <text class="tg-note">I messaggi passano cifrati da un relay pubblico (ntfy.sh): senza il codice nessuno può leggerli o entrare.</text>
    </view>

    <!-- sessione aperta -->
    <scroll-view v-else class="tg-body" scroll-orientation="vertical" :style="{ maxHeight: `${bodyMax}px` }" @touchstart="blockSheetDrag">
      <!-- amici dal web: chiedono un brano, tu lo approvi con un tocco -->
      <view v-if="together.requests.length" class="tg-reqs">
        <text class="tg-label">Richieste · {{ together.requests.length }}</text>
        <view v-for="r in together.requests" :key="r.id" class="row tg-next">
          <Artwork :src="thumb(r.id)" :size="44" :seed="r.id" :radius="8" />
          <view class="fill tg-next-text">
            <text class="tg-next-t" text-maxline="1">{{ r.track.title }}</text>
            <text class="tg-next-a" text-maxline="1">{{ r.track.artists?.[0]?.name ?? '' }} · {{ r.name }}</text>
          </view>
          <view class="tg-req-b" :style="{ backgroundColor: accent }" @tap="together.answer(r.id, true)" :accessibility-element="true" accessibility-label="Aggiungi alla coda"><Icon name="plus" :size="20" :color="onAccent" /></view>
          <view class="tg-req-b tg-req-b--no" @tap="together.answer(r.id, false)" :accessibility-element="true" accessibility-label="Rifiuta"><Icon name="close" :size="20" color="#ffffff" /></view>
        </view>
      </view>
      <view v-if="together.qr && together.isHost" class="tg-qr-card">
        <image :src="together.qr" class="tg-qr-img" mode="aspectFit" />
        <text class="tg-qr-t">Fai inquadrare questo QR agli amici</text>
        <text class="tg-qr-s">Cercano un brano dal loro telefono, anche senza l’app. Tu approvi con un tocco.</text>
        <view class="row tg-qr-beta">
          <view class="tg-beta tg-beta--first"><text class="tg-beta-t">Beta</text></view>
          <text class="tg-qr-beta-t">Funzione in prova: qualcosa può non andare.</text>
        </view>
      </view>
      <!-- con il QR in vista il codice non serve: è già nel link -->
      <view v-if="!together.qr" class="tg-code-card" @tap="together.copyCode()">
        <text class="tg-code-k">CODICE</text>
        <text class="tg-code">{{ pretty }}</text>
      </view>
      <view v-if="!together.qr" class="row tg-actions">
        <view class="tg-act" :style="{ backgroundColor: accent }" @tap="together.invite()">
          <Icon name="share" :size="18" :color="onAccent" />
          <text class="tg-act-t" :style="{ color: onAccent }">Invita</text>
        </view>
        <view class="tg-act tg-act--ghost" @tap="together.copyCode()">
          <Icon name="link" :size="18" color="#ffffff" />
          <text class="tg-act-t">Copia codice</text>
        </view>
      </view>
      <view v-if="together.isHost" class="tg-cta tg-cta--ghost tg-cta--next tg-cta--tight" @tap="together.qr ? (together.qr = '') : openParty()">
        <Icon name="qr" :size="20" color="#ffffff" />
        <text class="tg-cta-t">{{ together.qr ? 'Nascondi il QR' : 'QR per gli amici' }}</text>
        <view v-if="!together.qr" class="tg-beta"><text class="tg-beta-t">Beta</text></view>
      </view>

      <text class="tg-label">{{ together.status.party ? 'Alla serata' : 'In ascolto' }} · {{ together.people.length }}</text>
      <scroll-view scroll-orientation="horizontal" class="tg-people" @touchstart="blockSheetDrag">
        <view v-for="p in together.people" :key="p.id" class="tg-person">
          <view class="tg-avatar" :style="{ backgroundColor: hue(p.id) }">
            <text class="tg-avatar-t">{{ initial(p.name) }}</text>
            <view v-if="p.role === 'host'" class="tg-crown" :style="{ backgroundColor: accent }"><Icon name="play" :size="9" :color="onAccent" /></view>
          </view>
          <text class="tg-person-n" text-maxline="1">{{ p.me ? 'Tu' : p.name }}</text>
        </view>
        <view v-if="together.people.length < 2" class="tg-person">
          <view class="tg-avatar tg-avatar--empty"><Icon name="plus" :size="20" color="rgba(255,255,255,0.5)" /></view>
          <text class="tg-person-n">Invita</text>
        </view>
      </scroll-view>

      <view v-if="cast.available" class="row tg-cast" @tap="openCast">
        <view class="tg-cast-ic" :style="cast.casting ? { backgroundColor: accent } : undefined">
          <Icon :name="cast.casting ? 'castOn' : 'cast'" :size="20" :color="cast.casting ? onAccent : '#ffffff'" />
        </view>
        <view class="fill">
          <text class="tg-cast-t">{{ cast.casting ? 'Stai trasmettendo' : 'Trasmetti su TV o altoparlante' }}</text>
          <text class="tg-cast-s" text-maxline="2">{{ castSub }}</text>
        </view>
        <Icon name="chevronRight" :size="20" color="rgba(255,255,255,0.5)" />
      </view>

      <view v-if="together.upNext.length">
        <text class="tg-label">Coda condivisa</text>
        <view v-for="nx in together.upNext" :key="nx.id" class="row tg-next">
          <Artwork :src="thumb(nx.id)" :size="40" :seed="nx.id" :radius="8" />
          <view class="fill tg-next-text">
            <text class="tg-next-t" text-maxline="1">{{ nx.title }}</text>
            <text class="tg-next-a" text-maxline="1">{{ nx.artist }}{{ nx.by ? ` · proposto da ${nx.by}` : '' }}</text>
          </view>
        </view>
      </view>

      <text class="tg-label">Chat</text>
      <view v-for="m in together.chat.slice(-5)" :key="m.id" class="tg-msg" :class="{ 'tg-msg--me': m.mine }">
        <text class="tg-msg-n">{{ m.name }}</text>
        <text class="tg-msg-t">{{ m.text }}</text>
      </view>
      <view class="row tg-say">
        <input class="tg-input fill" :value="msg" placeholder="Scrivi a tutti…" :maxlength="140" confirm-type="send" @input="(e: any) => (msg = e.detail.value)" @confirm="sendMsg" />
        <view class="tg-say-btn" :style="{ backgroundColor: accent }" @tap="sendMsg" :accessibility-element="true" :accessibility-label="iconLabel('chevronRight')"><Icon name="chevronRight" :size="20" :color="onAccent" /></view>
      </view>

      <text class="tg-label">Reazioni</text>
      <view class="row tg-reacts">
        <view v-for="r in REACTIONS" :key="r" class="tg-react" @tap="together.react(r)">
          <text class="tg-react-t">{{ r }}</text>
        </view>
      </view>

      <view class="tg-leave" @tap="together.leave()">
        <text class="tg-leave-t">{{ together.isHost ? 'Termina la sessione per tutti' : 'Esci dalla sessione' }}</text>
      </view>
    </scroll-view>
  </BottomSheet>
</template>

<style>
.tg-input::placeholder {
  color: var(--md-on-surface-variant);
}
.tg-sheet {
  padding-left: 20px;
  padding-right: 20px;
  background-color: var(--md-surface-container-low);
}
.tg-head {
  align-items: center;
}
.tg-logo {
  width: 46px;
  height: 46px;
  border-radius: var(--shape-l);
  margin-right: 14px;
  align-items: center;
  justify-content: center;
}
.tg-title {
  font-size: var(--fs-title-l);
  font-weight: 800;
  color: var(--md-on-surface);
}
.tg-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 19px;
  color: var(--md-on-surface-variant);
}
.tg-body {
  margin-top: 18px;
}
.tg-label {
  margin-top: 6px;
  margin-bottom: 8px;
  font-size: var(--fs-label-m);
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--md-on-surface-variant);
}
.tg-input {
  height: 50px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.tg-cta {
  margin-top: 16px;
  height: 54px;
  border-radius: 27px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
}
.tg-cta--off {
  background-color: var(--md-surface-container-highest);
}
.tg-cta--ghost {
  border-width: 1px;
  border-style: solid;
  border-color: var(--md-outline-variant);
}
.tg-cta--next {
  margin-top: 10px;
}
.tg-cta--tight {
  margin-top: 0;
  margin-bottom: 14px;
}
.tg-reqs {
  margin-bottom: 12px;
}
.tg-req-b {
  width: 40px;
  height: 40px;
  margin-left: 8px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.tg-req-b--no {
  background-color: var(--md-surface-container-highest);
}
.tg-qr-card {
  align-items: center;
  margin-bottom: 14px;
  padding: 20px 20px 18px 20px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-highest);
}
.tg-qr-img {
  width: 220px;
  height: 220px;
  border-radius: var(--shape-l);
  background-color: #ffffff;
}
.tg-beta {
  margin-left: 10px;
  height: 22px;
  padding: 0 9px;
  border-radius: 11px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-secondary-container);
}
.tg-beta--first {
  margin-left: 0;
}
.tg-beta-t {
  font-size: var(--fs-label-m);
  font-weight: 700;
  color: var(--md-on-secondary-container);
}
.tg-qr-beta {
  margin-top: 14px;
  align-items: center;
}
.tg-qr-beta-t {
  margin-left: 8px;
  font-size: var(--fs-body-s);
  color: var(--md-on-surface-variant);
}
.tg-qr-t {
  margin-top: 16px;
  font-size: var(--fs-body-l);
  font-weight: 700;
  color: var(--md-on-surface);
}
.tg-qr-s {
  margin-top: 4px;
  text-align: center;
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--md-on-surface-variant);
}
.tg-label--gap {
  margin-top: 20px;
}
.tg-joining {
  align-items: center;
  padding: 18px 0 6px 0;
}
.tg-joining-t {
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.tg-cta--busy {
  opacity: 0.7;
}
.tg-cta-t {
  margin-left: 10px;
  color: var(--md-on-surface);
  font-size: var(--fs-body-l);
  font-weight: 800;
}
.tg-or {
  margin: 22px 0 14px 0;
  align-items: center;
}
.tg-or-line {
  flex: 1;
  height: 1px;
  background-color: var(--md-surface-container-highest);
}
.tg-or-t {
  margin: 0 12px;
  font-size: var(--fs-body-s);
  color: var(--md-on-surface-variant);
}
.tg-join {
  position: relative;
}
.tg-code-in {
  font-size: var(--fs-title-m);
  font-weight: 800;
  letter-spacing: 2px;
}
.tg-join-btn {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.tg-err {
  margin-top: 10px;
  font-size: var(--fs-body-s);
  color: var(--md-error);
}
.tg-note {
  margin-top: 16px;
  font-size: var(--fs-label-m);
  line-height: 17px;
  color: var(--md-on-surface-variant);
}
.tg-code-card {
  align-items: center;
  padding: 18px 0 20px 0;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-highest);
}
.tg-code-k {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 3px;
  color: var(--md-on-surface-variant);
}
.tg-code {
  margin-top: 6px;
  font-size: var(--fs-headline-l);
  font-weight: 800;
  letter-spacing: 3px;
  color: var(--md-on-surface);
}
.tg-cast {
  align-items: center;
  margin: 6px 0 14px 0;
  padding: 12px 14px;
  border-radius: var(--shape-l);
  background-color: var(--md-surface-container-highest);
}
.tg-cast-ic {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  margin-right: 12px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.1);
}
.tg-cast-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.tg-cast-s {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.tg-actions {
  margin-top: 12px;
  margin-bottom: 14px;
}
.tg-act {
  flex: 1;
  height: 46px;
  border-radius: 23px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
}
.tg-act--ghost {
  margin-left: 10px;
  background-color: var(--md-surface-container-highest);
}
.tg-act-t {
  margin-left: 8px;
  font-size: var(--fs-body-l);
  font-weight: 700;
  color: var(--md-on-surface);
}
.tg-people {
  height: 84px;
  flex-direction: row;
}
.tg-person {
  width: 64px;
  margin-right: 10px;
  align-items: center;
}
.tg-avatar {
  width: 54px;
  height: 54px;
  border-radius: 27px;
  align-items: center;
  justify-content: center;
}
.tg-avatar--empty {
  border-width: 1.5px;
  border-style: dashed;
  border-color: var(--md-outline-variant);
}
.tg-avatar-t {
  font-size: var(--fs-title-l);
  font-weight: 800;
  color: #14141a;
}
.tg-crown {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 20px;
  height: 20px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
  border-width: 2px;
  border-style: solid;
  border-color: #1a1a22;
}
.tg-person-n {
  margin-top: 6px;
  font-size: var(--fs-label-m);
  color: var(--md-on-surface-variant);
}
.tg-reacts {
  justify-content: space-between;
}
.tg-react {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.tg-react-t {
  font-size: var(--fs-headline-s);
}
.tg-leave {
  margin-top: 20px;
  height: 46px;
  border-radius: 23px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255, 180, 171, 0.4);
}
.tg-leave-t {
  font-size: var(--fs-body-m);
  font-weight: 700;
  color: var(--md-error);
}
.tg-next {
  align-items: center;
  margin-bottom: 10px;
}
.tg-next-n {
  width: 22px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.tg-next-text {
  margin-left: 12px;
}
.tg-next-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
}
.tg-next-a {
  margin-top: 1px;
  font-size: var(--fs-body-s);
  color: var(--md-on-surface-variant);
}
.tg-msg {
  margin-top: 6px;
  padding: 8px 12px;
  border-radius: var(--shape-m);
  background-color: var(--md-surface-container-highest);
}
.tg-msg--me {
  background-color: rgba(255, 255, 255, 0.13);
}
.tg-msg-n {
  font-size: var(--fs-label-m);
  font-weight: 700;
  color: var(--md-on-surface-variant);
}
.tg-msg-t {
  font-size: var(--fs-body-l);
  color: var(--md-on-surface);
}
.tg-say {
  align-items: center;
  margin-top: 8px;
}
.tg-say-btn {
  width: 44px;
  height: 44px;
  margin-left: 8px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
}
</style>
