<script setup lang="ts">
import { fitFont, hiRes } from '../utils/format'
import { computed, ref, watch } from 'vue-lynx'

import type { ArtistDetail } from '../../../shared/music'
import { api } from '../api/client'
import FloatingBar from '../components/FloatingBar.vue'
import IconButton from '../components/m3/IconButton.vue'
import M3Button from '../components/m3/M3Button.vue'
import HeroArtwork from '../components/HeroArtwork.vue'
import SurfaceBody from '../components/SurfaceBody.vue'
import Icon from '../components/Icon.vue'
import SectionHeader from '../components/SectionHeader.vue'
import ShelfSection from '../components/ShelfSection.vue'
import Skeleton from '../components/Skeleton.vue'
import StateView from '../components/StateView.vue'
import TrackRow from '../components/TrackRow.vue'
import { useResource } from '../composables/useResource'
import { useSurface } from '../composables/useSurface'
import { safeAreaTop } from '../config'
import { useLibraryStore } from '../stores/library'
import { usePlayerStore, playContext } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { neutralPalette } from '../utils/color'
import { cachedPalette, prefetchPalette, rememberPalette } from '../services/palettes'
import { previewOf } from '../services/prefetch'

defineOptions({ name: 'ArtistPage' })

const props = defineProps<{ id: string }>()

const player = usePlayerStore()
const library = useLibraryStore()
const ui = useUiStore()
const prefs = usePrefsStore()
const top = safeAreaTop()

const artist = useResource<ArtistDetail>(() => `artist:${props.id}`, () => api.artist(props.id), { staleMs: 60 * 60_000 })
/* nome e foto si vedono subito: li aveva già la scheda toccata */
const a = computed<ArtistDetail | undefined>(() => {
  if (artist.data.value || artist.error.value) return artist.data.value
  const pv = previewOf(props.id)
  return pv ? { id: props.id, name: pv.title, artwork: hiRes(pv.artwork), topTracks: [], shelves: [], palette: cachedPalette(pv.artwork) } : undefined
})
const palette = computed(() => a.value?.palette ?? neutralPalette)
// colori pronti per i brani più ascoltati dell'artista
watch(
  a,
  (d) => {
    if (!d) return
    rememberPalette(d.artwork, d.palette)
    for (const t of d.topTracks.slice(0, 10)) prefetchPalette(t.artwork)
  },
  { immediate: true },
)
const surface = useSurface(() => (a.value ? palette.value : undefined))
/** scorrendo oltre la copertina la barra in alto diventa piena, col titolo */
const scrollY = ref(0)
function onScroll(e: { detail?: { scrollTop?: number } }) {
  scrollY.value = Math.max(0, e.detail?.scrollTop ?? 0)
}
const barK = computed(() => Math.max(0, Math.min(1, (scrollY.value - 240) / 90)))
const aboutOpen = ref(false)

const isSaved = computed(() => library.isSaved(props.id))
function toggleSave() {
  if (!a.value) return
  library.toggleSave({ kind: 'artist', id: props.id, title: a.value.name, artwork: a.value.artwork })
}

function playTop(shuffle = false) {
  if (!a.value?.topTracks.length) return
  player.playQueue(a.value.topTracks, 0, { context: playContext('artist', a.value.name, a.value.id), shuffle })
}
function mix() {
  const first = a.value?.topTracks[0]
  if (first) player.startRadio(first)
}
</script>

