/** Il giro di ogni fotogramma. */
import { startPad } from './gamepad'
import { toWorld } from './draw'
import { loaded, waiting, sharpen, forgetSheets, fetchSheets } from './sprites'
import { eye, aim as look3d } from './tre/eye'
import { governor, gate, meter, rate, tempo, watchBattery } from './pace'
import { settings } from './settings'
import { setMap, MAP, trains } from './data'
import { tutorialMoved } from './tutorial'
import { marked } from './mark'
import { Backdrop } from './backdrop'
import { updateFog, drawFog } from './fog'
import { draw } from './render'
import { drawMinimap } from './minimap'
import { attacked, watch, paintAlerts } from './alarm'
import { council } from './council'
import { armyPanel } from './army'
import { onFilm, chronicle } from './chronicle'
import { updatePopup } from './popup'
import { setAmbience } from './audio'
import { ambienceAt } from './ambience'
import { $, toast } from './ui'
import { app, coarse, me, cam, load, selected, army } from './app'
import { open3d, ctx, canvas, pixelRatio, release, log, fell, light, onLoss, spareFlat, fallFlat } from './view'
import { guard } from './guasti'
import { present, sim, syncSim, toSim, save, sendState, codex, centre } from './session'
import { focused, paintCounsel, menaced, paintQueue, recruits, priced, popupHost } from './panel'
import { telling, home, picture } from './launch'
import { received } from './social'
import { renderMenu } from './menu'
import { editor } from './editor'
import { keys, pan, edgeScroll, placeBar, anchor, miniCtx, zoom } from './input'
import { paintFan } from './embers'
import { hud } from './hud'
import { greet } from './avviso'

/** La simulazione gira in solo e sull'host; l'ospite riceve lo stato. */
let simulated = performance.now(), acc = 0, saveIn = 0, sendIn = 0
function simulate() {
  const now = performance.now()
  // con la scheda nascosta i timer rallentano: in rete si recupera fino a 1,5 s
  const dt = Math.min(app.net ? 1.5 : 0.25, (now - simulated) / 1000)
  simulated = now
  if (app.net?.role === 'client') {
    for (const sh of app.game.shots) sh.t -= dt
    app.game.shots = app.game.shots.filter(sh => sh.t > 0)
    return
  }
  // in rete i menu non fermano la partita
  const running = app.net ? app.net.started && (app.net.go || present()) && !app.paused : !app.paused && !document.hidden && !telling && !app.screen && !editor && !waiting3d()
  const local = !app.net && !!sim
  if (local) { syncSim(); toSim({ t: 'run', running, speed: app.speed }) }
  else toSim({ t: 'run', running: false, speed: app.speed })
  if (running) {
    if (!local) for (acc += dt * (app.net ? 1 : app.speed); acc >= 0.05; acc -= 0.05) app.game.tick(0.05)
    if ((saveIn -= dt) <= 0) { save(); log.beat(weight()); saveIn = 5 }
  }
  // con più ospiti si spedisce meno spesso
  if (app.net && (sendIn -= dt) <= 0) { sendState(); sendIn = app.net.peers.size > 1 ? 1 / 10 : 1 / 15 }
}
setInterval(simulate, 33)

let barShown = ''
/** Quante immagini mancano: nel menu tutte, in partita solo quelle che servono adesso. */
function loadBar() {
  const { done, total } = loaded(), left = eye.on ? 0 : waiting(), menu = !!app.screen
  const text = menu ? done && done < total ? `Immagini ${done}/${total}` : '' : left ? `Immagini in arrivo: ${left}` : ''
  if (text === barShown) return
  barShown = text
  $('loading').hidden = !text
  $('loading').innerHTML = `<span>${text}</span><i style="width:${menu ? done / total * 100 : 100 / (1 + left)}%"></i>`
}
const quality = governor(coarse ? .65 : .5), pulse = gate(), beats = meter()
let warned = false
/** ?fisso nell'indirizzo: dettaglio pieno sempre, per misurare. */
const FIXED = location.search === '?fisso'
function adapt(now: number, dt: number) {
  if (FIXED) return
  if (pacing < rate(settings.fps)) return quality.rest()
  const { lens } = app.scene!
  lens.detail = quality.step(now, dt * 1000, app.scene!.gpu(), rate(settings.fps))
  lens.spare = lens.detail < .7
  if (!warned && quality.stuck()) { warned = true; toast('Se la vista 3D va a scatti, in Opzioni → Vista c’è quella fissa') }
}
function count(now: number) {
  const fps = beats(now)
  $('meter').hidden = !settings.meter || home()
  if (fps === null || !settings.meter) return
  const gpu = eye.on ? app.scene!.gpu() : 0
  $('meter').textContent = `${fps} fps${gpu ? ` · scheda ${gpu.toFixed(1)} ms` : ''}${eye.on ? ` · punti ${Math.round(app.scene!.lens.detail * 100)}% · ${app.scene!.pictures}` : ''}`
}

