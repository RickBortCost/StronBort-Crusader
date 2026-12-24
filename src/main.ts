import { BUILDINGS, UNITS, MAP, WAVES, DIFFICULTY, Difficulty, BKind, UKind, Cost } from './data'
import { Command, Game, KEEPS, Mode, State } from './game'
import { Camera, draw, toTile, toWorld, unitSpot } from './render'
import { drawMinimap, minimapToWorld } from './minimap'
import { icon, Icon } from './icons'
import { Link, lanLink, rtcHost, rtcJoin, roomCode } from './net'

const SAVE = 'regni-di-brace'
const canvas = document.querySelector<HTMLCanvasElement>('#world')!
const ctx = canvas.getContext('2d')!
const $ = (id: string) => document.getElementById(id)!

const saved = load()
let game = saved ?? new Game()
let hasGame = !!saved && !saved.s.over
let speed = 1
/** Menu aperto: il gioco è fermo. */
type Screen = 'titolo' | 'difficolta' | 'pausa' | 'aiuto' | 'opzioni' | 'rapporto' |
  'multi' | 'ospita' | 'partecipa' | 'attesa' | 'persa' | null
let screen = 'titolo' as Screen
let back = null as Screen
let tool: BKind | 'demolisci' | null = null
let hover: [number, number] | null = null
const selected = new Set<number>()
let paused = false
let showMap = true
const cam: Camera = { x: toWorld(19, 19)[0], y: toWorld(19, 19)[1], zoom: innerWidth < 700 ? 0.85 : 1.3 }

function load(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE)
    return raw ? new Game(JSON.parse(raw)) : null
  } catch { return null }
}
// --- multigiocatore ---
interface Session { role: 'host' | 'client'; link: Link; peer: boolean; started: boolean }
let net: Session | null = null
/** Impostazioni della stanza e codici di collegamento. */
const lobby = { mode: 'coop' as Mode, difficulty: 'normale' as Difficulty, via: 'lan' as 'lan' | 'rtc', stun: false,
  room: '', offer: '', answer: '', status: '' }
let acceptAnswer: ((code: string) => Promise<void>) | null = null
/** Cambia a ogni collegamento: le risposte di tentativi superati si ignorano. */
let attempt = 0

const me = () => net?.role === 'client' && game.s.players.length > 1 ? 1 : 0
function centre() {
  const [x, y] = KEEPS[game.s.mode][me()]
  ;[cam.x, cam.y] = toWorld(x + 1, y + 1)
}

function sendState() {
  if (net?.role === 'host' && net.peer) net.link.send({ t: 'state', s: game.s, shots: game.shots, paused })
}

/** Ogni azione del giocatore passa da qui: locale, oppure spedita all'host. */
function act(c: Command, quiet = false) {
  if (net?.role === 'client') return net.link.send({ t: 'cmd', cmd: c })
  const err = game.command(me(), c)
  if (err && !quiet) toast(err)
}

function setPaused(v: boolean) {
  paused = v
  $('pause').classList.toggle('on', v)
}

function leave() {
  attempt++
  net?.link.close()
  net = null
  acceptAnswer = null
  const s = load()
  game = s ?? new Game()
  hasGame = !!s && !s.s.over
  setPaused(false)
  selected.clear()
  centre()
}

function onMessage(msg: any) {
  if (!net || !msg) return
  if (net.role === 'host') {
    if (msg.t === 'cmd') {
      const err = game.command(1, msg.cmd)
      if (err && (msg.cmd?.k === 'recruit' || msg.cmd?.k === 'order')) net.link.send({ t: 'msg', text: err })
    } else if (msg.t === 'pause') setPaused(!!msg.v)
    return
  }
  if (msg.t === 'msg') toast(String(msg.text))
  if (msg.t !== 'state') return
  const state = msg.s as State
  const fresh = !net.started || state.nextId < game.s.nextId
  if (fresh) { game = new Game(state); selected.clear() } else game.apply(state)
  game.shots = msg.shots
  setPaused(!!msg.paused)
  if (fresh) { net.started = true; centre(); show(null) }
}

function onPeer(on: boolean) {
  if (!net) return
  net.peer = on
  if (on) {
    lobby.status = 'Collegato.'
    if (net.role === 'host') {
      if (!net.started) {
        game = new Game(undefined, lobby.difficulty, lobby.mode)
        net.started = true
        selected.clear()
        centre()
      }
      setPaused(false)
      sendState()
      show(null)
    }
  } else if (net.started) show('persa')
}

