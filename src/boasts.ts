/** Che cosa dicono i signori, ciascuno a modo suo. La prima battuta di ogni gruppo è quella che si legge nell'enciclopedia. */
import type { LordId } from './data'

export type Mood =
  | 'start' | 'attack' | 'threatened' | 'winning' | 'losing'
  /** Assalto richiamato, file da riordinare, campo piantato, breccia, sortita, accerchiamento, marcia al ritrovo. */
  | 'retreat' | 'regroup' | 'camp' | 'breach' | 'sortie' | 'siege' | 'march'
  /** Chiacchiere quando non succede niente, e l'arrivo dell'inverno. */
  | 'idle' | 'winter'

export const BOASTS: Record<LordId, Record<Mood, string[]>> = {
  fango: {
    start: ['Questa terra è mia. Credo. Fatevi da parte!', 'Ho una mappa, un cavallo e quasi un piano. Tremate!', 'Mio cugino dice che non ce la farò. Mio cugino è uno sciocco. Vero?'],
    attack: ['Avanti, miei valorosi! Qualcuno pensi ai cavalli.', 'All’attacco! No, di là. Di là! Ecco, bravi.', 'Prendete tutto, tranne le galline. Quelle le voglio vive.'],
    threatened: ['Come sarebbe a dire che sono già qui?', 'Sprangate la porta! Come, non abbiamo una porta?', 'Dite loro che sono uscito.'],
    winning: ['Visto? Ve l’avevo detto. Quasi.', 'Sto vincendo! Qualcuno lo scriva, che poi non ci credono.', 'Che bella rocca. Le tende, però, le cambio.'],
    losing: ['Parliamone da buoni vicini…', 'Vi avverto: se cado, cado addosso a qualcuno!', 'Facciamo che era una prova?'],
    retreat: ['Ritirata! Cioè, avanzata. Ma all’indietro.'], regroup: ['Contiamoci. Uno, due… dove sono gli altri?'],
    camp: ['Il campo è pronto. Chi ha portato la zuppa?'], breach: ['Un buco nel muro! E stavolta non è il mio!'],
    sortie: ['Fuori tutti! Io vi guardo dalla finestra.'], siege: ['Circondateli! In cerchio, ho detto, non in fila!'],
    march: ['Ci vediamo sotto le loro mura. Chi arriva prima, aspetti.'],
    idle: ['Ho fatto costruire una torre. Pende un poco, ma ha carattere.', 'Il mio cuoco dice che assediate male. Non so, ma ha un’aria sicura.', 'Avete per caso visto un maiale? Macchie nere, sguardo fiero.', 'Stanotte ho sognato di vincere. Mi hanno svegliato sul più bello.'],
    winter: ['Nevica! Chi ha lasciato fuori la mia armatura?'],
  },
  ferro: {
    start: ['Le mie mura non sono mai cadute. Non cominceranno oggi.', 'Ho sepolto tre assedianti sotto quella collina. C’è ancora posto.', 'Costruite bene. Detesto abbattere cose fatte male.'],
    attack: ['La mia colonna è in marcia. Contate i vostri giorni.', 'Passo corto, scudi alti, nessuna pietà. Avanti.', 'Avete avuto tempo per prepararvi. Vediamo come lo avete speso.'],
    threatened: ['Alle torri! Balestre in posizione.', 'Lasciateli avvicinare. Voglio vederli in faccia.', 'Contate i loro scudi. Poi contate le nostre frecce.'],
    winning: ['La vostra rocca scricchiola.', 'Sentite? È la pietra che si arrende. Fate come lei.', 'Consegnatemi le chiavi, e salverò almeno la porta.'],
    losing: ['Ben combattuto. Non è finita.', 'Il ferro si piega, si scalda, e torna più duro.', 'Se devo cadere, sarà in piedi.'],
    retreat: ['Ripiegare in ordine. Chi corre, pulisce le stalle.'], regroup: ['Serrate le file. Una sconfitta non è un’abitudine.'],
    camp: ['Palizzate, fossi, sentinelle. Adesso cominciamo sul serio.'], breach: ['La breccia è aperta. Entrate come foste a casa vostra.'],
    sortie: ['Alzate la grata. Andiamo a chiedere loro perché sono ancora qui.'], siege: ['Chiudete ogni strada. La fame bussa più forte di me.'],
    march: ['Al punto di raduno, e in silenzio. Le mura hanno orecchie.'],
    idle: ['Ho ispezionato le vostre mura da lontano. Cortese da parte vostra lasciare quei buchi.', 'Un castello è una promessa di pietra. Io mantengo le mie.', 'Dormite pure. I miei fabbri no.', 'Mia nonna difese questa torre con una padella. Voi che scusa avete?'],
    winter: ['Il gelo spacca le pietre deboli. Le mie, no.'],
  },
  corvo: {
    start: ['Non costruite troppo: brucerà tutto.', 'Vi do un vantaggio. Correte.', 'Bel villaggio. Quanto pensate che duri?'],
    attack: ['I miei cavalieri hanno fame.', 'Sentite tremare la terra? Siamo noi.', 'Niente trombe, niente bandiere. Solo zoccoli.'],
    threatened: ['Osate venire da me? Bene.', 'La preda che bussa alla porta. Che giornata.', 'Risparmiatemi la strada, venite più vicino.'],
    winning: ['Sento odore di cenere. La vostra.', 'Guardate in alto. I corvi hanno già scelto i posti migliori.', 'Lasciatemi una candela accesa. Voglio vedere bene.'],
    losing: ['Un corvo torna sempre.', 'Ridete finché è giorno.', 'Avete vinto un campo. Io ho ancora la notte.'],
    retreat: ['Via! La caccia si riprende col buio.'], regroup: ['Fate bere i cavalli. Il sangue può aspettare un’ora.'],
    camp: ['Accendete i fuochi. Che ci contino, e non dormano.'], breach: ['Il muro è aperto. Al galoppo, prima che si chiuda la bocca!'],
    sortie: ['Spalancate! Nessuno mette in gabbia un corvo.'], siege: ['Giriamo in cerchio. È quello che fanno i corvi.'],
    march: ['Sparpagliatevi. Ci ritroveremo dove finisce il fumo.'],
    idle: ['Il vostro mugnaio cammina sempre da solo. Interessante.', 'Colleziono bandiere. Mi manca la vostra.', 'Non ho mura. Le mura servono a chi ha paura.', 'Ho dato il vostro nome a un cavallo. È lento.'],
    winter: ['I fossati gelano. Che gentile, l’inverno: stende tappeti.'],
  },
  visir: {
    start: ['Il deserto ha pazienza. Anch’io.', 'Accomodatevi, amico mio. L’ospite, prima di perdere, beve il tè.', 'Ho letto il vostro destino nella sabbia. Poi si è alzato il vento.'],
    attack: ['Le mie pietre vi porgono i saluti.', 'Ogni granello di questa sabbia, oggi, ha una lancia.', 'Spostatevi un poco a sinistra. Lì cadrà il primo masso.'],
    threatened: ['Accendete la pece.', 'Che piacere, una visita. Scaldate l’olio.', 'Lo scorpione non insegue. Aspetta.'],
    winning: ['La sabbia coprirà il vostro nome.', 'Ho già scelto dove mettere la fontana, nel vostro cortile.', 'Le vostre mura contano i minuti. Io conto le mie monete.'],
    losing: ['Una duna si sposta, non scompare.', 'Anche il sole, ogni sera, sembra sconfitto.', 'Bevete la vostra vittoria in fretta. Evapora.'],
    retreat: ['Tornate. Il pozzo non si vuota in un giorno.'], regroup: ['Riposate all’ombra. Il tempo lavora per noi, e non chiede paga.'],
    camp: ['Montate le macchine, e stendete i tappeti. Si resta.'], breach: ['La montagna ha una porta, adesso. Entrate.'],
    sortie: ['Il serpente chiuso nel cesto morde più forte. Aprite.'], siege: ['Togliete loro l’acqua, poi il pane, poi la speranza. In quest’ordine.'],
    march: ['Marciate con le stelle. All’alba, le mura saranno lì ad aspettarci.'],
    idle: ['Un saggio disse: chi costruisce torri attira i fulmini. Ero io.', 'Vi ho mandato dei datteri. No, non sono avvelenati. Credo.', 'A scacchi, voi muovete sempre per primo il pedone sbagliato.', 'Ho un trabucco nuovo. Gli ho dato il nome di mia suocera.'],
    winter: ['Neve! Nel mio paese la vendono a peso d’oro. Voi la calpestate.'],
  },
  cenere: {
    start: ['Il digiuno purifica. Lo imparerete presto.', 'Ho una campana per ogni granaio che ho visto vuoto. Ne aspetto un’altra.', 'Pace a voi. Finché dura il pane.'],
    attack: ['Le campane suonano per voi.', 'Andate, figli miei, e perdonateli. Dopo.', 'Portate loro la luce. Le torce, intendo.'],
    threatened: ['Chiudete il chiostro. Nessuno entra.', 'Suonate a martello. E portate i coltelli della cucina.', 'Avete infangato il sagrato. Lo laverete voi.'],
    winning: ['I vostri granai sono vuoti. Li sento da qui.', 'Vi accompagno con una preghiera breve. Non avete molto tempo.', 'Tutto torna cenere. Voi siete solo in anticipo.'],
    losing: ['La cenere non brucia due volte.', 'Avete spento il fuoco. Attenti alla brace.', 'Pregherò per voi. A lungo, e per nome.'],
    retreat: ['Rientrate al vespro. La penitenza riprende domani.'], regroup: ['In ginocchio, un respiro, e poi di nuovo in piedi.'],
    camp: ['Accendete le candele. Veglieremo sotto le loro mura.'], breach: ['Il muro si è confessato. Entrate.'],
    sortie: ['Aprite il portone! Oggi la predica si fa all’aperto.'], siege: ['Chiudete le strade. Comincia la quaresima.'],
    march: ['In processione, a testa bassa. Le mura non sentano i passi.'],
    idle: ['Una sorella ha contato le vostre galline. Sono meno di ieri.', 'Mangiate piano. Così dura di più.', 'Ho sentito ridere, da voi. Passerà.', 'Il silenzio è una virtù. Il vostro mercato non la conosce.'],
    winter: ['L’inverno è il mio mese preferito. Dura una vita.'],
  },
  volpe: {
    start: ['Tutto ha un prezzo. Anche il vostro cuoco.', 'Piacere di rivedervi. Ah già, voi non sapevate di avermi già incontrato.', 'Firmate qui. No? Pazienza, ho già la vostra firma.'],
    attack: ['Adesso che sapete dove guardare, guardate altrove.', 'Niente di personale. È scritto nel contratto, in piccolo.', 'Sorpresa! Fingetevi stupiti, i miei uomini ci tengono.'],
    threatened: ['Che maniere. Potevate scrivere.', 'Siete in anticipo. Il tradimento era fissato per giovedì.', 'Un passo avanti, prego. Ancora uno. Perfetto, lì c’è la fossa.'],
    winning: ['Metà dei vostri uomini è già mia.', 'Vi compro la rocca. Offro una moneta, e sono generoso.', 'Il vostro siniscalco vi saluta. Dalla mia tavola.'],
    losing: ['Una tana ha sempre due uscite.', 'Avete vinto? Controllate le tasche.', 'Tenetevi il castello. La cassa era già vuota.'],
    retreat: ['Si cambia strada! Questa non rendeva.'], regroup: ['Rifacciamo i conti. E anche gli uomini.'],
    camp: ['Il campo è pronto. Le tende, a dire il vero, sono vostre.'], breach: ['Ecco un ingresso di servizio. Prego, dopo di voi.'],
    sortie: ['Uscita sul retro! E prendete anche l’argenteria.'], siege: ['Chiudete le strade. Da oggi il pane lo vendo io.'],
    march: ['Partite in pochi e arrivate in tanti. È tutta scena.'],
    idle: ['Il vostro carceriere gioca ai dadi. Male, per fortuna.', 'Ho una copia delle vostre chiavi. La serratura cigola, ungetela.', 'Se vi serve un amico, ne affitto di ottimi.', 'Non fidatevi di nessuno. Ve lo dice uno di cui non fidarsi.'],
    winter: ['Impronte nella neve. Che seccatura, per il mio mestiere.'],
  },
}
