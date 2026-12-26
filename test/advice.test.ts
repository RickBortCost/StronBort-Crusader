import { expect, test } from 'vitest'
import { advise, growth, GROWTH } from '../src/advice'
import { voiceRank } from '../src/audio'
import { BUILDINGS, BKind } from '../src/data'
import { Game } from '../src/game'

const fresh = () => new Game(undefined, 'facile', 'conquista', { lord: 'fango' })
let id = 9000
const put = (g: Game, kind: BKind, n = 1) => { for (let i = 0; i < n; i++) g.s.buildings.push({ id: id++, kind, x: 5 + i * 3, y: 5 + id % 50, hp: BUILDINGS[kind].hp, active: true, owner: 0 } as never) }
const kinds = (g: Game) => advise(g, 0).map(a => a.kind)

test('all’inizio si consiglia il boscaiolo, e il castello è un accampamento', () => {
  const g = fresh()
  expect(advise(g, 0)[0]).toMatchObject({ kind: 'boscaiolo', urgent: true })
  expect(growth(g, 0)).toMatchObject({ name: GROWTH[0].name, done: 0, next: 'Villaggio' })
})
test('i consigli seguono quel che c’è: case piene, pane, grado del castello', () => {
  const g = fresh(), me = g.s.players[0]
  put(g, 'boscaiolo'); put(g, 'orto', 2); put(g, 'casa')
  expect(growth(g, 0).name).toBe('Villaggio')
  expect(kinds(g)).not.toContain('boscaiolo')
  me.pop = 5; me.res.pane = 500
  expect(advise(g, 0).find(a => a.kind === 'casa')?.urgent).not.toBe(true)
  me.pop = g.housing(0)
  expect(advise(g, 0).find(a => a.kind === 'casa')).toMatchObject({ urgent: true })
  me.res.pane = 3; me.pop = 60
  expect(advise(g, 0)[0].kind).toBe('orto')
})
test('la catena del pane si completa un anello alla volta', () => {
  const g = fresh(), me = g.s.players[0]
  put(g, 'boscaiolo'); put(g, 'orto', 4); me.res.pane = 5; me.pop = 90
  for (const next of ['fattoria', 'mulino', 'forno'] as const) { expect(kinds(g)).toContain(next); put(g, next) }
})
test('dice quel che manca, e non consiglia truppe senza caserma', () => {
  const g = fresh(), me = g.s.players[0]
  put(g, 'boscaiolo'); put(g, 'orto', 2); put(g, 'casa', 3); put(g, 'cava')
  me.res.legno = 0; me.res.pietra = 0
  const camp = advise(g, 0).find(a => a.kind === 'caserma')!
  expect(camp.lacks.length).toBeGreaterThan(0)
  expect(kinds(g).some(k => ['arciere', 'lanciere', 'spadaccino'].includes(k))).toBe(false)
  put(g, 'caserma')
  expect(kinds(g).some(k => ['arciere', 'lanciere', 'spadaccino'].includes(k))).toBe(true)
})
test('ogni passo di ogni grado porta al successivo', () => {
  const g = fresh()
  for (const [i, stage] of GROWTH.entries()) {
    expect(growth(g, 0).n).toBe(i)
    for (const [what, n] of stage.steps) if (what !== 'soldati') put(g, what, n)
    else for (let k = 0; k < n; k++) g.s.units.push({ id: id++, kind: 'lanciere', x: 5, y: 5, hp: 90, cd: 0, goal: null, owner: 0, tile: 0, post: 0, wait: 0 })
  }
  expect(growth(g, 0).next).toBeNull()
  expect(advise(g, 0).length).toBeLessThanOrEqual(6)
})
test('tra le voci di sistema vince la più naturale', () => {
  const v = (name: string, localService = true) => ({ name, voiceURI: name, localService })
  expect([v('Alice (compact)'), v('Google italiano', false), v('Alice (Premium)')].sort((a, b) => voiceRank(b) - voiceRank(a))[0].name).toContain('Premium')
})
