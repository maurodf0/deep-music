<script setup lang="ts">
import { computed, onMounted, ref } from 'vue-lynx'

import { api, type RecentCache } from '../api/client'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import ButtonGroup from '../components/m3/ButtonGroup.vue'
import Chip from '../components/m3/Chip.vue'
import M3Switch from '../components/m3/M3Switch.vue'
import { useAutoDlStore } from '../stores/autodl'
import { useLibraryStore } from '../stores/library'
import PageHeader from '../components/PageHeader.vue'
import { useOfflineStore } from '../stores/offline'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { artistNames, hiRes, relativeTime, nTracks } from '../utils/format'
import { iconLabel } from '../utils/a11y'

defineOptions({ name: 'StoragePage' })

/**
 * Spazio dei download: quanto occupa Deep sul telefono, quanto ne resta, un
 * tetto massimo e la pulizia dei brani che non ascolti più. Sotto, i brani
 * dal meno ascoltato di recente: li togli uno a uno.
 */
const offline = useOfflineStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const s = computed(() => prefs.scheme)
onMounted(() => {
  void offline.load()
  void offline.loadAuto()
})

const MB = 1048576
function size(b: number) {
  if (!b) return '0 MB'
  const mb = b / MB
  return mb >= 1024 ? `${(mb / 1024).toFixed(1).replace('.', ',')} GB` : `${Math.max(1, Math.round(mb))} MB`
}

const used = computed(() => offline.list.bytes)
const free = computed(() => offline.list.free)
const limitMb = computed(() => offline.list.settings?.limitMb ?? 0)
const cleanDays = computed(() => offline.list.settings?.cleanDays ?? 0)
/** barra: download di Deep rispetto al tetto (o allo spazio libero se non c'è tetto) */
const ratio = computed(() => {
  const cap = limitMb.value ? limitMb.value * MB : free.value != null ? used.value + free.value : 0
  return cap ? Math.min(1, used.value / cap) : 0
})
const summary = computed(() => {
  const parts = [`${nTracks(offline.list.tracks.length)}`]
  if (limitMb.value) parts.push(`limite ${size(limitMb.value * MB)}`)
  if (free.value != null) parts.push(`${size(free.value)} liberi sul telefono`)
  return parts.join(' · ')
})

const LIMITS = [
  { key: '0', label: 'Nessuno' },
  { key: '1024', label: '1 GB' },
  { key: '2048', label: '2 GB' },
  { key: '5120', label: '5 GB' },
]
const CLEAN = [
  { key: '0', label: 'Mai' },
  { key: '30', label: '30 g' },
  { key: '60', label: '60 g' },
  { key: '90', label: '90 g' },
]
/* scarico automatico */
const auto = useAutoDlStore()
const library = useLibraryStore()
const ad = computed(() => prefs.state.autoDl)
const setAd = (p: Partial<typeof prefs.state.autoDl>) => (prefs.state.autoDl = { ...ad.value, ...p })
const adLists = computed(() => [...library.state.rules, ...library.state.playlists].map((p) => ({ id: p.id, name: p.name })))
const toggleList = (id: string) => setAd({ lists: ad.value.lists.includes(id) ? ad.value.lists.filter((x) => x !== id) : [...ad.value.lists, id] })
const MAX = ['50', '100', '200', '500'].map((k) => ({ key: k, label: k }))
const adMax = computed({ get: () => String(ad.value.max), set: (v: string) => void setAd({ max: Number(v) }) })
const autoLabel = computed(() => `${nTracks(auto.count)} ${auto.count === 1 ? 'scaricato da solo' : 'scaricati da soli'}`)
const adSub = computed(() => {
  if (!ad.value.on) return 'Deep tiene pronti da sola i brani che scegli, senza toccare quelli scaricati da te'
  if (auto.waiting === 'wifi') return 'Aspetto il Wi-Fi per scaricare'
  if (auto.waiting === 'space') return 'Spazio finito: alza il limite qui sotto o libera il telefono'
  return `${autoLabel.value}. Funziona mentre Deep è aperta`
})
async function dropAuto() {
  const n = auto.count
  await auto.removeAll().catch(() => {})
  ui.showToast(`${nTracks(n)} in meno sul telefono`, { icon: 'trash' })
}

const busy = ref(false)
async function setRule(r: { limitMb?: number; cleanDays?: number }) {
  if (busy.value) return
  busy.value = true
  const before = offline.list.tracks.length
  try {
    const l = await api.offline.settings(r)
    offline.list = l
    const gone = before - l.tracks.length
    if (gone > 0) ui.showToast(`Liberato spazio: ${gone} ${gone === 1 ? 'brano tolto' : 'brani tolti'}`)
  } catch {
    ui.showToast('Non sono riuscito a salvare la regola')
  } finally {
    busy.value = false
  }
}
const limitKey = computed({
  get: () => String(limitMb.value),
  set: (v: string) => void setRule({ limitMb: Number(v) }),
})
const cleanKey = computed({
  get: () => String(cleanDays.value),
  set: (v: string) => void setRule({ cleanDays: Number(v) }),
})
const limitSub = computed(() =>
  limitMb.value ? 'Oltre il limite Deep toglie i brani che hai ascoltato meno di recente' : 'I download possono occupare tutto lo spazio libero',
)
const cleanSub = computed(() =>
  cleanDays.value ? `Tolti da soli i brani che non ascolti da ${cleanDays.value} giorni` : 'I brani scaricati restano finché non li togli tu',
)

