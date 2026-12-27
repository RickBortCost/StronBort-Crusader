/** Guide passo passo: quella breve della prima missione e l'addestramento completo. */
import type { BKind } from './data'
import { LORD, UNITS } from './data'
import { HILL } from './climate'
import type { Game } from './game'

/** Cosa può sapere un passo oltre allo stato della partita. */
export interface Seen { moved: number; picked: number; /** Il signore è tra i selezionati. */ lord: boolean; /** Il braciere dei comandi è aperto (o non c'è: sul computer). */ fan?: boolean; /** La scheda dei consigli è aperta. */ counsel?: boolean }
/** `tab` e `tool`: i pulsanti da evidenziare. */
export interface Step { text: string; tab?: string; tool?: string; /** Si evidenzia il braciere. */ fan?: boolean; /** Per quanti secondi resta almeno in vista. */ least?: number; done: (g: Game, seen: Seen) => boolean }

const mine = (g: Game, kind: BKind) => g.s.buildings.filter(b => b.kind === kind && b.owner === 0)
const has = (kind: BKind, n = 1) => (g: Game) => mine(g, kind).length >= n
const troops = (g: Game) => g.soldiers(0).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore')

const LOOK: Step = { text: 'Guardatevi intorno: trascinate con il destro (sul telefono, con un dito) o usate WASD.', done: (_, s) => s.moved > 250 }

const FIRST: Step[] = [
  LOOK,
  { text: 'Risorse → Boscaiolo: costruitelo vicino al bosco. Dà legno.', tab: 'risorse', tool: 'boscaiolo', done: has('boscaiolo') },
  { text: 'Cibo → Orto: senza pane la gente se ne va.', tab: 'cibo', tool: 'orto', done: has('orto', 2) },
  { text: 'Popolo → Casa: ogni casa ospita sei abitanti.', tab: 'popolo', tool: 'casa', done: has('casa') },
  { text: 'Toccate la rocca (la casa grande con la bandiera) per regolare le tasse: più tasse, meno animo.', done: g => g.s.players[0].tax !== 1 },
  { text: 'Ancora case e orti, finché i traguardi in alto sono pieni.', done: g => g.s.players[0].pop >= 20 && g.s.players[0].res.pane >= 120 },
]

/** La prima partita: cinque minuti, dal primo ceppo al primo scontro. */
const INTRO: Step[] = [
  LOOK,
  { text: 'Il braciere, a destra, custodisce i comandi: toccatelo e si aprono. Un altro tocco li richiude.', fan: true, done: (_, s) => !!s.fan },
  { text: 'Scheda Consigli: dice sempre che cosa serve adesso, e perché. In rosso, le urgenze.', tab: 'consigli', least: 5, done: (_, s) => !!s.counsel },
  { text: 'Il primo consiglio è il Boscaiolo: toccatelo, scegliete un posto accanto al bosco e confermate.', tab: 'consigli', done: has('boscaiolo') },
  { text: 'Ora il pane: due Orti. Li trovate tra i Consigli o nella scheda Cibo.', tab: 'cibo', tool: 'orto', done: has('orto', 2) },
  { text: 'Una Casa porta altri abitanti: sono loro a lavorare e a combattere. Scheda Popolo.', tab: 'popolo', tool: 'casa', done: has('casa') },
  { text: 'Esercito → Caserma: da lì escono i soldati.', tab: 'esercito', tool: 'caserma', done: has('caserma') },
  { text: 'Reclutate tre soldati, dalla scheda Esercito o toccando la caserma.', tab: 'esercito', done: g => troops(g).length >= 3 },
  { text: 'Selezionateli con Esercito → Tutti, poi toccate il terreno davanti alla rocca: vi si schierano.', tab: 'esercito', done: (g, s) => s.picked > 0 && troops(g).some(u => u.goal !== null) },
  { text: 'Seguite i Consigli e rinforzatevi: qualcuno verrà a mettervi alla prova.', tab: 'consigli', least: 5, done: g => raiders(g) },
  { text: 'Razziatori! Selezionate i soldati e toccate un nemico: lo attaccano. Difendete la rocca.', tab: 'esercito', done: g => !!g.s.over },
]
const raiders = (g: Game) => g.s.units.some(u => g.hostile(0, u.owner))

