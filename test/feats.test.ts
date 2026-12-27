/** Manovre, duelli, feste e osservazioni dei signori. */
import { describe, expect, it } from 'vitest'
import { LORDS, RANKS, UNITS, UKind } from '../src/data'
import { Game } from '../src/game'
import { DARING, challenge, duelError, lordOf } from '../src/duel'
import { drillError, drillOf, feigning, FORCE, shove } from '../src/manoeuvres'
import { HOLIDAY } from '../src/feasts'
import { bareSide, remark } from '../src/remarks'
import { keepOf } from '../src/world'
import { idx } from '../src/path'

const war = (over: object = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules: { war: true, world: true, tactics: true }, ...over })
  g.random = () => .5
  g.s.bots![0].think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.drillBack = 0; for (const r of Object.keys(p.res) as (keyof typeof p.res)[]) p.res[r] = 500; p.pop = 60 }
  g.s.players[1].drillBack = 1e9
  return g
}
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(.05) }
const squad = (g: Game, kind: UKind, n: number, x: number, y: number, p = 0) => Array.from({ length: n }, (_, i) => g.spawn(kind, x + i % 3, y + Math.floor(i / 3), p))
const ids = (men: { id: number }[]) => men.map(u => u.id)

describe('manovre', () => {
  it('ogni popolo ha la sua', () => {
    expect(drillOf(war(), 0)).toBe('carica')
    expect(drillOf(war({ people: 'nord' }), 0)).toBe('scudi')
    expect(drillOf(war({ people: 'steppa' }), 0)).toBe('fuga')
    expect(drillOf(war({ people: 'ottomani' }), 0)).toBe('mezzaluna')
    for (const l of ['pascia', 'jarl', 'khan'] as const) expect(drillOf(war({ lord: l }), 1)).toBe(drillOf(war({ people: LORDS[l].people }), 0))
  })
  it('la carica vale doppio una volta, spinge indietro e poi si aspetta', () => {
    const g = war(), men = squad(g, 'cavaliere', 3, 58, 62), foe = squad(g, 'lanciere', 1, 64, 62, 1)[0]
    g.tick(.05)
    expect(drillError(g, 0, ids(men.slice(1)))).toMatch('almeno 3')
    expect(g.command(0, { k: 'drill', ids: ids(men) })).toBeNull()
    expect(g.command(0, { k: 'drill', ids: ids(men) })).toMatch('ancora')
    const full = foe.hp
    for (let i = 0; i < 200 && foe.hp === full; i++) g.tick(.05)
    expect(full - foe.hp).toBeGreaterThan(UNITS.cavaliere.dmg * 1.5)
    expect(men.some(u => !u.drill)).toBe(true)
  })
  it('chi è spinto cede la casella solo se dietro è libero', () => {
    const g = war(), a = squad(g, 'cavaliere', 1, 54, 74)[0], b = squad(g, 'arciere', 1, 55, 74, 1)[0]
    g.tick(.05)
    a.x = 54; a.y = b.y = 74; b.x = 55; b.goal = null
    b.x = b.tile % 128; b.y = Math.floor(b.tile / 128); a.x = b.x - 1; a.y = b.y
    const was = b.tile
    shove(g, a, b)
    expect(b.tile).toBe(was + 1)
    const c = squad(g, 'arciere', 1, 70, 90, 1)[0]
    b.x = b.tile % 128; a.x = b.x - 1; c.tile = b.tile + 1; (g as unknown as { taken: Map<number, unknown> }).taken.set(c.tile, c)
    const now = b.tile
    shove(g, a, b)
    expect(b.tile).toBe(now)
  })
  it('sul muro di scudi le frecce fanno poco', () => {
    const hurt = (shields: boolean) => {
      const g = war({ people: 'nord' }), men = squad(g, 'huscarlo', 4, 58, 62)
      g.tick(.05)
      if (shields) expect(g.command(0, { k: 'drill', ids: ids(men) })).toBeNull()
      squad(g, 'arciere', 4, 62, 62, 1)
      const before = men.reduce((n, u) => n + u.hp, 0)
      run(g, 1.2)
      return before - men.reduce((n, u) => n + u.hp, 0)
    }
    expect(hurt(true)).toBeLessThan(hurt(false) * .5)
  })
  it('nella finta fuga ci si allontana, il nemico segue, e poi ci si volta', () => {
    const g = war({ people: 'steppa' }), men = squad(g, 'keshik', 4, 60, 62), foes = squad(g, 'spadaccino', 3, 65, 62, 1)
    g.tick(.05)
    expect(g.command(0, { k: 'drill', ids: ids(men) })).toBeNull()
    run(g, 4)
    expect(men.every(u => feigning(g, u))).toBe(true)
    expect(Math.max(...men.map(u => u.x))).toBeLessThan(57)
    expect(foes[0].x).toBeLessThan(63)
    run(g, FORCE.feign)
    expect(men.some(u => u.drill?.back)).toBe(true)
  })
  it('nella mezzaluna le ali finiscono alle spalle', () => {
    const g = war({ people: 'ottomani' }), men = squad(g, 'sipahi', 9, 54, 60)
    const foe = squad(g, 'bruto', 1, 64, 61, 1)[0]
    foe.owner = 1; foe.hp = 9999
    g.tick(.05)
    expect(g.command(0, { k: 'drill', ids: ids(men) })).toBeNull()
    expect(men.filter(u => u.drill?.wing).length).toBe(6)
    let behind = false
    for (let i = 0; i < 240; i++) { g.tick(.05); behind ||= men.some(u => u.drill?.wing && u.x > foe.x + 1) }
    expect(behind).toBe(true)
  })
  it('le frecce restano piantate negli scudi, poi si tolgono', () => {
    const g = war(), men = squad(g, 'spadaccino', 1, 58, 62)
    const bows = squad(g, 'arciere', 3, 62, 62, 1)
    run(g, 1)
    expect(men[0].stuck).toBeGreaterThan(0)
    for (const b of bows) b.hp = 0
    g.random = () => .01
    run(g, 12)
    expect(men[0].stuck).toBeUndefined()
  })
})

