/**
 * Gli episodi veri dentro le missioni: una volta per partita, quando è il momento, accade quel che accadde allora.
 * Le chiavi sono i numeri d'ordine di MISSIONS. Il lago Peipus non si rompe: è un'invenzione del cinema.
 */
import { FLAMMABLE, FLEET, MAP, Res, UKind, UNITS } from './data'
import type { Game } from './game'
import type { Building, Unit } from './state'
import { edges } from './state'
import { berth, launch } from './porti'
import { keepOf, mood } from './world'

type Men = Partial<Record<UKind, number>>
type Place = { x: number; y: number }
export interface Episode {
  title: string; text: string
  /** Guardato due volte al secondo: ritorna il posto dove accade, `true` se alla rocca. */
  when: (g: Game, keep: Building) => Place | boolean
  then: (g: Game, keep: Building, at: Place) => void
}
const far = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (list: Place[]): Place => ({ x: list.reduce((n, u) => n + u.x, 0) / list.length, y: list.reduce((n, u) => n + u.y, 0) / list.length })

/** I nemici vicini alla rocca, se sono almeno `n`: il punto in cui stanno. */
const pressed = (n: number, reach: number) => (g: Game, keep: Building): Place | false => {
  const foes = g.s.units.filter(u => u.hp > 0 && g.hostile(0, u.owner) && far(u, keep) < reach && far(u, keep) > 7)
  return foes.length >= n && mid(foes)
}
const after = (time: number) => (g: Game) => g.s.time >= time
const wave = (n: number) => (g: Game) => g.s.wave >= n
/** Un pezzo di mura nemiche con almeno quattro dei nostri accanto. */
const under = (reach: number) => (g: Game): Place | false => g.s.buildings.find(b => b.kind === 'porta' && g.hostile(0, b.owner) &&
  g.s.units.filter(u => u.owner === 0 && u.hp > 0 && far(u, b) < reach).length >= 4) ?? false

function land(g: Game, x: number, y: number, men: Men) {
  const ids: number[] = []
  for (const [kind, n] of Object.entries(men) as [UKind, number][]) for (let i = 0; i < n; i++) {
    const spot = g.freeNear(Math.max(3, Math.min(MAP - 4, Math.round(x))), Math.max(3, Math.min(MAP - 4, Math.round(y))), new Set(g.s.units.map(u => u.tile)))
    ids.push(g.spawn(kind, spot % MAP, (spot / MAP) | 0, 0).id)
    // vengono da fuori: non tolgono braccia al borgo
    g.s.players[0].pop += UNITS[kind].crew ?? 1
  }
  return ids
}
/** Arrivano dal bordo più vicino e marciano alla rocca. */
const join = (men: Men) => (g: Game, keep: Building) => {
  const [x, y] = edges(keep)[0]
  g.order(land(g, x, y, men), keep.x + 1, keep.y + 5, 0, 'attacca')
}
/** Saltano fuori alle spalle di chi assale. */
const ambush = (men: Men) => (g: Game, keep: Building, at: Place) => {
  const d = far(at, keep) || 1
  g.order(land(g, at.x + (at.x - keep.x) / d * 9, at.y + (at.y - keep.y) / d * 9, men), Math.round(at.x), Math.round(at.y), 0, 'attacca')
  for (const u of near(g, at, 9)) u.fear = (u.fear ?? 0) + 25
}
const near = (g: Game, at: Place, reach: number): Unit[] => g.s.units.filter(u => u.hp > 0 && g.hostile(0, u.owner) && far(u, at) < reach)
const gift = (what: Partial<Record<Res, number>>, spirit = 0) => (g: Game) => {
  for (const [r, n] of Object.entries(what) as [Res, number][]) g.s.players[0].res[r] += n
  if (spirit) mood(g, 0, 'Buone notizie', spirit, 120)
}
/** Qualcuno, da dentro, apre la porta più vicina. */
const betray = (g: Game, _: Building, at: Place) => {
  const gate = g.s.buildings.filter(b => b.kind === 'porta' && g.hostile(0, b.owner)).sort((a, b) => far(a, at) - far(b, at))[0]
  if (gate) { gate.ajar = g.s.time + 75; g.reindex() }
}

