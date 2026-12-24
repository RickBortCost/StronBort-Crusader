/** Giorno e notte, pioggia, neve e tempeste di sabbia sopra la scena. Quando arrivano lo dice climate.ts. */
import { BUILDINGS } from './data'
import type { Game } from './game'
import { C, hash, toWorld } from './draw'

export { darkness, storm } from './climate'

const LIT = new Set(['rocca', 'casa', 'caserma', 'taverna', 'cappella', 'forno', 'fabbro', 'mercato', 'braciere', 'tenda'])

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
export function precipitation(c: C, w: number, h: number, t: number, force: number, desert: boolean, snow = false) {
  if (force < .03) return
  c.fillStyle = desert ? `rgba(196,150,88,${(force * .28).toFixed(3)})` : `rgba(70,84,104,${(force * .24).toFixed(3)})`
  c.fillRect(0, 0, w, h)
  if (snow) {
    c.fillStyle = 'rgba(244,247,252,0.8)'
    const flakes = Math.floor(320 * force * Math.min(1, w * h / 900000))
    for (let i = 0; i < flakes; i++) {
      const x = ((hash(i, 1) * w + Math.sin(t + i) * 14 - t * 24) % w + w) % w, y = (hash(i, 2) * h + t * (46 + hash(i, 3) * 40)) % h, r = 1 + hash(i, 4) * 1.6
      c.fillRect(x, y, r, r)
    }
    return
  }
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
