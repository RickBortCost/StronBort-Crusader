/** Terreno continuo, calcolato pixel per pixel una sola volta. */
import { MAP } from './data'
import type { Terrain } from './game'
import { idx } from './path'
import { C, hash, TH, TW, toWorld } from './draw'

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

  // fili d'erba, sassolini, fiori
  c.translate(-left, -top)
  c.lineWidth = 1
  // caselle che toccano il riquadro, con un margine
  const tile = (wx: number, wy: number) => [wx / TW + wy / TH, wy / TH - wx / TW]
  const x0 = Math.max(0, Math.floor(tile(left, top)[0]) - 1), x1 = Math.min(MAP - 1, Math.ceil(tile(left + CW, top + CH)[0]) + 1)
  const y0 = Math.max(0, Math.floor(tile(left + CW, top)[1]) - 1), y1 = Math.min(MAP - 1, Math.ceil(tile(left, top + CH)[1]) + 1)
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const [mx, my] = toWorld(x, y)
      if (mx < left - TW || mx > left + CW + TW || my < top - TH || my > top + CH + TH) continue
      const kind = terrain[idx(x, y)]
      if (kind === 'acqua') continue
      for (let i = 0; i < 16; i++) {
        const [px, py] = toWorld(x + hash(x, y, i) - .5, y + hash(y, x, i + 30) - .5)
        const r = hash(x + i, y, 60)
        if (kind === 'roccia') {
          c.fillStyle = r < .5 ? '#d8d0bc88' : '#4a443888'
          c.fillRect(px, py, 2 + r * 2, 1.5)
        } else if (desert && kind !== 'oasi') {
          c.fillStyle = r < .5 ? '#f0d9a466' : '#8a684055'
          c.fillRect(px, py, 2 + r * 3, 1)
        } else {
          c.strokeStyle = r < .5 ? '#a8b45e99' : '#34481c99'
          c.beginPath(); c.moveTo(px, py); c.lineTo(px + (r - .5) * 4, py - 2 - r * 3); c.stroke()
        }
      }
      if (kind === 'erba' && hash(x, y, 40) < .06) {
        const [wx, wy] = toWorld(x, y)
        c.fillStyle = hash(x, y, 41) < .5 ? '#e8d870' : '#e6e2ee'
        for (let i = 0; i < 5; i++) c.fillRect(wx + hash(x, i, 42) * 22 - 11, wy + hash(y, i, 43) * 10 - 5, 1.6, 1.6)
      }
    }
  return cv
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
      let chunk = chunks.get(j * nx + i)
      if (!chunk) chunks.set(j * nx + i, chunk = paintChunk(terrain, i, j, desert))
      // mezzo pixel in più: niente righe tra un riquadro e l'altro
      c.drawImage(chunk, GROUND_LEFT + i * CW, GROUND_TOP + j * CH, CW + .5, CH + .5)
    }
}