/* memoria degli ultimi ascolti */
const recent = ref<RecentCache | null>(null)
onMounted(() => void api.recent.get().then((r) => (recent.value = r)).catch(() => {}))
const RECENT = [
  { key: '0', label: 'Spenta' },
  { key: '500', label: '500 MB' },
  { key: '1024', label: '1 GB' },
  { key: '3072', label: '3 GB' },
]
const recentKey = computed({
  get: () => String(recent.value?.limitMb ?? 500),
  set: (v: string) => void api.recent.limit(Number(v)).then((r) => (recent.value = r)).catch(() => ui.showToast('Non sono riuscito a salvare la regola')),
})
const recentSub = computed(() =>
  recent.value?.limitMb ? 'Quello che riascolti parte subito, anche senza rete. Oltre il limite escono i più vecchi.' : 'Ogni ascolto si scarica di nuovo da YouTube',
)
async function clearRecent() {
  recent.value = await api.recent.clear().catch(() => recent.value)
}

/** brani dal meno ascoltato di recente: i primi da togliere */
const rows = computed(() => {
  const info = new Map((offline.list.items ?? []).map((i) => [i.id, i]))
  return offline.list.tracks
    .map((t) => {
      const i = info.get(t.id)
      const last = Math.max(i?.played ?? 0, i?.at ?? 0)
      return { t, bytes: i?.bytes ?? 0, last, played: !!i?.played }
    })
    .sort((a, b) => a.last - b.last)
})
const showAll = ref(false)
const visible = computed(() => (showAll.value ? rows.value : rows.value.slice(0, 30)))
async function removeOne(id: string) {
  await offline.remove([id])
}
</script>

<template>
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <PageHeader title="Spazio" subtitle="Download e ultimi ascolti" />

      <view class="sp-hero" :style="{ backgroundColor: s.surfaceContainer }">
        <text class="sp-big" :style="{ color: s.onSurface }">{{ size(used) }}</text>
        <text class="sp-sub" :style="{ color: s.onSurfaceVariant }">{{ summary }}</text>
        <view class="sp-bar" :style="{ backgroundColor: s.surfaceContainerHighest }">
          <view v-if="ratio > 0" class="sp-bar-in" :style="{ width: `${Math.round(Math.max(0.02, ratio) * 100)}%`, backgroundColor: s.primary }" />
        </view>
      </view>

      <text class="sp-label" :style="{ color: s.primary }">Scarico automatico</text>
      <view class="sp-card" :style="{ backgroundColor: s.surfaceContainer }">
        <view class="row sp-sw" @tap="setAd({ on: !ad.on })">
          <view class="fill sp-sw-t">
            <text class="sp-row-t" :style="{ color: s.onSurface }">Scarica da sola</text>
            <text class="sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ adSub }}</text>
          </view>
          <M3Switch :on="ad.on" />
        </view>
        <template v-if="ad.on">
          <text class="sp-row-t sp-gap" :style="{ color: s.onSurface }">Cosa tenere pronto</text>
          <view class="row sp-chips">
            <view class="sp-chip"><Chip label="Mi piace" :selected="ad.liked" @tap="setAd({ liked: !ad.liked })" /></view>
            <view class="sp-chip"><Chip label="In loop" :selected="ad.loop" @tap="setAd({ loop: !ad.loop })" /></view>
            <view v-for="p in adLists" :key="p.id" class="sp-chip"><Chip :label="p.name" :selected="ad.lists.includes(p.id)" @tap="toggleList(p.id)" /></view>
          </view>
          <text class="sp-row-t sp-gap" :style="{ color: s.onSurface }">Quanti brani al massimo</text>
          <view class="sp-ctrl"><ButtonGroup v-model="adMax" :options="MAX" /></view>
          <view class="row sp-sw sp-gap" @tap="setAd({ mobile: !ad.mobile })">
            <view class="fill sp-sw-t">
              <text class="sp-row-t" :style="{ color: s.onSurface }">Anche con i dati mobili</text>
              <text class="sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ ad.mobile ? 'Può consumare molti giga' : 'Scarica solo con il Wi-Fi' }}</text>
            </view>
            <M3Switch :on="ad.mobile" />
          </view>
        </template>
        <view v-else-if="auto.count" class="row sp-recent">
          <text class="fill sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ autoLabel }}</text>
          <view class="sp-recent-btn" @tap="dropAuto"><text class="sp-more-t" :style="{ color: s.primary }">Togli</text></view>
        </view>
      </view>

      <text class="sp-label" :style="{ color: s.primary }">Regole</text>
      <view class="sp-card" :style="{ backgroundColor: s.surfaceContainer }">
        <text class="sp-row-t" :style="{ color: s.onSurface }">Spazio massimo</text>
        <text class="sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ limitSub }}</text>
        <view class="sp-ctrl"><ButtonGroup v-model="limitKey" :options="LIMITS" /></view>
      </view>
      <view class="sp-card" :style="{ backgroundColor: s.surfaceContainer }">
        <text class="sp-row-t" :style="{ color: s.onSurface }">Togli i brani non ascoltati</text>
        <text class="sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ cleanSub }}</text>
        <view class="sp-ctrl"><ButtonGroup v-model="cleanKey" :options="CLEAN" /></view>
      </view>

      <text class="sp-label" :style="{ color: s.primary }">Ultimi ascolti</text>
      <view class="sp-card" :style="{ backgroundColor: s.surfaceContainer }">
        <text class="sp-row-t" :style="{ color: s.onSurface }">Tieni pronti i brani ascoltati</text>
        <text class="sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ recentSub }}</text>
        <view class="sp-ctrl"><ButtonGroup v-model="recentKey" :options="RECENT" /></view>
        <view v-if="recent?.bytes" class="row sp-recent">
          <text class="fill sp-row-s" :style="{ color: s.onSurfaceVariant }">{{ nTracks(recent.tracks) }} · {{ size(recent.bytes) }}</text>
          <view class="sp-recent-btn" @tap="clearRecent"><text class="sp-more-t" :style="{ color: s.primary }">Svuota</text></view>
        </view>
      </view>

      <text v-if="rows.length" class="sp-label" :style="{ color: s.primary }">Ascoltati meno di recente</text>
      <view v-for="r in visible" :key="r.t.id" class="row sp-track">
        <Artwork :src="hiRes(r.t.artwork, 120)" :size="44" :seed="r.t.id" :radius="8" />
        <view class="fill sp-track-text">
          <text class="sp-track-t" text-maxline="1" :style="{ color: s.onSurface }">{{ r.t.title }}</text>
          <text class="sp-track-s" text-maxline="1" :style="{ color: s.onSurfaceVariant }">
            {{ size(r.bytes) }} · {{ r.played ? `ascoltato ${relativeTime(r.last)}` : `scaricato ${relativeTime(r.last)}` }} · {{ artistNames(r.t.artists, '') }}
          </text>
        </view>
        <view class="sp-del" @tap="removeOne(r.t.id)" :accessibility-element="true" :accessibility-label="iconLabel('trash')">
          <Icon name="trash" :size="20" :color="s.onSurfaceVariant" />
        </view>
      </view>
      <view v-if="rows.length > 30 && !showAll" class="sp-more" @tap="showAll = true">
        <text class="sp-more-t" :style="{ color: s.primary }">Mostra tutti ({{ rows.length }})</text>
      </view>
      <view v-if="!rows.length" class="sp-empty">
        <text class="sp-row-s" :style="{ color: s.onSurfaceVariant }">Nessun brano scaricato. Apri un album o una playlist e tocca «Scarica» per ascoltarli senza rete.</text>
      </view>
      <view class="bottom-spacer" />
    </view>
  </scroll-view>
