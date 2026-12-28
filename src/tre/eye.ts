/** L'occhio della vista 3D: gira attorno al punto guardato e s'inclina, ma non scende mai sotto il terreno. */
import { hasLand, PEAK, rise, summit, TH, TW } from '../draw'

/** Pixel del mondo 2D per ogni unità di altezza: le quote del gioco sono scritte così. */
export const LIFT = 39.2
/** Pixel di una casella, a ingrandimento uno. */
const TILE = TW / Math.SQRT2
const FOV = .5
export const LOW = .13, HIGH = Math.PI / 2 - .02

export const eye = { on: false, yaw: Math.PI / 4, pitch: .68, /** Dove sta andando. */ toYaw: Math.PI / 4, toPitch: .68 }
export type M4 = Float32Array
export const vp: M4 = new Float32Array(16)
export const at = { x: 0, y: 0, z: 0, /** Punto guardato. */ fx: 0, fy: 0, fz: 0, w: 1, h: 1, dist: 1, px: 1, /** Obiettivo: ampiezza, profondità, e di quanto scende il punto guardato per far posto al cielo. */ wide: Math.tan(FOV / 2), a: 0, b: 0, shift: 0 }
let right = [1, 0, 0], up = [0, 1, 0], ahead = [0, 0, -1]

export const reset = () => { eye.toYaw = Math.PI / 4; eye.toPitch = .68 }
const EIGHTH = Math.PI / 4
/** Uno scatto di un ottavo di giro: i quattro lati e i quattro angoli. */
export function turn(by: number) { eye.toYaw = (Math.round(eye.toYaw / EIGHTH) + by) * EIGHTH }
/** Alza o abbassa lo sguardo di uno scatto. */
const STEPS = [.15, .35, .68, 1.05, HIGH]
export function tilt(by: number) {
  const now = STEPS.reduce((n, v, i) => Math.abs(v - eye.toPitch) < Math.abs(STEPS[n] - eye.toPitch) ? i : n, 0)
  eye.toPitch = STEPS[Math.max(0, Math.min(STEPS.length - 1, now + by))]
}
export function swing(yaw: number, pitch: number) {
  eye.yaw = eye.toYaw += yaw
  eye.pitch = eye.toPitch = Math.max(LOW, Math.min(HIGH, eye.toPitch + pitch))
}

export function multiply(a: M4, b: M4, out: M4 = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let v = 0
    for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]
    out[c * 4 + r] = v
  }
  return out
}
/** Matrice di chi guarda da `p` con gli assi dati. */
export function lookFrom(p: number[], r: number[], u: number[], f: number[]): M4 {
  const d = (a: number[]) => -(a[0] * p[0] + a[1] * p[1] + a[2] * p[2])
  return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, d(r), d(u), -d(f), 1])
}

/** Di quanto va alzato lo sguardo perché nessun monte copra il punto guardato. */
let over = 0, /** L'inclinazione voluta da chi gioca, e l'ultima mostrata. */ base = eye.pitch, seen = eye.pitch
function clearOf(cam: { x: number; y: number; zoom: number }, h: number) {
  const x = cam.x / TW + cam.y / TH, z = cam.y / TH - cam.x / TW, y = rise(x, z) / LIFT, dist = h / 2 / Math.tan(FOV / 2) / (TILE * cam.zoom), s = Math.sin(eye.yaw), c = Math.cos(eye.yaw)
  let most = base
  // si cammina verso l'occhio e si guarda l'angolo sotto cui si vede ogni pendio
  for (let d = 1; d <= dist + 2; d += .75) { const up = rise(x + s * d, z + c * d) / LIFT - y; if (up > .4) most = Math.max(most, Math.atan2(up + .5, d)) }
  return Math.min(HIGH, most) - base
}
/** Mette l'occhio al suo posto. `cam` è quella di sempre: punto guardato e ingrandimento. */
export function aim(cam: { x: number; y: number; zoom: number }, w: number, h: number, dt = 0) {
  const k = 1 - Math.exp(-dt * 11)
  eye.yaw += (eye.toYaw - eye.yaw) * k; 
  if (eye.pitch !== seen) base = eye.pitch - over      // l'ha cambiata qualcun altro
  base += (eye.toPitch - base) * k
  // coi monti lo sguardo sale quanto basta a scavalcarli, e torna da solo dov'era
  const alps = hasLand() && summit() > PEAK
  if (!alps) over = 0
  else if (dt) { over += (clearOf(cam, h) - over) * (1 - Math.exp(-dt * 7)); if (over < .002) over = 0 }
  eye.pitch = seen = Math.min(HIGH, base + over)
  const { yaw, pitch } = eye, cp = Math.cos(pitch), sp = Math.sin(pitch), s = Math.sin(yaw), c = Math.cos(yaw)
  at.fx = cam.x / TW + cam.y / TH; at.fz = cam.y / TH - cam.x / TW
  at.fy = rise(at.fx, at.fz) / LIFT
  at.w = w; at.h = h; at.px = TILE * cam.zoom
  at.dist = h / 2 / Math.tan(FOV / 2) / at.px
  ahead = [-s * cp, -sp, -c * cp]; right = [c, 0, -s]; up = [-s * sp, cp, -c * sp]
  const low = Math.max(0, Math.min(1, (.36 - pitch) / .19)); at.shift = low * low * (3 - 2 * low) * .4
  at.x = at.fx - ahead[0] * at.dist; at.y = at.fy - ahead[1] * at.dist; at.z = at.fz - ahead[2] * at.dist
  // dietro a un colle l'occhio si alza quanto basta
  if (alps) at.y = Math.max(at.y, rise(at.x, at.z) / LIFT + .6)
  else if (hasLand() && pitch < .6 && at.y < rise(at.x, at.z) / LIFT + 1) { eye.pitch += .02; if (eye.toPitch < eye.pitch) eye.toPitch = eye.pitch; return aim(cam, w, h) }
  const n = Math.max(.5, at.dist * .15), f = at.dist * 4 + 60, t = 1 / Math.tan(FOV / 2)
  at.a = (f + n) / (n - f); at.b = 2 * f * n / (n - f)
  const proj = new Float32Array([t * h / w, 0, 0, 0, 0, t, 0, 0, 0, 0, at.a, -1, 0, 0, at.b, 0])
  proj[9] = at.shift
  multiply(proj, lookFrom([at.x, at.y, at.z], right, up, ahead), vp)
}

