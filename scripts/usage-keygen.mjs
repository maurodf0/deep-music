#!/usr/bin/env node
/**
 * Nuova coppia di chiavi per le statistiche d'uso (bridge/src/telemetry.ts).
 *
 *   node scripts/usage-keygen.mjs
 *
 * Stampa:
 *  - la chiave PRIVATA: tienila per te (gestore di password); la incolli una
 *    volta nell'app, Impostazioni → Aiuto e info → 7 tocchi sulla versione;
 *  - la chiave PUBBLICA: va in CREATOR_PK in bridge/src/telemetry.ts;
 *  - l'argomento del relay: va in TOPIC in .github/workflows/usage-archive.yml.
 * Dopo il cambio, i dati mandati con la chiave vecchia non si leggono più.
 */
import { createHash, generateKeyPairSync } from 'node:crypto'

const pair = generateKeyPairSync('x25519')
const priv = pair.privateKey.export({ format: 'jwk' }).d
const pub = pair.publicKey.export({ type: 'spki', format: 'der' })
const topic = `deep-usage-${createHash('sha256').update(pub).digest('hex').slice(0, 24)}`

console.log(`Chiave privata (segreta): ${priv}`)
console.log(`CREATOR_PK:               ${pub.toString('base64url')}`)
console.log(`TOPIC:                    ${topic}`)
