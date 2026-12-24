import { OIL, BUILDINGS, UNITS, MAP, WAVES, DIFFICULTY, Difficulty, LORDS, LordId, MISSIONS, RESOURCES, PRICES, LOT, BKind, UKind, Cost, Res } from './data'
import { Building, Command, Game, KEEPS, Mode, State, Terrain, onGrid } from './game'
import { createGL } from './glcanvas'
import { settings, saveSettings } from './settings'
import { play, speak, unlock, setBattle } from './audio'
import { PRESETS, presetTerrain, encode, decode as decodeMap, customMaps, storeMaps, clearKeeps, isMap } from './maps'
import { startTutorial, stopTutorial, tutorial, tutorialMoved } from './tutorial'
import { SLOTS, readSlot, writeSlot, restore, download, upload } from './saves'
import type { FromSim, ToSim } from './sim.worker'
import { idx, inside } from './path'
import { Camera, draw, effects, HEIGHT, toMap, toTile, toWorld, unitSpot } from './render'
import { drawMinimap, minimapToWorld } from './minimap'
import { icon, Icon } from './icons'
import { Army, GROUPS, armyPanel, saveGroup, recallGroup } from './army'
import { Link, lanLink, rtcHost, rtcJoin, roomCode } from './net'

const SAVE = 'regni-di-brace'
const CAMPAIGN = 'regni-di-brace-campagna'
/** Ultima partita di rete ospitata, per riprenderla. */
const NET_SAVE = 'regni-di-brace-rete'
/** Ultima missione sbloccata. */
function unlocked() {
  try { return Number(localStorage.getItem(CAMPAIGN)) || 0 } catch { return 0 }
}
const canvas = document.querySelector<HTMLCanvasElement>('#world')!
// con la qualità alta si disegna in WebGL; altrimenti, o se manca, con il canvas normale
const ctx = (settings.quality === 'alta' && createGL(canvas)) || canvas.getContext('2d', { alpha: false })!
const coarse = matchMedia('(pointer: coarse)').matches
effects.citizens = effects.ambience = settings.quality === 'alta'
effects.weather = settings.quality === 'alta' && !coarse
const $ = (id: string) => document.getElementById(id)!

const saved = load()
let game = saved ?? new Game()
let hasGame = !!saved && !saved.s.over
let speed = 1
/** Menu aperto: il gioco è fermo. */
type Screen = 'titolo' | 'campagna' | 'salvataggi' | 'difficolta' | 'pausa' | 'aiuto' | 'opzioni' | 'rapporto' |
  'multi' | 'ospita' | 'partecipa' | 'attesa' | 'persa' | null
let screen = 'titolo' as Screen
let back = null as Screen
let tool: BKind | 'demolisci' | null = null
let hover: [number, number] | null = null
const selected = new Set<number>()
const army: Army = { selected, groups: Array.from({ length: GROUPS }, () => new Set<number>()), stance: null, formation: 'blocco' }
/** Al tocco: il dito disegna il riquadro invece di spostare la vista. */
let boxMode = false
const forget = () => { selected.clear(); army.groups.forEach(g => g.clear()); army.stance = null }
/** Edificio di cui è aperto il riquadro. */
let focus: number | null = null
/** Modalità della prossima partita in solitaria. */
let newMode: Mode = 'conquista'
/** Terreno della prossima partita. */
let desert = false
/** Mappa della prossima partita: id di una predefinita, oppure "tua:nome". */
let mapChoice = 'pianura'
let paused = false
let showMap = true
const cam: Camera = { x: 0, y: 0, zoom: innerWidth < 700 ? 0.85 : 1.2 }

function load(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE)
    const state = raw ? JSON.parse(raw) : null
    return [2, 3, 4].includes(state?.v as number) ? new Game(state!) : null
  } catch { return null }
}
// --- multigiocatore ---
interface Session { role: 'host' | 'client'; link: Link; peer: boolean; started: boolean }
let net: Session | null = null
/** Impostazioni della stanza e codici di collegamento. */
const lobby = { mode: 'coop' as Mode, lord: 'ferro' as LordId, via: 'lan' as 'lan' | 'rtc', stun: false,
  room: '', offer: '', answer: '', status: '' }
let acceptAnswer: ((code: string) => Promise<void>) | null = null
/** Cambia a ogni collegamento: le risposte di tentativi superati si ignorano. */
let attempt = 0

const me = () => net?.role === 'client' && game.s.players.length > 1 ? 1 : 0
function centre() {
  focus = null
  const [x, y] = KEEPS[game.s.mode][me()]
  ;[cam.x, cam.y] = toWorld(x + 1, y + 1)
}

function sendState() {
  if (net?.role === 'host' && net.peer) net.link.send({ t: 'state', s: game.s, shots: game.shots, paused })
}

// --- simulazione a parte, per le partite in solitaria ---
function createSim() {
  try {
    const w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })
    w.onerror = () => { sim = null }
    w.onmessage = (e: MessageEvent<FromSim>) => {
      const m = e.data
      if (m.t === 'msg') return toast(m.text)
      // gli stati di una partita ormai lasciata si ignorano
      if (m.gen !== generation || net || game !== mirrored) return
      game.apply(m.s)
      game.shots = m.shots
    }
    return w
  } catch { return null }
}
let sim: Worker | null = createSim()
let mirrored: Game | null = null, generation = 0
const toSim = (m: ToSim) => sim?.postMessage(m)
function syncSim() {
  if (!sim || mirrored === game) return
  mirrored = game
  toSim({ t: 'init', gen: ++generation, s: game.s })
}

/** Ogni azione del giocatore passa da qui: locale, al worker, oppure spedita all'host. */
function act(c: Command, quiet = false) {
  if (!quiet && c.k === 'trade') play('coin')
  if (!quiet && c.k === 'recruit') play('recruit')
  if (net?.role === 'client') return net.link.send({ t: 'cmd', cmd: c })
  if (!net && sim) { syncSim(); return toSim({ t: 'cmd', p: me(), cmd: c, quiet }) }
  const err = game.command(me(), c)
  if (err && !quiet) toast(err)
}

function setPaused(v: boolean) {
  paused = v
  $('pause').classList.toggle('on', v)
}

function leave() {
  if (net) save()
  attempt++
  resume = null
  net?.link.close()
  net = null
  acceptAnswer = null
  const s = load()
  game = s ?? new Game()
  hasGame = !!s && !s.s.over
  setPaused(false)
  forget()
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
  if (fresh) { game = new Game(state); forget() } else game.apply(state)
  game.shots = msg.shots
  setPaused(!!msg.paused)
  if (fresh) { net.started = true; centre(); show(null) }
  else if (screen === 'persa') show(null)
}