function attach(role: 'host' | 'client', link: Link) {
  net = { role, link, peer: false, started: net?.started ?? false }
  link.onMessage = onMessage
  link.onPeer = onPeer
  link.onClose = reason => {
    if (net?.link !== link) return
    lobby.status = reason
    if (screen === 'attesa' || screen === 'partecipa') renderMenu()
    else show('persa')
  }
}

/** Apre (o riapre) la stanza come host o ci entra come ospite. */
async function connect(role: 'host' | 'client') {
  const mine = ++attempt
  const started = net?.started ?? false
  net?.link.close()
  net = null
  lobby.status = 'Collegamento in corso…'
  if (role === 'host') { lobby.offer = lobby.answer = ''; show('attesa') } else renderMenu()
  try {
    if (lobby.via === 'lan') {
      const link = await lanLink(role, lobby.room)
      if (mine !== attempt) return link.close()
      attach(role, link)
      lobby.status = role === 'host' ? 'In attesa del secondo giocatore…' : 'In attesa dell’host…'
    } else if (role === 'host') {
      const r = await rtcHost(lobby.stun)
      if (mine !== attempt) return r.link.close()
      attach(role, r.link)
      lobby.offer = r.code
      acceptAnswer = r.accept
      lobby.status = 'Invia il codice e incolla la risposta.'
    } else {
      const r = await rtcJoin(lobby.offer, lobby.stun)
      if (mine !== attempt) return r.link.close()
      attach(role, r.link)
      lobby.answer = r.code
      lobby.status = 'Invia la risposta all’host e attendi.'
    }
    if (net) (net as Session).started = started && role === 'host'
  } catch (e) {
    if (mine !== attempt) return
    lobby.status = e instanceof Error ? e.message : 'Collegamento non riuscito'
  }
  renderMenu()
}

function save() {
  if (!hasGame || net) return
  try { localStorage.setItem(SAVE, JSON.stringify(game.s)) } catch { /* archivio non disponibile */ }
}

let toastTimer = 0
function toast(msg: string) {
  $('toast').textContent = msg
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => $('toast').textContent = '', 1800)
}

