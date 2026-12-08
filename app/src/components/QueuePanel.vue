<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { usePlayerStore } from '../stores/player'
import { useUiStore } from '../stores/ui'
import { artistNames } from '../utils/format'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'
import { haptic } from '../services/native'
import { useRouter } from 'vue-router'
import { useLibraryStore } from '../stores/library'
import { iconLabel } from '../utils/a11y'

/**
 * Coda del player: brano in corso, prossimi brani (trascina la maniglia per
 * riordinare, scorri a sinistra o tocca ✕ per togliere) e "Svuota".
 * Nessuna di queste azioni interrompe il brano in corso.
 */
const props = defineProps<{
  text2: string
  text3: string
  panel: Record<string, string>
}>()

const player = usePlayerStore()
const ui = useUiStore()
const library = useLibraryStore()
const router = useRouter()

/** altezza fissa delle righe: serve a calcolare dove cade il brano trascinato */
const ROW = 64
const MAX = 150
const SWIPE_REMOVE = 90

const rows = computed(() => player.upNext.slice(0, MAX))
const more = computed(() => Math.max(0, player.upNext.length - MAX))

type TouchEv = { touches?: Array<{ pageX?: number; pageY?: number; clientX?: number; clientY?: number; x?: number; y?: number }> }
const pt = (e: TouchEv) => {
  const t = e.touches?.[0]
  return { x: t?.pageX ?? t?.clientX ?? t?.x ?? 0, y: t?.pageY ?? t?.clientY ?? t?.y ?? 0 }
}

/* ------------------------------------------------------------ riordino */
const drag = ref<{ from: number; startY: number; dy: number } | null>(null)
const target = computed(() => {
  const d = drag.value
  if (!d) return -1
  return Math.max(0, Math.min(rows.value.length - 1, d.from + Math.round(d.dy / ROW)))
})

function dragStart(i: number, e: TouchEv) {
  drag.value = { from: i, startY: pt(e).y, dy: 0 }
  haptic('grab')
}
// un colpetto a ogni posto superato mentre si trascina
watch(target, (t, prev) => {
  if (drag.value && prev !== -1 && t !== prev) haptic('tick')
})
function dragMove(e: TouchEv) {
  if (drag.value) drag.value = { ...drag.value, dy: pt(e).y - drag.value.startY }
}
function dragEnd() {
  const d = drag.value
  if (!d) return
  const to = target.value
  drag.value = null
  if (to !== d.from) player.moveInQueue(player.index + 1 + d.from, player.index + 1 + to)
}

/* ------------------------------------------------- scorri per togliere */
const swipe = ref<{ i: number; x: number; y: number; dx: number; horizontal: boolean | null } | null>(null)
function swipeStart(i: number, e: TouchEv) {
  if (drag.value) return
  const p = pt(e)
  swipe.value = { i, x: p.x, y: p.y, dx: 0, horizontal: null }
}
function swipeMove(e: TouchEv) {
  const s = swipe.value
  if (!s) return
  const p = pt(e)
  const dx = p.x - s.x
  const dy = p.y - s.y
  // si decide la direzione al primo movimento evidente: in verticale scorre la lista
  const horizontal = s.horizontal ?? (Math.abs(dx) > 10 || Math.abs(dy) > 10 ? Math.abs(dx) > Math.abs(dy) : null)
  swipe.value = { ...s, horizontal, dx: horizontal ? Math.min(0, dx) : 0 }
}
function swipeEnd() {
  const s = swipe.value
  swipe.value = null
  if (s?.horizontal && s.dx < -SWIPE_REMOVE) remove(s.i)
}

function remove(i: number) {
  const undo = player.snapshotUpNext()
  haptic('off')
  player.removeFromQueue(player.index + 1 + i)
  ui.showToast('Tolto dalla coda', { icon: 'queue', action: { label: 'Annulla', run: undo } })
}

/** brano in corso e prossimi in una nuova playlist della Libreria */
function saveAsPlaylist() {
  const tracks = [player.current, ...player.upNext].filter(Boolean) as typeof player.upNext
  if (!tracks.length) return
  const d = new Date()
  const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
  const base = player.source && player.source.length < 40 ? player.source : 'Coda'
  const pl = library.createPlaylist(`${base} · ${d.getDate()} ${MONTHS[d.getMonth()]}`)
  pl.tracks = [...new Map(tracks.map((t) => [t.id, t])).values()]
  pl.updatedAt = Date.now()
  haptic('like')
  ui.showToast(`Salvata «${pl.name}» in Libreria`, {
    icon: 'addList',
    action: { label: 'Apri', run: () => (ui.closeNowPlaying(), void router.push(`/local/${pl.id}`)) },
  })
}

function clear() {
  if (!player.upNext.length) return
  const undo = player.snapshotUpNext()
  player.clearUpNext()
  ui.showToast('Coda svuotata', { icon: 'queue', action: { label: 'Annulla', run: undo } })
}

function rowStyle(i: number) {
  const d = drag.value
  if (d) {
    if (i === d.from) return { transform: `translateY(${d.dy}px)`, zIndex: 2, opacity: 0.95 }
    const t = target.value
    if (d.from < i && i <= t) return { transform: `translateY(${-ROW}px)` }
    if (t <= i && i < d.from) return { transform: `translateY(${ROW}px)` }
    return undefined
  }
  const s = swipe.value
  if (s && s.i === i && s.dx) return { transform: `translateX(${s.dx}px)`, opacity: Math.max(0.3, 1 + s.dx / 260) }
  return undefined
}

