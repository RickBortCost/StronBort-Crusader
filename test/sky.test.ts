import { expect, it } from 'vitest'
import { airOf } from '../src/air'
import { chill, foliage, skyOf, snowOn } from '../src/climate'
import { SEASON_TIME } from '../src/data'
import { Game } from '../src/game'

const game = (o = {}) => new Game(undefined, 'normale', 'conquista', { lord: 'ferro', rules: { tactics: true }, ...o })

it('neve, pioggia e colori delle stagioni cambiano a piccoli passi, per due anni interi', () => {
  const g = game(), all = () => [snowOn(g.s), chill(g.s), ...foliage(g.s)]
  let was = all(), top = 0
  for (let t = 0; t <= SEASON_TIME * 8.5; t += .5) {
    g.s.time = t
    const now = all()
    now.forEach((v, i) => expect(Math.abs(v - was[i]), `voce ${i} a ${t}`).toBeLessThan(.03))
    was = now; top = Math.max(top, now[0])
  }
  expect(top).toBe(1)
  g.s.time = 0; expect(all().slice(0, 2)).toEqual([0, 0])
  g.s.time = SEASON_TIME * 3.5; expect(snowOn(g.s)).toBe(1)
  g.s.time = SEASON_TIME * 5; expect(snowOn(g.s)).toBe(0)
})
it('il cielo che si vede segue quello della partita senza salti, e all’apertura è già giusto', () => {
  const g = game(); g.s.time = SEASON_TIME * 3.9; g.sky = skyOf(g.s)
  let t = 5, a = { ...airOf(g, t) }
  expect(a.cover).toBe(1)
  for (let i = 0; i < 60 * 90; i++) {
    t += 1 / 60; g.s.time += 1 / 60; g.sky = skyOf(g.s)
    const b = { ...airOf(g, t) }
    for (const k of ['dusk', 'rain', 'snow', 'cover', 'wet'] as const) expect(Math.abs(b[k] - a[k]), `${k} a ${t}`).toBeLessThan(.02)
    a = b
  }
  expect(a.cover).toBeLessThan(.05)
})
it('nel deserto non nevica', () => { const g = game({ desert: true }); g.s.time = SEASON_TIME * 3.5; expect([snowOn(g.s), chill(g.s)]).toEqual([0, 0]) })
