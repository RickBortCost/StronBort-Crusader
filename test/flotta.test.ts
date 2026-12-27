/** Guerra sull'acqua, vassalli, missioni sui fiumi, assedi che insistono. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BUILDINGS, FLEET, MAP, MISSIONS, Res, VASSAL } from '../src/data'
import { admiral, boom, chained, craftError, craftIt, HULLS } from '../src/flotta'
import { basins } from '../src/fiumi'
import { berth, sail } from '../src/porti'
import { idx } from '../src/path'
import { encode, presetTerrain } from '../src/maps'
import { layoutFor } from '../src/state'
import { oathError, vassalOf, vassals } from '../src/vassalli'
import { offer } from '../src/world'
import { allies } from '../src/leghe'

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const war = (lords = ['volpe', 'corvo'], over: object = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lords, rules: { war: true, world: true, tactics: true }, ...over } as any)
  g.random = () => .5
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  return g
}
const keep = (g: Game, p = 0) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)!
/** Un canale lungo con un porto nostro in cima e uno nemico in fondo. */
function strait() {
  const g = war()
  g.terrain.fill('erba'); delete g.s.sites
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore')
  const k = keep(g), x0 = k.x + 14, y0 = Math.max(2, k.y - 20)
  for (let y = y0; y < y0 + 50; y++) for (let x = x0; x < x0 + 9; x++) g.terrain[idx(x, y)] = 'acqua'
  const add = (x: number, y: number, owner: number) => { const b = { id: g.s.nextId++, kind: 'porto' as const, x, y, hp: BUILDINGS.porto.hp, active: true, owner }; g.s.buildings.push(b); return g.s.buildings[g.s.buildings.length - 1] }
  const mine = add(x0 - 2, y0 + 4, 0), theirs = add(x0 - 2, y0 + 40, 1)
  g.reindex()
  return { g, mine, theirs, x0, y0 }
}

describe('guerra sull’acqua', () => {
  it('ogni barca ha il suo disegno, e galee e brulotti si comprano al porto', () => {
    expect(new Set(Object.values(HULLS)).size).toBe(4)
    const { g, mine } = strait(), wood = g.s.players[0].res.legno
    expect(g.command(0, { k: 'deed', v: 'galea', x: mine.x, y: mine.y })).toBeNull()
    expect(g.s.players[0].res.legno).toBe(wood - 60)
    expect(g.s.boats).toMatchObject([{ kind: 'guerra', owner: 0, hp: FLEET.hp }])
    g.s.sky = 'inverno'
    expect(craftError(g, 0, 'galea', mine)).toContain('ghiaccio')
  })
  it('la galea affonda la nave nemica che le passa vicino', () => {
    const { g, mine, theirs, x0, y0 } = strait()
    craftIt(g, 0, 'galea', mine)
    const at = berth(g, theirs)!
    g.s.boats!.push({ id: 9999, owner: 1, kind: 'mercante', x: x0 + 3, y: y0 + 12, hp: 260, path: [at], home: theirs.id, gold: 50 } as any)
    run(g, 60)
    expect(g.s.boats!.some(b => b.id === 9999)).toBe(false)
    expect(g.s.boats!.some(b => b.kind === 'guerra')).toBe(true)
  })
  it('la rotta si dà toccando l’acqua, e non a terra lontano', () => {
    const { g, mine, x0, y0 } = strait()
    expect(g.command(0, { k: 'fleet', x: x0 + 4, y: y0 + 20 })).toContain('Nessuna galea')
    craftIt(g, 0, 'galea', mine)
    expect(g.command(0, { k: 'fleet', x: x0 + 4, y: y0 + 20 })).toBeNull()
    run(g, 20)
    const b = g.s.boats![0]
    expect(Math.hypot(b.x - x0 - 4, b.y - y0 - 20)).toBeLessThan(3)
  })
  it('la catena ferma chi arriva finché non è spezzata', () => {
    const { g, mine, theirs } = strait()
    craftIt(g, 1, 'catena', theirs)
    expect(boom(g, theirs).length).toBeGreaterThan(5)
    craftIt(g, 0, 'galea', mine)
    const b = g.s.boats![0], inner = berth(g, theirs)!
    expect(chained(g, b, inner)).toBe(theirs)
    b.post = inner
    run(g, 14)
    expect(Math.hypot(b.x - theirs.x, b.y - theirs.y)).toBeGreaterThan(FLEET.reach - 1.5)
    run(g, 80)
    expect(theirs.chain).toBeUndefined()
  })
  it('il brulotto va da solo contro la nave nemica e la incendia', () => {
    const { g, mine, theirs, x0, y0 } = strait()
    g.s.boats = [{ id: 9999, owner: 1, kind: 'guerra', x: x0 + 4, y: y0 + 24, hp: FLEET.hp, path: [], home: theirs.id, post: idx(x0 + 4, y0 + 24) } as any]
    craftIt(g, 0, 'brulotto', mine)
    run(g, 25)
    expect(g.s.boats!.some(b => b.kind === 'brulotto')).toBe(false)
    expect(g.s.boats!.find(b => b.id === 9999)?.hp ?? 0).toBeLessThan(FLEET.hp - FLEET.blast)
    expect(JSON.parse(JSON.stringify(g.s)).pyres).toHaveLength(1)
  })
  it('chi sbarca oltre la catena scende prima', () => {
    const { g, theirs, x0, y0 } = strait()
    craftIt(g, 1, 'catena', theirs)
    const men = Array.from({ length: 6 }, (_, i) => g.spawn('spadaccino', x0 - 3, y0 + 7 + i, 0))
    expect(sail(g, men.map(u => u.id), theirs.x + 2, theirs.y, 0)).toBeNull()
    run(g, 90)
    expect(g.s.boats?.some(b => b.kind === 'sbarco') ?? false).toBe(false)
    const alive = g.s.units.filter(u => men.some(m => m.id === u.id))
    expect(alive.length).toBe(6)
  })
  it('un signore col nemico sulla stessa acqua arma le sue galee', () => {
    const { g, theirs } = strait()
    expect(admiral(g, 1, theirs, true)).toBe('galea')
    craftIt(g, 1, 'galea', theirs); craftIt(g, 1, 'galea', theirs)
    expect(admiral(g, 1, theirs, true)).toBe('catena')
    expect(g.s.boats!.every(b => b.post !== undefined)).toBe(true)
  })
})