/** Il terreno copre del tutto un riquadro? Si guarda dal nostro occhio a nove punti, poco sopra agli alberi più alti che ci stanno: basta che se ne veda uno. */
export function masked(x: number, z: number, side: number, top: number) {
  const y = top + 2.4
  if (at.y < y + .5) return false
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const px = x + side * i / 2, pz = z + side * j / 2, dx = px - at.x, dy = y - at.y, dz = pz - at.z, far = Math.hypot(dx, dz)
    // vicino all'occhio, o già sopra a ogni cima: si vede
    if (far < side * 1.5) return false
    let blocked = false
    const n = Math.min(90, Math.ceil(far / 1.4)), peak = summit() / LIFT
    for (let k = n - 1; k > 0; k--) { const f = k / n, h = at.y + dy * f; if (h > peak) break; if (rise(at.x + dx * f, at.z + dz * f) / LIFT > h + .15) { blocked = true; break } }
    if (!blocked) return false
  }
  return true
}
/** Dove cade sullo schermo un punto della mappa sollevato di `lift` pixel dal terreno; e quanti pixel vale lì una casella. */
export function project(x: number, y: number, lift = 0): [number, number, number] {
  const Y = (rise(x, y) + lift) / LIFT
  const cx = vp[0] * x + vp[4] * Y + vp[8] * y + vp[12], cy = vp[1] * x + vp[5] * Y + vp[9] * y + vp[13], cw = vp[3] * x + vp[7] * Y + vp[11] * y + vp[15]
  if (cw <= .01) return [-1e5, -1e5, 1]
  return [(cx / cw + 1) / 2 * at.w, (1 - cy / cw) / 2 * at.h, at.px * at.dist / cw]
}
/** Gli assi dell'inquadratura, larghi quanto lo schermo: servono al cielo. */
export const axes = () => { const k = at.wide * at.w / at.h; return { ahead: ahead.map((v, i) => v + up[i] * at.shift * at.wide), right: right.map(v => v * k), up: up.map(v => v * at.wide) } }
function ray(sx: number, sy: number) {
  const t = Math.tan(FOV / 2), a = (sx / at.w * 2 - 1) * t * at.w / at.h, b = (1 - sy / at.h * 2 + at.shift) * t
  return [0, 1, 2].map(i => ahead[i] + right[i] * a + up[i] * b)
}
/** La casella (con la frazione) sotto un punto dello schermo. */
export function ground(sx: number, sy: number): [number, number] {
  const d = ray(sx, sy)
  // verso l'orizzonte ci si ferma lontano, senza cadere fuori dal mondo
  if (d[1] > -.02) d[1] = -.02
  const top = (at.y - summit() / LIFT) / -d[1], end = at.y / -d[1]
  let lo = Math.max(0, top), hi = end
  if (hasLand()) {
    const under = (s: number) => at.y + d[1] * s < rise(at.x + d[0] * s, at.z + d[2] * s) / LIFT
    const n = summit() > PEAK ? 64 : 24
    for (let i = 1; i <= n; i++) { const s = lo + (end - lo) * i / n; if (under(s)) { hi = s; lo += (end - lo) * (i - 1) / n; break } }
    for (let i = 0; i < 10; i++) { const s = (lo + hi) / 2; if (under(s)) hi = s; else lo = s }
  }
  return [at.x + d[0] * hi, at.z + d[2] * hi]
}
/** Il raggio che scende da un punto dello schermo: caselle attraversate e altezza in pixel sul terreno, dalla più vicina. */
export function* descent(sx: number, sy: number, top = 130): Generator<[number, number, number]> {
  const d = ray(sx, sy)
  if (d[1] > -.02) return
  const from = Math.max(0, (at.y - (summit() + top) / LIFT) / -d[1]), end = at.y / -d[1]
  for (let s = from; s <= end; s += .12) {
    const x = at.x + d[0] * s, z = at.z + d[2] * s, h = (at.y + d[1] * s) * LIFT - rise(x, z)
    if (h < 0) return
    yield [x, z, h]
  }
}
/** Trascinare lo sfondo: di quanto si sposta il punto guardato, in coordinate della vista 2D. */
export function drag(cam: { x: number; y: number; zoom: number }, dx: number, dy: number) {
  const k = 1 / at.px, along = dy * k / Math.max(.45, Math.sin(eye.pitch)), s = Math.sin(eye.yaw), c = Math.cos(eye.yaw)
  const x = dx * k * c + along * s, z = -dx * k * s + along * c
  cam.x += (x - z) * TW / 2; cam.y += (x + z) * TH / 2
}
