import { readFileSync } from 'node:fs'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Game } from '../src/game'
import { BUILDINGS, RESOURCES, SIEGE, UNDO, UNITS } from '../src/data'
import { QUICK_IDS, QuickId, quickSetup } from '../src/quick'
import { decodeResult, encodeResult, keepResult, results, weekNow, weekly } from '../src/weekly'
import { apply, blend, fromCode, fromLink, gather, toCode, toLink, valid } from '../src/transfer'
import { newMarch, settle, spare } from '../src/province'
import { SKILL, levelOf } from '../src/skills'
import { encircled } from '../src/world'
import { castle } from '../src/castle'
import { startTutorial, tutorial, tutorialMoved } from '../src/tutorial'
import { nearest } from '../src/placing'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20 && !g.s.over; i++) g.tick(0.05) }
const rich = (g: Game, p = 0) => { for (const r of RESOURCES) g.s.players[p].res[r] = 9999 }
const duel = (rules = {}) => { const g = new Game(undefined, 'normale', 'sfida', { rules }); g.random = () => .99; rich(g); return g }

describe('porte e torri nelle mura', () => {
  it('prendono il posto del muro e ne rendono le pietre', () => {
    const g = duel(), me = g.s.players[0]
    for (let y = 58; y < 64; y++) g.build('muro', 42, y)
    const before = me.res.pietra
    expect(g.command(0, { k: 'build', kind: 'porta', x: 42, y: 60 })).toBeNull()
    expect(g.occ.get(60 * 128 + 42)!.kind).toBe('porta')
    expect(before - me.res.pietra).toBe(BUILDINGS.porta.cost.pietra! - BUILDINGS.muro.cost.pietra!)
    expect(g.command(0, { k: 'build', kind: 'torre', x: 42, y: 62 })).toBeNull()
    expect(g.owned(0).filter(b => b.kind === 'muro').length).toBe(3)
  })
  it('col dito una porta posata accanto al muro ci si infila', () => {
    const g = duel()
    for (let y = 56; y < 66; y++) g.build('muro', 42, y)
    for (const kind of ['porta', 'torre'] as const) {
      const [x, y] = nearest(g, 0, kind, 43, 60, 1.5)!
      expect(g.swapped(kind, x, y, 0).length, kind).toBeGreaterThan(0)
    }
    // lontano dalle mura resta dov'è
    expect(nearest(g, 0, 'torre', 48, 60, 1.5)).toEqual([48, 60])
  })
  it('non sulle mura altrui né sopra altri edifici', () => {
    const g = duel()
    rich(g, 1)
    g.build('muro', 60, 60, 1)
    expect(g.buildError('porta', 60, 60, 0)).toBeTruthy()
    g.build('casa', 42, 60)
    expect(g.buildError('porta', 42, 60)).toBe('Spazio occupato')
  })
  it('chi è sul muro resta in piedi quando diventa torre', () => {
    const g = duel()
    g.build('muro', 42, 60)
    const u = g.spawn('arciere', 42, 60)
    expect(g.command(0, { k: 'build', kind: 'torre', x: 42, y: 60 })).toBeNull()
    expect(u.hp).toBe(UNITS.arciere.hp)
    expect(g.wallAt(u.tile, 0)!.kind).toBe('torre')
  })
})

describe('annulla', () => {
  it('toglie tutto il gesto e rende l’intero costo, muri compresi', () => {
    const g = duel(), me = g.s.players[0], before = { ...me.res }
    for (let y = 58; y < 63; y++) g.command(0, { k: 'build', kind: 'muro', x: 42, y, g: 1 })
    g.command(0, { k: 'build', kind: 'porta', x: 42, y: 60, g: 2 })
    expect(g.command(0, { k: 'undo' })).toBeNull()
    expect(g.owned(0).filter(b => b.kind === 'muro').length).toBe(5)
    expect(g.command(0, { k: 'undo' })).toBeNull()
    expect(me.res).toEqual(before)
    expect(g.command(0, { k: 'undo' })).toMatch(/Niente/)
  })
  it('scade, e non vale per ciò che è danneggiato', () => {
    const g = duel()
    g.command(0, { k: 'build', kind: 'casa', x: 42, y: 60, g: 1 })
    run(g, UNDO + 1)
    expect(g.command(0, { k: 'undo' })).toMatch(/Niente/)
    g.command(0, { k: 'build', kind: 'casa', x: 45, y: 60, g: 2 })
    g.s.buildings.at(-1)!.hp -= 50
    g.command(0, { k: 'undo' })
    expect(g.owned(0).filter(b => b.kind === 'casa').length).toBe(2)
  })
})

