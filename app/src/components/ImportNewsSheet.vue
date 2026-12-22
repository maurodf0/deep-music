<script setup lang="ts">
import { safeAreaBottom } from '../config'
import { useImportAllStore } from '../stores/importall'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'
import M3Button from './m3/M3Button.vue'

/** Novità, una volta sola alla prima apertura dopo l'aggiornamento: si importa tutta la libreria. */
const all = useImportAllStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const bottom = safeAreaBottom()

function close() {
  all.newsSeen()
  all.newsOpen = false
}
function how() {
  close()
  all.guide = 0
  // il foglio che esce lascia il posto a quello che entra
  setTimeout(() => ui.openImport(), 260)
}
</script>

<template>
  <BottomSheet :open="all.newsOpen" :z="92" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="dk-center">
      <view class="in-art">
        <M3Shape name="cookie9" :size="112" :color="prefs.scheme.primaryContainer" :spin="ui.reduceMotion ? 0 : 40" />
        <view class="in-icon"><Icon name="library" :size="44" :color="prefs.scheme.onPrimaryContainer" /></view>
      </view>
      <text class="dk-title">Porta qui tutta la tua musica</text>
      <text class="dk-sub">Playlist, brani preferiti, album e artisti di Spotify: ora arrivano in Deep tutti insieme, da un solo file.</text>
    </view>
    <view class="dk-actions">
      <M3Button label="Più tardi" variant="tonal" size="md" @tap="close" />
      <view class="dk-gap" />
      <M3Button label="Scopri come" size="md" @tap="how" />
    </view>
  </BottomSheet>
</template>

<style>
.in-art {
  width: 112px;
  height: 112px;
  margin: 4px 0 16px 0;
}
.in-icon {
  position: absolute;
  left: 34px;
  top: 34px;
}
</style>
