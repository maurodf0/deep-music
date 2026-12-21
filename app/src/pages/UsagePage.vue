<script setup lang="ts">
import { computed, onMounted, ref } from 'vue-lynx'

import type { UsageDashboard, UsageRow } from '../../../shared/usage'
import { api } from '../api/client'
import BarChart from '../components/BarChart.vue'
import Icon from '../components/Icon.vue'
import PageHeader from '../components/PageHeader.vue'
import Skeleton from '../components/Skeleton.vue'
import { usePrefsStore } from '../stores/prefs'
import { ink } from '../utils/tokens'
import { errorText } from '../utils/errors'
import { iconLabel } from '../utils/a11y'

/**
 * Cruscotto del creatore: chi usa Deep, cosa usa e cosa no, cosa dice il
 * sondaggio. I dati arrivano cifrati e si decifrano solo su questo
 * dispositivo, con la chiave del creatore (bridge/src/telemetry.ts).
 */
defineOptions({ name: 'UsagePage' })

const prefs = usePrefsStore()
const data = ref<UsageDashboard | null>(null)
const loading = ref(false)
const error = ref('')

async function load(force = false) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    data.value = await api.usage.dashboard(force)
  } catch (e) {
    error.value = errorText(e)
  } finally {
    loading.value = false
  }
}
onMounted(() => load())

const pad = (n: number) => String(n).padStart(2, '0')
const subtitle = computed(() => {
  if (loading.value) return 'Leggo e decifro i dati…'
  const d = data.value
  if (!d) return 'Solo tu vedi questa pagina'
  const t = new Date(d.updatedAt)
  return `Solo tu vedi questa pagina · aggiornata alle ${pad(t.getHours())}:${pad(t.getMinutes())}`
})
const sourceWarning = computed(() => {
  const d = data.value
  if (!d) return ''
  if (!d.archiveOk && !d.liveOk) return 'Né l\'archivio né il relay rispondono: controlla la connessione.'
  if (!d.archiveOk) return 'Archivio non raggiungibile: vedi solo i messaggi delle ultime ore.'
  if (!d.liveOk) return 'Relay non raggiungibile: mancano i messaggi delle ultime ore.'
  return ''
})

const kpis = computed(() => {
  const d = data.value?.devices
  if (!d) return []
  return [
    { label: 'Attivi oggi', value: d.today },
    { label: 'Ultimi 7 giorni', value: d.week },
    { label: 'Ultimi 30 giorni', value: d.month },
    { label: 'Nuovi in 30 giorni', value: d.newMonth },
    { label: 'Dispositivi in tutto', value: d.total },
    { label: 'Risposte al sondaggio', value: data.value?.survey.count ?? 0 },
  ]
})

const used = (rows: UsageRow[]) => rows.filter((r) => r.users > 0)
const unused = (rows: UsageRow[]) => rows.filter((r) => r.users === 0)
const barStyle = (pct: number) => ({ width: `${Math.max(2, Math.min(100, pct))}%`, backgroundColor: prefs.accent.colors[0] })
const shareOf = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0)
const times = (n: number) => (n === 1 ? '1 volta' : `${n} volte`)
const devs = (n: number) => (n === 1 ? '1 dispositivo' : `${n} dispositivi`)

