/** Giorno e notte, pioggia, neve e tempeste di sabbia sopra la scena. Quando arrivano lo dice climate.ts. */
import { BUILDINGS, BKind } from './data'
import type { Building, Game } from './game'
import { fullHp } from './state'
import { C, ellipse, hash, line, toWorld } from './draw'
import { unknown } from './fog'

export { darkness, storm } from './climate'

/** Quanto lontano arriva la luce di ogni edificio, in pixel del mondo. */
const LIT: Partial<Record<BKind, number>> = { rocca: 190, casa: 78, caserma: 96, taverna: 120, cappella: 84, forno: 110, fabbro: 120, mercato: 78, braciere: 170, tenda: 90, officina: 70, torre: 110, granaio: 50, locanda: 120, casello: 110, cacciatore: 90, canile: 60 }
/** Una torcia ogni tanto lungo le mura, e a ogni porta. */
/** Con le torce accese ce n'è una a ogni tratto di muro e in cima alle torri. */
export const torchOn = (b: Building, all = false) => b.kind === 'porta' || (all && (b.kind === 'torre' || (b.kind === 'muro' && (b.x + b.y) % 2 === 0))) || (b.kind === 'muro' && (b.x * 2 + b.y * 3) % 5 === 0)

interface Lamp { x: number; y: number; r: number; force: number }
function lamps(g: Game, t: number, visible: (x: number, y: number) => boolean): Lamp[] {
  const out: Lamp[] = []
  const add = (x: number, y: number, r: number, force: number, seed: number) =>
    out.push({ x, y, r: r * (1 + Math.sin(t * 7 + seed) * .035 + Math.sin(t * 13 + seed * 3) * .02), force })
  for (const b of g.s.buildings) {
    const torch = torchOn(b, !!g.s.players[b.owner]?.lights)
    if (!(LIT[b.kind] || torch || b.fire || b.burn !== undefined || b.hp < fullHp(b) * .4) || !visible(b.x, b.y)) continue
    const n = BUILDINGS[b.kind].size, [x, y] = toWorld(b.x + (n - 1) / 2 + .3, b.y + (n - 1) / 2 + .3)
    if (LIT[b.kind]) add(x, y - 10, LIT[b.kind]!, b.kind === 'braciere' ? 1 : .8, b.id)
    if (torch) add(x, y - 44, 96, .8, b.id)
    // gli incendi rischiarano tutto intorno
    if (b.fire || b.burn !== undefined || (b.hp < fullHp(b) * .4 && !['fossato', 'ponte', 'pece'].includes(b.kind))) add(x, y - 20, 130 + 70 * n, 1, b.id + .5)
  }
  for (const d of g.s.dens ?? []) if (visible(d.x, d.y) && !unknown(d.x, d.y)) { const [x, y] = toWorld(d.x + .5, d.y + .7); add(x, y - 8, 110, .8, d.id) }
  for (const w of g.s.sites ?? []) if (visible(w.x, w.y)) { const [x, y] = toWorld(w.x + .5, w.y + .5); add(x, y - 10, 100, .7, w.x) }
  return out
}

let map: HTMLCanvasElement | null = null, glow: HTMLCanvasElement | null = null
const SHRINK = 8
/** Un alone caldo: quasi bianco al centro, ambra e poi rosso verso il buio. */
function glowSprite() {
  const g = document.createElement('canvas')
  g.width = g.height = 64
  const c = g.getContext('2d')!, r = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,214,150,1)'); r.addColorStop(.25, 'rgba(255,184,104,.72)'); r.addColorStop(.6, 'rgba(226,120,52,.25)'); r.addColorStop(1, 'rgba(180,70,30,0)')
  c.fillStyle = r; c.fillRect(0, 0, 64, 64)
  return g
}
/**
 * La notte: una mappa di luce a bassa risoluzione che moltiplica la scena. Fuori dalle luci resta il blu della luna,
 * vicino al fuoco tornano i colori. `c` è in coordinate dello schermo.
 */
