<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { LYRICS_LANGS, useLyrics } from '../composables/useLyrics'
import { useNav } from '../composables/useNav'
import { useSurface } from '../composables/useSurface'
import { safeAreaBottom, safeAreaTop, screenHeight, screenWidth } from '../config'
import { useLibraryStore } from '../stores/library'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore, type PlayerTab } from '../stores/ui'
import { contrast, glow, mix, playerBackground, rgba } from '../utils/color'
import { useCastStore } from '../stores/cast'
import { useSyncStore } from '../stores/sync'
import { useTogetherStore } from '../stores/together'
import { artistNames, formatTime, fitFont, hiRes } from '../utils/format'
import { GLOW_SCALE, imageFade, surfaceFrom } from '../utils/surface'
import { animateById, EASE_GLIDE, EASE_GLIDE_OUT, measure, nextFrame } from '../utils/measure'
import type { Palette, Track } from '../../../shared/music'
import Artwork from './Artwork.vue'
import ColorWave from './ColorWave.vue'
import HeroArtwork from './HeroArtwork.vue'
import Icon from './Icon.vue'
import { hasBedsideNative, haptic } from '../services/native'
import { copyText, shareCard } from '../services/share'
import { useBedsideStore } from '../stores/bedside'
import { blockSheetDrag } from '../composables/sheetDrag'
import { closeEqSheet, eqPresetLabel, openEqSheet } from '../services/eqSheet'
import { audioLevel, useAudioLevel } from '../composables/useAudioLevel'
import LyricsSkeleton from './LyricsSkeleton.vue'
import M3Shape from './M3Shape.vue'
import type { IconName } from './icons'
import Slider from './Slider.vue'
import WaveformSeek from './WaveformSeek.vue'
import { useWaveformRecorder } from '../composables/useWaveform'
import QueuePanel from './QueuePanel.vue'
import BottomSheet from './BottomSheet.vue'
import M3Button from './m3/M3Button.vue'
import { iconLabel } from '../utils/a11y'

const player = usePlayerStore()
const library = useLibraryStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const bedside = useBedsideStore()
const nav = useNav()
const router = useRouter()

const top = safeAreaTop()
const bottom = safeAreaBottom()
const W = screenWidth()
const SH = screenHeight()
/** con «Copertina stile Apple Music» è larga quanto il testo sotto (margine 24px) */
const artSize = computed(() => Math.min(W - (prefs.state.coverApple ? 48 : 56), 420))

/**
 * Proporzioni del player a tutto schermo: la copertina occupa ~64% dello
 * schermo, nitida fino all'80% della sua altezza e poi sfumata nella tinta;
 * sotto stanno ~340px di comandi che si appoggiano sulla parte sfumata.
 */
const CONTROLS_H = 340 + bottom
const heroH = Math.round(Math.min(SH * 0.64, SH - CONTROLS_H + 44))
const heroRatio = heroH / W

const fullbleed = computed(() => prefs.state.playerStyle === 'fullbleed')
/**
 * Palette mostrata: al cambio brano resta quella vecchia finché il colore
 * nuovo non ha finito di "versarsi" sullo schermo (vedi pour più sotto).
 */
const shownPalette = shallowRef<Palette>(player.palette)
/** colore dell'ombra sotto la copertina (opzione «Ombra colorata»): il più vivace della copertina */
const coverGlow = computed(() => (prefs.state.coverGlow ? (shownPalette.value.accent ?? shownPalette.value.secondary) : undefined))
const surface = useSurface(() => shownPalette.value, { tintTabBar: false })
const tone = surface

function surfaceOf(p: Palette) {
  const override = prefs.state.accentMode === 'artwork' ? undefined : prefs.scheme
  return surfaceFrom(p, prefs.state.surfaceStyle, prefs.state.gradientIntensity, override, prefs.state.colorStyle)
}
/** Gradiente a più stop: tinta piena sotto la copertina, poi un'ombra di colore secondario e il tono scuro. */
function bodyGradient(s: { bg: string; deep: string }, p: Palette): string {
  const h = Math.round((heroH / SH) * 100)
  const mid = h + Math.round((100 - h) * 0.4)
  const late = h + Math.round((100 - h) * 0.75)
  return `linear-gradient(180deg, ${s.bg} 0%, ${s.bg} ${h}%, ${mix(mix(s.bg, s.deep, 0.3), p.secondary, 0.12)} ${mid}%, ${mix(s.bg, s.deep, 0.5)} ${late}%, ${mix(s.bg, s.deep, 0.7)} 100%)`
}
/** Fondo: tinta sotto la copertina che scende verso un tono più scuro (mai pieno). */
function rootStyleFor(p: Palette): Record<string, string> {
  if (!fullbleed.value) return { ...playerBackground(p), '--label': ink.primary, '--label-2': ink.secondary }
  const s = surfaceOf(p)
  return {
    ...s.pageStyle,
    backgroundImage: bodyGradient(s, p),
  }
}
const rootStyle = computed(() => rootStyleFor(shownPalette.value))
const haloBase = computed(() => glow(shownPalette.value.secondary, 0.5 * GLOW_SCALE[prefs.state.gradientIntensity]))

/* il player respira con la musica: alone e macchie seguono il livello del brano */
const breathing = computed(() => prefs.state.reactivePlayer && !ui.reduceMotion && player.isPlaying)
onBeforeUnmount(useAudioLevel(() => breathing.value || (prefs.state.waveformBar && player.isPlaying)))
onBeforeUnmount(useWaveformRecorder(() => prefs.state.waveformBar))
const PULSE = 'transform 0.12s linear, opacity 0.18s linear'
const halo = computed(() => ({
  ...haloBase.value,
  transform: `scale(${(1 + audioLevel.level * 0.14).toFixed(3)})`,
  transition: PULSE,
}))
const liked = computed(() => (player.current ? library.isLiked(player.current.id) : false))

/**
 * Colore "acceso" (shuffle/repeat/like/cast attivi): è l'accento, lo stesso
 * della barra di avanzamento e del pulsante play. Se sul fondo non si legge,
 * si schiarisce verso il bianco.
 */
const activeColor = computed(() => {
  const a = surface.value.accent
  return contrast(a, surface.value.bg) >= 3 ? a : mix(a, ink.primary, 0.45)
})

/** Pannelli e cerchi "opacizzati": solo opacità + gradiente + filo chiaro, niente blur. */
/** pannelli opachi, quasi neri come lo sfondo (nessun gradiente) */
const panel = computed(() => ({
  backgroundColor: surface.value.scheme.surfaceContainerHigh,
  borderColor: 'transparent',
}))

/**
 * Player essenziale (prova): nessuna capsula né cerchio, restano icone e testo.
 * I pulsanti tengono la stessa area di tocco, solo senza fondo e bordo.
 */
const minimal = computed(() => prefs.state.playerMinimal)
const BARE = { backgroundColor: 'rgba(0,0,0,0)', borderColor: 'rgba(0,0,0,0)' }
const chip = computed(() => (minimal.value ? BARE : panel.value))
const scheme = computed(() => surface.value.scheme)
const cardBtn = computed(() => (minimal.value ? BARE : { backgroundColor: scheme.value.surfaceContainerHighest }))
/** pulsanti della barra in alto: icon button tonali M3 (secondary container) */
const topChip = computed(() =>
  minimal.value ? BARE : { backgroundColor: surface.value.scheme.secondaryContainer, borderColor: 'transparent' },
)
/**
 * Gruppo connesso M3 Expressive: il pulsante premuto si allarga e i vicini si
 * stringono (larghezza totale costante), con una molla al rilascio.
 */
type GroupKey = 'prev' | 'play' | 'next'
const pressed = ref<GroupKey | null>(null)
function press(k: GroupKey) {
  if (!ui.reduceMotion) pressed.value = k
}
function release() {
  pressed.value = null
}
function pressClass(k: GroupKey) {
  if (!pressed.value) return ''
  const part = k === 'play' ? 'play' : 'skip'
  return pressed.value === k ? `np-${part}-wide` : `np-${part}-narrow`
}

/** floating toolbar: surface container, ombra leggera come gli elementi flottanti M3 */
/** barra in basso: niente fondo, restano solo le icone e la pillola della voce attiva */
const toolbar = computed(() => ({ backgroundColor: 'transparent' }))
const topIcon = computed(() => (minimal.value ? ink.primary : surface.value.scheme.onSecondaryContainer))

/** Posizione mostrata durante il trascinamento dello slider. */
const scrub = ref<number | null>(null)
/** ultimi 15 secondi: piccola striscia «Dopo» con il brano successivo */
const upNextHint = computed(() => {
  const n = player.queue[player.index + 1]
  const left = player.duration - player.position
  return n && player.duration > 30 && left > 0 && left <= 15 && !player.current?.podcast ? n : null
})
const shownPosition = computed(() => (scrub.value != null ? scrub.value * player.duration : player.position))

const { lyrics, translation, lines, blockTranslation, sameLanguage, activeLine, isSynced } = useLyrics()
const trPicker = ref(false)
const srcPicker = ref(false)
const providers = computed(() => lyrics.data.value?.providers ?? [])
const providerName = computed(() => providers.value.find((p) => p.id === lyrics.data.value?.provider)?.name ?? 'Fonte')
function pickSource(id: string) {
  prefs.state.lyricsSource = id
  srcPicker.value = false
}
function pickLang(code: string | null) {
  if (code) {
    prefs.state.lyricsLang = code
    prefs.state.lyricsTranslate = true
  } else {
    prefs.state.lyricsTranslate = false
  }
  trPicker.value = false
}
const popStyle = computed(() => ({
  paddingBottom: `${safeAreaBottom() + 18}px`,
  backgroundImage: `linear-gradient(180deg, ${surface.value.bg} 0%, ${surface.value.deep} 100%)`,
}))
const langLabel = computed(() => LYRICS_LANGS.find((l) => l.code === prefs.state.lyricsLang)?.label ?? prefs.state.lyricsLang)
const panelOn = computed(() => ({
  backgroundColor: surface.value.accent,
  borderColor: surface.value.accent,
}))

