import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { DRENCH, KINDLE, MAP, TUNNEL } from '../src/data'
import { basin, depth, FOREVER } from '../src/acque'
import { outwork, yard } from '../src/barbacane'
import { CINTA, enclosure } from '../src/cinta'
import { heard } from '../src/gallerie'
import { around } from '../src/moat'
import { idx } from '../src/path'
import { fullHp } from '../src/state'

const run = (g: Game, s: number) => { for (let t = 0; t < s; t += .05) g.tick(.05) }
function field(war = false) {
  const g = new Game(undefined, 'facile', war ? 'sfida' : 'solo', { rules: { tactics: true, world: true } })
  g.terrain.fill('erba')
  g.s.units = []; g.s.timer = 1e9
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.reindex()
  const k = g.s.buildings.find(b => b.owner === 0)!
  for (const me of g.s.players) Object.assign(me.res, { legno: 5000, pietra: 5000, ferro: 500, oro: 500, pane: 5000 })
  return { g, cx: k.x + 1, cy: k.y + 1 }
}
const at = (g: Game, x: number, y: number) => g.occ.get(idx(x, y))!
/** Un canale di 41 caselle a sud della rocca, col pozzo. */
function canal(war = false) {
  const { g, cx, cy } = field(war)
  for (let i = -20; i <= 20; i++) { g.build('fossato', cx + i, cy + 12); delete at(g, cx + i, cy + 12).dig }
  g.build('pozzo', cx, cy + 10)
  g.reindex()
  return { g, cx, cy, y: cy + 12 }
}

describe('chiuse e dighe', () => {
  it('la chiusa va solo sul fossato, e annullando il fossato torna', () => {
    const { g, cx, y } = canal()
    expect(g.command(0, { k: 'build', kind: 'chiusa', x: cx, y: y + 3 })).toBe('Va messa su un tratto di fossato')
    expect(g.command(0, { k: 'build', kind: 'chiusa', x: cx, y, g: 9 })).toBeNull()
    expect(at(g, cx, y).kind).toBe('chiusa')
    expect(g.dry.size).toBe(0)
    expect(g.command(0, { k: 'undo' })).toBeNull()
    expect(at(g, cx, y).kind).toBe('fossato')
  })
  it('aperta, allaga il campo verso l’esterno, rallenta e abbassa il fossato, poi tutto torna', () => {
    const { g, cx, cy, y } = canal()
    g.command(0, { k: 'build', kind: 'chiusa', x: cx, y })
    const wet = basin(g, at(g, cx, y))
    expect(wet.length).toBeGreaterThan(40)
    expect(wet.every(i => ((i / MAP) | 0) > cy)).toBe(true)
    const walk = () => { const u = g.spawn('predone', cx - 5, y + 3); u.owner = 0; g.command(0, { k: 'order', ids: [u.id], x: cx + 5, y: y + 3 }); let t = 0; while (u.goal !== null && t < 60) { g.tick(.05); t += .05 } g.s.units = []; return t }
    const before = walk()
    expect(g.command(0, { k: 'sluice', x: cx, y })).toBeNull()
    expect(g.command(0, { k: 'sluice', x: cx, y })).toBe('L’acqua deve risalire')
    expect(g.dry.has(idx(cx + 3, y))).toBe(true)
    expect(g.dry.has(idx(cx + 20, y)) || DRENCH.drain > 40).toBe(true)
    expect(walk()).toBeGreaterThan(before * 1.5)
    expect(depth(g.s.floods![0], g.s.time)).toBeGreaterThan(.5)
    run(g, DRENCH.time + DRENCH.mud + 2)
    expect(g.s.floods).toBeUndefined()
    expect(g.flooded.size).toBe(0)
    expect(g.dry.size).toBe(0)
  })
  it('l’acqua invade le gallerie', () => {
    const { g, cx, cy, y } = canal(true)
    for (let i = -2; i <= 2; i++) g.build('muro', cx + i, cy + 9)
    g.command(0, { k: 'build', kind: 'chiusa', x: cx, y })
    const m = g.spawn('geniere', cx, y + 3); m.owner = 1; m.goal = null; m.tile = idx(cx, y + 3)
    m.dig = { to: at(g, cx, cy + 9).id, t: 3 }
    const hp = m.hp
    expect(g.command(0, { k: 'sluice', x: cx, y })).toBeNull()
    expect(m.dig).toBeUndefined()
    expect(m.hp).toBeLessThan(hp)
  })
  it('il nemico rompe l’argine, e chi difende lo richiude a pericolo passato', () => {
    const { g, cx, y } = canal(true)
    const men = [0, 1].map(i => { const u = g.spawn('geniere', cx + i, y + 3); u.owner = 1; return u })
    expect(g.command(1, { k: 'breach', ids: men.map(u => u.id), x: cx, y })).toBeNull()
    run(g, 14)
    expect(at(g, cx, y).leak).toBe(FOREVER)
    expect(g.dry.has(idx(cx + 4, y))).toBe(true)
    expect(at(g, cx, y).full).toBeUndefined()
    g.s.units = []
    run(g, DRENCH.mend + 2)
    expect(at(g, cx, y).leak).toBeUndefined()
    expect(g.dry.size).toBe(0)
    expect(g.command(0, { k: 'breach', ids: [], x: cx, y })).toBe('Scegliete un fossato nemico')
  })
  it('il pozzo avvelenato non riempie più il fossato, per un po’', () => {
    const { g, cx, cy, y } = canal(true)
    const spy = g.spawn('sabotatore', cx + 1, cy + 8); spy.owner = 1
    spy.goal = idx(cx, cy + 10)
    run(g, 12)
    expect(at(g, cx, cy + 10).foul).toBeGreaterThan(g.s.time)
    expect(g.dry.has(idx(cx, y))).toBe(true)
    run(g, DRENCH.foul + 2)
    expect(g.dry.size).toBe(0)
  })
})

