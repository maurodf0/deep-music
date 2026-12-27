<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { useRouter } from 'vue-router'

import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { useFriendsStore } from '../stores/friends'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { relativeTime } from '../utils/format'
import { ink } from '../utils/tokens'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Foglio «Cosa ascoltano gli amici»: si attiva qui, si invitano gli amici con
 * un link (o un codice) e si vede cosa stanno ascoltando.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const friends = useFriendsStore()
const player = usePlayerStore()
const bottom = safeAreaBottom()

const code = ref('')
const codeOk = computed(() => code.value.replace(/[^a-zA-Z0-9]/g, '').length === 10)
const invite = computed(() => ui.friendInvite)

watch(
  () => ui.friendsOpen,
  (open) => {
    if (!open) return
    friends.error = ''
    code.value = ''
    void friends.refresh(true)
  },
)

const rows = computed(() =>
  prefs.state.friends.map((f) => {
    const s = friends.statusOf(f.id)
    const track = s?.track ?? null
    const when = !track ? (friends.loadedOnce ? 'Niente di recente' : 'Un attimo…') : s!.playing && Date.now() - s!.at < 20 * 60_000 ? 'Sta ascoltando' : relativeTime(s!.at)
    return { id: f.id, name: f.name, track, playing: !!s?.playing && when === 'Sta ascoltando', when }
  }),
)
const thumb = (r: { track: { id: string; artwork?: string } | null }) => r.track?.artwork ?? (r.track ? `https://i.ytimg.com/vi/${r.track.id}/mqdefault.jpg` : undefined)

const router = useRouter()
function openCircle() {
  close()
  void router.push('/circle')
}

function close() {
  ui.friendsOpen = false
  ui.friendInvite = null
}

async function acceptInvite() {
  const inv = invite.value
  if (!inv) return
  if (!friends.on) await friends.enable()
  if (!friends.on) return
  if (await friends.add(inv.code, inv.name)) ui.friendInvite = null
}

async function addCode() {
  if (!codeOk.value) return
  if (await friends.add(code.value)) code.value = ''
}

async function listen(r: { name: string; track: { id: string } | null }) {
  if (!r.track) return
  try {
    const info = await api.track(r.track.id)
    player.playTrack(info.track, `Dagli ascolti di ${r.name}`)
    close()
    ui.openNowPlaying()
  } catch {
    ui.showToast('Non riesco ad aprire il brano')
  }
}
</script>

