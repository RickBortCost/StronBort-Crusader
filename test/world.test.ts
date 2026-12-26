import { describe, it, expect } from 'vitest'
import { think } from '../src/bot'
import { Game } from '../src/game'
import { RESOURCES, UNITS, SITES, CHOICES } from '../src/data'
import { hook, nearest, preview, trace } from '../src/placing'
import { encodePlan, decodePlan } from '../src/plan'
import { encircled } from '../src/world'
import { HOME, PROVINCES, conquered, newMarch, provinceOf, reachable, settle } from '../src/province'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }
const rich = (g: Game, p = 0) => { for (const r of RESOURCES) g.s.players[p].res[r] = 9999 }
const duel = (rules = {}) => {
  const g = new Game(undefined, 'normale', 'sfida', { rules })
  g.random = () => .99
  return g
}
const vsBots = (lords = ['fango'] as any[], rules = {}) => {
  const g = new Game(undefined, 'normale', 'conquista', { lords, rules, training: true })
  g.random = () => .99
  for (const b of g.s.bots!) b.think = 1e9
  return g
}
/** Un cerchio di soldati di `p` attorno alla rocca di `q`. */
const ring = (g: Game, p: number, q: number, n = 14, r = 15) => {
  const k = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === q)!
  return Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2
    return g.spawn('picchiere', Math.round(k.x + 1 + Math.cos(a) * r), Math.round(k.y + 1 + Math.sin(a) * r), p)
  })
}

describe('accerchiamento', () => {
  it('un cerchio chiuso assedia, uno aperto no', () => {
    const g = duel()
    const men = ring(g, 0, 1)
    expect(encircled(g, 1)).not.toBeNull()
    for (const u of men.slice(0, 5)) u.hp = 0
    expect(encircled(g, 1)).toBeNull()
  })
  it('taglia i raccolti e abbassa l’animo; il granaio aiuta', () => {
    const g = duel({ war: true })
    rich(g, 1)
    ring(g, 0, 1)
    run(g, 3)
    const p = g.s.players[1]
    expect(p.siege).toBeGreaterThan(0)
    const hungry = g.moraleTarget(1)
    g.build('granaio', 97, 62, 1)
    expect(g.moraleTarget(1)).toBeGreaterThan(hungry)
    expect(g.command(1, { k: 'hire', kind: 'bruto' })).toMatch(/Accerchiati/)
  })
  it('la sortita richiede un assedio e ha una pausa', () => {
    const g = duel({ war: true })
    expect(g.command(1, { k: 'sortie' })).toMatch(/assedio/)
    ring(g, 0, 1)
    g.spawn('spadaccino', 96, 67, 1)
    run(g, 3)
    expect(g.command(1, { k: 'sortie' })).toBeNull()
    expect(g.command(1, { k: 'sortie' })).toMatch(/fiato/)
  })
  it('un signore affamato si arrende e consegna le scorte', () => {
    const g = vsBots(['fango'], { war: true })
    ring(g, 0, 1, 18)
    g.s.players[1].res.pane = 0
    for (const b of g.s.buildings.filter(b => b.kind === 'orto')) g.remove(b)
    run(g, 60)
    const o = g.s.offers?.find(o => o.kind === 'resa')!
    expect(o).toBeTruthy()
    expect(g.command(1, { k: 'reply', id: o.id, yes: true })).toMatch(/scaduta/)
    expect(g.command(0, { k: 'reply', id: o.id, yes: true })).toBeNull()
    expect(g.s.over).toBe('vittoria')
    expect(g.s.winner).toBe(0)
  }, 20000)
})

describe('signore e coraggio', () => {
  it('ogni regno ha un signore; se cade l’animo scende e poi torna', () => {
    const g = duel({ war: true })
    run(g, 1)
    const lord = g.s.units.find(u => u.kind === 'signore' && u.owner === 0)!
    expect(g.s.units.filter(u => u.kind === 'signore')).toHaveLength(2)
    const before = g.moraleTarget()
    lord.hp = 0
    run(g, 1)
    expect(g.moraleTarget()).toBe(before - 25)
    expect(g.s.players[1].note?.text).toMatch(/caduto/)
    g.s.players[0].lordBack = g.s.time
    run(g, 1)
    expect(g.s.units.filter(u => u.kind === 'signore')).toHaveLength(2)
  })
  it('chi è solo e circondato fugge verso la rocca, col signore vicino resiste di più', () => {
    const fear = (withLord: boolean) => {
      const g = duel({ war: true })
      run(g, 1)
      const u = g.spawn('spadaccino', 63, 63, 0)
      u.hp = 1e6
      if (withLord) Object.assign(g.s.units.find(u => u.kind === 'signore' && u.owner === 0)!, { x: 63, y: 65, tile: 65 * 128 + 63, post: 65 * 128 + 63, hp: 1e6 })
      for (const [x, y] of [[62, 62], [64, 62], [62, 64], [64, 64], [61, 63]]) g.spawn('lanciere', x, y, 1).hp = 1e6
      for (let t = 0; t < 400; t++) { g.tick(.05); if (u.rout) return t }
      return 400
    }
    expect(fear(false)).toBeLessThan(120)
    expect(fear(true)).toBeGreaterThan(fear(false))
  })
  it('senza regole nessuno fugge', () => {
    const g = duel()
    const u = g.spawn('spadaccino', 63, 63, 0)
    for (let i = 0; i < 6; i++) g.spawn('arciere', 60 + i, 60, 1)
    run(g, 5)
    expect(u.rout).toBeUndefined()
    expect(g.s.units.some(u => u.kind === 'signore')).toBe(false)
  })
})

