/** La storia della campagna: chi parla prima e dopo ogni missione. Le battute sono incise da tools/voci.py. */
import { LORDS, LordId } from './data'

export type Teller = LordId | 'siniscalco'
export const tellerName = (w: Teller) => w === 'siniscalco' ? 'Oddo, il siniscalco' : LORDS[w].name
export type Line = [Teller, string]
export interface Tale { before: Line[]; after: Line[] }

export const STORY: Tale[] = [
  { before: [['siniscalco', 'Questa è la mia cronaca, mio signore. Ogni pagina è un fuoco che qualcuno ha riacceso.'], ['siniscalco', 'Montecassino, anno settecentodiciotto. Da più di cent’anni qui ci sono solo rovine.']],
    after: [['siniscalco', 'Tetti, orti, campane. Da qui si può ricominciare.']] },
  { before: [['siniscalco', 'Re Carlo ha scritto ai suoi intendenti. Vuole sapere tutto: i mulini, i pesci, perfino le galline.'], ['siniscalco', 'Gli orti da soli non bastano. Ci serve farina vera.']],
    after: [['siniscalco', 'I conti tornano. Con re Carlo, mio signore, è una gran fortuna.']] },
  { before: [['siniscalco', 'Ottocentotrentaquattro. Sul fiume salgono vele che nessuno ha invitato.'], ['siniscalco', 'Non cercano terra. Cercano il nostro magazzino.']],
    after: [['siniscalco', 'Sono ripartiti. Ma adesso conoscono la strada.']] },
  { before: [['siniscalco', 'Al re Alfredo resta una palude, e poco altro. Ma gli uomini lo cercano ancora.'], ['jarl', 'Un re nel fango! Tirate fuori il corno, ragazzi, andiamo a salutarlo.']],
    after: [['jarl', 'Quattordici giorni senza birra. Va bene, parliamo. E sia, anche del battesimo.']] },
  { before: [['siniscalco', 'La Senna non si vede più, sotto le navi. E noi siamo su un’isola.'], ['siniscalco', 'Il conte si chiama Oddone, quasi come me. Lui però sta sulla torre.']],
    after: [['siniscalco', 'L’imperatore ha pagato perché se ne andassero. Noi avevamo già vinto.']] },
  { before: [['siniscalco', 'Re Enrico paga ogni anno i cavalieri della steppa. Compra tempo, non pace.'], ['siniscalco', 'E col tempo si fanno fortezze, e lame. Accendete la fucina.']],
    after: [['siniscalco', 'Erano venuti per il tributo. Lo hanno avuto, di ferro.']] },
  { before: [['siniscalco', 'Tre anni davanti a Bari. Il duca Roberto non è uomo da tornare a casa.'], ['ferro', 'Avete fatto un ponte per chiudermi il porto. Ci ho cotto il pane, con quel ponte.']],
    after: [['ferro', 'Tre anni. Nessuno potrà dire che ho aperto in fretta.']] },
  { before: [['siniscalco', 'L’imperatore ha bisogno di navi. Venezia ha bisogno di porti.'], ['siniscalco', 'Riempiamo le casse, mio signore. Il resto lo farà un sigillo d’oro.']],
    after: [['siniscalco', 'Niente dazi in tutto l’impero. C’è chi conquista città per molto meno.']] },
  { before: [['siniscalco', 'Quattrocento torri, dicono. E noi, davanti, con le pentole vuote.'], ['siniscalco', 'Qui non si muore di spada. Contate ogni pane.']],
    after: [['siniscalco', 'È primavera. Chi c’è ancora, ha smesso di lamentarsi del pane duro.']] },
  { before: [['siniscalco', 'Un uomo di guardia lascerà una finestra senza lume. Il prezzo è stato pagato.'], ['visir', 'Li ho visti partire verso i monti. Chi parte, di solito, lo fa con meno rumore.']],
    after: [['visir', 'Otto mesi di mura, e una finestra. Il deserto insegna sempre qualcosa.']] },
  { before: [['visir', 'Ho chiuso i pozzi. La sete è un soldato che non chiede paga.'], ['siniscalco', 'A Giaffa sono arrivate navi, e le navi sono fatte di legno. Ci basterà.']],
    after: [['siniscalco', 'La città è presa. Quello che accadde dopo, mio signore, lo scrivo a voce bassa.']] },
  { before: [['fango', 'Una città di paglia! Ci appoggio la spalla e viene giù. Poi si cena.'], ['corvo', 'Lo dicevi anche a ottobre. Adesso siamo nel fango, tutti e due.']],
    after: [['fango', 'Sei mesi nel fango. A casa mia, almeno, il fango è mio.']] },
  { before: [['siniscalco', 'Un carro, una croce, una campana. Finché sta in piedi, nessuno arretra.'], ['siniscalco', 'Prendetene di vivi. Un conte, da vivo, vale un mulino.']],
    after: [['siniscalco', 'Per giorni nessuno ha trovato l’imperatore. Lo credevano morto.']] },
  { before: [['siniscalco', 'La breccia è aperta, e di cavalieri ne restano pochi. Baliano tratta.'], ['siniscalco', 'Dieci monete per un uomo. Ogni sacco che riempite, è una porta che si apre.']],
    after: [['siniscalco', 'Trentamila monete, settemila persone. Mai speso meglio.']] },
  { before: [['siniscalco', 'Noi assediamo la città, e Saladino assedia noi. È una guerra fatta a cipolla.'], ['visir', 'Avete dato un nome alle vostre macchine. Noi, alle mura, diamo il buongiorno.']],
    after: [['visir', 'Due anni. Ormai conosco la vostra vicina meglio della mia.']] },
  { before: [['ferro', 'Riccardo diceva che questo castello reggerebbe anche con le mura di burro.'], ['siniscalco', 'I muri si guardano dall’alto. Nessuno guarda in basso.']],
    after: [['ferro', 'Sotto il pavimento, e dalla cappella. Neppure un colpo alla porta: che modi.']] },
  { before: [['ferro', 'Tre bandiere contro una. Non mi piace, ma ho dato la mia parola.'], ['corvo', 'Io la parola non la do mai. Mi hanno dato un anticipo.'], ['volpe', 'E io ho già venduto il bottino. Vedete di vincere.']],
    after: [['volpe', 'Due conti in catene, e il bottino da rimborsare. Che pessima domenica.']] },
  { before: [['cenere', 'Ho visto bruciare città più devote della vostra.'], ['siniscalco', 'Alle macchine ci sono le donne di Tolosa. Hanno buona mira, e buoni motivi.']],
    after: [['cenere', 'Una pietra sola. Il cielo, a volte, sceglie strani messaggeri.']] },
  { before: [['corvo', 'Un cuneo di cavalli su un lago gelato. Che cosa potrebbe andare storto?'], ['siniscalco', 'Lasciateli venire avanti. Sul ghiaccio, si frena male.']],
    after: [['corvo', 'Il ghiaccio ha tenuto. Siamo noi che non abbiamo tenuto.']] },
  { before: [['siniscalco', 'L’imperatore ha costruito una città per assediarci. L’ha chiamata Vittoria.'], ['volpe', 'Oggi Sua Maestà è a caccia, col falcone. Io tengo i conti, e le chiavi.']],
    after: [['volpe', 'Il tesoro, i sigilli, perfino la corona. Dovrò scrivergli una lettera delicata.']] },
  { before: [['khan', 'Scappano prima di combattere. Ai cavalli piace, un nemico così.'], ['siniscalco', 'Baibars fugge a memoria: da giovane, in queste colline, si nascondeva.']],
    after: [['khan', 'Conoscevo il trucco. È il nostro. Non credevo che l’avreste imparato.']] },
  { before: [['siniscalco', 'A Palermo è suonato il vespro, e l’isola si è sollevata. Adesso tocca a noi pagarla.'], ['siniscalco', 'Lo stretto è pieno di navi. Sulle mura ci sono tutti, anche i nonni.']],
    after: [['siniscalco', 'Le navi se ne vanno. Messina ha perso la voce, ma non le chiavi.']] },
  { before: [['corvo', 'Una strada stretta, una palude, un pendio. Avrei preferito un ponte.'], ['ferro', 'Sono pastori. Però i pastori, quassù, stanno più in alto di noi.']],
    after: [['ferro', 'Pietre. Tutta una vita a impilarle, e me le tirano addosso.']] },
  { before: [['khan', 'Hanno passato il fiume. Chi passa il fiume, non pensa di tornare.'], ['volpe', 'Io arrivo, arrivo. Prima vorrei sapere chi sta vincendo.']],
    after: [['volpe', 'Vedete? Ero in ritardo per prudenza. Complimenti, principe.']] },
  { before: [['pascia', 'Che valle graziosa. E che bosco silenzioso. Troppo silenzioso, forse.'], ['siniscalco', 'Tremila cavalli tra gli alberi, e non nitrisce nessuno. Aspettate il segnale.']],
    after: [['pascia', 'Il bosco aveva i cavalli. Prenderò nota, per la prossima tenda.']] },
  { before: [['pascia', 'Il Sultano in persona, stavolta. Ho dovuto portare i tappeti buoni.'], ['volpe', 'E io ho portato i doni. Una porta costa meno di una breccia.'], ['siniscalco', 'Vrana Conti ha rimandato indietro i regali. Tutti.']],
    after: [['volpe', 'Peccato. Eravate l’unico senza un prezzo.'], ['siniscalco', 'Qui finisce la mia cronaca. Il fuoco è ancora alto, mio signore: tenetelo voi.']] },
]
/** Come si presenta e si congeda una partita della campagna. */
export const tale = (mission: number | undefined, when: keyof Tale): Line[] => mission === undefined ? [] : STORY[mission]?.[when] ?? []
