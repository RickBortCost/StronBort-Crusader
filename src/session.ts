/** La partita che gira: a parte in un worker, in rete, e i salvataggi automatici. */
import type { Link } from './net'
import { Mode, keepsOf, Game, Command, State } from './game'
import { LordId, LORDS, setMap, sideFor } from './data'
import { toWorld } from './render'
import type { FromSim, ToSim } from './sim.worker'
import { unpack } from './delta'
import { play } from './audio'
import { restore } from './saves'
import { clean } from './clean'
import { encode, wildTerrain } from './maps'
import { layoutFor } from './state'
import { toast, $ } from './ui'
import { app, me, cam, load, forget, rules, NET_SAVE, SAVE } from './app'
import { show } from './launch'
import { renderMenu } from './menu'
import { editor } from './editor'

// ciò che non serve ad avviare il gioco arriva dopo
export const network = () => import('./net'), codex = () => import('./codex')
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const roomCode = () => Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join('')
// --- multigiocatore ---
export interface Session {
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
app.net = null
/** Impostazioni della stanza e codici di collegamento. */
export const lobby = { mode: 'coop' as Mode, lords: ['ferro'] as LordId[], humans: 2, via: 'lan' as 'lan' | 'rtc', stun: false,
  room: '', offer: '', answer: '', status: '' }
export let acceptAnswer: ((code: string) => Promise<void>) | null = null
/** WebRTC: prepara il codice per il prossimo ospite. */
export let invite: (() => Promise<void>) | null = null
export const ALL_LORDS = Object.keys(LORDS) as LordId[]
export const guests = () => (app.net?.started ? app.game.s.humans ?? 2 : lobby.humans) - 1
export const present = () => !!app.net && (app.net.role === 'client' || app.net.peers.size >= guests())
/** Cambia a ogni collegamento: le risposte di tentativi superati si ignorano. */
let attempt = 0
export function centre() {
  app.focus = null
  const [x, y] = keepsOf(app.game.s)[me()]
  ;[cam.x, cam.y] = toWorld(x + 1, y + 1)
}

export function sendState() {
  if (app.net?.role === 'host' && app.net.started && app.net.peers.size)
    // la mappa non cambia: viaggia solo a inizio partita
    app.net.link.send({ t: 'state', id: app.net.id, s: { ...app.game.s, map: undefined }, shots: app.game.shots, paused: app.paused })
}
/** Tutto lo stato, con il regno assegnato: a chi entra o quando si ricomincia. */
export function welcome(seat: number) {
  if (app.net?.role === 'host' && app.net.started) app.net.link.send({ t: 'start', id: app.net.id, p: app.net.seats.get(seat), s: app.game.s, shots: app.game.shots, paused: app.paused }, seat)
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
      if (m.gen !== generation || app.net || app.game !== mirrored) return
      // il primo invio di una serie porta tutto; se ne manca uno si richiede da capo
      if (m.s.n && m.s.n !== received + 1) { received = -1; return void sim?.postMessage({ t: 'whole' } satisfies ToSim) }
      received = m.s.n
      app.game.apply(unpack(app.game.s, m.s))
      app.game.shots = m.shots
    }
    return w
  } catch { return null }
}
export let sim: Worker | null = createSim()
let mirrored: Game | null = null, generation = 0, received = -1
export const toSim = (m: ToSim) => sim?.postMessage(m)
export function syncSim() {
  if (!sim || mirrored === app.game) return
  mirrored = app.game
  toSim({ t: 'init', gen: ++generation, s: app.game.s })
}

/** Ogni azione del giocatore passa da qui: locale, al worker, oppure spedita all'host. */
export function act(c: Command, quiet = false) {
  if (!quiet && c.k === 'trade') play('coin')
  if (!quiet && c.k === 'recruit') play('recruit')
  if (app.net?.role === 'client') return app.net.link.send({ t: 'cmd', cmd: c })
  if (!app.net && sim) { syncSim(); return toSim({ t: 'cmd', p: me(), cmd: c, quiet }) }
  const err = app.game.command(me(), c)
  if (err && !quiet) toast(err)
}

export function setPaused(v: boolean) {
  app.paused = v
  $('pause').classList.toggle('on', v)
  $('halt').hidden = !v
}

export function leave() {
  if (app.net) save()
  attempt++
  app.resume = null
  app.net?.link.close()
  app.net = null
  acceptAnswer = invite = null
  const s = load()
  app.game = s ?? new Game()
  app.hasGame = !!s && !s.s.over
  setPaused(false)
  forget()
  centre()
}

let asked = 0
function onMessage(msg: any, seat: number) {
  if (!app.net || !msg) return
  if (app.net.role === 'host') {
    const p = app.net.seats.get(seat)
    if (p === undefined) return
    if (msg.t === 'cmd') {
      const err = app.game.command(p, msg.cmd)
      if (err && (msg.cmd?.k === 'recruit' || msg.cmd?.k === 'order')) app.net.link.send({ t: 'msg', text: err }, seat)
    } else if (msg.t === 'pause') setPaused(!!msg.v)
    else if (msg.t === 'hello') welcome(seat)
    return
  }
  // l'host può essere chiunque: i suoi testi finiscono nei riquadri
  try { clean(msg) } catch { return }
  if (msg.t === 'msg') toast(String(msg.text))
  if (msg.t === 'start') {
    const again = app.net.started && app.net.id === msg.id
    app.game = new Game(msg.s as State)
    Object.assign(app.net, { id: msg.id, p: Number(msg.p) || 0, started: true })
    if (!again) { forget(); centre() }
    show(null)
  } else if (msg.t === 'state') {
    if (msg.id !== app.net.id) {
      // manca l'inizio: lo si richiede, senza insistere
      if (performance.now() - asked > 1000) { asked = performance.now(); app.net.link.send({ t: 'hello' }) }
      return
    }
    app.game.apply({ ...msg.s, map: app.game.s.map })
    if (app.screen === 'persa') show(null)
  } else return
  app.game.shots = msg.shots
  setPaused(!!msg.paused)
}

