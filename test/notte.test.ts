/** Accampamenti che curano, briganti, locande, gara della fiera e guerra di notte. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BKind, BUILDINGS, DEN, INN, NIGHT, Res, SEASON_TIME, UKind, UNITS, WARD, MAP } from '../src/data'
import { settle, gang, lawless } from '../src/briganti'
import { entrants, FIELDERS, MATCH, PLAYS, tickContest } from '../src/gara'
import { ear, forayError } from '../src/notte'
import { idx } from '../src/path'

const run = (g: Game, s: number, each?: () => void) => { for (let i = 0; i < s * 20; i++) { g.tick(.05); each?.() } }
const field = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lords: ['volpe'], rules: { war: true, world: true, tactics: true } } as any)
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  g.terrain.fill('erba'); delete g.s.sites; g.s.denAt = 1e9
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore'); g.s.folk = []; g.reindex()
  const keep = g.s.buildings.find(b => b.owner === 0)!, east = keep.x < MAP / 2 ? 1 : -1
  const put = (kind: BKind, x: number, y: number, owner = 0) => { g.s.buildings.push({ id: g.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner }); g.reindex(); return g.s.buildings.at(-1)! }
  const men = (kind: UKind, n: number, x: number, y: number, owner = 0) => Array.from({ length: n }, (_, i) => g.spawn(kind, x + i % 4, y + (i >> 2), owner))
  return { g, keep, east, x: keep.x + 12 * east, y: keep.y + 8, put, men, me: g.s.players[0] }
}
/** Notte fonda, che resta tale. */
const nightfall = (g: Game) => { let now = g.sky; Object.defineProperty(g, 'sky', { get: () => ({ ...now, dark: 1, rain: 0 }), set: v => { now = v } }) }

describe('ospedale nelle retrovie', () => {
  it('l’accampamento cura chi cade lontano da casa', () => {
    const { g, x, y, put, men } = field(), Y = y - 44, tent = put('tenda', x, Y); run(g, 3); g.random = () => .3
    const [u] = men('spadaccino', 1, x + 9, Y); u.kills = 4; u.hp = 0; run(g, .1)
    expect(g.s.wounded!.length).toBe(1); expect(g.s.folk!.filter(p => p.monk).length).toBe(WARD.tenda!.men)
    for (let i = 0; i < 60 && g.s.wounded![0].bed === undefined; i++) run(g, 1)
    expect(g.s.wounded![0].bed).toBe(tent.id)
    run(g, WARD.tenda!.heal + 2); expect(g.s.wounded).toBeUndefined()
    expect(g.s.units.find(o => o.owner === 0 && o.kind === 'spadaccino')!.kills).toBe(4)
  })
  it('meno letti e meno strada dell’ospedale', () => {
    const { g, x, y, put, men } = field(), Y = y - 44; put('tenda', x, Y); run(g, 1); g.random = () => .3
    const [far] = men('lanciere', 1, x, Y + WARD.tenda!.reach + 4), near = men('lanciere', 6, x + 5, Y); for (const u of [far, ...near]) u.hp = 0
    run(g, .1); expect(g.s.wounded!.length).toBe(6); run(g, 30); expect(g.s.wounded!.filter(w => w.bed !== undefined || w.by).length).toBe(WARD.tenda!.beds)
  })
})

describe('briganti sulle strade', () => {
  const road = () => { const f = field(), { g, x, y, east } = f, den = settle(g, x + 24 * east, y + 6); return { ...f, den } }
  it('un covo nasce da sé, lontano dalle rocche, e non quando il mondo è fermo', () => {
    const { g } = field(); expect(lawless(g)).toBe(true); g.s.denAt = 0; run(g, 2.2)
    const d = g.s.dens![0]; expect(gang(g, d).length).toBe(DEN.men)
    for (const k of g.s.buildings) if (k.kind === 'rocca') expect(Math.hypot(k.x - d.x, k.y - d.y)).toBeGreaterThanOrEqual(DEN.away)
    expect(g.buildError('casa', d.x, d.y, 0)).toBeTruthy()
    const h = new Game(undefined, 'normale'); h.s.denAt = 0; run(h, 3); expect(h.s.dens).toBeUndefined()
  })
  it('assaltano una carovana di passaggio e si tengono il carico', () => {
    const { g, x, y, east, den, men, me } = road(), [cart] = men('carovana', 1, den.x, den.y + 14)
    cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 80, laden: true, wait: 1e9 }
    const before = den.gold; void x; void y; void east
    for (let i = 0; i < 90 && cart.hp > 0; i++) run(g, 1)
    expect(cart.hp).toBeLessThanOrEqual(0); run(g, .1); expect(g.s.dens![0].gold).toBeGreaterThan(before + 20); expect(me.note!.text).toMatch(/briganti/)
    run(g, 40); for (const u of gang(g, g.s.dens![0])) expect(Math.hypot(u.x - den.x, u.y - den.y)).toBeLessThan(9)
  })
  it('vicino a una locanda aperta non osano', () => {
    const { g, den, men, put } = road(), [cart] = men('carovana', 1, den.x, den.y + 14); put('locanda', den.x + 4, den.y + 15)
    cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 80, laden: true, wait: 1e9 }
    run(g, 25); expect(cart.hp).toBe(UNITS.carovana.hp)
  })
  it('battuta la banda, chi tiene la grotta si prende il bottino', () => {
    const { g, den, men, me } = road(); for (const u of gang(g, den)) u.hp = 0
    run(g, .1); den.next = 1e9; me.tax = 0; men('spadaccino', 3, den.x - 1, den.y + 3); const oro = me.res.oro
    run(g, DEN.hold + 5); expect(g.s.dens!.length).toBe(0); expect(me.res.oro).toBeGreaterThan(oro + DEN.gold - 5)
    expect(g.s.stats[0].dens).toBe(1); expect(g.landmarks.has(idx(den.x, den.y))).toBe(false)
  })
})

