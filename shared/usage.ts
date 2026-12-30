/**
 * Statistiche d'uso anonime e sondaggio: cosa si misura e con quali nomi.
 * Lo usano l'app (che conta) e il motore (che riassume per il cruscotto
 * del creatore). Aggiungere una voce qui la fa comparire nel cruscotto,
 * anche come «mai usata» finché nessuno la prova.
 */

/** funzioni dell'app: id → nome mostrato nel cruscotto */
export const USAGE_FEATURES = {
  play: 'Ascolto di un brano (30 s)',
  player: 'Apre il player',
  lyrics: 'Testi',
  'lyrics-translate': 'Traduzione dei testi',
  queue: 'Coda',
  shuffle: 'Riproduzione casuale',
  radio: 'Radio dal brano',
  podcast: 'Podcast',
  search: 'Ricerca',
  like: 'Mi piace',
  playlist: 'Crea una playlist',
  download: 'Download offline',
  share: 'Condividi',
  import: 'Importa playlist',
  cast: 'Chromecast',
  'sleep-timer': 'Timer di spegnimento',
  alarm: 'Sveglia con la musica',
  together: 'Ascolta insieme',
  blend: 'Mix con un amico',
  dedica: 'Dedica un brano',
  friends: 'Cosa ascoltano gli amici',
  devices: 'Dispositivi / passa a…',
  bedside: 'Modalità comodino',
  wrapped: 'Riepilogo annuale',
  'home-edit': 'Personalizza Home',
  rules: 'Playlist con regole',
  memory: 'Ricordo su un brano',
  'day-pick': 'Brano del giorno',
  survey: 'Sondaggio compilato',
} as const
export type UsageFeature = keyof typeof USAGE_FEATURES

/** pagine: id → nome (gli eventi delle pagine si chiamano «p:<id>») */
export const USAGE_PAGES = {
  home: 'Home',
  search: 'Cerca',
  library: 'Libreria',
  stats: 'Statistiche',
  album: 'Album',
  playlist: 'Playlist',
  artist: 'Artista',
  mood: 'Mood e generi',
  liked: 'Brani che ti piacciono',
  offline: 'Scaricati',
  smart: 'Playlist intelligenti',
  local: 'Playlist locali',
  wrapped: 'Riepilogo annuale',
  circle: 'Con gli amici',
  memories: 'I tuoi ricordi',
  settings: 'Impostazioni',
  appearance: 'Aspetto',
  devices: 'Dispositivi',
  account: 'Account',
  listening: 'Ascolto',
  help: 'Aiuto e info',
} as const
export type UsagePage = keyof typeof USAGE_PAGES

/** impostazioni cambiate rispetto all'inizio: id → nome */
export const USAGE_SETTINGS = {
  google: 'Accesso con Google',
  sync: 'Sincronizzazione tra dispositivi',
  lastfm: 'Last.fm',
  friendsOn: 'Amici attivo',
  friendsWeek: 'Classifica fra amici',
  autoDl: 'Scarico automatico',
  accentFixed: 'Accento non dalla copertina',
  vivid: 'Colori accesi',
  darkSurfaces: 'Pagine sempre scure',
  classicPlayer: 'Player centrato',
  crossfade: 'Dissolvenza',
  eq: 'Equalizzatore',
  normalizeOff: 'Volume uniforme spento',
  qualityStandard: 'Qualità standard',
  spatial: 'Audio spaziale',
  reduceMotion: 'Riduci animazioni',
  animatedPlayer: 'Player animato',
  homeChanged: 'Home personalizzata',
  autoUpdateOff: 'Aggiornamenti automatici spenti',
  alarmOn: 'Sveglia attiva',
  largeText: 'Testo grande',
  christmasOff: 'Modalità Natale spenta',
} as const
export type UsageSetting = keyof typeof USAGE_SETTINGS

/* --------------------------------------------------------------- sondaggio */

export const SURVEY_LIKES = {
  colors: 'I colori dalla copertina',
  player: 'Il player',
  lyrics: 'I testi',
  stats: 'Le statistiche',
  noads: 'Niente pubblicità',
  offline: 'I download',
  friends: 'Le funzioni con gli amici',
  auto: 'Android Auto',
  quality: 'La qualità audio',
} as const

export const SURVEY_PROBLEMS = {
  stops: 'La musica si ferma o salta',
  slow: 'È lenta ad aprirsi o a caricare',
  battery: 'Consuma batteria',
  search: 'Non trovo quello che cerco',
  suggestions: 'Consigli poco azzeccati',
  confusing: 'Alcune cose sono difficili da trovare',
  lyrics: 'Testi mancanti o sbagliati',
  login: 'Problemi con l\'accesso Google',
  updates: 'Problemi con gli aggiornamenti',
} as const

export const SURVEY_WISHES = {
  widget: 'Widget più ricchi',
  watch: 'App per smartwatch',
  carplay: 'CarPlay',
  video: 'Video musicali',
  social: 'Più funzioni con gli amici',
  stats: 'Ancora più statistiche',
  themes: 'Più temi e personalizzazione',
  radio: 'Radio e stazioni',
  local: 'Ascoltare i file del telefono',
  web: 'Versione da browser',
} as const

/** risposte al sondaggio (testi liberi brevi) */
export interface SurveyAnswers {
  /** quanto ti piace Deep, da 1 a 5 */
  rating: number
  likes: string[]
  problems: string[]
  wishes: string[]
  /** cosa non va (testo libero) */
  bad?: string
  /** idee e funzioni nuove (testo libero) */
  idea?: string
}
export const SURVEY_TEXT_MAX = 600

/* ------------------------------------------------- cruscotto del creatore */

/** chi usa l'app: contesto inviato con i conteggi */
export interface UsageContext {
  platform: string
  version: string
  settings: UsageSetting[]
}

export interface UsageRow {
  id: string
  label: string
  /** dispositivi che l'hanno usata nel periodo */
  users: number
  /** % dei dispositivi attivi nel periodo */
  pct: number
  /** volte in totale */
  count: number
}

export interface UsageComment {
  at: number
  rating: number
  bad?: string
  idea?: string
  platform: string
  version: string
}

export interface UsageDashboard {
  updatedAt: number
  /** fonti raggiunte: archivio (GitHub) e messaggi recenti (relay) */
  archiveOk: boolean
  liveOk: boolean
  /** giorni considerati per le percentuali */
  days: number
  devices: { total: number; today: number; week: number; month: number; newMonth: number }
  daily: { label: string; value: number }[]
  platforms: { name: string; n: number }[]
  versions: { name: string; n: number }[]
  listening: { plays: number; perDeviceDay: number }
  features: UsageRow[]
  pages: UsageRow[]
  settings: UsageRow[]
  survey: {
    count: number
    avg: number
    ratings: number[]
    likes: UsageRow[]
    problems: UsageRow[]
    wishes: UsageRow[]
    comments: UsageComment[]
  }
}