describe('accerchia', () => {
  it('tredici uomini chiudono il castello più grande', () => {
    const g = duel({ war: true })
    const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
    rich(g, 1)
    for (const w of castle('ferro', keep)) g.build(w.kind, w.x, w.y, 1)
    const men = Array.from({ length: SIEGE.full }, (_, i) => g.spawn('picchiere', 66 + i % 4, 56 + (i >> 2), 0))
    expect(g.command(0, { k: 'surround', ids: men.map(u => u.id), to: 1 })).toBeNull()
    run(g, 60)
    expect(encircled(g, 1)).not.toBeNull()
  })
  it('servono uomini e un nemico', () => {
    const g = duel({ war: true })
    const one = g.spawn('picchiere', 60, 60)
    expect(g.command(0, { k: 'surround', ids: [one.id], to: 1 })).toMatch(/almeno/)
    expect(g.command(0, { k: 'surround', ids: [one.id], to: 0 })).toMatch(/Nessuna/)
    expect(g.command(0, { k: 'surround', ids: [one.id], to: 99 })).toMatch(/Nessuna/)
  })
})

describe('tattica dei signori', () => {
  const siege = (lord: 'ferro' | 'fango') => {
    const g = new Game(undefined, 'normale', 'conquista', { lord, rules: { war: true } })
    g.random = () => .99
    rich(g)
    const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
    for (const w of castle('ferro', keep)) g.build(w.kind, w.x, w.y, 0)
    for (let i = 0; i < 22; i++) g.spawn('spadaccino', 88 + i % 6, 68 + ((i / 6) | 0), 1)
    g.s.players[1].pop = 60
    g.s.bots![0].attack = 1
    return g
  }
  it('la Dama accerchia chi ha le mura, poi assale', () => {
    const g = siege('ferro')
    run(g, 12)
    const bot = g.s.bots![0]
    expect(bot.ring).toBeGreaterThan(g.s.time)
    g.s.players[0].res.pane = 0
    run(g, 6)
    expect(bot.ring).toBeUndefined()
    expect(bot.sent).toBeGreaterThan(0)
  })
  it('il Barone va dritto alla rocca', () => {
    const g = siege('fango')
    run(g, 8)
    expect(g.s.bots![0].ring).toBeUndefined()
    expect(g.s.bots![0].sent).toBeGreaterThan(0)
  })
  it('chi è chiuso dentro tenta la sortita', () => {
    const g = siege('ferro')
    g.s.bots![0].attack = 1e9
    const men = Array.from({ length: 14 }, (_, i) => g.spawn('lanciere', 70 + i % 5, 56 + ((i / 5) | 0), 0))
    g.s.players[1].siege = 30
    g.reach[1] = new Uint8Array(1)
    g.command(0, { k: 'surround', ids: men.map(u => u.id), to: 1 })
    let out = false
    for (let i = 0; i < 90 * 20 && !out; i++) { g.tick(.05); out = g.s.players[1].sortie !== undefined }
    expect(out || !encircled(g, 1)).toBe(true)
  })
})

