/** Come rispondono i soldati quando li si sceglie o si dà loro un ordine. */
import { UKind, UNITS } from './data'

export type Crew = 'fante' | 'tiratore' | 'cavaliere' | 'macchinista' | 'ombra'
export type Call = 'scelto' | 'marcia' | 'attacco' | 'mura' | 'ronda' | 'fermo' | 'no' | 'scavo'

const CREW: Partial<Record<UKind, Crew>> = {
  arciere: 'tiratore', balestriere: 'tiratore', arcierecavallo: 'cavaliere', cavaliere: 'cavaliere', esploratore: 'cavaliere', signore: 'cavaliere',
  scalatore: 'ombra', sabotatore: 'ombra', medico: 'ombra', giannizzero: 'tiratore', sipahi: 'cavaliere', keshik: 'cavaliere', nomade: 'cavaliere', geniere: 'macchinista',
}
export const crewOf = (k: UKind): Crew => CREW[k] ?? (UNITS[k].machine ? 'macchinista' : 'fante')

export const REPLIES: Record<Crew, Record<Call, string[]>> = {
  fante: {
    scelto: ['Agli ordini!', 'Scudo pronto, capo.', 'Chi devo colpire?'], marcia: ['In marcia!', 'Un passo alla volta. Andiamo.', 'I miei stivali vi ringraziano.'],
    attacco: ['Addosso!', 'Rompiamo loro le ossa!', 'Spalla a spalla, avanti!'], mura: ['Saliamo sulle mura!'], ronda: ['Giriamo in tondo, va bene.'],
    fermo: ['Fermi qui!'], no: ['Di lì non si passa.'], scavo: ['Passatemi la pala.'],
  },
  tiratore: {
    scelto: ['La corda è tesa.', 'Ditemi dove mirare.', 'Occhio fermo, mano pronta.'], marcia: ['Ci spostiamo.', 'Leggeri e svelti!', 'Cerco un punto con buona vista.'],
    attacco: ['Incoccate!', 'Li vedo. Sono già caduti, ma non lo sanno.', 'Frecce al vento!'], mura: ['Dall’alto si mira meglio!'], ronda: ['Occhi aperti, si gira.'],
    fermo: ['Restiamo qui, archi bassi.'], no: ['Lì non ci arrivo, signore.'], scavo: ['Scavare? Io? E sia.'],
  },
  cavaliere: {
    scelto: ['La mia spada è vostra.', 'Il cavallo scalpita, mio signore.', 'Comandate.'], marcia: ['Al galoppo!', 'In sella, si parte!', 'Il vento ci invidia.'],
    attacco: ['Carica!', 'Lance basse! Travolgeteli!', 'Per l’onore, e per il castello!'], mura: ['A piedi, sulle mura? Come desiderate.'], ronda: ['Terremo la strada sgombra.'],
    fermo: ['Buono, bello. Fermo.'], no: ['Nemmeno il mio cavallo salta tanto.'], scavo: ['Un cavaliere con la pala. Dio mi perdoni.'],
  },
  macchinista: {
    scelto: ['Ingranata e pronta!', 'Attenti alle dita, qui.', 'Che cosa buttiamo giù?'], marcia: ['Spingete, ragazzi!', 'Piano con le ruote!', 'Pesa, ma arriva.'],
    attacco: ['Tendete le funi!', 'Fuoco alle mura!', 'Questa la sentiranno fino al mare!'], mura: ['Sulle mura? Con questa? No davvero.'], ronda: ['Avanti e indietro, come i buoi.'],
    fermo: ['Bloccate le ruote!'], no: ['Lì si impantana tutto.'], scavo: ['Puntellate bene, o ci crolla in testa.'],
  },
  ombra: {
    scelto: ['Non mi avete visto.', 'Parlate piano.', 'Sono già dietro di voi.'], marcia: ['Vado, e nessuno mi sente.', 'Passo dai tetti.', 'Seguite l’ombra.'],
    attacco: ['Non se ne accorgeranno.', 'Un attimo, e sarà silenzio.', 'Tocca a noi.'], mura: ['Un muro è solo una scala timida.'], ronda: ['Terrò d’occhio tutti. Anche voi.'],
    fermo: ['Mi fermo. Non fate rumore.'], no: ['Di lì non passa nemmeno un gatto.'], scavo: ['Sottoterra ci si trova bene.'],
  },
}
let count = 0
/** Una risposta adatta, a turno: due di fila non sono mai uguali. */
export const reply = (k: UKind, call: Call) => { const all = REPLIES[crewOf(k)][call]; return all[count++ % all.length] }
