import { BUILDINGS, UNITS, MAP, BKind } from './data'
import { Game, Building, Unit } from './game'
import { idx } from './path'

export const TW = 64, TH = 32
export interface Camera { x: number; y: number; zoom: number }
export interface Ghost { kind: BKind; x: number; y: number; ok: boolean }

export const toWorld = (x: number, y: number): [number, number] => [(x - y) * TW / 2, (x + y) * TH / 2]

/** Da pixel dello schermo a casella. */
export function toTile(cam: Camera, w: number, h: number, sx: number, sy: number): [number, number] {
  const wx = (sx - w / 2) / cam.zoom + cam.x, wy = (sy - h / 2) / cam.zoom + cam.y
  return [Math.round(wx / TW + wy / TH), Math.round(wy / TH - wx / TW)]
}

const GROUND = { erba: '#5d7f3a', acqua: '#2f6690', bosco: '#48662f', roccia: '#77746c' }

type C = CanvasRenderingContext2D
function poly(c: C, pts: [number, number][], fill: string) {
  c.beginPath()
  pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
  c.closePath()
  c.fillStyle = fill
  c.fill()
}

/** Prisma isometrico che copre n×n caselle, alto h. */
function block(c: C, x: number, y: number, n: number, h: number, top: string, left: string, right: string, inset = 0) {
  const a = -0.5 + inset, b = n - 0.5 - inset
  const N = toWorld(x + a, y + a), E = toWorld(x + b, y + a), S = toWorld(x + b, y + b), W = toWorld(x + a, y + b)
  const up = ([px, py]: [number, number]): [number, number] => [px, py - h]
  poly(c, [W, S, up(S), up(W)], left)
  poly(c, [S, E, up(E), up(S)], right)
  poly(c, [up(N), up(E), up(S), up(W)], top)
}

const STYLE: Record<BKind, [number, string, string, string]> = {
  rocca: [56, '#b9aa8c', '#8d7f66', '#726651'],
  casa: [22, '#a4503a', '#c9b08a', '#a89070'],
  boscaiolo: [18, '#6d4a2b', '#9a7446', '#7d5d37'],
  cava: [14, '#a8a49a', '#85817a', '#6b6862'],
  orto: [4, '#c9a227', '#7a5a2a', '#654a22'],
  caserma: [28, '#5b3b63', '#a89a84', '#8a7d6a'],
  muro: [24, '#c4bfb2', '#928d82', '#77736a'],
  porta: [20, '#8a6134', '#6e4b27', '#573b1f'],
  torre: [52, '#c4bfb2', '#928d82', '#77736a'],
}

function building(c: C, b: Building) {
  const d = BUILDINGS[b.kind], [h, top, l, r] = STYLE[b.kind]
  block(c, b.x, b.y, d.size, h, top, l, r, d.size > 1 ? 0.08 : 0)
  const [cx, cy] = toWorld(b.x + (d.size - 1) / 2, b.y + (d.size - 1) / 2)
  if (b.kind === 'rocca') {
    block(c, b.x + 1, b.y + 1, 1, h + 30, '#c9bb9c', '#97886d', '#7a6d56')
    c.fillStyle = '#e8672c'
    c.fillRect(cx + 2, cy - h - 52, 18, 11)
    c.fillStyle = '#333'
    c.fillRect(cx, cy - h - 54, 2, 30)
  }
  if (!b.active) label(c, 'zz', cx, cy - h - 8)
  if (b.hp < d.hp) bar(c, cx, cy - h - 12, b.hp / d.hp)
}

function unit(c: C, u: Unit, selected: boolean, onTower: boolean) {
  const [x, y0] = toWorld(u.x, u.y)
  const y = y0 - (onTower ? 52 : 0)
  if (selected) {
    c.strokeStyle = '#ffe66d'; c.lineWidth = 2
    c.beginPath(); c.ellipse(x, y0, 12, 6, 0, 0, 7); c.stroke()
  }
  if (u.kind === 'ariete') {
    c.fillStyle = '#4a321c'; c.fillRect(x - 16, y - 14, 32, 10)
    c.fillStyle = '#222'; c.fillRect(x - 13, y - 5, 7, 7); c.fillRect(x + 6, y - 5, 7, 7)
  } else {
    c.fillStyle = { arciere: '#3f8f5f', lanciere: '#3a63b8', predone: '#b23a2e' }[u.kind]
    c.fillRect(x - 5, y - 16, 10, 14)
    c.fillStyle = '#e0b48a'
    c.beginPath(); c.arc(x, y - 20, 5, 0, 7); c.fill()
    c.strokeStyle = '#2b2118'; c.lineWidth = 2; c.beginPath()
    if (u.kind === 'arciere') c.arc(x + 6, y - 11, 7, -1.3, 1.3)
    else { c.moveTo(x + 7, y - 2); c.lineTo(x + 7, y - 28) }
    c.stroke()
  }
  if (u.hp < UNITS[u.kind].hp) bar(c, x, y - 32, u.hp / UNITS[u.kind].hp)
}

