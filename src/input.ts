/** Mouse, dita e tasti sul campo. */
import { promise } from './rese'
import { breachError, sluiceError } from './acque'
import { minimapToWorld } from './minimap'
import { toTile, HEIGHT, unitSpot, toMap, toWorld } from './render'
import { Building, Unit, onGrid, keepsOf } from './game'
import { eye, descent, project, drag, swing, turn, tilt, reset as resetEye } from './tre/eye'
import { MAP, BKind, BUILDINGS, SITES, UNITS, UKind, trains } from './data'
import { unknown, unseen } from './fog'
import { placeOf } from './smooth'
import { idx } from './path'
import { thicken } from './moat'
import { meaning, wall as wallClock, sign, orders } from './orders'
import { Call, reply, crewOf } from './banter'
import { shout, unlock } from './audio'
import { Draft, isLine, moat, ring, hook, nearest, preview } from './placing'
import { CINTA } from './cinta'
import { price } from './icons'
import { HOUSES } from './houses'
import { realmName } from './world'
import { Choice, openRing, closeRing, ringOpen, ringSlide, ringDrop } from './ring'
import { Army, GROUPS, saveGroup, recallGroup } from './army'
import { createFan, GLYPH } from './fan'
import { $, toast } from './ui'
import { looking } from './council'
import { app, cam, selected, me, army, PARENT, coarse } from './app'
import { canvas, resize } from './view'
import { act, centre } from './session'
import { setTool, canRecruit, enlist, selectArmy, openTab, measure } from './panel'
import { lookUp, show, telling, endTale, nextLine } from './launch'
import { photo, closePhoto, takePhoto } from './social'
import { savedFrom, setSpeed, menuButtons } from './menu'
import { editor, brush, endStroke } from './editor'
import { goToAlarm, toPosts, ringBell, drillNow } from './hud'

