import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { DITCH } from '../src/data'
import { CINTA, enclosure } from '../src/cinta'
import { afford, around, digLeft, DIG, thicken } from '../src/moat'
import { idx } from '../src/path'
import { fullHp } from '../src/state'

const run = (g: Game, s: number) => { for (let t = 0; t < s; t += .05) g.tick(.05) }
/** Un prato sgombro con un quadrato di mura attorno alla rocca, la porta a sud. */
function castle(tactics = true, gap = false) {
  const g = new Game(undefined, 'facile', 'solo', { rules: { tactics, world: true } })
  g.terrain.fill('erba')
  g.s.units = []; g.s.timer = 1e9
  g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.reindex()
  const k = g.s.buildings[0], R = 5, cx = k.x + 1, cy = k.y + 1
  Object.assign(g.s.players[0].res, { legno: 5000, pietra: 5000, ferro: 500, oro: 500, pane: 5000 })
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (Math.max(Math.abs(i), Math.abs(j)) === R && !(gap && i === R && Math.abs(j) < 2)) g.build(i === 0 && j === R ? 'porta' : 'muro', cx + i, cy + j)
  return { g, cx, cy, R }
}
const count = (g: Game, kind: string) => g.s.buildings.filter(b => b.kind === kind).length

describe('fossati', () => {
  it('si scavano a poco a poco: finché manca l’acqua ci si passa', () => {
    const { g, cx, cy } = castle()
    for (let i = 0; i < 20; i++) expect(g.command(0, { k: 'build', kind: 'fossato', x: cx - 10 + i, y: cy + 9 })).toBeNull()
    const first = g.occ.get(idx(cx - 10, cy + 9))!, last = g.occ.get(idx(cx + 9, cy + 9))!
    expect(first.dig).toBe(0)
    expect(g.open(first)).toBe(true)
    const left = digLeft(g, 0)
    expect(left).toBeGreaterThan(0)
    run(g, DIG.time + 1.5)
    expect(first.dig).toBeUndefined()
    expect(g.open(first)).toBe(false)
    expect(last.dig).toBe(0)
    run(g, 80)
    expect(g.s.buildings.some(b => b.dig !== undefined)).toBe(false)
    expect(digLeft(g, 0)).toBe(0)
  })
  it('col nemico addosso non si scava', () => {
    const { g, cx, cy } = castle()
    g.build('fossato', cx, cy + 12)
    const foe = g.spawn('predone', cx + 1, cy + 13)
    foe.hp = 1e6
    const b = g.occ.get(idx(cx, cy + 12))!
    for (let i = 0; i < 100; i++) { foe.x = cx + 1; foe.y = cy + 13; foe.tile = idx(cx + 1, cy + 13); g.tick(.05) }
    expect(b.dig).toBe(0)
  })
  it('senza le regole nuove è pronto subito', () => {
    const { g, cx, cy } = castle(false)
    g.build('fossato', cx, cy + 9)
    expect(g.occ.get(idx(cx, cy + 9))!.dig).toBeUndefined()
  })
  it('il giro sta fuori dalle mura, chiuso, col ponte davanti alla porta', () => {
    const { g, cx, cy, R } = castle()
    const pits = (w: number) => around(g, 0, w).filter(o => o.kind !== 'pozzo'), works = pits(1)
    expect(works).toHaveLength(8 * (R + 1))
    expect(works.every(w => Math.max(Math.abs(w.x - cx), Math.abs(w.y - cy)) === R + 1)).toBe(true)
    expect(works.filter(w => w.kind === 'ponte')).toEqual([{ kind: 'ponte', x: cx, y: cy + R + 1 }])
    expect(pits(2)).toHaveLength(8 * (R + 1) + 8 * (R + 2))
    const before = g.s.players[0].res.legno, { cost } = afford(g, 0, around(g, 0))
    expect(g.command(0, { k: 'giro', wide: 1, g: 7 })).toBeNull()
    expect(before - g.s.players[0].res.legno).toBe(cost.legno)
    expect([count(g, 'fossato'), count(g, 'ponte')]).toEqual([8 * (R + 1) - 1, 1])
    expect(around(g, 0)).toEqual([])
    // un solo annulla lo toglie tutto
    g.command(0, { k: 'undo' })
    expect([count(g, 'fossato'), count(g, 'ponte')]).toEqual([0, 0])
  })
  it('con le mura ancora aperte resta comunque all’esterno', () => {
    const { g, cx, cy, R } = castle(true, true), works = around(g, 0).filter(o => o.kind !== 'pozzo')
    expect(works.length).toBeGreaterThan(20)
    expect(works.every(w => Math.max(Math.abs(w.x - cx), Math.abs(w.y - cy)) >= R)).toBe(true)
  })
  it('scava fin dove bastano le scorte, e senza mura rifiuta', () => {
    const { g } = castle()
    g.s.players[0].res.legno = 60
    const { good } = afford(g, 0, around(g, 0))
    expect(good.length).toBeGreaterThan(0)
    expect(g.command(0, { k: 'giro', wide: 1 })).toBeNull()
    expect(count(g, 'fossato') + count(g, 'ponte')).toBe(good.length)
    expect(g.s.players[0].res.legno).toBeGreaterThanOrEqual(0)
    const bare = new Game(undefined, 'facile', 'solo', { rules: { tactics: true } })
    expect(bare.command(0, { k: 'giro', wide: 1 })).toMatch(/mura/)
  })
  it('le sponde di pietra raddoppiano la resistenza, solo a scavo finito, e non toccano le mura', () => {
    const { g, cx, cy, R } = castle()
    g.command(0, { k: 'giro', wide: 1 })
    expect(g.command(0, { k: 'improve', x: cx + 1, y: cy + R + 1, all: true })).toMatch(/scavo/)
    run(g, 90)
    expect(g.command(0, { k: 'improve', x: cx + 1, y: cy + R + 1, all: true })).toBeNull()
    const moat = g.s.buildings.filter(b => b.kind === 'fossato')
    expect(moat.every(b => b.up === 1 && b.hp === fullHp(b) && b.hp === 500)).toBe(true)
    expect(g.s.buildings.filter(b => b.kind === 'muro').every(b => !b.up)).toBe(true)
  })
  it('la linea doppia cresce lontano dalla rocca e non lascia varchi all’angolo', () => {
    expect(thicken([[5, 10], [6, 10], [7, 10]], [6, 0]).filter(o => o[1] === 11)).toHaveLength(3)
    expect(thicken([[9, 10], [10, 10], [10, 9]], [0, 0])).toEqual(expect.arrayContaining([[10, 11], [11, 10], [11, 11], [11, 9]]))
  })
})

