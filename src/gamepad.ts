/** Il controller: un puntatore che si muove con la levetta sinistra e fa quel che fa il mouse, menu compresi. Serve anche sui portatili da gioco. */
export interface Pad { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }
/** Che cosa ha chiesto chi gioca in questo istante. */
export interface Wish { point: [number, number]; pan: [number, number]; zoom: number; down: number[]; up: number[] }

/** Tasti, nell'ordine di tutti i controller riconosciuti dal browser. */
export const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 }
const DEAD = .16
/** La levetta a riposo trema: sotto una soglia vale zero, e da lì cresce dolce. */
export const stick = (x: number, y: number): [number, number] => {
  const n = Math.hypot(x, y)
  if (n < DEAD) return [0, 0]
  const k = Math.min(1, (n - DEAD) / (1 - DEAD)) ** 1.7 / n
  return [x * k, y * k]
}
export function reader() {
  let was: boolean[] = []
  return (p: Pad): Wish => {
    const now = p.buttons.map(b => b.pressed || b.value > .5), out: Wish = {
      point: stick(p.axes[0] ?? 0, p.axes[1] ?? 0), pan: stick(p.axes[2] ?? 0, p.axes[3] ?? 0),
      zoom: (p.buttons[B.rt]?.value ?? 0) - (p.buttons[B.lt]?.value ?? 0), down: [], up: [],
    }
    now.forEach((on, i) => { if (on && !was[i]) out.down.push(i); else if (!on && was[i]) out.up.push(i) })
    was = now
    return out
  }
}

/** Tasti della tastiera che fanno già la stessa cosa. */
const KEYS: Record<number, string> = { [B.b]: 'Escape', [B.y]: 'p', [B.lb]: 'q', [B.rb]: 'e', [B.start]: 'Escape', [B.back]: 'v', [B.l3]: ' ', [B.r3]: 'n' }
export function startPad(o: { pan: (dx: number, dy: number) => void; zoom: (k: number) => void; playing: () => boolean; hello: () => void }) {
  if (!('getGamepads' in navigator)) return
  let on = false, x = innerWidth / 2, y = innerHeight / 2, last = 0, shown = 0
  const read = reader(), hand = document.createElement('div')
  hand.id = 'hand'; hand.hidden = true
  const under = () => document.elementFromPoint(x, y) ?? document.body
  const fire = (type: string, button: number, buttons: number) => under().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button, buttons }))
  const key = (k: string) => { dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true })), 60) }
  let held: Element | null = null
  function turn(now: number) {
    if (!on) return
    requestAnimationFrame(turn)
    const p = [...navigator.getGamepads()].find(p => p?.connected)
    const dt = Math.min(.05, (now - last) / 1000); last = now
    if (!p || document.hidden) return
    const w = read(p as unknown as Pad), busy = w.point[0] || w.point[1] || w.pan[0] || w.pan[1] || w.zoom || w.down.length
    if (busy) shown = now
    hand.hidden = now - shown > 4000
    if (w.point[0] || w.point[1]) {
      x = Math.max(0, Math.min(innerWidth - 1, x + w.point[0] * 980 * dt)); y = Math.max(0, Math.min(innerHeight - 1, y + w.point[1] * 980 * dt))
      hand.style.transform = `translate(${x}px, ${y}px)`
      fire('pointermove', -1, held ? 1 : 0)
    }
    if (o.playing()) {
      if (w.pan[0] || w.pan[1]) o.pan(w.pan[0] * 900 * dt, w.pan[1] * 900 * dt)
      if (Math.abs(w.zoom) > .06) o.zoom(1 + w.zoom * 1.4 * dt)
    } else if (w.pan[1]) { const box = under().closest('#card, .row, .panel'); if (box) box.scrollTop += w.pan[1] * 900 * dt }
    for (const b of w.down) {
      if (b === B.a) { held = under(); fire('pointerdown', 0, 1) }
      else if (b === B.x && o.playing()) { fire('pointerdown', 2, 2); fire('pointerup', 2, 0); under().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 })) }
      // la croce passa da una scheda all'altra
      else if (b === B.left || b === B.right) { const all = [...document.querySelectorAll<HTMLElement>('#tabs button')].filter(t => t.offsetParent), at = all.findIndex(t => t.classList.contains('on')); all[(at + (b === B.right ? 1 : -1) + all.length) % all.length]?.click() }
      else if (b === B.up || b === B.down) { if (o.playing()) key(b === B.up ? 'r' : 'f') }
      else if (KEYS[b]) key(KEYS[b])
    }
    if (w.up.includes(B.a)) {
      const el = under()
      fire('pointerup', 0, 0)
      if (held && el instanceof HTMLElement && (el === held || el.contains(held) || held.contains(el)) && el.tagName !== 'CANVAS') { el.focus?.(); el.click() }
      held = null
    }
  }
  // un puntatore finto non si può catturare: il browser protesta, e il gioco non deve fermarsi
  const real = Element.prototype.setPointerCapture
  Element.prototype.setPointerCapture = function (id) { try { real.call(this, id) } catch (e) { if (!on) throw e } }
  addEventListener('gamepadconnected', () => {
    if (on) return
    on = true; document.body.append(hand); last = performance.now(); shown = last; hand.style.transform = `translate(${x}px, ${y}px)`
    o.hello(); requestAnimationFrame(turn)
  })
  addEventListener('gamepaddisconnected', () => { if ([...navigator.getGamepads()].some(p => p?.connected)) return; on = false; hand.hidden = true })
}
