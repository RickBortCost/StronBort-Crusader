/**
 * La traduzione: i sorgenti restano in italiano, l'inglese si sostituisce mentre si costruisce il gioco.
 * `lingue/en.json`: `testi` valgono ovunque, `file` solo in quel modulo (parole che altrove sono nomi interni),
 * `parole` sono i nomi interni che finiscono a schermo ({0:w} nel testo inglese li traduce mentre si gioca).
 * `node tools/lingua.mjs` elenca ciò che manca: un testo senza traduzione resta in italiano.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseSync } from 'vite'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
export const readTongue = () => JSON.parse(readFileSync(ROOT + 'lingue/en.json', 'utf8'))
/** Disegni e modelli: qui le parole sono nomi di file, mai testi. */
const DRAWN = /^(render|glcanvas|sprites|ground)\.ts$|^tre\/(?!scene)/
/** Moduli in cui anche le chiavi sono le scritte dei pulsanti. */
const KEYED = new Set(['miniature.ts', 'codex.ts'])
const has = Object.hasOwn

/** Il testo di un modello, coi segnaposto {0} {1}… */
export const pattern = t => t.quasis.map((q, i) => (q.value.cooked ?? '') + (i < t.expressions.length ? `{${i}}` : '')).join('')
const raw = s => s.replace(/[\\`]|\$\{/g, m => '\\' + m)
/** Una scritta per chi gioca, non un nome interno. */
export const spoken = t => {
  if (/ (?:aria-label|title|alt)="[^"]*[a-zà-ú]{3}/.test(t)) return true
  const s = t.trim(), bare = s.replace(/\{\d+\}/g, '').replace(/<[^>]*>/g, '')
  return /[A-Za-zÀ-ú]{2}/.test(bare) && (/[ ’]/.test(s) || /^[A-ZÀ-Ú«…]/.test(s) || /<\w/.test(s)) && !/^<(svg|path|g|circle)\b|^M-?[\d.]+[ ,]|rgba?\(|^\d+px|^(normal|italic|bold|[67]00)\b.*(px|em)/.test(s)
}

/** Sostituisce i testi di un modulo; `missing` riceve quelli senza traduzione. */
export function translate(code, file, d, missing) {
  const own = d.file[file] ?? {}, same = new Set(d.uguali)
  let words = false
  /** `loose`: il testo può essere un nome interno, quindi niente correzioni del solo modulo. */
  const look = (t, loose) => !loose && has(own, t) ? own[t] : has(d.testi, t) ? d.testi[t] : (missing && spoken(t) && !same.has(t) && missing.add(t), undefined)
  const emit = node => {
    const edits = []
    collect(node, null, '', edits)
    let at = node.start, out = ''
    for (const [a, b, text] of edits.sort((x, y) => x[0] - y[0])) { out += code.slice(at, a) + text; at = b }
    return out + code.slice(at, node.end)
  }
  const collect = (x, p, key, edits) => {
    if (!x || typeof x !== 'object') return
    if (Array.isArray(x)) { for (const y of x) collect(y, p, key, edits); return }
    if (typeof x.type !== 'string') return
    if (/^TS/.test(x.type) && !/^TS(As|NonNull|Satisfies)Expression$/.test(x.type) || /^(Import|ExportAll)/.test(x.type)) return
    if (x.type === 'Literal') {
      if (x.regex) { const t = d.espressioni[code.slice(x.start, x.end)]; if (t) edits.push([x.start, x.end, t]); return }
      if (typeof x.value !== 'string') return
      if (p?.type === 'Property' && key === 'key') { if (KEYED.has(file) && has(d.testi, x.value)) edits.push([x.start, x.end, JSON.stringify(d.testi[x.value])]); return }
      if (x.value === 'it-IT') { edits.push([x.start, x.end, "'en-GB'"]); return }
      const call = p?.type === 'CallExpression' && key === 'arguments' ? p.callee : null
      // i numeri: virgola in italiano, punto in inglese
      if (x.value === ',' && call?.property?.name === 'replace' && p.arguments[0]?.value === '.') { edits.push([x.start, x.end, "'.'"]); return }
      const loose = p?.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator) || p?.type === 'SwitchCase' || p?.type === 'MemberExpression' || call?.name === '$'
      const t = look(x.value, loose)
      if (t !== undefined) edits.push([x.start, x.end, JSON.stringify(t)])
      return
    }
    if (x.type === 'TemplateLiteral') {
      const t = p?.type === 'TaggedTemplateExpression' ? undefined : look(pattern(x), false)
      if (t !== undefined) {
        edits.push([x.start, x.end, '`' + t.split(/(\{\d+(?::w)?\})/).map(s => {
          const m = /^\{(\d+)(:w)?\}$/.exec(s)
          if (!m || !x.expressions[m[1]]) return raw(s)
          if (m[2]) words = true
          return m[2] ? `\${__W(${emit(x.expressions[m[1]])})}` : `\${${emit(x.expressions[m[1]])}}`
        }).join('') + '`'])
        return
      }
    }
    if (x.type === 'Property' && KEYED.has(file) && x.key.type === 'Identifier' && !x.computed && !x.shorthand && has(d.testi, x.key.name)) edits.push([x.key.start, x.key.end, JSON.stringify(d.testi[x.key.name])])
    for (const k in x) if (k !== 'type' && x[k] && typeof x[k] === 'object') collect(x[k], x, k, edits)
  }
  const { program, errors } = parseSync(file, code)
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`)
  const out = code.slice(0, program.start) + emit(program) + code.slice(program.end)
  return words ? `${out}\nfunction __W(k) { const w = ${JSON.stringify(d.parole)}; return Object.hasOwn(w, k) ? w[k] : k }\n` : out
}

/** La pagina: testo degli elementi, etichette e suggerimenti. */
export function translatePage(html, d) {
  const say = t => has(d.pagina, t) ? d.pagina[t] : t
  return html.replace('<html lang="it"', '<html lang="en"').replace(/>([^<>\n]+)</g, (_, t) => `>${say(t)}<`).replace(/ (aria-label|title|content)="([^"]*)"/g, (_, a, t) => ` ${a}="${say(t)}"`)
}

const moduleOf = id => { const f = id.split('?')[0].replaceAll('\\', '/'), i = f.lastIndexOf('/src/'); return i >= 0 && f.endsWith('.ts') ? f.slice(i + 5) : null }
/** L'aggiunta per Vite. */
export function english() {
  const d = readTongue(), missing = new Set()
  return {
    name: 'inglese', enforce: 'pre',
    // le battute incise sono in italiano: in inglese parlano le voci del sistema
    load(id) { if (id.split('?')[0].endsWith('/src/voci.json')) return '{}' },
    transform(code, id) { const f = moduleOf(id); if (f && !DRAWN.test(f)) return { code: translate(code, f, d, missing), map: null } },
    buildEnd() { if (missing.size) this.warn(`${missing.size} testi senza inglese: node tools/lingua.mjs li elenca`) },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = readTongue(), missing = new Map()
  for (const f of readdirSync(ROOT + 'src', { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.ts') && !DRAWN.test(f)).sort()) {
    const lost = new Set()
    translate(readFileSync(`${ROOT}src/${f}`, 'utf8'), f, d, lost)
    for (const t of lost) missing.set(t, f)
  }
  for (const [t, f] of missing) console.log(`${f}\t${JSON.stringify(t)}`)
  console.log(missing.size ? `${missing.size} testi da tradurre in lingue/en.json` : 'Tutto tradotto')
}
