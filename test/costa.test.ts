/** Squadra antincendio, faro, assedio dal mare, borghi, classifica della sfida. */
import { beforeEach, describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { BKind, BOROUGH, BUILDINGS, FARO, Res, SEASIEGE, SQUAD, UKind } from '../src/data'
import { boroughCount, boroughHomes, boroughOf, boroughs } from '../src/borghi'
import { fromTable, keepResult, renameResults, results, season, standings, toTable, encodeResult } from '../src/weekly'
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

describe('squadra antincendio', () => {
  it('è una miglioria del pozzo: tre uomini, e due abitanti occupati', () => {
    const { g, x, y, put } = field(), well = put('pozzo', x, y), hands = g.hands(0)
    expect(g.command(0, { k: 'improve', x, y })).toBeNull(); expect(well.up).toBe(1); expect(g.hands(0)).toBe(hands - SQUAD.crew)
    run(g, 5)
    expect(g.s.folk!.filter(p => p.squad).length).toBe(SQUAD.men)
    run(g, 60); expect(g.s.folk!.filter(p => p.squad).every(p => Math.hypot(p.x - x, p.y - y) < 6)).toBe(true)
  })
  const blaze = (up: number, bell: boolean) => {
    const { g, x, y, put, me } = field(), well = put('pozzo', x, y); if (up) well.up = 1
    const barn = put('fattoria', x + 18, y); run(g, 6)
    g.random = () => .99; if (bell) me.bell = 0
    g.ignite(barn); let t = 0
    while (barn.fire && t < 60) { run(g, .5); t += .5 }
    return { t, hp: barn.hp, squad: g.s.folk!.filter(p => p.squad) }
  }
  it('spegne prima, anche a campana che suona', () => {
    const alone = blaze(0, false), helped = blaze(1, false), rung = blaze(1, true)
    expect(helped.t).toBeLessThan(alone.t); expect(helped.hp).toBeGreaterThan(alone.hp)
    expect(rung.t).toBeLessThan(alone.t); expect(helped.squad.length).toBe(SQUAD.men)
  })
  it('perso il pozzo la squadra si scioglie', () => {
    const { g, x, y, put } = field(), well = put('pozzo', x, y); well.up = 1; run(g, 4)
    g.remove(well); run(g, 4); expect(g.s.folk!.some(p => p.squad)).toBe(false)
  })
})

describe('faro', () => {
  it('va in riva, avvista e brucia le navi nemiche', () => {
    const { g, x, y, water, ship } = field(); water(x + 6, y - 14, 12, 40)
    expect(g.buildError('faro', x - 4, y, 0)).toMatch(/acqua/); expect(g.build('faro', x + 4, y, 0)).toBeTruthy(); run(g, 1)
    const far = ship('guerra', x + 12, y + 24, 1, { crew: 5, post: idx(x + 12, y + 24) }); run(g, 3); expect(g.s.players[0].spied).toContain(far.id); expect(far.hp).toBe(560)
    const near = ship('guerra', x + 10, y + 3, 1, { crew: 5 }), own = ship('guerra', x + 14, y - 12, 0, { crew: 5 })
    // le scintille cadono sempre sulle vele, e il cielo è sereno
    g.random = () => 0; g.s.time = 40
    let lit = false; for (let i = 0; i < 60; i++) { run(g, .5); lit ||= near.burn !== undefined }
    expect(near.hp).toBeLessThan(560); expect(lit).toBe(true); expect(own.burn).toBeUndefined()
    g.s.boats = []; run(g, 3); expect(g.s.players[0].spied).toBeUndefined()
  })
  it('allunga il tiro delle torri vicine', () => {
    const hurt = (lamp: boolean) => {
      const { g, x, y, water, ship, put } = field(); water(x + 6, y - 14, 30, 40)
      const t = put('torre', x + 3, y); t.ballista = { cd: 0 } as any; if (lamp) put('faro', x + 4, y - 12)
      let hp = 0
      for (let d = 6; d < 30; d++) { const b = ship('guerra', x + 3 + d, y, 1, { crew: 5, post: idx(x + 3 + d, y) }); run(g, 6); if (b.hp < 560) hp = d; g.s.boats = [] }
      return hp
    }
    expect(hurt(true)).toBeGreaterThan(hurt(false))
  })
  it('il mercante guidato rende di più', () => {
    const fare = (lamp: boolean) => {
      const { g, x, y, water, put } = field(); water(x + 6, y - 20, 14, 80); const port = put('porto', x + 3, y); if (lamp) put('faro', x + 4, y + 6)
      expect(g.command(0, { k: 'deed', v: 'nave', x: port.x, y: port.y })).toBeNull(); return g.s.boats![0].gold!
    }
    const plain = fare(false); expect(Math.abs(fare(true) - plain * FARO.guide)).toBeLessThan(1.5)
  })
})

describe('assedio dal mare', () => {
  it('la galea ferma batte il muro in riva solo con la catapulta di prora', () => {
    const { g, x, y, water, ship, put } = field(); water(x + 6, y - 14, 12, 40)
    const wall = put('muro', x + 3, y, 1), hp = wall.hp; ship('guerra', x + 9, y, 0)
    run(g, 12); expect(wall.hp).toBe(hp)
    g.s.players[0].refits = ['mangano']; run(g, 11); expect(wall.hp).toBeLessThanOrEqual(hp - SEASIEGE.dmg)
    run(g, 200); expect(g.s.buildings.includes(wall)).toBe(false)
  })
  it('chi sbarca sotto un muro ci appoggia le scale', () => {
    const { g, x, y, water, put, ship } = field(); water(x + 6, y - 14, 12, 40)
    const walls = [0, 1, 2, 3].map(i => put('muro', x + 4, y + i, 1))
    g.s.players[0].refits = ['scale']
    ship('sbarco', x + 6, y + 1, 0, { hp: 200, land: idx(x + 5, y + 1), men: [{ kind: 'spadaccino', hp: 80, id: 90001 }, { kind: 'spadaccino', hp: 80, id: 90002 }] })
    run(g, 6); expect(walls.filter(w => w.ramp).length).toBe(SEASIEGE.ladders)
  })
})

describe('borghi', () => {
  it('nascono con tre case vicine, e ogni casa sta con il ritrovo più vicino', () => {
    const { g, x, y, put, me } = field()
    put('taverna', x, y); const a = put('casa', x + 3, y); put('casa', x, y + 3); expect(boroughs(g, 0).length).toBe(0)
    put('casa', x + 3, y + 3); expect(boroughCount(g, 0, 'taverna')).toBe(1); expect(boroughOf(g, a)).toBe('taverna')
    put('mercato', x + 24, y); for (let i = 0; i < 4; i++) put('casa', x + 22 + i * 2, y + 3)
    expect(boroughHomes(g, 0, 'mercato')).toBe(4); expect(boroughHomes(g, 0, 'taverna')).toBe(3)
    run(g, 3); expect(me.boroughs?.length).toBe(2)
  })
  it('la cappella alza l’animo e il mercato porta oro', () => {
    const { g, x, y, put, me } = field(), hub = put('cappella', x, y)
    const base = g.moraleTarget(0); for (let i = 0; i < 3; i++) put('casa', x + i * 3, y + 3)
    expect(g.moraleTarget(0) - base).toBeGreaterThanOrEqual(BOROUGH.mood)
    g.remove(hub); expect(boroughs(g, 0).length).toBe(0)
    const rich = (k: BKind) => { const f = field(); f.put(k, f.x, f.y); for (let i = 0; i < 3; i++) f.put('casa', f.x + i * 3, f.y + 3); f.me.tax = 0 as any; run(f.g, 60); return f.me.res.oro }
    expect(rich('mercato')).toBeGreaterThan(rich('gogna') + 3); expect(me).toBeTruthy()
  })
})

describe('classifica della sfida', () => {
  const box = new Map<string, string>()
  beforeEach(() => { box.clear(); (globalThis as any).localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) } })
  it('mette in fila persone e signori', () => {
    expect(standings(9).length).toBe(6); expect(standings(9)).toEqual(standings(9)); expect(standings(9).every(r => r.lord)).toBe(true)
    keepResult({ week: 9, name: 'Ada', time: 500 }); expect(standings(9)[0].name).toBe('Ada')
    keepResult({ week: 8, name: 'Ada', time: 9000 }); const s = season(9)
    expect(s.find(r => r.name === 'Ada')).toMatchObject({ played: 2, points: 12 + 4 }); expect(s[0].points).toBeGreaterThanOrEqual(s[1].points)
  })
  it('passa intera in un collegamento, e i codici rovinati si scartano', () => {
    const list = [{ week: 9, name: 'Zoè', time: 321.4 }, { week: 9, name: 'Ada', time: 200 }], url = toTable(list, 'https://esempio.it/gioco/?a=1#altro')
    expect(fromTable(new URL(url).hash)).toEqual(list); expect(fromTable('#altro')).toBeNull()
    expect(fromTable('#sfida=' + encodeURIComponent(encodeResult(list[1]).replace('Ada', 'Ida')) + '~%E0%A4%A')).toEqual([])
  })
  it('chi cambia nome tiene il tempo', () => {
    keepResult({ week: 9, name: 'Anonimo', time: 300 }); renameResults('Anonimo', 'Ada'); expect(results(9)).toEqual([{ week: 9, name: 'Ada', time: 300 }])
  })
})
