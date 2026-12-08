#!/usr/bin/env node
// Crea update.json (manifesto firmato) per una release.
//
//   node scripts/make-manifest.mjs <cartella-file> [repo]
//
// La cartella deve contenere main.lynx.bundle e bridge.mjs. Versione e livello
// nativo vengono da version.json, le novità da CHANGELOG.md. La chiave privata
// ed25519 (PEM) si passa in OTA_SIGNING_KEY oppure OTA_SIGNING_KEY_FILE.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const dir = process.argv[2]
const repo = process.argv[3] ?? process.env.GITHUB_REPOSITORY ?? 'maurodf0/deep-music'
if (!dir) throw new Error('uso: make-manifest.mjs <cartella> [repo]')

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const { version, native } = JSON.parse(readFileSync(path.join(root, 'version.json'), 'utf8'))

/** Sezioni «## x.y.z — data» del changelog, con le voci «- …». */
export function parseChangelog(text) {
  const out = []
  let cur = null
  for (const line of text.split('\n')) {
    const h = line.match(/^##\s+(\d+\.\d+\.\d+)\s*(?:[—–-]\s*(\S+))?/)
    if (h) {
      cur = { version: h[1], date: h[2] ?? '', notes: [] }
      out.push(cur)
    } else if (cur && /^\s*[-*]\s+/.test(line)) {
      cur.notes.push(line.replace(/^\s*[-*]\s+/, '').trim())
    }
  }
  return out
}
const releases = parseChangelog(readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))
const top = releases.find((r) => r.version === version)
if (!top || !top.notes.length) throw new Error(`CHANGELOG.md non ha voci per la ${version}`)

const base = `https://github.com/${repo}/releases/download/v${version}`
const ref = (name) => {
  const data = readFileSync(path.join(dir, name))
  return { url: `${base}/${name}`, sha256: createHash('sha256').update(data).digest('hex'), size: data.length }
}
const manifest = {
  version,
  native,
  date: top.date,
  notes: top.notes,
  history: releases.filter((r) => r.version !== version).slice(0, 12),
  files: { ui: ref('main.lynx.bundle'), engine: ref('bridge.mjs') },
  apk: `${base}/Deep-Music-${version}.apk`,
  // hash dell'APK: l'app lo scarica e lo installa da sola, solo se coincide
  ...(existsSync(path.join(dir, `Deep-Music-${version}.apk`)) ? { apkFile: ref(`Deep-Music-${version}.apk`) } : {}),
  // anche a 32 bit (Android TV / Google TV): lo scaricano i dispositivi «arm»
  ...(existsSync(path.join(dir, `Deep-Music-${version}-tv.apk`)) ? { apkTvFile: ref(`Deep-Music-${version}-tv.apk`) } : {}),
}

const pem = process.env.OTA_SIGNING_KEY || readFileSync(process.env.OTA_SIGNING_KEY_FILE ?? '', 'utf8')
const key = createPrivateKey(pem)
const payload = Buffer.from(JSON.stringify(manifest), 'utf8')
const sig = sign(null, payload, key)
if (!verify(null, payload, createPublicKey(key), sig)) throw new Error('firma non verificabile')
writeFileSync(path.join(dir, 'update.json'), JSON.stringify({ payload: payload.toString('base64'), sig: sig.toString('base64') }))
console.log(`update.json ${version} (nativo ${native}) firmato · ${top.notes.length} novità`)
