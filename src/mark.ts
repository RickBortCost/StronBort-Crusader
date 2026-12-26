// l'impronta di ogni file: a una versione nuova si riscarica solo quel che è cambiato davvero
declare const __MARKS__: Record<string, string>
export const marked = (path: string) => `./${path}?v=${__MARKS__[path] ?? 0}`
export const figure = (name: string) => marked(`figure/${name}.webp`)
