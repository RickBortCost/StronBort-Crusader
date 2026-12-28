/** Ordini agli edifici: regole, limiti e azioni. */
import { describe, expect, it } from 'vitest'
import { ACTS, actError, BASE, DeedId, RULES, wrath } from '../src/bylaws'
import { BKind, RANKS, Res, UNITS } from '../src/data'
import { Game } from '../src/game'
import { idx } from '../src/path'

const war = (...kinds: BKind[]) => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules: { war: true, world: true, tactics: true } })
  g.random = () => .5
  g.s.bots![0].think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.drillBack = 1e9; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 500; p.pop = 30 }
  for (const k of kinds) {
    let done = false
    for (let y = 40; y < 96 && !done; y += 2) for (let x = 16; x < 60 && !done; x += 2) if (!g.buildError(k, x, y, 0)) done = !!g.build(k, x, y)
    expect(done, k).toBe(true)
  }
  for (let i = 0; i < 24; i++) g.tick(.05)
  return g
}
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(.05) }
const at = (g: Game, k: BKind) => g.s.buildings.find(b => b.kind === k && b.owner === 0)!
const deed = (g: Game, v: DeedId, k: BKind) => { const b = at(g, k); return g.command(0, { k: 'deed', v, x: Math.floor(b.x), y: Math.floor(b.y) }) }
const eaten = (g: Game, seconds = 5) => { const was = g.s.players[0].res.pane; run(g, seconds); return was - g.s.players[0].res.pane }

describe('regole', () => {
  it('le razioni cambiano consumo e animo, e vogliono un granaio', () => {
    expect(war().command(0, { k: 'rule', id: 'razioni', v: 1 })).toMatch('Granaio')
    const g = war('granaio'), full = eaten(g), mood = g.moraleTarget(0)
    expect(g.command(0, { k: 'rule', id: 'razioni', v: 1 })).toBeNull()
    expect(eaten(g)).toBeCloseTo(full / 2, 0)
    expect(g.moraleTarget(0)).toBe(mood + BASE.hunger[1])
    g.command(0, { k: 'rule', id: 'razioni', v: 0 })
    expect(eaten(g)).toBeCloseTo(0, 5)
  })
  it('la scorta dimezza le razioni, chiude la taverna e ferma chi costa pane', () => {
    const g = war('granaio', 'taverna', 'caserma')
    expect(at(g, 'taverna').active).toBe(true)
    g.s.players[0].res.pane = 80
    g.command(0, { k: 'rule', id: 'scorta', v: 2 })
    run(g, 1)
    expect(at(g, 'taverna').active).toBe(false)
    expect(g.recruit('cavaliere', 0)).toMatch(UNITS.cavaliere.cost.pane ? 'scorta' : '')
    expect(g.mood(0).some(([n]) => n === 'Razioni: mezze')).toBe(true)
  })
  it('il limite ferma il forno e libera l’operaio; la farina cambia resa', () => {
    const g = war('forno')
    const flour = g.s.players[0].res.farina
    expect(g.command(0, { k: 'cap', res: 'pane', v: 100 })).toBeNull()
    run(g, 2)
    expect(at(g, 'forno').active).toBe(false)
    expect(g.s.players[0].res.farina).toBe(flour)
    expect(g.workers(0)).toBe(0)
    g.command(0, { k: 'cap', res: 'pane', v: 0 })
    run(g, 1)
    const net = (v: number) => { g.command(0, { k: 'rule', id: 'farina', v }); const f = g.s.players[0].res.farina, b = eaten(g, 4); expect(f - g.s.players[0].res.farina).toBeGreaterThan(1); return -b }
    expect(net(0)).toBeGreaterThan(net(1))
    expect(net(1)).toBeGreaterThan(net(2))
  })
  it('il di più si vende da solo al mercato', () => {
    const g = war('mercato', 'boscaiolo'), me = g.s.players[0]
    g.command(0, { k: 'cap', res: 'legno', v: 200, sell: true })
    const gold = me.res.oro
    run(g, 42)
    expect(me.res.legno).toBeLessThan(510)
    expect(me.res.oro).toBeGreaterThan(gold)
    expect(at(g, 'boscaiolo').active).toBe(true)
  })
  it('l’addestramento severo fa veterani e ci mette di più', () => {
    const g = war('caserma')
    const take = (v: number) => { g.command(0, { k: 'rule', id: 'scuola', v }); const n = g.s.units.length; g.command(0, { k: 'queue', kind: 'lanciere', n: 3 }); let t = 0; while (g.s.units.length < n + 3 && t < 40) { g.tick(.05); t += .05 } return { t, last: g.s.units.at(-1)! } }
    const fast = take(0), slow = take(2)
    expect(slow.t).toBeGreaterThan(fast.t * 2)
    expect(slow.last.kills).toBe(RANKS[0])
    expect(fast.last.hp).toBeLessThan(UNITS.lanciere.hp)
  })
  it('rifiuta ordini storti', () => {
    const g = war('granaio')
    for (const c of [{ k: 'rule', id: 'toString', v: 0 }, { k: 'rule', id: 'razioni', v: 9 }, { k: 'rule', id: 'razioni', v: 1.5 }, { k: 'cap', res: 'pane', v: 7 }, { k: 'cap', res: 'x', v: 50 }, { k: 'deed', v: 'boh', x: 1, y: 1 }, { k: 'deed', v: 'granai', x: -4, y: 1e9 }])
      expect(g.command(0, c as never), JSON.stringify(c)).toBeTruthy()
    for (const r of Object.values(RULES)) expect(r.options[r.base]).toBeDefined()
  })
})

