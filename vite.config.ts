import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const atlas = readFileSync(new URL('./src/atlas.json', import.meta.url))

export default { base: './', define: { __ASSETS__: JSON.stringify(createHash('sha1').update(atlas).digest('hex').slice(0, 8)) } }