function bar(c: C, x: number, y: number, f: number) {
  c.fillStyle = '#000a'; c.fillRect(x - 12, y, 24, 4)
  c.fillStyle = f > 0.5 ? '#7bd14f' : '#e8572c'; c.fillRect(x - 12, y, 24 * Math.max(0, f), 4)
}

function label(c: C, t: string, x: number, y: number) {
  c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText(t, x, y)
}

export function draw(c: C, g: Game, cam: Camera, w: number, h: number, dpr: number, selected: Set<number>, ghost: Ghost | null) {
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.fillStyle = '#17130f'; c.fillRect(0, 0, w, h)
  c.translate(w / 2, h / 2); c.scale(cam.zoom, cam.zoom); c.translate(-cam.x, -cam.y)

  const visible = (x: number, y: number) => {
    const [wx, wy] = toWorld(x, y)
    return Math.abs(wx - cam.x) < w / 2 / cam.zoom + TW * 2 && Math.abs(wy - cam.y) < h / 2 / cam.zoom + TW * 3
  }
  for (let y = 0; y < MAP; y++)
    for (let x = 0; x < MAP; x++) {
      if (!visible(x, y)) continue
      const [wx, wy] = toWorld(x, y), t = g.terrain[idx(x, y)]
      poly(c, [[wx, wy - TH / 2 - .5], [wx + TW / 2 + .5, wy], [wx, wy + TH / 2 + .5], [wx - TW / 2 - .5, wy]], GROUND[t])
      if ((x + y) % 2) poly(c, [[wx, wy - TH / 2], [wx + TW / 2, wy], [wx, wy + TH / 2], [wx - TW / 2, wy]], '#0000000d')
    }

  // ordine di profondità: dal fondo verso il fronte
  const items: [number, () => void][] = []
  for (let y = 0; y < MAP; y++)
    for (let x = 0; x < MAP; x++) {
      const t = g.terrain[idx(x, y)]
      if (!visible(x, y) || (t !== 'bosco' && t !== 'roccia')) continue
      items.push([x + y, () => {
        const [wx, wy] = toWorld(x, y)
        if (t === 'bosco') {
          c.fillStyle = '#4a321c'; c.fillRect(wx - 2, wy - 8, 4, 8)
          poly(c, [[wx - 13, wy - 6], [wx, wy - 36], [wx + 13, wy - 6]], '#24461f')
        } else poly(c, [[wx - 18, wy + 3], [wx - 6, wy - 16], [wx + 9, wy - 11], [wx + 19, wy + 3]], '#9b978d')
      }])
    }
  for (const b of g.s.buildings) {
    const n = BUILDINGS[b.kind].size
    items.push([b.x + b.y + (n - 1), () => building(c, b)])
  }
  const towers = g.s.buildings.filter(b => b.kind === 'torre')
  for (const u of g.s.units) {
    const tower = u.kind === 'arciere' ? towers.find(b => Math.hypot(b.x - u.x, b.y - u.y) <= 1.5) : undefined
    const depth = tower ? Math.max(u.x + u.y, tower.x + tower.y + .1) : u.x + u.y + .1
    items.push([depth, () => unit(c, u, selected.has(u.id), !!tower)])
  }
  items.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f())

  c.strokeStyle = '#f4e7c3'; c.lineWidth = 1.5
  for (const s of g.shots) {
    const [ax, ay] = toWorld(s.x1, s.y1), [bx, by] = toWorld(s.x2, s.y2)
    c.beginPath(); c.moveTo(ax, ay - 20); c.lineTo(bx, by - 14); c.stroke()
  }
  if (ghost) {
    c.globalAlpha = .55
    const col = ghost.ok ? '#8fe36a' : '#e8572c'
    block(c, ghost.x, ghost.y, BUILDINGS[ghost.kind].size, STYLE[ghost.kind][0], col, col, col)
    c.globalAlpha = 1
  }
}