const FULL: Step[] = [
  LOOK,
  { text: 'Legno: Risorse → Boscaiolo, accanto al bosco.', tab: 'risorse', tool: 'boscaiolo', done: has('boscaiolo') },
  { text: 'Pietra: Risorse → Cava, accanto alla roccia. Servirà per le mura.', tab: 'risorse', tool: 'cava', done: has('cava') },
  { text: 'Pane: Cibo → Orto, due. Senza pane la gente se ne va.', tab: 'cibo', tool: 'orto', done: has('orto', 2) },
  { text: 'Braccia: Popolo → Casa, due. Operai e soldati vengono dagli abitanti.', tab: 'popolo', tool: 'casa', done: has('casa', 2) },
  { text: 'Tasse: toccate la rocca e cambiatele. Con animo sotto 50 non arriva più nessuno.', done: g => g.s.players[0].tax !== 1 },
  { text: 'Esercito → Caserma: da lì escono i soldati.', tab: 'esercito', tool: 'caserma', done: has('caserma') },
  { text: 'Reclutate quattro soldati: aprite la caserma o usate la scheda Esercito. Si schierano al campo di Marte.', tab: 'esercito', done: g => troops(g).length >= 4 },
  { text: 'Selezionateli: riquadro col sinistro, oppure Esercito → Tutti. Un clic destro (o un tocco) li manda dove volete.', tab: 'esercito',
    done: (g, s) => s.picked > 0 && troops(g).some(u => u.goal !== null) },
  { text: 'Difesa: Castello → Muro. Tracciatene almeno sei trascinando, poi una Porta: da lì passano solo i vostri.', tab: 'castello', tool: 'muro',
    done: g => mine(g, 'muro').length >= 6 && mine(g, 'porta').length >= 1 },
  { text: 'Castello → Scala: posatela accanto al muro, dal lato interno. Sulle mura si sale solo da lì.', tab: 'castello', tool: 'scala', done: g => mine(g, 'scala').length >= 1 },
  { text: 'Mandate un soldato sul muro: seleziona e clic destro sul muro. Lassù si tira più lontano e si è riparati.', done: g => troops(g).some(u => g.occ.get(u.tile)?.kind === 'muro') },
  { text: 'Macchine → Officina, poi una Catapulta: apre brecce nelle mura.', tab: 'macchine', tool: 'officina', done: g => g.soldiers(0).some(u => u.kind === 'catapulta') },
  { text: 'Radunate dieci soldati. Le armi si forgiano da arcaio, lanciaio e fabbro (scheda Risorse), o si comprano al mercato.', tab: 'risorse', done: g => troops(g).length >= 10 },
  { text: 'All’attacco: selezionate tutti e ordinate di attaccare la rocca nemica, a destra sulla minimappa. Le macchine nemiche danneggiate, raggiunte in mischia, passano a voi.',
    done: g => !!g.s.over },
]

