/** Avvisi: attacchi, carestie e carovane. */
import { play, setBattle } from './audio'
import type { Game } from './game'

/** Salute di ciò che è nostro al giro precedente: se cala, ci stanno attaccando. */
const health = new Map<number, number>()
let watched: Game | null = null, alarmAt = 0, hitAt = -1e9, ping: { x: number; y: number } | null = null
/** Dove stanno attaccando, se stanno attaccando. */
export const attacked = () => ping
let famineSeen = 0, caravanSeen = 0
export function watch(game: Game, me: number, toast: (text: string) => void) {
  if (watched !== game) {
    watched = game; health.clear(); ping = null; hitAt = -1e9
    famineSeen = game.s.famine ?? 0
    caravanSeen = game.s.units.find(u => u.kind === 'carovana' && u.owner === me)?.id ?? 0
  }
  const now = performance.now()
  for (const o of [...game.s.buildings, ...game.s.units]) {
    if (o.owner !== me) continue
    const before = health.get(o.id)
    health.set(o.id, o.hp)
    if (before === undefined || o.hp >= before - .01) continue
    hitAt = now
    ping = { x: o.x, y: o.y }
    if (now > alarmAt) {
      alarmAt = now + 20000
      toast('Sotto attacco!')
      play('horn')
    }
  }
  if (now - hitAt > 8000) ping = null
  setBattle(now - hitAt < 8000)
  const s = game.s
  if (s.famine && s.famine !== famineSeen) { famineSeen = s.famine; toast('Carestia: i raccolti si dimezzano') }
  const cart = s.units.find(u => u.kind === 'carovana' && u.owner === me)
  if (cart && cart.id !== caravanSeen) { caravanSeen = cart.id; toast('Una carovana è in arrivo: difendetela') }
}
