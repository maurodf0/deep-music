/**
 * Modalità Natale: dall'8 dicembre al 6 gennaio Deep si addobba (neve e
 * luci in Home, saluti delle feste) e propone le playlist di Natale.
 * Si spegne da Aspetto. Fuori stagione tutto questo sparisce da solo; per
 * toglierla del tutto basta cercare «christmas» nel codice.
 */
import { computed, ref } from 'vue-lynx'

import type { Palette } from '../../../shared/music'

import { usePrefsStore } from '../stores/prefs'

/** 8 dicembre – 6 gennaio (compresi) */
export function inChristmasSeason(d = new Date()): boolean {
  const m = d.getMonth()
  const day = d.getDate()
  return (m === 11 && day >= 8) || (m === 0 && day <= 6)
}

export function useChristmas() {
  const prefs = usePrefsStore()
  return computed(() => inChristmasSeason() && prefs.state.christmas !== false)
}

/** saluto dei giorni di festa, altrimenti null (resta il saluto normale) */
export function festiveGreeting(d = new Date()): string | null {
  const m = d.getMonth()
  const day = d.getDate()
  const h = d.getHours()
  if (m === 11 && day === 24) return h >= 17 ? 'Buona Vigilia' : null
  if (m === 11 && day === 25) return 'Buon Natale'
  if (m === 11 && day === 26) return 'Buon Santo Stefano'
  if (m === 11 && day === 31) return h >= 18 ? 'Buon anno nuovo' : null
  if (m === 0 && day === 1) return 'Buon anno'
  if (m === 0 && day === 6) return 'Buona Befana'
  return null
}

/** riga sotto il titolo della Home: quanti giorni a Natale */
export function christmasCountdown(d = new Date()): string | null {
  if (d.getMonth() !== 11 || d.getDate() >= 25) return null
  const days = 25 - d.getDate()
  return days === 1 ? 'Domani è Natale' : `${days} giorni a Natale`
}

/** rosso di Natale: colore di partenza dell'app finché non suona un brano */
export const CHRISTMAS_RED = '#c8102e'
/** secondo colore dell'alone in Home (verde abete) */
export const CHRISTMAS_GREEN = '#1f7a4d'

/** colori delle luci (rosso, oro, verde, azzurro): uguali su ogni tema */
export const LIGHTS = ['#ff4d5e', '#ffd166', '#3ddc97', '#5ec8ff']

/** playlist della sezione di Natale in Home (id) */
export const christmasPlaylistIds = ref<ReadonlySet<string>>(new Set())

/** una playlist (o un album) di Natale, dalla Home o dal titolo */
export function isChristmasCollection(id?: string, label?: string): boolean {
  return (!!id && christmasPlaylistIds.value.has(id)) || (!!label && /natal|christmas|xmas|noël|navidad/i.test(label))
}

/**
 * Sta suonando una playlist di Natale: l'app resta rossa di Natale invece
 * di prendere il colore della copertina (lo imposta il player).
 */
export const playingChristmas = ref(false)

/**
 * Colori del player mentre suonano canzoni di Natale: rosso di Natale al
 * posto di quelli della copertina. Resta solo il bordo della copertina, su
 * cui l'immagine sfuma (altrimenti si vedrebbe uno stacco netto).
 */
export function christmasPalette(cover: Palette): Palette {
  return {
    primary: '#7a0f1f',
    secondary: CHRISTMAS_RED,
    deep: '#1c0408',
    isLight: false,
    accent: CHRISTMAS_RED,
    edge: cover.edge,
    edgeIsLight: cover.edgeIsLight,
  }
}

/** avviso «È Natale su Deep» (si mostra una volta per stagione) */
export const christmasSheetOpen = ref(false)