describe('fuoco sulle fascine', () => {
  const filled = () => {
    const c = canal(true)
    for (const i of [-1, 0, 1]) { const b = at(c.g, c.cx + i, c.y); b.full = true; b.dig = 0 }
    c.g.reindex(); c.g.sky.rain = 0
    return c
  }
  it('la pece dalla porta le brucia, e il fossato si riapre', () => {
    const { g, cx, cy, y } = filled()
    g.build('porta', cx, cy + 10 - 1); const gate = at(g, cx, cy + 9)
    expect(g.command(0, { k: 'torch', x: cx, y: cy + 9 })).toBe('Serve l’olio bollente sulla porta')
    gate.oil = { left: 2, cd: 0 }
    const foe = g.spawn('predone', cx, y + 1); foe.owner = 1; foe.goal = null; foe.post = foe.tile
    const hp = foe.hp
    expect(g.command(0, { k: 'torch', x: cx, y: cy + 9 })).toBeNull()
    expect(gate.oil!.left).toBe(1)
    run(g, KINDLE.time + 3)
    expect(foe.hp).toBeLessThan(hp)
    for (const i of [-1, 0, 1]) { const b = at(g, cx + i, y); expect([b.full, b.dig, b.hp]).toEqual([undefined, undefined, fullHp(b)]) }
    expect(g.open(at(g, cx, y))).toBe(false)
  })
  it('le accendono gli arcieri col braciere, ma non sotto la pioggia', () => {
    for (const rain of [0, .8]) {
      const { g, cx, cy, y } = filled()
      const sky = { ...g.sky, rain }
      Object.defineProperty(g, 'sky', { get: () => sky, set: () => {} })
      g.build('braciere', cx + 2, cy + 8)
      for (let i = 0; i < 4; i++) { const u = g.spawn('arciere', cx - 2 + i, cy + 7); u.owner = 0; u.goal = null; u.post = u.tile }
      for (const i of [-1, 0, 1]) at(g, cx + i, y).dig = 0
      let lit = false
      // è questione di fortuna, scoccata per scoccata: qui la sorte è sempre la stessa
      let roll = 7; g.random = () => (roll = roll * 48271 % 2147483647) / 2147483647
      for (let t = 0; t < (rain ? 40 : 200) && !lit; t += .05) { g.tick(.05); lit ||= [-1, 0, 1].some(i => at(g, cx + i, y).burn !== undefined) }
      expect(lit).toBe(!rain)
    }
  })
})

