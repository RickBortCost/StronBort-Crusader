import { describe, expect, it } from 'vitest'
import { GROWTH } from '../src/advice'
import { perform } from '../src/bylaws'
import { BIG, CHASE, MAP, setMap, GRADES, LOCKS, type BKind } from '../src/data'
import { hungry, type Beast } from '../src/fauna'
import { Game } from '../src/game'
import { rise } from '../src/draw'
import { at, LIFT, masked } from '../src/tre/eye'
import { massif, shape } from '../src/land'
import { encode, wildTerrain } from '../src/maps'
import { layoutFor } from '../src/state'
import { B, reader, stick } from '../src/gamepad'
import { idx } from '../src/path'
import { lode } from '../src/rese'

const field = () => { const g = new Game(undefined, 'facile', 'solo', { rules: { world: true, tactics: true } }); g.terrain.fill('erba'); return g }
const put = (g: Game, k: BKind, x: number, y: number) => { (g as unknown as { add(k: BKind, x: number, y: number, p: number): void }).add(k, x, y, 0); return g.s.buildings.at(-1)! }
const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }

describe('filoni e valichi', () => {
  it('sotto un monte spesso si cava fino al doppio, accanto a un sasso il solito', () => {
    const g = field(), t = g.terrain
    for (let y = 60; y < 84; y++) for (let x = 60; x < 84; x++) t[idx(x, y)] = 'roccia'
    for (let y = 20; y < 23; y++) for (let x = 20; x < 23; x++) t[idx(x, y)] = 'roccia'
    expect(lode(t, 84, 70)).toBeGreaterThan(1.4)
    expect(lode(t, 84, 70)).toBeLessThanOrEqual(2)
    expect(lode(t, 23, 21)).toBe(1)
    expect(lode(t, 110, 110)).toBe(1)
  })
})

describe('gradi del castello', () => {
  it('ogni grado si raggiunge con quel che ha già sbloccato', () => {
    GROWTH.forEach((s, n) => { expect(s.name).toBe(GRADES[n]); for (const [k] of s.steps) if (k !== 'soldati') expect(LOCKS[k as BKind] ?? 0, `${s.name}: ${k}`).toBeLessThanOrEqual(n) })
    // e nemmeno quel che serve ai materiali: chi produce ciò che un edificio chiede arriva prima di lui
    for (const [k, at] of Object.entries(LOCKS)) expect(at, k).toBeLessThan(GRADES.length)
  })
  it('chiude solo con la regola accesa, e non si torna indietro', () => {
    const g = field()
    Object.assign(g.s.players[0].res, { legno: 999, pietra: 999, oro: 999, ferro: 999, pane: 999 })
    expect(g.locked('officina')).toBe(false)
    g.s.rules!.ages = true
    expect(g.locked('officina')).toBe(true)
    const keep = g.s.buildings.find(b => b.kind === 'rocca')!
    expect(g.buildError('taverna', keep.x + 8, keep.y + 8)).toContain('Villaggio')
    for (const [k, dx] of [['boscaiolo', 6], ['orto', 10], ['orto', 15], ['casa', 20]] as [BKind, number][]) put(g, k, keep.x + dx, keep.y + 8)
    run(g, 3)
    expect(g.s.players[0].grade).toBe(1)
    expect(g.locked('taverna')).toBe(false)
    const home = g.s.buildings.find(b => b.kind === 'casa')!
    g.s.buildings = g.s.buildings.filter(b => b !== home)
    run(g, 2)
    expect(g.s.players[0].grade).toBe(1)
  })
})

describe('lupi e battuta', () => {
  it('d’inverno scendono sulla gente; un soldato li ricaccia; nelle missioni non succede', () => {
    const g = field(), keep = g.s.buildings.find(b => b.kind === 'rocca')!, x = keep.x + 24, y = keep.y
    g.s.players[0].pop = 12
    for (const dx of [-10, 10]) put(g, 'casa', keep.x + dx, keep.y + 6)
    run(g, 4)
    expect(g.s.folk!.length).toBeGreaterThan(0)
    g.s.units = g.s.units.filter(u => u.owner !== 0)
    expect(hungry(g)).toBe(false)
    g.s.sky = 'inverno'
    expect(hungry(g)).toBe(true)
    g.s.herd = [{ id: 1, kind: 'lupo', x, y, den: [x, y], rest: 0 } as Beast]
    const wolf = () => g.s.herd!.find(b => b.kind === 'lupo')!
    for (let i = 0; i < 400 && wolf().raid === undefined; i++) g.tick(.05)
    expect(wolf().raid).toBeDefined()
    g.spawn('lanciere', Math.floor(wolf().x) + 2, Math.floor(wolf().y), 0)
    run(g, 1.5)
    expect(wolf().raid).toBeUndefined()
    g.s.mission = 5
    expect(hungry(g)).toBe(false)
  })
  it('la battuta costa pane, alza l’animo e poi si aspetta', () => {
    const g = field(), keep = g.s.buildings.find(b => b.kind === 'rocca')!
    const hut = put(g, 'cacciatore', keep.x + 8, keep.y + 8)
    run(g, 2)
    const lord = g.s.units.find(u => u.owner === 0 && u.kind === 'signore') ?? g.spawn('signore', keep.x + 5, keep.y + 5, 0)
    g.s.players[0].res.pane = 100
    expect(lord).toBeTruthy()
    expect(perform(g, 0, 'battuta', hut)).toBeNull()
    expect(g.s.players[0].res.pane).toBe(100 - CHASE.cost)
    expect(g.s.players[0].moods!.some(m => m.v === CHASE.mood)).toBe(true)
    expect(perform(g, 0, 'battuta', hut)).toContain('ancora')
  })
})

describe('controller', () => {
  it('a riposo la levetta non trema, e un tasto conta una volta sola', () => {
    expect(stick(.1, -.05)).toEqual([0, 0])
    expect(stick(1, 0)[0]).toBeCloseTo(1)
    const read = reader(), pad = (on: boolean) => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: on && i === B.a, value: 0 })) })
    expect(read(pad(true)).down).toEqual([B.a])
    expect(read(pad(true)).down).toEqual([])
    expect(read(pad(false)).up).toEqual([B.a])
  })
})

describe('dietro ai monti', () => {
  it('si salta solo il terreno che davvero non si vede', () => {
    setMap(BIG)
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], size: BIG, map: encode(wildTerrain('monti', layoutFor('conquista', 2), false, 5)), rules: { world: true } })
    shape(g, true)
    const high = (x: number, z: number) => rise(x, z) / LIFT, sees = (x: number, y: number, z: number) => {
      for (let k = 1; k < 400; k++) { const f = k / 400; if (high(at.x + (x - at.x) * f, at.z + (z - at.z) * f) > at.y + (y - at.y) * f + .02) return false }
      return true
    }
    let hidden = 0, wrong = 0, points = 0
    for (const { x, y } of massif(g.terrain).peaks.slice(0, 6)) {
      Object.assign(at, { x, z: y + 16, y: high(x, y + 16) + 5 })
      for (let j = 0; j < MAP; j += 16) for (let i = 0; i < MAP; i += 16) {
        let top = 0
        for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) top = Math.max(top, high(i + u, j + v))
        if (!masked(i, j, 16, top)) continue
        hidden++
        for (let v = 0; v <= 16; v += 2) for (let u = 0; u <= 16; u += 2) { points++; if (sees(i + u, high(i + u, j + v), j + v)) wrong++ }
      }
    }
    shape(null as never, false)
    expect(hidden).toBeGreaterThan(5)
    expect(wrong / points).toBeLessThan(.01)
  })
})
