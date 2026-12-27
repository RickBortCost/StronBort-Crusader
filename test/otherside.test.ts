/** Le battaglie viste dall'altra parte, e la pagina miniata. */
import { describe, expect, it } from 'vitest'
import { MISSIONS, UKind } from '../src/data'
import { Game } from '../src/game'
import { HISTORY } from '../src/history'
import { encode, presetTerrain } from '../src/maps'
import { OTHERS } from '../src/otherside'
import { nameOf, tell } from '../src/manuscript'
import { keepOf } from '../src/world'
import { layoutFor } from '../src/state'

const start = (n: number) => {
  const m = MISSIONS[n], o = OTHERS[n]
  return new Game(undefined, 'normale', 'conquista', { lords: o.lords, desert: m.desert, other: n, stand: o.stand, map: m.map && encode(presetTerrain(m.map, layoutFor('conquista', 1 + o.lords.length), !!m.desert)),
    rules: { war: true, world: true, tactics: true, supply: true }, walled: o.walled, stronghold: o.stronghold, people: o.people, force: o.force, wait: o.wait,
    army: Object.entries(o.army).flatMap(([k, c]) => Array.from({ length: c }, () => ({ kind: k as UKind, kills: 0 }))) })
}
describe('dall’altra parte', () => {
  for (const n of Object.keys(OTHERS).map(Number)) it(`${MISSIONS[n].name}: parte, schiera e si salva`, () => {
    const o = OTHERS[n], g = start(n)
    expect(HISTORY[n]).toBeDefined()
    expect(o.truth.length).toBeGreaterThan(60)
    expect(g.s.mission).toBeUndefined()
    expect(g.s.other).toBe(n)
    if (o.stronghold) expect(g.owned(0).filter(b => b.kind === 'muro' || b.kind === 'torre').length).toBeGreaterThan(20)
    if (o.walled) expect(g.owned(1).filter(b => b.kind === 'muro' || b.kind === 'torre').length).toBeGreaterThan(20)
    expect(keepOf(g, 0)).toBeTruthy()
    for (let i = 0; i < 60; i++) g.tick(.05)
    expect(g.soldiers(0).filter(u => u.kind !== 'signore').length).toBe(Object.values(o.army).reduce((a, b) => a + b, 0))
    expect(new Game(JSON.parse(JSON.stringify(g.s))).s.other).toBe(n)
  })
  it('chi regge fino in fondo vince', () => {
    const g = start(9)
    g.s.time = 1199.9
    for (let i = 0; i < 10; i++) g.tick(.05)
    expect(g.s.over).toBeTruthy()
    expect(g.s.winner).toBe(g.team(0))
  })
})
describe('la pagina miniata', () => {
  const base = { title: 'Prova', won: true, time: 1500, foes: ['Visir delle Sabbie', 'Jarl Ketil'], marks: [], heroes: [], lost: 0, recruited: 9, razed: 0, pop: 31.7 }
  it('racconta con nomi e momenti', () => {
    const text = tell({ ...base, where: 'Antiochia, 1098', you: 'i crociati', lost: 7, duel: 'vinto', marks: [{ t: 80, text: 'Siete accerchiati' }, { t: 90, text: 'L’assedio è rotto' }, { t: 1400, text: 'Vincete il duello' }],
      heroes: [{ id: 4, kind: 'keshik', kills: 9, alive: true }, { id: 7, kind: 'arciere', kills: 1, alive: false }] }).join('\n')
    expect(text).toMatch('i crociati si trovarono in guerra contro il Visir delle Sabbie e lo Jarl Ketil')
    expect(text).toMatch('sette uomini non tornarono a casa')
    expect(text).toMatch('In principio il nemico chiuse il cerchio attorno alle mura; poi il cerchio si spezzò')
    expect(text).toMatch(nameOf({ id: 4, kind: 'keshik' }) + ', keshik, abbatté nove nemici')
    expect(text).toMatch('31 anime')
    expect(text).not.toMatch(/undefined|NaN|\.\./)
  })
  it('sa scrivere anche una partita vuota', () => expect(tell(base).length).toBeGreaterThan(1))
})
