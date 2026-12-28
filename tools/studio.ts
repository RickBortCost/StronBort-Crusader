/**
 * Lo studio: ritrae i modelli della vista 3D nell'inquadratura fissa della vista 2D, per i fogli dei disegni e le icone.
 * Così le tre immagini di un edificio o di un guerriero coincidono. Lo guida tools/studio.cjs; non entra nel gioco.
 */
import { hash } from '../src/draw'
import { LIFT, lookFrom, M4, multiply } from '../src/tre/eye'
import { catalogue, Figure, GL, loadFigure, loadModel, Model, picture, program } from '../src/tre/gl'
import * as S from '../src/tre/shaders'
import { createSqueezer } from '../src/tre/squeeze'

export interface Shot {
  name: string; /** Modello fermo, o figura in posa: da una posa all'altra, quanto tra le due. */ model?: string; figure?: string; a?: number; b?: number; f?: number; turn?: number; scale?: number
  /** Punti d'immagine per pixel della vista 2D. */ res: number; /** Metà lato e altezza dell'inquadratura, in pixel della vista 2D. */ wide: number; high: number; deep?: number
  /** Il momento degli organi mobili: secondi di lavoro, o quanto è aperto. */ time?: number; /** Verso di un modello con organi mobili. */ heading?: number
  bare?: boolean; /** Dove lo si mette: cambia l'intonaco. */ seed?: number; /** Verso e altezza dello sguardo, se non quelli del gioco. */ yaw?: number; pitch?: number; owner?: number; /** Statura, per provare barbe e corporature. */ tall?: number
  /** Altri modelli accanto: nome, x, z. */ beside?: [string, number, number][]
}
const canvas = document.createElement('canvas'), gl: GL = canvas.getContext('webgl2', { antialias: false, alpha: true })!
if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('niente tele a virgola mobile')
gl.getExtension('OES_texture_float_linear')

const raw = (s: string) => s
  .replace('float d = smoothstep(far.x, far.y, length(eye.xz - vAt.xz));', 'if (side > 0.) return vec4(c, 1.); float d = 0.;')
  .replace(/s = lit\(\) \* \(1\. - \.34[^;]+;/, 's = lit();')
const SUN = [-.45, 1, .62], norm = (v: number[]) => v.map(x => x / Math.hypot(...v))
const DAY = { sun: [2.5, 2.2, 1.78], sky: [.49, .6, .84], earth: [.33, .295, .26] }
const SHADOW = 2048, ZOOM = 1

const P = {
  model: program(gl, S.STATIC_V, '#define FINE\n' + raw(S.STATIC_F)), figure: program(gl, S.FIGURE_V, raw(S.FIGURE_F)),
  modelShadow: program(gl, S.STATIC_SHADOW_V, S.STATIC_SHADOW_F), figureShadow: program(gl, S.FIGURE_SHADOW_V, S.EMPTY_F),
  floor: program(gl, 'uniform mat4 vp, sun; uniform vec4 spot; out vec4 vSun; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vec3 w = vec3(p.x * spot.w + spot.x, spot.y, p.y * spot.w + spot.z); vSun = sun * vec4(w, 1); gl_Position = vp * vec4(w, 1); }',
    `in vec4 vSun; uniform sampler2DShadow shadows; uniform float weight; out vec4 colour; void main() { vec3 p = vSun.xyz * .5 + .5; float d = 1.5 / ${SHADOW}., s = 0.; for (int i = 0; i < 9; i++) s += texture(shadows, vec3(p.xy + (vec2(i % 3, i / 3) - 1.) * d, p.z)); colour = vec4(0, 0, 0, weight * .68 * (1. - s / 9.)); }`),
  add: program(gl, S.FULL_V, 'uniform sampler2D image; out vec4 colour; void main() { colour = texelFetch(image, ivec2(gl_FragCoord.xy), 0); }'),
  // resa finale: la stessa curva del gioco; l'ombra a terra da luce mancante a nero trasparente
  last: program(gl, S.FULL_V, `uniform sampler2D image; uniform float bright; out vec4 colour;
vec3 tone(vec3 c) { c *= .92 * bright; return pow(clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.), vec3(1. / 2.2)); }
void main() { ivec2 o = ivec2(gl_FragCoord.xy) * ${ZOOM}; vec4 sum = vec4(0);
  for (int j = 0; j < ${ZOOM}; j++) for (int i = 0; i < ${ZOOM}; i++) { vec4 t = texelFetch(image, o + ivec2(i, j), 0); float a = clamp(t.a, 0., 1.); vec3 c = tone(t.rgb / max(a, .01)); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .86); sum += vec4(c * a, a); }
  sum /= ${ZOOM * ZOOM}.; colour = vec4(sum.rgb / max(sum.a, .001), sum.a); }`),
}
const none = gl.createVertexArray()!, stream = gl.createBuffer()!, squeeze = createSqueezer(gl)
const unit = (i: number, kind: number, t: WebGLTexture | null) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind, t) }
function flat(filter: number, wrap: number = gl.CLAMP_TO_EDGE) {
  const t = gl.createTexture()!; unit(8, gl.TEXTURE_2D, t)
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap)
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter)
  return t
}
const black = flat(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
const grain = flat(gl.LINEAR, gl.REPEAT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(65536).map((_, i) => hash(i & 255, i >> 8, 91) * 256))
const depth = flat(gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
const dim = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, dim); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE)

