import { BUILDINGS, UNITS, MAP, WAVES, BKind, UKind, Cost } from './data'
import { Game } from './game'
import { Camera, draw, toTile, toWorld, unitSpot } from './render'

const SAVE = 'regni-di-brace'
const canvas = document.querySelector('canvas')!
const ctx = canvas.getContext('2d')!
const $ = (id: string) => document.getElementById(id)!

let game = load() ?? new Game()
let tool: BKind | 'demolisci' | null = null
let hover: [number, number] | null = null
const selected = new Set<number>()
let paused = false
const [kx, ky] = toWorld(19, 19)
const cam: Camera = { x: kx, y: ky, zoom: innerWidth < 700 ? 0.7 : 1 }

function load(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE)
    return raw ? new Game(JSON.parse(raw)) : null
  } catch { return null }
}
function save() {
  try { localStorage.setItem(SAVE, JSON.stringify(game.s)) } catch { /* archivio non disponibile */ }
}

let toastTimer = 0
function toast(msg: string) {
  $('toast').textContent = msg
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => $('toast').textContent = '', 1800)
}

const price = (c: Cost) => Object.entries(c).map(([r, n]) => `${n} ${r}`).join(', ')

function button(parent: string, text: string, sub: string, onClick: (b: HTMLButtonElement) => void) {
  const b = document.createElement('button')
  b.innerHTML = `${text}<small>${sub}</small>`
  b.onclick = () => onClick(b)
  $(parent).append(b)
  return b
}

const toolButtons = new Map<string, HTMLButtonElement>()
function setTool(t: typeof tool) {
  tool = tool === t ? null : t
  hover = null
  for (const [k, b] of toolButtons) b.classList.toggle('on', k === tool)
}
for (const [k, d] of Object.entries(BUILDINGS))
  if (k !== 'rocca') toolButtons.set(k, button('bar', d.name, price(d.cost), () => setTool(k as BKind)))
toolButtons.set('demolisci', button('bar', 'Demolisci', '', () => setTool('demolisci')))
for (const k of ['arciere', 'lanciere'] as UKind[])
  button('bar', '+ ' + UNITS[k].name, price(UNITS[k].cost), () => { const e = game.recruit(k); if (e) toast(e) })
button('bar', 'Esercito', 'seleziona', () => { setTool(null); game.soldiers().forEach(u => selected.add(u.id)) })

button('menu', 'Tasse', '', () => { game.s.tax = (game.s.tax + 1) % 4 }).id = 'tax'
button('menu', 'Pausa', '', b => { paused = !paused; b.classList.toggle('on', paused) })
button('menu', 'Nuova', '', () => {
  if (!confirm('Iniziare una nuova partita?')) return
  restart()
})
function restart() { game = new Game(); selected.clear(); setTool(null); save() }
$('again').onclick = restart

function tileAt(e: PointerEvent) { return toTile(cam, innerWidth, innerHeight, e.clientX, e.clientY) }

/** Casella d'angolo tale che l'edificio sia centrato sul puntatore. */
function anchor(kind: BKind, [x, y]: [number, number]): [number, number] {
  const o = BUILDINGS[kind].size >> 1
  return [x - o, y - o]
}

function place(t: [number, number], quiet = false) {
  if (tool === 'demolisci') { game.demolish(...t); return }
  if (!tool) return
  const [x, y] = anchor(tool, t)
  const err = game.buildError(tool, x, y)
  if (!err) game.build(tool, x, y)
  else if (!quiet) toast(err)
}

function tap(e: PointerEvent) {
  const t = tileAt(e)
  if (tool) return place(t)
  const wx = (e.clientX - innerWidth / 2) / cam.zoom + cam.x
  const wy = (e.clientY - innerHeight / 2) / cam.zoom + cam.y
  const hit = game.soldiers().find(u => {
    const { x: ux, y: uy } = unitSpot(game, u)
    return Math.abs(wx - ux) < 16 && wy > uy - 30 && wy < uy + 8
  })
  if (hit) {
    if (!e.shiftKey) selected.clear()
    selected.add(hit.id)
  } else if (selected.size) {
    if (!game.order([...selected], ...t)) toast('Non raggiungibile')
  }
}

