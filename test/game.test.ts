import { describe, it, expect } from 'vitest'
import { Game } from '../src/game'
import { FIRST_WAVE, WAVES } from '../src/data'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }

describe('gioco', () => {
  it('costruisce e paga', () => {
    const g = new Game()
    expect(g.build('casa', 22, 18)).toBe(true)
    expect(g.s.players[0].res.legno).toBe(80)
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
    g.s.players[0].res.pietra = 999
    for (let i = 16; i <= 22; i++) for (const [x, y] of [[i, 16], [i, 22], [16, i], [22, i]]) g.build('muro', x, y)
    const walls = g.s.buildings.length
    run(g, FIRST_WAVE + 120)
    expect(g.s.buildings.length).toBeLessThan(walls)
  })

  it('i soldati passano dalla porta ma non dal muro', () => {
    const g = new Game()
    g.s.players[0].res.pietra = g.s.players[0].res.legno = 999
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

describe('esercito', () => {
  const rich = () => {
    const g = new Game()
    g.s.players[0].res = { legno: 999, pietra: 999, pane: 999, oro: 999 }
    g.s.timer = 1e9
    g.s.players[0].pop = 40
    return g
  }

  it('le macchine richiedono l\'officina e più abitanti', () => {
    const g = rich()
    expect(g.recruit('catapulta')).toMatch(/Officina/)
    g.build('officina', 22, 18)
    expect(g.recruit('catapulta')).toBeNull()
    expect(g.crewUsed()).toBe(3)
  })

  it('il picchiere fa triplo danno alla cavalleria', () => {
    const g = rich()
    g.spawn('picchiere', 10, 20)
    const horse = g.spawn('incursore', 11, 20)
    g.tick(0.05)
    expect(horse.hp).toBe(80 - 36)
  })

  it('la catapulta colpisce ad area', () => {
    const g = rich()
    g.spawn('catapulta', 10, 20)
    const a = g.spawn('predone', 14, 20), b = g.spawn('predone', 14, 21)
    g.tick(0.05)
    expect([a.hp, b.hp]).toEqual([25, 25])
  })

  it('il mangano demolisce a distanza', () => {
    const g = rich()
    g.spawn('mangano', 14, 19)
    g.tick(0.05)
    expect(g.s.buildings[0].hp).toBe(1500 - 80)
  })

  it('la torre d\'assedio apre un passaggio sul muro', () => {
    const g = rich()
    for (let i = 16; i <= 22; i++) for (const [x, y] of [[i, 16], [i, 22], [16, i], [22, i]]) g.build('muro', x, y)
    g.spawn('torreassedio', 19, 27)
    run(g, 20)
    expect(g.s.buildings.some(b => b.ramp)).toBe(true)
    expect(g.s.units.length).toBe(0)
  })

  it('le ultime ondate schierano ogni tipo di nemico', () => {
    const g = rich()
    g.s.difficulty = 'difficile'
    g.s.wave = 7
    g.s.timer = 0
    g.tick(0.05)
    expect(new Set(g.s.units.map(u => u.kind)).size).toBe(7)
  })

  it('il grado decide intervallo e tipi di nemico', () => {
    const wave = (difficulty: 'facile' | 'difficile') => {
      const g = rich()
      g.s.difficulty = difficulty
      g.s.wave = 7
      g.s.timer = 0
      g.tick(0.05)
      return { gap: g.s.timer, kinds: new Set(g.s.units.map(u => u.kind)) }
    }
    const easy = wave('facile'), hard = wave('difficile')
    expect(easy.gap).toBeGreaterThan(hard.gap)
    expect(easy.kinds.has('mangano')).toBe(false)
    expect(easy.kinds.has('torreassedio')).toBe(false)
  })
})
