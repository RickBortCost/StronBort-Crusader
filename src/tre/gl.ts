/** Attrezzi per WebGL2 e caricamento dei modelli scritti da tools/export3d.py ed export3d_men.py. */
export type GL = WebGL2RenderingContext
export interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

export function program(gl: GL, vertex: string, fragment: string): Program {
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, '#version 300 es\nprecision highp float; precision highp int; precision highp isampler2D; precision highp sampler2DArray; precision highp sampler2DShadow;\n' + src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
  const u: Program['u'] = {}
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name
    u[name] = gl.getUniformLocation(p, name)
  }
  return { p, u }
}

declare const __ASSETS__: string
const ROOT = './3d/'
let version = ''
/** Sul telefono la rete cade spesso per un attimo: ogni file si richiede fino a quattro volte. */
async function get<T>(name: string, read: (r: Response) => Promise<T>): Promise<T> {
  for (let turn = 0; ; turn++) try {
    const r = await fetch(`${ROOT}${name}?v=${version}`)
    if (!r.ok) throw new Error(`${name}: ${r.status}`)
    return await read(r)
  } catch (e) {
    if (turn > 2) throw e
    await new Promise(done => setTimeout(done, 400 * 3 ** turn))
  }
}
const unpack = (name: string) => get(name, r => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
export const picture = (name: string, side: number): Promise<ImageBitmap> =>
  get(side > 512 ? name : name.replace('.webp', '-lo.webp'), async r => createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
export async function catalogue() {
  const list = await (await fetch(`${ROOT}indice.json?v=${__ASSETS__}`)).json() as { version: string; sheets: { file: string; cut?: boolean }[]; models: string[]; men: string[] }
  version = list.version
  return list
}

/** Quanti numeri per ogni esemplare. */
export const PER = 8
export interface Model { vao: WebGLVertexArrayObject; count: number; type: number; /** Maglia ridotta, per le ombre e da lontano. */ low: number; lowAt: number; scale: number; tris: number }
export interface Figure extends Model { data: WebGLTexture; skin: WebGLTexture; /** Rilievo e ruvidezza. */ ridge: WebGLTexture; /** Maglia di mezza distanza. */ half: number; halfAt: number; points: number; poses: number }

/** Le due serie di attributi per esemplare: posizione e verso, poi altri quattro numeri a scelta. */
export function instanced(gl: GL, vao: WebGLVertexArrayObject, buffer: WebGLBuffer, first: number, sets: number) {
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  for (let i = 0; i < sets; i++) {
    gl.enableVertexAttribArray(first + i)
    gl.vertexAttribPointer(first + i, 4, gl.FLOAT, false, sets * 16, i * 16)
    gl.vertexAttribDivisor(first + i, 1)
  }
}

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

export async function loadModel(gl: GL, name: string, buffer: WebGLBuffer): Promise<Model> {
  const raw = await unpack(name + '.rdb'), h = new DataView(raw), points = h.getUint32(4, true), count = h.getUint32(8, true), big = h.getUint32(12, true), scale = h.getFloat32(16, true)
  const vao = gl.createVertexArray()!, body = new Uint8Array(raw, 20, points * 20)
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, body, gl.STATIC_DRAW)
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i)
  gl.vertexAttribPointer(0, 3, gl.SHORT, true, 20, 0)
  gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 20, 6)
  gl.vertexAttribPointer(2, 4, gl.BYTE, false, 20, 8)
  gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, false, 20, 12)
  gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 20, 16)
  const start = 20 + points * 20, part = raw.slice(start, start + count * (big ? 4 : 2)), index = big ? new Uint32Array(part) : new Uint16Array(part)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
  instanced(gl, vao, buffer, 5, 2)
  gl.bindVertexArray(null)
  return { vao, count, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, low: count, lowAt: 0, scale, tris: count / 3 }
}

export const WIDE = 2048
/** Rilievo e ruvidezza arrivano uno sopra l'altro in una sola immagine grigia, che così resta nitida: qui tornano affiancati. */
async function relief(name: string, side: number) {
  const im = await picture(name + '_n.webp', side), w = im.width
  const c = document.createElement('canvas'); c.width = w; c.height = w * 3
  const pen = c.getContext('2d', { willReadFrequently: true })!; pen.drawImage(im, 0, 0); im.close()
  const from = pen.getImageData(0, 0, w, w * 3).data, out = new Uint8Array(w * w * 4), n = w * w * 4
  for (let i = 0; i < n; i += 4) { out[i] = from[i]; out[i + 1] = from[i + n]; out[i + 2] = from[i + n * 2]; out[i + 3] = 255 }
  c.width = c.height = 0
  return { w, out }
}
export async function loadFigure(gl: GL, name: string, buffer: WebGLBuffer, side: number): Promise<Figure> {
  const [raw, skin, bump] = await Promise.all([unpack(name + '.rdb'), picture(name + '.webp', side), relief(name, side)])
  const h = new DataView(raw), points = h.getUint32(4, true), count = h.getUint32(8, true), poses = h.getUint32(12, true), scale = h.getFloat32(16, true), solid = h.getUint32(20, true), steps = h.getUint32(24, true)
  let o = 28
  const uv = new Uint16Array(raw, o, points * 2); o += points * 4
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
  const vao = gl.createVertexArray()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0)
  const spot = (i: number, k: number) => data[i * 4 + k] / 32767 * scale
  const some = coarse(index, spot, points, .009), small = coarse(index, spot, points, .02)
  const all = new Uint16Array(count + some.length + small.length); all.set(index); all.set(some, count); all.set(small, count + some.length)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW)
  instanced(gl, vao, buffer, 5, 3)
  gl.bindVertexArray(null)
  const texture = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16I, WIDE, tall, 0, gl.RGBA_INTEGER, gl.SHORT, data)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  const paint = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, paint)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, skin)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  const ridge = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, ridge)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bump.w, bump.w, 0, gl.RGBA, gl.UNSIGNED_BYTE, bump.out)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  return { vao, count, type: gl.UNSIGNED_SHORT, low: small.length, lowAt: (count + some.length) * 2, half: some.length, halfAt: count * 2, scale, tris: count / 3, data: texture, skin: paint, ridge, points, poses }
}
