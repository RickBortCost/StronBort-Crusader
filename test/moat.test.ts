import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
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
    const works = around(g, 0)
    expect(works).toHaveLength(8 * (R + 1))
    expect(works.every(w => Math.max(Math.abs(w.x - cx), Math.abs(w.y - cy)) === R + 1)).toBe(true)
    expect(works.filter(w => w.kind === 'ponte')).toEqual([{ kind: 'ponte', x: cx, y: cy + R + 1 }])
    expect(around(g, 0, 2)).toHaveLength(8 * (R + 1) + 8 * (R + 2))
    const before = g.s.players[0].res.legno, { cost } = afford(g, 0, works)
    expect(g.command(0, { k: 'giro', wide: 1, g: 7 })).toBeNull()
    expect(before - g.s.players[0].res.legno).toBe(cost.legno)
    expect([count(g, 'fossato'), count(g, 'ponte')]).toEqual([8 * (R + 1) - 1, 1])
    expect(around(g, 0)).toEqual([])
    // un solo annulla lo toglie tutto
    g.command(0, { k: 'undo' })
    expect([count(g, 'fossato'), count(g, 'ponte')]).toEqual([0, 0])
  })
  it('con le mura ancora aperte resta comunque all’esterno', () => {
    const { g, cx, cy, R } = castle(true, true), works = around(g, 0)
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
