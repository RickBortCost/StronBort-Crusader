/** Le stesse battaglie dalla parte di chi nella campagna sta di fronte. Chi difende vince se regge; la storia, di solito, andò diversamente. */
import type { LordId, People, UKind } from './data'

export interface Side {
  name: string; /** Chi siete. */ you: string; brief: string
  /** Che cosa toccò davvero a quella parte. */ truth: string
  lords: LordId[]; force?: number[]; wait?: number[]
  /** Si parte dentro il castello di quel signore, e si regge per tanti secondi. */ stronghold?: LordId; stand?: number
  /** Le mura avversarie sono già in piedi. */ walled?: boolean
  people?: People; army: Partial<Record<UKind, number>>
}
/** Per numero di missione. */
export const OTHERS: Record<number, Side> = {
  6: { name: 'Dentro le mura di Bari', you: 'il catepano di Bisanzio', brief: 'Tenete la città per venti minuti: se la flotta arriva in tempo, Bari resta greca.', lords: ['corvo'], force: [1.3], stronghold: 'ferro', stand: 1200,
    army: { arciere: 8, balestriere: 4, picchiere: 6 }, truth: 'Nel 1071 una flotta di soccorso arrivò davvero, ma i Normanni la dispersero di notte davanti al porto. Bari si arrese ad aprile.' },
  9: { name: 'Dentro Antiochia', you: 'Yaghi-Siyan, emiro di Antiochia', brief: 'Reggete venti minuti: l’esercito di Mosul è in marcia per soccorrervi.', lords: ['ferro'], force: [1.2], stronghold: 'visir', stand: 1200,
    army: { arciere: 10, spadaccino: 4, picchiere: 4 }, truth: 'I soccorsi di Kerbogha arrivarono due giorni dopo la caduta. Yaghi-Siyan fuggì dalla città quella notte e morì sulla strada.' },
  11: { name: 'Il campo del Barbarossa', you: 'l’imperatore Federico', brief: 'La chiamano città di paglia, ma ha un fossato profondo: prendetela prima che la guerra vi logori.', lords: ['cenere'], force: [.9], walled: true,
    army: { cavaliere: 6, lanciere: 8, arciere: 6, geniere: 2 }, truth: 'Federico fece scavare perfino una galleria sotto le mura. Gli assediati la scoprirono, e nell’aprile del 1175 l’imperatore bruciò il campo e se ne andò.' },
  14: { name: 'La guarnigione di Acri', you: 'Qaraqush, comandante di Acri', brief: 'Reggete venti minuti dietro le mura, finché Saladino non rompe il cerchio.', lords: ['ferro', 'volpe'], force: [.9, .7], wait: [0, 300], stronghold: 'visir', stand: 1200,
    army: { arciere: 8, balestriere: 4, spadaccino: 4, geniere: 2 }, truth: 'La guarnigione comunicava con Saladino per mezzo di nuotatori e colombi. Si arrese nel luglio del 1191; Qaraqush fu preso prigioniero, e poi riscattato.' },
  15: { name: 'L’ultimo di Château Gaillard', you: 'Ruggero di Lacy, castellano di re Giovanni', brief: 'Nessuno verrà in aiuto. Tenete il castello per venti minuti, e attenti a chi scava.', lords: ['ferro'], force: [1.3], stronghold: 'ferro', stand: 1200,
    army: { balestriere: 8, picchiere: 6, geniere: 2 }, truth: 'Ruggero di Lacy resistette per mesi, e lo presero mentre ancora combatteva. Filippo Augusto, si racconta, gli concesse una prigionia onorevole.' },
  22: { name: 'La colonna del duca', you: 'il duca Leopoldo d’Austria', brief: 'La valle è stretta e i cavalieri sono molti: apritevi la strada fino alla loro rocca.', lords: ['fango'], force: [2],
    army: { cavaliere: 10, spadaccino: 6, balestriere: 4 }, truth: 'Il cronista Giovanni di Winterthur, allora ragazzo, vide tornare il duca: scrisse che sembrava mezzo morto dal dolore.' },
  24: { name: 'Alì Pascià nella valle', you: 'Alì Pascià', brief: 'Il bosco è troppo silenzioso. Mandate avanti chi vede lontano, poi abbattete la loro rocca.', lords: ['corvo'], force: [1.3], people: 'ottomani',
    army: { sipahi: 6, azap: 8, giannizzero: 6 }, truth: 'Alì Pascià perse migliaia di uomini, ma salvò la vita e la carriera: negli anni seguenti comandò ancora.' },
  25: { name: 'Il sultano davanti a Croia', you: 'il sultano Murad II', brief: 'La rocca sta su una rupe, e Scanderbeg è là fuori. Aprite le mura prima dell’autunno.', lords: ['ferro'], force: [1.1], walled: true, people: 'ottomani',
    army: { giannizzero: 8, azap: 8, sipahi: 4, catapulta: 1 }, truth: 'Murad tolse l’assedio a ottobre, prima delle nevi. Morì pochi mesi dopo, ad Adrianopoli.' },
}
export const hasOther = (i: number) => Object.hasOwn(OTHERS, i)