/** Un canale lungo davanti a un prato, col nemico di là. */
function line(wet: 'pozzo' | 'lago' | null, up = false) {
  const { g, cx, cy } = castle()
  for (let i = -20; i <= 20; i++) { g.build('fossato', cx + i, cy + 12); const b = g.occ.get(idx(cx + i, cy + 12))!; delete b.dig; if (up) { b.up = 1; b.hp = fullHp(b) } }
  if (wet === 'lago') g.terrain[idx(cx - 21, cy + 13)] = 'acqua'
  if (wet === 'pozzo') g.build('pozzo', cx, cy + 10)
  g.reindex()
  const moat = (i: number) => g.occ.get(idx(cx + i, cy + 12))!
  return { g, cx, cy, moat }
}
describe('acqua nei fossati', () => {
  it('arriva da un lago o da un pozzo; altrimenti il fossato resta asciutto', () => {
    const none = line(null), lake = line('lago'), well = line('pozzo')
    expect(none.g.dry.size).toBe(41)
    expect(lake.g.dry.size).toBe(0)
    expect(well.g.dry.size).toBe(0)
    // tolto il pozzo l'acqua se ne va
    well.g.demolish(well.cx, well.cy + 10, 0)
    expect(well.g.dry.size).toBe(41)
  })
  it('un pozzo solo non basta per un canale lunghissimo', () => {
    const { g, cx, cy } = line('pozzo')
    for (let i = -20; i <= 20; i++) { g.build('fossato', cx + i, cy + 15); delete g.occ.get(idx(cx + i, cy + 15))!.dig }
    for (const y of [13, 14]) { g.build('fossato', cx + 20, cy + y); delete g.occ.get(idx(cx + 20, cy + y))!.dig }
    g.reindex()
    expect(g.dry.size).toBe(84 - DITCH.feeds)
  })
  it('nell’asciutto si cala chi va a piedi, ferendosi; i cavalli no', () => {
    const { g, cx, cy } = line(null)
    const man = g.spawn('lanciere', cx, cy + 15, 0, true), full = man.hp
    man.owner = -1; man.hunt = true
    g.order([man.id], cx, cy + 8, -1)
    run(g, 9)
    expect(man.y).toBeLessThan(cy + 11)
    expect(full - man.hp).toBeGreaterThanOrEqual(DITCH.stakes)
    expect(g.s.buildings.some(b => b.full)).toBe(false)
  })
  it('le partite di prima hanno i fossati già pieni', () => {
    const { g } = line(null), old = JSON.parse(JSON.stringify(g.s))
    delete old.springs
    expect(new Game(old).dry.size).toBe(0)
  })
})

