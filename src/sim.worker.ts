/** La simulazione in solitaria gira qui, lontano dal disegno. */
import { Command, Game, State } from './game'
import { packer, type Patch } from './delta'

export type ToSim =
  | { t: 'init'; gen: number; s: State }
  | { t: 'run'; running: boolean; speed: number }
  | { t: 'cmd'; p: number; cmd: Command; quiet: boolean }
  /** Un invio è andato perso: la prossima volta tutto. */
  | { t: 'whole' }
export type FromSim =
  | { t: 'state'; gen: number; s: Patch; shots: Game['shots'] }
  | { t: 'msg'; text: string }

let game: Game | null = null
let timer: ReturnType<typeof setInterval> | undefined
let gen = 0, running = false, speed = 1, last = performance.now(), acc = 0, dirty = false
const parcel = packer()
const post = (m: FromSim) => (self as unknown as Worker).postMessage(m)

onmessage = (e: MessageEvent<ToSim>) => {
  const m = e.data
  if (m.t === 'init') { game = new Game(m.s); gen = m.gen; acc = 0; parcel.reset() }
  else if (m.t === 'whole') { parcel.reset(); dirty = true; if (!running) turn() }
  else if (m.t === 'run') {
    running = m.running; speed = m.speed
    // da fermi non si gira a vuoto: è batteria sprecata
    if (running && !timer) { last = performance.now(); timer = setInterval(turn, 33) }
    else if (!running && timer) { clearInterval(timer); timer = undefined }
  }
  else if (game) {
    const err = game.command(m.p, m.cmd)
    if (err && !m.quiet) post({ t: 'msg', text: err })
    dirty = true
    if (!running) turn()
  }
}

function turn() {
  const now = performance.now(), dt = Math.min(.25, (now - last) / 1000)
  last = now
  if (!game) return
  if (running) for (acc += dt * speed; acc >= 0.05; acc -= 0.05) { game.tick(0.05); dirty = true }
  if (dirty) post({ t: 'state', gen, s: parcel.pack(game.s), shots: game.shots })
  dirty = false
}
