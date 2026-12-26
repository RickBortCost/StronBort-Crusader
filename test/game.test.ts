import { describe, it, expect } from 'vitest'
import { Game, rankOf } from '../src/game'
import { PRESETS, presetTerrain, encode } from '../src/maps'
import { idx } from '../src/path'
import { FIRST_WAVE, UNITS, WAVES, RESOURCES, MISSIONS } from '../src/data'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }

describe('gioco', () => {
  it('costruisce e paga', () => {
    const g = new Game()
    expect(g.build('casa', 68, 68)).toBe(true)
    expect(g.s.players[0].res.legno).toBe(80)
    expect(g.build('casa', 68, 68)).toBe(false)
  })

  it('richiede il bosco per il boscaiolo', () => {
    expect(new Game().buildError('boscaiolo', 76, 76)).toMatch(/bosco/)
  })

  it('senza difese la rocca cade', () => {
    const g = new Game()
    run(g, FIRST_WAVE + 300)
    expect(g.s.over).toBe('sconfitta')
  })

  it('i nemici sfondano un recinto chiuso', () => {
    const g = new Game()
    g.s.players[0].res.pietra = 999
    for (let i = 60; i <= 66; i++) for (const [x, y] of [[i, 60], [i, 66], [60, i], [66, i]]) g.build('muro', x, y)
    const walls = g.s.buildings.length
    run(g, FIRST_WAVE + 120)
    expect(g.s.buildings.length).toBeLessThan(walls)
  })

  it('i soldati passano dalla porta ma non dal muro', () => {
    const g = new Game()
    g.s.players[0].res.pietra = g.s.players[0].res.legno = 999
    g.s.timer = 1e9
    for (let i = 76; i <= 80; i++) for (const [x, y] of [[i, 46], [i, 50], [76, i - 30], [80, i - 30]]) g.build('muro', x, y)
    const u = g.spawn('lanciere', 78, 48)
    g.order([u.id], 78, 52)
    run(g, 20)
    expect(u.y).toBeLessThan(50)
    g.demolish(78, 50)
    g.build('porta', 78, 50)
    g.order([u.id], 78, 52)
    run(g, 20)
    expect([u.x, u.y]).toEqual([78, 52])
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
    const ids = Array.from({ length: 30 }, (_, i) => g.spawn('lanciere', 36 + (i % 6), 46 + Math.floor(i / 6)).id)
    g.order(ids, 56, 56)
    for (let i = 0; i < 600; i++) {
      g.tick(0.05)
      expect(new Set(g.s.units.map(u => u.tile)).size).toBe(30)
    }
    expect(g.s.units.filter(u => Math.hypot(u.x - 56, u.y - 56) < 6)).toHaveLength(30)
  })

  it('si sale sulle mura, si tira più lontano e la mischia non arriva', () => {
    const g = new Game()
    g.s.timer = 1e9
    g.s.players[0].res.pietra = 999
    for (let i = 40; i <= 44; i++) g.build('muro', i, 46)
    expect(g.build('scala', 41, 47)).toBe(true)
    const a = g.spawn('arciere', 42, 49)
    g.order([a.id], 42, 46)
    run(g, 20)
    expect([a.x, a.y]).toEqual([42, 46])
    const foe = g.spawn('predone', 42, 45)
    run(g, 3)
    expect(a.hp).toBe(40)
    expect(foe.hp).toBeLessThan(55)
  })

  it('con un ordine sul muro si riempiono prima le mura', () => {
    const g = new Game()
    g.s.timer = 1e9
    g.s.players[0].res.pietra = 999
    for (let i = 40; i <= 46; i++) g.build('muro', i, 46)
    g.build('scala', 43, 47)
    const ids = Array.from({ length: 6 }, (_, i) => g.spawn('arciere', 40 + i, 50).id)
    g.order(ids, 42, 46)
    run(g, 30)
    expect(g.s.units.map(u => u.y)).toEqual([46, 46, 46, 46, 46, 46])
  })

  it('un soldato fermo va incontro al nemico avvistato', () => {
    const g = new Game(undefined, 'normale', 'sfida')
    const u = g.spawn('spadaccino', 41, 46)
    const foe = g.spawn('arciere', 49, 46, 1)
    run(g, 12)
    expect(foe.hp).toBeLessThan(40)
    expect(u.hp).toBeGreaterThan(0)
  })

  it('il computer costruisce, recluta e conquista', () => {
    const g = new Game(undefined, 'difficile', 'conquista')
    run(g, 1200)
    expect(g.s.over).toBe('vittoria')
    expect(g.s.winner).toBe(1)
  }, 180000)

  it('taverne e cappelle alzano l’animo, le gogne la produzione', () => {
    const g = new Game()
    g.s.players[0].res.pietra = 100
    const base = g.moraleTarget()
    g.build('cappella', 68, 68); g.build('gogna', 71, 68)
    expect(g.moraleTarget()).toBe(base + 8 - 5)
    expect(g.zeal()).toBeCloseTo(1.08)
  })

  it('la pece si accende solo con un tiratore a portata', () => {
    const g = new Game(undefined, 'normale', 'sfida')
    g.build('pece', 40, 46)
    const foe = g.spawn('spadaccino', 40, 46, 1)
    g.tick(0.05)
    expect(g.s.buildings.find(b => b.kind === 'pece')!.burn).toBeUndefined()
    g.spawn('arciere', 40, 53, 0)
    for (let i = 0; i < 20; i++) g.tick(0.05)
    expect(g.s.buildings.find(b => b.kind === 'pece')!.burn).toBeGreaterThan(0)
    expect(foe.hp).toBeLessThan(140 - 10)
  })

  it('nel deserto gli orti stanno solo nelle oasi', () => {
    const g = new Game(undefined, 'normale', 'solo', { desert: true })
    expect(g.buildError('orto', 76, 46)).toMatch(/oasi/)
    const spot = g.terrain.findIndex((k, i) => k === 'oasi' && g.buildError('orto', i % 128, (i / 128) | 0) === null)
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
    g.build('mulino', 68, 68)
    run(g, 5)
    expect(res.farina).toBe(0)
    g.build('fattoria', 71, 68); g.build('forno', 74, 68)
    g.s.players[0].pop = 30
    run(g, 20)
    expect(res.grano).toBeLessThan(1)
    expect(res.pane).toBeGreaterThan(55)
  })

  it('al mercato si compra e si vende a lotti', () => {
    const g = new Game()
    const res = g.s.players[0].res
    expect(g.command(0, { k: 'trade', res: 'spade', sell: false })).toMatch(/mercato/)
    g.build('mercato', 68, 68)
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
    expect(g.build('casa', 68.5, 68.5)).toBe(true)
    expect(g.buildError('casa', 70, 68.5)).toBe('Spazio occupato')
    expect(g.buildError('casa', 70.5, 68.5)).toBeNull()
    expect(g.buildError('muro', 76.5, 68)).toMatch(/intere/)
    expect(g.occ.get(idx(68, 68))?.kind).toBe('casa')
  })

  it('le mappe predefinite lasciano libere le rocche e si salvano nello stato', () => {
    for (const { id } of PRESETS) {
      const g = new Game(undefined, 'normale', 'conquista', { map: encode(presetTerrain(id, 'conquista', false)) })
      expect(new Game(structuredClone(g.s)).terrain).toEqual(g.terrain)
      for (const b of g.s.buildings) expect(g.terrain[idx(b.x, b.y)]).toBe('erba')
    }
  })

  it('un salvataggio della mappa piccola si sposta al centro', () => {
    const old = structuredClone(new Game().s) as any
    old.v = 2
    for (const b of old.buildings) { b.x -= 16; b.y -= 16 }
    old.units = [{ id: 99, kind: 'lanciere', x: 40, y: 40, hp: 90, cd: 0, goal: null, owner: 0, tile: 40 * 96 + 40, post: 40 * 96 + 40, wait: 0 }]
    const g = new Game(old)
    expect([g.s.v, g.s.buildings[0].x, g.s.units[0].x, g.s.units[0].tile]).toEqual([5, 62, 56, 56 * 128 + 56])
  })

  it('la torre con balista colpisce da sola e occupa braccia', () => {
    const g = new Game()
    expect(g.build('torre', 68, 68)).toBe(true)
    expect(g.arm(68, 68)).toMatch(/Officina/)
    g.s.players[0].res.legno = g.s.players[0].res.oro = 500
    g.s.players[0].res.pietra = 100
    g.build('officina', 72, 68)
    const used = g.crewUsed()
    expect(g.arm(69, 69)).toBeNull()
    expect(g.crewUsed()).toBe(used + 2)
    const foe = g.spawn('predone', 75, 75)
    const hp = foe.hp
    g.tick(.05)
    expect(foe.hp).toBeLessThan(hp)
  })

  it('una torre vecchia senza spazio diventa muro', () => {
    const s = structuredClone(new Game().s) as any
    s.v = 3
    s.buildings.push({ id: 90, kind: 'torre', x: 80, y: 80, hp: 500, active: true, owner: 0 },
      { id: 91, kind: 'muro', x: 81, y: 80, hp: 300, active: true, owner: 0 })
    const g = new Game(s)
    expect(g.s.buildings.find(b => b.id === 90)!.kind).toBe('muro')
  })

  it('lo stato salvato si ricarica', () => {
    const g = new Game()
    g.build('casa', 68, 68)
    const h = new Game(JSON.parse(JSON.stringify(g.s)))
    expect(h.buildError('casa', 68, 68)).not.toBeNull()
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
    g.build('officina', 68, 68)
    expect(g.recruit('catapulta')).toBeNull()
    expect(g.crewUsed()).toBe(3)
  })

  it('il picchiere fa triplo danno alla cavalleria', () => {
    const g = rich()
    g.spawn('picchiere', 26, 36)
    const horse = g.spawn('incursore', 27, 36)
    g.tick(0.05)
    expect(horse.hp).toBe(80 - UNITS.picchiere.dmg * 3)
  })

  it('la catapulta colpisce ad area', () => {
    const g = rich()
    g.spawn('catapulta', 26, 36)
    const a = g.spawn('predone', 30, 36), b = g.spawn('predone', 30, 37)
    g.tick(0.05)
    expect([a.hp, b.hp]).toEqual([25, 25])
  })

  it('il mangano demolisce a distanza', () => {
    const g = rich()
    g.spawn('mangano', 58, 63)
    g.tick(0.05)
    expect(g.s.buildings.find(b => b.kind === 'rocca')!.hp).toBe(1500 - 80)
  })

  it('la torre d\'assedio apre un passaggio sul muro', () => {
    const g = rich()
    for (let i = 60; i <= 66; i++) for (const [x, y] of [[i, 60], [i, 66], [60, i], [66, i]]) g.build('muro', x, y)
    g.spawn('torreassedio', 63, 71)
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
    expect(new Set(g.s.units.map(u => u.kind)).size).toBe(8)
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

describe('ordini militari', () => {
  const squad = () => {
    const g = new Game()
    g.s.timer = 9999
    const ids = [0, 1, 2, 3, 4].map(i => g.spawn('lanciere', 70 + i, 72).id)
    return { g, ids }
  }
  const run = (g: Game, s: number) => { for (let t = 0; t < s; t += .05) g.tick(.05) }

  it('la linea dispone i soldati di traverso', () => {
    const { g, ids } = squad()
    g.order(ids, 72, 85, 0, undefined, 'linea')
    expect(new Set(g.s.units.map(u => (u.goal! / 128) | 0))).toEqual(new Set([85]))
  })

  it('la pattuglia va e torna finché non la si ferma', () => {
    const { g, ids } = squad()
    g.order(ids, 72, 80, 0, 'pattuglia')
    const seen = new Set<number>()
    for (let i = 0; i < 30; i++) { run(g, 1); seen.add(Math.round(g.s.units[2].y)) }
    expect(Math.max(...seen)).toBeGreaterThanOrEqual(79)
    expect(Math.min(...seen)).toBeLessThanOrEqual(73)
    g.stop(ids)
    run(g, 2)
    expect(g.s.units.every(u => u.goal === null)).toBe(true)
  })

  it('avanzando attaccando si inseguono i nemici avvistati', () => {
    const { g, ids } = squad()
    const foe = g.spawn('predone', 79, 82)
    foe.cd = 999
    g.order(ids, 72, 90, 0, 'attacca')
    run(g, 9)
    expect(g.s.units.some(u => u.id === foe.id)).toBe(false)
  })
})

describe('popolani e difese', () => {
  const town = () => {
    const g = new Game()
    g.s.timer = 9999
    g.s.players[0].res.legno = g.s.players[0].res.pietra = g.s.players[0].res.oro = 500
    return g
  }
  const run = (g: Game, s: number) => { for (let t = 0; t < s; t += .05) g.tick(.05) }

  it('ogni casa ha due popolani, che spariscono con lei', () => {
    const g = town()
    g.build('casa', 68, 68)
    run(g, 1)
    expect(g.s.folk!.length).toBe(2)
    g.demolish(68, 68)
    run(g, .1)
    expect(g.s.folk!.length).toBe(0)
  })

  it('i popolani scappano in casa e, raggiunti, muoiono', () => {
    const g = town()
    g.build('casa', 68, 68)
    run(g, .1)
    const [a, b] = g.s.folk!
    a.x = 80; a.y = 80
    const foe = g.spawn('predone', Math.round(a.x) + 4, Math.round(a.y))
    foe.cd = 999
    run(g, .1)
    expect(a.mode).toBe('fuga')
    const pop = g.s.players[0].pop
    b.x = foe.x; b.y = foe.y; b.hp = .1
    run(g, .1)
    expect(b.back).toBeDefined()
    expect(g.s.players[0].pop).toBeLessThan(pop)
  })

  it('l’olio della porta colpisce chi ci arriva sotto, tre volte', () => {
    const g = town()
    g.build('porta', 76, 76)
    expect(g.boil(76, 76)).toBeNull()
    const foe = g.spawn('bruto', 77, 76)
    foe.cd = 999
    g.tick(.05)
    expect(foe.hp).toBeLessThan(150)
    expect(g.occ.get(idx(76, 76))!.oil!.left).toBe(2)
  })

  it('il fossato ferma i soldati ma non i genieri', () => {
    const g = town()
    for (let i = 60; i <= 92; i++) g.build('fossato', i, 76)
    const a = g.spawn('lanciere', 76, 73), b = g.spawn('geniere', 80, 73)
    g.order([a.id], 76, 80)
    g.order([b.id], 80, 80)
    run(g, 6)
    expect(Math.round(b.y)).toBe(80)
    expect(g.s.buildings.filter(o => o.kind === 'fossato').every(o => o.owner === 0)).toBe(true)
    expect(Math.round(a.y)).toBeLessThan(76)
  })
})

describe('assedio, economia e veterani', () => {
  const town = () => {
    const g = new Game()
    g.s.timer = 9999
    g.random = () => .9
    Object.assign(g.s.players[0].res, { legno: 500, pietra: 500, oro: 500, pane: 500 })
    return g
  }
  const run = (g: Game, s: number) => { for (let t = 0; t < s; t += .05) g.tick(.05) }

  it('il ponte alzato ferma, abbassato lascia passare', () => {
    const g = town()
    g.build('ponte', 76, 76)
    const u = g.spawn('lanciere', 76, 73)
    expect(g.lift(76, 76)).toBeNull()
    expect(g.occ.get(idx(76, 76))!.raised).toBe(true)
    g.lift(76, 76)
    g.order([u.id], 76, 76)
    run(g, 4)
    expect([Math.round(u.x), Math.round(u.y)]).toEqual([76, 76])
    expect(g.lift(76, 76)).toMatch(/sul ponte/)
  })

  it('la scala apre un passaggio sul muro nemico', () => {
    const g = town()
    g.build('muro', 76, 76)
    g.occ.get(idx(76, 76))!.owner = -1
    const u = g.spawn('scalatore', 76, 74)
    g.order([u.id], 76, 76)
    run(g, 6)
    expect(g.occ.get(idx(76, 76))!.ramp).toBe(true)
    expect(g.s.units.length).toBe(0)
  })

  it('il fuoco consuma e la riparazione lo spegne', () => {
    const g = town()
    g.build('casa', 76, 76)
    const b = g.occ.get(idx(76, 76))!
    b.fire = 12
    run(g, 2)
    expect(b.hp).toBeLessThan(150)
    const legno = g.s.players[0].res.legno
    expect(g.repair(76, 76)).toBeNull()
    expect([b.hp, b.fire]).toEqual([150, undefined])
    expect(g.s.players[0].res.legno).toBeLessThan(legno)
  })

  it('le reclute vanno al punto di raduno', () => {
    const g = town()
    g.build('caserma', 68, 68)
    g.s.players[0].pop = 20
    g.command(0, { k: 'rally', x: 76, y: 76 })
    g.recruit('lanciere')
    expect(g.s.units[0].goal).toBe(idx(76, 76))
  })

  it('d’inverno gli orti rendono meno', () => {
    const g = town()
    expect(g.season()[0]).toBe('Primavera')
    g.s.time = 460
    expect(g.season()).toEqual(['Inverno', .5])
  })

  it('la carovana arriva al mercato e lascia l’oro', () => {
    const g = town()
    g.build('mercato', 68, 68)
    g.s.caravan = .01
    g.tick(.05)
    expect(g.s.units.some(u => u.kind === 'carovana')).toBe(true)
    expect(g.soldiers().length).toBe(0)
    const oro = g.s.players[0].res.oro
    run(g, 90)
    expect(g.s.units.some(u => u.kind === 'carovana')).toBe(false)
    expect(g.s.players[0].res.oro).toBeGreaterThan(oro + 60)
  })

  it('chi abbatte diventa veterano', () => {
    const g = town()
    const u = g.spawn('spadaccino', 76, 76)
    for (let i = 0; i < 3; i++) {
      const foe = g.spawn('predone', 77, 76)
      foe.hp = 1
      foe.cd = 999
      run(g, 1.5)
    }
    expect(rankOf(u)).toBe(1)
  })
})
