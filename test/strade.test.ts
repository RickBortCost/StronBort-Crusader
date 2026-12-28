/** Capibanda, caselli, campioni ospiti, parola d'ordine e cani da guardia. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BKind, BOUNTY, BUILDINGS, DEN, DOG, MAP, NIGHT, Res, ROADS, SEASON_TIME, SPY, UKind, UNITS, WORD } from '../src/data'
import { gang, settle } from '../src/briganti'
import { bounty, bribe, CHIEFS } from '../src/taglie'
import { takings, watch } from '../src/strade'
import { alert, dogs } from '../src/cani'
import { ear } from '../src/notte'
import { entrants, FIELDERS, field as rivals, GUEST } from '../src/gara'

const run = (g: Game, s: number, each?: () => void) => { for (let i = 0; i < s * 20; i++) { g.tick(.05); each?.() } }
const field = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lords: ['volpe'], rules: { war: true, world: true, tactics: true } } as any)
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  g.terrain.fill('erba'); delete g.s.sites; g.s.denAt = 1e9
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore'); g.s.folk = []; g.reindex()
  const keep = g.s.buildings.find(b => b.owner === 0)!, foe = g.s.buildings.find(b => b.owner === 1)!, east = keep.x < MAP / 2 ? 1 : -1
  const put = (kind: BKind, x: number, y: number, owner = 0) => { g.s.buildings.push({ id: g.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner }); g.reindex(); return g.s.buildings.at(-1)! }
  const men = (kind: UKind, n: number, x: number, y: number, owner = 0) => Array.from({ length: n }, (_, i) => g.spawn(kind, x + i % 4, y + (i >> 2), owner))
  return { g, keep, foe, east, x: keep.x + 12 * east, y: keep.y + 8, put, men, me: g.s.players[0], you: g.s.players[1] }
}
const nightfall = (g: Game) => { let now = g.sky; Object.defineProperty(g, 'sky', { get: () => ({ ...now, dark: 1, rain: 0 }), set: v => { now = v } }) }

describe('capibanda e taglie', () => {
  const lair = () => { const f = field(), den = settle(f.g, f.x + 24 * f.east, f.y + 6); return { ...f, den } }
  const caught = () => { const f = lair(), { g, den, men, me } = f; for (const u of gang(g, den)) u.hp = 0; run(g, .1); den.next = 1e9; me.tax = 0; men('spadaccino', 3, den.x - 1, den.y + 3); for (let i = 0; i < 40 && !me.captive; i++) run(g, .5); return f }
  it('ogni covo ha un capo diverso, più forte degli altri', () => {
    const { g, den, x, y, east } = lair(), two = settle(g, x + 24 * east, y + 40), boss = g.s.units.find(u => u.den === den.id && u.boss !== undefined)!
    expect(gang(g, den).length).toBe(DEN.men); expect(boss.boss).toBe(den.chief); expect(boss.kind).toBe(CHIEFS[den.chief!].kind); expect(g.rank(boss)).toBeGreaterThan(0); expect(two.chief).not.toBe(den.chief)
    const low = bounty(den); den.robbed = 200; expect(bounty(den)).toBeGreaterThan(low); den.robbed = 1e6; expect(bounty(den)).toBe(BOUNTY.top)
  })
  it('preso il covo il capo è prigioniero, e vale la taglia', () => {
    const { g, me } = caught(), price = me.captive!.price, oro = me.res.oro; expect(price).toBeGreaterThanOrEqual(BOUNTY.base)
    expect(g.command(0, { k: 'judge', v: 'taglia' })).toBeNull(); expect(me.res.oro).toBe(oro + price); expect(me.captive).toBeUndefined(); expect(g.command(0, { k: 'judge', v: 'taglia' })).toBeTruthy()
  })
  it('assoldato combatte per voi, a paga', () => {
    const { g, me } = caught(), chief = me.captive!.chief, oro = me.res.oro; expect(g.command(0, { k: 'judge', v: 'assolda' })).toBeNull()
    const his = g.s.units.filter(u => u.owner === 0 && u.hired); expect(his.length).toBe(1 + BOUNTY.men); expect(his.some(u => u.boss === chief)).toBe(true); expect(me.res.oro).toBe(oro - BOUNTY.hire)
  })
  it('se giura, o se lo si paga, le vostre carovane passano; le altre no', () => {
    for (const how of ['giura', 'paga', 'niente']) {
      const { g, den, men, me } = lair(), [cart] = men('carovana', 1, den.x, den.y + 14); cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 80, laden: true, wait: 1e9 }
      if (how === 'giura') { me.captive = { chief: 7, price: 60, until: 1e9 }; expect(g.command(0, { k: 'judge', v: 'giura' })).toBeNull() }
      if (how === 'paga') { const oro = me.res.oro, due = bribe(g, den); expect(g.command(0, { k: 'bribe', den: den.id })).toBeNull(); expect(me.res.oro).toBe(oro - due); expect(g.command(0, { k: 'bribe', den: den.id })).toMatch(/soldo/) }
      run(g, 40); if (how === 'niente') expect(cart.hp).toBeLessThan(UNITS.carovana.hp); else expect(cart.hp).toBe(UNITS.carovana.hp)
    }
  })
  it('chi li paga prende metà del bottino altrui', () => {
    const { g, den, men, me } = lair(), [cart] = men('carovana', 1, den.x, den.y + 14, 1); cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 80, laden: true, wait: 1e9 }
    g.command(0, { k: 'bribe', den: den.id }); me.tax = 0; const oro = me.res.oro
    for (let i = 0; i < 90 && g.s.units.includes(cart); i++) run(g, 1)
    expect(g.s.units.includes(cart)).toBe(false); expect(me.res.oro).toBeGreaterThanOrEqual(oro + 15); expect(den.robbed).toBeGreaterThan(0)
  })
  it('chi non decide lo consegna', () => { const { g, me } = caught(); run(g, BOUNTY.wait + 3); expect(me.captive).toBeUndefined() })
})

describe('caselli e pattuglie', () => {
  it('solo lontano dalle rocche, e non due vicini', () => {
    const { g, keep, x, y, east } = field(); expect(g.buildError('casello', keep.x + 6 * east, keep.y, 0)).toMatch(/strada/)
    expect(g.build('casello', x + 8 * east, y, 0)).toBe(true); expect(g.buildError('casello', x + 13 * east, y + 1, 0)).toMatch(/casello/)
  })
  it('la pattuglia rende sicura la strada, e la strada sicura rende', () => {
    const { g, x, y, east, put, men } = field(), b = put('casello', x + 8 * east, y); run(g, 30); const idle = b.safe!, poor = takings(g, b); expect(idle).toBeLessThan(ROADS.start)
    expect(g.command(0, { k: 'watch', x: b.x, y: b.y })).toMatch(/soldato/); men('lanciere', 5, x, y)
    expect(g.command(0, { k: 'watch', x: b.x, y: b.y })).toBeNull(); expect(watch(g, b).length).toBe(ROADS.men)
    run(g, 60); expect(b.safe!).toBeGreaterThan(idle + .2); expect(takings(g, b)).toBeGreaterThan(poor); expect(b.took!).toBeGreaterThan(3); expect(watch(g, b).length).toBe(ROADS.men)
    expect(g.command(0, { k: 'watch', x: b.x, y: b.y })).toBeNull(); expect(watch(g, b).length).toBe(0)
  })
  it('una carovana straniera paga una volta, secondo la tariffa', () => {
    const { g, x, y, east, put, men, me } = field(), b = put('casello', x + 8 * east, y); me.rules = { ...me.rules, pedaggio: 2 }
    const [cart] = men('carovana', 1, b.x, b.y + 4, 1); cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 80, laden: true, wait: 1e9 }
    run(g, 6); expect(cart.trip!.gold).toBe(80 - ROADS.toll[2]); expect(cart.trip!.paid).toEqual([b.id]); expect(me.note!.text).toMatch(/pedaggio/)
  })
  it('dove la strada è sicura i briganti non osano', () => {
    const { g, x, y, east, put, men } = field(), den = settle(g, x + 24 * east, y + 6), b = put('casello', den.x + 3, den.y + 17), [cart] = men('carovana', 1, den.x, den.y + 15); cart.trip = { to: cart.tile, home: cart.tile, name: 'x', gold: 80, laden: true, wait: 1e9 }
    run(g, 20, () => { b.safe = .9 }); expect(cart.hp).toBe(UNITS.carovana.hp)
  })
})

describe('signori in gara', () => {
  const fair = () => {
    const f = field(), { g, x, y, put, men, foe } = f; put('taverna', x, y); for (const i of [0, 3, 6]) put('casa', x + i, y + 4); men('arciere', 2, x - 6, y); men('arciere', 1, foe.x + 5, foe.y + 5, 1)[0].kills = 9
    g.random = () => .5; run(g, 3); g.s.time = SEASON_TIME + 11; run(g, 4); return f
  }
  it('arriva il campione del vicino, col suo grado e il suo premio', () => {
    const { g } = fair(), all = rivals(g, 0, 'arco'); expect(all.length).toBe(4); expect(all[3].guest).toBe(1); expect(all[3].prize).toBe(GUEST.prize); expect(all[3].skill).toBeGreaterThan(FIELDERS.arco[0].skill)
    g.s.units = g.s.units.filter(u => u.owner !== 1 || u.kind === 'signore'); expect(rivals(g, 0, 'arco').length).toBe(3)
  })
  it('chi perde ha l’animo a terra', () => {
    for (const mine of [true, false]) {
      const { g, me, you } = fair(), hero = entrants(g, 0, 'arco')[0]; expect(g.command(0, { k: 'match', v: 'arco', hero: hero.id, to: 3 })).toBeNull(); expect(me.contest!.guest).toBe(1)
      for (let i = 0; i < 200 && me.contest?.step !== 'fine'; i++) { const c = me.contest!; if (mine) { c.mine = 99 } else c.theirs = 99; run(g, .5) }
      expect(me.contest!.won).toBe(mine); expect((mine ? you : me).moods!.some(m => /battuto/.test(m.name))).toBe(true)
    }
  })
})

describe('parola d’ordine', () => {
  const stolen = () => { const f = field(), { g, me, foe, put, men } = f; nightfall(g); g.s.pacts = []; const gate = put('porta', foe.x - 6 * -f.east, foe.y + 1, 1); me.word = { to: 1, until: g.s.time + WORD.lasts }; const [u] = men('spadaccino', 1, gate.x + 4 * -f.east, gate.y); return { ...f, gate, u } }
  it('una spia la ruba, se torna', () => {
    const { g, me, put, foe, keep } = field(); g.s.pacts = []; g.random = () => .99; put('taverna', keep.x + 6, keep.y); expect(g.command(0, { k: 'spy', to: 1, v: 'parola' })).toMatch(/porte/)
    put('porta', foe.x + 6, foe.y, 1); expect(g.command(0, { k: 'spy', to: 1, v: 'parola' })).toBeNull(); run(g, SPY.time + 2); expect(me.word?.to).toBe(1)
  })
  it('di notte apre la porta, una volta sola', () => {
    const { g, me, gate, u } = stolen(); expect(g.command(0, { k: 'speak', ids: [u.id] })).toBeNull(); expect(gate.ajar).toBeGreaterThan(g.s.time); expect(me.word).toBeUndefined(); expect(g.command(0, { k: 'speak', ids: [u.id] })).toBeTruthy()
    const { g: h, gate: far, u: v } = stolen(); v.x = far.x - 30; expect(h.command(0, { k: 'speak', ids: [v.id] })).toMatch(/Avvicinatevi/)
  })
  it('cambiata, quella rubata non vale più', () => {
    const { g, me, you, u } = stolen(), oro = you.res.oro; expect(g.command(1, { k: 'word' })).toBeNull(); expect(you.res.oro).toBe(oro - WORD.cost); expect(me.word).toBeUndefined(); expect(g.command(0, { k: 'speak', ids: [u.id] })).toMatch(/parola/); expect(g.command(1, { k: 'word' })).toMatch(/ancora/)
  })
  it('il computer che la sa manda qualcuno alla porta', () => {
    const { g, me, you, keep, east, put, men } = field(); nightfall(g); g.s.pacts = []; g.terrain.fill('erba'); const gx = keep.x + 8 * east, gate = put('porta', gx, keep.y, 0); for (const i of [-3, -2, -1, 1, 2, 3]) put('muro', gx, keep.y + i, 0)
    const tx = gx + 14 * east; men('spadaccino', 14, tx, keep.y, 1); you.word = { to: 0, until: g.s.time + 1e4 }; void me; g.s.difficulty = 'difficile'
    const bot = g.s.bots![0]; Object.assign(bot, { think: 0, camp: { x: tx, y: keep.y, at: [gx, keep.y], step: 0, until: g.s.time + 400, tries: 0 }, prey: 0, creepAt: 0, attack: 1e9 })
    let open = false; for (let i = 0; i < 90 && !open; i++) { run(g, 1); open = (gate.ajar ?? 0) > g.s.time } expect(open).toBe(true)
  })
  it('chi la sa insospettisce meno', () => { const { g, men, foe, me } = stolen(), [guard] = men('lanciere', 1, foe.x + 5, foe.y + 5, 1), near = ear(g, guard, 0); delete me.word; expect(ear(g, guard, 0)).toBeGreaterThan(near); expect(ear(g, guard)).toBe(NIGHT.post) })
})

describe('cani da guardia', () => {
  const yard = () => { const f = field(), { g, x, y, put } = f; nightfall(g); g.s.pacts = []; const b = put('canile', x, y); put('muro', x + 3, y); run(g, 1); let a = 7919; g.random = () => (a = a * 16807 % 2147483647) / 2147483647; return { ...f, b } }
  it('due per canile, e girano', () => {
    const { g, b } = yard(); expect(dogs(g).length).toBe(DOG.men); const far = new Set<string>(); run(g, 40, () => dogs(g).forEach(d => far.add(`${Math.round(d.x)},${Math.round(d.y)}`))); expect(far.size).toBeGreaterThan(6)
    for (const d of dogs(g)) expect(Math.hypot(d.x - b.x, d.y - b.y)).toBeLessThan(DOG.round + 8)
  })
  it('stanano chi striscia dove nessuna sentinella sente', () => {
    const { g, men, x, y } = yard(), [u] = men('spadaccino', 1, x + 6, y + 6, 1); u.sneak = true; expect(g.hidden(u, 0)).toBe(true)
    for (let i = 0; i < 90 && u.sneak; i++) run(g, 1); expect(u.sneak).toBeUndefined(); expect(g.hidden(u, 0)).toBe(false); expect(g.s.players[0].note!.text).toMatch(/cani/)
  })
  it('la carne li distrae per un po’', () => {
    const { g, men, x, y, you } = yard(), [u] = men('spadaccino', 1, x + 6, y + 6, 1); u.sneak = true
    const pane = you.res.pane; expect(g.command(1, { k: 'bait', ids: [u.id] })).toBeNull(); expect(you.res.pane).toBe(pane - DOG.meat); run(g, 12); expect(u.sneak).toBe(true); expect(dogs(g).some(d => alert(g, d))).toBe(false)
    expect(g.command(1, { k: 'bait', ids: [u.id] })).toMatch(/cane/); for (let i = 0; i < 90 && u.sneak; i++) run(g, 1); expect(u.sneak).toBeUndefined()
  })
})
