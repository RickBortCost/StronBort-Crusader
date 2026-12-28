/** Piante di castello: gli edifici attorno alla rocca, in un codice da conservare o condividere. */
import { BUILDINGS, MAP, BKind } from './data'
import type { Building } from './state'

/** Mai riordinare: le posizioni fanno parte del codice. */
const KINDS: BKind[] = ['muro', 'porta', 'torre', 'fossato', 'ponte', 'pece', 'casa', 'boscaiolo', 'cava', 'miniera', 'mercato', 'orto', 'fattoria', 'mulino',
  'forno', 'arcaio', 'lanciaio', 'fabbro', 'taverna', 'cappella', 'giardino', 'gogna', 'caserma', 'officina', 'prigione', 'granaio',
  'palizzata', 'pali', 'trappola', 'braciere', 'stendardo', 'scala', 'pozzo', 'chiusa', 'catino', 'porto', 'cantiere', 'faro', 'ospedale', 'locanda', 'casello', 'canile', 'cacciatore']
/** Un segno per edificio: finite le minuscole si passa alle maiuscole. */
const SIGNS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const HEAD = 'RDB1-', REACH = 31, MOST = 400
export interface PlanItem { kind: BKind; x: number; y: number }
type Keep = { x: number; y: number }

/** Le rocche a destra guardano a sinistra: la pianta si specchia. */
const flip = (i: PlanItem): PlanItem => ({ ...i, x: 3 - BUILDINGS[i.kind].size - i.x })
const mirrored = (k: Keep) => k.x > MAP / 2

export function encodePlan(buildings: Building[], keep: Keep): string {
  const two = (v: number) => (v + REACH) * 2
  return HEAD + buildings.flatMap(b => {
    const rel = { kind: b.kind, x: b.x - keep.x, y: b.y - keep.y }, i = mirrored(keep) ? flip(rel) : rel
    const k = KINDS.indexOf(i.kind)
    if (k < 0 || Math.abs(i.x) > REACH || Math.abs(i.y) > REACH) return []
    return [SIGNS[k] + two(i.x).toString(36).padStart(2, '0') + two(i.y).toString(36).padStart(2, '0')]
  }).slice(0, MOST).join('')
}

/** La pianta attorno a una rocca, o null se il codice non è valido. */
export function decodePlan(code: unknown, keep: Keep): PlanItem[] | null {
  if (typeof code !== 'string') return null
  const text = code.trim(), body = text.slice(HEAD.length)
  if (!text.startsWith(HEAD) || !body || body.length % 5 || body.length > MOST * 5 || !/^([0-9a-zA-Z][0-9a-z]{4})+$/.test(body)) return null
  const out: PlanItem[] = []
  for (let n = 0; n < body.length; n += 5) {
    const kind = KINDS[SIGNS.indexOf(body[n])]
    const x = parseInt(body.slice(n + 1, n + 3), 36) / 2 - REACH, y = parseInt(body.slice(n + 3, n + 5), 36) / 2 - REACH
    if (!kind || x > REACH || y > REACH) return null
    const i = mirrored(keep) ? flip({ kind, x, y }) : { kind, x, y }
    out.push({ kind, x: keep.x + i.x, y: keep.y + i.y })
  }
  return out
}

// --- conservate nel browser ---
const STORE = 'regni-di-brace-piante'
export interface SavedPlan { name: string; code: string }
export function savedPlans(): SavedPlan[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    return Array.isArray(list) ? list.filter(p => typeof p?.name === 'string' && decodePlan(p.code, { x: 0, y: 0 })) : []
  } catch { return [] }
}
export function storePlans(list: SavedPlan[]) {
  try { localStorage.setItem(STORE, JSON.stringify(list)); return true } catch { return false }
}
