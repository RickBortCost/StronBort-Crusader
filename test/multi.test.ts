import { describe, it, expect } from 'vitest'
import { WebSocket } from 'ws'
import { Game, KEEPS } from '../src/game'
import { MAP, RESOURCES } from '../src/data'
import { startServer } from '../server/lan.mjs'

const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.tick(0.05) }
const duel = () => {
  const g = new Game(undefined, 'normale', 'sfida')
  for (const p of g.s.players) { for (const r of RESOURCES) p.res[r] = 999; p.pop = 40 }
  return g
}

describe('due giocatori', () => {
  it('le rocche stanno su terreno libero e sono collegate', () => {
    const g = duel()
    for (const [x, y] of KEEPS.sfida)
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) expect(g.terrain[(y + j) * MAP + x + i]).toBe('erba')
  })

  it('risorse separate e niente comandi sulle cose altrui', () => {
    const g = duel()
    expect(g.command(1, { k: 'build', kind: 'casa', x: 82, y: 46 })).toBeNull()
    expect(g.s.players[1].res.legno).toBe(979)
    expect(g.s.players[0].res.legno).toBe(999)
    expect(g.command(0, { k: 'demolish', x: 82, y: 46 })).not.toBeNull()
    const u = g.spawn('lanciere', 14, 30, 1)
    g.command(0, { k: 'order', ids: [u.id], x: 14, y: 38 })
    expect(u.goal).toBeNull()
  })

  it('rifiuta comandi malformati', () => {
    const g = duel()
    const bad: any[] = [null, {}, { k: 'build', kind: 'rocca', x: 1, y: 1 }, { k: 'build', kind: 'toString', x: 1, y: 1 },
      { k: 'build', kind: 'casa', x: 1.25, y: 1 }, { k: 'build', kind: 'muro', x: 1.5, y: 1 }, { k: 'recruit', kind: 'ariete' }, { k: 'order', ids: 'x', x: 1, y: 1 }, { k: 'tax', v: 9 }]
    for (const c of bad) expect(g.command(1, c)).toBe('Comando non valido')
    expect(g.command(7, { k: 'tax', v: 1 })).toBe('Comando non valido')
  })

  it('in sfida i soldati abbattono la rocca avversaria', () => {
    const g = duel()
    const ids = Array.from({ length: 12 }, (_, i) => g.spawn('spadaccino', 70 + (i % 4), 46 + Math.floor(i / 4), 0).id)
    g.command(0, { k: 'order', ids, x: 78, y: 47 })
    run(g, 90)
    expect(g.s.over).toBe('vittoria')
    expect(g.s.winner).toBe(0)
  })

  it('in cooperativa si è alleati contro il computer', () => {
    const g = new Game(undefined, 'normale', 'coop')
    const a = g.spawn('lanciere', 20, 20, 0), b = g.spawn('lanciere', 21, 20, 1)
    g.tick(0.05)
    expect([a.hp, b.hp]).toEqual([90, 90])
    expect(g.s.bot).toBe(2)
    expect(g.hostile(0, 1)).toBe(false)
    expect(g.hostile(1, 2)).toBe(true)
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
