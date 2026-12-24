import { BKind, UKind } from './data'
import type { Building } from './game'
import { at, box, C, ellipse, hash, line, merlons, panel, poly, roof, Tone, toWorld } from './draw'

const STONE: Tone = { top: '#cfc9bb', left: '#9d978a', right: '#7b766b' }
const KEEP: Tone = { top: '#d8c9a6', left: '#ab9873', right: '#887757' }
const WOOD: Tone = { top: '#a87c4a', left: '#8b6238', right: '#6b4a2a' }
const PLASTER: Tone = { top: '#e4d2ab', left: '#d3bd91', right: '#a9966f' }
const DARK = '#2b2016'

export const HEIGHT: Record<BKind, number> = {
  rocca: 104, casa: 46, boscaiolo: 36, cava: 30, orto: 14, caserma: 52, muro: 30, porta: 34, torre: 74,
}

export function flag(c: C, x: number, y: number, t: number, color: string) {
  line(c, [x, y], [x, y - 26], DARK, 2)
  const top: [number, number][] = [], bottom: [number, number][] = []
  for (let i = 0; i <= 5; i++) {
    const dy = Math.sin(t * 6 - i * 1.1) * i * 0.6
    top.push([x + i * 4, y - 26 + dy])
    bottom.unshift([x + i * 4, y - 15 + dy - i * 0.8])
  }
  poly(c, [...top, ...bottom], color)
}

function smoke(c: C, x: number, y: number, t: number, seed: number) {
  for (let i = 0; i < 4; i++) {
    const f = (t * 0.35 + i / 4 + seed) % 1
    ellipse(c, x + f * 14 + Math.sin((f + seed) * 9) * 3, y - f * 34, 3 + f * 6, 3 + f * 5, `rgba(220,215,205,${0.45 * (1 - f)})`)
  }
}

function fire(c: C, x: number, y: number, t: number, seed: number) {
  for (let i = 0; i < 3; i++) {
    const fx = x + (i - 1) * 6, h = 10 + Math.sin(t * 13 + i * 2 + seed) * 4
    poly(c, [[fx - 4, y], [fx + Math.sin(t * 9 + i) * 2, y - h], [fx + 4, y]], '#e8672c')
    poly(c, [[fx - 2, y], [fx, y - h * 0.55], [fx + 2, y]], '#ffd34d')
  }
  smoke(c, x, y - 10, t, seed)
}

