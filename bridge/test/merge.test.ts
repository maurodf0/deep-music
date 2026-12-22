import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { merge, same } from '../src/merge.js'

const t = (id: string, extra: object = {}) => ({ id, ...extra })
const ids = (v: unknown) => (v as { id: string }[]).map((x) => x.id)

describe('same', () => {
  it('confronta in profondità e ignora le chiavi undefined', () => {
    assert.ok(same({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }], c: undefined }))
    assert.ok(!same([1, 2], [2, 1]))
    assert.ok(!same({}, []))
  })
})

describe('merge: liste', () => {
  it('tiene le aggiunte di entrambi i lati, al posto giusto', () => {
    const out = merge([t('a'), t('b')], [t('a'), t('b'), t('qui')], [t('a'), t('là'), t('b')])
    assert.deepEqual(ids(out), ['a', 'là', 'b', 'qui'])
  })

  it('toglie ciò che è stato tolto dall’altra parte', () => {
    assert.deepEqual(ids(merge([t('a'), t('b')], [t('a'), t('b')], [t('b')])), ['b'])
  })

  it('non fa tornare ciò che è stato tolto qui', () => {
    assert.deepEqual(ids(merge([t('a'), t('b')], [t('b')], [t('a'), t('b')])), ['b'])
  })

  it('senza una base non perde niente (dispositivo appena collegato)', () => {
    assert.deepEqual(ids(merge(undefined, [t('mio')], [t('suo')])).sort(), ['mio', 'suo'])
  })

  it('unisce i brani aggiunti alla stessa playlist sui due dispositivi', () => {
    const base = [t('p', { name: 'Estate', tracks: [t('1')] })]
    const local = [t('p', { name: 'Estate', tracks: [t('1'), t('2')] })]
    const remote = [t('p', { name: 'Estate 2026', tracks: [t('1'), t('3')] })]
    const [p] = merge(base, local, remote) as { name: string; tracks: { id: string }[] }[]
    assert.equal(p!.name, 'Estate 2026')
    assert.deepEqual(ids(p!.tracks).sort(), ['1', '2', '3'])
  })

  it('tiene ascolti diversi dello stesso brano, in ordine di tempo', () => {
    const play = (at: number) => ({ id: 'x', at, ms: 1000 })
    const out = merge([play(1)], [play(1), play(3)], [play(1), play(2)]) as { at: number }[]
    assert.deepEqual(out.map((x) => x.at), [1, 2, 3])
  })
})

describe('merge: valori', () => {
  it('vince il lato che ha cambiato', () => {
    assert.equal(merge('a', 'a', 'b'), 'b')
    assert.equal(merge('a', 'b', 'a'), 'b')
  })

  it('se cambiano entrambi vince quello locale', () => {
    assert.equal(merge('a', 'qui', 'là'), 'qui')
  })

  it('dato assente da remoto: resta quello locale', () => {
    assert.deepEqual(merge({ a: 1 }, { a: 1 }, undefined), { a: 1 })
  })
})
