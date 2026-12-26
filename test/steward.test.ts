import { expect, it } from 'vitest'
import { Game } from '../src/game'
import { STEWARD } from '../src/steward'
import { MAP } from '../src/data'

const play = (on: boolean, minutes: number, seed = 7) => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', seed, training: true })
  if (on) expect(g.command(0, { k: 'steward', on: true })).toBeNull()
  for (let i = 0; i < minutes * 60 * 20; i++) g.tick(.05)
  return g
}
const n = (g: Game, kind: string) => g.owned(0).filter(b => b.kind === kind).length

it('da solo fa crescere il villaggio, senza toccare difese e soldati', () => {
  const g = play(true, 8), idle = play(false, 8), p = g.s.players[0]
  expect(n(g, 'casa')).toBeGreaterThanOrEqual(3)
  expect(n(g, 'casa')).toBeLessThanOrEqual(STEWARD.homes + STEWARD.more * 5)
  expect(n(g, 'boscaiolo')).toBeGreaterThanOrEqual(1)
  expect(p.res.pane).toBeGreaterThan(0)
  expect(p.pop).toBeGreaterThan(idle.s.players[0].pop)
  for (const k of ['muro', 'porta', 'torre', 'caserma']) expect(n(g, k)).toBe(n(idle, k))
  expect(p.tax).toBe(idle.s.players[0].tax)
}, 60000)
it('chi annulla o lo congeda viene ascoltato', () => {
  const g = play(true, 0), first = g.owned(0).length
  g.tick(.05)
  expect(g.owned(0).length).toBe(first + 1)
  expect(g.s.players[0].note!.text).toMatch(/^Il siniscalco: /)
  expect(g.command(0, { k: 'undo' })).toBeNull()
  for (let i = 0; i < 30 * 20; i++) g.tick(.05)
  expect(g.owned(0).length).toBe(first)
  g.command(0, { k: 'steward', on: false })
  for (let i = 0; i < 90 * 20; i++) g.tick(.05)
  expect(g.owned(0).length).toBe(first)
})
it('lascia un passaggio attorno a quel che posa, e si ferma se arriva il nemico', () => {
  const g = play(true, 4), own = g.owned(0)
  const cells = new Map<number, [number, number][]>()
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const b = g.occ.get(y * MAP + x); if (b) cells.set(b.id, [...(cells.get(b.id) ?? []), [x, y]]) }
  for (const b of own.filter(b => b.kind === 'casa')) for (const [x, y] of cells.get(b.id)!)
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = g.occ.get((y + j) * MAP + x + i); expect(o === undefined || o.id === b.id).toBe(true) }
  const keep = own.find(b => b.kind === 'rocca')!, count = own.length
  g.spawn('lanciere', keep.x + 9, keep.y + 1, 1)
  g.s.players[0].steward = g.s.time
  g.tick(.05)
  expect(g.owned(0).length).toBe(count)
})
