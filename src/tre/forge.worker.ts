/** Prepara le figure lontano dal gioco. */
import { forge, gunzip } from './forge'

const post = postMessage as (m: unknown, move?: Transferable[]) => void
onmessage = async (e: MessageEvent<{ id: number; packed: ArrayBuffer }>) => {
  const { id, packed } = e.data
  try { const cast = forge(await gunzip(packed)); post({ id, cast }, [cast.uv.buffer, cast.index.buffer, cast.data.buffer]) } catch { post({ id }) }
}
