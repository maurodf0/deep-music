<script setup lang="ts">
import { computed, provide, reactive, ref, watch } from 'vue-lynx'

import type { ExploreFeed, HomeFeed, Palette } from '../../../shared/music'
import { api } from '../api/client'
import { SURFACE_KEY } from '../composables/useSurface'
import { useResource } from '../composables/useResource'
import { platform, safeAreaBottom, safeAreaTop, screenWidth } from '../config'
import { eqGains, type EqPreset } from '../services/audio'
import { askNotifications, canAlarm } from '../services/native'
import { cachedPalette, fetchPalette } from '../services/palettes'
import { NEUTRAL_TINT } from '../services/tint'
import { useAccountStore } from '../stores/account'
import { useImportAllStore } from '../stores/importall'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { moodColor, rgba } from '../utils/color'
import { SHAPE_CYCLE, shapeFor } from '../utils/shapes'
import { surfaceFrom } from '../utils/surface'
import CoverWall from './CoverWall.vue'
import DeepLogo from './DeepLogo.vue'
import EqBars from './EqBars.vue'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'
import M3Switch from './m3/M3Switch.vue'
import Segmented from './Segmented.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Primo avvio (e Impostazioni → Aiuto), in sei passi:
 *  0. muro di copertine vere che scorre: "tutta la musica è qui";
 *  1. gusti: chip M3 che cambiano forma, finiscono in cima alla Home;
 *  2. suono: la qualità massima è già accesa, qui si sceglie il carattere;
 *  3. colore: tocchi una copertina e l'onboarding stesso si ricolora;
 *  4. il resto: le funzioni da accendere e quelle da conoscere;
 *  5. accesso con Google o come ospite, con le forme dei gusti scelti.
 * Ogni passo si può saltare; nessun passo è obbligatorio.
 */
const prefs = usePrefsStore()
const ui = useUiStore()
const account = useAccountStore()
const top = safeAreaTop()
const bottom = safeAreaBottom()
const still = computed(() => prefs.state.reduceMotion)

/* ------------------------------------------------------------------ dati */
// stesse chiavi della Home e di Cerca: quello che si carica qui è già pronto dopo
const home = useResource<HomeFeed>(() => 'home', () => api.home(), { staleMs: 10 * 60_000 })
const explore = useResource<ExploreFeed>(() => 'explore', () => api.explore(), { staleMs: 30 * 60_000 })

interface Cover {
  src: string
  title: string
  subtitle: string
}

/** copertine quadrate da Home ed Esplora, senza doppioni (le miniature video 16:9 restano fuori) */
const covers = computed<Cover[]>(() => {
  const out: Cover[] = []
  const seen = new Set<string>()
  const add = (src: string | undefined, title: string, subtitle = '') => {
    if (!src || seen.has(src) || src.includes('/hq720.jpg') || src.includes('/mqdefault.jpg')) return
    seen.add(src)
    out.push({ src, title, subtitle })
  }
  for (const c of explore.data.value?.newReleases ?? []) add(c.artwork, c.title, c.subtitle)
  for (const s of home.data.value?.shelves ?? []) {
    if (s.layout === 'videos') continue
    for (const it of s.items) {
      if (it.type === 'collection') add(it.collection.artwork, it.collection.title, it.collection.subtitle)
      else add(it.track.artwork, it.track.title, it.track.artists.map((a) => a.name).join(', '))
    }
  }
  for (const t of explore.data.value?.trending ?? []) add(t.artwork, t.title, t.artists.map((a) => a.name).join(', '))
  return out
})
const wallCovers = computed(() => covers.value.slice(0, 24).map((c) => c.src))

/* ----------------------------------------------------------------- passi */
const STEPS = 6
const i = ref(0)
const last = computed(() => i.value === STEPS - 1)

function next() {
  if (i.value === 1) savePicks()
  if (last.value) finish()
  else i.value++
}
function back() {
  if (i.value > 0) i.value--
}
function finish() {
  savePicks()
  prefs.state.onboarded = true
  ui.onboardingOpen = false
  // chi comincia adesso l'ha già visto nella guida
  useImportAllStore().newsSeen()
  askNotifications()
  // dopo la dissolvenza della guida
  if (importSpotify.value) setTimeout(() => ui.openImport(), 450)
}
async function loginAndFinish() {
  await account.login()
  finish()
}

