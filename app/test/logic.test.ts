/** Logica pura dell'app: playlist con regole, scarico automatico, classifica fra amici. */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { Track } from '../../shared/music'
import { planAutoDownload } from '../src/utils/autodl'
import { groupChart } from '../src/utils/circle'
import { NEWS } from '../src/news'
import { newer, unseenSlides } from '../src/utils/news'
import { applyRule, DEFAULT_RULE, type RuleData } from '../src/utils/rules'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 27, 12).getTime()
const t = (id: string, artist = 'A', duration = 200): Track => ({ id, title: id, artists: [{ name: artist }], duration })
const ids = (l: { id: string }[]) => l.map((x) => x.id)

describe('playlist con regole', () => {
  const plays = new Map([
    ['old', { n: 5, last: NOW - 100 * DAY, track: t('old') }],
    ['new', { n: 12, last: NOW - 2 * DAY, track: t('new', 'Måneskin') }],
  ])
  const data: RuleData = { liked: [t('old'), t('new', 'Måneskin'), t('never', 'B', 400)], playlists: [t('old')], plays, genres: { B: 'Rock' } }
  const run = (r: object) => ids(applyRule({ ...DEFAULT_RULE, sort: 'most', ...r }, data, NOW))
  it('«non ascolto da 3 mesi» comprende i mai ascoltati', () => assert.deepEqual(run({ when: 'q90' }), ['old', 'never']))
  it('ascoltati di recente', () => assert.deepEqual(run({ when: 'r7' }), ['new']))
  it('ascolti minimi, artista senza accenti, genere, durata', () => {
    assert.deepEqual(run({ when: 'any', minPlays: 10 }), ['new'])
    assert.deepEqual(run({ when: 'any', artist: 'maneskin' }), ['new'])
    assert.deepEqual(run({ when: 'any', genre: 'Rock' }), ['never'])
    assert.deepEqual(run({ when: 'any', length: 'long' }), ['never'])
  })
  it('niente doppioni e limite rispettato', () => {
    assert.equal(run({ from: 'all', when: 'any' }).length, 3)
    assert.equal(run({ from: 'all', when: 'any', limit: 2 }).length, 2)
  })
  it('ordine a caso: uguale nello stesso giorno', () => assert.deepEqual(run({ when: 'any', sort: 'random' }), run({ when: 'any', sort: 'random' })))
})

describe('scarico automatico', () => {
  const base = { wanted: [t('a'), t('b')], downloaded: new Set<string>(), pending: new Set<string>(), auto: {}, skip: {}, bytes: 0, limitMb: 0 }
  it('chiede quelli che mancano', () => assert.deepEqual(ids(planAutoDownload(base, NOW).add), ['a', 'b']))
  it('toglie solo i suoi, mai quelli scaricati a mano', () => {
    const p = planAutoDownload({ ...base, wanted: [], downloaded: new Set(['mine', 'auto']), auto: { auto: 1 }, bytes: 2 }, NOW)
    assert.deepEqual(p.remove, ['auto'])
  })
  it('un brano tolto a mano non torna subito, uno fallito sì', () => {
    const p = planAutoDownload({ ...base, auto: { a: 1, b: 0 } }, NOW)
    assert.deepEqual(ids(p.add), ['b'])
    assert.deepEqual(ids(planAutoDownload({ ...base, skip: p.skip }, NOW + 31 * DAY).add), ['a', 'b'])
  })
  it('si ferma prima del limite di spazio e del telefono pieno', () => {
    const p = planAutoDownload({ ...base, downloaded: new Set(['x']), bytes: 1000 * 1048576, limitMb: 1024 }, NOW)
    assert.equal(p.add.length, 0)
    assert.equal(p.full, true)
    assert.equal(planAutoDownload({ ...base, free: 500 * 1048576 }, NOW).add.length, 0)
  })
})

describe('classifica fra amici', () => {
  it('somma gli ascolti e ricorda di chi sono', () => {
    const c = groupChart([
      { code: '', name: 'Tu', me: true, week: { minutes: 60, plays: 9, tracks: [['x', 'X', 'A', 4]], artists: [['Måneskin', 30]] } },
      { code: 'L', name: 'Luca', me: false, week: { minutes: 90, plays: 9, tracks: [['x', 'X', 'A', 3], ['y', 'Y', 'B', 5]], artists: [['Maneskin', 10]] } },
    ])
    assert.equal(c.people[0]!.name, 'Luca')
    assert.deepEqual(c.tracks.map((x) => [x.id, x.plays, x.who]), [['x', 7, ['Luca', 'tu']], ['y', 5, ['Luca']]])
    assert.equal(c.artists[0]!.minutes, 40)
  })
})

describe('popup delle novità', () => {
  const slide = (title: string) => ({ art: 'rules' as const, title, text: '', to: '/', cta: '' })
  const all = ['0.28.0', '0.27.0', '0.26.0'].map((version) => ({ version, slides: [slide(version)] }))
  const v = (current: string, seen: string | null) => unseenSlides(all, current, seen).map((s) => s.title)
  it('una volta per versione, con quelle saltate', () => {
    assert.deepEqual(v('0.27.0', '0.27.0'), [])
    assert.deepEqual(v('0.28.0', '0.26.0'), ['0.28.0', '0.27.0'])
  })
  it('la prima volta solo la versione in uso', () => assert.deepEqual(v('0.27.0', null), ['0.27.0']))
  it('una versione di sole correzioni non mostra niente', () => assert.deepEqual(v('0.28.1', '0.28.0'), []))
  it('niente se si torna a una versione precedente', () => assert.deepEqual(v('0.27.0', '0.28.0'), []))
  it('confronta i numeri, non le lettere', () => assert.ok(newer('0.10.0', '0.9.9')))
  it('testi brevi: è un carosello, non il changelog', () => {
    for (const r of NEWS) {
      assert.ok(r.slides.length <= 5)
      for (const s of r.slides) assert.ok(s.title.length <= 28 && s.text.length <= 80, s.title)
    }
  })
})