const price = (c: Cost) => Object.entries(c).map(([r, n]) => `<span class="qty">${icon(r as keyof Cost)}${n}</span>`).join(' ')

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
  button(row, '+ ' + d.name, price(d.cost), () => act({ k: 'recruit', kind: k as UKind }))
}
function selectArmy() {
  setTool(null)
  game.soldiers(me()).forEach(u => selected.add(u.id))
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
  if (net) leave()
  game = new Game(undefined, difficulty)
  hasGame = true
  setPaused(false)
  selected.clear()
  openTab(0)
  centre()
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

function field(label: string, value: string, readOnly: boolean, onInput?: (v: string) => void) {
  paragraph(label)
  const t = document.createElement('textarea')
  t.value = value
  t.readOnly = readOnly
  t.rows = 3
  t.spellcheck = false
  t.setAttribute('aria-label', label)
  t.oninput = () => onInput?.(t.value)
  t.onfocus = () => { if (readOnly) t.select() }
  $('card').append(t)
}
function choice(text: string, sub: string, next: () => void) {
  menuButton(text, () => { next(); renderMenu() }, sub)
}

function renderLobby() {
  const via = () => choice('Collegamento', lobby.via === 'lan' ? 'LAN / Wi-Fi (server)' : 'WebRTC (codici)',
    () => lobby.via = lobby.via === 'lan' ? 'rtc' : 'lan')
  const stun = () => {
    if (lobby.via === 'rtc') choice('Anche via Internet', lobby.stun ? 'sì (usa un server STUN di Google)' : 'no, solo rete locale',
      () => lobby.stun = !lobby.stun)
  }
  if (screen === 'multi') {
    paragraph('Due giocatori. L’host crea la partita, l’ospite si collega.')
    menuButton('Ospita', () => show('ospita'))
    menuButton('Partecipa', () => { lobby.status = lobby.offer = lobby.answer = ''; show('partecipa') })
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'ospita') {
    choice('Modalità', lobby.mode === 'coop' ? 'cooperativa: insieme contro le ondate' : 'sfida: abbatti la rocca avversaria',
      () => lobby.mode = lobby.mode === 'coop' ? 'sfida' : 'coop')
    if (lobby.mode === 'coop') choice('Grado', DIFFICULTY[lobby.difficulty].name, () => {
      const all = Object.keys(DIFFICULTY) as Difficulty[]
      lobby.difficulty = all[(all.indexOf(lobby.difficulty) + 1) % all.length]
    })
    via(); stun()
    menuButton('Crea partita', () => { lobby.room = roomCode(); void connect('host') })
    menuButton('Indietro', () => show('multi'))
  } else if (screen === 'partecipa') {
    via(); stun()
    if (lobby.via === 'lan') {
      paragraph('Codice della stanza:')
      const input = document.createElement('input')
      input.value = lobby.room
      input.maxLength = 4
      input.autocapitalize = 'characters'
      input.setAttribute('aria-label', 'Codice della stanza')
      input.oninput = () => lobby.room = input.value.trim().toUpperCase()
      $('card').append(input)
      menuButton('Entra', () => void connect('client'))
    } else {
      field('Codice dell’host:', lobby.offer, false, v => lobby.offer = v)
      menuButton('Crea risposta', () => void connect('client'))
      if (lobby.answer) field('La tua risposta (inviala all’host):', lobby.answer, true)
    }
    paragraph(lobby.status)
    menuButton('Indietro', () => { leave(); show('multi') })
  } else if (screen === 'attesa') {
    if (lobby.via === 'lan') {
      paragraph('L’altro giocatore apre questo stesso indirizzo, sceglie Multigiocatore › Partecipa e scrive il codice:')
      const code = document.createElement('h1')
      code.textContent = lobby.room
      $('card').append(code)
    } else if (lobby.offer) {
      field('1. Invia questo codice:', lobby.offer, true)
      let answer = ''
      field('2. Incolla la risposta:', '', false, v => answer = v)
      menuButton('Collega', () => {
        void acceptAnswer?.(answer).catch(() => { lobby.status = 'Risposta non valida.'; renderMenu() })
      })
    }
    paragraph(lobby.status)
    menuButton('Annulla', () => { leave(); show('multi') })
  } else {
    paragraph(lobby.status || 'L’altro giocatore si è scollegato. La partita è ferma.')
    if (net?.role === 'host') menuButton('Aspetta / ricollega', () => void connect('host'))
    else if (lobby.via === 'lan') menuButton('Riprova', () => void connect('client'))
    else menuButton('Nuovi codici', () => { lobby.offer = lobby.answer = lobby.status = ''; show('partecipa') })
    menuButton('Esci', () => { leave(); show('titolo') })
  }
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
    multi: 'Multigiocatore', ospita: 'Nuova stanza', partecipa: 'Partecipa', attesa: 'In attesa', persa: 'Collegamento perso',
  }[screen]
  card.append(title)

  if (screen === 'titolo') {
    if (hasGame) menuButton('Continua', () => show(null))
    menuButton('Nuovo assedio', () => show('difficolta'))
    // data-solo: pagine che bloccano rete e WebRTC
    if (!('solo' in document.documentElement.dataset)) menuButton('Multigiocatore', () => show('multi'))
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
  } else if (screen === 'difficolta') {
    for (const [k, d] of Object.entries(DIFFICULTY))
      menuButton(d.name, () => start(k as Difficulty), d.about)
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'pausa') {
    menuButton('Riprendi', () => show(null))
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    menuButton(net ? 'Abbandona la partita' : 'Menu principale', () => { if (net) leave(); else save(); show('titolo') })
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
  } else if (screen !== 'rapporto') {
    renderLobby()
  } else {
    const s = game.s.players[me()], target = game.moraleTarget(me())
    paragraph(`Animo ${Math.floor(s.morale)}, tende a ${target}. ${s.res.pane <= 0 ? 'Manca il pane.' : `Tasse ${TAXES[s.tax]}: ${-s.tax * 20}.`}`)
    paragraph(target >= 50 ? (s.pop < game.housing(me()) ? 'Arrivano nuovi abitanti.' : 'Case piene.') : 'La popolazione non cresce.')
    paragraph(`Abitanti ${Math.floor(s.pop)}/${game.housing(me())} · al lavoro ${game.workers(me())} · soldati ${game.soldiers(me()).length}`)
    menuButton('Tasse', () => { const v = (s.tax + 1) % 4; act({ k: 'tax', v }); s.tax = v; renderMenu() }, TAXES[s.tax])
    menuButton('Chiudi', () => show(null))
  }
}

