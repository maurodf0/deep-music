import { fileURLToPath } from 'node:url'

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/**
 * Landing di Deep Music: pagina statica (nuxt generate) pubblicata su GitHub
 * Pages in /deep-music/. Riusa dall'app lo schema colori M3, le forme e le
 * icone (file senza dipendenze dall'interfaccia nativa).
 */
export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  ssr: true,
  devtools: { enabled: false },
  telemetry: false,
  app: {
    baseURL: '/deep-music/',
    pageTransition: { name: 'page', mode: 'out-in' },
    head: {
      htmlAttrs: { lang: 'it' },
      title: 'Deep Music · il lettore che si colora con la musica',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'color-scheme', content: 'dark' },
        { name: 'theme-color', content: '#101114' },
        {
          name: 'description',
          content:
            'Deep Music porta tutto il catalogo di YouTube Music in un lettore curato: i colori seguono la copertina, testi sincronizzati, ascolto insieme, serate con gli amici, playlist che si aggiornano da sole. Per Android, Android TV, Wear OS, iPhone, Windows e Mac.',
        },
        { property: 'og:title', content: 'Deep Music · il lettore che si colora con la musica' },
        { property: 'og:description', content: 'Un player che cambia colore con la copertina, testi sincronizzati, ascolto insieme e serate con gli amici. Android, iPhone, Windows e Mac.' },
        { property: 'og:image', content: 'https://maurodf0.github.io/deep-music/icon.png' },
        { property: 'og:type', content: 'website' },
      ],
      link: [{ rel: 'icon', href: '/deep-music/icon.png' }],
      script: [
        {
          // i link condivisi (?track=…, ?together=…) aprono la pagina che li gestisce
          innerHTML:
            "if(/[?&](track|album|playlist|artist|together|blend|amico|dedica|login|noapp)=/.test(location.search))location.replace('/deep-music/link.html'+location.search)",
          tagPosition: 'head',
        },
      ],
    },
  },
  css: ['~/assets/main.css'],
  alias: {
    '@app': r('../app/src'),
    '@material/material-color-utilities': r('./node_modules/@material/material-color-utilities'),
  },
  vite: { server: { fs: { allow: [r('..')] } } },
  nitro: { preset: 'static', prerender: { routes: ['/', '/funzioni', '/scarica', '/novita', '/domande'] } },
  typescript: { typeCheck: false },
})
