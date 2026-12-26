import { expect, it } from 'vitest'
import { lessons, Moment, Tally } from '../src/lessons'

const good: Moment = { t: 0, men: 20, foes: 15, gold: 100, bread: 200, morale: 70, full: false, walls: 20, shots: 8, engines: 2 }
const log = (change: Partial<Moment> = {}) => Array.from({ length: 200 }, (_, i) => ({ ...good, ...change, t: i * 4 }))
const sum: Tally = { won: false, conquest: true, lost: 10, killed: 10, falls: 0 }

it('chi ha giocato bene non riceve prediche, e una partita breve non insegna nulla', () => {
  expect(lessons(log(), { ...sum, won: true })).toEqual([])
  expect(lessons(log({ bread: 0 }).slice(0, 20), sum)).toEqual([])
})
it('dice quel che è mancato, coi numeri della partita', () => {
  expect(lessons(log({ bread: 0 }), sum)[0]).toMatch(/^Senza pane per 12 minuti/)
  expect(lessons(log({ gold: 804 }), sum)[0]).toContain('800 monete')
  expect(lessons(log({ men: 5, foes: 14 }), sum)[0]).toContain('(14 contro 5)')
  expect(lessons(log({ engines: 0 }), sum)[0]).toContain('macchina d’assedio')
  expect(lessons(log(), { ...sum, lost: 40, killed: 12 })[0]).toContain('40 uomini persi contro 12')
  expect(lessons(log(), { ...sum, falls: 3 })[0]).toContain('3 volte')
})
it('mai più di tre, la più grave per prima', () => {
  const all = lessons(log({ bread: 0, gold: 2000, morale: 20, full: true, walls: 0, engines: 0, men: 5, foes: 30 }), { ...sum, lost: 50, killed: 1, falls: 4 })
  expect(all).toHaveLength(3)
  expect(all[0]).toMatch(/^Senza pane/)
})
it('chi vince in fretta senza macchine non viene ripreso', () => {
  expect(lessons(log({ engines: 0 }), { ...sum, won: true })).toEqual([])
})
