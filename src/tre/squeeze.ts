/**
 * Le immagini si comprimono sulla scheda grafica mentre arrivano: in memoria occupano un quarto, senza scaricare un byte in più.
 * Ogni quadretto di 4×4 punti diventa 16 byte: BC7 (modo 6) sui computer, ASTC 4×4 sui telefoni. Se la scheda non li conosce, o sbaglia la prova, restano intere.
 */
import { GL, program, Program } from './gl'

/** ASTC scrive i capi del segmento in base 192 (sei bit e un trit) e i trit a gruppi di cinque in otto bit. */
export function astcTables() {
  const value = (bits: number, trit: number) => {
    const [, b, c, d, e, f] = [0, 1, 2, 3, 4, 5].map(i => bits >> i & 1), A = bits & 1 ? 511 : 0
    const B = f << 8 | e << 7 | d << 6 | c << 5 | b << 4 | f, T = (trit * 5 + B) ^ A   // fedcb000f
    return (A & 128) | (T >> 2)
  }
  const near = new Uint32Array(256), back = new Uint32Array(256), miss = new Uint32Array(256).fill(999)
  for (let trit = 0; trit < 3; trit++) for (let bits = 0; bits < 64; bits++) for (let v = 0, u = value(bits, trit); v < 256; v++)
    if (Math.abs(u - v) < miss[v]) { miss[v] = Math.abs(u - v); near[v] = trit << 6 | bits; back[v] = u }
  const packs = new Uint32Array(243)
  for (let T = 255; T >= 0; T--) {
    let t4, t3, t2, t1, t0, C
    if ((T >> 2 & 7) === 7) { C = T >> 5 << 2 | T & 3; t4 = t3 = 2 } else {
      C = T & 31
      if ((T >> 5 & 3) === 3) { t4 = 2; t3 = T >> 7 } else { t4 = T >> 7; t3 = T >> 5 & 3 }
    }
    if ((C & 3) === 3) { t2 = 2; t1 = C >> 4; t0 = (C >> 3 & 1) << 1 | (C >> 2 & 1 & ~(C >> 3)) }
    else if ((C >> 2 & 3) === 3) { t2 = t1 = 2; t0 = C & 3 }
    else { t2 = C >> 4; t1 = C >> 2 & 3; t0 = (C >> 1 & 1) << 1 | (C & 1 & ~(C >> 1)) }
    if (t0 < 3 && t1 < 3) packs[t0 + 3 * t1 + 9 * t2 + 27 * t3 + 81 * t4] = T
  }
  return { near, back, packs }
}

