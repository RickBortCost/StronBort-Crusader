/** Gli edifici come viaggiano in rete: gli stessi punti e le stesse facce, bit per bit, scritti in modo che si comprimano di più.
    I punti seguono l'ordine in cui le facce li usano; di ogni numero si scrive la differenza dal precedente, byte bassi e alti separati. */
const HEAD = 24, STRIDE = 20
/** Dentro a un punto: gli interi a due byte, poi quelli a un byte (vedi loadModel in gl.ts). */
const WORDS = [0, 2, 4, 6, 12, 14], BYTES = [8, 9, 10, 11, 16, 17, 18, 19]
const zig = (v: number) => (v << 1 ^ v >> 31) >>> 0, zag = (v: number) => (v >>> 1) ^ -(v & 1)

/** Punti, facce, facce da lontano: il formato sciolto (RDB3). */
export interface Mesh { points: number; scale: number; body: Uint8Array; index: Uint32Array; low: Uint32Array }

export function loose(raw: ArrayBuffer): Mesh {
  const h = new DataView(raw), points = h.getUint32(4, true), count = h.getUint32(8, true), big = h.getUint32(12, true), start = 20 + points * STRIDE, end = start + count * (big ? 4 : 2)
  const list = (at: number, n: number) => Uint32Array.from(big ? new Uint32Array(raw.slice(at, at + n * 4)) : new Uint16Array(raw.slice(at, at + n * 2)))
  const few = raw.byteLength > end ? h.getUint32(end, true) : 0
  return { points, scale: h.getFloat32(16, true), body: new Uint8Array(raw, 20, points * STRIDE), index: list(start, count), low: list(end + 4, few) }
}

export function knit(m: Mesh): Uint8Array<ArrayBuffer> {
  const { points, index, low, body } = m, to = new Int32Array(points).fill(-1), old: number[] = []
  for (const list of [index, low]) for (const v of list) if (to[v] < 0) { to[v] = old.length; old.push(v) }
  const n = old.length, c = index.length, f = low.length, out = new Uint8Array(HEAD + (c + f) * 3 + n * STRIDE), h = new DataView(out.buffer)
  out.set([82, 68, 66, 52]); h.setUint32(4, n, true); h.setUint32(8, c, true); h.setUint32(12, 0, true); h.setFloat32(16, m.scale, true); h.setUint32(20, f, true)
  let o = HEAD
  const put = (k: number, wide: number, at: number, v: number) => { for (let b = 0; b < wide; b++) out[o + b * k + at] = v >>> b * 8 & 255 }
  let top = 0
  index.forEach((v, i) => { const k = to[v]; put(c, 3, i, top - k); if (k === top) top++ })
  o += c * 3
  let last = 0
  low.forEach((v, i) => { put(f, 3, i, zig(to[v] - last)); last = to[v] })
  o += f * 3
  const at = new DataView(body.buffer, body.byteOffset, body.byteLength)
  for (const w of WORDS) { let q = 0; old.forEach((v, i) => { const k = at.getInt16(v * STRIDE + w, true); put(n, 2, i, zig((k - q) << 16 >> 16)); q = k }); o += n * 2 }
  for (const w of BYTES) { let q = 0; old.forEach((v, i) => { const k = body[v * STRIDE + w]; put(n, 1, i, zig((k - q) << 24 >> 24)); q = k }); o += n }
  return out
}

export function unknit(raw: ArrayBuffer): Mesh {
  const src = new Uint8Array(raw), h = new DataView(raw)
  if (src[3] !== 52) return loose(raw)       // gli alberi e i modelli appena esportati sono ancora sciolti
  const points = h.getUint32(4, true), c = h.getUint32(8, true), f = h.getUint32(20, true), index = new Uint32Array(c), low = new Uint32Array(f), body = new Uint8Array(points * STRIDE)
  let o = HEAD, top = 0, last = 0
  for (let i = 0; i < c; i++) { const d = src[o + i] | src[o + c + i] << 8 | src[o + 2 * c + i] << 16; index[i] = top - d; if (!d) top++ }
  o += c * 3
  for (let i = 0; i < f; i++) low[i] = last += zag(src[o + i] | src[o + f + i] << 8 | src[o + 2 * f + i] << 16)
  o += f * 3
  for (const w of WORDS) {
    for (let i = 0, q = 0, p = w; i < points; i++, p += STRIDE) { q += zag(src[o + i] | src[o + points + i] << 8); body[p] = q & 255; body[p + 1] = q >> 8 & 255 }
    o += points * 2
  }
  for (const w of BYTES) {
    for (let i = 0, q = 0, p = w; i < points; i++, p += STRIDE) body[p] = q += zag(src[o + i])
    o += points
  }
  return { points, scale: h.getFloat32(16, true), body, index, low }
}

/** Le facce una per una, con tutti i dati dei loro vertici: due modelli uguali danno gli stessi byte. */
export function spread(m: Mesh, list = m.index) {
  const out = new Uint8Array(list.length * STRIDE)
  list.forEach((v, i) => out.set(m.body.subarray(v * STRIDE, v * STRIDE + STRIDE), i * STRIDE))
  return out
}
