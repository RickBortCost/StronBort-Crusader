import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const images = new URL('./public/', import.meta.url), hash = createHash('sha1').update(readFileSync(new URL('./src/atlas.json', import.meta.url)))
for (const name of readdirSync(images).sort()) if (name.endsWith('.webp')) hash.update(readFileSync(new URL(name, images)))

hash.update(readFileSync(new URL('./3d/indice.json', images)))

// l'atlante dei disegni cambia di rado: da solo resta nella cache del browser tra una versione e l'altra
const output = { codeSplitting: { groups: [{ name: 'atlante', test: /atlas\.json/ }] } }
export default { base: './', build: { rolldownOptions: { output } }, define: { __ASSETS__: JSON.stringify(hash.digest('hex').slice(0, 8)) } }