describe('assalto al fossato', () => {
  const storm = (kind: 'lanciere' | 'geniere', n: number, up = false) => {
    const w = line('pozzo', up)
    const men = Array.from({ length: n }, (_, i) => { const u = w.g.spawn(kind, w.cx - 2 + i % 5, w.cy + 20 + (i / 5 | 0), 0, true); u.owner = -1; u.hunt = true; return u })
    w.g.order(men.map(u => u.id), w.cx, w.cy + 9, -1)
    return { ...w, men }
  }
  it('gli uomini portano fascine, lo colmano e passano; poi lo si riscava', () => {
    const { g, men, moat, cy } = storm('lanciere', 8)
    run(g, 1)
    expect(men.every(u => u.bundle)).toBe(true)
    let filled: number | undefined
    for (let t = 0; t < 40 && filled === undefined; t++) { run(g, 1); for (let i = -20; i <= 20; i++) if (moat(i).full) filled = i }
    expect(filled).toBeDefined()
    expect(g.open(moat(filled!))).toBe(true)
    expect(men.some(u => !u.bundle)).toBe(true)
    run(g, 15)
    expect(men.some(u => u.y < cy + 12)).toBe(true)
    g.s.units = []
    run(g, 20)
    expect(g.s.buildings.some(b => b.kind === 'fossato' && (b.full || b.dig !== undefined))).toBe(false)
  })
  it('i genieri stendono una passerella, che si toglie a pericolo passato', () => {
    const { g, men, moat, cy } = storm('geniere', 1)
    run(g, 22)
    expect(men[0].y).toBeLessThan(cy + 12)
    expect(Array.from({ length: 41 }, (_, i) => moat(i - 20)).filter(b => b.ramp)).toHaveLength(1)
    g.s.units = []
    run(g, 2)
    expect(g.s.buildings.some(b => b.ramp)).toBe(false)
  })
})

describe('ponti automatici', () => {
  const scene = () => {
    const w = castle()
    w.g.command(0, { k: 'giro', wide: 1 })
    for (const b of w.g.s.buildings) delete b.dig
    w.g.reindex()
    return { ...w, bridge: w.g.occ.get(idx(w.cx, w.cy + w.R + 1))! }
  }
  const hold = (g: Game, u: { x: number; y: number; tile: number }, x: number, y: number, s: number) => { for (let t = 0; t < s; t += .05) { u.x = x; u.y = y; u.tile = idx(x, y); g.tick(.05) } }
  it('si alzano col nemico vicino e si riabbassano quando se ne va', () => {
    const { g, bridge, cx, cy, R } = scene()
    expect(bridge.auto).toBe(true)
    const foe = g.spawn('predone', cx, cy + R + 7); foe.hp = 1e6
    hold(g, foe, cx, cy + R + 7, 1.2)
    expect(bridge.raised).toBe(true)
    hold(g, foe, cx, cy + R + 30, 1.2)
    expect(bridge.raised).toBeUndefined()
  })
  it('per i nostri si abbassano', () => {
    const { g, bridge, cx, cy, R } = scene()
    bridge.raised = true; g.rethink()
    const foe = g.spawn('predone', cx + 9, cy + R + 1); foe.hp = 1e6
    const man = g.spawn('lanciere', cx, cy + R + 6, 0, false)
    g.order([man.id], cx + 1, cy + 3, 0)
    let inmost = man.y    // entrato, senza ordini torna fuori a battersi
    for (let i = 0; i < 160; i++) { foe.x = cx + 9; foe.y = cy + R + 1; foe.tile = idx(cx + 9, cy + R + 1); man.hp = 60; g.tick(.05); inmost = Math.min(inmost, man.y) }
    expect(inmost).toBeLessThan(cy + R)
  })
  it('mossi a mano restano come li si mette; un comando vale per tutti', () => {
    const { g, bridge, cx, cy, R } = scene(), at = { x: cx, y: cy + R + 1 }
    expect(g.command(0, { k: 'lift', ...at })).toBeNull()
    expect([bridge.raised, bridge.auto]).toEqual([true, undefined])
    run(g, 2)
    expect(bridge.raised).toBe(true)
    expect(g.command(0, { k: 'lift', ...at, auto: true, all: true })).toBeNull()
    run(g, 1)
    expect([bridge.raised, bridge.auto]).toEqual([undefined, true])
    expect(g.command(0, { k: 'lift', ...at, all: true })).toBeNull()
    expect(bridge.raised).toBe(true)
  })
})