describe('duelli', () => {
  const face = () => {
    const g = war({ lord: 'jarl' })
    g.tick(.05); run(g, 1)
    const a = lordOf(g, 0)!, b = lordOf(g, 1)!, keep = keepOf(g, 1)!
    return { g, a, b, keep }
  }
  const beside = (g: Game, a: { x: number; y: number; tile: number; post: number }, b: { x: number; y: number }) => { a.x = Math.round(b.x) - 8; a.y = Math.round(b.y); a.tile = a.post = idx(a.x, a.y); g.tick(.05) }
  it('serve il signore davanti alle mura', () => {
    const { g, a, b } = face()
    expect(duelError(g, 0, 1)).toMatch('davanti alle loro mura')
    beside(g, a, b)
    expect(duelError(g, 0, 1)).toBeNull()
  })
  it('nessuno s’intromette, e chi perde ci rimette animo e oro ma vive', () => {
    const { g, a, b } = face()
    beside(g, a, b)
    g.random = () => .4
    const bows = squad(g, 'arciere', 4, Math.round(a.x) - 3, Math.round(a.y) + 2)
    b.hp = 150
    expect(challenge(g, 0, 1)).toBeNull()
    expect(g.s.duel).toBeDefined()
    for (let i = 0; i < 20 * 60 && g.s.duel?.step !== 1; i++) g.tick(.05)
    expect(g.s.duel?.step).toBe(1)
    expect(b.hp).toBeGreaterThan(120)   // solo il primo scambio: gli arcieri guardano
    const gold = g.s.players[0].res.oro
    for (let i = 0; i < 20 * 100 && g.s.duel?.step === 1; i++) g.tick(.05)
    expect(g.s.duel?.won).toBe(0)
    expect(b.hp).toBeGreaterThan(0)
    expect(g.s.players[0].res.oro).toBeGreaterThan(gold)
    expect(g.s.players[1].moods?.some(m => m.name === 'Duello perso')).toBe(true)
    expect(bows.every(u => u.hp > 0)).toBe(true)
    run(g, 9)
    expect(g.s.duel).toBeUndefined()
  })
  it('chi rifiuta perde la faccia', () => {
    const g = war({ lord: 'volpe' })
    run(g, 1)
    beside(g, lordOf(g, 0)!, lordOf(g, 1)!)
    g.random = () => .9
    expect(DARING.volpe).toBeLessThan(.2)
    expect(challenge(g, 0, 1)).toBeNull()
    expect(g.s.duel).toBeUndefined()
    expect(g.s.players[1].moods?.some(m => m.name === 'Sfida rifiutata')).toBe(true)
  })
})

describe('vita del castello', () => {
  it('la festa costa, alza l’animo e raduna i popolani', () => {
    const g = war()
    expect(g.command(0, { k: 'feast', v: 'processione' })).toMatch('cappella')
    for (const [k, x, y] of [['cappella', 40, 56], ['casa', 40, 68], ['casa', 44, 68]] as const) expect(g.build(k, x, y)).toBeTruthy()
    run(g, 3)
    expect(g.command(0, { k: 'feast', v: 'processione' })).toBeNull()
    expect(g.command(0, { k: 'feast', v: 'processione' })).toMatch('in corso')
    expect(g.s.players[0].moods?.some(m => m.name === 'Processione')).toBe(true)
    run(g, HOLIDAY.time + 3)
    expect(g.s.players[0].feast).toBeUndefined()
    expect(g.command(0, { k: 'feast', v: 'processione' })).toMatch('Ancora')
  })
  it('il torneo fa veterani, il mercato rende da sé', () => {
    const g = war(), men = squad(g, 'lanciere', 6, 40, 70)
    g.tick(.05)
    expect(g.command(0, { k: 'feast', v: 'torneo' })).toBeNull()
    expect(men.filter(u => u.kills === RANKS[0]).length).toBe(HOLIDAY.men)
    delete g.s.players[0].feast
    expect(g.build('mercato', 40, 54)).toBeTruthy()
    run(g, 2)
    g.s.players[0].fair = 0
    run(g, 3)
    expect(g.s.players[0]).toMatchObject({ feast: { v: 'fiera' } })
  })
})

describe('osservazioni', () => {
  it('nota il lato scoperto, l’oro fermo e la fame', () => {
    const g = war(), keep = keepOf(g, 0)!
    expect(bareSide(g, 0)).toBe(false)
    for (let i = -3; i < 4; i++) for (const [x, y] of [[keep.x + 1 + i, keep.y - 9], [keep.x + 1 + i, keep.y + 11], [keep.x - 9, keep.y + 1 + i]]) g.build('muro', x, y)
    expect(bareSide(g, 0)).toBe(true)
    g.s.time = 301
    expect(remark(g, 0)).toBe('nudo')
    g.s.players[0].res.pane = 0
    expect(remark(g, 0)).toBe('fame')
  })
  it('dice ogni cosa una volta sola', () => {
    const g = war()
    g.s.time = 200; g.s.players[0].res.oro = 2000; g.s.players[0].res.pane = 500
    run(g, 3)
    const n = g.s.say?.n
    expect(g.s.bots![0].told?.forziere).toBe(0)
    g.s.hushed = 0
    run(g, 4)
    expect(g.s.say?.n).toBe(n)
  })
})
