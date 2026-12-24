/**
 * Collegamento a stella, fino a quattro giocatori: via server LAN (WebSocket) o diretto (WebRTC).
 * L'host parla con ogni ospite per numero di posto (1-3); per l'ospite il posto non conta.
 */
export interface Link {
  /** Senza posto, a tutti. */
  send(msg: unknown, seat?: number): void
  close(): void
  onMessage: (msg: unknown, seat: number) => void
  onPeer: (connected: boolean, seat: number) => void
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

/** `seat`: per l'host quanti ospiti attende, per l'ospite il posto che aveva prima. */
export function lanLink(role: 'host' | 'client', room: string, seat = 1): Promise<Link> {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=${role}&room=${encodeURIComponent(room)}&seat=${seat}`
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    let open = false, closed = false
    const link = blank(
      (msg, to) => {
        if (ws.readyState === WebSocket.OPEN && !skip(msg, ws.bufferedAmount)) ws.send((to ? `@${to} ` : '') + JSON.stringify(msg))
      },
      () => { closed = true; ws.close() },
    )
    ws.onopen = () => { open = true; resolve(link) }
    ws.onmessage = e => {
      // all'host il server antepone il posto di chi scrive
      const [, from, text] = /^(?:@(\d) )?(.*)$/s.exec(String(e.data))!
      const msg = parse(text)
      if (msg?.t === 'peer') link.onPeer(!!msg.on, msg.seat ?? 0)
      else link.onMessage(msg, Number(from ?? 0))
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
  const drop = () => { if (!closed && !lost) { lost = true; link.onPeer(false, 0) } }
  const use = (ch: RTCDataChannel) => {
    channel = ch
    ch.onopen = () => { lost = false; link.onPeer(true, 0) }
    ch.onclose = drop
    ch.onmessage = e => link.onMessage(parse(e.data), 0)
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

/** L'host: un collegamento per ospite, ognuno col suo invito. */
export function rtcHost(stun: boolean) {
  const seats = new Map<number, { link: Link; on: boolean }>()
  const hub = blank(
    (msg, to) => { for (const [seat, s] of seats) if (!to || seat === to) s.link.send(msg) },
    () => { for (const s of seats.values()) s.link.close() },
  )
  /** Codice per il primo posto libero. */
  async function invite() {
    let seat = 1
    while (seats.get(seat)?.on) seat++
    seats.get(seat)?.link.close()
    const { pc, link, use } = peer(stun), entry = { link, on: false }
    seats.set(seat, entry)
    link.onMessage = msg => hub.onMessage(msg, seat)
    link.onPeer = on => { entry.on = on; hub.onPeer(on, seat) }
    link.onClose = reason => {
      // se non era ancora entrato nessuno si può riprovare; altrimenti è un ospite perso
      if (entry.on) { entry.on = false; hub.onPeer(false, seat) } else hub.onClose(reason)
    }
    use(pc.createDataChannel('gioco'))
    await pc.setLocalDescription(await pc.createOffer())
    return { code: await localCode(pc), accept: async (code: string) => pc.setRemoteDescription(decode(code, 'answer')) }
  }
  return { link: hub, invite }
}

export async function rtcJoin(offer: string, stun: boolean) {
  const remote = decode(offer, 'offer')
  const { pc, link, use } = peer(stun)
  pc.ondatachannel = e => use(e.channel)
  await pc.setRemoteDescription(remote)
  await pc.setLocalDescription(await pc.createAnswer())
  return { link, code: await localCode(pc) }
}