describe('barbacane', () => {
  const gated = (w: number) => {
    const c = field(true), { g, cx, cy } = c
    for (let i = -8; i <= 8; i++) g.build(i ? 'muro' : 'porta', cx + i, cy + 10)
    for (let n = 1; n <= w; n++) for (let i = -8; i <= 8; i++) { g.build(i ? 'fossato' : 'ponte', cx + i, cy + 10 + n); delete at(g, cx + i, cy + 10 + n).dig }
    g.reindex()
    return c
  }
  for (const w of [0, 1, 2]) it(`oltre ${w} file di fossato: seconda porta, due torri e la scala`, () => {
    const { g, cx, cy } = gated(w)
    expect(g.command(0, { k: 'barbacane', x: cx, y: cy + 10, g: 4 })).toBeNull()
    const out = at(g, cx, cy + 15 + w)
    expect([out.kind, out.out]).toEqual(['porta', 3])
    const n = (k: string) => g.s.buildings.filter(b => b.kind === k).length
    expect([n('porta'), n('torre'), n('scala')]).toEqual([2, 2, 1])
    // il recinto è chiuso: da fuori ci si entra solo dalla porta
    const cage = new Set(yard(out)), seen = new Set([idx(cx, cy + 25)]), line = [idx(cx, cy + 25)]
    for (const i of line) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy, j = idx(x, y); if (Math.abs(x - cx) < 14 && y > cy + 10 && y < cy + 27 && !seen.has(j) && !(g.occ.has(j) && g.occ.get(j)!.kind !== 'scala')) { seen.add(j); line.push(j) } }
    expect([...cage].some(i => seen.has(i))).toBe(false)
    expect(outwork(g, at(g, cx, cy + 10), 0)).toBe('Il barbacane c’è già')
    // il fossato attorno non invade il recinto
    expect(around(g, 0).some(o => cage.has(idx(o.x, o.y)))).toBe(false)
  })
  it('la porta esca si chiude alle spalle di chi entra', () => {
    const { g, cx, cy } = gated(1)
    g.command(0, { k: 'barbacane', x: cx, y: cy + 10 })
    const b = at(g, cx, cy + 16)
    expect(g.command(0, { k: 'snare', x: cx, y: cy + 10 })).toBe('Serve la porta di un barbacane')
    expect(g.command(0, { k: 'snare', x: cx, y: cy + 16 })).toBeNull()
    expect(b.ajar).toBe(FOREVER)
    const men = [0, 1, 2, 3].map(i => { const u = g.spawn('predone', cx - 1 + i % 3, cy + 13 + (i > 2 ? 1 : 0)); u.owner = 1; u.hp = 1e5; u.goal = null; u.post = u.tile; return u })
    run(g, .6)
    expect(b.ajar).toBeUndefined()
    expect(g.pinned.size).toBeGreaterThan(2)
    g.s.units = g.s.units.filter(u => !men.includes(u))
    run(g, 1)
    expect(b.ajar).toBe(FOREVER)
  })
})

