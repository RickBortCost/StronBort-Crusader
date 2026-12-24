// Server per giocare in LAN: distribuisce il gioco e inoltra i messaggi tra i due giocatori.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.json': 'application/json' }
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')

export function startServer(port = 8080, root = DIST) {
  const server = createServer((req, res) => {
    let path
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname) } catch { return res.writeHead(400).end() }
    const file = normalize(join(root, path === '/' ? 'index.html' : path))
    if (!file.startsWith(normalize(root) + sep) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end('Non trovato')
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(res)
  })

  const rooms = new Map()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x')
    // solo pagine servite da qui: un altro sito aperto nel browser non deve potersi collegare
    let origin
    try { origin = req.headers.origin && new URL(req.headers.origin).host } catch { origin = '' }
    if (url.pathname !== '/ws' || (origin !== undefined && origin !== req.headers.host)) return socket.destroy()
    wss.handleUpgrade(req, socket, head, ws => join_(ws, url.searchParams.get('role'), url.searchParams.get('room') ?? ''))
  })

  function join_(ws, role, code) {
    ws.on('error', () => {})
    if (!/^[A-Z0-9]{4}$/.test(code) || (role !== 'host' && role !== 'client')) return ws.close(4000, 'Codice non valido')
    let room = rooms.get(code)
    if (role === 'host') {
      if (room?.host) return ws.close(4001, 'Codice gia in uso')
      if (!room) rooms.set(code, room = {})
    } else {
      if (!room?.host) return ws.close(4002, 'Stanza inesistente: controlla il codice')
      if (room.client) return ws.close(4003, 'Stanza piena')
    }
    room[role] = ws
    const other = () => room[role === 'host' ? 'client' : 'host']
    const tell = (to, msg) => to?.readyState === 1 && to.send(msg)
    if (other()) for (const s of [ws, other()]) tell(s, '{"t":"peer","on":true}')
    ws.alive = true
    ws.on('pong', () => ws.alive = true)
    ws.on('message', (data, binary) => {
      const text = String(data)
      // i messaggi "peer" li manda solo il server
      if (!binary && !text.startsWith('{"t":"peer"')) tell(other(), text)
    })
    ws.on('close', () => {
      delete room[role]
      tell(other(), '{"t":"peer","on":false}')
      if (!room.host && !room.client) rooms.delete(code)
    })
  }

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate()
      else { ws.alive = false; ws.ping() }
    }
  }, 5000)
  server.on('close', () => { clearInterval(beat); for (const ws of wss.clients) ws.terminate() })
  server.listen(port)
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!existsSync(DIST)) { console.error('Manca dist/: esegui "npm run build".'); process.exit(1) }
  const port = Number(process.env.PORT) || 8080
  startServer(port).on('listening', () => {
    console.log(`Gioco su http://localhost:${port}`)
    for (const list of Object.values(networkInterfaces()))
      for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) console.log(`Dalla rete:  http://${a.address}:${port}`)
  })
}