/** Edificio. `links` = lati di un muro collegati: [-x, -y, +x, +y]. */
export function building(c: C, b: Building, t: number, links: boolean[], enemyNear: boolean) {
  const x = b.x - 0.5, y = b.y - 0.5, seed = hash(b.x, b.y)
  switch (b.kind) {
    case 'muro': {
      const arm = (x0: number, y0: number, x1: number, y1: number) => {
        box(c, x0, y0, x1, y1, 0, 24, STONE)
        box(c, (x0 + x1) / 2 - .1, (y0 + y1) / 2 - .1, (x0 + x1) / 2 + .1, (y0 + y1) / 2 + .1, 24, 6, STONE)
      }
      if (links[0]) arm(x, b.y - .22, b.x - .26, b.y + .22)
      if (links[1]) arm(b.x - .22, y, b.x + .22, b.y - .26)
      box(c, b.x - .28, b.y - .28, b.x + .28, b.y + .28, 0, 26, STONE)
      for (const z of [8, 17]) {
        line(c, at(b.x - .28, b.y + .28, z), at(b.x + .28, b.y + .28, z), '#0003')
        line(c, at(b.x + .28, b.y + .28, z), at(b.x + .28, b.y - .28, z), '#0003')
      }
      box(c, b.x - .16, b.y - .16, b.x + .16, b.y + .16, 26, 6, STONE)
      if (links[2]) arm(b.x + .26, b.y - .22, x + 1, b.y + .22)
      if (links[3]) arm(b.x - .22, b.y + .26, b.x + .22, y + 1)
      break
    }
    case 'porta': {
      const alongX = links[0] || links[2] || !(links[1] || links[3])
      const pillar = (dx: number, dy: number) => {
        box(c, b.x + dx - .18, b.y + dy - .18, b.x + dx + .18, b.y + dy + .18, 0, 32, STONE)
        merlons(c, b.x + dx - .18, b.y + dy - .18, b.x + dx + .18, b.y + dy + .18, 32, STONE, 2)
      }
      pillar(alongX ? -.32 : 0, alongX ? 0 : -.32)
      if (alongX) {
        box(c, b.x - .16, b.y - .12, b.x + .16, b.y + .12, 0, 24, WOOD)
        for (const u of [-.08, 0, .08]) line(c, at(b.x + u, b.y + .12, 0), at(b.x + u, b.y + .12, 24), DARK)
      } else {
        box(c, b.x - .12, b.y - .16, b.x + .12, b.y + .16, 0, 24, WOOD)
        for (const u of [-.08, 0, .08]) line(c, at(b.x + .12, b.y + u, 0), at(b.x + .12, b.y + u, 24), DARK)
      }
      pillar(alongX ? .32 : 0, alongX ? 0 : .32)
      break
    }
    case 'torre': {
      box(c, x + .08, y + .08, x + .92, y + .92, 0, 10, STONE)
      box(c, x + .16, y + .16, x + .84, y + .84, 10, 34, STONE)
      panel(c, 'l', y + .84, b.x - .05, b.x + .05, 22, 14, DARK)
      panel(c, 'r', x + .84, b.y - .05, b.y + .05, 22, 14, DARK)
      box(c, x + .04, y + .04, x + .96, y + .96, 44, 8, STONE)
      merlons(c, x + .04, y + .04, x + .96, y + .96, 52, STONE)
      flag(c, ...at(x + .2, y + .2, 56), t + seed * 9, '#e8672c')
      break
    }
    case 'casa': {
      box(c, x + .2, y + .2, x + 1.8, y + 1.8, 0, 22, PLASTER)
      for (const u of [.2, 1, 1.8]) {
        line(c, at(x + u, y + 1.8, 0), at(x + u, y + 1.8, 22), '#6b4a2a', 2)
        line(c, at(x + 1.8, y + u, 0), at(x + 1.8, y + u, 22), '#6b4a2a', 2)
      }
      panel(c, 'l', y + 1.8, x + .45, x + .75, 0, 15, DARK)
      panel(c, 'r', x + 1.8, y + .45, y + .75, 7, 9, '#ffd98a')
      panel(c, 'r', x + 1.8, y + 1.25, y + 1.55, 7, 9, '#ffd98a')
      roof(c, x + .08, y + .08, x + 1.92, y + 1.92, 22, 24, '#b95740', '#8f3f2e')
      box(c, x + .55, y + 1, x + .8, y + 1.25, 28, 18, STONE)
      smoke(c, ...at(x + .67, y + 1.12, 48), t, seed)
      break
    }
    case 'boscaiolo': {
      box(c, x + .15, y + .15, x + 1.3, y + 1.3, 0, 18, WOOD)
      for (const z of [6, 12]) line(c, at(x + .15, y + 1.3, z), at(x + 1.3, y + 1.3, z), '#0004')
      panel(c, 'l', y + 1.3, x + .55, x + .9, 0, 13, DARK)
      roof(c, x + .05, y + .05, x + 1.4, y + 1.4, 18, 18, '#7d5a33', '#5c4125')
      for (let i = 0; i < 3; i++) box(c, x + 1.45, y + .3 + i * .28, x + 1.9, y + .5 + i * .28, 0, 7, WOOD)
      // boscaiolo al ceppo
      const [px, py] = at(x + .9, y + 1.7)
      ellipse(c, px + 12, py - 3, 6, 3, '#8b6238')
      const a = b.active ? Math.abs(Math.sin(t * 3 + seed * 6)) * 1.9 - 1.5 : 0.4
      worker(c, px, py, '#8a3f2b')
      line(c, [px + 2, py - 12], [px + 2 + Math.cos(a) * 12, py - 12 + Math.sin(a) * 12], '#6b4a2a', 2)
      ellipse(c, px + 2 + Math.cos(a) * 12, py - 12 + Math.sin(a) * 12, 3, 3, '#cfd3d6')
      break
    }
    case 'cava': {
      poly(c, [at(x, y), at(x + 2, y), at(x + 2, y + 2), at(x, y + 2)], '#8d877b')
      box(c, x + .2, y + .2, x + .9, y + .9, 0, 16, STONE)
      box(c, x + 1, y + .25, x + 1.5, y + .7, 0, 9, STONE)
      box(c, x + .3, y + 1.1, x + .8, y + 1.6, 0, 7, STONE)
      const base = at(x + 1.5, y + 1.3), tip = at(x + 1, y + 1.1, 34)
      line(c, base, at(x + 1.5, y + 1.3, 30), '#6b4a2a', 3)
      line(c, at(x + 1.5, y + 1.3, 30), tip, '#6b4a2a', 3)
      const z = b.active ? 12 + Math.sin(t * 1.6 + seed * 6) * 10 : 6
      line(c, tip, [tip[0], tip[1] + 30 - z], DARK)
      box(c, x + .85, y + .95, x + 1.15, y + 1.25, z, 7, STONE)
      const [px, py] = at(x + 1.7, y + 1.8)
      worker(c, px, py, '#5a6b7d')
      break
    }
    case 'orto': {
      poly(c, [at(x + .05, y + .05), at(x + 1.95, y + .05), at(x + 1.95, y + 1.95), at(x + .05, y + 1.95)], '#6e4f2b')
      for (let i = 0; i < 6; i++) {
        const fy = y + .25 + i * .3
        line(c, at(x + .15, fy), at(x + 1.85, fy), '#58401f', 3)
        for (let j = 0; j < 7; j++) {
          const [px, py] = at(x + .2 + j * .26, fy), sway = Math.sin(t * 2 + j + i) * 1.5
          line(c, [px, py], [px + sway, py - 9], b.active ? '#c9a227' : '#7d6a3a', 2)
          ellipse(c, px + sway, py - 10, 2, 3, b.active ? '#f0c94a' : '#8f7a45')
        }
      }
      break
    }
    case 'caserma': {
      box(c, x + .12, y + .12, x + 1.88, y + 1.88, 0, 26, STONE)
      panel(c, 'l', y + 1.88, x + .8, x + 1.2, 0, 18, DARK)
      for (const u of [.4, 1.5]) panel(c, 'r', x + 1.88, y + u, y + u + .15, 10, 11, DARK)
      panel(c, 'l', y + 1.88, x + .35, x + .55, 8, 14, '#6d3f7a')
      panel(c, 'l', y + 1.88, x + 1.45, x + 1.65, 8, 14, '#6d3f7a')
      roof(c, x + .04, y + .04, x + 1.96, y + 1.96, 26, 26, '#6d4a78', '#503459')
      flag(c, ...at(b.x + .5, b.y + .5, 50), t + seed * 9, '#8e55a0')
      break
    }
    case 'rocca': {
      box(c, x + .02, y + .02, x + 2.98, y + 2.98, 0, 12, STONE)
      box(c, x + .2, y + .2, x + 2.8, y + 2.8, 12, 34, KEEP)
      merlons(c, x + .2, y + .2, x + 2.8, y + 2.8, 46, KEEP, 6)
      for (const u of [.5, 2.2]) {
        panel(c, 'l', y + 2.8, x + u, x + u + .18, 26, 12, DARK)
        panel(c, 'r', x + 2.8, y + u, y + u + .18, 26, 12, DARK)
      }
      panel(c, 'l', y + 2.98, x + 1.25, x + 1.75, 0, 24, DARK)
      box(c, x + .9, y + .9, x + 2.1, y + 2.1, 46, 32, KEEP)
      panel(c, 'l', y + 2.1, x + 1.4, x + 1.6, 56, 12, '#ffd98a')
      panel(c, 'r', x + 2.1, y + 1.4, y + 1.6, 56, 12, '#ffd98a')
      roof(c, x + .8, y + .8, x + 2.2, y + 2.2, 78, 26, '#b95740', '#8f3f2e')
      flag(c, ...at(b.x + 1, b.y + 1, 102), t, '#e8672c')
      break
    }
  }
  if (enemyNear) for (const u of [.2, .8]) {
    const [px, py] = at(b.x + u, b.y + 1 - u, HEIGHT[b.kind] * .5)
    ellipse(c, px, py, 2, 2, '#ffd34d')
  }
}

