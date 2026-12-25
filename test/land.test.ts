import { afterEach, describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { MAP } from '../src/data'
import { HILL } from '../src/climate'
import { rise, setLand, toLand, toWorld } from '../src/draw'
import { form, shape } from '../src/land'

afterEach(() => setLand(null))
const game = () => new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: { war: true, world: true, tactics: true } })

describe('colline in rilievo', () => {
  it('il tocco ritrova la casella che si vede, ovunque', () => {
    shape(game(), true)
    let worst = 0, high = 0
    for (let y = 1; y < MAP - 2; y += .7) for (let x = 1; x < MAP - 2; x += .7) {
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
})
