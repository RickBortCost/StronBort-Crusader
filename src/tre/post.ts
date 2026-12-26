/** Ritocchi finali della vista 3D: ombre di contatto, bagliore delle luci, resa del colore. Solo a qualità alta. */
import { at } from './eye'
import { GL, program } from './gl'
import * as S from './shaders'

/** `deep`: serve anche la profondità, per le ombre di contatto. */
export function createPost(gl: GL, deep: boolean) {
  const ao = program(gl, S.FULL_V, S.AO_F), soft = program(gl, S.FULL_V, S.SOFT_F), glow = program(gl, S.FULL_V, S.GLOW_F), last = program(gl, S.FULL_V, S.LAST_F)
  const none = gl.createVertexArray()!
  const most = gl.getParameter(gl.MAX_SAMPLES) as number
  let many = 0
  let W = 0, H = 0, broken = false
  let msaa: WebGLFramebuffer | null = null, flat: WebGLFramebuffer | null = null, buffers: WebGLRenderbuffer[] = [], textures: WebGLTexture[] = []
  let small: { f: WebGLFramebuffer; t: WebGLTexture; w: number; h: number }[] = []

  const texture = (kind: number, w: number, h: number, filter: number) => {
    const t = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + 8); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter)
    textures.push(t)
    return t
  }
  function free() {
    for (const f of [msaa, flat, ...small.map(s => s.f)]) if (f) gl.deleteFramebuffer(f)
    buffers.forEach(b => gl.deleteRenderbuffer(b)); textures.forEach(t => gl.deleteTexture(t))
    buffers = []; textures = []; small = []; msaa = flat = null; W = H = 0
  }
  function fit(w: number, h: number, samples: number) {
    if (w === W && h === H && samples === many) return
    free(); W = w; H = h; many = samples
    const whole = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    msaa = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, msaa)
    for (const [kind, where] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const b = gl.createRenderbuffer()!; buffers.push(b)
      gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, kind, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, b)
    }
    broken = !whole()
    flat = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, flat)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture(gl.RGBA8, w, h, gl.LINEAR), 0)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture(gl.DEPTH_COMPONENT24, w, h, gl.NEAREST), 0)
    broken ||= !whole()
    for (const k of deep ? [2, 4, 4, 2] : []) {
      const a = Math.max(1, Math.ceil(w / k)), b = Math.max(1, Math.ceil(h / k)), f = gl.createFramebuffer()!, t = texture(gl.RGBA8, a, b, gl.LINEAR)
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
      small.push({ f, t, w: a, h: b })
    }
  }
  const put = (i: number, t: WebGLTexture) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t) }

  return {
    /** Prepara la tela intermedia; falso se la scheda non la regge. */
    begin(w: number, h: number, samples: number) {
      if (broken) return false
      fit(w, h, Math.min(samples, most))
      if (broken) { free(); return false }
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaa)
      return true
    },
    /** `rich`: ombre di contatto e bagliore. La tela può essere più grande del disegno: si ricostruisce qui. */
    end(dusk: number, far: [number, number], rich: boolean, wide: number, high: number) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat)
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, deep ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false)
      gl.bindVertexArray(none)
      const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3)
      const onto = (i: number) => { const s = small[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.viewport(0, 0, s.w, s.h) }
      const lens = (u: Record<string, WebGLUniformLocation | null>) => { gl.uniform4f(u.lens, at.wide * W / H, at.wide, at.a, at.b); gl.uniform1f(u.shift, at.shift) }
      put(8, textures[0]); put(9, textures[1])
      if (rich) {
      onto(0); gl.useProgram(ao.p); gl.uniform1i(ao.u.deep, 9); lens(ao.u); full()
      onto(3); gl.useProgram(soft.p); put(10, small[0].t); gl.uniform1i(soft.u.deep, 9); gl.uniform1i(soft.u.shade, 10); lens(soft.u); full()
      gl.useProgram(glow.p); gl.uniform1i(glow.u.image, 8); gl.uniform1f(glow.u.least, .93 - .4 * dusk)
      onto(1); gl.uniform2f(glow.u.way, 0, 0); full()
      gl.uniform1f(glow.u.least, -1)
      onto(2); put(8, small[1].t); gl.uniform2f(glow.u.way, 1 / small[1].w, 0); full()
      onto(1); put(8, small[2].t); gl.uniform2f(glow.u.way, 0, 1 / small[1].h); full()
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, wide, high)
      put(8, textures[0]); if (deep) { put(10, small[3].t); put(11, small[1].t) }
      gl.useProgram(last.p); const u = last.u
      gl.uniform1i(u.image, 8); gl.uniform1i(u.deep, 9); gl.uniform1i(u.shade, 10); gl.uniform1i(u.glow, 11); gl.uniform1f(u.dusk, dusk); gl.uniform1f(u.rich, rich ? 1 : 0); gl.uniform1f(u.crisp, deep ? .22 : .3); gl.uniform1f(u.enlarged, W < wide ? 1 : 0); gl.uniform2f(u.far, far[0], far[1]); lens(u); full()
      gl.bindVertexArray(null); gl.depthMask(true); gl.enable(gl.DEPTH_TEST)
    },
    free,
    /** La scheda non regge la tela intermedia. */
    broken: () => broken,
  }
}
