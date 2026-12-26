/** Il ritmo dei fotogrammi: quanti al secondo, e quanti pixel disegnare perché la scheda grafica ce la faccia. */
export type Cap = 'auto' | '30' | '60' | 'libero'
export const CAPS: Cap[] = ['auto', '60', '30', 'libero']
export const CAP_NAMES: Record<Cap, string> = { auto: 'automatici: 60 mentre agite, 30 mentre guardate', 60: '60 al secondo', 30: '30 al secondo: scalda e consuma meno', libero: 'senza limite' }

const battery = { low: false }
interface Cell extends EventTarget { level: number; charging: boolean }
/** Dove il browser lo dice, sotto un quinto di batteria si dimezzano i fotogrammi. */
export function watchBattery() {
  void (navigator as Navigator & { getBattery?: () => Promise<Cell> }).getBattery?.().then(b => {
    const see = () => { battery.low = !b.charging && b.level < .2 }
    see(); b.addEventListener('levelchange', see); b.addEventListener('chargingchange', see)
  }).catch(() => {})
}
export const rate = (cap: Cap, low = battery.low) => cap === 'libero' ? 0 : cap === '30' || (cap === 'auto' && low) ? 30 : 60

/**
 * Quanti fotogrammi servono adesso, per non consumare la batteria: tutti mentre si tocca o si sposta la vista,
 * la metà mentre si guarda soltanto, quasi nessuno quando tutto è fermo. `since`: millisecondi dall'ultimo gesto.
 */
export function tempo(cap: Cap, halted: boolean, since: number, low = battery.low) {
  const full = rate(cap, low)
  if (cap === 'libero') return full
  if (halted && since > 700) return 5
  return cap === 'auto' && since > 2500 ? Math.min(30, full) : full
}
/** Punti per punto schermo: al più due, e meno sugli schermi enormi, dove la differenza non si vede ma si paga. */
export const density = (w: number, h: number, screen: number) => Math.max(1, Math.min(screen, 2, Math.sqrt(3.4e6 / Math.max(1, w * h))))

/** Dice se è ora di disegnare; su schermi a 90 o 144 Hz la media resta quella voluta. */
export function gate() {
  let due = 0, was = -1e9
  return (now: number, fps: number) => {
    if (!fps) return true
    const step = 1000 / fps
    // se il ritmo cresce non si aspetta la scadenza di prima: al primo tocco si riparte
    if (now < Math.min(due, was + step) - 2.5) return false
    was = now; due = Math.max(due + step, now - step / 2)
    return true
  }
}

/** Regola i pixel da disegnare. Con il tempo della scheda grafica decide subito; senza, guarda la durata dei fotogrammi. */
export function governor(least = .5) {
  let detail = 1, last = -1e9, calm = 0, wait = 1500, raised = -1e9
  /** Quanto duravano i fotogrammi prima di calare; fino a quando calare non serve, e con che durata lo si è scoperto. */
  let before = 0, useless = -1e9, useful = 60000, known = 0
  const span: number[] = []
  /** `gpu`: millisecondi della scheda, 0 se non si sanno. Ritorna il dettaglio, da `least` a uno. */
  function step(now: number, dt: number, gpu: number, fps: number) {
    const budget = 1000 / Math.min(60, fps || 60)
    if (dt > 250) { span.length = 0; return detail }   // scheda nascosta o caricamento: non conta
    span.push(dt); if (span.length > 16) span.shift()
    if (now - last < 350 || span.length < 8) return detail
    const mid = [...span].sort((a, b) => a - b)[span.length >> 1]
    const load = gpu ? gpu / budget : mid / budget, heavy = gpu ? load > .92 : load > 1.3, light = gpu ? load < .6 : load < 1.12
    if (heavy) {
      calm = 0
      // col risparmio energetico i telefoni si fermano a 30, e a volte il freno è il processore: disegnare meno pixel sgrana e basta
      if (!gpu && now < useless && mid < known * 1.4) return detail
      if (detail > least) {
        if (detail === 1) before = mid
        if (now - raised < 4000) wait = Math.min(60000, wait * 3)   // si era risaliti troppo presto
        detail = Math.max(least, Math.round(detail * Math.max(.65, Math.min(.92, Math.sqrt(.75 / load))) * 20) / 20)
        last = now; span.length = 0
      } else if (!gpu && before && span.length === 16 && mid > before * .88) {
        detail = 1; known = mid; useless = now + useful; useful = Math.min(600000, useful * 2)
        last = raised = now; span.length = 0
      }
    } else if (light && detail < 1) {
      calm ||= now
      if (now - calm > wait) { detail = Math.min(1, Math.round((detail + .1) * 20) / 20); last = raised = now; calm = 0; span.length = 0 }
    } else calm = 0
    return detail
  }
  return { step, /** Il ritmo è cambiato apposta: le durate di prima non dicono niente. */ rest: () => { span.length = 0; calm = 0 }, stuck: () => detail <= least && span.length === 16 && span.reduce((a, b) => a + b) / 16 > 36, get detail() { return detail } }
}

/** Fotogrammi al secondo, contati sull'ultimo secondo. */
export function meter() {
  let from = 0, n = 0, shown = 0
  return (now: number) => { n++; if (now - from >= 1000) { shown = Math.round(n * 1000 / (now - from)); from = now; n = 0; return shown } return null }
}