function onPeer(on: boolean) {
  if (!net) return
  net.peer = on
  if (on) {
    tries = 0
    lobby.status = 'Collegato.'
    if (net.role === 'host') {
      if (!net.started) {
        game = resume ?? new Game(undefined, 'normale', lobby.mode, { lord: lobby.lord, desert })
        resume = null
        net.started = true
        forget()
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
    else {
      show('persa')
      retry(role)
    }
  }
}

/** In LAN si ritenta da soli, con lo stesso codice di stanza. */
let tries = 0
function retry(role: 'host' | 'client') {
  if (lobby.via !== 'lan' || !net?.started || tries >= 30) return
  tries++
  const mine = attempt
  setTimeout(async () => {
    if (mine !== attempt || screen !== 'persa') return
    try {
      const link = await lanLink(role, lobby.room)
      if (mine !== attempt) return link.close()
      net?.link.close()
      attach(role, link)
    } catch {
      retry(role)
    }
    renderMenu()
  }, 3000)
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

function netSave(): Game | null {
  try {
    const g = restore(JSON.parse(localStorage.getItem(NET_SAVE) ?? 'null'))
    return g && !g.s.over && (g.s.mode === 'coop' || g.s.mode === 'sfida') ? g : null
  } catch { return null }
}
/** Partita di rete da riprendere appena l'ospite si collega. */
let resume: Game | null = null

function save() {
  if (net?.role === 'host' && net.started)
    try { localStorage.setItem(NET_SAVE, JSON.stringify(game.s)) } catch { /* archivio non disponibile */ }
  if (!hasGame || net || editor) return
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
/** Pulsanti da oscurare quando mancano le risorse. */
const priced: { b: HTMLButtonElement; ok: () => boolean }[] = []
const canRecruit = (kind: UKind) => {
  const d = UNITS[kind], p = game.s.players[me()]
  return game.canAfford(d.cost, me()) && p.pop - game.workers(me()) - game.crewUsed(me()) >= (d.crew ?? 1) &&
    game.s.buildings.some(b => b.owner === me() && b.kind === d.from)
}
function setTool(t: typeof tool) {
  tool = tool === t ? null : t
  hover = null
  if (tool) focus = null
  for (const [k, b] of toolButtons) b.classList.toggle('on', k === tool)
}

const CATEGORIES = [
  { id: 'castello', name: 'Castello', tools: ['muro', 'porta', 'torre', 'fossato', 'ponte', 'pece', 'casa'] },
  { id: 'industria', name: 'Industria', tools: ['boscaiolo', 'cava', 'miniera', 'mercato'] },
  { id: 'cibo', name: 'Cibo', tools: ['orto', 'fattoria', 'mulino', 'forno'] },
  { id: 'armi', name: 'Armi', tools: ['arcaio', 'lanciaio', 'fabbro'] },
  { id: 'popolo', name: 'Popolo', tools: ['taverna', 'cappella', 'giardino', 'gogna'] },
  { id: 'esercito', name: 'Esercito', tools: ['caserma', 'campo'] },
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
  for (const k of cat.tools) {
    const b = button(row.id, BUILDINGS[k].name, price(BUILDINGS[k].cost), () => setTool(k))
    toolButtons.set(k, b)
    priced.push({ b, ok: () => game.canAfford(BUILDINGS[k].cost, me()) })
  }
})
for (const [k, d] of Object.entries(UNITS)) {
  if (d.enemy) continue
  const row = d.from === 'officina' ? 'cat-macchine' : 'cat-esercito'
  priced.push({ b: button(row, '+ ' + d.name, price(d.cost), () => act({ k: 'recruit', kind: k as UKind })), ok: () => canRecruit(k as UKind) })
}
function selectArmy() {
  setTool(null)
  game.soldiers(me()).forEach(u => selected.add(u.id))
}
button('cat-esercito', 'Tutti', 'seleziona', selectArmy)
button('cat-macchine', 'Tutti', 'seleziona', selectArmy)
toolButtons.set('demolisci', button('tabs', 'Demolisci', '', () => setTool('demolisci')))
openTab(0)

// --- riquadro dell'edificio ---
const popup = $('popup')
let popupKey = ''
let popupLive: (() => void)[] = []
const focused = () => game.s.buildings.find(b => b.id === focus) ?? null

function fillPopup(b: Building) {
  const d = BUILDINGS[b.kind], mine = b.owner === me()
  popup.innerHTML = `<header><h2></h2></header>`
  popup.querySelector('h2')!.textContent = mine ? d.name : `${d.name} (nemico)`
  const add = (parent: Element, html: string, onClick: () => void, ok?: () => boolean) => {
    const btn = document.createElement('button')
    btn.innerHTML = html
    btn.onclick = onClick
    parent.append(btn)
    if (ok) popupLive.push(() => btn.classList.toggle('poor', !ok()))
    return btn
  }
  add(popup.querySelector('header')!, '✕', () => focus = null).setAttribute('aria-label', 'Chiudi')
  const cur = () => focused() ?? b
  const bx = Math.floor(b.x), by = Math.floor(b.y)
  const text = (value: () => string) => {
    const p = document.createElement('p')
    popup.append(p)
    popupLive.push(() => p.textContent = value())
  }
  text(() => `Resistenza ${Math.ceil(cur().hp)}/${d.hp}`)
  if (!mine) return
  const grid = document.createElement('div')
  grid.className = 'grid'
  const troops = (from: BKind) => {
    for (const [k, u] of Object.entries(UNITS))
      if (!u.enemy && u.from === from)
        add(grid, `${u.name}<small>${price(u.cost)}${u.crew ? ` · ${icon('abitanti')}${u.crew}` : ''}</small>`,
          () => act({ k: 'recruit', kind: k as UKind }), () => canRecruit(k as UKind))
  }
  const free = () => Math.max(0, Math.floor(game.s.players[me()].pop - game.workers(me()) - game.crewUsed(me())))
  switch (b.kind) {
    case 'caserma':
    case 'officina':
      text(() => `Abitanti liberi: ${free()}`)
      troops(b.kind)
      break
    case 'campo':
      text(() => `Soldati: ${game.soldiers(me()).length}. Le reclute si schierano qui.`)
      add(grid, 'Adunata<small>tutto l’esercito qui</small>', () =>
        act({ k: 'order', ids: game.soldiers(me()).map(u => u.id), x: bx + 2, y: by + 2 }))
      add(grid, 'Seleziona<small>tutto l’esercito</small>', () => { selectArmy(); focus = null })
      break
    case 'rocca':
      text(() => `Abitanti ${Math.floor(game.s.players[me()].pop)}/${game.housing(me())} · animo ${Math.floor(game.s.players[me()].morale)}`)
      add(grid, `Tasse<small>${TAXES[game.s.players[me()].tax]}</small>`, () => {
        const v = (game.s.players[me()].tax + 1) % 4
        act({ k: 'tax', v })
        game.s.players[me()].tax = v
        popupKey = ''
      })
      break
    case 'taverna':
      text(() => `${cur().active ? 'Aperta' : 'Chiusa: serve un abitante libero e del pane'} · +8 animo, consuma pane`)
      break
    case 'cappella':
      text(() => '+8 animo (al massimo due contano)')
      break
    case 'giardino':
      text(() => '+5 animo, −5% produzione')
      break
    case 'gogna':
      text(() => '−5 animo, +8% produzione')
      break
    case 'pece':
      text(() => cur().burn === undefined ? 'In agguato: serve un arciere o balestriere a tiro.' : 'In fiamme!')
      break
    case 'porta':
      text(() => cur().oil ? `Olio pronto: ${cur().oil!.left} colate.` : 'Con l’olio bollente colpisce chi arriva sotto.')
      add(grid, `Olio bollente<small>${price(OIL.cost)}</small>`, () => act({ k: 'oil', x: bx, y: by }), () => !game.oilError(bx, by, me()))
      break
    case 'casa':
      text(() => `+6 abitanti · ${(game.s.folk ?? []).filter(p => p.home === cur().id && p.back === undefined).length} popolani`)
      break
    case 'mercato':
      text(() => cur().active ? `Lotti da ${LOT}. In alto compri, in basso vendi.` : 'Chiuso: serve un abitante libero.')
      for (const sell of [false, true])
        for (const [r, [buy, gain]] of Object.entries(PRICES) as [Res, [number, number]][])
          add(grid, `${sell ? 'Vendi' : 'Compra'} ${icon(r)}<small>${sell ? '+' : '−'}${icon('oro')}${sell ? gain : buy}</small>`,
            () => act({ k: 'trade', res: r, sell }),
            () => cur().active && (sell ? game.s.players[me()].res[r] >= LOT : game.s.players[me()].res.oro >= buy))
      break
    default:
      if (d.produces) text(() => {
        const stuck = d.needs && game.s.players[me()].res[d.needs.res] < 0.05
        return `${!cur().active ? 'Fermo: mancano abitanti liberi' : stuck ? `Fermo: manca ${d.needs!.res}` : 'Al lavoro'} · ${d.workers} operai · +${d.rate} ${d.produces}/s` +
          (d.needs ? ` (consuma ${d.needs.res})` : '')
      })
      break
    case 'fossato':
      text(() => 'Il nemico deve riempirlo per passare. I genieri lo attraversano.')
      break
    case 'muro':
    case 'torre':
      if (b.kind === 'torre') {
        const u = UNITS.balista
        text(() => cur().ballista ? 'Balista montata: tira da sola sui nemici a tiro.' : game.armError(bx, by, me()) ?? 'Puoi montare una balista.')
        add(grid, `Monta balista<small>${price(u.cost)} · ${icon('abitanti')}${u.crew}</small>`,
          () => act({ k: 'arm', x: bx, y: by }), () => !game.armError(bx, by, me()))
      }
      text(() => `Seleziona i soldati e clicca destro (o tocca) qui per farli salire. Lassù: più gittata e riparo.`)
      add(grid, 'Guarnigione<small>manda i selezionati</small>', () => {
        if (!selected.size) return toast('Seleziona prima dei soldati')
        act({ k: 'order', ids: [...selected], x: bx, y: by })
      }, () => selected.size > 0)
      break
  }
  if (mine) {
    if (b.kind === 'ponte') {
      text(() => cur().raised ? 'Alzato: di qui non si passa.' : 'Abbassato: passa chiunque.')
      add(grid, 'Alza o abbassa', () => act({ k: 'lift', x: bx, y: by }))
    }
    if (b.kind === 'caserma' || b.kind === 'officina' || b.kind === 'campo')
      add(grid, 'Punto di raduno<small>poi clicca sulla mappa</small>', () => { rallying = true; focus = null; toast('Scegli dove si raduneranno le reclute') })
    add(grid, 'Ripara', () => act({ k: 'repair', x: bx, y: by }), () => !game.repairError(bx, by, me()))
    text(() => cur().fire ? 'In fiamme! Ripara per spegnere.' : cur().hp < BUILDINGS[cur().kind].hp ? `Riparazione: ${price(game.repairCost(cur())) || 'gratis'}` : '')
  }
  if (b.kind !== 'rocca') add(grid, 'Demolisci', () => { act({ k: 'demolish', x: bx, y: by }); focus = null })
  popup.append(grid)
}

function updatePopup() {
  const f = focused()
  // le fosse di pece nemiche restano nascoste
  const b = screen || game.s.over || (f?.kind === 'pece' && f.owner !== me()) ? null : f
  popup.hidden = !b
  if (!b) { popupKey = ''; return }
  const key = `${b.id}:${b.owner === me()}`
  if (key !== popupKey) { popupKey = key; popupLive = []; fillPopup(b) }
  popupLive.forEach(f => f())
}

// --- menu ---
function show(next: Screen) {
  if (next === 'aiuto' || next === 'opzioni') back = screen
  screen = next
  if (next) setTool(null)
  renderMenu()
}

function start(difficulty: Difficulty, lord?: LordId) {
  if (net) leave()
  stopTutorial()
  game = new Game(undefined, difficulty, newMode, { lord, desert, map: chosenMap() })
  hasGame = true
  setPaused(false)
  forget()
  openTab(0)
  centre()
  save()
  show(null)
}

function startMission(n: number) {
  const m = MISSIONS[n]
  if (net) leave()
  const mode: Mode = m.goal.conquest ? 'conquista' : 'solo'
  game = new Game(undefined, m.difficulty ?? 'normale', mode, { lord: m.lord, desert: m.desert, mission: n })
  hasGame = true
  setPaused(false)
  forget()
  openTab(0)
  centre()
  save()
  if (n === 0) startTutorial(game)
  else stopTutorial()
  show(null)
  toast(m.brief)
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

const mapList = () => [...PRESETS.map(p => ({ id: p.id, name: p.name })), ...customMaps().map(m => ({ id: 'tua:' + m.name, name: m.name }))]
/** La mappa scelta in forma compatta; la pianura è quella di sempre e non serve. */
function chosenMap(): string | undefined {
  if (mapChoice === 'pianura') return undefined
  if (mapChoice.startsWith('tua:')) {
    const own = customMaps().find(m => 'tua:' + m.name === mapChoice)
    return own && encode(clearKeeps(decodeMap(own.data), newMode))
  }
  return encode(presetTerrain(mapChoice, newMode, desert))
}

const terrainName = () => desert ? 'deserto: orti solo nelle oasi' : 'prateria'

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
    choice('Modalità', lobby.mode === 'coop' ? 'cooperativa: insieme contro il computer' : 'sfida: abbatti la rocca avversaria',
      () => lobby.mode = lobby.mode === 'coop' ? 'sfida' : 'coop')
    if (lobby.mode === 'coop') choice('Avversario', LORDS[lobby.lord].name, () => {
      const all = Object.keys(LORDS) as LordId[]
      lobby.lord = all[(all.indexOf(lobby.lord) + 1) % all.length]
    })
    choice('Terreno', terrainName(), () => desert = !desert)
    via(); stun()
    menuButton('Crea partita', () => { resume = null; lobby.room = roomCode(); void connect('host') })
    const old = netSave()
    if (old) menuButton(`Riprendi l’ultima (${old.s.mode === 'coop' ? 'cooperativa' : 'sfida'}, ${Math.floor(old.s.time / 60)} min)`, () => {
      resume = old
      lobby.mode = old.s.mode
      lobby.room = roomCode()
      void connect('host')
    })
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
    titolo: 'Regni di Brace', campagna: 'Campagna', salvataggi: 'Salvataggi', difficolta: newMode === 'solo' ? 'Scegli il grado' : 'Scegli l’avversario', pausa: 'Pausa',
    aiuto: 'Come si gioca', opzioni: 'Opzioni', rapporto: 'Rapporto del regno',
    multi: 'Multigiocatore', ospita: 'Nuova stanza', partecipa: 'Partecipa', attesa: 'In attesa', persa: 'Collegamento perso',
  }[screen]
  card.append(title)

  if (screen === 'titolo') {
    if (hasGame) menuButton('Continua', () => show(null))
    menuButton('Campagna', () => show('campagna'), `${Math.min(unlocked(), MISSIONS.length)}/${MISSIONS.length} missioni vinte`)
    menuButton('Nuova conquista', () => { newMode = 'conquista'; show('difficolta') }, 'abbatti la rocca del computer')
    menuButton('Assedio a ondate', () => { newMode = 'solo'; show('difficolta') }, 'solo difesa')
    // data-solo: pagine che bloccano rete e WebRTC
    if (!('solo' in document.documentElement.dataset)) menuButton('Multigiocatore', () => show('multi'))
    menuButton('Editor di mappe', () => openEditor())
    menuButton('Salvataggi', () => { savedFrom = 'titolo'; show('salvataggi') })
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
  } else if (screen === 'salvataggi') {
    renderSaves()
  } else if (screen === 'campagna') {
    MISSIONS.forEach((m, i) => {
      const best = records()[`m${i}`]
      if (i <= unlocked()) menuButton(`${i + 1}. ${m.name}`, () => startMission(i), best ? `${m.brief} — ${medal(i, best)}, ${clockText(best)}` : m.brief)
      else menuButton(`${i + 1}. Bloccata`, () => toast('Vinci la missione precedente'))
    })
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'difficolta') {
    choice('Terreno', terrainName(), () => desert = !desert)
    const all = mapList(), now = all.find(m => m.id === mapChoice) ?? all[0]
    choice('Mappa', now.name, () => mapChoice = all[(all.indexOf(now) + 1) % all.length].id)
    if (newMode === 'solo')
      for (const [k, d] of Object.entries(DIFFICULTY)) menuButton(d.name, () => start(k as Difficulty))
    else
      for (const [k, l] of Object.entries(LORDS)) menuButton(l.name, () => start(l.level, k as LordId), l.about)
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'pausa') {
    menuButton('Riprendi', () => show(null))
    if (!net) menuButton('Salvataggi', () => { savedFrom = 'pausa'; show('salvataggi') })
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    menuButton(net ? 'Abbandona la partita' : 'Menu principale', () => { if (net) leave(); else save(); show('titolo') })
  } else if (screen === 'aiuto') {
    paragraph(`Conquista, cooperativa e sfida: abbatti la rocca avversaria senza perdere la tua. Assedio: resisti a ${WAVES} ondate.`)
    paragraph('Boscaioli e cave vanno vicino a bosco e roccia. Gli orti danno pane: senza, la gente se ne va. Le case aumentano gli abitanti.')
    paragraph('Picchieri contro la cavalleria, balestrieri contro le corazze. Le macchine escono dall\'Officina e richiedono più abitanti. Ferma le torri d\'assedio prima che raggiungano le mura.')
    paragraph('Clicca un edificio per le sue azioni: caserma e officina reclutano. Le reclute si schierano al campo di Marte.')
    paragraph('Pane: orti, oppure fattoria → mulino → forno, che rende molto di più. Le truppe chiedono armi: arcaio, lanciaio, miniera e fabbro. Il mercato compra e vende.')
    paragraph('Taverne (consumano pane) e cappelle alzano l’animo. I giardini pure, ma si lavora meno; le gogne al contrario.')
    paragraph('Fossa di pece: invisibile al nemico, prende fuoco quando ci passa sopra e hai un arciere o balestriere a tiro.')
    paragraph('I soldati salgono su mura e torri: ordina loro di andarci. Lassù tirano più lontano e sono riparati.')
    paragraph('PC: clic sinistro o riquadro per selezionare, clic destro per muovere e attaccare; trascina col destro (o WASD) per la vista, rotella per lo zoom, spazio sulla rocca, P pausa.')
    paragraph('Telefono: tocca un soldato, poi la destinazione; trascina e pizzica per la vista.')
    menuButton('Indietro', () => show(back))
  } else if (screen === 'opzioni') {
    menuButton('Velocità', () => { speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1; renderMenu() }, `×${speed}`)
    menuButton('Minimappa', () => { showMap = !showMap; $('minimap').hidden = !showMap; renderMenu() }, showMap ? 'visibile' : 'nascosta')
    const toggle = (name: string, key: 'music' | 'sfx' | 'voices') =>
      choice(name, settings[key] ? 'sì' : 'no', () => { settings[key] = !settings[key]; saveSettings() })
    toggle('Musica', 'music')
    toggle('Effetti sonori', 'sfx')
    toggle('Voci dei signori', 'voices')
    menuButton('Qualità grafica', () => {
      settings.quality = settings.quality === 'alta' ? 'bassa' : 'alta'
      saveSettings(); save()
      location.reload()
    }, settings.quality === 'alta' ? 'alta (tocca per la bassa)' : 'bassa (tocca per l’alta)')
    menuButton('Indietro', () => show(back))
  } else if (screen !== 'rapporto') {
    renderLobby()
  } else {
    const s = game.s.players[me()], target = game.moraleTarget(me())
    paragraph(`Animo ${Math.floor(s.morale)}, tende a ${target}.`)
    paragraph(game.mood(me()).map(([name, v]) => `${name} ${v > 0 ? '+' : ''}${v}`).join(' · '))
    paragraph(`Produzione ×${game.zeal(me()).toFixed(2)} (gogne e giardini).`)
    paragraph(target >= 50 ? (s.pop < game.housing(me()) ? 'Arrivano nuovi abitanti.' : 'Case piene.') : 'La popolazione non cresce.')
    paragraph(`Abitanti ${Math.floor(s.pop)}/${game.housing(me())} · al lavoro ${game.workers(me())} · soldati ${game.soldiers(me()).length}`)
    menuButton('Tasse', () => { const v = (s.tax + 1) % 4; act({ k: 'tax', v }); s.tax = v; renderMenu() }, TAXES[s.tax])
    menuButton('Chiudi', () => show(null))
  }
}

// --- salvataggi ---
let savedFrom: Screen = 'titolo'
function loadGame(next: Game | null) {
  if (!next) return toast('Salvataggio non valido')
  if (net) leave()
  stopTutorial()
  game = next
  hasGame = !next.s.over
  setPaused(false)
  forget()
  centre()
  save()
  show(null)
}
function renderSaves() {
  const label = () => `${game.s.mission !== undefined ? MISSIONS[game.s.mission].name : game.s.mode === 'solo' ? 'Assedio' : 'Conquista'} · minuto ${Math.floor(game.s.time / 60)}`
  for (let n = 1; n <= SLOTS; n++) {
    const slot = readSlot(n)
    paragraph(`Casella ${n}: ${slot ? `${slot.label}, ${slot.date}` : 'vuota'}`)
    if (slot) menuButton(`Carica la casella ${n}`, () => loadGame(restore(slot.state)))
    if (hasGame) menuButton(`Salva nella casella ${n}`, () => {
      toast(writeSlot(n, game.s, label()) ? 'Partita salvata' : 'Archivio pieno o non disponibile')
      renderMenu()
    })
  }
  if (hasGame) menuButton('Esporta su file', () => download('regni-di-brace.json', game.s))
  menuButton('Importa da file', () => void upload().then(data => { if (data) loadGame(restore(data)) }))
  menuButton('Indietro', () => show(savedFrom))
}

// --- editor di mappe ---
const BRUSHES: [Terrain, string][] = [['erba', 'Erba'], ['acqua', 'Acqua'], ['bosco', 'Bosco'], ['roccia', 'Roccia'], ['oasi', 'Oasi']]
let editor: { paint: Terrain; size: number; changed: boolean } | null = null
/** Partita da ritrovare uscendo dall'editor. */
function openEditor(terrain?: Terrain[]) {
  if (net) leave()
  save()
  stopTutorial()
  editor = { paint: 'acqua', size: 3, changed: false }
  showTerrain(terrain ?? presetTerrain('pianura', 'conquista', false))
  setPaused(false)
  forget()
  centre()
  cam.zoom = .6
  document.body.classList.add('editing')
  renderEditor()
  show(null)
}
function showTerrain(t: Terrain[]) {
  game = new Game(undefined, 'normale', 'conquista', { map: encode(t) })
}
function brush(e: PointerEvent) {
  const [x, y] = tileAt(e), r = editor!.size >> 1
  for (let j = -r; j <= r; j++)
    for (let i = -r; i <= r; i++) {
      if (!inside(x + i, y + j) || game.occ.has(idx(x + i, y + j))) continue
      game.terrain[idx(x + i, y + j)] = editor!.paint
      editor!.changed = true
    }
}
/** A fine pennellata si ridipinge il terreno. */
function endStroke() {
  if (!editor?.changed) return
  editor.changed = false
  showTerrain(game.terrain)
}
function closeEditor() {
  editor = null
  document.body.classList.remove('editing')
  const s = load()
  game = s ?? new Game()
  hasGame = !!s && !s.s.over
  cam.zoom = innerWidth < 700 ? 0.85 : 1.2
  centre()
  show('titolo')
}
function renderEditor() {
  const panel = $('editor')
  panel.innerHTML = ''
  const add = (parent: HTMLElement, text: string, onClick: () => void, on = false) => {
    const b = document.createElement('button')
    b.textContent = text
    b.classList.toggle('on', on)
    b.onclick = onClick
    parent.append(b)
  }
  const row = () => panel.appendChild(Object.assign(document.createElement('div'), { className: 'row' }))
  const paints = row()
  for (const [k, name] of BRUSHES) add(paints, name, () => { editor!.paint = k; renderEditor() }, editor!.paint === k)
  add(paints, `Pennello ${editor!.size}`, () => { editor!.size = editor!.size === 1 ? 3 : editor!.size === 3 ? 7 : 1; renderEditor() })
  const files = row()
  const name = document.createElement('input')
  name.placeholder = 'Nome della mappa'
  name.maxLength = 24
  name.value = mapChoice.startsWith('tua:') ? mapChoice.slice(4) : ''
  files.append(name)
  add(files, 'Salva', () => {
    const title = name.value.trim()
    if (!title) return toast('Dai un nome alla mappa')
    const list = customMaps().filter(m => m.name !== title)
    list.push({ name: title, data: encode(game.terrain) })
    mapChoice = 'tua:' + title
    toast(storeMaps(list) ? 'Mappa salvata: la trovi in “Mappa” a inizio partita' : 'Archivio non disponibile')
  })
  add(files, 'Apri…', () => {
    const all = mapList(), at = all.findIndex(m => m.id === mapChoice)
    const next = all[(at + 1) % all.length]
    mapChoice = next.id
    const own = customMaps().find(m => 'tua:' + m.name === next.id)
    showTerrain(own ? decodeMap(own.data) : presetTerrain(next.id, 'conquista', false))
    renderEditor()
    toast(next.name)
  })
  add(files, 'Esporta', () => download('mappa.json', { name: name.value.trim() || 'mappa', data: encode(game.terrain) }))
  add(files, 'Importa', () => void upload().then(file => {
    const data = (file as { data?: unknown } | null)?.data
    if (!editor || !isMap(data)) return toast('File non valido')
    showTerrain(clearKeeps(decodeMap(data), 'conquista'))
  }))
  add(files, 'Esci', closeEditor)
}

button('menu', 'Rapporto', '', () => show('rapporto'))
button('menu', 'Pausa', '', () => {
  setPaused(!paused)
  if (net?.role === 'client') net.link.send({ t: 'pause', v: paused })
}).id = 'pause'
button('menu', 'Menu', '', () => show('pausa'))
$('again').onclick = () => {
  if (net?.role === 'host') {
    game = new Game(undefined, game.s.difficulty, game.s.mode, { lord: game.s.lord, desert: game.s.desert })
    forget(); centre(); sendState()
  } else if (!net && game.s.mission !== undefined) { startMission(game.s.mission)
  } else if (!net) { newMode = game.s.mode; hasGame = false; game = new Game(); show('difficolta') }
}

$('skip').onclick = () => { stopTutorial(); $('tutorial').hidden = true }
$('next').onclick = () => startMission(game.s.mission! + 1)

const mini = $('minimap') as HTMLCanvasElement
const miniCtx = mini.getContext('2d')!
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

function tileAt(e: { clientX: number; clientY: number }) { return toTile(cam, innerWidth, innerHeight, e.clientX, e.clientY) }

/** L'edificio sotto il puntatore, contando anche la sua altezza. */
function buildingAt(e: PointerEvent): Building | null {
  for (let z = 100; z >= 0; z -= 10) {
    const [x, y] = tileAt({ clientX: e.clientX, clientY: e.clientY + z * cam.zoom })
    const b = x >= 0 && y >= 0 && x < MAP && y < MAP ? game.occ.get(y * MAP + x) : undefined
    if (b && HEIGHT[b.kind] >= z) return b
  }
  return null
}

const toScreen = (x: number, y: number): [number, number] =>
  [(x - cam.x) * cam.zoom + innerWidth / 2, (y - cam.y) * cam.zoom + innerHeight / 2]

function unitAt(e: PointerEvent) {
  return game.soldiers(me()).find(u => {
    const spot = unitSpot(game, u)
    const [sx, sy] = toScreen(spot.x, spot.y)
    return Math.abs(e.clientX - sx) < 16 * cam.zoom && e.clientY > sy - 30 * cam.zoom && e.clientY < sy + 8 * cam.zoom
  })
}

/** Angolo tale che l'edificio sia centrato sul puntatore: a mezza casella, tranne mura e affini. */
function anchor(kind: BKind, [x, y]: [number, number]): [number, number] {
  if (onGrid(kind)) {
    const o = BUILDINGS[kind].size >> 1
    return [Math.round(x) - o, Math.round(y) - o]
  }
  const o = (BUILDINGS[kind].size - 1) / 2
  return [Math.round((x - o) * 2) / 2, Math.round((y - o) * 2) / 2]
}
const mapAt = (e: { clientX: number; clientY: number }) => toMap(cam, innerWidth, innerHeight, e.clientX, e.clientY)

function place(t: [number, number], quiet = false) {
  if (tool === 'demolisci') {
    const dx = Math.round(t[0]), dy = Math.round(t[1])
    if (game.occ.get(idx(dx, dy))?.owner === me()) act({ k: 'demolish', x: dx, y: dy }, true)
    return
  }
  if (!tool) return
  const [x, y] = anchor(tool, t)
  const err = game.buildError(tool, x, y, me())
  if (!err) act({ k: 'build', kind: tool, x, y }, quiet)
  else if (!quiet) toast(err)
}

function march(x: number, y: number) {
  act({ k: 'order', ids: [...selected], x, y, stance: army.stance ?? undefined, form: army.formation })
  army.stance = null
}

/** Muove o attacca con i selezionati. */
function command(e: PointerEvent) {
  if (!selected.size) return
  const b = buildingAt(e)
  // sull'edificio conta il suo volume; altrimenti la casella a terra
  const [x, y] = b && b.kind !== 'campo' ? [Math.floor(b.x), Math.floor(b.y)] : tileAt(e)
  march(x, y)
  focus = null
}

let lastHit = 0, lastHitAt = 0
/** Il prossimo clic sulla mappa fissa il punto di raduno. */
let rallying = false
function tap(e: PointerEvent) {
  if (tool) return place(mapAt(e))
  if (rallying) {
    rallying = false
    const [x, y] = tileAt(e)
    act({ k: 'rally', x, y })
    return toast('Punto di raduno fissato')
  }
  const hit = unitAt(e)
  if (hit) {
    // doppio tocco: tutti quelli dello stesso tipo sullo schermo
    const twice = hit.id === lastHit && performance.now() - lastHitAt < 350
    lastHit = hit.id; lastHitAt = performance.now()
    if (!e.shiftKey) selected.clear()
    if (twice)
      for (const u of game.soldiers(me())) {
        const spot = unitSpot(game, u)
        const [sx, sy] = toScreen(spot.x, spot.y)
        if (u.kind === hit.kind && sx >= 0 && sx <= innerWidth && sy >= 0 && sy <= innerHeight) selected.add(u.id)
      }
    selected.add(hit.id)
    focus = null
    return
  }
  const b = buildingAt(e)
  const touch = e.pointerType !== 'mouse'
  // al tocco, con soldati selezionati, un tocco è un ordine (tranne sui propri edifici che non si salgono)
  if (touch && selected.size && !(b && b.owner === me() && b.kind !== 'muro' && b.kind !== 'torre' && b.kind !== 'campo' && b.kind !== 'porta'))
    return command(e)
  focus = b?.id ?? null
  if (!touch && !e.shiftKey) selected.clear()
}

/** Selezione a riquadro. */
function boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
  if (!add) selected.clear()
  for (const u of game.soldiers(me())) {
    const spot = unitSpot(game, u)
    const [sx, sy] = toScreen(spot.x, spot.y - 12)
    if (sx >= Math.min(x0, x1) && sx <= Math.max(x0, x1) && sy >= Math.min(y0, y1) && sy <= Math.max(y0, y1)) selected.add(u.id)
  }
  focus = null
}

// --- puntatore: mouse e tocco ---
const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number; mouse: boolean }>()
let dragged = false
const painting = () => tool === 'ponte' || tool === 'fossato' || tool === 'muro' || tool === 'pece' || tool === 'demolisci'
const boxing = (p: { button: number; mouse: boolean }) => p.button === 0 && !tool && (p.mouse || boxMode)

canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, mouse: e.pointerType === 'mouse' })
  if (pointers.size === 1) dragged = false
  else dragged = true
  if (editor && e.button === 0 && pointers.size === 1) brush(e)
}

canvas.onpointermove = e => {
  const p = pointers.get(e.pointerId)
  if (tool) hover = mapAt(e)
  else canvas.style.cursor = unitAt(e) || buildingAt(e) ? 'pointer' : 'default'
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
  if (editor && p.button === 0) return brush(e)
  if (!dragged && Math.hypot(p.x - p.sx, p.y - p.sy) < 8) return
  if (painting() && p.button === 0) {
    if (!dragged) place(toMap(cam, innerWidth, innerHeight, p.sx, p.sy), true)
    place(mapAt(e), true)
  } else if (boxing(p)) {
    const box = $('box')
    box.hidden = false
    Object.assign(box.style, { left: Math.min(p.x, p.sx) + 'px', top: Math.min(p.y, p.sy) + 'px',
      width: Math.abs(p.x - p.sx) + 'px', height: Math.abs(p.y - p.sy) + 'px' })
  } else {
    cam.x -= dx / cam.zoom; cam.y -= dy / cam.zoom
  }
  dragged = true
}

canvas.onpointerup = e => {
  const p = pointers.get(e.pointerId)
  pointers.delete(e.pointerId)
  $('box').hidden = true
  if (!p) return
  if (editor) { if (p.button === 0) endStroke(); return }
  if (dragged) {
    if (boxing(p) && !pointers.size) { boxSelect(p.sx, p.sy, e.clientX, e.clientY, e.shiftKey); setBoxMode(false) }
    return
  }
  if (p.button === 2) {
    if (tool) setTool(null)
    else command(e)
  } else if (p.button === 0) tap(e)
}
canvas.onpointercancel = e => { pointers.delete(e.pointerId); $('box').hidden = true }
canvas.oncontextmenu = e => e.preventDefault()