/** L'host dà inizio alla partita con chi è collegato. */
export function begin() {
  if (app.net?.role !== 'host' || !app.net.peers.size) return
  const humans = app.resume?.s.humans ?? app.net.peers.size + 1
  const realms = humans + (lobby.mode === 'coop' ? lobby.lords.length : 0), wild = () => { setMap(sideFor(true, realms)); return encode(wildTerrain('pianura', layoutFor(lobby.mode, realms), app.desert, 1 + Math.floor(Math.random() * 9999))) }
  app.game = app.resume ?? new Game(undefined, 'normale', lobby.mode, { map: wild(), humans, lords: lobby.mode === 'coop' ? lobby.lords : undefined, desert: app.desert, rules: rules(), aim: app.aim, size: sideFor(true, realms) })
  app.resume = null
  app.net.seats.clear()
  ;[...app.net.peers].sort().slice(0, humans - 1).forEach((seat, i) => app.net!.seats.set(seat, i + 1))
  app.net.started = true
  app.net.go = true
  app.net.id = Math.random()
  forget()
  centre()
  setPaused(false)
  for (const seat of app.net.seats.keys()) welcome(seat)
  show(null)
}

function onPeer(on: boolean, seat: number) {
  if (!app.net) return
  if (app.net.role === 'client') {
    if (on) { tries = 0; lobby.status = 'Collegato. L’host sta per iniziare…'; renderMenu() }
    else if (app.net.started) show('persa')
    return
  }
  if (on) {
    app.net.peers.add(seat)
    tries = 0
    if (!app.net.started) {
      if (app.net.peers.size >= guests()) return begin()
      lobby.status = ''
      if (invite) return void invite()
      return renderMenu()
    }
    // chi rientra ritrova il suo regno; un posto nuovo prende quello rimasto libero
    if (!app.net.seats.has(seat)) {
      const free = Array.from({ length: guests() }, (_, i) => i + 1).find(p => ![...app.net!.seats].some(([k, v]) => v === p && app.net!.peers.has(k)))
      if (free === undefined) return
      for (const [k, v] of app.net.seats) if (v === free) app.net.seats.delete(k)
      app.net.seats.set(seat, free)
    }
    welcome(seat)
    if (present()) { setPaused(false); if (app.screen === 'persa' || app.screen === 'attesa') show(null) }
    else renderMenu()
  } else {
    app.net.peers.delete(seat)
    if (!app.net.started) return renderMenu()
    app.net.go = false
    const name = (app.net.seats.get(seat) ?? seat) + 1
    lobby.status = `Il giocatore ${name} si è scollegato. La partita è ferma.`
    app.net.link.send({ t: 'msg', text: lobby.status })
    show('persa')
  }
}

function attach(role: 'host' | 'client', link: Link) {
  app.net = { role, link, peers: new Set(), started: app.net?.started ?? false, seats: app.net?.seats ?? new Map(), go: false, p: app.net?.p ?? 0, id: app.net?.id ?? 0 }
  link.onMessage = onMessage
  link.onPeer = onPeer
  link.onClose = reason => {
    if (app.net?.link !== link) return
    lobby.status = reason
    if (app.screen === 'attesa' || app.screen === 'partecipa') renderMenu()
    else {
      show('persa')
      retry(role)
    }
  }
}
/** Il posto da richiedere al server: quanti ospiti, o il proprio di prima. */
const seatFor = (role: 'host' | 'client') => role === 'host' ? guests() : Math.max(1, app.net?.p ?? 1)

/** In LAN si ritenta da soli, con lo stesso codice di stanza. */
let tries = 0
function retry(role: 'host' | 'client') {
  if (lobby.via !== 'lan' || !app.net?.started || tries >= 30) return
  tries++
  const mine = attempt
  setTimeout(async () => {
    if (mine !== attempt || app.screen !== 'persa') return
    try {
      const link = await (await network()).lanLink(role, lobby.room, seatFor(role))
      if (mine !== attempt) return link.close()
      app.net?.link.close()
      attach(role, link)
    } catch {
      retry(role)
    }
    renderMenu()
  }, 3000)
}

/** Apre (o riapre) la stanza come host o ci entra come ospite. */
export async function connect(role: 'host' | 'client') {
  const mine = ++attempt
  const before = app.net?.started ? app.net : null, seat = seatFor(role)
  app.net?.link.close()
  app.net = null
  invite = null
  lobby.status = 'Collegamento in corso…'
  if (role === 'host') { lobby.offer = lobby.answer = ''; show('attesa') } else renderMenu()
  const join = (link: Link) => {
    app.net = before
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
    app.net = before
    lobby.status = e instanceof Error ? e.message : 'Collegamento non riuscito'
  }
  renderMenu()
}

export function netSave(): Game | null {
  try {
    const g = restore(JSON.parse(localStorage.getItem(NET_SAVE) ?? 'null'))
    return g && !g.s.over && (g.s.mode === 'coop' || g.s.mode === 'sfida') ? g : null
  } catch { return null }
}
app.resume = null

export function save() {
  if (app.net?.role === 'host' && app.net.started)
    try { localStorage.setItem(NET_SAVE, JSON.stringify(app.game.s)) } catch { /* archivio non disponibile */ }
  if (!app.hasGame || app.net || editor) return
  try { localStorage.setItem(SAVE, JSON.stringify(app.game.s)) } catch { /* archivio non disponibile */ }
}
