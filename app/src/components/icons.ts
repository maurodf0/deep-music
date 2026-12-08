/**
 * Set di icone (viewBox 24×24) disegnate per Deep. Il colore viene
 * sostituito al posto di `C`; i tratti usano stroke con estremità arrotondate.
 */
const S = (d: string, w = 2) =>
  `<path d="${d}" fill="none" stroke="C" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const F = (d: string) => `<path d="${d}" fill="C"/>`

export const ICONS = {
  /** portatile + telefono: dispositivi collegati */
  devices:
    `<rect x="2.5" y="5" width="14" height="9.5" rx="1.6" fill="none" stroke="C" stroke-width="2"/>` +
    S('M1.5 18h11', 2) +
    `<rect x="15" y="9" width="7" height="11.5" rx="1.6" fill="C"/>`,
  /** telefono */
  phone: `<rect x="6.5" y="2.5" width="11" height="19" rx="2.6" fill="none" stroke="C" stroke-width="2"/>` + S('M10.5 18.2h3'),
  /** portatile (Mac) */
  laptop: `<rect x="4" y="5" width="16" height="10.5" rx="1.8" fill="none" stroke="C" stroke-width="2"/>` + S('M2 19h20'),
  /** computer fisso (Windows) */
  desktop: `<rect x="2.5" y="3.5" width="19" height="13" rx="2" fill="none" stroke="C" stroke-width="2"/>` + S('M12 16.5v4M8 20.5h8'),
  /** browser */
  globe:
    `<circle cx="12" cy="12" r="9" fill="none" stroke="C" stroke-width="2"/>` + S('M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z'),
  /** QR: accesso con il telefono */
  qr:
    S('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z') +
    F('M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 17.5h2v2.5h-2zM17.5 14H20v2h-2.5z'),
  /** due persone: Ascolta insieme */
  together:
    `<circle cx="9" cy="8" r="3.4" fill="C"/><circle cx="16.6" cy="9.2" r="2.7" fill="C" opacity="0.75"/>` +
    F('M2.8 19.2c0-3.3 2.8-5.6 6.2-5.6s6.2 2.3 6.2 5.6c0 .6-.4 1-1 1H3.8c-.6 0-1-.4-1-1z') +
    `<path d="M16.4 20.2h3.9c.5 0 .9-.4.9-.9 0-2.8-2.1-4.7-4.7-4.7-.8 0-1.5.2-2.1.5 1.2 1.1 2 2.6 2 4.4 0 .3 0 .5 0 .7z" fill="C" opacity="0.75"/>`,
  /** logo Spotify originale (Simple Icons): le onde sono trafori, si vede lo sfondo */
  spotify: F(
    'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z',
  ),
  home: F('M3.5 10.6 12 3.8l8.5 6.8V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-6h-5.6v6H5A1.5 1.5 0 0 1 3.5 19z'),
  search: `<circle cx="10.5" cy="10.5" r="6.3" fill="none" stroke="C" stroke-width="2.3"/>` + S('M15.4 15.4 20.3 20.3', 2.5),
  /** cartella (Libreria) */
  folder: F('M3 6.6A2.1 2.1 0 0 1 5.1 4.5h4.3c.6 0 1.1.25 1.5.7l1.3 1.5h6.7A2.1 2.1 0 0 1 21 8.8v9.1a2.1 2.1 0 0 1-2.1 2.1H5.1A2.1 2.1 0 0 1 3 17.9z'),
  /** segnalibro (podcast) */
  bookmark: S('M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z'),
  bookmarkFill: F('M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z'),
  library:
    `<rect x="3.5" y="4" width="3.3" height="16" rx="1.2" fill="C"/><rect x="8.7" y="4" width="3.3" height="16" rx="1.2" fill="C"/>` +
    F('M14.2 5.3l3-.9a1 1 0 0 1 1.25.68l3.9 13.4a1 1 0 0 1-.68 1.24l-3 .9a1 1 0 0 1-1.24-.68L13.5 6.54a1 1 0 0 1 .7-1.24z'),
  stats:
    `<rect x="3.5" y="12" width="4.2" height="8.5" rx="1.4" fill="C"/><rect x="9.9" y="7" width="4.2" height="13.5" rx="1.4" fill="C"/><rect x="16.3" y="3.5" width="4.2" height="17" rx="1.4" fill="C"/>`,
  play: F('M8 5.6v12.8a1.1 1.1 0 0 0 1.68.93l10.1-6.4a1.1 1.1 0 0 0 0-1.86L9.68 4.67A1.1 1.1 0 0 0 8 5.6z'),
  pause: `<rect x="6" y="4.8" width="4.2" height="14.4" rx="1.3" fill="C"/><rect x="13.8" y="4.8" width="4.2" height="14.4" rx="1.3" fill="C"/>`,
  next: F('M3.5 6.3v11.4c0 .6.7 1 1.2.6L12 12.9v4.8c0 .6.7 1 1.2.6l7.6-5.7c.4-.3.4-.9 0-1.2l-7.6-5.7c-.5-.4-1.2 0-1.2.6v4.8L4.7 5.7c-.5-.4-1.2 0-1.2.6z'),
  prev: F('M20.5 6.3v11.4c0 .6-.7 1-1.2.6L12 12.9v4.8c0 .6-.7 1-1.2.6l-7.6-5.7c-.4-.3-.4-.9 0-1.2l7.6-5.7c.5-.4 1.2 0 1.2.6v4.8l7.3-5.4c.5-.4 1.2 0 1.2.6z'),
  shuffle: S('M3 7h3.2c2 0 3.2 1 4.2 2.6l3.2 4.8c1 1.6 2.2 2.6 4.2 2.6H21M3 17h3.2c2 0 3.2-1 4.2-2.6M13.6 9.6C14.6 8 15.8 7 17.8 7H21M18.6 4.6 21 7l-2.4 2.4M18.6 14.6 21 17l-2.4 2.4', 1.9),
  repeat: S('M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H19M16.6 4.1 19 6.5l-2.4 2.4M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H5M7.4 19.9 5 17.5l2.4-2.4', 1.9),
  repeatOne:
    S('M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H19M16.6 4.1 19 6.5l-2.4 2.4M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H5M7.4 19.9 5 17.5l2.4-2.4', 1.9) +
    S('M11.2 10.6l1.3-.8v4.6', 1.7),
  heart: S('M12 20.2s-7.5-4.5-9.1-9.3C1.9 7.6 4 4.8 7.1 4.8c2 0 3.4 1.1 4.9 2.8 1.5-1.7 2.9-2.8 4.9-2.8 3.1 0 5.2 2.8 4.2 6.1-1.6 4.8-9.1 9.3-9.1 9.3z', 1.8),
  heartFill: F('M12 20.2s-7.5-4.5-9.1-9.3C1.9 7.6 4 4.8 7.1 4.8c2 0 3.4 1.1 4.9 2.8 1.5-1.7 2.9-2.8 4.9-2.8 3.1 0 5.2 2.8 4.2 6.1-1.6 4.8-9.1 9.3-9.1 9.3z'),
  /** albero di Natale */
  tree: F('M12 2.5l3.6 5H13.8l4 5.2h-2.1l4.3 5.8H4l4.3-5.8H6.2l4-5.2H8.4z') + `<rect x="10.6" y="18.5" width="2.8" height="3" rx=".6" fill="C"/>`,
  /** fiocco di neve */
  snow: S('M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.6 3.9 12 6.3l2.4-2.4M9.6 20.1 12 17.7l2.4 2.4', 1.8),
  /** televisore */
  tv:
    `<rect x="2.5" y="4.5" width="19" height="12.5" rx="2" fill="none" stroke="C" stroke-width="2"/>` +
    S('M8.5 20.5h7M12 17v3.5', 2),
  more: `<circle cx="5" cy="12" r="1.9" fill="C"/><circle cx="12" cy="12" r="1.9" fill="C"/><circle cx="19" cy="12" r="1.9" fill="C"/>`,
  lock: `<rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="C"/>` + S('M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5', 2),
  help: `<circle cx="12" cy="12" r="9" fill="none" stroke="C" stroke-width="1.9"/>` + S('M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6', 1.9) + `<circle cx="12" cy="17" r="1.15" fill="C"/>`,
  chevronUp: S('M5.5 15l6.5-6.5 6.5 6.5', 2.3),
  cast:
    S('M3 7.5V6.3A1.8 1.8 0 0 1 4.8 4.5h14.4A1.8 1.8 0 0 1 21 6.3v11.4a1.8 1.8 0 0 1-1.8 1.8H14', 1.9) +
    S('M3 11a8 8 0 0 1 8 8M3 14.6A4.4 4.4 0 0 1 7.4 19', 1.9) +
    `<circle cx="3.6" cy="18.4" r="1.4" fill="C"/>`,
  castOn:
    S('M3 7.5V6.3A1.8 1.8 0 0 1 4.8 4.5h14.4A1.8 1.8 0 0 1 21 6.3v11.4a1.8 1.8 0 0 1-1.8 1.8H14', 1.9) +
    F('M6.5 8h11v8h-4.7A9.6 9.6 0 0 0 6.5 9.7z') +
    S('M3 11a8 8 0 0 1 8 8M3 14.6A4.4 4.4 0 0 1 7.4 19', 1.9) +
    `<circle cx="3.6" cy="18.4" r="1.4" fill="C"/>`,
  download: S('M12 4v11M7.2 10.6 12 15.4l4.8-4.8M5 19.5h14', 2.1),
  downloaded: `<circle cx="12" cy="12" r="9.5" fill="C"/>` + `<path d="M8 12.4l2.7 2.7L16.2 9.4" fill="none" stroke="#0b0b10" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  timer: `<circle cx="12" cy="13.2" r="7.6" fill="none" stroke="C" stroke-width="1.9"/>` + S('M12 9.2v4.2l2.6 1.6M9.5 2.8h5', 1.9),
  eq: S('M5 20v-6M5 10V4M12 20v-9M12 7V4M19 20v-4M19 12V4M2.8 14h4.4M9.8 7h4.4M16.8 16h4.4', 1.9),
  scrobble: F('M10.6 16.4l-.6-1.6s-1 1.1-2.5 1.1c-1.3 0-2.3-1.4-2.3-3.7 0-2.9 1.5-4 2.9-4 2.1 0 2.8 1.4 3.4 3.1l.8 2.4c.8 2.4 2.3 4.3 6.5 4.3 3 0 5-.9 5-3.3 0-1.9-1.1-2.9-3.1-3.4l-1.5-.3c-1-.2-1.3-.7-1.3-1.3 0-.8.6-1.2 1.5-1.2 1 0 1.5.4 1.6 1.2l2.1-.3c-.2-1.9-1.5-2.7-3.6-2.7-1.9 0-3.7.7-3.7 3 0 1.4.7 2.3 2.4 2.7l1.6.4c1.2.3 1.6.8 1.6 1.4 0 .8-.8 1.2-2.3 1.2-2.3 0-3.2-1.2-3.7-2.8l-.8-2.4c-1-3.1-2.6-4.2-5.8-4.2C3.2 5.9 1.4 8.1 1.4 11.9c0 3.6 1.9 5.6 5.2 5.6 2.7 0 4-1.1 4-1.1z'),
  chevronDown: S('M5.5 9l6.5 6.5L18.5 9', 2.3),
  chevronLeft: S('M15 5.5 8.5 12l6.5 6.5', 2.4),
  chevronRight: S('M9 5.5l6.5 6.5L9 18.5', 2.2),
  plus: S('M12 5v14M5 12h14', 2.2),
  close: S('M6.5 6.5l11 11M17.5 6.5l-11 11', 2.2),
  check: S('M5 12.5l4.5 4.5L19 7.5', 2.4),
  queue: S('M4 6.5h12M4 11.5h12M4 16.5h7', 2) + F('M15.5 13.6v6.8l5.4-3.4z'),
  lyrics:
    S('M4.2 5.5h15.6A1.7 1.7 0 0 1 21.5 7.2v8.6a1.7 1.7 0 0 1-1.7 1.7H10l-4.6 3.3v-3.3H4.2a1.7 1.7 0 0 1-1.7-1.7V7.2a1.7 1.7 0 0 1 1.7-1.7z', 1.8) +
    S('M7 10h10M7 13.2h6.5', 1.8),
  sliders: S('M4 7h9M18 7h2M4 17h2M11 17h9', 2) + `<circle cx="15.5" cy="7" r="2.4" fill="none" stroke="C" stroke-width="2"/><circle cx="8.5" cy="17" r="2.4" fill="none" stroke="C" stroke-width="2"/>`,
  edit: S('M4.5 19.5l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5z M13.5 7.3l3.2 3.2', 1.8),
  eye: S('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 1.8) + `<circle cx="12" cy="12" r="3" fill="none" stroke="C" stroke-width="1.8"/>`,
  eyeOff: S('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 1.8) + S('M4 4l16 16', 1.8),
  arrowUp: S('M12 19V5.5M6.5 11 12 5.5 17.5 11', 2.1),
  arrowDown: S('M12 5v13.5M6.5 13 12 18.5 17.5 13', 2.1),
  note: S('M9 17.5V6.2l10-2.2v11.3', 2) + `<circle cx="6.5" cy="17.5" r="2.6" fill="C"/><circle cx="16.5" cy="15.3" r="2.6" fill="C"/>`,
  radio: `<circle cx="12" cy="12" r="2.2" fill="C"/>` + S('M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4', 1.8),
  trash: S('M4.5 7h15M9.5 7V5h5v2M6.5 7l1 12.5h9l1-12.5', 1.8),
  user: `<circle cx="12" cy="8.3" r="3.9" fill="C"/>` + F('M4.3 20c.8-3.7 3.9-5.8 7.7-5.8s6.9 2.1 7.7 5.8z'),
  disc: `<circle cx="12" cy="12" r="8.6" fill="none" stroke="C" stroke-width="1.8"/><circle cx="12" cy="12" r="2.4" fill="C"/>`,
  sparkle: F('M12 2.8l1.9 5.4c.2.6.7 1.1 1.3 1.3l5.4 1.9-5.4 1.9c-.6.2-1.1.7-1.3 1.3L12 20l-1.9-5.4c-.2-.6-.7-1.1-1.3-1.3L3.4 11.4l5.4-1.9c.6-.2 1.1-.7 1.3-1.3z'),
  clock: `<circle cx="12" cy="12" r="8.6" fill="none" stroke="C" stroke-width="1.9"/>` + S('M12 7.5V12l3 2', 1.9),
  flame: F('M12 21.2c-4 0-6.7-2.7-6.7-6.4 0-3.3 2.3-5.3 3.7-7.2.4 1.7 1.2 2.7 2.3 3.1 0-3.1 1.2-5.8 3.7-8 .4 3.2 2 5 3.2 6.7 1 1.4 1.6 2.9 1.6 4.8 0 4-3.3 7-7.8 7z'),
  playNext: S('M4 6.5h11M4 11.5h11M4 16.5h6', 2) + S('M17.5 13.5v7M14 17h7', 2),
  addList: S('M4 6.5h12M4 11.5h12M4 16.5h6', 2) + S('M18 13v8M14 17h8', 2),
  wifiOff: S('M3 8.8a14 14 0 0 1 4-2.6M10.6 5.6A14 14 0 0 1 21 8.8M6 12.3a9 9 0 0 1 3.2-2M14.8 10.2A9 9 0 0 1 18 12.3M9.2 15.6a4.5 4.5 0 0 1 5.6 0M4 4l16 16', 1.9) + `<circle cx="12" cy="19" r="1.3" fill="C"/>`,
  skipNext: F('M5.5 5.9v12.2c0 .8.9 1.3 1.6.8l8.6-6.1c.6-.4.6-1.2 0-1.6L7.1 5.1c-.7-.5-1.6 0-1.6.8z') + `<rect x="16.6" y="5" width="2.6" height="14" rx="1.1" fill="C"/>`,
  skipPrev: F('M18.5 5.9v12.2c0 .8-.9 1.3-1.6.8l-8.6-6.1c-.6-.4-.6-1.2 0-1.6l8.6-6.1c.7-.5 1.6 0 1.6.8z') + `<rect x="4.8" y="5" width="2.6" height="14" rx="1.1" fill="C"/>`,
  translate: S('M4 5.5h9.5M8.7 3.5v2M6.3 5.5c.6 3.2 2.6 5.8 5.2 7.4M11.3 5.5c-.9 3.8-3.6 6.8-7.3 8.4M13.2 21l3.9-9 3.9 9M14.6 18h5', 1.8),
  share: S('M12 15V3.8M7.8 7.6 12 3.4l4.2 4.2M6.5 11H5.2A1.7 1.7 0 0 0 3.5 12.7v6.6A1.7 1.7 0 0 0 5.2 21h13.6a1.7 1.7 0 0 0 1.7-1.7v-6.6A1.7 1.7 0 0 0 18.8 11h-1.3', 1.9),
  volume: F('M4 9.2h3.2L11.6 5.4a.8.8 0 0 1 1.3.6v12a.8.8 0 0 1-1.3.6L7.2 14.8H4a1 1 0 0 1-1-1V10.2a1 1 0 0 1 1-1z') + S('M16 9a4.2 4.2 0 0 1 0 6M18.6 6.4a8 8 0 0 1 0 11.2', 1.9),
  volumeOff: F('M4 9.2h3.2L11.6 5.4a.8.8 0 0 1 1.3.6v12a.8.8 0 0 1-1.3.6L7.2 14.8H4a1 1 0 0 1-1-1V10.2a1 1 0 0 1 1-1z') + S('M16.5 9.5l5 5M21.5 9.5l-5 5', 1.9),
  link: S('M10 14a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3.1 3.1a4 4 0 0 0 5.7 5.7l1.2-1.2', 1.9),
  info: `<circle cx="12" cy="12" r="8.8" fill="none" stroke="C" stroke-width="1.8"/><circle cx="12" cy="8" r="1.2" fill="C"/>` + S('M12 11v6', 2),
  refresh: S('M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4', 2),
} as const

export type IconName = keyof typeof ICONS

export function iconSvg(name: IconName, color: string, size: number): string {
  const body = ICONS[name].replace(/"C"/g, `"${color}"`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}">${body}</svg>`
}
