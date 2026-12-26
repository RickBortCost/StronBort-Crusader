import { expect, it } from 'vitest'
import { Game } from '../src/game'
import { MAP } from '../src/data'

function fort(stairs: boolean) {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', training: true }), build = g as unknown as { add(k: string, x: number, y: number, p: number): void; reindex(): void }
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
  g.s.units = g.s.units.filter(u => u.owner !== 0)
  g.s.buildings = g.s.buildings.filter(b => b.owner !== 0 || b === keep)
  build.reindex()
  // un quadrato di mura attorno alla rocca, con la porta verso destra
  for (let i = -7; i <= 8; i++) for (const [x, y] of [[i, -7], [i, 8], [-7, i], [8, i]]) if (!g.occ.has((keep.y + y) * MAP + keep.x + x)) build.add(x === 8 && y === 1 ? 'porta' : 'muro', keep.x + x, keep.y + y, 0)
  build.reindex()
  if (stairs) { build.add('scala', keep.x + 7, keep.y - 3, 0); build.reindex() }
  const archers = Array.from({ length: 6 }, (_, i) => g.spawn('arciere', keep.x - 4 + i, keep.y + 5, 0)), foot = Array.from({ length: 4 }, (_, i) => g.spawn('lanciere', keep.x - 4 + i, keep.y - 4, 0))
  const away = g.spawn('lanciere', keep.x + 60, keep.y, 0)
  for (let i = 0; i < 5; i++) g.spawn('lanciere', keep.x + 20, keep.y + i, 1)
  return { g, keep, archers, foot, away }
}
const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }

it('i tiratori salgono dal lato del nemico, la fanteria sta dietro alla porta', () => {
  const { g, keep, archers, foot, away } = fort(true), was = away.goal
  expect(g.command(0, { k: 'posts' })).toBeNull()
  const goals = archers.map(u => u.goal!)
  expect(new Set(goals).size).toBe(6)
  for (const i of goals) { expect(g.wallAt(i, 0)).toBeTruthy(); expect(i % MAP).toBe(keep.x + 8) }
  for (const u of foot) expect((u.goal ?? u.tile) % MAP).toBeLessThan(keep.x + 8)
  expect(away.goal).toBe(was)
  g.s.units = g.s.units.filter(u => u.owner !== 1)
  run(g, 40)
  for (const u of archers) expect(g.wallAt(u.tile, 0)).toBeTruthy()
})
it('chi è già al suo posto non si muove', () => {
  const { g, archers } = fort(true)
  g.command(0, { k: 'posts' })
  for (const u of g.s.units) if (u.owner === 1) u.hp = 1e9
  const foes = g.s.units.filter(u => u.owner === 1)
  g.s.units = g.s.units.filter(u => u.owner !== 1)
  run(g, 40)
  g.s.units.push(...foes)
  g.command(0, { k: 'posts' })
  expect(archers.filter(u => u.goal === null).length).toBeGreaterThanOrEqual(5)
})
it('senza scala lo dice, e tutti stanno dietro alla porta', () => {
  const { g, keep, archers } = fort(false)
  expect(g.command(0, { k: 'posts' })).toMatch(/scala/)
  for (const u of archers) expect((u.goal ?? u.tile) % MAP).toBeLessThan(keep.x + 8)
})
it('sotto attacco il primo non si ferma in cima alla scala: salgono tutti', () => {
  const { g, archers } = fort(true)
  // nemici a tiro dalle mura, e che non cadono
  for (const u of g.s.units) if (u.owner === 1) { u.hp = 1e6; u.x -= 9; u.tile -= 9; u.post = u.tile }
  g.command(0, { k: 'posts' })
  for (const u of archers) u.hp = 1e6
  run(g, 30)
  expect(archers.filter(u => g.wallAt(u.tile, 0)).length).toBe(6)
})
it('anche un signore attaccato manda i tiratori sulle sue mura, e la mischia incontro', () => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro' }), build = g as unknown as { add(k: string, x: number, y: number, p: number): void; reindex(): void }
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
  g.s.buildings = g.s.buildings.filter(b => b.owner !== 1 || b === keep)
  g.s.units = g.s.units.filter(u => u.owner !== 1)
  for (let i = -6; i <= 7; i++) build.add('muro', keep.x - 7, keep.y + i, 1)
  build.reindex(); build.add('scala', keep.x - 6, keep.y - 3, 1); build.reindex()
  const shots = Array.from({ length: 5 }, (_, i) => g.spawn('arciere', keep.x - 3, keep.y - 3 + i * 2 + (i > 1 ? 3 : 0), 1)), foot = g.spawn('picchiere', keep.x - 4, keep.y + 6, 1)
  const foe = g.spawn('lanciere', keep.x - 14, keep.y, 0)
  foe.hp = 1e6
  for (let i = 0; i < 25 * 20; i++) { g.tick(.05); for (const u of shots) u.hp = 40; foot.hp = 100 }
  expect(shots.filter(u => g.wallAt(u.tile, 1)).length).toBe(5)
  expect(Math.hypot(foot.x - foe.x, foot.y - foe.y)).toBeLessThan(5)
})
