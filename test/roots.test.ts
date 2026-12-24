import { expect, test } from 'vitest'
import { dice, pick } from '../src/roots'

const LENGTHS = [2, 3, 1.5, 2.5, 3.5, 2.5, 2, 3.5, 1.5, 3]

test('la cornice copre ogni lato senza ripetere un tratto finché ce ne sono di nuovi', () => {
  for (let seed = 1; seed < 60; seed++) for (const long of [.5, 4, 14, 32, 80]) {
    const list = pick(LENGTHS, long, dice(seed)), total = list.reduce((n, i) => n + LENGTHS[i], 0)
    expect(list.length).toBeGreaterThan(0)
    if (long >= 4) expect(long / total).toBeGreaterThan(.5)
    if (long >= 4) expect(long / total).toBeLessThan(1.2)
    expect(new Set(list.slice(0, 9)).size).toBe(Math.min(9, list.length))
    list.forEach((k, i) => expect(k).not.toBe(list[i - 1]))
  }
})

test('la cornice di un riquadro resta la sua', () => {
  expect(pick(LENGTHS, 30, dice(7))).toEqual(pick(LENGTHS, 30, dice(7)))
  expect(pick(LENGTHS, 30, dice(7))).not.toEqual(pick(LENGTHS, 30, dice(8)))
})