describe('luoghi contesi', () => {
  it('sono liberi, lontani dalle rocche, e rendono a chi li tiene', () => {
    const g = duel({ world: true })
    expect(g.s.sites!.length).toBeGreaterThanOrEqual(3)
    const w = g.s.sites![0]
    expect(g.buildError('casa', w.x, w.y)).toBe('Spazio occupato')
    for (let i = 0; i < 4; i++) g.spawn('lanciere', w.x - 1 + i, w.y + 2, 0)
    run(g, 12)
    expect(w.owner).toBe(0)
    const res = Object.keys(SITES[w.kind].gives)[0] as 'pane', p = g.s.players[0].res
    const before = p.oro
    run(g, 10)
    expect(p[res] + p.oro).toBeGreaterThan(before)
    // il nemico lo riprende
    for (const u of g.s.units) if (u.owner === 0) u.hp = 0
    for (let i = 0; i < 4; i++) g.spawn('lanciere', w.x - 1 + i, w.y + 2, 1)
    run(g, 12)
    expect(w.owner).toBe(1)
  })
  it('ce ne sono in ogni disposizione', () => {
    for (const [mode, o] of [['solo', {}], ['conquista', { lords: ['ferro', 'corvo', 'visir'] }], ['coop', { humans: 4, lords: ['ferro', 'visir'] }]] as any)
      for (const desert of [false, true]) expect(new Game(undefined, 'normale', mode, { ...o, desert, rules: { world: true } }).s.sites!.length).toBeGreaterThan(1)
  })
})

describe('mercenari', () => {
  it('costano oro, non abitanti, e senza paga se ne vanno', () => {
    const g = duel()
    g.s.players[0].res.oro = 120
    const crew = g.crewUsed()
    expect(g.command(0, { k: 'hire', kind: 'bruto' })).toBeNull()
    expect(g.command(0, { k: 'hire', kind: 'trabucco' })).toBe('Comando non valido')
    expect(g.crewUsed()).toBe(crew)
    const m = g.s.units.find(u => u.kind === 'bruto')!
    expect(m.owner).toBe(0)
    g.s.players[0].tax = 0
    g.s.players[0].res.oro = 0
    run(g, 10)
    expect(g.s.units.includes(m)).toBe(false)
  })
})

describe('eventi', () => {
  it('ogni scelta si può fare e l’ultima è gratuita', () => {
    for (const [id, c] of Object.entries(CHOICES)) {
      expect(c.options.at(-1)!.cost).toBeUndefined()
      c.options.forEach((_, v) => {
        const g = duel({ world: true })
        rich(g); g.s.players[0].pop = 30
        g.build('casa', 40, 70)
        g.s.players[0].event = { id: id as any, until: 100 }
        expect(g.command(0, { k: 'choice', v })).toBeNull()
        expect(g.s.players[0].event).toBeUndefined()
        run(g, 1)
      })
    }
  })
  it('arrivano da soli e chi non risponde ha l’ultima scelta', () => {
    const g = duel({ world: true })
    g.s.players[0].eventAt = g.s.players[1].eventAt = .1
    run(g, 1)
    expect(g.s.players[0].event).toBeTruthy()
    g.s.players[0].event!.until = 0
    run(g, 1)
    expect(g.s.players[0].event).toBeUndefined()
  })
})

