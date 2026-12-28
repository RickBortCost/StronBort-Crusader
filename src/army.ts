/** Riquadro a destra: chi è selezionato, ordini e gruppi. */
import { wrecker } from './acque'
import { DOG, AMMO, Ammo, BOWS, SIEGE, UNITS, UKind } from './data'
import { ENOUGH, odds, realmName, times } from './world'
import { LOBS } from './tactics'
import { able, DRILLS, drillError, drillOf } from './manoeuvres'
import { canBoard } from './porti'
import { duelError } from './duel'
import { dark, quiet } from './notte'
import { baitError } from './cani'
import { openError } from './parola'
import { HILL, MUD } from './climate'
import { art } from './miniature'
import { rankOf, Game, Formation, Stance } from './game'

export const GROUPS = 5
export interface Army {
  selected: Set<number>
  groups: Set<number>[]
  /** Il prossimo ordine avanza attaccando, o diventa una pattuglia. */
  stance: Stance | null
  formation: Formation
  /** Il prossimo tocco indica il muro da minare. */
  mining?: boolean
  /** Il prossimo tocco indica la riva dove sbarcare. */
  landing?: boolean
  /** Il prossimo tocco dà la rotta alle galee. */
  course?: boolean
}

const FORMS: [Formation, string][] = [['blocco', 'Blocco'], ['linea', 'Linea'], ['largo', 'Larga']]
let shown = ''