function zoom(f: number) { cam.zoom = Math.min(2, Math.max(0.35, cam.zoom * f)) }
canvas.onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1) }

const keys = new Set<string>()
onkeydown = e => {
  unlock()
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
  if (screen) {
    if (['multi', 'ospita', 'partecipa', 'attesa', 'persa'].includes(screen)) return
    if (e.key === 'Escape') show(screen === 'aiuto' || screen === 'opzioni' ? back : screen === 'difficolta' || screen === 'campagna' || screen === 'salvataggi' ? 'titolo' : screen === 'titolo' ? 'titolo' : null)
    return
  }
  keys.add(e.key)
  if (editor) return
  if (e.key === 'Escape') {
    if (tool || selected.size || focus !== null) { setTool(null); selected.clear(); focus = null }
    else show('pausa')
  }
  const n = Number(e.key)
  // Ctrl + numero salva il gruppo; il numero lo richiama, se c'è, altrimenti apre la scheda
  if (n >= 1 && n <= GROUPS && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (selected.size) saveGroup(army, n - 1) }
  else if (n >= 1 && n <= 7 && !(n <= GROUPS && recallGroup(army, n - 1))) openTab(n - 1)
  if (e.key === 'v') goToAlarm()
  if (e.key === 't' && selected.size) army.stance = army.stance === 'attacca' ? null : 'attacca'
  if (e.key === 'g' && selected.size) army.stance = army.stance === 'pattuglia' ? null : 'pattuglia'
  if (e.key === 'x' && selected.size) act({ k: 'stop', ids: [...selected] })
  if (e.key === 'p') $('pause').click()
  if (e.key === ' ') { e.preventDefault(); centre() }
}
onkeyup = e => keys.delete(e.key)
onblur = () => keys.clear()

