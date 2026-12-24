import { describe, it, expect } from 'vitest'
import { Game } from '../src/game'
import { FIRST_WAVE, WAVES } from '../src/data'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }

describe('gioco', () => {
  it('costruisce e paga', () => {
    const g = new Game()
    expect(g.build('casa', 22, 18)).toBe(true)
    expect(g.s.res.legno).toBe(80)
    expect(g.build('casa', 22, 18)).toBe(false)
  })

  it('richiede il bosco per il boscaiolo', () => {
    expect(new Game().buildError('boscaiolo', 22, 22)).toMatch(/bosco/)
  })

  it('senza difese la rocca cade', () => {
    const g = new Game()
    run(g, FIRST_WAVE + 300)
    expect(g.s.over).toBe('sconfitta')
  })

  it('i nemici sfondano un recinto chiuso', () => {
    const g = new Game()
    g.s.res.pietra = 999
    for (let i = 16; i <= 22; i++) for (const [x, y] of [[i, 16], [i, 22], [16, i], [22, i]]) g.build('muro', x, y)
    const walls = g.s.buildings.length
    run(g, FIRST_WAVE + 120)
    expect(g.s.buildings.length).toBeLessThan(walls)
  })

  it('i soldati passano dalla porta ma non dal muro', () => {
    const g = new Game()
    g.s.res.pietra = g.s.res.legno = 999
    g.s.timer = 1e9
    for (let i = 24; i <= 28; i++) for (const [x, y] of [[i, 16], [i, 20], [24, i - 8], [28, i - 8]]) g.build('muro', x, y)
    const u = g.spawn('lanciere', 26, 18)
    g.order([u.id], 26, 22)
    run(g, 20)
    expect([u.x, u.y]).toEqual([26, 18])
    g.demolish(26, 20)
    g.build('porta', 26, 20)
    g.order([u.id], 26, 22)
    run(g, 20)
    expect([u.x, u.y]).toEqual([26, 22])
  })

  it('si vince dopo l\'ultima ondata', () => {
    const g = new Game()
    g.s.wave = WAVES
    g.tick(0.05)
    expect(g.s.over).toBe('vittoria')
  })

  it('lo stato salvato si ricarica', () => {
    const g = new Game()
    g.build('casa', 22, 18)
    const h = new Game(JSON.parse(JSON.stringify(g.s)))
    expect(h.buildError('casa', 22, 18)).not.toBeNull()
  })
})
