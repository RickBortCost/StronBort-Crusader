import { describe, expect, it } from 'vitest'
import { EPISODES } from '../src/episodes'
import { foeOf } from '../src/foe'
import { tracksOf } from '../src/audio'
import { Game } from '../src/game'
import { LordId, LORDS, MISSIONS, PEOPLES, People, trains, UKind, UNITS } from '../src/data'
import { existsSync } from 'node:fs'

const mission = (n: number) => new Game(undefined, MISSIONS[n].difficulty ?? 'normale', MISSIONS[n].goal.conquest ? 'conquista' : 'solo', { lords: MISSIONS[n].lords, mission: n, rules: { war: true, world: true, tactics: true }, seed: 5 })
const run = (g: Game, sec: number) => { for (let i = 0; i < sec * 20 && !g.s.over; i++) g.tick(.05) }
const NAMES: Record<number, string> = {}
MISSIONS.forEach((m, i) => { NAMES[i] = m.name })

describe('episodi storici', () => {
  it('stanno nelle missioni giuste', () => {
    const at = (title: string) => NAMES[+Object.entries(EPISODES).find(([, e]) => e.title === title)![0]]
    expect(at('La pietra di Egberto')).toBe('Il re nella palude')
    expect(at('Firuz')).toBe('La torre delle Due Sorelle')
    expect(at('L’imperatore è a caccia')).toBe('Vittoria, che perse')
    expect(at('Pietre dal pendio')).toBe('Il passo di Morgarten')
    expect(at('I cavalieri di Andrej')).toBe('Il lago ghiacciato')
    expect(at('Scanderbeg dalle montagne')).toBe('Le chiavi di Croia')
  })
  it('accadono una volta sola, e fuori dalla campagna mai', () => {
    const g = mission(3), before = g.soldiers(0).length
    run(g, 301)
    expect(g.s.episode?.at).toBeCloseTo(300, 0)
    const now = g.soldiers(0).length
    expect(now).toBeGreaterThanOrEqual(before + 10)
    const at = g.s.episode!.at
    run(g, 20)
    expect(g.s.episode!.at).toBe(at)
    const free = new Game(undefined, 'normale', 'conquista', { lord: 'jarl', seed: 5 })
    run(free, 301)
    expect(free.s.episode).toBeUndefined()
  }, 30_000)
  it('a Morgarten i massi colpiscono la colonna, non i nostri', () => {
    const g = mission(22), keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!
    for (let i = 0; i < 8; i++) g.spawn('cavaliere', Math.floor(keep.x) + 20 + i % 3, Math.floor(keep.y) + i, 1)
    const foes = g.s.units.filter(u => u.owner === 1 && u.kind === 'cavaliere').map(u => u.id)
    run(g, 1)
    expect(g.s.episode).toBeDefined()
    expect(g.s.units.filter(u => foes.includes(u.id)).some(u => u.hp < UNITS.cavaliere.hp - 60)).toBe(true)
    expect(g.soldiers(0).every(u => u.hp === UNITS[u.kind].hp)).toBe(true)
  })
})

describe('il popolo che si guida', () => {
  it('addestra i suoi e non chi ne fa le veci', () => {
    for (const p of Object.keys(PEOPLES) as People[]) {
      const own = (Object.keys(UNITS) as UKind[]).filter(k => trains(k, p))
      expect(own.some(k => UNITS[k].people === p), p).toBe(true)
      expect(own.every(k => !UNITS[k].people || UNITS[k].people === p), p).toBe(true)
      for (const [gone, by] of Object.entries(PEOPLES[p].instead) as [UKind, UKind][]) { expect(own, p).not.toContain(gone); expect(own, p).toContain(by) }
    }
    expect(trains('spadaccino')).toBe(true)
    expect(trains('deli')).toBe(false)
  })
  it('i comandi lo rispettano, e resta nel salvataggio', () => {
    const g = new Game(undefined, 'normale', 'conquista', { lord: 'fango', people: 'nord' })
    expect(g.command(0, { k: 'queue', kind: 'spadaccino', n: 1 })).toBe('Comando non valido')
    expect(g.command(0, { k: 'queue', kind: 'huscarlo', n: 1 })).not.toBe('Comando non valido')
    expect(new Game(JSON.parse(JSON.stringify(g.s))).s.players[0].people).toBe('nord')
  })
})

it('ogni signore ha il suo tema, ogni popolo la sua quiete', () => {
  for (const l of Object.keys(LORDS) as LordId[]) for (const mood of ['guerra', 'pace'] as const) for (const t of tracksOf(mood, { lord: l, folk: LORDS[l].people })) expect(existsSync(`public/suoni/${t}.mp3`), t).toBe(true)
  expect(foeOf(mission(24), 0)).toBe('pascia')
  expect(foeOf(mission(2), 0)).toBe('jarl')
})
