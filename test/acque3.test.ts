/** Fiumi e guadi, porti e barche, leghe, cerchie di mura e cronaca dell'assedio. */
import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BUILDINGS, LEAGUE, MAP, PORT, Res, WHEEL, setMap } from '../src/data'
import { afloat, basins, bridgesOf, RIVER, rivers, sea } from '../src/fiumi'
import { allies, allyError, bind, homage, join, plead, shield, summon, summonError } from '../src/leghe'
import { wards, withdraw } from '../src/mastio'
import { berth, trade, tradeError, voyage } from '../src/porti'
import { forget, scenes, watch } from '../src/fatti'
import { ACTS } from '../src/bylaws'
import { core } from '../src/castle'
import { idx, inside } from '../src/path'
import { truce } from '../src/world'
import type { Spot, Terrain } from '../src/state'

const run = (g: Game, s: number) => { for (let i = 0; i < s * 20; i++) g.tick(.05) }
const war = (lords = ['volpe', 'corvo', 'ferro'], over: object = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lords, rules: { war: true, world: true, tactics: true }, ...over } as any)
  g.random = () => .5
  for (const b of g.s.bots ?? []) b.think = 1e9
  for (const p of g.s.players) { p.eventAt = 1e9; p.fair = 1e9; p.pop = 60; for (const r of Object.keys(p.res) as Res[]) p.res[r] = 800 }
  return g
}
const keep = (g: Game, p = 0) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)!
/** Una piana con un canale largo a est della rocca, e un ponte se serve. */
function coast(span = false) {
  const g = war(['volpe', 'corvo'])
  g.terrain.fill('erba'); delete g.s.sites
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.s.units = g.s.units.filter(u => u.kind === 'signore')
  const k = keep(g), x0 = k.x + 14
  for (let y = Math.max(0, k.y - 40); y < Math.min(MAP, k.y + 40); y++) for (let x = x0; x < x0 + 7; x++) g.terrain[idx(x, y)] = 'acqua'
  if (span) for (let y = k.y; y < k.y + 3; y++) for (let x = x0; x < x0 + 7; x++) g.terrain[idx(x, y)] = 'arcata'
  g.reindex()
  return { g, k, x0 }
}

describe('fiumi e guadi', () => {
  it('separano ogni regno dagli altri, ma si passa sempre', () => {
    for (const [side, keeps] of [[128, [[25, 62], [100, 62]]], [256, [[50, 50], [200, 50], [125, 200]]], [384, [[60, 60], [190, 40], [320, 60], [60, 320], [190, 340], [320, 320]]]] as [number, Spot[]][]) {
      setMap(side)
      const t = Array<Terrain>(MAP * MAP).fill('erba')
      rivers(t, keeps)
      const flood = (wet: boolean) => {
        const seen = new Set([idx(keeps[0][0], keeps[0][1])])
        for (const i of seen) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i % MAP + a, y = ((i / MAP) | 0) + b; if (inside(x, y) && (wet ? t[idx(x, y)] !== 'acqua' : !afloat(t[idx(x, y)]))) seen.add(idx(x, y)) }
        return keeps.filter(([x, y]) => seen.has(idx(x, y))).length
      }
      expect(flood(false)).toBe(1)
      expect(flood(true)).toBe(keeps.length)
      expect(bridgesOf(t).length).toBe(keeps.length === 2 ? 1 : keeps.length)
    }
  })
  it('il mare lascia asciutte le rocche', () => {
    setMap(256)
    const keeps: Spot[] = [[50, 50], [200, 200]], t = Array<Terrain>(MAP * MAP).fill('erba')
    sea(t, keeps)
    expect(t[idx(2, 2)]).toBe('acqua')
    for (const [x, y] of keeps) expect(t[idx(x, y)]).toBe('erba')
    expect(basins(t).size.length).toBe(2)
  })
  it('ogni ponte di pietra è un luogo da tenere, e non si può costruirci sopra', () => {
    const g = war(['volpe', 'corvo'], { terrain: undefined, preset: undefined })
    const { g: h, k, x0 } = coast(true)
    expect(g.s.sites!.every(w => w.kind !== 'passo')).toBe(bridgesOf(g.terrain).length === 0)
    expect(h.buildError('casa', x0 + 2, k.y, 0)).not.toBeNull()
  })
  it('chi tiene il ponte rallenta i nemici; il guado rallenta tutti', () => {
    const { g, k, x0 } = coast(true)
    const time = (owner: number, ground: Terrain) => {
      for (let y = k.y; y < k.y + 3; y++) for (let x = x0; x < x0 + 7; x++) g.terrain[idx(x, y)] = ground
      g.s.sites = [{ x: x0 + 3, y: k.y + 1, kind: 'passo', owner, hold: owner < 0 ? 0 : 1 } as any]; g.reindex()
      const u = g.spawn('spadaccino', x0 + 1, k.y + 1, 0)
      g.order([u.id], x0 + 12, k.y + 1, 0)
      let t = 0
      while (u.x < x0 + 6 && t < 60) { g.s.sites[0].owner = owner; g.tick(.05); t += .05 }
      g.s.units = g.s.units.filter(o => o !== u)
      return t
    }
    const free = time(-1, 'arcata')
    expect(free).toBeLessThan(20)
    expect(time(0, 'arcata')).toBeCloseTo(free, 0)
    expect(time(1, 'arcata')).toBeGreaterThan(free * 1.5)
    expect(time(-1, 'guado')).toBeGreaterThan(free * 1.4)
    expect(RIVER.toll).toBeLessThan(1)
  })
  it('il mulino in riva macina il doppio', () => {
    const { g, k, x0 } = coast()
    expect(g.build('mulino', x0 - 2, k.y + 6, 0)).toBe(true)
    const b = g.s.buildings.find(b => b.kind === 'mulino')!
    expect(g.wheel(b)).toBe(true)
    expect(WHEEL.rate).toBe(2)
    b.x -= 6
    expect(g.wheel(b)).toBe(false)
  })
})

