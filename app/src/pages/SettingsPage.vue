<script setup lang="ts">
import { ink, status } from '../utils/tokens'
import { computed } from 'vue-lynx'
import { useRouter } from 'vue-router'

import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import type { IconName } from '../components/icons'
import M3Shape from '../components/M3Shape.vue'
import PageHeader from '../components/PageHeader.vue'
import type { ShapeName } from '../utils/shapes'
import { appVersion } from '../config'
import { canTv } from '../services/native'
import { useAccountStore } from '../stores/account'
import { useSyncStore } from '../stores/sync'
import { useOfflineStore } from '../stores/offline'
import { usePrefsStore } from '../stores/prefs'
import { useUpdateStore } from '../stores/update'

defineOptions({ name: 'SettingsPage' })

const prefs = usePrefsStore()
const account = useAccountStore()
const sync = useSyncStore()
const offline = useOfflineStore()
const router = useRouter()
const updates = useUpdateStore()

interface Row {
  path: string
  title: string
  sub: string
  icon: IconName
  shape: ShapeName
  tone: 'primary' | 'secondary' | 'tertiary' | 'neutral'
}

const EQ_LABEL: Record<string, string> = { flat: 'normale', bass: 'bassi', vocal: 'voce', treble: 'acuti', loud: 'loudness', rock: 'rock', electronic: 'elettronica', acoustic: 'acustica', custom: 'personalizzato' }

const tvOk = canTv()

/** riga di riepilogo: voci attive separate da «·», con la maiuscola iniziale; se non c'è niente, il testo di riserva */
function summary(parts: string[], fallback: string): string {
  const text = parts.filter(Boolean).join(' · ')
  return text ? text[0].toUpperCase() + text.slice(1) : fallback
}

/** Le 4 pagine: ogni voce ha titolo, una riga che dice cosa contiene e porta a una sola pagina. */
const rows = computed<Row[]>(() => {
  const mode = { preset: prefs.accent.name, custom: 'colore personalizzato', artwork: 'colori dalla copertina' }[prefs.state.accentMode]
  return [
    {
      path: '/settings/account',
      title: 'Account e sincronizzazione',
      sub: account.loggedIn ? `YouTube Music collegato${account.lastfm.user ? ' · Last.fm ' + account.lastfm.user : ''}` : 'Accedi con Google, Last.fm',
      icon: 'user',
      shape: 'cookie9',
      tone: 'primary',
    },
    {
      path: '/settings/devices',
      title: 'Dispositivi',
      sub: sync.configured
        ? `${sync.status.device?.name ?? 'Questo dispositivo'} · ${sync.devices.length ? `altri ${sync.devices.length}` : 'nessun altro collegato'}`
        : 'Stessa libreria ovunque, riprendi da un altro dispositivo',
      icon: 'devices',
      shape: 'sun',
      tone: 'secondary',
    },
    ...(tvOk
      ? [
          {
            path: '/settings/tv',
            title: 'TV',
            sub: 'Deep su Android TV e Google TV, con il telecomando',
            icon: 'tv',
            shape: 'pill',
            tone: 'tertiary',
          } as Row,
        ]
      : []),
    {
      path: '/settings/listening',
      title: 'Ascolto',
      sub: summary(
        [
          prefs.state.crossfade ? `dissolvenza ${prefs.state.crossfade} s` : '',
          prefs.state.eq !== 'flat' ? `equalizzatore ${EQ_LABEL[prefs.state.eq]}` : '',
          prefs.state.normalize ? 'volume uniforme' : '',
          offline.list.tracks.length ? `${offline.list.tracks.length === 1 ? '1 brano scaricato' : `${offline.list.tracks.length} brani scaricati`}` : '',
        ],
        'Qualità, equalizzatore e download',
      ),
      icon: 'eq',
      shape: 'clover',
      tone: 'tertiary',
    },
    {
      path: '/settings/appearance',
      title: 'Aspetto',
      sub: summary([mode, prefs.state.playerStyle === 'fullbleed' ? 'player a tutto schermo' : 'player centrato'], ''),
      icon: 'sparkle',
      shape: 'flower',
      tone: 'secondary',
    },
    { path: '/settings/help', title: 'Aiuto e info', sub: `Guida, privacy · Deep Music ${updates.status?.current ?? appVersion()}`, icon: 'help', shape: 'gem', tone: 'neutral' },
  ]
})
/** ogni sezione ha la sua forma M3 e il suo ruolo tonale, come le impostazioni di Android 16 */
function tone(t: Row['tone']): { bg: string; fg: string } {
  const sc = prefs.scheme
  if (t === 'primary') return { bg: sc.primaryContainer, fg: sc.onPrimaryContainer }
  if (t === 'secondary') return { bg: sc.secondaryContainer, fg: sc.onSecondaryContainer }
  if (t === 'tertiary') return { bg: sc.tertiaryContainer, fg: sc.onTertiaryContainer }
  return { bg: sc.surfaceContainerHighest, fg: sc.onSurfaceVariant }
}