export function night(c: C, g: Game, w: number, h: number, t: number, dark: number, cam: { x: number; y: number; zoom: number }, visible: (x: number, y: number) => boolean) {
  map ??= document.createElement('canvas'); glow ??= glowSprite()
  const mw = Math.max(1, Math.ceil(w / SHRINK)), mh = Math.max(1, Math.ceil(h / SHRINK))
  if (map.width !== mw || map.height !== mh) { map.width = mw; map.height = mh }
  const m = map.getContext('2d')!, mix = (to: number) => Math.round(255 + (to - 255) * dark)
  m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1
  m.fillStyle = `rgb(${mix(76)},${mix(94)},${mix(148)})`
  m.fillRect(0, 0, mw, mh)
  m.globalCompositeOperation = 'lighter'
  const k = cam.zoom / SHRINK
  for (const l of lamps(g, t, visible)) {
    const r = l.r * k
    m.globalAlpha = Math.min(1, l.force * dark)
    m.drawImage(glow, (l.x - cam.x) * k + mw / 2 - r, (l.y - cam.y) * k + mh / 2 - r * .72, r * 2, r * 1.44)
  }
  const gl = c as C & { release?: (img: HTMLCanvasElement) => void }
  gl.release?.(map)
  c.save()
  c.globalCompositeOperation = 'multiply'
  c.drawImage(map, 0, 0, w, h)
  c.restore()
}

/** Bagliore vivo attorno alle fiamme, sopra il buio. */
export function lights(c: C, g: Game, t: number, dark: number, visible: (x: number, y: number) => boolean) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (const l of lamps(g, t, visible)) {
    const r = l.r * .34, g2 = c.createRadialGradient(l.x, l.y, 0, l.x, l.y, r)
    g2.addColorStop(0, `rgba(255,150,60,${(.2 * dark * l.force).toFixed(3)})`)
    g2.addColorStop(1, 'rgba(255,110,30,0)')
    c.fillStyle = g2
    c.beginPath(); c.ellipse(l.x, l.y, r, r * .8, 0, 0, Math.PI * 2); c.fill()
  }
  c.restore()
}

/** Torcia accesa sui merli. */
export function torch(c: C, x: number, y: number, t: number, seed: number) {
  line(c, [x, y + 9], [x, y], '#3a2616', 2)
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 3; i++) {
    const f = (t * 2.2 + i / 3 + seed) % 1, py = y - 1 - f * 9, r = 5 * (1 - f) + 1.2
    const g = c.createRadialGradient(x, py, 0, x, py, r)
    g.addColorStop(0, `rgba(255,186,70,${(1 - f).toFixed(2)})`); g.addColorStop(1, 'rgba(210,60,0,0)')
    ellipse(c, x + Math.sin(t * 9 + i + seed * 7) * 1.1, py, r, r, g as unknown as string)
  }
  c.restore()
}

/** Pioggia o sabbia, in coordinate dello schermo. */
export function precipitation(c: C, w: number, h: number, t: number, force: number, desert: boolean, snow = 0) {
  if (force < .03) return
  c.fillStyle = desert ? `rgba(196,150,88,${(force * .28).toFixed(3)})` : `rgba(70,84,104,${(force * .24).toFixed(3)})`
  c.fillRect(0, 0, w, h)
  // al cambio di stagione cadono insieme, sempre meno dell'una e sempre più dell'altra
  if (snow > .01) {
    c.fillStyle = 'rgba(244,247,252,0.8)'
    const flakes = Math.floor(320 * force * snow * Math.min(1, w * h / 900000))
    for (let i = 0; i < flakes; i++) {
      const x = ((hash(i, 1) * w + Math.sin(t + i) * 14 - t * 24) % w + w) % w, y = (hash(i, 2) * h + t * (46 + hash(i, 3) * 40)) % h, r = 1 + hash(i, 4) * 1.6
      c.fillRect(x, y, r, r)
    }
  }
  if (snow > .99) return
  c.strokeStyle = desert ? 'rgba(240,210,150,0.4)' : 'rgba(200,215,240,0.45)'
  c.lineWidth = 1.2
  c.beginPath()
  const drops = Math.floor(260 * force * (1 - snow) * Math.min(1, w * h / 900000))
  for (let i = 0; i < drops; i++) {
    const vx = desert ? 620 : -90, vy = desert ? 60 : 720
    const x = ((hash(i, 1) * w + t * vx) % w + w) % w, y = (hash(i, 2) * h + t * vy * (.8 + hash(i, 3) * .4)) % h
    c.moveTo(x, y); c.lineTo(x + vx * .018, y + vy * .018)
  }
  c.stroke()
}
