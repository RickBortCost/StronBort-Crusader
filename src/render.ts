import { BUILDINGS, UNITS, MAP, BKind, UKind } from './data'
import { Game, Building, Unit, Terrain, SHOT_TIME } from './game'
import { idx, inside } from './path'
import { at, box, C, ellipse, hash, line, poly, TH, TW, toWorld } from './draw'
import { building, HEIGHT, Pose, rock, ruin, soldier, tree, unitHeight } from './sprites'

export { toWorld }
export interface Camera { x: number; y: number; zoom: number }
export interface Ghost { kind: BKind; x: number; y: number; ok: boolean }

/** Da pixel dello schermo a casella. */
export function toTile(cam: Camera, w: number, h: number, sx: number, sy: number): [number, number] {
  const wx = (sx - w / 2) / cam.zoom + cam.x, wy = (sy - h / 2) / cam.zoom + cam.y
  return [Math.round(wx / TW + wy / TH), Math.round(wy / TH - wx / TW)]
}

// --- terreno: disegnato una volta sola ---
const GROUND: Record<Terrain, [number, number, number]> = {
  erba: [95, 40, 35], acqua: [205, 52, 37], bosco: [100, 38, 27], roccia: [45, 9, 45],
}
const SCALE = 1.5, LEFT = -MAP * TW / 2, TOP = -TH

function paintGround(terrain: Terrain[]) {
  const cv = document.createElement('canvas')
  cv.width = MAP * TW * SCALE; cv.height = (MAP + 2) * TH * SCALE
  const c = cv.getContext('2d')!
  c.scale(SCALE, SCALE); c.translate(-LEFT, -TOP)
  const diamond = (wx: number, wy: number, g: number): [number, number][] =>
    [[wx, wy - TH / 2 - g], [wx + TW / 2 + g * 2, wy], [wx, wy + TH / 2 + g], [wx - TW / 2 - g * 2, wy]]
  for (let y = 0; y < MAP; y++)
    for (let x = 0; x < MAP; x++) {
      const k = terrain[idx(x, y)], [h, s, l] = GROUND[k], [wx, wy] = toWorld(x, y)
      const wave = Math.sin(x * .45) * Math.cos(y * .37) * 3
      poly(c, diamond(wx, wy, .6), `hsl(${h},${s}%,${l + wave + hash(x, y) * 3}%)`)
      // sponde
      if (k === 'acqua')
        for (const [dx, dy, a, b] of [[-1, 0, 3, 0], [0, -1, 0, 1], [1, 0, 1, 2], [0, 1, 2, 3]] as const) {
          if (!inside(x + dx, y + dy) || terrain[idx(x + dx, y + dy)] === 'acqua') continue
          const d = diamond(wx, wy, 0)
          line(c, d[a], d[b], '#c8b27a', 5)
        }
      else for (let i = 0; i < 9; i++) {
        const [px, py] = toWorld(x + hash(x, y, i) - .5, y + hash(y, x, i + 20) - .5)
        if (k === 'roccia') ellipse(c, px, py, 2, 1.2, '#0002')
        else {
          line(c, [px, py], [px - 1.5, py - 4], `hsl(${h},${s}%,${l + 12}%)`)
          line(c, [px, py], [px + 2, py - 3], `hsl(${h},${s}%,${l - 8}%)`)
        }
      }
      if (k === 'erba' && hash(x, y, 40) < .08) {
        const color = hash(x, y, 41) < .5 ? '#f2e27a' : '#e9e6f4'
        for (let i = 0; i < 4; i++) ellipse(c, wx + hash(x, i, 42) * 20 - 10, wy + hash(y, i, 43) * 10 - 5, 1.6, 1.6, color)
      }
    }
  return cv
}

// --- effetti visivi, dedotti dai cambiamenti di stato ---
interface Track { kind: UKind; x: number; y: number; walk: number; face: 1 | -1 }
interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; color: string }
interface Corpse { kind: UKind; x: number; y: number; face: 1 | -1; age: number }

let ground: HTMLCanvasElement | null = null
let owner: Game | null = null
let lastT = 0
const tracks = new Map<number, Track>()
const known = new Map<number, Building>()
let particles: Particle[] = []
let corpses: Corpse[] = []

function burst(x: number, y: number, n: number, spread: number, z: number, color: string) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = Math.random() * spread
    particles.push({
      x: x + Math.random() - .5, y: y + Math.random() - .5, z: Math.random() * z,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 20 + Math.random() * 60,
      age: 0, life: .5 + Math.random() * .7, size: 2 + Math.random() * 3, color,
    })
  }
}