let W = 0, H = 0, tela: WebGLFramebuffer, one: WebGLFramebuffer, sum: WebGLFramebuffer, end: WebGLFramebuffer, tOne: WebGLTexture, tSum: WebGLTexture, trash: (() => void)[] = []
function fit(w: number, h: number) {
  if (w === W && h === H) return
  trash.forEach(f => f()); trash = []; W = w; H = h
  const frame = (t: WebGLTexture) => { const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); trash.push(() => { gl.deleteFramebuffer(f); gl.deleteTexture(t) }); return f }
  const make = (kind: number, a: number, b: number) => { const t = flat(gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, a, b); return t }
  one = frame(tOne = make(gl.RGBA16F, w * ZOOM, h * ZOOM)); sum = frame(tSum = make(gl.RGBA16F, w * ZOOM, h * ZOOM)); end = frame(make(gl.RGBA8, w, h))
  tela = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, tela)
  for (const [kind, where] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
    const b = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorage(gl.RENDERBUFFER, kind, w * ZOOM, h * ZOOM); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, b)
    trash.push(() => gl.deleteRenderbuffer(b))
  }
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('tela incompleta')
  const f = tela; trash.push(() => gl.deleteFramebuffer(f))
}

let sheets: WebGLTexture, moves: Record<string, number[][]> = {}
const models = new Map<string, Promise<Model>>(), men = new Map<string, Promise<Figure>>()
async function start() {
  const list = await catalogue(); moves = list.moves ?? {}
  const heap = squeeze.pile(1024, list.sheets.length)
  await Promise.all(list.sheets.map(async (s, i) => { const im = await picture(s.file, 1024); heap.lay(i, im); im.close() }))
  heap.finish(); sheets = heap.texture
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheets); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
}
const once = <T>(m: Map<string, Promise<T>>, k: string, f: () => Promise<T>) => { if (!m.has(k)) m.set(k, f()); return m.get(k)! }

