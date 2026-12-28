import { BOASTS } from '../src/boasts'
import { REPLIES } from '../src/banter'
import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { advise, growth, GROWTH, threat } from '../src/advice'
import { lineOf, voiceRank } from '../src/audio'
import { BUILDINGS, BKind, LORDS, LordId, MAP, MISSIONS, UKind } from '../src/data'
import { think } from '../src/bot'
import { STORY } from '../src/story'
import { Game } from '../src/game'

const fresh = () => new Game(undefined, 'facile', 'conquista', { lord: 'fango' })
let id = 9000
const put = (g: Game, kind: BKind, n = 1) => { for (let i = 0; i < n; i++) g.s.buildings.push({ id: id++, kind, x: 5 + i * 3, y: 5 + id % 50, hp: BUILDINGS[kind].hp, active: true, owner: 0 } as never) }
const kinds = (g: Game) => advise(g, 0).map(a => a.kind)

test('all’inizio si consiglia il boscaiolo, e il castello è un accampamento', () => {
  const g = fresh()
  expect(advise(g, 0)[0]).toMatchObject({ kind: 'boscaiolo', urgent: true })
  expect(growth(g, 0)).toMatchObject({ name: GROWTH[0].name, done: 0, next: 'Villaggio' })
})
test('i consigli seguono quel che c’è: case piene, pane, grado del castello', () => {
  const g = fresh(), me = g.s.players[0]
  put(g, 'boscaiolo'); put(g, 'orto', 2); put(g, 'casa')
  expect(growth(g, 0).name).toBe('Villaggio')
  expect(kinds(g)).not.toContain('boscaiolo')
  me.pop = 5; me.res.pane = 500
  expect(advise(g, 0).find(a => a.kind === 'casa')?.urgent).not.toBe(true)
  me.pop = g.housing(0)
  expect(advise(g, 0).find(a => a.kind === 'casa')).toMatchObject({ urgent: true })
  me.res.pane = 3; me.pop = 60
  expect(advise(g, 0)[0].kind).toBe('orto')
})
test('la catena del pane si completa un anello alla volta', () => {
  const g = fresh(), me = g.s.players[0]
  put(g, 'boscaiolo'); put(g, 'orto', 4); me.res.pane = 5; me.pop = 90
  for (const next of ['fattoria', 'mulino', 'forno'] as const) { expect(kinds(g)).toContain(next); put(g, next) }
})
test('dice quel che manca, e non consiglia truppe senza caserma', () => {
  const g = fresh(), me = g.s.players[0]
  put(g, 'boscaiolo'); put(g, 'orto', 2); put(g, 'casa', 3); put(g, 'cava')
  me.res.legno = 0; me.res.pietra = 0
  const camp = advise(g, 0).find(a => a.kind === 'caserma')!
  expect(camp.lacks.length).toBeGreaterThan(0)
  expect(kinds(g).some(k => ['arciere', 'lanciere', 'spadaccino'].includes(k))).toBe(false)
  put(g, 'caserma')
  expect(kinds(g).some(k => ['arciere', 'lanciere', 'spadaccino'].includes(k))).toBe(true)
})
test('ogni passo di ogni grado porta al successivo', () => {
  const g = fresh()
  for (const [i, stage] of GROWTH.entries()) {
    expect(growth(g, 0).n).toBe(i)
    for (const [what, n] of stage.steps) if (what !== 'soldati') put(g, what, n)
    else for (let k = 0; k < n; k++) g.s.units.push({ id: id++, kind: 'lanciere', x: 5, y: 5, hp: 90, cd: 0, goal: null, owner: 0, tile: 0, post: 0, wait: 0 })
  }
  expect(growth(g, 0).next).toBeNull()
  expect(advise(g, 0).length).toBeLessThanOrEqual(6)
})
test('tra le voci di sistema vince la più naturale', () => {
  const v = (name: string, localService = true) => ({ name, voiceURI: name, localService })
  expect([v('Alice (compact)'), v('Google italiano', false), v('Alice (Premium)')].sort((a, b) => voiceRank(b) - voiceRank(a))[0].name).toContain('Premium')
})
test('in battaglia: la truppa giusta contro chi arriva, e il muro da rialzare', () => {
  const g = fresh(), me = g.s.players[0], keep = g.owned(0).find(b => b.kind === 'rocca')!
  put(g, 'boscaiolo'); put(g, 'orto', 4); put(g, 'casa', 3); put(g, 'caserma')
  Object.assign(me.res, { oro: 500, legno: 500, lance: 9, archi: 9, spade: 9, pane: 900, pietra: 500 })
  const foe = g.s.players.findIndex((_, p) => p && g.hostile(0, p))
  const come = (kind: UKind, n: number) => {
    g.s.units = g.s.units.filter(u => u.owner === 0)
    for (let i = 0; i < n; i++) g.s.units.push({ id: id++, kind, x: keep.x + 9, y: keep.y, hp: 90, cd: 0, goal: null, owner: foe, tile: (keep.y * 128) + keep.x + 9, post: 0, wait: 0 })
  }
  expect(threat(g, 0)).toHaveLength(0)
  come('cavaliere', 5); expect(kinds(g)[0]).toBe('picchiere')
  come('catapulta', 3); expect(kinds(g)[0]).toBe('cavaliere')
  come('spadaccino', 5); expect(kinds(g)[0]).toBe('balestriere')
  come('lanciere', 5); expect(kinds(g)[0]).toBe('arciere')
  const wall = { id: id++, kind: 'muro', x: keep.x - 6, y: keep.y, hp: BUILDINGS.muro.hp * .3, active: true, owner: 0 } as never
  g.s.buildings.push(wall); g.occ.set(keep.y * 128 + keep.x - 6, wall)
  expect(advise(g, 0).find(a => a.instead === 'ripara')).toMatchObject({ kind: 'muro', at: [keep.x - 6, keep.y], urgent: true })
})
test('ogni battuta incisa ha il suo file; quelle senza voce si leggono soltanto', () => {
  for (const [who, sets] of [...Object.entries(BOASTS), ...Object.entries(REPLIES)]) for (const text of Object.values(sets).flat()) {
    const file = lineOf(text, who)
    if (!file) continue
    expect(existsSync(`public/${file!.slice(2).split('?')[0]}`), file!).toBe(true)
  }
  const said = [...'bot world'.split(' ')].flatMap(f => [...readFileSync(`src/${f}.ts`, 'utf8').matchAll(/(?:g\.speak\(bot, |\banswer\()('[^']+'|`[^`]+`)\)/g)].map(m => m[1].slice(1, -1).replace(/\$\{.*?\}/g, '80')))
  expect(said.length).toBeGreaterThan(5)
  for (const text of said) for (const lord of Object.keys(LORDS)) expect(existsSync(`public/${lineOf(text, lord)?.slice(2).split('?')[0]}`), `${lord}: ${text}`).toBe(true)
})

test('i signori parlano da uomini del loro tempo: niente facezie né cose di là da venire', () => {
  const all = [...Object.values(BOASTS).flatMap(l => Object.values(l).flat()), ...STORY.flatMap(p => [...p.before, ...p.after]).map(l => l[1])]
  for (const text of all) expect(text).not.toMatch(/avvocat|suocer|cognato|padella|\btè\b|patat|pomodor|cannon|polvere da sparo|cipolla|contratto|tappeti buoni/i)
})

test('la campagna si racconta: ogni missione ha chi parla prima e dopo', () => {
  expect(STORY.length).toBe(MISSIONS.length)
  STORY.forEach((t, i) => {
    expect(t.before.length, MISSIONS[i].name).toBeGreaterThan(0)
    expect(t.after.length, MISSIONS[i].name).toBeGreaterThan(0)
    for (const lord of MISSIONS[i].lords ?? []) if (MISSIONS[i].lords!.length === 1) expect([...t.before, ...t.after].some(([w]) => w === lord), MISSIONS[i].name).toBe(true)
    for (const [who, text] of [...t.before, ...t.after]) {
      expect(existsSync(`public/figure/signore-${who}.webp`), who).toBe(true)
      expect(existsSync(`public/${lineOf(text, who)?.slice(2).split('?')[0]}`), `${who}: ${text}`).toBe(true)
    }
  })
})
test('la Badessa razzia i campi e la Volpe manda sabotatori', () => {
  for (const lord of ['cenere', 'volpe'] as LordId[]) {
    const g = new Game(undefined, 'normale', 'conquista', { lord, rules: { war: true, world: true, tactics: true }, seed: 3 })
    const bot = g.s.bots![0], keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)!
    const home = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
    let id = g.s.nextId
    const put = (kind: string, x: number, y: number, owner: number) => { const b = { id: id++, kind, x, y, hp: 200, active: true, owner } as never; g.s.buildings.push(b); g.occ.set(y * MAP + x, b) }
    put('caserma', keep.x + 6, keep.y + 6, 1); put('orto', home.x + 8, home.y + 8, 0); put('granaio', home.x - 8, home.y, 0)
    for (let i = 0; i < 4; i++) { const x = keep.x + 4 + i, y = keep.y + 4; g.s.units.push({ id: id++, kind: 'esploratore', x, y, hp: 80, cd: 0, goal: null, owner: 1, tile: y * MAP + x, post: y * MAP + x, wait: 0 } as never) }
    g.s.nextId = id; g.s.time = 700; g.s.players[1].pop = 40
    let sent = false, blades = false
    for (let k = 0; k < 200; k++) { Object.assign(g.s.players[1].res, { oro: 200, legno: 200, pane: 300 }); g.s.players[1].pop = 60; bot.think = 0; bot.attack = 999; think(g, bot, .05); g.s.time += 1
      sent ||= g.s.units.some(u => u.kind === 'esploratore' && u.owner === 1 && u.goal !== null && Math.hypot(u.goal % MAP - home.x, Math.floor(u.goal / MAP) - home.y) < 16)
      blades ||= g.s.units.some(u => u.kind === 'sabotatore' && u.owner === 1) || !!g.s.players[1].queue?.some((q: { kind: string }) => q.kind === 'sabotatore') }
    if (lord === 'cenere') expect(sent).toBe(true); else expect(blades).toBe(true)
  }
})
test('si consiglia di marciare solo quando le forze bastano', () => {
  const g = new Game(undefined, 'normale', 'conquista', { lord: 'ferro' }), foe = 1
  g.s.units = []
  const men = (owner: number, n: number) => { for (let i = 0; i < n; i++) g.s.units.push({ id: id++, kind: 'lanciere', x: 5, y: 5, hp: 90, cd: 0, goal: null, owner, tile: 0, post: 0, wait: 0 }) }
  put(g, 'caserma')
  men(0, 20); men(foe, 14)
  const of = () => advise(g, 0, 99)
  expect(of().some(a => a.instead === 'esercito')).toBe(false)
  expect(of().some(a => /Forze ×1,4 su Dama di Ferro: per un assalto serve almeno ×2,5/.test(a.why))).toBe(true)
  men(0, 20)
  expect(of().find(a => a.instead === 'esercito')?.why).toBe('Forze ×2,9 su Dama di Ferro: è ora di marciare')
  // con la nebbia non si sa quanti sono
  g.s.rules = { ...g.s.rules, fog: true }
  expect(of().find(a => a.instead === 'esercito')?.why).toMatch(/^40 uomini: mandate un esploratore/)
})