/** cosa succede quando finisce l'ultimo brano */
const endNote = computed(() => {
  if (player.context?.kind === 'radio') return 'Poi arrivano altri brani simili'
  if (player.repeat === 'all') return 'Poi si ricomincia da capo'
  if (player.repeat === 'one') return 'Il brano in corso si ripete'
  return 'Poi la riproduzione si ferma'
})
</script>

<template>
  <scroll-view class="q" scroll-orientation="vertical" :enable-scroll="!drag && !swipe?.horizontal">
    <view class="q-inner">
      <text v-if="player.source" class="q-from" :style="{ color: props.text3 }" text-maxline="1">Da: {{ player.source }}</text>

      <!-- prossimi -->
      <view class="q-head">
        <text class="q-label q-label--head">Prossimi · {{ player.upNext.length }}</text>
        <M3Button v-if="player.current" label="Salva" icon="addList" variant="outlined" size="xs" @tap="saveAsPlaylist" />
        <view v-if="player.current && player.upNext.length" class="q-gap" />
        <M3Button v-if="player.upNext.length" label="Svuota" icon="trash" variant="outlined" size="xs" @tap="clear" />
      </view>

      <view v-if="!rows.length" class="q-empty">
        <text class="q-empty-title">Nessun brano in coda</text>
        <text class="q-empty-sub" :style="{ color: props.text2 }">{{ endNote }}. Usa "Riproduci dopo" o "Aggiungi in coda" dal menu ⋯ di un brano.</text>
      </view>

      <view class="q-list" :style="{ height: `${rows.length * ROW}px` }">
        <view
          v-for="(t, i) in rows"
          :key="`${t.id}-${i}`"
          class="q-row"
          :class="{ 'q-row--anim': !!drag && drag.from !== i }"
          :style="{ top: `${i * ROW}px`, ...rowStyle(i) }"
        >
          <view
            class="q-body"
            @tap="player.jumpTo(player.index + 1 + i)"
            @touchstart="(e: TouchEv) => swipeStart(i, e)"
            @touchmove="swipeMove"
            @touchend="swipeEnd"
            @touchcancel="swipeEnd"
          >
            <Artwork :src="t.artwork" :size="44" :seed="t.id" :radius="6" />
            <view class="q-text">
              <text class="q-title" text-maxline="1">{{ t.title }}</text>
              <text class="q-sub" text-maxline="1" :style="{ color: props.text2 }">{{ artistNames(t.artists, '') }}</text>
            </view>
          </view>
          <view class="q-btn" @tap="remove(i)" :accessibility-element="true" :accessibility-label="iconLabel('close')">
            <Icon name="close" :size="18" :color="props.text3" />
          </view>
          <view
            class="q-btn q-handle"
            @touchstart="(e: TouchEv) => dragStart(i, e)"
            @touchmove="dragMove"
            @touchend="dragEnd"
            @touchcancel="dragEnd"
          >
            <Icon name="queue" :size="20" :color="props.text2" />
          </view>
        </view>
      </view>
      <text v-if="more" class="q-more" :style="{ color: props.text3 }">e altri {{ more }} brani</text>
      <text v-if="rows.length" class="q-end" :style="{ color: props.text3 }">{{ endNote }}</text>
    </view>
  </scroll-view>
</template>

<style>
.q {
  flex: 1;
  width: 100%;
}
.q-inner {
  padding: 4px 16px 24px 16px;
}
.q-label {
  font-size: var(--fs-body-m);
  font-weight: 500;
  letter-spacing: 0.1px;
  padding: 0 4px;
  color: var(--md-primary);
}
.q-label--head {
  flex: 1;
}
.q-from {
  font-size: var(--fs-body-s);
  padding: 0 4px 4px 4px;
}
.q-gap {
  width: 8px;
}
.q-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin-top: 8px;
  margin-bottom: 4px;
}
.q-clear {
  height: 32px;
  padding: 0 16px;
  border-radius: 16px;
  border-width: 1px;
  border-style: solid;
  justify-content: center;
}
.q-clear-text {
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.q-list {
  position: relative;
}
.q-row {
  position: absolute;
  left: 0;
  right: 0;
  height: 64px;
  display: flex;
  flex-direction: row;
  align-items: center;
}
.q-row--anim {
  transition: transform 0.15s cubic-bezier(0.2, 0, 0, 1);
}
.q-body {
  flex: 1;
  min-width: 0;
  height: 64px;
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 0 4px;
}
.q-text {
  flex: 1;
  min-width: 0;
  margin-left: 12px;
}
.q-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.q-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
}
.q-btn {
  width: 40px;
  height: 64px;
  align-items: center;
  justify-content: center;
}
.q-handle {
  width: 44px;
}
.q-empty {
  padding: 24px 8px;
  align-items: center;
}
.q-empty-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.q-empty-sub {
  margin-top: 8px;
  font-size: var(--fs-body-l);
  text-align: center;
}
.q-more,
.q-end {
  font-size: var(--fs-body-s);
  padding: 12px 4px 0 4px;
}
</style>
