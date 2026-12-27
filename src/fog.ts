/** Nebbia di guerra: si vede attorno ai propri uomini, edifici e alleati. Solo per gli occhi: la simulazione non ne sa nulla. */
import { BUILDINGS, FARO, FIELD, MAP, onMap, UNITS } from './data'
import { HILL } from './climate'
import { form } from './land'
import type { Game } from './game'
import { idx } from './path'
import { flat, TH, toLand, TW } from './draw'
import type { Camera } from './render'

let seen: Uint8Array, explored: Uint8Array
let on = false, watched: Game | null = null, side = -1, next = 0
const veil = document.createElement('canvas')
const ink = veil.getContext('2d')!
let image: ImageData
/** Lo stesso velo visto sulle colline: ogni pixel prende la casella che si vede davvero lì. */
const draped = document.createElement('canvas')
const drape = draped.getContext('2d')!
let version = 0, clear = new Uint8ClampedArray(0)
let folds: ImageData, from: Uint32Array, fold = -1
onMap(() => {
  seen = new Uint8Array(MAP * MAP); explored = new Uint8Array(MAP * MAP); from = new Uint32Array(MAP * MAP)
  veil.width = veil.height = draped.width = draped.height = MAP
  image = ink.createImageData(MAP, MAP); folds = drape.createImageData(MAP, MAP)
  fold = -1
})

const at = (x: number, y: number) => idx(Math.max(0, Math.min(MAP - 1, Math.round(x))), Math.max(0, Math.min(MAP - 1, Math.round(y))))
/** Un'unità nemica fuori vista. */
export const unseen = (x: number, y: number) => on && !seen[at(x, y)]
/** Un edificio mai avvistato. */
export const unknown = (x: number, y: number) => on && !explored[at(x, y)]

function reveal(cx: number, cy: number, r: number) {
  for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(MAP - 1, cy + r); y++) {
    const w = Math.sqrt(r * r - (y - cy) ** 2), a = Math.max(0, Math.ceil(cx - w)), b = Math.min(MAP - 1, Math.floor(cx + w))
    if (b >= a) { seen.fill(1, idx(a, y), idx(b, y) + 1); explored.fill(1, idx(a, y), idx(b, y) + 1) }
  }
}

export function updateFog(g: Game, me: number) {
  on = !!g.s.rules?.fog && !g.s.over && !g.s.players[me].out
  if (!on) return
  const now = performance.now()
  if (watched !== g || side !== me) { watched = g; side = me; explored.fill(0) } else if (now < next) return
  next = now + 200
  seen.fill(0)
  const dim = 1 - FIELD.nightView * g.sky.dark, news = g.s.players[me].news
  for (const u of g.s.units) if (!g.foes(me, u.owner)) reveal(u.x, u.y, ((UNITS[u.kind].view ?? 9) + (g.wallAt(u.tile, u.owner) ? 3 : g.relief?.[u.tile] === HILL ? FIELD.hillView : 0)) * dim)
  for (const b of g.s.buildings) {
    if (g.foes(me, b.owner) && news?.to !== b.owner) continue
    const c = (BUILDINGS[b.kind].size - 1) / 2
    reveal(b.x + c, b.y + c, (b.kind === 'faro' && b.active ? FARO.sight : b.kind === 'torre' ? 14 : b.kind === 'rocca' ? 15 : 7) * (b.kind === 'braciere' || b.kind === 'faro' ? 1 : dim))
  }
  for (const w of g.s.sites ?? []) if (w.owner >= 0 && !g.foes(me, w.owner)) reveal(w.x + .5, w.y + .5, 9)
  for (let i = 0; i < seen.length; i++) image.data[i * 4 + 3] = seen[i] ? 0 : explored[i] ? 105 : 225
  ink.putImageData(image, 0, 0)
  version++
  if (fold !== form()) {
    fold = form()
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) from[idx(x, y)] = at(...toLand(...flat(x, y)))
  }
  for (let i = 0; i < from.length; i++) folds.data[i * 4 + 3] = image.data[from[i] * 4 + 3]
  drape.putImageData(folds, 0, 0)
}

/** Il velo sta su un foglio suo, sopra il mondo e sotto i comandi: basta a bassa risoluzione. */
export function drawFog(canvas: HTMLCanvasElement, cam: Camera, w: number, h: number) {
  canvas.hidden = !on
  if (!on) return
  const cw = Math.ceil(w / 3), ch = Math.ceil(h / 3)
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
  const c = canvas.getContext('2d')!
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, cw, ch)
  const k = cam.zoom / 3
  c.setTransform(k * TW / 2, k * TH / 2, -k * TW / 2, k * TH / 2, cw / 2 - cam.x * k, ch / 2 - cam.y * k)
  // i pixel del velo sono caselle, centrate sulle coordinate intere
  c.drawImage(draped, -.5, -.5)
}
/** Lo stesso velo sulla minimappa, che ha già il suo sistema di coordinate. */
export const veilMap = (c: CanvasRenderingContext2D) => { if (on) c.drawImage(veil, 0, 0) }
/** Il velo casella per casella, per la vista 3D. */
export function veilBits() {
  if (on) return { bits: image.data, side: MAP, version }
  if (clear.length !== MAP * MAP * 4) clear = new Uint8ClampedArray(MAP * MAP * 4)
  return { bits: clear, side: MAP, version: -MAP }
}