describe('partite rapide', () => {
  const play = (id: QuickId) => { const { mode, opts } = quickSetup(id); const g = new Game(undefined, 'normale', mode, opts); g.random = () => .99; return g }
  it('tutte partono, durano e reggono il salvataggio', () => {
    for (const id of QUICK_IDS) {
      const g = play(id)
      run(g, 10)
      expect(g.s.over, id).toBeNull()
      const again = new Game(JSON.parse(JSON.stringify(g.s)))
      run(again, 2)
      expect(again.s.quick!.id).toBe(id)
    }
  })
  it('guado: vince chi lo tiene quattro minuti', () => {
    const g = play('guado')
    g.s.sites![0].owner = 0
    g.s.quick!.held![0] = 239
    run(g, 3)
    expect([g.s.over, g.s.winner]).toEqual(['vittoria', 0])
  })
  it('colpo di mano: basta il signore, ma il tempo scade', () => {
    const a = play('colpo')
    run(a, 2)
    a.s.units.find(u => u.kind === 'signore' && u.owner === 1)!.hp = 0
    run(a, 2)
    expect(a.s.winner).toBe(0)
    const b = play('colpo')
    b.s.time = 599.9
    run(b, 1)
    expect(b.s.winner).toBe(1)
  })
  it('carovana: i carri seguono la scorta, cadono in agguato e uno basta', () => {
    const g = play('scorta')
    run(g, 5)
    const carts = () => g.s.units.filter(u => u.kind === 'carovana')
    const still = carts().map(u => u.x)
    run(g, 5)
    expect(carts().map(u => u.x)).toEqual(still)
    const men = g.soldiers(0).filter(u => u.kind !== 'signore')
    for (let i = 0; i < 600 && !g.s.over; i++) {
      const lead = Math.max(0, ...carts().map(u => u.x))
      if (i % 3 === 0) g.order(men.map(u => u.id), Math.min(122, Math.round(lead) + 4), 74, 0, 'attacca')
      run(g, 1)
    }
    expect(g.s.quick!.ambush).toBe(3)
    expect(g.s.over).toBe('vittoria')
    expect(g.s.quick!.safe).toBeGreaterThan(0)
  }, 20000)
  it('bastione: il castello c’è già e finisce dopo tre ondate', () => {
    const g = play('bastione')
    expect(g.owned(0).filter(b => b.kind === 'torre').length).toBe(4)
    g.s.wave = 8
    run(g, 1)
    expect(g.s.over).toBe('vittoria')
  })
})

describe('sfida della settimana', () => {
  it('è uguale per tutti, caso compreso', () => {
    const play = () => { const g = new Game(undefined, 'normale', 'conquista', weekly(4).opts); run(g, 40); return JSON.stringify(g.s) }
    expect(play()).toBe(play())
    expect(weekly(4).lord).not.toBe(weekly(5).lord)
  })
  it('i codici tornano uguali e gli errori si scoprono', () => {
    const r = { week: weekNow(), name: 'Zoè 1', time: 321.4 }, code = encodeResult(r)
    expect(decodeResult(code)).toEqual(r)
    expect(decodeResult(code.replace('Zo', 'Zu'))).toBeNull()
    expect(decodeResult(encodeResult({ ...r, name: '<img-x>' }))!.name).toBe('imgx')
  })
})

describe('archivio', () => {
  const box = new Map<string, string>()
  beforeEach(() => {
    box.clear()
    ;(globalThis as any).localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k), key: (i: number) => [...box.keys()][i], get length() { return box.size } }
  })
  it('il codice porta i progressi e non le partite', async () => {
    box.set('regni-di-brace-primati', '{"m0":100}'); box.set('regni-di-brace', '{}'); box.set('altro', '1')
    const code = await toCode(gather(false))
    box.clear()
    const b = await fromCode(code)
    expect(b).toEqual({ 'regni-di-brace-primati': '{"m0":100}' })
    expect(apply(b!)).toBe(true)
    expect(box.get('regni-di-brace-primati')).toBe('{"m0":100}')
  })
  it('il collegamento unisce: di ogni cosa resta il meglio', async () => {
    box.set('regni-di-brace-campagna', '3'); box.set('regni-di-brace-primati', '{"m0":100,"m1":90}'); box.set('regni-di-brace-nome', '"Ada"')
    box.set('regni-di-brace-sfide', '[{"week":9,"name":"A","time":300}]'); box.set('regni-di-brace-piante', '[{"name":"vecchia"}]')
    const code = fromLink(new URL(toLink(await toCode(gather(false)), 'https://esempio.it/gioco/#altro')).hash)!
    box.set('regni-di-brace-campagna', '5'); box.set('regni-di-brace-primati', '{"m0":120,"m2":50}'); box.set('regni-di-brace-nome', '"Bea"')
    box.set('regni-di-brace-sfide', '[{"week":9,"name":"A","time":280},{"week":9,"name":"B","time":10}]'); box.set('regni-di-brace-piante', '[{"name":"nuova"}]')
    apply(blend((await fromCode(code))!))
    const at = (k: string) => JSON.parse(box.get('regni-di-brace-' + k)!)
    expect(at('campagna')).toBe(5)
    expect(at('primati')).toEqual({ m0: 100, m1: 90, m2: 50 })
    expect(at('nome')).toBe('Bea')
    expect(at('sfide').map((r: any) => r.time).sort()).toEqual([10, 280])
    expect(at('piante').map((p: any) => p.name).sort()).toEqual(['nuova', 'vecchia'])
    expect(fromLink('#altro')).toBeNull()
  })
  it('rifiuta voci estranee, HTML e codici rotti', async () => {
    expect(valid({ altro: '1' })).toBeNull()
    expect(valid({ 'regni-di-brace-piante': '[{"name":"<img src=x>"}]' })).toBeNull()
    expect(valid({ 'regni-di-brace-piante': '[{"name":"\\u003cimg src=x>"}]' })).toBeNull()
    expect(valid({ 'regni-di-brace-piante': '[{"name":"\\u003cimg src=x\\u003E"}]' })).toBeNull()
    expect(valid({ 'regni-di-brace': 'non json' })).toBeNull()
    expect(await fromCode('RDBP1.zzzz')).toBeNull()
  })
  it('della sfida resta il tempo migliore', () => {
    keepResult({ week: 9, name: 'A', time: 300 }); keepResult({ week: 9, name: 'A', time: 400 }); keepResult({ week: 9, name: 'B', time: 200 })
    expect(results(9).map(r => [r.name, r.time])).toEqual([['B', 200], ['A', 300]])
  })
})

