// L'interfaccia gira nel motore JavaScript di Lynx (PrimJS su Android), che non
// ha tutto quello che c'è in Node o nel browser. Una funzione mancante lancia un
// errore mentre la pagina si disegna e la pagina resta vuota: compila, passa il
// controllo dei tipi e si vede solo sul telefono. Qui si ferma prima.
//
//   node scripts/check-lynx.mjs
//
// Se una riga è davvero sicura (codice che non gira in Lynx), aggiungi «lynx-ok».
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIRS = ['app/src', 'shared']

const BANNED = [
  [/\.normalize\s*\(/, 'String.normalize non esiste: usa fold() di utils/fold'],
  [/\.localeCompare\s*\(/, 'localeCompare non è affidabile: usa compareFolded() di utils/fold'],
  [/\bIntl\s*[.[]/, 'Intl non esiste: formatta a mano (utils/format)'],
  [/\.toLocale[A-Za-z]*\s*\(/, 'i metodi toLocale* dipendono da Intl: formatta a mano (utils/format)'],
]

const files = DIRS.flatMap((dir) =>
  readdirSync(path.join(ROOT, dir), { recursive: true })
    .filter((f) => /\.(ts|js|vue)$/.test(f) && !f.endsWith('.d.ts'))
    .map((f) => path.join(dir, f)),
)

let found = 0
for (const file of files) {
  readFileSync(path.join(ROOT, file), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      // i commenti possono nominare le funzioni vietate
      if (/^\s*(\/\/|\/\*|\*|<!--)/.test(line) || line.includes('lynx-ok')) return
      const code = line.replace(/\s\/\/.*$/, '')
      for (const [re, why] of BANNED) {
        if (!re.test(code)) continue
        console.error(`${file}:${i + 1}  ${why}\n    ${line.trim()}`)
        found++
      }
    })
}

if (!files.length) throw new Error('nessun file da controllare')
if (found) {
  console.error(`\n${found} usi di funzioni che il motore di Lynx non ha.`)
  process.exit(1)
}
console.log(`Lynx: ${files.length} file controllati, nessuna funzione vietata.`)