describe('trattative', () => {
  it('la tregua ferma la battaglia, non apre le porte, e poi scade', () => {
    const g = vsBots()
    g.s.players[0].res.oro = 200
    expect(g.command(0, { k: 'talk', to: 1, v: 'tributo' })).toBeNull()
    expect(g.s.players[0].res.oro).toBe(100)
    expect(g.hostile(0, 1)).toBe(false)
    expect(g.foes(0, 1)).toBe(true)
    const a = g.spawn('spadaccino', 60, 60, 0), b = g.spawn('spadaccino', 61, 60, 1)
    run(g, 3)
    expect([a.hp, b.hp]).toEqual([140, 140])
    expect(g.command(0, { k: 'order', ids: [a.id], x: 94, y: 63 })).toMatch(/raggiungibile/)
    g.s.pacts![0].until = 0
    run(g, 3)
    expect(a.hp).toBeLessThan(140)
  })
  it('un alleato combatte per noi; chi tradisce non trova più ascolto', () => {
    const g = vsBots(['fango', 'corvo'])
    rich(g)
    expect(g.command(0, { k: 'talk', to: 1, v: 'aiuto' })).toMatch(/tregua/)
    g.command(0, { k: 'talk', to: 1, v: 'tributo' })
    expect(g.command(0, { k: 'talk', to: 1, v: 'aiuto' })).toBeNull()
    expect(g.hostile(0, 1)).toBe(false)
    expect(g.hostile(1, 2)).toBe(true)
    g.s.sides![1].until = 0
    run(g, 1)
    expect(g.hostile(0, 1)).toBe(true)
    g.s.players[0].talk = 0
    g.command(0, { k: 'talk', to: 2, v: 'tributo' })
    expect(g.command(0, { k: 'talk', to: 2, v: 'rompi' })).toBeNull()
    g.s.players[0].talk = 0
    g.command(0, { k: 'talk', to: 2, v: 'tributo' })
    expect(g.hostile(0, 2)).toBe(true)
  })
  it('tra giocatori la tregua va accettata', () => {
    const g = duel()
    expect(g.command(0, { k: 'talk', to: 1, v: 'tregua' })).toBeNull()
    expect(g.hostile(0, 1)).toBe(true)
    expect(g.command(1, { k: 'reply', id: g.s.offers![0].id, yes: true })).toBeNull()
    expect(g.hostile(0, 1)).toBe(false)
  })
  it('un esercito forte può pretendere oro', () => {
    const g = vsBots()
    expect(g.command(0, { k: 'talk', to: 1, v: 'pretendi' })).toBeNull()
    expect(g.hostile(0, 1)).toBe(true)
    for (let i = 0; i < 12; i++) g.spawn('spadaccino', 40 + i, 75, 0)
    g.s.players[0].talk = 0
    const gold = g.s.players[0].res.oro
    g.command(0, { k: 'talk', to: 1, v: 'pretendi' })
    expect(g.s.players[0].res.oro).toBeGreaterThan(gold)
    expect(g.hostile(0, 1)).toBe(false)
  })
})

describe('piante', () => {
  it('il codice va e torna, specchiato sull’altro lato', () => {
    const g = duel()
    rich(g)
    g.build('torre', 44, 58); g.build('muro', 44, 60); g.build('casa', 36.5, 70)
    const code = encodePlan(g.owned(0), { x: 32, y: 62 })
    expect(decodePlan(code, { x: 32, y: 62 })).toEqual([
      { kind: 'torre', x: 44, y: 58 }, { kind: 'muro', x: 44, y: 60 }, { kind: 'casa', x: 36.5, y: 70 }])
    const there = decodePlan(code, { x: 93, y: 62 })!
    expect(there.map(i => i.x)).toEqual([82, 83, 89.5])
    for (const bad of ['', 'RDB1-', 'RDB1-zzzzz', 'x', code + '1', null, {}]) expect(decodePlan(bad, { x: 32, y: 62 })).toBeNull()
  })
  it('si ricostruisce un pezzo alla volta, pagando', () => {
    const g = duel()
    rich(g)
    g.build('muro', 44, 60); g.build('muro', 44, 61); g.build('casa', 36, 70)
    const code = encodePlan(g.owned(0), { x: 32, y: 62 })
    const h = duel()
    rich(h)
    expect(h.command(0, { k: 'plan', code })).toBeNull()
    expect(h.command(0, { k: 'plan', code: 'no' })).toMatch(/valida/)
    run(h, 3)
    expect(h.owned(0).filter(b => b.kind === 'muro' || b.kind === 'casa')).toHaveLength(3)
    expect(h.s.players[0].res.pietra).toBeLessThan(9999)
    expect(h.s.players[0].plan).toBeUndefined()
  })
  it('una pianta condivisa diventa il castello avversario', () => {
    const g = duel()
    rich(g)
    for (let y = 58; y < 66; y++) g.build('muro', 46, y)
    const code = encodePlan(g.owned(0), { x: 32, y: 62 })
    const h = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', fort: code })
    expect(h.owned(1).filter(b => b.kind === 'muro')).toHaveLength(8)
  })
})

