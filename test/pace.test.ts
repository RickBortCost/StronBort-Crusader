import { expect, test } from 'vitest'
import { density, gate, governor, rate, tempo } from '../src/pace'

const count = (hz: number, fps: number) => { const go = gate(); let n = 0; for (let i = 0; i < hz * 4; i++) if (go(1000 + i * 1000 / hz, fps)) n++; return n / 4 }
test('il limite di fotogrammi vale su ogni schermo', () => {
  expect(count(60, 60)).toBeCloseTo(60, 0)
  expect(Math.abs(count(90, 60) - 60)).toBeLessThan(2)
  expect(Math.abs(count(144, 60) - 60)).toBeLessThan(2)
  expect(Math.abs(count(60, 30) - 30)).toBeLessThan(1)
  expect(count(120, 0)).toBe(120)
  expect([rate('auto', false), rate('auto', true), rate('60', true)]).toEqual([60, 30, 60])
})
/** Una scheda che impiega `cost` ms a dettaglio pieno. */
function play(cost: number, seconds: number, timed: boolean, g = governor(), t = 0) {
  const seen: number[] = []
  for (const end = t + seconds * 1000; t < end;) { const gpu = cost * (.15 + .85 * g.detail ** 2), dt = Math.max(16.7, gpu); t += dt; seen.push(g.step(t, dt, timed ? gpu : 0, 60)) }
  return { g, t, seen }
}
for (const timed of [true, false]) test(`il dettaglio si adatta ${timed ? 'al tempo della scheda' : 'alla durata dei fotogrammi'}`, () => {
  const slow = play(40, 3, timed)
  expect(slow.g.detail).toBeLessThan(.75)
  expect(slow.g.detail).toBeGreaterThanOrEqual(.5)
  expect(play(6, 30, timed, slow.g, slow.t).g.detail).toBe(1)
  expect(play(8, 5, timed).g.detail).toBe(1)
  // al limite non deve continuare a salire e scendere
  const edge = play(24, 90, timed).seen.slice(-1800); let turns = 0
  for (let i = 1; i < edge.length; i++) if (edge[i] !== edge[i - 1]) turns++
  expect(turns).toBeLessThan(5)
})
test('telefono fermo a 30 fotogrammi: si prova a calare, non serve, si torna nitidi', () => {
  const g = governor(.65), seen: number[] = []
  for (let t = 0; t < 120000; t += 33.3) seen.push(g.step(t, 33.3, 0, 60))
  expect(seen.filter(d => d === 1).length / seen.length).toBeGreaterThan(.9)
  // se poi rallenta davvero, si cala lo stesso
  for (let t = 120000; t < 124000; t += 60 * g.detail) g.step(t, 60 * g.detail, 0, 60)
  expect(g.detail).toBeLessThan(.8)
})
test('batteria: ritmo pieno solo quando serve', () => {
  expect([tempo('auto', false, 100, false), tempo('auto', false, 5000, false), tempo('auto', true, 5000, false), tempo('auto', true, 100, false)]).toEqual([60, 30, 5, 60])
  expect([tempo('60', false, 5000, false), tempo('60', true, 5000, false), tempo('libero', true, 5000, false)]).toEqual([60, 5, 0])
  // da fermo, al primo tocco si ridisegna subito
  const go = gate(); go(1000, 5); go(1040, 5); expect(go(1060, 5)).toBe(false); expect(go(1065, 60)).toBe(true)
})
test('punti per punto schermo: pieni sul telefono, meno sugli schermi grandi', () => {
  expect(density(430, 932, 3)).toBe(2); expect(density(1512, 982, 2)).toBeCloseTo(1.51, 1); expect(density(1920, 1080, 1)).toBe(1); expect(density(3840, 2160, 2)).toBe(1)
})
