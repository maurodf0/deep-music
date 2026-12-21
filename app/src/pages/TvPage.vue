<script setup lang="ts">
import { computed, onMounted, ref } from 'vue-lynx'

import { api, type PairedTv } from '../api/client'
import Icon from '../components/Icon.vue'
import M3Button from '../components/m3/M3Button.vue'
import PageHeader from '../components/PageHeader.vue'
import { haptic, lanIp } from '../services/native'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { errorText } from '../utils/errors'

defineOptions({ name: 'TvPage' })

/**
 * Deep sulla TV (Android TV / Google TV): la TV mostra un codice, qui lo si scrive. La TV
 * poi usa il motore di questo telefono sulla rete di casa (bridge/src/tv.ts).
 */
const prefs = usePrefsStore()
const ui = useUiStore()
const accent = computed(() => prefs.accent.colors[0])

const tvs = ref<PairedTv[]>([])
const code = ref('')
const busy = ref(false)
const error = ref('')
const editing = ref<string | null>(null)
const editName = ref('')

async function load() {
  try {
    tvs.value = (await api.tv.list()).tvs
  } catch {
    /* motore non pronto: la lista resta vuota */
  }
}
onMounted(load)

/** come sulla TV: 8 caratteri, a gruppi di 4 */
const clean = computed(() => code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
const ready = computed(() => clean.value.length === 8)

async function pair() {
  if (!ready.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const r = await api.tv.pair(clean.value, await lanIp())
    if (!r.ok) {
      error.value = r.error ?? 'Collegamento non riuscito, riprova'
      return
    }
    code.value = ''
    haptic('like')
    ui.showToast('TV collegata: tra pochi secondi la vedi sullo schermo')
    await load()
  } catch (err) {
    error.value = errorText(err)
  } finally {
    busy.value = false
  }
}

async function remove(t: PairedTv) {
  tvs.value = (await api.tv.remove(t.id)).tvs
  ui.showToast(`${t.name} scollegata`)
}

function startRename(t: PairedTv) {
  editing.value = t.id
  editName.value = t.name
}
async function saveName() {
  const id = editing.value
  editing.value = null
  if (id && editName.value.trim()) tvs.value = (await api.tv.rename(id, editName.value)).tvs
}

function seen(t: PairedTv): string {
  const at = t.seenAt ?? 0
  if (!at) return 'Non ancora usata'
  const min = Math.round((Date.now() - at) / 60000)
  if (min < 2) return 'In uso adesso'
  if (min < 60) return `Usata ${min} min fa`
  const h = Math.round(min / 60)
  if (h < 24) return `Usata ${h} ${h === 1 ? 'ora' : 'ore'} fa`
  const d = Math.round(h / 24)
  return `Usata ${d} ${d === 1 ? 'giorno' : 'giorni'} fa`
}
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader title="TV" subtitle="Deep su Android TV e Google TV" />

        <view class="tv-hero">
          <view class="tv-hero-icon" :style="{ backgroundColor: prefs.scheme.secondaryContainer }">
            <Icon name="tv" :size="30" :color="prefs.scheme.onSecondaryContainer" />
          </view>
          <text class="tv-hero-t">La tua musica in grande</text>
          <text class="set-help tv-center">Sfoglia, cerca e ascolta sulla TV con il telecomando, con copertine e testi a tutto schermo. La musica passa da questo telefono: tienilo acceso, con Deep aperto, sulla stessa rete Wi-Fi.</text>
        </view>

        <text class="set-label">Collega una TV</text>
        <view class="set-card set-card--pad">
          <text class="set-help tv-help-top">Apri Deep sulla TV: compare un codice di 8 caratteri. Scrivilo qui.</text>
          <input
            class="set-input tv-code-in"
            :value="code"
            placeholder="ABCD EFGH"
            :maxlength="9"
            @input="(e: any) => ((code = e.detail.value), (error = ''))"
            @confirm="pair"
          />
          <text v-if="error" class="tv-err">{{ error }}</text>
          <M3Button class="tv-mt" :label="busy ? 'Collego…' : 'Collega'" icon="tv" size="md" block :disabled="!ready || busy" @tap="pair" />
        </view>

        <template v-if="tvs.length">
          <text class="set-label">Le tue TV</text>
          <view class="set-card set-card--list">
            <view v-for="(t, i) in tvs" :key="t.id" class="tv-item" :class="{ 'hairline-top': i > 0 }">
              <view class="row tv-row">
                <view class="tv-icon"><Icon name="tv" :size="22" :color="accent" /></view>
                <view class="fill">
                  <input
                    v-if="editing === t.id"
                    class="set-input"
                    :value="editName"
                    :maxlength="40"
                    focus
                    @input="(e: any) => (editName = e.detail.value)"
                    @blur="saveName"
                    @confirm="saveName"
                  />
                  <template v-else>
                    <text class="set-row-title">{{ t.name }}</text>
                    <text class="set-row-sub">{{ seen(t) }}</text>
                  </template>
                </view>
              </view>
              <view class="row tv-actions">
                <M3Button label="Rinomina" icon="edit" variant="tonal" size="xs" @tap="startRename(t)" />
                <M3Button label="Scollega" variant="text" size="xs" @tap="remove(t)" />
              </view>
            </view>
          </view>
        </template>

        <text class="set-label">Da sapere</text>
        <view class="set-card set-card--pad">
          <view v-for="(l, i) in [
            'Funziona con Android TV e Google TV (Android 8 o più recente), Chromecast con Google TV compreso: sulla TV si installa l\'APK «Deep-Music-…-tv.apk» della release.',
            'La TV vede solo musica e testi: account, impostazioni e statistiche restano sul telefono.',
            'Se cambi rete o riavvii il router, la TV ritrova da sola il telefono appena apri Deep.',
            'Per scollegare una TV basta toccare «Scollega»: non potrà più usare questo telefono.',
          ]" :key="i" class="row tv-point">
            <view class="tv-dot" :style="{ backgroundColor: accent }" />
            <text class="tv-point-t">{{ l }}</text>
          </view>
        </view>
        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.tv-hero {
  align-items: center;
  padding: 16px 32px 4px;
}
.tv-hero-icon {
  width: 64px;
  height: 64px;
  border-radius: var(--shape-l);
  align-items: center;
  justify-content: center;
}
.tv-hero-t {
  margin-top: 14px;
  font-family: 'Deep Display';
  font-size: var(--fs-title-l);
  color: var(--md-on-surface);
}
.tv-center {
  margin-top: 6px;
  text-align: center;
}
.tv-help-top {
  margin-top: 0;
  margin-bottom: 12px;
}
.tv-code-in {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  letter-spacing: 4px;
  text-align: center;
}
.tv-err {
  margin-top: 10px;
  font-size: var(--fs-body-m);
  color: var(--md-error);
}
.tv-mt {
  margin-top: 12px;
}
.tv-item {
  padding: 12px 0;
}
.tv-row {
  align-items: center;
}
.tv-icon {
  width: 40px;
  height: 40px;
  margin-right: 12px;
  border-radius: var(--shape-m);
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.tv-actions {
  margin-top: 10px;
  margin-left: 52px;
}
.tv-actions > * {
  margin-right: 8px;
}
.tv-point {
  align-items: flex-start;
  padding: 6px 0;
}
.tv-dot {
  width: 6px;
  height: 6px;
  margin-top: 8px;
  margin-right: 12px;
  border-radius: 3px;
}
.tv-point-t {
  flex: 1;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--md-on-surface-variant);
}
</style>