describe('locande di posta', () => {
  const trip = (inn: boolean) => {
    const f = field(), { g, x, y, put, me } = f, shop = put('mercato', x, y); if (inn) put('locanda', x + 2, y - 27)
    g.s.sites = [{ x, y: y - 54, kind: 'villaggio', owner: -2, by: -2, grip: 0 }] as any; run(g, 1); me.tax = 0
    const err = g.command(0, { k: 'deed', v: 'carovana', x: shop.x, y: shop.y } as any), oro = me.res.oro
    let t = 0; while (g.s.units.some(u => u.trip) && t++ < 300) run(g, 1)
    return { err, t, gain: me.res.oro - oro }
  }
  it('cavalli freschi: si torna prima, e con più oro', () => {
    const a = trip(false), b = trip(true); expect(a.err).toBeNull(); expect(b.err).toBeNull()
    expect(b.t).toBeLessThan(a.t - 5); expect(b.gain).toBeGreaterThan(a.gain + INN.gold)
  })
})

describe('gara della fiera', () => {
  const fair = () => {
    const f = field(), { g, x, y, put, men } = f; put('taverna', x, y); for (const i of [0, 3, 6]) put('casa', x + i, y + 4); men('arciere', 2, x - 6, y); men('spadaccino', 2, x - 6, y + 3)
    g.s.famine = undefined; g.random = () => .5; run(g, 3); g.s.time = SEASON_TIME + 11; run(g, 4); return f
  }
  it('si paga, si risponde ai segni e chi vince prende premio e grado', () => {
    const { g, me } = fair(), hero = entrants(g, 0, 'arco')[0]; expect(hero.kind).toBe('arciere')
    me.tax = 0; const oro = me.res.oro; expect(g.command(0, { k: 'match', v: 'arco', hero: hero.id, to: 0 })).toBeNull(); expect(me.res.oro).toBe(oro - FIELDERS.arco[0].fee)
    expect(g.command(0, { k: 'match', v: 'arco', hero: hero.id, to: 0 })).toBeTruthy()
    const rank = g.rank(hero); let n = 0
    for (let i = 0; i < 400 && me.contest?.step !== 'fine'; i++) { const c = me.contest!; if (c.step === 'mossa') { let luck = [.9, .2]; g.random = () => luck.shift() ?? .5; expect(g.command(0, { k: 'move', v: PLAYS.arco.signs[c.sign].right })).toBeNull(); g.random = () => .5; n++ } run(g, .2) }
    expect(n).toBeGreaterThanOrEqual(MATCH.runs); expect(me.contest!.won).toBe(true); expect(g.rank(hero)).toBe(rank + 1); expect(g.s.stats[0].contests).toBe(1)
    run(g, MATCH.rest + 1); expect(me.contest).toBeUndefined(); expect(g.command(0, { k: 'match', v: 'lotta', hero: hero.id, to: 0 })).toBeTruthy()
  })
  it('la mossa giusta conta', () => {
    const { g, me } = fair(), hero = entrants(g, 0, 'lotta')[0]; let a = 7919; g.random = () => (a = a * 16807 % 2147483647) / 2147483647
    const wins = (right: boolean) => {
      let w = 0
      for (let n = 0; n < 60; n++) {
        delete me.contest; delete me.bazaar!.played; delete hero.kills; me.res.oro = 500
        expect(g.command(0, { k: 'match', v: 'lotta', hero: hero.id, to: 1 })).toBeNull()
        while (me.contest!.step !== 'fine') { const c = me.contest!; g.command(0, { k: 'move', v: PLAYS.lotta.signs[right ? c.sign : (c.sign + 1) % 3].right }); c.until = 0; tickContest(g, 0) }
        w += +!!me.contest!.won
      }
      return w
    }
    const good = wins(true), bad = wins(false); expect(good).toBeGreaterThan(36); expect(bad).toBeLessThan(24)
  })
})

