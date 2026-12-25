import { afterAll, describe, expect, it } from 'vitest'
import { BIG, MAP, setMap, SMALL } from '../src/data'
import { height } from '../src/climate'
import { Game, KEEPS, layout } from '../src/game'
import { setLand, toLand, toWorld } from '../src/draw'
import { decode, encode, isMap, PRESETS, presetTerrain, sideOf } from '../src/maps'
import { idx } from '../src/path'
import { makeTerrain } from '../src/state'

const big = (mode: 'solo' | 'conquista' | 'coop' = 'conquista', o = {}) => new Game(undefined, 'normale', mode, { lord: 'ferro', size: BIG, ...o })
const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }

describe('mappa grande', () => {
  afterAll(() => setMap())
  it('le partite grandi e quelle piccole convivono, e una salvata ritrova la sua', () => {
    const g = big()
    expect([MAP, g.terrain.length, g.s.size]).toEqual([BIG, BIG * BIG, BIG])
    const old = new Game()
    expect([MAP, old.terrain.length, old.s.size]).toEqual([SMALL, SMALL * SMALL, undefined])
    const back = new Game(structuredClone(g.s))
    expect(MAP).toBe(BIG)
    expect(back.terrain).toEqual(g.terrain)
    expect(KEEPS.conquista[1][0] - KEEPS.conquista[0][0]).toBeGreaterThan(90)
  })
  it('attorno a ogni rocca c’è spazio, e le colline sono speculari', () => {
    setMap(BIG)
    for (let n = 1; n <= 6; n++) {
      const t = makeTerrain(layout('conquista', n))
      for (const [kx, ky] of layout('conquista', n)) {
        let busy = 0
        for (let y = ky - 9; y < ky + 11; y++) for (let x = kx - 9; x < kx + 11; x++) if (t[idx(x, y)] !== 'erba') busy++
        expect([busy, height(kx + 1, ky + 1)], `${n} regni, ${kx},${ky}`).toEqual([0, 0])
      }
    }
    for (let x = 0; x < MAP; x += 3) for (let y = 0; y < MAP; y += 3) expect(height(x, y)).toBeCloseTo(height(255 - x, 254 - y))
  })
  it('si scrive in poco spazio e si rilegge; quelle vecchie valgono ancora', () => {
    setMap(BIG)
    for (const p of PRESETS) {
      const t = presetTerrain(p.id, 'conquista', false), s = encode(t)
      expect(s.length).toBeLessThan(20000)
      expect(sideOf(s)).toBe(BIG)
      expect(decode(s)).toEqual(t)
      // si passa da una rocca all'altra
      const g = big('conquista', { map: s }), u = g.spawn('esploratore', 88, 126)
      g.order([u.id], 165, 126); run(g, 70)
      expect(Math.abs(u.x - 165), p.id).toBeLessThan(5)
    }
    setMap()
    expect(sideOf(encode(presetTerrain('lago', 'conquista', false)))).toBe(SMALL)
    for (const bad of ['', '...', '99999.', '65535.', 7, 'x'.repeat(16384)]) expect(isMap(bad)).toBe(false)
  })
  it('cambiando misura le quote vecchie non portano la vista fuori dal mondo', () => {
    setMap(SMALL); setLand(new Float32Array(SMALL * SMALL)); setMap(BIG)
    expect(toWorld(200, 200).every(Number.isFinite)).toBe(true)
    expect(toLand(0, 200 * 32).every(Number.isFinite)).toBe(true)
  })
  it('luoghi contesi al centro e uno vicino a ogni regno', () => {
    const g = big('conquista', { rules: { world: true } }), s = g.s.sites!
    expect(s.length).toBeGreaterThanOrEqual(5)
    for (const [kx, ky] of KEEPS.conquista) expect(s.some(w => Math.hypot(w.x - kx, w.y - ky) < 48)).toBe(true)
  })
  it('un avversario costruisce, attacca da lontano e la simulazione resta svelta', () => {
    const g = big('conquista', { rules: { war: true, world: true, tactics: true } })
    g.s.bots![0].attack = 60
    const t = performance.now()
    let near = Infinity
    for (let i = 0; i < 560 && near > 30; i++) { run(g, 1); for (const u of g.s.units) if (u.owner === 1) near = Math.min(near, Math.hypot(u.x - 79, u.y - 127)) }
    expect(near).toBeLessThanOrEqual(30)
    expect((performance.now() - t) / g.s.time / 20).toBeLessThan(12)
  }, 60000)
})