/** Sui telefoni si disegnano meno pixel: la differenza si vede poco, la fluidità molto. */
function pixelRatio() {
  if (settings.quality === 'bassa') return 1
  return Math.min(devicePixelRatio, coarse ? 1.5 : 2)
}
function resize() {
  const dpr = pixelRatio()
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
}
onresize = resize
resize()
function setBoxMode(on: boolean) {
  boxMode = on
  $('boxmode').classList.toggle('on', on)
}
$('boxmode').onclick = () => setBoxMode(!boxMode)
$('army').onclick = e => {
  const b = (e.target as HTMLElement).closest('button')
  if (!b) return
  const { kind, group, form, do: todo } = b.dataset
  if (kind) {
    for (const u of game.soldiers(me())) if (u.kind !== kind) selected.delete(u.id)
  } else if (group !== undefined) recallGroup(army, +group)
  else if (form) {
    army.formation = form as Army['formation']
  } else if (todo === 'none') { selected.clear(); army.stance = null }
  else if (todo === 'stop') act({ k: 'stop', ids: [...selected] })
  else if (todo === 'save') {
    const free = army.groups.findIndex(g => !g.size)
    saveGroup(army, free < 0 ? 0 : free)
  } else if (todo === 'attacca' || todo === 'pattuglia') army.stance = army.stance === todo ? null : todo
}
addEventListener('pointerdown', e => {
  unlock()
  if ((e.target as HTMLElement).closest?.('button')) play('click')
}, true)

