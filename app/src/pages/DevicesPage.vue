<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue-lynx'

import type { SyncDevice } from '../api/client'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import M3Switch from '../components/m3/M3Switch.vue'
import PageHeader from '../components/PageHeader.vue'
import { openExternal } from '../services/native'
import { copyText } from '../services/share'
import { platform } from '../config'
import { useAccountStore } from '../stores/account'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { prettyCode } from '../stores/together'
import { livePos, PLATFORM_ICON, useSyncStore } from '../stores/sync'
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
  <view class="fill">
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
          <view class="set-card">
            <input class="set-input" :value="name" placeholder="Es. Telefono di Mauro" :maxlength="40" @input="(e: any) => (name = e.detail.value)" />
          </view>

          <text class="set-label">Con il tuo account Google</text>
          <view class="set-card">
            <template v-if="joinReq?.state === 'waiting'">
              <text class="set-row-title">Conferma sull'altro dispositivo</text>
              <text class="set-help">Apri Deep su un dispositivo già collegato con lo stesso account Google e tocca «Consenti». Controlla che il codice sia questo:</text>
              <view class="dv-code-card"><text class="dv-code">{{ joinReq.code }}</text></view>
              <view class="dv-btn dv-btn--ghost" @tap="sync.cancelAccountJoin()">
                <text class="dv-btn-t">Annulla</text>
              </view>
            </template>
            <template v-else-if="account.loggedIn">
              <text class="set-help dv-help-top">
                Hai già Deep su un altro dispositivo con {{ account.info.email || 'lo stesso account' }}? Collegati da qui: lì ti chiederà solo di confermare.
              </text>
              <text v-if="joinReq && JOIN_MSG[joinReq.state]" class="dv-err dv-err--in">{{ JOIN_MSG[joinReq.state] }}</text>
              <view class="dv-btn" :style="{ backgroundColor: accent }" @tap="!sync.busy && sync.joinWithAccount(name)">
                <text class="dv-btn-t" :style="{ color: onAccent }">Collega con l'account Google</text>
              </view>
            </template>
            <template v-else>
              <text class="set-help dv-help-top">Accedi a YouTube Music con il tuo account Google: i dispositivi con lo stesso account si collegano con un tocco. Sul computer basta inquadrare un codice con il telefono: arrivano l'account e la tua musica.</text>
              <view class="dv-btn dv-btn--ghost" @tap="!account.busy && account.login()">
                <text class="dv-btn-t">{{ account.busy ? 'Accesso…' : platform === 'web' ? 'Accedi con il telefono' : 'Accedi con Google' }}</text>
              </view>
            </template>
          </view>

          <text class="set-label">Oppure con un codice</text>
          <view class="set-card">
            <text class="set-help dv-help-top">Lì apri Impostazioni → Dispositivi → «Collega un dispositivo» e scrivi qui il codice che compare.</text>
            <input class="set-input dv-code-in" :value="code" placeholder="ABCDE-FGHJK" :maxlength="11" @input="(e: any) => (code = e.detail.value)" @confirm="join" />
            <view class="dv-btn" :style="{ backgroundColor: accent }" @tap="!sync.busy && join()">
              <text class="dv-btn-t" :style="{ color: onAccent }">{{ sync.busy ? 'Collego…' : 'Collega' }}</text>
            </view>
          </view>

          <text class="set-label">Oppure è il primo dispositivo</text>
          <view class="set-card">
            <text class="set-help dv-help-top">
              I dati si salvano in un Gist segreto sul tuo account GitHub, cifrati. Crea un token con il permesso «gist» (si apre già compilato), copialo e incollalo qui.
            </text>
            <view class="row dv-link" @tap="createToken">
              <Icon name="link" :size="16" :color="accent" />
              <text class="dv-link-t" :style="{ color: accent }">Crea il token su GitHub</text>
            </view>
            <input class="set-input" :value="token" placeholder="ghp_…" password @input="(e: any) => (token = e.detail.value)" />
            <view class="dv-btn" :style="{ backgroundColor: accent }" @tap="!sync.busy && activate()">
              <text class="dv-btn-t" :style="{ color: onAccent }">{{ sync.busy ? 'Attivo…' : 'Attiva la sincronizzazione' }}</text>
            </view>
            <view v-if="existing" class="dv-btn dv-btn--ghost" @tap="!sync.busy && activate(true)">
              <text class="dv-btn-t">Crea comunque una sincronizzazione nuova</text>
            </view>
          </view>
          <text v-if="sync.error" class="dv-err">{{ sync.error }}</text>
        </template>

        <!-- ------------------------------------------------ attiva -->
        <template v-else>
          <text class="set-label">Questo dispositivo</text>
          <view class="set-card">
            <view class="row dv-me">
              <text class="dv-emoji">{{ PLATFORM_ICON[sync.status.device?.platform ?? ''] ?? '📱' }}</text>
              <input class="set-input fill" :value="name" :maxlength="40" @input="(e: any) => (name = e.detail.value)" @blur="saveName" @confirm="saveName" />
            </view>
            <view class="row dv-sync-row">
              <view class="fill">
                <text class="set-row-title">{{ sync.status.syncing ? 'Sincronizzo…' : `Sincronizzato ${ago(sync.status.lastSync)}` }}</text>
                <text class="set-row-sub" :class="{ 'dv-err-t': !!sync.status.lastError }">{{ sync.status.lastError || 'Libreria, ascolti, preferenze' }}</text>
              </view>
              <view class="dv-small-btn" @tap="!sync.busy && sync.syncNow()">
                <Icon name="refresh" :size="18" :color="accent" />
              </view>
            </view>
          </view>

          <text class="set-label">I tuoi dispositivi</text>
          <view class="set-card">
            <text v-if="!sync.devices.length" class="set-help dv-help-top">Nessun altro dispositivo ancora: collegane uno con il codice qui sotto.</text>
            <view v-for="(d, i) in sync.devices" :key="d.id" class="dv-dev" :class="{ 'hairline-top': i > 0 }">
              <view class="row dv-dev-head">
                <text class="dv-emoji">{{ PLATFORM_ICON[d.platform] ?? '📱' }}</text>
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
                <view class="dv-pill" :style="{ backgroundColor: accent }" @tap="sync.takeFrom(d)">
                  <Icon name="play" :size="14" :color="onAccent" />
                  <text class="dv-pill-t" :style="{ color: onAccent }">Riprendi qui</text>
                </view>
              </view>
              <view v-if="d.online && player.current" class="dv-pill dv-pill--ghost" @tap="sync.sendTo(d)">
                <Icon name="devices" :size="14" color="#ffffff" />
                <text class="dv-pill-t">Passa la musica a {{ d.name }}</text>
              </view>
            </view>
          </view>

          <text class="set-label">Collega un dispositivo</text>
          <view class="set-card">
            <template v-if="sync.pairCode">
              <view class="dv-code-card" @tap="copyCode">
                <text class="dv-code">{{ prettyCode(sync.pairCode) }}</text>
              </view>
              <text class="set-help">Sull'altro dispositivo: Impostazioni → Dispositivi → scrivi questo codice. Vale 10 minuti, tieni aperta questa pagina.</text>
            </template>
            <view v-else class="dv-btn" :style="{ backgroundColor: accent }" @tap="!sync.busy && sync.pair()">
              <text class="dv-btn-t" :style="{ color: onAccent }">Mostra il codice</text>
            </view>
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
  margin: 4px 16px 0 16px;
  padding: 22px 20px;
  border-radius: 24px;
  background-color: var(--md-surface-container);
}
.dv-hero-icon {
  width: 56px;
  height: 56px;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
}
.dv-hero-t {
  margin-top: 14px;
  margin-bottom: 8px;
  font-size: 20px;
  font-weight: 800;
  color: var(--md-on-surface);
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
  font-size: 14px;
  line-height: 20px;
  color: var(--md-on-surface-variant);
}
.dv-help-top {
  margin-top: 0;
  margin-bottom: 12px;
}
.dv-code-in {
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 2px;
}
.dv-btn {
  margin-top: 12px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
}
.dv-btn--ghost {
  background-color: var(--md-surface-container-highest);
}
.dv-btn-t {
  font-size: 15px;
  font-weight: 800;
  color: var(--md-on-surface);
}
.dv-link {
  align-items: center;
  margin-bottom: 12px;
}
.dv-link-t {
  margin-left: 6px;
  font-size: 14px;
  font-weight: 700;
}
.dv-err {
  margin: 12px 28px 0 28px;
  font-size: 13px;
  color: #ffb4ab;
}
.dv-err--in {
  margin: 0 0 4px 0;
}
.dv-err-t {
  color: #ffb4ab;
}
.dv-me {
  align-items: center;
}
.dv-emoji {
  width: 40px;
  font-size: 24px;
}
.dv-sync-row {
  margin-top: 12px;
  align-items: center;
}
.dv-small-btn {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.dv-dev {
  padding: 10px 0;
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
  border-radius: 14px;
  align-items: center;
  background-color: var(--md-surface-container-highest);
}
.dv-np-text {
  margin: 0 10px;
}
.dv-np-t {
  font-size: 15px;
  font-weight: 700;
  color: var(--md-on-surface);
}
.dv-pill {
  height: 34px;
  padding: 0 12px;
  border-radius: 17px;
  flex-direction: row;
  align-items: center;
}
.dv-pill--ghost {
  margin-top: 8px;
  align-self: flex-start;
  background-color: var(--md-surface-container-highest);
}
.dv-pill-t {
  margin-left: 6px;
  font-size: 13px;
  font-weight: 800;
  color: #ffffff;
}
.dv-code-card {
  align-items: center;
  padding: 16px 0;
  border-radius: 18px;
  background-color: var(--md-surface-container-highest);
}
.dv-code {
  font-size: 30px;
  font-weight: 800;
  letter-spacing: 3px;
  color: var(--md-on-surface);
}
.dv-danger {
  color: #ffb4ab;
}
</style>
