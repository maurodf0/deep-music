<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { haptic } from '../services/native'
import { hearSong, stopHearing } from '../services/voice'
import { useLibraryStore } from '../stores/library'
import { playContext, usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { rgba } from '../utils/color'
import { artistNames, hiRes } from '../utils/format'
import { errorText } from '../utils/errors'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'

/**
 * «Che brano è?»: Deep ascolta 8 secondi dal microfono (la musica di Deep si
 * mette in pausa), il motore chiede al servizio di riconoscimento e il brano
 * trovato si può ascoltare, salvare o usare per una radio.
 */
const ui = useUiStore()
const player = usePlayerStore()
const library = useLibraryStore()
const prefs = usePrefsStore()
const s = computed(() => prefs.scheme)
const bottom = safeAreaBottom()

const SECONDS = 8
type Phase = 'listening' | 'thinking' | 'found' | 'none' | 'error'
const phase = ref<Phase>('listening')
const level = ref(0)
const progress = ref(0)
const error = ref('')
const found = ref<{ title: string; artist: string; album?: string; track?: Track } | null>(null)
let run = 0
let resumeAfter = false

async function start() {
  const id = ++run
  phase.value = 'listening'
  level.value = 0
  progress.value = 0
  error.value = ''
  found.value = null
  // il microfono sentirebbe Deep stesso: si mette in pausa (e poi riparte)
  // anche mentre carica: prima si fermava solo se lo stato era già «in riproduzione»
  resumeAfter = player.isPlaying || player.isLoading
  if (resumeAfter) player.pause()
  try {
    const path = await hearSong(SECONDS, (l, p) => {
      // se nel frattempo è ripartita (brano finito di caricare, ripresa automatica), la si ferma di nuovo
      if (player.isPlaying || player.isLoading) {
        resumeAfter = true
        player.pause()
      }
      level.value = l
      progress.value = p
    })
    if (id !== run) return
    if (!path) return close()
    phase.value = 'thinking'
    const { result } = await api.recognize.file(path)
    if (id !== run) return
    found.value = result
    phase.value = result ? 'found' : 'none'
    haptic(result ? 'like' : 'tick')
  } catch (e) {
    if (id !== run) return
    error.value = errorText(e)
    phase.value = 'error'
  }
}
watch(
  () => ui.recognizeOpen,
  (open) => {
    if (open) void start()
    else {
      run++
      stopHearing()
    }
  },
)
function close() {
  ui.recognizeOpen = false
  if (resumeAfter && phase.value !== 'found') player.play()
  resumeAfter = false
}

const title = computed(() =>
  phase.value === 'listening' ? 'Sto ascoltando…' : phase.value === 'thinking' ? 'Cerco il brano…' : phase.value === 'found' ? 'Trovato' : phase.value === 'none' ? 'Non l\'ho riconosciuto' : 'Qualcosa non va',
)
const sub = computed(() =>
  phase.value === 'listening'
    ? 'Avvicina il telefono alla musica'
    : phase.value === 'thinking'
      ? 'Un attimo'
      : phase.value === 'none'
        ? 'Riprova più vicino alla musica o in un punto meno rumoroso'
        : phase.value === 'error'
          ? error.value
          : '',
)
/* cerchi che pulsano con il volume */
const rings = computed(() =>
  [0, 1, 2].map((i) => {
    const k = 1 + level.value * (0.5 + i * 0.35)
    return { transform: `scale(${k.toFixed(3)})`, backgroundColor: rgba(s.value.primary, 0.22 - i * 0.06) }
  }),
)

const liked = computed(() => !!found.value?.track && library.isLiked(found.value.track.id))
function play() {
  const t = found.value?.track
  if (!t) return
  player.playQueue([t], 0, { context: playContext('single', t.title, t.id), shuffle: false })
  resumeAfter = false
  ui.recognizeOpen = false
}
function radio() {
  const t = found.value?.track
  if (!t) return
  player.startRadio(t)
  resumeAfter = false
  ui.recognizeOpen = false
}
function like() {
  const t = found.value?.track
  if (!t) return
  library.toggleLike(t)
  haptic('tick')
}
</script>

<template>
  <BottomSheet :open="ui.recognizeOpen" :z="96" panel-class="rec" :panel-style="{ paddingBottom: `${bottom + 20}px`, backgroundColor: s.surfaceContainerLow }" @close="close">
    <view class="rec-body">
      <template v-if="phase === 'found' && found">
        <Artwork :src="hiRes(found.track?.artwork)" :size="200" :seed="found.track?.id ?? found.title" :radius="24" shadow />
        <text class="rec-kicker" :style="{ color: s.primary }">{{ title }}</text>
        <text class="rec-title" text-maxline="2" :style="{ color: s.onSurface }">{{ found.track?.title ?? found.title }}</text>
        <text class="rec-sub" text-maxline="1" :style="{ color: s.onSurfaceVariant }">{{ found.track ? artistNames(found.track.artists, found.artist) : found.artist }}</text>
        <view v-if="found.track" class="row rec-actions">
          <view class="row rec-btn rec-btn--main" :style="{ backgroundColor: s.primary }" @tap="play">
            <Icon name="play" :size="22" :color="s.onPrimary" />
            <text class="rec-btn-t" :style="{ color: s.onPrimary }">Ascolta</text>
          </view>
          <view class="rec-circle" :style="{ backgroundColor: liked ? s.primaryContainer : s.surfaceContainerHighest }" @tap="like" :accessibility-element="true" :accessibility-label="liked ? 'Togli dai preferiti' : 'Mi piace'">
            <Icon :name="liked ? 'heartFill' : 'heart'" :size="22" :color="liked ? s.onPrimaryContainer : s.onSurface" />
          </view>
          <view class="rec-circle" :style="{ backgroundColor: s.surfaceContainerHighest }" @tap="radio" :accessibility-element="true" accessibility-label="Radio di questo brano">
            <Icon name="radio" :size="22" :color="s.onSurface" />
          </view>
        </view>
        <text v-else class="rec-sub" :style="{ color: s.onSurfaceVariant }">Non è su YouTube Music</text>
      </template>

      <template v-else>
        <view class="rec-orb">
          <view v-for="(r, i) in rings" :key="i" class="rec-ring" :style="r" />
          <view class="rec-shape">
            <M3Shape name="cookie9" :size="120" :color="s.primary" :spin="phase === 'thinking' ? 8 : 0" />
            <view class="rec-shape-in"><Icon :name="phase === 'error' || phase === 'none' ? 'help' : 'ear'" :size="48" :color="s.onPrimary" /></view>
          </view>
        </view>
        <text class="rec-title" :style="{ color: s.onSurface }">{{ title }}</text>
        <text class="rec-sub" :style="{ color: s.onSurfaceVariant }">{{ sub }}</text>
        <view v-if="phase === 'listening'" class="rec-bar" :style="{ backgroundColor: s.surfaceContainerHighest }">
          <view class="rec-bar-in" :style="{ width: `${Math.round(progress * 100)}%`, backgroundColor: s.primary }" />
        </view>
        <view v-if="phase === 'none' || phase === 'error'" class="row rec-actions">
          <view class="row rec-btn rec-btn--main" :style="{ backgroundColor: s.primary }" @tap="start">
            <Icon name="refresh" :size="20" :color="s.onPrimary" />
            <text class="rec-btn-t" :style="{ color: s.onPrimary }">Riprova</text>
          </view>
        </view>
      </template>
    </view>
  </BottomSheet>
</template>

<style>
.rec-body {
  align-items: center;
  padding: 12px 24px 0 24px;
}
.rec-orb {
  width: 220px;
  height: 220px;
  align-items: center;
  justify-content: center;
  margin: 8px 0 12px 0;
}
.rec-ring {
  position: absolute;
  left: 50px;
  top: 50px;
  width: 120px;
  height: 120px;
  border-radius: 60px;
  transition: transform 0.12s linear;
}
.rec-shape {
  width: 120px;
  height: 120px;
  align-items: center;
  justify-content: center;
}
.rec-shape-in {
  position: absolute;
  left: 0;
  top: 0;
  width: 120px;
  height: 120px;
  align-items: center;
  justify-content: center;
}
.rec-kicker {
  font-size: var(--fs-label-l);
  font-weight: 700;
  margin-top: 20px;
}
.rec-title {
  font-size: var(--fs-headline-s);
  font-weight: 700;
  text-align: center;
  margin-top: 6px;
}
.rec-sub {
  font-size: var(--fs-body-m);
  text-align: center;
  margin-top: 4px;
}
.rec-bar {
  width: 70%;
  height: 6px;
  border-radius: 3px;
  margin-top: 20px;
  overflow: hidden;
}
.rec-bar-in {
  height: 6px;
}
.rec-actions {
  align-items: center;
  margin-top: 24px;
}
.rec-btn {
  height: 56px;
  padding: 0 26px;
  border-radius: 28px;
  align-items: center;
}
.rec-btn-t {
  font-size: var(--fs-title-m);
  font-weight: 700;
  margin-left: 8px;
}
.rec-circle {
  width: 56px;
  height: 56px;
  border-radius: 28px;
  align-items: center;
  justify-content: center;
  margin-left: 10px;
}
</style>
