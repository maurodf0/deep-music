<script setup lang="ts">
import { computed } from 'vue-lynx'

import type { Shelf } from '../../../shared/music'
import { api } from '../api/client'
import BackButton from '../components/BackButton.vue'
import ShelfSection from '../components/ShelfSection.vue'
import Skeleton from '../components/Skeleton.vue'
import StateView from '../components/StateView.vue'
import { useResource } from '../composables/useResource'
import { safeAreaTop } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { moodColor, rgba } from '../utils/color'

defineOptions({ name: 'MoodPage' })

const props = defineProps<{ id: string; params?: string; title?: string }>()
const prefs = usePrefsStore()
const top = safeAreaTop()

const mood = useResource<{ title: string; shelves: Shelf[] }>(
  () => `mood:${props.id}:${props.params ?? ''}`,
  () => api.mood(props.id, props.params),
  { staleMs: 60 * 60_000 },
)

const title = computed(() => mood.data.value?.title || props.title || 'Mood')
const color = computed(() => moodColor(title.value))
const glow = computed(() => ({
  backgroundImage: `radial-gradient(circle at 20% 0%, ${rgba(color.value, 0.45)} 0%, ${rgba(color.value, 0.12)} 40%, ${rgba(color.value, 0)} 70%)`,
}))
const pinned = computed(() => prefs.state.pinnedMoods.includes(title.value))
</script>

<template>
  <view :flatten="false" class="fill">
    <BackButton />
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view class="mood-page">
        <view class="mood-glow" :style="glow" />
        <view class="mood-head" :style="{ paddingTop: `${top + 56}px` }">
          <text class="t-large-title">{{ title }}</text>
          <view class="pill mood-pin" :style="pinned ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="prefs.togglePinnedMood(title)">
            <text class="pill-text" :style="pinned ? { color: prefs.onAccent } : undefined">{{ pinned ? 'Fissato in Home' : 'Fissa in Home' }}</text>
          </view>
        </view>

        <Skeleton v-if="mood.loading.value && !mood.data.value" variant="home" />
        <StateView v-else-if="mood.error.value && !mood.data.value" kind="error" retry-label="Ricarica i brani" :message="mood.error.value" @retry="mood.reload()" />
        <ShelfSection v-for="s in mood.data.value?.shelves ?? []" :key="s.id" :shelf="s" />

        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.mood-page {
  position: relative;
}
.mood-glow {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  height: 380px;
}
.mood-head {
  padding-left: 20px;
  padding-right: 20px;
}
.mood-pin {
  align-self: flex-start;
  margin-top: 12px;
  height: 34px;
  padding: 0 16px;
}
</style>
