import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const root = new URL('./public/', import.meta.url), marks: Record<string, string> = {}
for (const name of readdirSync(root, { recursive: true }) as string[]) if (/\.(webp|rdb|mp3|json)$/.test(name))
  marks[name.replaceAll('\\', '/')] = createHash('sha1').update(readFileSync(new URL(name, root))).digest('base64url').slice(0, 6)

// l'atlante dei disegni cambia di rado: da solo resta nella cache del browser tra una versione e l'altra
const BANNER = '/*! Regni di Brace. © 2026 RickBortCost. Tutti i diritti riservati: copia, modifica e ripubblicazione vietate senza permesso scritto. Vedi LICENSE. */'
/** L'avviso in testa a ogni file: si aggiunge dopo la riduzione, che toglierebbe i commenti. */
const notice = { name: 'avviso', generateBundle(_: unknown, files: Record<string, { type: string; code?: string }>) { for (const f of Object.values(files)) if (f.type === 'chunk') f.code = BANNER + '\n' + f.code } }
const output = { codeSplitting: { groups: [{ name: 'atlante', test: /atlas\.json/ }] } }
export default { base: './', plugins: [notice], worker: { plugins: () => [notice] }, build: { rolldownOptions: { output } }, define: { __MARKS__: JSON.stringify(marks) } }
