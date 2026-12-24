/** Terreno continuo, calcolato pixel per pixel una sola volta. */
import { MAP } from './data'
import type { Terrain } from './game'
import { idx, inside } from './path'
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
const step = (lo: number, hi: number, v: number) => smooth(Math.max(0, Math.min(1, (v - lo) / (hi - lo))))

type RGB = [number, number, number]
/** Miscela `b` in `a` senza creare oggetti: si chiama per ogni pixel. */
function blend(a: RGB, r: number, g: number, b: number, t: number) {
  a[0] += (r - a[0]) * t; a[1] += (g - a[1]) * t; a[2] += (b - a[2]) * t
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Pixel dipinti per ogni pixel del mondo nei riquadri nitidi. */
const DETAIL = 1.25

/** Colore di fondo: un campione ogni `q` pixel del mondo. */
function paintBase(terrain: Terrain[], left: number, top: number, w: number, h: number, q: number, desert: boolean) {
  const W = Math.ceil(w / q), H = Math.ceil(h / q)
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  const img = c.createImageData(W, H)

  const is = (kind: Terrain, x: number, y: number) =>
    terrain[idx(x < 0 ? 0 : x >= MAP ? MAP - 1 : x, y < 0 ? 0 : y >= MAP ? MAP - 1 : y)] === kind ? 1 : 0
  const weight = (kind: Terrain, x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi
    return (is(kind, xi, yi) * (1 - u) + is(kind, xi + 1, yi) * u) * (1 - v) +
      (is(kind, xi, yi + 1) * (1 - u) + is(kind, xi + 1, yi + 1) * u) * v
  }

  const col: RGB = [0, 0, 0]
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const wx = left + (px + .5) * q, wy = top + (py + .5) * q
      let x = wx / TW + wy / TH, y = wy / TH - wx / TW
      if (x < -.5 || y < -.5 || x > MAP - .5 || y > MAP - .5) continue
      // bordi irregolari
      x += (noise(x * 2.3, y * 2.3) - .5) * .7; y += (noise(x * 2.3 + 40, y * 2.3) - .5) * .7
      const n1 = noise(x * .35, y * .35), n2 = noise(x * 1.7, y * 1.7), n3 = noise(x * 7, y * 7)
      const grain = hash(Math.round(wx), Math.round(wy)) - .5

      if (desert) { col[0] = lerp(184, 214, n1); col[1] = lerp(148, 182, n1); col[2] = lerp(96, 126, n1) }
      else { col[0] = lerp(74, 124, n1); col[1] = lerp(98, 134, n1); col[2] = lerp(40, 62, n1) }
      const dry = step(.58, .85, noise(x * .6 + 9, y * .6)) * .75
      if (desert) blend(col, 168, 126, 82, dry); else blend(col, 146, 128, 74, dry)
      const dark = step(.55, .8, n2) * .6
      if (desert) blend(col, 198, 164, 108, dark); else blend(col, 58, 82, 32, dark)
      // dune: onde larghe di luce e ombra
      let light = .86 + n3 * .28
      if (desert) {
        const dune = 1 + Math.sin((x + y * .4 + n1 * 3) * 1.1) * .045
        col[0] *= dune; col[1] *= dune; col[2] *= dune
        const green = weight('oasi', x, y)
        if (green > 0) blend(col, lerp(88, 130, n2), lerp(112, 140, n2), lerp(46, 66, n2), step(.15, .75, green))
      }
      // rilievo: i pendii rivolti a sinistra prendono il sole, gli altri restano in ombra
      const slope = noise(x * .16 + 3, y * .16) - noise((x + 1.1) * .16 + 3, (y - .5) * .16) +
        (noise(x * .45, y * .45 + 7) - noise((x + .5) * .45, (y - .2) * .45 + 7)) * .4
      light *= 1 + slope * 1.1
      col[0] *= light; col[1] *= light; col[2] *= light

      const wood = weight('bosco', x, y) * (desert ? .5 : 1)
      if (wood > 0) blend(col, lerp(52, 86, n3), lerp(54, 68, n3), lerp(28, 40, n3), step(.1, .8, wood) * .85)
      const rock = weight('roccia', x, y)
      if (rock > 0) {
        const t = n3 * .6 + n2 * .4
        blend(col, lerp(106, 160, t), lerp(98, 150, t), lerp(82, 130, t), step(.15, .7, rock))
      }

      const water = weight('acqua', x, y)
      if (water > .12) {
        const sr = lerp(168, 194, n3), sg = lerp(146, 172, n3), sb = lerp(100, 122, n3)
        blend(col, sr, sg, sb, step(.12, .34, water))
        if (water > .42) {
          const d = step(.5, 1, water), e = step(.6, .9, n2) * .4, t = step(.42, .62, water)
          col[0] = lerp(sr * .72, lerp(lerp(74, 26, d), 22, e), t)
          col[1] = lerp(sg * .72, lerp(lerp(128, 66, d), 54, e), t)
          col[2] = lerp(sb * .72, lerp(lerp(128, 94, d), 80, e), t)
          if (water < .5) blend(col, 215, 225, 220, step(.55, .8, n3) * .7)
        }
      }
      const o = (py * W + px) * 4, amp = water > .5 ? 7 : 22
      img.data[o] = col[0] + grain * amp
      img.data[o + 1] = col[1] + grain * amp
      img.data[o + 2] = col[2] + grain * amp
      img.data[o + 3] = 255
    }
  c.putImageData(img, 0, 0)
  return cv
}

