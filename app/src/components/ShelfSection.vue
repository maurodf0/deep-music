<script setup lang="ts">
import { computed } from 'vue-lynx'

import type { Shelf, ShelfItem, Track } from '../../../shared/music'
import { useNav } from '../composables/useNav'
import MediaCard from './MediaCard.vue'
import SectionHeader from './SectionHeader.vue'
import TrackRow from './TrackRow.vue'

/**
 * Una sezione della Home/artista. Layout:
 * - quickpicks: colonne orizzontali da 4 brani (come "Scelte rapide")
 * - cards / tracks: carosello di copertine
 * - artists: carosello di avatar tondi
 */
const props = defineProps<{ shelf: Shelf; cardSize?: number }>()
const nav = useNav()

const columns = computed(() => {
  if (props.shelf.layout !== 'quickpicks') return []
  const out: ShelfItem[][] = []
  for (let i = 0; i < props.shelf.items.length; i += 4) out.push(props.shelf.items.slice(i, i + 4))
  return out
})

const keyOf = (i: ShelfItem) => (i.type === 'track' ? i.track.id : i.collection.id)
const open = (item: ShelfItem) => nav.openItem(item, props.shelf.items, props.shelf.title)
const asTrack = (i: ShelfItem) => (i as { type: 'track'; track: Track }).track
</script>

<template>
  <view class="section anim-fade">
    <SectionHeader :title="shelf.title" :subtitle="shelf.subtitle" />

    <scroll-view v-if="shelf.layout === 'quickpicks'" class="h-scroll" scroll-orientation="horizontal">
      <view class="h-scroll-inner qp-inner">
        <view v-for="(col, ci) in columns" :key="ci" class="qp-col">
          <TrackRow
            v-for="item in col"
            :key="keyOf(item)"
            :track="asTrack(item)"
            :swipeable="false"
            @play="open(item)"
          />
        </view>
      </view>
    </scroll-view>

    <scroll-view v-else class="h-scroll" scroll-orientation="horizontal">
      <view class="h-scroll-inner">
        <MediaCard
          v-for="item in shelf.items"
          :key="keyOf(item)"
          :collection="item.type === 'collection' ? item.collection : undefined"
          :track="item.type === 'track' ? item.track : undefined"
          :size="shelf.layout === 'artists' ? 112 : shelf.layout === 'videos' ? 232 : cardSize ?? 148"
          :wide="shelf.layout === 'videos'"
          @open="open(item)"
        />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.qp-inner {
  padding-left: 0;
}
.qp-col {
  width: 86vw;
}
</style>