function like(btnId?: string) {
  if (!player.current) return
  const liked0 = player.current
  const on = library.toggleLike(liked0)
  haptic(on ? 'like' : 'off')
  ui.showToast(on ? 'Aggiunto a Brani che ti piacciono' : 'Rimosso da Brani che ti piacciono', { icon: on ? 'heartFill' : 'heart', action: on ? undefined : { label: 'Annulla', run: () => void library.toggleLike(liked0) } })
  if (on && btnId) burst(btnId)
}

/* ------------------------------------------- cuore che esplode */
interface Spark { id: string; x: number; y: number; size: number; color: string; dx: number; dy: number; ms: number }
const sparks = shallowRef<Spark[]>([])
const ring = shallowRef<{ x: number; y: number } | null>(null)
const heartPop = ref('')
async function burst(btnId: string) {
  heartPop.value = btnId
  setTimeout(() => (heartPop.value = ''), 520)
  if (ui.reduceMotion) return
  const [b, root] = await Promise.all([measure(btnId), measure('np-root')])
  if (!b || !root) return
  const cx = b.x - root.x + b.w / 2
  const cy = b.y - root.y + b.h / 2
  const p = shownPalette.value
  const cols = [activeColor.value, mix(activeColor.value, ink.primary, 0.5), p.secondary, ink.primary]
  const n = 16
  const list: Spark[] = []
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4
    const dist = 38 + Math.random() * 44
    list.push({
      id: `np-spark-${Date.now()}-${i}`,
      x: cx,
      y: cy,
      size: 4 + Math.round(Math.random() * 6),
      color: cols[i % cols.length],
      dx: Math.round(Math.cos(ang) * dist),
      dy: Math.round(Math.sin(ang) * dist - 10),
      ms: 650 + Math.round(Math.random() * 250),
    })
  }
  sparks.value = list
  ring.value = { x: cx, y: cy }
  await nextTick()
  animateById('np-ring', [{ transform: 'scale(0.3)', opacity: 1 }, { transform: 'scale(2.4)', opacity: 0 }], { duration: 600, easing: EASE_GLIDE, fill: 'forwards' })
  for (const sp of list) {
    animateById(sp.id, [
      { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
      { transform: `translate(${sp.dx}px, ${sp.dy}px) scale(0.2)`, opacity: 0 },
    ], { duration: sp.ms, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)', fill: 'forwards' })
  }
  setTimeout(() => {
    if (sparks.value === list) {
      sparks.value = []
      ring.value = null
    }
  }, 950)
}

/* ------------------------------------------- copertina che vola */
/** elemento copertina visibile ora (per il volo di ritorno verso il mini player) */
const artId = computed(() => (ui.playerTab !== 'artwork' ? '' : fullbleed.value ? 'np-hero' : 'np-art'))
watch(artId, (id) => (ui.playerArtId = id), { immediate: true })
watch(() => player.current?.artwork, (a) => (ui.playerArt = hiRes(a)), { immediate: true })
watch(fullbleed, (fb) => (ui.playerArtRadius = fb ? 0 : prefs.artRadius(14)), { immediate: true })
// stessa sfumatura di HeroArtwork, così la copertina in volo non cambia tono all'atterraggio
watch(
  () => (fullbleed.value ? imageFade(surface.value.bg, prefs.state.gradientIntensity, 52) : null),
  (v) => (ui.playerArtVeil = v),
  { immediate: true },
)
/** mentre la copertina vola quella vera resta nascosta; le altre della pila aspettano */
const together = useTogetherStore()
const flying = computed(() => !!ui.flight && !ui.flight.landed)
let mounted = false
onMounted(async () => {
  mounted = true
  if (ui.flight?.dir !== 'open' || ui.flight.to || !artId.value) return
  await nextFrame()
  const r = await measure(artId.value)
  if (r) ui.landFlight('open', r, ui.playerArtRadius)
})
onBeforeUnmount(() => {
  mounted = false
})

/* ------------------------------------------- pila di copertine */
/** brano in corso + i due successivi, impilati dietro (+ quello che sta uscendo) */
const stackCards = computed(() => {
  const out: Array<{ t: Track; slot: number; key: string }> = []
  if (leaving.value) out.push({ t: leaving.value.t, slot: -1, key: leaving.value.key })
  for (let k = 0; k < 3; k++) {
    const t = player.queue[player.index + k]
    if (t) out.push({ t, slot: k, key: `${t.id}-${player.index + k}` })
  }
  return out
})
type TouchEv = { touches?: Array<{ pageX?: number; clientX?: number; clientY?: number; x?: number; y?: number }> }
const touchX = (e: TouchEv) => {
  const t = e.touches?.[0]
  return t?.pageX ?? t?.clientX ?? t?.x ?? 0
}
/** la copertina che esce di lato quando si passa al brano dopo */
const leaving = shallowRef<{ t: Track; key: string } | null>(null)
const dragX = ref(0)
const dragging = ref(false)
let startX = 0
let swipeFrom = 0
function artStart(e: TouchEv) {
  startX = touchX(e)
  dragX.value = 0
  dragging.value = true
}
function artMove(e: TouchEv) {
  if (dragging.value) dragX.value = touchX(e) - startX
}
function artEnd() {
  if (!dragging.value) return
  dragging.value = false
  const dx = dragX.value
  dragX.value = 0
  if (dx < -90 && player.index < player.queue.length - 1) {
    swipeFrom = dx
    haptic('tick')
    player.next()
  } else if (dx > 90 && player.index > 0) {
    swipeFrom = dx
    haptic('tick')
    player.jumpTo(player.index - 1)
  }
}
function cardStyle(slot: number): Record<string, string | number> {
  const base: Record<string, string | number> = { width: `${artSize.value}px`, height: `${artSize.value}px` }
  if (slot === 0 && dragging.value && dragX.value) base.transform = `translateX(${dragX.value}px) rotate(${(dragX.value / 16).toFixed(2)}deg)`
  if (slot === 0 && flying.value) base.visibility = 'hidden'
  return base
}

watch(
  () => [player.index, player.queue] as const,
  async ([n, q], [o, oq]) => {
    swipeFrom = 0
    if (q !== oq || !mounted || ui.reduceMotion || ui.playerTab !== 'artwork' || fullbleed.value) return
    if (n === o + 1 && q[o]) {
      // stessa chiave di quando era davanti: l'elemento resta e scivola via da dov'era
      const t = q[o]
      const key = `${t.id}-${o}`
      leaving.value = { t, key }
      setTimeout(() => {
        if (leaving.value?.key === key) leaving.value = null
      }, 480)
    } else if (n === o - 1) {
      await nextTick()
      animateById('np-art', [
        { transform: 'translateX(-460px) rotate(-14deg)', opacity: 0 },
        { transform: 'translateX(0px) rotate(0deg)', opacity: 1 },
      ], { duration: 560, easing: EASE_GLIDE })
    }
  },
)

/* ------------------------------------------- cambio brano: profondità e carta */
watch(
  () => player.index,
  async (n, o) => {
    const mode = prefs.state.trackChange
    if (!mounted || ui.reduceMotion || mode === 'wave' || ui.playerTab !== 'artwork') return
    await nextTick()
    const ids = [fullbleed.value ? 'np-hero' : '', 'np-card-text'].filter(Boolean)
    if (mode === 'depth') {
      for (const [i, id] of ids.entries())
        animateById(id, [
          { transform: `scale(${i ? 0.96 : 1.08})`, opacity: 0 },
          { transform: 'scale(1)', opacity: 1 },
        ], { duration: 560, delay: i * 60, easing: EASE_GLIDE, fill: 'backwards' })
    } else {
      const dir = n >= o ? 1 : -1
      for (const [i, id] of ids.entries())
        animateById(id, [
          { transform: `translateX(${dir * (i ? 40 : 90)}px)`, opacity: 0 },
          { transform: 'translateX(0px)', opacity: 1 },
        ], { duration: 480, delay: i * 50, easing: EASE_GLIDE, fill: 'backwards' })
    }
  },
)

/* ------------------------------------------- colore che si versa */
/**
 * Al cambio brano la tinta nuova parte dal centro della copertina e invade
 * lo schermo come un cerchio che si allarga; poi diventa lo sfondo.
 */
const pour = shallowRef<{ key: number; style: Record<string, string> } | null>(null)
const POUR_D = Math.round(2 * Math.sqrt(W * W + SH * SH))
watch(
  () => player.palette,
  async (p) => {
    if (!mounted || ui.reduceMotion || p === shownPalette.value) {
      shownPalette.value = p
      return
    }
    const mode = prefs.state.trackChange
    // «Profondità» e «Carta»: lo schermo vecchio (i suoi colori) resta sopra la
    // copertina nuova e se ne va: arretra e sfuma, oppure scorre via di lato
    if (mode !== 'wave') {
      const old = shownPalette.value
      const key = Date.now()
      shownPalette.value = p
      pour.value = { key, style: { ...rootStyleFor(old), left: '0px', top: '0px', width: `${W}px`, height: `${SH}px`, borderRadius: '0px' } }
      await nextTick()
      const dir = player.index >= lastIndex ? -1 : 1
      const frames =
        mode === 'depth'
          ? [
              { transform: 'scale(1)', opacity: 1, borderRadius: '0px' },
              { transform: 'scale(0.82)', opacity: 0, borderRadius: '48px' },
            ]
          : [
              { transform: 'translateX(0px) rotate(0deg)', opacity: 1 },
              { transform: `translateX(${dir * Math.round(W * 1.15)}px) rotate(${dir * 6}deg)`, opacity: 1 },
            ]
      const d = mode === 'depth' ? 640 : 560
      const ok = animateById('np-pour', frames, { duration: d, easing: mode === 'depth' ? EASE_GLIDE_OUT : 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' })
      setTimeout(() => {
        if (pour.value?.key === key) pour.value = null
      }, ok ? d : 0)
      return
    }
    const [a, root] = await Promise.all([artId.value ? measure(artId.value) : Promise.resolve(null), measure('np-root')])
    const cx = a && root ? a.x - root.x + a.w / 2 : W / 2
    const cy = a && root ? a.y - root.y + a.h / 2 : SH * 0.35
    const key = Date.now()
    pour.value = {
      key,
      style: {
        ...rootStyleFor(p),
        left: `${Math.round(cx - POUR_D / 2)}px`,
        top: `${Math.round(cy - POUR_D / 2)}px`,
        width: `${POUR_D}px`,
        height: `${POUR_D}px`,
        borderRadius: `${POUR_D / 2}px`,
        transform: 'scale(0.02)',
      },
    }
    await nextTick()
    // il cerchio ora è sopra la copertina: si allarga e poi sfuma, lasciandola vedere
    const ok = animateById('np-pour', [
      { transform: 'scale(0.02)', opacity: 0.95 },
      { transform: 'scale(0.7)', opacity: 0.85 },
      { transform: 'scale(1)', opacity: 0 },
    ], {
      duration: 1000,
      easing: 'cubic-bezier(0.32, 0, 0.15, 1)',
      fill: 'forwards',
    })
    setTimeout(() => {
      shownPalette.value = p
      if (pour.value?.key === key) pour.value = null
    }, ok ? 1000 : 0)
  },
)
/* indice del brano visto l'ultima volta: dice da che parte scorre la «Carta» */
let lastIndex = player.index
watch(
  () => player.index,
  (n) => setTimeout(() => (lastIndex = n), 1200),
)

/* voti della radio */
const votedMore = computed(() => player.lastVote?.v === 'more' && player.lastVote.id === player.current?.id)
function voteMore() {
  if (votedMore.value) return
  haptic('tick')
  void player.vote('more')
  ui.showToast('Più brani così in arrivo', { icon: 'thumbUp' })
}
function voteLess() {
  haptic('tick')
  const name = player.current ? artistNames(player.current.artists, '') : ''
  void player.vote('less')
  ui.showToast(name ? `Meno ${name} in questa radio` : 'Meno brani così', { icon: 'thumbDown' })
}

function openArtist() {
  const a = player.current?.artists.find((x) => x.id)
  if (a) nav.openArtist(a)
}

/** Barra inferiore: icona + etichetta breve. */
type BarKey = PlayerTab | 'audio' | 'info'
const BAR: Array<{ key: BarKey; icon: IconName; label: string }> = [
  { key: 'artwork', icon: 'disc', label: 'Copertina' },
  { key: 'lyrics', icon: 'lyrics', label: 'Testi' },
  { key: 'queue', icon: 'queue', label: 'Coda' },
  { key: 'audio', icon: 'eq', label: 'Audio' },
  { key: 'info', icon: 'info', label: 'Info' },
]
function onBar(key: BarKey) {
  if (key === 'audio') {
    audioPanel.value = true
  } else if (key === 'info') {
    if (player.current) ui.openTrackSheet(player.current)
  } else {
    ui.playerTab = key
  }
}

/**
 * Pulsante Play "Material Expressive": pieno, nel colore chiaro della
 * copertina; quadrato arrotondato in pausa, pillola mentre suona.
 */
/** play: primary pieno (M3), niente lucidi né ombre */
const playStyle = computed(() => ({ backgroundColor: surface.value.primaryBg }))
const playIconColor = computed(() => surface.value.primaryText)
/** indietro/avanti: pulsanti tonali (secondary container) uniti al play */
const skipStyle = computed(() => ({ backgroundColor: surface.value.scheme.secondaryContainer }))
const skipIconColor = computed(() => surface.value.scheme.onSecondaryContainer)
/** shuffle / repeat attivi: toggle M3, fondo primary e angoli che si stringono */
const toggleOn = computed(() => (minimal.value ? {} : { backgroundColor: surface.value.primaryBg }))
/** la capsula del drawer: surface container dello schema */
const drawerStyle = computed(() => ({
  backgroundColor: surface.value.scheme.surfaceContainer,
  borderColor: 'transparent',
}))
const repeatIcon = computed(() => (player.repeat === 'one' ? 'repeatOne' : 'repeat'))
const showHero = computed(() => fullbleed.value && ui.playerTab === 'artwork')

/* ------------------------------------------------ pannello audio */
const audioPanel = ref(false)
const SPEEDS = [0.8, 1, 1.2, 1.5, 1.8, 2]
const speedLabel = (r: number) => `${String(r).replace('.', ',')}×`
const SLEEP: Array<{ label: string; value: number | 'track' | null }> = [
  { label: 'No', value: null },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '1 ora', value: 60 },
  { label: 'Fine brano', value: 'track' },
]
const sleepChoice = ref<number | 'track' | null>(null)
function setSleep(v: number | 'track' | null) {
  sleepChoice.value = v
  player.setSleep(v)
  if (v) ui.showToast(v === 'track' ? 'Mi fermo a fine brano' : `Mi fermo tra ${v} minuti`)
}
const sleepLabel = computed(() => {
  const s = player.sleepAt
  if (s === 'track') return 'Timer: fine brano'
  if (typeof s === 'number') return `Timer: ${Math.max(1, Math.round((s - Date.now()) / 60000))} min`
  return ''
})
const CROSSFADE = [0, 3, 6, 9, 12]
const chipOn = computed(() => ({ backgroundColor: surface.value.primaryBg }))
const chipOnText = computed(() => ({ color: surface.value.primaryText }))

/* ------------------------------------------------ chromecast */
const cast = useCastStore()
const sync = useSyncStore()
/** podcast: salva il momento che sta suonando */
function bookmark() {
  const t = player.current
  if (!t) return
  const undo = library.addBookmark(t, player.position)
  ui.showToast(`Segnalibro a ${formatTime(player.position)}: lo ritrovi in Libreria`, { icon: 'bookmarkFill', action: { label: 'Annulla', run: undo } })
}
/** foglio «Ascolta con…»: Chromecast, Ascolta insieme e altri dispositivi */
const connectOpen = ref(false)
const connectOn = computed(() => cast.casting || together.active || !!player.remote)
const connectIcon = computed(() => (cast.casting ? 'castOn' : together.active ? 'together' : 'devices'))
const togetherSub = computed(() =>
  !together.active ? 'In tempo reale con un amico' : together.isHost ? `Siete in ${together.people.length}` : `Con ${together.host?.name ?? 'un amico'}`,
)
function connectTo(what: 'cast' | 'together' | 'devices') {
  connectOpen.value = false
  setTimeout(() => {
    if (what === 'cast') cast.openPicker()
    else if (what === 'together') ui.togetherOpen = true
    else ui.devicesOpen = true
  }, 250)
}

/* ------------------------------------------- testo sincronizzato */
let userScrollUntil = 0
function onLyricsTouch() {
  userScrollUntil = Date.now() + 4000
}
watch(activeLine, (i) => {
  if (i < 0 || ui.playerTab !== 'lyrics' || Date.now() < userScrollUntil) return
  try {
    lynx
      .createSelectorQuery()
      .select(`#lyr-${i}`)
      .invoke({ method: 'scrollIntoView', params: { scrollIntoViewOptions: { block: 'center', behavior: 'smooth' } } })
      .exec()
  } catch {
    /* runtime senza scrollIntoView */
  }
})
function lineStyle(i: number) {
  if (!isSynced.value) return undefined
  const a = activeLine.value
  // niente ombre sul contenitore: in Lynx diventano un rettangolo colorato. Si colorano solo le parole.
  if (i === a) return { opacity: 1, transform: prefs.state.lyricsBig ? 'scale(1.12)' : 'scale(1.04)', transformOrigin: 'left center' }
  const d = Math.abs(i - a)
  const style: Record<string, string | number> = { opacity: Math.max(0.18, (i < a ? 0.5 : 0.42) - d * 0.06) }
  if (!ui.reduceMotion) style.filter = `blur(${Math.min(3, d * 0.8).toFixed(1)}px)`
  return style
}
function seekLine(t?: number) {
  if (t != null) player.seek(t)
}

/* ------------------------------------------- card dai testi */
/** righe scelte per la card (pressione lunga su una riga per iniziare) */
const MAX_PICK = 4
const picked = ref<number[] | null>(null)
/* pressione lunga fatta a mano: mezzo secondo fermi sulla riga */
let holdTimer: ReturnType<typeof setTimeout> | null = null
let holdAt = { x: 0, y: 0 }
let held = false
function holdStart(e: TouchEv, i: number) {
  const tch = e.touches?.[0]
  holdAt = { x: tch?.x ?? tch?.clientX ?? 0, y: tch?.y ?? tch?.clientY ?? 0 }
  held = false
  if (holdTimer) clearTimeout(holdTimer)
  holdTimer = setTimeout(() => {
    holdTimer = null
    held = true
    lineHold(i)
  }, 500)
}
function holdMove(e: TouchEv) {
  const tch = e.touches?.[0]
  const x = tch?.x ?? tch?.clientX ?? 0
  const y = tch?.y ?? tch?.clientY ?? 0
  if (holdTimer && Math.hypot(x - holdAt.x, y - holdAt.y) > 10) {
    clearTimeout(holdTimer)
    holdTimer = null
  }
}
function holdEnd() {
  if (holdTimer) clearTimeout(holdTimer)
  holdTimer = null
}
function lineTap(i: number, t?: number) {
  // il tocco che chiude la pressione lunga non conta
  if (held) {
    held = false
    return
  }
  if (!picked.value) return seekLine(t)
  const list = picked.value
  if (list.includes(i)) picked.value = list.filter((x) => x !== i)
  else if (list.length < MAX_PICK) picked.value = [...list, i].sort((a, b) => a - b)
  else ui.showToast(`Al massimo ${MAX_PICK} righe`)
  haptic('tick')
}
function lineHold(i: number) {
  if (!lines.value[i]?.text.trim()) return
  picked.value = [i]
  haptic('like')
}
function sharePicked() {
  const t = player.current
  const sel = (picked.value ?? []).map((i) => lines.value[i]?.text.trim()).filter(Boolean) as string[]
  if (!t || !sel.length) return
  const s = surface.value
  const ok = shareCard(
    { kind: 'lyrics', id: t.id, title: t.title, subtitle: artistNames(t.artists, ''), artwork: t.artwork, lines: sel },
    { bg: s.bg, deep: s.deep, accent: s.accent },
  )
  if (!ok) ui.showToast(copyText(`«${sel.join(' / ')}»`) ? 'Righe copiate' : 'Condivisione non disponibile qui')
  picked.value = null
}
watch(
  () => [player.current?.id, ui.playerTab] as const,
  () => (picked.value = null),
)

/* ------------------------------------------- colori animati */
/**
 * Il livello delle macchie copre tutto lo schermo (nessun bordo che le
 * tagli); con la copertina visibile le macchie stanno più in basso, nella
 * zona sfumata.
 */
const blobArea = computed(() => ({
  top: '0px',
  transform: `scale(${(1 + audioLevel.bass * 0.12).toFixed(3)})`,
  opacity: breathing.value ? (0.72 + audioLevel.bass * 0.28).toFixed(3) : '1',
  transition: PULSE,
}))
const blobShift = computed(() => (showHero.value ? Math.round(heroH * 0.45) : 0))
const blobs = computed(() => {
  // le macchie prendono sempre la tonalità della copertina (non l'accento scelto a mano)
  const a = player.palette.accent ?? surface.value.accent
  if (prefs.state.meshBg) {
    // mesh: cinque macchie nei colori diversi della copertina, più piene
    const p = player.palette
    const mesh = [a, p.secondary, mix(p.primary, a, 0.4), mix(p.secondary, ink.primary, 0.15), mix(a, p.deep, 0.5)]
    return mesh.map((c, i) => ({
      backgroundImage: `radial-gradient(circle at 50% 50%, ${rgba(c, 0.55)} 0%, ${rgba(c, 0.2)} 45%, ${rgba(c, 0)} 72%)`,
      width: `${Math.round(W * (1.1 + (i % 3) * 0.3))}px`,
      height: `${Math.round(W * (1.1 + (i % 3) * 0.3))}px`,
      top: `${blobShift.value}px`,
    }))
  }
  const cols = [a, mix(a, ink.primary, 0.12), mix(a, surface.value.deep, 0.35)]
  return cols.map((c, i) => ({
    backgroundImage: `radial-gradient(circle at 50% 50%, ${rgba(c, 0.34)} 0%, ${rgba(c, 0.12)} 42%, ${rgba(c, 0)} 70%)`,
    width: `${Math.round(W * (1.2 + i * 0.25))}px`,
    height: `${Math.round(W * (1.2 + i * 0.25))}px`,
    top: `${blobShift.value}px`,
  }))
})
</script>

<template>
  <view id="np-root" class="np" :style="rootStyle">
    <view v-if="!fullbleed" class="np-halo" :style="halo" />


    <!-- copertina a tutto schermo, dietro a tutto -->
    <view v-if="showHero && player.current" id="np-hero" class="np-hero" :style="{ visibility: flying ? 'hidden' : 'visible' }">
      <HeroArtwork
        :images="player.current.artwork ? [hiRes(player.current.artwork)!] : []"
        :surface="surface"
        :ratio="heroRatio"
        :fade-start="52"
        :fallback-color="player.palette.primary"
      />
    </view>

    <!-- cambio brano: sopra la copertina, sotto testi e comandi -->
    <view v-if="pour" id="np-pour" :key="pour.key" class="np-pour" :style="pour.style" :user-interaction-enabled="false" />
    <ColorWave v-if="prefs.state.animatedPlayer && !ui.reduceMotion && prefs.state.trackChange === 'wave'" :color="surface.accent" :strength="0.26" />

    <!-- colori animati: macchie di colore della copertina che si muovono piano -->
    <view v-if="prefs.state.animatedPlayer || prefs.state.meshBg" class="np-blobs" :style="blobArea">
      <view v-for="(b, i) in blobs" :key="i" class="np-blob" :class="`np-blob--${i}`" :style="b" />
    </view>

    <!-- barra superiore -->
    <view class="np-top" :style="{ paddingTop: `${top}px` }">
      <view class="np-circle np-circle--sm np-top-btn" :style="topChip" @tap="ui.closeNowPlaying()" :accessibility-element="true" :accessibility-label="iconLabel('chevronDown')">
        <Icon name="chevronDown" :size="24" :color="topIcon" />
      </view>
      <view class="np-source">
        <text class="np-source-name" text-maxline="1">{{ player.remote ? `In riproduzione su ${player.remote.name}` : cast.casting && cast.device ? `Su ${cast.device}` : player.source || 'La tua coda' }}</text>
        <text v-if="player.endless" class="np-source-note">Radio infinita · brani simili</text>
        <text v-if="together.active" class="np-source-note">{{ together.isHost ? `Ascolti insieme · ${together.people.length}` : `Insieme a ${together.host?.name ?? '…'}` }}</text>
        <text v-if="sleepLabel" class="np-source-note">{{ sleepLabel }}</text>
        <text v-else-if="player.engineKind === 'simulated'" class="np-source-note">Anteprima senza audio</text>
      </view>
      <!-- Ascolta insieme, altri dispositivi e Chromecast in un solo pulsante -->
      <view class="np-circle np-circle--sm np-top-btn np-top-gap np-tg-btn" :style="connectOn && !minimal ? chipOn : topChip" @tap="connectOpen = true">
        <Icon :name="connectIcon" :size="20" :color="connectOn ? (minimal ? activeColor : surface.primaryText) : topIcon" />
        <view v-if="together.active && together.people.length > 1" class="np-tg-count" :style="{ backgroundColor: surface.accent }">
          <text class="np-tg-count-t" :style="{ color: surface.primaryText }">{{ together.people.length }}</text>
        </view>
      </view>
      <view class="np-circle np-circle--sm np-top-btn" :style="topChip" @tap="player.current && ui.openTrackSheet(player.current)" :accessibility-element="true" :accessibility-label="iconLabel('more')">
        <Icon name="more" :size="20" :color="topIcon" />
      </view>
    </view>

    <!-- reazioni di «Ascolta insieme»: salgono e svaniscono -->
    <view v-for="r in together.reactions" :key="r.id" class="np-react" :style="{ left: `${Math.round(r.x * 100)}%` }">
      <text class="np-react-e">{{ r.emoji }}</text>
      <text class="np-react-n">{{ r.name }}</text>
    </view>

    <template v-if="player.current">
      <!-- corpo -->
      <view class="np-body">
        <view v-if="upNextHint && ui.playerTab === 'artwork'" class="np-next anim-rise" :style="{ backgroundColor: rgba(surface.deep, 0.62) }">
          <Artwork :src="upNextHint.artwork" :size="30" :seed="upNextHint.id" :radius="6" />
          <view class="np-next-text">
            <text class="np-next-label" :style="{ color: tone.text2 }">Dopo</text>
            <text class="np-next-title" text-maxline="1">{{ upNextHint.title }}<text v-if="upNextHint.artists.length" :style="{ color: tone.text2 }"> · {{ artistNames(upNextHint.artists, '') }}</text></text>
          </view>
        </view>
        <view v-if="showHero" class="fill" />

        <view v-else-if="ui.playerTab === 'artwork'" class="np-art-wrap">
          <!-- pila: la copertina in corso davanti, le prossime due dietro; scorri per cambiare brano -->
          <view class="np-stack" :class="{ 'np-stack--paused': prefs.state.coverApple && !player.isPlaying && !player.isLoading }" :style="{ width: `${artSize}px`, height: `${artSize}px` }">
            <view
              v-for="c in stackCards"
              :id="c.slot === 0 ? 'np-art' : undefined"
              :key="c.key"
              class="np-sc"
              :class="[
                c.slot < 0 ? 'np-sc--leave' : `np-sc--${c.slot}`,
                {
                  'np-sc--wait': c.slot > 0 && flying,
                  'np-sc--drag': c.slot === 0 && dragging,
                  'np-sc--paused': c.slot === 0 && !prefs.state.coverApple && !player.isPlaying && !player.isLoading,
                },
              ]"
              :style="cardStyle(c.slot)"
              @longpress="c.slot === 0 && player.current && ui.openTrackSheet(player.current)"
              @touchstart="(e: TouchEv) => c.slot === 0 && artStart(e)"
              @touchmove="(e: TouchEv) => c.slot === 0 && artMove(e)"
              @touchend="artEnd"
              @touchcancel="artEnd"
            >
              <Artwork :src="hiRes(c.t.artwork)" :size="artSize" :seed="c.t.id" :radius="14" :shadow="c.slot <= 0" :glow="c.slot === 0 ? coverGlow : undefined" :glow-scale="c.slot === 0 && !player.isPlaying && !player.isLoading ? 0.5 : 1" />
            </view>
          </view>
        </view>

        <template v-else>
          <view v-if="!(prefs.state.lyricsBig && ui.playerTab === 'lyrics')" class="np-compact">
            <Artwork :src="hiRes(player.current.artwork)" :size="54" :seed="player.current.id" :radius="8" shadow />
            <view class="np-compact-text">
              <text class="np-compact-title" text-maxline="1">{{ player.current.title }}</text>
              <text class="np-compact-sub" text-maxline="1" :style="{ color: tone.text2 }">{{ artistNames(player.current.artists, '') }}</text>
            </view>
            <view id="np-like-compact" class="np-circle np-circle--sm" :class="{ 'np-pop': heartPop === 'np-like-compact' }" :style="chip" @tap="like('np-like-compact')" :accessibility-element="true" :accessibility-label="iconLabel(liked ? 'heartFill' : 'heart')">
              <Icon :name="liked ? 'heartFill' : 'heart'" :size="20" :color="liked ? scheme.onPrimaryContainer : ink.primary" />
            </view>
          </view>

          <scroll-view v-if="ui.playerTab === 'lyrics'" class="np-panel anim-rise" scroll-orientation="vertical" @touchstart="onLyricsTouch">
            <view class="np-panel-inner">
              <!-- traduzione: interruttore + lingua -->
              <view v-if="lyrics.data.value?.text" class="np-tr-bar">
                <view
                  class="np-tr-toggle"
                  :style="prefs.state.lyricsTranslate ? panelOn : panel"
                  @tap="trPicker = true"
                >
                  <Icon name="translate" :size="16" :color="prefs.state.lyricsTranslate ? ink.onLight : ink.primary" />
                  <text class="np-tr-text" :style="{ color: prefs.state.lyricsTranslate ? ink.onLight : ink.primary }">
                    {{ prefs.state.lyricsTranslate ? langLabel : 'Traduci' }}
                  </text>
                  <Icon name="chevronDown" :size="14" :color="prefs.state.lyricsTranslate ? ink.onLight : ink.secondary" />
                </view>
                <view v-if="providers.length > 1" class="np-tr-toggle np-src-toggle" :style="panel" @tap="srcPicker = true">
                  <Icon name="lyrics" :size="16" :color="ink.primary" />
                  <text class="np-tr-text" :style="{ color: ink.primary }">{{ providerName }}</text>
                  <Icon name="chevronDown" :size="14" :color="ink.secondary" />
                </view>
              </view>
              <text v-if="prefs.state.lyricsTranslate && translation.loading.value" class="np-tr-status" :style="{ color: tone.text3 }">Traduco…</text>
              <text v-else-if="prefs.state.lyricsTranslate && sameLanguage" class="np-tr-status" :style="{ color: tone.text3 }">Il testo è già in {{ langLabel.toLowerCase() }}</text>
              <text v-else-if="prefs.state.lyricsTranslate && translation.error.value" class="np-tr-status" :style="{ color: tone.text3 }">Traduzione non disponibile</text>

              <LyricsSkeleton v-if="lyrics.loading.value" :color="rgba(tone.text1, 0.14)" />
              <view v-else-if="lines.length" class="np-lyrics" :class="{ 'np-lyrics--big': prefs.state.lyricsBig }">
                <view
                  v-for="(l, i) in lines"
                  :id="`lyr-${i}`"
                  :key="i"
                  class="np-line"
                  :class="{ 'np-line--picked': picked?.includes(i) }"
                  :style="picked ? { opacity: picked.includes(i) ? 1 : 0.38 } : lineStyle(i)"
                  @tap="lineTap(i, l.t)"
                  @touchstart="(e: TouchEv) => holdStart(e, i)"
                  @touchmove="holdMove"
                  @touchend="holdEnd"
                  @touchcancel="holdEnd"
                >
                  <text v-if="l.text.trim()" class="np-line-text" :class="{ 'np-line-text--sync': isSynced }" :style="isSynced && i === activeLine ? { color: activeColor } : undefined">{{ l.text }}</text>
                  <view v-else class="np-line-gap" />
                  <text v-if="l.translation" class="np-line-tr" :style="{ color: tone.text2 }">{{ l.translation }}</text>
                </view>
                <text v-if="blockTranslation" class="np-line-tr np-line-block" :style="{ color: tone.text2 }">{{ blockTranslation }}</text>
              </view>
              <view v-else class="np-panel-empty">
                <view class="np-empty-art">
                  <M3Shape name="flower" :size="96" :color="scheme.secondaryContainer" :spin="ui.reduceMotion ? 0 : 30" />
                  <view class="np-empty-icon"><Icon name="lyrics" :size="34" :color="scheme.onSecondaryContainer" /></view>
                </view>
                <text class="np-empty-title">{{ player.current?.podcast ? "Episodio di un podcast" : "Niente testo, solo musica" }}</text>
                <text class="np-empty-msg" :style="{ color: tone.text2 }">{{ player.current?.podcast ? "Per gli episodi non c'è un testo da seguire." : "Per questo brano il testo non è disponibile." }}</text>
                <view v-if="player.current?.podcast" class="np-empty-btn">
                  <M3Button :label="`Velocità ${speedLabel(player.speed)}`" icon="clock" variant="tonal" size="sm" @tap="audioPanel = true" />
                </view>
              </view>
              <text v-if="lines.length && !picked" class="np-lyrics-tip" :style="{ color: tone.text3 }">Tieni premuta una riga per condividerla</text>
              <text v-if="lyrics.data.value?.source" class="np-lyrics-src" :style="{ color: tone.text3 }">
                {{ lyrics.data.value.source }}{{ prefs.state.lyricsTranslate && translation.data.value && !sameLanguage ? ' · Traduzione automatica (Google)' : '' }}
              </text>
            </view>
          </scroll-view>
          <!-- righe scelte: condividi come immagine -->
          <view v-if="ui.playerTab === 'lyrics' && picked" class="row np-pick-bar" :style="{ backgroundColor: scheme.inverseSurface }">
            <text class="fill np-pick-t" :style="{ color: scheme.inverseOnSurface }">{{ picked.length ? `${picked.length} ${picked.length === 1 ? 'riga' : 'righe'} · tocca per aggiungere` : 'Tocca le righe da condividere' }}</text>
            <view class="np-pick-x" @tap="picked = null" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="20" :color="scheme.inverseOnSurface" /></view>
            <M3Button label="Condividi" icon="share" size="sm" @tap="sharePicked" />
          </view>

          <QueuePanel v-else-if="ui.playerTab === 'queue'" class="anim-rise" :text2="tone.text2" :text3="tone.text3" :panel="panel" />
        </template>
      </view>

      <!-- titolo grande e libero, come una copertina di rivista; i due tasti in forme tonali -->
      <view v-if="ui.playerTab === 'artwork'" class="np-card np-card--bare">
        <view id="np-card-text" class="np-card-text">
          <text class="np-title" text-maxline="2" :style="{ fontSize: fitFont(player.current.title, 30, 22, 16), lineHeight: fitFont(player.current.title, 33, 25, 16) }">{{ player.current.title }}</text>
          <text class="np-artist" text-maxline="1" :style="{ color: tone.text2 }" @tap="openArtist">{{ artistNames(player.current.artists) }}</text>
        </view>
        <view v-if="player.current.podcast" class="np-circle np-circle--sm np-card-btn" :style="cardBtn" @tap="bookmark" :accessibility-element="true" :accessibility-label="iconLabel('bookmark')">
          <Icon name="bookmark" :size="20" />
        </view>
        <!-- radio: «Meno così» / «Più così» cambiano i brani in arrivo -->
        <template v-else-if="player.radioActive">
          <view class="np-circle np-circle--sm np-card-btn" :style="cardBtn" @tap="voteLess" :accessibility-element="true" accessibility-label="Meno così">
            <Icon name="thumbDown" :size="20" />
          </view>
          <view class="np-circle np-circle--sm np-card-btn" :style="votedMore ? { backgroundColor: scheme.primaryContainer } : cardBtn" @tap="voteMore" :accessibility-element="true" accessibility-label="Più così">
            <Icon name="thumbUp" :size="20" :color="votedMore ? scheme.onPrimaryContainer : ink.primary" />
          </view>
        </template>
        <view v-else class="np-circle np-circle--sm np-card-btn" :style="cardBtn" @tap="player.startRadio(player.current)" :accessibility-element="true" :accessibility-label="iconLabel('radio')">
          <Icon name="radio" :size="20" />
        </view>
        <view id="np-like" class="np-circle np-circle--sm np-card-btn np-like-shape" :class="{ 'np-pop': heartPop === 'np-like', 'np-like-shape--on': liked }" :style="liked ? { backgroundColor: scheme.primaryContainer } : cardBtn" @tap="like('np-like')" :accessibility-element="true" :accessibility-label="iconLabel(liked ? 'heartFill' : 'heart')">
          <Icon :name="liked ? 'heartFill' : 'heart'" :size="20" :color="liked ? scheme.onPrimaryContainer : ink.primary" />
        </view>
      </view>

      <!-- avanzamento -->
      <view class="np-progress">
        <WaveformSeek
          v-if="prefs.state.waveformBar && player.current"
          :value="player.progress"
          :track-id="player.current.id"
          :color="surface.accent"
          :track-color="ink.faint"
          @scrub="(r) => (scrub = r)"
          @seek="(r) => player.seek(r * player.duration)"
        />
        <Slider
          v-else
          :value="player.progress"
          :color="surface.accent"
          :thumb-color="surface.accent"
          :track-color="ink.faint"
          expressive
          :wavy="prefs.state.colorStyle === 'material' && prefs.state.wavyProgress && !ui.reduceMotion"
          :moving="player.isPlaying"
          @scrub="(r) => (scrub = r)"
          @seek="(r) => player.seek(r * player.duration)"
        />
        <view class="row np-times">
          <text class="np-time" :style="{ color: tone.text2 }">{{ formatTime(shownPosition) }}</text>
          <view class="fill" />
          <text class="np-time np-time--end" :style="{ color: tone.text2 }">{{ formatTime(player.duration) }}</text>
        </view>
      </view>

      <!-- comandi -->
      <view class="np-controls">
        <!-- drawer: mentre suona una capsula si chiude attorno a tutti i comandi -->
        <view v-if="prefs.state.controlsDrawer && !minimal" class="np-drawer" :class="{ 'np-drawer--on': player.isPlaying || player.isLoading }" :style="drawerStyle" />
        <view class="np-toggle" :class="{ 'np-toggle--on': player.shuffle && !minimal }" :style="player.shuffle ? toggleOn : undefined" @tap="player.toggleShuffle()">
          <Icon name="shuffle" :size="22" :color="player.shuffle && !minimal ? playIconColor : player.shuffle ? activeColor : ink.secondary" />
          <view v-if="player.shuffle && minimal" class="np-toggle-dot" :style="{ backgroundColor: activeColor }" />
        </view>
        <!-- gruppo connesso M3 Expressive: indietro · play largo · avanti -->
        <view class="np-group">
          <view
            class="np-skip np-skip--prev"
            :class="pressClass('prev')"
            :style="minimal ? undefined : skipStyle"
            @touchstart="press('prev')"
            @touchend="release"
            @touchcancel="release"
            @tap="haptic(); player.previous()"
           :accessibility-element="true" :accessibility-label="iconLabel('skipPrev')">
            <Icon name="skipPrev" :size="28" :color="minimal ? ink.primary : skipIconColor" />
          </view>
          <view
            class="np-play"
            :class="[{ 'np-play--on': player.isPlaying || player.isLoading }, pressClass('play')]"
            :style="minimal ? undefined : playStyle"
            @touchstart="press('play')"
            @touchend="release"
            @touchcancel="release"
            @tap="haptic(); player.toggle()"
           :accessibility-element="true" :accessibility-label="iconLabel(player.isPlaying || player.isLoading ? 'pause' : 'play')">
            <Icon :name="player.isPlaying || player.isLoading ? 'pause' : 'play'" :size="minimal ? 56 : 36" :color="minimal ? ink.primary : playIconColor" />
          </view>
          <view
            class="np-skip np-skip--next"
            :class="pressClass('next')"
            :style="minimal ? undefined : skipStyle"
            @touchstart="press('next')"
            @touchend="release"
            @touchcancel="release"
            @tap="haptic(); player.next()"
           :accessibility-element="true" :accessibility-label="iconLabel('skipNext')">
            <Icon name="skipNext" :size="28" :color="minimal ? ink.primary : skipIconColor" />
          </view>
        </view>
        <view class="np-toggle" :class="{ 'np-toggle--on': player.repeat !== 'off' && !minimal }" :style="player.repeat !== 'off' ? toggleOn : undefined" @tap="player.cycleRepeat()">
          <Icon :name="repeatIcon" :size="22" :color="player.repeat !== 'off' && !minimal ? playIconColor : player.repeat !== 'off' ? activeColor : ink.secondary" />
          <view v-if="player.repeat !== 'off' && minimal" class="np-toggle-dot" :style="{ backgroundColor: activeColor }" />
        </view>
      </view>

      <!-- barra inferiore a capsula -->
      <view class="np-bar-wrap" :style="{ paddingBottom: `${bottom + 10}px` }">
        <!-- essenziale: solo le parole, quella attiva piena e in grassetto -->
        <view v-if="minimal" class="np-bar np-bar--bare">
          <view v-for="b in BAR" :key="b.key" class="np-bar-word" @tap="onBar(b.key)">
            <text
              class="np-bar-word-text"
              :style="ui.playerTab === b.key ? { color: activeColor, fontWeight: '700' } : { color: ink.tertiary }"
            >{{ b.label }}</text>
          </view>
        </view>
        <!-- floating toolbar M3 Expressive: solo icone, la voce attiva si apre in una pillola tonale con il nome -->
        <view v-else class="np-bar" :style="toolbar">
          <view
            v-for="b in BAR"
            :key="b.key"
            class="np-bar-item"
            :class="{ 'np-bar-item--on': ui.playerTab === b.key }"
            :style="ui.playerTab === b.key ? { backgroundColor: surface.scheme.secondaryContainer } : undefined"
            @tap="onBar(b.key)"
          >
            <Icon :name="b.icon" :size="22" :color="ui.playerTab === b.key ? surface.scheme.onSecondaryContainer : surface.scheme.onSurfaceVariant" />
            <text v-if="ui.playerTab === b.key" class="np-bar-text" :style="{ color: surface.scheme.onSecondaryContainer }">{{ b.label }}</text>
          </view>
        </view>
        <text v-if="player.lastError" class="np-error">{{ player.lastError }}</text>
      </view>
    </template>

    <!-- cuore che esplode -->
    <view v-if="ring" id="np-ring" class="np-ring" :style="{ left: `${ring.x - 20}px`, top: `${ring.y - 20}px`, borderColor: activeColor }" />
    <view
      v-for="sp in sparks"
      :id="sp.id"
      :key="sp.id"
      class="np-spark"
      :style="{ left: `${sp.x - sp.size / 2}px`, top: `${sp.y - sp.size / 2}px`, width: `${sp.size}px`, height: `${sp.size}px`, borderRadius: `${sp.size / 2}px`, backgroundColor: sp.color }"
    />

    <!-- pannello audio: timer, dissolvenza, equalizzatore -->
    <BottomSheet :open="!!audioPanel" :z="60" panel-class="np-sheet" :panel-style="popStyle" @close="audioPanel = false">
        <text class="np-pop-title">Audio</text>
        <scroll-view class="np-au-scroll" :style="{ maxHeight: `${Math.round(screenHeight() * 0.72)}px` }" scroll-orientation="vertical" @touchstart="blockSheetDrag">

        <template v-if="player.current?.podcast">
          <view class="row np-au-head">
            <Icon name="clock" :size="18" :color="tone.text2" />
            <text class="np-au-label" :style="{ color: tone.text2 }">Velocità di questo programma</text>
          </view>
          <view class="row np-chips">
            <view v-for="r in SPEEDS" :key="r" class="np-chip" :style="player.speed === r ? chipOn : panel" @tap="player.setSpeed(r)">
              <text class="np-chip-text" :style="player.speed === r ? chipOnText : undefined">{{ speedLabel(r) }}</text>
            </view>
          </view>
          <view class="row np-chips">
            <view class="np-chip" :style="prefs.state.skipSilence ? chipOn : panel" @tap="prefs.state.skipSilence = !prefs.state.skipSilence">
              <text class="np-chip-text" :style="prefs.state.skipSilence ? chipOnText : undefined">{{ prefs.state.skipSilence ? 'Salta i silenzi: sì' : 'Salta i silenzi: no' }}</text>
            </view>
          </view>
        </template>

        <view class="row np-au-head">
          <Icon name="timer" :size="18" :color="tone.text2" />
          <text class="np-au-label" :style="{ color: tone.text2 }">Timer di spegnimento</text>
        </view>
        <view class="row np-chips">
          <view v-for="o in SLEEP" :key="String(o.value)" class="np-chip" :style="sleepChoice === o.value ? chipOn : panel" @tap="setSleep(o.value)">
            <text class="np-chip-text" :style="sleepChoice === o.value ? chipOnText : undefined">{{ o.label }}</text>
          </view>
        </view>

        <view class="row np-au-head">
          <Icon name="shuffle" :size="18" :color="tone.text2" />
          <text class="np-au-label" :style="{ color: tone.text2 }">Dissolvenza tra i brani</text>
        </view>
        <view class="row np-chips">
          <view v-for="c in CROSSFADE" :key="c" class="np-chip" :style="prefs.state.crossfade === c ? chipOn : panel" @tap="prefs.state.crossfade = c">
            <text class="np-chip-text" :style="prefs.state.crossfade === c ? chipOnText : undefined">{{ c ? `${c} s` : 'No' }}</text>
          </view>
        </view>

        <view class="row np-au-head">
          <Icon name="eq" :size="18" :color="tone.text2" />
          <text class="np-au-label" :style="{ color: tone.text2 }">Equalizzatore</text>
        </view>
        <view class="row np-chips">
          <view class="np-chip" :style="chipOn" @tap="openEqSheet">
            <text class="np-chip-text" :style="chipOnText">{{ eqPresetLabel(prefs.state.eq) }} · Regola</text>
          </view>
        </view>

        <view class="row np-au-head">
          <Icon name="clock" :size="18" :color="tone.text2" />
          <text class="np-au-label" :style="{ color: tone.text2 }">Modalità comodino</text>
        </view>
        <view class="row np-chips">
          <view class="np-chip" :style="chipOn" @tap="audioPanel = false; bedside.openManual()">
            <text class="np-chip-text" :style="chipOnText">Apri ora</text>
          </view>
          <view v-if="hasBedsideNative()" class="np-chip" :style="prefs.state.bedsideAuto ? chipOn : panel" @tap="prefs.state.bedsideAuto = !prefs.state.bedsideAuto">
            <text class="np-chip-text" :style="prefs.state.bedsideAuto ? chipOnText : undefined">Da sola in carica e in orizzontale</text>
          </view>
        </view>

        <view class="row np-au-head">
          <Icon name="car" :size="18" :color="tone.text2" />
          <text class="np-au-label" :style="{ color: tone.text2 }">Modalità auto</text>
        </view>
        <view class="row np-chips">
          <view class="np-chip" :style="chipOn" @tap="audioPanel = false; ui.closeNowPlaying(); ui.carOpen = true">
            <text class="np-chip-text" :style="chipOnText">Tasti grandi per la guida</text>
          </view>
        </view>

        <view class="np-pop-off" :style="panel" @tap="audioPanel = false; ui.closeNowPlaying(); router.push('/settings/appearance')">
          <text class="np-pop-off-text">Colori e stile del player</text>
        </view>
        </scroll-view>
    </BottomSheet>

    <!-- Connetti: trasmetti, ascolta insieme, altri dispositivi -->
    <BottomSheet :open="connectOpen" :z="60" panel-class="np-sheet" :panel-style="popStyle" @close="connectOpen = false">
        <text class="np-pop-title">Ascolta con…</text>
        <view class="np-pop-list">
          <view v-if="cast.available" class="np-cn-row" @tap="connectTo('cast')">
            <view class="np-cn-ic" :style="{ backgroundColor: cast.casting ? surface.accent : 'rgba(255,255,255,0.1)' }">
              <Icon :name="cast.casting ? 'castOn' : 'cast'" :size="20" :color="cast.casting ? surface.primaryText : '#ffffff'" />
            </view>
            <view class="fill">
              <text class="np-pop-lang">Trasmetti su TV o altoparlante</text>
              <text class="np-cn-sub" :style="{ color: tone.text3 }" text-maxline="1">{{ cast.casting ? `Connesso a ${cast.device}` : 'Chromecast sulla stessa Wi‑Fi' }}</text>
            </view>
            <Icon name="chevronRight" :size="20" :color="tone.text3" />
          </view>
          <view class="np-cn-row" @tap="connectTo('together')">
            <view class="np-cn-ic" :style="{ backgroundColor: together.active ? surface.accent : 'rgba(255,255,255,0.1)' }">
              <Icon name="together" :size="20" :color="together.active ? surface.primaryText : '#ffffff'" />
            </view>
            <view class="fill">
              <text class="np-pop-lang">Ascolta insieme</text>
              <text class="np-cn-sub" :style="{ color: tone.text3 }" text-maxline="1">{{ togetherSub }}</text>
            </view>
            <Icon name="chevronRight" :size="20" :color="tone.text3" />
          </view>
          <view v-if="sync.configured" class="np-cn-row" @tap="connectTo('devices')">
            <view class="np-cn-ic" :style="{ backgroundColor: 'rgba(255,255,255,0.1)' }">
              <Icon name="devices" :size="20" color="#ffffff" />
            </view>
            <view class="fill">
              <text class="np-pop-lang">I tuoi dispositivi</text>
              <text class="np-cn-sub" :style="{ color: tone.text3 }" text-maxline="1">{{ player.remote ? `Stai controllando ${player.remote.name}` : 'Passa la musica a un altro dispositivo' }}</text>
            </view>
            <Icon name="chevronRight" :size="20" :color="tone.text3" />
          </view>
        </view>
    </BottomSheet>

    <!-- Chromecast: dispositivi in rete -->
    <BottomSheet :open="!!cast.pickerOpen" :z="60" panel-class="np-sheet" :panel-style="popStyle" @close="cast.closePicker()">
        <text class="np-pop-title">Trasmetti a</text>
        <text class="np-pop-sub" :style="{ color: tone.text2 }">
          {{ cast.casting ? `Connesso a ${cast.device}` : 'Telefono e Chromecast devono essere sulla stessa Wi‑Fi' }}
        </text>
        <view class="np-pop-list">
          <view class="np-pop-row" @tap="cast.casting ? cast.disconnect() : cast.closePicker()">
            <text class="np-pop-lang">Questo telefono</text>
            <view v-if="!cast.casting" class="np-pop-check" :style="{ backgroundColor: surface.accent }"><Icon name="check" :size="14" :color="surface.primaryText" /></view>
          </view>
          <view v-for="r in cast.routes" :key="r.id" class="np-pop-row" @tap="cast.select(r.id)">
            <view class="fill">
              <text class="np-pop-lang">{{ r.name }}</text>
              <text v-if="r.description" class="np-pop-sub" :style="{ color: tone.text3 }">{{ r.description }}</text>
            </view>
            <view v-if="cast.device === r.name" class="np-pop-check" :style="{ backgroundColor: surface.accent }"><Icon name="check" :size="14" :color="surface.primaryText" /></view>
          </view>
          <text v-if="!cast.routes.length" class="np-pop-sub" :style="{ color: tone.text3 }">
            {{ cast.slow ? 'Nessun Chromecast trovato. Controlla che sia acceso e sulla stessa Wi‑Fi del telefono (non sui dati mobili)' : 'Cerco dispositivi…' }}
          </text>
        </view>
    </BottomSheet>

    <!-- fonte del testo -->
    <BottomSheet :open="!!srcPicker" :z="60" panel-class="np-sheet" :panel-style="popStyle" @close="srcPicker = false">
        <text class="np-pop-title">Fonte del testo</text>
        <text class="np-pop-sub" :style="{ color: tone.text2 }">Se un testo è sbagliato o fuori tempo prova un'altra fonte: Deep la ricorda per i prossimi brani</text>
        <view class="np-pop-list">
          <view class="np-pop-row" @tap="pickSource('')">
            <view class="fill">
              <text class="np-pop-lang">Automatica</text>
              <text class="np-pop-sub" :style="{ color: tone.text3 }">Il primo testo sincronizzato trovato</text>
            </view>
            <view v-if="!prefs.state.lyricsSource" class="np-pop-check" :style="{ backgroundColor: surface.accent }">
              <Icon name="check" :size="14" :color="surface.primaryText" />
            </view>
          </view>
          <view v-for="p in providers" :key="p.id" class="np-pop-row" @tap="pickSource(p.id)">
            <view class="fill">
              <text class="np-pop-lang">{{ p.name }}</text>
              <text class="np-pop-sub" :style="{ color: tone.text3 }">{{ p.synced ? 'Sincronizzato, segue la musica' : 'Solo testo, senza tempi' }}</text>
            </view>
            <view v-if="prefs.state.lyricsSource === p.id" class="np-pop-check" :style="{ backgroundColor: surface.accent }">
              <Icon name="check" :size="14" :color="surface.primaryText" />
            </view>
          </view>
        </view>
    </BottomSheet>

    <!-- scelta della lingua di traduzione -->
    <BottomSheet :open="!!trPicker" :z="60" panel-class="np-sheet" :panel-style="popStyle" @close="trPicker = false">
        <text class="np-pop-title">Traduci il testo</text>
        <text class="np-pop-sub" :style="{ color: tone.text2 }">La traduzione appare sotto ogni verso</text>
        <view class="np-pop-list">
          <view v-for="l in LYRICS_LANGS" :key="l.code" class="np-pop-row" @tap="pickLang(l.code)">
            <text class="np-pop-lang">{{ l.label }}</text>
            <view v-if="prefs.state.lyricsTranslate && prefs.state.lyricsLang === l.code" class="np-pop-check" :style="{ backgroundColor: surface.accent }">
              <Icon name="check" :size="14" :color="surface.primaryText" />
            </view>
          </view>
        </view>
        <view v-if="prefs.state.lyricsTranslate" class="np-pop-off" :style="panel" @tap="pickLang(null)">
          <text class="np-pop-off-text">Mostra solo il testo originale</text>
        </view>
    </BottomSheet>
  </view>
</template>

<style>
.np {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  overflow: hidden;
}
.np-halo {
  position: absolute;
  left: -20%;
  right: -20%;
  top: 0;
  height: 70%;
}
.np-hero {
  position: absolute;
  left: 0;
  top: 0;
}
.np-top {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding-left: 20px;
  padding-right: 20px;
}
.np-source {
  flex: 1;
  align-items: center;
}
.np-source-name {
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: var(--label);
  text-shadow: 0px 1px 10px rgba(0, 0, 0, 0.35);
}
.np-source-note {
  margin-top: 1px;
  font-size: var(--fs-label-s);
  color: var(--label-2);
}
.np-group {
  display: flex;
  flex-direction: row;
  align-items: center;
}
.np-skip {
  width: 64px;
  height: 76px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), width 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}