/** `touch`: barra in basso, a portata di pollice, al posto dei pulsanti per costruire. */
export function armyPanel(el: HTMLElement, a: Army, g: Game, me: number, touch = false) {
  const mine = g.soldiers(me)
  const alive = new Set(mine.map(u => u.id))
  for (const set of [a.selected, ...a.groups]) for (const id of set) if (!alive.has(id)) set.delete(id)
  const picked = mine.filter(u => a.selected.has(u.id))
  el.hidden = !picked.length && !a.groups.some(s => s.size)
  el.classList.toggle('bar', touch && !!picked.length)
  el.classList.toggle('mini', touch && !picked.length)
  if (el.hidden) { shown = ''; return }

  const kinds = new Map<UKind, { n: number; hp: number; vets: number }>()
  for (const u of picked) {
    const k = kinds.get(u.kind) ?? { n: 0, hp: 0, vets: 0 }
    if (rankOf(u)) k.vets++
    k.n++; k.hp += u.hp / UNITS[u.kind].hp
    kinds.set(u.kind, k)
  }
  const list = (machine: boolean, title: string) => {
    const rows = [...kinds].filter(([k]) => !!UNITS[k].machine === machine)
    if (!rows.length) return ''
    return `<h3>${title} · ${rows.reduce((n, [, v]) => n + v.n, 0)}</h3>` + rows.map(([k, v]) =>
      `<button data-kind="${k}" title="Tieni selezionati solo questi">${art(k)}<span>${UNITS[k].name}${v.vets ? ` ★${v.vets}` : ''}</span><b>×${v.n}</b>` +
      `<i style="width:${Math.max(4, Math.round(v.hp / v.n * 100))}%"></i></button>`).join('')
  }
  const on = (yes: boolean) => yes ? ' class="on"' : ''
  const groups = a.groups.map((s, i) => `<button data-group="${i}"${s.size ? '' : ' class="poor"'}>${i + 1}<small>${s.size || '–'}</small></button>`).join('')
  const ring = g.s.mode !== 'solo' && g.s.rules?.war && picked.filter(u => !UNITS[u.kind].machine && u.kind !== 'signore').length >= SIEGE.least
  const circle = ring ? '<button data-do="accerchia">Accerchia</button>' : ''
  // la manovra del popolo, e la sfida se è scelto il signore
  const drill = drillOf(g, me), ids = picked.map(u => u.id), knows = g.s.rules?.tactics && able(g, me, ids).length >= DRILLS[drill].least, refusal = knows ? drillError(g, me, ids) : null
  const rivalLord = picked.some(u => u.kind === 'signore') && g.s.rules?.war && g.s.mode !== 'solo' ? g.s.players.findIndex((o, p) => !o.out && g.hostile(me, p) && !duelError(g, me, p)) : -1
  const feats = (knows ? `<button data-do="manovra"${refusal ? ' class="poor"' : ''}>${DRILLS[drill].name}<small>${refusal?.replace(/^.*: /, '') ?? DRILLS[drill].about}</small></button>` : '') +
    (rivalLord >= 0 ? `<button data-duel="${rivalLord}">Sfida a duello<small>${realmName(g, rivalLord)}</small></button>` : '')
  // col buio si cammina piano, senza lumi
  const soft = g.s.rules?.tactics && (dark(g) || picked.some(u => u.sneak)) ? picked.filter(u => quiet(u.kind)) : [], hush = soft.length > 0 && soft.every(u => u.sneak)
  const creep = soft.length ? `<button data-do="silenzio"${on(hush)} aria-pressed="${hush}">Passo silenzioso<small>${hush ? 'invisibili fuori dai cerchi rossi' : 'piano, senza lumi: non vi sentono finché non siete vicini'}</small></button>` : ''
  const all = picked.map(u => u.id), knock = g.s.rules?.tactics && g.s.players[me].word && soft.length ? openError(g, me, all) : 'no', meat = soft.length && g.s.rules?.tactics ? baitError(g, me, all) : 'no'
  const wiles = (knock === 'no' ? '' : `<button data-do="parola"${knock ? ' class="poor"' : ''}>Dite la parola<small>${knock?.toLowerCase() ?? 'la porta qui davanti si apre'}</small></button>`) + (meat && meat !== 'Pane insufficiente' ? '' : `<button data-do="carne"${meat ? ' class="poor"' : ''}>Carne ai cani<small>${DOG.meat} pane: per ${DOG.calm} s non sentono niente</small></button>`)
  // macchine a parabola e genieri hanno ordini propri
  const guns = picked.filter(u => LOBS.includes(u.kind)), kindsOfShot = Object.keys(AMMO) as Ammo[]
  const now = guns[0]?.ammo ?? 'pietra', then = kindsOfShot[(kindsOfShot.indexOf(now) + 1) % kindsOfShot.length]
  const bows = picked.filter(u => BOWS.includes(u.kind)), hot = bows.some(u => u.ammo === 'fuoco'), arrows = bows.length && g.s.rules?.tactics ? `<button data-arrows="${hot ? 'pietra' : 'fuoco'}"${on(hot)}>Frecce incendiarie<small>${hot ? g.sky.rain >= .4 ? 'piove: restano spente' : 'accese: tetti, navi e macchine' : 'per tetti, navi e macchine · consumano legno'}</small></button>` : ''
  const special = creep + wiles + arrows + (guns.length ? `<button data-ammo="${then}">${AMMO[now].name}<small>${AMMO[now].about}</small></button>` : '') +
    (g.s.mode !== 'solo' && picked.some(u => u.kind === 'geniere') ? `<button data-do="mina"${on(!!a.mining)}>Mina<small>poi tocca il muro, o l’argine di un fossato</small></button>`
      : g.s.rules?.tactics && picked.some(wrecker) && g.s.buildings.some(b => b.kind === 'fossato' && g.hostile(picked[0].owner, b.owner)) ? `<button data-do="mina"${on(!!a.mining)}>Argine<small>poi tocca il fossato da svuotare</small></button>` : '')
  const quay = g.s.buildings.some(b => b.kind === 'porto' && b.owner === me) && picked.some(canBoard) ? `<button data-do="sbarco"${on(!!a.landing)}>Sbarco<small>poi tocca la riva d’arrivo</small></button>` : ''
  const weak = picked.filter(u => u.hungry).length, tired = picked.filter(u => (u.tired ?? 0) > 60).length
  // dove stanno conta: colline, boschi e fango
  const rival = g.s.players.findIndex((o, p) => !o.out && g.foes(me, p)), rules = g.s.rules?.tactics
  const high = rules ? picked.filter(u => g.relief?.[u.tile] === HILL && !UNITS[u.kind].machine).length : 0
  const hid = rules && rival >= 0 ? picked.filter(u => g.hidden(u, rival)).length : 0, mud = rules ? picked.filter(u => g.relief?.[u.tile] === MUD).length : 0
  const column = picked.some(u => u.march !== undefined)
  // prima di partire si sa se basta: contro la rocca nemica più debole
  const fight = picked.filter(u => u.kind !== 'signore'), o = fight.length >= 6 ? odds(g, me, fight) : null
  const facts = [o && `forze ${times(o.ratio)} su ${realmName(g, o.to)}${o.ratio < ENOUGH ? `, ne serve ${times(ENOUGH)}` : ''}`, column && 'insieme, al passo del più lento', high && `▲ ${high} in altura`, hid && `♣ ${hid} nascosti`, mud && `● ${mud} nel fango`, hush && 'in silenzio', weak && `${weak} senza viveri`, tired && `${tired} stanchi`].filter(Boolean)
  const state = facts.length ? `<p class="state">${facts.join(' · ')}</p>` : ''
  let html: string
  if (touch && picked.length) {
    const next = FORMS[(FORMS.findIndex(([f]) => f === a.formation) + 1) % FORMS.length][0]
    html = `${state}<div class="chips"><b>${picked.length}</b>${[...kinds].map(([k, v]) => `<button data-kind="${k}">${art(k)}${UNITS[k].name} ×${v.n}<i style="width:${Math.max(4, Math.round(v.hp / v.n * 100))}%"></i></button>`).join('')}` +
      a.groups.map((s, i) => s.size ? `<button data-group="${i}">Gruppo ${i + 1}</button>` : '').join('') + `</div><div class="orders">` +
      `<button data-do="attacca"${on(a.stance === 'attacca')}>Attacca</button><button data-do="stop">Ferma</button><button data-do="pattuglia"${on(a.stance === 'pattuglia')}>Pattuglia</button>${feats}${circle}${special}${quay}` +
      `<button data-form="${next}">${FORMS.find(([f]) => f === a.formation)![1]}<small>formazione</small></button><button data-do="save">Gruppo<small>crea</small></button><button data-do="none">✕<small>lascia</small></button></div>`
  } else html = (picked.length
    ? `<header>Selezionati <b>${picked.length}</b><button data-do="none" aria-label="Deseleziona">✕</button></header>` +
      state + list(false, 'Guerrieri') + list(true, 'Macchine') +
      `<div class="pair"><button data-do="attacca"${on(a.stance === 'attacca')}>Attacca</button>` +
      `<button data-do="pattuglia"${on(a.stance === 'pattuglia')}>Pattuglia</button>` +
      `<button data-do="stop">Ferma</button></div>` + feats + circle + special + quay +
      `<div class="pair">${FORMS.map(([f, n]) => `<button data-form="${f}"${on(a.formation === f)}>${n}</button>`).join('')}</div>` +
      `<button data-do="save">Crea gruppo</button>`
    : '') + `<div class="groups">${touch ? a.groups.map((s, i) => s.size ? `<button data-group="${i}">${i + 1}<small>${s.size}</small></button>` : '').join('') : groups}</div>`
  if (html !== shown) el.innerHTML = shown = html
}

/** Ctrl + numero salva il gruppo, il numero da solo lo richiama. */
export function saveGroup(a: Army, i: number) { a.groups[i] = new Set(a.selected) }
export function recallGroup(a: Army, i: number) {
  if (!a.groups[i]?.size) return false
  a.selected.clear()
  for (const id of a.groups[i]) a.selected.add(id)
  return true
}
