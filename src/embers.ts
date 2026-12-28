/** Il braciere dei comandi sul telefono. */
import { eye } from './tre/eye'
import { Command } from './game'
import { recallGroup, Army, saveGroup } from './army'
import { Ammo, BOWS } from './data'
import { unlock, play } from './audio'
import { $, toast } from './ui'
import { app, me, selected, army } from './app'
import { act } from './session'
import { spaces } from './panel'
import { editor } from './editor'
import { fan, halt } from './input'
import { drillNow } from './hud'

let fanAt = 0
export function paintFan(now: number) {
  if (!fan) return
  const away = !!app.screen || !!editor || !!app.game.s.over
  $('fan').hidden = away
  if (away) return fan.toggle(false)
  for (const id of ['lower', 'left', 'needle', 'right', 'steep']) $(id).hidden = !eye.on
  if (now - fanAt < 200) return
  fanAt = now
  const below = !$('placing').hidden ? $('placing') : $('hud').offsetHeight ? $('hud') : null
  const undo = $('undo').hidden ? 0 : 50
  fan.lay(spaces['--stats'] ?? 64, Math.round((below?.getBoundingClientRect().top ?? innerHeight) - (innerHeight < 500 ? undo : 0)))
  fan.mark(app.paused ? 'II' : app.boxMode ? '▭' : app.speed !== 1 ? `${app.speed === .5 ? '½' : app.speed}×` : '')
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
    for (const u of app.game.soldiers(me())) if (u.kind !== kind) selected.delete(u.id)
  } else if (group !== undefined) recallGroup(army, +group)
  else if (form) {
    army.formation = form as Army['formation']
  } else if (b.dataset.ammo) act({ k: 'ammo', ids: app.game.soldiers(me()).filter(u => selected.has(u.id) && !BOWS.includes(u.kind)).map(u => u.id), v: b.dataset.ammo as Ammo })
  else if (b.dataset.arrows) act({ k: 'ammo', ids: app.game.soldiers(me()).filter(u => selected.has(u.id) && BOWS.includes(u.kind)).map(u => u.id), v: b.dataset.arrows as Ammo })
  else if (todo === 'mina') army.mining = !army.mining
  else if (todo === 'sbarco') { army.landing = !army.landing; if (army.landing) toast('Toccate la riva dove sbarcare') }
  else if (todo === 'none') { selected.clear(); army.stance = null; army.mining = false; army.landing = false; army.course = false }
  else if (todo === 'accerchia') {
    const men = app.game.soldiers(me()).filter(u => selected.has(u.id)), x = men.reduce((n, u) => n + u.x, 0) / men.length, y = men.reduce((n, u) => n + u.y, 0) / men.length
    const keep = app.game.s.buildings.filter(b => b.kind === 'rocca' && app.game.hostile(me(), b.owner)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
    if (keep) act({ k: 'surround', ids: [...selected], to: keep.owner })
    else toast('Nessuna rocca nemica: siete in tregua')
  }
  else if (todo === 'silenzio') act({ k: 'sneak', ids: [...selected], on: b.getAttribute('aria-pressed') !== 'true' })
  else if (todo === 'parola') act({ k: 'speak', ids: [...selected] })
  else if (todo === 'carne') act({ k: 'bait', ids: [...selected] })
  else if (todo === 'manovra') drillNow()
  else if (b.dataset.duel !== undefined) act({ k: 'duel', to: +b.dataset.duel })
  else if (todo === 'stop') halt()
  else if (todo === 'save') {
    const free = army.groups.findIndex(g => !g.size)
    saveGroup(army, free < 0 ? 0 : free)
  } else if (todo === 'attacca' || todo === 'pattuglia') army.stance = army.stance === todo ? null : todo
}
addEventListener('pointerdown', e => {
  app.touching = e.pointerType !== 'mouse'
  unlock()
  if ((e.target as HTMLElement).closest?.('button')) play('click')
}, true)
