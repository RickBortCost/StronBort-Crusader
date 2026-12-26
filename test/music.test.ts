import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules() })

/** Un iPhone: il volume dei lettori resta sempre a uno. */
async function phone() {
  vi.useFakeTimers()
  const players: { src: string; paused: boolean }[] = []
  let faded = 0
  const node = () => new Proxy({}, { get: (o: Record<string, unknown>, k: string) => o[k] ??= k === 'connect' ? (n: unknown) => n : k === 'gain' || k === 'frequency' || k === 'Q' || k === 'playbackRate' ? param() : () => {} })
  const param = () => ({ value: 0, setTargetAtTime(v: number) { this.value = faded = v }, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })
  const start = Date.now()
  vi.stubGlobal('AudioContext', class {
    state = 'running'; sampleRate = 100; destination = node()
    get currentTime() { return (Date.now() - start) / 1000 }
    createGain() { return { gain: param(), connect: (n: unknown) => n, context: this } }
    createDynamicsCompressor = node; createOscillator = node; createBufferSource = node; createBiquadFilter = node; createMediaElementSource = node
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) })
    decodeAudioData = () => Promise.reject()
  })
  vi.stubGlobal('Audio', class {
    paused = true; ended = false; #src = ''
    constructor() { players.push(this as never) }
    get src() { return this.#src } set src(v) { this.#src = v; this.paused = true }
    get volume() { return 1 } set volume(_) { /* ignorato, come su iOS */ }
    play() { this.paused = false; return Promise.resolve() } pause() { this.paused = true }
  })
  vi.stubGlobal('document', { hidden: false, addEventListener() {} })
  vi.stubGlobal('fetch', () => Promise.reject())
  const audio = await import('../src/audio')
  audio.unlock()
  const playing = () => players.filter(p => !p.paused).map(p => p.src.match(/suoni\/([a-z]+)/)![1])
  return { audio, playing, level: () => faded }
}

it('pace e guerra non suonano mai insieme, nemmeno dove il volume del lettore è bloccato', async () => {
  const { audio, playing } = await phone()
  vi.advanceTimersByTime(4000)
  expect(playing()).toEqual(['pace'])
  for (const [battle, wait, want] of [[true, 4000, 'guerra'], [false, 3000, 'guerra'], [false, 8000, 'pace'], [true, 300, null], [false, 200, null], [true, 5000, 'guerra']] as const) {
    audio.setBattle(battle)
    for (let t = 0; t < wait; t += 100) { vi.advanceTimersByTime(100); expect(playing().length).toBeLessThan(2) }
    if (want) expect(playing()).toEqual([want])
  }
})
it('durante la fanfara di vittoria la musica tace, poi torna', async () => {
  const { audio, playing, level } = await phone()
  vi.advanceTimersByTime(4000)
  audio.play('win')
  vi.advanceTimersByTime(1600)
  expect(playing()).toEqual([])
  vi.advanceTimersByTime(5000)
  expect(playing()).toEqual(['pace'])
  expect(level()).toBeGreaterThan(0)
})