describe('azioni', () => {
  it('l’esecuzione consuma un prigioniero, dà forza ai vostri e rancore a loro', () => {
    const g = war('prigione'), me = g.s.players[0]
    expect(deed(g, 'piazza', 'prigione')).toMatch('Nessun prigioniero')
    me.prisoners = 2
    expect(deed(g, 'piazza', 'prigione')).toBeNull()
    expect(me.prisoners).toBe(1)
    expect(wrath(g, 0, true)).toBeGreaterThan(1.1)
    expect(g.s.players[1].moods?.some(m => m.name === 'I nostri in piazza')).toBe(true)
    expect(g.s.players[1].resent?.[0]).toBeGreaterThan(g.s.time)
    expect(me.feast?.v).toBe('piazza')
    expect(deed(g, 'piazza', 'prigione')).toMatch('ancora')
    run(g, 122)
    expect(wrath(g, 0, true)).toBe(1)
  })
  it('chi parla mostra il regno nemico', () => {
    const g = war('prigione')
    g.s.players[0].prisoners = 1
    expect(deed(g, 'interroga', 'prigione')).toBeNull()
    expect(g.s.players[0].news?.to).toBe(1)
    expect(g.s.players[0].prisoners).toBe(1)
  })
  it('ogni azione, coi mezzi giusti, riesce una volta e poi si aspetta', () => {
    for (const [v, a] of Object.entries(ACTS) as [DeedId, (typeof ACTS)[DeedId]][]) {
      const g = war(a.at[0], 'casa', 'casa', 'casa', 'casa', 'casa')
      g.s.players[0].prisoners = 1; g.s.players[0].pop = 24
      const u = g.spawn('lanciere', 44, 70, 0); u.hp = 20
      if (v === 'scorta') { const m = at(g, 'mercato'); g.spawn('lanciere', Math.floor(m.x) + 3, Math.floor(m.y) + 3, 0) }
      if (v === 'rientro') g.s.boats = [{ id: 9999, owner: 0, kind: 'guerra', x: at(g, 'cantiere').x, y: at(g, 'cantiere').y, hp: 100, path: [], home: -1 }]
      if (a.at[0] !== 'prigione') delete g.s.players[0].prisoners
      expect(deed(g, v, a.at[0]), v).toBeNull()
      expect(actError(g, 0, v, at(g, a.at[0])), v).toMatch(/ancora/)
      expect(g.occ.get(idx(Math.floor(at(g, a.at[0]).x), Math.floor(at(g, a.at[0]).y)))).toBeDefined()
      run(g, 1)
      expect(() => new Game(JSON.parse(JSON.stringify(g.s)))).not.toThrow()
    }
  })
  it('il doppio turno raddoppia solo quella risorsa', () => {
    const gain = (twice: boolean) => { const g = war('cava'); if (twice) deed(g, 'turno', 'cava'); const was = g.s.players[0].res.pietra; run(g, 5); return g.s.players[0].res.pietra - was }
    expect(gain(true)).toBeCloseTo(gain(false) * 2, 1)
  })
})
