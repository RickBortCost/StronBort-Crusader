/** Geometria isometrica e primitive 2D. */
import { MAP, onMap } from './data'

export const TW = 64, TH = 32
/** La cima più alta, in pixel del mondo. */
export const PEAK = 72
export type C = CanvasRenderingContext2D
export type P = [number, number]

/** Quote del terreno in pixel del mondo, al centro di ogni casella: le mette land.ts, solo per gli occhi. */
let land: Float32Array | null = null, crown = PEAK
export const setLand = (field: Float32Array | null, top = PEAK) => { land = field; crown = top }
/** La quota più alta di questa mappa. */
export const summit = () => land ? crown : 0
// quote di un'altra misura non valgono più: chi legge prima del prossimo fotogramma trova il piano, non un numero impossibile
onMap(() => { land = null })
export const hasLand = () => land !== null
/** Quota in un punto della mappa, sfumata tra una casella e l'altra. */
export function rise(x: number, y: number) {
  if (!land) return 0
  x = x < 0 ? 0 : x > MAP - 1.001 ? MAP - 1.001 : x; y = y < 0 ? 0 : y > MAP - 1.001 ? MAP - 1.001 : y
  const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * MAP + i
  return (land[o] * (1 - u) + land[o + 1] * u) * (1 - v) + (land[o + MAP] * (1 - u) + land[o + MAP + 1] * u) * v
}

/** Da casella a punto del mondo, come se fosse tutto piano. */
export const flat = (x: number, y: number): P => [(x - y) * TW / 2, (x + y) * TH / 2]
export const toWorld = (x: number, y: number): P => [(x - y) * TW / 2, (x + y) * TH / 2 - rise(x, y)]
export const at = (x: number, y: number, z = 0): P => [(x - y) * TW / 2, (x + y) * TH / 2 - rise(x, y) - z]
/** Da punto del mondo a coordinate di mappa: si cerca lungo la verticale il pendio che sta sotto quel pixel. */
export function toLand(wx: number, wy: number): P {
  let lo = 0, hi = land ? crown : 0
  // coi monti lungo la verticale ci sono più pendii: conta il primo che si vede, cioè il più vicino a chi guarda
  if (land && crown > PEAK) for (let s = crown; s >= 0; s -= 4) { const v = wy + s; if (rise(wx / TW + v / TH, v / TH - wx / TW) >= s) { lo = s; hi = s + 4; break } if (s < 4) { lo = 0; hi = 4 } }
  if (land) for (let i = 0; i < 12; i++) {
    const s = (lo + hi) / 2, v = wy + s
    if (rise(wx / TW + v / TH, v / TH - wx / TW) > s) lo = s; else hi = s
  }
  const v = wy + (land && hi > .02 ? hi : 0)
  return [wx / TW + v / TH, v / TH - wx / TW]
}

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