function go(path: string) {
  router.push(path)
}
</script>

<template>
  <view :flatten="false" class="fill">
    <scroll-view class="page-scroll" scroll-orientation="vertical">
      <view>
        <PageHeader title="Impostazioni" />

        <!-- account -->
        <view class="row set-acc" @tap="go('/settings/account')">
          <Artwork v-if="account.info.photo" :src="account.info.photo" :size="56" round />
          <view v-else class="set-avatar set-avatar--lg set-avatar--shape">
            <M3Shape class="set-tile-shape" name="cookie12" :size="56" :color="prefs.scheme.primary" />
            <text v-if="account.loggedIn" class="set-avatar-text" :style="{ color: prefs.scheme.onPrimary }">{{ account.initial || 'G' }}</text>
            <Icon v-else name="user" :size="26" :color="prefs.scheme.onPrimary" />
          </view>
          <view class="fill set-account-text">
            <text class="set-acc-name" text-maxline="1">{{ account.loggedIn ? account.info.name : 'Ospite' }}</text>
            <text class="set-row-sub" text-maxline="2">{{ account.loggedIn ? account.info.email || 'Account Google collegato' : 'Accedi con Google per sincronizzare la tua musica' }}</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <view class="set-card set-card--list set-card--first">
          <view
            v-for="(r, i) in rows"
            :key="r.path"
            class="row set-nav"
            :class="{ 'set-nav--first': i === 0, 'set-nav--last': i === rows.length - 1 }"
            @tap="go(r.path)"
          >
            <view class="set-tile">
              <M3Shape class="set-tile-shape" :name="r.shape" :size="44" :color="tone(r.tone).bg" />
              <Icon :name="r.icon" :size="20" :color="tone(r.tone).fg" />
            </view>
            <view class="fill set-nav-text">
              <text class="set-row-title">{{ r.title }}</text>
              <text class="set-row-sub" text-maxline="2">{{ r.sub }}</text>
            </view>
            <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
          </view>
        </view>

        <text class="set-foot">Deep Music · musica da YouTube Music</text>
        <view class="bottom-spacer" />
      </view>
    </scroll-view>
  </view>
</template>

