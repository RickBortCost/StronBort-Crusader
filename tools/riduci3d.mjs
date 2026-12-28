// Maglia ridotta di edifici, rocce e figure, per le ombre e da lontano: solo un secondo elenco di facce in coda a ogni public/3d/*.rdb (dopo export3d.py e pack3d.py).
// Di ogni figura fa anche NOME-lo.rdb: poco meno di metà delle facce e solo i punti che servono, per chi la vede da lontano (i telefoni partono da lì).
//   node tools/riduci3d.mjs [--modelli: le figure restano come sono]      (serve Node 22.18 o più recente)
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { MeshoptSimplifier as M } from 'meshoptimizer'
import { forge } from '../src/tre/forge.ts'
import { knit, loose, spread, unknit } from '../src/tre/knit.ts'
await M.ready
const dir = new URL('../public/3d/', import.meta.url), list = JSON.parse(readFileSync(new URL('indice.json', dir), 'utf8'))
let before = 0, after = 0, grown = 0, done = 0, light = 0
/** La stessa figura con meno facce: si tengono solo i punti usati, le pose restano tutte. */
function lighter(body, { points, count, poses, solid }, at, extra) {
  const less = (index, target, error) => M.simplifyWithAttributes(index, at, 3, extra, 8, [.5, .5, .5, .5, .5, .5, .05, .05], null, target * 3, error / M.getScale(at, 3), ['Permissive', 'Prune'])[0]
  const from = 28 + points * 6, index = Uint32Array.from({ length: count }, (_, i) => body.readUInt16LE(from + i * 2))
  const mid = less(index, Math.max(1800, Math.round(count / 3 * .42)), .006), few = less(mid, 1500, .02)
  const old = [...new Set(mid)].sort((a, b) => a - b), to = new Map(old.map((v, i) => [v, i]))
  const weld = i => body.readUInt16LE(28 + points * 4 + i * 2), firm = [...new Set(old.map(weld))].sort((a, b) => a - b), join = new Map(firm.map((v, i) => [v, i]))
  const n = firm.length * poses, out = Buffer.alloc(28 + old.length * 6 + mid.length * 2 + n * 6 + 4 + few.length * 2)
  body.copy(out, 0, 0, 28); out.writeUInt32LE(old.length, 4); out.writeUInt32LE(mid.length, 8); out.writeUInt32LE(firm.length, 20)
  let o = 28
  for (const v of old) { body.copy(out, o, 28 + v * 4, 32 + v * 4); o += 4 }
  for (const v of old) { out.writeUInt16LE(join.get(weld(v)), o); o += 2 }
  for (const v of mid) { out.writeUInt16LE(to.get(v), o); o += 2 }
  // le posizioni, come in src/tre/forge.ts: differenze dalla posa prima e dal punto prima, byte bassi e alti separati
  const m = solid * poses, lows = from + count * 2, now = new Int32Array(solid), wrap = v => v << 16 >> 16
  for (let k = 0; k < 3; k++) {
    now.fill(0); let j = k * n
    for (let p = 0, i = k * m; p < poses; p++) {
      const was = Int32Array.from(now)
      for (let v = 0, run = 0; v < solid; v++, i++) { const z = body[lows + i] | body[lows + m * 3 + i] << 8; run += (z >>> 1) ^ -(z & 1); now[v] = wrap(run + was[v]) }
      let run = 0
      for (const v of firm) { const d = wrap(now[v] - was[v] - run), z = (d << 1 ^ d >> 31) & 65535; run = wrap(run + d); out[o + j] = z & 255; out[o + n * 3 + j] = z >> 8; j++ }
    }
  }
  o += n * 6
  out.writeUInt32LE(few.length, o); few.forEach((v, i) => out.writeUInt16LE(to.get(v), o + 4 + i * 2))
  return gzipSync(out, { level: 9 })
}
for (const name of list.models) {
  const file = new URL(name + '.rdb', dir), old = readFileSync(file), raw = gunzipSync(old)
  if (raw[3] === 52) continue                          // già intrecciato: è passato di qui
  const points = raw.readUInt32LE(4), count = raw.readUInt32LE(8), wide = raw.readUInt32LE(12) ? 4 : 2, scale = raw.readFloatLE(16)
  const end = 20 + points * 20 + count * wide, body = raw.subarray(0, end)
  if (count < 900 || /^(pino|quercia|palma)\d/.test(name)) continue   // piccoli oggetti già al minimo; gli alberi hanno le loro fette (alberi.py)
  const at = new Float32Array(points * 3), extra = new Float32Array(points * 9), index = new Uint32Array(count), sheet = []
  for (let i = 0, o = 20; i < points; i++, o += 20) {
    for (let k = 0; k < 3; k++) { at[i * 3 + k] = raw.readInt16LE(o + k * 2) / 32767 * scale; extra[i * 9 + k] = raw.readInt8(o + 8 + k) / 127; extra[i * 9 + 5 + k] = raw[o + 16 + k] / 255 }
    sheet[i] = raw.readUInt16LE(o + 6) + raw.readInt8(o + 11) * 65536;      // e un organo mobile resta separato dal resto
    extra[i * 9 + 3] = raw.readUInt16LE(o + 12) / 4096; extra[i * 9 + 4] = raw.readUInt16LE(o + 14) / 4096; extra[i * 9 + 8] = raw[o + 19] / 255
  }
  for (let i = 0; i < count; i++) index[i] = wide === 4 ? raw.readUInt32LE(end - count * 4 + i * 4) : raw.readUInt16LE(end - count * 2 + i * 2)
  // le facce di materiali diversi si riducono a parte: un punto non passa mai da una lastra all'altra
  const parts = new Map(), low = []
  for (let i = 0; i < count; i += 3) { const s = sheet[index[i]]; parts.has(s) || parts.set(s, []); parts.get(s).push(index[i], index[i + 1], index[i + 2]) }
  for (const tri of parts.values()) {
    const [less] = M.simplifyWithAttributes(Uint32Array.from(tri), at, 3, extra, 9, [.08, .08, .08, .1, .1, .03, .03, .03, .03], null, Math.floor(tri.length * .3 / 3) * 3, .04 / M.getScale(at, 3), ['Permissive', 'Prune'])
    low.push(...less)
  }
  if (low.length > count * .85) { if (raw.length > end) writeFileSync(file, gzipSync(body, { level: 9 })); continue }
  const tail = Buffer.alloc(4 + low.length * wide); tail.writeUInt32LE(low.length)
  low.forEach((v, i) => wide === 4 ? tail.writeUInt32LE(v, 4 + i * 4) : tail.writeUInt16LE(v, 4 + i * 2))
  const out = gzipSync(Buffer.concat([body, tail]), { level: 9 })
  writeFileSync(file, out); before += count / 3; after += low.length / 3; grown += out.length - old.length; done++
}
// tutti, tranne gli alberi, si intrecciano (src/tre/knit.ts): pesano un terzo in meno e restano gli stessi, bit per bit
let was = 0, now = 0
for (const name of list.models) {
  const file = new URL(name + '.rdb', dir), old = readFileSync(file), raw = gunzipSync(old)
  if (raw[3] === 52 || /^(pino|quercia|palma)\d/.test(name)) continue
  const plain = loose(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), tight = knit(plain), back = unknit(tight.buffer)
  if (Buffer.compare(spread(plain), spread(back)) || Buffer.compare(spread(plain, plain.low), spread(back, back.low)) || plain.scale !== back.scale) throw new Error(`${name}: non è più lo stesso`)
  const out = gzipSync(tight, { level: 9 })
  writeFileSync(file, out); was += old.length; now += out.length
}
console.log('intrecciati:', was >> 10, '→', now >> 10, 'KB')
for (const name of process.argv.includes('--modelli') ? [] : list.men) {
  const file = new URL(name + '.rdb', dir), old = readFileSync(file), raw = gunzipSync(old), [points, count, poses, , solid] = [4, 8, 12, 16, 20].map(o => raw.readUInt32LE(o))
  const end = 28 + points * 6 + count * 2 + solid * poses * 6, body = raw.subarray(0, end), c = forge(body.buffer.slice(body.byteOffset, body.byteOffset + end))
  // si riduce guardando tre pose insieme: ferma, a metà passo e a metà colpo
  const at = new Float32Array(points * 3), extra = new Float32Array(points * 8), look = [Math.min(5, poses - 1), Math.min(21, poses - 1)]
  for (let i = 0; i < points; i++) {
    for (let k = 0; k < 3; k++) { at[i * 3 + k] = c.data[i * 4 + k] / 32767 * c.scale; look.forEach((p, j) => { extra[i * 8 + j * 3 + k] = c.data[(p * points + i) * 4 + k] / 32767 * c.scale }) }
    extra[i * 8 + 6] = c.uv[i * 2] / 4095; extra[i * 8 + 7] = c.uv[i * 2 + 1] / 4095
  }
  const [low] = M.simplifyWithAttributes(Uint32Array.from(c.index.subarray(0, count)), at, 3, extra, 8, [.5, .5, .5, .5, .5, .5, .05, .05], null, 1500 * 3, .02 / M.getScale(at, 3), ['Permissive', 'Prune'])
  const tail = Buffer.alloc(4 + low.length * 2); tail.writeUInt32LE(low.length); low.forEach((v, i) => tail.writeUInt16LE(v, 4 + i * 2))
  const out = gzipSync(Buffer.concat([body, tail]), { level: 9 })
  writeFileSync(file, out); grown += out.length - old.length
  const small = lighter(body, { points, count, poses, solid }, at, extra)
  writeFileSync(new URL(name + '-lo.rdb', dir), small); light += small.length
  console.log(name, count / 3, '→', low.length / 3, 'da lontano;', out.length >> 10, '→', small.length >> 10, 'KB')
}
console.log(done, 'modelli:', before, '→', after, 'facce;', Math.round(grown / 1024), 'KB in più; figure leggere', light >> 10, 'KB')
// come in pack3d.py: la versione segue il contenuto, il browser non tiene modelli vecchi
const h = createHash('sha1'); for (const f of readdirSync(dir).sort()) if (f !== 'indice.json') h.update(readFileSync(new URL(f, dir)))
writeFileSync(new URL('indice.json', dir), JSON.stringify({ ...list, version: h.digest('hex').slice(0, 8) }))
