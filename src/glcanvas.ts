/**
 * Il sottoinsieme di CanvasRenderingContext2D che il gioco usa, disegnato con WebGL2 a lotti.
 * Sprite, riquadri di terreno e figure piene finiscono nello stesso buffer, nell'ordine di disegno.
 */
import type { C } from './draw'
import { KEY } from './mark'

const UNITS = 16, STRIDE = 9, MAX = 6 * 12000
type Colour = [number, number, number, number]
type Source = HTMLImageElement | HTMLCanvasElement

const VERTEX = `#version 300 es
in vec2 pos; in vec2 uv; in vec4 colour; in float unit;
uniform vec2 size;
out vec2 vUv; out vec4 vColour; flat out int vUnit;
void main() {
  vUv = uv; vColour = colour; vUnit = int(unit);
  gl_Position = vec4(pos / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`
const FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vUv; in vec4 vColour; flat in int vUnit;
uniform sampler2D tex[${UNITS}];
out vec4 out_;
void main() {
  vec4 t = vec4(1); int unit = vUnit % 16;
  ${Array.from({ length: UNITS }, (_, i) => `if (unit == ${i}) t = texture(tex[${i}], vUv); else`).join(' ')} {}
  // figure: la stoffa del signore è azzurra nei fogli e prende qui il colore di chi comanda (come dyed() in sprites.ts)
  if (vUnit >= 16) {
    float k = smoothstep(${KEY.from}, ${KEY.to}, (t.b - max(t.r, t.g)) / max(t.b, .004)), l = dot(t.rgb, vec3(.3, .5, .2)) * float(${KEY.lift});
    t.rgb = mix(t.rgb, min(vec3(t.a), vColour.rgb / max(vColour.a, .004) * l), k); out_ = t * vColour.a; return;
  }
  out_ = t * vColour;
}`

const colours = new Map<string, Colour>()
/** #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() e rgba(). */
export function parseColour(s: string): Colour {
  let c = colours.get(s)
  if (c) return c
  if (s[0] === '#') {
    const h = s.length < 6 ? [...s.slice(1)].map(x => x + x).join('') : s.slice(1)
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255
    c = [n(0), n(2), n(4), h.length > 6 ? n(6) : 1]
  } else {
    const [r, g, b, a = 1] = (s.match(/[\d.]+/g) ?? []).map(Number)
    c = [r / 255, g / 255, b / 255, a]
  }
  if (colours.size > 2000) colours.clear()
  colours.set(s, c)
  return c
}

class Gradient {
  stops: Colour[] = []
  constructor(readonly x: number, readonly y: number) {}
  addColorStop(_: number, colour: string) { this.stops.push(parseColour(colour)) }
}

type Matrix = [number, number, number, number, number, number]
interface State { m: Matrix; alpha: number; op: string; fill: string | Gradient; stroke: string; width: number; font: string; align: string }

export function createGL(canvas: HTMLCanvasElement): C | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, premultipliedAlpha: true })
  if (!gl) return null

  let program: WebGLProgram, white: WebGLTexture
  const textures = new Map<Source, WebGLTexture>()
  const bound: WebGLTexture[] = []
  const data = new Float32Array(MAX * STRIDE)
  let count = 0

  function init() {
    program = gl!.createProgram()!
    for (const [type, source] of [[gl!.VERTEX_SHADER, VERTEX], [gl!.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl!.createShader(type)!
      gl!.shaderSource(shader, source)
      gl!.compileShader(shader)
      gl!.attachShader(program, shader)
    }
    gl!.linkProgram(program)
    gl!.useProgram(program)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer())
    gl!.bufferData(gl!.ARRAY_BUFFER, data.byteLength, gl!.DYNAMIC_DRAW)
    let offset = 0
    for (const [name, n] of [['pos', 2], ['uv', 2], ['colour', 4], ['unit', 1]] as const) {
      const at = gl!.getAttribLocation(program, name)
      gl!.enableVertexAttribArray(at)
      gl!.vertexAttribPointer(at, n, gl!.FLOAT, false, STRIDE * 4, offset * 4)
      offset += n
    }
    gl!.uniform1iv(gl!.getUniformLocation(program, 'tex'), Array.from({ length: UNITS }, (_, i) => i))
    gl!.enable(gl!.BLEND)
    gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    white = gl!.createTexture()!
    gl!.bindTexture(gl!.TEXTURE_2D, white)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST)
    textures.clear()
    bound.length = 0
    count = 0
  }
  init()
  // il telefono può togliere la scheda grafica a una pagina in secondo piano
  canvas.addEventListener('webglcontextlost', e => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', init)

  let s: State = { m: [1, 0, 0, 1, 0, 0], alpha: 1, op: 'source-over', fill: '#000', stroke: '#000', width: 1, font: '', align: 'start' }
  const stack: State[] = []
  let subpaths: number[][] = []
  let blended = ''

  function flush() {
    if (!count) return
    gl!.viewport(0, 0, canvas.width, canvas.height)
    gl!.uniform2f(gl!.getUniformLocation(program, 'size'), canvas.width, canvas.height)
    if (blended === 'multiply') gl!.blendFunc(gl!.DST_COLOR, gl!.ZERO)
    else gl!.blendFunc(gl!.ONE, blended === 'lighter' ? gl!.ONE : gl!.ONE_MINUS_SRC_ALPHA)
    bound.forEach((t, i) => { gl!.activeTexture(gl!.TEXTURE0 + i); gl!.bindTexture(gl!.TEXTURE_2D, t) })
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, data, 0, count * STRIDE)
    gl!.drawArrays(gl!.TRIANGLES, 0, count)
    count = 0
    bound.length = 0
  }

  /** Posto nel lotto per `n` vertici con quella trama; ritorna l'unità. */
  function room(t: WebGLTexture, n: number) {
    if (s.op !== blended) { flush(); blended = s.op }
    if (count + n > MAX) flush()
    let unit = bound.indexOf(t)
    if (unit < 0) {
      if (bound.length === UNITS) flush()
      unit = bound.push(t) - 1
    }
    return unit
  }

  function vertex(x: number, y: number, u: number, v: number, c: Colour, unit: number) {
    const [a, b, cc, d, e, f] = s.m, o = count++ * STRIDE, alpha = c[3] * s.alpha
    data[o] = a * x + cc * y + e
    data[o + 1] = b * x + d * y + f
    data[o + 2] = u
    data[o + 3] = v
    data[o + 4] = c[0] * alpha
    data[o + 5] = c[1] * alpha
    data[o + 6] = c[2] * alpha
    data[o + 7] = alpha
    data[o + 8] = unit
  }

  function texture(img: Source) {
    let t = textures.get(img)
    if (!t) {
      // caricare una trama cambia quella legata all'unità attiva: prima si svuota il lotto
      flush()
      t = gl!.createTexture()!
      gl!.activeTexture(gl!.TEXTURE0)
      gl!.bindTexture(gl!.TEXTURE_2D, t)
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, img)
      // le miniature evitano il tremolio quando si guarda da lontano
      gl!.generateMipmap(gl!.TEXTURE_2D)
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR)
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE)
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE)
      textures.set(img, t)
      // fuori le trame usate da più tempo (riquadri di terreno abbandonati)
      if (textures.size > 110) {
        const [old, gone] = textures.entries().next().value!
        flush()
        gl!.deleteTexture(gone)
        textures.delete(old)
      }
    } else {
      textures.delete(img)
      textures.set(img, t)
    }
    return t
  }

  function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c0: Colour, c1 = c0) {
    const unit = room(white, 3)
    vertex(x0, y0, 0, 0, c0, unit); vertex(x1, y1, 0, 0, c1, unit); vertex(x2, y2, 0, 0, c1, unit)
  }

  const solid = (style: string | Gradient) => typeof style === 'string' ? parseColour(style) : style.stops[0]
  const glyphs = new Map<string, HTMLCanvasElement>()

  const api = {
    /** Il colore di chi comanda la prossima figura. */
    dye: null as string | null,
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { s.m = [a, b, c, d, e, f] },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      const [A, B, C_, D, E, F] = s.m
      s.m = [A * a + C_ * b, B * a + D * b, A * c + C_ * d, B * c + D * d, A * e + C_ * f + E, B * e + D * f + F]
    },
    translate(x: number, y: number) { api.transform(1, 0, 0, 1, x, y) },
    scale(x: number, y: number) { api.transform(x, 0, 0, y, 0, 0) },
    save() { stack.push({ ...s, m: [...s.m] }) },
    restore() { s = stack.pop() ?? s },
    fillRect(x: number, y: number, w: number, h: number) {
      const c = solid(s.fill)
      // lo sfondo a tutto schermo apre il fotogramma
      if (x === 0 && y === 0 && w * s.m[0] >= canvas.width - 1 && c[3] === 1) {
        count = 0; bound.length = 0
        gl!.clearColor(c[0], c[1], c[2], 1)
        gl!.clear(gl!.COLOR_BUFFER_BIT)
        return
      }
      triangle(x, y, x + w, y, x + w, y + h, c)
      triangle(x, y, x + w, y + h, x, y + h, c)
    },
    beginPath() { subpaths = [] },
    moveTo(x: number, y: number) { subpaths.push([x, y]) },
    lineTo(x: number, y: number) {
      if (!subpaths.length) subpaths.push([x, y])
      else subpaths[subpaths.length - 1].push(x, y)
    },
    closePath() {
      const p = subpaths[subpaths.length - 1]
      if (p) p.push(p[0], p[1])
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      const scale = Math.hypot(s.m[0], s.m[1])
      const n = Math.max(8, Math.min(40, Math.ceil(Math.max(rx, ry) * scale / 2.5)))
      const p: number[] = []
      for (let i = 0; i <= n; i++) {
        const a = i / n * Math.PI * 2
        p.push(x + Math.cos(a) * rx, y + Math.sin(a) * ry)
      }
      subpaths.push(p)
    },
    /** Poligoni convessi (o quasi, come le bandiere) a ventaglio; le sfumature dal centro. */
    fill() {
      const g = s.fill instanceof Gradient ? s.fill : null
      for (const p of subpaths) {
        if (g) {
          for (let i = 0; i + 3 < p.length; i += 2) triangle(g.x, g.y, p[i], p[i + 1], p[i + 2], p[i + 3], g.stops[0], g.stops[1])
          continue
        }
        const c = solid(s.fill), points = p.length / 2
        // le bandiere sono strisce: metà dei punti sopra, metà sotto in senso opposto
        if (points === 15) for (let i = 0; i < 6; i++) {
          triangle(p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3], p[2 * (13 - i)], p[2 * (13 - i) + 1], c)
          triangle(p[2 * i + 2], p[2 * i + 3], p[2 * (12 - i)], p[2 * (12 - i) + 1], p[2 * (13 - i)], p[2 * (13 - i) + 1], c)
        }
        else for (let i = 2; i + 3 < p.length; i += 2) triangle(p[0], p[1], p[i], p[i + 1], p[i + 2], p[i + 3], c)
      }
    },
    stroke() {
      const c = parseColour(s.stroke), half = s.width / 2
      for (const p of subpaths)
        for (let i = 0; i + 3 < p.length; i += 2) {
          const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3]
          const len = Math.hypot(x1 - x0, y1 - y0)
          if (!len) continue
          const nx = -(y1 - y0) / len * half, ny = (x1 - x0) / len * half
          triangle(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, c)
          triangle(x0 + nx, y0 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, c)
        }
    },
    drawImage(img: Source, ...a: number[]) {
      const t = texture(img), w = img.width, h = img.height
      let sx = 0, sy = 0, sw = w, sh = h, dx: number, dy: number, dw: number, dh: number
      if (a.length === 8) [sx, sy, sw, sh, dx, dy, dw, dh] = a
      else [dx, dy, dw = w, dh = h] = a
      const unit = room(t, 6) + (api.dye ? UNITS : 0), c: Colour = api.dye ? parseColour(api.dye) : [1, 1, 1, 1]
      const u0 = sx / w, v0 = sy / h, u1 = (sx + sw) / w, v1 = (sy + sh) / h
      vertex(dx, dy, u0, v0, c, unit); vertex(dx + dw, dy, u1, v0, c, unit); vertex(dx + dw, dy + dh, u1, v1, c, unit)
      vertex(dx, dy, u0, v0, c, unit); vertex(dx + dw, dy + dh, u1, v1, c, unit); vertex(dx, dy + dh, u0, v1, c, unit)
    },
    /** Un'immagine stesa su una griglia già deformata: `net` ha (cols+1)×(rows+1) punti x, y. */
    mesh(img: Source, net: Float32Array, cols: number, rows: number, u0: number, v0: number, u1: number, v1: number) {
      const t = texture(img), c: Colour = [1, 1, 1, 1], row = cols + 1
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const unit = room(t, 6), o = (j * row + i) * 2, d = o + row * 2
        const a = u0 + (u1 - u0) * i / cols, b = u0 + (u1 - u0) * (i + 1) / cols, e = v0 + (v1 - v0) * j / rows, f = v0 + (v1 - v0) * (j + 1) / rows
        vertex(net[o], net[o + 1], a, e, c, unit); vertex(net[o + 2], net[o + 3], b, e, c, unit); vertex(net[d + 2], net[d + 3], b, f, c, unit)
        vertex(net[o], net[o + 1], a, e, c, unit); vertex(net[d + 2], net[d + 3], b, f, c, unit); vertex(net[d], net[d + 1], a, f, c, unit)
      }
    },
    createRadialGradient(x: number, y: number) { return new Gradient(x, y) },
    fillText(text: string, x: number, y: number) {
      const key = `${s.font}|${String(s.fill)}|${text}`
      let g = glyphs.get(key)
      if (!g) {
        g = document.createElement('canvas')
        const two = g.getContext('2d')!
        two.font = s.font
        g.width = Math.ceil(two.measureText(text).width + 4) * 2
        g.height = 44
        two.scale(2, 2)
        two.font = s.font
        two.fillStyle = s.fill as string
        two.fillText(text, 2, 17)
        glyphs.set(key, g)
      }
      api.drawImage(g, x - (s.align === 'center' ? g.width / 4 : 2), y - 17, g.width / 2, g.height / 2)
    },
    /** Da chiamare a fine fotogramma. */
    flush,
    /** Libera la memoria grafica di un'immagine che non serve più. */
    release(img: Source) {
      const t = textures.get(img)
      if (!t) return
      flush()
      gl!.deleteTexture(t)
      textures.delete(img)
    },
    set fillStyle(v: string | Gradient) { s.fill = v },
    set strokeStyle(v: string) { s.stroke = v },
    set lineWidth(v: number) { s.width = v },
    set globalAlpha(v: number) { s.alpha = v },
    set globalCompositeOperation(v: string) { s.op = v },
    set font(v: string) { s.font = v },
    set textAlign(v: string) { s.align = v },
    set lineCap(_: string) {},
  }
  return api as unknown as C
}
