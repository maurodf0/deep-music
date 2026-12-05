import { m3Scheme, m3Vars } from '@app/utils/m3'
import type { ShapeName } from '@app/utils/shapes'

/**
 * Copertine d'esempio (disegnate qui: nessuna copertina reale). Ognuna dà il
 * colore a tutta la pagina, come nell'app il brano in riproduzione.
 */
export interface DemoCover {
  id: string
  title: string
  artist: string
  seed: string
  shape: ShapeName
  /** secondo colore del fondo della copertina */
  b: string
  lyrics: string[]
}

export const COVERS: DemoCover[] = [
  {
    id: 'notte',
    title: 'Notte di luce',
    artist: 'Aurora Blu',
    seed: '#5b57d6',
    b: '#1c1a5c',
    shape: 'cookie9',
    lyrics: ['Spegni tutto, resta la strada', 'e un cielo che non dorme mai', 'ogni finestra è una piccola stella', 'se mi segui, ti porto lassù'],
  },
  {
    id: 'mare',
    title: 'Mare calmo',
    artist: 'Nuovo Nome',
    seed: '#16a5a0',
    b: '#06403f',
    shape: 'flower',
    lyrics: ['Il mare respira piano stasera', 'porta via quello che pesa', 'lascia le scarpe sulla sabbia', 'domani si vedrà'],
  },
  {
    id: 'oro',
    title: 'Golden Hour Again',
    artist: 'Kai Rivers',
    seed: '#e69b12',
    b: '#5a2f05',
    shape: 'sun',
    lyrics: ['La luce cade sui tetti di casa', 'e tutto sembra possibile', 'balla con me fino all’ultimo sole', 'poi ricominciamo da qui'],
  },
  {
    id: 'cuore',
    title: 'Cuore elettrico',
    artist: 'Vela',
    seed: '#e0457d',
    b: '#4d0a2a',
    shape: 'clover',
    lyrics: ['Un battito che non chiede permesso', 'accende le luci del club', 'alza il volume, non pensare a niente', 'questa notte è tutta nostra'],
  },
]

/**
 * Copertina attiva dell'intera pagina. Cambia da sola ogni pochi secondi
 * (non con movimento ridotto) e si ferma un po' quando la scegli tu.
 */
export function useCover() {
  const index = useState('cover-index', () => 0)
  const manualUntil = useState('cover-manual', () => 0)
  const cover = computed(() => COVERS[index.value % COVERS.length])
  const scheme = computed(() => m3Scheme(cover.value.seed, 'material'))
  const vars = computed(() => m3Vars(scheme.value))

  function pick(i: number) {
    index.value = i
    manualUntil.value = Date.now() + 14000
  }

  let timer: ReturnType<typeof setInterval> | null = null
  function start() {
    if (timer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    timer = setInterval(() => {
      if (document.hidden || Date.now() < manualUntil.value) return
      index.value = (index.value + 1) % COVERS.length
    }, 5600)
  }
  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }
  return { index, cover, scheme, vars, pick, start, stop }
}
