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

export function smoke(c: C, x: number, y: number, t: number, seed: number) {
  for (let i = 0; i < 6; i++) {
    const f = (t * 0.3 + i / 6 + seed) % 1
    const px = x + f * 18 + Math.sin((f + seed) * 9) * 3, py = y - f * 40, r = 3 + f * 9
    const g = c.createRadialGradient(px, py, 0, px, py, r)
    g.addColorStop(0, `rgba(205,200,192,${0.5 * (1 - f)})`)
    g.addColorStop(1, 'rgba(205,200,192,0)')
    ellipse(c, px, py, r, r, g as unknown as string)
  }
}

export function fire(c: C, x: number, y: number, t: number, seed: number) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 8; i++) {
    const f = (t * 1.6 + i / 8 + seed) % 1
    const px = x + (hash(i, seed * 99) - .5) * 20 + Math.sin(t * 7 + i) * 2, py = y - f * 20, r = 8 * (1 - f) + 2
    const g = c.createRadialGradient(px, py, 0, px, py, r)
    g.addColorStop(0, `rgba(255,190,60,${1 - f})`)
    g.addColorStop(1, 'rgba(200,50,0,0)')
    ellipse(c, px, py, r, r, g as unknown as string)
  }
  c.restore()
  smoke(c, x, y - 14, t, seed)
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