let shownStats = ''
/** Salute di ciò che è nostro al giro precedente: se cala, ci stanno attaccando. */
const health = new Map<number, number>()
let watched: Game | null = null, alarmAt = 0, hitAt = -1e9, ping: { x: number; y: number } | null = null
let famineSeen = 0, caravanSeen = 0
function watch() {
  if (watched !== game) {
    watched = game; health.clear(); ping = null; hitAt = -1e9
    famineSeen = game.s.famine ?? 0
    caravanSeen = game.s.units.find(u => u.kind === 'carovana' && u.owner === me())?.id ?? 0
  }
  const now = performance.now()
  for (const o of [...game.s.buildings, ...game.s.units]) {
    if (o.owner !== me()) continue
    const before = health.get(o.id)
    health.set(o.id, o.hp)
    if (before === undefined || o.hp >= before - .01) continue
    hitAt = now
    ping = { x: o.x, y: o.y }
    if (now > alarmAt) {
      alarmAt = now + 20000
      toast('Sotto attacco!')
      play('horn')
    }
  }
  if (now - hitAt > 8000) ping = null
  setBattle(now - hitAt < 8000)
  $('alarm').hidden = !ping || !!screen
  const s = game.s
  if (s.famine && s.famine !== famineSeen) { famineSeen = s.famine; toast('Carestia: i raccolti si dimezzano') }
  const cart = s.units.find(u => u.kind === 'carovana' && u.owner === me())
  if (cart && cart.id !== caravanSeen) { caravanSeen = cart.id; toast('Una carovana è in arrivo: difendetela') }
}
function goToAlarm() { if (ping) [cam.x, cam.y] = toWorld(ping.x, ping.y) }
$('alarm').onclick = goToAlarm

