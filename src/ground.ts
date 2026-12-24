/** Terreno continuo, calcolato pixel per pixel una sola volta. */
import { MAP } from './data'
import type { Terrain } from './game'
import { idx } from './path'
import { C, ellipse, hash, TH, TW, toWorld } from './draw'

export const GROUND_LEFT = -MAP * TW / 2, GROUND_TOP = -TH / 2

const smooth = (t: number) => t * t * (3 - 2 * t)

/** Rumore a valori su reticolo precalcolato. */
const LATTICE = Float32Array.from({ length: 256 * 256 }, (_, i) => hash(i & 255, i >> 8, 11))
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi)
  const g = (i: number, j: number) => LATTICE[((j & 255) << 8) | (i & 255)]
  const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t)
const step = (lo: number, hi: number, v: number) => smooth(Math.max(0, Math.min(1, (v - lo) / (hi - lo))))

/** Pixel dipinti per ogni pixel del mondo: i dettagli restano nitidi anche da vicino. */
const DETAIL = 1.75

/** La mappa è troppo grande per un canvas solo: si dipinge a riquadri, quando servono. */
function paintChunk(terrain: Terrain[], cx: number, cy: number, desert: boolean) {
  const left = GROUND_LEFT + cx * CW, top = GROUND_TOP + cy * CH
  const W = CW, H = CH
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  const img = c.createImageData(W, H)

  const is = (kind: Terrain, x: number, y: number) =>
    terrain[idx(Math.max(0, Math.min(MAP - 1, x)), Math.max(0, Math.min(MAP - 1, y)))] === kind ? 1 : 0
  const weight = (kind: Terrain, x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi
    return (is(kind, xi, yi) * (1 - u) + is(kind, xi + 1, yi) * u) * (1 - v) +
      (is(kind, xi, yi + 1) * (1 - u) + is(kind, xi + 1, yi + 1) * u) * v
  }

  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const wx = px + left, wy = py + top
      let x = wx / TW + wy / TH, y = wy / TH - wx / TW
      if (x < -.5 || y < -.5 || x > MAP - .5 || y > MAP - .5) continue
      // bordi irregolari
      x += (noise(x * 2.3, y * 2.3) - .5) * .7; y += (noise(x * 2.3 + 40, y * 2.3) - .5) * .7
      const n1 = noise(x * .35, y * .35), n2 = noise(x * 1.7, y * 1.7), n3 = noise(x * 7, y * 7)
      const grain = hash(px + cx * CW, py + cy * CH) - .5

      let col = desert ? mix([184, 148, 96], [214, 182, 126], n1) : mix([74, 98, 40], [124, 134, 62], n1)
      col = mix(col, desert ? [168, 126, 82] : [146, 128, 74], step(.58, .85, noise(x * .6 + 9, y * .6)) * .75)
      col = mix(col, desert ? [198, 164, 108] : [58, 82, 32], step(.55, .8, n2) * .6)
      // dune: onde larghe di luce e ombra
      if (desert) col = col.map(v => v * (1 + Math.sin((x + y * .4 + n1 * 3) * 1.1) * .045))
      const green = desert ? weight('oasi', x, y) : 0
      if (green > 0) col = mix(col, mix([88, 112, 46], [130, 140, 66], n2), step(.15, .75, green))
      col = col.map(v => v * (.86 + n3 * .28))

      const wood = weight('bosco', x, y) * (desert ? .5 : 1)
      if (wood > 0) col = mix(col, mix([52, 54, 28], [86, 68, 40], n3), step(.1, .8, wood) * .85)
      const rock = weight('roccia', x, y)
      if (rock > 0) col = mix(col, mix([106, 98, 82], [160, 150, 130], n3 * .6 + n2 * .4), step(.15, .7, rock))

      const water = weight('acqua', x, y)
      if (water > .12) {
        const sand = mix([168, 146, 100], [194, 172, 122], n3)
        col = mix(col, sand, step(.12, .34, water))
        if (water > .42) {
          const deep = mix(mix([74, 128, 128], [26, 66, 94], step(.5, 1, water)), [22, 54, 80], step(.6, .9, n2) * .4)
          col = mix(sand.map(v => v * .72), deep, step(.42, .62, water))
          if (water < .5) col = mix(col, [215, 225, 220], step(.55, .8, n3) * .7)
        }
      }
      const o = (py * W + px) * 4, amp = water > .5 ? 7 : 22
      img.data[o] = col[0] + grain * amp
      img.data[o + 1] = col[1] + grain * amp
      img.data[o + 2] = col[2] + grain * amp
      img.data[o + 3] = 255
    }
  c.putImageData(img, 0, 0)

  // il colore di fondo, ingrandito; sopra si aggiungono i particolari
  const fine = document.createElement('canvas')
  fine.width = Math.round(W * DETAIL); fine.height = Math.round(H * DETAIL)
  const d = fine.getContext('2d')!
  d.drawImage(cv, 0, 0, fine.width, fine.height)
  d.scale(DETAIL, DETAIL)
  d.translate(-left, -top)
  details(d, terrain, left, top, desert)
  return fine
}

