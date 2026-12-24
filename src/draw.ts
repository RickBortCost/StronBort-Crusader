/** Geometria isometrica e primitive 2D. */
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