/** I lumi: il sole sbavato e la volta del cielo, ognuno con la sua ombra. Il primo giro porta anche la luce diffusa che resta. */
function lamps(rich: boolean) {
  const suns = rich ? 8 : 4, dome = rich ? 24 : 8, out: { way: number[]; colour: number[]; floor: number }[] = []
  const s = norm(SUN), r = norm([s[2], 0, -s[0]]), u = [s[1] * r[2] - s[2] * r[1], s[2] * r[0] - s[0] * r[2], s[0] * r[1] - s[1] * r[0]]
  for (let i = 0; i < suns; i++) { const a = i * 2.4, k = .035 * Math.sqrt((i + .5) / suns); out.push({ way: norm(s.map((v, j) => v + (r[j] * Math.cos(a) + u[j] * Math.sin(a)) * k)), colour: DAY.sun.map(v => v / suns), floor: .74 / suns }) }
  let all = 0; const ring = []
  for (let i = 0; i < dome; i++) { const y = .12 + .86 * (i + .5) / dome, a = i * 2.39996 + .4, k = Math.sqrt(1 - y * y); ring.push([Math.cos(a) * k, y, Math.sin(a) * k]); all += y }
  for (const way of ring) out.push({ way, colour: DAY.sky.map(v => v * .75 * 2 / dome), floor: .26 * way[1] / all })
  return out
}