describe('crescita del signore', () => {
  it('le battaglie danno esperienza e doti da scegliere', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', province: 'guado' })
    const m = settle(newMarch(), g, true, () => .99)
    expect(levelOf(m.xp)).toBe(1)
    expect(spare(m)).toBe(1)
    expect(spare({ ...m, skills: ['corazza'] })).toBe(0)
  })
  it('le doti cambiano la partita', () => {
    const make = (skills: any[]) => { const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', rules: { war: true }, training: true, skills }); run(g, 1); return g }
    const plain = make([]), gifted = make(['corazza', 'capomastro'])
    const hp = (g: Game) => g.s.units.find(u => u.kind === 'signore' && u.owner === 0)!.hp
    expect(hp(gifted)).toBeCloseTo(hp(plain) * SKILL.hp)
    expect(gifted.s.players[0].res.pietra).toBeGreaterThan(plain.s.players[0].res.pietra + 70)
  })
})

describe('seconda lezione', () => {
  it('si può portare a termine, un passo dopo l’altro', () => {
    const men = (kind: any, n: number) => Array.from({ length: n }, () => ({ kind, kills: 0 }))
    const g = new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, rules: { war: true, world: true }, army: [...men('spadaccino', 8), ...men('picchiere', 8), ...men('arciere', 8)] })
    startTutorial(g)
    const lord = () => g.s.units.find(u => u.kind === 'signore' && u.owner === 0)!
    const army = () => g.soldiers(0).filter(u => u.kind !== 'signore')
    const at = (picked = false) => { const t = tutorial(g, 0, picked); return t ? Number(t.text.split('/')[0]) : 0 }
    run(g, 2)
    expect(at()).toBe(1)
    const a = army()[8]
    g.command(0, { k: 'order', ids: [lord().id], x: a.tile % 128, y: (a.tile / 128) | 0 })
    at(true); run(g, 10)
    expect(at()).toBe(3)
    const site = [...g.s.sites!].sort((p, q) => Math.hypot(p.x - lord().x, p.y - lord().y) - Math.hypot(q.x - lord().x, q.y - lord().y))[0]
    g.command(0, { k: 'order', ids: army().slice(0, 5).map(u => u.id), x: site.x, y: site.y })
    for (let i = 0; i < 120 && at() === 3; i++) run(g, 1)
    expect(at()).toBe(4)
    expect(g.command(0, { k: 'hire', kind: 'fromboliere' })).toBeNull()
    run(g, 2)
    expect(at()).toBe(5)
    expect(g.command(0, { k: 'talk', to: 1, v: 'tributo' })).toBeNull()
    run(g, 5)
    expect(at()).toBe(6)
    expect(g.command(0, { k: 'talk', to: 1, v: 'rompi' })).toBeNull()
    run(g, 1)
    expect(at()).toBe(7)
    expect(g.command(0, { k: 'surround', ids: army().map(u => u.id), to: 1 })).toBeNull()
    for (let i = 0; i < 180 && at() === 7; i++) run(g, 1)
    expect(at()).toBe(8)
    let offer = false
    for (let i = 0; i < 900 && !g.s.over && !offer; i++) { run(g, 1); offer = !!g.s.offers?.length }
    expect(offer || !!g.s.over).toBe(true)
  }, 30000)
})

