<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue-lynx'

import type { SyncDevice } from '../api/client'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import M3Button from '../components/m3/M3Button.vue'
import M3Switch from '../components/m3/M3Switch.vue'
import PageHeader from '../components/PageHeader.vue'
import { openExternal } from '../services/native'
import { copyText } from '../services/share'
import { platform } from '../config'
import { useAccountStore } from '../stores/account'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { prettyCode } from '../stores/together'
import { livePos, platformIcon, useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import { artistNames, formatTime } from '../utils/format'

defineOptions({ name: 'DevicesPage' })

/**
 * Dispositivi: la stessa libreria, statistiche e preferenze su telefono,
 * Mac, iPhone e PC, e «riprendi da dove eri» da un dispositivo all'altro.
 */
const sync = useSyncStore()
const prefs = usePrefsStore()
const player = usePlayerStore()
const ui = useUiStore()
const account = useAccountStore()
const joinReq = computed(() => sync.status.join ?? null)
const JOIN_MSG: Record<string, string> = {
  denied: 'Richiesta rifiutata sull\'altro dispositivo.',
  timeout: 'Nessuna risposta: sull\'altro dispositivo Deep deve essere aperta.',
  error: 'Collegamento non riuscito, riprova.',
}

const name = ref('')
const token = ref('')
const code = ref('')
const existing = ref(false)
onMounted(async () => {
  await sync.refresh()
  name.value = sync.status.device?.name ?? sync.status.suggestedName ?? ''
})
watch(
  () => sync.status.device?.name,
  (n) => n && (name.value = n),
)

const accent = computed(() => prefs.accent.colors[0])
const onAccent = computed(() => prefs.onAccent)

async function activate(force = false) {
  const r = await sync.setup(token.value, name.value, force)
  existing.value = !!r?.existing
  if (r?.ok) {
    token.value = ''
    ui.showToast('Sincronizzazione attiva')
  }
}
async function join() {
  if (await sync.join(code.value, name.value)) {
    code.value = ''
    ui.showToast('Dispositivo collegato: i dati arrivano tra poco')
  }
}
function saveName() {
  const n = name.value.trim()
  if (n && n !== sync.status.device?.name) void sync.rename(n)
}
function createToken() {
  openExternal('https://github.com/settings/tokens/new?scopes=gist&description=Deep%20Music')
}
function copyCode() {
  if (copyText(prettyCode(sync.pairCode))) ui.showToast('Codice copiato')
}

function ago(ms?: number) {
  if (!ms) return 'mai'
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 60) return 'adesso'
  if (s < 3600) return `${Math.round(s / 60)} min fa`
  if (s < 86400) return `${Math.round(s / 3600)} h fa`
  return `${Math.round(s / 86400)} g fa`
}
function deviceSub(d: SyncDevice) {
  if (d.online && d.np?.playing) return `Sta suonando · ${formatTime(livePos(d.np))}`
  if (d.online) return 'Online'
  return `Visto ${ago(d.seen)}`
}
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader title="Dispositivi" subtitle="La tua musica uguale ovunque" />

        <!-- ---------------------------------------------- non attiva -->
        <template v-if="!sync.configured">
          <view class="dv-hero">
            <view class="dv-hero-icon" :style="{ backgroundColor: accent }"><Icon name="devices" :size="30" :color="onAccent" /></view>
            <text class="dv-hero-t">Telefono, Mac, iPhone e PC: una sola Deep</text>
            <view v-for="(l, i) in [
              'Stessa libreria, playlist, Mi piace e statistiche su tutti i dispositivi',
              'Riprendi il brano da dove eri, o passa la musica da un dispositivo all\'altro',
              'Accedi a YouTube Music una volta sola',
              'Tutto cifrato con una chiave che resta sui tuoi dispositivi',
            ]" :key="i" class="row dv-point">
              <view class="dv-dot" :style="{ backgroundColor: accent }" />
              <text class="dv-point-t">{{ l }}</text>
            </view>
          </view>

          <text class="set-label">Nome di questo dispositivo</text>
          <view class="set-card set-card--pad">
            <input class="set-input" :value="name" placeholder="Es. Telefono di Mauro" :maxlength="40" @input="(e: any) => (name = e.detail.value)" />
          </view>

          <!-- computer: il modo più semplice è il QR inquadrato dal telefono -->
          <template v-if="platform === 'web'">
            <text class="set-label">Con il telefono</text>
            <view class="set-card set-card--pad">
              <text class="set-help dv-help-top">Hai Deep sul telefono? Inquadra un codice con la fotocamera e tocca «Consenti»: arrivano il tuo account e la tua musica.</text>
              <M3Button label="Collega con il telefono" icon="qr" size="md" block @tap="account.login()" />
            </view>
          </template>

          <text class="set-label">Con il tuo account Google</text>
          <view class="set-card set-card--pad">
            <template v-if="joinReq?.state === 'waiting'">
              <text class="set-row-title">Conferma sull'altro dispositivo</text>
              <text class="set-help dv-help-gap">Apri Deep su un dispositivo già collegato con lo stesso account Google e tocca «Consenti». Controlla che il codice sia questo:</text>
              <view class="dv-code-card"><text class="dv-code">{{ joinReq.code }}</text></view>
              <M3Button class="dv-mt" label="Annulla" variant="tonal" size="md" block @tap="sync.cancelAccountJoin()" />
            </template>
            <template v-else-if="account.loggedIn">
              <text class="set-help dv-help-top">
                Hai già Deep su un altro dispositivo con {{ account.info.email || 'lo stesso account' }}? Collegati da qui: lì ti chiederà solo di confermare.
              </text>
              <text v-if="joinReq && (joinReq.error || JOIN_MSG[joinReq.state])" class="dv-err dv-err--in">{{ joinReq.error || JOIN_MSG[joinReq.state] }}</text>
              <M3Button label="Collega con l'account Google" icon="user" size="md" block :disabled="sync.busy" @tap="sync.joinWithAccount(name)" />
            </template>
            <template v-else>
              <text class="set-help dv-help-top">Accedi a YouTube Music con il tuo account Google: i dispositivi con lo stesso account si collegano con un tocco.</text>
              <M3Button :label="account.busy ? 'Accesso…' : 'Accedi con Google'" variant="tonal" size="md" block @tap="!account.busy && account.login()" />
            </template>
          </view>

          <text class="set-label">Oppure con un codice</text>
          <view class="set-card set-card--pad">
            <text class="set-help dv-help-top">Sull'altro dispositivo apri Impostazioni, Dispositivi, «Collega un dispositivo». Poi scrivi qui il codice che compare.</text>
            <input class="set-input dv-code-in" :value="code" placeholder="ABCDE-FGHJK" :maxlength="11" @input="(e: any) => (code = e.detail.value)" @confirm="join" />
            <M3Button class="dv-mt" :label="sync.busy ? 'Collego… (fino a 40 secondi)' : 'Collega'" size="md" block :disabled="sync.busy" @tap="join" />
          </view>

          <text class="set-label">Oppure è il primo dispositivo</text>
          <view class="set-card set-card--pad">
            <text class="set-help dv-help-top">
              I dati si salvano in un Gist segreto sul tuo account GitHub, cifrati. Crea un token con il permesso «gist» (si apre già compilato), copialo e incollalo qui.
            </text>
            <view class="row dv-link" @tap="createToken">
              <Icon name="link" :size="16" :color="accent" />
              <text class="dv-link-t" :style="{ color: accent }">Crea il token su GitHub</text>
            </view>
            <input class="set-input" :value="token" placeholder="ghp_…" password @input="(e: any) => (token = e.detail.value)" />
            <M3Button class="dv-mt" :label="sync.busy ? 'Attivo…' : 'Attiva la sincronizzazione'" size="md" block :disabled="sync.busy" @tap="activate()" />
            <M3Button v-if="existing" class="dv-mt" label="Crea comunque una sincronizzazione nuova" variant="tonal" size="md" block @tap="activate(true)" />
          </view>
          <text v-if="sync.error" class="dv-err">{{ sync.error }}</text>
        </template>

        <!-- ------------------------------------------------ attiva -->
        <template v-else>
          <text class="set-label">Questo dispositivo</text>
          <view class="set-card set-card--pad">
            <view class="row dv-me">
              <view class="dv-dev-icon"><Icon :name="platformIcon(sync.status.device?.platform)" :size="22" :color="accent" /></view>
              <input class="set-input fill" :value="name" :maxlength="40" @input="(e: any) => (name = e.detail.value)" @blur="saveName" @confirm="saveName" />
            </view>
            <view class="row dv-sync-row">
              <view class="fill">
                <text class="set-row-title">{{ sync.status.syncing ? 'Sincronizzo…' : `Sincronizzato ${ago(sync.status.lastSync)}` }}</text>
                <text class="set-row-sub" :class="{ 'dv-err-t': !!sync.status.lastError }">{{ sync.status.lastError || 'Libreria, ascolti, preferenze' }}</text>
              </view>
              <M3Button icon="refresh" variant="tonal" size="sm" @tap="!sync.busy && sync.syncNow()" />
            </view>
          </view>

          <text class="set-label">I tuoi dispositivi</text>
          <view class="set-card set-card--pad">
            <text v-if="!sync.devices.length" class="set-help dv-help-top">Nessun altro dispositivo ancora: collegane uno con il codice qui sotto.</text>
            <view v-for="(d, i) in sync.devices" :key="d.id" class="dv-dev" :class="{ 'hairline-top': i > 0 }">
              <view class="row dv-dev-head">
                <view class="dv-dev-icon"><Icon :name="platformIcon(d.platform)" :size="22" :color="accent" /></view>
                <view class="fill">
                  <text class="set-row-title">{{ d.name }}</text>
                  <view class="row dv-state">
                    <view v-if="d.online" class="dv-online" />
                    <text class="set-row-sub">{{ deviceSub(d) }}</text>
                  </view>
                </view>
              </view>
              <view v-if="d.np" class="row dv-np">
                <Artwork :src="d.np.track.artwork" :size="44" :radius="8" />
                <view class="fill dv-np-text">
                  <text class="dv-np-t" text-maxline="1">{{ d.np.track.title }}</text>
                  <text class="set-row-sub" text-maxline="1">{{ artistNames(d.np.track.artists, '') }}</text>
                </view>
                <M3Button label="Riprendi qui" icon="play" size="xs" @tap="sync.takeFrom(d)" />
              </view>
              <M3Button v-if="d.online && player.current" class="dv-mt-s" :label="`Passa la musica a ${d.name}`" icon="devices" variant="tonal" size="xs" @tap="sync.sendTo(d)" />
            </view>
          </view>

          <text class="set-label">Collega un dispositivo</text>
          <view class="set-card set-card--pad">
            <template v-if="sync.pairCode">
              <view class="dv-code-card" @tap="copyCode">
                <text class="dv-code">{{ prettyCode(sync.pairCode) }}</text>
              </view>
              <text class="set-help dv-help-gap">Sull'altro dispositivo: apri Impostazioni, poi Dispositivi, e scrivi questo codice. Vale 10 minuti, tieni aperta questa pagina.</text>
            </template>
            <template v-else>
              <text class="set-help dv-help-top">Su un computer basta toccare «Collega con il telefono» e inquadrare il codice che compare. Per un altro telefono usa il codice qui sotto.</text>
              <M3Button label="Mostra il codice" size="md" block :disabled="sync.busy" @tap="sync.pair()" />
            </template>
          </view>

          <text class="set-label">Opzioni</text>
          <view class="set-card">
            <view class="row set-row" @tap="sync.setAccount(!sync.status.account)">
              <view class="fill">
                <text class="set-row-title">Accesso a YouTube Music</text>
                <text class="set-row-sub">Accedi su un dispositivo, gli altri si collegano da soli</text>
              </view>
              <M3Switch :on="!!sync.status.account" />
            </view>
            <view class="row set-row hairline-top" @tap="sync.leave()">
              <view class="fill">
                <text class="set-row-title dv-danger">Scollega questo dispositivo</text>
                <text class="set-row-sub">I dati restano qui e sugli altri dispositivi</text>
              </view>
            </view>
          </view>
          <text v-if="sync.error" class="dv-err">{{ sync.error }}</text>
          <text class="set-foot">I dati sono cifrati prima di lasciare il dispositivo: GitHub e il relay vedono solo byte illeggibili.</text>
        </template>
        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.dv-hero {
  margin: 12px 20px 0 20px;
  padding: 20px 16px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
}
.dv-hero-icon {
  width: 56px;
  height: 56px;
  border-radius: var(--shape-l);
  align-items: center;
  justify-content: center;
}
.dv-hero-t {
  margin-top: 14px;
  margin-bottom: 8px;
  font-family: 'Deep Display';
  font-weight: normal;
  font-size: var(--fs-headline-s);
  letter-spacing: 0.3px;
  color: var(--md-on-surface);
}
.dv-mt {
  margin-top: 12px;
}
.dv-mt-s {
  margin-top: 8px;
  align-self: flex-start;
}
.dv-dev-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--shape-m);
  margin-right: 12px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.dv-point {
  margin-top: 8px;
  align-items: flex-start;
}
.dv-dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  margin-top: 8px;
  margin-right: 10px;
}
.dv-point-t {
  flex: 1;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--md-on-surface-variant);
}
.dv-help-gap {
  margin-top: 12px;
  margin-bottom: 12px;
}
.dv-help-top {
  margin-top: 0;
  margin-bottom: 12px;
}
.dv-code-in {
  font-size: var(--fs-title-m);
  font-weight: 500;
  letter-spacing: 2px;
}
.dv-link {
  align-items: center;
  margin-bottom: 12px;
}
.dv-link-t {
  margin-left: 6px;
  font-size: var(--fs-body-m);
  font-weight: 500;
}
.dv-err {
  margin: 12px 36px 0 36px;
  font-size: var(--fs-body-s);
  color: var(--md-error);
}
.dv-err--in {
  margin: 0 0 4px 0;
}
.dv-err-t {
  color: var(--md-error);
}
.dv-me {
  align-items: center;
}
.dv-sync-row {
  margin-top: 12px;
  align-items: center;
}
.dv-dev {
  padding: 12px 0;
}
.dv-dev-head {
  align-items: center;
}
.dv-state {
  align-items: center;
}
.dv-online {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-right: 6px;
  margin-top: 2px;
  background-color: #4ade80;
}
.dv-np {
  margin-top: 10px;
  padding: 8px;
  border-radius: var(--shape-m);
  align-items: center;
  background-color: var(--md-surface-container-highest);
}
.dv-np-text {
  margin: 0 10px;
}
.dv-np-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
}
.dv-code-card {
  align-items: center;
  padding: 16px 0;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-highest);
}
.dv-code {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-l);
  letter-spacing: 4px;
  color: var(--md-on-surface);
}
.dv-danger {
  color: var(--md-error);
}
</style>