const ratingMax = computed(() => Math.max(1, ...(data.value?.survey.ratings ?? [0])))
const dec = (n: number) => String(n).replace('.', ',')
function when(at: number) {
  const t = new Date(at)
  return `${t.getDate()}/${t.getMonth() + 1} ${pad(t.getHours())}:${pad(t.getMinutes())}`
}
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader title="Uso dell'app" :subtitle="subtitle">
          <view class="us-refresh" @tap="load(true)" :accessibility-element="true" :accessibility-label="iconLabel('refresh')"><Icon name="refresh" :size="20" :color="ink.secondary" /></view>
        </PageHeader>

        <Skeleton v-if="loading && !data" variant="list" :rows="7" />
        <view v-if="error" class="set-card set-card--first set-card--pad">
          <text class="set-row-title">Non riesco a leggere le statistiche</text>
          <text class="set-row-sub">{{ error }}</text>
        </view>

        <template v-if="data">
          <view v-if="sourceWarning" class="set-card set-card--first set-card--pad">
            <text class="set-row-sub">{{ sourceWarning }}</text>
          </view>

          <!-- chi usa l'app -->
          <text class="set-label set-label--first">Chi usa Deep</text>
          <view class="us-kpis">
            <view v-for="k in kpis" :key="k.label" class="us-kpi">
              <text class="us-kpi-v">{{ k.value }}</text>
              <text class="us-kpi-l">{{ k.label }}</text>
            </view>
          </view>
          <view class="set-card set-card--gap set-card--pad">
            <text class="set-row-title">Dispositivi attivi al giorno</text>
            <text class="set-row-sub">Ultimi {{ data.days }} giorni · tocca una barra per il valore</text>
            <view class="us-chart">
              <BarChart :data="data.daily" :color="prefs.accent.colors[0]" :height="110" :label-every="5" :format="(v: number) => devs(v)" />
            </view>
          </view>

          <view class="set-card set-card--gap set-card--pad">
            <text class="set-row-title">Ascolti negli ultimi {{ data.days }} giorni</text>
            <text class="set-row-sub">{{ data.listening.plays }} brani ascoltati · {{ dec(data.listening.perDeviceDay) }} al giorno per dispositivo attivo</text>
          </view>

          <text class="set-label">Piattaforme e versioni (attivi in 30 giorni)</text>
          <view class="set-card set-card--pad">
            <view v-for="p in data.platforms" :key="'p' + p.name" class="us-row">
              <view class="row us-row-head">
                <text class="us-row-t fill">{{ p.name }}</text>
                <text class="us-row-n">{{ p.n }}</text>
              </view>
              <view class="us-track"><view class="us-bar" :style="barStyle(shareOf(p.n, data.devices.month))" /></view>
            </view>
            <view class="hairline-top us-sep" />
            <view v-for="v in data.versions" :key="'v' + v.name" class="us-row">
              <view class="row us-row-head">
                <text class="us-row-t fill">Versione {{ v.name }}</text>
                <text class="us-row-n">{{ v.n }}</text>
              </view>
              <view class="us-track"><view class="us-bar" :style="barStyle(shareOf(v.n, data.devices.month))" /></view>
            </view>
            <text v-if="!data.platforms.length" class="set-row-sub">Ancora nessun dato: i primi arrivano quando gli amici aggiornano l'app.</text>
          </view>

          <!-- cosa si usa -->
          <text class="set-label">Funzioni più usate</text>
          <view class="set-card set-card--pad">
            <text class="set-row-sub us-intro">% dei dispositivi attivi che le hanno usate almeno una volta in {{ data.days }} giorni</text>
            <view v-for="r in used(data.features)" :key="r.id" class="us-row">
              <view class="row us-row-head">
                <text class="us-row-t fill">{{ r.label }}</text>
                <text class="us-row-n">{{ r.pct }}%</text>
              </view>
              <view class="us-track"><view class="us-bar" :style="barStyle(r.pct)" /></view>
              <text class="us-row-s">{{ devs(r.users) }} · {{ times(r.count) }}</text>
            </view>
          </view>
          <template v-if="unused(data.features).length">
            <text class="set-label">Mai usate in {{ data.days }} giorni</text>
            <view class="set-card set-card--pad">
              <text class="us-chips">{{ unused(data.features).map((r) => r.label).join(' · ') }}</text>
            </view>
          </template>

          <text class="set-label">Pagine visitate</text>
          <view class="set-card set-card--pad">
            <view v-for="r in used(data.pages)" :key="r.id" class="us-row">
              <view class="row us-row-head">
                <text class="us-row-t fill">{{ r.label }}</text>
                <text class="us-row-n">{{ r.pct }}%</text>
              </view>
              <view class="us-track"><view class="us-bar" :style="barStyle(r.pct)" /></view>
              <text class="us-row-s">{{ devs(r.users) }} · {{ times(r.count) }}</text>
            </view>
            <text v-if="unused(data.pages).length" class="set-row-sub us-never">Mai aperte: {{ unused(data.pages).map((r) => r.label).join(', ') }}</text>
          </view>

          <text class="set-label">Impostazioni cambiate</text>
          <view class="set-card set-card--pad">
            <view v-for="r in data.settings" :key="r.id" class="row us-set">
              <text class="us-row-t fill">{{ r.label }}</text>
              <text class="us-row-n">{{ r.users ? `${r.pct}%` : '—' }}</text>
            </view>
          </view>

          <!-- sondaggio -->
          <text class="set-label">Sondaggio</text>
          <view class="set-card set-card--pad">
            <template v-if="data.survey.count">
              <view class="row us-score">
                <text class="us-kpi-v">{{ data.survey.avg ? dec(data.survey.avg) : '—' }}</text>
                <view class="fill us-score-t">
                  <text class="set-row-title">Voto medio su 5</text>
                  <text class="set-row-sub">{{ data.survey.count }} {{ data.survey.count === 1 ? 'risposta' : 'risposte' }}</text>
                </view>
              </view>
              <view v-for="(n, i) in data.survey.ratings" :key="i" class="row us-rate">
                <text class="us-rate-l">{{ i + 1 }}</text>
                <view class="us-track fill"><view class="us-bar" :style="barStyle((n / ratingMax) * 100)" /></view>
                <text class="us-rate-n">{{ n }}</text>
              </view>
            </template>
            <text v-else class="set-row-sub">Ancora nessuna risposta. Il sondaggio si apre da solo dopo una settimana d'uso, oppure da «Dicci la tua» in Aiuto e info.</text>
          </view>

          <template v-if="data.survey.count">
            <template v-for="g in [
              { t: 'Cosa piace', rows: data.survey.likes },
              { t: 'Cosa non va', rows: data.survey.problems },
              { t: 'Cosa vorrebbero', rows: data.survey.wishes },
            ]" :key="g.t">
              <text class="set-label">{{ g.t }}</text>
              <view class="set-card set-card--pad">
                <view v-for="r in used(g.rows)" :key="r.id" class="us-row">
                  <view class="row us-row-head">
                    <text class="us-row-t fill">{{ r.label }}</text>
                    <text class="us-row-n">{{ r.users }}</text>
                  </view>
                  <view class="us-track"><view class="us-bar" :style="barStyle(r.pct)" /></view>
                </view>
                <text v-if="!used(g.rows).length" class="set-row-sub">Nessuno l'ha scelto</text>
              </view>
            </template>

            <text class="set-label">Commenti</text>
            <view class="set-card set-card--pad">
              <text v-if="!data.survey.comments.length" class="set-row-sub">Nessun commento scritto</text>
              <view v-for="(c, i) in data.survey.comments" :key="c.at + '-' + i" class="us-comment" :class="{ 'hairline-top': i > 0 }">
                <text class="us-row-s">{{ when(c.at) }} · {{ c.platform }} · {{ c.version }}{{ c.rating ? ` · voto ${c.rating}` : '' }}</text>
                <text v-if="c.bad" class="us-comment-t"><text class="us-comment-k">Non va: </text>{{ c.bad }}</text>
                <text v-if="c.idea" class="us-comment-t"><text class="us-comment-k">Idea: </text>{{ c.idea }}</text>
              </view>
            </view>
          </template>

          <text class="us-foot">I dati sono anonimi: un id casuale per installazione, nessun brano né account. Più dispositivi della stessa persona contano separatamente.</text>
        </template>

        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.us-refresh {
  width: 48px;
  height: 48px;
  align-items: center;
  justify-content: center;
}
.us-kpis {
  flex-direction: row;
  flex-wrap: wrap;
  padding: 0 12px;
}
.us-kpi {
  width: 31%;
  margin: 0 1% 8px 1%;
  padding: 14px 12px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
}
.us-kpi-v {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-l);
  color: var(--md-on-surface);
}
.us-kpi-l {
  margin-top: 2px;
  font-size: var(--fs-label-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.us-chart {
  margin-top: 14px;
}
.us-intro {
  margin-bottom: 4px;
}
.us-row {
  padding: 8px 0;
}
.us-row-head {
  align-items: center;
}
.us-row-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
}
.us-row-n {
  margin-left: 12px;
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.us-row-s {
  margin-top: 4px;
  font-size: var(--fs-label-m);
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.us-track {
  margin-top: 6px;
  height: 6px;
  border-radius: 3px;
  background-color: var(--md-surface-container-highest);
}
.us-bar {
  height: 6px;
  border-radius: 3px;
}
.us-sep {
  margin: 8px 0;
}
.us-chips {
  font-size: var(--fs-body-m);
  line-height: 21px;
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
.us-never {
  margin-top: 8px;
}
.us-set {
  min-height: 40px;
  align-items: center;
}
.us-score {
  align-items: center;
  margin-bottom: 8px;
}
.us-score-t {
  margin-left: 14px;
}
.us-rate {
  align-items: center;
  height: 24px;
}
.us-rate .us-track {
  margin-top: 0;
}
.us-rate-l,
.us-rate-n {
  width: 24px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  color: var(--md-on-surface-variant);
}
.us-rate-n {
  text-align: right;
}
.us-comment {
  padding: 12px 0;
}
.us-comment-t {
  margin-top: 6px;
  font-size: var(--fs-body-l);
  line-height: 21px;
  font-weight: 500;
  color: var(--md-on-surface);
}
.us-comment-k {
  font-weight: 700;
  color: var(--md-primary);
}
.us-foot {
  margin: 20px 28px 0 28px;
  font-size: var(--fs-label-m);
  line-height: 17px;
  color: var(--md-on-surface-variant);
}
</style>
