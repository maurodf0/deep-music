<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed } from 'vue-lynx'

import PageHeader from '../components/PageHeader.vue'
import Icon from '../components/Icon.vue'
import { useHomeShelves } from '../composables/useHomeShelves'
import { safeAreaTop } from '../config'
import { LOCAL_SHELVES, usePrefsStore, type LocalShelfId } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { moodColor } from '../utils/color'
import { iconLabel } from '../utils/a11y'

defineOptions({ name: 'HomeEditPage' })

const prefs = usePrefsStore()
const ui = useUiStore()
const { allShelves, moods } = useHomeShelves()
const top = safeAreaTop()

/**
 * Le sezioni locali compaiono solo quando hanno contenuti; qui le mostriamo
 * sempre, così si possono ordinare/nascondere in anticipo.
 */
const rows = computed(() => {
  const present = new Set(allShelves.value.map((s) => s.id))
  const missingLocal = (Object.keys(LOCAL_SHELVES) as LocalShelfId[])
    .filter((id) => !present.has(id))
    .map((id) => ({ id, title: LOCAL_SHELVES[id], source: 'local' as const, empty: true }))
  const list = allShelves.value.map((s) => ({ id: s.id, title: s.title, source: s.source, empty: false }))
  return prefs.orderShelves([...list, ...missingLocal])
})
const ids = computed(() => rows.value.map((r) => r.id))

function reset() {
  prefs.resetHome()
  ui.showToast('Home ripristinata')
}
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader title="Personalizza Home" subtitle="Riordina, nascondi le sezioni e fissa i tuoi mood preferiti in cima alla Home." />

        <text class="edit-label">Sezioni</text>
        <view class="edit-card">
          <view v-for="(r, i) in rows" :key="r.id" class="edit-row" :class="{ 'hairline-top': i > 0 }">
            <view class="edit-eye" @tap="prefs.toggleShelf(r.id)" :accessibility-element="true" :accessibility-label="iconLabel(prefs.state.homeHidden.includes(r.id) ? 'eyeOff' : 'eye')">
              <Icon
                :name="prefs.state.homeHidden.includes(r.id) ? 'eyeOff' : 'eye'"
                :size="20"
                :color="prefs.state.homeHidden.includes(r.id) ? ink.tertiary : prefs.accent.colors[0]"
              />
            </view>
            <view class="fill">
              <text
                class="edit-title"
                text-maxline="1"
                :style="prefs.state.homeHidden.includes(r.id) ? { color: ink.tertiary } : undefined"
              >{{ r.title }}</text>
              <text class="edit-src">{{ r.source === 'local' ? (r.empty ? 'Per te · appare quando ascolti' : 'Per te') : 'YouTube Music' }}</text>
            </view>
            <view class="edit-arrow" @tap="prefs.moveShelf(ids, r.id, -1)" :accessibility-element="true" :accessibility-label="iconLabel('arrowUp')">
              <Icon name="arrowUp" :size="18" :color="i === 0 ? ink.faint : ink.secondary" />
            </view>
            <view class="edit-arrow" @tap="prefs.moveShelf(ids, r.id, 1)" :accessibility-element="true" :accessibility-label="iconLabel('arrowDown')">
              <Icon name="arrowDown" :size="18" :color="i === rows.length - 1 ? ink.faint : ink.secondary" />
            </view>
          </view>
        </view>

        <text v-if="moods.length" class="edit-label">Mood fissati</text>
        <view v-if="moods.length" class="edit-moods">
          <view
            v-for="m in moods"
            :key="m.title"
            class="edit-mood"
            :style="prefs.state.pinnedMoods.includes(m.title) ? { backgroundColor: moodColor(m.title) } : undefined"
            @tap="prefs.togglePinnedMood(m.title)"
          >
            <Icon v-if="prefs.state.pinnedMoods.includes(m.title)" name="check" :size="14" />
            <text class="edit-mood-text">{{ m.title }}</text>
          </view>
        </view>

        <view class="edit-reset" @tap="reset">
          <text class="edit-reset-text">Ripristina Home predefinita</text>
        </view>
        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.edit-head {
  padding: 0 20px;
}
.edit-lead {
  margin-top: 8px;
  line-height: 19px;
}
.edit-label {
  margin: 28px 36px 8px 36px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  letter-spacing: 0.1px;
  color: var(--md-primary);
}
.edit-card {
  margin: 0 20px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
}
.edit-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  min-height: 64px;
  padding: 8px 8px 8px 4px;
}
.edit-eye {
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
}
.edit-title {
  font-size: var(--fs-title-m);
  font-weight: 500;
}
.edit-src {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--md-on-surface-variant);
}
.edit-arrow {
  width: 44px;
  height: 48px;
  align-items: center;
  justify-content: center;
}
.edit-moods {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 0 20px;
}
.edit-mood {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 40px;
  padding: 0 16px;
  margin: 0 8px 8px 0;
  border-radius: 20px;
  background-color: var(--surface-2);
}
.edit-mood-text {
  margin-left: 4px;
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.edit-reset {
  margin-top: 32px;
  align-items: center;
  padding: 16px;
}
.edit-reset-text {
  font-size: var(--fs-body-l);
  color: var(--md-error);
}
</style>