/** Ciuffi d'erba con la loro ombra, sassi, terra smossa, fiori. */
function details(c: C, terrain: Terrain[], left: number, top: number, desert: boolean) {
  c.lineCap = 'round'
  // caselle che toccano il riquadro, con un margine
  const tile = (wx: number, wy: number) => [wx / TW + wy / TH, wy / TH - wx / TW]
  const x0 = Math.max(0, Math.floor(tile(left, top)[0]) - 1), x1 = Math.min(MAP - 1, Math.ceil(tile(left + CW, top + CH)[0]) + 1)
  const y0 = Math.max(0, Math.floor(tile(left + CW, top)[1]) - 1), y1 = Math.min(MAP - 1, Math.ceil(tile(left, top + CH)[1]) + 1)
  const pebble = (x: number, y: number, r: number, shade: number) => {
    ellipse(c, x + r * .5, y + r * .35, r, r * .55, '#00000055')
    ellipse(c, x, y, r, r * .62, `rgb(${120 + shade},${112 + shade},${96 + shade})`)
    ellipse(c, x - r * .25, y - r * .22, r * .5, r * .28, `rgba(235,228,205,.55)`)
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const [mx, my] = toWorld(x, y)
      if (mx < left - TW || mx > left + CW + TW || my < top - TH || my > top + CH + TH) continue
      const kind = terrain[idx(x, y)]
      if (kind === 'acqua') continue
      const spot = (i: number) => toWorld(x + hash(x, y, i) - .5, y + hash(y, x, i + 30) - .5)
      const bare = desert && kind !== 'oasi'
      if (kind === 'roccia') {
        for (let i = 0; i < 14; i++) pebble(...spot(i), 1 + hash(x + i, y, 61) * 3, hash(x, y + i, 62) * 50 - 20)
        continue
      }
      if (hash(x, y, 80) < .22) ellipse(c, ...spot(81), 8 + hash(x, y, 82) * 12, 4 + hash(x, y, 83) * 6, bare ? '#a0764a26' : '#6b543230')
      for (let i = 0; i < (bare ? 3 : 1); i++)
        if (hash(x + i, y, 70) < (bare ? .5 : .28)) pebble(...spot(70 + i), .7 + hash(x, y + i, 71) * 1.8, hash(x, y, 72 + i) * 50)
      if (bare) {
        // increspature della sabbia
        for (let i = 0; i < 9; i++) {
          const [px, py] = spot(i), w = 3 + hash(x + i, y, 60) * 6
          c.lineWidth = .7
          c.strokeStyle = '#7a582c3d'
          c.beginPath(); c.moveTo(px - w, py); c.quadraticCurveTo(px, py - 2, px + w, py + 1); c.stroke()
          c.strokeStyle = '#ffeec455'
          c.beginPath(); c.moveTo(px - w, py - .9); c.quadraticCurveTo(px, py - 2.9, px + w, py + .1); c.stroke()
        }
        if (hash(x, y, 90) > .05) continue
      }
      for (let i = 0; i < (bare ? 1 : 9); i++) {
        const [px, py] = spot(i + 10), tall = 2.5 + hash(x + i, y, 63) * 4, tone = hash(x, y + i, 64)
        ellipse(c, px + 2, py + .8, 3.2, 1.2, '#0000002e')
        for (let k = -2; k <= 2; k++) {
          const lean = k * 1.1 + (hash(i, k, x) - .5) * 1.5
          c.lineWidth = .8
          c.strokeStyle = bare ? '#8d8a4ecc' : k < 0 ? (tone < .5 ? '#a9bd5ccc' : '#8aa44acc') : (tone < .5 ? '#3d5a1fcc' : '#55702acc')
          c.beginPath(); c.moveTo(px + k * .7, py); c.quadraticCurveTo(px + lean * .6, py - tall * .7, px + lean * 1.5, py - tall); c.stroke()
        }
      }
      if (!bare && hash(x, y, 40) < .05) {
        const hue = hash(x, y, 41) < .5 ? '#f2e06a' : '#f4f0fa'
        for (let i = 0; i < 6; i++) {
          const fx = mx + hash(x, i, 42) * 24 - 12, fy = my + hash(y, i, 43) * 12 - 6
          ellipse(c, fx, fy, 1.1, .8, hue)
          ellipse(c, fx, fy, .4, .3, '#c8761c')
        }
      }
    }
}

const CW = 512, CH = 256
const cache = new WeakMap<Terrain[], Map<number, HTMLCanvasElement>>()

/** Disegna il terreno che cade nel rettangolo (coordinate del mondo). */
export function drawGround(c: C, terrain: Terrain[], x: number, y: number, w: number, h: number, desert = false) {
  let chunks = cache.get(terrain)
  if (!chunks) cache.set(terrain, chunks = new Map())
  const nx = Math.ceil(MAP * TW / CW), ny = Math.ceil(MAP * TH / CH)
  for (let j = Math.max(0, Math.floor((y - GROUND_TOP) / CH)); j < ny && GROUND_TOP + j * CH < y + h; j++)
    for (let i = Math.max(0, Math.floor((x - GROUND_LEFT) / CW)); i < nx && GROUND_LEFT + i * CW < x + w; i++) {
      const key = j * nx + i
      let chunk = chunks.get(key)
      // si riinserisce in coda: i primi della mappa sono quelli usati da più tempo
      if (chunk) chunks.delete(key)
      else chunk = paintChunk(terrain, i, j, desert)
      chunks.set(key, chunk)
      if (chunks.size > 72) chunks.delete(chunks.keys().next().value!)
      // mezzo pixel in più: niente righe tra un riquadro e l'altro
      c.drawImage(chunk, GROUND_LEFT + i * CW, GROUND_TOP + j * CH, CW + .5, CH + .5)
    }
}
