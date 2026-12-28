export interface Tongue { testi: Record<string, string>; uguali: string[]; file: Record<string, Record<string, string>>; espressioni: Record<string, string>; parole: Record<string, string>; pagina: Record<string, string> }
export function readTongue(): Tongue
export function translate(code: string, file: string, d: Tongue, missing?: Set<string>): string
export function translatePage(html: string, d: Tongue): string
export function english(): { name: string; enforce: 'pre' }
