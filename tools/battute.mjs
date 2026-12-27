// Dalle battute scritte (tools/battute.ts) a quelle che si possono già sentire (src/boasts.ts): restano fuori quelle senza incisione.
//   node tools/battute.mjs [vecchie.ts]    con un secondo file, dove manca la nuova resta la vecchia
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const root = new URL('..', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8')
const { BOASTS: all } = await import('./battute.ts'), old = process.argv[2] ? (await import(pathToFileURL(resolve(process.argv[2])))).BOASTS : {}
const ids = JSON.parse(read('src/voci.json')), heard = (who, text) => text in ids && existsSync(new URL(`public/voci/${who}-${ids[text]}.mp3`, root))
let fresh = 0, late = 0
const quote = t => `'${t.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}'`
const body = Object.entries(all).map(([who, moods]) => `  ${who}: {\n` + Object.entries(moods).map(([mood, lines]) => {
  const now = lines.filter(t => heard(who, t)); fresh += now.length; late += lines.length - now.length
  const said = now.length ? now : (old[who]?.[mood] ?? []).filter(t => heard(who, t))
  return `    ${mood}: [` + (said.length > 1 ? `\n${said.map(t => `      ${quote(t)},\n`).join('')}    ` : said.map(quote).join('')) + '],\n'
}).join('') + '  },\n').join('')
const text = read('tools/battute.ts').split('\n').slice(1).join('\n').replace("'../src/data'", "'./data'"), at = text.indexOf('export const BOASTS')
writeFileSync(new URL('src/boasts.ts', root), text.slice(0, at) + text.slice(at, text.indexOf('\n', at) + 1) + body + '}\n')
console.log(fresh, 'nuove,', late, 'ancora da incidere')