const mini = $('minimap') as HTMLCanvasElement
export const miniCtx = mini.getContext('2d')!
function minimapMove(e: PointerEvent) {
  const r = mini.getBoundingClientRect()
  ;[cam.x, cam.y] = minimapToWorld((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
}
mini.onpointerdown = e => {
  const r = mini.getBoundingClientRect()
  // destro sulla minimappa: l'esercito selezionato marcia lì
  if (e.button === 2) {
    const [wx, wy] = minimapToWorld((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
    const x = Math.round(wx / 64 + wy / 32), y = Math.round(wy / 32 - wx / 64)
    if (selected.size) march(x, y)
    return
  }
  mini.setPointerCapture(e.pointerId); minimapMove(e)
}
mini.onpointermove = e => { if (mini.hasPointerCapture(e.pointerId)) minimapMove(e) }
mini.oncontextmenu = e => e.preventDefault()

export function tileAt(e: { clientX: number; clientY: number }) { return toTile(cam, innerWidth, innerHeight, e.clientX, e.clientY) }

/** L'edificio sotto il puntatore, contando anche la sua altezza. */
function buildingAt(e: PointerEvent): Building | null {
  if (eye.on) {
    for (const [x, y, z] of descent(e.clientX, e.clientY)) {
      const i = Math.round(x), j = Math.round(y), b = i >= 0 && j >= 0 && i < MAP && j < MAP ? app.game.occ.get(j * MAP + i) : undefined
      if (b && HEIGHT[b.kind] >= z && !(app.game.foes(me(), b.owner) && unknown(b.x, b.y))) return b
    }
    return null
  }
  for (let z = 100; z >= 0; z -= 10) {
    const [x, y] = tileAt({ clientX: e.clientX, clientY: e.clientY + z * cam.zoom })
    const b = x >= 0 && y >= 0 && x < MAP && y < MAP ? app.game.occ.get(y * MAP + x) : undefined
    if (b && HEIGHT[b.kind] >= z && !(app.game.foes(me(), b.owner) && unknown(b.x, b.y))) return b
  }
  return null
}

const toScreen = (x: number, y: number): [number, number] =>
  [(x - cam.x) * cam.zoom + innerWidth / 2, (y - cam.y) * cam.zoom + innerHeight / 2]

/** I piedi di un'unità sullo schermo. */
function feet(u: Unit): [number, number] {
  if (eye.on) { const p = placeOf(app.game, u), [x, y] = project(p.x, p.y, p.lift); return [x, y] }
  const spot = unitSpot(app.game, u)
  return toScreen(spot.x, spot.y)
}
/** Sposta la vista di tanti pixel dello schermo. */
export function pan(dx: number, dy: number) {
  if (eye.on) drag(cam, dx, dy)
  else { cam.x += dx / cam.zoom; cam.y += dy / cam.zoom }
}

function unitAt(e: PointerEvent) {
  // il dito è largo: attorno al soldato c'è un margine, e vince il più vicino
  const slack = e.pointerType === 'mouse' ? 0 : 14
  let best: Unit | undefined, near = Infinity
  for (const u of app.game.soldiers(me())) {
    const [sx, sy] = feet(u)
    const dx = Math.abs(e.clientX - sx), up = sy - e.clientY
    if (dx >= 16 * cam.zoom + slack || up >= 30 * cam.zoom + slack || up <= -8 * cam.zoom - slack) continue
    const d = Math.hypot(dx, up - 12 * cam.zoom)
    if (d < near) { near = d; best = u }
  }
  return best
}

/** Angolo tale che l'edificio sia centrato sul puntatore: a mezza casella, tranne mura e affini. */
export function anchor(kind: BKind, [x, y]: [number, number]): [number, number] {
  if (onGrid(kind)) {
    const o = BUILDINGS[kind].size >> 1
    return [Math.round(x) - o, Math.round(y) - o]
  }
  const o = (BUILDINGS[kind].size - 1) / 2
  return [Math.round((x - o) * 2) / 2, Math.round((y - o) * 2) / 2]
}
const mapAt = (e: { clientX: number; clientY: number }) => toMap(cam, innerWidth, innerHeight, e.clientX, e.clientY)

/** Tutto quello che si costruisce con lo stesso gesto si annulla insieme. */
let gesture = 1
function place(t: [number, number], quiet = false) {
  if (app.tool === 'demolisci') {
    const dx = Math.round(t[0]), dy = Math.round(t[1])
    if (app.game.occ.get(idx(dx, dy))?.owner === me()) act({ k: 'demolish', x: dx, y: dy }, true)
    return
  }
  if (!app.tool) return
  const [x, y] = anchor(app.tool, t)
  const err = app.game.buildError(app.tool, x, y, me())
  if (!err) act({ k: 'build', kind: app.tool, x, y, g: gesture }, quiet)
  else if (!quiet) toast(err)
}

/** Trascinando in fretta il mouse salta delle caselle: quelle in mezzo si riempiono, senza varchi in diagonale. */
let stroke: [number, number] | null = null
function paint(t: [number, number]) {
  const at: [number, number] = [Math.round(t[0]), Math.round(t[1])]
  if (!app.tool || app.tool === 'demolisci' || !isLine(app.tool)) return place(t, true)
  if (stroke && stroke[0] === at[0] && stroke[1] === at[1]) return
  // un passo per volta: il giro d'angolo segue la mano
  const line: [number, number][] = [stroke ?? at]
  for (let [x, y] = line[0]; x !== at[0] || y !== at[1];) {
    if (Math.abs(at[0] - x) >= Math.abs(at[1] - y)) x += Math.sign(at[0] - x); else y += Math.sign(at[1] - y)
    line.push([x, y])
  }
  stroke = at
  const keep = keepsOf(app.game.s)[me()]
  for (const o of app.tool === 'fossato' && moat.wide > 1 && keep ? thicken(line, [keep[0] + 1, keep[1] + 1]) : line) place(o, true)
}

function march(x: number, y: number) {
  // sulla propria carovana: le si fa la scorta
  const cart = app.game.s.units.find(u => u.trip && u.owner === me() && !selected.has(u.id) && Math.hypot(u.x - x, u.y - y) < 1.5)
  if (cart) { answer('marcia', x, y); act({ k: 'escort', ids: [...selected], to: cart.id }); toast('Fanno la scorta alla carovana'); return }
  answer(meaning(app.game, me(), x, y, army.stance), x, y)
  act({ k: 'order', ids: [...selected], x, y, stance: army.stance ?? undefined, form: army.formation })
  army.stance = null
}
/** Gli uomini rispondono: uno parla, tutti fanno un cenno, e a terra resta il segno di dove si va. */
export function answer(call: Call, x = -1, y = -1) {
  const men = app.game.soldiers(me()).filter(u => selected.has(u.id) && u.rout === undefined)
  if (!men.length) return
  const now = wallClock(), ids = men.map(u => u.id)
  if (call !== 'scelto') sign(x, y, call, ids, now)
  orders.hail = { ids: new Set(ids), at: now, bold: call !== 'scelto' && call !== 'no' }
  // parla uno del gruppo più numeroso, fra quelli che si vedono
  const many = new Map<string, number>()
  for (const u of men) many.set(u.kind, (many.get(u.kind) ?? 0) + 1)
  const seen = men.filter(u => { const [sx, sy] = feet(u); return sx > 40 && sx < innerWidth - 40 && sy > 90 && sy < innerHeight }), from = seen.length ? seen : men
  const most = Math.max(...from.map(u => many.get(u.kind)!)), able = from.filter(u => many.get(u.kind) === most), one = able[Math.floor(Math.random() * able.length)]
  const text = reply(one.kind, call)
  orders.words = { id: one.id, text, at: now }
  void shout(text, crewOf(one.kind), one.id)
  if (call !== 'scelto') navigator.vibrate?.(call === 'no' ? [18, 40, 18] : call === 'attacco' ? 22 : 10)
}
export function halt() { answer('fermo'); act({ k: 'stop', ids: [...selected] }) }

/** Il nemico sotto il puntatore. */
function foeAt(e: PointerEvent) {
  const slack = e.pointerType === 'mouse' ? 4 : 16
  let best: Unit | undefined, near = Infinity
  for (const u of app.game.s.units) {
    if (!app.game.hostile(me(), u.owner) || unknown(u.x, u.y) || app.game.hidden(u, me())) continue
    const [sx, sy] = feet(u), dx = Math.abs(e.clientX - sx), up = sy - e.clientY
    if (dx >= 16 * cam.zoom + slack || up >= 30 * cam.zoom + slack || up <= -8 * cam.zoom - slack) continue
    const d = Math.hypot(dx, up - 12 * cam.zoom)
    if (d < near) { near = d; best = u }
  }
  return best
}

/** Muove o attacca con i selezionati. */
function command(e: PointerEvent) {
  if (army.course) {
    army.course = false
    const [x, y] = tileAt(e)
    act({ k: 'fleet', x, y })
    return
  }
  if (!selected.size) return
  // indicare un nemico vuol dire andargli addosso
  if (army.landing) {
    army.landing = false
    const [x, y] = tileAt(e)
    act({ k: 'sail', ids: [...selected], x, y })
    app.focus = null
    return
  }
  const foe = army.mining ? undefined : foeAt(e)
  if (foe) {
    army.stance = 'attacca'
    orders.prey = { id: foe.id, at: wallClock() }
    march(Math.floor(foe.tile % MAP), Math.floor(foe.tile / MAP))
    app.focus = null
    return
  }
  const b = buildingAt(e)
  // sull'edificio conta il suo volume; altrimenti la casella a terra
  const [x, y] = b && b.kind !== 'campo' ? [Math.floor(b.x), Math.floor(b.y)] : tileAt(e)
  if (army.mining) {
    army.mining = false
    answer('scavo', x, y)
    act({ k: b?.kind === 'fossato' || b?.kind === 'chiusa' ? 'breach' : 'mine', ids: [...selected], x, y })
  } else march(x, y)
  app.focus = null
}

// --- posare col dito ---
/** Cosa sta trascinando il dito: l'edificio, un capo della linea o una linea nuova. */
/** La linea è nata con questo gesto: se diventa un pizzico si butta. */
let fresh = false
let grip: { what: 'uno' | 'from' | 'to'; dx: number; dy: number } | null = null
const roundSpot = ([x, y]: [number, number]): [number, number] => [Math.max(0, Math.min(MAP - 1, Math.round(x))), Math.max(0, Math.min(MAP - 1, Math.round(y)))]
const onScreen = (x: number, y: number): [number, number] => { if (!eye.on) return toScreen(...toWorld(x, y)); const [sx, sy] = project(x, y); return [sx, sy] }

function touchDown(x: number, y: number) {
  grip = null
  fresh = false
  const at = toMap(cam, innerWidth, innerHeight, x, y)
  if (app.draft?.mode === 'uno') {
    const half = (BUILDINGS[app.draft.kind].size - 1) / 2, [sx, sy] = onScreen(app.draft.x + half, app.draft.y + half)
    if (Math.hypot(x - sx, y - sy) < Math.max(60, 50 * BUILDINGS[app.draft.kind].size * cam.zoom)) grip = { what: 'uno', dx: app.draft.x - at[0], dy: app.draft.y - at[1] }
  } else if (app.draft?.mode === 'linea') {
    const ends = (['to', 'from'] as const).map(what => {
      const [px, py] = (app.draft as Extract<Draft, { mode: 'linea' }>)[what], [sx, sy] = onScreen(px, py)
      return { what, d: Math.hypot(x - sx, y - sy), dx: px - at[0], dy: py - at[1] }
    }).sort((a, b) => a.d - b.d)
    if (ends[0].d < 44) grip = ends[0]
  }
}
/** Il dito si muove: vero se sta posando, falso se sposta la vista. */
function touchDrag(x: number, y: number, sx: number, sy: number): boolean {
  const at = toMap(cam, innerWidth, innerHeight, x, y)
  if (!grip) {
    if (!app.tool || app.tool === 'demolisci' || !isLine(app.tool) || app.draft) return false
    const from = hook(app.game, me(), roundSpot(toMap(cam, innerWidth, innerHeight, sx, sy)))
    app.draft = { mode: 'linea', kind: app.tool, from, to: from, bend: false }
    grip = { what: 'to', dx: 0, dy: 0 }
    fresh = true
  }
  if (app.draft?.mode === 'uno') {
    const step = onGrid(app.draft.kind) ? 1 : 2
    app.draft.x = Math.round((at[0] + grip.dx) * step) / step
    app.draft.y = Math.round((at[1] + grip.dy) * step) / step
  } else if (app.draft?.mode === 'linea' && grip.what !== 'uno') app.draft[grip.what] = roundSpot([at[0] + grip.dx, at[1] + grip.dy])
  return true
}
/** Alla fine l'edificio scivola sul posto valido accanto, la linea si aggancia alle mura. */
function touchEnd() {
  if (!grip) return
  if (app.draft?.mode === 'uno') {
    const at = nearest(app.game, me(), app.draft.kind, app.draft.x, app.draft.y, 1.5)
    if (at) [app.draft.x, app.draft.y] = at
  } else if (app.draft?.mode === 'linea' && grip.what !== 'uno') app.draft[grip.what] = hook(app.game, me(), app.draft[grip.what])
  grip = null
}
function touchTap(e: PointerEvent) {
  if (!app.tool) return
  if (app.draft?.mode === 'demolisci') {
    const b = buildingAt(e)
    if (!b || b.owner !== me() || b.kind === 'rocca') return
    if (!app.draft.ids.delete(b.id)) app.draft.ids.add(b.id)
  } else if (app.draft?.mode === 'uno') {
    const [x, y] = anchor(app.draft.kind, mapAt(e)), at = nearest(app.game, me(), app.draft.kind, x, y, 1.5) ?? [x, y]
    ;[app.draft.x, app.draft.y] = at
  } else if (app.draft?.mode === 'linea') app.draft.to = hook(app.game, me(), roundSpot(mapAt(e)))
  else if (app.tool !== 'demolisci') {   // anche dal giro delle mura si torna a tracciare a mano
    const from = hook(app.game, me(), roundSpot(mapAt(e)))
    app.draft = { mode: 'linea', kind: app.tool, from, to: from, bend: false }
  }
}
function confirmDraft() {
  if (!app.draft) return
  const d = app.draft, { good, error } = preview(app.game, me(), d)
  if (!good.length) return toast(error ?? 'Tracciate prima qualcosa')
  if (d.mode === 'demolisci') {
    for (const [x, y] of good) act({ k: 'demolish', x, y }, true)
    d.ids.clear()
    return
  }
  gesture++
  if (d.mode === 'giro') { act({ k: 'giro', wide: moat.wide, g: gesture }); app.draft = null; return }
  if (d.mode === 'cinta') { act({ k: 'cinta', size: ring.size, land: ring.land || undefined, g: gesture }); app.draft = null; return }
  for (const [x, y] of good) act({ k: 'build', kind: d.kind, x, y, g: gesture }, true)
  if (d.mode === 'linea') { app.draft = null; return }
  // pronti per il prossimo, accanto a questo
  const n = BUILDINGS[d.kind].size, at = nearest(app.game, me(), d.kind, d.x + n, d.y, 6, { x: d.x, y: d.y })
  if (at) [d.x, d.y] = at
}
/** Vicino ai bordi, trascinando, la vista scorre. */
export function edgeScroll(dt: number) {
  const p = [...pointers.values()][0]
  if (!grip || pointers.size !== 1 || !p) return
  const edge = 46, push = (v: number, max: number) => v < edge ? -(edge - v) / edge : v > max - edge ? (v - max + edge) / edge : 0
  const vx = push(p.x, innerWidth), vy = push(p.y, innerHeight - 90)
  if (!vx && !vy) return
  pan(vx * 420 * dt, vy * 420 * dt)
  touchDrag(p.x, p.y, p.sx, p.sy)
}
let placeShown = ''
export function placeBar() {
  const walled = app.tool === 'muro', moated = app.tool === 'fossato' || walled, spot = app.draft ? 'x' in app.draft ? [app.draft.x, app.draft.y] as const : null : app.hover && app.tool && app.tool !== 'demolisci' ? anchor(app.tool, app.hover) : null, tip = app.tool && app.tool !== 'demolisci' && spot && app.tool !== 'fossato' ? promise(app.game, app.tool, spot[0], spot[1]) : '', whole = app.draft?.mode === 'giro' || app.draft?.mode === 'cinta', show = !!app.tool && (app.touching || moated || !!tip) && !app.screen && !editor
  $('placing').hidden = !show
  document.body.classList.toggle('placing', show && app.touching)
  if (!show) return []
  const p = app.draft && preview(app.game, me(), app.draft), n = p?.good.length ?? 0
  let text = '', yes = 'Costruisci'
  if (app.tool === 'demolisci') { text = n ? 'Toccate ancora per togliere la scelta' : 'Toccate gli edifici da demolire'; yes = n ? `Demolisci (${n})` : 'Demolisci' }
  else if (app.tool) {
    const d = BUILDINGS[app.tool], line = isLine(app.tool)
    const total = Object.fromEntries(Object.entries(d.cost).map(([r, c]) => [r, c * Math.max(1, n)]))
    if (whole) text = `${walled ? 'Cerchia di mura' : 'Giro delle mura'}: ${n} ${n === 1 ? 'pezzo' : 'pezzi'} ${price(p?.cost ?? {})}${p?.error ? ` · <span class="bad">${p.error}</span>` : ''}`
    else if (!app.touching && tip) text = `${d.name} ${price(d.cost)}`
    else if (!app.touching) text = walled ? 'Trascinate per tracciare a mano, o fate tutta la cerchia' : 'Trascinate per scavare a mano, o fate tutto il giro'
    else text = line && !app.draft ? `${d.name}: trascinate un dito per tracciare, due dita per spostare la vista`
      : `${d.name}${line ? ` ×${n}` : ''} ${price(total)}${p?.error ? ` · <span class="bad">${p.error}</span>` : ''}`
    if (tip) text += `<small>${tip}</small>`
  }
  $('placebend').hidden = app.draft?.mode !== 'linea' || app.draft.from[0] === app.draft.to[0] || app.draft.from[1] === app.draft.to[1]
  $('placeyes').classList.toggle('poor', !n)
  $('placeyes').hidden = !app.touching && !app.draft
  $('placering').hidden = !moated
  // la larghezza delle mura conta solo per la cerchia
  $('placewide').hidden = !moated || (walled && !whole)
  $('placeland').hidden = !walled || !whole
  $('placeland').classList.toggle('on', ring.land); $('placeland').textContent = ring.land ? 'Terreno' : 'Quadrata'
  $('placering').classList.toggle('on', whole)
  $('placering').setAttribute('aria-label', walled ? 'Mura attorno alla rocca' : 'Fossato attorno a tutte le mura')
  $('placewide').setAttribute('aria-label', walled ? 'Quanto larga la cerchia' : 'Quante file scavare')
  $('placewide').classList.toggle('on', !walled && moat.wide > 1); $('placewide').textContent = walled ? CINTA[ring.size].name : moat.wide > 1 ? 'Doppio' : 'Singolo'
  if (text + yes !== placeShown) { placeShown = text + yes; $('placetext').innerHTML = text; $('placeabout').textContent = app.tool && app.tool !== 'demolisci' ? HOUSES[app.tool] ?? '' : ''; $('placeyes').textContent = yes }
  return p?.ghosts ?? []
}
$('placeyes').onclick = confirmDraft
$('placeland').onclick = () => { ring.land = !ring.land; placeShown = '' }
// la prima volta si annulla la linea, poi si esce
$('placeno').onclick = () => { if (app.draft && ['linea', 'giro', 'cinta'].includes(app.draft.mode)) app.draft = null; else setTool(null) }
$('placering').onclick = () => { app.draft = app.draft?.mode === 'giro' || app.draft?.mode === 'cinta' ? null : app.tool === 'muro' ? { mode: 'cinta', kind: 'muro' } : { mode: 'giro', kind: 'fossato' } }
$('placewide').onclick = () => { if (app.tool === 'muro') ring.size = (ring.size + 1) % CINTA.length; else moat.wide = moat.wide > 1 ? 1 : 2 }
$('placebend').onclick = () => { if (app.draft?.mode === 'linea') app.draft.bend = !app.draft.bend }

let lastHit = 0, lastHitAt = 0
app.rallying = false
function tap(e: PointerEvent) {
  if (photo) return
  if (app.tool) return place(mapAt(e))
  if (app.rallying) {
    app.rallying = false
    const [x, y] = tileAt(e)
    act({ k: 'rally', x, y })
    return toast('Punto di raduno fissato')
  }
  // la riva d'arrivo si indica con qualunque tasto, anche se sotto c'è qualcuno
  if (army.course || (army.landing && selected.size)) return command(e)
  const hit = unitAt(e)
  if (hit) {
    // doppio tocco: tutti quelli dello stesso tipo sullo schermo
    const twice = hit.id === lastHit && performance.now() - lastHitAt < 350
    lastHit = hit.id; lastHitAt = performance.now()
    if (!e.shiftKey) selected.clear()
    if (twice)
      for (const u of app.game.soldiers(me())) {
        const [sx, sy] = feet(u)
        if (u.kind === hit.kind && sx >= 0 && sx <= innerWidth && sy >= 0 && sy <= innerHeight) selected.add(u.id)
      }
    selected.add(hit.id)
    app.focus = null
    answer('scelto')
    return
  }
  const b = buildingAt(e)
  const touch = e.pointerType !== 'mouse'
  // doppio tocco sul proprio ponte: si alza o si abbassa subito
  if (b?.kind === 'ponte' && b.owner === me()) {
    const twice = b.id === -lastHit && performance.now() - lastHitAt < 400
    lastHit = -b.id; lastHitAt = performance.now()
    if (twice) { lastHit = 0; act({ k: 'lift', x: b.x, y: b.y }); return }
  }
  // al tocco, con soldati selezionati, un tocco è un ordine (tranne sui propri edifici che non si salgono)
  if (touch && selected.size && !(b && b.owner === me() && b.kind !== 'muro' && b.kind !== 'torre' && b.kind !== 'campo' && b.kind !== 'porta'))
    return command(e)
  const [tx, ty] = tileAt(e), site = b ? undefined : app.game.s.sites?.find(w => tx >= w.x - 1 && tx <= w.x + 1 && ty >= w.y - 1 && ty <= w.y + 1)
  if (site) toast(`${SITES[site.kind].name}: ${Object.entries(SITES[site.kind].gives).map(([r, n]) => `+${n} ${r}`).join(', ')} al secondo a chi lo tiene${site.owner >= 0 && !unseen(site.x, site.y) ? `. Ora: ${site.owner === me() ? 'voi' : realmName(app.game, site.owner)}` : ''}`)
  const den = b ? undefined : app.game.s.dens?.find(d => tx >= d.x - 1 && tx <= d.x + 2 && ty >= d.y - 1 && ty <= d.y + 2 && !unknown(d.x, d.y))
  if (den) Object.assign(looking, { den: den.id, until: performance.now() + 14000 }); else looking.until = 0
  // un proprio rudere: il primo tocco dice quanto costa, il secondo lo rifà
  const old = b ? undefined : app.game.s.ruins?.find(r => r.owner === me() && tx >= r.x && ty >= r.y && tx < r.x + r.n && ty < r.y + r.n)
  if (old) {
    const twice = ruin.x === old.x && ruin.y === old.y && performance.now() - ruin.at < 7000
    ruin = { x: old.x, y: old.y, at: twice ? 0 : performance.now() }
    if (twice) return act({ k: 'build', kind: old.kind, x: old.x, y: old.y, g: ++gesture })
    toast(`Rudere: ${BUILDINGS[old.kind].name}. Toccate di nuovo per rifarlo qui a metà prezzo: ${Object.entries(app.game.costAt(old.kind, old.x, old.y, me())).map(([r, n]) => `${n} ${r}`).join(', ')}`, 5000)
  }
  app.focus = b?.id ?? null
  if (!touch && !e.shiftKey) selected.clear()
}

let ruin = { x: -1, y: -1, at: 0 }
/** Selezione a riquadro. */
function boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
  if (!add) selected.clear()
  for (const u of app.game.soldiers(me())) {
    const [sx, foot] = feet(u), sy = foot - 12 * cam.zoom
    if (sx >= Math.min(x0, x1) && sx <= Math.max(x0, x1) && sy >= Math.min(y0, y1) && sy <= Math.max(y0, y1)) selected.add(u.id)
  }
  app.focus = null
  if (selected.size) answer('scelto')
}

// --- puntatore: mouse e tocco ---
const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number; mouse: boolean }>()
let dragged = false
const painting = () => app.tool === 'ponte' || app.tool === 'fossato' || app.tool === 'muro' || app.tool === 'pece' || app.tool === 'palizzata' || app.tool === 'pali' || app.tool === 'demolisci'
const boxing = (p: { button: number; mouse: boolean }) => p.button === 0 && !app.tool && (p.mouse || app.boxMode)

/** Ciò che si può fare qui, da mostrare attorno al dito. */
function choicesAt(e: PointerEvent): [string, Choice[]] {
  const u = unitAt(e), b = u ? null : buildingAt(e), [tx, ty] = tileAt(e), mine = b?.owner === me()
  const men = app.game.soldiers(me()), some = selected.size > 0
  const stance = (v: Army['stance'], name: string, sign: string): Choice => ({ name, sign, run: () => { army.stance = v; march(tx, ty) } })
  if (u) {
    if (!selected.has(u.id)) { selected.clear(); selected.add(u.id) }
    app.focus = null
    const same = men.filter(o => o.kind === u.kind)
    return [UNITS[u.kind].name, [
      { name: `Tutti (${same.length})`, picture: u.kind, run: () => { selected.clear(); same.forEach(o => selected.add(o.id)) } },
      { name: 'Vicini', sign: '◎', run: () => men.forEach(o => { if (o.kind !== 'signore' && Math.hypot(o.x - u.x, o.y - u.y) < 6) selected.add(o.id) }) },
      { name: 'Fermi', sign: '■', run: halt },
      { name: 'Attacca…', sign: '⚔', run: () => { army.stance = 'attacca'; toast('Toccate dove avanzare attaccando') } },
      { name: 'Pattuglia…', sign: '⇄', run: () => { army.stance = 'pattuglia'; toast('Toccate dove pattugliare') } },
      { name: 'Alla rocca', picture: 'rocca', run: () => { const [x, y] = keepsOf(app.game.s)[me()]; march(x + 1, y + 4) } },
      { name: 'Scheda', sign: '?', run: () => { lookUp(u.kind) } },
    ]]
  }
  if (b && mine) {
    const x = Math.floor(b.x), y = Math.floor(b.y), out: Choice[] = []
    const troops = (Object.keys(UNITS) as UKind[]).filter(k => UNITS[k].from === b.kind && trains(k, app.game.s.players[me()].people))
    // prima chi si può reclutare adesso
    for (const k of troops.sort((p, q) => +canRecruit(q) - +canRecruit(p)).slice(0, 5)) out.push({ name: `${UNITS[k].name}${app.batch > 1 ? ` ×${app.batch}` : ''}`, picture: k, ok: canRecruit(k), run: () => enlist(k) })
    if (b.kind === 'torre' && !b.ballista) out.push({ name: 'Balista', picture: 'balista', ok: !app.game.armError(x, y, me()), run: () => act({ k: 'arm', x, y }) })
    if (some && ['muro', 'torre', 'porta', 'campo'].includes(b.kind)) out.push({ name: b.kind === 'campo' ? 'Qui' : 'Salite', sign: '⚑', run: () => march(x, y) })
    if (b.kind === 'campo') out.push({ name: 'Adunata', sign: '⚑', run: () => act({ k: 'order', ids: men.map(o => o.id), x: x + 2, y: y + 2 }) }, { name: 'Scegli tutti', picture: 'spadaccino', run: selectArmy })
    if (b.kind === 'porta') out.push({ name: 'Olio', sign: '♨', ok: !app.game.oilError(x, y, me()), run: () => act({ k: 'oil', x, y }) })
    const works = app.game.worksFor(b, true)
    if (works) out.push({ name: `${works.name} (${works.list.length})`, picture: b.kind === 'casa' ? 'tegole' : b.kind === 'pozzo' ? 'pozzoP' : b.kind === 'porto' ? b.up ? 'balista' : 'portoP' : works.name === 'Merli' ? 'merli' : 'beccatelli', ok: !app.game.improveError(x, y, me(), true), run: () => act({ k: 'improve', x, y, all: true }) })
    if (b.kind === 'fossato' && app.game.sky.ice) out.push({ name: 'Rompi ghiaccio', sign: '❄', ok: !app.game.thawError(x, y, me()), run: () => act({ k: 'thaw', x, y }) })
    if (b.kind === 'chiusa') out.push({ name: 'Allaga', picture: 'chiusa', ok: !sluiceError(app.game, x, y, me()), run: () => act({ k: 'sluice', x, y }) })
    if (b.kind === 'porta' && b.out !== undefined) out.push({ name: b.trap ? 'Porta chiusa' : 'Porta esca', picture: 'porta', run: () => act({ k: 'snare', x, y }) })
    if (b.kind === 'ponte') out.push({ name: b.raised ? 'Abbassa' : 'Alza', picture: 'ponte', run: () => act({ k: 'lift', x, y }) })
    if (b.kind === 'caserma' || b.kind === 'officina') out.push({ name: 'Raduno', sign: '⚑', run: () => { app.rallying = true; toast('Toccate dove si raduneranno le reclute') } })
    if (b.kind === 'rocca') { const on = app.game.s.players[me()].bell === undefined; out.push({ name: on ? 'Campana' : 'Cessato allarme', picture: 'cappella', run: () => ringBell(on) }) }
    if (b.kind === 'rocca') out.push({ name: 'Adunata', sign: '⚑', ok: men.length > 0, run: () => act({ k: 'order', ids: men.map(o => o.id), x: x + 1, y: y + 4 }) }, { name: 'Tasse', sign: '%', run: () => show('rapporto') }, { name: 'Piante', picture: 'muro', run: () => show('piante') })
    out.push({ name: 'Ripara', sign: '⚒', ok: !app.game.repairError(x, y, me()), run: () => act({ k: 'repair', x, y }) })
    if (b.kind !== 'rocca') out.push({ name: 'Demolisci', picture: 'demolisci', run: () => act({ k: 'demolish', x, y }) })
    out.push({ name: 'Dettagli', sign: '…', run: () => { selected.clear(); app.focus = b.id } })
    return [BUILDINGS[b.kind].name, out]
  }
  if (some) return [b ? BUILDINGS[b.kind].name : `${selected.size} scelti`, [
    { name: b ? 'Colpite' : 'Marciate', sign: '➜', run: () => { army.stance = null; command(e) } },
    ...b ? [] : [stance('attacca', 'Attaccate', '⚔'), stance('pattuglia', 'Pattuglia', '⇄')],
    ...b && (b.kind === 'fossato' || b.kind === 'chiusa') && app.game.s.rules?.tactics ? [{ name: 'Rompete l’argine', sign: '⛏', ok: !breachError(app.game, tx, ty, me()), run: () => act({ k: 'breach', ids: [...selected], x: tx, y: ty }) }] : [],
    { name: 'Fermi', sign: '■', run: halt },
    { name: 'Lasciate', sign: '✕', run: () => { selected.clear(); army.stance = null } },
  ]]
  if (b) return [BUILDINGS[b.kind].name, []]
  const build = (k: BKind): Choice => ({ name: BUILDINGS[k].name, picture: k, ok: app.game.canAfford(BUILDINGS[k].cost, me()), run: () => setTool(k) })
  return ['Qui', [
    { name: 'Esercito qui', picture: 'spadaccino', ok: men.length > 0, run: () => { selectArmy(); march(tx, ty) } },
    build('casa'), build('muro'), build('torre'),
    { name: 'Rocca', picture: 'rocca', run: centre },
  ]]
}
let holding = 0
/** Tenendo premuto il dito fermo si apre il menù rapido. */
function hold(e: PointerEvent) {
  clearTimeout(holding)
  if (photo || e.pointerType === 'mouse' || app.tool || editor || app.screen || app.game.s.over || app.boxMode || app.rallying || army.mining || army.landing || army.course || army.stance || pointers.size !== 1) return
  holding = window.setTimeout(() => {
    if (dragged || pointers.size !== 1 || app.tool || app.screen) return
    const [title, list] = choicesAt(e)
    if (!list.length) return
    dragged = true
    navigator.vibrate?.(12)
    openRing(e.clientX, e.clientY, title, list)
  }, 430)
}

canvas.onpointerdown = e => {
  closeRing()
  fan?.toggle(false)
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, mouse: e.pointerType === 'mouse' })
  if (pointers.size === 1) { dragged = false; gesture++ }
  else { dragged = true; if (fresh) { app.draft = null; fresh = false } grip = null }
  if (app.tool && e.pointerType !== 'mouse' && pointers.size === 1) touchDown(e.clientX, e.clientY)
  if (editor && e.button === 0 && pointers.size === 1) brush(e)
  hold(e)
}

