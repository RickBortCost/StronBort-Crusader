import { describe, expect, it } from 'vitest'
import { AIMS, BUILDINGS, DOCTRINE, MAP, MINE, SPY, SUPPLY, UNITS, UKind } from '../src/data'
import { Game } from '../src/game'
import { darkness, height, HILL, reliefOf, skyOf, storm, winter } from '../src/climate'
import { renown, siegePhase } from '../src/tactics'
import { think } from '../src/bot'
import { idx } from '../src/path'

const rules = { war: true, world: true, tactics: true, supply: true }
const war = (over: object = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules, ...over })
  g.random = () => .5
  g.s.bots![0].think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; for (const r of Object.keys(p.res) as (keyof typeof p.res)[]) p.res[r] = 500; p.pop = 60 }
  return g
}
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(.05) }
const put = (g: Game, kind: UKind, x: number, y: number, p = 0) => g.spawn(kind, x, y, p, UNITS[kind].enemy)
const raise = (g: Game, kind: Parameters<Game['build']>[0], x: number, y: number, p = 0) => { expect(g.buildError(kind, x, y, p)).toBeNull(); g.build(kind, x, y, p); return g.occ.get(idx(x, y))! }
/** Un'ora del giorno serena e luminosa, o buia. */
const when = (ok: (t: number) => boolean) => { for (let t = 10; t < 1200; t += 5) if (ok(t)) return t; throw new Error('mai') }
const noon = when(t => !darkness(t) && !storm(t) && !darkness(t + 40) && !storm(t + 40) && !winter(t))

describe('cielo e terreno', () => {
  it('senza la regola il cielo non conta', () => {
    const g = new Game(undefined, 'normale', 'conquista', { rules: { war: true } })
    g.s.time = when(t => darkness(t) > .9)
    expect(skyOf(g.s)).toEqual({ dark: 0, rain: 0, ice: false })
    expect(g.relief).toBeNull()
  })
  it('le colline sono speculari e lontane dalle rocche', () => {
    for (let x = 0; x < MAP; x++) for (let y = 0; y < 60; y++) expect(height(x, y)).toBeCloseTo(height(127 - x, 126 - y))
    const g = war(), relief = reliefOf(g.terrain)
    expect(relief.some(v => v === HILL)).toBe(true)
    for (const b of g.s.buildings) if (b.kind === 'rocca') expect(height(b.x + 1, b.y + 1)).toBe(0)
  })
  it('d’inverno il fossato gela e ci si passa', () => {
    const g = war(), moat = raise(g, 'fossato', 60, 62)
    delete moat.dig   // scavo finito
    g.s.time = noon; g.tick(.05)
    expect(g.open(moat)).toBe(false)
    g.s.time = when(winter); g.tick(.05)
    expect(g.open(moat)).toBe(true)
  })
  it('sotto la pioggia il legno non prende fuoco', () => {
    const g = war(), house = raise(g, 'casa', 40, 54)
    g.s.time = when(t => storm(t) > .8); g.tick(.05)
    g.ignite(house); expect(house.fire).toBeUndefined()
    g.s.time = noon; g.tick(.05)
    g.ignite(house); expect(house.fire).toBeGreaterThan(0)
  })
  it('chi è nel bosco si vede solo da vicino', () => {
    const g = war(); g.s.time = noon
    const wood = g.terrain.findIndex((t, i) => t === 'bosco' && i % MAP > 40 && i % MAP < 90)
    const x = wood % MAP, y = Math.floor(wood / MAP)
    const spy = put(g, 'lanciere', x, y, 1), eye = put(g, 'arciere', 5, 60)
    expect(g.hidden(spy, 0)).toBe(true)
    eye.x = x + 2; eye.y = y
    expect(g.hidden(spy, 0)).toBe(false)
  })
})