function update(g: Game, dt: number) {
  const alive = new Set<number>()
  for (const u of g.s.units) {
    alive.add(u.id)
    const p = tracks.get(u.id) ?? { kind: u.kind, x: u.x, y: u.y, walk: 0, face: 1 as const }
    const dx = u.x - p.x, dy = u.y - p.y, moved = Math.hypot(dx, dy)
    if (moved > 1e-4) {
      p.walk += moved * 9
      if (Math.abs(dx - dy) > 1e-4) p.face = dx > dy ? 1 : -1
    } else if (dt > 0) p.walk = 0
    p.x = u.x; p.y = u.y
    tracks.set(u.id, p)
  }
  for (const [id, p] of tracks) {
    if (alive.has(id)) continue
    tracks.delete(id)
    corpses.push({ kind: p.kind, x: p.x, y: p.y, face: p.face, age: 0 })
    burst(p.x, p.y, 8, .8, 20, p.kind === 'ariete' ? '#8b6238' : '#8c1f18')
  }
  const standing = new Set<number>()
  for (const b of g.s.buildings) {
    standing.add(b.id)
    if (!known.has(b.id)) {
      const n = BUILDINGS[b.kind].size
      if (owner === g && lastT > 0) burst(b.x + (n - 1) / 2, b.y + (n - 1) / 2, 6 * n, 1.2, 6, '#c2ab80')
    }
    known.set(b.id, b)
  }
  for (const [id, b] of known) {
    if (standing.has(id)) continue
    known.delete(id)
    const n = BUILDINGS[b.kind].size, cx = b.x + (n - 1) / 2, cy = b.y + (n - 1) / 2
    burst(cx, cy, 14 * n, 1.6, HEIGHT[b.kind], '#8d877b')
    burst(cx, cy, 10 * n, 1, 10, '#c2ab80')
  }
  for (const p of particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 160 * dt
    if (p.z < 0) { p.z = 0; p.vx = p.vy = p.vz = 0 }
  }
  particles = particles.filter(p => p.age < p.life).slice(-400)
  for (const k of corpses) k.age += dt
  corpses = corpses.filter(k => k.age < 4)
}

const still: Pose = { walk: 0, face: 1, attack: 0 }

const TOWER_TOP = 53

const towerOf = (g: Game, x: number, y: number) =>
  g.s.buildings.find(b => b.kind === 'torre' && Math.hypot(b.x - x, b.y - y) <= 1.5)

/** Dove appare l'unità (piedi): gli arcieri vicini a una torre stanno in cima. */
export function unitSpot(g: Game, u: Unit): { x: number; y: number; lift: number; tower?: Building } {
  const tower = u.kind === 'arciere' ? towerOf(g, u.x, u.y) : undefined
  if (!tower) { const [x, y] = toWorld(u.x, u.y); return { x, y, lift: 0 } }
  const [x, y] = toWorld(tower.x, tower.y)
  return { x: x + (u.id % 3 - 1) * 9, y: y - TOWER_TOP, lift: TOWER_TOP, tower }
}

function unit(c: C, g: Game, u: Unit, t: number, selected: boolean) {
  const { x, y } = unitSpot(g, u)
  const p = tracks.get(u.id), d = UNITS[u.kind]
  if (selected) {
    c.strokeStyle = '#ffe66d'; c.lineWidth = 2
    const r = 13 + Math.sin(t * 6) * 1.5
    c.beginPath(); c.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2); c.stroke()
    if (u.goal !== null) {
      const [gx, gy] = toWorld(u.goal % MAP, (u.goal / MAP) | 0)
      c.beginPath(); c.ellipse(gx, gy, 8 + (t * 12 % 8), 4 + (t * 6 % 4), 0, 0, Math.PI * 2); c.stroke()
    }
  }
  const attack = Math.max(0, 1 - (d.cooldown - u.cd) / .35)
  soldier(c, u.kind, x, y, p ? { walk: p.walk, face: p.face, attack } : still, t)
  if (u.hp < d.hp) bar(c, x, y - unitHeight(u.kind), u.hp / d.hp)
}

function bar(c: C, x: number, y: number, f: number) {
  c.fillStyle = '#000a'; c.fillRect(x - 13, y - 1, 26, 5)
  c.fillStyle = f > .5 ? '#7bd14f' : '#e8572c'; c.fillRect(x - 12, y, 24 * Math.max(0, f), 3)
}

