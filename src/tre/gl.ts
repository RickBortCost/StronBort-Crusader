/** Attrezzi per WebGL2 e caricamento dei modelli scritti da tools/export3d.py ed export3d_men.py. */
import { unknit } from './knit'
import { marked } from '../mark'
import { Cast, forge, gunzip, WIDE } from './forge'
import type { Squeezer } from './squeeze'

export type GL = WebGL2RenderingContext
export interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp isampler2D; precision highp sampler2DArray; precision highp sampler2DShadow;\n'
function start(gl: GL, vertex: string, fragment: string) {
  const p = gl.createProgram()!, parts = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, src]) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, HEAD + src); gl.compileShader(s); gl.attachShader(p, s)
    return s
  })
  gl.linkProgram(p)
  return { p, parts }
}
function finish(gl: GL, { p, parts }: ReturnType<typeof start>): Program {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map(s => gl.getShaderInfoLog(s)).join('') + gl.getProgramInfoLog(p))
  parts.forEach(s => gl.deleteShader(s))
  const u: Program['u'] = {}
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name
    u[name] = gl.getUniformLocation(p, name)
  }
  return { p, u }
}
export const program = (gl: GL, vertex: string, fragment: string) => finish(gl, start(gl, vertex, fragment))
/** Molti programmi insieme: la scheda li prepara in parallelo e intanto il menu risponde. */
export async function programs<K extends string>(gl: GL, list: Record<K, [string, string]>): Promise<Record<K, Program>> {
  const begun = (Object.entries(list) as [K, [string, string]][]).map(([k, [v, f]]) => [k, start(gl, v, f)] as const), side = gl.getExtension('KHR_parallel_shader_compile')
  if (side) while (!gl.isContextLost() && begun.some(([, b]) => !gl.getProgramParameter(b.p, side.COMPLETION_STATUS_KHR))) await new Promise(r => setTimeout(r, 12))
  return Object.fromEntries(begun.map(([k, b]) => [k, finish(gl, b)])) as Record<K, Program>
}

/** Sul telefono la rete cade spesso per un attimo: ogni file si richiede fino a quattro volte. */
async function get<T>(name: string, read: (r: Response) => Promise<T>): Promise<T> {
  for (let turn = 0; ; turn++) try {
    const r = await fetch(marked(`3d/${name}`))
    if (!r.ok) throw new Error(`${name}: ${r.status}`)
    return await read(r)
  } catch (e) {
    if (turn > 2) throw e
    await new Promise(done => setTimeout(done, 400 * 3 ** turn))
  }
}
const unpack = (name: string) => get(name, async r => gunzip(await r.arrayBuffer()))
/** `tall`: quante immagini una sull'altra. Sotto i 512 punti si riduce qui: serve dove la scheda non comprime. */
export const picture = (name: string, side: number, tall = 1): Promise<ImageBitmap> =>
  get(side > 512 ? name : name.replace('.webp', '-lo.webp'), async r => createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...side < 512 && { resizeWidth: side, resizeHeight: side * tall, resizeQuality: 'medium' } }))
export async function catalogue() {
  const list = await (await fetch(marked('3d/indice.json'))).json() as { sheets: { file: string; cut?: boolean }[]; models: string[]; men: string[]; /** Gli organi mobili di ogni modello. */ moves?: Record<string, number[][]> }
  return list
}

/** Quanti numeri per ogni esemplare. */
export const PER = 8
export interface Model { vao: WebGLVertexArrayObject; count: number; type: number; /** Maglia ridotta, per le ombre e da lontano. */ low: number; lowAt: number; scale: number; tris: number }
export interface Figure extends Model { /** Vertici e facce, suoi soltanto. */ own: WebGLBuffer[]; /** Quanto occupa sulla scheda. */ bytes: number; data: WebGLTexture; skin: WebGLTexture; /** Rilievo e ruvidezza. */ ridge: WebGLTexture; /** Maglia di mezza distanza. */ half: number; halfAt: number; points: number; poses: number; /** Ha meno facce: basta finché non ci si avvicina. */ light: boolean }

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

