<script setup lang="ts">
import { computed, onMounted } from 'vue-lynx'
import { useUiStore } from '../stores/ui'

import type { CollectionCard, Track } from '../../../shared/music'
import { prefetchPalette } from '../services/palettes'
import { prefetchCollection } from '../services/prefetch'
import { usePrefsStore } from '../stores/prefs'
import { artistNames } from '../utils/format'
import Artwork from './Artwork.vue'

/** Card quadrata per album, playlist, brani e (tonda) artisti. */
const props = withDefaults(
  defineProps<{ collection?: CollectionCard; track?: Track; size?: number; wide?: boolean }>(),
  { size: 148, wide: false },
)
const emit = defineEmits<{ (e: 'open'): void }>()

// il colore della copertina si prepara subito (brani e raccolte): così il segnaposto
// e il tocco sono già del colore giusto, non a volte colorati e a volte neutri
onMounted(() => prefetchPalette(props.track?.artwork ?? props.collection?.artwork))

const isArtist = computed(() => props.collection?.kind === 'artist')
const title = computed(() => props.collection?.title ?? props.track?.title ?? '')
const subtitle = computed(() => {
  if (props.track) return artistNames(props.track.artists, '')
  const s = props.collection?.subtitle ?? ''
  // artista: "Artista • 36,2 Mln ascoltatori mensili" → "36,2 Mln ascoltatori"
  if (isArtist.value) {
    const m = s.match(/([\d][\d.,\u00a0 ]*(?:K|M|Mln|Mld|B)?)\s+(ascoltatori|iscritti|monthly listeners|listeners|subscribers)/i)
    if (!m) return ''
    const n = m[1].trim().replace(/\u00a0/g, ' ')
    // «ascoltatori mensili» non sta sotto la copertina: si accorcia, non si tronca
    return /iscritti|subscribers/i.test(m[2]) ? `${n} iscritti` : `${n} al mese`
  }
  // "Album • Kid Yugi" → "Album · Kid Yugi"
  return s.replace(/ • /g, ' · ')
})
const src = computed(() => props.collection?.artwork ?? props.track?.artwork)
const seed = computed(() => props.collection?.id ?? props.track?.id)
const prefs = usePrefsStore()
const ui = useUiStore()
/** id per la transizione condivisa: ripulito, e legato alla scheda */
const artId = computed(() => `mc-${(props.collection?.id ?? '').replace(/[^A-Za-z0-9_-]/g, '_')}`)
/* al tocco si prepara la pagina; se è uno scorrimento (il dito si muove) si lascia stare */
let pressTimer: ReturnType<typeof setTimeout> | null = null
function press() {
  if (props.track) return prefetchPalette(props.track.artwork, true)
  cancelPress()
  pressTimer = setTimeout(() => props.collection && prefetchCollection(props.collection), 90)
}
function cancelPress() {
  if (pressTimer) clearTimeout(pressTimer)
  pressTimer = null
}
async function tap() {
  cancelPress()
  if (props.collection) prefetchCollection(props.collection)
  const c = props.collection
  // album e playlist: la copertina si allarga fino alla pagina (se l'opzione è accesa)
  if (c && c.kind !== 'artist' && !props.wide) await ui.flyCover(artId.value, 10, c.artwork)
  emit('open')
}
/** schede 16:9 per i video musicali */
const wideStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${Math.round((props.size * 9) / 16)}px`,
  borderRadius: `${prefs.artRadius(10)}px`,
}))
</script>

<template>
  <view
    class="media-card pressable"
    :style="{ width: `${size}px` }"
    @touchstart="press"
    @touchmove="cancelPress"
    @tap="tap"
  >
    <view v-if="wide" class="media-wide" :style="wideStyle">
      <image v-if="src" :src="src" mode="aspectFill" :style="wideStyle" />
    </view>
    <Artwork v-else :id="collection ? artId : undefined" :src="src" :size="size" :seed="seed" :radius="10" :round="isArtist" />
    <text class="media-title" :class="{ 'media-title--center': isArtist }" text-maxline="1">{{ title }}</text>
    <text v-if="subtitle" class="media-sub" :class="{ 'media-title--center': isArtist }" text-maxline="1">{{ subtitle }}</text>
  </view>
</template>

<style>
.media-wide {
  overflow: hidden;
  background-color: var(--surface-2);
}
.media-card {
  margin-right: 16px;
}
.media-title {
  margin-top: 8px;
  font-size: var(--fs-body-l);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
}
.media-title--center {
  text-align: center;
}
.media-sub {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
