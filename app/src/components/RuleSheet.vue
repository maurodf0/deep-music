<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { blockSheetDrag } from '../composables/sheetDrag'
import { safeAreaBottom, screenHeight } from '../config'
import { track as countUse } from '../services/usage'
import { useLibraryStore, type RulePlaylist } from '../stores/library'
import { usePrefsStore } from '../stores/prefs'
import { useRulesStore } from '../stores/rules'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { nTracks } from '../utils/format'
import { DEFAULT_RULE, ruleText, type PlaylistRule, type RuleFrom, type RuleLength, type RuleSort, type RuleWhen } from '../utils/rules'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import Chip from './m3/Chip.vue'
import M3Button from './m3/M3Button.vue'

/** Playlist con regole: si scelgono le condizioni e sotto si vede subito quanti brani ci stanno. */
const props = defineProps<{ open: boolean; pl?: RulePlaylist | null }>()
const emit = defineEmits<{ close: [] }>()

const library = useLibraryStore()
const rules = useRulesStore()
const stats = useStatsStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const router = useRouter()
const bottom = safeAreaBottom()

const name = ref('')
const rule = reactive<PlaylistRule>({ ...DEFAULT_RULE })
watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = props.pl?.name ?? ''
    Object.assign(rule, DEFAULT_RULE, props.pl?.rule)
  },
  { immediate: true },
)

const FROM: { key: RuleFrom; label: string }[] = [
  { key: 'liked', label: 'Mi piace' },
  { key: 'playlists', label: 'Le tue playlist' },
  { key: 'listened', label: 'Già ascoltati' },
  { key: 'all', label: 'Tutti' },
]
const WHEN: { key: RuleWhen; label: string }[] = [
  { key: 'any', label: 'Non importa' },
  { key: 'q30', label: 'Non da 1 mese' },
  { key: 'q90', label: 'Non da 3 mesi' },
  { key: 'q180', label: 'Non da 6 mesi' },
  { key: 'r7', label: 'Questa settimana' },
  { key: 'r30', label: 'Ultimo mese' },
  { key: 'r90', label: 'Ultimi 3 mesi' },
]
const PLAYS = [
  { key: 0, label: 'Non importa' },
  { key: 3, label: 'Almeno 3' },
  { key: 10, label: 'Almeno 10' },
  { key: 25, label: 'Almeno 25' },
]
const LENGTH: { key: RuleLength; label: string }[] = [
  { key: 'any', label: 'Qualsiasi' },
  { key: 'short', label: 'Fino a 3 min' },
  { key: 'long', label: 'Oltre 5 min' },
]
const SORT: { key: RuleSort; label: string }[] = [
  { key: 'random', label: 'Diverso ogni giorno' },
  { key: 'most', label: 'Più ascoltati' },
  { key: 'oldest', label: 'Lasciati da più tempo' },
  { key: 'recent', label: 'Ultimi ascoltati' },
]
const LIMIT = [25, 50, 100, 200].map((n) => ({ key: n, label: `${n}` }))
/** i generi che ascolti (più quello già scelto, se non è fra i primi) */
const genres = computed(() => {
  const top = stats.genreBreakdown('all').items.map((g) => g.genre).filter((g) => g !== 'Altro')
  if (rule.genre && !top.includes(rule.genre)) top.push(rule.genre)
  return [{ key: '', label: 'Tutti' }, ...top.map((g) => ({ key: g, label: g }))]
})
const groups = computed(() => [
  { title: 'Da dove', field: 'from' as const, options: FROM },
  { title: 'Quando li hai ascoltati', field: 'when' as const, options: WHEN },
  { title: 'Quante volte', field: 'minPlays' as const, options: PLAYS },
  ...(genres.value.length > 1 ? [{ title: 'Genere', field: 'genre' as const, options: genres.value }] : []),
  { title: 'Durata', field: 'length' as const, options: LENGTH },
  { title: 'Ordine', field: 'sort' as const, options: SORT },
  { title: 'Quanti brani al massimo', field: 'limit' as const, options: LIMIT },
])
function set(field: keyof PlaylistRule, value: string | number) {
  Object.assign(rule, { [field]: value })
}