/** Entrando in partita un telo copre il campo finché i modelli non sono pronti: niente comparse a metà gioco. */
let veiled = 0, most = 1, nextLook = 0
export const veil = () => { veiled = settings.view === '3d' ? performance.now() : 0; most = 1; nextLook = 0 }
const waiting3d = () => veiled > 0 && !home() && !editor
function unveil(now: number) {
  if (app.scene && now > nextLook && app.hasGame) { nextLook = now + 700; setMap(app.game.s.size); app.scene.prepare(app.game, me(), !waiting3d()) }
  if (waiting3d()) {
    const left = app.opening ? 1 : app.scene?.waiting() ?? 0
    most = Math.max(most, left)
    if ((!app.opening && (!app.scene || !left)) || now - veiled > (app.opening ? 20000 : 9000)) veiled = 0
    else $('veil').style.setProperty('--part', `${app.opening ? 8 : 100 - 80 * left / most}%`)
  }
  $('veil').hidden = !waiting3d()
}
export let last = performance.now(), clock = 0, seen = { x: 0, y: 0 }
/** L'ultimo gesto, o l'ultima volta che la vista si è mossa; e quanti fotogrammi al secondo si stanno disegnando. */
let acted = performance.now(), pacing = 60, glance = ''
for (const k of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'touchmove', 'resize']) addEventListener(k, () => { acted = performance.now() }, { passive: true, capture: true })
const faults = guard()
function frame(now: number) {
  // un fotogramma sbagliato si salta: prima un solo errore fermava il gioco per sempre
  try { if (paint(now)) faults.ok() } catch (e) {
    const worst = faults.bad()
    if (faults.first()) { console.error(e); log.note(String((e as Error)?.stack ?? e), weight()) }
    if (worst) {
      if (app.hasGame) save()
      toast(eye.on ? 'La vista 3D ha un problema: si passa a quella fissa. La partita è salva' : 'Il disegno ha un problema. La partita è salva: ricaricate la pagina', 8000)
      if (eye.on) fallFlat()
    }
  } finally { requestAnimationFrame(frame) }
}
/** Quanto pesava la partita, per la nota dei guasti. */
const weight = () => !app.hasGame ? 'menu' : `${Math.round(app.game.s.time / 60)} min, ${app.game.s.units.length} truppe, ${app.game.s.buildings.length} edifici, ${eye.on ? '3d' : 'fissa'}${['', ' media', ' leggera'][light]}, ${innerWidth}×${innerHeight}${eye.on && app.scene ? ` · ${app.scene.heft()}` : ''} · pagina aperta da ${Math.round(performance.now() / 60000)} min, ${Math.round(pacing)} fps, ${app.screen ?? 'campo'}, ultimo segno ${new Date().toISOString().slice(11, 19)}`
onLoss.run = () => { log.note('scheda grafica tolta dal sistema', weight()); if (app.hasGame) save(); veil() }
/** Vero se ha disegnato. */
function paint(now: number): boolean {
  const view = `${cam.x | 0} ${cam.y | 0} ${cam.zoom.toFixed(3)} ${eye.yaw.toFixed(3)} ${eye.pitch.toFixed(3)}`
  if (view !== glance || keys.size) { glance = view; acted = performance.now() }
  // in pausa e sotto i menù il campo è fermo: ridisegnarlo di continuo scalda e basta
  const halted = (app.paused || telling || !!app.screen || !!app.game.s.over) && !home() && !editor && !app.net && !waiting3d()
  pacing = home() ? Math.min(30, rate(settings.fps) || 60) : tempo(settings.fps, halted, now - acted)
  // mentre si scrive il filmato tutta la forza va lì
  if (onFilm() || (!FIXED && !pulse(now, pacing))) return false
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  const on = (...k: string[]) => k.some(k => keys.has(k)) ? 500 * dt : 0
  pan(on('ArrowRight', 'd') - on('ArrowLeft', 'a'), on('ArrowDown', 's') - on('ArrowUp', 'w'))
  tutorialMoved(Math.hypot(cam.x - seen.x, cam.y - seen.y))
  seen = { x: cam.x, y: cam.y }
  cam.x = Math.max(-MAP * 32, Math.min(MAP * 32, cam.x))
  cam.y = Math.max(0, Math.min(MAP * 32, cam.y))

  if (!app.paused && (app.net || !app.screen)) clock += dt * (app.net ? 1 : app.speed)
  edgeScroll(dt)
  if (settings.view === '3d' && !app.asked3d) void open3d()
  eye.on = !!app.scene && !app.scene.lost() && settings.view === '3d' && !home() && !editor
  unveil(now); count(now)
  spareFlat(eye.on)
  if (eye.on) { adapt(now, dt); look3d(cam, innerWidth, innerHeight, dt) }
  $('tre').hidden = $('note').hidden = !eye.on
  $('compass').hidden = coarse || !eye.on || !!app.screen
  $('needle').style.transform = `rotate(${eye.yaw - Math.PI / 4}rad)`
  let ghosts = placeBar()
  if (app.tool && app.tool !== 'demolisci' && app.hover && !app.touching && !app.draft) {
    const [x, y] = anchor(app.tool, app.hover)
    ghosts = [{ kind: app.tool, x, y, ok: !app.game.buildError(app.tool, x, y, me()) }]
  }
  // per chi gioca in 3D un quadro già dipinto: niente disegni della vista fissa da scaricare
  const still = home() && settings.view === '3d'
  $('quadro').hidden = !still
  if (still) {
    // girando lo schermo cambia il quadro: largo, alto per le tavolette, e sul telefono solo la striscia sopra il menu
    const shape = innerWidth / innerHeight, name = shape >= 1 ? 'quadro.webp' : shape > .6 ? 'quadro-alto.webp' : 'quadro-tel.webp'
    if ($('quadro').dataset.name !== name) { $('quadro').dataset.name = name; $('quadro').style.backgroundImage = `url(${marked(name)})` }
  }
  if (still) $('fog').hidden = true
  else if (home()) {
    app.backdrop ??= new Backdrop(app.hasGame ? app.game : load())
    const calm = settings.quality === 'bassa' || matchMedia('(prefers-reduced-motion: reduce)').matches
    $('fog').hidden = true
    setMap(app.backdrop.side)
    app.backdrop.paint(ctx, innerWidth, innerHeight, canvas.width / innerWidth, calm ? 0 : coarse ? 12 : 24)
    setMap(app.game.s.size)
  } else {
  updateFog(app.game, me())
  if (eye.on) {
    // la telecamera si ferma ai bordi della mappa da qualunque lato la si guardi
    const x = Math.max(0, Math.min(MAP, cam.x / 64 + cam.y / 32)), y = Math.max(0, Math.min(MAP, cam.y / 32 - cam.x / 64))
    cam.x = (x - y) * 32; cam.y = (x + y) * 16
    app.scene!.draw(app.game, cam, innerWidth, innerHeight, pixelRatio(), selected, ghosts, clock, focused(), me())
    $('fog').hidden = true
  } else if (!waiting3d()) {   // mentre arriva la vista 3D quella fissa non si disegna: scaricherebbe i suoi fogli
  release(sharpen())
  draw(ctx, app.game, cam, innerWidth, innerHeight, canvas.width / innerWidth, selected, ghosts, clock, focused(), me())
  drawFog($('fog') as HTMLCanvasElement, cam, innerWidth, innerHeight)
  }
  }
  if (app.showMap && !home()) drawMinimap(miniCtx, app.game, cam, innerWidth, innerHeight, attacked(), me())
  // i pannelli cambiano piano: riscriverli a ogni fotogramma non serve
  if (now - panelled > 75) { panelled = now; panels(now) }
  paintFan(now)
  if (!app.screen && !editor) paintCounsel(now)
  return true
}
let panelled = 0
/** Quando si scende in lizza lo sguardo va lì, una volta sola. */
let lists = -1
function watchLists() {
  const f = app.game.s.players[me()]?.feast, now = f?.joust ? f.joust.hero : app.game.s.players[me()]?.contest?.hero ?? -1
  if (now === lists) return
  lists = now
  if (now < 0 || !f!.spot) return
  const [x, y] = f!.spot;
  [cam.x, cam.y] = toWorld(x, y)
  cam.zoom = Math.max(cam.zoom, innerWidth < 700 ? 1.2 : 1.6)
}
function panels(now: number) {
  if (app.hasGame) watchLists()
  council($('council'), app.game, me(), !!app.screen || !!editor || !!app.game.s.over)
  hud()
  watch(app.game, me(), toast)
  paintAlerts($('alarm'), !!app.screen || !!editor, menaced && performance.now() - app.postsAt > 15000, app.game.s.players[me()].bell !== undefined ? 'on' : menaced && !app.game.s.over ? 'off' : '')
  paintQueue(!!app.screen || !!editor || !!app.tool)
  $('speed').hidden = !!app.net
  loadBar()
  const thumbs = app.touching || coarse
  armyPanel($('army'), army, app.game, me(), thumbs)
  document.body.classList.toggle('commanding', thumbs && $('army').classList.contains('bar') && !$('army').hidden && !app.screen && !editor)
  if (!editor) chronicle(app.game, me())
  const undo = app.screen || editor || !app.game.s.players[me()].recent ? [] : app.game.undoable(me())
  $('undo').hidden = !undo.length
  if (undo.length) {
    const text = `Annulla${undo.length > 1 ? ` ×${undo.length}` : ''} · ${Math.ceil(undo[undo.length - 1].until - app.game.s.time)} s`
    if ($('undo').textContent !== text) $('undo').textContent = text
  }
  $('army').classList.toggle('away', !!app.screen || !!editor)
  for (const [k, b] of recruits) b.hidden = !trains(k, app.game.s.players[me()].people)
  for (const { b, ok } of priced) b.classList.toggle('poor', !ok())
  updatePopup($('popup'), popupHost, !!app.screen || !!app.game.s.over)
}
// ogni tanto si liberano i fogli delle truppe che non ci sono più
setInterval(() => release(forgetSheets()), 15000)
// mercato, fucina, vento: ciò che sta nell'inquadratura si sente
setInterval(() => setAmbience(home() || app.screen || editor || document.hidden || !app.hasGame ? null : ambienceAt(app.game, cam.x / 64 + cam.y / 32, cam.y / 32 - cam.x / 64, innerWidth / (45 * cam.zoom), app.game.sky.dark)), 220)
// i disegni della vista fissa servono solo a chi la usa: gli altri risparmiano 25 MB
setTimeout(() => { if (settings.view === '2d') void fetchSheets() }, 1200)
setTimeout(() => void codex().catch(() => {}), 4000)
watchBattery()
centre()
renderMenu()
addEventListener('pagehide', () => { save(); log.rest() })
if (fell) toast('L’ultima volta il gioco si è chiuso da solo. La partita è salva: “Continua”. Grafica alleggerita, si cambia in Opzioni', 9000)
received()
// a scheda nascosta o telefono bloccato la partita in solitaria si ferma, e riprende da lì
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !app.screen) picture()
  if (document.hidden) { if (app.hasGame) save(); log.rest() }
  if (!app.net) simulate()
})
requestAnimationFrame(frame)
greet()

// installabile e giocabile senza rete (solo nella versione pubblicata)
if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./sw.js').catch(() => {})
startPad({ pan, zoom, playing: () => !app.screen && !home(), hello: () => toast('Controller collegato: levetta sinistra per puntare, A per scegliere, X per ordinare') })
