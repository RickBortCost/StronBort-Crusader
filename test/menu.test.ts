import { describe, expect, it, vi } from 'vitest'
import { Game } from '../src/game'
import { BUILDINGS, LORDS, MISSIONS, QUEUE, UNITS } from '../src/data'
import stops from '../src/menu/tappe.json'
import { existsSync } from 'node:fs'

vi.stubGlobal('document', { documentElement: { style: { setProperty() {} } } })
vi.stubGlobal('__ASSETS__', 'x')
const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }

function barracks() {
  const g = new Game(undefined, 'normale', 'solo'), k = g.s.buildings.find(b => b.kind === 'rocca')!
  g.s.timer = 1e9
  Object.assign(g.s.players[0].res, { legno: 900, pietra: 900, oro: 900, pane: 900, archi: 40, lance: 40 })
  for (let r = 4; r < 12; r++) if (g.build('caserma', k.x - r, k.y, 0)) break
  g.s.players[0].pop = 40
  return g
}
const count = (g: Game, kind: string) => g.s.units.filter(u => u.owner === 0 && u.kind === kind).length

describe('coda di reclutamento', () => {
  it('fa uscire le reclute una alla volta e le fa pagare una alla volta', () => {
    const g = barracks(), me = g.s.players[0], before = me.res.archi
    expect(g.command(0, { k: 'queue', kind: 'arciere', n: 10 })).toBeNull()
    g.tick(.05)
    expect([count(g, 'arciere'), before - me.res.archi]).toEqual([1, 1])
    run(g, QUEUE.each * 4)
    expect(count(g, 'arciere')).toBeGreaterThan(3)
    expect(count(g, 'arciere')).toBeLessThan(7)
    expect(me.queue![0]).toMatchObject({ n: 10, done: count(g, 'arciere') })
    run(g, QUEUE.each * 10)
    expect(count(g, 'arciere')).toBe(10)
    expect(me.queue).toEqual([])
  })
  it('aspetta quando mancano i mezzi, poi riprende', () => {
    const g = barracks(), me = g.s.players[0]
    me.res.archi = 2
    g.command(0, { k: 'queue', kind: 'arciere', n: 4 }); run(g, 10)
    expect(count(g, 'arciere')).toBe(2)
    expect(me.queue![0].wait).toBe('Risorse insufficienti')
    me.res.archi = 9; run(g, 10)
    expect(count(g, 'arciere')).toBe(4)
  })
  it('si annulla, ha un limite e rifiuta comandi storti', () => {
    const g = barracks()
    g.command(0, { k: 'queue', kind: 'arciere', n: 10 })
    expect(g.command(0, { k: 'queue', kind: 'lanciere', n: QUEUE.most })).toMatch(/al massimo/)
    expect(g.command(0, { k: 'queue', kind: 'trabucco', n: 1 })).toBe('Costruisci: Officina')
    for (const bad of [-1, 1.5, NaN, 1e9]) expect(g.command(0, { k: 'queue', kind: 'arciere', n: bad })).toBe('Comando non valido')
    expect(g.command(0, { k: 'queue', kind: 'bruto', n: 1 })).toBe('Comando non valido')
    g.command(0, { k: 'queue', kind: 'arciere', n: 0 }); run(g, 10)
    expect(count(g, 'arciere')).toBe(0)
  })
  it('resta nel salvataggio', () => {
    const g = barracks()
    g.command(0, { k: 'queue', kind: 'arciere', n: 5 }); run(g, 2)
    const h = new Game(JSON.parse(JSON.stringify(g.s)))
    run(h, 12)
    expect(count(h, 'arciere')).toBe(5)
  })
})

describe('menu', () => {
  it('ogni voce dell’enciclopedia ha testo e figura', async () => {
    const { entries, noted } = await import('../src/codex')
    expect(new Set(entries())).toEqual(new Set([...Object.keys(BUILDINGS), ...Object.keys(UNITS).filter(k => k !== 'carovana'), ...Object.keys(LORDS).map(k => 'signore-' + k)]))
    const same: Record<string, string> = { esploratore: 'incursore', minatore: 'geniere', salmeria: 'carovana' }
    for (const k of entries()) {
      expect(noted(k), k).toBe(true)
      expect(existsSync(`public/figure/${same[k] ?? k}.webp`), k).toBe(true)
    }
  })
  it('c’è una tappa per missione, e nessuna copre l’altra', () => {
    expect(stops.length).toBe(MISSIONS.length)
    stops.forEach(([x, y], i) => stops.slice(i + 1).forEach(([a, b], j) => expect(Math.hypot((x - a) * 3.1, (y - b) * 4.65), `${i + 1} e ${i + j + 2}`).toBeGreaterThan(44)))
  })
  it('del ritratto si accetta solo un’immagine', async () => {
    const { safe } = await import('../src/saves')
    expect(safe('data:image/jpeg;base64,/9j/4AAQ')).toBeTruthy()
    for (const bad of [null, 3, 'https://altrove/x.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA" onerror="x']) expect(safe(bad)).toBeNull()
  })
})
