/** I fatti d'assedio che lasciano un segno sulla mappa: li raccoglie la cronaca, che poi li ridisegna. */
import { DRENCH, MAP } from './data'
import type { Game } from './game'

export type Deed = 'breccia' | 'acqua' | 'galleria' | 'sbarco' | 'ponte' | 'cerchia' | 'rocca' | 'rogo'
/** Un fatto d'assedio, da ridisegnare sulla mappa: le gallerie hanno anche l'arrivo, gli allagamenti le caselle. */
export interface Scene { t: number; until: number; kind: Deed; x: number; y: number; to?: [number, number]; tiles?: number[]; owner: number }
export const DEEDS: Record<Deed, { name: string; many: string; color: string }> = {
  breccia: { name: 'Breccia', many: 'Brecce', color: '#ff7a3c' }, acqua: { name: 'Allagamento', many: 'Allagamenti', color: '#58b4ff' }, galleria: { name: 'Galleria', many: 'Gallerie', color: '#d9a05a' },
  rogo: { name: 'Brulotto', many: 'Brulotti', color: '#ffb02e' }, sbarco: { name: 'Sbarco', many: 'Sbarchi', color: '#8fe0d0' }, ponte: { name: 'Ponte preso', many: 'Ponti', color: '#f0dc8a' }, cerchia: { name: 'Cerchia caduta', many: 'Cerchie', color: '#e8574a' }, rocca: { name: 'Rocca caduta', many: 'Rocche', color: '#ffffff' },
}
export const scenes: Scene[] = []
const holes = new Set<number>(), digs = new Map<number, Scene>(), sails = new Map<number, { men: number; x: number; y: number }>()
/** Tiene d'occhio ciò che lascia un segno: muri crollati, acqua, scavi e sbarchi. */
export function watch(g: Game, me: number, first: boolean, mark: (text: string, x: number, y: number) => void) {
  const s = g.s
  for (const r of s.rubble ?? []) {
    const key = r.i * 1e5 + Math.floor(r.t)
    if (holes.has(key)) continue
    holes.add(key)
    const x = r.i % MAP, y = Math.floor(r.i / MAP)
    // le macerie di uno stesso crollo sono una breccia sola
    if (!first && !scenes.some(e => e.kind === 'breccia' && s.time - e.t < 30 && Math.hypot(e.x - x, e.y - y) < 6)) scenes.push({ t: s.time, until: Infinity, kind: 'breccia', x, y, owner: -1 })
  }
  for (const f of s.floods ?? []) if (!scenes.some(e => e.kind === 'acqua' && e.t === f.at)) {
    const x = f.tiles.reduce((n, i) => n + i % MAP, 0) / f.tiles.length, y = f.tiles.reduce((n, i) => n + Math.floor(i / MAP), 0) / f.tiles.length
    scenes.push({ t: f.at, until: f.at + DRENCH.time, kind: 'acqua', x, y, tiles: [...f.tiles], owner: f.owner })
    if (!first) mark(f.owner === me ? 'Allagate il campo nemico' : 'L’acqua invade la piana', x, y)
  }
  for (const f of s.pyres ?? []) if (!scenes.some(e => e.kind === 'rogo' && e.until === f.until)) {
    scenes.push({ t: s.time, until: f.until, kind: 'rogo', x: f.x, y: f.y, owner: -1 })
    if (!first) mark('Un brulotto prende fuoco', f.x, f.y)
  }
  const busy = new Set<number>()
  for (const u of s.units) {
    const job = u.dig ?? u.under
    if (!job) continue
    const wall = s.buildings.find(b => b.id === job.to)
    if (!wall) continue
    busy.add(job.to)
    const old = digs.get(job.to)
    if (old) old.until = s.time + 20
    else { const e: Scene = { t: s.time, until: s.time + 20, kind: 'galleria', x: u.x, y: u.y, to: [wall.x, wall.y], owner: u.owner }; digs.set(job.to, e); scenes.push(e) }
  }
  for (const k of digs.keys()) if (!busy.has(k)) digs.delete(k)
  for (const b of s.boats ?? []) {
    if (b.kind !== 'sbarco' || b.until !== undefined) continue
    const old = sails.get(b.id), men = b.men?.length ?? 0
    if (old && men < old.men && old.men > 0) { scenes.push({ t: s.time, until: s.time + 30, kind: 'sbarco', x: b.x, y: b.y, owner: b.owner }); if (b.owner === me || g.hostile(me, b.owner)) mark(b.owner === me ? 'I vostri sbarcano' : 'Il nemico sbarca', b.x, b.y); sails.set(b.id, { men: 0, x: b.x, y: b.y }) }
    else if (!old) sails.set(b.id, { men, x: b.x, y: b.y })
  }
  if (scenes.length > 600) scenes.splice(0, scenes.length - 600)
}
export const forget = () => { scenes.length = 0; holes.clear(); digs.clear(); sails.clear() }
