/** Diplomazia tra rivali, giostra, città che scelgono da che parte stare, ed edifici alleggeriti senza perdite. */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Res, RANKS } from '../src/data'
import { Game } from '../src/game'
import { BOND, bondText, closest, plotting, sow, sowError } from '../src/intrigue'
import { AIMS3, Aim3, GUARDS, Guard, JOUST, RIVALS, champions, enter, riders, strike, tickJoust, worth } from '../src/joust'
import { HOME, TOWN, abandon, appease, faithOf, handle, newMarch, settle, welcome } from '../src/province'
import { knit, loose, spread, unknit } from '../src/tre/knit'
import { keepOf, talk } from '../src/world'

const war = (lords = ['volpe', 'corvo'], over: object = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lords, rules: { war: true, world: true, tactics: true }, ...over } as any)
  g.random = () => .5
  for (const b of g.s.bots!) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 500 }
  return g
}
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(.05) }

describe('rivali tra loro', () => {
  it('solo dove i signori sono almeno due, e mai nella campagna', () => {
    expect(plotting(war())).toBe(true)
    expect(plotting(war(['ferro']))).toBe(false)
    expect(plotting(war(undefined, { mission: 7 }))).toBe(false)
    const g = war(); run(g, 3)
    expect(g.s.bonds).toHaveLength(1)
    expect(bondText(g.s.bonds![0])).toBeTruthy()
  })
  it('un legame rovinato diventa guerra, e finisce', () => {
    const g = war(); g.s.time = 300; run(g, 3)
    expect(g.hostile(1, 2)).toBe(false)
    g.s.bonds![0].v = -90; g.s.bonds![0].base = -90; run(g, 13)
    expect(g.s.bonds![0].state).toBe('guerra')
    expect(g.hostile(1, 2)).toBe(true); expect(g.hostile(0, 1)).toBe(true)
    expect(g.s.players[0].note?.text).toMatch('in guerra tra loro')
    g.s.bonds![0].base = 0; g.s.time += BOND.war; run(g, 13)
    expect(g.s.bonds![0].state).toBeUndefined()
    expect(g.hostile(1, 2)).toBe(false)
    expect(g.s.sides).toEqual({})
  })
  it('da una guerra tra rivali si esce lo stesso con un vincitore', () => {
    const g = war(); g.s.time = 300; run(g, 3); g.s.bonds![0].v = g.s.bonds![0].base = -90; run(g, 13)
    g.remove(keepOf(g, 0)!)
    expect(g.s.over).toBe('vittoria'); expect(g.s.winner).not.toBe(g.team(0))
    const h = war(); h.s.time = 300; run(h, 3); h.s.bonds![0].v = h.s.bonds![0].base = -90; run(h, 13)
    h.remove(keepOf(h, 1)!); expect(h.s.over).toBeNull(); run(h, 3); expect(h.s.bonds).toEqual([])
    h.remove(keepOf(h, 2)!); expect(h.s.winner).toBe(h.team(0))
  })
  it('chi va d’accordo si allea e marcia lo stesso giorno', () => {
    const g = war(); g.s.time = 300; run(g, 3)
    g.s.bots![0].attack = 40; g.s.bots![1].attack = 200
    g.s.bonds![0].v = g.s.bonds![0].base = 90; run(g, 13)
    expect(g.s.bonds![0].state).toBe('lega')
    expect(g.s.bots![0].attack).toBeCloseTo(g.s.bots![1].attack)
  })
  it('la zizzania costa, raffredda, e può essere scoperta', () => {
    const g = war(); run(g, 3)
    const was = closest(g, 1)!.v
    expect(g.command(0, { k: 'talk', to: 1, v: 'zizzania' })).toBeNull()
    expect(closest(g, 1)!.v).toBe(was + BOND.sown); expect(g.s.players[0].res.oro).toBeLessThan(500)
    expect(sowError(g, 0, 1)).toMatch('messi')
    g.s.players[0].talk = 0; g.random = () => 0
    expect(sow(g, 0, 2)).toBeNull(); expect(closest(g, 1)!.v).toBe(was + BOND.sown + BOND.caught)
    expect(sowError(war(['ferro']), 0, 1)).toBeTruthy()
  })
  it('chi combatte al vostro fianco non si perde per una lite altrui', () => {
    const g = war(); g.s.time = 300; run(g, 3)
    g.s.pacts = [{ a: 0, b: 1, until: 1e9 }]
    expect(talk(g, 0, 1, 'aiuto')).toBeNull()
    expect(g.foes(0, 1)).toBe(false); expect(g.hostile(1, 2)).toBe(true)
  })
})