button('menu', 'Rapporto', '', () => show('rapporto'))
button('menu', 'Pausa', '', () => {
  setPaused(!paused)
  if (net?.role === 'client') net.link.send({ t: 'pause', v: paused })
}).id = 'pause'
button('menu', 'Menu', '', () => show('pausa'))
$('again').onclick = () => {
  if (net?.role === 'host') {
    game = new Game(undefined, game.s.difficulty, game.s.mode)
    selected.clear(); centre(); sendState()
  } else if (!net) { hasGame = false; game = new Game(); show('difficolta') }
}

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
  if (tool === 'demolisci') {
    if (game.occ.get(t[1] * MAP + t[0])?.owner === me()) act({ k: 'demolish', x: t[0], y: t[1] }, true)
    return
  }
  if (!tool) return
  const [x, y] = anchor(tool, t)
  const err = game.buildError(tool, x, y, me())
  if (!err) act({ k: 'build', kind: tool, x, y }, quiet)
  else if (!quiet) toast(err)
}

function tap(e: PointerEvent) {
  const t = tileAt(e)
  if (tool) return place(t)
  const wx = (e.clientX - innerWidth / 2) / cam.zoom + cam.x
  const wy = (e.clientY - innerHeight / 2) / cam.zoom + cam.y
  const hit = game.soldiers(me()).find(u => {
    const { x: ux, y: uy } = unitSpot(game, u)
    return Math.abs(wx - ux) < 16 && wy > uy - 30 && wy < uy + 8
  })
  if (hit) {
    if (!e.shiftKey) selected.clear()
    selected.add(hit.id)
  } else if (selected.size) act({ k: 'order', ids: [...selected], x: t[0], y: t[1] })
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
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
  if (screen) {
    if (['multi', 'ospita', 'partecipa', 'attesa', 'persa'].includes(screen)) return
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
  if (e.key === ' ') { e.preventDefault(); centre() }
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

let shownStats = ''
for (const el of document.querySelectorAll<HTMLElement>('[data-ico]'))
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.ico as Icon) + ' ')
function hud() {
  const s = game.s, mine = s.players[me()], f = Math.floor
  const raiders = s.units.filter(u => u.owner < 0).length
  const next = s.mode === 'sfida' ? 'abbatti la rocca avversaria'
    : s.wave >= WAVES ? `ultima ondata: ${raiders} nemici` : `ondate ${s.wave}/${WAVES}`
  const stats = (['legno', 'pietra', 'pane', 'oro'] as const).map(r => `<span class="qty">${icon(r)}${f(mine.res[r])}</span>`).join('') + `<span>${next}</span>`
  if (stats !== shownStats) $('stats').innerHTML = shownStats = stats
  $('morale').textContent = String(f(mine.morale))
  $('morale').className = mine.morale >= 50 ? 'good' : 'bad'
  $('pop').textContent = `${f(mine.pop)}/${game.housing(me())}`
  $('gold').textContent = String(f(mine.res.oro))
  $('end').hidden = !s.over || !!screen
  $('again').hidden = net?.role === 'client'
  $('endtext').textContent = s.mode === 'sfida'
    ? (s.winner === me() ? 'Vittoria: la rocca avversaria è caduta.' : 'Sconfitta: la tua rocca è caduta.')
    : s.over === 'vittoria' ? 'Vittoria: il regno resiste.' : 'La rocca è caduta.'
}

/** La simulazione gira in solo e sull'host; l'ospite riceve lo stato. */
let simulated = performance.now(), acc = 0, saveIn = 0, sendIn = 0
function simulate() {
  const now = performance.now()
  // con la scheda nascosta i timer rallentano: in rete si recupera fino a 1,5 s
  const dt = Math.min(net ? 1.5 : 0.25, (now - simulated) / 1000)
  simulated = now
  if (net?.role === 'client') {
    for (const sh of game.shots) sh.t -= dt
    game.shots = game.shots.filter(sh => sh.t > 0)
    return
  }
  // in rete i menu non fermano la partita
  const running = net ? net.peer && net.started && !paused : !paused && !screen
  if (running) {
    for (acc += dt * (net ? 1 : speed); acc >= 0.05; acc -= 0.05) game.tick(0.05)
    if ((saveIn -= dt) <= 0) { save(); saveIn = 5 }
  }
  if (net && (sendIn -= dt) <= 0) { sendState(); sendIn = 1 / 15 }
}
setInterval(simulate, 33)

let last = performance.now(), clock = 0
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

  if (!paused && (net || !screen)) clock += dt * (net ? 1 : speed)
  let ghost = null
  if (tool && tool !== 'demolisci' && hover) {
    const [x, y] = anchor(tool, hover)
    ghost = { kind: tool, x, y, ok: !game.buildError(tool, x, y, me()) }
  }
  draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, selected, ghost, clock)
  if (showMap) drawMinimap(miniCtx, game, cam, innerWidth, innerHeight)
  hud()
  requestAnimationFrame(frame)
}
renderMenu()
addEventListener('pagehide', save)
requestAnimationFrame(frame)
