/** Coda di reclutamento: caserma e officina fanno uscire una recluta alla volta, quando ci sono i mezzi. */
import { BUILDINGS, GIFT, QUEUE, UKind, UNITS } from './data'
import { BASE, ruleOf } from './bylaws'
import type { Game } from './game'

const from = (k: UKind) => UNITS[k].from!

export function enlist(g: Game, kind: UKind, n: number, p: number): string | null {
  const s = g.s.players[p], queue = s.queue ?? []
  if (!n) { s.queue = queue.filter(o => o.kind !== kind); return null }
  if (!g.owned(p).some(b => b.kind === from(kind))) return `Costruisci: ${BUILDINGS[from(kind)].name}`
  if (queue.reduce((sum, o) => sum + o.n - o.done, 0) + n > QUEUE.most) return `In coda al massimo ${QUEUE.most} reclute`
  const same = queue.find(o => o.kind === kind)
  if (same) same.n += n
  else queue.push({ kind, n, done: 0, t: 0 })
  s.queue = queue
  return null
}

export function drill(g: Game, dt: number) {
  g.s.players.forEach((s, p) => {
    if (!s.queue?.length || s.out) return
    const busy = new Set<string>()
    for (const o of s.queue) {
      // un edificio alla volta: chi viene dopo aspetta il suo turno
      if (busy.has(from(o.kind))) continue
      busy.add(from(o.kind))
      if ((o.t -= dt) > 0) continue
      const err = g.recruit(o.kind, p)
      if (err) { o.wait = err; o.t = .5; continue }
      delete o.wait
      o.done++; o.t = QUEUE.each * (from(o.kind) === 'caserma' ? BASE.pace[ruleOf(s, 'scuola')] : 1) * (s.people === 'ottomani' ? GIFT.drill : 1)
    }
    s.queue = s.queue.filter(o => o.done < o.n)
  })
}
