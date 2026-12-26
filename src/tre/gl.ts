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
export interface Figure extends Model { data: WebGLTexture; skin: WebGLTexture; points: number; poses: number }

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
export async function loadFigure(gl: GL, name: string, buffer: WebGLBuffer, side: number): Promise<Figure> {
  const [raw, skin] = await Promise.all([unpack(name + '.rdb'), picture(name + '.webp', side)])
  const h = new DataView(raw), points = h.getUint32(4, true), count = h.getUint32(8, true), poses = h.getUint32(12, true), scale = h.getFloat32(16, true)
  let o = 20
  const uv = new Uint16Array(raw, o, points * 2); o += points * 4
  const index = new Uint16Array(raw, o, count); o += count * 2; o += (4 - o % 4) % 4
  const n = points * poses, flat = new Int16Array(raw, o, n * 4), tall = Math.ceil(n / WIDE), data = new Int16Array(WIDE * tall * 4)
  for (let k = 0; k < 4; k++) for (let p = 0; p < poses; p++) for (let i = 0; i < points; i++)
    data[(p * points + i) * 4 + k] = flat[(k * poses + p) * points + i] + (p && k < 3 ? flat[k * poses * points + i] : 0)
  const vao = gl.createVertexArray()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0)
  const small = coarse(index, (i, k) => data[i * 4 + k] / 32767 * scale, points, .02)
  const all = new Uint16Array(count + small.length); all.set(index); all.set(small, count)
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
  return { vao, count, type: gl.UNSIGNED_SHORT, low: small.length, lowAt: count * 2, scale, tris: count / 3, data: texture, skin: paint, points, poses }
}
