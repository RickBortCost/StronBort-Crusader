import { describe, expect, it } from 'vitest'
import { ALIVE, diary, guard } from '../src/guasti'

const shelf = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
describe('guasti', () => {
  it('chi esce per bene non lascia traccia', () => {
    const s = shelf(), d = diary(s)
    d.beat('10 min'); d.rest()
    expect(diary(s).wake()).toBe(false)
    expect(diary(s).light()).toBe(0)
    expect(diary(s).light(1)).toBe(1)
  })
  it('chiuso di colpo: se ne accorge una volta sola e alleggerisce', () => {
    const s = shelf()
    diary(s, 'iPad').beat('12 min, 90 truppe')
    const d = diary(s, 'iPad', () => 'ora')
    expect(d.wake()).toBe(true)
    expect(d.light(1)).toBe(2)
    expect(d.last()).toEqual({ when: 'ora', what: 'chiuso di colpo', load: '12 min, 90 truppe', device: 'iPad' })
    expect(d.wake()).toBe(false)
    d.lighten(0)
    expect(d.light(1)).toBe(0)
  })
  it('una memoria piena o vietata non rompe niente', () => {
    const no = () => { throw new Error('piena') }, d = diary({ getItem: no, setItem: no, removeItem: no })
    d.beat('x'); d.note('x', 'y'); d.rest()
    expect([d.wake(), d.light(), d.last()]).toEqual([false, 0, null])
    const s = shelf(); s.setItem('emberfief-guasto', '{rotto'); expect(diary(s).last()).toBe(null)
    expect(ALIVE).toContain('emberfief')
  })
  it('conta solo gli errori di fila, e avverte una volta', () => {
    const g = guard(3)
    expect([g.bad(), g.first(), g.bad()]).toEqual([false, true, false])
    g.ok()
    expect([g.bad(), g.bad(), g.bad(), g.bad()]).toEqual([false, false, true, false])
  })
})
