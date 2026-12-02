/**
 * Logo di Deep (viewBox 108×108): proporzioni di LastWave — barre molto spesse,
 * la seconda più alta — con la prima ridotta a un puntino, nel colore del tema.
 */
export const BRAND = ['#00d8ff', '#ffffff'] as const
export const LOGO_BG = `<rect width="108" height="108" rx="30" fill="#0a0a0c"/>`
export const logoArt = (dot = '#00d8ff') =>
  `<circle cx="30.9" cy="54" r="5.4" fill="${dot}"/>` +
  `<rect x="40.90" y="22.80" width="10.8" height="62.4" rx="5.4" fill="#ffffff"/><rect x="56.30" y="28.75" width="10.8" height="50.5" rx="5.4" fill="#ffffff"/><rect x="71.70" y="38.70" width="10.8" height="30.6" rx="5.4" fill="#ffffff"/>`
