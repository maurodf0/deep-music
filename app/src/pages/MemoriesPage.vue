<script setup lang="ts">
import Artwork from '../components/Artwork.vue'
import IconButton from '../components/m3/IconButton.vue'
import PageHeader from '../components/PageHeader.vue'
import StateView from '../components/StateView.vue'
import { useLibraryStore } from '../stores/library'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { artistNames, longDate } from '../utils/format'

defineOptions({ name: 'MemoriesPage' })

/** Tutti i ricordi legati ai brani, dal più recente. */
const library = useLibraryStore()
const player = usePlayerStore()
const prefs = usePrefsStore()
const ui = useUiStore()
</script>

<template>
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <PageHeader title="I tuoi ricordi" />
      <view v-for="m in library.state.memories" :key="m.id" class="me-card" :style="{ backgroundColor: prefs.scheme.surfaceContainer }" @tap="ui.memory = { track: m.track, id: m.id }">
        <text class="me-date" :style="{ color: prefs.scheme.primary }">{{ longDate(m.at) }}</text>
        <text class="me-text">{{ m.text }}</text>
        <view class="row me-track">
          <Artwork :src="m.track.artwork" :size="44" :seed="m.track.id" :radius="8" />
          <view class="fill me-track-text">
            <text class="me-track-t" text-maxline="1">{{ m.track.title }}</text>
            <text class="me-track-s" text-maxline="1">{{ artistNames(m.track.artists, '') }}</text>
          </view>
          <IconButton icon="play" variant="tonal" :label="`Riproduci ${m.track.title}`" @tap="player.playTrack(m.track, 'I tuoi ricordi')" />
        </view>
      </view>
      <StateView
        v-if="!library.state.memories.length"
        kind="empty"
        icon="edit"
        title="Ancora nessun ricordo"
        message="Dal menu ⋯ di un brano tocca «Aggiungi un ricordo» e scrivi cosa ti fa venire in mente"
      />
      <view class="bottom-spacer" />
    </view>
  </scroll-view>
</template>

<style>
.me-card {
  margin: 0 20px 12px 20px;
  padding: 16px;
  border-radius: var(--shape-card);
}
.me-date {
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.me-text {
  margin-top: 6px;
  font-size: var(--fs-body-l);
  line-height: 23px;
  color: var(--label);
}
.me-track {
  align-items: center;
  margin-top: 14px;
}
.me-track-text {
  margin: 0 12px;
}
.me-track-t {
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--label);
}
.me-track-s {
  margin-top: 1px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
</style>
