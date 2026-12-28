import { connect } from 'node:net'
import { describe, expect, it } from 'vitest'
import { clean, esc } from '../src/clean'
import { Game } from '../src/game'
import { restore } from '../src/saves'
import { encode, presetTerrain, PRESETS } from '../src/maps'
import { startServer } from '../server/lan.mjs'

const BAD = '<img src=x onerror="alert(1)">'

describe('dati che arrivano da fuori', () => {
  it('da un salvataggio alterato non passano marcatori', () => {
    const s = structuredClone(new Game(undefined, 'normale', 'conquista').s)
    s.players[0].heir = { name: BAD, skill: 'stendardo' }
    s.players[0].moods = [{ name: BAD, v: 1, until: 9 }]
    ;(s.buildings[0] as unknown as Record<string, unknown>).hp = BAD
    const g = restore(s)!
    expect(g.s.players[0].heir!.name).toBe('img src=x onerror=alert(1)')
    expect(JSON.stringify([g.s.players[0].moods, g.s.buildings[0].hp])).not.toMatch(/[<>&`]|\\"/)
  })
  it('una partita vera resta identica, con ogni mappa', () => {
    for (const p of PRESETS) {
      const g = new Game(undefined, 'normale', 'conquista', { map: encode(presetTerrain(p.id, 'conquista', false)), rules: { war: true, world: true, tactics: true } })
      for (let i = 0; i < 400; i++) g.tick(.05)
      const before = JSON.stringify(g.s)
      expect(JSON.stringify(clean(JSON.parse(before)))).toBe(before)
    }
  })
  it('chiavi pericolose e dati senza fondo si scartano', () => {
    const o = clean(JSON.parse(`{"a":1,"__proto__":{"x":1},"<b>":2}`))
    expect(Object.keys(o)).toEqual(['a'])
    expect(() => clean(JSON.parse('['.repeat(100) + ']'.repeat(100)))).toThrow()
    expect(esc('<a & "b">')).toBe('&lt;a &amp; &quot;b&quot;&gt;')
  })
})

it('una richiesta storta non ferma il server LAN', async () => {
  const server = startServer(0)
  await new Promise(r => server.once('listening', r))
  const { port } = server.address() as { port: number }
  await new Promise<void>(done => {
    const c = connect(port, '127.0.0.1', () => c.write('GET // HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n'))
    c.on('error', () => {})
    c.on('close', () => done())
  })
  expect((await fetch(`http://127.0.0.1:${port}/manca`)).status).toBe(404)
  server.close()
})