/* ------------------------------------------------------------ 1 · gusti */
const FALLBACK_MOODS = ['Pop', 'Rock', 'Hip-hop', 'Relax', 'Dance ed elettronica', 'Indie', 'Jazz', 'R&B e soul', 'Allenamento', 'Concentrazione', 'Latino', 'Classica', 'Metal', 'Party', 'Romantica', 'Anni \'80']
const moods = computed<string[]>(() => {
  // mood della Home (quelli che verranno fissati) più i generi di Esplora, senza doppioni e senza podcast
  const titles: string[] = []
  for (const m of [...(home.data.value?.moods ?? []), ...(explore.data.value?.moods ?? [])]) {
    const t = m.title.trim()
    if (t && !/podcast/i.test(t) && !titles.some((x) => x.toLowerCase() === t.toLowerCase())) titles.push(t)
  }
  return (titles.length ? titles : FALLBACK_MOODS).slice(0, 28)
})
const picked = ref<string[]>(prefs.state.pinnedMoods.slice())
function togglePick(title: string) {
  const k = picked.value.indexOf(title)
  picked.value = k >= 0 ? picked.value.filter((t) => t !== title) : [...picked.value, title]
}
let saved = false
function savePicks() {
  if (saved && !picked.value.length) return
  saved = true
  prefs.state.pinnedMoods = picked.value.slice()
}
const moodShape = shapeFor
const constellation = computed(() => picked.value.slice(-6).map((t) => ({ title: t, shape: moodShape(t), color: moodColor(t) })))
/** senza scelte il pulsante diventa tonale: «Più tardi» non è l'azione principale */
const quiet = computed(() => i.value === 1 && !picked.value.length)
const pickLabel = computed(() => {
  const n = picked.value.length
  if (!n) return 'Più tardi'
  return n === 1 ? 'Continua · 1 scelto' : `Continua · ${n} scelti`
})

/* ------------------------------------------------------------ 2 · suono */
/** cosa offre davvero YouTube a questo dispositivo (misurato dal motore) */
const sound = ref<{ aac: number; opus: number; premium: boolean } | null>(null)
watch(
  i,
  (n) => {
    if (n !== 1 || sound.value) return
    api.quality.get().then((r) => (sound.value = r.available)).catch(() => {})
  },
)
const bestRate = computed(() => (sound.value ? Math.max(sound.value.aac, sound.value.opus) : 0))
const bestQuality = computed(() => prefs.state.audioQuality !== 'standard')
const qualityText = computed(() => {
  if (!bestQuality.value) return 'Spenta: consuma un po\' meno dati, ma si sente'
  if (!bestRate.value) return 'La versione più fedele di ogni brano, sempre'
  return `${sound.value!.premium ? 'Con il tuo Premium' : 'Ora per te'}: fino a ${bestRate.value} kbps`
})
const EQ_CHOICES: Array<{ key: EqPreset; label: string }> = [
  { key: 'flat', label: 'Fedele' },
  { key: 'bass', label: 'Bassi' },
  { key: 'vocal', label: 'Voci' },
]
const EQ_HINT: Partial<Record<EqPreset, string>> = {
  flat: 'La musica com\'è stata registrata, senza ritocchi.',
  bass: 'Più spinta in basso: buono con le cuffie piccole.',
  vocal: 'Voci e parole in primo piano.',
}
const eqHint = computed(() => EQ_HINT[prefs.state.eq] ?? 'Hai già un equalizzatore tuo: resta quello finché non scegli.')
/** un'onda di barre che l'equalizzatore spinge su e giù: si vede cosa cambia */
const EQ_WAVE = [30, 44, 56, 48, 60, 50, 57, 45, 38, 28]
const eqBars = computed(() => eqGains(prefs.state.eq, prefs.state.eqBands).map((g, k) => Math.max(10, Math.min(76, Math.round(EQ_WAVE[k] + g * 3.6)))))

