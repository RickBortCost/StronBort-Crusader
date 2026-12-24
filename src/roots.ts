/** Caso ripetibile: la cornice di un riquadro resta la sua anche quando cambia misura. */
export const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** I tratti di un lato lungo `length` unità: tutti usati prima di riprenderne uno. */
export function pick(lengths: number[], length: number, random: () => number): number[] {
  const out: number[] = []
  let bag: number[] = [], total = 0
  while (!out.length || total < length - .6) {
    if (!bag.length) bag = lengths.map((_, i) => i).filter(i => i !== out[out.length - 1])
    const i = bag.splice(Math.floor(random() * bag.length), 1)[0]
    out.push(i)
    total += lengths[i]
  }
  return out
}