<style>
.set-title {
  padding: 0 20px;
}
.set-label {
  margin: 28px 36px 8px 36px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  letter-spacing: 0.1px;
  color: var(--md-primary);
}
.set-card {
  margin: 0 20px;
  padding: 4px 16px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
}
/* scheda con testo, campi o pulsanti al posto delle righe (le righe hanno già il loro spazio) */
.set-card--pad {
  padding: 16px;
}
.set-field-label {
  font-size: var(--fs-body-s);
  color: var(--label-2);
  margin-bottom: 8px;
}
.set-input::placeholder {
  color: var(--md-on-surface-variant);
}
.set-input {
  height: 52px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  caret-color: var(--md-primary);
  background-color: var(--md-surface-container-highest);
  font-size: var(--fs-body-l);
  color: var(--label);
}
.set-btn {
  margin-left: 0;
}
.set-swatch-mini {
  width: 34px;
  height: 34px;
  border-radius: 17px;
  margin-right: 12px;
}
.set-swatches {
  justify-content: space-between;
}
.set-swatch-cell {
  align-items: center;
}
.set-swatch {
  width: 46px;
  height: 46px;
  border-radius: 23px;
  align-items: center;
  justify-content: center;
}
.set-swatch-name {
  margin-top: 8px;
  font-size: var(--fs-label-s);
  color: var(--label-2);
}
.set-row {
  min-height: 56px;
  padding: 12px 0;
}
/* il testo non tocca mai interruttori, frecce e pulsanti a destra */
.set-row .fill {
  margin-right: 16px;
}
.set-row-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
}
.set-row-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--md-on-surface-variant);
}
.set-badge {
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
  padding: 4px 8px;
  border-radius: var(--shape-s);
  background-color: var(--surface-2);
}
.switch {
  width: 50px;
  height: 30px;
  border-radius: 15px;
  padding: 2px;
  background-color: rgba(120, 120, 128, 0.36);
}
.switch-knob {
  width: 26px;
  height: 26px;
  border-radius: 13px;
  background-color: var(--label);
  transform: translateX(0px);
  transition: transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.switch-knob--on {
  transform: translateX(20px);
}
.set-bridge-row {
  margin-top: 12px;
  margin-bottom: 12px;
}
.set-status {
  margin-left: 12px;
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.set-help {
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--label-2);
}
.set-foot {
  margin: 32px 36px 0 36px;
  text-align: center;
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--label-2);
}
.set-avatar {
  width: 46px;
  height: 46px;
  border-radius: 23px;
  align-items: center;
  justify-content: center;
}
.set-avatar--guest {
  background-color: var(--surface-3);
}
.set-avatar-text {
  font-size: var(--fs-title-l);
  font-weight: 700;
  color: var(--label);
}
.set-account-text {
  margin-left: 16px;
  min-width: 0;
}
.set-google {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  height: 56px;
  margin-top: 4px;
  margin-bottom: 12px;
  border-radius: 28px;
  background-color: var(--label);
}
.set-google-text {
  margin-left: 12px;
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: #1f1f1f;
}
.set-chips {
  flex-wrap: wrap;
  margin-top: 12px;
  margin-bottom: -8px;
}
.set-chip {
  height: 40px;
  padding: 0 16px;
  margin: 0 8px 8px 0;
  border-radius: 20px;
  justify-content: center;
  background-color: var(--surface-2);
}
.set-chip-text {
  font-size: var(--fs-body-m);
  font-weight: 500;
}
.set-input--gap {
  margin-top: 8px;
}
.set-help--top {
  margin: 4px 0 12px 0;
}
.set-label--first {
  margin-top: 16px;
}
.set-card--first {
  margin-top: 16px;
}
.set-card--gap {
  margin-top: 16px;
}
/* lista segmentata M3 Expressive: voci separate da 2px, angoli esterni ampi */
.set-card--list {
  padding: 0;
  background-color: transparent;
}
.set-acc {
  margin: 16px 20px 0 20px;
  padding: 16px;
  border-radius: var(--shape-sheet);
  background-color: var(--md-surface-container-high);
}
.set-acc-name {
  font-size: var(--fs-title-l);
  font-weight: 500;
}
.set-avatar--lg {
  width: 56px;
  height: 56px;
  border-radius: 28px;
}
.set-nav {
  min-height: 72px;
  padding: 8px 16px;
  margin-top: 2px;
  border-radius: var(--shape-xs);
  background-color: var(--md-surface-container);
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.set-nav--first {
  margin-top: 0;
  border-top-left-radius: 20px;
  border-top-right-radius: 20px;
}
.set-nav--last {
  border-bottom-left-radius: 20px;
  border-bottom-right-radius: 20px;
}
.set-nav:active {
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-high);
}
/* titolo di una sezione dentro le pagine-gruppo (Ascolto, Account, Aiuto e info) */
.set-group {
  margin: 40px 20px 12px 20px;
  font-size: var(--fs-title-l);
  color: var(--label);
  font-weight: 500;
}
.set-tile + .fill {
  margin-left: 16px;
}
.set-nav-text {
  margin-left: 16px;
  margin-right: 12px;
  min-width: 0;
}
.set-tile {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
  margin-right: 0;
}
.set-tile-shape {
  position: absolute;
  left: 0;
  top: 0;
}
.set-avatar--shape {
  position: relative;
  background-color: transparent;
}
.set-nav:active .set-tile-shape {
  transform: rotate(30deg) scale(1.06);
}
.set-tile-shape {
  transition: transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}
.set-danger {
  color: var(--md-error);
}
.set-ok {
  color: #34d399;
}
.set-bl {
  align-items: flex-start;
  padding: 4px 0;
}
.set-dot {
  width: 6px;
  height: 6px;
  margin-top: 7px;
  margin-right: 12px;
  border-radius: 3px;
  background-color: var(--md-primary);
}
.set-bullet {
  flex: 1;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--label-2);
}
.set-faq {
  padding: 16px 0;
}
.set-faq-a {
  margin-top: 8px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--label-2);
}
.set-guide {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin: 16px 20px 0 20px;
  padding: 16px;
  border-radius: var(--shape-card);
}
.set-guide-t {
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: var(--label);
}
.set-guide-s {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--label);
}
.set-guide-go {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  background-color: var(--label);
  align-items: center;
  justify-content: center;
}
.set-about {
  align-items: center;
  padding: 24px 0 8px 0;
}
.set-about-name {
  margin-top: 16px;
  font-size: var(--fs-headline-s);
  font-weight: normal;
  letter-spacing: 1px;
  font-family: 'Deep Display';
}
.set-about-ver {
  margin-top: 4px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
</style>
