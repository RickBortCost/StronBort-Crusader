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
const FRAMES = 32, FW = { lingua: 32, fronte: 80 }, FH = 64, SW = 64, PUFFS = 8
type Flame = keyof typeof FW
const flames: Partial<Record<Flame, HTMLCanvasElement>> = {}
let clouds: Record<'chiaro' | 'nero', HTMLCanvasElement> | null = null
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
const HEAT: [number, number, number, number][] = [[.06, .26, .03, .008], [.28, .8, .21, .03], [.5, .98, .5, .13], [.82, 1, .83, .5]]
/** Il fuoco: ogni punto del fronte ha la sua altezza, i filamenti salgono, si piegano e si staccano. `wide` quante lingue ci stanno, `tall` lo slancio. */
const flame = (kind: Flame) => flames[kind] ??= paint(FW[kind], FH, FRAMES, (u, v, k) => {
  const wide = kind === 'fronte' ? 3 : 1.2, tall = kind === 'fronte' ? 1.6 : 3.6, t = k / FRAMES, py = v * tall * .5 * wide, many = Math.min(1, wide - 1)
  const px = u * wide + 20 + ((curl(u * wide * 1.1 + 60, py * 1.1 - t * 3, 3) - .5) * 1.5 + (curl(u * wide * 2.7 + 90, py * 2.7 - t * 6, 6) - .5) * .6) * (.12 + v)
  const one = .62 + .38 * curl(7, t * 4, 4), all = .12 + 1.05 * curl(px * 1.15, t * 2, 2) * (.5 + .7 * curl(px * 3.1, t * 4, 4))
  const top = (one + (all - one) * many) * (1 - Math.abs(u) ** 3)
  const f = curl(px * 3.4, py * 1.3 - t * 5, 5) * .46 + curl(px * 7.5, py * 3 - t * 9, 9) * .32 + curl(px * 17, py * 6 - t * 14, 14) * .22
  const q = v / Math.max(top, .04), h = ((1 - q) * .72 + (f - .46) * (1.5 + .5 * Math.min(q, 1.5))) * step(0, .2, v + .1 - .22 * curl(px * 3.7, t, 1)) * (1 - step(.8, 1, v)) * (1 - step(.7, 1, Math.abs(u)))
  const hot = h * (1.12 - .45 * v) + .1 * (1 - v), i = hot < .28 ? 0 : hot < .5 ? 1 : 2, a = HEAT[i], b = HEAT[i + 1], m = step(a[0], b[0], hot), c = (j: number) => a[j] + (b[j] - a[j]) * m
  return [c(1), c(2), c(3), step(.02, .55, h) * (1 - .45 * v * v)]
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

/** Un lembo di fuoco, col piede in `x`, `y`. */
function lick(c: C, kind: Flame, x: number, y: number, w: number, h: number, t: number, seed: number, alpha = 1) {
  const img = flame(kind), k = Math.floor(mod(t * 16 + seed * FRAMES * 5.3, FRAMES))
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = .92 * alpha; c.drawImage(img, k * FW[kind], 0, FW[kind], FH, x - w / 2, y - h, w, h)
  c.globalCompositeOperation = 'lighter'; c.globalAlpha = .28 * alpha; c.drawImage(img, k * FW[kind], 0, FW[kind], FH, x - w / 2, y - h, w, h)
}
function sparks(c: C, x: number, y: number, t: number, seed: number, wide: number, high: number, n: number) {
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < n; i++) {
    const at = t * (.35 + .5 * hash(i, 5)) + hash(i, seed * 31), f = at % 1, h = (a: number) => hash(i + Math.floor(at) * 7, seed * 13 + a)
    c.globalAlpha = (1 - f) * (.5 + .5 * Math.sin(t * 17 + i * 5))
    ellipse(c, x + (h(1) - .5) * wide + f * (6 + 24 * h(2)), y - f * high * (.6 + .8 * h(3)), .4 + .5 * h(4), .4 + .6 * h(5), '#ff9a3c')
  }
}
/** Il fuoco piccolo: bracieri, barche, fossi di pece. */
export function fire(c: C, x: number, y: number, t: number, seed: number) {
  smoke(c, x, y - 18, t, seed, true)
  c.save()
  lick(c, 'lingua', x + 3, y + 3, 12, 24, t, seed + .4); lick(c, 'lingua', x - 1, y + 4, 17, 34, t, seed)
  sparks(c, x, y - 8, t, seed, 18, 40, 4)
  c.restore()
}
/** Un incendio: fronti larghi sul tetto, lingue alle finestre, tetto annerito, colonna di fumo. `size` in caselle. */
export function blaze(c: C, x: number, y: number, size: number, high: number, t: number, id: number) {
  const h = (i: number, k: number) => hash(id * 7 + i, k), w = 32 * size, soot = (clouds ??= { chiaro: cloud([.8, .78, .75]), nero: cloud([.17, .15, .14]) }).nero
  c.save()
  for (let i = 0; i < 4; i++) { const r = w * (.3 + .16 * h(i, 1)); c.globalAlpha = .8; c.drawImage(soot, i * 2 * SW, 0, SW, SW, x + (h(i, 2) - .5) * w * .5 - r, y - high * (.45 + .4 * h(i, 3)) - r * .7, r * 2, r * 1.4) }
  for (let i = 0; i < 9; i++) {
    const f = (t * .15 + i / 9 + h(i, 4) * .05) % 1, r = w * (.2 + f * .5), px = x + (h(i, 5) - .5) * w * .4 + f * f * w * 1.1, py = y - high * .9 - f * w * 2
    c.globalAlpha = .8 * Math.min(1, f * 4) * (1 - f) ** .7
    c.drawImage(soot, i % PUFFS * SW, 0, SW, SW, px - r, py - r, r * 2, r * 2)
  }
  for (let i = 0; i < 5; i++) {
    const big = i < 3, puls = .7 + .3 * Math.max(0, Math.sin(t * (.5 + .5 * h(i, 6)) + h(i, 7) * 6)), fw = big ? w * (.75 + .4 * h(i, 8)) : w * (.2 + .15 * h(i, 8))
    lick(c, big ? 'fronte' : 'lingua', x + (h(i, 9) - .5) * w * (big ? .35 : .8), y - high * (big ? .5 + .3 * h(i, 10) : .15 + .35 * h(i, 10)), fw, (big ? fw * (.75 + .35 * h(i, 11)) : fw * 2) * puls, t * (.9 + .25 * h(i, 12)), h(i, 13))
  }
  sparks(c, x, y - high * .8, t, h(1, 14), w * .8, w * 1.4, 10)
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
