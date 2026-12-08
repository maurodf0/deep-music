// Prepara l'app per la TV in tv/dist (da impacchettare con Tizen Studio o la CLI `tizen`).
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const { build } = createRequire(join(here, '../bridge/package.json'))('esbuild')
const out = join(here, 'dist')

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
cpSync(join(here, 'static'), out, { recursive: true })
cpSync(join(here, 'config.xml'), join(out, 'config.xml'))
// stesso carattere dell'app (Deep Display)
cpSync(join(here, '../shared/fonts'), join(out, 'fonts'), { recursive: true })
await build({
  entryPoints: [join(here, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  // Tizen 5 (TV del 2019): Chromium 63
  target: 'chrome63',
  minify: process.argv.includes('--min'),
  outfile: join(out, 'app.js'),
  logLevel: 'warning',
})
console.log('tv/dist pronta')