const lordOf = (g: Game) => g.soldiers(0).find(u => u.kind === 'signore')
/** Seconda lezione: signore, luoghi contesi, trattative e assedio. */
const SIEGE_LESSON: Step[] = [
  { text: 'Il vostro signore è il cavaliere con la corona, accanto alla rocca: selezionatelo (tasto C, o un tocco).', done: (_, s) => s.lord },
  { text: 'Chi combatte vicino a lui è più forte e ha meno paura. Portatelo in mezzo ai soldati, al campo di Marte.', done: g => { const l = lordOf(g); return !!l && troops(g).filter(u => Math.hypot(u.x - l.x, u.y - l.y) < LORD.aura).length >= 6 } },
  { text: 'I quadrati bianchi sulla minimappa sono luoghi contesi. Mandate tre uomini al più vicino e teneteli lì dieci secondi: poi rende da solo.', done: g => !!g.s.sites?.some(w => w.owner === 0) },
  { text: 'Toccate la rocca e assoldate un mercenario: arriva subito, ma vuole la paga.', done: g => g.s.units.some(u => u.owner === 0 && u.hired) },
  { text: 'Menu → Trattative: offrite un tributo al Barone. In tregua non ci si può attaccare.', done: g => !!g.s.pacts?.length || !!g.s.players[1].grudge?.length },
  { text: 'Menu → Trattative: rompete la tregua. L’animo cala e lui non si fiderà più: in una partita vera, pensateci.', done: g => !g.s.pacts?.length && !!g.s.players[1].grudge?.length },
  { text: 'Esercito → Tutti, poi “Accerchia”: gli uomini si dispongono in cerchio attorno alla rocca nemica. Ne servono tredici; se qualcuno cade, premete di nuovo.', tab: 'esercito', done: g => g.s.players[1].siege !== undefined },
  { text: 'È chiuso dentro: campi e carovane fermi. Restate in cerchio finché il pane finisce, poi accettate la resa nel riquadro a sinistra. O assalite.', done: g => !!g.s.over },
]

/** Con cosa si comincia la terza lezione. */
export const THIRD_ARMY = { spadaccino: 8, arciere: 8, picchiere: 6, geniere: 4 }
const foe = (g: Game) => g.s.players.findIndex((_, p) => g.foes(0, p))
/** Terza lezione: l'arte della guerra. */
const ART: Step[] = [
  { text: 'Servono una caserma e un’officina (schede Esercito e Macchine): costruitele.', tab: 'esercito', tool: 'caserma', done: g => has('caserma')(g) && has('officina')(g) },
  { text: 'Toccate la rocca e scegliete una dottrina. Se ne ha una sola per tutta la partita: Assedio rende più forti le macchine.', done: g => !!g.s.players[0].doctrine },
  { text: 'Le colline hanno il bordo chiaro quando avete uomini selezionati. Mandatene qualcuno in cima: un triangolo dorato dice che tira e vede più lontano.', done: g => troops(g).some(u => g.relief?.[u.tile] === HILL) },
  { text: 'Mandate tre uomini nel bosco e lasciateli fermi: con l’albero verde accanto sono nascosti, il nemico li scopre solo da vicino.', done: g => troops(g).filter(u => g.hidden(u, foe(g))).length >= 3 },
  { text: 'Lontano da casa gli uomini hanno fame (punto rosso) e si stancano (punto giallo). Esercito → Accampamento: piantatene uno verso il nemico.', tab: 'esercito', tool: 'tenda', done: has('tenda') },
  { text: 'Popolo → Taverna: è da lì che partono le spie. Quando è in piedi, Menu → Trattative: mandatene una dal Barone. Al ritorno saprete quanti uomini e quanto pane ha.', done: g => !!g.s.players[0].spy || !!g.s.players[0].news || g.s.players[0].spyBack !== undefined },
  { text: 'Portate tutti davanti alle mura del Barone, fuori tiro. Poi selezionate un geniere, premete Mina e toccate il muro.', done: g => g.s.units.some(u => u.owner === 0 && u.dig) || !!g.s.stats[0].mines },
  { text: 'La galleria richiede trenta secondi: tenete il geniere al sicuro. La terra smossa mostra a che punto è.', done: g => !!g.s.stats[0].mines },
  { text: 'La breccia è aperta e per ora nessuno può rialzare il muro: ci siete troppo vicini. Dentro tutti insieme, fino alla rocca.', done: g => !!g.s.over },
]

