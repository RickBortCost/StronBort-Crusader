/** L'editor di mappe. */
import { Terrain, Game } from './game'
import { layoutFor } from './state'
import { stopTutorial } from './tutorial'
import { setMap, BIG, HUGE, MAP, SMALL } from './data'
import { presetTerrain, wildTerrain, encode, customMaps, storeMaps, sideOf, decode as decodeMap, isMap, clearKeeps } from './maps'
import { inside, idx } from './path'
import { download, upload } from './saves'
import { $, toast } from './ui'
import { app, forget, cam, load } from './app'
import { leave, save, setPaused, centre } from './session'
import { show } from './launch'
import { mapList } from './screens'
import { tileAt } from './input'

// --- editor di mappe ---
const BRUSHES: [Terrain, string][] = [['erba', 'Erba'], ['acqua', 'Acqua'], ['guado', 'Guado'], ['bosco', 'Bosco'], ['roccia', 'Roccia'], ['rupe', 'Rupe'], ['oasi', 'Oasi']]
export let editor: { paint: Terrain; size: number; changed: boolean } | null = null
/** Partita da ritrovare uscendo dall'editor. */
export function openEditor(terrain?: Terrain[]) {
  if (app.net) leave()
  save()
  stopTutorial()
  editor = { paint: 'acqua', size: 3, changed: false }
  setMap(app.wide ? BIG : SMALL)
  showTerrain(terrain ?? presetTerrain('pianura', seats(), false))
  setPaused(false)
  forget()
  centre()
  cam.zoom = .6
  document.body.classList.add('editing')
  renderEditor()
  show(null)
}
function showTerrain(t: Terrain[]) {
  app.game = new Game(undefined, 'normale', 'conquista', { map: encode(t), size: t.length > SMALL * SMALL ? Math.sqrt(t.length) : undefined, lords: MAP > BIG ? ['fango', 'ferro', 'corvo', 'visir', 'cenere'] : undefined })
}
/** Chi ci giocherà: due regni, o sei nella mappa più grande. */
const seats = () => layoutFor('conquista', MAP > BIG ? 6 : 2)
export function brush(e: PointerEvent) {
  const [x, y] = tileAt(e), r = editor!.size >> 1
  for (let j = -r; j <= r; j++)
    for (let i = -r; i <= r; i++) {
      if (!inside(x + i, y + j) || app.game.occ.has(idx(x + i, y + j))) continue
      app.game.terrain[idx(x + i, y + j)] = editor!.paint
      editor!.changed = true
    }
}
/** A fine pennellata si ridipinge il terreno. */
export function endStroke() {
  if (!editor?.changed) return
  editor.changed = false
  showTerrain(app.game.terrain)
}
function closeEditor() {
  editor = null
  document.body.classList.remove('editing')
  const s = load()
  app.game = s ?? new Game()
  app.hasGame = !!s && !s.s.over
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
  add(paints, `Lato ${MAP}`, () => {
    app.mapChoice = 'pianura'
    setMap(MAP === SMALL ? BIG : MAP === BIG ? HUGE : SMALL)
    showTerrain(presetTerrain('pianura', seats(), false))
    centre(); renderEditor()
    toast(MAP === HUGE ? 'Mappa per cinque o sei regni' : MAP === BIG ? 'Mappa per due, tre o quattro regni' : 'Mappa piccola')
  })
  const files = row()
  const name = document.createElement('input')
  name.placeholder = 'Nome della mappa'
  name.maxLength = 24
  name.value = app.mapChoice.startsWith('tua:') ? app.mapChoice.slice(4) : ''
  files.append(name)
  add(files, 'Salva', () => {
    const title = name.value.trim()
    if (!title) return toast('Dai un nome alla mappa')
    const list = customMaps().filter(m => m.name !== title)
    list.push({ name: title, data: encode(app.game.terrain) })
    app.mapChoice = 'tua:' + title
    toast(storeMaps(list) ? 'Mappa salvata: la trovi in “Mappa” a inizio partita' : 'Archivio non disponibile')
  })
  add(files, 'Apri…', () => {
    const all = mapList(), at = all.findIndex(m => m.id === app.mapChoice)
    const next = all[(at + 1) % all.length]
    app.mapChoice = next.id
    const own = customMaps().find(m => 'tua:' + m.name === next.id)
    setMap(own ? sideOf(own.data) : app.wide ? BIG : SMALL)
    showTerrain(own ? decodeMap(own.data) : wildTerrain(next.id, seats(), false))
    renderEditor()
    toast(next.name)
  })
  add(files, 'Esporta', () => download('mappa.json', { name: name.value.trim() || 'mappa', data: encode(app.game.terrain) }))
  add(files, 'Importa', () => void upload().then(file => {
    const data = (file as { data?: unknown } | null)?.data
    if (!editor || !isMap(data)) return toast('File non valido')
    setMap(sideOf(data))
    showTerrain(clearKeeps(decodeMap(data), seats()))
  }))
  add(files, 'Esci', closeEditor)
}
