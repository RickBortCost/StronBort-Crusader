/** Terreno continuo: lastre fotografiche ripetibili, sfumate l'una nell'altra e dipinte una volta sola. */
import { MAP, onMap } from './data'
import type { Terrain } from './game'
import { idx } from './path'
import { height, MUD } from './climate'
import { massif } from './land'
import { marked } from './mark'
import { settings } from './settings'
import { C, hash, hasLand, rise, summit, TH, TW } from './draw'

export let GROUND_LEFT = 0
export const GROUND_TOP = -TH / 2
/** Pixel del mondo per ogni pixel dello sfondo sfocato, e riquadri per lato. */
let LOW = 8, NX = 0, NY = 0
onMap(() => { GROUND_LEFT = -MAP * TW / 2; LOW = MAP / 16; NX = Math.ceil(MAP * TW / 512); NY = Math.ceil(MAP * TH / 256) })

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

type Soil = 'erba' | 'secca' | 'bosco' | 'roccia' | 'sabbia' | 'acqua'
/** Colore medio di ogni lastra: serve da lontano e finché le immagini non sono arrivate. */
const MEAN: Record<Soil, [number, number, number]> = {
erba: [98, 100, 61], secca: [136, 121, 96], bosco: [84, 70, 54], roccia: [116, 108, 95], sabbia: [178, 161, 140], acqua: [32, 52, 60],
}
const half = settings.quality === 'bassa'
let missing = Object.keys(MEAN).length
/** Lastre rese da tools/render_sprites.py: due pixel (uno in qualità bassa) per ogni pixel del mondo. */
const plates = Object.fromEntries(Object.keys(MEAN).map(k => {
  const img = new Image()
  img.onload = img.onerror = () => { missing-- }
  return [k, img]
})) as Record<Soil, HTMLImageElement>
let asked = false
/** Le lastre si chiedono la prima volta che serve la vista fissa. */
export function groundReady() {
  if (!asked) { asked = true; for (const [k, img] of Object.entries(plates)) img.src = marked(`terra-${k}${half ? '-lo' : ''}.webp`) }
  return missing === 0
}

/** Strati sopra il fondo, nell'ordine in cui si stendono; `ombra` scurisce la riva bagnata. */
const LAYERS = ['secca', 'erba', 'bosco', 'riva', 'roccia', 'ombra', 'acqua'] as const
type Weights = Float32Array