export const EPISODES: Record<number, Episode> = {
  3: { title: 'La pietra di Egberto', text: 'Gli uomini del Somerset, del Wiltshire e dell’Hampshire si radunano attorno al loro re.', when: after(300), then: join({ lanciere: 8, arciere: 4 }) },
  4: { title: 'Le barche incendiarie', text: 'I Vichinghi spingono sul fiume barche in fiamme. Spegnete gli incendi.', when: wave(3), then: g => {
    const wood = g.owned(0).filter(b => FLAMMABLE.includes(b.kind)).sort((a, b) => a.y - b.y)
    for (const b of wood.slice(0, 2)) g.ignite(b)
  } },
  6: { title: 'Ruggero dalla Sicilia', text: 'Il fratello del Guiscardo arriva con le sue navi.', when: after(300), then: join({ cavaliere: 4, balestriere: 6 }) },
  7: { title: 'La bolla d’oro', text: 'Avete un mercato: l’imperatore Alessio toglie ogni tassa ai mercanti veneziani.', when: g => g.owned(0).some(b => b.kind === 'mercato'), then: gift({ oro: 90 }, 8) },
  8: { title: 'Navi a San Simeone', text: 'Una flotta porta al campo legname e viveri.', when: after(420), then: gift({ legno: 80, pane: 90 }, 10) },
  9: { title: 'Firuz', text: 'La guardia armena tiene la parola: la porta è aperta, per poco.', when: under(16), then: betray },
  10: { title: 'Le navi di Giaffa', text: 'I marinai smontano le navi: ecco il legname, e chi sa farne macchine.', when: after(300), then: (g, keep) => { gift({ legno: 220 }, 8)(g); join({ geniere: 3 })(g, keep) } },
  11: { title: 'L’esercito della Lega', text: 'I comuni lombardi marciano in aiuto della città.', when: after(360), then: join({ picchiere: 8, cavaliere: 4 }) },
  12: { title: 'Tornano i cavalieri', text: 'La cavalleria dispersa si è riordinata e carica gli imperiali di fianco.', when: (g, keep) => g.s.wave >= 2 && pressed(5, 26)(g, keep), then: ambush({ cavaliere: 6 }) },
  13: { title: 'I cavalieri di Baliano', text: 'In città i cavalieri sono pochissimi: Baliano arma i figli dei nobili e i borghesi.', when: after(60), then: join({ cavaliere: 4, spadaccino: 4 }) },
  14: { title: 'Le vele di re Riccardo', text: 'Il re d’Inghilterra sbarca davanti ad Acri con uomini e macchine.', when: after(420), then: join({ trabucco: 1, balestriere: 6, cavaliere: 3 }) },
  15: { title: 'La finestra della cappella', text: 'Un soldato si arrampica fin dentro la cappella e apre ai compagni.', when: g => !!g.s.rubble?.length && under(14)(g), then: betray },
  16: { title: 'Le milizie dei comuni', text: 'I fanti delle città raggiungono il re di corsa.', when: after(300), then: join({ picchiere: 10, balestriere: 4 }) },
  17: { title: 'La pietra', text: 'Una macchina dei difensori colpisce il capo degli assedianti.', when: (g, keep) => g.owned(0).some(b => b.ballista) || g.s.units.some(u => u.owner === 0 && UNITS[u.kind].machine && UNITS[u.kind].range > 2) ? pressed(6, 30)(g, keep) : false,
    then: (g, _, at) => { for (const u of g.s.units) if (u.kind === 'signore' && g.hostile(0, u.owner)) u.hp = 0; for (const u of near(g, at, 14)) u.fear = (u.fear ?? 0) + 45 } },
  18: { title: 'I cavalieri di Andrej', text: 'Il fratello di Alessandro è venuto da Suzdal: chiude i Teutonici sul ghiaccio.', when: pressed(5, 30), then: ambush({ cavaliere: 4, arcierecavallo: 4 }) },
  19: { title: 'L’imperatore è a caccia', text: 'È uscito con parte dei suoi. Per due minuti Vittoria è quasi sguarnita.', when: after(300), then: g => {
    for (const b of g.s.bots ?? []) {
      const keep = keepOf(g, b.p)
      if (!keep) continue
      const men = g.soldiers(b.p).filter(u => !UNITS[u.kind].machine && far(u, keep) < 30), side = keep.y > MAP / 2 ? -1 : 1
      const spot = g.freeNear(keep.x > MAP / 2 ? MAP - 12 : 12, Math.max(12, Math.min(MAP - 12, keep.y + side * 48)), new Set())
      g.order(men.filter((u, i) => u.kind === 'signore' || i % 2).map(u => u.id), spot % MAP, (spot / MAP) | 0, b.p)
      b.think = 120
      delete b.camp
    }
  } },
  20: { title: 'La trappola di Qutuz', text: 'I Mongoli hanno inseguito troppo: l’esercito nascosto esce dalle colline.', when: pressed(5, 30), then: ambush({ arcierecavallo: 5, cavaliere: 5 }) },
  21: { title: 'Gli almogaveri', text: 'Pietro d’Aragona manda i suoi montanari in aiuto a Messina.', when: wave(5), then: join({ lanciere: 8, arciere: 4 }) },
  22: { title: 'Pietre dal pendio', text: 'I montanari fanno rotolare massi e tronchi sulla colonna del duca.', when: pressed(5, 32), then: (g, _, at) => {
    for (const u of near(g, at, 11)) { u.hp -= UNITS[u.kind].mounted ? 110 : 75; u.fear = (u.fear ?? 0) + 30; g.shots.push({ x1: at.x - 5, y1: at.y - 5, x2: u.x, y2: u.y, t: .7, max: .7, kind: 'catapulta' }) }
  } },
  23: { title: 'Il reggimento nel bosco', text: 'I cavalieri nascosti fra gli alberi colpiscono l’Orda alle spalle.', when: pressed(6, 30), then: ambush({ cavaliere: 8 }) },
  24: { title: 'Il segnale', text: 'Dal bosco escono i cavalieri di Scanderbeg, dietro all’esercito del Pascià.', when: pressed(5, 30), then: ambush({ cavaliere: 7 }) },
  25: { title: 'Scanderbeg dalle montagne', text: 'Mentre Croia resiste, Scanderbeg piomba sul campo del Sultano.', when: pressed(7, 30), then: ambush({ cavaliere: 6, arcierecavallo: 4 }) },
  26: { title: 'La torre di Galata', text: 'La torre che regge la catena è presa: il porto nemico è aperto, e due galee aspettano i vostri ordini.', when: after(420), then: g => {
    for (const b of g.s.buildings) if (b.owner && b.kind === 'porto') delete b.chain
    const port = g.owned(0).find(b => b.kind === 'porto'), at = port ? berth(g, port) : null
    if (port && at !== null) for (let i = 0; i < 2; i++) launch(g, { owner: 0, kind: 'guerra', path: [], home: port.id }, at, FLEET.hp)
  } },
  27: { title: 'Fakhr al-Din si ritira', text: 'I vostri sono sotto la città. Il comandante egiziano richiama i suoi: molti fuggono.', when: under(16), then: (g, _, at) => {
    for (const u of near(g, at, 26)) if (u.kind !== 'signore' && !UNITS[u.kind].machine) u.fear = 100
  } },
  28: { title: 'Metà di qua, metà di là', text: 'Moray fa suonare il corno: i picchieri scendono dall’Abbey Craig e tagliano fuori chi ha passato il ponte.', when: pressed(5, 32), then: ambush({ picchiere: 8, lanciere: 4 }) },
}

/** Da chiamare a ogni passo: guarda due volte al secondo se è il momento. */
export function tickEpisode(g: Game, dt: number) {
  const s = g.s, e = s.mission === undefined ? undefined : EPISODES[s.mission]
  if (!e || s.episode || s.over || Math.floor(s.time * 2) === Math.floor((s.time - dt) * 2)) return
  const keep = keepOf(g, 0)
  if (!keep) return
  const hit = e.when(g, keep)
  if (!hit) return
  const at = hit === true ? { x: keep.x + 1, y: keep.y + 1 } : { x: hit.x, y: hit.y }
  s.episode = { at: s.time, x: Math.round(at.x), y: Math.round(at.y) }
  e.then(g, keep, at)
}
