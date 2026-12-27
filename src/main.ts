import { People, PEOPLES, trains, BIG, SMALL, setMap, BUILDINGS, PACT, SITES, UNITS, MAP, WAVES, DIFFICULTY, Difficulty, AIMS, Aim, Ammo, SPY, LORDS, LordId, MISSIONS, RESOURCES, BKind, UKind } from './data'
import { Building, Command, Game, Unit, MAX_REALMS, Mode, State, Terrain, keepsOf, onGrid } from './game'
import { createGL } from './glcanvas'
import { settings, saveSettings } from './settings'
import { CAP_NAMES, CAPS, density, gate, governor, meter, rate, tempo, watchBattery } from './pace'
import { play, setAmbience, silence, shout, speak, unlock } from './audio'
import { DEEDS, done as deedsDone, reckon } from './deeds'
import { develop, PAPERS, Paper } from './photo'
import { Line, tale, tellerName } from './story'
import { figure, marked } from './mark'
import { ambienceAt } from './ambience'
import { PRESETS, presetTerrain, encode, sideOf, customMaps, storeMaps, clearKeeps, isMap, decode as decodeMap } from './maps'
import { FOURTH_ARMY, furnish, THIRD_ARMY, startTutorial, stopTutorial, tutorial, tutorialMoved } from './tutorial'
import { SLOTS, readSlot, writeSlot, restore, download, upload, keepPortrait, lastPortrait, safe } from './saves'
import type { FromSim, ToSim } from './sim.worker'
import { idx, inside } from './path'
import { Camera, draw, effects, HEIGHT, toMap, toTile, toWorld, unitSpot } from './render'
import { drawMinimap, minimapToWorld } from './minimap'
import { icon, price, Icon } from './icons'
import { Host, TAXES, updatePopup } from './popup'
import { attacked, paintAlerts, recent, watch } from './alarm'
import { layoutFor } from './state'
import { HISTORY } from './history'
import { bonusCount, clockText, keepBonus, keepRecord, records } from './records'
import { PHASES, aimProgress, siegePhase, spyError } from './tactics'
import { Call, crewOf, reply } from './banter'
import { clearOrders, orders, sign, wall as wallClock, meaning } from './orders'
import { Army, GROUPS, armyPanel, saveGroup, recallGroup } from './army'
import type { Link } from './net'
import { colorOf, distinct } from './render'
import { fetchSheets, forgetSheets, loaded, sharpen, waiting } from './sprites'
import { Backdrop, portrait } from './backdrop'
import { renderJourney } from './journey'
import { advise, growth, threat, type Advice } from './advice'
import { createFan, GLYPH } from './fan'
import { HOUSES } from './houses'
import { Choice, closeRing, openRing, ringDrop, ringOpen, ringSlide } from './ring'
import { aim as look3d, descent, drag, eye, project, reset as resetEye, swing, tilt, turn } from './tre/eye'
import type { Scene } from './tre/scene'
import { placeOf } from './smooth'
import { drawFog, unknown, unseen, updateFog } from './fog'
import { council, foes as enemies } from './council'
import { decodePlan, encodePlan, savedPlans, storePlans } from './plan'
import { art, MENU_ART } from './miniature'
import { rootFrame } from './frame'
import { EPISODES } from './episodes'
import { QUICK, QUICK_IDS, QuickId, quickAim, quickSetup } from './quick'
import { SKILLS, SkillId, levelOf, nextStep } from './skills'
import { daysLeft, decodeResult, encodeResult, keepResult, results, weekNow, weekly } from './weekly'
import { apply as applyBundle, blend, fromCode, fromLink, gather, toCode, toLink, valid } from './transfer'
import { closeTip, tip } from './tips'
import { illuminate, tell } from './manuscript'
import { OTHERS } from './otherside'
import { renderGovern } from './govern'
import { chronicle, memoir, taught, hasChronicle, renderReplay, stopReplay } from './chronicle'
import { Draft, hook, isLine, nearest, preview } from './placing'
import { truce, might, realmName, Talk } from './world'
import { CARRY, PROVINCES, RECRUITS, conquered, marchMap, newMarch, provinceOf, reachable, readMarch, settle, spare, storeMarch } from './province'

// ciò che non serve ad avviare il gioco arriva dopo
const network = () => import('./net'), codex = () => import('./codex')
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const roomCode = () => Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join('')
const lookUp = (k: string) => void codex().then(m => { m.lookUp(k); show('enciclopedia') }, late)
const late = () => toast('Senza rete questa parte non si apre')
/** Un posto nel menu da riempire quando il pezzo arriva, se il menu è ancora quello. */
function fill(paint: (m: Awaited<ReturnType<typeof codex>>, box: HTMLElement) => void) {
  const box = document.createElement('div'); box.style.display = 'contents'
  $('card').append(box)
  void codex().then(m => { if (box.isConnected) paint(m, box) }, late)
}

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
/** La vista 3D arriva a parte, quando serve; finché non c'è, o se la scheda grafica non la regge, si gioca con quella fissa. */
let scene: Scene | null = null, asked3d = false, opening = false
async function open3d() {
  if (asked3d) return
  asked3d = opening = true
  try {
    const { createScene } = await import('./tre/scene')
    scene = await createScene($('tre') as HTMLCanvasElement, $('note') as HTMLCanvasElement, settings.quality === 'alta' && !coarse, settings.quality === 'alta')
  } catch (e) { console.warn(e) }
  opening = false
  if (!scene) { toast('La vista 3D non è disponibile su questo dispositivo: resta quella fissa'); release(sharpen()); void fetchSheets() }
}
const coarse = matchMedia('(pointer: coarse)').matches
effects.citizens = effects.ambience = settings.quality === 'alta'
if (settings.distinct) distinct()
document.body.classList.toggle('large', settings.large)
// in 3D la notte e la pioggia costano poco: valgono anche sul telefono
effects.weather = settings.quality === 'alta' && (!coarse || settings.view === '3d')
const $ = (id: string) => document.getElementById(id)!

const saved = load()
let game = saved ?? new Game()
let hasGame = !!saved && !saved.s.over
let speed = 1
/** Menu aperto: il gioco è fermo. */
type Screen = 'titolo' | 'campagna' | 'salvataggi' | 'difficolta' | 'pausa' | 'aiuto' | 'opzioni' | 'rapporto' |
  'trattative' | 'piante' | 'province' | 'gioca' | 'crea' | 'rapide' | 'sfida' | 'rivedi' | 'pagina' | 'governo' | 'dispositivi' |
  'enciclopedia' | 'imprese' | 'multi' | 'ospita' | 'partecipa' | 'attesa' | 'persa' | null
let screen = 'titolo' as Screen
/** Si è nei menu iniziali: dietro c'è il castello di prima, non la partita. */
let atHome = true
const home = () => !!screen && !editor && !net?.started && (atHome || !hasGame)
let backdrop: Backdrop | null = null
/** Quante reclute per tocco. */
let batch = 1
/** Le scelte dell'ultima battaglia, per "Subito in battaglia". */
const LAST = 'regni-di-brace-ultima'
let back = null as Screen
/** Da dove si torna indietro, menu per menu. */
const PARENT: Partial<Record<NonNullable<Screen>, Screen>> = { gioca: 'titolo', imprese: 'titolo', crea: 'titolo', campagna: 'gioca', province: 'gioca', difficolta: 'gioca', rapide: 'gioca', sfida: 'gioca', titolo: 'titolo', dispositivi: 'opzioni' }
let tool: BKind | 'demolisci' | null = null
let hover: [number, number] | null = null
const selected = new Set<number>()
const army: Army = { selected, groups: Array.from({ length: GROUPS }, () => new Set<number>()), stance: null, formation: 'blocco' }
/** Al tocco: il dito disegna il riquadro invece di spostare la vista. */
let boxMode = false
const forget = () => { clearOrders(); selected.clear(); army.groups.forEach(g => g.clear()); army.stance = null }
/** Edificio di cui è aperto il riquadro. */
let focus: number | null = null
/** Modalità della prossima partita in solitaria. */
let newMode: Mode = 'conquista'
/** Terreno della prossima partita. */
let desert = false
/** I signori della prossima conquista, e l'aiuto per chi comincia. */
let foes: LordId[] = ['fango']
/** Il popolo che si guida; senza, il borgo di sempre. */
let people: People | undefined
let easy = false
/** Regole delle partite: la prima missione e l'addestramento restano semplici. */
const rules = (level: Difficulty = 'normale') => ({ war: true, world: true, fog: settings.fog, tactics: true, supply: settings.supply && level !== 'facilissimo' && level !== 'facile' })
/** Come si vince la prossima partita. */
let aim: Aim = 'rocche'
/** Mappa della prossima partita: id di una predefinita, oppure "tua:nome". */
let mapChoice = 'pianura'
/** Le partite nuove usano la mappa grande, se non si chiede altro. */
let wide = true
let paused = false
let showMap = true
const cam: Camera = { x: 0, y: 0, zoom: innerWidth < 700 ? 0.85 : 1.2 }

function load(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE)
    const state = raw ? JSON.parse(raw) : null
    return [2, 3, 4, 5].includes(state?.v as number) ? new Game(state!) : null
  } catch { return null }
}
// --- multigiocatore ---
interface Session {
  role: 'host' | 'client'; link: Link; started: boolean
  /** Host: posti collegati, e a quale regno corrisponde ogni posto. */
  peers: Set<number>; seats: Map<number, number>
  /** Host: si gioca anche se manca qualcuno. */
  go: boolean
  /** Il mio regno. */
  p: number
  /** Cambia a ogni partita: l'ospite capisce quando ricominciare da capo. */
  id: number
}
let net: Session | null = null
/** Impostazioni della stanza e codici di collegamento. */
const lobby = { mode: 'coop' as Mode, lords: ['ferro'] as LordId[], humans: 2, via: 'lan' as 'lan' | 'rtc', stun: false,
  room: '', offer: '', answer: '', status: '' }
let acceptAnswer: ((code: string) => Promise<void>) | null = null
/** WebRTC: prepara il codice per il prossimo ospite. */
let invite: (() => Promise<void>) | null = null
const ALL_LORDS = Object.keys(LORDS) as LordId[]
const guests = () => (net?.started ? game.s.humans ?? 2 : lobby.humans) - 1
const present = () => !!net && (net.role === 'client' || net.peers.size >= guests())
/** Cambia a ogni collegamento: le risposte di tentativi superati si ignorano. */
let attempt = 0

const me = () => net && game.s.players.length > net.p ? net.p : 0
function centre() {
  focus = null
  const [x, y] = keepsOf(game.s)[me()]
  ;[cam.x, cam.y] = toWorld(x + 1, y + 1)
}

function sendState() {
  if (net?.role === 'host' && net.started && net.peers.size)
    // la mappa non cambia: viaggia solo a inizio partita
    net.link.send({ t: 'state', id: net.id, s: { ...game.s, map: undefined }, shots: game.shots, paused })
}
/** Tutto lo stato, con il regno assegnato: a chi entra o quando si ricomincia. */
function welcome(seat: number) {
  if (net?.role === 'host' && net.started) net.link.send({ t: 'start', id: net.id, p: net.seats.get(seat), s: game.s, shots: game.shots, paused }, seat)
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
  $('halt').hidden = !v
}

function leave() {
  if (net) save()
  attempt++
  resume = null
  net?.link.close()
  net = null
  acceptAnswer = invite = null
  const s = load()
  game = s ?? new Game()
  hasGame = !!s && !s.s.over
  setPaused(false)
  forget()
  centre()
}

let asked = 0
function onMessage(msg: any, seat: number) {
  if (!net || !msg) return
  if (net.role === 'host') {
    const p = net.seats.get(seat)
    if (p === undefined) return
    if (msg.t === 'cmd') {
      const err = game.command(p, msg.cmd)
      if (err && (msg.cmd?.k === 'recruit' || msg.cmd?.k === 'order')) net.link.send({ t: 'msg', text: err }, seat)
    } else if (msg.t === 'pause') setPaused(!!msg.v)
    else if (msg.t === 'hello') welcome(seat)
    return
  }
  if (msg.t === 'msg') toast(String(msg.text))
  if (msg.t === 'start') {
    const again = net.started && net.id === msg.id
    game = new Game(msg.s as State)
    Object.assign(net, { id: msg.id, p: Number(msg.p) || 0, started: true })
    if (!again) { forget(); centre() }
    show(null)
  } else if (msg.t === 'state') {
    if (msg.id !== net.id) {
      // manca l'inizio: lo si richiede, senza insistere
      if (performance.now() - asked > 1000) { asked = performance.now(); net.link.send({ t: 'hello' }) }
      return
    }
    game.apply({ ...msg.s, map: game.s.map })
    if (screen === 'persa') show(null)
  } else return
  game.shots = msg.shots
  setPaused(!!msg.paused)
}

/** L'host dà inizio alla partita con chi è collegato. */
function begin() {
  if (net?.role !== 'host' || !net.peers.size) return
  const humans = resume?.s.humans ?? net.peers.size + 1
  game = resume ?? new Game(undefined, 'normale', lobby.mode, { humans, lords: lobby.mode === 'coop' ? lobby.lords : undefined, desert, rules: rules(), aim, size: BIG })
  resume = null
  net.seats.clear()
  ;[...net.peers].sort().slice(0, humans - 1).forEach((seat, i) => net!.seats.set(seat, i + 1))
  net.started = true
  net.go = true
  net.id = Math.random()
  forget()
  centre()
  setPaused(false)
  for (const seat of net.seats.keys()) welcome(seat)
  show(null)
}

function onPeer(on: boolean, seat: number) {
  if (!net) return
  if (net.role === 'client') {
    if (on) { tries = 0; lobby.status = 'Collegato. L’host sta per iniziare…'; renderMenu() }
    else if (net.started) show('persa')
    return
  }
  if (on) {
    net.peers.add(seat)
    tries = 0
    if (!net.started) {
      if (net.peers.size >= guests()) return begin()
      lobby.status = ''
      if (invite) return void invite()
      return renderMenu()
    }
    // chi rientra ritrova il suo regno; un posto nuovo prende quello rimasto libero
    if (!net.seats.has(seat)) {
      const free = Array.from({ length: guests() }, (_, i) => i + 1).find(p => ![...net!.seats].some(([k, v]) => v === p && net!.peers.has(k)))
      if (free === undefined) return
      for (const [k, v] of net.seats) if (v === free) net.seats.delete(k)
      net.seats.set(seat, free)
    }
    welcome(seat)
    if (present()) { setPaused(false); if (screen === 'persa' || screen === 'attesa') show(null) }
    else renderMenu()
  } else {
    net.peers.delete(seat)
    if (!net.started) return renderMenu()
    net.go = false
    const name = (net.seats.get(seat) ?? seat) + 1
    lobby.status = `Il giocatore ${name} si è scollegato. La partita è ferma.`
    net.link.send({ t: 'msg', text: lobby.status })
    show('persa')
  }
}

