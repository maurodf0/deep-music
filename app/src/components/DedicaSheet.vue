<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { copyText, deepLink, shareRawText } from '../services/share'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useTogetherStore } from '../stores/together'
import { useUiStore } from '../stores/ui'
import { mix } from '../utils/color'
import { artistNames } from '../utils/format'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import M3Button from './m3/M3Button.vue'

/**
 * Dedica un brano: si scrive un messaggio e si manda un link. Chi lo apre
 * vede la dedica e il brano parte da solo.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const player = usePlayerStore()
const together = useTogetherStore()
const bottom = safeAreaBottom()

const msg = ref('')
const from = ref('')
const d = computed(() => ui.dedica)
const open = computed(() => !!d.value)

/** brano: quello scelto o quello del link */
const info = computed(() => {
  const x = d.value
  if (!x) return null
  if (x.mode === 'send') return { id: x.track.id, title: x.track.title, artist: artistNames(x.track.artists, ''), art: x.track.artwork }
  return { id: x.id, title: x.title, artist: x.artist, art: `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg` }
})
const cardStyle = computed(() => {
  const [a, b] = prefs.accent.colors
  return { backgroundImage: `linear-gradient(150deg, ${mix(a, '#000000', 0.25)} 0%, ${mix(b ?? a, '#000000', 0.55)} 100%)` }
})

watch(d, (x) => {
  if (!x) return
  if (x.mode === 'send') {
    msg.value = ''
    const n = together.myName()
    from.value = n === 'Ospite' ? '' : n
  } else {
    // dedica ricevuta: il brano parte subito
    void api
      .track(x.id)
      .then((r) => player.playTrack(r.track, x.from ? `Dedica di ${x.from}` : 'Una dedica'))
      .catch(() => ui.showToast('Non riesco ad aprire il brano'))
  }
})

function close() {
  ui.dedica = null
}

function send() {
  const x = d.value
  const t = info.value
  if (!x || x.mode !== 'send' || !t) return
  const m = msg.value.trim()
  const f = from.value.trim()
  const url = deepLink('dedica', t.id, { m, f, n: t.title, s: t.artist }, 200)
  const head = f ? `${f} ti dedica «${t.title}» di ${t.artist}` : `Ti dedico «${t.title}» di ${t.artist}`
  const text = `${head}${m ? `\n«${m}»` : ''}\n${url}`
  if (!shareRawText('Una dedica', text)) ui.showToast(copyText(text) ? 'Dedica copiata: incollala dove vuoi' : 'Non riesco a condividere')
  close()
}

function listen() {
  close()
  ui.openNowPlaying()
}
</script>

<template>
  <BottomSheet :open="open" :z="88" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <template v-if="d && info">
      <!-- scrivi la dedica -->
      <template v-if="d.mode === 'send'">
        <text class="dk-title dd-title">Dedica a qualcuno</text>
        <view class="row dd-track">
          <Artwork :src="info.art" :size="48" :seed="info.id" :radius="10" />
          <view class="fill dd-track-text">
            <text class="dd-track-t" text-maxline="1">{{ info.title }}</text>
            <text class="dd-track-a" text-maxline="1">{{ info.artist }}</text>
          </view>
        </view>
        <text class="dd-label">Il tuo messaggio</text>
        <input class="dd-input" :value="msg" placeholder="Es. Questa mi fa pensare a te" :maxlength="140" @input="(e: any) => (msg = e.detail.value)" />
        <text class="dd-label">Firma</text>
        <input class="dd-input" :value="from" placeholder="Il tuo nome" :maxlength="24" @input="(e: any) => (from = e.detail.value)" />
        <text class="dk-sub dd-note">Chi apre il link vede la dedica e il brano parte da solo.</text>
        <view class="dk-actions">
          <M3Button label="Annulla" variant="text" size="md" @tap="close" />
          <view class="dk-gap" />
          <M3Button label="Invia" icon="share" size="md" @tap="send" />
        </view>
      </template>

      <!-- dedica ricevuta -->
      <template v-else>
        <view class="dd-card" :style="cardStyle">
          <text class="dd-kicker">{{ d.from ? `Una dedica da ${d.from}` : 'Una dedica per te' }}</text>
          <text v-if="d.msg" class="dd-msg">«{{ d.msg }}»</text>
          <view class="row dd-card-track">
            <Artwork :src="info.art" :size="64" :seed="info.id" :radius="12" />
            <view class="fill dd-track-text">
              <text class="dd-card-t" text-maxline="2">{{ info.title }}</text>
              <text class="dd-card-a" text-maxline="1">{{ info.artist }}</text>
            </view>
          </view>
        </view>
        <view class="dk-actions">
          <M3Button label="Chiudi" variant="text" size="md" @tap="close" />
          <view class="dk-gap" />
          <M3Button label="Apri il player" icon="play" size="md" @tap="listen" />
        </view>
      </template>
    </template>
  </BottomSheet>
</template>

<style>
.dd-input::placeholder {
  color: var(--md-on-surface-variant);
}
.dd-title {
  margin-top: 0;
  font-size: var(--fs-headline-s);
}
.dd-track {
  align-items: center;
  margin-top: 14px;
}
.dd-track-text {
  margin-left: 12px;
}
.dd-track-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.dd-track-a {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
}
.dd-label {
  margin-top: 16px;
  margin-bottom: 8px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.dd-input {
  height: 52px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.dd-note {
  margin-top: 14px;
}
.dd-card {
  padding: 22px;
  border-radius: var(--shape-card);
}
.dd-kicker {
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.dd-msg {
  margin-top: 12px;
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  line-height: 34px;
  color: var(--md-on-surface);
}
.dd-card-track {
  align-items: center;
  margin-top: 20px;
}
.dd-card-t {
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.dd-card-a {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
</style>