/** La mappa è troppo grande per un canvas solo: si dipinge a riquadri, quando servono. */
function paintChunk(terrain: Terrain[], cx: number, cy: number, desert: boolean) {
  const left = GROUND_LEFT + cx * CW, top = GROUND_TOP + cy * CH
  // il colore di fondo, ingrandito; sopra si aggiungono i particolari
  const fine = document.createElement('canvas')
  fine.width = CW * DETAIL; fine.height = CH * DETAIL
  const d = fine.getContext('2d')!
  d.drawImage(paintBase(terrain, left, top, CW, CH, 2, desert), 0, 0, fine.width, fine.height)
  d.scale(DETAIL, DETAIL)
  d.translate(-left, -top)
  details(d, terrain, left, top, desert)
  return fine
}

/** Particolari disegnati una volta e poi solo copiati. */
interface Stamp { cv: HTMLCanvasElement; w: number; h: number }
const stamps = new Map<string, Stamp>()
function stamp(key: string, w: number, h: number, paint: (c: C) => void) {
  let s = stamps.get(key)
  if (!s) {
    const cv = document.createElement('canvas')
    cv.width = Math.ceil(w * DETAIL); cv.height = Math.ceil(h * DETAIL)
    const c = cv.getContext('2d')!
    c.scale(DETAIL, DETAIL)
    c.translate(w / 2, h / 2)
    c.lineCap = 'round'
    paint(c)
    stamps.set(key, s = { cv, w: cv.width / DETAIL, h: cv.height / DETAIL })
  }
  return s
}
const put = (c: C, s: Stamp, x: number, y: number, k = 1) =>
  c.drawImage(s.cv, x - s.w * k / 2, y - s.h * k / 2, s.w * k, s.h * k)

const pebbleStamp = (shade: number) => stamp('p' + shade, 14, 10, c => {
  ellipse(c, 2, 1.4, 4, 2.2, '#00000055')
  ellipse(c, 0, 0, 4, 2.5, `rgb(${120 + shade},${112 + shade},${96 + shade})`)
  ellipse(c, -1, -.9, 2, 1.1, 'rgba(235,228,205,.55)')
})