describe('porti e barche', () => {
  const port = () => {
    const c = coast()
    expect(c.g.build('porto', c.x0 - 2, c.k.y, 0)).toBe(true)
    const b = c.g.s.buildings.find(b => b.kind === 'porto')!
    b.active = true
    return { ...c, b }
  }
  it('il porto vuole un’acqua grande', () => {
    const { g, k, x0 } = coast()
    expect(g.buildError('porto', k.x + 6, k.y + 6, 0)).toContain('Serve vicino a')
    g.terrain[idx(k.x + 8, k.y + 8)] = 'acqua'
    ;(g as any).terrain = [...g.terrain]
    expect(g.buildError('porto', k.x + 6, k.y + 8, 0)).toContain('acqua più grande')
    expect(g.buildError('porto', x0 - 2, k.y, 0)).toBeNull()
    expect(berth(g, { x: x0 - 2, y: k.y })).not.toBeNull()
  })
  it('il mercante va e torna con l’oro, uno per porto', () => {
    const { g, b } = port(), oro = g.s.players[0].res.oro
    expect(tradeError(g, 0, b)).toBeNull()
    trade(g, 0, b)
    expect(tradeError(g, 0, b)).toContain('ancora in mare')
    const gold = g.s.boats![0].gold!
    expect(gold).toBeGreaterThan(PORT.base); expect(gold).toBeLessThanOrEqual(PORT.most)
    for (let i = 0; i < 200 && g.s.boats; i++) run(g, 1)
    expect(g.s.boats).toBeUndefined()
    expect(g.s.players[0].res.oro).toBeGreaterThanOrEqual(oro + gold)
    expect(ACTS.nave.at).toContain('porto')
  })
  it('gli uomini s’imbarcano, attraversano e scendono sull’altra riva', () => {
    const { g, b, k, x0 } = port()
    const men = [0, 1, 2, 3, 4, 5].map(i => g.spawn('spadaccino', x0 - 4, k.y - 2 + i, 0)), ids = men.map(u => u.id), legno = g.s.players[0].res.legno
    const used = g.crewUsed(0)
    expect(g.command(0, { k: 'sail', ids, x: x0 + 9, y: k.y + 10 })).toBeNull()
    expect(g.s.players[0].res.legno).toBe(legno - PORT.boat.legno!)
    let most = 0
    for (let i = 0; i < 120 && g.s.boats; i++) { run(g, 1); most = Math.max(most, g.s.boats?.[0]?.men?.length ?? 0); expect(g.crewUsed(0)).toBe(used) }
    expect(most).toBe(6)
    const back = g.s.units.filter(u => ids.includes(u.id))
    expect(back.length).toBe(6)
    expect(back.every(u => u.x >= x0 + 6)).toBe(true)
    expect(JSON.parse(JSON.stringify(g.s))).toEqual(g.s)
    expect(b.owner).toBe(0)
  })
  it('niente macchine, cavalli o signore in barca, e non oltre la portata', () => {
    const { g, k, x0 } = port()
    const a = g.spawn('ariete', x0 - 4, k.y, 0), s = g.spawn('spadaccino', x0 - 4, k.y + 1, 0)
    expect(voyage(g, [a.id], x0 + 8, k.y, 0)).toContain('uomini a piedi')
    expect(voyage(g, [s.id], x0 + 7 + PORT.reach + 3, k.y, 0)).toContain('riva')
    expect(typeof voyage(g, [s.id], x0 + 8, k.y, 0)).toBe('object')
  })
  it('i tiratori affondano le barche', () => {
    const { g, k, x0 } = port()
    const u = g.spawn('spadaccino', x0 - 3, k.y + 1, 0)
    g.command(0, { k: 'sail', ids: [u.id], x: x0 + 8, y: k.y + 38 })
    for (let i = 0; i < 24; i++) g.spawn('arciere', x0 + 8 + i % 2, k.y + 5 + (i >> 1), 1)
    for (let i = 0; i < 90 && g.s.boats; i++) run(g, 1)
    expect(g.s.boats).toBeUndefined()
    expect(g.s.units.some(o => o.id === u.id)).toBe(false)
  })
})