/* angoli esterni a pillola, interni stretti: gruppo connesso M3 Expressive */
.np-skip--prev {
  margin-right: 3px;
  border-radius: 38px 12px 12px 38px;
}
.np-skip--next {
  margin-left: 3px;
  border-radius: 12px 38px 38px 12px;
}
.np-skip:active {
  border-radius: var(--shape-m);
}
/* comandi senza sfondo; mentre suona li avvolge un'unica capsula che sale dal basso */
.np-drawer {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 4px;
  bottom: -12px;
  border-radius: 48px;
  border-width: 1px;
  border-style: solid;
  opacity: 0;
  /* sale dal basso verso l'alto, come gli altri drawer (info) */
  transform: translateY(100%);
  transition: transform 0.4s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.np-drawer--on {
  opacity: 1;
  transform: translateY(0px);
}
.np-play {
  width: 104px;
  height: 76px;
  border-radius: 38px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), width 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}
/* in pausa è tondo; mentre suona si fa quadrato (shape morph) */
.np-play--on {
  border-radius: var(--shape-card);
}
.np-play:active {
  border-radius: var(--shape-m);
}
/* premuto: si allarga (+16), i vicini cedono 8px ciascuno */
.np-play-wide {
  width: 120px;
}
.np-play-narrow {
  width: 88px;
}
.np-skip-wide {
  width: 80px;
}
.np-skip-narrow {
  width: 56px;
}
.np-toggle {
  position: relative;
  width: 48px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.np-toggle--on {
  border-radius: var(--shape-m);
}
/* puntino sotto shuffle/repeat attivi: si capisce lo stato anche senza colore */
.np-toggle-dot {
  position: absolute;
  bottom: 2px;
  left: 21px;
  width: 4px;
  height: 4px;
  border-radius: 2px;
}
.np-circle {
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-style: solid;
}
.np-circle--sm {
  width: 44px;
  height: 44px;
  border-radius: 22px;
}
.np-circle--md {
  width: 66px;
  height: 66px;
  border-radius: 33px;
}
.np-circle--lg {
  width: 80px;
  height: 80px;
  border-radius: 40px;
}
.np-top-btn {
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.np-top-btn:active {
  border-radius: var(--shape-m);
}
.np-plain {
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
}
.np-body {
  flex: 1;
  min-height: 0;
}
.np-next {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: -2px;
  z-index: 6;
  flex-direction: row;
  align-items: center;
  padding: 4px 14px 4px 4px;
  border-radius: 19px;
}
.np-next-text {
  flex: 1;
  min-width: 0;
  margin-left: 10px;
}
.np-next-label {
  font-size: var(--fs-body-s);
  font-weight: 700;
}
.np-next-title {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label);
}
.np-art-wrap {
  flex: 1;
  align-items: center;
  justify-content: center;
  padding-top: 32px;
}
.np-pour {
  position: absolute;
}
/* pila di copertine: curve morbide, senza rimbalzo */
.np-stack {
  position: relative;
  transition: transform 0.55s cubic-bezier(0.32, 0.72, 0, 1);
}
/* in pausa tutta la pila si ritira, come in Apple Music */
.np-stack--paused {
  transform: scale(0.84);
}
.np-sc {
  position: absolute;
  left: 0;
  top: 0;
  transition: transform 0.5s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.np-sc--0 {
  z-index: 3;
  transform: translateY(0px) scale(1);
}
.np-sc--1 {
  z-index: 2;
  transform: translateY(-34px) scale(0.92);
  opacity: 0.7;
}
.np-sc--2 {
  z-index: 1;
  transform: translateY(-64px) scale(0.84);
  opacity: 0.4;
  transition-delay: 0.07s;
}
/* durante il volo le copertine dietro aspettano nascoste sotto quella davanti */
.np-sc--wait {
  transform: translateY(0px) scale(1);
  opacity: 0;
}

.np-sc--paused {
  transform: scale(0.88);
}
.np-sc--drag {
  transition: opacity 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.np-sc--leave {
  z-index: 4;
  transform: translateX(-520px) rotate(-20deg);
  opacity: 0;
  transition: transform 0.4s cubic-bezier(0.5, 0, 0.75, 0), opacity 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.np-ring {
  position: absolute;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  border-width: 2px;
  border-style: solid;
}
.np-spark {
  position: absolute;
}
.np-pop {
  animation: np-pop 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}
@keyframes np-pop {
  0% { transform: scale(1); }
  30% { transform: scale(0.7); }
  100% { transform: scale(1); }
}
.np-compact {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 20px 20px 12px 24px;
}
.np-compact-text {
  flex: 1;
  margin-left: 16px;
}
.np-compact-title {
  font-size: var(--fs-title-m);
  font-weight: 700;
}
.np-compact-sub {
  margin-top: 2px;
  font-size: var(--fs-body-l);
}
.np-panel {
  flex: 1;
  width: 100%;
}
.np-panel-inner {
  padding-bottom: 24px;
}
.np-panel-empty {
  padding: 56px 24px;
  align-items: center;
}
.np-empty-art {
  position: relative;
  width: 96px;
  height: 96px;
  margin-bottom: 20px;
}
.np-empty-icon {
  position: absolute;
  left: 0;
  top: 0;
  width: 96px;
  height: 96px;
  align-items: center;
  justify-content: center;
}
.np-empty-title {
  font-size: var(--fs-headline-s);
  line-height: 28px;
  font-family: 'Deep Display';
  text-align: center;
}
.np-empty-msg {
  margin-top: 8px;
  font-size: var(--fs-body-l);
  text-align: center;
}
.np-lyrics {
  padding: 8px 24px;
}
.np-line {
  margin-bottom: 12px;
}
/* testi a tutto schermo: righe più grandi, la riga attiva domina */
.np-lyrics--big {
  padding: 24px 28px 120px;
}
.np-lyrics--big .np-line {
  margin-bottom: 22px;
}
.np-lyrics--big .np-line-text {
  font-size: 30px;
  line-height: 36px;
}
.np-lyrics--big .np-line-text--sync {
  font-size: 30px;
  line-height: 36px;
}
.np-line-text {
  font-size: var(--fs-title-l);
  font-weight: 700;
  line-height: 28px;
  color: var(--label);
}
.np-line-gap {
  height: 14px;
}
.np-line-tr {
  margin-top: 2px;
  font-size: var(--fs-title-m);
  font-weight: 500;
  line-height: 22px;
}
.np-line-block {
  margin-top: 20px;
}
.np-tr-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 0 20px 12px 24px;
}
.np-tr-toggle {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 34px;
  padding: 0 16px 0 12px;
  border-radius: 17px;
  border-width: 1px;
  border-style: solid;
}
.np-tr-text {
  margin-left: 8px;
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.np-tr-langs {
  flex: 1;
  margin-left: 8px;
}
.np-tr-lang {
  height: 30px;
  padding: 0 12px;
  margin-right: 4px;
  border-radius: 15px;
  justify-content: center;
}
.np-tr-lang-text {
  font-size: var(--fs-body-s);
  font-weight: 700;
}
@keyframes np-drift-0 {
  0% { transform: translate(-30%, -10%) scale(1); }
  50% { transform: translate(10%, 20%) scale(1.15); }
  100% { transform: translate(-30%, -10%) scale(1); }
}
@keyframes np-drift-1 {
  0% { transform: translate(40%, 50%) scale(1.1); }
  50% { transform: translate(-10%, 30%) scale(0.9); }
  100% { transform: translate(40%, 50%) scale(1.1); }
}
@keyframes np-drift-2 {
  0% { transform: translate(-20%, 90%) scale(0.95); }
  50% { transform: translate(30%, 60%) scale(1.2); }
  100% { transform: translate(-20%, 90%) scale(0.95); }
}
.np-blobs {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.np-blob {
  position: absolute;
  left: -10%;
  top: 0;
}
.np-blob--0 {
  animation: np-drift-0 19s ease-in-out infinite;
}
.np-blob--1 {
  animation: np-drift-1 23s ease-in-out infinite;
}
.np-blob--2 {
  animation: np-drift-2 29s ease-in-out infinite;
}
.np-blob--3 {
  animation: np-drift-1 31s ease-in-out infinite reverse;
}
.np-blob--4 {
  animation: np-drift-0 37s ease-in-out infinite reverse;
}
.np-top-gap {
  margin-right: 8px;
}
.np-line-text--sync {
  font-size: var(--fs-title-l);
  line-height: 28px;
}
.np-au-head {
  margin-top: 20px;
}
.np-au-label {
  margin-left: 8px;
  font-size: var(--fs-body-s);
  font-weight: 700;
  letter-spacing: 0.4px;
}
.np-chips {
  flex-wrap: wrap;
  margin-top: 12px;
}
.np-chip {
  height: 38px;
  padding: 0 16px;
  margin: 0 8px 8px 0;
  border-radius: 19px;
  border-width: 1px;
  border-style: solid;
  justify-content: center;
}
.np-chip-text {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.np-pop-dim {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: var(--scrim);
  justify-content: flex-end;
}
.np-sheet {
  background-color: #15151c;
  border-top-left-radius: 28px;
  border-top-right-radius: 28px;
  padding: 12px 20px 0 20px;
  border-top-width: 1px;
  border-style: solid;
  border-color: var(--hairline);
}
.np-pop-handle {
  align-self: center;
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background-color: var(--label-4);
  margin-bottom: 16px;
}
.np-pop-title {
  font-size: var(--fs-title-l);
  font-weight: 700;
}
.np-pop-sub {
  margin-top: 4px;
  font-size: var(--fs-body-l);
}
.np-pop-list {
  margin-top: 12px;
}
.np-pop-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  height: 50px;
}
.np-cn-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 64px;
}
.np-cn-ic {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  margin-right: 14px;
  align-items: center;
  justify-content: center;
}
.np-cn-sub {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 500;
}
.np-pop-lang {
  font-size: var(--fs-title-m);
  font-weight: 500;
}
.np-pop-check {
  width: 24px;
  height: 24px;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
}
.np-pop-off {
  margin-top: 12px;
  height: 50px;
  border-radius: 25px;
  border-width: 1px;
  border-style: solid;
  align-items: center;
  justify-content: center;
}
.np-pop-off-text {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.np-tr-status {
  padding: 0 24px 8px 24px;
  font-size: var(--fs-body-s);
}
@keyframes np-react-up {
  0% { transform: translateY(0) scale(0.6); opacity: 0; }
  12% { transform: translateY(-30px) scale(1.15); opacity: 1; }
  70% { opacity: 1; }
  100% { transform: translateY(-260px) scale(1); opacity: 0; }
}
.np-react {
  position: absolute;
  bottom: 220px;
  z-index: 30;
  align-items: center;
  animation: np-react-up 2.6s cubic-bezier(0.32, 0.72, 0, 1) forwards;
}
.np-react-e {
  font-size: var(--fs-display);
}
.np-react-n {
  margin-top: 2px;
  padding: 2px 8px;
  border-radius: var(--shape-s);
  font-size: var(--fs-label-s);
  font-weight: 700;
  color: #ffffff;
  background-color: rgba(0, 0, 0, 0.45);
}
.np-tg-count {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9px;
  align-items: center;
  justify-content: center;
}
.np-tg-count-t {
  font-size: var(--fs-label-s);
  font-weight: 800;
}
.np-src-toggle {
  margin-left: 8px;
}
.np-lyrics-src {
  padding: 16px 24px;
  font-size: var(--fs-body-s);
}
.np-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin: 0 20px;
  padding: 12px 12px 12px 24px;
  border-radius: var(--shape-sheet);
  border-width: 1px;
  border-style: solid;
}
.np-card--bare {
  margin: 0 16px 0 24px;
  padding: 0;
  border-width: 0;
}
.np-like-shape {
  transition: border-radius 0.4s cubic-bezier(0.34, 1.4, 0.64, 1), background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.np-like-shape--on {
  border-radius: var(--shape-m);
}
.np-card-text {
  flex: 1;
  min-width: 0;
}
.np-card-btn {
  margin-left: 8px;
}
.np-title {
  font-size: var(--fs-headline-s);
  font-weight: normal;
  letter-spacing: -0.3px;
  font-family: 'Deep Display';
}
.np-artist {
  margin-top: 4px;
  font-size: var(--fs-body-l);
}
.np-progress {
  padding: 24px 20px 0 20px;
}
.np-times {
  margin-top: 2px;
}
.np-time {
  min-width: 44px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  /* cifre della stessa larghezza: il tempo non «balla» mentre scorre */
  font-variant-numeric: tabular-nums;
}
.np-time--end {
  text-align: right;
}
.np-controls {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin: 0 12px;
  padding: 16px 16px 0 16px;
}
.np-bar-wrap {
  align-items: center;
  padding-top: 24px;
}
.np-bar {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 64px;
  padding: 0 8px;
  border-radius: 32px;
}
.np-bar-item {
  display: flex;
  flex-direction: row;
  height: 48px;
  min-width: 48px;
  margin: 0 2px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
}
.np-bar-item:active {
  border-radius: var(--shape-m);
}
/* voce attiva: si apre con una molla (M3 Expressive) */
.np-bar-item--on {
  padding: 0 16px;
  animation: np-bar-open 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}
@keyframes np-bar-open {
  0% {
    transform: scaleX(0.7);
    opacity: 0.6;
  }
  100% {
    transform: scaleX(1);
    opacity: 1;
  }
}
.np-bar--bare {
  border-width: 0;
  padding: 0;
  border-radius: 0;
  background-color: transparent;
  box-shadow: none;
}
.np-bar-word {
  height: 44px;
  padding: 0 11px;
  align-items: center;
  justify-content: center;
}
.np-bar-word-text {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.np-bar-text {
  margin-left: 8px;
  font-size: var(--fs-body-m);
  font-weight: 500;
}
.np-error {
  margin-top: 8px;
  font-size: var(--fs-label-s);
  color: var(--label-2);
}
.np-empty-btn {
  margin-top: 16px;
}
.np-line--picked {
  border-radius: var(--shape-m);
  background-color: rgba(255, 255, 255, 0.1);
}
.np-lyrics-tip {
  margin-top: 18px;
  font-size: var(--fs-body-s);
  text-align: center;
}
.np-pick-bar {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 16px;
  padding: 8px 8px 8px 18px;
  border-radius: var(--shape-card);
  align-items: center;
}
.np-pick-t {
  font-size: var(--fs-body-m);
  font-weight: 500;
}
.np-pick-x {
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
  margin-right: 4px;
}
.np-eq {
  margin-top: 4px;
}
</style>
