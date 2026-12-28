/** L'avviso di copyright all'avvio. Finestra modale nativa: il resto della pagina è inerte, Esc chiude, il fuoco parte dal titolo e torna dov'era.
 * Il testo per esteso sta in LICENSE: cambiando l'uno si cambia l'altro, e si alza VERSION per mostrarlo di nuovo a chi l'ha nascosto. */
const KEY = 'regni-di-brace-avviso', VERSION = '1'
export const OWNER = 'Riccardo Bortolussi', YEAR = 2026
const seen = () => { try { return localStorage.getItem(KEY) === VERSION } catch { return false } }
const remember = (on: boolean) => { try { if (on) localStorage.setItem(KEY, VERSION); else localStorage.removeItem(KEY) } catch { /* archivio non disponibile */ } }

const TEXT = `
<h1 id="avvisotitolo" tabindex="-1">Avviso di copyright</h1>
<div id="avvisotesto" role="region" aria-labelledby="avvisotitolo" tabindex="0">
<p class="chi"><strong>© ${YEAR} ${OWNER}. Tutti i diritti riservati.</strong></p>
<p><strong>In breve:</strong> potete giocare a «Emberfief». Non potete copiarlo, modificarlo o ripubblicarlo senza permesso scritto.</p>
<h2>Che cosa è protetto</h2>
<p>Il codice, la grafica, i modelli 3D, le animazioni, i testi, le missioni, l’interfaccia, le musiche originali, le voci e il nome del gioco, insieme e presi uno per uno.</p>
<h2>Che cosa potete fare</h2>
<p>Giocare, per uso personale e gratuito, dal sito ufficiale o installandolo da lì sul vostro dispositivo.</p>
<h2>Che cosa è vietato senza permesso scritto</h2>
<ul>
<li>copiare, distribuire, vendere, noleggiare o ripubblicare il gioco o sue parti;</li>
<li>modificarlo, tradurlo o ricavarne altre opere;</li>
<li>pubblicarlo su altri siti, applicazioni o negozi, anche dentro una cornice;</li>
<li>togliere o cambiare questo avviso e i nomi degli autori;</li>
<li>estrarne testi e dati, o usarlo per addestrare sistemi di intelligenza artificiale. Questi diritti sono espressamente riservati (art. 70-quater della legge 633/1941; art. 4 della direttiva UE 2019/790).</li>
</ul>
<h2>Che cosa resta permesso</h2>
<p>Quello che la legge consente comunque, come gli usi previsti dagli articoli 64-ter e 64-quater della legge 633/1941, e quello che le condizioni di GitHub concedono ai suoi utenti. I materiali di altri autori, di pubblico dominio (CC0) o con licenza propria, seguono le loro condizioni. Marchi e nomi altrui appartengono ai rispettivi titolari.</p>
<h2>Che cosa rischia chi copia</h2>
<p>L’opera è tutelata dalla legge 22 aprile 1941 n. 633, dalla direttiva 2009/24/CE sui programmi per elaboratore e dalla Convenzione di Berna. Chi viola questi diritti ne risponde in sede civile e, nei casi previsti, penale.</p>
<h2>Permessi</h2>
<p>Per chiedere un permesso o segnalare una copia: <a href="https://github.com/RickBortCost/StronBort-Crusader/issues" target="_blank" rel="noopener">pagina del progetto su GitHub<span class="detto"> (si apre in un’altra scheda)</span></a>.</p>
</div>
<form method="dialog">
<label><input type="checkbox" name="basta"> <span>Non mostrare più all’avvio su questo dispositivo</span></label>
<button value="ok">Ho letto, vai al gioco</button>
</form>`

let box: HTMLDialogElement | null = null
export function openNotice() {
  if (!box) {
    box = document.createElement('dialog')
    box.id = 'avviso'
    box.setAttribute('aria-labelledby', 'avvisotitolo')
    box.innerHTML = TEXT
    document.body.append(box)
    // i tasti del gioco non devono sentire quelli premuti qui
    for (const k of ['keydown', 'keyup'] as const) box.addEventListener(k, e => e.stopPropagation())
    // subito, senza aspettare `close`, che arriva dopo: chi ricarica la pagina in fretta non perde la scelta
    box.querySelector('form')!.addEventListener('submit', () => remember(box!.querySelector('input')!.checked))
    box.addEventListener('close', () => {
      remember(box!.querySelector('input')!.checked)
      if (document.activeElement === document.body) document.querySelector<HTMLElement>('#card button')?.focus({ preventScroll: true })
    })
  }
  if (box.open) return
  box.querySelector('input')!.checked = seen()
  box.showModal()
  box.querySelector('#avvisotesto')!.scrollTop = 0
  box.querySelector('h1')!.focus()
}
export const greet = () => { if (!seen()) openNotice() }
