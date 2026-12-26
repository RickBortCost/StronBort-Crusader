/** Portare i progressi su un altro dispositivo: un codice breve, oppure un file con tutto. */
const PREFIX = 'regni-di-brace', HEAD = 'RDBP1.'
/** Solo i progressi: le partite salvate sono troppo grandi per un codice. */
const LIGHT = ['campagna', 'primati', 'province', 'piante', 'sfide', 'nome', 'imprese'].map(k => `${PREFIX}-${k}`)
const known = (k: string) => k === PREFIX || /^regni-di-brace-(campagna|primati|imprese|province|piante|sfide|nome|mappe|opzioni|consigli|slot-[1-3])$/.test(k)
export type Bundle = Record<string, string>

export function gather(all: boolean): Bundle {
  const out: Bundle = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!
      if (all ? known(k) : LIGHT.includes(k)) out[k] = localStorage.getItem(k)!
    }
  } catch { /* archivio non disponibile */ }
  return out
}

/** Accetta solo le nostre voci, in JSON e senza marcatori HTML: il contenuto finisce nei menu. */
export function valid(data: unknown): Bundle | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const out: Bundle = {}
  for (const [k, v] of Object.entries(data)) {
    if (!known(k) || typeof v !== 'string' || /[<>&]|\\u00(3[ce]|26)/i.test(v)) return null
    try { JSON.parse(v) } catch { return null }
    out[k] = v
  }
  return Object.keys(out).length ? out : null
}
/** Unisce i progressi arrivati a quelli di qui: di ogni cosa resta il meglio, e niente va perso. */
export function blend(b: Bundle): Bundle {
  const out: Bundle = {}
  for (const [k, theirs] of Object.entries(b)) {
    const ours = localStorage.getItem(k)
    out[k] = theirs
    if (ours === null) continue
    const what = k.slice(PREFIX.length + 1)
    try {
      const a = JSON.parse(ours), c = JSON.parse(theirs)
      if (what === 'campagna') out[k] = String(Math.max(Number(a) || 0, Number(c) || 0))
      else if (what === 'primati') { for (const [m, t] of Object.entries(a as Record<string, number>)) if (!(c[m] <= t)) c[m] = t; out[k] = JSON.stringify(c) }
      else if (what === 'imprese') { for (const [d, t] of Object.entries(a as Record<string, number>)) if (!(c[d] <= t)) c[d] = t; out[k] = JSON.stringify(c) }
      else if (what === 'province') out[k] = (a.battles ?? 0) > (c.battles ?? 0) ? ours : theirs
      else if (what === 'piante') out[k] = JSON.stringify([...c, ...a.filter((p: { name: string }) => !c.some((q: { name: string }) => q.name === p.name))])
      else if (what === 'sfide') {
        type Run = { week: number; name: string; time: number }
        const best = new Map<string, Run>()
        for (const r of [...a, ...c] as Run[]) { const key = `${r.week}/${r.name}`, old = best.get(key); if (!old || r.time < old.time) best.set(key, r) }
        out[k] = JSON.stringify([...best.values()])
      } else if (what === 'nome') out[k] = ours
    } catch { /* la nostra copia è rovinata: vale quella arrivata */ }
  }
  return out
}
/** Il codice dentro un collegamento: dopo il cancelletto, così non arriva a nessun server. */
const MARK = '#progressi='
export const toLink = (code: string, page: string) => page.split('#')[0] + MARK + code
export const fromLink = (hash: string) => hash.startsWith(MARK) ? hash.slice(MARK.length) : null

/** Vero se tutto è stato scritto; altrimenti si torna a com'era. */
export function apply(b: Bundle): boolean {
  const before = Object.keys(b).map(k => [k, localStorage.getItem(k)] as const)
  try { for (const [k, v] of Object.entries(b)) localStorage.setItem(k, v); return true } catch {
    for (const [k, v] of before) if (v === null) localStorage.removeItem(k); else try { localStorage.setItem(k, v) } catch { /* niente da fare */ }
    return false
  }
}

const pipe = async (data: Uint8Array, t: GenericTransformStream) => {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(t as ReadableWritablePair<Uint8Array, BufferSource>).getReader()
  const parts: Uint8Array[] = []
  for (let size = 0; ;) {
    const { done, value } = await reader.read()
    if (done) break
    // un codice malevolo potrebbe gonfiarsi senza fine
    if ((size += value.length) > 4_000_000) throw new Error('Troppo grande')
    parts.push(value)
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())
}
export async function toCode(b: Bundle): Promise<string> {
  const z = await pipe(new TextEncoder().encode(JSON.stringify(b)), new CompressionStream('deflate-raw'))
  let s = ''
  for (const c of z) s += String.fromCharCode(c)
  return HEAD + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function fromCode(code: string): Promise<Bundle | null> {
  const text = code.replace(/\s+/g, '')
  if (!text.startsWith(HEAD) || text.length > 400_000) return null
  try {
    const raw = atob(text.slice(HEAD.length).replace(/-/g, '+').replace(/_/g, '/'))
    return valid(JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(raw, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))))
  } catch { return null }
}