/* ------------------------------------------------------------ 4 · altro */
const importSpotify = ref(false)
const android = platform === 'Android'
const EXTRAS = [
  { icon: 'lyrics', title: 'Testi a tempo', sub: 'Seguono la voce, anche tradotti' },
  { icon: 'download', title: 'Musica senza rete', sub: 'Scarica album e playlist con un tocco' },
  { icon: 'together', title: 'Ascolta insieme', sub: 'La stessa canzone con un amico, nello stesso momento' },
  { icon: 'devices', title: 'Un ascolto, più dispositivi', sub: 'Inizi sul telefono e continui sul computer' },
] as const

/* ----------------------------------------------------------- 3 · colore */
const colorCovers = computed(() => covers.value.slice(0, 6))
const palettes = reactive<Record<string, Palette>>({})
const sel = ref(0)
watch(
  colorCovers,
  (list) => {
    for (const c of list) {
      if (palettes[c.src]) continue
      const hit = cachedPalette(c.src)
      if (hit) palettes[c.src] = hit
      else fetchPalette(c.src).then((p) => (palettes[c.src] = p)).catch(() => {})
    }
  },
  { immediate: true },
)

/** colore del marchio finché non si è scelta una copertina */
const BRAND: Palette = { primary: '#0b2a33', secondary: '#00d8ff', deep: '#07070b', isLight: false, accent: '#00d8ff', edge: '#07070b', edgeIsLight: false }
const activePalette = computed<Palette>(() => {
  if (i.value < 3) return BRAND
  const c = colorCovers.value[sel.value]
  const p = c && palettes[c.src]
  if (!p) return BRAND
  return { ...p, accent: p.accent ?? NEUTRAL_TINT }
})
const surface = computed(() => surfaceFrom(activePalette.value, prefs.state.surfaceStyle, prefs.state.gradientIntensity, undefined, prefs.state.colorStyle))
// pulsanti e gruppi M3 dentro l'onboarding prendono i colori della copertina scelta
provide(SURFACE_KEY, surface)
const m = computed(() => surface.value.scheme)

const tile = computed(() => Math.floor((Math.min(screenWidth(), 480) - 48 - 24) / 3))
function tileStyle(k: number) {
  const on = k === sel.value
  const s = tile.value
  return {
    width: `${s}px`,
    height: `${s}px`,
    borderRadius: `${on ? s / 2 : 24}px`,
    backgroundColor: on ? m.value.primary : 'transparent',
    transform: `scale(${on ? 1.04 : 0.92})`,
  }
}
function imgStyle(k: number) {
  const on = k === sel.value
  const s = tile.value - 8
  return { width: `${s}px`, height: `${s}px`, borderRadius: `${on ? s / 2 : 20}px` }
}
const demo = computed(() => colorCovers.value[sel.value])
const COLOR_STYLES = [
  { key: 'material' as const, label: 'Material 3' },
  { key: 'vivid' as const, label: 'Accesi' },
]

/* --------------------------------------------------------------- sfondo */
const bg = computed(() => {
  if (i.value === 0) return { backgroundColor: '#07070b' }
  const c = m.value.primary
  return {
    backgroundColor: m.value.surface,
    backgroundImage: `radial-gradient(circle at 50% 12%, ${rgba(c, 0.26)} 0%, ${rgba(c, 0.08)} 40%, ${rgba(c, 0)} 72%)`,
  }
})
const ink = computed(() => (i.value === 0 ? { title: '#ffffff', body: '#c3c8cd' } : { title: m.value.onSurface, body: m.value.onSurfaceVariant }))
const ctaStyle = computed(() =>
  i.value === 0 ? { backgroundColor: '#f4f6f8', color: '#0b0c0f' } : { backgroundColor: m.value.primary, color: m.value.onPrimary },
)
/** forme intorno al logo finale: i gusti scelti, o tre forme nei toni della copertina */
const orbit = computed(() => {
  const list = constellation.value.slice(0, 4)
  if (list.length) return list
  return [
    { title: 'a', shape: SHAPE_CYCLE[1], color: m.value.tertiary ?? m.value.secondary },
    { title: 'b', shape: SHAPE_CYCLE[2], color: m.value.secondary },
    { title: 'c', shape: SHAPE_CYCLE[3], color: m.value.primary },
  ]
})
const finalText = computed(() =>
  account.loggedIn
    ? 'Mi piace, playlist e cronologia sono già qui.'
    : "Con l'account Google ritrovi «Mi piace», playlist e cronologia. Oppure entra come ospite: puoi accedere più tardi.",
)
const ORBIT_POS = [
  { left: '6px', top: '18px', size: 64 },
  { right: '0px', top: '0px', size: 52 },
  { right: '14px', bottom: '8px', size: 72 },
  { left: '22px', bottom: '0px', size: 44 },
]
</script>