const FULL = 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }'
/** Il segmento di colori che meglio attraversa i sedici punti: direzione principale, estremi, poi un aggiustamento ai minimi quadrati. */
const FIT = `uniform highp sampler2D from; uniform int level; uniform bool curved; layout(location=0) out highp uvec4 block;
vec4 px[16]; vec4 lo, hi;
void load() {
  ivec2 most = textureSize(from, level) - 1, o = ivec2(gl_FragCoord.xy) * 4;
  for (int i = 0; i < 16; i++) {
    vec4 c = texelFetch(from, min(o + ivec2(i & 3, i >> 2), most), level);
    if (curved) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-6)), vec3(1. / 2.4)) - .055, step(vec3(.0031308), c.rgb));
    px[i] = c;
  }
}
void ends(float steps) {
  vec4 mid = vec4(0), a = vec4(1), b = vec4(0);
  for (int i = 0; i < 16; i++) { mid += px[i] / 16.; a = min(a, px[i]); b = max(b, px[i]); }
  mat4 m = mat4(0);
  for (int i = 0; i < 16; i++) { vec4 d = px[i] - mid; m += outerProduct(d, d); }
  vec4 way = b - a + 1e-5;
  { int k = 0; for (int i = 1; i < 4; i++) if (m[i][i] > m[k][k]) k = i; if (m[k][k] > 1e-7) way = m[k]; }
  for (int i = 0; i < 6; i++) { vec4 n = m * way; float l = length(n); if (l < 1e-9) break; way = n / l; }
  way = normalize(way);
  float s = 1e9, t = -1e9;
  for (int i = 0; i < 16; i++) { float d = dot(px[i] - mid, way); s = min(s, d); t = max(t, d); }
  lo = mid + way * s; hi = mid + way * t;
  if (t - s > .004) {
    float aa = 0., ab = 0., bb = 0.; vec4 x = vec4(0), y = vec4(0);
    for (int i = 0; i < 16; i++) { float w = floor((dot(px[i] - mid, way) - s) / (t - s) * steps + .5) / steps, v = 1. - w; aa += v * v; ab += v * w; bb += w * w; x += v * px[i]; y += w * px[i]; }
    float det = aa * bb - ab * ab;
    if (det > 1e-4) { lo = (x * bb - y * ab) / det; hi = (y * aa - x * ab) / det; }
  }
  lo = clamp(lo, 0., 1.); hi = clamp(hi, 0., 1.);
}
int at = 0; uvec4 bits = uvec4(0);
void put(uint v, int n) { int w = at >> 5, s = at & 31; bits[w] |= v << s; if (s + n > 32) bits[w + 1] |= v >> (32 - s); at += n; }
int step_(vec4 c, vec4 a, vec4 b, float steps) { vec4 d = b - a; float l = dot(d, d); return l < 1e-9 ? 0 : int(clamp(dot(c - a, d) / l, 0., 1.) * steps + .5); }
`
const BC7 = FIT + `
void halve(vec4 e, out uvec4 q, out uint p) {
  vec4 v = e * 255., z = clamp(floor(v * .5 + .5), 0., 127.), o = clamp(floor((v - 1.) * .5 + .5), 0., 127.), dz = v - z * 2., d1 = v - o * 2. - 1.;
  bool odd = e.a > .998 || dot(d1, d1) < dot(dz, dz); p = odd ? 1u : 0u; q = uvec4(odd ? o : z);
}
void main() {
  load(); ends(15.);
  uvec4 q0, q1; uint p0, p1; halve(lo, q0, p0); halve(hi, q1, p1);
  vec4 a = vec4(q0 * 2u + p0) / 255., b = vec4(q1 * 2u + p1) / 255.; int w[16];
  for (int i = 0; i < 16; i++) w[i] = step_(px[i], a, b, 15.);
  if (w[0] > 7) { uvec4 q = q0; q0 = q1; q1 = q; uint p = p0; p0 = p1; p1 = p; for (int i = 0; i < 16; i++) w[i] = 15 - w[i]; }
  put(64u, 7); for (int k = 0; k < 4; k++) { put(q0[k], 7); put(q1[k], 7); } put(p0, 1); put(p1, 1);
  for (int i = 0; i < 16; i++) put(uint(w[i]), i == 0 ? 3 : 4);
  block = bits;
}`
const ASTC = () => {
  const { near, back, packs } = astcTables(), list = (name: string, a: Uint32Array) => `const uint ${name}[${a.length}] = uint[${a.length}](${[...a].map(v => v + 'u').join()});\n`
  return list('near', near) + list('back', back) + list('packs', packs) + FIT + `
void main() {
  load(); ends(7.);
  uint v[8], u[8];
  for (int k = 0; k < 4; k++) { uint a = uint(lo[k] * 255. + .5), b = uint(hi[k] * 255. + .5); v[k * 2] = near[a]; v[k * 2 + 1] = near[b]; u[k * 2] = back[a]; u[k * 2 + 1] = back[b]; }
  // se il primo capo è il più chiaro il formato ne cambia il senso: si scambiano
  if (u[1] + u[3] + u[5] < u[0] + u[2] + u[4]) for (int k = 0; k < 8; k += 2) { uint s = v[k]; v[k] = v[k + 1]; v[k + 1] = s; s = u[k]; u[k] = u[k + 1]; u[k + 1] = s; }
  vec4 a = vec4(u[0], u[2], u[4], u[6]) / 255., b = vec4(u[1], u[3], u[5], u[7]) / 255.;
  put(83u, 11); put(0u, 2); put(12u, 4);
  uint T = packs[(v[0] >> 6) + 3u * (v[1] >> 6) + 9u * (v[2] >> 6) + 27u * (v[3] >> 6) + 81u * (v[4] >> 6)];
  put(v[0] & 63u, 6); put(T & 3u, 2); put(v[1] & 63u, 6); put(T >> 2 & 3u, 2); put(v[2] & 63u, 6); put(T >> 4 & 1u, 1); put(v[3] & 63u, 6); put(T >> 5 & 3u, 2); put(v[4] & 63u, 6); put(T >> 7, 1);
  T = packs[(v[5] >> 6) + 3u * (v[6] >> 6) + 9u * (v[7] >> 6)];
  put(v[5] & 63u, 6); put(T & 3u, 2); put(v[6] & 63u, 6); put(T >> 2 & 3u, 2); put(v[7] & 63u, 6); put(T >> 4 & 1u, 1);
  // i pesi stanno in fondo, a rovescio
  for (int i = 0; i < 16; i++) { uint w = uint(step_(px[i], a, b, 7.)); for (int k = 0; k < 3; k++) { int o = 127 - i * 3 - k; bits[o >> 5] |= (w >> k & 1u) << (o & 31); } }
  block = bits;
}`
}
/** Tre immagini grigie una sull'altra tornano tre canali affiancati. */
const JOIN = `uniform highp sampler2D from; out vec4 c; void main() { ivec2 p = ivec2(gl_FragCoord.xy); int w = textureSize(from, 0).x; c = vec4(texelFetch(from, p, 0).r, texelFetch(from, p + ivec2(0, w), 0).r, texelFetch(from, p + ivec2(0, w * 2), 0).r, 1); }`

