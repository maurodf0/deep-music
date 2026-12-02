// Bundle del motore per l'app (Node 18 di nodejs-mobile, senza ICU).
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'

const out = 'dist/bridge.mjs'
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'esm',
  outfile: out,
  banner: { js: "import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" },
  logLevel: 'warning',
})

// Le regex con \p{…} richiedono ICU: le sostituiamo con intervalli equivalenti per le emoji.
const EMOJI = '\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{FE0F}\\u{20E3}'
let code = readFileSync(out, 'utf8')
const before = code
code = code
  .replace('/[^\\p{L}\\p{N}\\p{P}\\p{Z}]/gu', `/[${EMOJI}]/gu`)
  .replace('"^(?:\\\\p{Emoji}|\\\\u200d)+$"', `"^(?:[${EMOJI.replace(/\\/g, '\\\\')}]|\\\\u200d)+$"`)
if (/\\p\{/.test(code)) throw new Error('restano regex \\p{} nel bundle')
if (code === before) throw new Error('nessuna sostituzione eseguita')
writeFileSync(out, code)
console.log('bridge.mjs pronto', (code.length / 1024).toFixed(0), 'KB')