describe('armi e ripari', () => {
  it('il pavese ripara dai tiri chi gli sta accanto', () => {
    const shot = (board: boolean) => {
      const g = war(); g.s.time = noon
      const man = put(g, 'picchiere', 60, 62); if (board) put(g, 'pavese', 60, 63)
      put(g, 'arciere', 64, 62, 1); g.tick(.05)
      return UNITS.picchiere.hp - man.hp
    }
    expect(shot(true)).toBeGreaterThan(0)
    expect(shot(true)).toBeLessThan(shot(false) * .5)
  })
  it('vicino al braciere le frecce incendiano', () => {
    const g = war(); g.s.time = noon; g.random = () => .05
    const house = raise(g, 'casa', 60, 62, 1)
    raise(g, 'braciere', 53, 62)
    const bow = put(g, 'arciere', 55, 62)
    g.order([bow.id], 60, 62); run(g, 3)
    expect(house.fire).toBeGreaterThan(0)
  })
  it('i pali fermano i cavalli e non i fanti', () => {
    const g = war(), stakes = raise(g, 'pali', 60, 62)
    expect(g.open(stakes)).toBe(true)
    expect(g.open(stakes, true)).toBe(false)
  })
  it('la trappola scatta sul nemico, l’esploratore la scopre', () => {
    const g = war(); g.s.time = noon
    const pit = raise(g, 'trappola', 60, 62)
    put(g, 'esploratore', 63, 62, 1); run(g, .6)
    expect(pit.seen).toEqual([1])
    const foe = put(g, 'spadaccino', 60, 62, 1); run(g, .6)
    expect(foe.hp).toBeLessThan(UNITS.spadaccino.hp)
    expect(g.s.buildings.includes(pit)).toBe(false)
  })
  it('i massi cadono solo se c’è qualcuno a spingerli', () => {
    const g = war(); g.s.time = noon
    raise(g, 'muro', 60, 62)
    expect(g.command(0, { k: 'rocks', x: 60, y: 62 })).toBeNull()
    const foe = put(g, 'ariete', 61, 62, 1), before = foe.hp
    g.tick(.05); expect(foe.hp).toBe(before)
    put(g, 'geniere', 59, 62); g.tick(.05)
    expect(foe.hp).toBeLessThan(before)
  })
  it('lo stendardo sguarnito passa al nemico', () => {
    const g = war(); g.s.time = noon
    const flag = raise(g, 'stendardo', 60, 62)
    put(g, 'lanciere', 61, 62, 1); run(g, 2)
    expect(flag.owner).toBe(1)
  })
  it('le munizioni del trabucco si pagano, e la peste colpisce il regno', () => {
    const g = war(); g.s.time = noon
    const house = raise(g, 'casa', 60, 62, 1), gun = put(g, 'trabucco', 51, 62)
    expect(g.command(0, { k: 'ammo', ids: [gun.id], v: 'carogne' })).toBeNull()
    const bread = g.s.players[0].res.pane
    run(g, 1)
    expect(house.hp).toBeGreaterThan(BUILDINGS.casa.hp * .8)
    expect(g.s.players[1].moods?.some(m => m.name === 'Peste')).toBe(true)
    expect(g.s.players[0].res.pane).toBeLessThan(bread)
    g.command(0, { k: 'ammo', ids: [gun.id], v: 'fuoco' }); run(g, 8)
    expect(house.fire !== undefined || !g.s.buildings.includes(house)).toBe(true)
  })
  it('l’arciere a cavallo tira in movimento', () => {
    const g = war(); g.s.time = noon
    const rider = put(g, 'arcierecavallo', 60, 62), foe = put(g, 'ariete', 63, 65, 1)
    foe.goal = null
    g.order([rider.id], 72, 62); run(g, 1.5)
    expect(foe.hp).toBeLessThan(UNITS.ariete.hp)
    expect(rider.x).toBeGreaterThan(62)
  })
  it('il medico cura chi non combatte', () => {
    const g = war(); g.s.time = noon
    put(g, 'medico', 60, 62)
    const man = put(g, 'lanciere', 61, 62); man.hp = 30
    run(g, 5); expect(man.hp).toBeGreaterThan(36)
  })
  it('il sabotatore apre la porta', () => {
    const g = war(); g.s.time = noon
    const gate = raise(g, 'porta', 60, 62, 1), man = put(g, 'sabotatore', 57, 62)
    g.order([man.id], 60, 62); run(g, 8)
    expect(gate.ajar).toBeGreaterThan(g.s.time)
    expect(gate.hp).toBe(BUILDINGS.porta.hp)
  })
})

