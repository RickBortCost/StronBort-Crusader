/** Primitive isometriche. Le coordinate (x, y) sono in caselle, z in pixel verso l'alto. */
export const TW = 64, TH = 32
export type C = CanvasRenderingContext2D
export type P = [number, number]

export const toWorld = (x: number, y: number): P => [(x - y) * TW / 2, (x + y) * TH / 2]
export const at = (x: number, y: number, z = 0): P => [(x - y) * TW / 2, (x + y) * TH / 2 - z]

/** Numero pseudo-casuale stabile in [0, 1) per casella. */
export const hash = (x: number, y: number, k = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453
  return n - Math.floor(n)
}

export function poly(c: C, pts: P[], fill: string) {
  c.beginPath()
  pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
  c.closePath()
  c.fillStyle = fill
  c.fill()
}

export function line(c: C, a: P, b: P, color: string, width = 1) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke()
}

export function ellipse(c: C, x: number, y: number, rx: number, ry: number, fill: string) {
  c.fillStyle = fill
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill()
}

export interface Tone { top: string; left: string; right: string }

/** Parallelepipedo dal rettangolo (x0,y0)-(x1,y1), da z a z+h. */
export function box(c: C, x0: number, y0: number, x1: number, y1: number, z: number, h: number, t: Tone) {
  poly(c, [at(x0, y1, z), at(x1, y1, z), at(x1, y1, z + h), at(x0, y1, z + h)], t.left)
  poly(c, [at(x1, y1, z), at(x1, y0, z), at(x1, y0, z + h), at(x1, y1, z + h)], t.right)
  poly(c, [at(x0, y0, z + h), at(x1, y0, z + h), at(x1, y1, z + h), at(x0, y1, z + h)], t.top)
}

/** Tetto a padiglione appoggiato a quota z. */
export function roof(c: C, x0: number, y0: number, x1: number, y1: number, z: number, h: number, light: string, dark: string) {
  const apex = at((x0 + x1) / 2, (y0 + y1) / 2, z + h)
  poly(c, [at(x0, y0, z), at(x1, y0, z), apex], dark)
  poly(c, [at(x0, y0, z), at(x0, y1, z), apex], light)
  poly(c, [at(x0, y1, z), at(x1, y1, z), apex], light)
  poly(c, [at(x1, y1, z), at(x1, y0, z), apex], dark)
  for (const f of [.33, .66]) {
    const mix = (x: number, y: number): P => {
      const [ax, ay] = at(x, y, z)
      return [ax + (apex[0] - ax) * f, ay + (apex[1] - ay) * f]
    }
    line(c, mix(x0, y1), mix(x1, y1), '#0003')
    line(c, mix(x1, y1), mix(x1, y0), '#0003')
  }
}

/** Rettangolo su una faccia verticale: 'l' = faccia y costante, 'r' = faccia x costante. */
export function panel(c: C, face: 'l' | 'r', fixed: number, from: number, to: number, z: number, h: number, fill: string) {
  const p = (u: number, w: number) => face === 'l' ? at(u, fixed, w) : at(fixed, u, w)
  poly(c, [p(from, z), p(to, z), p(to, z + h), p(from, z + h)], fill)
}

/** Merli lungo il bordo superiore. */
export function merlons(c: C, x0: number, y0: number, x1: number, y1: number, z: number, t: Tone, n = 3) {
  const s = Math.min(x1 - x0, y1 - y0) / (n * 2 - 1)
  const spots: P[] = []
  for (let i = 0; i < n; i++) {
    const fx = x0 + (x1 - x0 - s) * i / (n - 1), fy = y0 + (y1 - y0 - s) * i / (n - 1)
    spots.push([fx, y0], [fx, y1 - s], [x0, fy], [x1 - s, fy])
  }
  spots.sort((a, b) => a[0] + a[1] - b[0] - b[1])
  for (const [x, y] of spots) box(c, x, y, x + s, y + s, z, 6, t)
}
