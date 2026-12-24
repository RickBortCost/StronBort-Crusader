import { BUILDINGS, UNITS, MAP, WAVES, DIFFICULTY, Difficulty, BKind, UKind, Cost } from './data'
import { Game } from './game'
import { Camera, draw, toTile, toWorld, unitSpot } from './render'
import { drawMinimap, minimapToWorld } from './minimap'

const SAVE = 'regni-di-brace'
const canvas = document.querySelector<HTMLCanvasElement>('#world')!
const ctx = canvas.getContext('2d')!
const $ = (id: string) => document.getElementById(id)!

const saved = load()
let game = saved ?? new Game()
let hasGame = !!saved && !saved.s.over
let speed = 1
/** Menu aperto: il gioco è fermo. */
type Screen = 'titolo' | 'difficolta' | 'pausa' | 'aiuto' | 'opzioni' | 'rapporto' | null
let screen = 'titolo' as Screen
let back = null as Screen
let tool: BKind | 'demolisci' | null = null
let hover: [number, number] | null = null
const selected = new Set<number>()
let paused = false
let showMap = true
const [kx, ky] = toWorld(19, 19)
const cam: Camera = { x: kx, y: ky, zoom: innerWidth < 700 ? 0.85 : 1.3 }

function load(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE)
    return raw ? new Game(JSON.parse(raw)) : null
  } catch { return null }
}
function save() {
  if (!hasGame) return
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

// --- pannello di comando ---
const toolButtons = new Map<string, HTMLButtonElement>()
function setTool(t: typeof tool) {
  tool = tool === t ? null : t
  hover = null
  for (const [k, b] of toolButtons) b.classList.toggle('on', k === tool)
}

const CATEGORIES = [
  { id: 'castello', name: 'Castello', tools: ['muro', 'porta', 'torre', 'casa'] },
  { id: 'industria', name: 'Industria', tools: ['boscaiolo', 'cava'] },
  { id: 'cibo', name: 'Cibo', tools: ['orto'] },
  { id: 'esercito', name: 'Esercito', tools: ['caserma'] },
  { id: 'macchine', name: 'Macchine', tools: ['officina'] },
] as const

const tabButtons: HTMLButtonElement[] = []
function openTab(n: number) {
  tabButtons.forEach((b, i) => b.classList.toggle('on', i === n))
  CATEGORIES.forEach((cat, i) => $('cat-' + cat.id).hidden = i !== n)
  setTool(null)
}

CATEGORIES.forEach((cat, i) => {
  tabButtons.push(button('tabs', cat.name, '', () => openTab(i)))
  const row = document.createElement('div')
  row.id = 'cat-' + cat.id
  row.className = 'row'
  $('rows').append(row)
  for (const k of cat.tools)
    toolButtons.set(k, button(row.id, BUILDINGS[k].name, price(BUILDINGS[k].cost), () => setTool(k)))
})
for (const [k, d] of Object.entries(UNITS)) {
  if (d.enemy) continue
  const row = d.from === 'officina' ? 'cat-macchine' : 'cat-esercito'
  button(row, '+ ' + d.name, price(d.cost), () => { const e = game.recruit(k as UKind); if (e) toast(e) })
}
function selectArmy() {
  setTool(null)
  game.soldiers().forEach(u => selected.add(u.id))
}
button('cat-esercito', 'Tutti', 'seleziona', selectArmy)
button('cat-macchine', 'Tutti', 'seleziona', selectArmy)
toolButtons.set('demolisci', button('tabs', 'Demolisci', '', () => setTool('demolisci')))
openTab(0)

// --- menu ---
function show(next: Screen) {
  if (next === 'aiuto' || next === 'opzioni') back = screen
  screen = next
  if (next) setTool(null)
  renderMenu()
}

function start(difficulty: Difficulty) {
  game = new Game(undefined, difficulty)
  hasGame = true
  paused = false
  $('pause').classList.remove('on')
  selected.clear()
  openTab(0)
  cam.x = kx; cam.y = ky
  save()
  show(null)
}

function menuButton(text: string, onClick: () => void, sub = '') {
  button('card', text, sub, onClick)
}
function paragraph(text: string) {
  const p = document.createElement('p')
  p.textContent = text
  $('card').append(p)
}

const TAXES = ['nessuna', 'basse', 'medie', 'alte']

function renderMenu() {
  $('overlay').hidden = !screen
  const card = $('card')
  card.innerHTML = ''
  if (!screen) return
  const title = document.createElement('h1')
  title.textContent = {
    titolo: 'Regni di Brace', difficolta: 'Scegli il grado', pausa: 'Pausa',
    aiuto: 'Come si gioca', opzioni: 'Opzioni', rapporto: 'Rapporto del regno',
  }[screen]
  card.append(title)

  if (screen === 'titolo') {
    if (hasGame) menuButton('Continua', () => show(null))
    menuButton('Nuovo assedio', () => show('difficolta'))
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
  } else if (screen === 'difficolta') {
    for (const [k, d] of Object.entries(DIFFICULTY))
      menuButton(d.name, () => start(k as Difficulty), `primo attacco dopo ${d.firstWave}s · nemici ×${d.enemies}`)
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'pausa') {
    menuButton('Riprendi', () => show(null))
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    menuButton('Menu principale', () => { save(); show('titolo') })
  } else if (screen === 'aiuto') {
    paragraph(`Resisti a ${WAVES} ondate senza perdere la rocca.`)
    paragraph('Boscaioli e cave vanno vicino a bosco e roccia. Gli orti danno pane: senza, la gente se ne va. Le case aumentano gli abitanti.')
    paragraph('Picchieri contro la cavalleria, balestrieri contro le corazze. Le macchine escono dall\'Officina e richiedono più abitanti. Ferma le torri d\'assedio prima che raggiungano le mura.')
    paragraph('Con una caserma recluti soldati. Tocca un soldato (o "Tutti"), poi la destinazione. Gli arcieri vicino a una torre hanno più gittata.')
    paragraph('PC: WASD o frecce per la vista, rotella per lo zoom, 1-5 categorie, spazio sulla rocca, P pausa, Esc annulla o menu. Mobile: trascina e pizzica.')
    menuButton('Indietro', () => show(back))
  } else if (screen === 'opzioni') {
    menuButton('Velocità', () => { speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1; renderMenu() }, `×${speed}`)
    menuButton('Minimappa', () => { showMap = !showMap; $('minimap').hidden = !showMap; renderMenu() }, showMap ? 'visibile' : 'nascosta')
    menuButton('Indietro', () => show(back))
  } else {
    const s = game.s, target = game.moraleTarget()
    paragraph(`Animo ${Math.floor(s.morale)}, tende a ${target}. ${s.res.pane <= 0 ? 'Manca il pane.' : `Tasse ${TAXES[s.tax]}: ${-s.tax * 20}.`}`)
    paragraph(target >= 50 ? (s.pop < game.housing() ? 'Arrivano nuovi abitanti.' : 'Case piene.') : 'La popolazione non cresce.')
    paragraph(`Abitanti ${Math.floor(s.pop)}/${game.housing()} · al lavoro ${game.workers()} · soldati ${game.soldiers().length}`)
    menuButton('Tasse', () => { s.tax = (s.tax + 1) % 4; renderMenu() }, TAXES[s.tax])
    menuButton('Chiudi', () => show(null))
  }
}

button('menu', 'Rapporto', '', () => show('rapporto'))
button('menu', 'Pausa', '', b => { paused = !paused; b.classList.toggle('on', paused) }).id = 'pause'
button('menu', 'Menu', '', () => show('pausa'))
$('again').onclick = () => { hasGame = false; game = new Game(); show('difficolta') }

const mini = $('minimap') as HTMLCanvasElement
const miniCtx = mini.getContext('2d')!
function minimapMove(e: PointerEvent) {
  const r = mini.getBoundingClientRect()
  ;[cam.x, cam.y] = minimapToWorld((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
}
mini.onpointerdown = e => { mini.setPointerCapture(e.pointerId); minimapMove(e) }
mini.onpointermove = e => { if (mini.hasPointerCapture(e.pointerId)) minimapMove(e) }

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
onkeydown = e => {
  if (screen) {
    if (e.key === 'Escape') show(screen === 'aiuto' || screen === 'opzioni' ? back : screen === 'difficolta' ? 'titolo' : screen === 'titolo' ? 'titolo' : null)
    return
  }
  keys.add(e.key)
  if (e.key === 'Escape') {
    if (tool || selected.size) { setTool(null); selected.clear() }
    else show('pausa')
  }
  if (e.key >= '1' && e.key <= '5') openTab(+e.key - 1)
  if (e.key === 'p') $('pause').click()
  if (e.key === ' ') { e.preventDefault(); cam.x = kx; cam.y = ky }
}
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
    `Legno ${f(s.res.legno)} · Pietra ${f(s.res.pietra)} · Pane ${f(s.res.pane)} · Oro ${f(s.res.oro)} · ${next}`
  $('morale').textContent = String(f(s.morale))
  $('morale').className = s.morale >= 50 ? 'good' : 'bad'
  $('pop').textContent = `${f(s.pop)}/${game.housing()}`
  $('gold').textContent = String(f(s.res.oro))
  $('end').hidden = !s.over || !!screen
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

  if (!paused && !screen) {
    clock += dt * speed
    for (acc += dt * speed; acc >= 0.05; acc -= 0.05) game.tick(0.05)
    if ((saveIn -= dt) <= 0) { save(); saveIn = 5 }
  }
  let ghost = null
  if (tool && tool !== 'demolisci' && hover) {
    const [x, y] = anchor(tool, hover)
    ghost = { kind: tool, x, y, ok: !game.buildError(tool, x, y) }
  }
  draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, selected, ghost, clock)
  if (showMap) drawMinimap(miniCtx, game, cam, innerWidth, innerHeight)
  hud()
  requestAnimationFrame(frame)
}
renderMenu()
addEventListener('pagehide', save)
requestAnimationFrame(frame)
