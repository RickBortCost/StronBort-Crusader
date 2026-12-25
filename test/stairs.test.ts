import { describe, expect, it } from 'vitest'
import { UNITS, UKind } from '../src/data'
import { Game } from '../src/game'
import { idx } from '../src/path'
import { glide, placeOf, WALL_TOP } from '../src/smooth'

const X = 50
/** Un muro da nord a sud con una porta in mezzo, su un prato sgombro. */
const field = () => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules: { war: true, tactics: true } })
  g.random = () => .5
  g.s.bots![0].think = 1e9
  g.s.units = []
  for (let x = X - 12; x < X + 18; x++) for (let y = 45; y < 84; y++) g.terrain[idx(x, y)] = 'erba'
  const res = g.s.players[0].res
  for (const r of Object.keys(res) as (keyof typeof res)[]) res[r] = 9999
  for (let y = 54; y <= 74; y++) g.build(y === 64 ? 'porta' : 'muro', X, y)
  return g
}
const go = (g: Game, men: { goal: number | null }[], seconds: number, each = () => {}) => {
  for (let t = 0; t < seconds * 20 && men.some(u => u.goal !== null); t++) { g.tick(.05); each() }
}
const kindAt = (g: Game, i: number) => g.occ.get(i)?.kind

describe('scale', () => {
  it('senza scala non si sale, e l’ordine lo dice', () => {
    const g = field(), men = [0, 1, 2].map(i => g.spawn('arciere', 45, 60 + i))
    expect(g.command(0, { k: 'order', ids: men.map(u => u.id), x: X, y: 60 })).toMatch(/scala/)
    go(g, men, 30)
    for (const u of men) { expect(u.goal).toBeNull(); expect(g.wallAt(u.tile, 0)).toBeNull() }
  })
  it('si sale e si scende solo dalla scala, dai piedi alla cima', () => {
    const g = field()
    expect(g.build('scala', X - 1, 60)).toBe(true)
    const men = Array.from({ length: 8 }, (_, i) => g.spawn(i % 2 ? 'spadaccino' : 'arciere', 44 + (i >> 2), 66 + i % 4)), was = men.map(u => u.tile)
    const watch = () => men.forEach((u, i) => {
      if (u.tile === was[i]) return
      const up = (t: number) => !!g.wallAt(t, 0)
      if (up(u.tile) !== up(was[i])) expect(kindAt(g, up(u.tile) ? was[i] : u.tile), 'cambio di quota').toBe('scala')
      if (kindAt(g, u.tile) === 'scala' && !up(was[i])) expect(was[i]).toBe(idx(X - 2, 60))
      was[i] = u.tile
    })
    // il posto è oltre la porta: ci si arriva passando in quota
    expect(g.command(0, { k: 'order', ids: men.map(u => u.id), x: X, y: 70 })).toBeNull()
    go(g, men, 90, watch)
    for (const u of men) { expect(g.wallAt(u.tile, 0)?.kind).toBe('muro'); expect(u.y).toBeGreaterThan(64) }
    g.command(0, { k: 'order', ids: men.map(u => u.id), x: 44, y: 68 })
    go(g, men, 120, watch)
    for (const u of men) { expect(u.goal).toBeNull(); expect(g.occ.get(u.tile)).toBeUndefined() }
  })
  it('macchine e cavalli non salgono', () => {
    const g = field()
    g.build('scala', X - 1, 60)
    const men = (['mangano', 'cavaliere'] as UKind[]).map((k, i) => g.spawn(k, 44, 60 + 3 * i, 0, UNITS[k].enemy))
    g.command(0, { k: 'order', ids: men.map(u => u.id), x: X, y: 60 })
    go(g, men, 40)
    for (const u of men) expect(g.wallAt(u.tile, 0)).toBeNull()
  })
  it('si posa accanto a un muro, coi piedi liberi, e nessuno ci costruisce davanti', () => {
    const g = field()
    expect(g.buildError('scala', X - 5, 60)).toMatch(/accanto a un muro/)
    expect(g.build('scala', X - 1, 60)).toBe(true)
    expect(g.stairs.get(idx(X - 1, 60))).toMatchObject({ head: idx(X, 60), foot: idx(X - 2, 60) })
    expect(g.buildError('casa', X - 3, 60)).toMatch(/piedi/)
    expect(g.command(0, { k: 'stair', x: X, y: 70 })).toBeNull()
    expect(g.owned(0).filter(b => b.kind === 'scala')).toHaveLength(2)
  })
  it('se la scala crolla chi è lassù si cala, ma nessun altro sale', () => {
    const g = field()
    g.build('scala', X - 1, 60)
    const u = g.spawn('arciere', 45, 60)
    g.order([u.id], X, 58); go(g, [u], 30)
    expect(g.wallAt(u.tile, 0)).not.toBeNull()
    g.demolish(X - 1, 60)
    g.order([u.id], 44, 60); go(g, [u], 40)
    expect([u.x, u.y]).toEqual([44, 60])
    expect(g.command(0, { k: 'order', ids: [u.id], x: X, y: 60 })).toMatch(/scala/)
  })
  it('le partite di prima trovano le scale già al loro posto', () => {
    const s = structuredClone(field().s) as any
    s.v = 4
    const g = new Game(s), top = g.heights(idx(X, 60), 0)
    expect(g.climbable(top, 0)).toBe(true)
    expect(g.s.v).toBe(5)
  })
  it('i castelli dei signori hanno le loro', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro', walled: true, rules: { war: true, tactics: true } })
    expect(g.owned(1).filter(b => b.kind === 'scala').length).toBeGreaterThan(1)
    for (const t of g.owned(1).filter(b => b.kind === 'torre')) expect(g.climbable(g.heights(idx(t.x, t.y), 1), 1)).toBe(true)
  })
})

describe('movimento fluido', () => {
  it('da stati a singhiozzo esce un passo regolare', () => {
    const g = field(), u = g.spawn('spadaccino', 40, 50), pace = UNITS.spadaccino.speed
    g.order([u.id], 46, 50)
    let sim = 0, real = 0, acc = 0, post = 0, prev = 0
    const steps: number[] = []
    for (let n = 0; n < 200; n++) {
      real += 1 / 60
      // il worker si sveglia ogni 33 ms e fa passi interi da 50, come in partita
      if (real >= post) { post += .033; for (acc = real - sim; acc >= .05; acc -= .05) { g.tick(.05); sim += .05 } }
      glide(g, 100 + real)
      const { x } = placeOf(g, u)
      if (n > 60 && x < 45) steps.push((x - prev) * 60)
      prev = x
    }
    expect(steps.length).toBeGreaterThan(60)
    expect(Math.min(...steps)).toBeGreaterThan(pace * .75)
    expect(Math.max(...steps)).toBeLessThan(pace * 1.25)
  })
  it('sulla scala i piedi salgono un po’ alla volta', () => {
    const g = field()
    g.build('scala', X - 1, 60)
    const u = g.spawn('arciere', 46, 60), lifts: number[] = []
    g.order([u.id], X, 60)
    for (let n = 0; n < 240; n++) { g.tick(.05); glide(g, 500 + n * .05); lifts.push(placeOf(g, u).lift) }
    expect(lifts[0]).toBe(0)
    expect(lifts.at(-1)).toBe(WALL_TOP)
    for (let i = 1; i < lifts.length; i++) { expect(lifts[i]).toBeGreaterThanOrEqual(lifts[i - 1]); expect(lifts[i] - lifts[i - 1]).toBeLessThan(9) }
  })
})