function attach(role: 'host' | 'client', link: Link) {
  net = { role, link, peers: new Set(), started: net?.started ?? false, seats: net?.seats ?? new Map(), go: false, p: net?.p ?? 0, id: net?.id ?? 0 }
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
/** Il posto da richiedere al server: quanti ospiti, o il proprio di prima. */
const seatFor = (role: 'host' | 'client') => role === 'host' ? guests() : Math.max(1, net?.p ?? 1)

/** In LAN si ritenta da soli, con lo stesso codice di stanza. */
let tries = 0
function retry(role: 'host' | 'client') {
  if (lobby.via !== 'lan' || !net?.started || tries >= 30) return
  tries++
  const mine = attempt
  setTimeout(async () => {
    if (mine !== attempt || screen !== 'persa') return
    try {
      const link = await (await network()).lanLink(role, lobby.room, seatFor(role))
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
  const before = net?.started ? net : null, seat = seatFor(role)
  net?.link.close()
  net = null
  invite = null
  lobby.status = 'Collegamento in corso…'
  if (role === 'host') { lobby.offer = lobby.answer = ''; show('attesa') } else renderMenu()
  const join = (link: Link) => {
    net = before
    attach(role, link)
  }
  try {
    if (lobby.via === 'lan') {
      const link = await (await network()).lanLink(role, lobby.room, seat)
      if (mine !== attempt) return link.close()
      join(link)
      lobby.status = role === 'host' ? '' : 'In attesa dell’host…'
    } else if (role === 'host') {
      const { rtcHost } = await network()
      if (mine !== attempt) return
      const hub = rtcHost(lobby.stun)
      join(hub.link)
      invite = async () => {
        lobby.offer = ''; lobby.status = 'Preparo il codice…'; renderMenu()
        const r = await hub.invite()
        if (mine !== attempt) return
        lobby.offer = r.code
        acceptAnswer = r.accept
        lobby.status = 'Invia il codice e incolla la risposta.'
        renderMenu()
      }
      await invite()
    } else {
      const r = await (await network()).rtcJoin(lobby.offer, lobby.stun)
      if (mine !== attempt) return r.link.close()
      join(r.link)
      lobby.answer = r.code
      lobby.status = 'Invia la risposta all’host e attendi.'
    }
  } catch (e) {
    if (mine !== attempt) return
    net = before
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
function toast(msg: string, time = 1800) {
  $('toast').textContent = msg
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => $('toast').textContent = '', time)
}


function button(parent: string, text: string, sub: string, onClick: (b: HTMLButtonElement) => void, picture = '') {
  const b = document.createElement('button')
  const image = art(picture)
  b.innerHTML = image ? `${image}<span class="label">${text}<small>${sub}</small></span>` : `${text}<small>${sub}</small>`
  if (image) b.classList.add('pictured')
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
/** L'ultimo comando è venuto da un dito? */
let touching = coarse
/** Quel che si sta posando col dito, prima della conferma. */
let draft: Draft | null = null
function beginDraft() {
  draft = null
  if (!tool || !touching) return
  if (tool === 'demolisci') draft = { mode: 'demolisci', ids: new Set() }
  else if (!isLine(tool)) {
    // l'anteprima compare al centro, sul posto valido più vicino
    const [x, y] = anchor(tool, toMap(cam, innerWidth, innerHeight, innerWidth / 2, innerHeight / 2))
    const at = nearest(game, me(), tool, x, y, 7) ?? [x, y]
    draft = { mode: 'uno', kind: tool, x: at[0], y: at[1] }
  }
}
function setTool(t: typeof tool) {
  tool = tool === t ? null : t
  hover = null
  if (tool) focus = null
  for (const [k, b] of toolButtons) b.classList.toggle('on', k === tool)
  beginDraft()
}

/** Le schede, per scopo; dentro ognuna gli edifici stanno a gruppi. */
const CATEGORIES: { id: string; name: string; groups: [string, BKind[]][] }[] = [
  { id: 'consigli', name: 'Consigli', groups: [] },
  { id: 'popolo', name: 'Popolo', groups: [['Case', ['casa']], ['Animo', ['cappella', 'taverna', 'giardino', 'gogna']]] },
  { id: 'cibo', name: 'Cibo', groups: [['Subito', ['orto']], ['Dal grano al pane', ['fattoria', 'mulino', 'forno']], ['Scorte', ['granaio']]] },
  { id: 'risorse', name: 'Risorse', groups: [['Materiali', ['boscaiolo', 'cava', 'miniera']], ['Commercio', ['mercato']], ['Armi', ['arcaio', 'lanciaio', 'fabbro']]] },
  { id: 'castello', name: 'Castello', groups: [['Mura', ['muro', 'porta', 'torre', 'scala', 'palizzata']], ['Fossato', ['fossato', 'ponte']], ['Trappole e fuoco', ['pali', 'trappola', 'pece', 'braciere']]] },
  { id: 'esercito', name: 'Esercito', groups: [['Edifici', ['caserma', 'campo', 'tenda', 'stendardo', 'prigione']]] },
  { id: 'macchine', name: 'Macchine', groups: [['Edifici', ['officina']]] },
]

const TAB_ART: Record<string, string> = { consigli: 'signore', risorse: 'boscaiolo', cibo: 'fattoria', popolo: 'casa', castello: 'torre', esercito: 'spadaccino', macchine: 'catapulta' }
const tabButtons: HTMLButtonElement[] = []
function openTab(n: number) {
  tabButtons.forEach((b, i) => b.classList.toggle('on', i === n))
  CATEGORIES.forEach((cat, i) => $('cat-' + cat.id).hidden = i !== n)
  setTool(null)
}
/** Un gruppo di pulsanti col suo titoletto; restituisce il nome di dove metterli. */
function group(row: string, title: string) {
  const box = document.createElement('div'), id = `${row}-${$(row).childElementCount}`
  box.className = 'group'
  box.innerHTML = `<h3>${title}</h3><div id="${id}"></div>`
  $(row).append(box)
  return id
}
/** Quanti ce ne sono già, sull'angolo del pulsante. */
const tallies: { u: HTMLElement; kind: string; shown: number }[] = []
function tally(b: HTMLElement, kind: string) {
  const u = document.createElement('u')
  b.append(u)
  tallies.push({ u, kind, shown: 0 })
}

CATEGORIES.forEach((cat, i) => {
  tabButtons.push(button('tabs', cat.name, '', () => openTab(i), TAB_ART[cat.id]))
  const row = document.createElement('div')
  row.id = 'cat-' + cat.id
  row.className = 'row'
  // con la rotella le schede scorrono di lato
  row.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) row.scrollLeft += e.deltaY }, { passive: true })
  $('rows').append(row)
  for (const [title, kinds] of cat.groups) {
    const box = group(row.id, title)
    for (const k of kinds) {
      const b = button(box, BUILDINGS[k].name, price(BUILDINGS[k].cost), () => setTool(k), k)
      b.title = HOUSES[k] ?? ''
      toolButtons.set(k, b)
      tally(b, k)
      priced.push({ b, ok: () => game.canAfford(BUILDINGS[k].cost, me()) })
    }
  }
})
const recruits: [UKind, HTMLButtonElement][] = []
const ranks = { esercito: group('cat-esercito', 'Reclute'), macchine: group('cat-macchine', 'Macchine e genieri') }
for (const [k, d] of Object.entries(UNITS)) {
  if (!d.from) continue
  if (d.enemy) continue
  const b = button(d.from === 'officina' ? ranks.macchine : ranks.esercito, '+ ' + d.name, price(d.cost), () => enlist(k as UKind), k)
  tally(b, k)
  recruits.push([k as UKind, b])
  priced.push({ b, ok: () => canRecruit(k as UKind) })
}
const adviceMark = document.createElement('u')
tabButtons[0].append(adviceMark)
let counsel: Advice[] = [], counselShown = '', counselAt = 0
/** C'è un nemico vicino e qualcuno da mandare ai posti; quando ci è andato l'ultima volta. */
let menaced = false, postsAt = -1e9
/** Due volte al secondo: conteggi sui pulsanti, e consigli. */
function paintCounsel(now: number) {
  if (now - counselAt < 500) return
  counselAt = now
  const have = new Map<string, number>()
  for (const b of game.owned(me())) have.set(b.kind, (have.get(b.kind) ?? 0) + 1)
  for (const u of game.soldiers(me())) have.set(u.kind, (have.get(u.kind) ?? 0) + 1)
  for (const t of tallies) {
    const n = have.get(t.kind) ?? 0
    if (n !== t.shown) { t.shown = n; t.u.textContent = n ? String(n) : '' }
  }
  // con la caserma in piedi si viene qui per reclutare: le truppe passano davanti
  $(ranks.esercito).parentElement!.classList.toggle('first', have.has('caserma'))
  $(ranks.macchine).parentElement!.classList.toggle('first', have.has('officina'))
  menaced = !game.s.over && threat(game, me()).length > 0 && game.soldiers(me()).some(u => u.kind !== 'signore' && !UNITS[u.kind].machine)
  const list = advise(game, me()), hot = list.filter(a => a.urgent).length, mark = hot ? String(hot) : ''
  if (adviceMark.textContent !== mark) adviceMark.textContent = mark
  if ($('cat-consigli').hidden) return
  const at = growth(game, me())
  const html = `<div class="stage"><b>${at.name}</b><i style="--done:${at.done / at.of * 100}%"></i><small>${at.next ? `${at.next}: ${at.done} su ${at.of}` : 'Il castello è compiuto'}</small><button data-steward aria-pressed="${game.s.players[me()].steward !== undefined}"><span>Siniscalco</span></button></div>` +
    (list.map((a, i) => {
      const unit = a.kind in UNITS, name = a.instead === 'esercito' ? 'In marcia' : a.instead === 'mura' ? 'Tiratori' : a.instead === 'ripara' ? `Riparate: ${BUILDINGS[a.kind as BKind].name.toLowerCase()}` : unit ? UNITS[a.kind as UKind].name : BUILDINGS[a.kind as BKind].name
      const cost = a.instead ? '' : price(unit ? UNITS[a.kind as UKind].cost : BUILDINGS[a.kind as BKind].cost)
      return `<button data-i="${i}" class="pictured${a.urgent ? ' urgent' : ''}">${art(a.kind)}<span class="label">${name}<em>${a.why}</em><small>${a.lacks.length ? `<span class="lack">mancano ${price(Object.fromEntries(a.lacks))}</span>` : cost}</small></span></button>`
    }).join('') || '<p>Non manca niente: al castello basta il tempo.</p>')
  if (html === counselShown) return
  // sotto al dito niente deve cambiare
  if (!$('cat-consigli').matches(':active')) { counsel = list; $('cat-consigli').innerHTML = counselShown = html }
}
/** Il posto migliore per un edificio, a partire dalla rocca. */
function goodSpot(kind: BKind) {
  const keep = game.owned(me()).find(b => b.kind === 'rocca')
  if (!keep) return null
  for (const reach of [12, 26, 48]) { const at = nearest(game, me(), kind, keep.x, keep.y, reach); if (at) return at }
  return null
}
$('cat-consigli').onclick = e => {
  if ((e.target as HTMLElement).closest('[data-steward]')) {
    const on = game.s.players[me()].steward === undefined
    act({ k: 'steward', on })
    return toast(on ? 'Il siniscalco pensa a case, cibo e botteghe. Mura, soldati e tasse restano a voi.' : 'Il siniscalco si ritira: costruite voi.', 4500)
  }
  const a = counsel[Number((e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i ?? -1)]
  if (!a) return
  if (a.instead === 'esercito') return selectArmy()
  if (a.instead === 'mura') return toPosts()
  if (a.instead === 'ripara') {
    const [x, y] = a.at!
    ;[cam.x, cam.y] = toWorld(x, y)
    const err = game.repairError(x, y, me())
    if (err) return toast(err)
    return act({ k: 'repair', x, y })
  }
  if (a.instead === 'riquadro') {
    const b = game.owned(me()).filter(b => b.kind === a.kind).sort((x, y) => (x.up ?? 0) - (y.up ?? 0))[0]
    if (b) { setTool(null); selected.clear(); focus = b.id }
    return
  }
  if (a.kind in UNITS) return enlist(a.kind as UKind)
  const kind = a.kind as BKind
  if (tool === kind) return setTool(null)
  // la vista va dove si può costruire: cava e boscaiolo vogliono roccia e bosco vicini
  if (!isLine(kind)) { const at = goodSpot(kind); if (at) [cam.x, cam.y] = toWorld(at[0], at[1]) }
  setTool(kind)
}
/** Uno solo esce subito; di più si mettono in coda. */
function enlist(kind: UKind) {
  if (batch === 1) return act({ k: 'recruit', kind })
  play('recruit')
  act({ k: 'queue', kind, n: batch })
}
const batches: HTMLButtonElement[] = []
function setBatch(n: number) {
  batch = n
  for (const b of batches) { b.querySelector('b')!.textContent = `×${n}`; b.classList.toggle('on', n > 1) }
}
for (const box of Object.values(ranks)) {
  const b = button(box, '<b>×1</b>', 'per tocco', () => setBatch(batch === 1 ? 5 : batch === 5 ? 10 : 1))
  b.setAttribute('aria-label', 'Quante reclute per tocco')
  b.classList.add('batch')
  const all = button(box, 'Tutti', 'seleziona', selectArmy, 'signore')
  $(box).prepend(b, all)
  batches.push(b)
}
let queueShown = ''
/** La coda di reclutamento, sopra al pannello: un tocco la annulla. */
function paintQueue(covered: boolean) {
  const queue = covered ? [] : game.s.players[me()].queue ?? []
  $('queue').hidden = !queue.length
  const key = queue.map(o => `${o.kind}${o.done}/${o.n}${o.wait ?? ''}`).join()
  if (key === queueShown) return
  queueShown = key
  $('queue').innerHTML = queue.map(o => `<button data-kind="${o.kind}" aria-label="Annulla la coda: ${UNITS[o.kind].name}">${art(o.kind)}<span>${UNITS[o.kind].name} ${o.done}/${o.n} ✕${o.wait ? `<small>${o.wait}</small>` : ''}</span><i style="width:${o.done / o.n * 100}%"></i></button>`).join('')
}
$('queue').onclick = e => {
  const kind = (e.target as HTMLElement).closest('button')?.dataset.kind as UKind | undefined
  if (kind) act({ k: 'queue', kind, n: 0 })
}
function selectArmy() {
  setTool(null)
  // il signore resta dov'è: si muove solo se lo si sceglie
  game.soldiers(me()).forEach(u => { if (u.kind !== 'signore') selected.add(u.id) })
  answer('scelto')
}
toolButtons.set('demolisci', button('tabs', 'Demolisci', '', () => setTool('demolisci'), 'demolisci'))
toolButtons.get('demolisci')!.classList.add('tear')
openTab(0)
// il resto dell'interfaccia sta sopra il pannello, quanto è alto
document.querySelectorAll<HTMLElement>('.panel, #stats').forEach((el, i) => rootFrame(el, i + 1))
// lo spazio libero tra i pannelli: le aree sicure del telefono sono già comprese
const spaces: Record<string, number> = {}
function space(name: string, px: number) { if (spaces[name] !== px) { spaces[name] = px; document.documentElement.style.setProperty(name, `${px}px`) } }
function measure() {
  if ($('top').offsetHeight) space('--stats', Math.round($('top').getBoundingClientRect().bottom))
  if ($('hud').offsetHeight) space('--hud', Math.round(innerHeight - $('hud').getBoundingClientRect().top))
  if ($('army').offsetHeight) space('--army', $('army').offsetHeight)
  space('--guide', $('tutorial').offsetHeight && $('tutorial').offsetHeight + 12)
  space('--say', $('lord').offsetHeight && $('lord').offsetHeight + 4)
}
const watcher = new ResizeObserver(measure)
for (const id of ['hud', 'top', 'tutorial', 'lord', 'army']) watcher.observe($(id))

// --- riquadro dell'edificio ---
const focused = () => game.s.buildings.find(b => b.id === focus) ?? null
const popupHost: Host = {
  game: () => game, me, act, toast, selected, focused, selectArmy, canRecruit,
  close: () => { focus = null },
  enlist, batch: () => batch, setBatch,
  about: k => { focus = null; lookUp(k) },
  rally: () => { rallying = true },
  plans: () => show('piante'),
  govern: () => show('governo'),
}

// --- menu ---
function show(next: Screen) {
  if (next === 'aiuto' || next === 'enciclopedia' || (next === 'opzioni' && screen !== 'dispositivi') || next === 'piante') back = screen
  stopReplay()
  closeRing()
  if (next === 'pausa' || (next === 'titolo' && !atHome)) picture()
  if (next === 'titolo') atHome = true
  if (!next) { if (atHome) veil(); atHome = false; backdrop = null }
  screen = next
  if (next) setTool(null)
  renderMenu()
}

function launch(next: Game) {
  if (net) leave()
  stopTutorial()
  game = next
  hasGame = true
  veil()
  setPaused(false)
  forget()
  try { localStorage.setItem(BEGUN, '1') } catch { /* archivio non disponibile */ }
  openTab(0)
  centre()
  save()
  show(null)
}
/** Il ritratto del castello, per "Continua". */
function picture() {
  if (!hasGame || net || editor || atHome || game.s.over) return
  // il foglio 3D si può copiare solo subito dopo averlo dipinto
  keepPortrait(eye.on && scene ? portrait(ctx, $('tre') as HTMLCanvasElement, game, me(), innerWidth, innerHeight, clock,
    cam => scene!.draw(game, cam, innerWidth, innerHeight, pixelRatio(), new Set(), [], clock, null, me())) : portrait(ctx, canvas, game, me(), innerWidth, innerHeight, clock))
}
interface Setup { small?: boolean; mode: 'conquista' | 'solo'; difficulty: Difficulty; lords: LordId[]; desert: boolean; map: string; aim: Aim; people?: People }
function lastSetup(): Setup {
  const base: Setup = { mode: 'conquista', difficulty: 'facile', lords: ['fango'], desert: false, map: 'pianura', aim: 'rocche' }
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? 'null') as Partial<Setup> | null
    if (!v || (v.mode !== 'conquista' && v.mode !== 'solo') || !Object.hasOwn(DIFFICULTY, v.difficulty!) || !Object.hasOwn(AIMS, v.aim!)) return base
    const lords = (Array.isArray(v.lords) ? v.lords : []).filter(l => ALL_LORDS.includes(l)).slice(0, 3)
    if (v.mode === 'conquista' && !lords.length) return base
    return { mode: v.mode, difficulty: v.difficulty!, lords, desert: !!v.desert, map: mapList().some(m => m.id === v.map) ? v.map! : 'pianura', aim: v.aim!, small: !!v.small, people: Object.hasOwn(PEOPLES, v.people ?? '') ? v.people : undefined }
  } catch { return base }
}
/** Un tocco e si gioca, con le ultime scelte. */
function playNow() {
  const l = lastSetup()
  newMode = l.mode; desert = l.desert; mapChoice = l.map; aim = l.aim; wide = !l.small; people = l.people
  if (l.mode === 'conquista') { foes = [...l.lords]; easy = l.difficulty === 'facilissimo' }
  start(l.difficulty, l.lords)
}
function start(difficulty: Difficulty, lords: LordId[] = []) {
  try { localStorage.setItem(LAST, JSON.stringify({ mode: newMode === 'solo' ? 'solo' : 'conquista', difficulty, lords, desert, map: mapChoice, aim, small: !wide || undefined, people } satisfies Setup)) } catch { /* archivio non disponibile */ }
  launch(new Game(undefined, difficulty, newMode, { lords, desert, people, ...ground(1 + lords.length), rules: rules(difficulty), aim: newMode === 'solo' ? undefined : aim }))
}

function startMission(n: number) {
  const m = MISSIONS[n], mode: Mode = m.goal.conquest ? 'conquista' : 'solo'
  const map = m.map && encode(presetTerrain(m.map, layoutFor(mode, 1 + (m.lords?.length ?? 0)), !!m.desert))
  launch(new Game(undefined, m.difficulty ?? 'normale', mode, { lords: m.lords, desert: m.desert, mission: n, map, treasure: bonusCount(), rules: { war: n > 1, world: n > 2, fog: settings.fog && n > 1, tactics: n > 3, supply: settings.supply && n > 8 },
    sky: m.sky, walled: m.walled, force: m.force, wait: m.wait, open: m.open, army: m.army && men(m.army) }))
  if (n === 0) startTutorial(game)
  tellStory(tale(n, 'before'), () => toast(m.brief))
}

/** La stessa battaglia, dalla parte opposta. */
function startOther(n: number) {
  const m = MISSIONS[n], o = OTHERS[n], map = m.map && encode(presetTerrain(m.map, layoutFor('conquista', 1 + o.lords.length), !!m.desert))
  launch(new Game(undefined, 'normale', 'conquista', { lords: o.lords, desert: m.desert, other: n, stand: o.stand, map, treasure: bonusCount(), rules: { war: true, world: true, fog: settings.fog, tactics: true, supply: settings.supply },
    walled: o.walled, stronghold: o.stronghold, people: o.people, force: o.force, wait: o.wait, army: men(o.army) }))
  toast(o.brief, 7000)
}
/** Le battute della campagna, una alla volta; intanto la partita aspetta. */
let telling: Line[] | null = null, told = () => {}
function tellStory(list: Line[], then: () => void) {
  if (telling) { told = () => {}; endTale() }
  if (!list.length) return then()
  telling = [...list]; told = then
  $('tale').hidden = false
  nextLine()
}
function nextLine() {
  const now = telling?.shift()
  if (!now) return endTale()
  const [who, text] = now, box = $('tale')
  const img = box.querySelector('img')!
  img.src = figure('signore-' + who)
  box.querySelector('b')!.textContent = tellerName(who)
  box.querySelector('p')!.textContent = text
  $('onward').textContent = telling!.length ? 'Avanti' : game.s.over ? 'Chiudi' : 'Comincia'
  $('hasten').hidden = !telling!.length
  void speak(text, who)
}
function endTale() {
  telling = null
  $('tale').hidden = true
  silence()
  const then = told
  told = () => {}
  then()
}
$('onward').onclick = nextLine
$('hasten').onclick = endTale

/** Una battaglia della conquista a mappa: assalto, o difesa di una provincia propria. */
function fight(id: string) {
  const m = readMarch(), p = provinceOf(id)!, defence = m.own.includes(id)
  const mode: Mode = defence ? 'solo' : 'conquista'
  const map = p.map && encode(presetTerrain(p.map, layoutFor(mode, 1 + (defence ? 0 : p.lords.length)), !!p.desert))
  launch(new Game(undefined, 'normale', mode, { lords: p.lords, desert: p.desert, map, rules: rules(), army: m.army, gold: m.gold, skills: m.skills, province: id, waves: defence ? 4 : undefined }))
  toast(defence ? `${p.name}: reggete quattro ondate` : `${p.name}: abbattete ${p.lords.map(l => LORDS[l].name).join(' e ')}`)
}
function startQuick(id: QuickId) {
  const { mode, opts } = quickSetup(id)
  launch(new Game(undefined, id === 'bastione' ? 'difficile' : 'normale', mode, opts))
  // lo sguardo parte da ciò che conta
  const cart = game.s.units.find(u => u.kind === 'carovana')
  if (cart) [cam.x, cam.y] = toWorld(cart.x + 4, cart.y)
  toast(QUICK[id].brief, 5000)
}
function startWeekly() {
  const w = weekly(weekNow())
  launch(new Game(undefined, 'normale', 'conquista', w.opts))
}
/** Espugnare un castello condiviso. */
function challenge(code: string) {
  if (!decodePlan(code, { x: 93, y: 62 })) return toast('Pianta non valida')
  newMode = 'conquista'
  launch(new Game(undefined, 'normale', 'conquista', { lord: 'ferro', fort: code, rules: rules() }))
}

/** La prima partita: una guida di cinque minuti che finisce con un piccolo assalto. */
const BEGUN = 'regni-di-brace-iniziato'
const begun = () => { try { return !!localStorage.getItem(BEGUN) } catch { return true } }
function startFirst() {
  const g = new Game(undefined, 'facilissimo', 'solo', { training: true, waves: 1 })
  g.s.timer = 250
  launch(g)
  startTutorial(game)
}
/** Addestramento: contro un Barone Fango che non attacca. */
function startTraining() {
  launch(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true }))
  startTutorial(game)
}
const men = (army: Partial<Record<UKind, number>>) => Object.entries(army).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind: kind as UKind, kills: 0 })))
/** Terza lezione: dottrine, terreno, viveri, spie e mine contro mura già in piedi. */
function startThird() {
  launch(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, walled: true, rules: { war: true, world: true, tactics: true, supply: true }, army: men(THIRD_ARMY) }))
  startTutorial(game)
}
/** Quarta lezione: ordini agli edifici, feste, fama, manovre e duelli. */
function startFourth() {
  const g = new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, rules: { war: true, world: true, tactics: true }, army: men(FOURTH_ARMY) })
  furnish(g)
  launch(g)
  startTutorial(game)
}
/** Seconda lezione: assedio, luoghi contesi e trattative, con un esercito già pronto. */
function startLesson() {
  launch(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, rules: { war: true, world: true }, army: men({ spadaccino: 8, picchiere: 8, arciere: 8 }) }))
  startTutorial(game)
}

