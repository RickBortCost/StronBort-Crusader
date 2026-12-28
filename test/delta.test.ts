import { expect, it } from 'vitest'
import { Game } from '../src/game'
import { packer, unpack } from '../src/delta'
import { BIG, setMap } from '../src/data'
import { encode, wildTerrain } from '../src/maps'
import { layoutFor } from '../src/state'

const plain = (v: unknown) => JSON.parse(JSON.stringify(v))
it('chi riceve solo i cambiamenti ha sempre lo stesso stato, e tiene gli oggetti fermi', () => {
  setMap(BIG)
  const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro', 'corvo'], size: BIG, map: encode(wildTerrain('pianura', layoutFor('conquista', 3), false, 3)), rules: { war: true, world: true, tactics: true } })
  g.command(0, { k: 'steward', on: true })
  const p = packer(), first = p.pack(g.s)
  expect(first.top.map).toBeUndefined()
  let s = unpack({ map: g.s.map } as any, structuredClone(first)), sent = 0, whole = 0, kept = 0
  for (let i = 0; i < 20 * 240; i++) {
    g.tick(.05)
    const patch = structuredClone(p.pack(g.s)), next = unpack(s, patch)
    if (i % 400 === 0) { expect(plain(next)).toEqual(plain(g.s)); const old = new Set(s.buildings); kept = next.buildings.filter(b => old.has(b)).length / next.buildings.length }
    if (i % 40 === 0) { sent += JSON.stringify(patch).length; whole += JSON.stringify(g.s).length }
    s = next
  }
  expect(plain(s)).toEqual(plain(g.s))
  expect(kept).toBeGreaterThan(.8)
  expect(sent).toBeLessThan(whole / 3)
  // un invio perso si vede dal numero; ripartendo da zero si riceve tutto
  p.reset()
  expect(plain(unpack({ map: g.s.map } as any, structuredClone(p.pack(g.s))))).toEqual(plain(g.s))
}, 60000)
