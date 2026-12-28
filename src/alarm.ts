/** Avvisi: attacchi, carestie e carovane. */
import { play, setBattle, setFeast, setTheme } from './audio'
import { foeOf } from './foe'
import { BUILDINGS, LORDS, UNITS } from './data'
import type { Building, Game, Unit } from './game'

/** Un avviso ancora caldo; toccandolo la vista va lì. */
export interface Alert { id: string; text: string; x: number; y: number; at: number; bad: boolean }
/** Salute di ciò che è nostro al giro precedente: se cala, ci stanno attaccando. */
const health = new Map<number, number>()
const alerts = new Map<string, Alert>()
let watched: Game | null = null, alarmAt = 0, hitAt = -1e9, ping: { x: number; y: number } | null = null
/** Dove stanno attaccando, se stanno attaccando. */
export const attacked = () => ping
/** Gli avvisi da mostrare, dal più recente. */
export const recent = () => [...alerts.values()].sort((a, b) => b.at - a.at).slice(0, 3)
let famineSeen = 0, caravanSeen = 0

const WALLS = ['muro', 'porta', 'torre', 'palizzata', 'ponte']
function wording(o: Building | Unit, lost: boolean): [string, string] {
  if (!(o.kind in BUILDINGS)) return o.kind === 'signore' ? ['signore', 'Il signore è in pericolo'] : o.kind === 'carovana' ? ['carovana', 'La carovana è attaccata'] : ['truppe', `${UNITS[(o as Unit).kind].name}: sotto attacco`]
  const b = o as Building
  if (b.kind === 'rocca') return ['rocca', 'La rocca è sotto attacco']
  if (WALLS.includes(b.kind)) return ['mura', lost ? 'Breccia nelle mura' : 'Mura sotto attacco']
  return ['borgo', `${BUILDINGS[b.kind].name}: ${lost ? 'perduto' : b.fire ? 'in fiamme' : 'sotto attacco'}`]
}
const last = new Map<number, Building | Unit>()

export function watch(game: Game, me: number, toast: (text: string) => void) {
  if (watched !== game) {
    watched = game; health.clear(); alerts.clear(); last.clear(); ping = null; hitAt = -1e9
    famineSeen = game.s.famine ?? 0
    caravanSeen = game.s.units.find(u => u.kind === 'carovana' && u.owner === me)?.id ?? 0
  }
  const now = performance.now(), here = new Set<number>()
  const warn = (o: Building | Unit, lost = false) => {
    const [id, text] = wording(o, lost)
    // la breccia resta scritta anche se si continua a colpire
    const old = alerts.get(id)
    if (old && !lost && old.text.startsWith('Breccia') && now - old.at < 6000) { old.x = o.x; old.y = o.y; return }
    alerts.set(id, { id, text, x: o.x, y: o.y, at: now, bad: true })
  }
  for (const o of [...game.s.buildings, ...game.s.units]) {
    if (o.owner !== me) continue
    here.add(o.id)
    last.set(o.id, o)
    const before = health.get(o.id)
    health.set(o.id, o.hp)
    if (before === undefined || o.hp >= before - .01) continue
    hitAt = now
    ping = { x: o.x, y: o.y }
    warn(o)
    if (now > alarmAt) {
      alarmAt = now + 20000
      toast('Sotto attacco!')
      play('horn')
    }
  }
  // un muro sparito durante uno scontro è una breccia; se lo si demolisce in pace no
  for (const [id, o] of last) if (!here.has(id)) {
    if (WALLS.includes(o.kind) && health.get(id)! < BUILDINGS[(o as Building).kind].hp * .5 && now - hitAt < 4000) warn(o, true)
    last.delete(id); health.delete(id)
  }
  if (now - hitAt > 8000) ping = null
  const foe = foeOf(game, me)
  setTheme(foe, foe && LORDS[foe].people)
  setBattle(now - hitAt < 8000)
  setFeast(game.s.players[me]?.feast?.v ?? null)
  const s = game.s
  if (s.famine && s.famine !== famineSeen) { famineSeen = s.famine; toast('Carestia: i raccolti si dimezzano') }
  const cart = s.units.find(u => u.kind === 'carovana' && u.owner === me && !u.trip)
  if (cart && cart.id !== caravanSeen) {
    caravanSeen = cart.id
    toast('Una carovana è in arrivo: difendetela')
    alerts.set('arrivo', { id: 'arrivo', text: 'Carovana in arrivo', x: cart.x, y: cart.y, at: now, bad: false })
  }
  for (const [id, a] of alerts) if (now - a.at > (a.bad ? 8000 : 12000)) alerts.delete(id)
}

let shown = ''
/** I pulsanti degli avvisi, sotto alle risorse. */
export function paintAlerts(el: HTMLElement, covered: boolean, posts = false, bell: 'on' | 'off' | '' = '') {
  const list = covered ? [] : recent(), call = posts && !covered
  if (covered) bell = ''
  el.hidden = !list.length && !call && !bell
  const key = list.map(a => a.id + a.text).join('|') + (call ? '!' : '') + bell
  if (key === shown) return
  shown = key
  // il pulsante resta lo stesso quando cambia solo la frase: chi lo sta premendo non perde il tocco
  const kept = new Map([...el.querySelectorAll<HTMLButtonElement>('[data-alert]')].map(b => [b.dataset.alert!, b])), drums = el.querySelector<HTMLButtonElement>('[data-posts]')
  const row = list.map(a => {
    const b = kept.get(a.id) ?? document.createElement('button')
    if (b.textContent !== a.text) b.textContent = a.text
    b.dataset.alert = a.id
    b.classList.toggle('calm', !a.bad)
    return b
  })
  if (bell) {
    const b = el.querySelector<HTMLButtonElement>('[data-bell]') ?? document.createElement('button')
    b.textContent = bell === 'on' ? 'Cessato allarme' : 'Campana'; b.dataset.bell = bell === 'on' ? '0' : '1'; b.className = bell === 'on' ? 'posts calm' : 'posts'
    row.unshift(b)
  }
  if (call) {
    const b = drums ?? document.createElement('button')
    b.textContent = 'Ai posti!'; b.dataset.posts = ''; b.className = 'posts'
    row.unshift(b)
  }
  for (const b of [...el.children]) if (!row.includes(b as HTMLButtonElement)) b.remove()
  row.forEach((b, i) => { if (el.children[i] !== b) el.insertBefore(b, el.children[i] ?? null) })
}