describe('province', () => {
  it('le strade sono a doppio senso e tutto è raggiungibile', () => {
    for (const p of PROVINCES) for (const n of p.near) expect(provinceOf(n)!.near).toContain(p.id)
    const own = new Set([HOME])
    for (let i = 0; i < PROVINCES.length; i++) for (const p of PROVINCES) if (p.near.some(n => own.has(n))) own.add(p.id)
    expect(own.size).toBe(PROVINCES.length)
  })
  it('chi vince porta avanti superstiti e oro, chi perde resta senza esercito', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', province: 'guado' })
    g.spawn('spadaccino', 60, 60).kills = 4
    g.spawn('bruto', 61, 60, 0, true); g.spawn('signore', 62, 60)
    g.s.players[0].res.oro = 5000
    const m = settle(newMarch(), g, true, () => .99)
    expect(m.own).toEqual([HOME, 'guado'])
    expect(m.army).toEqual([{ kind: 'spadaccino', kills: 4 }])
    expect(m.gold).toBe(460)
    expect(reachable(m, 'palude')).toBe(true)
    expect(reachable(m, 'trono')).toBe(false)
    const lost = settle(m, g, false, () => 0)
    expect(lost.army).toEqual([])
    expect(lost.own).toEqual([HOME])
    expect(conquered({ ...m, own: PROVINCES.map(p => p.id) })).toBe(true)
  })
  it('i soldati portati arrivano con i loro gradi', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', gold: 100, army: [{ kind: 'spadaccino', kills: 7 }, { kind: 'arciere', kills: 0 }], waves: 3 })
    run(g, 1)
    const men = g.soldiers(0)
    expect(men.map(u => u.kind).sort()).toEqual(['arciere', 'spadaccino'])
    expect(men.find(u => u.kind === 'spadaccino')!.kills).toBe(7)
    expect(g.hands()).toBeGreaterThanOrEqual(0)
    expect(UNITS.esploratore.view).toBeGreaterThan(UNITS.signore.view!)
  })
})

describe('posare col dito', () => {
  it('le linee sono continue, si raddrizzano e girano l’angolo', () => {
    expect(trace([10, 10], [14, 10], false)).toHaveLength(5)
    expect(trace([10, 10], [22, 11], false).every(([, y]) => y === 10)).toBe(true)
    for (const bend of [false, true]) {
      const l = trace([10, 10], [16, 14], bend)
      expect(l).toHaveLength(11)
      expect(l.at(-1)).toEqual([16, 14])
      l.slice(1).forEach(([x, y], i) => expect(Math.abs(x - l[i][0]) + Math.abs(y - l[i][1])).toBe(1))
      expect(l.some(([x, y]) => x === (bend ? 10 : 16) && y === (bend ? 14 : 10))).toBe(true)
    }
  })
  it('conta solo ciò che si può pagare e si aggancia alle mura', () => {
    const g = duel()
    g.s.players[0].res.pietra = 20
    g.build('muro', 50, 60)
    expect(hook(g, 0, [51, 61])).toEqual([50, 60])
    const p = preview(g, 0, { mode: 'linea', kind: 'muro', from: [50, 60], to: [58, 60], bend: false })
    expect([p.ghosts.length, p.good.length, p.error]).toEqual([8, 4, 'Risorse insufficienti'])
  })
  it('un edificio scivola sul posto valido più vicino', () => {
    const g = duel()
    expect(g.buildError('casa', 32, 62)).toBeTruthy()
    const at = nearest(g, 0, 'casa', 34, 62, 4)!
    expect(g.buildError('casa', ...at)).toBeNull()
    const next = nearest(g, 0, 'casa', at[0], at[1], 6, { x: at[0], y: at[1] })!
    expect(Math.max(Math.abs(next[0] - at[0]), Math.abs(next[1] - at[1]))).toBeGreaterThanOrEqual(2)
  })
})
it('signore a borgo finito: chi produce scorte in eccesso diventa braccia, e si riapre se calano', () => {
  const run = (lord: 'corvo' | 'fango') => {
    const g = new Game(undefined, 'normale', 'conquista', { lord, seed: 5 }), bot = g.s.bots![0], me = g.s.players[1]
    bot.attack = 1e9
    const n = (k: string) => g.owned(1).filter(b => b.kind === k).length
    const go = (s: number) => { for (let i = 0; i < s; i++) { bot.think = 0; think(g, bot, 0) } }
    for (let i = 0; i < 90; i++) { Object.assign(me.res, { legno: 2000, pietra: 2000, oro: 400 }); go(1) }
    return { g, me, n, go }
  }
  const { me, n, go } = run('corvo')
  expect(n('casa')).toBe(12)
  expect(n('boscaiolo') + n('cava')).toBe(0)
  Object.assign(me.res, { legno: 200, pietra: 200 }); go(3)
  expect(n('boscaiolo')).toBeGreaterThan(0)
  // il signore facile non si affina
  expect(run('fango').n('boscaiolo')).toBe(2)
})