function menuButton(text: string, onClick: () => void, sub = '', picture = MENU_ART[text]) {
  button('card', text, sub, onClick, picture)
}
/** "Continua", con il castello com'era. */
function resumeCard() {
  const s = game.s, image = lastPortrait(), b = document.createElement('button')
  const where = s.province ? provinceOf(s.province)?.name : s.mission !== undefined ? MISSIONS[s.mission].name : s.other !== undefined ? OTHERS[s.other].name : s.quick ? QUICK[s.quick.id].name : s.training ? s.mode === 'solo' ? 'Prima partita' : 'Addestramento' : ''
  const against = s.bots?.length ? 'contro ' + s.bots.map(o => LORDS[o.lord].name).join(', ') : 'assedio a ondate'
  b.className = 'resume'
  b.innerHTML = `${image ? `<img src="${image}" alt="">` : art('rocca')}<span class="label">Continua<small>${[where, against].filter(Boolean).join(' · ')}</small><small>${Math.floor(s.time / 60)} min · ${game.season()[0].toLowerCase()} · ${game.owned(0).length} edifici · soldati ${game.soldiers(0).filter(u => u.kind !== 'signore').length}</small></span>`
  b.onclick = () => show(null)
  $('card').append(b)
}
function heading(text: string) {
  $('card').append(Object.assign(document.createElement('h2'), { textContent: text }))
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
/** La mappa scelta, in forma compatta, e il suo lato; la pianura è quella di sempre e non serve scriverla. */
function ground(realms: number): { map?: string; size?: number } {
  const own = mapChoice.startsWith('tua:') ? customMaps().find(m => 'tua:' + m.name === mapChoice) : undefined
  const side = own ? sideOf(own.data) : wide ? BIG : SMALL, size = side > SMALL ? side : undefined
  setMap(side)
  const where = layoutFor(newMode, realms)
  if (own) return { size, map: encode(clearKeeps(decodeMap(own.data), where)) }
  if (mapChoice === 'pianura' || mapChoice.startsWith('tua:')) return { size }
  return { size, map: encode(presetTerrain(mapChoice, where, desert)) }
}

const terrainName = () => desert ? 'deserto: orti solo nelle oasi' : 'prateria'

/** Quali signori affrontare. */
function lordChoices(list: LordId[], max: number) {
  paragraph(max > 1 ? `Avversari: toccate le carte, fino a ${max}.` : 'Toccate la carta dell’avversario.')
  fill((m, box) => m.lordCards(box, list, max, renderMenu, l => { const t = records()[l]; return t && !net ? `<small>Record ${clockText(t)}</small>` : '' }))
}

function aimChoice() {
  const all = Object.keys(AIMS) as Aim[]
  choice('Vittoria', `${AIMS[aim].name.toLowerCase()}: ${AIMS[aim].about}`, () => aim = all[(all.indexOf(aim) + 1) % all.length])
}
/** Chi guidare: un guerriero e un vantaggio per ogni popolo. */
function peopleChoice() {
  heading('Il vostro popolo')
  const row = (p: People | undefined, name: string, gift: string, picture: string) => {
    menuButton(name, () => { people = p; renderMenu() }, gift, picture)
    const b = $('card').lastElementChild!
    b.classList.add('half', 'folk')
    b.classList.toggle('on', people === p)
    b.setAttribute('aria-pressed', String(people === p))
  }
  row(undefined, 'Il borgo', 'tutte le truppe comuni', 'spadaccino')
  for (const p of Object.keys(PEOPLES) as People[]) row(p, PEOPLES[p].name, PEOPLES[p].gift, Object.values(PEOPLES[p].instead)[0]!)
}
function supplyChoice() {
  choice('Viveri e stanchezza', settings.supply ? 'sì, dalle difficoltà medie in su' : 'no', () => { settings.supply = !settings.supply; saveSettings() })
}

function fogChoice() {
  choice('Nebbia di guerra', settings.fog ? 'sì: si vede solo attorno ai propri uomini' : 'no', () => { settings.fog = !settings.fog; saveSettings() })
}

/** Tregue, tributi, aiuti e tradimenti. */
function renderTalks() {
  const s = game.s, mine = s.players[me()]
  const rows = s.players.map((_, p) => p).filter(p => p !== me() && !s.players[p].out)
  if (!rows.length || !s.players.some((_, p) => game.foes(me(), p))) paragraph('Non c’è nessuno con cui trattare.')
  for (const p of rows) {
    const pact = truce(game, me(), p), bot = game.isBot(p), side = s.sides?.[p]
    const strength = might(game, p) / Math.max(.1, might(game, me()))
    const until = (t: number) => `ancora ${Math.max(0, Math.ceil(t - s.time))} s`
    const h = document.createElement('h3')
    h.textContent = realmName(game, p)
    h.style.color = colorOf(p)
    $('card').append(h)
    if (!game.foes(me(), p)) { paragraph(side ? `Combatte con voi, ${until(side.until)}.` : 'Alleato.'); continue }
    paragraph((pact ? `In tregua, ${until(pact.until)}.` : 'In guerra.') + ` Esercito ${strength > 1.3 ? 'più forte del vostro' : strength < .7 ? 'più debole del vostro' : 'pari al vostro'}.` +
      (s.players[p].grudge?.includes(me()) ? ' Non si fida più di voi.' : ''))
    const news = mine.news?.to === p
    if (news) paragraph(`La spia riferisce: ${(['oro', 'pane', 'legno', 'pietra'] as const).map(r => `${Math.floor(s.players[p].res[r])} ${r}`).join(', ')}; ${game.soldiers(p).length} soldati. ${until(mine.news!.until)}.`)
    if (mine.spy) paragraph(`Una spia è in viaggio, ${until(mine.spy.until)}.`)
    else for (const v of ['spia', 'sabota'] as const) {
      const err = spyError(game, me(), p, v)
      menuButton(v === 'spia' ? 'Mandate una spia' : 'Fate sabotare', () => { act({ k: 'spy', to: p, v }); show(null) }, `${SPY[v]} oro: ${v === 'spia' ? 'vedete il suo regno per un minuto' : 'incendia o guasta il pane'}${err ? ` · ${err.toLowerCase()}` : ''}`)
    }
    const ask = (v: Talk, text: string, sub: string) => menuButton(text, () => { act({ k: 'talk', to: p, v }); show(null) }, sub)
    if (pact) {
      if (bot && s.bots!.length > 1) ask('aiuto', 'Chiedete aiuto', `${PACT.help} oro: combatte con voi per 5 minuti`)
      ask('rompi', 'Rompete la tregua', 'l’animo cala e non si fiderà più')
    } else if ((mine.talk ?? 0) > s.time) paragraph(`I messi sono in viaggio, ${until(mine.talk!)}.`)
    else {
      ask('tregua', 'Proponete una tregua', bot ? 'accetta se vi teme' : 'l’altro giocatore può rifiutare')
      ask('tributo', 'Offrite un tributo', `${PACT.gift} oro per una tregua`)
      if (bot) ask('pretendi', 'Pretendete un tributo', 'serve un esercito molto più forte')
    }
  }
  menuButton('Chiudi', () => show(null))
}

/** Piante: conservare, ricostruire, condividere, espugnare. */
let planCode = ''
function renderPlans() {
  const inGame = hasGame && !editor && back !== 'crea'
  const list = savedPlans()
  if (inGame) {
    const plan = game.s.players[me()].plan
    if (plan) { paragraph(`Pianta in costruzione: mancano ${plan.length} pezzi. Si costruisce da sola, quando ci sono le risorse.`); menuButton('Interrompete', () => { act({ k: 'plan', code: '' }); show(null) }) }
    menuButton('Salvate il castello attuale', () => {
      const [x, y] = keepsOf(game.s)[me()], code = encodePlan(game.owned(me()), { x, y })
      if (!decodePlan(code, { x, y })) return toast('Non c’è ancora nulla da salvare')
      const n = 1 + Math.max(0, ...list.map(p => Number(/^Castello (\d+)$/.exec(p.name)?.[1]) || 0))
      planCode = code
      toast(storePlans([...list, { name: `Castello ${n}`, code }]) ? `Salvato come “Castello ${n}”` : 'Archivio non disponibile')
      renderMenu()
    })
  } else paragraph('Una pianta è il castello di qualcuno, ridotto a un codice. Potete espugnarla, o ricostruirla in partita dal riquadro della rocca.')
  for (const p of list) {
    menuButton(p.name, () => { planCode = p.code; renderMenu() }, planCode === p.code ? 'scelta' : 'tocca per scegliere')
    if (planCode === p.code) menuButton(`Cancellate ${p.name}`, () => { storePlans(list.filter(o => o !== p)); planCode = ''; renderMenu() })
  }
  field('Codice, da copiare o incollare:', planCode, false, v => planCode = v.trim())
  if (inGame) menuButton('Ricostruite questa pianta', () => { act({ k: 'plan', code: planCode }); show(null) }, 'un pezzo alla volta, pagando le risorse')
  if (!net) menuButton('Espugnate questo castello', () => challenge(planCode), 'nuova partita contro chi lo difende')
  if (planCode && !list.some(p => p.code === planCode) && decodePlan(planCode, { x: 0, y: 0 }))
    menuButton('Conservate il codice', () => { storePlans([...list, { name: `Ricevuta ${list.length + 1}`, code: planCode }]); renderMenu() })
  menuButton('Indietro', () => show(inGame ? null : 'crea'))
}

/** La mappa delle province. */
let picked = ''
function renderMarch() {
  const m = readMarch()
  $('card').classList.add('wide')
  $('card').insertAdjacentHTML('beforeend', marchMap(m))
  for (const g of $('card').querySelectorAll<SVGGElement>('[data-province]')) {
    const pick = () => { picked = g.dataset.province!; renderMenu() }
    g.onclick = pick
    g.onkeydown = e => { if (e.key === 'Enter') pick() }
  }
  const count = new Map<string, number>()
  for (const a of m.army) count.set(UNITS[a.kind].name, (count.get(UNITS[a.kind].name) ?? 0) + 1)
  paragraph(`Province ${m.own.length}/${PROVINCES.length} · tesoro ${m.gold} · esercito ${m.army.length}/${CARRY.men}${count.size ? ': ' + [...count].map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ') : ''}`)
  const level = levelOf(m.xp), next = nextStep(m.xp)
  paragraph(`Il vostro signore: livello ${level + 1}${next ? `, esperienza ${m.xp}/${next}` : ''}${m.skills.length ? ' · ' + m.skills.map(k => SKILLS[k].name).join(', ') : ''}.`)
  if (spare(m)) {
    heading('Una nuova dote')
    for (const k of (Object.keys(SKILLS) as SkillId[]).filter(k => !m.skills.includes(k)))
      menuButton(SKILLS[k].name, () => { storeMarch({ ...m, skills: [...m.skills, k] }); renderMenu() }, SKILLS[k].about)
    return void menuButton('Indietro', () => show('gioca'))
  }
  if (conquered(m)) paragraph('Tutte le province sono vostre. La corona di Brace ha un solo capo.')
  const now = m.threat ?? picked, p = provinceOf(now)
  if (m.threat) {
    paragraph(`${p!.name} è sotto attacco: difendetela o la perderete.`)
    menuButton(`Difendete ${p!.name}`, () => fight(now), 'quattro ondate')
    menuButton('Abbandonatela', () => { storeMarch({ ...m, own: m.own.filter(o => o !== now), threat: undefined }); renderMenu() })
  } else if (p && reachable(m, now)) {
    menuButton(`Attaccate ${p.name}`, () => fight(now), `${p.lords.map(l => LORDS[l].name).join(' e ')}${p.desert ? ' · deserto' : ''}${p.gold ? ` · bottino ${p.gold} oro` : ''}`)
  } else if (!conquered(m)) paragraph(p && !m.own.includes(now) ? `${p.name} è troppo lontana.` : 'Scegliete una provincia rossa confinante.')
  if (!m.threat && m.army.length < CARRY.men) menuButton('Assoldate due spadaccini', () => {
    if (m.gold < RECRUITS.cost) return toast('Oro insufficiente')
    storeMarch({ ...m, gold: m.gold - RECRUITS.cost, army: [...m.army, ...Array.from({ length: RECRUITS.men }, () => ({ kind: 'spadaccino' as UKind, kills: 0 }))].slice(0, CARRY.men) })
    renderMenu()
  }, `${RECRUITS.cost} oro del tesoro`)
  paragraph('I superstiti e l’oro avanzato passano alla battaglia successiva. Chi perde resta senza esercito.')
  if (m.battles) menuButton('Ricominciate da capo', () => { if (confirm('Cancellare la conquista in corso?')) { storeMarch(newMarch()); picked = ''; renderMenu() } })
  menuButton('Indietro', () => show('gioca'))
}

// --- sfida della settimana ---
const NAME = 'regni-di-brace-nome'
const myName = () => { try { return String(JSON.parse(localStorage.getItem(NAME) ?? '""')) || 'Anonimo' } catch { return 'Anonimo' } }
let friend = ''
function renderWeekly() {
  const week = weekNow(), w = weekly(week), list = results(week), mine = list.find(r => r.name === myName())
  paragraph(`Settimana ${week + 1}, ancora ${daysLeft()} giorni. ${LORDS[w.lord].name}, mappa “${w.map.name}”${w.desert ? ', deserto' : ''}. Mappa, castello e caso sono uguali per tutti: vince chi abbatte la rocca prima.`)
  menuButton('Iniziate la sfida', startWeekly, mine ? `il vostro tempo: ${clockText(mine.time)}` : '')
  if (list.length) {
    heading('Tempi')
    paragraph(list.map((r, i) => `${i + 1}. ${r.name} ${clockText(r.time)}`).join('   '))
  }
  const name = document.createElement('input')
  name.maxLength = 16
  name.value = myName() === 'Anonimo' ? '' : myName()
  name.placeholder = 'Il vostro nome'
  name.setAttribute('aria-label', 'Il vostro nome')
  name.className = 'plain'
  name.onchange = () => { try { localStorage.setItem(NAME, JSON.stringify(name.value.replace(/[^\p{L}\p{N} _.]/gu, '').trim())) } catch { /* archivio non disponibile */ } }
  $('card').append(name)
  if (mine) field('Il vostro codice, da mandare agli amici:', encodeResult(mine), true)
  field('Il codice di un amico:', friend, false, v => friend = v)
  menuButton('Aggiungete il tempo', () => {
    const r = decodeResult(friend)
    if (!r) return toast('Codice non valido')
    if (r.week !== week) return toast('È di un’altra settimana')
    keepResult(r); friend = ''; renderMenu()
  })
  paragraph('I codici si basano sulla fiducia: non impediscono di barare.')
  menuButton('Indietro', () => show('gioca'))
}

// --- passare a un altro dispositivo ---
let bundle = '', incoming = ''
function takeOver(b: Record<string, string> | null) {
  if (!b) return toast('Codice o file non valido')
  if (!confirm('I progressi di questo dispositivo verranno sostituiti. Continuare?')) return
  // la partita aperta non deve riscrivere quella appena arrivata
  if (SAVE in b) hasGame = false
  if (!applyBundle(b)) return toast('Archivio pieno o non disponibile')
  location.reload()
}
/** Progressi arrivati con un codice o un collegamento: si uniscono a quelli di qui. */
function join(b: Record<string, string> | null) {
  if (!b) return toast('Codice o collegamento non valido')
  if (!confirm('Unire i progressi ricevuti a quelli di questo dispositivo?')) return
  if (!applyBundle(blend(b))) return toast('Archivio pieno o non disponibile')
  location.reload()
}
/** Il foglio di condivisione del telefono, se c'è; altrimenti si copia o si scarica. */
async function share(data: ShareData) {
  try { if (!navigator.canShare?.(data)) return false; await navigator.share(data); return true } catch (e) { return (e as Error).name === 'AbortError' }
}
/** Le imprese: compiute in colore, le altre in ombra. */
function renderDeeds() {
  const had = deedsDone(), grid = document.createElement('div')
  grid.className = 'deeds'
  for (const d of [...DEEDS].sort((a, b) => +(b.id in had) - +(a.id in had))) {
    const cell = document.createElement('div')
    if (d.id in had) cell.className = 'on'
    cell.innerHTML = `${art(d.art)}<span><b>${d.name}</b><small>${d.about}</small>${d.id in had ? `<i>${new Date(had[d.id]).toLocaleDateString('it-IT')}</i>` : ''}</span>`
    grid.append(cell)
  }
  $('card').classList.add('wide')
  $('card').append(grid)
  menuButton('Indietro', () => show('titolo'))
}

/** Fotografia: il tempo si ferma, i comandi spariscono, la vista si muove ancora. */
let photo: Paper | null = null, wasPaused = false
function openPhoto() {
  wasPaused = paused
  photo = 'naturale'
  setTool(null); selected.clear()
  show(null)
  if (!net) setPaused(true)
  document.body.classList.add('photo')
  $('photopaper').textContent = `Carta: ${photo}`
  if (scene) { scene.lens.clean = true; scene.lens.over = 0 }
}
function closePhoto() {
  photo = null
  document.body.classList.remove('photo')
  delete document.body.dataset.paper
  if (scene) scene.lens.clean = false
  if (!net) setPaused(wasPaused)
}
async function takePhoto() {
  if (!photo) return
  // il foglio 3D si può copiare solo subito dopo averlo dipinto
  const sheets = eye.on && scene ? [$('tre') as HTMLCanvasElement, $('note') as HTMLCanvasElement] : [canvas]
  if (eye.on && scene) scene.draw(game, cam, innerWidth, innerHeight, pixelRatio(), new Set(), [], clock, null, me())
  else draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, new Set(), [], clock, null, me())
  const where = game.s.province ? provinceOf(game.s.province)?.name : game.s.mission !== undefined ? MISSIONS[game.s.mission].name : ''
  const blob = await develop(sheets, photo, [where, game.season()[0].toLowerCase()].filter(Boolean).join(', '))
  if (!blob) return toast('Fotografia non riuscita')
  play('build')
  const file = new File([blob], 'regni-di-brace.jpg', { type: 'image/jpeg' })
  if (coarse && await share({ files: [file] })) return
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  toast('Fotografia salvata')
}
$('photoshoot').onclick = () => void takePhoto()
$('photoend').onclick = closePhoto
$('photopaper').onclick = () => {
  photo = PAPERS[(PAPERS.indexOf(photo ?? 'naturale') + 1) % PAPERS.length]
  document.body.dataset.paper = photo
  $('photopaper').textContent = `Carta: ${photo}`
}