/** Quanto pesa ogni strato in un punto della mappa (coordinate di casella), più la luce del rilievo. */
function weigh(terrain: Terrain[], x: number, y: number, desert: boolean, out: Weights, relief: Uint8Array | null) {
  const is = (kind: Terrain, x: number, y: number) =>
    (k => k === kind || (kind === 'roccia' && k === 'rupe'))(terrain[idx(x < 0 ? 0 : x >= MAP ? MAP - 1 : x, y < 0 ? 0 : y >= MAP ? MAP - 1 : y)]) ? 1 : 0
  const weight = (kind: Terrain, x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi
    return (is(kind, xi, yi) * (1 - u) + is(kind, xi + 1, yi) * u) * (1 - v) +
      (is(kind, xi, yi + 1) * (1 - u) + is(kind, xi + 1, yi + 1) * u) * v
  }
  const fine = noise(x * 9, y * 9) - .5, n2 = noise(x * 1.7, y * 1.7)
  // bordi irregolari, sfrangiati anche nel dettaglio
  const ex = x + (noise(x * 2.3, y * 2.3) - .5) * .8 + fine * .3, ey = y + (noise(x * 2.3 + 40, y * 2.3) - .5) * .8 + fine * .3
  out[0] = desert ? step(.6, .85, noise(x * .5 + 9, y * .5)) * .5 : step(.52, .8, noise(x * .42 + 9, y * .42) + fine * .25 + (n2 - .5) * .3) * .85
  out[1] = desert ? step(.2, .7, weight('oasi', ex, ey)) : 0
  out[2] = step(.1, .8, weight('bosco', ex, ey)) * (desert ? .35 : .9)
  // sotto i ponti c'è acqua; nel guado affiorano i ciottoli
  const wet = weight('acqua', ex, ey) + weight('arcata', ex, ey) + weight('guado', ex, ey) * .41
  out[3] = step(.1, .3, wet)
  out[4] = step(.15, .65, weight('roccia', ex, ey))
  out[5] = step(.26, .44, wet) * .5
  out[6] = step(.42, .5, wet)
  // rilievo: i pendii rivolti a sinistra prendono il sole, gli altri restano in ombra
  const slope = noise(x * .16 + 3, y * .16) - noise((x + 1.1) * .16 + 3, (y - .5) * .16) +
    (noise(x * .45, y * .45 + 7) - noise((x + .5) * .45, (y - .2) * .45 + 7)) * .4
  let hill = 0
  // i monti: stessa luce, dal rilievo vero della roccia
  if (out[4] > .02) {
    const H = massif(terrain).high, up = (x: number, y: number) => {
      x = Math.max(0, Math.min(MAP - 1.001, x)); y = Math.max(0, Math.min(MAP - 1.001, y))
      const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * MAP + i
      return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + MAP] * (1 - u) + H[o + MAP + 1] * u) * v
    }
    const gx = (up(x + .7, y) - up(x - .7, y)) / 110, gy = (up(x, y + .7) - up(x, y - .7)) / 110
    hill = Math.max(-.34, Math.min(.34, ((gx - gy) * .62 + (gx + gy) * .2) * out[4]))
  }
  if (relief) {
    // le colline che contano in battaglia: versante al sole, versante in ombra, erba rada in cima
    const i = idx(Math.max(0, Math.min(MAP - 1, Math.round(x))), Math.max(0, Math.min(MAP - 1, Math.round(y)))), h = height(ex, ey)
    if (h > 0) {
      // il sole viene da sinistra e un po' da dietro
      const gx = height(x + .5, y) - height(x - .5, y), gy = height(x, y + .5) - height(x, y - .5), steep = Math.hypot(gx, gy)
      hill += (gx - gy) * 1.7 + (gx + gy) * .5
      // affioramenti dove il pendio è più ripido
      out[4] = Math.max(out[4], step(.15, .24, steep) * step(.5, .72, noise(x * .9 + 5, y * .9) + fine * .5) * .85)
      out[0] = Math.max(out[0], step(.35, .9, h) * .55 * (.5 + n2 * .8))
    }
    if (relief[i] === MUD && !desert) out[3] = Math.max(out[3], .42 * step(.35, .7, n2 + fine * .4))
  }
  out[7] = Math.max(0, Math.min(1, .5 - slope * .85 + hill + (noise(x * .3, y * .3) - .5) * .28))
}

const plateOf = (layer: (typeof LAYERS)[number]): Soil | null => layer === 'ombra' ? null : layer === 'riva' ? 'roccia' : layer

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  return cv
}

/** Tutta la mappa in piccolo, coi soli colori medi. */
function paintLow(terrain: Terrain[], q: number, desert: boolean, relief: Uint8Array | null) {
  const W = Math.ceil(MAP * TW / q), H = Math.ceil(MAP * TH / q)
  const cv = canvas(W, H), c = cv.getContext('2d')!, img = c.createImageData(W, H), w = new Float32Array(8)
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const wx = GROUND_LEFT + (px + .5) * q, wy = GROUND_TOP + (py + .5) * q
      const x = wx / TW + wy / TH, y = wy / TH - wx / TW
      if (x < -.5 || y < -.5 || x > MAP - .5 || y > MAP - .5) continue
      weigh(terrain, x, y, desert, w, relief)
      let [r, g, b] = MEAN[desert ? 'sabbia' : 'erba']
      LAYERS.forEach((layer, i) => {
        const plate = plateOf(layer), [R, G, B] = plate ? MEAN[plate] : [0, 0, 0]
        r += (R - r) * w[i]; g += (G - g) * w[i]; b += (B - b) * w[i]
      })
      const light = .72 + w[7] * .56, o = (py * W + px) * 4
      img.data[o] = r * light; img.data[o + 1] = g * light; img.data[o + 2] = b * light; img.data[o + 3] = 255
    }
  c.putImageData(img, 0, 0)
  return cv
}

const CW = 512, CH = 256
/** Un campione di maschera ogni `Q` pixel del mondo. */
const Q = 2, MW = CW / Q, MH = CH / Q
let masks: { cv: HTMLCanvasElement; c: C; img: ImageData }[] | null = null
const sheets = new Map<number, HTMLCanvasElement>()