export type Squeezer = ReturnType<typeof createSqueezer>
export function createSqueezer(gl: GL, want: 'bc7' | 'astc' | 'no' | '' = '') {
  const SPARE = 9, none = gl.createVertexArray()!, work = gl.createFramebuffer()!, pack = gl.createBuffer()!
  let kind = 0, soft = 0, encoder: Program | null = null, join: Program | null = null, target: WebGLTexture | null = null, room = 0
  const image = (format: number, w: number, h: number, levels = 1) => {
    const t = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + SPARE); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, levels > 1 ? gl.LINEAR : gl.NEAREST)
    return t
  }
  const send = (im: TexImageSource | ImageData, w: number, h: number) => {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, im as ImageBitmap)
  }
  const stage = (p: Program, onto: WebGLTexture) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, work); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, onto, 0)
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true)
    gl.useProgram(p.p); gl.uniform1i(p.u.from, SPARE); gl.bindVertexArray(none)
  }
  const done = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null) }
  const levelsOf = (side: number) => Math.log2(side) + 1
  /** Dall'immagine intera, con tutte le sue riduzioni, ai quadretti: tutto resta sulla scheda. */
  function encode(from: WebGLTexture, side: number, curved: boolean, store: (level: number, size: number, bytes: number) => void) {
    if (room < side) { if (target) gl.deleteTexture(target); target = image(gl.RGBA32UI, side / 4, side / 4); room = side; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack); gl.bufferData(gl.PIXEL_PACK_BUFFER, side * side, gl.STREAM_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null) }
    for (let level = 0, size = side; size >= 1; level++, size >>= 1) {
      const n = Math.ceil(size / 4)
      stage(encoder!, target!)
      gl.activeTexture(gl.TEXTURE0 + SPARE); gl.bindTexture(gl.TEXTURE_2D, from)
      gl.uniform1i(encoder!.u.level, level); gl.uniform1i(encoder!.u.curved, curved ? 1 : 0)
      gl.viewport(0, 0, n, n); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack); gl.readPixels(0, 0, n, n, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, pack); store(level, size, n * n * 16); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null)
    }
    done()
  }
  /** Un'immagine quadrata; `stack`: rilievo e ruvidezza una sull'altra. */
  function flat(im: ImageBitmap | ImageData, curved: boolean, stack = false) {
    const side = im.width
    let whole: WebGLTexture
    if (stack) {
      const tall = image(gl.RGBA8, side, side * 3); send(im, side, side * 3)
      whole = image(gl.RGBA8, side, side, levelsOf(side))
      join ??= program(gl, FULL, JOIN); stage(join, whole)
      gl.bindTexture(gl.TEXTURE_2D, tall); gl.viewport(0, 0, side, side); gl.drawArrays(gl.TRIANGLES, 0, 3); done()
      gl.deleteTexture(tall); gl.bindTexture(gl.TEXTURE_2D, whole)
    } else { whole = image(curved ? gl.SRGB8_ALPHA8 : gl.RGBA8, side, side, levelsOf(side)); send(im, side, side) }
    gl.generateMipmap(gl.TEXTURE_2D)
    if (!kind) return whole
    const small = image(curved ? soft : kind, side, side, levelsOf(side))
    encode(whole, side, curved, (level, size, bytes) => { gl.bindTexture(gl.TEXTURE_2D, small); gl.compressedTexSubImage2D(gl.TEXTURE_2D, level, 0, 0, size, size, curved ? soft : kind, bytes, 0) })
    gl.deleteTexture(whole)
    return small
  }
  /** Una pila di lastre quadrate; ognuna si posa quando arriva. */
  function pile(side: number, count: number) {
    const t = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + SPARE); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levelsOf(side), kind ? soft : gl.SRGB8_ALPHA8, side, side, count)
    return {
      texture: t,
      lay(i: number, im: ImageBitmap) {
        if (!kind) {
          gl.activeTexture(gl.TEXTURE0 + SPARE); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, im)
          return
        }
        const whole = image(gl.SRGB8_ALPHA8, side, side, levelsOf(side)); send(im, side, side); gl.generateMipmap(gl.TEXTURE_2D)
        encode(whole, side, true, (level, size, bytes) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, i, size, size, 1, soft, bytes, 0) })
        gl.deleteTexture(whole)
      },
      finish() { gl.activeTexture(gl.TEXTURE0 + SPARE); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); if (!kind) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.activeTexture(gl.TEXTURE0) },
    }
  }

  const SIDE = 16
  /** La prova: una sfumatura con trasparenza va e torna; lo scarto medio dice se la scheda ha capito. */
  function trust() {
    const im = new ImageData(SIDE, SIDE)
    for (let i = 0; i < SIDE * SIDE; i++) im.data.set([40 + (i % SIDE) * 8, 200 - (i % SIDE) * 6, 90 + (i / SIDE | 0) * 5, 255 - (i / SIDE | 0) * 6], i * 4)
    const t = flat(im, false), out = image(gl.RGBA8, SIDE, SIDE), copy = program(gl, FULL, 'uniform highp sampler2D from; out vec4 c; void main() { c = texelFetch(from, ivec2(gl_FragCoord.xy), 0); }')
    stage(copy, out); gl.bindTexture(gl.TEXTURE_2D, t); gl.viewport(0, 0, SIDE, SIDE); gl.drawArrays(gl.TRIANGLES, 0, 3)
    const back = new Uint8Array(SIDE * SIDE * 4); gl.readPixels(0, 0, SIDE, SIDE, gl.RGBA, gl.UNSIGNED_BYTE, back); done()
    gl.deleteTexture(t); gl.deleteTexture(out); gl.deleteProgram(copy.p)
    let miss = 0; for (let i = 0; i < back.length; i++) miss += Math.abs(back[i] - im.data[i])
    return gl.getError() === gl.NO_ERROR && miss / back.length < 6
  }
  const NAMES = { bc7: ['EXT_texture_compression_bptc', 0x8e8c, 0x8e8d], astc: ['WEBGL_compressed_texture_astc', 0x93b0, 0x93d0] } as const
  if (want !== 'no') for (const k of ['bc7', 'astc'] as const) {
    if ((want && want !== k) || !gl.getExtension(NAMES[k][0])) continue
    while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost());
    try { kind = NAMES[k][1]; soft = NAMES[k][2]; encoder = program(gl, FULL, k === 'bc7' ? BC7 : ASTC()); if (trust()) break } catch (e) { console.warn(e) }
    if (encoder) gl.deleteProgram(encoder.p)
    encoder = null; kind = soft = 0
  }
  return { flat, pile, name: kind === 0x8e8c ? 'bc7' : kind ? 'astc' : 'intere' }
}
