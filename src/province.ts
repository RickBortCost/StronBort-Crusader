/** Conquista a mappa: dodici province, un esercito e un tesoro che passano da una battaglia all'altra. */
import { SKILLS, SkillId, isSkill, levelOf } from './skills'
import { LordId, UKind, UNITS } from './data'
import type { Game, Unit } from './game'

export interface Province { id: string; name: string; x: number; y: number; near: string[]; lords: LordId[]; map?: string; desert?: boolean; gold: number }
export const HOME = 'brace'
export const PROVINCES: Province[] = [
  { id: 'brace', name: 'Brace', x: 50, y: 150, near: ['guado', 'colle'], lords: [], gold: 0 },
  { id: 'guado', name: 'Guado', x: 105, y: 105, near: ['brace', 'colle', 'palude', 'selva'], lords: ['fango'], map: 'fiume', gold: 60 },
  { id: 'colle', name: 'Colle Alto', x: 125, y: 175, near: ['brace', 'guado', 'palude', 'saline'], lords: ['fango'], gold: 60 },
  { id: 'palude', name: 'Palude', x: 175, y: 135, near: ['guado', 'colle', 'selva', 'forgia', 'saline'], lords: ['corvo'], map: 'lago', gold: 80 },
  { id: 'selva', name: 'Selva', x: 165, y: 65, near: ['guado', 'palude', 'nido'], lords: ['volpe'], map: 'selva', gold: 90 },
  { id: 'saline', name: 'Saline', x: 205, y: 195, near: ['colle', 'palude', 'forgia', 'dune'], lords: ['cenere'], desert: true, gold: 120 },
  { id: 'forgia', name: 'Forgia', x: 245, y: 135, near: ['palude', 'saline', 'nido', 'gole', 'dune'], lords: ['ferro'], gold: 120 },
  { id: 'nido', name: 'Nido', x: 240, y: 55, near: ['selva', 'forgia', 'gole'], lords: ['corvo', 'volpe'], gold: 140 },
  { id: 'dune', name: 'Dune', x: 295, y: 190, near: ['saline', 'forgia', 'oasi'], lords: ['pascia'], desert: true, gold: 150 },
  { id: 'gole', name: 'Gole', x: 310, y: 85, near: ['nido', 'forgia', 'oasi', 'trono'], lords: ['jarl', 'khan'], map: 'gole', gold: 160 },
  { id: 'oasi', name: 'Oasi', x: 345, y: 145, near: ['dune', 'gole', 'trono'], lords: ['visir', 'pascia'], desert: true, gold: 170 },
  { id: 'trono', name: 'Trono', x: 375, y: 60, near: ['gole', 'oasi'], lords: ['visir', 'ferro'], gold: 0 },
]
/** Doti ancora da scegliere. */
export const spare = (m: March) => Math.max(0, Math.min(levelOf(m.xp), Object.keys(SKILLS).length) - m.skills.length)
export const provinceOf = (id: string) => PROVINCES.find(p => p.id === id)

export interface March { own: string[]; army: { kind: UKind; kills: number }[]; gold: number; /** Provincia sotto attacco. */ threat?: string; battles: number; /** Esperienza e doti del signore. */ xp: number; skills: SkillId[] }
/** Esperienza del signore per ogni battaglia. */
const XP = { win: 60, lord: 40, loss: 25 }
const STORE = 'regni-di-brace-province'
/** Quanti veterani si portano dietro, e quanto oro. */
export const CARRY = { men: 20, gold: 400 }
export const RECRUITS = { cost: 60, men: 2 }

export const newMarch = (): March => ({ own: [HOME], army: [], gold: 0, battles: 0, xp: 0, skills: [] })
export function readMarch(): March {
  try {
    const m = JSON.parse(localStorage.getItem(STORE) ?? 'null') as March | null
    if (!m || !Array.isArray(m.own) || !m.own.includes(HOME) || !Array.isArray(m.army)) return newMarch()
    return { own: m.own.filter(id => provinceOf(id)), army: m.army.filter(a => Object.hasOwn(UNITS, a?.kind)).slice(0, CARRY.men).map(a => ({ kind: a.kind, kills: Number(a.kills) || 0 })),
      gold: Math.max(0, Number(m.gold) || 0), battles: Number(m.battles) || 0, xp: Math.max(0, Number(m.xp) || 0), skills: Array.isArray(m.skills) ? [...new Set(m.skills.filter(isSkill))] : [], threat: m.own.includes(m.threat!) ? m.threat : undefined }
  } catch { return newMarch() }
}
export function storeMarch(m: March) { try { localStorage.setItem(STORE, JSON.stringify(m)) } catch { /* archivio non disponibile */ } }

export const reachable = (m: March, id: string) => !m.own.includes(id) && provinceOf(id)!.near.some(n => m.own.includes(n))
export const conquered = (m: March) => m.own.length === PROVINCES.length

/** I reduci, i più esperti per primi: i mercenari tornano a casa loro. */
const veterans = (units: Unit[]) => units.filter(u => u.owner === 0 && u.hp > 0 && !u.hired && u.kind !== 'signore' && u.kind !== 'carovana' && !UNITS[u.kind].enemy)
  .sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0)).slice(0, CARRY.men).map(u => ({ kind: u.kind, kills: u.kills ?? 0 }))

/** L'esito di una battaglia, e la mossa dei signori. */
export function settle(m: March, g: Game, won: boolean, random = Math.random): March {
  const id = g.s.province!, defence = m.own.includes(id)
  const next: March = { ...m, own: [...m.own], battles: m.battles + 1, threat: undefined, xp: m.xp + (won ? XP.win + XP.lord * provinceOf(id)!.lords.length : XP.loss) }
  if (won) {
    next.army = veterans(g.s.units)
    next.gold = Math.min(CARRY.gold, Math.floor(g.s.players[0].res.oro)) + (defence ? 0 : provinceOf(id)!.gold)
    if (!defence) next.own.push(id)
  } else {
    next.army = []
    next.gold = Math.floor(m.gold / 2)
    if (defence) next.own = next.own.filter(p => p !== id)
  }
  if (!conquered(next) && random() < (won ? .35 : .6)) {
    const edge = next.own.filter(p => p !== HOME && p !== id && provinceOf(p)!.near.some(n => !next.own.includes(n)))
    next.threat = edge[Math.floor(random() * edge.length)]
  }
  return next
}

/** La mappa disegnata: strade, province e il loro colore. */
export function marchMap(m: March): string {
  const roads = PROVINCES.flatMap(a => a.near.filter(n => n > a.id).map(n => {
    const b = provinceOf(n)!
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`
  })).join('')
  const spots = PROVINCES.map(p => {
    const state = p.id === m.threat ? 'threat' : m.own.includes(p.id) ? 'own' : reachable(m, p.id) ? 'open' : 'far'
    return `<g data-province="${p.id}" class="${state}" role="button" tabindex="0" aria-label="${p.name}"><circle cx="${p.x}" cy="${p.y}" r="17"/><text x="${p.x}" y="${p.y + 31}">${p.name}</text>` +
      `<text x="${p.x}" y="${p.y + 5}">${state === 'threat' ? '!' : state === 'own' ? '⚑' : p.lords.length}</text></g>`
  }).join('')
  return `<svg class="march" viewBox="20 25 390 210"><g class="roads">${roads}</g>${spots}</svg>`
}
