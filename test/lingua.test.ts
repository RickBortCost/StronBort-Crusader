import { describe, expect, it } from 'vitest'
import { build } from 'vite'
import { english, readTongue, translate, translatePage, type Tongue } from '../tools/lingua.mjs'

const d = readTongue()
const small: Tongue = { testi: { 'Muro': 'Wall', 'Fermo: manca {0}': 'Idle: out of {0:w}', '{0} di {1}': '{1} of {0}' }, uguali: [], file: { 'a.ts': { case: 'houses' } }, espressioni: { '/^Muro$/': '/^Wall$/' }, parole: { legno: 'wood' }, pagina: { Avanti: 'Next' } }
const run = (code: string) => new Function(translate(code, 'a.ts', small).replace('export default', 'return'))()

describe('la traduzione', () => {
  it('cambia le scritte e lascia i nomi interni', () => {
    expect(run(`const res = 'legno'; export default [\`Fermo: manca \${res}\`, res, res === 'legno', 'Muro', /^Muro$/.test('Muro')]`)).toEqual(['Idle: out of wood', 'legno', true, 'Wall', true])
    expect(run(`const a = 'case'; export default [\`\${1} di \${'Muro'}\`, a, a === 'case']`)).toEqual(['Wall of 1', 'houses', false])
    expect(run(`export default '1.5'.replace('.', ',')`)).toBe('1.5')
    expect(translatePage('<html lang="it"><button aria-label="Avanti">Avanti</button>', small)).toBe('<html lang="en"><button aria-label="Next">Next</button>')
  })
  it('ogni testo inglese usa solo segnaposto che esistono e conserva i marcatori', () => {
    const slots = (s: string) => new Set([...s.matchAll(/\{(\d+)/g)].map(m => m[1])), tags = (s: string) => (s.match(/data-[\w-]+="[^"]*"/g) ?? []).sort().join()
    for (const table of [d.testi, ...Object.values(d.file)]) for (const [from, to] of Object.entries(table)) {
      for (const n of slots(to)) expect(slots(from), from).toContain(n)
      expect(tags(to), from).toBe(tags(from))
    }
  })
  it('il gioco in inglese sta in piedi, e la cronaca lo racconta', async () => {
    const out = await build({ configFile: false, logLevel: 'silent', plugins: [english()], define: { __MARKS__: '{}' }, build: { write: false, minify: false, lib: { entry: 'test/lingua.entry.ts', formats: ['es'] } } }) as unknown as { output: { code: string }[] }[]
    const m = await import(/* @vite-ignore */ 'data:text/javascript;base64,' + Buffer.from(out[0].output[0].code).toString('base64'))
    const g = new m.Game(undefined, 'normale', 'conquista', { rules: { war: true, world: true, tactics: true } })
    for (let i = 0; i < 1200; i++) g.tick(.05)
    expect(m.BUILDINGS.rocca.name).toBe('Keep')
    expect(g.command(0, { k: 'build', kind: 'cava', x: 5, y: 5 })).toMatch(/^[A-Z][a-z ]+(: rock)?$/)
    const tale = m.tell({ title: '', won: true, time: 900, foes: ['Vizier of the Sands'], marks: [{ t: 1, text: 'You are surrounded' }, { t: 500, text: 'Baron Mire falls in the field' }], heroes: [{ id: 3, kind: 'arciere', kills: 2, alive: true }], lost: 2, recruited: 3, razed: 0, pop: 9 }).join('\n')
    expect(tale).toContain('went to war against the Vizier of the Sands')
    expect(tale).toContain('the enemy closed the circle')
    expect(tale).toContain('Baron Mire fell in the field')
    expect(tale).not.toMatch(/ (il|la|di|che|due|nemici) /)
  }, 60000)
})
