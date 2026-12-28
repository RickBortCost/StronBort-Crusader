/** Suggerimenti alla prima occasione: ognuno si legge una volta sola. */
import { gatherings } from './borghi'
import type { Game } from './game'
import { heard } from './gallerie'
import { allies } from './leghe'
import { oathError } from './vassalli'
import { BOWS, SIEGE, UNITS } from './data'
import { doctrineError } from './tactics'

const STORE = 'regni-di-brace-consigli'
interface Tip { id: string; when: (g: Game, me: number) => boolean; text: string }
const TIPS: Tip[] = [
  { id: 'assedio', when: (g, me) => g.s.players[me].siege !== undefined, text: 'Siete accerchiati: raccolti e carovane sono fermi. Una sortita rompe il cerchio, un granaio fa durare il pane; altrimenti si tratta.' },
  { id: 'signore', when: (g, me) => g.s.players[me].lordBack !== undefined, text: 'Il vostro signore è caduto. Torna fra due minuti: tenete gli uomini al riparo, ora hanno paura.' },
  { id: 'rotta', when: (g, me) => g.s.units.some(u => u.owner === me && u.rout !== undefined), text: 'Qualcuno fugge: era in minoranza e circondato. Combattete vicino al signore, sulle mura, o in più di loro.' },
  { id: 'fame', when: (g, me) => g.s.time > 60 && g.s.players[me].res.pane < 15, text: 'Il pane sta finendo. Orti (Cibo) subito; il mercato ne vende. Senza pane la gente se ne va.' },
  { id: 'animo', when: (g, me) => g.s.time > 60 && g.s.players[me].morale < 42, text: 'Animo basso: non arriva nessuno. Abbassate le tasse dalla rocca, o costruite una taverna o una cappella.' },
  { id: 'evento', when: (g, me) => !!g.s.players[me].event, text: 'Il riquadro a sinistra chiede una decisione. Se non rispondete vale l’ultima scelta, quella gratuita.' },
  { id: 'offerta', when: (g, me) => !!g.s.offers?.some(o => o.to === me), text: 'Un vicino fa un’offerta. Le trattative si aprono anche dal menu, quando volete voi.' },
  { id: 'luoghi', when: (g, me) => !!g.s.sites?.length && !g.s.quick && g.s.time > 100 && g.soldiers(me).filter(u => u.kind !== 'signore').length >= 4 && !g.s.sites.some(w => w.owner === me), text: 'I quadrati bianchi sulla minimappa sono villaggi, dogane e scavi. Mandateci tre uomini per dieci secondi: poi rendono ogni secondo.' },
  { id: 'cerchio', when: (g, me) => g.s.mode !== 'solo' && !!g.s.rules?.war && g.soldiers(me).filter(u => !UNITS[u.kind].machine).length >= SIEGE.full, text: 'Avete uomini a sufficienza per un assedio: selezionateli e scegliete “Accerchia”. Chi resta senza pane si arrende.' },
  { id: 'notte', when: (g, me) => !!g.s.rules?.tactics && g.sky.dark > .3 && g.soldiers(me).length > 3, text: 'È notte: si vede e si tira meno lontano. Buon momento per sabotatori, riparazioni e sortite; un braciere fa luce.' },
  { id: 'pioggia', when: g => !!g.s.rules?.tactics && g.sky.rain > .5 && !g.sky.ice, text: 'Piove: gli incendi si spengono, le frecce colpiscono meno, macchine e cavalli rallentano.' },
  { id: 'galleria', when: (g, me) => heard(g, me).length > 0, text: 'Il catino trema: scavano sotto un muro. Toccate il catino o quel muro e mandate giù quattro uomini.' },
  { id: 'chiusa', when: (g, me) => g.s.buildings.some(b => b.kind === 'chiusa' && b.owner === me), text: 'La chiusa si apre una volta ogni settanta secondi: aspettate che il nemico sia in mezzo al campo.' },
  { id: 'gelo', when: g => g.sky.ice, text: 'L’inverno ha gelato i fossati: finché dura, ci si passa sopra. Dal riquadro di un fossato si rompe il ghiaccio.' },
  { id: 'viveri', when: (g, me) => g.s.units.some(u => u.owner === me && u.hungry), text: 'Truppe senza viveri: segnate col punto rosso. Una salmeria dall’officina le raggiunge da sola; un accampamento le sfama sul posto.' },
  { id: 'dottrina', when: (g, me) => !!g.s.rules?.tactics && !g.isBot(me) && !doctrineError(g, me), text: 'Potete scegliere una dottrina dal riquadro della rocca: una sola, per tutta la partita.' },
  { id: 'scale', when: (g, me) => g.owned(me).filter(b => b.kind === 'muro').length >= 6 && !g.owned(me).some(b => b.kind === 'scala'), text: 'Sulle mura si sale solo da una Scala: posatela accanto al muro, dal lato interno, o toccate il muro e premete “Scala”.' },
  { id: 'siniscalco', when: (g, me) => g.s.time > 150 && !g.s.quick && g.s.players[me].steward === undefined && !g.s.buildings.some(b => b.owner === me && b.kind === 'caserma'), text: 'Nella scheda Consigli c’è il siniscalco: acceso, costruisce da sé case, cibo e botteghe. A voi restano mura e soldati.' },
  { id: 'ordini', when: (g, me) => g.s.time > 200 && g.s.players[me].rules === undefined && g.s.buildings.some(b => b.owner === me && (b.kind === 'granaio' || b.kind === 'forno' || b.kind === 'taverna')), text: 'Granaio, forno, taverna e gli altri edifici prendono ordini: toccateli per razioni, limiti, feste e altro.' },
  { id: 'colonna', when: (g, me) => g.s.units.some(u => u.owner === me && u.march !== undefined), text: 'Un gruppo misto marcia unito, al passo del più lento. Chi ha fretta va mandato da solo.' },
  { id: 'porto', when: (g, me) => g.s.buildings.some(b => b.owner === me && b.kind === 'porto' && b.active), text: 'Toccate il porto: da lì parte la nave mercantile, e coi soldati vicini si sbarca sull’altra riva.' },
  { id: 'flotta', when: (g, me) => !!g.s.rules?.tactics && !!g.s.boats?.some(b => g.hostile(me, b.owner) && b.kind !== 'mercante'), text: 'Barche nemiche. Dal porto: la galea le caccia, il brulotto le incendia, la catena chiude l’imbocco.' },
  { id: 'incendio', when: (g, me) => g.s.buildings.some(b => b.owner === me && b.fire), text: 'Al fuoco! Le scintille volano sottovento da un tetto all’altro. Con un pozzo o una riva vicini i popolani corrono coi secchi: lasciate spazio tra le case.' },
  { id: 'squadra', when: (g, me) => g.s.buildings.some(b => b.owner === me && b.fire) && g.s.buildings.some(b => b.owner === me && b.kind === 'pozzo' && !b.up), text: 'Dal riquadro del pozzo si arma una squadra antincendio: tre uomini che accorrono per primi, anche da lontano.' },
  { id: 'borghi', when: (g, me) => gatherings(g, me).some(o => o.homes.length === 1 || o.homes.length === 2), text: 'Tre case attorno a una taverna, a una cappella o a un mercato fanno un borgo: più gente, più animo o più oro.' },
  { id: 'ospedale', when: (g, me) => (g.s.stats[me]?.lost ?? 0) >= 3 && !g.s.quick && !g.s.buildings.some(b => b.owner === me && b.kind === 'ospedale'), text: 'Chi cade non deve per forza morire: un Ospedale da campo (Popolo) manda i monaci a raccoglierlo, e dopo un po’ torna coi suoi gradi.' },
  { id: 'carovana', when: (g, me) => g.s.time > 200 && !g.s.quick && g.s.buildings.some(b => b.owner === me && b.kind === 'mercato' && b.active) && !g.s.units.some(u => u.owner === me && u.trip), text: 'Dal mercato si manda una carovana in un altro paese: torna con l’oro. Selezionate dei soldati e toccatela, e le faranno la scorta.' },
  { id: 'fiera', when: (g, me) => !!g.s.players[me].bazaar, text: 'È arrivato il mercante di stagione: toccate il ritrovo di quel borgo, resta poco più di un minuto.' },
  { id: 'briganti', when: (g, me) => !!g.s.dens?.length && g.owned(me).some(b => b.kind === 'mercato'), text: 'I briganti hanno un covo, e assaltano le carovane di tutti. Una locanda sulla strada le protegge; oppure battete la banda e prendetevi il bottino.' },
  { id: 'locanda', when: (g, me) => g.owned(me).some(b => b.kind === 'locanda' && b.active), text: 'La locanda è aperta: le carovane vostre e degli alleati ci si fermano a cambiare i cavalli. Rende di più se sta a metà strada.' },
  { id: 'casello', when: (g, me) => g.owned(me).some(b => b.kind === 'casello' && b.active), text: 'Il casello rende quanto la strada è sicura: dal suo riquadro mandate una pattuglia, tre soldati avanti e indietro.' },
  { id: 'capobanda', when: (g, me) => !!g.s.players[me].captive, text: 'Avete preso un capobanda: consegnatelo per la taglia, prendetelo con voi, o fatelo giurare di lasciare in pace i vostri carri.' },
  { id: 'covo', when: (g, me) => !!g.s.dens?.some(d => (d.robbed ?? 0) > 0) && g.owned(me).some(b => b.kind === 'mercato'), text: 'Toccate un covo: si vede chi lo comanda e quanto vale la sua testa. Oppure lo si paga, e deruba gli altri.' },
  { id: 'parola', when: (g, me) => !!g.s.players[me].word, text: 'La spia ha rubato la parola d’ordine. Col buio portate due uomini in silenzio vicino a una porta e scegliete «Dite la parola».' },
  { id: 'cani', when: (g, me) => (g.s.folk ?? []).some(f => f.dog && g.hostile(f.owner, me) && g.s.units.some(u => u.owner === me && u.sneak && Math.hypot(u.x - f.x, u.y - f.y) < 14)), text: 'Ci sono dei cani: sentono chi striscia anche al buio. «Carne ai cani», nel riquadro dei soldati, li distrae.' },
  { id: 'gara', when: (g, me) => !!g.s.players[me].bazaar && !g.s.players[me].bazaar!.played && g.soldiers(me).length > 3, text: 'Alla fiera c’è una gara, d’arco o di lotta. Dal ritrovo del borgo si sceglie il campione; le mosse le decidete voi.' },
  { id: 'notte', when: (g, me) => !!g.s.rules?.tactics && g.sky.dark > .45 && g.soldiers(me).length > 5 && g.s.time > 120, text: 'Col buio chi va a piedi può muoversi in silenzio: scegliete i soldati e «Passo silenzioso». Sotto un muro nemico lanciano i rampini.' },
  { id: 'torce', when: (g, me) => !!g.s.rules?.tactics && g.sky.dark > .45 && !g.s.players[me].lights && g.owned(me).filter(b => b.kind === 'muro').length > 5 && g.s.units.some(u => g.hostile(me, u.owner) && g.owned(me).some(b => b.kind === 'rocca' && Math.hypot(b.x - u.x, b.y - u.y) < 40)), text: 'Dalla rocca si accendono le torce sulle mura: di notte le sentinelle vedono e tirano più lontano, e nessuno striscia fin sotto.' },
  { id: 'faro', when: (g, me) => !!g.s.boats?.some(b => g.hostile(me, b.owner)) && g.s.buildings.some(b => b.owner === me && b.kind === 'porto') && !g.s.buildings.some(b => b.owner === me && b.kind === 'faro'), text: 'Un faro in riva avvista le navi nemiche e le brucia con la pece. Le torri vicine le colpiscono da più lontano.' },
  { id: 'campana', when: (g, me) => g.s.players[me].bell === undefined && (g.s.folk ?? []).some(f => f.owner === me && f.mode === 'fuga'), text: 'La gente scappa: «Campana», in alto o dalla rocca, chiude tutti al sicuro. Il lavoro si ferma, e dalle finestre piovono sassi.' },
  { id: 'incendiarie', when: (g, me) => !!g.s.rules?.tactics && g.s.units.some(u => u.owner === me && BOWS.includes(u.kind) && u.goal !== null && g.s.buildings.some(b => g.hostile(me, b.owner) && Math.hypot(b.x - u.x, b.y - u.y) < 14)), text: 'Agli arcieri si possono ordinare frecce incendiarie, dal riquadro dei selezionati: tetti, navi e macchine. Con la pioggia non prendono.' },
  { id: 'tegole', when: (g, me) => !!g.s.ruins?.some(r => r.owner === me && r.kind === 'casa'), text: 'Dal riquadro di una casa si rifanno i tetti di tegole, a una o a tutte: le scintille quasi sempre si spengono.' },
  { id: 'rudere', when: (g, me) => !!g.s.ruins?.some(r => r.owner === me), text: 'Di un edificio bruciato restano i muri neri. Toccate il rudere: rifare lì lo stesso edificio costa la metà.' },
  { id: 'rampini', when: (g, me) => !!g.s.boats?.some(b => b.owner === me && b.kind === 'guerra') && !!g.s.boats?.some(b => g.hostile(me, b.owner) && b.kind !== 'brulotto'), text: 'Dal porto, «All’abbordaggio»: le galee agganciano la barca nemica e chi vince la mischia se la prende, col carico.' },
  { id: 'vassallo', when: (g, me) => !!g.s.bots?.some(b => !g.s.players[b.p].out && oathError(g, me, b.p) === null), text: 'Un signore è alle strette. In Trattative può giurarvi fedeltà: tiene la rocca, paga la decima e combatte per voi.' },
  { id: 'cerchie', when: (g, me) => (g.s.players[me].rings ?? 0) > 1, text: 'Avete due cerchie di mura. Se cade quella di fuori, dalla rocca «Ripiegate» porta tutti nel cortile interno.' },
  { id: 'leghe', when: (g, me) => !!g.s.bots && allies(g, me).length > 0, text: 'Avete un alleato: dal menu, Trattative, si sceglie la rocca da assediare insieme.' },
  { id: 'breccia', when: g => !!g.s.rubble?.length, text: 'Un muro è crollato: dalla breccia si passa, piano. Una Porta o una Torre si possono mettere anche sopra un muro già in piedi.' },
]
let read: Set<string> | null = null
const known = () => {
  if (read) return read
  try { read = new Set(JSON.parse(localStorage.getItem(STORE) ?? '[]')) } catch { read = new Set() }
  return read
}
let open: Tip | null = null, owner: Game | null = null, next = 0
/** Il suggerimento da mostrare adesso, uno alla volta e mai di seguito. */
export function tip(g: Game, me: number): string | null {
  if (owner !== g) { owner = g; open = null; next = g.s.time + 5 }
  if (g.s.over) return null
  if (!open && g.s.time >= next) open = TIPS.find(t => !known().has(t.id) && t.when(g, me)) ?? null
  return open?.text ?? null
}
export function closeTip(g: Game) {
  if (!open) return
  known().add(open.id)
  open = null
  next = g.s.time + 15
  try { localStorage.setItem(STORE, JSON.stringify([...known()])) } catch { /* archivio non disponibile */ }
}
