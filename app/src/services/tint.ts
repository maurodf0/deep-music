import { ref } from 'vue-lynx'

/**
 * Colore della copertina in riproduzione, usato dall'accento "Dalla copertina".
 * Sta in un modulo a sé per evitare dipendenze circolari fra store player e prefs.
 * `null` solo quando non suona niente; per le copertine in bianco e nero vale
 * NEUTRAL_TINT, così l'app diventa grigia come il player invece di tornare
 * all'azzurro predefinito.
 */
export const NEUTRAL_TINT = '#808080'
export const nowPlayingTint = ref<string | null>(null)
