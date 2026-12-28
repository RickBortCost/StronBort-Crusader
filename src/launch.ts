/** Si apre una schermata o si comincia una partita. */
import { stopReplay } from './chronicle'
import { closeRing } from './ring'
import { Game, Mode } from './game'
import { stopTutorial, startTutorial, THIRD_ARMY, FOURTH_ARMY, furnish } from './tutorial'
import { keepPortrait } from './saves'
import { eye } from './tre/eye'
import { portrait } from './backdrop'
import { Difficulty, LordId, Aim, People, DIFFICULTY, AIMS, PEOPLES, MISSIONS, LORDS, UKind } from './data'
import { encode, missionTerrain, presetTerrain } from './maps'
import { layoutFor, MAX_REALMS } from './state'
import { bonusCount, carriedFame, easeOf } from './records'
import { FAME, epithet } from './fame'
import { settings } from './settings'
import { tale, Line, tellerName } from './story'
import { OTHERS } from './otherside'
import { figure } from './mark'
import { speak, silence } from './audio'
import { readMarch, provinceOf, TOWN } from './province'
import { QuickId, quickSetup, QUICK } from './quick'
import { toWorld } from './render'
import { weekly, weekNow } from './weekly'
import { decodePlan } from './plan'
import { toast, $ } from './ui'
import { app, forget, me, LAST, rules, cam } from './app'
import type { Screen } from './app'
import { ctx, pixelRatio, canvas } from './view'
import { codex, leave, setPaused, centre, save, ALL_LORDS } from './session'
import { setTool, openTab } from './panel'
import { mapList, ground } from './screens'
import { renderMenu } from './menu'
import { editor } from './editor'
import { veil, clock } from './main'

export const lookUp = (k: string) => void codex().then(m => { m.lookUp(k); show('enciclopedia') }, late)
const late = () => toast('Senza rete questa parte non si apre')
/** Un posto nel menu da riempire quando il pezzo arriva, se il menu è ancora quello. */
export function fill(paint: (m: Awaited<ReturnType<typeof codex>>, box: HTMLElement) => void) {
  const box = document.createElement('div'); box.style.display = 'contents'
  $('card').append(box)
  void codex().then(m => { if (box.isConnected) paint(m, box) }, late)
}
export const home = () => !!app.screen && !editor && !app.net?.started && (app.atHome || !app.hasGame)

// --- menu ---
export function show(next: Screen) {
  if (next === 'aiuto' || next === 'enciclopedia' || (next === 'opzioni' && app.screen !== 'dispositivi') || next === 'piante') app.back = app.screen
  stopReplay()
  closeRing()
  if (next === 'pausa' || (next === 'titolo' && !app.atHome)) picture()
  if (next === 'titolo') app.atHome = true
  if (!next) { if (app.atHome) veil(); app.atHome = false; app.backdrop = null }
  app.screen = next
  if (next) setTool(null)
  renderMenu()
}

