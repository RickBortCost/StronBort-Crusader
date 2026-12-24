import { describe, it, expect } from 'vitest'
import { WebSocket } from 'ws'
import { Game, KEEPS } from '../src/game'
import { startServer } from '../server/lan.mjs'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }
const duel = () => {
  const g = new Game(undefined, 'normale', 'sfida')
  for (const p of g.s.players) { p.res = { legno: 999, pietra: 999, pane: 999, oro: 999 }; p.pop = 40 }
  return g
}

describe('due giocatori', () => {
  it('le rocche stanno su terreno libero e sono collegate', () => {
    const g = duel()
    for (const [x, y] of KEEPS.sfida)
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) expect(g.terrain[(y + j) * 40 + x + i]).toBe('erba')
  })

  it('risorse separate e niente comandi sulle cose altrui', () => {
    const g = duel()
    expect(g.command(1, { k: 'build', kind: 'casa', x: 31, y: 18 })).toBeNull()
    expect(g.s.players[1].res.legno).toBe(979)
    expect(g.s.players[0].res.legno).toBe(999)
    expect(g.command(0, { k: 'demolish', x: 31, y: 18 })).not.toBeNull()
    const u = g.spawn('lanciere', 14, 18, 1)
    g.command(0, { k: 'order', ids: [u.id], x: 14, y: 25 })
    expect(u.goal).toBeNull()
  })

  it('rifiuta comandi malformati', () => {
    const g = duel()
    const bad: any[] = [null, {}, { k: 'build', kind: 'rocca', x: 1, y: 1 }, { k: 'build', kind: 'toString', x: 1, y: 1 },
      { k: 'build', kind: 'casa', x: 1.5, y: 1 }, { k: 'recruit', kind: 'ariete' }, { k: 'order', ids: 'x', x: 1, y: 1 }, { k: 'tax', v: 9 }]
    for (const c of bad) expect(g.command(1, c)).toBe('Comando non valido')
    expect(g.command(7, { k: 'tax', v: 1 })).toBe('Comando non valido')
  })

  it('in sfida i soldati abbattono la rocca avversaria', () => {
    const g = duel()
    const ids = Array.from({ length: 12 }, (_, i) => g.spawn('spadaccino', 18 + (i % 4), 17 + Math.floor(i / 4), 0).id)
    g.command(0, { k: 'order', ids, x: 27, y: 19 })
    run(g, 90)
    expect(g.s.over).toBe('vittoria')
    expect(g.s.winner).toBe(0)
  })

  it('in cooperativa non ci si colpisce e le ondate sono più grandi', () => {
    const g = new Game(undefined, 'normale', 'coop')
    const a = g.spawn('lanciere', 20, 20, 0), b = g.spawn('lanciere', 21, 20, 1)
    g.tick(0.05)
    expect([a.hp, b.hp]).toEqual([90, 90])
    const solo = new Game()
    g.s.timer = solo.s.timer = 0
    g.tick(0.05); solo.tick(0.05)
    expect(g.s.units.length - 2).toBeGreaterThan(solo.s.units.length)
  })

  it('carica i salvataggi precedenti', () => {
    const old: any = { res: { legno: 5, pietra: 5, pane: 5, oro: 5 }, pop: 8, morale: 60, tax: 1, wave: 0, timer: 9, nextId: 3, over: null,
      buildings: [{ id: 1, kind: 'rocca', x: 18, y: 18, hp: 1500, active: true }], units: [{ id: 2, kind: 'predone', x: 1, y: 1, hp: 55, cd: 0, goal: null }] }
    const g = new Game(old)
    expect(g.s.players[0].res.legno).toBe(5)
    expect([g.s.buildings[0].owner, g.s.units[0].owner]).toEqual([0, -1])
  })
})

describe('server LAN', () => {
  it('abbina host e ospite e inoltra i messaggi', async () => {
    const server = startServer(0)
    await new Promise(r => server.once('listening', r))
    const { port } = server.address() as { port: number }
    const open = (role: string, origin?: string) => {
      const ws = new WebSocket(`ws://localhost:${port}/ws?role=${role}&room=AB12`, origin ? { origin } : {})
      const got: string[] = []
      ws.on('message', d => got.push(String(d)))
      ws.on('error', () => {})
      return { ws, got, ready: new Promise(r => ws.once('open', r)), closed: new Promise<number>(r => ws.once('close', r)) }
    }
    const wait = () => new Promise(r => setTimeout(r, 80))

    expect(await open('client').closed).toBe(4002)
    const host = open('host'); await host.ready
    const guest = open('client'); await guest.ready
    await wait()
    expect(host.got).toContain('{"t":"peer","on":true}')
    expect(await open('client').closed).toBe(4003)
    expect(await open('client', 'http://altro.example').closed).toBe(1006)

    guest.ws.send('{"t":"cmd"}')
    guest.ws.send('{"t":"peer","on":false}')
    await wait()
    expect(host.got).toEqual(['{"t":"peer","on":true}', '{"t":"cmd"}'])
    guest.ws.close()
    await wait()
    expect(host.got.at(-1)).toBe('{"t":"peer","on":false}')
    server.close()
  })
})
