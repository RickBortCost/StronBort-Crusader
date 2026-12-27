import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { MAP, MISSIONS, UKind, UNITS, WEARY } from '../src/data'
import { HILL } from '../src/climate'
import { think } from '../src/bot'
import { THIRD_ARMY, startTutorial, tutorial } from '../src/tutorial'

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const RULES = { war: true, world: true, tactics: true }
const men = (army: Partial<Record<UKind, number>>) => Object.entries(army).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind: kind as UKind, kills: 0 })))
const rocca = (g: Game, p: number) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)!

describe('mura sotto pressione', () => {
  it('con i nemici sotto non si alzano muri, lontano sì', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: RULES }), k = rocca(g, 0)
    g.s.players[0].res.pietra = 500
    expect(g.buildError('muro', k.x + 3, k.y + 9, 0)).toBeNull()
    g.spawn('lanciere', k.x + 7, k.y + 9, 1)
    expect(g.buildError('muro', k.x + 3, k.y + 9, 0)).toBe('Nemici troppo vicini')
    expect(g.buildError('muro', k.x - 6, k.y + 9, 0)).toBeNull()
    // chi gioca con le regole di prima non se ne accorge
    g.s.rules = { war: true, world: true }
    expect(g.buildError('muro', k.x + 3, k.y + 9, 0)).toBeNull()
  })
})

describe('stanchezza di guerra', () => {
  it('dopo un quarto d’ora la gente torna più piano e le pietre cedono prima', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: RULES })
    expect([g.weary(), g.worn()]).toEqual([1, 0])
    g.s.time = WEARY.from + WEARY.fade * 2
    expect(g.weary()).toBeCloseTo(WEARY.floor)
    expect(g.worn()).toBeCloseTo(1)
    const raid = new Game(undefined, 'normale', 'solo', { rules: RULES })
    raid.s.time = 5000
    expect(raid.weary()).toBe(1)
  })
  it('chi cade manca al borgo', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: RULES }), k = rocca(g, 0)
    g.s.players[0].pop = 30; g.s.players[0].morale = 40
    const u = g.spawn('lanciere', k.x, k.y + 6, 0)
    u.hp = 0
    g.tick(.05)
    expect(g.s.players[0].pop).toBe(29)
  })
})

describe('assedio del computer', () => {
  it('si raduna, apre una breccia larga e assalta insieme', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: RULES, training: true }), bot = g.s.bots![0], k = rocca(g, 0), home = rocca(g, 1)
    let seed = 11; g.random = () => (seed = seed * 48271 % 2147483647) / 2147483647
    // le nostre mura, e la loro colonna già formata
    for (let i = -8; i <= 8; i++) g.s.buildings.push({ id: g.s.nextId++, kind: 'muro', x: k.x + 12, y: k.y + i, hp: 400, active: true, owner: 0 } as any)
    ;(g as any).reindex()
    for (const [i, kind] of (['geniere', 'geniere', 'catapulta', 'catapulta', ...Array(14).fill('spadaccino')] as UKind[]).entries()) g.spawn(kind, k.x + 34 + i % 6, k.y - 2 + Math.floor(i / 6), 1, true)
    bot.attack = -1
    const steps = new Set<number>()
    let holes = 0
    for (let i = 0; i < 420 && !g.s.over; i++) { run(g, 1); if (bot.camp) steps.add(bot.camp.step); holes = Math.max(holes, g.s.rubble?.length ?? 0); if (steps.has(2)) break }
    expect([...steps].sort()).toEqual([0, 1, 2])
    expect(holes).toBeGreaterThanOrEqual(3)
    // all'assalto vanno tutti verso la rocca
    const target = k.x + 1 + (k.y + 1) * MAP
    expect(g.soldiers(1).filter(u => u.goal === target).length).toBeGreaterThan(8)
    expect(home.hp).toBeGreaterThan(0)
  }, 40000)
  it('i difficili si radunano anche contro chi non ha mura', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['visir'], rules: RULES, training: true }), bot = g.s.bots![0], k = rocca(g, 0), home = rocca(g, 1)
    for (let i = 0; i < 24; i++) g.spawn('spadaccino', home.x - 6 + i % 6, home.y + 6 + Math.floor(i / 6), 1, true)
    bot.attack = -1; bot.think = 0
    think(g, bot, .05)
    expect(bot.camp?.step).toBe(0)
    // fuori dal tiro delle torri, non sotto la rocca
    expect(Math.hypot(bot.camp!.x - k.x, bot.camp!.y - k.y)).toBeGreaterThan(20)
  })
  it('non si ripara sotto il tiro delle macchine', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: RULES }), k = rocca(g, 0)
    k.hp -= 200; g.s.players[0].res.pietra = 900; g.s.players[0].res.legno = 900
    expect(g.repairError(k.x, k.y)).toBeNull()
    const gun = g.spawn('catapulta', k.x + UNITS.catapulta.range, k.y, 1)
    expect(g.repairError(k.x, k.y)).toBe('Sotto il tiro delle macchine nemiche')
    gun.x += 6
    expect(g.repairError(k.x, k.y)).toBeNull()
  })
  it('accerchiato e con l’oro in cassa chiama i soccorsi', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lords: ['ferro'], rules: RULES }), bot = g.s.bots![0], k = rocca(g, 1)
    for (const kind of ['caserma', 'officina'] as const) g.s.buildings.push({ id: g.s.nextId++, kind, x: k.x + (kind === 'caserma' ? 4 : -4), y: k.y + 6, hp: 300, active: true, owner: 1 } as any)
    ;(g as any).reindex()
    g.s.players[1].siege = 30; g.s.players[1].res.oro = 900
    bot.think = 0
    think(g, bot, .05)
    expect(g.s.players[1].relief).toBeGreaterThan(g.s.time)
  })
})