describe('cerchia di mura', () => {
  const field = () => {
    const g = new Game(undefined, 'facile', 'solo', { rules: { tactics: true } })
    g.terrain.fill('erba'); g.s.units = []; g.s.timer = 1e9
    g.s.buildings = g.s.buildings.filter(b => b.kind === 'rocca'); g.reindex()
    const k = g.s.buildings[0]
    Object.assign(g.s.players[0].res, { legno: 5000, pietra: 5000 })
    return { g, cx: k.x + 1, cy: k.y + 1 }
  }
  /** Da fuori non si arriva alla rocca senza passare da una porta. */
  const shut = (g: Game, cx: number, cy: number) => {
    const seen = new Set([idx(cx + 25, cy)]), queue = [[cx + 25, cy]]
    for (const [x, y] of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const i = idx(x + dx, y + dy), b = g.occ.get(i)
      if (Math.max(Math.abs(x + dx - cx), Math.abs(y + dy - cy)) > 26 || seen.has(i) || (b && ['muro', 'porta', 'torre'].includes(b.kind))) continue
      seen.add(i); queue.push([x + dx, y + dy])
    }
    return !seen.has(idx(cx, cy))
  }
  for (const [size, { name }] of CINTA.entries()) it(`${name}: chiusa, con due porte, quattro torri e la scala`, () => {
    const { g, cx, cy } = field()
    expect(g.command(0, { k: 'cinta', size, g: 3 })).toBeNull()
    expect([count(g, 'porta'), count(g, 'torre'), count(g, 'scala')]).toEqual([2, 4, 1])
    expect(shut(g, cx, cy)).toBe(true)
    expect(enclosure(g, 0, size)).toEqual([])
  })
  it('gira attorno alle case che stanno a cavallo', () => {
    const { g, cx, cy } = field()
    expect(g.build('casa', cx + 7, cy - 3)).toBe(true)
    expect(g.build('casa', cx - 2, cy + 6)).toBe(true)
    const gaps: number[] = []
    enclosure(g, 0, 0, gaps)
    expect(gaps).toEqual([])
    g.command(0, { k: 'cinta', size: 0 })
    expect(shut(g, cx, cy)).toBe(true)
    expect(count(g, 'casa')).toBe(2)
  })
  it('con poca pietra comincia, e poi si riprende da dove si era', () => {
    const { g, cx, cy } = field()
    g.s.players[0].res.pietra = 80
    expect(g.command(0, { k: 'cinta', size: 0 })).toBeNull()
    expect(shut(g, cx, cy)).toBe(false)
    g.s.players[0].res.pietra = 5000
    g.command(0, { k: 'cinta', size: 0 })
    expect(shut(g, cx, cy)).toBe(true)
    expect(count(g, 'porta')).toBe(2)
  })
})

describe('signori avversari', () => {
  it('finite le mura scavano tutto il giro, coi ponti alle porte e l’acqua', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'cenere', walled: true, seed: 4, rules: { war: true, tactics: true } })
    g.terrain.fill('erba'); g.reindex()
    const k = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
    g.build('caserma', k.x - 5, k.y - 5, 1)
    for (let t = 0; t < 130; t += .05) { Object.assign(g.s.players[1].res, { legno: 900, pietra: 900 }); g.tick(.05) }
    const mine = (kind: string) => g.s.buildings.filter(b => b.owner === 1 && b.kind === kind).length
    expect(mine('fossato')).toBeGreaterThan(90)
    expect(mine('ponte')).toBe(2)
    expect(mine('pozzo')).toBe(2)
    expect(around(g, 1)).toEqual([])
  }, 30000)
})
