import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { english, readTongue, translatePage } from './tools/lingua.mjs'

const root = new URL('./public/', import.meta.url), marks: Record<string, string> = {}
for (const name of readdirSync(root, { recursive: true }) as string[]) if (/\.(webp|rdb|mp3|json)$/.test(name))
  marks[name.replaceAll('\\', '/')] = createHash('sha1').update(readFileSync(new URL(name, root))).digest('base64url').slice(0, 6)

// l'atlante dei disegni cambia di rado: da solo resta nella cache del browser tra una versione e l'altra
const BANNER = '/*! Emberfief. © 2026 Riccardo Bortolussi. Tutti i diritti riservati: copia, modifica e ripubblicazione vietate senza permesso scritto. Vedi LICENSE. */'
/** L'avviso in testa a ogni file: si aggiunge dopo la riduzione, che toglierebbe i commenti. */
const notice = { name: 'avviso', generateBundle(_: unknown, files: Record<string, { type: string; code?: string }>) { for (const f of Object.values(files)) if (f.type === 'chunk') f.code = BANNER + '\n' + f.code } }
const output = { codeSplitting: { groups: [{ name: 'atlante', test: /atlas\.json/ }] } }
/** `vite build` fa la pagina italiana, `vite build --mode en` le mette accanto quella inglese: stesse immagini, stessi salvataggi. */
const page = (en: boolean) => ({
  name: 'pagina', enforce: 'post' as const, apply: 'build' as const,
  transformIndexHtml: { order: 'post' as const, handler: (html: string) => (en ? translatePage(html, readTongue()) : html).replace('<title>', '<script src="./lingua.js"></script>\n<title>') },
  generateBundle(_: unknown, files: Record<string, { fileName: string }>) { if (en && files['index.html']) files['index.html'].fileName = 'en.html' },
})
export default ({ mode, command }: { mode: string; command: string }) => {
  const en = mode === 'en', tongue = () => en ? [english()] : []
  return {
    base: './', plugins: [...tongue(), notice, page(en)], worker: { plugins: () => [...tongue(), notice] },
    build: { outDir: process.env.USCITA ?? 'dist', emptyOutDir: !en, copyPublicDir: !en, rolldownOptions: { output } },
    define: { __MARKS__: JSON.stringify(marks), __LINGUE__: String(command === 'build'), __DEMO__: String(process.env.DEMO === '1') },
  }
}
