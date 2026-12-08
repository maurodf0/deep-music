<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import type { Palette } from '../../../shared/music'
import { useResource } from '../composables/useResource'
import { safeAreaBottom } from '../config'
import { canShareVideo, copyText, shareCard, shareText, shareUrl, shareVideoCard } from '../services/share'
import { onNativeEvent } from '../services/native'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { neutralPalette, tileGradient } from '../utils/color'
import { fetchPalette } from '../services/palettes'
import { surfaceFrom } from '../utils/surface'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'

/**
 * Foglio di condivisione: una card in anteprima (copertina + sfumatura nella
 * sua tinta, come le pagine album) e le azioni Condividi / Copia link.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const bottom = safeAreaBottom()

/** resta l'ultimo contenuto mentre il drawer scende */
const t = shallowRef(ui.shareTarget)
watch(
  () => ui.shareTarget,
  (v) => v && (t.value = v),
)
const url = computed(() => (t.value ? shareUrl(t.value) : null))

const palette = useResource<Palette>(
  () => (t.value?.artwork ? `palette:${t.value.artwork}` : null),
  () => fetchPalette(t.value!.artwork!),
  { staleMs: 24 * 3600_000 },
)
const surface = computed(() =>
  surfaceFrom(palette.data.value ?? neutralPalette, 'adaptive', prefs.state.gradientIntensity, undefined, prefs.state.colorStyle),
)
const cardStyle = computed(() => ({
  backgroundColor: surface.value.deep,
  backgroundImage: `linear-gradient(180deg, ${surface.value.bg} 0%, ${surface.value.bg} 50%, ${surface.value.deep} 100%)`,
}))

const KIND = { track: 'BRANO', album: 'ALBUM', playlist: 'PLAYLIST', artist: 'ARTISTA', local: 'PLAYLIST', recap: 'RIEPILOGO', week: 'SETTIMANA', lyrics: 'TESTO' } as const

/** card animata (video per le storie) o immagine fissa */
const videoOk = computed(() => canShareVideo() && !!t.value && t.value.kind !== 'local' && t.value.kind !== 'recap')
const format = ref<'video' | 'image'>('video')
const animated = computed(() => videoOk.value && format.value === 'video')
/** creazione del video: null = ferma, 0–1 = in corso */
const making = ref<number | null>(null)
watch(
  () => ui.shareTarget,
  (v) => v && (making.value = null),
)
onNativeEvent('deepCardVideo', (raw) => {
  try {
    const e = JSON.parse(String(raw)) as { phase: string; p?: number; error?: string }
    if (e.phase === 'progress' && making.value != null) making.value = e.p ?? making.value
    else if (e.phase === 'done') {
      making.value = null
      ui.closeShare()
    } else if (e.phase === 'error') {
      making.value = null
      ui.showToast('Video non riuscito: condivido l\'immagine')
      if (t.value) shareCard(t.value, { bg: surface.value.bg, deep: surface.value.deep, accent: surface.value.accent })
    }
  } catch {
    /* evento non valido */
  }
})
const shareLabel = computed(() => (making.value != null ? `Creo il video… ${Math.round(making.value * 100)}%` : 'Condividi'))
/** barre dell'onda nell'anteprima animata */
const BARS = Array.from({ length: 18 }, (_, i) => ({ delay: `${((i * 137) % 900) / 1000}s`, dur: `${0.7 + ((i * 53) % 50) / 100}s` }))

function share() {
  if (!t.value || making.value != null) return
  if (animated.value) {
    making.value = 0
    if (shareVideoCard(t.value, { bg: surface.value.bg, deep: surface.value.deep, accent: surface.value.accent })) return
    making.value = null
  }
  // la card in anteprima diventa l'immagine condivisa, con i colori della copertina
  const ok = shareCard(t.value, { bg: surface.value.bg, deep: surface.value.deep, accent: surface.value.accent })
  if (ok) ui.closeShare()
  else ui.showToast('Il foglio di condivisione arriva con l\'app nativa: copia il link qui sotto')
}

function copy() {
  if (!t.value) return
  const text = url.value ?? shareText(t.value)
  if (copyText(text)) {
    ui.closeShare()
    ui.showToast(url.value ? 'Link copiato' : 'Elenco copiato')
  } else {
    ui.showToast('Copia disponibile nell\'app nativa')
  }
}
</script>

