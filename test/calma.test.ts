import { describe, expect, it } from 'vitest'
import { Game } from '../src/game'
import { CALM, LORDS } from '../src/data'
import { think } from '../src/bot'

describe('respiro tra gli attacchi', () => {
  it('finché gli uomini sono sotto la rocca la pausa non comincia', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango' }), bot = g.s.bots![0]
    const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
    const man = g.spawn('lanciere', keep.x + 12, keep.y + 12, 1)
    Object.assign(bot, { sent: 5, attack: 3, think: 0, said: 'attack' })
    think(g, bot, .05)
    expect(bot.attack).toBeCloseTo(LORDS.fango.gap * CALM.gap)
    // andati via loro, il tempo riprende a scorrere
    g.s.units = g.s.units.filter(u => u !== man); bot.think = 0
    think(g, bot, 10)
    expect(bot.attack).toBeCloseTo(LORDS.fango.gap * CALM.gap - 10)
  })
})