/** La mappa è troppo grande per un canvas solo: si dipinge a riquadri, quando servono. */
function paintChunk(terrain: Terrain[], cx: number, cy: number, desert: boolean, detail: number, relief: Uint8Array | null) {
  const left = GROUND_LEFT + cx * CW, top = GROUND_TOP + cy * CH
  masks ??= Array.from({ length: LAYERS.length + 1 }, () => {
    const cv = canvas(MW, MH), c = cv.getContext('2d', { willReadFrequently: true })!
    return { cv, c, img: c.createImageData(MW, MH) }
  })
  const w = new Float32Array(8), used = new Uint8Array(LAYERS.length)
  for (let py = 0; py < MH; py++)
    for (let px = 0; px < MW; px++) {
      const wx = left + (px + .5) * Q, wy = top + (py + .5) * Q, o = (py * MW + px) * 4
      weigh(terrain, wx / TW + wy / TH, wy / TH - wx / TW, desert, w, relief)
      for (let i = 0; i < LAYERS.length; i++) {
        masks[i].img.data[o + 3] = w[i] * 255
        if (w[i] > .01) used[i] = 1
      }
      const m = masks[LAYERS.length].img.data
      m[o] = 28 + w[7] * 200; m[o + 1] = 30 + w[7] * 192; m[o + 2] = 44 + w[7] * 160; m[o + 3] = 255
    }
  masks.forEach(m => m.c.putImageData(m.img, 0, 0))

  const W = CW * detail, H = CH * detail
  const out = canvas(W, H), d = out.getContext('2d')!
  let sheet = sheets.get(detail)
  if (!sheet) sheets.set(detail, sheet = canvas(W, H))
  const l = sheet.getContext('2d')!
  const cover = (c: C, soil: Soil) => {
    c.setTransform(detail, 0, 0, detail, -left * detail, -top * detail)
    const plate = plates[soil]
    if (plate.naturalWidth) {
      const p = c.createPattern(plate, 'repeat')!
      p.setTransform(new DOMMatrix().scale(half ? 1 : .5))
      c.fillStyle = p
    } else c.fillStyle = `rgb(${MEAN[soil].join()})`
    c.fillRect(left, top, CW, CH)
    c.setTransform(1, 0, 0, 1, 0, 0)
  }
  d.imageSmoothingQuality = 'high'
  cover(d, desert ? 'sabbia' : 'erba')
  LAYERS.forEach((layer, i) => {
    if (!used[i]) return
    const soil = plateOf(layer), mask = masks![i].cv
    if (!soil) return d.drawImage(mask, 0, 0, W, H)      // maschera nera: scurisce
    l.globalCompositeOperation = 'copy'
    cover(l, soil)
    l.globalCompositeOperation = 'destination-in'
    l.drawImage(mask, 0, 0, W, H)
    d.drawImage(sheet!, 0, 0)
  })
  // luce e ombra larghe del rilievo: nascondono anche la ripetizione delle lastre
  d.globalCompositeOperation = 'soft-light'
  d.drawImage(masks[LAYERS.length].cv, 0, 0, W, H)
  // fuori dalla mappa resta vuoto
  d.globalCompositeOperation = 'destination-in'
  d.setTransform(detail, 0, 0, detail, -left * detail, -top * detail)
  const R = MAP * TW / 2, B = MAP * TH - TH / 2
  d.beginPath(); d.moveTo(0, GROUND_TOP); d.lineTo(R, (B + GROUND_TOP) / 2); d.lineTo(0, B); d.lineTo(-R, (B + GROUND_TOP) / 2); d.closePath(); d.fill()
  return out
}

/** Riquadri già dipinti, da vicino e da lontano, e sotto tutta la mappa a bassa risoluzione. */
interface Layers { low: HTMLCanvasElement; near: Map<number, HTMLCanvasElement>; far: Map<number, HTMLCanvasElement> }
const cache = new WeakMap<Terrain[], Layers>()

