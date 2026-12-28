/** Ciò che arriva da fuori (file, archivio del browser, rete) finisce anche nei riquadri, che sono HTML: qui gli si tolgono i marcatori. */
const MARKUP = /[<>&"`]/g, DEEP = 40

/** Ripulisce sul posto ogni testo e scarta le chiavi pericolose. Lancia un errore se i dati sono annidati oltre misura. */
export function clean<T>(data: T, depth = 0): T {
  if (typeof data === 'string') return data.replace(MARKUP, '') as T
  if (!data || typeof data !== 'object') return data
  if (depth > DEEP) throw new Error('Dati troppo annidati')
  const o = data as Record<string, unknown>
  for (const k of Object.keys(o)) {
    const v = o[k]
    if (k === '__proto__' || k.search(MARKUP) >= 0) delete o[k]
    else if (typeof v === 'string' || (v && typeof v === 'object')) {
      const now = clean(v, depth + 1)
      if (now !== v) o[k] = now
    }
  }
  return data
}

const SIGNS: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', '`': '&#96;' }
/** Un testo da mettere dentro dell'HTML. */
export const esc = (v: unknown) => String(v).replace(MARKUP, c => SIGNS[c])