// il secondo dito su un menù rapido appena aperto vuole girare o pizzicare il campo, non scegliere
addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' || !ringOpen() || pointers.size !== 1 || !(e.target as HTMLElement).closest?.('#ring')) return
  e.stopPropagation()
  canvas.onpointerdown!(e)
}, true)

canvas.onpointermove = e => {
  const p = pointers.get(e.pointerId)
  if (e.pointerType !== 'mouse') app.hover = null
  else if (app.tool) app.hover = mapAt(e)
  else {
    const own = unitAt(e), foe = own ? undefined : foeAt(e), o = own || foe || buildingAt(e)
    // con soldati scelti il puntatore dice che cosa farà il tasto destro
    if (selected.size && !own) {
      const b = foe ? null : buildingAt(e), [x, y] = b && b.kind !== 'campo' ? [Math.floor(b.x), Math.floor(b.y)] : tileAt(e), call = foe ? 'attacco' : meaning(app.game, me(), x, y, army.stance)
      canvas.style.cursor = call === 'attacco' ? 'crosshair' : call === 'no' && !(b && b.owner === me()) ? 'not-allowed' : o ? 'pointer' : 'default'
    } else canvas.style.cursor = o ? 'pointer' : 'default'
    if (app.scene) app.scene.lens.over = o ? o.id : 0
  }
  if (!p) return
  if (ringOpen()) return ringSlide(e.clientX, e.clientY)
  const before = [...pointers.values()].map(q => ({ x: q.x, y: q.y }))
  const dx = e.clientX - p.x, dy = e.clientY - p.y
  p.x = e.clientX; p.y = e.clientY
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y)
    const d1 = Math.hypot(a.x - b.x, a.y - b.y)
    if (d0 > 0) zoom(d1 / d0)
    // girando le due dita gira anche il campo
    if (eye.on && d0 > 40) { const was = Math.atan2(before[1].y - before[0].y, before[1].x - before[0].x), now = Math.atan2(b.y - a.y, b.x - a.x); swing(Math.atan2(Math.sin(now - was), Math.cos(now - was)), 0) }
    pan(-dx / 2, -dy / 2)
    return
  }
  if (editor && p.button === 0) return brush(e)
  if (!dragged && Math.hypot(p.x - p.sx, p.y - p.sy) < (p.mouse ? 8 : 14)) return
  // col dito si posa un'anteprima; dopo un pizzico il dito rimasto sposta soltanto
  if (app.tool && !p.mouse) {
    if ((dragged && !grip) || !touchDrag(p.x, p.y, p.sx, p.sy)) pan(-dx, -dy)
    dragged = true
    return
  }
  if (painting() && p.button === 0) {
    if (!dragged) { stroke = null; if (app.draft?.mode === 'giro' || app.draft?.mode === 'cinta') app.draft = null; paint(toMap(cam, innerWidth, innerHeight, p.sx, p.sy)) }
    paint(mapAt(e))
  } else if (boxing(p)) {
    const box = $('box')
    box.hidden = false
    Object.assign(box.style, { left: Math.min(p.x, p.sx) + 'px', top: Math.min(p.y, p.sy) + 'px',
      width: Math.abs(p.x - p.sx) + 'px', height: Math.abs(p.y - p.sy) + 'px' })
  } else if (eye.on && p.button === 1) swing(-dx * .006, dy * .005)
  else pan(-dx, -dy)
  dragged = true
}