async function sendLink() {
  let url
  try { url = toLink(await toCode(gather(false)), location.href) } catch { return toast('Questo browser non riesce a creare il collegamento: usate il file') }
  if (coarse && await share({ title: 'Regni di Brace: progressi', url })) return
  try { await navigator.clipboard.writeText(url); toast('Collegamento copiato: apritelo sull’altro dispositivo') } catch { bundle = url; renderMenu() }
}
async function sendAll() {
  save()
  const all = gather(true), name = 'regni-di-brace-tutto.json'
  if (coarse && await share({ files: [new File([JSON.stringify(all)], name, { type: 'application/json' })] })) return
  download(name, all)
}
/** Aperto da un collegamento con dei progressi: si propone di unirli, e l'indirizzo torna pulito. */
function received() {
  const code = fromLink(location.hash)
  if (code === null) return
  history.replaceState(null, '', location.pathname + location.search)
  void fromCode(code).then(join)
}
addEventListener('hashchange', received)
function renderDevices() {
  paragraph('Il collegamento porta campagna, primati, province, piante e sfide, e li unisce a quelli dell’altro dispositivo: di ogni cosa resta il meglio.')
  menuButton('Mandate i progressi', () => void sendLink(), 'un collegamento da aprire sull’altro dispositivo')
  menuButton('Mandate tutto', () => void sendAll(), 'anche partite salvate, mappe e opzioni, in un file')
  paragraph('Se il collegamento non si apre, lo stesso contenuto passa con un codice.')
  menuButton('Preparate il codice', () => void toCode(gather(false)).then(c => { bundle = c; renderMenu() }).catch(() => toast('Questo browser non riesce a creare il codice: usate il file')))
  if (bundle) field('Copiatelo sull’altro dispositivo:', bundle, true)
  field('Codice ricevuto:', incoming, false, v => incoming = v)
  menuButton('Usate il codice', () => void fromCode(incoming).then(join))
  menuButton('Caricate un file', () => void upload(8_000_000).then(d => { if (d) takeOver(valid(d)); else toast('Codice o file non valido') }))
  menuButton('Indietro', () => { bundle = incoming = ''; show('opzioni') })
}