function launch(next: Game) {
  if (app.net) leave()
  stopTutorial()
  app.game = next
  app.hasGame = true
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
export function picture() {
  if (!app.hasGame || app.net || editor || app.atHome || app.game.s.over) return
  // il foglio 3D si può copiare solo subito dopo averlo dipinto
  keepPortrait(eye.on && app.scene ? portrait(ctx, $('tre') as HTMLCanvasElement, app.game, me(), innerWidth, innerHeight, clock,
    cam => app.scene!.draw(app.game, cam, innerWidth, innerHeight, pixelRatio(), new Set(), [], clock, null, me())) : portrait(ctx, canvas, app.game, me(), innerWidth, innerHeight, clock))
}
interface Setup { small?: boolean; mode: 'conquista' | 'solo'; difficulty: Difficulty; lords: LordId[]; desert: boolean; map: string; aim: Aim; people?: People }
export function lastSetup(): Setup {
  const base: Setup = { mode: 'conquista', difficulty: 'facile', lords: ['fango'], desert: false, map: 'pianura', aim: 'rocche' }
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? 'null') as Partial<Setup> | null
    if (!v || (v.mode !== 'conquista' && v.mode !== 'solo') || !Object.hasOwn(DIFFICULTY, v.difficulty!) || !Object.hasOwn(AIMS, v.aim!)) return base
    const lords = (Array.isArray(v.lords) ? v.lords : []).filter(l => ALL_LORDS.includes(l)).slice(0, MAX_REALMS - 1)
    if (v.mode === 'conquista' && !lords.length) return base
    return { mode: v.mode, difficulty: v.difficulty!, lords, desert: !!v.desert, map: mapList().some(m => m.id === v.map) ? v.map! : 'pianura', aim: v.aim!, small: !!v.small, people: Object.hasOwn(PEOPLES, v.people ?? '') ? v.people : undefined }
  } catch { return base }
}
/** Un tocco e si gioca, con le ultime scelte. */
export function playNow() {
  const l = lastSetup()
  app.newMode = l.mode; app.desert = l.desert; app.mapChoice = l.map; app.aim = l.aim; app.wide = !l.small; app.people = l.people
  if (l.mode === 'conquista') { app.foes = [...l.lords]; app.easy = l.difficulty === 'facilissimo' }
  start(l.difficulty, l.lords)
}
export function start(difficulty: Difficulty, lords: LordId[] = []) {
  try { localStorage.setItem(LAST, JSON.stringify({ mode: app.newMode === 'solo' ? 'solo' : 'conquista', difficulty, lords, desert: app.desert, map: app.mapChoice, aim: app.aim, small: !app.wide || undefined, people: app.people } satisfies Setup)) } catch { /* archivio non disponibile */ }
  launch(new Game(undefined, difficulty, app.newMode, { lords, desert: app.desert, people: app.people, ...ground(1 + lords.length), rules: rules(difficulty), aim: app.newMode === 'solo' ? undefined : app.aim }))
}

const help = (key: string) => settings.help ? easeOf(key) : 0
const mercy = () => app.game.s.ease ? ' Dopo le ultime sconfitte i nemici sono meno e più lenti, e le scorte più ricche.' : ''
export function startMission(n: number) {
  const m = MISSIONS[n], mode: Mode = m.goal.conquest ? 'conquista' : 'solo'
  const field = missionTerrain(m, n, layoutFor(mode, 1 + (m.lords?.length ?? 0))), map = field ? encode(field) : undefined, fame = carriedFame()
  launch(new Game(undefined, m.difficulty ?? 'normale', mode, { lords: m.lords, desert: m.desert, mission: n, map, treasure: bonusCount(), fame: n ? fame : 0, rules: { war: n > 1, world: n > 2, fog: settings.fog && n > 1, tactics: n > 3, supply: settings.supply && n > 8 },
    sky: m.sky, walled: m.walled, ports: m.ports, force: m.force, wait: m.wait, ease: help(`m${n}`), open: m.open, army: m.army && men(m.army) }))
  if (n === 0) startTutorial(app.game)
  tellStory(tale(n, 'before'), () => toast(m.brief + (n && epithet(fame) ? ` La fama vi precede: vi chiamano ${epithet(fame)}.` : '') + mercy()))
}

