/** Collegamento a due: via server LAN (WebSocket) o diretto (WebRTC). */
export interface Link {
  send(msg: unknown): void
  close(): void
  onMessage: (msg: unknown) => void
  onPeer: (connected: boolean) => void
  onClose: (reason: string) => void
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const roomCode = () => Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join('')

/** Oltre questa coda si saltano gli aggiornamenti di stato: meglio perderne che accumulare ritardo. */
const BACKLOG = 256 * 1024
const skip = (msg: unknown, queued: number) => queued > BACKLOG && (msg as { t?: string }).t === 'state'

const parse = (data: unknown) => {
  try { return JSON.parse(String(data)) } catch { return null }
}

function blank(send: Link['send'], close: Link['close']): Link {
  return { send, close, onMessage: () => {}, onPeer: () => {}, onClose: () => {} }
}

export function lanLink(role: 'host' | 'client', room: string): Promise<Link> {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=${role}&room=${encodeURIComponent(room)}`
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    let open = false, closed = false
    const link = blank(
      msg => { if (ws.readyState === WebSocket.OPEN && !skip(msg, ws.bufferedAmount)) ws.send(JSON.stringify(msg)) },
      () => { closed = true; ws.close() },
    )
    ws.onopen = () => { open = true; resolve(link) }
    ws.onmessage = e => {
      const msg = parse(e.data)
      if (msg?.t === 'peer') link.onPeer(!!msg.on)
      else link.onMessage(msg)
    }
    ws.onclose = e => {
      const reason = e.reason || 'Server LAN non raggiungibile: avvia il gioco con “npm run lan”.'
      if (!open) reject(new Error(reason))
      else if (!closed) link.onClose(e.reason || 'Collegamento con il server perso.')
    }
  })
}

// --- WebRTC: i due codici si scambiano a mano (messaggio, chat, QR...) ---
const encode = (d: RTCSessionDescriptionInit) => btoa(JSON.stringify({ type: d.type, sdp: d.sdp }))
function decode(code: string, type: RTCSdpType): RTCSessionDescriptionInit {
  try {
    const d = JSON.parse(atob(code.replace(/\s/g, '')))
    if (d.type === type && typeof d.sdp === 'string') return d
  } catch { /* sotto */ }
  throw new Error('Codice non valido')
}

function peer(stun: boolean) {
  const pc = new RTCPeerConnection({ iceServers: stun ? [{ urls: 'stun:stun.l.google.com:19302' }] : [] })
  let channel: RTCDataChannel | null = null
  let closed = false
  const link = blank(
    msg => { if (channel?.readyState === 'open' && !skip(msg, channel.bufferedAmount)) channel.send(JSON.stringify(msg)) },
    () => { closed = true; pc.close() },
  )
  let lost = false
  const drop = () => { if (!closed && !lost) { lost = true; link.onPeer(false) } }
  const use = (ch: RTCDataChannel) => {
    channel = ch
    ch.onopen = () => { lost = false; link.onPeer(true) }
    ch.onclose = drop
    ch.onmessage = e => link.onMessage(parse(e.data))
  }
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' && !closed)
      link.onClose('Collegamento diretto non riuscito. Verificate di essere sulla stessa rete.')
    else if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed') drop()
  }
  return { pc, link, use }
}

/** Attende i candidati di rete, poi restituisce il codice completo. */
async function localCode(pc: RTCPeerConnection) {
  await new Promise<void>(done => {
    if (pc.iceGatheringState === 'complete') return done()
    pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') done() }
    setTimeout(done, 4000)
  })
  return encode(pc.localDescription!)
}

export async function rtcHost(stun: boolean) {
  const { pc, link, use } = peer(stun)
  use(pc.createDataChannel('gioco'))
  await pc.setLocalDescription(await pc.createOffer())
  return { link, code: await localCode(pc), accept: async (code: string) => pc.setRemoteDescription(decode(code, 'answer')) }
}

export async function rtcJoin(offer: string, stun: boolean) {
  const remote = decode(offer, 'offer')
  const { pc, link, use } = peer(stun)
  pc.ondatachannel = e => use(e.channel)
  await pc.setRemoteDescription(remote)
  await pc.setLocalDescription(await pc.createAnswer())
  return { link, code: await localCode(pc) }
}
