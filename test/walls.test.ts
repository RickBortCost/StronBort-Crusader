import { describe, expect, it } from 'vitest'
import { THAW, UKind, UNITS, WORKS } from '../src/data'
import { Game } from '../src/game'
import { fullHp } from '../src/state'
import { winter } from '../src/climate'
import { idx } from '../src/path'

/** Un muro con porta e ponte, fossato davanti, su un prato sgombro. */
const X = 50, GATE = 64
const field = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules: { war: true, tactics: true } })
  g.random = () => .5
  g.s.bots![0].think = 1e9
  g.s.units = []
  for (let x = X - 8; x < X + 18; x++) for (let y = 45; y < 84; y++) g.terrain[idx(x, y)] = 'erba'
  const res = g.s.players[0].res
  for (const r of Object.keys(res) as (keyof typeof res)[]) res[r] = 9999
  for (let y = 50; y <= 78; y++) { g.build(y === GATE ? 'porta' : 'muro', X, y); g.build(y === GATE ? 'ponte' : 'fossato', X + 1, y) }
  expect(g.s.buildings.filter(b => b.x === X && b.owner === 0 && WORKS[b.kind])).toHaveLength(29)
  return g
}
const at = (g: Game, x: number, y: number) => g.occ.get(idx(x, y))!

describe('passaggio dalle porte', () => {
  const march = (kinds: UKind[], tx: number, ty: number, seconds: number) => {
    const g = field(), men = kinds.map((k, i) => g.spawn(k, 46 - (i >> 2), GATE - 1 + i % 4, 0, UNITS[k].enemy))
    g.order(men.map(u => u.id), tx, ty)
    for (let t = 0; t < seconds * 20 && men.some(u => u.goal !== null); t++) g.tick(.05)
    for (const u of men) {
      expect(u.goal, `${u.kind} ancora in marcia a ${u.tile % 128},${u.tile >> 7}`).toBeNull()
      expect(['porta', 'ponte'], 'fermo nel passaggio').not.toContain(g.occ.get(u.tile)?.kind)
    }
    return men
  }
  const many = (k: UKind, n: number) => Array<UKind>(n).fill(k)
  it('le macchine escono tutte', () => { for (const u of march(many('mangano', 4), 60, GATE, 90)) expect(u.x).toBeGreaterThan(X) })
  it('otto trabucchi in fila', () => { for (const u of march(many('trabucco', 8), 60, GATE, 400)) expect(u.x).toBeGreaterThan(X) })
  it('se si indica la porta nessuno ci si ferma sotto', () => { march(many('ariete', 8), X, GATE, 120); march(many('spadaccino', 16), X, GATE, 120) })
  it('se si indica il ponte il passaggio resta libero', () => { march(many('spadaccino', 16), X + 1, GATE, 120); march(many('mangano', 4), X + 1, GATE, 120) })
  it('fanti e macchine insieme', () => { march([...many('spadaccino', 10), ...many('mangano', 4)], 56, GATE, 120) })
})

describe('merli e beccatelli', () => {
  it('alzano la resistenza e tengono il danno subito', () => {
    const g = field(), wall = at(g, X, 55), stone = g.s.players[0].res.pietra
    wall.hp -= 100
    expect(g.command(0, { k: 'improve', x: X, y: 55 })).toBeNull()
    expect(wall.up).toBe(1)
    expect(wall.hp).toBe(fullHp(wall) - 100)
    expect(fullHp(wall)).toBe(405)
    expect(g.s.players[0].res.pietra).toBe(stone - 2)
    g.command(0, { k: 'improve', x: X, y: 55 })
    expect(fullHp(wall)).toBe(540)
    expect(g.improveError(X, 55)).toBe('Già al massimo')
    g.command(0, { k: 'repair', x: X, y: 55 })
    expect(wall.hp).toBe(540)
  })
  it('tutto il giro in una volta, fin dove bastano le scorte', () => {
    const g = field(), ring = g.circuit(at(g, X, 55))
    expect(ring).toHaveLength(29)
    g.s.players[0].res.pietra = 20
    g.command(0, { k: 'improve', x: X, y: 55, all: true })
    expect(ring.filter(b => b.up).length).toBe(10)
    g.s.players[0].res.pietra = 999
    g.command(0, { k: 'improve', x: X, y: 55, all: true })
    expect(ring.every(b => b.up === 1)).toBe(true)
  })
  it('non sotto gli occhi del nemico, né sulle mura altrui', () => {
    const g = field()
    g.spawn('spadaccino', X + 3, 55, 1)
    expect(g.improveError(X, 55)).toBe('Nemici troppo vicini')
    expect(g.improveError(X, 55, 1)).not.toBeNull()
    expect(g.improveError(X + 1, 55)).not.toBeNull()
  })
})

describe('ghiaccio', () => {
  it('rotto, il fossato torna a fermare per un minuto', () => {
    const g = field(), moat = at(g, X + 1, 55)
    expect(g.thawError(X + 1, 55)).toBe('Non è gelato')
    let t = 10
    while (!winter(t) || !winter(t + THAW.time + 5)) t += 5
    g.s.time = t; g.tick(.05)
    expect(g.open(moat)).toBe(true)
    const wood = g.s.players[0].res.legno
    expect(g.command(0, { k: 'thaw', x: X + 1, y: 55 })).toBeNull()
    expect(g.s.players[0].res.legno).toBe(wood - 28)
    expect(g.open(moat)).toBe(false)
    expect(g.open(at(g, X + 1, 75))).toBe(false)
    expect(g.thawError(X + 1, 55)).toBe('Già rotto')
    g.s.time += THAW.time; g.tick(.05)
    expect(g.open(moat)).toBe(true)
  })
})