describe('vassalli', () => {
  const beaten = (lords?: string[]) => { const g = war(lords); keep(g, 1).hp = BUILDINGS.rocca.hp * .3; return g }
  it('giura solo chi è alle strette, e poi combatte con chi lo ha vinto', () => {
    const g = war()
    expect(oathError(g, 0, 1)).toContain('alle strette')
    keep(g, 1).hp = BUILDINGS.rocca.hp * .3
    expect(g.command(0, { k: 'talk', to: 1, v: 'giura' })).toBeNull()
    expect(vassals(g, 0)).toHaveLength(1)
    expect(allies(g, 0)).toEqual([1])
    expect(keep(g, 1).hp).toBeGreaterThan(BUILDINGS.rocca.hp * .4)
    expect(g.s.over).toBeFalsy()
  })
  it('paga la decima e manda la leva, e la fedeltà ne risente', () => {
    const g = beaten()
    g.command(0, { k: 'talk', to: 1, v: 'giura' })
    const k = keep(g, 1)
    for (let i = 0; i < 6; i++) g.spawn('spadaccino', k.x + 5 + i, k.y + 6, 1)
    const faith = vassalOf(g, 1)!.faith
    expect(g.command(0, { k: 'vassal', to: 1, v: 'leva' })).toBeNull()
    expect(g.soldiers(0).filter(u => u.kind === 'spadaccino')).toHaveLength(VASSAL.men)
    expect(vassalOf(g, 1)!.faith).toBe(faith - VASSAL.levy)
    expect(g.command(0, { k: 'vassal', to: 1, v: 'leva' })).toContain('ancora')
    const gold = (n: number) => { const h = beaten(); h.command(0, { k: 'talk', to: 1, v: 'giura' }); h.command(0, { k: 'vassal', to: 1, v: 'decima', n }); run(h, VASSAL.every + 3); return h.s.players[1].res.oro }
    expect(gold(0) - gold(2)).toBeCloseTo(VASSAL.tithe[2], 0)
    expect(g.command(0, { k: 'vassal', to: 2, v: 'dono' })).toContain('Non è un vostro vassallo')
  })
  it('spremuto, si ribella e non perdona', () => {
    const g = beaten()
    g.command(0, { k: 'talk', to: 1, v: 'giura' })
    g.command(0, { k: 'vassal', to: 1, v: 'decima', n: 2 })
    vassalOf(g, 1)!.faith = VASSAL.revolt + 2
    run(g, VASSAL.every + 3)
    expect(vassalOf(g, 1)).toBeUndefined()
    expect(g.hostile(0, 1)).toBe(true)
    expect(oathError(g, 0, 1)).toContain('Non si fida')
  })
  it('se giura l’ultimo nemico, la guerra è vinta', () => {
    const g = beaten(['volpe'])
    g.command(0, { k: 'talk', to: 1, v: 'giura' })
    expect(g.s.over).toBe('vittoria'); expect(g.s.winner).toBe(0)
  })
  it('chi sta per cadere offre da sé il giuramento, una volta', () => {
    const g = beaten(), k = keep(g, 1)
    g.spawn('spadaccino', k.x + 10, k.y + 10, 0).hp = 1e6
    run(g, 5)
    expect(g.s.offers?.map(o => o.kind)).toEqual(['vassallo'])
    expect(g.command(0, { k: 'reply', id: g.s.offers![0].id, yes: true })).toBeNull()
    expect(vassals(g, 0)).toHaveLength(1)
    offer(g, { from: 1, to: 0, kind: 'tregua', oro: 0 })
  })
})

describe('campagna sui fiumi', () => {
  it('le tre missioni d’acqua partono coi porti in piedi sulla stessa acqua', () => {
    for (const n of [26, 27, 28]) {
      const m = MISSIONS[n], map = encode(presetTerrain(m.map!, layoutFor('conquista', 2), !!m.desert))
      const g = new Game(undefined, 'normale', 'conquista', { lords: m.lords, map, mission: n, ports: m.ports, rules: { war: true, world: true, tactics: true } } as any)
      const ports = g.s.buildings.filter(b => b.kind === 'porto')
      expect(ports.length, m.name).toBe(m.ports ? 2 : 0)
      if (!m.ports) continue
      expect(g.basin(ports[0].x, ports[0].y), m.name).toBe(g.basin(ports[1].x, ports[1].y))
      expect(ports.map(b => b.chain ?? 0)).toEqual([0, FLEET.chain])
      expect(basins(g.terrain).size.length).toBeGreaterThan(1)
    }
    expect(MAP).toBeGreaterThan(0)
  })
})
