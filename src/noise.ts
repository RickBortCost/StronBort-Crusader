/** Rumore morbido e stabile, uguale su ogni macchina: serve a disegnare mappe e rilievi. */
const grid = (x: number, y: number, k: number) => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 1274126177) | 0
  n = Math.imul(n ^ n >>> 13, 1274126177); n ^= n >>> 16
  return (n >>> 0) / 4294967296
}
/** Da 0 a 1; `k` sceglie un disegno diverso. */
export function noise(x: number, y: number, k = 0) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b)
  const p = grid(i, j, k), q = grid(i + 1, j, k), r = grid(i, j + 1, k), s = grid(i + 1, j + 1, k)
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v
}
/** Tre misure sovrapposte. */
export const fbm = (x: number, y: number, k = 0) => noise(x, y, k) * .57 + noise(x * 2.1 + 7, y * 2.1, k + 1) * .29 + noise(x * 4.3, y * 4.3 + 5, k + 2) * .14