const at = (p: { p: WebGLProgram }, name: string) => gl.getUniformLocation(p.p, name)
async function shoot(o: Shot): Promise<{ w: number; h: number; ox: number; oy: number; bits: Uint8ClampedArray<ArrayBuffer> } | null> {
  const k = o.res, w = Math.ceil(o.wide * 2 * k / 2) * 2, h = Math.ceil((o.high + (o.deep ?? o.wide / 2)) * k / 2) * 2, ox = w / 2, oy = Math.round(o.high * k)
  fit(w, h)
  const things: { m: Model; name: string; fig?: Figure; data: Float32Array; at: number }[] = []
  const X = (o.seed ?? 0) * 8, Z = (o.seed ?? 0) * 5
  const stand = async (name: string, x: number, z: number) => things.push({ m: await once(models, name, () => loadModel(gl, name, stream)), name, data: new Float32Array([X + x, 0, Z + z, o.time ?? o.turn ?? 0, o.scale ?? 1, 0, 0, o.heading === undefined ? 1 : 2 + (o.heading % 6.28318)]), at: 0 })
  if (o.model) await stand(o.model, 0, 0)
  for (const [n, x, z] of o.beside ?? []) await stand(n, x, z)
  if (o.figure) { const m = await once(men, o.figure, () => loadFigure(gl, o.figure!, stream, 1024, squeeze)); things.push({ m, name: o.figure, fig: m, data: new Float32Array([X, 0, Z, o.turn ?? 0, Math.min(o.a ?? 0, m.poses - 1), Math.min(o.b ?? o.a ?? 0, m.poses - 1), o.f ?? 0, o.scale ?? .95, 0, 1, 0, o.owner ?? (o.figure.startsWith('popolo') ? -1 : 0)]), at: 0 }) }
  let total = 0; for (const t of things) { t.at = total * 4; total += t.data.length }
  const all = new Float32Array(total); for (const t of things) all.set(t.data, t.at / 4)
  gl.bindBuffer(gl.ARRAY_BUFFER, stream); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STREAM_DRAW)

  // sguardo dimetrico della vista 2D, senza prospettiva
  const yaw = o.yaw ?? Math.PI / 4, pitch = o.pitch ?? Math.PI / 6, cp = Math.cos(pitch), sp = Math.sin(pitch), s = Math.sin(yaw), c = Math.cos(yaw)
  const ahead = [-s * cp, -sp, -c * cp], right = [c, 0, -s], up = [-s * sp, cp, -c * sp], unitPx = LIFT / Math.cos(Math.PI / 6) * k
  const far = 60, eye = [X, 0, Z].map((v, i) => v - ahead[i] * far)
  // a ogni lume l'inquadratura si sposta di una frazione di punto: sommati, i bordi vengono lisci
  const view = (dx: number, dy: number) => multiply(new Float32Array([2 * unitPx / w, 0, 0, 0, 0, 2 * unitPx / h, 0, 0, 0, 0, -1 / far, 0, 2 * (ox + dx) / w - 1, 1 - 2 * (oy + dy) / h, -1 + 1, 1]) as M4, lookFrom([X, 0, Z], right, up, ahead))
  const R = Math.max(1.2, Math.min(9, o.wide / 24)), mid = [X + (o.model ? .6 : 0), R * .4, Z + (o.model ? .6 : 0)]
  const lights = lamps(!!o.model)

  gl.bindFramebuffer(gl.FRAMEBUFFER, sum); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
  unit(0, gl.TEXTURE_2D_ARRAY, sheets); unit(1, gl.TEXTURE_2D, depth); unit(2, gl.TEXTURE_2D, black); unit(3, gl.TEXTURE_2D, grain)
  const draw = (still: typeof P.model, moving: typeof P.model, set: (p: typeof P.model) => void) => {
    for (const t of things) {
      const p = t.fig ? moving : still; gl.useProgram(p.p); set(p)
      gl.uniform1f(p.u.scale, t.m.scale); gl.uniform1f(p.u.cut, 99); gl.uniform1i(p.u.sheets, 0)
      const rows = moves[t.name]
      if (!t.fig) gl.uniform1i(p.u.moves, rows?.length ?? 0)
      rows?.forEach(([kind, x, y, z, a, b, c, amount, rate, phase, pause], i) => { gl.uniform4f(at(p, `pivot[${i}]`), x, y, z, kind); gl.uniform4f(at(p, `hinge[${i}]`), a, b, c, amount); gl.uniform4f(at(p, `pace[${i}]`), rate, phase, pause, 0) })
      if (t.fig) { unit(4, gl.TEXTURE_2D, t.fig.data); unit(5, gl.TEXTURE_2D, t.fig.skin); unit(6, gl.TEXTURE_2D, t.fig.ridge); gl.uniform1i(p.u.poses, 4); gl.uniform1i(p.u.skin, 5); gl.uniform1i(p.u.ridge, 6); gl.uniform1i(p.u.points, t.fig.points); gl.uniform1f(p.u.tall, o.tall ?? 0); gl.uniform1f(p.u.robe, +/donna/.test(o.figure!)) }
      gl.uniform1f(p.u.wear, /^(pino|quercia|palma|cesp|canna|cane|cerv|cinghi|lup|aquila|fiori|tronco|sass|rocc?ia|masso|cava|erba)/.test(t.name) ? 0 : t.name.startsWith('casa') ? 1 : .5)
      gl.bindVertexArray(t.m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, stream)
      for (let i = 0; i < t.data.length / 4; i++) gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, t.data.length * 4, t.at + i * 16)
      gl.drawElementsInstanced(gl.TRIANGLES, t.m.count, t.m.type, 0, 1)
    }
  }
  const watch = norm(ahead.map(v => -v))
  lights.forEach((l, i) => {
    const vp = view((i * .7549) % 1 - .5, (i * .5698) % 1 - .5)
    const f = l.way.map(v => -v), r = Math.abs(l.way[1]) > .999 ? [1, 0, 0] : norm([l.way[2], 0, -l.way[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    const sun = multiply(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / 30, 0, 0, 0, -1, 1]) as M4, lookFrom(mid.map((v, j) => v - f[j] * 30), r, u, f))
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, dim); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.8, 4)
    unit(1, gl.TEXTURE_2D, null)
    draw(P.modelShadow, P.figureShadow, p => { gl.uniformMatrix4fv(p.u.sun, false, sun); gl.uniform3fv(p.u.watch, l.way); gl.uniform2f(p.u.lite, 2, 1e6); gl.uniform3fv(p.u.eye, eye) })
    gl.disable(gl.POLYGON_OFFSET_FILL); unit(1, gl.TEXTURE_2D, depth)
    gl.bindFramebuffer(gl.FRAMEBUFFER, tela); gl.viewport(0, 0, w * ZOOM, h * ZOOM); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    // la luce diffusa si somma una volta sola, l'opacità a quote uguali
    const rest = i ? [0, 0, 0] : DAY.sky.map(v => v * .4), low = i ? [0, 0, 0] : DAY.earth
    draw(P.model, P.figure, p => {
      gl.uniformMatrix4fv(p.u.vp, false, vp); gl.uniformMatrix4fv(p.u.sun, false, sun); gl.uniform3fv(p.u.eye, eye); gl.uniform3fv(p.u.toSun, l.way); gl.uniform3fv(p.u.sunColour, l.colour); gl.uniform3fv(p.u.skyColour, rest); gl.uniform3fv(p.u.earthColour, low)
      // 0: l'azzurro che il gioco tinge (KEY in src/mark.ts), poi i colori dei tre popoli per le icone
      if (p.u['dyes[0]']) gl.uniform3fv(p.u['dyes[0]'], new Float32Array([.02, .07, .62, .3, .012, .014, .03, .1, .07, .3, .13, .02, ...Array(12).fill(.2)]))
      gl.uniform2f(p.u.far, 1e5, 2e5); gl.uniform1f(p.u.side, 256); gl.uniform1i(p.u.shadows, 1); gl.uniform1i(p.u.lamps, 2); gl.uniform1i(p.u.cover, 2); gl.uniform1i(p.u.veil, 2); gl.uniform1i(p.u.grain, 3)
      gl.uniform3fv(p.u.watch, watch); gl.uniform2f(p.u.lite, .5, 1e6); gl.uniform1f(p.u.soft, .5); gl.uniform1f(p.u.mossy, 1)
    })
    gl.colorMask(true, true, true, true)
    if (!o.bare) {
      gl.useProgram(P.floor.p); gl.uniformMatrix4fv(P.floor.u.vp, false, vp); gl.uniformMatrix4fv(P.floor.u.sun, false, sun); gl.uniform4f(P.floor.u.spot, mid[0], -.004, mid[2], R * .98); gl.uniform1i(P.floor.u.shadows, 1); gl.uniform1f(P.floor.u.weight, l.floor * lights.length)
      gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tela); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, one); gl.blitFramebuffer(0, 0, w * ZOOM, h * ZOOM, 0, 0, w * ZOOM, h * ZOOM, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, sum); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendColor(1, 1, 1, 1 / lights.length); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.CONSTANT_ALPHA, gl.ONE)
    gl.useProgram(P.add.p); unit(7, gl.TEXTURE_2D, tOne); gl.uniform1i(P.add.u.image, 7); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND)
  })
  gl.bindFramebuffer(gl.FRAMEBUFFER, end); gl.viewport(0, 0, w, h); gl.useProgram(P.last.p); unit(7, gl.TEXTURE_2D, tSum); gl.uniform1i(P.last.u.image, 7); gl.uniform1f(P.last.u.bright, 1.12); gl.drawArrays(gl.TRIANGLES, 0, 3)
  const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
  const e = gl.getError(); if (e) throw new Error('GL ' + e)
  // si ritaglia al pieno, capovolgendo le righe
  let x0 = w, x1 = -1, y0 = h, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[((h - 1 - y) * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return null
  if (!x0 || !y0 || x1 === w - 1 || y1 === h - 1) console.warn('TAGLIATO', o.name, x0, y0, w - 1 - x1, h - 1 - y1)
  const nw = x1 - x0 + 1, nh = y1 - y0 + 1, bits = new Uint8ClampedArray(nw * nh * 4)
  for (let y = 0; y < nh; y++) bits.set(px.subarray(((h - 1 - y - y0) * w + x0) * 4, ((h - 1 - y - y0) * w + x0 + nw) * 4), y * nw * 4)
  return { w: nw, h: nh, ox: ox - x0, oy: oy - y0, bits }
}

const table = document.createElement('canvas'), pen = table.getContext('2d')!
const ready = start()
Object.assign(window, { ritrai: async (o: Shot) => {
  await ready
  const r = await shoot(o)
  if (!r) return null
  table.width = r.w; table.height = r.h; pen.putImageData(new ImageData(r.bits, r.w, r.h), 0, 0)
  return { w: r.w, h: r.h, ox: r.ox, oy: r.oy, png: table.toDataURL('image/png').slice(22) }
} })