/** La stessa battaglia, dalla parte opposta. */
export function startOther(n: number) {
  const m = MISSIONS[n], o = OTHERS[n], map = encode(missionTerrain(m, n || 1, layoutFor('conquista', 1 + o.lords.length))!)
  launch(new Game(undefined, 'normale', 'conquista', { lords: o.lords, desert: m.desert, other: n, stand: o.stand, map, treasure: bonusCount(), rules: { war: true, world: true, fog: settings.fog, tactics: true, supply: settings.supply },
    walled: o.walled, stronghold: o.stronghold, people: o.people, force: o.force, wait: o.wait, ease: help(`o${n}`), army: men(o.army) }))
  toast(o.brief + mercy(), 7000)
}
/** Le battute della campagna, una alla volta; intanto la partita aspetta. */
export let telling: Line[] | null = null, told = () => {}
export function tellStory(list: Line[], then: () => void) {
  if (telling) { told = () => {}; endTale() }
  if (!list.length) return then()
  telling = [...list]; told = then
  $('tale').hidden = false
  nextLine()
}
export function nextLine() {
  const now = telling?.shift()
  if (!now) return endTale()
  const [who, text] = now, box = $('tale')
  const img = box.querySelector('img')!
  img.src = figure('signore-' + who)
  box.querySelector('b')!.textContent = tellerName(who)
  box.querySelector('p')!.textContent = text
  $('onward').textContent = telling!.length ? 'Avanti' : app.game.s.over ? 'Chiudi' : 'Comincia'
  $('hasten').hidden = !telling!.length
  void speak(text, who)
}
export function endTale() {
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
export function fight(id: string) {
  const m = readMarch(), p = provinceOf(id)!, defence = m.own.includes(id)
  const mode: Mode = defence ? 'solo' : 'conquista'
  const map = p.map && encode(presetTerrain(p.map, layoutFor(mode, 1 + (defence ? 0 : p.lords.length)), !!p.desert))
  launch(new Game(undefined, 'normale', mode, { lords: p.lords, desert: p.desert, map, rules: rules(), army: m.army, gold: m.gold, skills: m.skills, province: id, waves: defence ? m.unrest === id ? TOWN.waves : 4 : undefined, fame: Math.round(m.fame * FAME.carry) }))
  toast(defence ? `${p.name}: reggete ${m.unrest === id ? 'tre' : 'quattro'} ondate` : `${p.name}: abbattete ${p.lords.map(l => LORDS[l].name).join(' e ')}`)
}
export function startQuick(id: QuickId) {
  const { mode, opts } = quickSetup(id)
  launch(new Game(undefined, id === 'bastione' ? 'difficile' : 'normale', mode, opts))
  // lo sguardo parte da ciò che conta
  const cart = app.game.s.units.find(u => u.kind === 'carovana')
  if (cart) [cam.x, cam.y] = toWorld(cart.x + 4, cart.y)
  toast(QUICK[id].brief, 5000)
}
export function startWeekly() {
  const w = weekly(weekNow())
  launch(new Game(undefined, 'normale', 'conquista', w.opts))
}
/** Espugnare un castello condiviso. */
export function challenge(code: string) {
  if (!decodePlan(code, { x: 93, y: 62 })) return toast('Pianta non valida')
  app.newMode = 'conquista'
  launch(new Game(undefined, 'normale', 'conquista', { lord: 'ferro', fort: code, rules: rules() }))
}

/** La prima partita: una guida di cinque minuti che finisce con un piccolo assalto. */
const BEGUN = 'regni-di-brace-iniziato'
export const begun = () => { try { return !!localStorage.getItem(BEGUN) } catch { return true } }
export function startFirst() {
  const g = new Game(undefined, 'facilissimo', 'solo', { training: true, waves: 1 })
  g.s.timer = 250
  launch(g)
  startTutorial(app.game)
}
/** Addestramento: contro un Barone Fango che non attacca. */
export function startTraining() {
  launch(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true }))
  startTutorial(app.game)
}
const men = (army: Partial<Record<UKind, number>>) => Object.entries(army).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind: kind as UKind, kills: 0 })))
/** Terza lezione: dottrine, terreno, viveri, spie e mine contro mura già in piedi. */
export function startThird() {
  launch(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, walled: true, rules: { war: true, world: true, tactics: true, supply: true }, army: men(THIRD_ARMY) }))
  startTutorial(app.game)
}
/** Quarta lezione: ordini agli edifici, feste, fama, manovre e duelli. */
export function startFourth() {
  const g = new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, rules: { war: true, world: true, tactics: true }, army: men(FOURTH_ARMY) })
  furnish(g)
  launch(g)
  startTutorial(app.game)
}
/** Seconda lezione: assedio, luoghi contesi e trattative, con un esercito già pronto. */
export function startLesson() {
  launch(new Game(undefined, 'facilissimo', 'conquista', { lord: 'fango', training: true, rules: { war: true, world: true }, army: men({ spadaccino: 8, picchiere: 8, arciere: 8 }) }))
  startTutorial(app.game)
}
