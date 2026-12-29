import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BIG, HUGE, HUNT, MAP, setMap, SMALL } from '../src/data'
import { decode, encode, PRESETS, sideOf, wildTerrain } from '../src/maps'
import { quarry } from '../src/fauna'
import { idx, inside, stony } from '../src/path'
import { chooseSites } from '../src/world'
import { edges, layoutFor } from '../src/state'

const wild = (id = 'pianura', seed = 5, desert = false) => {
  setMap(BIG)
  return new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], size: BIG, desert, map: encode(wildTerrain(id, layoutFor('conquista', 2), desert, seed)), rules: { war: true, world: true, tactics: true } })
}
/** Una capanna vicino al primo branco a portata della rocca. */
function hut(g: Game) {
  g.s.players[0].res.legno = 900; g.s.players[0].pop = 30
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
  for (let r = 14; r < 40; r++) for (let a = 0; a < 90; a++) {
    const x = Math.round(keep.x + Math.cos(a) * r), y = Math.round(keep.y + Math.sin(a) * r)
    if (inside(x, y) && quarry(g, x, y) >= 4 && !g.buildError('cacciatore', x, y, 0) && g.build('cacciatore', x, y, 0)) return g.s.buildings.at(-1)!
  }
  throw new Error('nessun posto per la capanna')
}
const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }

describe('mappe vive', () => {
  it('ogni mappa, a ogni misura: i regni si raggiungono, attorno alle rocche c’è posto, nessuna conca chiusa', () => {
    for (const [side, realms] of [[SMALL, 2], [BIG, 2], [BIG, 4], [HUGE, 6]]) for (const { id } of PRESETS) for (const seed of [1, 77]) {
      setMap(side)
      const mode = 'conquista', where = layoutFor(mode, realms), t = wildTerrain(id, where, false, seed), keeps = typeof where === 'string' ? layoutKeeps(realms) : where
      expect(sideOf(encode(t))).toBe(side); expect(decode(encode(t))).toEqual(t)
      const walk = (i: number) => !stony(t[i]) && t[i] !== 'acqua', seen = new Uint8Array(MAP * MAP), queue = [idx(keeps[0][0] + 1, keeps[0][1] + 1)]
      seen[queue[0]] = 1
      for (const i of queue) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i % MAP + a, y = ((i / MAP) | 0) + b, k = idx(x, y); if (inside(x, y) && !seen[k] && walk(k)) { seen[k] = 1; queue.push(k) } }
      const tag = `${id} ${side} ${realms} ${seed}`
      for (const [x, y] of keeps) {
        // sul mare e in riva ai fiumi si passa comunque dai guadi
        expect(seen[idx(x + 1, y + 1)], tag).toBe(1)
        for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) expect(stony(t[idx(x + 1 + i, y + 1 + j)]), tag).toBe(false)
        for (const [ex, ey] of edges({ x, y })) expect(stony(t[idx(ex, ey)]), tag).toBe(false)
      }
      // chi arriva da fuori non resta chiuso fra i monti
      const pockets = t.filter((_, i) => walk(i) && !seen[i]).length
      if (id !== 'coste') expect(pockets, tag).toBeLessThan(MAP)
      expect(chooseSites(t, keeps).length, tag).toBeGreaterThan(1)
    }
  }, 120000)
  it('un seme diverso dà un’altra mappa, lo stesso seme la stessa', () => {
    setMap(BIG)
    const a = encode(wildTerrain('monti', 'conquista', false, 3))
    expect(encode(wildTerrain('monti', 'conquista', false, 3))).toBe(a)
    expect(encode(wildTerrain('monti', 'conquista', false, 4))).not.toBe(a)
  })
  it('le montagne hanno monti e il canyon ha pareti', () => {
    setMap(BIG)
    const share = (id: string, k: string) => { const t = wildTerrain(id, 'conquista', false, 9); return t.filter(v => v === k).length / t.length }
    expect(share('monti', 'roccia')).toBeGreaterThan(.2)
    expect(share('canyon', 'rupe')).toBeGreaterThan(.08)
    expect(share('selva', 'bosco')).toBeGreaterThan(.35)
  })
})
const layoutKeeps = (n: number) => { const w = layoutFor('conquista', n); return typeof w === 'string' ? [[MAP > SMALL ? 78 : 32, MAP > SMALL ? 126 : 62], [MAP > SMALL ? 175 : 93, MAP > SMALL ? 126 : 62]] as [number, number][] : w }

describe('animali e caccia', () => {
  it('i branchi vivono fra gli alberi, non finiscono nell’acqua né sui monti, e tornano uguali da un salvataggio', () => {
    const g = wild()
    run(g, 60)
    const herd = g.s.herd!
    expect(new Set(herd.map(b => b.kind)).size).toBeGreaterThan(2)
    for (const b of herd) { const k = g.terrain[idx(Math.round(b.x), Math.round(b.y))]; expect(stony(k) || k === 'acqua').toBe(false) }
    const h = new Game(JSON.parse(JSON.stringify(g.s)))
    run(g, 5); run(h, 5)
    expect(h.s.herd).toEqual(g.s.herd)
  })
  it('scappano dagli uomini', () => {
    const g = wild(); run(g, 1)
    const b = g.s.herd!.find(b => b.kind === 'cervo')!, x = Math.round(b.x), y = Math.round(b.y)
    const u = g.spawn('lanciere', x + 1, y, 0)
    run(g, 2)
    expect(Math.hypot(b.x - u.x, b.y - u.y)).toBeGreaterThan(4)
  })
  it('due cacciatori portano a casa carne e pelli, e il bosco si ripopola', () => {
    const g = wild(), b = hut(g), me = g.s.players[0], gold = me.res.oro
    me.tax = 0
    run(g, 400)
    expect(g.s.folk!.filter(p => p.hunter && p.owner === 0)).toHaveLength(HUNT.men)
    expect(b.took).toBeGreaterThan(80)
    expect(me.res.oro).toBeGreaterThan(gold)
    // rende meno di un orto al secondo per addetto: è un aiuto, non una miniera
    expect(b.took! / 400).toBeLessThan(1.1)
    expect(g.s.herd!.filter(h => h.back === undefined).length).toBeGreaterThan(8)
  }, 20000)
  it('col nemico addosso il cacciatore lascia la preda e scappa', () => {
    const g = wild(); hut(g)
    const laden = () => g.s.folk?.find(p => p.hunter && p.game)
    for (let i = 0; i < 200 && !laden(); i++) run(g, 1)
    const p = laden()!, u = g.spawn('predone', Math.round(p.x) + 3, Math.round(p.y))
    u.goal = null
    run(g, .5)
    expect(p.game).toBeUndefined()
    expect(['fuga', 'riparo']).toContain(p.mode)
  })
  it('senza bosco niente capanna', () => { expect(wild().buildError('cacciatore', 100, 126, 0)).toMatch(/bosco/) })
})