describe('giostra', () => {
  const field = () => { const g = war(['ferro']); expect(g.build('campo', 22, 37)).toBeTruthy(); for (let i = 0; i < 3; i++) g.spawn(i ? 'lanciere' : 'cavaliere', 24 + i, 46); g.s.units.find(u => u.kind === 'cavaliere')!.kills = RANKS[0]; run(g, 3); return g }
  it('il più esperto a cavallo vale di più', () => {
    const g = field(), men = champions(g, 0)
    expect(men[0].kind).toBe('cavaliere'); expect(worth(g, men[0])).toBeGreaterThan(worth(g, men[1]) + .1)
  })
  it('si paga la posta, si corre tre volte e chi vince incassa', () => {
    const g = field(), hero = champions(g, 0)[0]
    expect(enter(g, 0, 999999, 0, 50)).toBeTruthy(); expect(enter(g, 0, hero.id, 0, 7)).toBeTruthy()
    const gold = g.s.players[0].res.oro
    expect(g.command(0, { k: 'joust', hero: hero.id, to: 1, bet: 50 })).toBeNull()
    expect(g.s.players[0].res.oro).toBeCloseTo(gold - 95, 0)
    const j = g.s.players[0].feast!.joust!, was = hero.kills!
    expect(strike(g, 0, 'scudo')).toBeNull(); expect(strike(g, 0, 'scudo')).toMatch('momento')
    j.last = [9, 0]; run(g, JOUST.run + 1)
    expect(j.won).toBe(true); expect(hero.kills).toBeGreaterThan(was)
    expect(g.s.players[0].res.oro).toBeGreaterThan(gold - 95 + 50 + 50 * RIVALS[1].pays - 2)
    run(g, JOUST.rest + 3); expect(g.s.players[0].feast).toBeUndefined()
  })
  it('chi non risponde corre lo stesso, e se il campione manca si rende la posta', () => {
    const g = field(), hero = champions(g, 0)[0]
    enter(g, 0, hero.id, 0, 100); run(g, JOUST.think + 1)
    expect(g.s.players[0].feast!.joust!.last).toBeTruthy()
    const gold = g.s.players[0].res.oro; hero.hp = 0; run(g, 3)
    expect(g.s.players[0].feast).toBeUndefined(); expect(g.s.players[0].res.oro).toBeGreaterThan(gold + 98)
  })
  it('i cavalieri partono dai capi opposti e si incrociano a metà', () => {
    const j = { hero: 1, to: 0, bet: 0, step: 'corsa', until: JOUST.run, run: 1, mine: 0, theirs: 0, guard: 'alta', hint: 'alta', last: [9, 0] } as const
    const at = (t: number) => riders(j as any, t)
    expect(at(0).map(r => r.x)).toEqual([-1, 1])
    expect(Math.abs(at(JOUST.hit)[0].x)).toBeLessThan(.01); expect(Math.abs(at(JOUST.hit)[1].x)).toBeLessThan(.01)
    expect(at(JOUST.run).map(r => r.x)).toEqual([1, -1]); expect(at(JOUST.run)[1].fall).toBe(1); expect(at(JOUST.run)[0].fall).toBe(0)
  })
  it('ascoltare gli scudieri conviene, puntare a caso no', () => {
    let seed = 7; const dice = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const bare = Object.fromEntries((Object.keys(AIMS3) as Aim3[]).map(a => [AIMS3[a].bare, a])) as Record<Guard, Aim3>, all = Object.keys(AIMS3) as Aim3[]
    const g = field(), hero = champions(g, 0)[0], me = g.s.players[0], tables: string[] = []
    const earn = (to: number, wise: boolean) => {
      let sum = 0, n = 500
      for (let i = 0; i < n; i++) {
        delete me.feast; me.feastBack = 0; me.res.oro = 1000; me.res.pane = 500; hero.kills = RANKS[0]; hero.hp = 200; g.random = dice
        for (const u of g.s.units) if (u !== hero && u.owner === 0) u.kills = 0
        if (enter(g, 0, hero.id, to, 100)) throw new Error('non entra')
        const j = me.feast!.joust!
        for (let k = 0; k < 6 && j.step !== 'fine'; k++) { strike(g, 0, wise ? bare[j.hint] : all[Math.floor(dice() * 3)]); j.until = 0; tickJoust(g, 0) }
        sum += j.won ? RIVALS[to].pays : j.won === null ? 0 : -1
      }
      return sum / n
    }
    for (const to of [0, 1, 2]) tables.push(`${RIVALS[to].name}: attento ${earn(to, true).toFixed(2)}, a caso ${earn(to, false).toFixed(2)}`)
    if (process.env.MOSTRA) throw new Error(tables.join('\n'))
    expect(earn(0, true)).toBeGreaterThan(earn(0, false) + .1); expect(earn(2, false)).toBeLessThan(.05); expect(earn(1, true)).toBeLessThan(.6)
    expect(Object.keys(GUARDS)).toHaveLength(3)
  })
})

