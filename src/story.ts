/** La storia della campagna: chi parla prima e dopo ogni missione. Le battute sono incise da tools/voci.py. */
import { LORDS, LordId } from './data'

export type Teller = LordId | 'siniscalco'
export const tellerName = (w: Teller) => w === 'siniscalco' ? 'Oddo, il siniscalco' : LORDS[w].name
export type Line = [Teller, string]
export interface Tale { before: Line[]; after: Line[] }

export const STORY: Tale[] = [
  { before: [['siniscalco', 'Il grande braciere è spento da tre inverni, e con lui il regno.'], ['siniscalco', 'Vostro padre cominciò con quattro case e un boscaiolo. Faremo lo stesso.']],
    after: [['siniscalco', 'Sentite? Di nuovo voci in piazza. Era ora.']] },
  { before: [['siniscalco', 'La gente è tornata, e la gente mangia.'], ['siniscalco', 'Ci serve farina vera. Gli orti da soli non bastano per l’inverno.']],
    after: [['siniscalco', 'Granai pieni. Adesso qualcuno vorrà svuotarli.']] },
  { before: [['siniscalco', 'Fumo a oriente. Razziatori: hanno sentito l’odore del pane.'], ['siniscalco', 'Non sono soldati. Ma sono tanti.']],
    after: [['siniscalco', 'Uno di loro portava monete nuove. Qualcuno li ha pagati.']] },
  { before: [['fango', 'Chi ha riacceso quel fuoco? Mi rovina il tramonto!'], ['siniscalco', 'Il Barone ha un muro solo, e lo guarda sempre dalla stessa parte.']],
    after: [['fango', 'E va bene, tenetevi la palude. Tanto era umida.']] },
  { before: [['siniscalco', 'Con le lance si resiste. Con le spade si decide.'], ['siniscalco', 'Il vecchio fabbro è ancora vivo. Dategli del ferro.']],
    after: [['siniscalco', 'Dieci lame. L’ultima l’ha firmata, come ai tempi di vostro padre.']] },
  { before: [['siniscalco', 'I mercanti del sud fanno credito solo a chi non ne ha bisogno.'], ['siniscalco', 'Riempiamo le casse, e ci ascolteranno.']],
    after: [['siniscalco', 'Un certo Mastro Volpe si offre di custodirci l’oro. Gentile, troppo gentile.']] },
  { before: [['ferro', 'Vostro padre bussò a queste mura per un anno. Poi tornò a casa.'], ['siniscalco', 'Bussò con le lance. Noi porteremo le macchine.']],
    after: [['ferro', 'Avete fatto quello che lui non poté. Vi rispetto, e per ora basta.']] },
  { before: [['corvo', 'Che bel fuoco. Si vede da lontano. Anche di notte.'], ['siniscalco', 'Arriverà a cavallo e arriverà presto. Picche e pali, mio signore.']],
    after: [['corvo', 'Mi avevano detto che eravate deboli. Dovrò parlare con chi me l’ha detto.']] },
  { before: [['visir', 'Ho visto spegnersi molti fuochi, ragazzo. Il vostro è solo il più recente.'], ['siniscalco', 'Ha tempo, oro e trabucchi. Noi non possiamo dargli il tempo.']],
    after: [['visir', 'La sabbia si è mossa. Ne prendo atto.']] },
  { before: [['siniscalco', 'Troppi nemici sanno dove colpirci. Qualcuno parla.'], ['siniscalco', 'Prendetene di vivi. Da morti non rispondono.']],
    after: [['siniscalco', 'Ripetono tutti lo stesso nome, e poi tacciono: la Volpe.']] },
  { before: [['ferro', 'Il fiume è il confine. Lo era per vostro padre, lo sarà per voi.'], ['siniscalco', 'Due guadi. Uno per difenderci, uno per passare.']],
    after: [['ferro', 'Un uomo mi ha venduto i vostri piani. Erano falsi. Cercatelo.']] },
  { before: [['siniscalco', 'I razziatori hanno macchine nuove, costruite bene.'], ['siniscalco', 'Rubiamole. Leggeremo il marchio di chi le ha fatte.']],
    after: [['siniscalco', 'Una coda di volpe, incisa sotto ogni trave.']] },
  { before: [['fango', 'Stavolta non sono solo! Ho un amico. Più o meno.'], ['corvo', 'Io non sono amico di nessuno. Ma pagano bene.']],
    after: [['fango', 'Il Corvo è scappato con la mia cena. Vi sembra giusto?']] },
  { before: [['siniscalco', 'I passi sono chiusi. Fino a primavera siamo soli.'], ['siniscalco', 'Quaranta bocche, e i razziatori alle porte. Contate ogni pane.']],
    after: [['siniscalco', 'Il primo fiore, sul muro del cortile. Ce l’abbiamo fatta.']] },
  { before: [['corvo', 'Tra queste rocce non passano due cavalli affiancati. Me ne basta uno.'], ['ferro', 'Io chiudo il passo a nord. Non è rancore, è mestiere.']],
    after: [['corvo', 'Un corvo sa quando il campo è finito. Ci rivedremo, forse dalla stessa parte.']] },
  { before: [['siniscalco', 'Mille monete, e il re di là dal mare ci riconoscerà.'], ['siniscalco', 'Tutti vorranno contarle prima di noi.']],
    after: [['siniscalco', 'Abbiamo il sigillo del re. Adesso siamo di nuovo un regno.']] },
  { before: [['visir', 'Un bosco è un deserto con le foglie. Ci si perde allo stesso modo.'], ['siniscalco', 'Le sue macchine non passano tra gli alberi. Le nostre sì, se facciamo strada.']],
    after: [['visir', 'Siete più paziente di quanto credessi. È il complimento più grande che ho.']] },
  { before: [['ferro', 'Tre bandiere contro una. Non mi piace, ma ho dato la mia parola.'], ['corvo', 'Chi prende il braciere prende il regno.'], ['visir', 'E chi arriva ultimo raccoglie ciò che resta.']],
    after: [['siniscalco', 'Hanno riposto le spade, tutti e tre. Nessuno ricorda chi li aveva riuniti.']] },
  { before: [['siniscalco', 'Niente luna, stanotte. La Dama non ci aspetta.'], ['siniscalco', 'Lontano dai fuochi, e in silenzio.']],
    after: [['ferro', 'Di notte, come i ladri. Ben fatto. Avrei fatto lo stesso.']] },
  { before: [['visir', 'Il gelo, nel mio deserto. Gli dèi hanno il senso dell’umorismo.'], ['siniscalco', 'I fossati sono di ghiaccio. Oggi si passa a piedi.']],
    after: [['visir', 'Portatemi una coperta. E poi, parliamo di pace.']] },
  { before: [['ferro', 'Sento picchiare sotto il pavimento. Siete voi, vero?'], ['siniscalco', 'I muri si guardano dall’alto. Nessuno guarda in basso.']],
    after: [['ferro', 'Le mie mura erano perfette. Il terreno, no.']] },
  { before: [['cenere', 'Avete riacceso un fuoco che andava lasciato morire.'], ['siniscalco', 'La Badessa non assalta: brucia i campi e aspetta. Riempite i granai, prima.']],
    after: [['cenere', 'Avevo fede nella fame. Chi mi ha detto che eravate vuoti, mentiva.']] },
  { before: [['volpe', 'Tre inverni fa bastò un secchio d’acqua, e un custode ben pagato.'], ['siniscalco', 'Fu lui a spegnere il braciere. Lui, dal principio.'], ['volpe', 'Era un affare. Lo è ancora. Quanto volete, per andarvene?']],
    after: [['volpe', 'Peccato. Eravate l’unico senza un prezzo.'], ['siniscalco', 'Il fuoco è alto, mio signore. Vostro padre lo vedrebbe da qualunque posto sia.']] },
]
/** Come si presenta e si congeda una partita della campagna. */
export const tale = (mission: number | undefined, when: keyof Tale): Line[] => mission === undefined ? [] : STORY[mission]?.[when] ?? []