describe('assedi', () => {
  it('la mina fa crollare le mura', () => {
    const g = war(); g.s.time = noon
    for (const y of [61, 62, 63]) raise(g, 'muro', 60, y, 1)
    const man = put(g, 'geniere', 50, 62)
    expect(g.command(0, { k: 'mine', ids: [man.id], x: 60, y: 62 })).toBeNull()
    run(g, MINE.time + 10)
    expect(g.s.buildings.filter(b => b.kind === 'muro')).toHaveLength(0)
    expect(g.s.rubble).toHaveLength(3)
  })
  it('un geniere nemico scopre la galleria', () => {
    const g = war(); g.s.time = noon
    const wall = raise(g, 'muro', 60, 62, 1), man = put(g, 'geniere', 53, 62)
    put(g, 'geniere', 63, 62, 1)
    g.command(0, { k: 'mine', ids: [man.id], x: 60, y: 62 }); run(g, 12)
    expect(man.dig).toBeUndefined()
    expect(g.s.buildings.includes(wall)).toBe(true)
  })
  it('lontano da casa si ha fame, la tenda e il carro sfamano', () => {
    const fast = (help?: 'tenda' | 'carro') => {
      const g = war(); g.s.sites = []
      const man = put(g, 'lanciere', 64, 62)
      if (help === 'tenda') raise(g, 'tenda', 66, 62)
      if (help === 'carro') put(g, 'salmeria', 65, 63).load = SUPPLY.load
      run(g, SUPPLY.grace + 5)
      return !!man.hungry
    }
    expect(fast()).toBe(true)
    expect(fast('tenda')).toBe(false)
    expect(fast('carro')).toBe(false)
  })
  it('chi marcia si stanca, chi riposa recupera', () => {
    const g = war(), man = put(g, 'lanciere', 36, 66)
    g.order([man.id], 60, 66); run(g, 8)
    const tired = man.tired!
    expect(tired).toBeGreaterThan(0)
    g.stop([man.id]); run(g, 6)
    expect(man.tired ?? 0).toBeLessThan(tired)
  })
  it('i soccorsi arrivano solo sotto assedio', () => {
    const g = war()
    expect(g.command(0, { k: 'relief' })).toBe('Serve un assedio')
    g.s.players[0].siege = 5
    expect(g.command(0, { k: 'relief' })).toBeNull()
    g.s.players[0].relief = g.s.time
    const men = g.soldiers(0).length
    run(g, 1.2); expect(g.soldiers(0).length).toBeGreaterThanOrEqual(men + 8)
  })
  it('le fasi dell’assedio seguono la battaglia', () => {
    const g = war(), keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
    expect(siegePhase(g, 0)).toBeNull()
    for (let i = 0; i < 8; i++) put(g, 'lanciere', keep.x - 18, keep.y - 4 + i)
    expect(siegePhase(g, 0)).toEqual({ to: 1, step: 0 })
    put(g, 'catapulta', keep.x - 19, keep.y)
    expect(siegePhase(g, 0)!.step).toBe(1)
  })
})

describe('regno', () => {
  it('la dottrina si sceglie una volta sola', () => {
    const g = war()
    raise(g, 'caserma', 40, 54); raise(g, 'officina', 44, 54)
    expect(g.command(0, { k: 'doctrine', v: 'assedio' })).not.toBeNull()
    g.s.time = DOCTRINE.after + 1
    expect(g.command(0, { k: 'doctrine', v: 'assedio' })).toBeNull()
    expect(g.command(0, { k: 'doctrine', v: 'fortezza' })).toBe('Dottrina già scelta')
  })
  it('la spia rivela, o viene scoperta e crea rancore', () => {
    for (const luck of [.9, 0]) {
      const g = war()
      raise(g, 'taverna', 40, 54); run(g, .1)
      expect(g.command(0, { k: 'spy', to: 1, v: 'spia' })).toBeNull()
      g.random = () => luck
      run(g, SPY.time + 1.5)
      expect(!!g.s.players[0].news).toBe(luck > .5)
      expect(!!g.s.players[1].grudge?.includes(0)).toBe(luck < .5)
    }
  })
  it('al signore caduto succede un erede con una dote', () => {
    const g = war(); run(g, 1)
    const lord = g.s.units.find(u => u.kind === 'signore' && u.owner === 0)!
    lord.hp = 0; g.tick(.05)
    g.s.players[0].lordBack = g.s.time; run(g, 1)
    expect(g.s.players[0].heir?.skill).toBeTruthy()
  })
  it('si vince anche con oro, prestigio e luoghi', () => {
    const rich = war({ aim: 'oro' }); rich.s.players[0].res.oro = AIMS.oro.need + 50; run(rich, 1.5)
    expect([rich.s.winner, rich.s.won]).toEqual([0, 'oro'])
    const proud = war({ aim: 'prestigio' }), low = renown(proud, 0)
    raise(proud, 'cappella', 40, 54)
    expect(renown(proud, 0)).toBeGreaterThan(low)
    const land = war({ aim: 'luoghi' }); for (const w of land.s.sites!) w.owner = 0
    land.s.reign = { 0: AIMS.luoghi.need - .5 }; run(land, 1.5)
    expect(land.s.won).toBe('luoghi')
    const usual = war(); usual.s.players[0].res.oro = 9999; run(usual, 1.5)
    expect(usual.s.over).toBeNull()
  })
  it('il computer usa le arti nuove', () => {
    const g = war(); g.s.time = 300
    const bot = g.s.bots![0]
    for (let i = 0; i < 60; i++) { bot.think = 0; for (const r of ['legno', 'pietra', 'oro', 'pane'] as const) g.s.players[1].res[r] = 900; think(g, bot, .05); run(g, .5) }
    expect(g.s.players[1].doctrine).toBe('fortezza')
    expect(g.owned(1).some(b => b.kind === 'braciere')).toBe(true)
    expect(g.owned(1).some(b => b.rocks)).toBe(true)
  })
})
