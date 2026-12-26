/** Dai byte di una figura ai dati pronti per la scheda grafica. Senza dipendenze dallo schermo: gira anche in un worker. */
export const WIDE = 2048
export interface Cast { points: number; poses: number; scale: number; count: number; half: number; low: number; tall: number; uv: Uint16Array<ArrayBuffer>; index: Uint16Array<ArrayBuffer>; data: Int16Array<ArrayBuffer> }

export const gunzip = (packed: BlobPart) => new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()

/** Facce per la maglia ridotta: i punti vicini diventano uno solo. */
function coarse(index: Uint16Array | Uint32Array, at: (i: number, k: number) => number, points: number, cell: number) {
  const seen = new Map<number, number>(), to = new Uint32Array(points)
  for (let i = 0; i < points; i++) {
    const key = (Math.round(at(i, 0) / cell) + 512) * 1048576 + (Math.round(at(i, 1) / cell) + 512) * 1024 + Math.round(at(i, 2) / cell) + 512
    const first = seen.get(key)
    if (first === undefined) { seen.set(key, i); to[i] = i } else to[i] = first
  }
  const out: number[] = []
  for (let i = 0; i < index.length; i += 3) {
    const a = to[index[i]], b = to[index[i + 1]], c = to[index[i + 2]]
    if (a !== b && b !== c && a !== c) out.push(a, b, c)
  }
  return out
}

export function forge(raw: ArrayBuffer): Cast {
  const h = new DataView(raw), points = h.getUint32(4, true), count = h.getUint32(8, true), poses = h.getUint32(12, true), scale = h.getFloat32(16, true), solid = h.getUint32(20, true), steps = h.getUint32(24, true)
  let o = 28
  const uv = new Uint16Array(raw.slice(o, o + points * 4)); o += points * 4
  const weld = new Uint16Array(raw, o, points); o += points * 2
  const index = new Uint16Array(raw, o, count); o += count * 2
  // posizioni: differenze dalla posa prima e dal punto prima, byte bassi e alti separati
  const m = solid * poses, lows = new Uint8Array(raw, o, m * 3), highs = new Uint8Array(raw, o + m * 3, m * 3), at = new Int16Array(m * 3)
  for (let k = 0; k < 3; k++) for (let p = 0, i = k * m; p < poses; p++) for (let v = 0, run = 0; v < solid; v++, i++) {
    const z = lows[i] | highs[i] << 8
    run += (z >>> 1) ^ -(z & 1)
    at[i] = run + (p ? at[i - solid] : 0)
  }
  const n = points * poses, tall = Math.ceil(n / WIDE), data = new Int16Array(WIDE * tall * 4), up = new Float32Array(solid * 3)
  const byte = (v: number) => Math.round((v * .5 + .5) * 255)
  for (let p = 0; p < poses; p++) {
    const X = p * solid, Y = X + m, Z = Y + m
    up.fill(0)
    for (let i = 0; i < count; i += 3) {
      const a = weld[index[i]], b = weld[index[i + 1]], c = weld[index[i + 2]]
      const x1 = at[X + b] - at[X + a], y1 = at[Y + b] - at[Y + a], z1 = at[Z + b] - at[Z + a], x2 = at[X + c] - at[X + a], y2 = at[Y + c] - at[Y + a], z2 = at[Z + c] - at[Z + a]
      const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2
      for (const v of [a, b, c]) { up[v * 3] += nx; up[v * 3 + 1] += ny; up[v * 3 + 2] += nz }
    }
    for (let i = 0; i < points; i++) {
      const v = weld[i], q = (p * points + i) * 4, x = up[v * 3], y = up[v * 3 + 1], z = up[v * 3 + 2], s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
      let e = x / s, f = y / s
      if (z < 0) { const g = (1 - Math.abs(f)) * (e >= 0 ? 1 : -1); f = (1 - Math.abs(e)) * (f >= 0 ? 1 : -1); e = g }
      data[q] = at[X + v] * 32767 / steps; data[q + 1] = at[Y + v] * 32767 / steps; data[q + 2] = at[Z + v] * 32767 / steps
      data[q + 3] = byte(e) * 256 + byte(f) - 32768
    }
  }
  const spot = (i: number, k: number) => data[i * 4 + k] / 32767 * scale
  // in coda può esserci la maglia minima già fatta da tools/riduci3d.mjs
  const end = o + m * 6, few = raw.byteLength > end ? new DataView(raw).getUint32(end, true) : 0
  const some = coarse(index, spot, points, .009), small = few ? new Uint16Array(raw.slice(end + 4, end + 4 + few * 2)) : coarse(index, spot, points, .02)
  const all = new Uint16Array(count + some.length + small.length); all.set(index); all.set(some, count); all.set(small, count + some.length)
  return { points, poses, scale, count, half: some.length, low: small.length, tall, uv, index: all, data }
}