describe('prima partita', () => {
  it('dal primo ceppo al primo scontro, e finisce in cinque minuti', () => {
    const g = new Game(undefined, 'facilissimo', 'solo', { training: true, waves: 1 })
    g.s.timer = 250
    startTutorial(g)
    const at = (picked = 0, more = {}) => { const t = tutorial(g, picked, false, more); return t ? Number(t.text.split('/')[0]) : 0 }
    tutorialMoved(300)
    expect(at()).toBe(2)
    expect(at(0, { fan: true })).toBe(3)
    run(g, 6)
    expect(at(0, { fan: true, counsel: true })).toBe(4)
    const keep = g.owned(0).find(b => b.kind === 'rocca')!
    const put = (kind: any) => {
      for (let r = 3; r < 40; r++) for (let y = keep.y - r; y <= keep.y + r; y++) for (let x = keep.x - r; x <= keep.x + r; x++)
        if (!g.buildError(kind, x, y, 0)) return expect(g.command(0, { k: 'build', kind, x, y })).toBeNull()
      throw new Error('nessun posto per ' + kind)
    }
    put('boscaiolo'); expect(at()).toBe(5)
    put('orto'); put('orto'); expect(at()).toBe(6)
    put('casa'); expect(at()).toBe(7)
    put('caserma'); expect(at()).toBe(8)
    for (let i = 0; i < 60 && at() === 8; i++) { g.command(0, { k: 'recruit', kind: 'lanciere' }); run(g, 1) }
    expect(at()).toBe(9)
    const ids = g.soldiers(0).filter(u => u.kind === 'lanciere').map(u => u.id)
    g.command(0, { k: 'order', ids, x: keep.x + 4, y: keep.y + 8 })
    expect(at(3)).toBe(10)
    for (let i = 0; i < 400 && !g.s.over; i++) { if (i < 60 && i % 6 === 0) g.command(0, { k: 'recruit', kind: 'lanciere' }); run(g, 1); if (g.s.units.some(u => g.hostile(0, u.owner)) && !g.s.over) expect(at(0, { counsel: true })).toBe(11) }
    expect(g.s.over).toBe('vittoria')
    expect(g.s.time).toBeLessThan(420)
  }, 30000)
})

describe('imprese', () => {
  const store = new Map<string, string>()
  const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
  it('ogni impresa ha nome e disegno, e si segna una volta sola', async () => {
    vi.stubGlobal('localStorage', fake)
    const { DEEDS, done, reckon } = await import('../src/deeds')
    const names = JSON.parse(readFileSync('src/menu/miniature.json', 'utf8')) as string[]
    expect(new Set(DEEDS.map(d => d.id)).size).toBe(DEEDS.length)
    for (const d of DEEDS) expect(names, d.id).toContain(d.art)
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'corvo' })
    expect(reckon({ game: g, me: 0, won: false })).toEqual([])
    g.s.time = 500
    const first = reckon({ game: g, me: 0, won: true }, 5).map(d => d.id)
    expect(first).toEqual(expect.arrayContaining(['brace', 'contro-corvo', 'lampo', 'nessuno', 'pietra']))
    expect(first).not.toContain('contro-fango')
    expect(done().lampo).toBe(5)
    expect(reckon({ game: new Game(undefined, 'difficile', 'solo'), me: 0, won: true }).map(d => d.id)).toEqual(['arduo'])
    expect(reckon({ game: g, me: 0, won: true })).toEqual([])
    vi.unstubAllGlobals()
  })
})