describe('leghe', () => {
  it('ci si allea con chi è in tregua, e qualcuno resta nemico', () => {
    const g = war()
    expect(allyError(g, 0, 1)).not.toBeNull()
    expect(g.s.players.length).toBe(4)
    g.s.pacts = [{ a: 0, b: 1, until: 999 }]
    expect(allyError(g, 0, 1)).toBeNull()
    const oro = g.s.players[0].res.oro
    expect(g.command(0, { k: 'talk', to: 1, v: 'lega' })).toBeNull()
    expect(g.s.players[0].res.oro).toBe(oro - LEAGUE.gift)
    expect(allies(g, 0)).toEqual([1])
    expect(g.hostile(0, 1)).toBe(false); expect(g.hostile(1, 2)).toBe(true)
    g.s.pacts = [{ a: 0, b: 2, until: 999 }]
    expect(allyError(g, 0, 2)).toContain('Più alleati')
    // il patto si rinnova pagando, e scade
    const until = g.s.sides![1].until
    bind(g, 0, 1)
    expect(g.s.sides![1].until).toBeGreaterThan(until)
    g.s.sides![1].until = g.s.time + 1
    run(g, 3)
    expect(allies(g, 0)).toEqual([])
  })
  it('la protezione è tregua finché si paga', () => {
    const g = war()
    expect(shield(g, 0, 1)).toBeNull()
    expect(truce(g, 0, 1)).toBeTruthy()
    const his = g.s.players[1].res.oro
    run(g, LEAGUE.every + 3)
    expect(g.s.players[1].res.oro).toBeGreaterThan(his)
    for (let i = 0; i < 40; i++) { g.s.players[0].res.oro = 0; run(g, 1) }
    expect(truce(g, 0, 1)).toBeFalsy()
    expect(g.s.dues ?? []).toHaveLength(0)
  })
  it('un tributo a rate lo paga solo chi ha paura', () => {
    const g = war()
    homage(g, 0, 1)
    expect(g.s.dues ?? []).toHaveLength(0)
    g.s.players[0].talk = 0
    const k = keep(g)
    for (let i = 0; i < 40; i++) g.spawn('cavaliere', k.x + 5 + i % 8, k.y + 5 + (i >> 3), 0)
    homage(g, 0, 1)
    expect(g.s.dues).toHaveLength(1)
    expect(g.s.dues![0]).toMatchObject({ from: 1, to: 0 })
  })
  it('l’assedio congiunto chiama gli alleati contro la stessa rocca', () => {
    const g = war()
    expect(summonError(g, 0, 2)).toContain('alleato')
    join(g, 0, 1)
    g.s.bots!.find(b => b.p === 1)!.attack = 900
    expect(g.command(0, { k: 'joint', on: 2 })).toBeNull()
    expect(g.s.joint).toMatchObject({ on: 2, by: 0, who: [0, 1] })
    expect(g.s.bots!.find(b => b.p === 1)!.attack).toBeLessThan(LEAGUE.joint)
    expect(summon(g, 0, 2)).toContain('già deciso')
    g.s.joint!.until = g.s.time + 1
    run(g, 3)
    expect(g.s.joint).toBeUndefined()
  })
  it('chi perde contro un vicino offre un’alleanza', () => {
    const g = war(), k = keep(g, 2)
    for (let i = 0; i < 20; i++) g.spawn('cavaliere', k.x + 5 + i % 5, k.y + 5 + (i >> 2), 2)
    plead(g, g.s.bots!.find(b => b.p === 1)!, 2)
    const o = g.s.offers!.find(o => o.kind === 'lega')!
    expect(o.from).toBe(1)
    expect(g.command(0, { k: 'reply', id: o.id, yes: true })).toBeNull()
    expect(allies(g, 0)).toEqual([1])
  })
})

