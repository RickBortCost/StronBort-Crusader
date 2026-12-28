import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { MISSIONS, PEOPLES, People, TALE, UKind, UNITS } from '../src/data'
import { HISTORY } from '../src/history'
import { encode, missionTerrain } from '../src/maps'
import { RAIDERS, keepsOf, layoutFor } from '../src/state'
import { findPath, idx } from '../src/path'
import models from '../public/3d/indice.json'
import atlas from '../src/atlas.json'

const game = (i: number) => {
  const m = MISSIONS[i], mode = m.goal.conquest ? 'conquista' : 'solo'
  const field = missionTerrain(m, i, layoutFor(mode, 1 + (m.lords?.length ?? 0))), map = field ? encode(field) : undefined
  return new Game(undefined, m.difficulty ?? 'normale', mode, { lords: m.lords, desert: m.desert, mission: i, map: map || undefined, sky: m.sky, rules: { war: true, world: true, tactics: true } })
}

describe('campagna storica', () => {
  it('ogni missione ha il suo fatto vero, in ordine di data', () => {
    expect(HISTORY.length).toBe(MISSIONS.length)
    const years = HISTORY.map(h => Number(h.year.match(/\d{3,4}/)![0]))
    // le tre battaglie d'acqua sono pagine ritrovate: un capitolo a sé, col suo ordine
    for (const part of [years.slice(0, 26), years.slice(26)]) expect(part).toEqual([...part].sort((a, b) => a - b))
    HISTORY.forEach((h, i) => {
      expect(h.truth.length, h.place).toBeGreaterThan(80)
      expect(!!h.serves, h.place).toBe(!!MISSIONS[i].lords)
    })
  })
  it('da ogni rocca si raggiunge quella avversaria', () => {
    MISSIONS.forEach((m, i) => {
      if (!m.lords) return
      const g = game(i), at = keepsOf(g.s).map(([x, y]) => idx(x + 1, y + 4))
      for (const to of at.slice(1)) expect(findPath(at[0], to, g.walkCost)?.length, m.name).toBeGreaterThan(0)
    })
  })
  it('le ondate vengono dal popolo giusto', () => {
    for (const [i, m] of MISSIONS.entries()) if (m.raiders) {
      const g = game(i)
      for (let n = 0; n < m.goal.waves!; n++) { g.s.timer = .01; g.tick(.05) }
      const kinds = new Set(g.s.units.filter(u => u.owner === RAIDERS).map(u => UNITS[u.kind].people).filter(Boolean))
      expect([...kinds], m.name).toEqual([m.raiders])
    }
  })
  it('sul lago gelato si cammina, ma non si costruisce; altrove no', () => {
    const i = MISSIONS.findIndex(m => m.sky === 'inverno'), g = game(i), lake = g.terrain.indexOf('acqua')
    expect(lake).toBeGreaterThan(0)
    expect(g.walkCost(lake)).toBe(1)
    expect(g.blockedTerrain(lake)).toBe(true)
    expect(g.season()[0]).toBe('Inverno')
    g.s.sky = undefined
    expect(g.season()[0]).toBe('Primavera')
    expect(g.walkCost(lake)).toBe(Infinity)
  })
  it('una partita della vecchia campagna prosegue come partita libera', () => {
    const old = structuredClone(game(3).s)
    expect(old.tale).toBe(TALE)
    expect(new Game(structuredClone(old)).s.mission).toBe(3)
    delete old.tale
    expect(new Game(old).s.mission).toBeUndefined()
  })
  it('ogni popolo ha rocca, case, caserma e guerrieri suoi nelle due viste', () => {
    for (const folk of Object.keys(PEOPLES) as People[]) for (const kind of ['rocca', 'casa', 'caserma'] as const) for (const end of ['', 'Rotto']) {
      const name = kind + folk[0].toUpperCase() + folk.slice(1)       // render.ts, `buildingName`
      for (const i of kind === 'casa' ? ['', 1, 2] : ['']) { expect(models.models).toContain(name + i + end); expect(atlas).toHaveProperty(name + i + end) }
    }
    for (const k of Object.keys(UNITS) as UKind[]) if (UNITS[k].people) { expect(models.men).toContain(k); expect(atlas).toHaveProperty(k + '_0_w1') }
  })
})
