/** Frecce incendiarie, tetti di tegole, campana a martello, cantiere navale. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { ARROWS, BELL, BKind, BUILDINGS, FLEET, REFITS, Res, UKind, WORKS, YARD } from '../src/data'
import { craftError, craftIt, hullOf } from '../src/flotta'
import { perform, actError } from '../src/bylaws'
import { sheltered } from '../src/campana'
import { fullHp } from '../src/state'
import { idx } from '../src/path'
import { decodePlan, encodePlan } from '../src/plan'

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const field = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lords: ['volpe'], rules: { war: true, world: true, tactics: true } } as any)
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  g.terrain.fill('erba'); delete g.s.sites
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore'); g.reindex()
  const keep = g.s.buildings.find(b => b.owner === 0)!
  const put = (kind: BKind, x: number, y: number, owner = 0) => { g.s.buildings.push({ id: g.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner }); g.reindex(); return g.s.buildings.at(-1)! }
  const men = (kind: UKind, n: number, x: number, y: number, owner = 0) => Array.from({ length: n }, (_, i) => g.spawn(kind, x + i % 4, y + (i >> 2), owner))
  return { g, keep, x: keep.x + 12, y: keep.y + 8, put, men, me: g.s.players[0] }
}

describe('frecce incendiarie', () => {
  it('a comando gli arcieri fermi bruciano i tetti a tiro, e pagano ogni freccia', () => {
    const { g, x, y, put, men, me } = field()
    const house = put('casa', x + 4, y, 1), bows = men('arciere', 8, x, y), legno = me.res.legno
    run(g, 5); expect(house.hp).toBe(150)
    expect(g.command(0, { k: 'ammo', ids: bows.map(u => u.id), v: 'fuoco' })).toBeNull()
    let lit = false, hot = false
    for (let i = 0; i < 600; i++) { g.tick(.05); lit ||= !!house.fire; hot ||= g.shots.some(s => s.hot) }
    expect(lit).toBe(true); expect(hot).toBe(true); expect(me.res.legno).toBeLessThan(legno)
  })
  it('senza legno tornano alle frecce comuni, e le carogne non fanno per loro', () => {
    const { g, x, y, put, men, me } = field()
    put('casa', x + 4, y, 1); const bows = men('arciere', 4, x, y), ids = bows.map(u => u.id)
    expect(g.command(0, { k: 'ammo', ids, v: 'carogne' })).toMatch(/catapulte/)
    g.command(0, { k: 'ammo', ids, v: 'fuoco' }); me.res.legno = ARROWS.cost.legno! / 2
    run(g, 6); expect(bows.some(u => u.ammo)).toBe(false)
  })
  it('una barca a tiro prende fuoco', () => {
    const { g, x, y, men } = field()
    for (let j = 0; j < 40; j++) for (let i = 0; i < 9; i++) g.terrain[idx(x + 6 + i, y - 10 + j)] = 'acqua'
    const boat = { id: g.s.nextId++, owner: 1, kind: 'mercante', x: x + 8, y, hp: 260, path: [], home: -1, back: false } as any
    const bows = men('arciere', 8, x + 1, y); g.command(0, { k: 'ammo', ids: bows.map(u => u.id), v: 'fuoco' })
    let burnt = false
    for (let i = 0; i < 200 && !burnt; i++) { g.s.boats = [boat]; boat.hp = 260; run(g, .5); burnt = boat.burn !== undefined }
    expect(burnt).toBe(true)
  })
})

describe('tetti di tegole', () => {
  it('si rifanno a tutte le case, e prendono fuoco di rado', () => {
    const { g, x, y, put, me } = field()
    const houses = [0, 1, 2].map(i => put('casa', x + i * 4, y)), wall = put('muro', x, y + 6), pietra = me.res.pietra
    expect(g.command(0, { k: 'improve', x, y, all: true })).toBeNull()
    expect(houses.map(b => b.up)).toEqual([1, 1, 1]); expect(wall.up).toBeUndefined()
    expect(me.res.pietra).toBe(pietra - 3 * WORKS.casa![0].cost.pietra!); expect(houses[0].hp).toBe(fullHp(houses[0]))
    expect(g.improveError(x, y, 0)).toBe('Già al massimo')
    let hit = 0
    for (let i = 0; i < 400; i++) { delete houses[0].fire; g.ignite(houses[0]); if (houses[0].fire) hit++ }
    expect(hit / 400).toBeGreaterThan(.15); expect(hit / 400).toBeLessThan(.35)
  })
})

describe('campana a martello', () => {
  it('tutti nella rocca, il lavoro si ferma, piovono sassi; passato il pericolo si riapre', () => {
    const { g, keep, put, men, me } = field()
    const farm = put('orto', keep.x + 8, keep.y + 8); for (let i = 0; i < 4; i++) put('casa', keep.x + 5 + i * 3, keep.y + 5)
    run(g, 4); expect(g.s.folk!.filter(f => f.owner === 0)).toHaveLength(8); expect(farm.active).toBe(true)
    const foes = men('lanciere', 3, keep.x + 16, keep.y + 1, 1); for (const u of foes) { u.goal = null }
    expect(g.command(0, { k: 'bell', on: true })).toBeNull()
    run(g, 14)
    expect(farm.active).toBe(false); expect(sheltered(g, 0)).toBe(8)
    const [u] = men('lanciere', 1, keep.x + 5, keep.y + 1, 1), hp = u.hp
    g.s.units = g.s.units.filter(o => o === u || o.owner !== 0); run(g, 4)
    expect(u.hp).toBeLessThan(hp)
    g.s.units = g.s.units.filter(o => o.owner === 0); run(g, BELL.calm + 4)
    expect(me.bell).toBeUndefined(); expect(farm.active).toBe(true)
    expect(g.s.folk!.filter(f => f.keep || f.mode === 'riparo')).toHaveLength(0)
  })
  it('suona da sola solo se lo si è chiesto', () => {
    const { g, keep, put, men, me } = field()
    put('casa', keep.x + 6, keep.y + 6); men('lanciere', 1, keep.x + 12, keep.y + 6, 1)[0].hp = 1e6
    run(g, 3); expect(me.bell).toBeUndefined()
    g.command(0, { k: 'bell', on: true, auto: true }); run(g, 3); expect(me.bell).toBeDefined()
  })
})

describe('cantiere navale', () => {
  const bay = () => {
    const f = field(), { g, x, y, put } = f
    for (let j = 0; j < 40; j++) for (let i = 0; i < 9; i++) g.terrain[idx(x + 6 + i, y - 10 + j)] = 'acqua'
    return { ...f, port: put('porto', x + 4, y - 4) }
  }
  it('va in riva, ne fa armare due in più e le ferra tutte', () => {
    const { g, x, y, port, me } = bay()
    expect(g.buildError('cantiere', x - 4, y, 0)).toMatch(/acqua/); expect(g.build('cantiere', x + 3, y + 4, 0)).toBeTruthy()
    run(g, 1); const yard = g.s.buildings.find(b => b.kind === 'cantiere')!
    for (let i = 0; i < FLEET.most; i++) craftIt(g, 0, 'galea', port)
    expect(craftError(g, 0, 'galea', port)).toBeNull()
    expect(perform(g, 0, 'scafo', yard)).toBeNull(); expect(actError(g, 0, 'remi', yard)).toMatch(/altro lavoro/)
    run(g, REFITS.scafo.time + 4)
    expect(me.refits).toEqual(['scafo']); expect(g.s.boats!.every(b => hullOf(g, b) === FLEET.hp * YARD.hull && b.hp > FLEET.hp)).toBe(true)
    expect(actError(g, 0, 'scafo', yard)).toBe('Già fatto')
  })
  it('la galea malconcia rientra da sola, si rifà e torna al suo posto', () => {
    const { g, x, y, put, port } = bay()
    put('cantiere', x + 3, y + 4); craftIt(g, 0, 'galea', port)
    const b = g.s.boats![0]; b.post = idx(x + 9, y + 24); run(g, 20); expect(b.y).toBeGreaterThan(y + 20)
    b.hp = 100; run(g, 2); expect(b.dock).toBe(true)
    run(g, 45); expect(b.dock).toBeUndefined(); expect(b.hp).toBe(FLEET.hp)
    run(g, 20); expect(b.y).toBeGreaterThan(y + 20)
  })
  it('sta nelle piante di castello', () => {
    const { keep } = field(), item = { kind: 'cantiere' as const, x: keep.x + 6, y: keep.y + 4 }
    expect(decodePlan(encodePlan([item as any], keep), keep)).toMatchObject([{ kind: 'cantiere' }])
  })
})