export function ruin(c: C, b: Building, size: number, maxHp: number, t: number) {
  const f = b.hp / maxHp, x = b.x - .5, y = b.y - .5
  if (f > .66) return
  for (let i = 0; i < 3 * size; i++) {
    const [px, py] = at(x + hash(b.x, i, 1) * size, y + hash(b.y, i, 2) * size, 4 + hash(i, b.x, 3) * HEIGHT[b.kind] * .5)
    line(c, [px, py], [px + 4, py + 7], '#1c140dcc', 2)
  }
  if (f < .4) fire(c, ...at(x + size * .55, y + size * .55, HEIGHT[b.kind] * .6), t, hash(b.x, b.y))
}

function worker(c: C, x: number, y: number, color: string) {
  ellipse(c, x, y, 5, 2.5, '#0004')
  c.fillStyle = color; c.fillRect(x - 3, y - 13, 6, 11)
  ellipse(c, x, y - 16, 3.5, 3.5, '#e0b48a')
}

export interface Pose { walk: number; face: 1 | -1; attack: number }

const BODY: Record<Exclude<UKind, 'ariete'>, [string, string]> = {
  arciere: ['#3f8f5f', '#2c6a45'], lanciere: ['#3a63b8', '#2a4886'], predone: ['#b23a2e', '#7f271f'],
}