export async function loadModel(gl: GL, name: string, buffer: WebGLBuffer): Promise<Model> {
  const { points, scale, body, index: whole, low } = unknit(await unpack(name + '.rdb')), count = whole.length, few = low.length, big = points > 65535
  const vao = gl.createVertexArray()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, body as Uint8Array<ArrayBuffer>, gl.STATIC_DRAW)
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i)
  gl.vertexAttribPointer(0, 3, gl.SHORT, true, 20, 0)
  gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 20, 6)
  gl.vertexAttribPointer(2, 4, gl.BYTE, false, 20, 8)
  gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, false, 20, 12)
  gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 20, 16)
  // dopo la maglia intera quella ridotta, fatta da tools/riduci3d.mjs
  const wide = big ? 4 : 2, index = new (big ? Uint32Array : Uint16Array)(count + few)
  index.set(whole); index.set(low, count)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
  instanced(gl, vao, buffer, 5, 2)
  gl.bindVertexArray(null)
  return { vao, count, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, low: few || count, lowAt: few ? count * wide : 0, scale, tris: count / 3 }
}

let smith: Worker | null = null, broken = false, turn = 0
const jobs = new Map<number, { packed: ArrayBuffer; ok: (c: Cast) => void; no: (e: unknown) => void }>()
const here = (packed: ArrayBuffer) => gunzip(packed).then(forge)
/** Pose e normali si calcolano in un worker, così il gioco non si ferma; se non parte, si fa qui. */
function cast(packed: ArrayBuffer): Promise<Cast> {
  if (broken || typeof Worker === 'undefined') return here(packed)
  if (!smith) {
    smith = new Worker(new URL('./forge.worker.ts', import.meta.url), { type: 'module' })
    smith.onmessage = (e: MessageEvent<{ id: number; cast?: Cast }>) => {
      const job = jobs.get(e.data.id); jobs.delete(e.data.id)
      if (job) e.data.cast ? job.ok(e.data.cast) : here(job.packed).then(job.ok, job.no)
    }
    smith.onerror = () => { broken = true; for (const j of jobs.values()) here(j.packed).then(j.ok, j.no); jobs.clear() }
  }
  return new Promise((ok, no) => { const id = ++turn; jobs.set(id, { packed, ok, no }); smith!.postMessage({ id, packed }) })
}
export async function loadFigure(gl: GL, name: string, buffer: WebGLBuffer, side: number, squeeze: Squeezer, light = false): Promise<Figure> {
  const [{ points, poses, scale, count, half, low, tall, uv, index, data }, face, bump] = await Promise.all([get(name + (light ? '-lo.rdb' : '.rdb'), r => r.arrayBuffer()).then(cast), picture(name + '.webp', side), picture(name + '_n.webp', side, 3)])
  const vao = gl.createVertexArray()!
  gl.bindVertexArray(vao)
  const own = [gl.createBuffer()!, gl.createBuffer()!]
  gl.bindBuffer(gl.ARRAY_BUFFER, own[0]); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, own[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
  instanced(gl, vao, buffer, 5, 3)
  gl.bindVertexArray(null)
  const texture = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16I, WIDE, tall, 0, gl.RGBA_INTEGER, gl.SHORT, data)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  // rilievo e ruvidezza arrivano uno sopra l'altro in una sola immagine grigia, che così resta nitida
  const skin = squeeze.flat(face, true), ridge = squeeze.flat(bump, false, true)
  face.close(); bump.close()
  return { vao, count, type: gl.UNSIGNED_SHORT, low, lowAt: (count + half) * 2, half, halfAt: count * 2, scale, tris: count / 3, data: texture, skin, ridge, points, poses, light, own, bytes: data.byteLength + uv.byteLength + index.byteLength + side * side * 4 / 3 * 2 * (squeeze.name === 'intere' ? 4 : 1) }
}
/** Una figura che non serve più lascia tutta la sua memoria. */
export function dropFigure(gl: GL, m: Figure) {
  gl.deleteVertexArray(m.vao)
  for (const b of m.own) gl.deleteBuffer(b)
  for (const t of [m.data, m.skin, m.ridge]) gl.deleteTexture(t)
}