describe('le città e la fama', () => {
  const won = (fame: number, m = newMarch(), id = 'guado', dice = () => .99, win = true) => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', province: id }); g.s.players[0].fame = fame
    return settle(m, g, win, dice)
  }
  it('al giusto si aprono le porte, e chi entra così è amato', () => {
    const m = won(80, newMarch(), 'guado', (() => { const d = [.9, .1, 0]; return () => d.shift() ?? .5 })())
    expect(m.fame).toBe(80); expect(m.gate).toBeTruthy(); expect(m.own).not.toContain(m.gate)
    const next = welcome(m)
    expect(next.own).toContain(m.gate); expect(faithOf(next, m.gate!)).toBe(TOWN.open); expect(next.gate).toBeUndefined()
    const feared = welcome({ ...m, fame: -80 }); expect(faithOf(feared, m.gate!)).toBe(TOWN.fear)
  })
  it('allo sconosciuto non si apre nessuno', () => { expect(won(0, newMarch(), 'guado', () => 0.4).gate).toBeUndefined() })
  it('sotto un crudele le città insorgono, e si possono domare, comprare o perdere', () => {
    const base = { ...newMarch(), own: [HOME, 'colle'], faith: { colle: 34 }, gold: 200 }
    const m = won(-90, base, 'guado', (() => { const d = [.9, .1]; return () => d.shift() ?? .9 })())
    expect(faithOf(m, 'colle')).toBeLessThan(TOWN.revolt); expect(m.unrest).toBe('colle'); expect(m.gate).toBeUndefined()
    const calm = appease({ ...m, gold: 200 }); expect(calm).toMatchObject({ gold: 200 - TOWN.pay, unrest: undefined })
    expect(appease({ ...m, gold: 0 })).toMatch('Oro')
    expect(abandon(m, 'colle').own).toEqual([HOME, 'guado'])
    const quelled = won(-90, m, 'colle'); expect(faithOf(quelled, 'colle')).toBe(TOWN.quelled); expect(quelled.own).toContain('colle')
    expect(won(-90, m, 'colle', () => .99, false).own).not.toContain('colle')
  })
  it('doni e tasse: una volta sola tra due battaglie', () => {
    const m = { ...newMarch(), own: [HOME, 'colle'], gold: 100 }, kind = handle(m, 'colle', 'gift')
    expect(kind).toMatchObject({ gold: 60, fame: 3, faith: { colle: 70 } })
    expect(handle(kind as any, 'colle', 'squeeze')).toMatch('prossima battaglia')
    expect(handle(m, HOME, 'gift')).toBeTruthy(); expect(handle(m, 'colle', 'squeeze')).toMatchObject({ gold: 160, faith: { colle: 15 } })
  })
})

describe('edifici leggeri', () => {
  it('intrecciati e sciolti danno le stesse facce, bit per bit', () => {
    for (const name of ['muro5', 'casa']) {
      const raw = gunzipSync(readFileSync(`public/3d/${name}.rdb`)), a = unknit(new Uint8Array(raw).buffer)
      expect(raw[3]).toBe(52); expect(a.index.length % 3).toBe(0); expect(a.low.length).toBeGreaterThan(0)
      const b = unknit(knit(a).buffer)
      expect(Buffer.compare(spread(a), spread(b))).toBe(0); expect(Buffer.compare(spread(a, a.low), spread(b, b.low))).toBe(0); expect(b.scale).toBe(a.scale)
    }
  })
  it('gli alberi restano nella forma di prima', () => {
    const raw = new Uint8Array(gunzipSync(readFileSync('public/3d/pino0.rdb'))).buffer, m = loose(raw)
    expect(unknit(raw).index).toEqual(m.index); expect(Math.max(...m.index)).toBeLessThan(m.points)
  })
})
