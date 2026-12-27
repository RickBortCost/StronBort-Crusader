/** Dietro al menu: il castello dell'ultima partita, in pace. E la sua miniatura per "Continua". */
import { BKind, WORKS } from './data'
import { C, toWorld } from './draw'
import { Game } from './game'
import { Camera, draw } from './render'
import { safe } from './saves'
import { fullHp, keepsOf, State } from './state'

/** Una copia del regno senza nemici, ordini né fuochi: la partita vera non si tocca. */
function peaceful(last: Game | null): Game {
  const s = last ? structuredClone(last.s) : null
  if (!s?.buildings.some(b => b.kind === 'rocca' && b.owner === 0)) return village()
  for (const k of ['mission', 'quick', 'province', 'week', 'sites', 'offers', 'say', 'won', 'over', 'aim', 'fort', 'famine', 'training'] as (keyof State)[]) delete s[k]
  s.mode = 'conquista'; s.keeps = keepsOf(last!.s); s.bots = []
  s.rules = { tactics: true }
  s.units = s.units.filter(u => u.owner === 0 && u.kind !== 'carovana')
  for (const b of s.buildings) { delete b.fire; delete b.burn }
  return new Game(s)
}

/** Senza salvataggi: un borgo murato già avviato. */
function village(): Game {
  const g = new Game(undefined, 'normale', 'solo', { stronghold: 'visir', rules: { tactics: true } })
  g.s.timer = 1e9; g.s.time = 165
  const mine = g.s.players[0], [kx, ky] = keepsOf(g.s)[0]
  const wealth = () => Object.keys(mine.res).forEach(r => mine.res[r as keyof typeof mine.res] = 900)
  const kinds: BKind[] = ['casa', 'casa', 'mercato', 'casa', 'cappella', 'fabbro', 'casa', 'taverna', 'caserma', 'casa', 'forno', 'mulino', 'fattoria', 'orto', 'fattoria', 'casa', 'orto', 'arcaio', 'granaio', 'casa']
  // a spirale attorno alla rocca, dove c'è posto
  let turn = 0
  for (const kind of kinds) for (; turn < 400; turn++) {
    const a = turn * 2.4, r = 4 + Math.sqrt(turn) * .85
    const x = Math.round(kx + 1 + Math.cos(a) * r), y = Math.round(ky + 1 + Math.sin(a) * r)
    wealth()
    if (!g.command(0, { k: 'build', kind, x, y })) { turn += 3; break }
  }
  mine.pop = 40
  for (const b of g.s.buildings) if (WORKS[b.kind] && b.kind !== 'fossato') { b.up = b.kind === 'muro' || b.kind === 'casa' ? 1 : 2; b.hp = fullHp(b) }
  for (const kind of ['spadaccino', 'arciere', 'arciere', 'picchiere', 'lanciere', 'cavaliere', 'arciere', 'picchiere'] as const) { wealth(); g.command(0, { k: 'recruit', kind }) }
  return g
}

const castle = (g: Game, me: number): [number, number] => { const [x, y] = keepsOf(g.s)[me]; return toWorld(x + 1, y + 1) }

export class Backdrop {
  private g: Game
  get side() { return this.g.s.size }
  private t = 0
  private due = 0
  private began = 0
  /** Quanto costa un disegno, dal suo inizio al fotogramma dopo: conta anche il lavoro della scheda grafica. */
  private cost = 0
  private fresh = false
  constructor(last: Game | null) { this.g = peaceful(last) }
  /** `still`: niente movimento, per la qualità bassa e per chi non vuole animazioni. */
  paint(c: C, w: number, h: number, dpr: number, fps: number) {
    const clock = performance.now()
    if (this.fresh) { this.cost += (clock - this.began - this.cost) * .3; this.fresh = false; this.due = Math.max(this.due, this.began + this.cost * 4) }
    if (clock < this.due) return
    // sui dispositivi lenti lo sfondo rallenta: non occupa mai più di un quarto del tempo
    const gap = clock - this.began
    this.began = clock; this.fresh = true
    this.due = clock + (fps ? 1000 / fps : 2000)
    if (fps) {
      const dt = Math.min(.25, gap / 1000)
      this.t += dt
      const res = this.g.s.players[0].res
      res.pane = Math.max(res.pane, 100)
      this.g.tick(dt)
      this.g.s.time += dt * 1.5      // il giorno scorre un po' più in fretta
    }
    // a sinistra (o in basso, sul telefono) c'è il menu: il castello sta nella parte libera
    const zoom = w < 700 ? .62 : Math.max(.8, Math.min(1.3, w / 1300)), [x, y] = castle(this.g, 0)
    const cam: Camera = { x: x + Math.sin(this.t * .06) * 130 - (w < 700 ? 0 : w * .17 / zoom), y: y + Math.sin(this.t * .043) * 60 + (w < 700 ? h * .3 / zoom : 0), zoom }
    draw(c, this.g, cam, w, h, dpr, new Set(), [], this.t + 40)
  }
}

const WIDE = 400, HIGH = 180
/** Ritrae il castello della partita in corso; va chiamato prima di ridisegnare il campo. */
const still = (c: C, canvas: HTMLCanvasElement, g: Game, me: number, w: number, h: number, t: number) => (cam: Camera) => draw(c, g, cam, w, h, canvas.width / w, new Set(), [], t, null, me)
export function portrait(c: C, canvas: HTMLCanvasElement, g: Game, me: number, w: number, h: number, t: number, paint = still(c, canvas, g, me, w, h, t)): string | null {
  const cut = Math.min(w, h * WIDE / HIGH), zoom = cut / 1150, [x, y] = castle(g, me)
  paint({ x, y: y - 20, zoom })
  const small = document.createElement('canvas'), k = canvas.width / w, tall = cut * HIGH / WIDE
  small.width = WIDE; small.height = HIGH
  const to = small.getContext('2d')
  if (!to) return null
  to.drawImage(canvas, (w - cut) / 2 * k, (h - tall) / 2 * k, cut * k, tall * k, 0, 0, WIDE, HIGH)
  return safe(small.toDataURL('image/jpeg', .72))
}