const tuftStamp = (variant: number, bare: boolean) => stamp(`t${variant}${bare}`, 18, 18, c => {
  ellipse(c, 2, 5.8, 3.2, 1.2, '#0000002e')
  const tall = 2.5 + variant % 4 * 1.3, warm = variant < 4
  for (let k = -2; k <= 2; k++) {
    const lean = k * 1.1 + (hash(variant, k) - .5) * 1.5
    c.lineWidth = .8
    c.strokeStyle = bare ? '#8d8a4ecc' : k < 0 ? (warm ? '#a9bd5ccc' : '#8aa44acc') : (warm ? '#3d5a1fcc' : '#55702acc')
    c.beginPath(); c.moveTo(k * .7, 5); c.quadraticCurveTo(lean * .6, 5 - tall * .7, lean * 1.5, 5 - tall); c.stroke()
  }
})

const reedStamp = (variant: number) => stamp('c' + variant, 22, 26, c => {
  ellipse(c, 2, 8, 7, 2.4, '#1d2a1855')
  for (let k = -3; k <= 3; k++) {
    const lean = k * 1.3 + (hash(variant, k, 5) - .5) * 4, tall = 9 + hash(variant, k, 6) * 9
    c.lineWidth = 1
    c.strokeStyle = k < 0 ? '#9aa453' : '#50632a'
    c.beginPath(); c.moveTo(k * 1.2, 8); c.quadraticCurveTo(k * 1.2, 8 - tall * .7, lean * 1.6, 8 - tall); c.stroke()
    if (hash(variant, k, 7) < .3) ellipse(c, lean * 1.6, 8 - tall, 1.1, 2.6, '#6b4222')
  }
})

const rippleStamp = () => stamp('r', 20, 8, c => {
  c.lineWidth = .7
  c.strokeStyle = '#7a582c3d'
  c.beginPath(); c.moveTo(-8, 1); c.quadraticCurveTo(0, -1, 8, 2); c.stroke()
  c.strokeStyle = '#ffeec455'
  c.beginPath(); c.moveTo(-8, .1); c.quadraticCurveTo(0, -1.9, 8, 1.1); c.stroke()
})