<template>
  <BottomSheet :open="ui.friendsOpen" :z="87" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="row fr-head">
      <view class="dk-badge fr-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="together" :size="26" :color="prefs.onAccent" />
      </view>
      <view class="fill">
        <text class="dk-title fr-title">{{ invite ? `Aggiungi ${invite.name || 'un amico'}?` : 'Cosa ascoltano gli amici' }}</text>
        <text class="dk-sub fr-sub">{{ invite ? 'Vi vedrete a vicenda, solo voi due' : 'Solo gli amici che scegli tu' }}</text>
      </view>
    </view>

    <!-- invito da un link -->
    <view v-if="invite">
      <text class="fr-bullet">Vedrai cosa sta ascoltando {{ invite.name || 'il tuo amico' }}, e {{ invite.name || 'il tuo amico' }} vedrà cosa ascolti tu.</text>
      <text class="fr-bullet">Nessun altro lo vede, nemmeno Deep. Puoi toglierlo quando vuoi.</text>
      <text v-if="!friends.on" class="fr-bullet">Si attiva anche la condivisione dei tuoi ascolti (i podcast restano tuoi).</text>
      <view class="dk-actions">
        <M3Button label="No, grazie" variant="text" size="md" @tap="close" />
        <view class="dk-gap" />
        <M3Button :label="friends.busy ? 'Un attimo…' : friends.on ? 'Aggiungi' : 'Attiva e aggiungi'" icon="check" size="md" @tap="!friends.busy && acceptInvite()" />
      </view>
    </view>

    <!-- spento -->
    <view v-else-if="!friends.on">
      <text class="fr-bullet">Vedi cosa stanno ascoltando i tuoi amici e loro vedono cosa ascolti tu.</text>
      <text class="fr-bullet">Lo vede solo chi riceve il tuo link: nessun altro, nemmeno Deep. I dati viaggiano cifrati.</text>
      <text class="fr-bullet">I podcast non si condividono. Puoi spegnere tutto quando vuoi.</text>
      <view class="dk-actions">
        <M3Button label="Non ora" variant="text" size="md" @tap="close" />
        <view class="dk-gap" />
        <M3Button :label="friends.busy ? 'Un attimo…' : 'Attiva'" icon="check" size="md" @tap="!friends.busy && friends.enable()" />
      </view>
    </view>

    <!-- acceso -->
    <view v-else>
      <scroll-view v-if="rows.length" class="fr-list" scroll-orientation="vertical">
        <view v-for="r in rows" :key="r.id" class="row fr-row" @tap="listen(r)">
          <view class="fr-art">
            <Artwork v-if="r.track" :src="thumb(r)" :size="52" :seed="r.track.id" :radius="12" />
            <view v-else class="fr-initial"><text class="fr-initial-t">{{ r.name.slice(0, 1).toUpperCase() }}</text></view>
            <view v-if="r.playing" class="fr-live" :style="{ backgroundColor: prefs.accent.colors[0] }">
              <Icon name="play" :size="10" :color="prefs.onAccent" />
            </view>
          </view>
          <view class="fill fr-text">
            <text class="fr-name" text-maxline="1">{{ r.name }}</text>
            <text class="fr-when" text-maxline="1" :style="r.playing ? { color: prefs.accent.colors[0] } : undefined">{{ r.when }}</text>
            <text v-if="r.track" class="fr-track" text-maxline="1">{{ r.track.title }} · {{ r.track.artist }}</text>
          </view>
          <view class="fr-x" @tap.stop="friends.remove(r.id)" :accessibility-element="true" :accessibility-label="iconLabel('close')">
            <Icon name="close" :size="18" :color="ink.tertiary" />
          </view>
        </view>
      </scroll-view>
      <text v-else class="dk-sub fr-empty">Ancora nessun amico. Manda il tuo link: quando lo apre, vi vedete a vicenda.</text>

      <view class="fr-invite">
        <M3Button label="Brano del giorno e classifica" icon="stats" variant="tonal" size="md" block @tap="openCircle" />
      </view>
      <view class="fr-invite fr-invite--next">
        <M3Button label="Invita un amico" icon="share" size="md" block @tap="friends.invite()" />
      </view>

      <view class="row fr-or">
        <view class="fr-or-line" />
        <text class="fr-or-t">oppure inserisci il suo codice</text>
        <view class="fr-or-line" />
      </view>
      <view class="fr-join">
        <view>
          <input class="fr-input" :value="code" placeholder="ABCDE-FGHJK" :maxlength="11" confirm-type="go" @input="(e: any) => (code = e.detail.value)" @confirm="addCode" />
        </view>
        <view class="fr-join-btn" :style="codeOk ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="addCode" :accessibility-element="true" :accessibility-label="iconLabel('chevronRight')">
          <Icon name="chevronRight" :size="22" :color="codeOk ? prefs.onAccent : 'rgba(255,255,255,0.4)'" />
        </view>
      </view>

      <text class="fr-mine">Il tuo codice: {{ friends.code }}</text>
      <view class="dk-actions">
        <M3Button label="Cambia codice" variant="text" size="md" @tap="friends.rotate()" />
        <view class="dk-gap" />
        <M3Button label="Disattiva" variant="tonal" size="md" @tap="friends.disable()" />
      </view>
      <text class="fr-note">Con un codice nuovo, chi aveva quello vecchio non vede più cosa ascolti.</text>
    </view>

    <text v-if="friends.error" class="fr-err">{{ friends.error }}</text>
  </BottomSheet>
</template>

<style>
.fr-input::placeholder {
  color: var(--md-on-surface-variant);
}
.fr-head {
  align-items: center;
  margin-bottom: 16px;
}
.fr-badge {
  margin-right: 16px;
}
.fr-title {
  margin-top: 0;
  font-size: var(--fs-headline-s);
}
.fr-sub {
  margin-top: 2px;
}
.fr-bullet {
  margin-bottom: 10px;
  font-size: var(--fs-body-l);
  line-height: 21px;
  font-weight: 500;
  color: var(--label-2);
}
.fr-list {
  max-height: 300px;
}
.fr-row {
  align-items: center;
  padding: 8px 0;
}
.fr-art {
  position: relative;
  width: 52px;
  height: 52px;
}
.fr-initial {
  width: 52px;
  height: 52px;
  border-radius: 26px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.1);
}
.fr-initial-t {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  color: var(--md-on-surface);
}
.fr-live {
  position: absolute;
  right: -4px;
  bottom: -4px;
  width: 20px;
  height: 20px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
}
.fr-text {
  margin-left: 14px;
}
.fr-name {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.fr-when {
  margin-top: 1px;
  font-size: var(--fs-label-m);
  font-weight: 600;
  color: var(--label-3);
}
.fr-track {
  margin-top: 1px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
}
.fr-x {
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
}
.fr-empty {
  margin: 2px 0 4px 0;
}
.fr-invite {
  margin-top: 14px;
}
.fr-invite--next {
  margin-top: 8px;
}
.fr-or {
  align-items: center;
  margin: 16px 0 12px 0;
}
.fr-or-line {
  flex: 1;
  height: 1px;
  background-color: var(--md-surface-container-highest);
}
.fr-or-t {
  margin: 0 12px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.fr-join {
  position: relative;
}
.fr-input {
  height: 50px;
  padding: 0 64px 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-title-m);
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.fr-join-btn {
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
.fr-mine {
  margin-top: 16px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  letter-spacing: 1px;
  color: var(--label-2);
}
.fr-note {
  margin-top: 8px;
  font-size: var(--fs-label-m);
  line-height: 17px;
  color: var(--label-3);
}
.fr-err {
  margin-top: 12px;
  font-size: var(--fs-body-m);
  color: var(--md-error);
}
</style>