</template>

<style>
.sp-sw {
  align-items: center;
}
.sp-sw-t {
  margin-right: 16px;
}
.sp-gap {
  margin-top: 18px;
}
.sp-chips {
  flex-wrap: wrap;
  margin-top: 10px;
}
.sp-chip {
  margin: 0 8px 8px 0;
}
.sp-hero {
  margin: 12px 20px 0 20px;
  padding: 20px;
  border-radius: var(--shape-card);
}
.sp-big {
  font-size: var(--fs-display);
  font-weight: 700;
}
.sp-sub {
  font-size: var(--fs-body-m);
  margin-top: 4px;
}
.sp-bar {
  height: 10px;
  border-radius: 5px;
  margin-top: 16px;
  overflow: hidden;
}
.sp-bar-in {
  height: 10px;
  border-radius: 5px;
}
.sp-label {
  font-size: var(--fs-label-l);
  font-weight: 500;
  margin: 28px 36px 8px 36px;
}
.sp-card {
  margin: 0 20px 8px 20px;
  padding: 16px;
  border-radius: var(--shape-card);
}
.sp-row-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.sp-row-s {
  font-size: var(--fs-body-s);
  margin-top: 2px;
}
.sp-ctrl {
  margin-top: 12px;
}
.sp-track {
  align-items: center;
  padding: 8px 8px 8px 20px;
}
.sp-track-text {
  margin-left: 12px;
}
.sp-track-t {
  font-size: var(--fs-body-l);
}
.sp-track-s {
  font-size: var(--fs-body-s);
  margin-top: 2px;
}
.sp-del {
  width: 48px;
  height: 48px;
  align-items: center;
  justify-content: center;
}
.sp-more {
  padding: 14px 20px;
}
.sp-more-t {
  font-size: var(--fs-label-l);
  font-weight: 600;
}
.sp-empty {
  padding: 8px 20px;
}
.sp-recent {
  margin-top: 8px;
  align-items: center;
}
.sp-recent-btn {
  height: 48px;
  padding: 0 8px;
  justify-content: center;
}
</style>