// --- puntatore: mouse e tocco ---
const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number }>()
let dragged = false
const painting = () => tool === 'muro' || tool === 'demolisci'

canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button })
  if (pointers.size === 1) dragged = false
  else dragged = true
}

canvas.onpointermove = e => {
  const p = pointers.get(e.pointerId)
  if (tool) hover = tileAt(e)
  if (!p) return
  const before = [...pointers.values()].map(q => ({ x: q.x, y: q.y }))
  const dx = e.clientX - p.x, dy = e.clientY - p.y
  p.x = e.clientX; p.y = e.clientY
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y)
    const d1 = Math.hypot(a.x - b.x, a.y - b.y)
    if (d0 > 0) zoom(d1 / d0)
    cam.x -= dx / 2 / cam.zoom; cam.y -= dy / 2 / cam.zoom
    return
  }
  if (!dragged && Math.hypot(p.x - p.sx, p.y - p.sy) < 8) return
  if (painting() && p.button === 0) {
    if (!dragged) place(toTile(cam, innerWidth, innerHeight, p.sx, p.sy), true)
    place(tileAt(e), true)
  } else {
    cam.x -= dx / cam.zoom; cam.y -= dy / cam.zoom
  }
  dragged = true
}

canvas.onpointerup = e => {
  const p = pointers.get(e.pointerId)
  pointers.delete(e.pointerId)
  if (!p || dragged) return
  if (p.button === 2) { setTool(null); selected.clear() }
  else if (p.button === 0) tap(e)
}
canvas.onpointercancel = e => { pointers.delete(e.pointerId) }
canvas.oncontextmenu = e => e.preventDefault()

function zoom(f: number) { cam.zoom = Math.min(2, Math.max(0.4, cam.zoom * f)) }
canvas.onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1) }

const keys = new Set<string>()
onkeydown = e => { keys.add(e.key); if (e.key === 'Escape') { setTool(null); selected.clear() } }
onkeyup = e => keys.delete(e.key)
onblur = () => keys.clear()

function resize() {
  const dpr = Math.min(devicePixelRatio, 2)
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
}
onresize = resize
resize()

function hud() {
  const s = game.s, f = Math.floor
  const enemies = s.units.filter(u => UNITS[u.kind].enemy).length
  const next = s.wave >= WAVES ? `ultima ondata: ${enemies} nemici` : `ondata ${s.wave + 1}/${WAVES} tra ${Math.ceil(s.timer)}s`
  $('stats').textContent =
    `Legno ${f(s.res.legno)} · Pietra ${f(s.res.pietra)} · Pane ${f(s.res.pane)} · Oro ${f(s.res.oro)} · ` +
    `Abitanti ${f(s.pop)}/${game.housing()} · Animo ${f(s.morale)} · ${next}`
  $('tax').innerHTML = `Tasse<small>${['nessuna', 'basse', 'medie', 'alte'][s.tax]}</small>`
  $('end').hidden = !s.over
  $('endtext').textContent = s.over === 'vittoria' ? 'Vittoria: il regno resiste.' : 'La rocca è caduta.'
}

let last = performance.now(), acc = 0, saveIn = 0, clock = 0
function frame(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  const pan = 500 * dt / cam.zoom
  if (keys.has('ArrowLeft') || keys.has('a')) cam.x -= pan
  if (keys.has('ArrowRight') || keys.has('d')) cam.x += pan
  if (keys.has('ArrowUp') || keys.has('w')) cam.y -= pan
  if (keys.has('ArrowDown') || keys.has('s')) cam.y += pan
  cam.x = Math.max(-MAP * 32, Math.min(MAP * 32, cam.x))
  cam.y = Math.max(0, Math.min(MAP * 32, cam.y))

  if (!paused) {
    clock += dt
    for (acc += dt; acc >= 0.05; acc -= 0.05) game.tick(0.05)
    if ((saveIn -= dt) <= 0) { save(); saveIn = 5 }
  }
  let ghost = null
  if (tool && tool !== 'demolisci' && hover) {
    const [x, y] = anchor(tool, hover)
    ghost = { kind: tool, x, y, ok: !game.buildError(tool, x, y) }
  }
  draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, selected, ghost, clock)
  hud()
  requestAnimationFrame(frame)
}
addEventListener('pagehide', save)
requestAnimationFrame(frame)
