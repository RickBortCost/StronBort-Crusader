import { describe, it, expect } from 'vitest'
import { WebSocket } from 'ws'
import { Game, KEEPS, layout } from '../src/game'
import { PRESETS, presetTerrain } from '../src/maps'
import { findPath, idx } from '../src/path'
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
    expect(g.command(1, { k: 'build', kind: 'casa', x: 98, y: 62 })).toBeNull()
    expect(g.s.players[1].res.legno).toBe(979)
    expect(g.s.players[0].res.legno).toBe(999)
    expect(g.command(0, { k: 'demolish', x: 98, y: 62 })).not.toBeNull()
    const u = g.spawn('lanciere', 30, 46, 1)
    g.command(0, { k: 'order', ids: [u.id], x: 30, y: 54 })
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
    const ids = Array.from({ length: 12 }, (_, i) => g.spawn('spadaccino', 86 + (i % 4), 62 + Math.floor(i / 4), 0).id)
    g.command(0, { k: 'order', ids, x: 94, y: 63 })
    run(g, 90)
    expect(g.s.over).toBe('vittoria')
    expect(g.s.winner).toBe(0)
  }, 20000)   // simulazione lunga: su una macchina occupata supera i 5 secondi

  it('in cooperativa si è alleati contro il computer', () => {
    const g = new Game(undefined, 'normale', 'coop')
    const a = g.spawn('lanciere', 36, 36, 0), b = g.spawn('lanciere', 37, 36, 1)
    g.tick(0.05)
    expect([a.hp, b.hp]).toEqual([90, 90])
    expect(g.s.bots?.map(b => b.p)).toEqual([2])
    expect(g.hostile(0, 1)).toBe(false)
    expect(g.hostile(1, 2)).toBe(true)
  })
})

describe('più regni', () => {
  it('tutte le rocche si raggiungono, su ogni mappa e numero di regni', () => {
    for (const n of [3, 4, 5, 6])
      for (const p of PRESETS) {
        const spots = layout('coop', n), t = presetTerrain(p.id, n === 3 ? 'coop' : spots, false)
        const ok = (_: number, i: number) => t[i] === 'acqua' || t[i] === 'roccia' ? Infinity : 1
        const at = ([x, y]: number[]) => idx(x + 1, y + 1)
        for (const k of spots) {
          for (let j = -2; j < 5; j++) for (let i = -2; i < 5; i++) expect(t[idx(k[0] + i, k[1] + j)]).toBe('erba')
          if (k !== spots[0]) expect(findPath(at(spots[0]), at(k), ok).at(-1), `${p.id} ${n}`).toBe(at(k))
        }
      }
  })

  it('in quattro ognuno per sé: chi cade esce, vince l’ultimo', () => {
    const g = new Game(undefined, 'normale', 'sfida', { humans: 4 })
    expect(g.s.players.length).toBe(4)
    const fell = (p: number) => {
      const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)!
      keep.hp = 1
      const u = g.spawn('spadaccino', keep.x - 1, keep.y, 0)
      g.command(0, { k: 'order', ids: [u.id], x: keep.x, y: keep.y })
      run(g, 5)
    }
    g.spawn('lanciere', 60, 60, 2)
    fell(2)
    expect(g.s.over).toBeNull()
    expect(g.s.players[2].out).toBe(true)
    expect(g.s.units.some(u => u.owner === 2) || g.s.buildings.some(b => b.owner === 2)).toBe(false)
    expect(g.command(2, { k: 'tax', v: 1 })).toBe('Comando non valido')
    fell(1); fell(3)
    expect(g.s.winner).toBe(0)
  })

  it('tre alleati contro tre signori, che costruiscono tutti', () => {
    const g = new Game(undefined, 'normale', 'coop', { humans: 3, lords: ['fango', 'corvo', 'visir'] })
    run(g, 60)
    expect(g.hostile(0, 2)).toBe(false)
    expect(g.hostile(3, 5)).toBe(false)
    expect(g.hostile(2, 3)).toBe(true)
    for (const p of [3, 4, 5]) expect(g.s.buildings.filter(b => b.owner === p).length).toBeGreaterThan(4)
  })

  it('un salvataggio con un solo computer si converte', () => {
    const s: any = new Game(undefined, 'normale', 'conquista', { lord: 'ferro' }).s
    Object.assign(s, { bot: 1, botThink: 2, botAttack: 99 }); delete s.bots; delete s.humans
    const g = new Game(JSON.parse(JSON.stringify(s)))
    expect(g.s.bots).toEqual([{ p: 1, lord: 'ferro', think: 2, attack: 99, said: 'start' }])
    expect(g.hostile(0, 1)).toBe(true)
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
    expect(host.got).toContain('{"t":"peer","on":true,"seat":1}')
    expect(await open('client').closed).toBe(4003)
    expect(await open('client', 'http://altro.example').closed).toBe(1006)

    guest.ws.send('{"t":"cmd"}')
    guest.ws.send('{"t":"peer","on":false}')
    await wait()
    expect(host.got).toEqual(['{"t":"peer","on":true,"seat":1}', '@1 {"t":"cmd"}'])
    guest.ws.close()
    await wait()
    expect(host.got.at(-1)).toBe('{"t":"peer","on":false,"seat":1}')
    server.close()
  })

  it('con più ospiti ognuno ha il suo posto e lo ritrova', async () => {
    const server = startServer(0)
    await new Promise(r => server.once('listening', r))
    const { port } = server.address() as { port: number }
    const open = async (role: string, seat: number) => {
      const ws = new WebSocket(`ws://localhost:${port}/ws?role=${role}&room=CD34&seat=${seat}`)
      const got: string[] = []
      ws.on('message', d => got.push(String(d)))
      await new Promise(r => ws.once('open', r))
      return { ws, got }
    }
    const wait = () => new Promise(r => setTimeout(r, 80))
    const host = await open('host', 3)
    const a = await open('client', 1), b = await open('client', 1), c = await open('client', 1)
    await wait()
    a.got.length = b.got.length = c.got.length = host.got.length = 0
    host.ws.send('{"t":"state"}'); host.ws.send('@2 {"t":"seat","p":2}')
    b.ws.send('{"t":"cmd"}')
    await wait()
    expect(a.got).toEqual(['{"t":"state"}'])
    expect(b.got).toEqual(['{"t":"state"}', '{"t":"seat","p":2}'])
    expect(host.got).toEqual(['@2 {"t":"cmd"}'])
    a.ws.close(); b.ws.close()
    await wait()
    const back = await open('client', 2)
    await wait()
    expect(host.got.at(-1)).toBe('{"t":"peer","on":true,"seat":2}')
    back.ws.close()
    server.close()
  })
})