canvas.onpointerup = e => {
  const p = pointers.get(e.pointerId)
  pointers.delete(e.pointerId)
  $('box').hidden = true
  clearTimeout(holding)
  if (!p) return
  if (ringOpen()) return ringDrop(e.clientX, e.clientY)
  if (editor) { if (p.button === 0) endStroke(); return }
  if (app.tool && !p.mouse) { if (dragged) touchEnd(); else touchTap(e); grip = null; return }
  if (dragged) {
    if (boxing(p) && !pointers.size) { boxSelect(p.sx, p.sy, e.clientX, e.clientY, e.shiftKey); setBoxMode(false) }
    return
  }
  if (p.button === 2) {
    if (app.tool) setTool(null)
    else command(e)
  } else if (p.button === 0) tap(e)
}
canvas.onpointercancel = e => { clearTimeout(holding); grip = null; pointers.delete(e.pointerId); $('box').hidden = true }
canvas.oncontextmenu = e => e.preventDefault()

export function zoom(f: number) { cam.zoom = Math.min(2.6, Math.max(0.35, cam.zoom * f)) }
canvas.onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1) }

export const keys = new Set<string>()
onkeydown = e => {
  unlock()
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
  if (app.screen) {
    if (['multi', 'ospita', 'partecipa', 'attesa', 'persa'].includes(app.screen)) return
    if (e.key === 'Escape') show(app.screen === 'aiuto' || app.screen === 'enciclopedia' || app.screen === 'opzioni' || (app.screen === 'piante' && app.back === 'crea') ? app.back : app.screen === 'salvataggi' ? savedFrom : PARENT[app.screen] ?? null)
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (!editor) act({ k: 'undo' }); return }
  keys.add(e.key)
  if (editor) return
  if (photo && (e.key === 'Escape' || e.key === 'Enter')) { if (e.key === 'Escape') closePhoto(); else void takePhoto(); return }
  if (telling) { if (e.key === 'Escape') endTale(); else if (e.key === 'Enter' && document.activeElement !== $('onward')) nextLine(); return }
  if (e.key === 'Escape') {
    if (ringOpen()) return closeRing()
    if (app.tool || selected.size || app.focus !== null) { setTool(null); selected.clear(); app.focus = null }
    else show('pausa')
  }
  const n = Number(e.key)
  // Ctrl + numero salva il gruppo; il numero lo richiama, se c'è, altrimenti apre la scheda
  if (n >= 1 && n <= GROUPS && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (selected.size) saveGroup(army, n - 1) }
  else if (n >= 1 && n <= 7 && !(n <= GROUPS && recallGroup(army, n - 1))) openTab(n - 1)
  if (eye.on) {
    if (e.key === 'q') turn(-1)
    if (e.key === 'e') turn(1)
    if (e.key === 'r') tilt(1)
    if (e.key === 'f') tilt(-1)
    if (e.key === 'n') resetEye()
    if (e.key === 'h') lowerWalls()
  }
  if (e.key === 'v') goToAlarm()
  if (e.key === 'b') toPosts()
  if (e.key === 'k') ringBell(app.game.s.players[me()].bell === undefined)
  if (e.key === 'c') {
    const lord = app.game.s.units.find(u => u.owner === me() && u.kind === 'signore')
    if (lord) { selected.clear(); selected.add(lord.id); [cam.x, cam.y] = toWorld(lord.x, lord.y) }
  }
  if (e.key === 't' && selected.size) army.stance = army.stance === 'attacca' ? null : 'attacca'
  if (e.key === 'g' && selected.size) army.stance = army.stance === 'pattuglia' ? null : 'pattuglia'
  if (e.key === 'x' && selected.size) halt()
  if (e.key === 'm' && selected.size && app.game.s.rules?.tactics) drillNow()
  if (e.key === 'p') $('pause').click()
  if (e.key === '+' && !app.net) setSpeed(2)
  if (e.key === '-' && !app.net) setSpeed(1)
  if (e.key === ' ') { e.preventDefault(); centre() }
}
onkeyup = e => keys.delete(e.key)
onblur = () => keys.clear()
function lowerWalls() { if (app.scene) $('lower').classList.toggle('on', app.scene.lens.lowered = !app.scene.lens.lowered) }
$('left').onclick = () => turn(-1)
$('right').onclick = () => turn(1)
$('needle').onclick = resetEye
$('steep').onclick = () => tilt(eye.toPitch > 1.5 ? -4 : 1)
$('lower').onclick = lowerWalls
onresize = () => { resize(); measure() }
resize()
function setBoxMode(on: boolean) {
  app.boxMode = on
  $('boxmode').classList.toggle('on', on)
}
$('boxmode').onclick = () => setBoxMode(!app.boxMode)
/** Al tocco i comandi sparsi stanno in un pulsante solo. */
export const fan = coarse ? createFan($('fan'), [
  { button: $('lower') as HTMLButtonElement, label: 'Mura basse', near: true },
  { button: $('left') as HTMLButtonElement, label: 'A sinistra', near: true },
  { button: $('needle') as HTMLButtonElement, label: 'Nord', near: true },
  { button: $('right') as HTMLButtonElement, label: 'A destra', near: true },
  { button: $('steep') as HTMLButtonElement, label: 'Inclina', near: true },
  { button: menuButtons.menu, label: 'Menu', near: false, once: true, glyph: GLYPH.menu },
  { button: menuButtons.rapporto, label: 'Rapporto', near: false, once: true, glyph: GLYPH.rapporto },
  { button: $('speed') as HTMLButtonElement, label: 'Velocità', near: false },
  { button: $('pause') as HTMLButtonElement, label: 'Pausa', near: false, once: true, glyph: GLYPH.pausa },
  { button: $('boxmode') as HTMLButtonElement, label: 'Riquadro', near: false, once: true, glyph: GLYPH.riquadro },
]) : null
if (fan) $('boxmode').hidden = false
