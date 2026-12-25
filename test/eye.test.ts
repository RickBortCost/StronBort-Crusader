import { afterEach, describe, expect, it } from 'vitest'
import { setLand } from '../src/draw'
import { MAP } from '../src/data'
import { aim, at, descent, drag, eye, ground, HIGH, LOW, project, reset, swing, tilt, turn } from '../src/tre/eye'

const cam = () => ({ x: (60 - 50) * 32, y: (60 + 50) * 16, zoom: 1.2 })
const look = (c = cam()) => aim(c, 1200, 800, 9)

describe('occhio della vista 3D', () => {
  afterEach(() => { reset(); setLand(null); look() })
  it('il punto guardato sta al centro e una casella misura quanto nella vista fissa', () => {
    look()
    const [x, y, k] = project(60, 50)
    expect(x).toBeCloseTo(600); expect(y).toBeCloseTo(400); expect(k).toBeCloseTo(64 / Math.SQRT2 * 1.2)
  })
  it('da ogni lato e angolo lo schermo e il terreno si corrispondono', () => {
    const hills = new Float32Array(MAP * MAP).map((_, i) => 30 + 30 * Math.sin(i % MAP / 7) * Math.cos(Math.floor(i / MAP) / 6))
    for (const land of [null, hills]) {
      setLand(land)
      for (let i = 0; i < 8; i++) for (const p of [.35, .68, 1.05, HIGH]) {
        turn(1); eye.toPitch = p; look()
        for (const [mx, my] of [[60, 50], [57, 54], [66, 47]]) {
          const [x, y] = ground(...project(mx, my).slice(0, 2) as [number, number])
          // dietro a una cima si tocca la cima
          if (land && p < 1) continue
          expect(Math.hypot(x - mx, y - my)).toBeLessThan(.06)
        }
      }
    }
  })
  it('non scende mai sotto il terreno', () => {
    for (let i = 0; i < 30; i++) swing(.3, -.5)
    look(); expect(eye.pitch).toBeGreaterThanOrEqual(LOW - 1e-6); expect(at.y).toBeGreaterThan(1)
    for (let i = 0; i < 30; i++) swing(.3, .5)
    look(); expect(eye.pitch).toBeLessThanOrEqual(HIGH + 1e-6)
    tilt(-3); expect(eye.toPitch).toBeCloseTo(.35)
  })
  it('nella vista radente il cielo prende il terzo alto e il terreno si tocca ancora dove si vede', () => {
    eye.toPitch = .15; look()
    const [sx, sy] = project(60, 50)
    expect(sx).toBeCloseTo(600); expect(sy).toBeGreaterThan(500); expect(sy).toBeLessThan(640)
    const [x, y] = ground(sx, sy)
    expect(Math.hypot(x - 60, y - 50)).toBeLessThan(.06)
    expect([...descent(600, 60)]).toHaveLength(0)
  })
  it('trascinando, il terreno resta sotto il dito', () => {
    for (let i = 0; i < 8; i++) {
      turn(1); const c = cam(); look(c)
      const [x, y] = ground(600, 400)
      drag(c, -40, -30); look(c)
      const [sx, sy] = project(x, y)
      // la prospettiva sposta di un pixel appena
      expect(Math.abs(sx - 640)).toBeLessThan(2); expect(Math.abs(sy - 430)).toBeLessThan(4)
    }
  })
  it('il raggio incontra prima quel che sta davanti', () => {
    look()
    const steps = [...descent(...project(60, 50).slice(0, 2) as [number, number])]
    expect(steps[0][2]).toBeGreaterThan(steps.at(-1)![2])
    expect(Math.hypot(steps.at(-1)![0] - 60, steps.at(-1)![1] - 50)).toBeLessThan(.2)
  })
})