describe('assedio notturno', () => {
  const siege = () => { const f = field(); nightfall(f.g); return f }
  it('di giorno non si striscia; di notte si è visti solo da vicino, e con le torce da più lontano', () => {
    const day = field(), [a] = day.men('spadaccino', 1, day.x, day.y); expect(day.g.command(0, { k: 'sneak', ids: [a.id], on: true })).toMatch(/buio/)
    const { g, x, y, men, put } = siege(), [u] = men('spadaccino', 1, x, y); g.s.time = 100
    for (let i = 0; i < 5; i++) put('muro', x + 7, y - 2 + i, 1)
    const [guard] = men('arciere', 1, x + 7, y, 1); guard.goal = null; g.tick(.05)
    expect(g.wallAt(guard.tile, 1)).toBeTruthy(); expect(g.command(0, { k: 'sneak', ids: [u.id], on: true })).toBeNull()
    expect(ear(g, guard)).toBe(NIGHT.wall); expect(g.hidden(u, 1)).toBe(true)
    expect(g.command(1, { k: 'lights', on: true })).toBeNull(); expect(ear(g, guard)).toBe(NIGHT.torch); expect(g.hidden(u, 1)).toBe(false)
  })
  it('sotto un muro poco guardato si lanciano i rampini, che dopo un po’ cedono', () => {
    const { g, x, y, men, put } = siege(), wall = [0, 1, 2, 3, 4, 5, 6].map(i => put('muro', x + 7, y - 3 + i, 1))[3], [u] = men('spadaccino', 1, x, y); g.s.time = 100
    g.command(0, { k: 'sneak', ids: [u.id], on: true }); g.command(0, { k: 'order', ids: [u.id], x: wall.x, y: wall.y } as any)
    for (let i = 0; i < 60 && !g.s.buildings.some(b => b.ropes); i++) run(g, .5)
    const up = g.s.buildings.find(b => b.ropes)!; expect(up).toBeTruthy(); expect(up.ramp).toBe(true); expect(up.hp).toBe(wall.hp)
    g.command(0, { k: 'stop', ids: [u.id] } as any); run(g, NIGHT.ropes + 3); expect(g.s.buildings.some(b => b.ropes || b.ramp)).toBe(false)
  })
  it('chi viene scoperto non è più nascosto, e le due parti lo sanno', () => {
    const { g, x, y, men, me } = siege(), [u] = men('spadaccino', 1, x, y); g.s.time = 100; g.command(0, { k: 'sneak', ids: [u.id], on: true })
    const [foe] = men('lanciere', 1, x + 2, y, 1); foe.cd = u.cd = 1e9; run(g, 2.5); expect(u.sneak).toBeUndefined(); expect(me.note!.text).toMatch(/scoperti|sentinelle/)
  })
  it('la sortita esce, guasta la macchina e rientra', () => {
    const { g, keep, east, men, me } = siege(); g.s.time = 100
    expect(forayError(g, 0)).toMatch(/Nessuna macchina/)
    const [cat] = men('catapulta', 1, keep.x + 24 * east, keep.y + 2, 1); g.stop([cat.id], 1); men('spadaccino', 5, keep.x + 5, keep.y + 5)
    expect(g.command(0, { k: 'foray' })).toBeNull(); expect(g.s.units.filter(u => u.sneak).length).toBe(5); expect(g.command(0, { k: 'foray' })).toBeTruthy()
    for (let i = 0; i < 80 && cat.hp > 0 && cat.owner === 1; i++) run(g, 1)
    // rotta, oppure presa
    expect(cat.hp <= 0 || cat.owner === 0).toBe(true); run(g, 3); expect(me.foray).toBeUndefined(); expect(g.s.units.some(u => u.sneak)).toBe(false)
  })
  it('le torce consumano legno e si spengono quando finisce', () => {
    const { g, x, y, put, me } = siege(); for (let i = 0; i < 40; i++) put('muro', x + i % 10, y + 10 + (i / 10 | 0)); me.res.legno = 12
    expect(g.command(0, { k: 'lights', on: true })).toBeNull(); run(g, 10); expect(me.res.legno).toBeLessThan(12); me.res.legno = .1; run(g, 5); expect(me.lights).toBeUndefined()
  })
  it('un signore astuto manda i suoi sotto il muro meno guardato', () => {
    const { g, keep, east, men, put } = siege(), bot = g.s.bots![0]; g.s.time = 900
    for (let i = -8; i <= 8; i++) put('muro', keep.x + 14 * east, keep.y + i, 0)
    const at = { x: keep.x + 26 * east, y: keep.y }, own = men('spadaccino', 18, at.x, at.y, 1); men('arciere', 2, keep.x + 14 * east, keep.y + 6)
    for (const u of own) u.fought = -99
    bot.prey = 0; bot.camp = { x: at.x, y: at.y, at: [keep.x + 14 * east, keep.y], step: 1, until: 1e9, men: 18 } as any; bot.think = 0; bot.attack = 1e9
    let crept = false; run(g, 12, () => { crept ||= !!bot.creep && own.some(u => u.sneak) }); expect(crept).toBe(true)
  })
})