<template>
  <view :flatten="false" class="fill" :style="surface.pageStyle">
    <FloatingBar :title="a?.name ?? ''" :progress="barK">
      <IconButton v-if="a" icon="share" variant="tonal" @tap="ui.openShare({ kind: 'artist', id, title: a.name, artwork: a.artwork })" />
    </FloatingBar>
    <scroll-view class="page-scroll" scroll-orientation="vertical" @scroll="onScroll">
      <view>
        <Skeleton v-if="artist.loading.value && !a" variant="artist" :rows="5" />
        <StateView v-else-if="artist.error.value && !a" kind="error" retry-label="Ricarica l'artista" :message="artist.error.value" :style="{ paddingTop: `${top + 80}px` }" @retry="artist.reload()" />

        <template v-else-if="a">
          <HeroArtwork :images="a.artwork ? [a.artwork] : []" :surface="surface" :ratio="1.3" :parallax="scrollY" :fallback-color="palette.primary" fallback-icon="user">
            <view class="ap-hero-row">
              <view class="fill">
                <text class="ap-name" text-maxline="1" :style="{ color: surface.text1, fontSize: fitFont(a.name, 40, 22, 12) }">{{ a.name }}</text>
                <text v-if="a.monthlyListeners" class="ap-subs" :style="{ color: surface.text2 }">{{ a.monthlyListeners }} ascoltatori mensili</text>
                <text v-else-if="a.subscribers" class="ap-subs" :style="{ color: surface.text2 }">{{ a.subscribers }}</text>
              </view>
              <IconButton class="ap-play" icon="play" variant="filled" size="md" width="wide" shape="square" label="Riproduci" @tap="playTop()" />
            </view>
          </HeroArtwork>

          <SurfaceBody :surface="surface">
          <view class="ap-actions">
            <M3Button
              :label="isSaved ? 'Segui già' : 'Segui'"
              :icon="isSaved ? 'check' : 'plus'"
              :variant="isSaved ? 'tonal' : 'outlined'"
              size="sm"
              @tap="toggleSave"
            />
            <view class="fill" />
            <view class="ap-group">
              <IconButton icon="radio" variant="tonal" label="Radio dell'artista" @tap="mix" />
              <IconButton class="ap-group-gap" icon="shuffle" variant="tonal" label="Casuale" @tap="playTop(true)" />
            </view>
          </view>

          <Skeleton v-if="!artist.data.value" variant="list" :rows="5" />

          <view v-if="a.topTracks.length" class="section">
            <SectionHeader title="Brani più ascoltati" />
            <TrackRow
              v-for="(t, i) in a.topTracks"
              :key="t.id"
              :track="t"
              :meta="t.plays ? t.plays + ' riproduzioni' : undefined"
              @play="player.playQueue(a.topTracks, i, { context: playContext('artist', a.name, a.id) })"
            />
          </view>

          <ShelfSection v-for="s in a.shelves" :key="s.id" :shelf="s" />

          <view v-if="a.description" class="section" @tap="aboutOpen = !aboutOpen">
            <SectionHeader title="Informazioni" />
            <view class="ap-about" :style="{ backgroundColor: surface.scheme.surfaceContainerHigh }">
              <text class="ap-about-text" :text-maxline="aboutOpen ? undefined : '5'" :style="{ color: surface.text2 }">{{ a.description }}</text>
              <text class="ap-about-more" :style="{ color: surface.text1 }">{{ aboutOpen ? 'Meno' : 'Altro' }}</text>
            </view>
          </view>
          </SurfaceBody>
        </template>

        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.ap-hero-row {
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  padding: 0 20px 12px 20px;
}
.ap-name {
  font-size: var(--fs-display);
  font-weight: normal;
  letter-spacing: 0.2px;
  font-family: 'Deep Display';
}
.ap-subs {
  margin-top: 2px;
  font-size: var(--fs-body-s);
}
.ap-play {
  margin-left: 12px;
}
.ap-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 12px 20px 0 20px;
}
/* due pulsanti tondi affiancati: 8px tra l'uno e l'altro (il selettore figlio non vale in Lynx) */
.ap-group {
  display: flex;
  flex-direction: row;
}
.ap-group-gap {
  margin-left: 8px;
}
.ap-about {
  margin: 0 20px;
  padding: 20px;
  border-radius: var(--shape-card);
}
.ap-about-text {
  font-size: var(--fs-body-l);
  line-height: 22px;
}
.ap-about-more {
  margin-top: 8px;
  font-size: var(--fs-body-s);
  font-weight: 600;
}
</style>
