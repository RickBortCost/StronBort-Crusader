import { chill, darkness, snowOn, storm } from './climate'
import type { Game } from './game'

/** Il cielo come si vede: segue quello della partita senza scatti. `fall` conta quanto è già caduto, così la pioggia non salta. */
export interface Air { dusk: number; rain: number; snow: number; cover: number; wet: number; fall: number }
const airs = new WeakMap<Game, Air & { t: number; born: number }>()
export function airOf(g: Game, t: number, weather = true): Air {
  const real = !!g.s.rules?.tactics, a = airs.get(g) ?? { dusk: 0, rain: 0, snow: 0, cover: 0, wet: 0, fall: 0, t, born: t }
  // aprendo una partita il tempo è già quello che è
  const fresh = Math.abs(t - a.born) < .5, dt = Math.max(0, Math.min(.2, t - a.t))
  const to = (v: number, goal: number, seconds: number) => fresh ? goal : v + (goal - v) * (1 - Math.exp(-dt / seconds))
  a.dusk = to(a.dusk, real ? g.sky.dark : weather ? darkness(t) : 0, 1.5)
  a.rain = to(a.rain, weather ? real ? g.sky.rain : storm(t) : 0, 3)
  a.snow = to(a.snow, chill(g.s), 2); a.cover = to(a.cover, snowOn(g.s), 4)
  // la terra si bagna in fretta e asciuga piano
  const damp = a.rain * (1 - a.snow); a.wet = to(a.wet, damp, damp > a.wet ? 4 : 16)
  a.fall += dt; a.t = t
  airs.set(g, a)
  return a
}
