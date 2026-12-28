import { BUILDINGS, MAP } from './data'
import type { Terrain } from './game'
import type { Game } from './game'
import { idx } from './path'
import { C, TH, TW } from './draw'
import { Camera, colorOf } from './render'
import { eye, ground } from './tre/eye'
import { unknown, unseen, veilMap } from './fog'

const COLOR = { erba: '#5d7f3a', oasi: '#5d7f3a', acqua: '#2f6690', guado: '#8fb4c4', arcata: '#d9c48c', bosco: '#2c5222', roccia: '#8a867c', rupe: '#a08a6c' }

/** Il terreno non cambia: si disegna una volta sola. */
const layers = new WeakMap<Terrain[], HTMLCanvasElement>()
const WINTER = { erba: '#dfe3e6', oasi: '#dfe3e6', acqua: '#8fb0c0', guado: '#b4c8d2', arcata: '#d9c48c', bosco: '#5f7466', roccia: '#9a9a98', rupe: '#aaa294' }
export function terrainLayer(terrain: Terrain[], desert?: boolean, winter?: boolean) {
  let cv = layers.get(terrain)
  if (cv) return cv
  cv = document.createElement('canvas')
  cv.width = cv.height = MAP
  const c = cv.getContext('2d')!
  for (let y = 0; y < MAP; y++)
    for (let x = 0; x < MAP; x++) {
      const k = terrain[idx(x, y)]
      c.fillStyle = desert && k === 'erba' ? '#c2a06a' : (winter ? WINTER : COLOR)[k]
      c.fillRect(x, y, 1, 1)
    }
  layers.set(terrain, cv)
  return cv
}

/** Minimappa a rombo, orientata come la vista principale. */
export function drawMinimap(c: C, g: Game, cam: Camera, viewW: number, viewH: number, ping: { x: number; y: number } | null = null, me = 0) {
  const { width: w, height: h } = c.canvas
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, w, h)
  // i segni restano grandi uguali sul foglietto
  const k = MAP / 128
  c.setTransform(w / (MAP * 2), h / (MAP * 2), -w / (MAP * 2), h / (MAP * 2), w / 2, 0)
  c.drawImage(terrainLayer(g.terrain, g.s.desert, g.s.sky === 'inverno'), 0, 0)
  for (const b of g.s.buildings) {
    // le fosse di pece nemiche non si vedono
    if (b.kind === 'pece' || b.kind === 'trappola' || (g.foes(me, b.owner) && unknown(b.x, b.y))) continue
    const n = BUILDINGS[b.kind].size
    c.fillStyle = g.s.mode !== 'solo' ? colorOf(b.owner) : b.kind === 'muro' || b.kind === 'torre' || b.kind === 'porta' ? '#eee6d0' : '#e8a04c'
    c.fillRect(b.x, b.y, n, n)
  }
  for (const o of g.s.sites ?? []) {
    const w = o.kind === 'passo' ? { ...o, x: o.x - .5, y: o.y - .5 } : o
    c.fillStyle = '#17130f'; c.fillRect(w.x + 1 - 2.5 * k, w.y + 1 - 2.5 * k, 5 * k, 5 * k)
    c.fillStyle = w.owner >= 0 && !unseen(w.x, w.y) ? colorOf(w.owner) : '#f4efe2'; c.fillRect(w.x + 1 - 1.7 * k, w.y + 1 - 1.7 * k, 3.4 * k, 3.4 * k)
  }
  for (const d of g.s.dens ?? []) if (!unknown(d.x, d.y)) {
    c.fillStyle = '#17130f'; c.fillRect(d.x + 1 - 2.5 * k, d.y + 1 - 2.5 * k, 5 * k, 5 * k)
    c.strokeStyle = '#e8572c'; c.lineWidth = 1.2 * k; c.beginPath()
    for (const i of [-1, 1]) { c.moveTo(d.x + 1 - 1.6 * k * i, d.y + 1 - 1.6 * k); c.lineTo(d.x + 1 + 1.6 * k * i, d.y + 1 + 1.6 * k) }
    c.stroke()
  }
  // leghe e guerre tra i signori: oro se marciano insieme, rosso a tratti se si combattono
  for (const o of g.s.bonds ?? []) {
    const [p, q] = [o.a, o.b].map(who => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === who))
    if (!o.state || !p || !q || unknown(p.x, p.y) || unknown(q.x, q.y)) continue
    const war = o.state === 'guerra', dx = q.x - p.x, dy = q.y - p.y, mx = (p.x + q.x) / 2 + 1.5, my = (p.y + q.y) / 2 + 1.5, n = Math.max(6, Math.round(Math.hypot(dx, dy) / (5 * k)))
    c.fillStyle = war ? '#ff4a35' : '#ffd45c'
    // un punto alla volta: due se è una lega, uno sì e uno no se è una guerra, col segno in mezzo
    for (let i = 0; i <= n; i++) if (!war || (i + Math.floor(performance.now() / 350)) % 2) c.fillRect(p.x + 1.5 + dx * i / n - 1.1 * k, p.y + 1.5 + dy * i / n - 1.1 * k, 2.2 * k, 2.2 * k)
    c.fillStyle = '#17130f'; c.fillRect(mx - 3.4 * k, my - 3.4 * k, 6.8 * k, 6.8 * k)
    c.fillStyle = war ? '#ff4a35' : '#ffd45c'
    c.beginPath()
    if (war) { for (const s of [-1, 1]) { c.moveTo(mx - 2.2 * k * s, my - 2.2 * k); c.lineTo(mx + 2.2 * k * s, my + 2.2 * k) } c.strokeStyle = '#ff4a35'; c.lineWidth = 1.3 * k; c.stroke() }
    else { c.arc(mx, my, 2.1 * k, 0, Math.PI * 2); c.fill() }
  }
  for (const u of g.s.units) {
    if (g.foes(me, u.owner) && (unseen(u.x, u.y) || g.hidden(u, me))) continue
    c.fillStyle = colorOf(u.owner)
    c.fillRect(u.x + .5 - .8 * k, u.y + .5 - .8 * k, 1.6 * k, 1.6 * k)
  }
  veilMap(c)
  // dove stanno attaccando: un cerchio che pulsa
  if (ping) {
    const r = (4 + (performance.now() / 60 % 8)) * k
    c.strokeStyle = '#ff3b2f'; c.lineWidth = 2 * k
    c.beginPath(); c.arc(ping.x + .5, ping.y + .5, r, 0, Math.PI * 2); c.stroke()
  }
  // riquadro della visuale
  const sx = w / (MAP * TW), sy = h / (MAP * TH)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.strokeStyle = '#fff'; c.lineWidth = 2
  if (eye.on) {
    // in 3D si vede un trapezio, girato come lo sguardo
    c.beginPath()
    for (const [px, py] of [[0, 0], [viewW, 0], [viewW, viewH], [0, viewH]]) { const [x, y] = ground(px, py); c.lineTo(w / 2 + (x - y) * w / (MAP * 2), (x + y) * h / (MAP * 2)) }
    c.closePath(); c.stroke()
    return
  }
  c.strokeRect(w / 2 + (cam.x - viewW / 2 / cam.zoom) * sx, (cam.y - viewH / 2 / cam.zoom) * sy,
    viewW / cam.zoom * sx, viewH / cam.zoom * sy)
}

/** Da un punto della minimappa (0..1) a coordinate del mondo. */
export const minimapToWorld = (fx: number, fy: number): [number, number] =>
  [(fx - .5) * MAP * TW, fy * MAP * TH]
