import { describe, it, expect } from 'vitest'
import { Game } from '../src/game'
import { JAIL, MISSIONS, RESOURCES, UNITS } from '../src/data'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }
const rich = () => {
  const g = new Game(undefined, 'normale', 'sfida')
  for (const p of g.s.players) { for (const r of RESOURCES) p.res[r] = 999; p.pop = 40 }
  return g
}

describe('assedi', () => {
  it('un muro abbattuto lascia una breccia che rallenta e poi sparisce', () => {
    const g = rich()
    g.build('muro', 60, 60)
    const near = g.spawn('scalatore', 61, 60, 0)
    g.s.buildings.find(b => b.kind === 'muro')!.hp = 1
    const u = g.spawn('geniere', 59, 60, 1)
    g.command(1, { k: 'order', ids: [u.id], x: 60, y: 60 })
    u.hp = near.hp = 60
    run(g, 1)
    expect(g.debris.has(60 * 128 + 60)).toBe(true)
    expect(near.hp).toBeLessThan(60)
    g.s.units = []
    // ricostruendo si sgombera
    expect(g.command(0, { k: 'build', kind: 'muro', x: 60, y: 60 })).toBeNull()
    expect(g.debris.size).toBe(0)
  })

  it('demolire il proprio muro non lascia macerie', () => {
    const g = rich()
    g.build('muro', 60, 60)
    g.demolish(60, 60)
    expect(g.debris.size).toBe(0)
  })

  it('la macchina malridotta, raggiunta in mischia, cambia padrone', () => {
    const g = rich()
    const cat = g.spawn('catapulta', 60, 60, 1), foot = g.spawn('spadaccino', 61, 60, 0)
    cat.hp = UNITS.catapulta.hp * .45
    run(g, 2)
    expect(cat.owner).toBe(0)
    expect(g.s.stats[0].seized).toBe(1)
    expect(g.command(0, { k: 'order', ids: [cat.id], x: 50, y: 60 })).toBeNull()
    expect(cat.goal).not.toBeNull()
    expect(foot.hp).toBeGreaterThan(0)
  })

  it('senza uomini liberi, o da lontano, la macchina si distrugge', () => {
    const g = rich()
    g.s.players[0].pop = 0
    g.spawn('spadaccino', 61, 60, 0)
    const cat = g.spawn('catapulta', 60, 60, 1)
    run(g, 12)
    expect(g.s.units.includes(cat)).toBe(false)
    expect(g.s.stats[0].seized).toBeUndefined()
  })

  it('i prigionieri si prendono con una prigione, poi riscatto o accoglienza', () => {
    const g = rich()
    g.random = () => 0
    const fight = () => { g.spawn('spadaccino', 61, 60, 0); g.spawn('arciere', 60, 60, 1).hp = 5; run(g, 2) }
    fight()
    expect(g.s.players[0].prisoners).toBeUndefined()
    expect(g.command(0, { k: 'build', kind: 'prigione', x: 40, y: 70 })).toBeNull()
    fight()
    expect(g.s.players[0].prisoners).toBe(1)
    g.s.players[0].prisoners = 4
    const oro = g.s.players[0].res.oro
    expect(g.command(0, { k: 'prisoners', v: 'riscatto' })).toBeNull()
    expect(g.s.players[0].res.oro).toBe(oro + 4 * JAIL.ransom)
    g.s.players[0].prisoners = 3; g.s.players[0].pop = 5
    expect(g.command(0, { k: 'prisoners', v: 'accogli' })).toBeNull()
    expect(g.s.players[0].pop).toBe(8)
    expect(g.command(0, { k: 'prisoners', v: 'x' } as any)).toBe('Comando non valido')
  })
})

describe('campagna', () => {
  it('ogni missione parte e ha un obiettivo secondario verificabile', () => {
    MISSIONS.forEach((m, i) => {
      const g = new Game(undefined, m.difficulty ?? 'normale', m.goal.conquest ? 'conquista' : 'solo', { lords: m.lords, desert: m.desert, mission: i })
      run(g, 1)
      expect(g.s.over, m.name).toBeNull()
      expect(typeof g.bonusMet()).toBe('boolean')
      expect(g.s.players.length).toBe(1 + (m.lords?.length ?? 0))
    })
  })

  it('finché mancano prigionieri i razziatori continuano ad arrivare', () => {
    const i = MISSIONS.findIndex(m => m.goal.prigionieri)
    const g = new Game(undefined, 'normale', 'solo', { mission: i })
    g.s.wave = g.waveCount; g.s.timer = .01
    g.tick(.05)
    expect(g.s.wave).toBe(g.waveCount + 1)
    expect(g.s.over).toBeNull()
  })

  it('gli obiettivi già raggiunti danno più scorte', () => {
    const a = new Game(undefined, 'normale', 'solo', { mission: 0 }), b = new Game(undefined, 'normale', 'solo', { mission: 0, treasure: 5 })
    expect(b.s.players[0].res.oro).toBeCloseTo(a.s.players[0].res.oro * 1.2)
  })

  it('molto facile: il signore è più lento e raduna meno soldati', () => {
    const at = (d: 'normale' | 'facilissimo') => new Game(undefined, d, 'conquista', { lord: 'ferro' })
    expect(at('facilissimo').s.bots![0].attack).toBeGreaterThan(at('normale').s.bots![0].attack)
    expect(at('facilissimo').s.players[0].res.oro).toBeGreaterThan(at('normale').s.players[0].res.oro)
  })

  it('nell’addestramento l’avversario non attacca', () => {
    expect(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true }).s.bots![0].attack).toBe(1e9)
  })
})