function renderLobby() {
  const via = () => choice('Collegamento', lobby.via === 'lan' ? 'LAN / Wi-Fi (server)' : 'WebRTC (codici)',
    () => lobby.via = lobby.via === 'lan' ? 'rtc' : 'lan')
  const stun = () => {
    if (lobby.via === 'rtc') choice('Anche via Internet', lobby.stun ? 'sì (usa un server STUN di Google)' : 'no, solo rete locale',
      () => lobby.stun = !lobby.stun)
  }
  if (screen === 'multi') {
    paragraph('Da due a quattro giocatori. L’host crea la partita, gli altri si collegano.')
    menuButton('Ospita', () => show('ospita'))
    menuButton('Partecipa', () => { lobby.status = lobby.offer = lobby.answer = ''; show('partecipa') })
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'ospita') {
    choice('Modalità', lobby.mode === 'coop' ? 'cooperativa: insieme contro il computer' : 'sfida: tutti contro tutti',
      () => lobby.mode = lobby.mode === 'coop' ? 'sfida' : 'coop')
    choice('Giocatori', String(lobby.humans), () => {
      lobby.humans = lobby.humans === 4 ? 2 : lobby.humans + 1
      lobby.lords.length = Math.min(lobby.lords.length, MAX_REALMS - lobby.humans)
    })
    aimChoice()
    if (lobby.mode === 'coop') lordChoices(lobby.lords, Math.min(3, MAX_REALMS - lobby.humans))
    choice('Terreno', terrainName(), () => desert = !desert)
    fogChoice()
    via(); stun()
    menuButton('Crea partita', () => { resume = null; lobby.room = roomCode(); void connect('host') })
    const old = netSave()
    if (old) menuButton(`Riprendi l’ultima (${old.s.mode === 'coop' ? 'cooperativa' : 'sfida'}, ${Math.floor(old.s.time / 60)} min)`, () => {
      resume = old
      lobby.mode = old.s.mode
      lobby.humans = old.s.humans ?? 2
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
      paragraph('Gli altri aprono questo stesso indirizzo, scelgono Multigiocatore › Partecipa e scrivono il codice:')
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
    if (net) paragraph(`Collegati: ${net.peers.size + 1}/${guests() + 1}`)
    paragraph(lobby.status)
    if (net?.started) menuButton('Continua senza aspettare', () => { net!.go = true; show(null) })
    else if (net?.peers.size && net.peers.size < guests()) menuButton(`Inizia in ${net.peers.size + 1}`, begin)
    menuButton('Annulla', () => { leave(); show('multi') })
  } else {
    paragraph(lobby.status || 'L’altro giocatore si è scollegato. La partita è ferma.')
    if (net?.role === 'host') {
      if (invite && lobby.via === 'rtc') menuButton('Nuovo codice', () => { show('attesa'); void invite!() })
      else menuButton('Riapri la stanza', () => void connect('host'))
      if (net.peers.size || lobby.via === 'lan') menuButton('Continua senza aspettare', () => { net!.go = true; show(null) })
    }
    else if (lobby.via === 'lan') menuButton('Riprova', () => void connect('client'))
    else menuButton('Nuovi codici', () => { lobby.offer = lobby.answer = lobby.status = ''; show('partecipa') })
    menuButton('Esci', () => { leave(); show('titolo') })
  }
}


function renderMenu() {
  $('overlay').hidden = !screen
  const card = $('card'), scrolled = card.dataset.screen === screen ? card.scrollTop : 0
  card.innerHTML = ''
  card.classList.remove('wide', 'two')
  card.dataset.screen = screen ?? ''
  document.body.classList.toggle('home', home())
  if (!screen) return
  const title = document.createElement('h1')
  title.textContent = {
    titolo: 'Regni di Brace', campagna: 'Campagna', salvataggi: 'Salvataggi', difficolta: newMode === 'solo' ? 'Scegli il grado' : 'Scegli l’avversario', pausa: 'Pausa',
    enciclopedia: 'Enciclopedia', imprese: 'Imprese', aiuto: 'Come si gioca', opzioni: 'Opzioni', rapporto: 'Rapporto del regno',
    pagina: 'La cronaca', governo: 'Governo del regno', trattative: 'Trattative', piante: 'Piante di castello', province: 'Le dodici province',
    gioca: 'Gioca', crea: 'Crea', rapide: 'Partite rapide', sfida: 'Sfida della settimana', rivedi: 'Com’è andata', dispositivi: 'Altro dispositivo',
    multi: 'Multigiocatore', ospita: 'Nuova stanza', partecipa: 'Partecipa', attesa: 'In attesa', persa: 'Collegamento perso',
  }[screen]
  card.append(title)
  // cambiando una scelta la pagina resta dov'era
  if (scrolled) queueMicrotask(() => card.scrollTop = scrolled)

  if (screen === 'gioca') {
    heading('Imparare')
    menuButton('Prima partita', startFirst, 'cinque minuti, un passo alla volta', MENU_ART['Addestramento'])
    menuButton('Addestramento', startTraining, 'guida completa, senza attacchi nemici')
    menuButton('Seconda lezione', startLesson, 'il signore, i luoghi contesi, le trattative e l’assedio')
    menuButton('Terza lezione', startThird, 'dottrine, boschi e colline, viveri, spie e mine')
    menuButton('Quarta lezione', startFourth, 'governo, feste, prigionieri, fama, manovre e duelli')
    heading('Avventura')
    menuButton('Campagna', () => show('campagna'), `${Math.min(unlocked(), MISSIONS.length)}/${MISSIONS.length} missioni · ${bonusCount()} obiettivi secondari`)
    menuButton('Le dodici province', () => show('province'), `conquista a mappa · ${readMarch().own.length}/${PROVINCES.length}`)
    heading('Battaglia')
    menuButton('Nuova conquista', () => { newMode = 'conquista'; show('difficolta') }, 'abbatti la rocca del computer')
    menuButton('Partite rapide', () => show('rapide'), 'dieci minuti, quattro obiettivi diversi')
    menuButton('Sfida della settimana', () => show('sfida'), `uguale per tutti · ancora ${daysLeft()} giorni`)
    menuButton('Assedio a ondate', () => { newMode = 'solo'; show('difficolta') }, 'solo difesa')
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'imprese') {
    renderDeeds()
  } else if (screen === 'crea') {
    menuButton('Piante di castello', () => show('piante'), 'conserva i tuoi castelli, espugna quelli degli altri')
    menuButton('Editor di mappe', () => openEditor(), 'disegna il terreno')
    menuButton('Indietro', () => show('titolo'))
  } else if (screen === 'rapide') {
    for (const id of QUICK_IDS) menuButton(QUICK[id].name, () => startQuick(id), QUICK[id].about + (records()[`q-${id}`] ? ` · record ${clockText(records()[`q-${id}`])}` : ''), MENU_ART[id])
    menuButton('Indietro', () => show('gioca'))
  } else if (screen === 'sfida') {
    renderWeekly()
  } else if (screen === 'dispositivi') {
    renderDevices()
  } else if (screen === 'governo') {
    card.classList.add('wide')
    renderGovern(card, popupHost)
    menuButton('Chiudi', () => show(null))
  } else if (screen === 'pagina') {
    card.classList.add('wide')
    openPage(card)
    menuButton('Indietro', () => show(null))
  } else if (screen === 'rivedi') {
    card.classList.add('wide')
    renderReplay(card, game, me())
    menuButton('Chiudi', () => show(null))
  } else if (screen === 'titolo') {
    if (hasGame) resumeCard()
    else if (!begun()) menuButton('Prima partita', startFirst, 'cinque minuti: vi si spiega tutto giocando', MENU_ART['Addestramento'])
    const l = lastSetup()
    menuButton('Subito in battaglia', playNow, l.mode === 'solo' ? `assedio a ondate, ${DIFFICULTY[l.difficulty].name.toLowerCase()}` : `contro ${l.lords.map(k => LORDS[k].name).join(', ')}${l.desert ? ', nel deserto' : ''}`)
    menuButton('Gioca', () => show('gioca'), 'addestramento, campagna, province, battaglie')
    // data-solo: pagine che bloccano rete e WebRTC
    if (!('solo' in document.documentElement.dataset)) menuButton('Multigiocatore', () => show('multi'))
    menuButton('Crea', () => show('crea'), 'castelli e mappe')
    menuButton('Salvataggi', () => { savedFrom = 'titolo'; show('salvataggi') })
    menuButton('Enciclopedia', () => show('enciclopedia'))
    menuButton('Imprese', () => show('imprese'), `${DEEDS.filter(d => d.id in deedsDone()).length}/${DEEDS.length} compiute`)
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    // le voci minori stanno a due a due
    ;[...card.querySelectorAll('button')].slice(-4).forEach(b => b.classList.add('half'))
    card.classList.add('two')
  } else if (screen === 'enciclopedia') {
    card.classList.add('wide')
    fill((m, box) => m.renderCodex(box))
    menuButton('Indietro', () => show(back))
  } else if (screen === 'salvataggi') {
    renderSaves()
  } else if (screen === 'trattative') {
    renderTalks()
  } else if (screen === 'piante') {
    renderPlans()
  } else if (screen === 'province') {
    renderMarch()
  } else if (screen === 'campagna') {
    renderJourney(card, unlocked(), startMission, startOther)
    menuButton('Indietro', () => show('gioca'))
  } else if (screen === 'difficolta') {
    if (newMode === 'solo') {
      peopleChoice()
      heading('Difficoltà')
      for (const [k, d] of Object.entries(DIFFICULTY)) menuButton(d.name, () => start(k as Difficulty), d.about)
    } else {
      card.classList.add('wide')
      lordChoices(foes, 3)
      peopleChoice()
      menuButton('Inizia', () => start(easy ? 'facilissimo' : LORDS[foes[0]].level, [...foes]), `contro ${foes.map(l => LORDS[l].name).join(', ')}`, 'catapulta')
      card.lastElementChild!.classList.add('begin')
    }
    heading('Regole')
    const from = card.childElementCount, all = mapList(), now = all.find(m => m.id === mapChoice) ?? all[0]
    if (newMode !== 'solo') {
      choice('Difficoltà', easy ? 'molto facile: avversari lenti, scorte abbondanti' : 'quella del signore', () => easy = !easy)
      aimChoice()
    }
    choice('Terreno', terrainName(), () => desert = !desert)
    choice('Mappa', now.name, () => mapChoice = all[(all.indexOf(now) + 1) % all.length].id)
    if (!mapChoice.startsWith('tua:')) choice('Dimensioni', wide ? 'grande: 256 × 256 caselle, regni lontani e più luoghi da contendere' : 'piccola: 128 × 128, partite più brevi', () => wide = !wide)
    fogChoice()
    supplyChoice()
    // le regole a due a due, sotto alle scelte che contano
    card.classList.add('two')
    ;[...card.children].slice(from).forEach(b => b.classList.add('half'))
    menuButton('Indietro', () => show('gioca'))
  } else if (screen === 'pausa') {
    menuButton('Riprendi', () => show(null))
    if (enemies(game, me()).length) menuButton('Trattative', () => show('trattative'), 'tregue, tributi e aiuti')
    if (!net) menuButton('Salvataggi', () => { savedFrom = 'pausa'; show('salvataggi') })
    menuButton('Fotografia', openPhoto, 'il campo senza comandi, da salvare o mandare')
    menuButton('Enciclopedia', () => show('enciclopedia'))
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    menuButton(net ? 'Abbandona la partita' : 'Menu principale', () => { if (net) leave(); else save(); show('titolo') })
  } else if (screen === 'aiuto') {
    paragraph(`Conquista, cooperativa e sfida: abbatti la rocca avversaria senza perdere la tua. Assedio: resisti a ${WAVES} ondate.`)
    paragraph('Boscaioli e cave vanno vicino a bosco e roccia. Gli orti danno pane: senza, la gente se ne va. Le case aumentano gli abitanti.')
    paragraph('Picchieri contro la cavalleria, balestrieri contro le corazze. Le macchine escono dall\'Officina e richiedono più abitanti. Ferma le torri d\'assedio prima che raggiungano le mura.')
    paragraph('Clicca un edificio per le sue azioni: caserma e officina reclutano. Le reclute si schierano al campo di Marte.')
    paragraph('Pane: orti, oppure fattoria → mulino → forno, che rende molto di più. Le truppe chiedono armi: arcaio, lanciaio, miniera e fabbro. Il mercato compra e vende.')
    paragraph('Le mura abbattute lasciano una breccia: ci si passa piano finché restano le macerie. Una macchina nemica sotto il 40%, colpita in mischia, passa a voi se avete uomini liberi. Con una prigione la mischia può fare prigionieri: lavorano, oppure si riscattano o si accolgono.')
    paragraph('Il vostro signore dà forza e coraggio a chi gli sta vicino: se cade, l’animo crolla per due minuti. Chi è circondato e in minoranza fugge verso la rocca; i veterani e chi sta sulle mura resistono.')
    paragraph('Assedio: una dozzina di uomini disposti in cerchio attorno a un castello taglia raccolti e carovane. Chi è dentro resiste col granaio, tenta una sortita o tratta. I signori affamati si arrendono.')
    paragraph('Villaggi, dogane e scavi rendono a chi li tiene: portateci qualche soldato e restate soli per dieci secondi. Le trattative sono nel menu di pausa, i mercenari e le piante nel riquadro della rocca. L’esploratore vede lontano nella nebbia.')
    paragraph('Reclute: “×1” passa a 5 o 10 per tocco. Escono una alla volta, si pagano quando escono e la coda si annulla toccandola. In solitaria “1×” raddoppia la velocità; in pausa si possono dare ordini.')
    paragraph('Gli avvisi rossi portano dove si combatte. Sul telefono, tenendo premuto su un soldato, un edificio o il terreno i comandi si aprono attorno al dito.')
    paragraph('Sulle mura si sale solo dalle scale: vanno accanto a un muro, con una casella libera ai piedi. In quota si passa anche sopra le porte. Dal riquadro del muro, “Scala” la mette nel punto migliore.')
    paragraph('Muri, porte e torri si migliorano dal loro riquadro, un pezzo alla volta o tutto il giro: i merli danno il 35% di resistenza in più, i beccatelli l’80%. Le porte si aprono da sole ai vostri; nessuno si ferma sotto l’arco o sul ponte. D’inverno i fossati gelano: dal loro riquadro si rompe il ghiaccio, per un minuto.')
    paragraph('Porte e torri si possono mettere anche sopra un muro già in piedi. Ogni costruzione si annulla per dodici secondi, con rimborso pieno: pulsante Annulla, o Ctrl+Z.')
    paragraph('“Accerchia” dispone gli uomini in cerchio attorno alla rocca nemica: ne servono tredici. A fine partita “Rivedi la partita” mostra mappa e grafici.')
    paragraph('Ogni popolo ha una manovra, nel riquadro dei soldati scelti (tasto M): carica dei cavalieri, muro di scudi del Nord, finta fuga della steppa, mezzaluna ottomana. Le picche e gli scudi serrati fermano la carica.')
    paragraph('Duello: scegliete il vostro signore, portatelo davanti alle mura avversarie e sfidate il loro. Nessuno s’intromette; chi perde torna a casa ferito, i suoi si perdono d’animo e paga un riscatto. Chi rifiuta ci rimette la faccia.')
    paragraph('Gli edifici prendono ordini dal loro riquadro. Granaio: razioni e scorta intoccabile. Forno: tipo di pane. Ogni produzione ha un limite, oltre il quale gli operai fanno altro o il mercato vende il di più. Taverna: mescita, giri di bevute, dicerie. Cappella: decima e veglia d’armi. Prigione: lavori, confidenze ed esecuzioni in piazza, che danno ai vostri odio per il nemico e a lui un motivo in più. Caserma: addestramento svelto o severo. Poi doppi turni, lame affilate, leva contadina, erbe e gogna.')
    paragraph('Taverna, cappella e campo di Marte offrono banchetti, processioni e tornei. Col mercato aperto, ogni quattro minuti è giorno di fiera.')
    paragraph('Taverne (consumano pane) e cappelle alzano l’animo. I giardini pure, ma si lavora meno; le gogne al contrario.')
    paragraph('Fossa di pece: invisibile al nemico, prende fuoco quando ci passa sopra e hai un arciere o balestriere a tiro.')
    paragraph('I soldati salgono su mura e torri: ordina loro di andarci. Lassù tirano più lontano e sono riparati.')
    paragraph('Notte, pioggia e inverno contano: al buio si vede e si tira meno, la pioggia spegne il fuoco e rallenta macchine e cavalli, il gelo rende i fossati attraversabili. Dalle colline si tira più lontano; nel bosco non si è visti e il primo colpo vale di più; il fango rallenta. Con tiratori selezionati le colline hanno il bordo chiaro; accanto a ciascuno un segno dice se è in altura, nascosto o nel fango.')
    paragraph('Con i nemici a pochi passi non si alzano né si riparano mura e torri. Chi cade in battaglia manca al borgo, e dopo un quarto d’ora la guerra logora: la gente torna più piano e le pietre cedono prima. Il computer si accampa fuori tiro, apre una breccia e assalta tutto insieme.')
    paragraph('Lontano da casa l’esercito mangia da un accampamento o da una salmeria, che fa la spola da sola. Chi non mangia si indebolisce; chi combatte a lungo si stanca e va fatto riposare.')
    paragraph('Assedio: il pavese ripara dai tiri, il geniere scava una mina sotto le mura (30 secondi, ma un geniere avversario la scopre), catapulte e trabucchi cambiano munizioni. Il sabotatore passa le mura di notte e apre una porta. Il difensore ha massi, olio, pali, trappole, bracieri e soccorsi.')
    paragraph('Dal quarto minuto la rocca offre una dottrina, una sola per partita. Se il signore cade gli succede un erede con una dote diversa. Le spie si mandano da Trattative e partono da una taverna.')
    paragraph('PC: clic sinistro o riquadro per selezionare, clic destro per muovere e attaccare; trascina col destro (o WASD) per la vista, rotella per lo zoom, Q ed E per girare la vista, R ed F per inclinarla (o trascina con la rotella premuta), H per abbassare le mura, spazio sulla rocca, P pausa.')
    paragraph('Telefono: tocca un soldato, poi la destinazione; trascina e pizzica per la vista, gira due dita per ruotarla. Per costruire scegli l’edificio, spostalo col dito e conferma. Mura, fossati e pece si tracciano trascinando: i due capi si correggono, e con due dita si sposta la vista.')
    menuButton('Indietro', () => show(back))
  } else if (screen === 'opzioni') {
    const half = (from: number) => [...card.children].slice(from).forEach(b => b.classList.add('half'))
    card.classList.add('two')
    heading('Suono')
    let from = card.childElementCount
    const toggle = (name: string, key: 'music' | 'sfx' | 'voices') =>
      choice(name, settings[key] ? 'sì' : 'no', () => { settings[key] = !settings[key]; saveSettings() })
    toggle('Musica', 'music')
    toggle('Effetti sonori', 'sfx')
    toggle('Voci dei signori', 'voices')
    half(from)
    heading('Grafica')
    from = card.childElementCount
    choice('Vista', settings.view === '3d' ? '3D: si gira e s’inclina' : 'fissa', () => { settings.view = settings.view === '3d' ? '2d' : '3d'; saveSettings(); if (settings.view === '2d') { release(sharpen()); void fetchSheets() } })
    choice('Fotogrammi', CAP_NAMES[settings.fps] ?? CAP_NAMES.auto, () => { settings.fps = CAPS[(CAPS.indexOf(settings.fps) + 1) % CAPS.length]; saveSettings() })
    choice('Contatore di fotogrammi', settings.meter ? 'visibile' : 'nascosto', () => { settings.meter = !settings.meter; saveSettings() })
    menuButton('Qualità grafica', () => {
      settings.quality = settings.quality === 'alta' ? 'bassa' : 'alta'
      saveSettings(); save()
      location.reload()
    }, settings.quality === 'alta' ? 'alta (tocca per la bassa)' : 'bassa (tocca per l’alta)')
    half(from)
    heading('Lettura')
    from = card.childElementCount
    choice('Testi', settings.large ? 'grandi' : 'normali', () => { settings.large = !settings.large; saveSettings(); document.body.classList.toggle('large', settings.large); measure() })
    // in rete non si ricarica: la stanza andrebbe persa
    if (!net) menuButton('Colori dei regni', () => { settings.distinct = !settings.distinct; saveSettings(); save(); location.reload() }, settings.distinct ? 'distinti anche per i daltonici' : 'consueti (tocca per tinte più distinte)')
    half(from)
    heading('Partita')
    from = card.childElementCount
    if (!net) menuButton('Velocità', () => { setSpeed(speed === 1 ? 2 : speed === 2 ? .5 : 1); renderMenu() }, `×${speed}`)
    menuButton('Minimappa', () => { showMap = !showMap; $('minimap').hidden = !showMap; renderMenu() }, showMap ? 'visibile' : 'nascosta')
    half(from)
    if (back === 'titolo') menuButton('Altro dispositivo', () => show('dispositivi'), 'porta i progressi dal computer al telefono, o viceversa')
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
    menuButton('Governo', () => show('governo'), 'razioni, limiti, dazi, feste')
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
  veil()
  setPaused(false)
  forget()
  centre()
  save()
  show(null)
}
function renderSaves() {
  const label = () => `${game.s.province ? provinceOf(game.s.province)?.name : game.s.mission !== undefined ? MISSIONS[game.s.mission].name : game.s.mode === 'solo' ? 'Assedio' : 'Conquista'} · minuto ${Math.floor(game.s.time / 60)}`
  for (let n = 1; n <= SLOTS; n++) {
    const slot = readSlot(n)
    paragraph(`Casella ${n}: ${slot ? `${slot.label}, ${slot.date}` : 'vuota'}`)
    const image = safe(slot?.image)
    if (image) $('card').append(Object.assign(document.createElement('img'), { src: image, alt: '', className: 'shot' }))
    if (slot) menuButton(`Carica la casella ${n}`, () => loadGame(restore(slot.state)))
    if (hasGame) menuButton(`Salva nella casella ${n}`, () => {
      toast(writeSlot(n, game.s, label(), lastPortrait()) ? 'Partita salvata' : 'Archivio pieno o non disponibile')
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
  setMap(wide ? BIG : SMALL)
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
  game = new Game(undefined, 'normale', 'conquista', { map: encode(t), size: t.length > SMALL * SMALL ? BIG : undefined })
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
    setMap(own ? sideOf(own.data) : wide ? BIG : SMALL)
    showTerrain(own ? decodeMap(own.data) : presetTerrain(next.id, 'conquista', false))
    renderEditor()
    toast(next.name)
  })
  add(files, 'Esporta', () => download('mappa.json', { name: name.value.trim() || 'mappa', data: encode(game.terrain) }))
  add(files, 'Importa', () => void upload().then(file => {
    const data = (file as { data?: unknown } | null)?.data
    if (!editor || !isMap(data)) return toast('File non valido')
    setMap(sideOf(data))
    showTerrain(clearKeeps(decodeMap(data), 'conquista'))
  }))
  add(files, 'Esci', closeEditor)
}

const menuButtons = { rapporto: button('menu', 'Rapporto', '', () => show('rapporto')), menu: null as unknown as HTMLButtonElement }
button('menu', 'Pausa', '', () => {
  setPaused(!paused)
  if (net?.role === 'client') net.link.send({ t: 'pause', v: paused })
}).id = 'pause'
function setSpeed(v: number) {
  speed = v
  $('speed').innerHTML = `${String(v).replace('0.5', '½')}×<small></small>`
  $('speed').classList.toggle('on', v !== 1)
}
const pace = button('menu', '1×', '', () => setSpeed(speed === 2 ? 1 : 2))
pace.id = 'speed'
pace.setAttribute('aria-label', 'Velocità')
menuButtons.menu = button('menu', 'Menu', '', () => show('pausa'))
$('again').onclick = () => {
  if (net?.role === 'host') {
    game = new Game(undefined, game.s.difficulty, game.s.mode, { lords: game.s.bots?.map(b => b.lord), humans: game.s.humans, desert: game.s.desert, size: game.s.size, rules: game.s.rules, aim: game.s.aim })
    net.id = Math.random()
    forget(); centre()
    for (const seat of net.seats.keys()) welcome(seat)
  } else if (!net && game.s.mission !== undefined) { startMission(game.s.mission)
  } else if (!net && game.s.other !== undefined) { startOther(game.s.other)
  } else if (!net && game.s.training) { if (game.s.lesson === 4) startFourth(); else if (game.s.rules?.tactics) startThird(); else if (game.s.rules?.war) startLesson(); else if (game.s.mode === 'solo') startFirst(); else startTraining()
  } else if (!net && game.s.quick) { startQuick(game.s.quick.id)
  } else if (!net && game.s.week !== undefined) { hasGame = false; game = new Game(); show('sfida')
  } else if (!net && game.s.province) { hasGame = false; game = new Game(); show('province')
  } else if (!net && game.s.fort) { challenge(game.s.fort)
  } else if (!net) { newMode = game.s.mode; hasGame = false; game = new Game(); show('difficolta') }
}

$('review').onclick = () => show('rivedi')
$('page').onclick = () => show('pagina')
/** La pagina miniata di questa partita. */
function openPage(card: HTMLElement) {
  const s = game.s, own = s.stats[me()], side = s.other !== undefined ? OTHERS[s.other] : undefined, fact = s.mission !== undefined ? HISTORY[s.mission] : s.other !== undefined ? HISTORY[s.other] : undefined
  // il campo di adesso fa da miniatura: il foglio 3D si copia solo appena dipinto
  const shot = document.createElement('canvas'), sheet = eye.on && scene ? $('tre') as HTMLCanvasElement : canvas
  if (eye.on && scene) { scene.lens.clean = true; scene.draw(game, cam, innerWidth, innerHeight, pixelRatio(), new Set(), [], clock, null, me()); scene.lens.clean = false }
  else draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, new Set(), [], clock, null, me())
  shot.width = sheet.width; shot.height = sheet.height
  shot.getContext('2d')?.drawImage(sheet, 0, 0)
  const page = document.createElement('canvas'), won = s.mode !== 'solo' ? s.winner === game.team(me()) : s.over === 'vittoria', past = memoir()
  page.className = 'page'
  page.setAttribute('role', 'img')
  const deeds = { title: side?.name ?? (s.mission !== undefined ? MISSIONS[s.mission].name : s.province ? provinceOf(s.province)!.name : s.quick ? QUICK[s.quick.id].name : 'Cronaca di una guerra'), where: fact && `${fact.place}, ${fact.year}`, you: side?.you ?? fact?.you,
    won, time: s.time, foes: s.bots?.map(b => LORDS[b.lord].name) ?? [], ...past, fell: !game.s.buildings.some(b => b.kind === 'rocca' && b.owner === me()), lost: own.lost, recruited: own.recruited, razed: own.razed, pop: s.players[me()].pop }
  illuminate(page, deeds, shot)
  page.setAttribute('aria-label', tell(deeds).join(' '))
  card.append(page)
  menuButton('Salva la pagina', async () => {
    const blob = await new Promise<Blob | null>(done => page.toBlob(done, 'image/jpeg', .92))
    if (!blob) return toast('Pagina non riuscita')
    const file = new File([blob], 'cronaca.jpg', { type: 'image/jpeg' })
    if (coarse && await share({ files: [file] })) return
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    toast('Pagina salvata')
  })
}
$('undo').onclick = () => act({ k: 'undo' })
$('skip').onclick = () => {
  if (tipping) return closeTip(game)
  stopTutorial(); $('tutorial').hidden = true }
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
  if (eye.on) {
    for (const [x, y, z] of descent(e.clientX, e.clientY)) {
      const i = Math.round(x), j = Math.round(y), b = i >= 0 && j >= 0 && i < MAP && j < MAP ? game.occ.get(j * MAP + i) : undefined
      if (b && HEIGHT[b.kind] >= z && !(game.foes(me(), b.owner) && unknown(b.x, b.y))) return b
    }
    return null
  }
  for (let z = 100; z >= 0; z -= 10) {
    const [x, y] = tileAt({ clientX: e.clientX, clientY: e.clientY + z * cam.zoom })
    const b = x >= 0 && y >= 0 && x < MAP && y < MAP ? game.occ.get(y * MAP + x) : undefined
    if (b && HEIGHT[b.kind] >= z && !(game.foes(me(), b.owner) && unknown(b.x, b.y))) return b
  }
  return null
}

const toScreen = (x: number, y: number): [number, number] =>
  [(x - cam.x) * cam.zoom + innerWidth / 2, (y - cam.y) * cam.zoom + innerHeight / 2]

/** I piedi di un'unità sullo schermo. */
function feet(u: Unit): [number, number] {
  if (eye.on) { const p = placeOf(game, u), [x, y] = project(p.x, p.y, p.lift); return [x, y] }
  const spot = unitSpot(game, u)
  return toScreen(spot.x, spot.y)
}
/** Sposta la vista di tanti pixel dello schermo. */
function pan(dx: number, dy: number) {
  if (eye.on) drag(cam, dx, dy)
  else { cam.x += dx / cam.zoom; cam.y += dy / cam.zoom }
}

function unitAt(e: PointerEvent) {
  // il dito è largo: attorno al soldato c'è un margine, e vince il più vicino
  const slack = e.pointerType === 'mouse' ? 0 : 14
  let best: Unit | undefined, near = Infinity
  for (const u of game.soldiers(me())) {
    const [sx, sy] = feet(u)
    const dx = Math.abs(e.clientX - sx), up = sy - e.clientY
    if (dx >= 16 * cam.zoom + slack || up >= 30 * cam.zoom + slack || up <= -8 * cam.zoom - slack) continue
    const d = Math.hypot(dx, up - 12 * cam.zoom)
    if (d < near) { near = d; best = u }
  }
  return best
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

/** Tutto quello che si costruisce con lo stesso gesto si annulla insieme. */
let gesture = 1
function place(t: [number, number], quiet = false) {
  if (tool === 'demolisci') {
    const dx = Math.round(t[0]), dy = Math.round(t[1])
    if (game.occ.get(idx(dx, dy))?.owner === me()) act({ k: 'demolish', x: dx, y: dy }, true)
    return
  }
  if (!tool) return
  const [x, y] = anchor(tool, t)
  const err = game.buildError(tool, x, y, me())
  if (!err) act({ k: 'build', kind: tool, x, y, g: gesture }, quiet)
  else if (!quiet) toast(err)
}

function march(x: number, y: number) {
  answer(meaning(game, me(), x, y, army.stance), x, y)
  act({ k: 'order', ids: [...selected], x, y, stance: army.stance ?? undefined, form: army.formation })
  army.stance = null
}
/** Gli uomini rispondono: uno parla, tutti fanno un cenno, e a terra resta il segno di dove si va. */
function answer(call: Call, x = -1, y = -1) {
  const men = game.soldiers(me()).filter(u => selected.has(u.id) && u.rout === undefined)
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
function halt() { answer('fermo'); act({ k: 'stop', ids: [...selected] }) }

/** Il nemico sotto il puntatore. */
function foeAt(e: PointerEvent) {
  const slack = e.pointerType === 'mouse' ? 4 : 16
  let best: Unit | undefined, near = Infinity
  for (const u of game.s.units) {
    if (!game.hostile(me(), u.owner) || unknown(u.x, u.y) || game.hidden(u, me())) continue
    const [sx, sy] = feet(u), dx = Math.abs(e.clientX - sx), up = sy - e.clientY
    if (dx >= 16 * cam.zoom + slack || up >= 30 * cam.zoom + slack || up <= -8 * cam.zoom - slack) continue
    const d = Math.hypot(dx, up - 12 * cam.zoom)
    if (d < near) { near = d; best = u }
  }
  return best
}

/** Muove o attacca con i selezionati. */
function command(e: PointerEvent) {
  if (!selected.size) return
  // indicare un nemico vuol dire andargli addosso
  const foe = army.mining ? undefined : foeAt(e)
  if (foe) {
    army.stance = 'attacca'
    orders.prey = { id: foe.id, at: wallClock() }
    march(Math.floor(foe.tile % MAP), Math.floor(foe.tile / MAP))
    focus = null
    return
  }
  const b = buildingAt(e)
  // sull'edificio conta il suo volume; altrimenti la casella a terra
  const [x, y] = b && b.kind !== 'campo' ? [Math.floor(b.x), Math.floor(b.y)] : tileAt(e)
  if (army.mining) {
    army.mining = false
    answer('scavo', x, y)
    act({ k: 'mine', ids: [...selected], x, y })
  } else march(x, y)
  focus = null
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
  if (draft?.mode === 'uno') {
    const half = (BUILDINGS[draft.kind].size - 1) / 2, [sx, sy] = onScreen(draft.x + half, draft.y + half)
    if (Math.hypot(x - sx, y - sy) < Math.max(60, 50 * BUILDINGS[draft.kind].size * cam.zoom)) grip = { what: 'uno', dx: draft.x - at[0], dy: draft.y - at[1] }
  } else if (draft?.mode === 'linea') {
    const ends = (['to', 'from'] as const).map(what => {
      const [px, py] = (draft as Extract<Draft, { mode: 'linea' }>)[what], [sx, sy] = onScreen(px, py)
      return { what, d: Math.hypot(x - sx, y - sy), dx: px - at[0], dy: py - at[1] }
    }).sort((a, b) => a.d - b.d)
    if (ends[0].d < 44) grip = ends[0]
  }
}
/** Il dito si muove: vero se sta posando, falso se sposta la vista. */
function touchDrag(x: number, y: number, sx: number, sy: number): boolean {
  const at = toMap(cam, innerWidth, innerHeight, x, y)
  if (!grip) {
    if (!tool || tool === 'demolisci' || !isLine(tool) || draft) return false
    const from = hook(game, me(), roundSpot(toMap(cam, innerWidth, innerHeight, sx, sy)))
    draft = { mode: 'linea', kind: tool, from, to: from, bend: false }
    grip = { what: 'to', dx: 0, dy: 0 }
    fresh = true
  }
  if (draft?.mode === 'uno') {
    const step = onGrid(draft.kind) ? 1 : 2
    draft.x = Math.round((at[0] + grip.dx) * step) / step
    draft.y = Math.round((at[1] + grip.dy) * step) / step
  } else if (draft?.mode === 'linea' && grip.what !== 'uno') draft[grip.what] = roundSpot([at[0] + grip.dx, at[1] + grip.dy])
  return true
}
/** Alla fine l'edificio scivola sul posto valido accanto, la linea si aggancia alle mura. */
function touchEnd() {
  if (!grip) return
  if (draft?.mode === 'uno') {
    const at = nearest(game, me(), draft.kind, draft.x, draft.y, 1.5)
    if (at) [draft.x, draft.y] = at
  } else if (draft?.mode === 'linea' && grip.what !== 'uno') draft[grip.what] = hook(game, me(), draft[grip.what])
  grip = null
}
function touchTap(e: PointerEvent) {
  if (!tool) return
  if (draft?.mode === 'demolisci') {
    const b = buildingAt(e)
    if (!b || b.owner !== me() || b.kind === 'rocca') return
    if (!draft.ids.delete(b.id)) draft.ids.add(b.id)
  } else if (draft?.mode === 'uno') {
    const [x, y] = anchor(draft.kind, mapAt(e)), at = nearest(game, me(), draft.kind, x, y, 1.5) ?? [x, y]
    ;[draft.x, draft.y] = at
  } else if (draft?.mode === 'linea') draft.to = hook(game, me(), roundSpot(mapAt(e)))
  else if (tool !== 'demolisci') {
    const from = hook(game, me(), roundSpot(mapAt(e)))
    draft = { mode: 'linea', kind: tool, from, to: from, bend: false }
  }
}
function confirmDraft() {
  if (!draft) return
  const d = draft, { good, error } = preview(game, me(), d)
  if (!good.length) return toast(error ?? 'Tracciate prima qualcosa')
  if (d.mode === 'demolisci') {
    for (const [x, y] of good) act({ k: 'demolish', x, y }, true)
    d.ids.clear()
    return
  }
  gesture++
  for (const [x, y] of good) act({ k: 'build', kind: d.kind, x, y, g: gesture }, true)
  if (d.mode === 'linea') { draft = null; return }
  // pronti per il prossimo, accanto a questo
  const n = BUILDINGS[d.kind].size, at = nearest(game, me(), d.kind, d.x + n, d.y, 6, { x: d.x, y: d.y })
  if (at) [d.x, d.y] = at
}
/** Vicino ai bordi, trascinando, la vista scorre. */
function edgeScroll(dt: number) {
  const p = [...pointers.values()][0]
  if (!grip || pointers.size !== 1 || !p) return
  const edge = 46, push = (v: number, max: number) => v < edge ? -(edge - v) / edge : v > max - edge ? (v - max + edge) / edge : 0
  const vx = push(p.x, innerWidth), vy = push(p.y, innerHeight - 90)
  if (!vx && !vy) return
  pan(vx * 420 * dt, vy * 420 * dt)
  touchDrag(p.x, p.y, p.sx, p.sy)
}
let placeShown = ''
function placeBar() {
  const show = !!tool && touching && !screen && !editor
  $('placing').hidden = !show
  document.body.classList.toggle('placing', show)
  if (!show) return []
  const p = draft && preview(game, me(), draft), n = p?.good.length ?? 0
  let text = '', yes = 'Costruisci'
  if (tool === 'demolisci') { text = n ? 'Toccate ancora per togliere la scelta' : 'Toccate gli edifici da demolire'; yes = n ? `Demolisci (${n})` : 'Demolisci' }
  else if (tool) {
    const d = BUILDINGS[tool], line = isLine(tool)
    const total = Object.fromEntries(Object.entries(d.cost).map(([r, c]) => [r, c * Math.max(1, n)]))
    text = line && !draft ? `${d.name}: trascinate un dito per tracciare, due dita per spostare la vista`
      : `${d.name}${line ? ` ×${n}` : ''} ${price(total)}${p?.error ? ` · <span class="bad">${p.error}</span>` : ''}`
  }
  $('placebend').hidden = draft?.mode !== 'linea' || draft.from[0] === draft.to[0] || draft.from[1] === draft.to[1]
  $('placeyes').classList.toggle('poor', !n)
  if (text + yes !== placeShown) { placeShown = text + yes; $('placetext').innerHTML = text; $('placeabout').textContent = tool && tool !== 'demolisci' ? HOUSES[tool] ?? '' : ''; $('placeyes').textContent = yes }
  return p?.ghosts ?? []
}
$('placeyes').onclick = confirmDraft
// la prima volta si annulla la linea, poi si esce
$('placeno').onclick = () => { if (draft?.mode === 'linea') draft = null; else setTool(null) }
$('placebend').onclick = () => { if (draft?.mode === 'linea') draft.bend = !draft.bend }

let lastHit = 0, lastHitAt = 0
/** Il prossimo clic sulla mappa fissa il punto di raduno. */
let rallying = false
function tap(e: PointerEvent) {
  if (photo) return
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
        const [sx, sy] = feet(u)
        if (u.kind === hit.kind && sx >= 0 && sx <= innerWidth && sy >= 0 && sy <= innerHeight) selected.add(u.id)
      }
    selected.add(hit.id)
    focus = null
    answer('scelto')
    return
  }
  const b = buildingAt(e)
  const touch = e.pointerType !== 'mouse'
  // al tocco, con soldati selezionati, un tocco è un ordine (tranne sui propri edifici che non si salgono)
  if (touch && selected.size && !(b && b.owner === me() && b.kind !== 'muro' && b.kind !== 'torre' && b.kind !== 'campo' && b.kind !== 'porta'))
    return command(e)
  const [tx, ty] = tileAt(e), site = b ? undefined : game.s.sites?.find(w => tx >= w.x - 1 && tx <= w.x + 1 && ty >= w.y - 1 && ty <= w.y + 1)
  if (site) toast(`${SITES[site.kind].name}: ${Object.entries(SITES[site.kind].gives).map(([r, n]) => `+${n} ${r}`).join(', ')} al secondo a chi lo tiene${site.owner >= 0 && !unseen(site.x, site.y) ? `. Ora: ${site.owner === me() ? 'voi' : realmName(game, site.owner)}` : ''}`)
  focus = b?.id ?? null
  if (!touch && !e.shiftKey) selected.clear()
}

/** Selezione a riquadro. */
function boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
  if (!add) selected.clear()
  for (const u of game.soldiers(me())) {
    const [sx, foot] = feet(u), sy = foot - 12 * cam.zoom
    if (sx >= Math.min(x0, x1) && sx <= Math.max(x0, x1) && sy >= Math.min(y0, y1) && sy <= Math.max(y0, y1)) selected.add(u.id)
  }
  focus = null
  if (selected.size) answer('scelto')
}

// --- puntatore: mouse e tocco ---
const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number; mouse: boolean }>()
let dragged = false
const painting = () => tool === 'ponte' || tool === 'fossato' || tool === 'muro' || tool === 'pece' || tool === 'palizzata' || tool === 'pali' || tool === 'demolisci'
const boxing = (p: { button: number; mouse: boolean }) => p.button === 0 && !tool && (p.mouse || boxMode)