describe('cerchie di mura', () => {
  const ring = (g: Game, r: number) => {
    const k = keep(g), cx = k.x + 1, cy = k.y + 1
    for (let i = -r; i <= r; i++) for (const [x, y] of [[i, -r], [i, r], [-r, i], [r, i]]) if (!g.occ.has(idx(cx + x, cy + y))) { g.s.players[0].res.pietra = 5000; g.build('muro', cx + x, cy + y, 0) }
    g.reindex()
    return { cx, cy }
  }
  it('si contano una dentro l’altra, e un varco ne toglie una', () => {
    const { g } = coast()
    expect(wards(g, 0)).toHaveLength(0)
    const { cx, cy } = ring(g, 9)
    expect(wards(g, 0)).toHaveLength(1)
    ring(g, 5)
    expect(wards(g, 0)).toHaveLength(2)
    g.remove(g.occ.get(idx(cx + 9, cy))!)
    expect(wards(g, 0)).toHaveLength(1)
    expect(wards(g, 0)[0].inside.has(idx(cx + 7, cy))).toBe(false)
  })
  it('si ripiega nel cortile che tiene; da soli se così è deciso', () => {
    const { g } = coast()
    expect(withdraw(g, 0)).toContain('Nessuna cerchia')
    const { cx, cy } = ring(g, 10)
    const men = [0, 1, 2].map(i => g.spawn('spadaccino', cx + 7, cy + i, 0))
    ring(g, 5); g.s.players[0].res.pietra = 500
    g.occ.get(idx(cx + 5, cy))!.kind = 'porta'; g.reindex()
    run(g, 3)
    expect(g.s.players[0].rings).toBe(2)
    expect(g.command(0, { k: 'fallback', auto: true })).toBeNull()
    g.spawn('spadaccino', cx + 20, cy + 14, 1)
    g.remove(g.occ.get(idx(cx + 10, cy + 4))!)
    run(g, 3)
    expect(g.s.players[0].rings).toBe(1)
    expect(g.s.players[0].fell).toBeGreaterThan(g.s.time)
    const yard = wards(g, 0)[0].inside
    expect(men.every(u => yard.has(u.goal ?? u.tile))).toBe(true)
  })
  it('la seconda cerchia dei signori chiude rocca e campo', () => {
    const { g } = coast(), k = keep(g), plan = core(k, { x: k.x + 5, y: k.y })
    expect(new Set(plan.filter(w => w.kind !== 'torre').map(w => idx(w.x, w.y))).size).toBe(plan.filter(w => w.kind !== 'torre').length)
    for (const w of plan) { g.s.players[0].res.pietra = g.s.players[0].res.legno = 5000; g.build(w.kind, w.x, w.y, 0) }
    g.reindex()
    expect(wards(g, 0)).toHaveLength(1)
  })
})

describe('cronaca dell’assedio', () => {
  it('annota brecce, allagamenti, gallerie e barche con il loro posto', () => {
    const { g, k } = coast()
    const said: string[] = [], look = (first = false) => watch(g, 0, first, text => said.push(text))
    forget(); look(true)
    g.s.time += 1
    g.s.rubble = [{ i: idx(k.x + 9, k.y), t: g.s.time + 50 }, { i: idx(k.x + 9, k.y + 1), t: g.s.time + 50 }]
    g.s.floods = [{ tiles: [idx(k.x + 12, k.y), idx(k.x + 12, k.y + 1)], at: g.s.time, owner: 0 }]
    look(); look()
    const list = scenes
    expect(said).toEqual(['Allagate il campo nemico'])
    expect(list.filter(d => d.kind === 'breccia')).toHaveLength(1)
    expect(list.filter(d => d.kind === 'acqua')).toHaveLength(1)
    expect(list.find(d => d.kind === 'breccia')).toMatchObject({ x: k.x + 9, y: k.y })
    expect(BUILDINGS.porto.near).toBe('acqua')
  })
})