/** Unità ai piedi (x, y). `attack` va da 1 (colpo appena dato) a 0. */
export function soldier(c: C, kind: UKind, x: number, y: number, pose: Pose, t: number) {
  const { walk, face, attack } = pose
  ellipse(c, x, y, kind === 'ariete' ? 22 : 8, kind === 'ariete' ? 9 : 4, '#0004')
  c.save()
  c.translate(x, y)
  c.scale(face, 1)
  if (kind === 'ariete') ram(c, walk, attack)
  else {
    const [main, shade] = BODY[kind]
    const step = Math.sin(walk) * 4, bob = walk ? Math.abs(Math.cos(walk)) * 2 : Math.sin(t * 2 + x) * .5
    line(c, [-2, -8 - bob], [-2 + step, 0], DARK, 3)
    line(c, [2, -8 - bob], [2 - step, 0], DARK, 3)
    c.translate(attack * 3, -bob)
    poly(c, [[-6, -8], [6, -8], [4, -19], [-4, -19]], main)
    poly(c, [[-6, -8], [-1, -8], [-1, -19], [-4, -19]], shade)
    ellipse(c, 0, -23, 4.5, 4.5, '#e0b48a')
    if (kind === 'predone') {
      poly(c, [[-5, -24], [0, -31], [5, -24]], '#4a3527')
      ellipse(c, -6, -13, 4, 5, '#6b4a2a')
      const a = -1.6 + (1 - attack) * (attack ? 2.2 : 0) + (attack ? 0 : .7)
      line(c, [4, -15], [4 + Math.cos(a) * 13, -15 + Math.sin(a) * 13], '#d5d9dc', 2.5)
    } else if (kind === 'lanciere') {
      ellipse(c, 0, -25, 5, 3.5, '#aeb6bd')
      const thrust = attack * 9
      line(c, [-3 + thrust, -4], [9 + thrust, -32 + attack * 14], '#8b6238', 2)
      poly(c, [[9 + thrust, -36 + attack * 14], [6 + thrust, -30 + attack * 14], [12 + thrust, -30 + attack * 14]], '#e3e7ea')
      ellipse(c, -5, -13, 4.5, 6, '#d8b84a')
    } else {
      poly(c, [[-5, -24], [1, -29], [6, -23]], shade)
      const draw = attack ? 0 : .5
      c.strokeStyle = '#8b6238'; c.lineWidth = 2
      c.beginPath(); c.arc(5, -15, 9, -1.3, 1.3); c.stroke()
      line(c, [7.4, -23.7], [5 - draw * 6, -15], '#eee9', 1)
      line(c, [5 - draw * 6, -15], [7.4, -6.3], '#eee9', 1)
    }
  }
  c.restore()
}