/** Quarta lezione: ordini agli edifici, feste, prigionieri, manovre e duelli. */
export const FOURTH_ARMY = { spadaccino: 6, lanciere: 6, cavaliere: 8 }
/** Il borgo già in piedi, coi magazzini pieni e due prigionieri. */
export function furnish(g: Game) {
  g.s.lesson = 4
  const me = g.s.players[0], keep = mine(g, 'rocca')[0]
  const fill = () => { for (const r of Object.keys(me.res) as (keyof typeof me.res)[]) me.res[r] = Math.max(me.res[r], 500) }
  let turn = 0
  for (const kind of ['granaio', 'taverna', 'prigione', 'casa', 'casa', 'orto', 'orto', 'casa', 'cappella'] as BKind[]) for (; turn < 400; turn++) {
    const a = turn * 2.4, r = 5 + Math.sqrt(turn) * .9
    fill()
    if (!g.command(0, { k: 'build', kind, x: Math.round(keep.x + 1 + Math.cos(a) * r), y: Math.round(keep.y + 1 + Math.sin(a) * r) })) { turn += 3; break }
  }
  me.pop = 24; me.prisoners = 2
  delete me.recent
}
const RULING: Step[] = [
  { text: 'Agli edifici si danno ordini. Toccate il granaio e, tra le Regole, scegliete razioni Doppie: più pane, più animo.', done: g => g.s.players[0].rules?.razioni === 3 },
  { text: 'Tutte le regole stanno anche in una schermata sola: Rapporto → Governo. Apritela e mettete una scorta intoccabile, per i giorni d’assedio.', done: g => !!g.s.players[0].rules?.scorta },
  { text: 'Toccate la taverna e, tra le Azioni, date un Banchetto. La gente si raduna attorno alla tavolata e l’animo sale.', done: g => !!g.s.players[0].feast || !!g.s.players[0].feastBack },
  { text: 'In prigione ci sono due uomini. Accoglierli dà abitanti e buona fama; giustiziarne uno in piazza infiamma i vostri e spaventa il nemico, ma vi rende più temuto che amato. A voi la scelta.', done: g => (g.s.players[0].prisoners ?? 0) < 2 },
  { text: 'Toccate la rocca: in alto c’è la vostra fama. Il giusto ottiene tregue e nuovi abitanti, il crudele tributi e paura.', least: 9, done: () => true },
  { text: 'Le manovre. Selezionate i cavalieri, portateli in vista degli uomini del Barone e premete Carica (tasto M): il primo urto travolge chi non ha picche.', tab: 'esercito', done: g => g.s.units.some(u => u.owner === 0 && u.drill) },
  { text: 'Il duello. Portate il signore vicino alle mura del Barone e, dal riquadro dell’esercito, sfidatelo: può accettare o vergognarsi davanti ai suoi.', done: g => !!g.s.duel || g.s.players[0].duelBack !== undefined },
  { text: 'Sapete governare e farvi rispettare. Finite l’opera: tutti alla rocca del Barone.', tab: 'esercito', done: g => !!g.s.over },
]

let steps: Step[] = FIRST, step = 0, moved = 0, since = 0, owner: Game | null = null
export function startTutorial(g: Game) { owner = g; step = 0; moved = 0; since = g.s.time; steps = !g.s.training ? FIRST : g.s.lesson === 4 ? RULING : g.s.mode === 'solo' ? INTRO : g.s.rules?.tactics ? ART : g.s.rules?.war ? SIEGE_LESSON : FULL }
export function stopTutorial() { owner = null }
export const tutorialMoved = (d: number) => { moved += d }

/** Il passo da mostrare, o null. */
export function tutorial(g: Game, picked: number, lord = false, more: Pick<Seen, 'fan' | 'counsel'> = {}): { text: string; step: Step } | null {
  if (g !== owner || g.s.over) return null
  while (step < steps.length && g.s.time - since >= (steps[step].least ?? 0) && steps[step].done(g, { moved, picked, lord, ...more })) { step++; since = g.s.time }
  return step < steps.length ? { text: `${step + 1}/${steps.length} · ${steps[step].text}`, step: steps[step] } : null
}
