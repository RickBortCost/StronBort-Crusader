/** Ospedale da campo, carovane fra regni, molo fortificato e segnali di fuoco, fiere di stagione. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BKind, BUILDINGS, HOSPITAL, WARD, MAP, Res, SEASON_TIME, TRADE, UKind, UNITS } from '../src/data'
import { stock, wareError } from '../src/fiere'
import { chainOf } from '../src/faro'
import { fullHp } from '../src/state'
import { idx } from '../src/path'

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const field = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lords: ['volpe'], rules: { war: true, world: true, tactics: true } } as any)
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  g.terrain.fill('erba'); delete g.s.sites
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore'); g.s.folk = []; g.reindex()
  const keep = g.s.buildings.find(b => b.owner === 0)!
  const put = (kind: BKind, x: number, y: number, owner = 0) => { g.s.buildings.push({ id: g.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner }); g.reindex(); return g.s.buildings.at(-1)! }
  const men = (kind: UKind, n: number, x: number, y: number, owner = 0) => Array.from({ length: n }, (_, i) => g.spawn(kind, x + i % 4, y + (i >> 2), owner))
  const water = (x: number, y: number, w: number, h: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) g.terrain[idx(x + i, y + j)] = 'acqua' }
  const ship = (kind: string, x: number, y: number, owner: number, more = {}) => { const b = { id: g.s.nextId++, owner, kind, x, y, hp: 560, path: [], home: -1, ...more } as any; (g.s.boats ??= []).push(b); return b }
  return { g, keep, x: keep.x + 12, y: keep.y + 8, put, men, water, ship, me: g.s.players[0] }
}

const fell = (g: Game, u: { hp: number }) => { u.hp = 0; run(g, .1) }
describe('ospedale da campo', () => {
  const camp = () => { const f = field(), ward = f.put('ospedale', f.x, f.y); run(f.g, 3); f.g.random = () => .3; return { ...f, ward } }
  it('chi cade vicino è solo ferito: i monaci lo portano dentro, e torna coi suoi gradi', () => {
    const { g, x, y, men, ward, me } = camp(), pop = me.pop, [u] = men('spadaccino', 1, x + 12, y); u.kills = 4
    const hands = g.hands(0); fell(g, u)
    expect(g.s.wounded!.length).toBe(1); expect(g.s.stats[0].lost).toBe(0); expect(g.hands(0)).toBe(hands)
    expect(g.s.folk!.filter(p => p.monk).length).toBe(WARD.ospedale!.men)
    let on = false; for (let i = 0; i < 60 && g.s.wounded![0].bed === undefined; i++) { run(g, 1); on ||= !!g.s.wounded![0].on }
    expect(on).toBe(true); expect(g.s.wounded![0].bed).toBe(ward.id)
    run(g, WARD.ospedale!.heal + 2)
    const back = g.s.units.find(o => o.owner === 0 && o.kind === 'spadaccino')!
    expect(back.kills).toBe(4); expect(back.hp).toBeCloseTo(UNITS.spadaccino.hp * WARD.ospedale!.back, 0)
    expect(g.s.wounded).toBeUndefined(); expect(g.s.stats[0].healed).toBe(1); expect(me.pop).toBeGreaterThanOrEqual(pop - 1)
  })
  it('non vale per macchine, mercenari, chi è lontano, né senza ospedale', () => {
    const { g, x, y, men, ward } = camp(), [cat] = men('catapulta', 1, x + 6, y), [bruto] = men('spadaccino', 1, x + 8, y), [far] = men('lanciere', 1, x + WARD.ospedale!.reach + 6, y); bruto.hired = true
    for (const u of [cat, bruto, far]) u.hp = 0
    run(g, .1); expect(g.s.wounded).toBeUndefined(); expect(g.s.stats[0].lost).toBe(3)
    g.remove(ward); fell(g, men('lanciere', 1, x + 4, y)[0]); expect(g.s.wounded).toBeUndefined()
  })
  it('col nemico addosso nessuno lo raccoglie, e dopo un po’ muore', () => {
    const { g, x, y, men, me } = camp(), [u] = men('lanciere', 1, x + 14, y); fell(g, u)
    const w = g.s.wounded![0]; for (const o of men('spadaccino', 2, x + 14, y + 2, 1)) { o.hp = 1e5; g.stop([o.id], 1) }
    me.pop = 40; run(g, 20); expect(w.by).toBeUndefined()
    run(g, HOSPITAL.lie); expect(g.s.wounded).toBeUndefined(); expect(g.s.stats[0].lost).toBe(1)
  })
  it('perso l’ospedale, si perde chi era a letto', () => {
    const { g, x, y, men, ward } = camp(); fell(g, men('lanciere', 1, x + 5, y)[0])
    for (let i = 0; i < 40 && g.s.wounded![0].bed === undefined; i++) run(g, 1)
    g.remove(ward); run(g, 1); expect(g.s.wounded).toBeUndefined(); expect(g.s.stats[0].lost).toBe(1); expect(g.s.folk!.some(p => p.monk)).toBe(false)
  })
})

describe('carovane fra regni', () => {
  const road = () => { const f = field(), shop = f.put('mercato', f.x, f.y); f.g.s.sites = [{ x: f.x + 40, y: f.y, kind: 'villaggio', owner: -2, by: -2, grip: 0 }] as any; run(f.g, 1); return { ...f, shop } }
  const send = (g: Game, v: string, b: { x: number; y: number }) => g.command(0, { k: 'deed', v, x: b.x, y: b.y } as any)
  it('va, carica e torna con l’oro', () => {
    const { g, shop, me } = road(); expect(send(g, 'carovana', shop)).toBeNull()
    const cart = g.s.units.find(u => u.trip)!, { gold } = cart.trip!; expect(gold).toBeGreaterThan(TRADE.base); expect(send(g, 'carovana', shop)).toBeTruthy()
    let laden = false, t = 0; me.tax = 0
    while (g.s.units.some(u => u.trip) && t++ < 200) { const before = me.res.oro; run(g, 1); laden ||= !!cart.trip!.laden; if (!g.s.units.some(u => u.trip)) expect(me.res.oro - before).toBeGreaterThan(gold - 5) }
    expect(laden).toBe(true); expect(t).toBeLessThan(150)
  })
  it('con la scorta: i soldati la seguono e poi tornano al loro posto', () => {
    const { g, shop, men, x, y } = road(); expect(send(g, 'scorta', shop)).toMatch(/soldato/)
    const all = men('lanciere', 3, x - 3, y + 4), at = all.map(u => u.tile); run(g, 1)
    expect(send(g, 'scorta', shop)).toBeNull(); run(g, 25)
    const cart = g.s.units.find(u => u.trip)!; expect(all.every(u => Math.hypot(u.x - cart.x, u.y - cart.y) < 5)).toBe(true)
    for (let i = 0; i < 160 && g.s.units.some(u => u.trip); i++) run(g, 1)
    run(g, 40); expect(all.every((u, i) => !u.guard && Math.hypot(u.x - at[i] % MAP, u.y - Math.floor(at[i] / MAP)) < 4)).toBe(true)
  })
  it('chi l’assale si prende il carico', () => {
    const { g, shop, men, x, y } = road(); send(g, 'carovana', shop); run(g, 15)
    const foe = g.s.players[1], before = foe.res.oro; for (const u of men('spadaccino', 4, x + 22, y + 2, 1)) u.hp = 1e4
    for (let i = 0; i < 40 && g.s.units.some(u => u.trip); i++) run(g, 1)
    expect(g.s.units.some(u => u.trip)).toBe(false); expect(foe.res.oro).toBeGreaterThan(before + 10); expect(g.s.players[0].note!.text).toMatch(/assalita/)
  })
  it('senza strada non parte e non costa niente', () => {
    const { g, shop, me } = road()
    for (let i = -4; i < 7; i++) for (let j = -4; j < 8; j++) if (i === -4 || j === -4 || i === 6 || j === 7) g.terrain[idx(shop.x + i, shop.y + j)] = 'acqua'
    const pane = me.res.pane; expect(send(g, 'carovana', shop)).toMatch(/strada/); expect(me.res.pane).toBe(pane)
  })
  it('un signore del computer manda quattro uomini a prenderla', () => {
    const { g, men } = road(), bot = g.s.bots![0], keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
    const own = men('spadaccino', 6, keep.x + 5, keep.y + 6, 1); run(g, 1); g.s.time = 400; bot.attack = 1e9; bot.think = 0
    const [cart] = men('carovana', 1, keep.x - 14, keep.y + 14); cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 50, laden: true, wait: 1e9 }
    const oro = g.s.players[1].res.oro
    for (let i = 0; i < 60 && cart.hp > 0; i++) run(g, 1)
    expect(own.length).toBe(6); expect(cart.hp).toBeLessThanOrEqual(0); expect(g.s.players[1].res.oro).not.toBe(oro)
  })
})

describe('molo fortificato e segnali di fuoco', () => {
  it('due migliorie: la pietra, poi la balista che tira su navi e uomini', () => {
    const { g, x, y, put, water, ship, men } = field(); water(x + 6, y - 20, 14, 50); const port = put('porto', x + 3, y)
    expect(g.command(0, { k: 'improve', x: port.x, y: port.y })).toBeNull(); expect(port.ballista).toBeUndefined(); expect(fullHp(port)).toBeGreaterThan(BUILDINGS.porto.hp * 2)
    expect(g.command(0, { k: 'improve', x: port.x, y: port.y })).toBeNull(); expect(port.ballista).toBeTruthy()
    const boat = ship('guerra', x + 11, y - 5, 1, { crew: 5 }), [foe] = men('lanciere', 1, x - 4, y + 3, 1); foe.hp = 5000; g.stop([foe.id], 1)
    run(g, 12); expect(boat.hp).toBeLessThan(560); expect(foe.hp).toBeLessThan(5000)
  })
  it('il brulotto non incendia la pietra', () => {
    const hit = (up: number) => { const { g, x, y, put, water, ship } = field(); water(x + 6, y - 20, 14, 50); const port = put('porto', x + 3, y); if (up) { port.up = up; port.hp = fullHp(port) }; g.random = () => .9; g.s.time = 40; ship('brulotto', x + 9, y + 4, 1); let lit = false; for (let i = 0; i < 40; i++) { run(g, .5); lit ||= !!port.fire } return lit }
    expect(hit(0)).toBe(true); expect(hit(1)).toBe(false)
  })
  it('di faro in faro l’avviso corre, e le galee libere accorrono e poi tornano', () => {
    const { g, x, y, put, water, ship } = field(); water(x + 6, y - 60, 14, 100)
    const a = put('faro', x + 4, y + 26), b = put('faro', x + 4, y - 20), home = put('porto', x + 3, y - 10); run(g, 1)
    expect(chainOf(g, a).length).toBe(2)
    const mine = ship('guerra', x + 10, y - 10, 0, { crew: 5, home: home.id }), foe = ship('guerra', x + 14, y + 36, 1, { crew: 5, post: idx(x + 14, y + 36) })
    run(g, 3); expect(a.signal).toBeTruthy(); expect(b.signal![0]).toBeGreaterThan(a.signal![0]); expect(mine.rush).toBeTruthy()
    run(g, 8); expect(mine.y).toBeGreaterThan(y - 6)
    g.s.boats = g.s.boats!.filter(o => o.id !== foe.id); run(g, 5); expect(mine.rush).toBeUndefined(); expect(mine.post).toBeUndefined()
    run(g, 12); expect(a.signal).toBeUndefined()
  })
})

describe('fiere di stagione', () => {
  const fair = (turn = 1) => {
    const f = field(), { g, x, y, put } = f; put('taverna', x, y); for (const i of [0, 3, 6]) put('casa', x + i, y + 4)
    g.s.famine = undefined; g.random = () => .5; run(g, 3); g.s.time = SEASON_TIME * turn + 11; run(g, 4); return f
  }
  it('il mercante arriva nel borgo al cambio di stagione, una volta sola, e riparte', () => {
    const { g, me } = fair(), z = me.bazaar!; expect(z.season).toBe(1); expect(stock(z)).toEqual(['spezie', 'falcone']); expect(me.note!.text).toMatch(/Fiera d/)
    const oro = me.res.oro; expect(g.command(0, { k: 'ware', v: 'spezie' })).toBeNull(); expect(me.res.oro).toBeLessThan(oro); expect(me.moods!.some(m => /Spezie/.test(m.name))).toBe(true)
    expect(wareError(g, 0, 'spezie')).toMatch(/comprato/); expect(g.command(0, { k: 'ware', v: 'damasco' })).toBeTruthy()
    run(g, 85); expect(me.bazaar).toBeUndefined(); run(g, 10); expect(me.bazaar).toBeUndefined()
  })
  it('le merci fanno quel che promettono', () => {
    const a = fair(2); a.g.command(0, { k: 'ware', v: 'damasco' }); expect(a.me.boons!.damasco).toBeGreaterThan(a.g.s.time)
    const [u] = a.men('lanciere', 1, a.x - 3, a.y); u.hp = 5; a.g.command(0, { k: 'ware', v: 'teriaca' }); expect(u.hp).toBeGreaterThan(5)
    const c = fair(4), n = c.g.s.units.length; expect(c.me.bazaar!.season).toBe(0); c.g.command(0, { k: 'ware', v: 'destriero' }); expect(c.g.s.units.length).toBe(n + 1)
    const grow = (seed: boolean) => { const f = fair(4); f.put('fattoria', f.x + 12, f.y); f.me.tax = 0; if (seed) f.g.command(0, { k: 'ware', v: 'sementi' }); const at = f.me.res.grano; run(f.g, 20); return f.me.res.grano - at }
    expect(grow(true)).toBeCloseTo(grow(false) * 1.5, 0)
  })
  it('senza borghi non viene nessuno', () => { const { g, me } = field(); g.s.time = SEASON_TIME + 11; run(g, 6); expect(me.bazaar).toBeUndefined() })
})