<template>
  <view class="ob" :style="bg">
    <!-- 0 · muro di copertine -->
    <template v-if="i === 0">
      <CoverWall :covers="wallCovers" :still="still" />
      <view class="ob-scrim" />
    </template>

    <!-- barra in alto: indietro, avanzamento, salta -->
    <view class="row ob-top" :style="{ paddingTop: `${top + 8}px` }">
      <view class="row ob-top-left">
        <view v-if="i > 0" class="ob-back m3s-sm-round" :style="{ backgroundColor: m.surfaceContainerHigh }" @tap="back" :accessibility-element="true" :accessibility-label="iconLabel('chevronLeft')">
          <Icon name="chevronLeft" :size="22" :color="m.onSurface" />
        </view>
        <view class="row ob-progress">
          <view
            v-for="k in STEPS"
            :key="k"
            class="ob-seg"
            :style="{
              width: k - 1 === i ? '28px' : '8px',
              backgroundColor: k - 1 <= i ? (i === 0 ? '#ffffff' : m.primary) : i === 0 ? 'rgba(255,255,255,0.28)' : m.outlineVariant,
            }"
          />
        </view>
      </view>
      <view v-if="!last" class="ob-skip m3s-sm-round" :style="{ backgroundColor: i === 0 ? 'rgba(7,7,11,0.55)' : m.surfaceContainerHigh }" @tap="finish">
        <text class="ob-skip-text" :style="{ color: i === 0 ? '#ffffff' : m.onSurface }">Salta</text>
      </view>
    </view>

    <view :key="i" class="ob-body">
      <!-- 0 · benvenuto -->
      <view v-if="i === 0" class="ob-fill ob-end">
        <text class="ob-hero cascade" :style="{ color: ink.title }">Milioni di dischi.{{ '\n' }}Un colore alla volta.</text>
        <text class="ob-text cascade" :style="{ color: ink.body, animationDelay: '90ms' }">Tutto YouTube Music, senza pubblicità e senza niente da configurare.</text>
      </view>

      <!-- 1 · gusti -->
      <view v-else-if="i === 1" class="ob-fill">
        <view class="row ob-constellation cascade">
          <view v-if="!constellation.length" class="row">
            <M3Shape name="cookie9" :size="44" :color="m.primaryContainer" :spin="still ? 0 : 30" />
            <M3Shape name="clover" :size="44" :color="m.secondaryContainer" :spin="still ? 0 : 36" :reverse="true" />
            <M3Shape name="pill" :size="44" :color="m.tertiaryContainer" />
          </view>
          <view v-for="(s, k) in constellation" :key="s.title" class="ob-star anim-pop" :style="{ marginLeft: k ? '-6px' : '0px' }">
            <M3Shape :name="s.shape" :size="48" :color="s.color" :spin="still || s.shape === 'pill' ? 0 : 20 + k * 4" :reverse="k % 2 === 1" />
          </view>
        </view>
        <text class="ob-title cascade" :style="{ color: ink.title, animationDelay: '60ms' }">Che musica ti piace?</text>
        <text class="ob-text cascade" :style="{ color: ink.body, animationDelay: '120ms' }">Scegline qualcuna: la mettiamo in cima alla Home. Puoi cambiarla quando vuoi.</text>
        <scroll-view class="ob-chips-scroll cascade" scroll-orientation="vertical" :style="{ animationDelay: '180ms' }">
          <view class="ob-chips">
            <view
              v-for="t in moods"
              :key="t"
              class="row ob-chip"
              :class="{ 'ob-chip--on': picked.includes(t) }"
              :style="
                picked.includes(t)
                  ? { backgroundColor: moodColor(t), borderColor: moodColor(t) }
                  : { backgroundColor: m.surfaceContainerLow, borderColor: m.outlineVariant }
              "
              @tap="togglePick(t)"
            >
              <Icon v-if="picked.includes(t)" name="check" :size="18" color="#0b0b10" />
              <text class="ob-chip-text" :style="{ color: picked.includes(t) ? '#0b0b10' : m.onSurface, marginLeft: picked.includes(t) ? '6px' : '0px' }">{{ t }}</text>
            </view>
          </view>
        </scroll-view>
        <!-- la lista sfuma sopra i pulsanti: si capisce che continua -->
        <view class="ob-chips-fade" :style="{ backgroundImage: `linear-gradient(180deg, ${rgba(m.surface, 0)} 0%, ${m.surface} 100%)` }" :user-interaction-enabled="false" />
      </view>

      <!-- 2 · suono -->
      <view v-else-if="i === 2" class="ob-fill">
        <view class="row ob-eq cascade">
          <view v-for="(h, k) in eqBars" :key="k" class="ob-eq-bar" :style="{ height: `${h}px`, backgroundColor: k % 3 === 1 ? m.tertiary : m.primary, opacity: bestQuality ? 1 : 0.45 }" />
        </view>
        <text class="ob-title cascade" :style="{ color: ink.title, animationDelay: '40ms' }">Il suono migliore,{{ '\n' }}già acceso.</text>
        <text class="ob-text cascade" :style="{ color: ink.body, animationDelay: '80ms' }">Deep prende la versione più fedele che YouTube Music ti offre. Se hai Premium, con l'accesso arriva fino a 256 kbps.</text>
        <view class="ob-card cascade" :style="{ backgroundColor: m.surfaceContainerHigh, animationDelay: '120ms' }">
          <view class="row ob-opt" :accessibility-element="true" accessibility-label="Qualità massima" @tap="prefs.state.audioQuality = bestQuality ? 'standard' : 'high'">
            <view class="ob-opt-info">
              <text class="ob-opt-title" :style="{ color: m.onSurface }">Qualità massima</text>
              <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">{{ qualityText }}</text>
            </view>
            <M3Switch :on="bestQuality" />
          </view>
          <view class="row ob-opt" :accessibility-element="true" accessibility-label="Stesso volume per tutti i brani" @tap="prefs.state.normalize = !prefs.state.normalize">
            <view class="ob-opt-info">
              <text class="ob-opt-title" :style="{ color: m.onSurface }">Stesso volume per tutti</text>
              <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">Niente sbalzi tra un brano e l'altro</text>
            </view>
            <M3Switch :on="prefs.state.normalize" />
          </view>
          <view v-if="android" class="row ob-opt" :accessibility-element="true" accessibility-label="Audio spaziale" @tap="prefs.state.spatialAudio = !prefs.state.spatialAudio">
            <view class="ob-opt-info">
              <text class="ob-opt-title" :style="{ color: m.onSurface }">Audio spaziale</text>
              <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">Ti avvolge, con le cuffie compatibili</text>
            </view>
            <M3Switch :on="prefs.state.spatialAudio" />
          </view>
        </view>
        <view class="ob-style cascade" :style="{ animationDelay: '160ms' }">
          <Segmented v-model="prefs.state.eq" :options="EQ_CHOICES" />
          <text class="ob-eq-hint" :style="{ color: m.onSurfaceVariant }">{{ eqHint }}</text>
        </view>
      </view>

      <!-- 4 · tutto il resto -->
      <view v-else-if="i === 4" class="ob-fill">
        <text class="ob-title cascade" :style="{ color: ink.title }">Pronto anche{{ '\n' }}per tutto il resto.</text>
        <scroll-view class="ob-more cascade" scroll-orientation="vertical" :style="{ animationDelay: '60ms' }">
          <view class="ob-card" :style="{ backgroundColor: m.surfaceContainerHigh }">
            <view class="row ob-opt" :accessibility-element="true" accessibility-label="Porta le playlist da Spotify" @tap="importSpotify = !importSpotify">
              <view class="ob-opt-info">
                <text class="ob-opt-title" :style="{ color: m.onSurface }">Porta le playlist da Spotify</text>
                <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">Si comincia appena finita la guida</text>
              </view>
              <M3Switch :on="importSpotify" />
            </view>
            <view class="row ob-opt" :accessibility-element="true" accessibility-label="Radio infinita" @tap="prefs.state.endlessPlay = !prefs.state.endlessPlay">
              <view class="ob-opt-info">
                <text class="ob-opt-title" :style="{ color: m.onSurface }">Radio infinita</text>
                <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">Finita la coda, continua con brani simili</text>
              </view>
              <M3Switch :on="prefs.state.endlessPlay" />
            </view>
            <view v-if="canAlarm()" class="row ob-opt" :accessibility-element="true" accessibility-label="Nuove uscite del venerdì" @tap="prefs.state.notifyReleases = !prefs.state.notifyReleases">
              <view class="ob-opt-info">
                <text class="ob-opt-title" :style="{ color: m.onSurface }">Nuove uscite del venerdì</text>
                <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">Quando esce musica dei tuoi artisti</text>
              </view>
              <M3Switch :on="prefs.state.notifyReleases" />
            </view>
          </view>
          <view v-for="x in EXTRAS" :key="x.title" class="row ob-extra">
            <Icon :name="x.icon" :size="24" :color="m.primary" />
            <view class="ob-extra-info">
              <text class="ob-opt-title" :style="{ color: m.onSurface }">{{ x.title }}</text>
              <text class="ob-opt-sub" :style="{ color: m.onSurfaceVariant }">{{ x.sub }}</text>
            </view>
          </view>
        </scroll-view>
      </view>

      <!-- 3 · il colore segue la copertina -->
      <view v-else-if="i === 3" class="ob-fill">
        <view class="ob-grid cascade">
          <view v-for="(c, k) in colorCovers" :key="c.src" class="ob-cover" :style="tileStyle(k)" @tap="sel = k">
            <image :src="c.src" mode="aspectFill" class="ob-cover-img" :style="imgStyle(k)" />
          </view>
          <view v-if="!colorCovers.length" class="ob-grid-empty">
            <M3Shape name="cookie12" :size="96" :color="m.primaryContainer" :spin="still ? 0 : 18" />
          </view>
        </view>
        <text class="ob-title cascade" :style="{ color: ink.title, animationDelay: '60ms' }">Tocca una copertina.{{ '\n' }}Il resto la segue.</text>
        <text class="ob-text cascade" :style="{ color: ink.body, animationDelay: '120ms' }">Pulsanti, barre e sfondi prendono il colore di quello che stai ascoltando.</text>
        <view class="row ob-demo cascade" :style="{ backgroundColor: m.surfaceContainerHigh, animationDelay: '180ms' }">
          <image v-if="demo" :src="demo.src" mode="aspectFill" class="ob-demo-art" />
          <view class="ob-demo-info">
            <view class="row">
              <text class="ob-demo-title" :style="{ color: m.onSurface }" text-maxline="1">{{ demo?.title ?? 'Il tuo prossimo brano' }}</text>
              <EqBars :color="m.primary" :playing="!still" />
            </view>
            <view class="ob-demo-track" :style="{ backgroundColor: m.outlineVariant }">
              <view class="ob-demo-fill" :style="{ backgroundColor: m.primary }" />
            </view>
          </view>
          <view class="ob-demo-play" :style="{ backgroundColor: m.primaryContainer }">
            <Icon name="pause" :size="24" :color="m.onPrimaryContainer" />
          </view>
        </view>
        <view class="ob-style cascade" :style="{ animationDelay: '240ms' }">
          <text class="ob-style-label" :style="{ color: m.onSurfaceVariant }">Stile dei colori</text>
          <Segmented v-model="prefs.state.colorStyle" :options="COLOR_STYLES" />
        </view>
      </view>

      <!-- 5 · accesso -->
      <view v-else class="ob-fill ob-center">
        <view class="ob-emblem cascade">
          <view class="ob-emblem-core">
            <M3Shape name="cookie9" :size="200" :color="m.primaryContainer" :spin="still ? 0 : 40" />
            <view class="ob-emblem-logo">
              <DeepLogo :size="104" :plain="true" :color="m.onPrimaryContainer" />
            </view>
          </view>
          <view v-for="(s, k) in orbit" :key="s.title" class="ob-orbit anim-pop" :style="{ ...ORBIT_POS[k], animationDelay: `${200 + k * 90}ms` }">
            <M3Shape :name="s.shape" :size="ORBIT_POS[k].size" :color="s.color" :spin="still || s.shape === 'pill' ? 0 : 16 + k * 5" :reverse="k % 2 === 0" />
          </view>
        </view>
        <text class="ob-title ob-title--center cascade" :style="{ color: ink.title, animationDelay: '80ms' }">Ci siamo.</text>
        <text class="ob-text ob-text--center cascade" :style="{ color: ink.body, animationDelay: '140ms' }">{{ finalText }}</text>
      </view>
    </view>

    <!-- azioni -->
    <view class="ob-actions" :style="{ paddingBottom: `${bottom + 16}px` }">
      <template v-if="last">
        <view
          v-if="!account.loggedIn && account.available()"
          class="ob-cta m3s-md-round"
          :style="{ backgroundColor: m.primary, opacity: account.busy ? 0.6 : 1 }"
          @tap="loginAndFinish"
        >
          <text class="ob-cta-text" :style="{ color: m.onPrimary }">{{ account.busy ? 'Accesso…' : 'Accedi con Google' }}</text>
        </view>
        <view
          class="ob-cta m3s-md-round"
          :style="!account.loggedIn && account.available() ? { backgroundColor: m.secondaryContainer } : { backgroundColor: m.primary }"
          @tap="finish"
        >
          <text
            class="ob-cta-text"
            :style="{ color: !account.loggedIn && account.available() ? m.onSecondaryContainer : m.onPrimary }"
          >{{ account.loggedIn || !account.available() ? 'Inizia ad ascoltare' : 'Continua come ospite' }}</text>
        </view>
      </template>
      <view v-else class="ob-cta m3s-md-round" :style="{ backgroundColor: quiet ? m.secondaryContainer : ctaStyle.backgroundColor }" @tap="next">
        <text class="ob-cta-text" :style="{ color: quiet ? m.onSecondaryContainer : ctaStyle.color }">{{ i === 0 ? 'Iniziamo' : i === 1 ? pickLabel : 'Continua' }}</text>
      </view>
    </view>
  </view>