<template>
  <BottomSheet :open="!!ui.shareTarget" :z="85" panel-class="share-sheet" :panel-style="{ paddingBottom: `${bottom + 14}px` }" @close="ui.closeShare()">
    <view v-if="t" class="share-inner">
      <text class="share-head">Condividi</text>

      <!-- immagine o card animata -->
      <view v-if="videoOk" class="row share-seg">
        <view class="share-seg-b" :style="format === 'video' ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="format = 'video'">
          <text class="share-seg-t" :style="format === 'video' ? { color: prefs.onAccent } : undefined">Animata{{ t.kind === 'track' ? ' con audio' : '' }}</text>
        </view>
        <view class="share-seg-b" :style="format === 'image' ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="format = 'image'">
          <text class="share-seg-t" :style="format === 'image' ? { color: prefs.onAccent } : undefined">Immagine</text>
        </view>
      </view>

      <!-- card in anteprima -->
      <view class="share-card" :class="{ 'share-card--anim': animated }" :style="cardStyle">
        <view v-if="animated" class="share-disc" />
        <view class="share-card-art" :class="{ 'share-art--anim': animated }" :style="tileGradient(surface.bg, 150)">
          <image v-if="t.artwork" :src="t.artwork" mode="aspectFill" class="share-card-img" />
          <Icon v-else name="note" :size="60" :color="ink.primary" />
        </view>
        <text class="share-kind">{{ KIND[t.kind] }}</text>
        <text class="share-title" text-maxline="2">{{ t.title }}</text>
        <text v-if="t.subtitle" class="share-sub" text-maxline="1">{{ t.subtitle }}</text>
        <view v-if="animated" class="row share-wave">
          <view v-for="(b, i) in BARS" :key="i" class="share-bar" :style="{ backgroundColor: surface.accent, animationDelay: b.delay, animationDuration: b.dur }" />
        </view>
        <view class="share-brand">
          <Icon name="note" :size="12" :color="ink.secondary" />
          <text class="share-brand-text">Deep</text>
        </view>
      </view>

      <!-- azioni -->
      <view class="share-actions">
        <view class="share-action" @tap="share">
          <view class="share-action-icon" :style="{ backgroundColor: prefs.accent.colors[0] }">
            <Icon name="share" :size="22" :color="prefs.onAccent" />
          </view>
          <text class="share-action-text">{{ shareLabel }}</text>
        </view>
        <view class="share-action" @tap="copy">
          <view class="share-action-icon">
            <Icon name="link" :size="22" />
          </view>
          <text class="share-action-text">{{ url ? 'Copia link' : 'Copia elenco' }}</text>
        </view>
      </view>

      <text class="share-url" text-maxline="2">{{ url ?? 'Playlist personale: verrà condiviso l\'elenco dei brani' }}</text>
    </view>
  </BottomSheet>
</template>

<style>
.share-sheet {
  background-color: var(--md-surface-container-low);
}
.share-inner {
  align-items: center;
}
.share-head {
  font-size: var(--fs-title-m);
  font-weight: 700;
  margin-bottom: 16px;
}
@keyframes share-breathe {
  0% { transform: scale(1) translateY(0px); }
  50% { transform: scale(1.035) translateY(-3px); }
  100% { transform: scale(1) translateY(0px); }
}
@keyframes share-spin {
  0% { transform: translateX(46px) rotate(0deg); }
  100% { transform: translateX(46px) rotate(360deg); }
}
@keyframes share-bar {
  0% { transform: scaleY(0.25); }
  50% { transform: scaleY(1); }
  100% { transform: scaleY(0.25); }
}
.share-seg {
  margin-bottom: 14px;
  padding: 3px;
  border-radius: var(--shape-card);
  background-color: var(--surface-3);
}
.share-seg-b {
  height: 34px;
  padding: 0 16px;
  border-radius: 17px;
  align-items: center;
  justify-content: center;
}
.share-seg-t {
  font-size: var(--fs-body-s);
  font-weight: 800;
  color: var(--label-2);
}
.share-card--anim {
  overflow: hidden;
}
.share-disc {
  position: absolute;
  top: 26px;
  left: 32px;
  width: 178px;
  height: 178px;
  border-radius: 89px;
  background-image: radial-gradient(circle, #222228 0%, #0c0c0f 26%, #18181d 27%, #0c0c0f 60%, #16161b 61%, #0c0c0f 100%);
  animation: share-spin 4s linear infinite;
}
.share-art--anim {
  animation: share-breathe 3.2s cubic-bezier(0.2, 0, 0, 1) infinite;
}
.share-wave {
  margin-top: 12px;
  height: 22px;
  align-items: center;
}
.share-bar {
  width: 4px;
  height: 22px;
  margin: 0 2px;
  border-radius: 2px;
  animation-name: share-bar;
  animation-iteration-count: infinite;
  animation-timing-function: ease-in-out;
}
.share-card {
  width: 230px;
  padding: 16px 16px 16px 16px;
  border-radius: var(--shape-card);
  align-items: center;
  box-shadow: 0px 16px 36px rgba(0, 0, 0, 0.5);
}
.share-card-art {
  width: 198px;
  height: 198px;
  border-radius: var(--shape-m);
  overflow: hidden;
  align-items: center;
  justify-content: center;
}
.share-card-img {
  width: 198px;
  height: 198px;
}
.share-kind {
  margin-top: 16px;
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--label-2);
}
.share-title {
  margin-top: 4px;
  font-size: var(--fs-title-m);
  font-weight: 800;
  text-align: center;
  color: var(--label);
}
.share-sub {
  margin-top: 2px;
  font-size: var(--fs-body-l);
  color: var(--label-2);
}
.share-brand {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin-top: 16px;
}
.share-brand-text {
  margin-left: 4px;
  font-size: var(--fs-label-s);
  font-weight: 700;
  color: var(--label-2);
}
.share-actions {
  display: flex;
  flex-direction: row;
  margin-top: 20px;
}
.share-action {
  width: 96px;
  align-items: center;
}
.share-action-icon {
  width: 54px;
  height: 54px;
  border-radius: 27px;
  align-items: center;
  justify-content: center;
  background-color: var(--surface-3);
  border-width: 1px;
  border-style: solid;
  border-color: var(--hairline);
}
.share-action-text {
  margin-top: 8px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  color: var(--label-2);
}
.share-url {
  margin: 16px 32px 0 32px;
  font-size: var(--fs-body-s);
  text-align: center;
  color: var(--label-3);
}
</style>
