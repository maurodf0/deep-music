import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { pickFormat } from '../src/stream.js'

const f = (itag: number, kbps: number, kind: 'aac' | 'opus', extra: object = {}) => ({
  itag,
  bitrate: kbps * 1000,
  has_audio: true,
  has_video: false,
  mime_type: kind === 'aac' ? 'audio/mp4; codecs="mp4a.40.2"' : 'audio/webm; codecs="opus"',
  ...extra,
})
const all = [f(139, 50, 'aac'), f(140, 131, 'aac'), f(249, 60, 'opus'), f(250, 78, 'opus'), f(251, 146, 'opus')]
const itag = (...a: Parameters<typeof pickFormat>) => pickFormat(...a)?.itag

describe('scelta del formato audio', () => {
  it('di norma Opus pieno', () => {
    assert.equal(itag(all, 'high'), 251)
    assert.equal(itag(all, 'max'), 251)
  })
  it('Opus pieno anche nei brani tranquilli, dove ha un bitrate più basso', () => {
    assert.equal(itag([f(140, 131, 'aac'), f(251, 104, 'opus')], 'high'), 251)
  })
  it('mai un Opus ridotto al posto dell’AAC pieno', () => {
    assert.equal(itag([f(140, 131, 'aac'), f(249, 60, 'opus'), f(250, 78, 'opus')], 'high'), 140)
  })
  it('con Premium i 256 kbps', () => {
    assert.equal(itag([...all, f(141, 256, 'aac')], 'high'), 141)
    assert.equal(itag([...all, f(774, 260, 'opus')], 'high'), 774)
  })
  it('niente dinamica compressa né doppiaggi', () => {
    assert.equal(pickFormat([f(251, 160, 'opus', { is_drc: true }), f(251, 146, 'opus')], 'high')?.is_drc, undefined)
    assert.equal(pickFormat([f(251, 160, 'opus', { is_dubbed: true }), f(251, 146, 'opus')], 'high')?.is_dubbed, undefined)
  })
  it('AAC quando serve la compatibilità', () => {
    assert.equal(itag([...all, f(141, 256, 'aac')], 'standard'), 140)
    assert.equal(itag(all, 'high', true), 140)
  })
})