const found = computed(() => (props.open ? rules.preview({ ...rule }) : []))
const covers = computed(() => found.value.slice(0, 6))
const formH = Math.round(screenHeight() * 0.46)

function save() {
  const isNew = !props.pl
  const id = library.saveRule(name.value, { ...rule, artist: rule.artist.trim() }, props.pl?.id)
  emit('close')
  if (!isNew) return
  countUse('rules')
  void router.push(`/smart/${id}`)
}
function remove() {
  if (!props.pl) return
  const { id, name: old } = props.pl
  const undo = library.deleteRule(id)
  emit('close')
  router.back()
  ui.showToast(`Eliminata «${old}»`, { icon: 'trash', action: { label: 'Annulla', run: undo } })
}
</script>

<template>
  <BottomSheet :open="open" :z="86" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="emit('close')">
    <view class="row rs-head">
      <view class="dk-badge rs-badge" :style="{ backgroundColor: prefs.accent.colors[0] }"><Icon name="sliders" :size="26" :color="prefs.onAccent" /></view>
      <view class="fill">
        <text class="dk-title rs-title">{{ pl ? 'Modifica le regole' : 'Playlist con regole' }}</text>
        <text class="dk-sub rs-sub">Si aggiorna da sola mentre ascolti</text>
      </view>
    </view>

    <scroll-view :style="{ height: `${formH}px` }" scroll-orientation="vertical" @touchstart="blockSheetDrag">
      <input class="rs-input" :value="name" placeholder="Nome, es. Da riascoltare" :maxlength="40" confirm-type="done" @input="(e: any) => (name = e.detail.value)" />
      <view v-for="g in groups" :key="g.field">
        <text class="rs-label">{{ g.title }}</text>
        <view class="row rs-chips">
          <view v-for="o in g.options" :key="o.key" class="rs-chip"><Chip :label="o.label" :selected="rule[g.field] === o.key" @tap="set(g.field, o.key)" /></view>
        </view>
      </view>
      <text class="rs-label">Artista (facoltativo)</text>
      <input class="rs-input" :value="rule.artist" placeholder="Es. Coldplay" :maxlength="40" confirm-type="done" @input="(e: any) => (rule.artist = e.detail.value)" />
    </scroll-view>

    <view class="row rs-found">
      <view class="fill">
        <text class="rs-count">{{ found.length ? nTracks(found.length) : 'Nessun brano, per ora' }}</text>
        <text class="rs-text" text-maxline="2">{{ found.length ? ruleText(rule) : 'Allarga le regole, oppure salvala: si riempirà da sola' }}</text>
      </view>
      <view class="row rs-covers">
        <view v-for="t in covers.slice(0, 3)" :key="t.id" class="rs-cover"><Artwork :src="t.artwork" :size="40" :seed="t.id" :radius="8" /></view>
      </view>
    </view>
    <view class="dk-actions">
      <M3Button v-if="pl" label="Elimina" icon="trash" variant="text" size="md" @tap="remove" />
      <M3Button v-else label="Annulla" variant="text" size="md" @tap="emit('close')" />
      <view class="dk-gap" />
      <M3Button :label="pl ? 'Salva' : 'Crea'" icon="check" size="md" @tap="save" />
    </view>
  </BottomSheet>
</template>

<style>
.rs-input::placeholder {
  color: var(--md-on-surface-variant);
}
.rs-head {
  align-items: center;
  margin-bottom: 16px;
}
.rs-badge {
  margin-right: 16px;
}
.rs-title {
  margin-top: 0;
}
.rs-sub {
  margin-top: 2px;
}
.rs-input {
  height: 50px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.rs-label {
  margin: 16px 0 8px 0;
  font-size: var(--fs-label-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.rs-chips {
  flex-wrap: wrap;
}
.rs-chip {
  margin: 0 8px 8px 0;
}
.rs-found {
  align-items: center;
  margin-top: 14px;
}
.rs-count {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.rs-text {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--md-on-surface-variant);
}
.rs-cover {
  margin-left: 6px;
}
</style>
