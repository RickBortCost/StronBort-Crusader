/** Giorno e notte, pioggia e tempeste di sabbia: solo effetti, sopra la scena. */
import { BUILDINGS } from './data'
import type { Game } from './game'
import { C, hash, toWorld } from './draw'

const DAY = 300

/** 0 in pieno giorno, 1 a notte fonda. Si comincia di mattina. */
export function darkness(t: number) {
  const phase = (t % DAY) / DAY
  const night = Math.max(0, Math.cos((phase - .75) * Math.PI * 2))
  return Math.max(0, (night - .35) / .65)
}
/** Un rovescio di tanto in tanto. */
export function storm(t: number) {
  const slot = Math.floor(t / 70), f = (t % 70) / 70
  return slot % 4 === 2 ? Math.sin(f * Math.PI) : 0
}

const LIT = new Set(['rocca', 'casa', 'caserma', 'taverna', 'cappella', 'forno', 'fabbro', 'mercato'])

/** Luci alle finestre: in coordinate del mondo. */
export function lights(c: C, g: Game, t: number, dark: number, visible: (x: number, y: number) => boolean) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (const b of g.s.buildings) {
    if (!LIT.has(b.kind) || !visible(b.x, b.y)) continue
    const n = BUILDINGS[b.kind].size
    const [x, y] = toWorld(b.x + (n - 1) / 2 + .3, b.y + (n - 1) / 2 + .3)
    const flicker = 1 + Math.sin(t * 7 + b.id) * .06, r = 34 * n * flicker
    const glow = c.createRadialGradient(x, y - 14, 0, x, y - 14, r)
    glow.addColorStop(0, `rgba(255,160,60,${(.38 * dark).toFixed(3)})`)
    glow.addColorStop(1, 'rgba(255,120,30,0)')
    c.fillStyle = glow
    c.beginPath(); c.ellipse(x, y - 14, r, r, 0, 0, Math.PI * 2); c.fill()
  }
  c.restore()
}

export const nightTint = (dark: number) => `rgba(10,18,52,${(dark * .52).toFixed(3)})`

/** Pioggia o sabbia, in coordinate dello schermo. */
export function precipitation(c: C, w: number, h: number, t: number, force: number, desert: boolean) {
  if (force < .03) return
  c.fillStyle = desert ? `rgba(196,150,88,${(force * .28).toFixed(3)})` : `rgba(70,84,104,${(force * .24).toFixed(3)})`
  c.fillRect(0, 0, w, h)
  c.strokeStyle = desert ? 'rgba(240,210,150,0.4)' : 'rgba(200,215,240,0.45)'
  c.lineWidth = 1.2
  c.beginPath()
  const drops = Math.floor(260 * force * Math.min(1, w * h / 900000))
  for (let i = 0; i < drops; i++) {
    const vx = desert ? 620 : -90, vy = desert ? 60 : 720
    const x = ((hash(i, 1) * w + t * vx) % w + w) % w, y = (hash(i, 2) * h + t * vy * (.8 + hash(i, 3) * .4)) % h
    c.moveTo(x, y); c.lineTo(x + vx * .018, y + vy * .018)
  }
  c.stroke()
}