</template>

<style>
.ob {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.ob-scrim {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-image: linear-gradient(180deg, rgba(7, 7, 11, 0.55) 0%, rgba(7, 7, 11, 0.05) 22%, rgba(7, 7, 11, 0.15) 40%, rgba(7, 7, 11, 0.88) 64%, #07070b 80%);
}
.ob-top {
  justify-content: space-between;
  align-items: center;
  padding-left: 16px;
  padding-right: 16px;
  padding-bottom: 8px;
}
.ob-top-left {
  align-items: center;
  height: 40px;
}
.ob-back {
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
  margin-right: 14px;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.ob-progress {
  align-items: center;
  padding-left: 8px;
}
.ob-seg {
  height: 8px;
  border-radius: 4px;
  margin-right: 6px;
  transition: width 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.ob-skip {
  height: 40px;
  padding: 0 18px;
  justify-content: center;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.ob-skip-text {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.ob-body {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.ob-fill {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 12px 24px 0 24px;
}
.ob-end {
  justify-content: flex-end;
  padding-bottom: 8px;
}
.ob-center {
  justify-content: center;
  align-items: center;
}
.ob-hero {
  font-family: 'Deep Display';
  font-size: var(--fs-display);
  line-height: 48px;
  letter-spacing: -0.3px;
}
.ob-title {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-l);
  line-height: 38px;
  letter-spacing: -0.2px;
}
.ob-title--center {
  text-align: center;
  margin-top: 36px;
}
.ob-text {
  margin-top: 12px;
  font-size: var(--fs-title-m);
  line-height: 25px;
}
.ob-text--center {
  text-align: center;
  padding: 0 8px;
}
/* gusti */
.ob-constellation {
  height: 64px;
  align-items: center;
  margin-bottom: 12px;
}
.ob-chips-scroll {
  flex: 1;
  margin-top: 20px;
}
.ob-chips {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  padding-bottom: 40px;
}
.ob-chips-fade {
  height: 40px;
  margin-top: -40px;
  pointer-events: none;
}
.ob-chip {
  height: 44px;
  padding: 0 18px;
  margin: 0 8px 10px 0;
  align-items: center;
  border-width: 1px;
  border-style: solid;
  border-radius: 22px;
  transition: border-radius 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1),
    background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.ob-chip--on {
  border-radius: var(--shape-m);
  padding-left: 12px;
}
.ob-chip:active {
  transform: scale(0.94);
}
.ob-chip-text {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
/* colore */
.ob-grid {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: space-between;
  margin-bottom: 24px;
}
.ob-cover {
  padding: 4px;
  margin-bottom: 12px;
  transition: border-radius 0.5s cubic-bezier(0.34, 1.4, 0.64, 1), transform 0.5s cubic-bezier(0.34, 1.4, 0.64, 1),
    background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.ob-cover-img {
  transition: border-radius 0.5s cubic-bezier(0.34, 1.4, 0.64, 1);
}
.ob-grid-empty {
  width: 100%;
  height: 200px;
  align-items: center;
  justify-content: center;
}
.ob-demo {
  margin-top: 24px;
  height: 76px;
  border-radius: var(--shape-card);
  padding: 0 12px;
  align-items: center;
}
.ob-demo-art {
  width: 52px;
  height: 52px;
  border-radius: var(--shape-m);
}
.ob-demo-info {
  flex: 1;
  margin: 0 14px;
}
.ob-demo-title {
  flex: 1;
  font-size: var(--fs-body-l);
  font-weight: 500;
  margin-right: 8px;
}
.ob-demo-track {
  margin-top: 10px;
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
}
.ob-demo-fill {
  width: 58%;
  height: 4px;
  border-radius: 2px;
}
.ob-demo-play {
  width: 52px;
  height: 52px;
  border-radius: var(--shape-l);
  align-items: center;
  justify-content: center;
}
.ob-style {
  margin-top: 24px;
}
.ob-style-label {
  font-size: var(--fs-body-m);
  font-weight: 500;
  margin-bottom: 10px;
}
/* suono e funzioni */
.ob-eq {
  height: 76px;
  align-items: flex-end;
  margin-bottom: 16px;
}
.ob-eq-bar {
  flex: 1;
  margin-right: 6px;
  border-radius: 8px;
  transition: height 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), opacity 0.2s cubic-bezier(0.2, 0, 0, 1);
}
.ob-eq-hint {
  margin-top: 10px;
  font-size: var(--fs-body-m);
  line-height: 20px;
}
.ob-card {
  margin-top: 20px;
  padding: 6px 16px;
  border-radius: var(--shape-card);
}
.ob-more .ob-card {
  margin-top: 0;
}
.ob-more {
  flex: 1;
  margin-top: 20px;
}
.ob-opt {
  min-height: 64px;
  padding: 8px 0;
  align-items: center;
}
.ob-opt-info {
  flex: 1;
  min-width: 0;
  margin-right: 14px;
}
.ob-opt-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.ob-opt-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 19px;
}
.ob-extra {
  align-items: center;
  padding: 14px 16px 0 16px;
}
.ob-extra-info {
  flex: 1;
  margin-left: 16px;
}
/* accesso */
.ob-emblem {
  width: 280px;
  height: 260px;
  align-items: center;
  justify-content: center;
}
.ob-emblem-core {
  width: 200px;
  height: 200px;
}
.ob-emblem-logo {
  position: absolute;
  left: 48px;
  top: 48px;
}
.ob-orbit {
  position: absolute;
}
/* azioni */
.ob-actions {
  padding: 12px 24px 0 24px;
}
.ob-cta {
  height: 56px;
  margin-top: 10px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), transform 0.25s cubic-bezier(0.2, 0, 0, 1),
    background-color 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.ob-cta-text {
  font-size: var(--fs-title-m);
  font-weight: 700;
}
</style>