describe('missioni delle nuove regole', () => {
  it('notte e gelo restano, le mura sono già in piedi e l’esercito arriva', () => {
    const make = (name: string) => { const i = MISSIONS.findIndex(m => m.name === name), m = MISSIONS[i]
      return new Game(undefined, 'normale', 'conquista', { lords: m.lords, mission: i, sky: m.sky, walled: m.walled, army: men(m.army!), rules: RULES }) }
    const night = make('La torre delle Due Sorelle'), ice = make('Il lago ghiacciato'), dig = make('Il castello orgoglioso')
    for (const g of [night, ice, dig]) {
      run(g, 3)
      expect(g.s.buildings.filter(b => b.owner === 1 && b.kind === 'muro').length > 30).toBe(g !== ice)      // al lago si combatte in campo aperto
      expect(g.soldiers(0).length).toBeGreaterThan(10)
    }
    expect(night.sky.dark).toBeGreaterThan(.8)
    expect(ice.sky.ice).toBe(true)
    expect(dig.bonusMet()).toBe(false)
    dig.s.stats[0].mines = 5
    expect(dig.bonusMet()).toBe(true)
  })
})

describe('terza lezione', () => {
  it('si può portare a termine, un passo dopo l’altro', () => {
    const g = new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, walled: true, rules: { ...RULES, supply: true }, army: men(THIRD_ARMY) })
    startTutorial(g)
    const at = () => { const t = tutorial(g, 0, false); return t ? Number(t.text.split('/')[0]) : 0 }
    const k = rocca(g, 0), foe = rocca(g, 1), me = g.s.players[0], army = () => g.soldiers(0).filter(u => u.kind !== 'signore')
    const raise = (kind: any) => { for (let r = 4; r < 16; r++) for (let x = -r; x <= r; x++) for (const y of [-r, r]) if (g.build(kind, k.x + x, k.y + y, 0)) return true; return false }
    Object.assign(me.res, { legno: 900, pietra: 900, oro: 900, pane: 900 })
    run(g, 2)
    expect(at()).toBe(1)
    expect(raise('caserma') && raise('officina')).toBe(true)
    expect(at()).toBe(2)
    expect(g.command(0, { k: 'doctrine', v: 'assedio' })).toBeNull()
    expect(at()).toBe(3)
    const near = (ok: (i: number) => boolean) => [...Array(MAP * MAP).keys()].filter(ok).sort((a, b) => Math.hypot(a % MAP - k.x, Math.floor(a / MAP) - k.y) - Math.hypot(b % MAP - k.x, Math.floor(b / MAP) - k.y))[0]
    const hill = near(i => g.relief![i] === HILL && g.walkCost(i) === 1)
    g.command(0, { k: 'order', ids: army().slice(0, 4).map(u => u.id), x: hill % MAP, y: Math.floor(hill / MAP) })
    for (let i = 0; i < 90 && at() === 3; i++) run(g, 1)
    expect(at()).toBe(4)
    const wood = near(i => [0, 1, -1, MAP, -MAP].every(d => g.terrain[i + d] === 'bosco'))
    expect(wood, 'un bosco dove si entra').toBeDefined()
    g.command(0, { k: 'order', ids: army().slice(0, 5).map(u => u.id), x: wood % MAP, y: Math.floor(wood / MAP) })
    for (let i = 0; i < 90 && at() === 4; i++) run(g, 1)
    expect(at()).toBe(5)
    expect(raise('tenda')).toBe(true)
    expect(at()).toBe(6)
    raise('taverna'); run(g, 3)
    expect(g.command(0, { k: 'spy', to: 1, v: 'spia' })).toBeNull()
    expect(at()).toBe(7)
    const wall = g.s.buildings.filter(b => b.owner === 1 && b.kind === 'muro')[4]
    g.command(0, { k: 'order', ids: army().map(u => u.id), x: wall.x + (foe.x > MAP / 2 ? -14 : 14), y: wall.y })
    for (let i = 0; i < 150; i++) { run(g, 1); if (army().filter(u => u.goal === null).length > 20) break }
    const dig = () => g.command(0, { k: 'mine', ids: army().filter(u => u.kind === 'geniere').map(u => u.id), x: wall.x, y: wall.y })
    expect(dig()).toBeNull()
    expect(at()).toBe(8)
    // un arciere di passaggio sulle mura può abbattere chi scava: ci riprova un altro
    for (let i = 0; i < 150 && at() === 8; i++) { run(g, 1); if (!army().some(u => u.dig)) dig() }
    expect(at()).toBe(9)
  }, 40000)
})
