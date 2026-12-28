/** Quando qualcosa si rompe: si ricomincia da dove si era, più leggeri, e si tiene nota di che cosa è successo. */
export const ALIVE = 'emberfief-in-corso', LAST_FAULT = 'emberfief-guasto', LIGHT = 'emberfief-leggero'

/** Quanta memoria può usare la grafica: 0 tutta, 1 media (meno punti), 2 leggera (anche senza rifiniture). */
export type Thrift = 0 | 1 | 2

export interface Fault { when: string; what: string; /** Minuti di partita, truppe, edifici, vista: per capire quanto pesava. */ load: string; device: string }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const attempt = <T>(f: () => T): T | null => { try { return f() } catch { return null } }

/** Mentre si gioca si lascia un segno; uscendo per bene lo si toglie. Se al ritorno c'è ancora, il gioco è stato chiuso di colpo. */
export function diary(store: Store, device = '', now = () => new Date().toISOString()) {
  const note = (what: string, load: string) => attempt(() => store.setItem(LAST_FAULT, JSON.stringify({ when: now(), what: what.slice(0, 600), load, device } satisfies Fault)))
  return {
    note,
    beat: (load: string) => attempt(() => store.setItem(ALIVE, load)),
    rest: () => attempt(() => store.removeItem(ALIVE)),
    /** All'avvio: vero se l'ultima volta si è chiuso da solo. Da allora si gioca con la grafica leggera. */
    wake() {
      const load = attempt(() => store.getItem(ALIVE))
      if (!load) return false
      attempt(() => store.removeItem(ALIVE))
      note('chiuso di colpo', load)
      attempt(() => store.setItem(LIGHT, '2'))
      return true
    },
    /** `usual`: quel che si usa finché nessuno ha scelto. */
    light(usual: Thrift = 0): Thrift { const v = attempt(() => store.getItem(LIGHT)); return v === '0' || v === '1' || v === '2' ? +v as Thrift : usual },
    lighten: (to: Thrift) => attempt(() => store.setItem(LIGHT, String(to))),
    last: (): Fault | null => attempt(() => JSON.parse(store.getItem(LAST_FAULT) ?? 'null') as Fault | null),
  }
}

/** Un errore in un fotogramma non deve fermare il gioco; molti di fila vogliono dire che la vista non va. */
export function guard(most = 20) {
  let row = 0
  return {
    ok: () => { row = 0 },
    /** Vero la prima volta che gli errori di fila sono troppi. */
    bad: () => ++row === most,
    first: () => row === 1,
  }
}
