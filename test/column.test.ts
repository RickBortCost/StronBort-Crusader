import { expect, it } from 'vitest'
import { Game } from '../src/game'

function field() {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', training: true }), k = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
  g.terrain.fill('erba' as never)
  g.s.units = []; g.s.bots = []
  g.s.players[0].res.pane = 9999
  const men = (['catapulta', 'spadaccino', 'arciere', 'cavaliere'] as const).map((kind, i) => g.spawn(kind, k.x + 10, k.y - 4 + i * 2, 0))
  return { g, k, men }
}
const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const spread = (men: { x: number }[]) => Math.max(...men.map(u => u.x)) - Math.min(...men.map(u => u.x))

it('un gruppo misto va al passo del più lento, all’attacco o in marcia; da soli ognuno va col suo', () => {
  const a = field(), b = field(), c = field(), ids = (m: { id: number }[]) => m.map(u => u.id)
  a.g.command(0, { k: 'order', ids: ids(a.men), x: a.k.x + 40, y: a.k.y, stance: 'attacca' })
  b.g.command(0, { k: 'order', ids: ids(b.men), x: b.k.x + 40, y: b.k.y })
  for (const u of c.men) c.g.command(0, { k: 'order', ids: [u.id], x: c.k.x + 40, y: c.k.y })
  run(a.g, 12); run(b.g, 12); run(c.g, 12)
  expect(spread(a.men)).toBeLessThan(5)
  expect(spread(b.men)).toBeLessThan(5)
  expect(spread(c.men)).toBeGreaterThan(12)
  // senza macchine conta il più lento dei soldati
  const d = field(), foot = d.men.slice(1)
  d.g.command(0, { k: 'order', ids: ids(foot), x: d.k.x + 40, y: d.k.y })
  expect(foot.map(u => u.march)).toEqual([undefined, 1.4, 1.4])
  // in marcia un nemico in vista non divide il gruppo
  const foe = d.g.spawn('lanciere', d.k.x + 20, d.k.y + 8, 1); foe.hp = 1e6
  run(d.g, 5); expect(foot[2].march).toBe(1.4)
})
it('visto il nemico, o con un nuovo ordine, la colonna si scioglie', () => {
  const { g, k, men } = field(), foe = g.spawn('lanciere', k.x + 26, k.y, 1)
  foe.hp = 1e6
  g.command(0, { k: 'order', ids: men.map(u => u.id), x: k.x + 40, y: k.y, stance: 'attacca' })
  expect(men[3].march).toBeGreaterThan(0)
  expect(men[0].march).toBeUndefined()
  run(g, 20)
  expect(men[3].march).toBeUndefined()
  const again = field()
  again.g.command(0, { k: 'order', ids: again.men.map(u => u.id), x: again.k.x + 40, y: again.k.y, stance: 'attacca' })
  again.g.command(0, { k: 'order', ids: [again.men[3].id], x: again.k.x + 30, y: again.k.y })
  expect(again.men[3].march).toBeUndefined()
  expect(again.men[1].march).toBeGreaterThan(0)
})
