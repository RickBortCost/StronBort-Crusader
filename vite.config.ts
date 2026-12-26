import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const root = new URL('./public/', import.meta.url), marks: Record<string, string> = {}
for (const name of readdirSync(root, { recursive: true }) as string[]) if (/\.(webp|rdb|mp3|json)$/.test(name))
  marks[name.replaceAll('\\', '/')] = createHash('sha1').update(readFileSync(new URL(name, root))).digest('base64url').slice(0, 6)

// l'atlante dei disegni cambia di rado: da solo resta nella cache del browser tra una versione e l'altra
const output = { codeSplitting: { groups: [{ name: 'atlante', test: /atlas\.json/ }] } }
export default { base: './', build: { rolldownOptions: { output } }, define: { __MARKS__: JSON.stringify(marks) } }
