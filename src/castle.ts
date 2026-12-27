import { LORDS, LordId, MAP, BKind } from './data'
import type { Building } from './state'

const AROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]

/** Mura, porte e torri attorno alla rocca, nella forma voluta dal signore. */
export function castle(lord: LordId, keep: Pick<Building, 'x' | 'y'>): { kind: BKind; x: number; y: number }[] {
  const shape = LORDS[lord].walls
  if (shape === 'nessuno') return []
  const cx = keep.x + 1, cy = keep.y + 1, front = keep.x > MAP / 2 ? -1 : 1
  const out: { kind: BKind; x: number; y: number }[] = []
  const add = (kind: BKind, dx: number, dy: number) => out.push({ kind, x: cx + dx, y: cy + dy })
  // le torri occupano 2×2 verso l'interno, vanno alzate per prime e coprono il muro accanto
  const finish = () => {
    for (const t of out) if (t.kind === 'torre') { if (t.x > cx) t.x--; if (t.y > cy) t.y-- }
    const towers = out.filter(t => t.kind === 'torre')
    return [...towers, ...out.filter(w => w.kind !== 'torre' &&
      !towers.some(t => w.x >= t.x && w.x <= t.x + 1 && w.y >= t.y && w.y <= t.y + 1))]
  }
  if (shape === 'fronte') {
    for (let dy = -7; dy <= 7; dy++) add(Math.abs(dy) === 7 ? 'torre' : dy === 0 ? 'porta' : 'muro', front * 11, dy)
    return finish()
  }
  const R = 12
  const within = (x: number, y: number) =>
    Math.max(Math.abs(x), Math.abs(y)) <= R && (shape === 'quadrato' || Math.abs(x) + Math.abs(y) <= 18)
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      // anche chi tocca il fuori solo di spigolo: così i lati obliqui scendono a gradini, senza varchi
      if (!within(dx, dy) || AROUND.every(([x, y]) => within(dx + x, dy + y))) continue
      // agli spigoli le torri, a metà dei lati est e ovest le porte
      const corner = shape === 'quadrato' ? Math.abs(dx) === R && Math.abs(dy) === R
        : (Math.abs(dx) === R && Math.abs(dy) === 18 - R) || (Math.abs(dy) === R && Math.abs(dx) === 18 - R)
      add(corner ? 'torre' : Math.abs(dx) === R && dy === 0 ? 'porta' : 'muro', dx, dy)
    }
  return finish()
}

/** La seconda cerchia: un cortile chiuso attorno alla rocca e al campo di Marte, con la porta dalla parte sicura. */
export function core(keep: Pick<Building, 'x' | 'y'>, field: Pick<Building, 'x' | 'y'>): { kind: BKind; x: number; y: number }[] {
  const x0 = Math.floor(Math.min(keep.x, field.x)) - 2, x1 = Math.ceil(Math.max(keep.x + 2, field.x + 4)) + 1, y0 = Math.floor(Math.min(keep.y, field.y)) - 2, y1 = Math.ceil(Math.max(keep.y + 2, field.y + 4)) + 1
  const back = field.x > keep.x ? x0 : x1, mid = keep.y + 1, out: { kind: BKind; x: number; y: number }[] = []
  // le due torri stanno agli angoli verso il nemico
  const fx = field.x > keep.x ? x1 - 1 : x0
  for (const y of [y0, y1 - 1]) out.push({ kind: 'torre', x: fx, y })
  const under = (x: number, y: number) => out.some(t => t.kind === 'torre' && x >= t.x && x <= t.x + 1 && y >= t.y && y <= t.y + 1)
  out.push({ kind: 'porta', x: back, y: mid })
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x === x0 || x === x1 || y === y0 || y === y1) && !(x === back && y === mid) && !under(x, y)) out.push({ kind: 'muro', x, y })
  return out
}
