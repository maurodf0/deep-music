/**
 * Schede del popup «Novità» (carosello dopo un aggiornamento).
 *
 * Non è il changelog: quello, completo, lo mostra il foglio dell'aggiornamento.
 * Qui vanno solo le 2–5 cose che vale la pena provare, una frase ciascuna. Una
 * versione senza voci qui (correzioni, rifiniture) non mostra nessun popup.
 */
import type { NewsRelease } from './utils/news'

export const NEWS: NewsRelease[] = [
  {
    version: '0.28.0',
    slides: [
      { art: 'party', title: 'Serata con gli amici (beta)', text: 'Inquadrano il QR e propongono brani, anche senza l\u2019app. Tu li approvi.', to: 'together', cta: 'Provala' },
    ],
  },
  {
    version: '0.27.0',
    slides: [
      { art: 'download', title: 'La tua musica, già scaricata', text: 'Con il Wi-Fi Deep tiene pronti da sola i brani che ami.', to: '/offline/space', cta: 'Accendi' },
      { art: 'rules', title: 'Playlist che fanno da sé', text: 'Scegli le regole: i brani arrivano e si aggiornano.', to: '/library', cta: 'Provale' },
      { art: 'memory', title: 'Ricordi nelle canzoni', text: 'Scrivilo dal menu ⋯ di un brano: tornerà a trovarti ogni anno.', to: '/liked', cta: 'Provalo' },
      { art: 'circle', title: 'Un brano al giorno', text: 'Tu e i tuoi amici: scegli il tuo, scopri il loro, guarda la classifica.', to: '/circle', cta: 'Provalo' },
    ],
  },
]