export function draw(c: C, g: Game, cam: Camera, w: number, h: number, dpr: number, selected: Set<number>, ghost: Ghost | null, t: number) {
  if (owner !== g) { tracks.clear(); known.clear(); particles = []; corpses = []; lastT = 0 }
  const dt = Math.max(0, Math.min(.1, t - lastT))
  update(g, dt)
  owner = g; lastT = t
  ground ??= paintGround(g.terrain)

  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.fillStyle = '#17130f'; c.fillRect(0, 0, w, h)
  c.translate(w / 2, h / 2); c.scale(cam.zoom, cam.zoom); c.translate(-cam.x, -cam.y)
  c.drawImage(ground, LEFT, TOP, ground.width / SCALE, ground.height / SCALE)

  const visible = (x: number, y: number) => {
    const [wx, wy] = toWorld(x, y)
    return Math.abs(wx - cam.x) < w / 2 / cam.zoom + TW * 2 && Math.abs(wy - cam.y) < h / 2 / cam.zoom + TW * 3
  }

  const items: [number, () => void][] = []
  for (let y = 0; y < MAP; y++)
    for (let x = 0; x < MAP; x++) {
      const k = g.terrain[idx(x, y)]
      if (k === 'erba' || !visible(x, y)) continue
      if (k === 'bosco') items.push([x + y, () => tree(c, x, y, t)])
      else if (k === 'roccia') items.push([x + y, () => rock(c, x, y)])
      else {
        // riflessi sull'acqua
        const f = Math.sin(t * 1.5 + hash(x, y) * 7)
        if (f > 0) {
          const [wx, wy] = toWorld(x, y), ox = hash(x, y, 8) * 24 - 12 + f * 4
          line(c, [wx + ox - 7 * f, wy], [wx + ox + 7 * f, wy], `rgba(210,235,255,${f * .55})`, 1.5)
        }
      }
    }

  const wallish = (x: number, y: number) => {
    const k = g.occ.get(idx(x, y))?.kind
    return inside(x, y) && (k === 'muro' || k === 'porta' || k === 'torre')
  }
  const enemies = g.s.units.filter(u => UNITS[u.kind].enemy)
  for (const b of g.s.buildings) {
    const d = BUILDINGS[b.kind], n = d.size
    if (!visible(b.x, b.y)) continue
    items.push([b.x + b.y + (n - 1), () => {
      const links = [wallish(b.x - 1, b.y), wallish(b.x, b.y - 1), wallish(b.x + 1, b.y), wallish(b.x, b.y + 1)]
      const hit = enemies.some(u => u.cd > UNITS[u.kind].cooldown - .2 &&
        u.x > b.x - 1.2 && u.x < b.x + n + .2 && u.y > b.y - 1.2 && u.y < b.y + n + .2)
      building(c, b, t, links, hit)
      ruin(c, b, n, d.hp, t)
      const [cx, cy] = toWorld(b.x + (n - 1) / 2, b.y + (n - 1) / 2)
      if (!b.active) {
        c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'
        c.fillText('z', cx, cy - HEIGHT[b.kind] - 6 - (t * 8 % 8))
        c.fillText('z', cx + 8, cy - HEIGHT[b.kind] - 14 - (t * 8 % 8))
      }
      if (b.hp < d.hp) bar(c, cx, cy - HEIGHT[b.kind] - 8, b.hp / d.hp)
    }])
  }

  for (const u of g.s.units) {
    const { tower } = unitSpot(g, u)
    const depth = tower ? tower.x + tower.y + .1 : u.x + u.y + .1
    items.push([depth, () => unit(c, g, u, t, selected.has(u.id))])
  }
  for (const k of corpses)
    items.push([k.x + k.y - .2, () => {
      const [x, y] = toWorld(k.x, k.y)
      c.save()
      c.globalAlpha = Math.min(1, (4 - k.age) / 1.5)
      c.translate(x, y)
      c.rotate(-k.face * Math.min(1, k.age * 4) * Math.PI / 2)
      soldier(c, k.kind, 0, 0, { walk: 0, face: k.face, attack: 0 }, 0)
      c.restore()
    }])
  items.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f())

  for (const p of particles) {
    const [px, py] = at(p.x, p.y, p.z)
    c.globalAlpha = 1 - p.age / p.life
    ellipse(c, px, py, p.size, p.size * .8, p.color)
  }
  c.globalAlpha = 1

  // frecce in volo, con parabola
  for (const s of g.shots) {
    const f = 1 - s.t / SHOT_TIME
    const point = (k: number): [number, number] => {
      let [ax, ay] = toWorld(s.x1, s.y1)
      const tower = towerOf(g, s.x1, s.y1)
      if (tower) { [ax, ay] = toWorld(tower.x, tower.y); ay -= TOWER_TOP }
      const [bx, by] = toWorld(s.x2, s.y2)
      return [ax + (bx - ax) * k, ay - 20 + (by - ay + 6) * k - Math.sin(k * Math.PI) * 26]
    }
    const tail = point(Math.max(0, f - .18)), head = point(f)
    line(c, tail, head, '#f4e7c3', 1.8)
    ellipse(c, head[0], head[1], 1.8, 1.8, '#444')
  }

  // ombre di nuvole in movimento
  for (let i = 0; i < 4; i++) {
    const span = MAP * TW
    const x = ((t * (9 + i * 2) + hash(i, 1) * span) % (span + 600)) - span / 2 - 300
    ellipse(c, x, hash(i, 2) * MAP * TH, 220 + i * 30, 90 + i * 12, '#00000012')
  }

  if (ghost) {
    const n = BUILDINGS[ghost.kind].size, col = ghost.ok ? '#8fe36a' : '#e8572c'
    c.globalAlpha = .5
    box(c, ghost.x - .5, ghost.y - .5, ghost.x + n - .5, ghost.y + n - .5, 0, HEIGHT[ghost.kind] * .6, { top: col, left: col, right: col })
    c.globalAlpha = 1
  }
}