/** Ciuffi d'erba con la loro ombra, sassi, terra smossa, fiori. */
function details(c: C, terrain: Terrain[], left: number, top: number, desert: boolean) {
  // caselle che toccano il riquadro, con un margine
  const tile = (wx: number, wy: number) => [wx / TW + wy / TH, wy / TH - wx / TW]
  const x0 = Math.max(0, Math.floor(tile(left, top)[0]) - 1), x1 = Math.min(MAP - 1, Math.ceil(tile(left + CW, top + CH)[0]) + 1)
  const y0 = Math.max(0, Math.floor(tile(left + CW, top)[1]) - 1), y1 = Math.min(MAP - 1, Math.ceil(tile(left, top + CH)[1]) + 1)
  const pebble = (x: number, y: number, r: number, shade: number) =>
    put(c, pebbleStamp(Math.round(shade / 16) * 16), x, y, r / 4)
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const [mx, my] = toWorld(x, y)
      if (mx < left - TW || mx > left + CW + TW || my < top - TH || my > top + CH + TH) continue
      const kind = terrain[idx(x, y)]
      if (kind === 'acqua') continue
      const spot = (i: number) => toWorld(x + hash(x, y, i) - .5, y + hash(y, x, i + 30) - .5)
      const bare = desert && kind !== 'oasi'
      // canne sulle rive
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!inside(x + dx, y + dy) || terrain[idx(x + dx, y + dy)] !== 'acqua' || hash(x + dx, y + dy, 33) > .45) continue
        const along = hash(x, y, 34 + dx) - .5
        put(c, reedStamp(Math.floor(hash(x, y, 35 + dy) * 4)), ...toWorld(x + dx * .42 + (dy ? along : 0), y + dy * .42 + (dx ? along : 0)))
      }
      if (kind === 'roccia') {
        for (let i = 0; i < 14; i++) pebble(...spot(i), 1 + hash(x + i, y, 61) * 3, hash(x, y + i, 62) * 50 - 20)
        continue
      }
      if (hash(x, y, 80) < .22) ellipse(c, ...spot(81), 8 + hash(x, y, 82) * 12, 4 + hash(x, y, 83) * 6, bare ? '#a0764a26' : '#6b543230')
      for (let i = 0; i < (bare ? 3 : 1); i++)
        if (hash(x + i, y, 70) < (bare ? .5 : .28)) pebble(...spot(70 + i), .7 + hash(x, y + i, 71) * 1.8, hash(x, y, 72 + i) * 50)
      if (bare) {
        // increspature della sabbia
        for (let i = 0; i < 9; i++) put(c, rippleStamp(), ...spot(i), .4 + hash(x + i, y, 60) * .7)
        if (hash(x, y, 90) > .05) continue
      }
      for (let i = 0; i < (bare ? 1 : 9); i++) {
        const [px, py] = spot(i + 10)
        put(c, tuftStamp(Math.floor(hash(x + i, y, 63) * 8), bare), px, py - 5)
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
const NX = Math.ceil(MAP * TW / CW), NY = Math.ceil(MAP * TH / CH)
/** Riquadri nitidi già dipinti e, sotto, tutta la mappa a bassa risoluzione. */
interface Layers { low: HTMLCanvasElement; chunks: Map<number, HTMLCanvasElement> }
const cache = new WeakMap<Terrain[], Layers>()

/** Disegna il terreno che cade nel rettangolo (coordinate del mondo). */
export function drawGround(c: C, terrain: Terrain[], x: number, y: number, w: number, h: number, desert = false) {
  let layers = cache.get(terrain)
  if (!layers) cache.set(terrain, layers = { low: paintBase(terrain, GROUND_LEFT, GROUND_TOP, MAP * TW, MAP * TH, 8, desert), chunks: new Map() })
  const { low, chunks } = layers

  const i0 = Math.max(0, Math.floor((x - GROUND_LEFT) / CW)), i1 = Math.min(NX - 1, Math.floor((x + w - GROUND_LEFT) / CW))
  const j0 = Math.max(0, Math.floor((y - GROUND_TOP) / CH)), j1 = Math.min(NY - 1, Math.floor((y + h - GROUND_TOP) / CH))
  // al massimo un riquadro nuovo per fotogramma, così lo scorrimento resta fluido
  let budget = 1
  const paint = (i: number, j: number) => {
    budget--
    chunks.set(j * NX + i, paintChunk(terrain, i, j, desert))
    if (chunks.size > 80) chunks.delete(chunks.keys().next().value!)
  }
  let missing = false
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const key = j * NX + i
      if (!chunks.has(key)) { if (budget > 0) paint(i, j); else missing = true }
    }
  // lo sfondo sfocato serve solo finché manca qualche riquadro
  if (missing) c.drawImage(low, GROUND_LEFT, GROUND_TOP, low.width * 8, low.height * 8)
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const key = j * NX + i
      const chunk = chunks.get(key)
      if (!chunk) continue
      // si riinserisce in coda: i primi della mappa sono quelli usati da più tempo
      chunks.delete(key); chunks.set(key, chunk)
      // mezzo pixel in più: niente righe tra un riquadro e l'altro
      c.drawImage(chunk, GROUND_LEFT + i * CW, GROUND_TOP + j * CH, CW + .5, CH + .5)
    }
  // a vista completa si prepara la cornice intorno
  for (let j = Math.max(0, j0 - 1); budget > 0 && j <= Math.min(NY - 1, j1 + 1); j++)
    for (let i = Math.max(0, i0 - 1); budget > 0 && i <= Math.min(NX - 1, i1 + 1); i++)
      if (!chunks.has(j * NX + i)) paint(i, j)
}
