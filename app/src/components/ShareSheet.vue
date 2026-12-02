<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed } from 'vue-lynx'

import type { Palette } from '../../../shared/music'
import { useResource } from '../composables/useResource'
import { safeAreaBottom } from '../config'
import { copyText, shareCard, shareText, shareUrl } from '../services/share'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { neutralPalette, tileGradient } from '../utils/color'
import { fetchPalette } from '../services/palettes'
import { surfaceFrom } from '../utils/surface'
import Icon from './Icon.vue'

/**
 * Foglio di condivisione: una card in anteprima (copertina + sfumatura nella
 * sua tinta, come le pagine album) e le azioni Condividi / Copia link.
 */
const ui = useUiStore()
const prefs = usePrefsStore()
const bottom = safeAreaBottom()

const t = computed(() => ui.shareTarget)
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

const KIND = { track: 'BRANO', album: 'ALBUM', playlist: 'PLAYLIST', artist: 'ARTISTA', local: 'PLAYLIST', recap: 'RIEPILOGO' } as const

function share() {
  if (!t.value) return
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
  <Transition name="fade">
  <view v-if="t" class="share-root">
    <view class="share-backdrop anim-fade" @tap="ui.closeShare()" />
    <view class="share-sheet anim-sheet" :style="{ paddingBottom: `${bottom + 14}px` }">
      <view class="share-grabber" />
      <text class="share-head">Condividi</text>

      <!-- card in anteprima -->
      <view class="share-card" :style="cardStyle">
        <view class="share-card-art" :style="tileGradient(surface.bg, 150)">
          <image v-if="t.artwork" :src="t.artwork" mode="aspectFill" class="share-card-img" />
          <Icon v-else name="note" :size="60" :color="ink.primary" />
        </view>
        <text class="share-kind">{{ KIND[t.kind] }}</text>
        <text class="share-title" text-maxline="2">{{ t.title }}</text>
        <text v-if="t.subtitle" class="share-sub" text-maxline="1">{{ t.subtitle }}</text>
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
          <text class="share-action-text">Condividi</text>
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
  </view>
  </Transition>
</template>

<style>
.share-root {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 85;
  justify-content: flex-end;
}
.share-backdrop {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.62);
}
.share-sheet {
  align-items: center;
  padding-top: 8px;
  border-top-left-radius: 24px;
  border-top-right-radius: 24px;
  background-image: linear-gradient(180deg, #1f1f28 0%, #141419 100%);
}
.share-grabber {
  width: 38px;
  height: 5px;
  border-radius: 3px;
  background-color: var(--label-4);
  margin-bottom: 12px;
}
.share-head {
  font-size: 17px;
  font-weight: 700;
  margin-bottom: 16px;
}
.share-card {
  width: 230px;
  padding: 16px 16px 16px 16px;
  border-radius: 22px;
  align-items: center;
  box-shadow: 0px 16px 36px rgba(0, 0, 0, 0.5);
}
.share-card-art {
  width: 198px;
  height: 198px;
  border-radius: 12px;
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
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--label-2);
}
.share-title {
  margin-top: 4px;
  font-size: 17px;
  font-weight: 800;
  text-align: center;
  color: var(--label);
}
.share-sub {
  margin-top: 2px;
  font-size: 15px;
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
  font-size: 11px;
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
  font-size: 13px;
  font-weight: 600;
  color: var(--label-2);
}
.share-url {
  margin: 16px 32px 0 32px;
  font-size: 13px;
  text-align: center;
  color: var(--label-3);
}
</style>