/** Medaglia e tempo migliore di ogni missione e di ogni signore. */
const RECORDS = 'regni-di-brace-primati'
/** Secondi entro cui vale l'oro; fino al doppio l'argento. */
const PAR = [240, 360, 420, 600, 600, 540, 900, 900, 1200]
function records(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(RECORDS) ?? '{}') } catch { return {} }
}
function keepRecord(key: string, time: number) {
  const all = records()
  if (all[key] <= time) return
  all[key] = time
  try { localStorage.setItem(RECORDS, JSON.stringify(all)) } catch { /* archivio non disponibile */ }
}
const clockText = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const medal = (i: number, t: number) => t <= PAR[i] ? 'oro' : t <= PAR[i] * 2 ? 'argento' : 'bronzo'
for (const el of document.querySelectorAll<HTMLElement>('[data-ico]'))
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.ico as Icon) + ' ')
function hud() {
  const s = game.s, mine = s.players[me()], f = Math.floor
  const raiders = s.units.filter(u => u.owner < 0).length
  const waves = game.waveCount
  const aims = game.progress(me()).map(([name, have, need]) => `${name} ${f(Math.min(have, need))}/${need}`)
  if (s.mode === 'solo' && waves) aims.push(s.wave >= waves ? `ultima ondata: ${raiders} nemici` : `ondate ${s.wave}/${waves}`)
  const next = (s.mission === undefined ? '' : `${MISSIONS[s.mission].name}: `) +
    (s.mode !== 'solo' ? 'abbatti la rocca avversaria' : aims.join(' · ')) +
    ` · ${game.season()[0]}${(s.famine ?? 0) > s.time ? ' (carestia)' : ''}`
  const stats = RESOURCES.map((r, i) => `<span class="qty${i > 3 ? ' small' : ''}">${icon(r)}${f(mine.res[r])}</span>`).join('') + `<span>${next}</span>`
  if (stats !== shownStats) $('stats').innerHTML = shownStats = stats
  $('morale').textContent = String(f(mine.morale))
  $('morale').className = mine.morale >= 50 ? 'good' : 'bad'
  $('pop').textContent = `${f(mine.pop)}/${game.housing(me())}`
  $('gold').textContent = String(f(mine.res.oro))
  $('end').hidden = !s.over || !!screen
  $('again').hidden = net?.role === 'client'
  $('endtext').textContent = s.mode !== 'solo'
    ? (s.winner === game.team(me()) ? 'Vittoria: la rocca avversaria è caduta.' : 'Sconfitta: la rocca è caduta.')
    : s.over === 'vittoria' ? 'Vittoria: il regno resiste.' : 'La rocca è caduta.'
  const won = s.mission !== undefined && s.over === 'vittoria' && (s.winner === undefined || s.winner === game.team(me()))
  const beaten = s.over && s.mode !== 'solo' ? s.winner === game.team(me()) : s.over === 'vittoria'
  if (beaten && !ended) {
    if (s.mission !== undefined) keepRecord(`m${s.mission}`, s.time)
    else if (s.lord) keepRecord(s.lord, s.time)
  }
  if (won && unlocked() <= s.mission!) {
    try { localStorage.setItem(CAMPAIGN, String(s.mission! + 1)) } catch { /* archivio non disponibile */ }
  }
  $('next').hidden = !won || s.mission! + 1 >= MISSIONS.length
  if (s.over) $('endstats').textContent = summary()
  if (s.wave > waveSeen && waveSeen >= 0) play('horn')
  waveSeen = s.wave
  if (s.over && !ended) play(s.over === 'vittoria' && (s.winner === undefined || s.winner === game.team(me())) ? 'win' : 'lose')
  ended = !!s.over
  const guide = screen || editor || net ? null : tutorial(game)
  $('tutorial').hidden = !guide
  if (guide && $('tutorialtext').textContent !== guide) $('tutorialtext').textContent = guide
  if (s.say && s.say.n !== heard) {
    heard = s.say.n
    $('lord').textContent = s.say.text
    if (s.lord) speak(s.say.text.replace(/^[^«]*«|»$/g, ''), { fango: .7, ferro: 1.3, corvo: .9, visir: 1.1 }[s.lord])
    if (s.lord && s.say.text.includes(LORDS[s.lord].says.attack)) play('horn')
    $('lord').hidden = false
    clearTimeout(lordTimer)
    lordTimer = window.setTimeout(() => $('lord').hidden = true, 6000)
  } else if (!s.say) { heard = 0; $('lord').hidden = true }
}