/** Ciò che si può fare qui, da mostrare attorno al dito. */
function choicesAt(e: PointerEvent): [string, Choice[]] {
  const u = unitAt(e), b = u ? null : buildingAt(e), [tx, ty] = tileAt(e), mine = b?.owner === me()
  const men = game.soldiers(me()), some = selected.size > 0
  const stance = (v: Army['stance'], name: string, sign: string): Choice => ({ name, sign, run: () => { army.stance = v; march(tx, ty) } })
  if (u) {
    if (!selected.has(u.id)) { selected.clear(); selected.add(u.id) }
    focus = null
    const same = men.filter(o => o.kind === u.kind)
    return [UNITS[u.kind].name, [
      { name: `Tutti (${same.length})`, picture: u.kind, run: () => { selected.clear(); same.forEach(o => selected.add(o.id)) } },
      { name: 'Vicini', sign: '◎', run: () => men.forEach(o => { if (o.kind !== 'signore' && Math.hypot(o.x - u.x, o.y - u.y) < 6) selected.add(o.id) }) },
      { name: 'Fermi', sign: '■', run: halt },
      { name: 'Attacca…', sign: '⚔', run: () => { army.stance = 'attacca'; toast('Toccate dove avanzare attaccando') } },
      { name: 'Pattuglia…', sign: '⇄', run: () => { army.stance = 'pattuglia'; toast('Toccate dove pattugliare') } },
      { name: 'Alla rocca', picture: 'rocca', run: () => { const [x, y] = keepsOf(game.s)[me()]; march(x + 1, y + 4) } },
      { name: 'Scheda', sign: '?', run: () => { lookUp(u.kind) } },
    ]]
  }
  if (b && mine) {
    const x = Math.floor(b.x), y = Math.floor(b.y), out: Choice[] = []
    const troops = (Object.keys(UNITS) as UKind[]).filter(k => UNITS[k].from === b.kind && trains(k, game.s.players[me()].people))
    // prima chi si può reclutare adesso
    for (const k of troops.sort((p, q) => +canRecruit(q) - +canRecruit(p)).slice(0, 5)) out.push({ name: `${UNITS[k].name}${batch > 1 ? ` ×${batch}` : ''}`, picture: k, ok: canRecruit(k), run: () => enlist(k) })
    if (b.kind === 'torre' && !b.ballista) out.push({ name: 'Balista', picture: 'balista', ok: !game.armError(x, y, me()), run: () => act({ k: 'arm', x, y }) })
    if (some && ['muro', 'torre', 'porta', 'campo'].includes(b.kind)) out.push({ name: b.kind === 'campo' ? 'Qui' : 'Salite', sign: '⚑', run: () => march(x, y) })
    if (b.kind === 'campo') out.push({ name: 'Adunata', sign: '⚑', run: () => act({ k: 'order', ids: men.map(o => o.id), x: x + 2, y: y + 2 }) }, { name: 'Scegli tutti', picture: 'spadaccino', run: selectArmy })
    if (b.kind === 'porta') out.push({ name: 'Olio', sign: '♨', ok: !game.oilError(x, y, me()), run: () => act({ k: 'oil', x, y }) })
    const works = game.worksFor(b, true)
    if (works) out.push({ name: `${works.name} (${works.list.length})`, picture: works.name === 'Merli' ? 'merli' : 'beccatelli', ok: !game.improveError(x, y, me(), true), run: () => act({ k: 'improve', x, y, all: true }) })
    if (b.kind === 'fossato' && game.sky.ice) out.push({ name: 'Rompi ghiaccio', sign: '❄', ok: !game.thawError(x, y, me()), run: () => act({ k: 'thaw', x, y }) })
    if (b.kind === 'ponte') out.push({ name: b.raised ? 'Abbassa' : 'Alza', picture: 'ponte', run: () => act({ k: 'lift', x, y }) })
    if (b.kind === 'caserma' || b.kind === 'officina') out.push({ name: 'Raduno', sign: '⚑', run: () => { rallying = true; toast('Toccate dove si raduneranno le reclute') } })
    if (b.kind === 'rocca') out.push({ name: 'Adunata', sign: '⚑', ok: men.length > 0, run: () => act({ k: 'order', ids: men.map(o => o.id), x: x + 1, y: y + 4 }) }, { name: 'Tasse', sign: '%', run: () => show('rapporto') }, { name: 'Piante', picture: 'muro', run: () => show('piante') })
    out.push({ name: 'Ripara', sign: '⚒', ok: !game.repairError(x, y, me()), run: () => act({ k: 'repair', x, y }) })
    if (b.kind !== 'rocca') out.push({ name: 'Demolisci', picture: 'demolisci', run: () => act({ k: 'demolish', x, y }) })
    out.push({ name: 'Dettagli', sign: '…', run: () => { selected.clear(); focus = b.id } })
    return [BUILDINGS[b.kind].name, out]
  }
  if (some) return [b ? BUILDINGS[b.kind].name : `${selected.size} scelti`, [
    { name: b ? 'Colpite' : 'Marciate', sign: '➜', run: () => { army.stance = null; command(e) } },
    ...b ? [] : [stance('attacca', 'Attaccate', '⚔'), stance('pattuglia', 'Pattuglia', '⇄')],
    { name: 'Fermi', sign: '■', run: halt },
    { name: 'Lasciate', sign: '✕', run: () => { selected.clear(); army.stance = null } },
  ]]
  if (b) return [BUILDINGS[b.kind].name, []]
  const build = (k: BKind): Choice => ({ name: BUILDINGS[k].name, picture: k, ok: game.canAfford(BUILDINGS[k].cost, me()), run: () => setTool(k) })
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
  if (photo || e.pointerType === 'mouse' || tool || editor || screen || game.s.over || boxMode || rallying || army.mining || army.stance || pointers.size !== 1) return
  holding = window.setTimeout(() => {
    if (dragged || pointers.size !== 1 || tool || screen) return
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
  else { dragged = true; if (fresh) { draft = null; fresh = false } grip = null }
  if (tool && e.pointerType !== 'mouse' && pointers.size === 1) touchDown(e.clientX, e.clientY)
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
  if (e.pointerType !== 'mouse') hover = null
  else if (tool) hover = mapAt(e)
  else {
    const own = unitAt(e), foe = own ? undefined : foeAt(e), o = own || foe || buildingAt(e)
    // con soldati scelti il puntatore dice che cosa farà il tasto destro
    if (selected.size && !own) {
      const b = foe ? null : buildingAt(e), [x, y] = b && b.kind !== 'campo' ? [Math.floor(b.x), Math.floor(b.y)] : tileAt(e), call = foe ? 'attacco' : meaning(game, me(), x, y, army.stance)
      canvas.style.cursor = call === 'attacco' ? 'crosshair' : call === 'no' && !(b && b.owner === me()) ? 'not-allowed' : o ? 'pointer' : 'default'
    } else canvas.style.cursor = o ? 'pointer' : 'default'
    if (scene) scene.lens.over = o ? o.id : 0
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
  if (tool && !p.mouse) {
    if ((dragged && !grip) || !touchDrag(p.x, p.y, p.sx, p.sy)) pan(-dx, -dy)
    dragged = true
    return
  }
  if (painting() && p.button === 0) {
    if (!dragged) place(toMap(cam, innerWidth, innerHeight, p.sx, p.sy), true)
    place(mapAt(e), true)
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
  if (tool && !p.mouse) { if (dragged) touchEnd(); else touchTap(e); grip = null; return }
  if (dragged) {
    if (boxing(p) && !pointers.size) { boxSelect(p.sx, p.sy, e.clientX, e.clientY, e.shiftKey); setBoxMode(false) }
    return
  }
  if (p.button === 2) {
    if (tool) setTool(null)
    else command(e)
  } else if (p.button === 0) tap(e)
}
canvas.onpointercancel = e => { clearTimeout(holding); grip = null; pointers.delete(e.pointerId); $('box').hidden = true }
canvas.oncontextmenu = e => e.preventDefault()

function zoom(f: number) { cam.zoom = Math.min(2.6, Math.max(0.35, cam.zoom * f)) }
canvas.onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1) }

const keys = new Set<string>()
onkeydown = e => {
  unlock()
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
  if (screen) {
    if (['multi', 'ospita', 'partecipa', 'attesa', 'persa'].includes(screen)) return
    if (e.key === 'Escape') show(screen === 'aiuto' || screen === 'enciclopedia' || screen === 'opzioni' || (screen === 'piante' && back === 'crea') ? back : screen === 'salvataggi' ? savedFrom : PARENT[screen] ?? null)
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (!editor) act({ k: 'undo' }); return }
  keys.add(e.key)
  if (editor) return
  if (photo && (e.key === 'Escape' || e.key === 'Enter')) { if (e.key === 'Escape') closePhoto(); else void takePhoto(); return }
  if (telling) { if (e.key === 'Escape') endTale(); else if (e.key === 'Enter' && document.activeElement !== $('onward')) nextLine(); return }
  if (e.key === 'Escape') {
    if (ringOpen()) return closeRing()
    if (tool || selected.size || focus !== null) { setTool(null); selected.clear(); focus = null }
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
  if (e.key === 'c') {
    const lord = game.s.units.find(u => u.owner === me() && u.kind === 'signore')
    if (lord) { selected.clear(); selected.add(lord.id); [cam.x, cam.y] = toWorld(lord.x, lord.y) }
  }
  if (e.key === 't' && selected.size) army.stance = army.stance === 'attacca' ? null : 'attacca'
  if (e.key === 'g' && selected.size) army.stance = army.stance === 'pattuglia' ? null : 'pattuglia'
  if (e.key === 'x' && selected.size) halt()
  if (e.key === 'm' && selected.size && game.s.rules?.tactics) drillNow()
  if (e.key === 'p') $('pause').click()
  if (e.key === '+' && !net) setSpeed(2)
  if (e.key === '-' && !net) setSpeed(1)
  if (e.key === ' ') { e.preventDefault(); centre() }
}
onkeyup = e => keys.delete(e.key)
onblur = () => keys.clear()

/** Due punti per punto schermo bastano anche dove ce ne sono tre. */
function pixelRatio() {
  if (settings.quality === 'bassa') return 1
  return density(innerWidth, innerHeight, devicePixelRatio)
}
function resize() {
  const dpr = pixelRatio()
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
}
function lowerWalls() { if (scene) $('lower').classList.toggle('on', scene.lens.lowered = !scene.lens.lowered) }
$('left').onclick = () => turn(-1)
$('right').onclick = () => turn(1)
$('needle').onclick = resetEye
$('steep').onclick = () => tilt(eye.toPitch > 1.5 ? -4 : 1)
$('lower').onclick = lowerWalls
onresize = () => { resize(); measure() }
resize()
function setBoxMode(on: boolean) {
  boxMode = on
  $('boxmode').classList.toggle('on', on)
}
$('boxmode').onclick = () => setBoxMode(!boxMode)
/** Al tocco i comandi sparsi stanno in un pulsante solo. */
const fan = coarse ? createFan($('fan'), [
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
let fanAt = 0
function paintFan(now: number) {
  if (!fan) return
  const away = !!screen || !!editor || !!game.s.over
  $('fan').hidden = away
  if (away) return fan.toggle(false)
  for (const id of ['lower', 'left', 'needle', 'right', 'steep']) $(id).hidden = !eye.on
  if (now - fanAt < 200) return
  fanAt = now
  const below = !$('placing').hidden ? $('placing') : $('hud').offsetHeight ? $('hud') : null
  const undo = $('undo').hidden ? 0 : 50
  fan.lay(spaces['--stats'] ?? 64, Math.round((below?.getBoundingClientRect().top ?? innerHeight) - (innerHeight < 500 ? undo : 0)))
  fan.mark(paused ? 'II' : boxMode ? '▭' : speed !== 1 ? `${speed === .5 ? '½' : speed}×` : '')
}
$('council').onclick = e => {
  const cmd = (e.target as HTMLElement).closest<HTMLElement>('[data-cmd]')?.dataset.cmd
  if (cmd) act(JSON.parse(cmd) as Command)
}
$('army').onclick = e => {
  const b = (e.target as HTMLElement).closest('button')
  if (!b) return
  const { kind, group, form, do: todo } = b.dataset
  if (kind) {
    for (const u of game.soldiers(me())) if (u.kind !== kind) selected.delete(u.id)
  } else if (group !== undefined) recallGroup(army, +group)
  else if (form) {
    army.formation = form as Army['formation']
  } else if (b.dataset.ammo) act({ k: 'ammo', ids: [...selected], v: b.dataset.ammo as Ammo })
  else if (todo === 'mina') army.mining = !army.mining
  else if (todo === 'none') { selected.clear(); army.stance = null; army.mining = false }
  else if (todo === 'accerchia') {
    const men = game.soldiers(me()).filter(u => selected.has(u.id)), x = men.reduce((n, u) => n + u.x, 0) / men.length, y = men.reduce((n, u) => n + u.y, 0) / men.length
    const keep = game.s.buildings.filter(b => b.kind === 'rocca' && game.hostile(me(), b.owner)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
    if (keep) act({ k: 'surround', ids: [...selected], to: keep.owner })
    else toast('Nessuna rocca nemica: siete in tregua')
  }
  else if (todo === 'manovra') drillNow()
  else if (b.dataset.duel !== undefined) act({ k: 'duel', to: +b.dataset.duel })
  else if (todo === 'stop') halt()
  else if (todo === 'save') {
    const free = army.groups.findIndex(g => !g.size)
    saveGroup(army, free < 0 ? 0 : free)
  } else if (todo === 'attacca' || todo === 'pattuglia') army.stance = army.stance === todo ? null : todo
}
addEventListener('pointerdown', e => {
  touching = e.pointerType !== 'mouse'
  unlock()
  if ((e.target as HTMLElement).closest?.('button')) play('click')
}, true)

/** Cosa resta da abbattere, coi colori quando i regni sono più di due. */
function rivals() {
  const s = game.s, foes = s.players.map((_, p) => p).filter(p => game.foes(me(), p))
  if (s.players[me()].out) return 'la vostra rocca è caduta'
  if (s.quick) return QUICK[s.quick.id].name + ': ' + quickAim(game, me())
  if (s.stand !== undefined) return `${OTHERS[s.other!].name}: reggete ancora ${clockText(Math.max(0, s.stand - s.time))}, o abbattete le loro rocche`
  if (s.other !== undefined && foes.length < 2) return `${OTHERS[s.other].name}: abbatti la rocca avversaria`
  if (s.province) return `${provinceOf(s.province)?.name}: abbatti ${foes.length > 1 ? 'le rocche avversarie' : 'la rocca avversaria'}`
  if (foes.length < 2) return 'abbatti la rocca avversaria'
  return 'rocche da abbattere: ' + foes.map(p => `<b style="color:${colorOf(p)}${s.players[p].out ? ';opacity:.35;text-decoration:line-through' : ''}">${
    s.bots?.find(b => b.p === p) ? LORDS[s.bots.find(b => b.p === p)!.lord].name : `giocatore ${p + 1}`}</b>`).join(', ')
}

let shownStats = ''
function goToAlarm() {
  const at = recent()[0] ?? attacked()
  if (at) [cam.x, cam.y] = toWorld(at.x, at.y)
}
/** La guarnigione ai suoi posti, con un solo comando. */
function drillNow() { play('horn'); act({ k: 'drill', ids: [...selected] }) }
function toPosts() { play('horn'); act({ k: 'posts' }); postsAt = performance.now() }
$('alarm').onclick = e => {
  if ((e.target as HTMLElement).dataset.posts !== undefined) return toPosts()
  const id = (e.target as HTMLElement).dataset.alert, at = recent().find(a => a.id === id)
  if (at) [cam.x, cam.y] = toWorld(at.x, at.y)
}

for (const el of document.querySelectorAll<HTMLElement>('[data-ico]'))
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.ico as Icon) + ' ')
function hud() {
  const s = game.s, mine = s.players[me()], f = Math.floor
  const raiders = s.units.filter(u => u.owner < 0).length
  const waves = game.waveCount
  const tidy = s.quick && s.mode === 'solo' ? [quickAim(game, me())].filter(Boolean) : []
  const aims = game.progress(me()).map(([name, have, need]) => `${name} ${f(Math.min(have, need))}/${need}`)
  if (s.mode === 'solo' && waves && !s.quick) aims.push(s.wave >= waves ? `ultima ondata: ${raiders} nemici` : `ondate ${s.wave}/${waves}`)
  aims.unshift(...tidy)
  const phase = s.rules?.tactics && s.mode !== 'solo' ? siegePhase(game, me()) : null, goal = aimProgress(game, me())
  const foe = goal ? s.players.findIndex((o, p) => !o.out && game.foes(me(), p)) : -1, rival = foe < 0 ? null : aimProgress(game, foe)
  const next = (s.mission === undefined ? '' : `${MISSIONS[s.mission].name}: `) +
    (s.mode !== 'solo' ? rivals() : aims.join(' · ')) +
    (s.mission === undefined ? '' : ` · ${game.bonusMet() ? '★' : '☆'} ${MISSIONS[s.mission].bonus.text}`) +
    ` · ${game.season()[0]}${(s.famine ?? 0) > s.time ? ' (carestia)' : ''}${game.sky.dark > .4 ? ' · notte' : ''}${game.sky.rain > .4 ? s.desert ? ' · tempesta' : game.sky.ice ? ' · neve' : ' · pioggia' : ''}` +
    (phase ? ` · Assedio: ${PHASES[phase.step].toLowerCase()} (${phase.step + 1}/4)` : '') +
    (goal ? ` · ${AIMS[s.aim!].name} ${f(Math.min(...goal))}/${goal[1]}${rival && rival[0] > goal[0] ? `, avversario ${f(rival[0])}` : ''}` : '')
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
  if (s.won && s.over) $('endtext').textContent = `${s.winner === game.team(me()) ? 'Vittoria' : 'Sconfitta'}: ${{ oro: 'il tesoro è pieno', prestigio: 'il mondo intero ne parla', luoghi: 'i luoghi contesi hanno un padrone', rocche: '' }[s.won]}.`
  if (s.quick && s.over) $('endtext').textContent = `${QUICK[s.quick.id].name}: ${(s.mode === 'solo' ? s.over === 'vittoria' : s.winner === game.team(me())) ? 'riuscito' : 'fallito'}.`
  $('review').hidden = !hasChronicle()
  if (s.stand !== undefined && s.over) $('endtext').textContent = s.winner === game.team(me()) ? 'Vittoria: avete retto. La storia, qui, prende un’altra strada.' : 'Sconfitta: la rocca è caduta, come accadde davvero.'
  const won = s.mission !== undefined && s.over === 'vittoria' && (s.winner === undefined || s.winner === game.team(me()))
  const beaten = s.over && s.mode !== 'solo' ? s.winner === game.team(me()) : s.over === 'vittoria'
  if (beaten && !ended) {
    if (s.mission !== undefined) { keepRecord(`m${s.mission}`, s.time); if (game.bonusMet()) keepBonus(s.mission) }
    else if (s.other !== undefined) keepRecord(`o${s.other}`, s.time)
    else if (s.quick) keepRecord(`q-${s.quick.id}`, s.time)
    else if (s.week !== undefined) { if (s.week === weekNow()) keepResult({ week: s.week, name: myName(), time: s.time }) }
    else if (s.lord && !s.province && !s.fort && s.bots?.length === 1 && !s.training && s.difficulty !== 'facilissimo' && !net) keepRecord(s.lord, s.time)
  }
  // l'esito passa alla mappa una volta sola
  if (s.over && !ended && s.province && !net) storeMarch(settle(readMarch(), game, !!beaten))
  if (won && unlocked() <= s.mission!) {
    try { localStorage.setItem(CAMPAIGN, String(s.mission! + 1)) } catch { /* archivio non disponibile */ }
  }
  $('next').hidden = !won || s.mission! + 1 >= MISSIONS.length
  if (s.over) $('endstats').textContent = summary()
  const fact = !s.over ? undefined : s.mission !== undefined ? HISTORY[s.mission] : s.other !== undefined ? { ...HISTORY[s.other], truth: OTHERS[s.other].truth } : undefined
  $('truth').hidden = !fact
  if (fact) $('truth').innerHTML = `<b>${fact.place}, ${fact.year}.</b> ${fact.truth}`
  if (s.wave > waveSeen && waveSeen >= 0) play('horn')
  waveSeen = s.wave
  if (s.over && !ended) play(s.over === 'vittoria' && (s.winner === undefined || s.winner === game.team(me())) ? 'win' : 'lose')
  if (!s.over && $('lessons').childElementCount) $('lessons').replaceChildren()
  if (s.over && !ended) {
    const advice = taught(game, me(), !!beaten)
    $('lessons').replaceChildren(...advice.map(text => Object.assign(document.createElement('li'), { textContent: text })))
    const fresh = reckon({ game, me: me(), won: !!beaten })
    if (fresh.length) setTimeout(() => toast(`Impresa compiuta: ${fresh.map(d => d.name).join(', ')}`, 7000), 900)
  }
  if (won && !ended) tellStory(tale(s.mission, 'after'), () => {})
  ended = !!s.over
  const deed = s.episode, story = deed && s.mission !== undefined ? EPISODES[s.mission] : undefined
  if (story && deed!.at !== episodeSeen) {
    // caricando una partita l'episodio già passato non si ripete
    if (s.time - deed!.at < 3) showEpisode(story.title, story.text, deed!.x, deed!.y)
    episodeSeen = deed!.at
  } else if (!deed) { episodeSeen = -1; $('episode').hidden = true }
  const word = mine.note
  if (word && word.n !== noted) { if (noted >= 0) toast(word.text, 3500); noted = word.n } else if (!word) noted = 0
  const guide = screen || editor || net ? null : tutorial(game, selected.size, s.units.some(u => u.kind === 'signore' && u.owner === me() && selected.has(u.id)),
    { fan: !fan || fan.isOpen(), counsel: !$('cat-consigli').hidden })
  $('fan').classList.toggle('hint', !!guide?.step.fan)
  // si evidenzia il pulsante che serve adesso: prima la scheda, poi l'edificio
  const tab = guide?.step.tab, open = !!tab && !$('cat-' + tab).hidden
  tabButtons.forEach((b, i) => b.classList.toggle('hint', !!tab && CATEGORIES[i].id === tab && !open))
  for (const [k, b] of toolButtons) b.classList.toggle('hint', open && guide?.step.tool === k && tool !== k)
  const advice = guide || screen || editor ? null : tip(game, me())
  const words = guide?.text ?? advice
  tipping = !guide && !!advice
  $('tutorial').hidden = !words
  $('tutorial').classList.toggle('tip', tipping)
  if (words && $('tutorialtext').textContent !== words) { $('tutorialtext').textContent = words; $('skip').textContent = tipping ? 'Capito' : 'Salta la guida' }
  if (s.say && s.say.n !== heard) {
    heard = s.say.n
    $('lord').textContent = s.say.text
    if (s.say.lord) speak(s.say.text.replace(/^[^«]*«|»$/g, ''), s.say.lord)
    if (s.say.horn) play('horn')
    $('lord').hidden = false
    clearTimeout(lordTimer)
    lordTimer = window.setTimeout(() => $('lord').hidden = true, 6000)
  } else if (!s.say) { heard = 0; $('lord').hidden = true }
}

let noted = -1
let episodeSeen = -1, episodeTimer = 0
/** Il cartiglio dell'episodio storico; toccandolo la vista va dove accade. */
function showEpisode(title: string, text: string, x: number, y: number) {
  const box = $('episode'), fact = HISTORY[game.s.mission!]
  box.querySelector('small')!.textContent = `${fact.place} · ${fact.year}`
  box.querySelector('b')!.textContent = title
  box.querySelector('span')!.textContent = text
  box.onclick = () => { ;[cam.x, cam.y] = [(x - y) * 32, (x + y) * 16]; box.hidden = true }
  box.hidden = false
  play('horn')
  clearTimeout(episodeTimer)
  episodeTimer = window.setTimeout(() => box.hidden = true, 11000)
}
/** Il riquadro della guida mostra un suggerimento. */
let tipping = false
let heard = 0, lordTimer = 0, waveSeen = -1, ended = true
function summary() {
  const s = game.s, mine = s.stats[me()]
  const foes = [...s.players.keys(), -1].filter(p => game.hostile(me(), p)).reduce((n, p) => n + (s.stats[p]?.lost ?? 0), 0)
  const extra = [mine.seized && `macchine catturate ${mine.seized}`, mine.jailed && `prigionieri ${mine.jailed}`,
    s.mission !== undefined && s.over === 'vittoria' && `obiettivo secondario ${game.bonusMet() ? 'raggiunto ★' : 'mancato'}`].filter(Boolean).map(t => ' · ' + t).join('')
  return `Durata ${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')} · reclutati ${mine.recruited} · caduti ${mine.lost} · nemici abbattuti ${foes} · edifici persi ${mine.razed}${extra}`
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
  const running = net ? net.started && (net.go || present()) && !paused : !paused && !document.hidden && !telling && !screen && !editor && !waiting3d()
  const local = !net && !!sim
  if (local) { syncSim(); toSim({ t: 'run', running, speed }) }
  else toSim({ t: 'run', running: false, speed })
  if (running) {
    if (!local) for (acc += dt * (net ? 1 : speed); acc >= 0.05; acc -= 0.05) game.tick(0.05)
    if ((saveIn -= dt) <= 0) { save(); saveIn = 5 }
  }
  // con più ospiti si spedisce meno spesso
  if (net && (sendIn -= dt) <= 0) { sendState(); sendIn = net.peers.size > 1 ? 1 / 10 : 1 / 15 }
}
setInterval(simulate, 33)

let barShown = ''
/** Quante immagini mancano: nel menu tutte, in partita solo quelle che servono adesso. */
function loadBar() {
  const { done, total } = loaded(), left = eye.on ? 0 : waiting(), menu = !!screen
  const text = menu ? done && done < total ? `Immagini ${done}/${total}` : '' : left ? `Immagini in arrivo: ${left}` : ''
  if (text === barShown) return
  barShown = text
  $('loading').hidden = !text
  $('loading').innerHTML = `<span>${text}</span><i style="width:${menu ? done / total * 100 : 100 / (1 + left)}%"></i>`
}
/** Quanti pixel disegna la vista 3D: se la scheda grafica fatica si cala, se avanza si risale. */
const release = (list: HTMLImageElement[]) => { for (const img of list) (ctx as { release?: (i: HTMLImageElement) => void }).release?.(img) }
const quality = governor(coarse ? .65 : .5), pulse = gate(), beats = meter()
let warned = false
/** ?fisso nell'indirizzo: dettaglio pieno sempre, per misurare. */
const FIXED = location.search === '?fisso'
function adapt(now: number, dt: number) {
  if (FIXED) return
  if (pacing < rate(settings.fps)) return quality.rest()
  const { lens } = scene!
  lens.detail = quality.step(now, dt * 1000, scene!.gpu(), rate(settings.fps))
  lens.spare = lens.detail < .7
  if (!warned && quality.stuck()) { warned = true; toast('Se la vista 3D va a scatti, in Opzioni → Vista c’è quella fissa') }
}
function count(now: number) {
  const fps = beats(now)
  $('meter').hidden = !settings.meter || home()
  if (fps === null || !settings.meter) return
  const gpu = eye.on ? scene!.gpu() : 0
  $('meter').textContent = `${fps} fps${gpu ? ` · scheda ${gpu.toFixed(1)} ms` : ''}${eye.on ? ` · punti ${Math.round(scene!.lens.detail * 100)}% · ${scene!.pictures}` : ''}`
}

/** Entrando in partita un telo copre il campo finché i modelli non sono pronti: niente comparse a metà gioco. */
let veiled = 0, most = 1, nextLook = 0
const veil = () => { veiled = settings.view === '3d' ? performance.now() : 0; most = 1; nextLook = 0 }
const waiting3d = () => veiled > 0 && !home() && !editor
function unveil(now: number) {
  if (scene && now > nextLook && hasGame) { nextLook = now + 700; setMap(game.s.size); scene.prepare(game, me(), !waiting3d()) }
  if (waiting3d()) {
    const left = opening ? 1 : scene?.waiting() ?? 0
    most = Math.max(most, left)
    if ((!opening && (!scene || !left)) || now - veiled > (opening ? 20000 : 9000)) veiled = 0
    else $('veil').style.setProperty('--part', `${opening ? 8 : 100 - 80 * left / most}%`)
  }
  $('veil').hidden = !waiting3d()
}
let last = performance.now(), clock = 0, seen = { x: 0, y: 0 }
/** L'ultimo gesto, o l'ultima volta che la vista si è mossa; e quanti fotogrammi al secondo si stanno disegnando. */
let acted = performance.now(), pacing = 60, glance = ''
for (const k of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'touchmove', 'resize']) addEventListener(k, () => { acted = performance.now() }, { passive: true, capture: true })
function frame(now: number) {
  const view = `${cam.x | 0} ${cam.y | 0} ${cam.zoom.toFixed(3)} ${eye.yaw.toFixed(3)} ${eye.pitch.toFixed(3)}`
  if (view !== glance || keys.size) { glance = view; acted = performance.now() }
  // in pausa e sotto i menù il campo è fermo: ridisegnarlo di continuo scalda e basta
  const halted = (paused || telling || !!screen || !!game.s.over) && !home() && !editor && !net && !waiting3d()
  pacing = home() ? Math.min(30, rate(settings.fps) || 60) : tempo(settings.fps, halted, now - acted)
  if (!FIXED && !pulse(now, pacing)) return void requestAnimationFrame(frame)
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  const on = (...k: string[]) => k.some(k => keys.has(k)) ? 500 * dt : 0
  pan(on('ArrowRight', 'd') - on('ArrowLeft', 'a'), on('ArrowDown', 's') - on('ArrowUp', 'w'))
  tutorialMoved(Math.hypot(cam.x - seen.x, cam.y - seen.y))
  seen = { x: cam.x, y: cam.y }
  cam.x = Math.max(-MAP * 32, Math.min(MAP * 32, cam.x))
  cam.y = Math.max(0, Math.min(MAP * 32, cam.y))

  if (!paused && (net || !screen)) clock += dt * (net ? 1 : speed)
  edgeScroll(dt)
  if (settings.view === '3d' && !asked3d) void open3d()
  eye.on = !!scene && !scene.lost() && settings.view === '3d' && !home() && !editor
  unveil(now); count(now)
  if (eye.on) { adapt(now, dt); look3d(cam, innerWidth, innerHeight, dt) }
  $('tre').hidden = $('note').hidden = !eye.on
  $('compass').hidden = coarse || !eye.on || !!screen
  $('needle').style.transform = `rotate(${eye.yaw - Math.PI / 4}rad)`
  let ghosts = placeBar()
  if (tool && tool !== 'demolisci' && hover && !touching) {
    const [x, y] = anchor(tool, hover)
    ghosts = [{ kind: tool, x, y, ok: !game.buildError(tool, x, y, me()) }]
  }
  // per chi gioca in 3D un quadro già dipinto: niente disegni della vista fissa da scaricare
  const still = home() && settings.view === '3d'
  if ($('quadro').hidden === still) {
    $('quadro').hidden = !still
    if (still) $('quadro').style.backgroundImage ||= `url(${marked(innerHeight > innerWidth ? 'quadro-tel.webp' : 'quadro.webp')})`
  }
  if (still) $('fog').hidden = true
  else if (home()) {
    backdrop ??= new Backdrop(hasGame ? game : load())
    const calm = settings.quality === 'bassa' || matchMedia('(prefers-reduced-motion: reduce)').matches
    $('fog').hidden = true
    setMap(backdrop.side)
    backdrop.paint(ctx, innerWidth, innerHeight, canvas.width / innerWidth, calm ? 0 : coarse ? 12 : 24)
    setMap(game.s.size)
  } else {
  updateFog(game, me())
  if (eye.on) {
    // la telecamera si ferma ai bordi della mappa da qualunque lato la si guardi
    const x = Math.max(0, Math.min(MAP, cam.x / 64 + cam.y / 32)), y = Math.max(0, Math.min(MAP, cam.y / 32 - cam.x / 64))
    cam.x = (x - y) * 32; cam.y = (x + y) * 16
    scene!.draw(game, cam, innerWidth, innerHeight, pixelRatio(), selected, ghosts, clock, focused(), me())
    $('fog').hidden = true
  } else if (!waiting3d()) {   // mentre arriva la vista 3D quella fissa non si disegna: scaricherebbe i suoi fogli
  release(sharpen())
  draw(ctx, game, cam, innerWidth, innerHeight, canvas.width / innerWidth, selected, ghosts, clock, focused(), me())
  drawFog($('fog') as HTMLCanvasElement, cam, innerWidth, innerHeight)
  }
  }
  if (showMap && !home()) drawMinimap(miniCtx, game, cam, innerWidth, innerHeight, attacked(), me())
  // i pannelli cambiano piano: riscriverli a ogni fotogramma non serve
  if (now - panelled > 75) { panelled = now; panels(now) }
  paintFan(now)
  if (!screen && !editor) paintCounsel(now)
  requestAnimationFrame(frame)
}
let panelled = 0
function panels(now: number) {
  council($('council'), game, me(), !!screen || !!editor || !!game.s.over)
  hud()
  watch(game, me(), toast)
  paintAlerts($('alarm'), !!screen || !!editor, menaced && performance.now() - postsAt > 15000)
  paintQueue(!!screen || !!editor || !!tool)
  $('speed').hidden = !!net
  loadBar()
  const thumbs = touching || coarse
  armyPanel($('army'), army, game, me(), thumbs)
  document.body.classList.toggle('commanding', thumbs && $('army').classList.contains('bar') && !$('army').hidden && !screen && !editor)
  if (!editor) chronicle(game, me())
  const undo = screen || editor || !game.s.players[me()].recent ? [] : game.undoable(me())
  $('undo').hidden = !undo.length
  if (undo.length) {
    const text = `Annulla${undo.length > 1 ? ` ×${undo.length}` : ''} · ${Math.ceil(undo[undo.length - 1].until - game.s.time)} s`
    if ($('undo').textContent !== text) $('undo').textContent = text
  }
  $('army').classList.toggle('away', !!screen || !!editor)
  for (const [k, b] of recruits) b.hidden = !trains(k, game.s.players[me()].people)
  for (const { b, ok } of priced) b.classList.toggle('poor', !ok())
  updatePopup($('popup'), popupHost, !!screen || !!game.s.over)
}
// ogni tanto si liberano i fogli delle truppe che non ci sono più
setInterval(() => release(forgetSheets()), 15000)
// mercato, fucina, vento: ciò che sta nell'inquadratura si sente
setInterval(() => setAmbience(home() || screen || editor || document.hidden || !hasGame ? null : ambienceAt(game, cam.x / 64 + cam.y / 32, cam.y / 32 - cam.x / 64, innerWidth / (45 * cam.zoom), game.sky.dark)), 220)
// i disegni della vista fissa servono solo a chi la usa: gli altri risparmiano 25 MB
setTimeout(() => { if (settings.view === '2d') void fetchSheets() }, 1200)
setTimeout(() => void codex().catch(() => {}), 4000)
watchBattery()
centre()
renderMenu()
addEventListener('pagehide', save)
received()
// a scheda nascosta o telefono bloccato la partita in solitaria si ferma, e riprende da lì
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !screen) picture()
  if (document.hidden && hasGame) save()
  if (!net) simulate()
})
requestAnimationFrame(frame)

// installabile e giocabile senza rete (solo nella versione pubblicata)
if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./sw.js').catch(() => {})
