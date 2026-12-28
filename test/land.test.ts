import { afterEach, describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { MAP } from '../src/data'
import { HILL } from '../src/climate'
import { rise, setLand, summit, toLand, toWorld } from '../src/draw'
import { FLATTER, form, massif, shape } from '../src/land'

afterEach(() => setLand(null))
const game = () => new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: { war: true, world: true, tactics: true } })

describe('colline in rilievo', () => {
  it('il tocco ritrova la casella che si vede, ovunque', () => {
    shape(game(), true, FLATTER)
    // chi sta dietro a un masso non si vede: lì il tocco trova il masso
    const hidden = (x: number, y: number) => { const [wx, wy] = toWorld(x, y), h = rise(x, y); for (let s = h + 1; s <= summit(); s++) { const v = (wy + s) / 32; if (rise(wx / 64 + v, v - wx / 64) >= s) return true } return false }
    let worst = 0, high = 0
    for (let y = 1; y < MAP - 2; y += .7) for (let x = 1; x < MAP - 2; x += .7) {
      if (hidden(x, y)) continue
      const [a, b] = toLand(...toWorld(x, y))
      worst = Math.max(worst, Math.hypot(a - x, b - y)); high = Math.max(high, rise(x, y))
    }
    expect(high).toBeGreaterThan(50)
    expect(worst).toBeLessThan(.1)
  })
  it('in piano e con le regole di prima non cambia niente', () => {
    const g = game()
    g.s.rules = { war: true, world: true }
    shape(g, true)
    expect(rise(51, 49)).toBe(0)
    expect(toLand(...toWorld(33.5, 71))).toEqual([33.5, 71])
  })
  it('un edificio in collina ha il suo spiazzo, e l’acqua resta in piano', () => {
    const g = game()
    const before = shape(g, true), i = [...Array(MAP * MAP).keys()].find(i => g.relief![i] === HILL && g.relief![i + MAP * 2 + 2] === HILL)!, x = i % MAP, y = Math.floor(i / MAP)
    g.s.buildings.push({ id: g.s.nextId++, kind: 'torre', x, y, hp: 300, active: true, owner: 0 } as any)
    expect(shape(g, true)).toBeGreaterThan(before)
    expect(form()).toBe(shape(g, true))
    expect(rise(x, y)).toBeGreaterThan(5)
    expect(rise(x + 1, y + 1)).toBeCloseTo(rise(x, y))
    g.terrain.forEach((t, k) => { if (t === 'acqua') expect(rise(k % MAP, Math.floor(k / MAP))).toBe(0) })
  })
  it('i monti salgono dalla roccia, le rupi di colpo, e chi cammina resta in piano', () => {
    const g = game(), t = g.terrain
    for (let y = 40; y < 64; y++) for (let x = 52; x < 76; x++) t[y * MAP + x] = x < 64 ? 'roccia' : 'rupe'
    const m = massif(t), at = (x: number, y: number) => m.high[y * MAP + x]
    expect(at(57, 52)).toBeGreaterThan(at(53, 52)); expect(at(73, 52)).toBeGreaterThan(80)
    t.forEach((k, i) => { if (k !== 'roccia' && k !== 'rupe') expect(m.high[i]).toBe(0) })
    expect(m.top).toBeGreaterThan(90)
  })
})