let heard = 0, lordTimer = 0, waveSeen = -1, ended = true
function summary() {
  const s = game.s, mine = s.stats[me()]
  const foes = [...s.players.keys(), -1].filter(p => game.hostile(me(), p)).reduce((n, p) => n + (s.stats[p]?.lost ?? 0), 0)
  return `Durata ${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')} · reclutati ${mine.recruited} · caduti ${mine.lost} · nemici abbattuti ${foes} · edifici persi ${mine.razed}`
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
  const running = net ? net.peer && net.started && !paused : !paused && !screen && !editor
  const local = !net && !!sim
  if (local) { syncSim(); toSim({ t: 'run', running, speed }) }
  else toSim({ t: 'run', running: false, speed })
  if (running) {
    if (!local) for (acc += dt * (net ? 1 : speed); acc >= 0.05; acc -= 0.05) game.tick(0.05)
    if ((saveIn -= dt) <= 0) { save(); saveIn = 5 }
  }
  if (net && (sendIn -= dt) <= 0) { sendState(); sendIn = 1 / 15 }
}
setInterval(simulate, 33)

let last = performance.now(), clock = 0, seen = { x: 0, y: 0 }
function frame(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  const pan = 500 * dt / cam.zoom
  if (keys.has('ArrowLeft') || keys.has('a')) cam.x -= pan
  if (keys.has('ArrowRight') || keys.has('d')) cam.x += pan
  if (keys.has('ArrowUp') || keys.has('w')) cam.y -= pan
  if (keys.has('ArrowDown') || keys.has('s')) cam.y += pan
  tutorialMoved(Math.hypot(cam.x - seen.x, cam.y - seen.y))
  seen = { x: cam.x, y: cam.y }
  cam.x = Math.max(-MAP * 32, Math.min(MAP * 32, cam.x))
  cam.y = Math.max(0, Math.min(MAP * 32, cam.y))

  if (!paused && (net || !screen)) clock += dt * (net ? 1 : speed)
  let ghost = null
  if (tool && tool !== 'demolisci' && hover) {
    const [x, y] = anchor(tool, hover)
    ghost = { kind: tool, x, y, ok: !game.buildError(tool, x, y, me()) }
  }
  draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, selected, ghost, clock, focused(), me())
  if (showMap) drawMinimap(miniCtx, game, cam, innerWidth, innerHeight, ping)
  hud()
  watch()
  armyPanel($('army'), army, game, me())
  $('army').classList.toggle('away', !!screen || !!editor)
  $('boxmode').hidden = !coarse || !!screen || !!editor
  for (const { b, ok } of priced) b.classList.toggle('poor', !ok())
  updatePopup()
  requestAnimationFrame(frame)
}
centre()
renderMenu()
addEventListener('pagehide', save)
requestAnimationFrame(frame)

// installabile e giocabile senza rete (solo nella versione pubblicata)
if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./sw.js').catch(() => {})
