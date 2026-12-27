import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { LORDS, LordId, PEOPLES, UKind, UNITS } from '../src/data'
import { BOASTS } from '../src/boasts'
import { BOASTS as WRITTEN } from '../tools/battute'
import { crewOf } from '../src/banter'

const far = (Object.keys(LORDS) as LordId[]).filter(l => LORDS[l].people)
const mine = Object.entries(UNITS).filter(([, d]) => d.people) as [UKind, typeof UNITS[UKind]][]

describe('popoli lontani', () => {
  it('ogni popolo ha un signore e truppe sue, e il signore schiera solo quelle del suo popolo', () => {
    for (const p of Object.keys(PEOPLES)) {
      expect(far.some(l => LORDS[l].people === p), p).toBe(true)
      expect(mine.filter(([, d]) => d.people === p).length, p).toBeGreaterThan(1)
    }
    for (const l of Object.keys(LORDS) as LordId[]) for (const k of LORDS[l].units) if (UNITS[k].people) expect(UNITS[k].people, `${l}: ${k}`).toBe(LORDS[l].people)
  })
  it('chi gioca non può arruolarle', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'pascia' })
    const before = g.s.units.length
    for (const [k] of mine) { g.command(0, { k: 'recruit', kind: k }); g.command(0, { k: 'queue', kind: k, n: 3 }) }
    expect(g.s.units.length).toBe(before)
    expect(g.s.players[0].queue ?? []).toEqual([])
  })
  it('in partita il signore le mette in campo', () => {
    for (const lord of far) {
      const g = new Game(undefined, 'normale', 'conquista', { lord })
      const seen = new Set<string>()
      for (let i = 0; i < 20 * 420 && seen.size < 2; i++) { g.tick(.05); if (i % 100 === 0) for (const u of g.soldiers(1)) if (UNITS[u.kind].people) seen.add(u.kind) }
      expect(seen.size, lord).toBeGreaterThan(1)
    }
  }, 60_000)
  it('hanno tutti una voce e qualcosa da dire', () => {
    for (const l of far) for (const [mood, lines] of Object.entries(WRITTEN[l])) expect(lines.length, `${l}: ${mood}`).toBeGreaterThan(0)
    // online ci sono solo le battute già incise: quelle di guerra e le chiacchiere non mancano a nessuno
    for (const l of far) for (const mood of ['start', 'attack', 'threatened', 'winning', 'losing', 'idle'] as const) expect(BOASTS[l][mood].length, `${l}: ${mood}`).toBeGreaterThan(0)
    for (const [k] of mine) expect(crewOf(k)).toBeTruthy()
  })
})
