/** A cosa serve ogni edificio: per l'enciclopedia, i pulsanti e il posizionamento. */
import type { BKind } from './data'

export const HOUSES: Partial<Record<BKind, string>> = {
  rocca: 'Il cuore del regno: se cade, è finita. Da qui tasse, mercenari, dottrina e piante.', casa: 'Sei abitanti in più, e due popolani che girano per il borgo. Col tetto di tegole prende fuoco di rado.',
  boscaiolo: 'Va accanto al bosco. Il legno serve a tutto: è il primo da costruire.', cava: 'Va accanto alla roccia. La pietra diventa mura e torri.',
  orto: 'Pane subito, senza lavorazione: buono per cominciare.', fattoria: 'Grano, da portare al mulino.', mulino: 'Macina il grano in farina: uno regge più fattorie. In riva a un’acqua grande gira con la ruota e macina il doppio.',
  forno: 'La farina diventa molto più pane di quanto ne dia un orto.', miniera: 'Va accanto alla roccia. Il ferro serve al fabbro.', arcaio: 'Un arco per ogni arciere o balestriere.',
  lanciaio: 'Una lancia per ogni lanciere o picchiere.', fabbro: 'Le spade di spadaccini e cavalieri, dal ferro.', mercato: 'Compra e vende, e manda carovane negli altri paesi: salva chi ha troppo di una cosa e niente di un’altra.',
  caserma: 'Recluta la fanteria e la cavalleria. Le reclute vanno al campo di Marte.', officina: 'Macchine d’assedio, genieri e salmerie: chiedono più abitanti.', campo: 'Dove si raduna l’esercito.',
  taverna: 'Alza l’animo e consuma pane. Da qui partono le spie.', cappella: 'Alza l’animo, senza consumi.', giardino: 'Alza l’animo, ma si lavora un poco meno.', gogna: 'Si lavora di più, ma l’animo scende.',
  prigione: 'Chi combatte in mischia fa prigionieri: lavorano, si riscattano o si accolgono.', granaio: 'Sotto assedio il pane dura di più.',
  scala: 'L’unica via per salire sulle mura: va accanto a un muro o a una torre, coi piedi liberi. Più scale, meno fila.',
  muro: 'I soldati ci salgono dalle scale e tirano più lontano. Si traccia trascinando. Merli e beccatelli lo rinforzano, fino all’80% in più.', torre: 'Più alta del muro: gittata maggiore e posto per una balista. Si rinforza con merli e beccatelli.', porta: 'I vostri passano, gli altri no. Tiene olio bollente e massi. Si rinforza con merli e beccatelli.',
  fossato: 'Pieno d’acqua, il nemico deve colmarlo di fascine per passare; asciutto, chi è a piedi si cala tra i pali. Prende l’acqua da un fiume, da un lago o da un pozzo.', ponte: 'Sul fossato, davanti alla porta. Si alza da solo quando arriva il nemico, o con un doppio tocco.', pozzo: 'Riempie d’acqua il fossato, entro due caselle: sessanta caselle ciascuno. Vicino a un pozzo gli incendi durano la metà.', pece: 'Invisibile al nemico: con un tiratore vicino prende fuoco sotto i suoi piedi.',
  chiusa: 'Su un tratto di fossato pieno. Aperta, allaga il campo davanti alle mura: chi c’è in mezzo arranca e le gallerie crollano; intanto il fossato lì accanto resta basso.',
  catino: 'L’acqua trema quando qualcuno scava: scopre le gallerie nemiche entro undici passi, e i vostri possono scendere a fermarle.',
  porto: 'Va in riva a un fiume, a un lago grande o al mare. Pesca, e il pesce arriva anche sotto assedio; manda navi mercantili e sbarca i soldati sull’altra riva.',
  cantiere: 'In riva alla stessa acqua del porto. Rifà in fretta scafi e uomini delle galee, ne fa armare due in più e le migliora: ferro, remi, balista doppia, pelli bagnate.',
  faro: 'In riva. Vede le navi da lontano, le brucia con la pece, guida i vostri mercanti e allunga il tiro delle torri vicine.',
  ospedale: 'Chi cade entro trentadue caselle spesso è solo ferito: i monaci lo portano dentro, e dopo un po’ torna in servizio coi suoi gradi.',
  locanda: 'A mezza strada fra il mercato e dove vanno le carovane: cambiano i cavalli, vanno più svelte e rendono di più. Lì attorno i briganti non osano.',
  casello: 'Sulla strada, lontano dalle rocche: i viandanti pagano, e le carovane straniere pure. Più la strada è sicura più rende: mandateci una pattuglia.',
  cacciatore: 'Va accanto al bosco. Due cacciatori inseguono cervi e cinghiali fino a trenta caselle e portano carne e pelli, anche d’inverno. Più il bosco è battuto, meno selvaggina resta.',
  canile: 'Due cani girano attorno alle mura e sentono chi striscia, anche senza torce. Una spia con un pezzo di carne li inganna.',
  palizzata: 'Ferma il nemico con poco legno, ma brucia e non ci si sale.', pali: 'Fermano e feriscono la cavalleria; a piedi si passa.', trappola: 'Il nemico non la vede, se non la scopre un esploratore.',
  braciere: 'Gli arcieri vicini tirano frecce di fuoco, e la notte si vede meglio.', stendardo: 'Coraggio a chi è vicino. Sguarnito, il nemico lo prende.', tenda: 'Lontano da casa: chi è vicino mangia, riposa e guarisce, e chi cade lì attorno può essere solo ferito.',
}
