/** A cosa serve ogni edificio: per l'enciclopedia, i pulsanti e il posizionamento. */
import type { BKind } from './data'

export const HOUSES: Partial<Record<BKind, string>> = {
  rocca: 'Il cuore del regno: se cade, è finita. Da qui tasse, mercenari, dottrina e piante.', casa: 'Sei abitanti in più, e due popolani che girano per il borgo.',
  boscaiolo: 'Va accanto al bosco. Il legno serve a tutto: è il primo da costruire.', cava: 'Va accanto alla roccia. La pietra diventa mura e torri.',
  orto: 'Pane subito, senza lavorazione: buono per cominciare.', fattoria: 'Grano, da portare al mulino.', mulino: 'Macina il grano in farina: uno regge più fattorie.',
  forno: 'La farina diventa molto più pane di quanto ne dia un orto.', miniera: 'Va accanto alla roccia. Il ferro serve al fabbro.', arcaio: 'Un arco per ogni arciere o balestriere.',
  lanciaio: 'Una lancia per ogni lanciere o picchiere.', fabbro: 'Le spade di spadaccini e cavalieri, dal ferro.', mercato: 'Compra e vende: salva chi ha troppo di una cosa e niente di un’altra.',
  caserma: 'Recluta la fanteria e la cavalleria. Le reclute vanno al campo di Marte.', officina: 'Macchine d’assedio, genieri e salmerie: chiedono più abitanti.', campo: 'Dove si raduna l’esercito.',
  taverna: 'Alza l’animo e consuma pane. Da qui partono le spie.', cappella: 'Alza l’animo, senza consumi.', giardino: 'Alza l’animo, ma si lavora un poco meno.', gogna: 'Si lavora di più, ma l’animo scende.',
  prigione: 'Chi combatte in mischia fa prigionieri: lavorano, si riscattano o si accolgono.', granaio: 'Sotto assedio il pane dura di più.',
  scala: 'L’unica via per salire sulle mura: va accanto a un muro o a una torre, coi piedi liberi. Più scale, meno fila.',
  muro: 'I soldati ci salgono dalle scale e tirano più lontano. Si traccia trascinando. Merli e beccatelli lo rinforzano, fino all’80% in più.', torre: 'Più alta del muro: gittata maggiore e posto per una balista. Si rinforza con merli e beccatelli.', porta: 'I vostri passano, gli altri no. Tiene olio bollente e massi. Si rinforza con merli e beccatelli.',
  fossato: 'Il nemico deve riempirlo per passare; col gelo lo si attraversa, se non si rompe il ghiaccio.', ponte: 'Si alza e si abbassa: sul fossato, davanti alla porta.', pece: 'Invisibile al nemico: con un tiratore vicino prende fuoco sotto i suoi piedi.',
  palizzata: 'Ferma il nemico con poco legno, ma brucia e non ci si sale.', pali: 'Fermano e feriscono la cavalleria; a piedi si passa.', trappola: 'Il nemico non la vede, se non la scopre un esploratore.',
  braciere: 'Gli arcieri vicini tirano frecce di fuoco, e la notte si vede meglio.', stendardo: 'Coraggio a chi è vicino. Sguarnito, il nemico lo prende.', tenda: 'Lontano da casa: chi è vicino mangia, riposa e guarisce.',
}