function ram(c: C, walk: number, attack: number) {
  for (const x of [-13, 13]) {
    ellipse(c, x, -5, 7, 7, DARK)
    ellipse(c, x, -5, 3, 3, '#6b4a2a')
    line(c, [x - Math.cos(walk) * 6, -5 - Math.sin(walk) * 6], [x + Math.cos(walk) * 6, -5 + Math.sin(walk) * 6], '#8b6238', 2)
  }
  const swing = attack * 12
  c.fillStyle = '#6b4a2a'; c.fillRect(-20 + swing, -17, 42, 8)
  c.fillStyle = '#8d9296'; c.fillRect(20 + swing, -19, 8, 12)
  line(c, [-16, -8], [-12, -30], '#4a321c', 3)
  line(c, [16, -8], [12, -30], '#4a321c', 3)
  poly(c, [[-22, -26], [0, -40], [22, -26]], '#7a3328')
  line(c, [-22, -26], [22, -26], '#4a321c', 3)
}

export const unitHeight = (kind: UKind) => kind === 'ariete' ? 46 : 38

/** Alberi, rocce. */
export function tree(c: C, x: number, y: number, t: number) {
  const [wx, wy] = toWorld(x + (hash(x, y, 1) - .5) * .4, y + (hash(x, y, 2) - .5) * .4)
  const s = .8 + hash(x, y, 3) * .45, sway = Math.sin(t * 1.4 + x * .7 + y * .4) * 2
  ellipse(c, wx + 4, wy, 13 * s, 6 * s, '#0003')
  c.fillStyle = '#4a321c'; c.fillRect(wx - 2, wy - 8 * s, 4, 8 * s)
  if (hash(x, y, 4) < .3) {
    ellipse(c, wx + sway * .5, wy - 18 * s, 12 * s, 11 * s, '#3c6426')
    ellipse(c, wx - 3 + sway, wy - 23 * s, 8 * s, 8 * s, '#538233')
  } else for (let i = 0; i < 3; i++) {
    const base = wy - (6 + i * 9) * s, w = (14 - i * 3) * s, tip: [number, number] = [wx + sway * (i + 1) / 3, base - 15 * s]
    poly(c, [[wx - w, base], tip, [wx, base + 3 * s]], '#376a2b')
    poly(c, [[wx, base + 3 * s], tip, [wx + w, base]], '#234a1d')
  }
}

export function rock(c: C, x: number, y: number) {
  const [wx, wy] = toWorld(x, y)
  const h = 10 + hash(x, y, 5) * 16, o = (hash(x, y, 6) - .5) * 12
  poly(c, [[wx - 20, wy + 2], [wx - 8 + o, wy - h], [wx + o, wy + 8]], '#b3aea2')
  poly(c, [[wx + o, wy + 8], [wx - 8 + o, wy - h], [wx + 7 + o, wy - h * .7], [wx + 20, wy + 2]], '#7f7a70')
}