describe('gallerie contro gallerie', () => {
  const siege = (n: number, guards: number) => {
    const { g, cx, cy } = field(true)
    for (let i = -8; i <= 8; i++) g.build('muro', cx + i, cy + 10)
    const wall = at(g, cx, cy + 10), m = g.spawn('geniere', cx, cy + 14)
    m.owner = 1; m.goal = null; m.post = m.tile; m.dig = { to: wall.id, t: 0 }
    const ours = Array.from({ length: n }, (_, i) => { const u = g.spawn('spadaccino', cx - 2 + i, cy + 5); u.owner = 0; u.goal = null; u.post = u.tile; return u })
    const escort = () => { for (let i = 0; i < guards; i++) { const u = g.spawn('spadaccino', cx + 1 + i % 2, cy + 14 + (i >> 1)); u.owner = 1; u.goal = null; u.post = u.tile } }
    return { g, cx, cy, m, wall, ours, escort }
  }
  it('senza catino non si sente niente', () => {
    const { g, m } = siege(4, 0)
    run(g, 4)
    expect(m.dig?.heard).toBeUndefined()
    expect(g.command(0, { k: 'counter', ids: [], to: m.id })).toBe('Nessuna galleria da raggiungere')
  })
  it('col catino li si scopre, si scende e si vince', () => {
    const { g, cx, cy, m, wall, ours } = siege(4, 0)
    g.build('catino', cx + 3, cy + 7)
    run(g, TUNNEL.ear + 1)
    expect(heard(g, 0).map(h => h.man.id)).toEqual([m.id])
    expect(g.command(0, { k: 'counter', ids: [], to: m.id })).toBeNull()
    run(g, 14)
    expect(g.s.units.includes(m) && m.hp > 0).toBe(false)
    expect(g.s.buildings.includes(wall)).toBe(true)
    expect(ours.every(u => !u.under && u.counter === undefined)).toBe(true)
    expect(g.s.stats[0].tunnels).toBe(1)
  })
  it('uno solo contro la scorta ci lascia la pelle', () => {
    const { g, cx, cy, m, ours, escort } = siege(1, 3)
    m.hp = 400
    g.build('catino', cx + 3, cy + 7)
    run(g, TUNNEL.ear + 1)
    g.command(0, { k: 'counter', ids: [ours[0].id], to: m.id })
    for (let t = 0; t < 10 && !ours[0].under; t += .05) g.tick(.05)
    // la scorta è rimasta all'imbocco
    escort()
    run(g, 8)
    expect(g.s.units.includes(ours[0])).toBe(false)
  })
})

describe('cerchia che segue il terreno', () => {
  const shut = (g: Game, cx: number, cy: number) => {
    const seen = new Set([idx(cx + 32, cy)]), queue = [[cx + 32, cy]]
    for (const [x, y] of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const i = idx(x + dx, y + dy), b = g.occ.get(i)
      if (Math.max(Math.abs(x + dx - cx), Math.abs(y + dy - cy)) > 33 || seen.has(i) || g.terrain[i] === 'acqua' || g.terrain[i] === 'roccia' || (b && ['muro', 'porta', 'torre'].includes(b.kind))) continue
      seen.add(i); queue.push([x + dx, y + dy])
    }
    return !seen.has(idx(cx, cy))
  }
  for (const [size, { name }] of CINTA.entries()) for (const lake of [false, true]) it(`${name}${lake ? ', col lago accanto' : ''}: chiusa, con due porte e le torri`, () => {
    const { g, cx, cy } = field()
    if (lake) for (let y = -9; y <= 9; y++) for (let x = 0; x < 8; x++) g.terrain[idx(cx + CINTA[size].r + 1 + x, cy + y)] = 'acqua'
    g.reindex()
    expect(g.command(0, { k: 'cinta', size, land: true, g: 3 })).toBeNull()
    const n = (k: string) => g.s.buildings.filter(b => b.kind === k).length
    expect(n('porta')).toBe(2)
    expect(n('torre')).toBeGreaterThanOrEqual(4)
    expect(shut(g, cx, cy)).toBe(true)
    expect(enclosure(g, 0, size, [], true).filter(w => w.kind !== 'torre')).toEqual([])
  })
})
