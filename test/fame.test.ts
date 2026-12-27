/** Fama del signore, e avversari che imparano. */
import { describe, expect, it, vi } from 'vitest'
import { Res } from '../src/data'
import { Game } from '../src/game'
import { epithet, FAME, fameOf, mercy, renown } from '../src/fame'
import { carriedFame, keepFame } from '../src/records'
import { remark } from '../src/remarks'
import { feint } from '../src/bot'
import { FOURTH_ARMY, furnish, startTutorial, tutorial } from '../src/tutorial'
import { keepOf, talk, truce } from '../src/world'

const war = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules: { war: true, world: true, tactics: true } })
  g.random = () => .5; g.s.bots![0].think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 500 }
  return g
}
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(.05) }

describe('fama', () => {
  it('sale e scende con le scelte, resta nei limiti e col tempo sbiadisce', () => {
    const g = war()
    for (let i = 0; i < 9; i++) renown(g, 0, 'piazza')
    expect(fameOf(g, 0)).toBe(-FAME.most)
    expect(epithet(-100)).toBe('il Crudele'); expect(epithet(70)).toBe('il Giusto'); expect(epithet(0)).toBe('')
    run(g, 40)
    expect(fameOf(g, 0)).toBeGreaterThan(-FAME.most)
    expect(g.mood(0).find(([n]) => n === 'Fama')![1]).toBeLessThan(0)
  })
  it('al giusto la gente arriva prima e la tregua riesce meglio', () => {
    const arrivals = (fame: number) => { const g = war(); g.s.players[0].fame = fame; g.s.players[0].pop = 2; g.s.players[0].morale = 80; run(g, 8); return g.s.players[0].pop }
    expect(arrivals(100)).toBeGreaterThan(arrivals(0)); expect(arrivals(0)).toBeGreaterThan(arrivals(-100))
    const peace = (fame: number) => { const g = war(); for (let i = 0; i < 5; i++) g.spawn('lanciere', 40 + i, 70, 0); for (let i = 0; i < 9; i++) g.spawn('lanciere', 90 + i, 70, 1); g.s.players[0].fame = fame; talk(g, 0, 1, 'tregua'); return !!truce(g, 0, 1) }
    expect(peace(100)).toBe(true); expect(peace(-100)).toBe(false)
  })
  it('chi rompe la parola la paga, e i signori lo notano', () => {
    const g = war()
    talk(g, 0, 1, 'tributo'); talk(g, 0, 1, 'rompi'); 
    expect(fameOf(g, 0)).toBeLessThan(-20)
    g.s.players[0].fame = -50; g.s.time = 200; g.s.players[0].res.oro = 100
    expect(remark(g, 0)).toBe('crudele')
    g.s.players[0].fame = 50
    expect(remark(g, 0)).toBe('giusto')
  })
})
describe('quarta lezione', () => {
  it('ha il borgo pronto e si completa passo per passo', () => {
    const g = new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, rules: { war: true, world: true, tactics: true }, army: Object.entries(FOURTH_ARMY).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind: kind as 'cavaliere', kills: 0 }))) })
    furnish(g); startTutorial(g)
    const at = () => Number(/^\d+/.exec(tutorial(g, 0)?.text ?? '99')![0]), of = (kind: string) => g.s.buildings.find(b => b.kind === kind && b.owner === 0)!
    for (const kind of ['granaio', 'taverna', 'prigione', 'cappella']) expect(of(kind), kind).toBeTruthy()
    run(g, 12)
    expect(at()).toBe(1); g.command(0, { k: 'rule', id: 'razioni', v: 3 })
    expect(at()).toBe(2); g.command(0, { k: 'rule', id: 'scorta', v: 2 })
    expect(at()).toBe(3); expect(g.command(0, { k: 'feast', v: 'banchetto' })).toBeNull(); expect(g.s.players[0].feast!.spot).toBeTruthy()
    expect(at()).toBe(4); g.s.players[0].prisoners = 1
    expect(at()).toBe(5); run(g, 10)
    const horse = g.soldiers(0).find(u => u.kind === 'cavaliere')!
    g.spawn('lanciere', Math.round(horse.x) + 6, Math.round(horse.y), 1); g.tick(.05)
    expect(at()).toBe(6); expect(g.command(0, { k: 'drill', ids: g.soldiers(0).filter(u => u.kind === 'cavaliere').map(u => u.id) })).toBeNull()
    expect(at()).toBe(7); g.s.players[0].duelBack = 1
    expect(at()).toBe(8)
  })
})
describe('finto attacco', () => {
  it('cinque uomini svelti vanno dalla parte opposta al campo', () => {
    const g = war(), prey = keepOf(g, 0)!, bot = g.s.bots![0]
    const men = Array.from({ length: 16 }, (_, i) => g.spawn(i < 6 ? 'cavaliere' : 'lanciere', prey.x + 20 + i % 4, prey.y + 1 + (i >> 2), 1))
    g.tick(.05)
    bot.camp = { x: prey.x + 22, y: prey.y + 2, at: [prey.x + 9, prey.y + 1], step: 1, until: 1e9, men: 16 }
    expect(feint(g, bot, prey, men)).toBe(true)
    const gone = men.filter(u => u.goal !== null && u.goal % 128 < prey.x)
    expect(gone.length).toBe(5)
    expect(gone.every(u => u.kind === 'cavaliere')).toBe(true)
  })
})

describe('la fama pesa', () => {
  const beset = (fame: number, bread: number) => {
    const g = war(), foe = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
    g.s.bots![0].attack = 1e9; g.s.players[1].res.pane = bread
    g.s.units = g.s.units.filter(u => u.owner === 0)
    for (let i = 0; i < 12; i++) g.spawn('spadaccino', foe.x + 8 + i % 4, foe.y + 8 + ((i / 4) | 0), 0)
    g.s.players[0].fame = fame
    return g
  }
  it('al giusto ci si arrende prima, al crudele dopo; la fame non aspetta nessuno', () => {
    const g = beset(0, 500), after = (fame: number, starving = false) => { g.s.players[0].fame = fame; return mercy(g, 0, starving) }
    expect(after(60)).toBeLessThan(after(0)); expect(after(-60)).toBeGreaterThan(after(0)); expect(after(-60, true)).toBe(1); expect(after(100)).toBeGreaterThan(.5)
  })
  it('passa da una missione all’altra, sbiadita', () => {
    expect(new Game(undefined, 'normale', 'solo', { fame: 36 }).s.players[0].fame).toBe(36)
    const box = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v) } })
    expect(carriedFame()).toBe(0); keepFame(50); expect(carriedFame()).toBe(30); keepFame(-100); expect(carriedFame()).toBe(-60)
    vi.unstubAllGlobals()
  })
  it('i signori del computer si danno un tetto, e vendono se manca l’oro', () => {
    const g = war(), me = g.s.players[1]
    me.res.oro = 100; run(g, 6)
    expect(me.caps).toMatchObject({ legno: 400, pietra: 400, grano: 100 }); expect(me.sells?.pietra).toBe(true)
    me.res.oro = 900; run(g, 6); expect(me.sells?.pietra).toBe(false)
  })
})
