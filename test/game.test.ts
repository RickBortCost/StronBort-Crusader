import { describe, it, expect } from 'vitest'
import { Game } from '../src/game'
import { PRESETS, presetTerrain, encode } from '../src/maps'
import { idx } from '../src/path'
import { FIRST_WAVE, WAVES, RESOURCES, MISSIONS } from '../src/data'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }

describe('gioco', () => {
  it('costruisce e paga', () => {
    const g = new Game()
    expect(g.build('casa', 52, 52)).toBe(true)
    expect(g.s.players[0].res.legno).toBe(80)
    expect(g.build('casa', 52, 52)).toBe(false)
  })

  it('richiede il bosco per il boscaiolo', () => {
    expect(new Game().buildError('boscaiolo', 60, 60)).toMatch(/bosco/)
  })

  it('senza difese la rocca cade', () => {
    const g = new Game()
    run(g, FIRST_WAVE + 300)
    expect(g.s.over).toBe('sconfitta')
  })

  it('i nemici sfondano un recinto chiuso', () => {
    const g = new Game()
    g.s.players[0].res.pietra = 999
    for (let i = 44; i <= 50; i++) for (const [x, y] of [[i, 44], [i, 50], [44, i], [50, i]]) g.build('muro', x, y)
    const walls = g.s.buildings.length
    run(g, FIRST_WAVE + 120)
    expect(g.s.buildings.length).toBeLessThan(walls)
  })

  it('i soldati passano dalla porta ma non dal muro', () => {
    const g = new Game()
    g.s.players[0].res.pietra = g.s.players[0].res.legno = 999
    g.s.timer = 1e9
    for (let i = 24; i <= 28; i++) for (const [x, y] of [[i, 30], [i, 34], [24, i + 6], [28, i + 6]]) g.build('muro', x, y)
    const u = g.spawn('lanciere', 26, 32)
    g.order([u.id], 26, 36)
    run(g, 20)
    expect(u.y).toBeLessThan(34)
    g.demolish(26, 34)
    g.build('porta', 26, 34)
    g.order([u.id], 26, 36)
    run(g, 20)
    expect([u.x, u.y]).toEqual([26, 36])
  })

  it('si vince dopo l\'ultima ondata', () => {
    const g = new Game()
    g.s.wave = WAVES
    g.tick(0.05)
    expect(g.s.over).toBe('vittoria')
  })

  it('mai due soldati nella stessa casella', () => {
    const g = new Game()
    g.s.timer = 1e9
    const ids = Array.from({ length: 30 }, (_, i) => g.spawn('lanciere', 20 + (i % 6), 30 + Math.floor(i / 6)).id)
    g.order(ids, 40, 40)
    for (let i = 0; i < 600; i++) {
      g.tick(0.05)
      expect(new Set(g.s.units.map(u => u.tile)).size).toBe(30)
    }
    expect(g.s.units.filter(u => Math.hypot(u.x - 40, u.y - 40) < 6)).toHaveLength(30)
  })

  it('si sale sulle mura, si tira più lontano e la mischia non arriva', () => {
    const g = new Game()
    g.s.timer = 1e9
    g.s.players[0].res.pietra = 999
    for (let i = 24; i <= 28; i++) g.build('muro', i, 30)
    const a = g.spawn('arciere', 26, 33)
    g.order([a.id], 26, 30)
    run(g, 20)
    expect([a.x, a.y]).toEqual([26, 30])
    const foe = g.spawn('predone', 26, 29)
    run(g, 3)
    expect(a.hp).toBe(40)
    expect(foe.hp).toBeLessThan(55)
  })

  it('con un ordine sul muro si riempiono prima le mura', () => {
    const g = new Game()
    g.s.timer = 1e9
    g.s.players[0].res.pietra = 999
    for (let i = 24; i <= 30; i++) g.build('muro', i, 30)
    const ids = Array.from({ length: 6 }, (_, i) => g.spawn('arciere', 24 + i, 34).id)
    g.order(ids, 26, 30)
    run(g, 30)
    expect(g.s.units.map(u => u.y)).toEqual([30, 30, 30, 30, 30, 30])
  })

  it('un soldato fermo va incontro al nemico avvistato', () => {
    const g = new Game(undefined, 'normale', 'sfida')
    const u = g.spawn('spadaccino', 25, 30)
    const foe = g.spawn('arciere', 33, 30, 1)
    run(g, 12)
    expect(foe.hp).toBeLessThan(40)
    expect(u.hp).toBeGreaterThan(0)
  })

  it('il computer costruisce, recluta e conquista', () => {
    const g = new Game(undefined, 'difficile', 'conquista')
    run(g, 1200)
    expect(g.s.over).toBe('vittoria')
    expect(g.s.winner).toBe(1)
  }, 60000)

  it('taverne e cappelle alzano l’animo, le gogne la produzione', () => {
    const g = new Game()
    g.s.players[0].res.pietra = 100
    const base = g.moraleTarget()
    g.build('cappella', 52, 52); g.build('gogna', 55, 52)
    expect(g.moraleTarget()).toBe(base + 8 - 5)
    expect(g.zeal()).toBeCloseTo(1.08)
  })

  it('la pece si accende solo con un tiratore a portata', () => {
    const g = new Game(undefined, 'normale', 'sfida')
    g.build('pece', 24, 30)
    const foe = g.spawn('spadaccino', 24, 30, 1)
    g.tick(0.05)
    expect(g.s.buildings.find(b => b.kind === 'pece')!.burn).toBeUndefined()
    g.spawn('arciere', 24, 37, 0)
    for (let i = 0; i < 20; i++) g.tick(0.05)
    expect(g.s.buildings.find(b => b.kind === 'pece')!.burn).toBeGreaterThan(0)
    expect(foe.hp).toBeLessThan(140 - 10)
  })

  it('nel deserto gli orti stanno solo nelle oasi', () => {
    const g = new Game(undefined, 'normale', 'solo', { desert: true })
    expect(g.buildError('orto', 60, 30)).toMatch(/oasi/)
    const spot = g.terrain.findIndex((k, i) => k === 'oasi' && g.buildError('orto', i % 96, (i / 96) | 0) === null)
    expect(spot).toBeGreaterThan(0)
  })

  it('il signore scelto alza le sue mura e parla', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro' })
    run(g, 240)
    expect(g.s.buildings.filter(b => b.owner === 1 && b.kind === 'muro').length).toBeGreaterThan(40)
    expect(g.s.say?.text).toMatch(/^Dama di Ferro/)
  }, 60000)

  it('grano, farina, pane: senza materia prima la catena si ferma', () => {
    const g = new Game()
    g.s.timer = 1e9
    const res = g.s.players[0].res
    res.legno = res.pietra = 200
    g.build('mulino', 52, 52)
    run(g, 5)
    expect(res.farina).toBe(0)
    g.build('fattoria', 55, 52); g.build('forno', 58, 52)
    g.s.players[0].pop = 30
    run(g, 20)
    expect(res.grano).toBeLessThan(1)
    expect(res.pane).toBeGreaterThan(55)
  })

  it('al mercato si compra e si vende a lotti', () => {
    const g = new Game()
    const res = g.s.players[0].res
    expect(g.command(0, { k: 'trade', res: 'spade', sell: false })).toMatch(/mercato/)
    g.build('mercato', 52, 52)
    res.oro = 100
    expect(g.command(0, { k: 'trade', res: 'spade', sell: false })).toBeNull()
    expect([res.spade, res.oro]).toEqual([7, 10])
    expect(g.command(0, { k: 'trade', res: 'oro', sell: true })).toBe('Comando non valido')
  })

  it('le missioni si vincono raggiungendo i traguardi', () => {
    const g = new Game(undefined, 'facile', 'solo', { mission: 0 })
    g.tick(0.05)
    expect(g.s.over).toBeNull()
    g.s.players[0].pop = 25; g.s.players[0].res.pane = 500
    g.tick(0.05)
    expect(g.s.over).toBe('vittoria')
    const raid = new Game(undefined, 'facile', 'solo', { mission: 2 })
    expect(raid.waveCount).toBe(MISSIONS[2].goal.waves)
  })

  it('si costruisce anche a mezza casella, senza sovrapposizioni', () => {
    const g = new Game()
    expect(g.build('casa', 52.5, 52.5)).toBe(true)
    expect(g.buildError('casa', 54, 52.5)).toBe('Spazio occupato')
    expect(g.buildError('casa', 54.5, 52.5)).toBeNull()
    expect(g.buildError('muro', 60.5, 52)).toMatch(/intere/)
    expect(g.occ.get(idx(52, 52))?.kind).toBe('casa')
  })

  it('le mappe predefinite lasciano libere le rocche e si salvano nello stato', () => {
    for (const { id } of PRESETS) {
      const g = new Game(undefined, 'normale', 'conquista', { map: encode(presetTerrain(id, 'conquista', false)) })
      expect(new Game(structuredClone(g.s)).terrain).toEqual(g.terrain)
      for (const b of g.s.buildings) expect(g.terrain[idx(b.x, b.y)]).toBe('erba')
    }
  })

  it('lo stato salvato si ricarica', () => {
    const g = new Game()
    g.build('casa', 52, 52)
    const h = new Game(JSON.parse(JSON.stringify(g.s)))
    expect(h.buildError('casa', 52, 52)).not.toBeNull()
  })
})

describe('esercito', () => {
  const rich = () => {
    const g = new Game()
    for (const r of RESOURCES) g.s.players[0].res[r] = 999
    g.s.timer = 1e9
    g.s.players[0].pop = 40
    return g
  }

  it('le macchine richiedono l\'officina e più abitanti', () => {
    const g = rich()
    expect(g.recruit('catapulta')).toMatch(/Officina/)
    g.build('officina', 52, 52)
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
    g.spawn('mangano', 42, 47)
    g.tick(0.05)
    expect(g.s.buildings.find(b => b.kind === 'rocca')!.hp).toBe(1500 - 80)
  })

  it('la torre d\'assedio apre un passaggio sul muro', () => {
    const g = rich()
    for (let i = 44; i <= 50; i++) for (const [x, y] of [[i, 44], [i, 50], [44, i], [50, i]]) g.build('muro', x, y)
    g.spawn('torreassedio', 47, 55)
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
