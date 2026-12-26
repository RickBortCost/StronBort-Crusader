import { beforeEach, expect, test } from 'vitest'
import { crewOf, REPLIES, reply } from '../src/banter'
import { BOASTS } from '../src/boasts'
import { LORDS, UNITS, UKind } from '../src/data'
import { Game } from '../src/game'
import { meaning, orders, clearOrders, sign, standing } from '../src/orders'

beforeEach(clearOrders)
test('ogni soldato sa rispondere a ogni ordine, e non due volte di fila allo stesso modo', () => {
  for (const k of Object.keys(UNITS) as UKind[]) for (const call of Object.keys(REPLIES.fante) as (keyof typeof REPLIES.fante)[]) expect(reply(k, call).length).toBeGreaterThan(3)
  expect(reply('arciere', 'scelto')).not.toBe(reply('arciere', 'scelto'))
  expect([crewOf('lanciere'), crewOf('catapulta'), crewOf('cavaliere'), crewOf('scalatore')]).toEqual(['fante', 'macchinista', 'cavaliere', 'ombra'])
})
test('la bandiera resta finché qualcuno è in cammino; un ordine nuovo la sposta', () => {
  const g = { s: { units: [{ id: 1, goal: 50 }, { id: 2, goal: null }] } } as never
  sign(5, 5, 'marcia', [1, 2], 0)
  expect(standing(g, 30).length).toBe(1)
  sign(9, 9, 'attacco', [1], 31)
  expect(orders.signs.map(s => [s.x, s.call])).toEqual([[9, 'attacco']])
  sign(3, 3, 'marcia', [2], 32)
  expect(standing(g, 32.5).length).toBe(2)
  expect(standing(g, 34).map(s => s.x)).toEqual([9])
  sign(1, 1, 'no', [1], 40)
  expect(standing(g, 42).length).toBe(0)
})
test('toccare vuol dire cose diverse secondo dove', () => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango' }), foe = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!, own = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
  expect(meaning(g, 0, foe.x, foe.y, null)).toBe('attacco')
  expect(meaning(g, 0, own.x, own.y, null)).toBe('no')
  expect(meaning(g, 0, -1, 4, null)).toBe('no')
  let free = 0
  for (let i = 0; i < 40 && !free; i++) { const x = own.x + 6 + i % 6, y = own.y + 5 + Math.floor(i / 6); if (meaning(g, 0, x, y, null) === 'marcia') { free = 1; expect(meaning(g, 0, x, y, 'attacca')).toBe('attacco'); expect(meaning(g, 0, x, y, 'pattuglia')).toBe('ronda') } }
  expect(free).toBe(1)
})
test('i signori: battute varie, tutte diverse, e chiacchiere ogni tanto', () => {
  const all = Object.values(BOASTS).flatMap(l => Object.values(l).flat())
  expect(new Set(all).size).toBe(all.length); expect(all.length).toBeGreaterThan(150)
  expect(Object.keys(BOASTS).sort()).toEqual(Object.keys(LORDS).sort())
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango' }), bot = g.s.bots![0], heard: string[] = []
  for (let i = 0; i < 6; i++) { g.say(bot, 'idle'); heard.push(g.s.say!.text) }
  for (let i = 1; i < 6; i++) expect(heard[i]).not.toBe(heard[i - 1])
  let n = g.s.say!.n; const talk: string[] = []
  for (let t = 0; t < 420; t += .05) { g.tick(.05); if (g.s.say!.n !== n) { n = g.s.say!.n; talk.push(g.s.say!.text) } }
  const idle = talk.filter(t => BOASTS[bot.lord].idle.some(i => t.includes(i)))
  expect(idle.length).toBeGreaterThanOrEqual(1); expect(idle.length).toBeLessThan(5)
})
