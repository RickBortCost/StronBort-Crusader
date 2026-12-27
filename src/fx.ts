/** Effetti animati disegnati sopra gli sprite. */
import { at, C, ellipse, hash, line, poly } from './draw'
import type { Building } from './game'

export function flag(c: C, x: number, y: number, t: number, color: string) {
  const top: [number, number][] = [], bottom: [number, number][] = []
  for (let i = 0; i <= 6; i++) {
    const dy = Math.sin(t * 6 - i * 1.1) * i * 0.5
    top.push([x + i * 3.5, y + dy])
    bottom.unshift([x + i * 3.5, y + 11 + dy - i * 0.7])
  }
  poly(c, [...top, ...bottom], color)
  for (let i = 1; i < 6; i += 2) line(c, top[i], bottom[6 - i], '#0003', 2)
}

/** Le immagini del fuoco e del fumo, calcolate una volta sola: `FRAMES` quadri che si ripetono senza salto. */
const FRAMES = 32, FW = 48, FH = 88, SW = 64, PUFFS = 8
let flames: HTMLCanvasElement | null = null, clouds: Record<'chiaro' | 'nero', HTMLCanvasElement> | null = null
const mod = (n: number, m: number) => ((n % m) + m) % m, step = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Rumore morbido che in verticale si ripete ogni `loop`. */
function curl(x: number, y: number, loop: number) {
  const i = Math.floor(x), j = Math.floor(y), fx = step(0, 1, x - i), fy = step(0, 1, y - j), at = (a: number, b: number) => hash(a, mod(b, loop), loop)
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
}
function paint(w: number, h: number, n: number, dot: (u: number, v: number, k: number) => [number, number, number, number]) {
  const cv = document.createElement('canvas'), d = (cv.width = w * n, cv.height = h, cv.getContext('2d')!), im = d.createImageData(w * n, h)
  for (let k = 0; k < n; k++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = dot((x + .5) / w * 2 - 1, 1 - (y + .5) / h, k), p = (y * w * n + k * w + x) * 4
    for (let i = 0; i < 4; i++) im.data[p + i] = o[i] * 255
  }
  d.putImageData(im, 0, 0)
  return cv
}
const HEAT: [number, number, number, number][] = [[.1, .5, .07, .015], [.38, .97, .32, .05], [.66, 1, .64, .2], [.98, 1, .92, .68]]
/** Una lingua di fuoco: turbolenza che sale e colori della combustione, dal rosso cupo al giallo pallido. */
const flame = () => flames ??= paint(FW, FH, FRAMES, (u0, v, k) => {
  const t = k / FRAMES
  const u = u0 - (curl(3, v * 1.3 - t * 3, 3) - .5) * v * 1.1 - (curl(9, v * 3.4 - t * 6, 6) - .5) * v * .5
  const n = curl(u * 2.3 + 20, v * 2.1 - t * 5, 5) * .5 + curl(u * 5.5 + 50, v * 4.6 - t * 9, 9) * .32 + curl(u * 12 + 80, v * 9 - t * 14, 14) * .18
  const h = (1.2 - Math.abs(u) / (.62 - .42 * v) * .72 - v * .62 + (n - .5) * 2.1 * (.3 + v)) * step(0, .24, v - .2 * u0 * u0) * (1 - step(.72, 1, v)) * (1 - step(.8, 1, Math.abs(u0)))
  const i = h < .38 ? 0 : h < .66 ? 1 : 2, a = HEAT[i], b = HEAT[i + 1], f = step(a[0], b[0], h), c = (j: number) => a[j] + (b[j] - a[j]) * f
  return [c(1), c(2), c(3), step(.1, .72, h) * .92]
})
const cloud = (tone: [number, number, number]) => paint(SW, SW, PUFFS, (u, v0, k) => {
  const v = v0 * 2 - 1, r = Math.hypot(u, v), n = curl(u * 1.7 + k * 7, v * 1.7 + 40, 999) * .6 + curl(u * 4.1 + k * 9, v * 4.1 + 80, 999) * .28 + curl(u * 9 + k * 5, v * 9 + 120, 999) * .12, light = .72 + .5 * n + .16 * v
  return [tone[0] * light, tone[1] * light, tone[2] * light, step(.1, .75, (1 - r) * 1.25 + (n - .5) * 1.5) * (1 - step(.7, 1, r))]
})

/** Fumo: chiaro dai camini, nero di fuliggine sopra gli incendi. */
export function smoke(c: C, x: number, y: number, t: number, seed: number, soot = false) {
  const img = (clouds ??= { chiaro: cloud([.8, .78, .75]), nero: cloud([.17, .15, .14]) })[soot ? 'nero' : 'chiaro']
  c.save()
  for (let i = 0; i < 6; i++) {
    const f = (t * (soot ? .26 : .3) + i / 6 + seed) % 1
    const px = x + f * 18 + Math.sin((f + seed) * 9) * 3, py = y - f * (soot ? 62 : 40), r = 5 + f * (soot ? 20 : 12)
    c.globalAlpha = (soot ? .6 : .55) * Math.min(1, f * 7) * (1 - f)
    c.drawImage(img, (Math.floor(seed * 50) + i) % PUFFS * SW, 0, SW, SW, px - r, py - r, r * 2, r * 2)
  }
  c.restore()
}

/** Il fuoco: tre lingue vive, le faville e la fuliggine. */
export function fire(c: C, x: number, y: number, t: number, seed: number) {
  smoke(c, x, y - 18, t, seed, true)
  const img = flame()
  c.save()
  for (const [i, [dx, w]] of ([[-5, 11], [5, 10], [0, 15]] as const).entries()) {
    const k = Math.floor(mod(t * 17 + (seed + i * .31) * FRAMES, FRAMES)), h = w * 1.85, put = () => c.drawImage(img, k * FW + 1, 0, FW - 2, FH, x + dx - w / 2 * 1.2, y + 4 - h, w * 1.2, h)
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = .85; put()
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = .3; put()
  }
  for (let i = 0; i < 5; i++) {
    const f = (t * (.5 + .3 * hash(i, 5)) + hash(i, seed * 31)) % 1, px = x + (hash(i, seed * 13) - .5) * 18 + Math.sin(t * 3 + i * 2.4) * 4 * f + f * 9, py = y - 8 - f * 46
    c.globalAlpha = 1 - f
    ellipse(c, px, py, .8, .8, '#ff9a3c')
  }
  c.restore()
}

/** Crepe e incendi sugli edifici danneggiati. */
export function damage(c: C, b: Building, size: number, height: number, maxHp: number, t: number, cracks = true) {
  const f = b.hp / maxHp, x = b.x - .5, y = b.y - .5
  if (f > .66) return
  for (let i = 0; cracks && i < 3 * size; i++) {
    const [px, py] = at(x + .2 + hash(b.x, i, 1) * (size - .4), y + .2 + hash(b.y, i, 2) * (size - .4), 4 + hash(i, b.x, 3) * height * .4)
    line(c, [px, py], [px + 3, py + 6], '#140e08cc', 1.5)
    line(c, [px + 3, py + 6], [px + 1, py + 11], '#140e08aa', 1)
  }
  if (f < .4) fire(c, ...at(x + size * .55, y + size * .55, height * .6), t, hash(b.x, b.y))
}