type Net = Float32Array | null
type Meshed = C & { mesh?: (img: HTMLCanvasElement, net: Float32Array, cols: number, rows: number, u0: number, v0: number, u1: number, v1: number) => void }
const COLS = 16, ROWS = 16
let nets = new Map<number, Net>(), netsOf = -1
/** La griglia di un riquadro sollevata sulle colline; null dove è tutto piano. */
function netOf(key: number, form: number): Net {
  if (netsOf !== form) { nets = new Map(); netsOf = form }
  let net = nets.get(key)
  if (net !== undefined) return net
  net = null
  if (hasLand()) {
    const i = key % NX, j = (key / NX) | 0, left = GROUND_LEFT + i * CW, top = GROUND_TOP + j * CH
    const out = new Float32Array((COLS + 1) * (ROWS + 1) * 2)
    let any = false
    for (let r = 0, o = 0; r <= ROWS; r++) for (let q = 0; q <= COLS; q++, o += 2) {
      const wx = left + q * CW / COLS, wy = top + r * CH / ROWS, z = rise(wx / TW + wy / TH, wy / TH - wx / TW)
      if (z > .01) any = true
      out[o] = wx; out[o + 1] = wy - z
    }
    if (any) net = out
  }
  nets.set(key, net)
  return net
}

/** Disegna il terreno che cade nel rettangolo (coordinate del mondo). */
export function drawGround(c: C, terrain: Terrain[], x: number, y: number, w: number, h: number, desert = false, zoom = 1, relief: Uint8Array | null = null, form = 0) {
  if (!groundReady()) return
  let layers = cache.get(terrain)
  if (!layers) cache.set(terrain, layers = { low: paintLow(terrain, LOW, desert, relief), near: new Map(), far: new Map() })
  const close = zoom >= .8, detail = half ? 1 : close ? 2 : 1
  const chunks = close ? layers.near : layers.far, low = layers.low

  const i0 = Math.max(0, Math.floor((x - GROUND_LEFT) / CW)), i1 = Math.min(NX - 1, Math.floor((x + w - GROUND_LEFT) / CW))
  // chi sta più in basso può sporgere in alto nella vista
  const j0 = Math.max(0, Math.floor((y - GROUND_TOP) / CH)), j1 = Math.min(NY - 1, Math.floor((y + h + summit() - GROUND_TOP) / CH))
  const room = Math.max(close ? 48 : 90, (i1 - i0 + 3) * (j1 - j0 + 3))
  // al massimo un riquadro nuovo per fotogramma, così lo scorrimento resta fluido
  let budget = 1
  const paint = (i: number, j: number) => {
    budget--
    chunks.set(j * NX + i, paintChunk(terrain, i, j, desert, detail, relief))
    if (chunks.size > room) chunks.delete(chunks.keys().next().value!)
  }
  let holes = false
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const key = j * NX + i
      if (!chunks.has(key)) { if (budget > 0) paint(i, j); else holes = true }
    }
  // lo sfondo sfocato serve solo finché manca qualche riquadro
  if (holes) c.drawImage(low, GROUND_LEFT, GROUND_TOP, low.width * LOW, low.height * LOW)
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const key = j * NX + i
      const chunk = chunks.get(key), net = netOf(key, form)
      if (!chunk) {
        if (net) (c as Meshed).mesh?.(low, net, COLS, ROWS, i * CW / LOW / low.width, j * CH / LOW / low.height, (i + 1) * CW / LOW / low.width, (j + 1) * CH / LOW / low.height)
        continue
      }
      // si riinserisce in coda: i primi della mappa sono quelli usati da più tempo
      chunks.delete(key); chunks.set(key, chunk)
      if (net) { (c as Meshed).mesh?.(chunk, net, COLS, ROWS, 0, 0, 1, 1); continue }
      // mezzo pixel in più: niente righe tra un riquadro e l'altro
      c.drawImage(chunk, GROUND_LEFT + i * CW, GROUND_TOP + j * CH, CW + .5, CH + .5)
    }
  // a vista completa si prepara la cornice intorno
  for (let j = Math.max(0, j0 - 1); budget > 0 && j <= Math.min(NY - 1, j1 + 1); j++)
    for (let i = Math.max(0, i0 - 1); budget > 0 && i <= Math.min(NX - 1, i1 + 1); i++)
      if (!chunks.has(j * NX + i)) paint(i, j)
}
