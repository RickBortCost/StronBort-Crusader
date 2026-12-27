/** Incendi, secchi, ruderi, abbordaggi, aiuto a chi perde. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BKind, BOARD, BUILDINGS, FIRE, FLEET, HELP, MAP, Res, RUIN } from '../src/data'
import { boarding, crewOf, craftIt } from '../src/flotta'
import { windOf } from '../src/climate'
import { idx } from '../src/path'

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const field = (over: object = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lords: ['volpe'], rules: { war: true, world: true, tactics: true }, ...over } as any)
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  g.terrain.fill('erba'); delete g.s.sites
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore'); g.reindex()
  const keep = g.s.buildings.find(b => b.owner === 0)!
  const put = (kind: BKind, x: number, y: number, owner = 0) => { const b = { id: g.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner }; g.s.buildings.push(b); g.reindex(); return g.s.buildings.at(-1)! }
  return { g, x: keep.x + 8, y: keep.y + 8, put }
}

describe('incendi', () => {
  it('le scintille saltano più lontano sottovento', () => {
    const w = windOf(0), count = (side: number) => {
      let hit = 0
      for (let k = 0; k < 150; k++) {
        const { g, x, y, put } = field({ seed: k + 1 }), way = Math.abs(w.x) > Math.abs(w.y) ? [Math.sign(w.x), 0] : [0, Math.sign(w.y)]
        const a = put('casa', x + 6, y + 6), b = put('casa', x + 6 + way[0] * 3 * side, y + 6 + way[1] * 3 * side)
        g.ignite(a)
        for (let i = 0; i < 40; i++) (g as any).blaze(.5)
        if (b.fire || b.hp < BUILDINGS.casa.hp) hit++
      }
      return hit
    }
    expect(count(1)).toBeGreaterThan(15)
    expect(count(-1)).toBe(0)
  })
  it('col pozzo vicino la gente corre coi secchi e il fuoco dura meno', () => {
    const time = (well: boolean) => {
      const { g, x, y, put } = field({ seed: 5 })
      for (let i = 0; i < 4; i++) put('casa', x + i * 6, y + 12)
      const b = put('mulino', x + 6, y + 4)
      if (well) put('pozzo', x + 14, y + 4)
      run(g, 1)
      g.ignite(b)
      let t = 0, pails = 0
      for (; b.fire && t < 60; t += .5) { run(g, .5); pails = Math.max(pails, g.s.folk!.filter(p => p.mode === 'secchi').length) }
      return { t, pails, all: g.s.folk!.every(p => p.mode !== 'secchi') || !b.fire }
    }
    const dry = time(false), wet = time(true)
    expect(dry.pails).toBe(0)
    expect(wet.pails).toBeGreaterThan(2); expect(wet.pails).toBeLessThanOrEqual(FIRE.hands)
    expect(wet.t).toBeLessThan(dry.t * .75)
  })
  it('spento il fuoco si torna alla vita di prima', () => {
    const { g, x, y, put } = field({ seed: 5 })
    for (let i = 0; i < 3; i++) put('casa', x + i * 6, y + 12)
    put('pozzo', x + 10, y + 4); const b = put('mulino', x + 6, y + 4)
    run(g, 1); g.ignite(b); run(g, 6); delete b.fire; run(g, 4)
    expect(g.s.folk!.some(p => p.mode === 'secchi' || p.full)).toBe(false)
  })
  it('chi brucia fino in fondo lascia un rudere: rifarlo lì costa la metà, altrove no', () => {
    const { g, x, y, put } = field(), b = put('casa', x + 4, y + 4)
    g.ignite(b); b.hp = 1; (g as any).blaze(.5)
    expect(g.s.buildings).not.toContain(b)
    expect(g.s.ruins).toMatchObject([{ kind: 'casa', x: x + 4, y: y + 4, owner: 0 }])
    expect(g.charred.has(idx(x + 4, y + 4))).toBe(true)
    const full = BUILDINGS.casa.cost, wood = g.s.players[0].res.legno
    expect(g.costAt('casa', x + 9, y + 4)).toEqual(full)
    expect(g.command(0, { k: 'build', kind: 'casa', x: x + 4, y: y + 4 })).toBeNull()
    expect(wood - g.s.players[0].res.legno).toBe(Math.ceil(full.legno! * RUIN.save))
    expect(g.s.ruins).toBeUndefined()
  })
  it('demolire o cadere senza fuoco non lascia ruderi; la partita resta scrivibile', () => {
    const { g, x, y, put } = field(), a = put('casa', x + 4, y + 4), b = put('casa', x + 8, y + 4)
    a.hp = 0; g.remove(a); expect(g.s.ruins).toBeUndefined()
    b.fire = 3; b.hp = 0; g.remove(b)
    expect(JSON.parse(JSON.stringify(g.s)).ruins).toEqual(g.s.ruins)
  })
})

describe('abbordaggi', () => {
  const strait = () => {
    const f = field(), { g, x, y, put } = f
    for (let j = 0; j < 40; j++) for (let i = 0; i < 9; i++) g.terrain[idx(x + 6 + i, y - 10 + j)] = 'acqua'
    const mine = put('porto', x + 4, y - 6), theirs = put('porto', x + 4, y + 22, 1)
    return { ...f, mine, theirs }
  }
  const boat = (g: Game, o: object) => { (g.s.boats ??= []).push({ id: g.s.nextId++, path: [], ...o } as any); return g.s.boats!.at(-1)! }
  it('una galea all’abbordaggio prende la nave mercantile e il carico', () => {
    const { g, x, y, mine, theirs } = strait()
    craftIt(g, 0, 'galea', mine); expect(boarding(g, 0, true)).toBeNull()
    const ship = boat(g, { owner: 1, kind: 'mercante', x: x + 9, y: y + 4, hp: 260, home: theirs.id, gold: 50, path: Array.from({ length: 12 }, (_, i) => idx(x + 9, y + 3 - i)) }), oro = g.s.players[0].res.oro
    let hooked = false
    for (let i = 0; i < 120 && ship.owner === 1; i++) { run(g, .5); hooked ||= ship.grip !== undefined }
    expect(hooked).toBe(true)
    expect(ship.owner).toBe(0); expect(ship.hp).toBe(260)
    run(g, 60)
    expect(g.s.players[0].res.oro).toBeGreaterThanOrEqual(oro + 50)
    expect(g.s.boats).toHaveLength(1)
  })
  it('tra due galee vince chi ha più uomini, e i vincitori si dividono', () => {
    const { g, x, y, mine, theirs } = strait()
    craftIt(g, 0, 'galea', mine); boarding(g, 0, true)
    const foe = boat(g, { owner: 1, kind: 'guerra', x: x + 9, y: y + 2, hp: FLEET.hp, home: theirs.id, crew: 5, post: idx(x + 9, y + 2) })
    for (let i = 0; i < 160 && foe.owner === 1; i++) run(g, .5)
    expect(foe.owner).toBe(0); expect(foe.grip).toBeUndefined(); expect(foe.home).toBe(mine.id)
    const [a, b] = g.s.boats!
    expect(crewOf(a) + crewOf(b)).toBeLessThan(BOARD.crew)
  })
  it('la barca che sbarca si difende coi suoi uomini; presa quella, cadono tutti', () => {
    const { g, x, y, mine, theirs } = strait()
    craftIt(g, 0, 'galea', mine); boarding(g, 0, true)
    const men = Array.from({ length: 3 }, (_, i) => ({ id: 9000 + i, kind: 'lanciere', owner: 1, hp: 50, x: 0, y: 0, tile: 0, post: 0, goal: null, wait: 0, cooldown: 0 })), lost = g.s.stats[1].lost
    boat(g, { owner: 1, kind: 'sbarco', x: x + 9, y: y + 6, hp: 260, home: theirs.id, men, path: [], to: idx(x + 9, y - 8) }).path = Array.from({ length: 14 }, (_, i) => idx(x + 9, y + 5 - i))
    for (let i = 0; i < 160 && g.s.boats!.length > 1; i++) run(g, .5)
    expect(g.s.boats).toHaveLength(1); expect(g.s.boats![0].owner).toBe(0)
    expect(g.s.stats[1].lost - lost).toBe(3)
  })
  it('se la compagna affonda ci si sgancia', () => {
    const { g, mine, theirs } = strait()
    craftIt(g, 0, 'galea', mine); const a = g.s.boats![0]
    const foe = boat(g, { owner: 1, kind: 'guerra', x: a.x, y: a.y + 1, hp: FLEET.hp, home: theirs.id, grip: a.id, bow: 0, crew: 10 }); Object.assign(a, { grip: foe.id, bow: 0, crew: 10 })
    run(g, 1); expect(a.grip).toBe(foe.id)
    foe.hp = 0; run(g, 1)
    expect(a.grip).toBeUndefined(); expect(a.bow).toBeUndefined()
    expect(MAP).toBeGreaterThan(0)
  })
})

describe('aiuto dopo le sconfitte', () => {
  it('nemici meno forti e più lenti, scorte più ricche', () => {
    const make = (ease?: number) => new Game(undefined, 'normale', 'conquista', { lords: ['volpe'], force: [1.2], wait: [30], ease }), a = make(), b = make(2)
    expect(b.s.bots![0].force!).toBeCloseTo(1.2 * (1 - 2 * HELP.force))
    expect(b.s.bots![0].attack - a.s.bots![0].attack).toBe(2 * HELP.wait)
    expect(b.s.players[0].res.legno).toBeGreaterThan(a.s.players[0].res.legno)
  })
  it('vale anche per le ondate', () => {
    const count = (ease?: number) => { const g = new Game(undefined, 'normale', 'solo', { ease }); g.s.wave = 9; (g as any).spawnWave(); return g.s.units.filter(u => u.owner < 0).length }
    expect(count(3)).toBeLessThan(count())
  })
})
