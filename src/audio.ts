/** Musica, effetti e voci. Le registrazioni (public/suoni) si scaricano al primo tocco; finché mancano suona la versione sintetizzata. */
import type { LordId } from './data'
import { settings } from './settings'
import lines from './voci.json'

let ac: AudioContext | null = null
let musicOut: GainNode, sfxOut: GainNode, noiseBuffer: AudioBuffer

/** I browser fanno partire l'audio solo dopo un gesto del giocatore. */
export function unlock() {
  if (ac) { if (ac.state === 'suspended') void ac.resume(); return }
  if (typeof AudioContext === 'undefined') return
  ac = new AudioContext()
  const master = ac.createDynamicsCompressor()
  master.connect(ac.destination)
  musicOut = ac.createGain(); musicOut.gain.value = .22; musicOut.connect(master)
  sfxOut = ac.createGain(); sfxOut.gain.value = .5; sfxOut.connect(master)
  noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
  const d = noiseBuffer.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  void loadSamples()
  setInterval(schedule, 250)
  setInterval(band, 100)
  document.addEventListener('visibilitychange', () => void (document.hidden ? ac!.suspend() : ac!.resume()))
}

function tone(out: GainNode, freq: number, at: number, length: number, volume: number, type: OscillatorType = 'triangle', slide = 1, attack = .01) {
  const o = ac!.createOscillator(), g = ac!.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, at + length)
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(volume, at + attack)
  g.gain.exponentialRampToValueAtTime(.001, at + length)
  o.connect(g).connect(out)
  o.start(at); o.stop(at + length + .05)
}

function noise(at: number, length: number, volume: number, freq: number, q = 1, slide = 1) {
  const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), g = ac!.createGain()
  src.buffer = noiseBuffer
  f.type = 'bandpass'; f.Q.value = q
  f.frequency.setValueAtTime(freq, at)
  if (slide !== 1) f.frequency.exponentialRampToValueAtTime(freq * slide, at + length)
  g.gain.setValueAtTime(volume, at)
  g.gain.exponentialRampToValueAtTime(.001, at + length)
  src.connect(f).connect(g).connect(sfxOut)
  src.start(at, Math.random() * .3); src.stop(at + length)
}

// --- registrazioni ---
const TAKES: Partial<Record<Sound, string[]>> = {
  click: ['clic'], build: ['legno1', 'legno2', 'legno3'], arrow: ['freccia1', 'freccia2', 'freccia3'], sword: ['spada1', 'spada2', 'spada3', 'spada4', 'spada5'],
  stone: ['pietra1', 'pietra2'], crumble: ['crollo'], horn: ['corno'], coin: ['moneta1', 'moneta2', 'moneta3'], recruit: ['recluta', 'recluta2'], win: ['vittoria'], lose: ['sconfitta'],
}
const GAIN: Partial<Record<Sound, number>> = { click: .35, arrow: .4, sword: .5, build: .8, stone: .9, recruit: .7, win: .8 }
const samples = new Map<string, AudioBuffer>()
async function loadSamples() {
  for (const name of Object.values(TAKES).flat()) {
    try { samples.set(name, await ac!.decodeAudioData(await (await fetch(`./suoni/${name}.mp3`)).arrayBuffer())) } catch { /* resta la versione sintetizzata */ }
  }
}
function recorded(name: Sound): boolean {
  const ready = (TAKES[name] ?? []).filter(k => samples.has(k))
  if (!ready.length) return false
  const src = ac!.createBufferSource(), g = ac!.createGain()
  src.buffer = samples.get(ready[Math.floor(Math.random() * ready.length)])!
  // mai due colpi identici
  if (name !== 'win' && name !== 'lose' && name !== 'horn') src.playbackRate.value = .92 + Math.random() * .16
  g.gain.value = (GAIN[name] ?? 1) * 1.6
  src.connect(g).connect(sfxOut)
  src.start()
  return true
}

export type Sound = 'click' | 'build' | 'arrow' | 'sword' | 'stone' | 'crumble' | 'horn' | 'coin' | 'recruit' | 'win' | 'lose'
const last: Partial<Record<Sound, number>> = {}

export function play(name: Sound) {
  if (!ac || !settings.sfx) return
  const t = ac.currentTime
  // in battaglia gli stessi suoni non si accavallano all'infinito
  if (t - (last[name] ?? -1) < (name === 'sword' || name === 'arrow' ? .12 : .06)) return
  last[name] = t
  if (recorded(name)) return
  const v = () => .9 + Math.random() * .2
  switch (name) {
    case 'click': tone(sfxOut, 660, t, .05, .15, 'square'); break
    case 'build': for (const d of [0, .14, .27]) { noise(t + d, .08, .5, 700 * v(), 3); tone(sfxOut, 150 * v(), t + d, .09, .3) } break
    case 'arrow': noise(t, .18, .25, 2600 * v(), 6, .4); break
    case 'sword': tone(sfxOut, 1900 * v(), t, .12, .1, 'square', .7); tone(sfxOut, 2870 * v(), t, .09, .07, 'sawtooth'); noise(t, .05, .25, 4000, 2); break
    case 'stone': noise(t, .5, .5, 240, 1, .4); tone(sfxOut, 70, t, .4, .45, 'sine', .5); break
    case 'crumble': noise(t, 1.1, .8, 420, .7, .2); tone(sfxOut, 55, t, .8, .4, 'sine', .6); break
    case 'horn': for (const [d, f] of [[0, 146.8], [.35, 196], [.7, 146.8]]) { tone(sfxOut, f, t + d, .55, .22, 'sawtooth', 1, .08); tone(sfxOut, f * 1.005, t + d, .55, .16, 'sawtooth', 1, .08) } break
    case 'coin': tone(sfxOut, 1319, t, .12, .2); tone(sfxOut, 1976, t + .07, .25, .2); break
    case 'recruit': tone(sfxOut, 392, t, .12, .2, 'square'); tone(sfxOut, 523, t + .1, .2, .2, 'square'); break
    case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(sfxOut, f, t + i * .18, .6, .25)); break
    case 'lose': [392, 349, 311, 233].forEach((f, i) => tone(sfxOut, f, t + i * .28, .8, .25, 'sawtooth')); break
  }
}

// --- musica: un liuto su bordone, in modo dorico, composto mentre suona ---
const SCALE = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17]
const CHORDS = [0, 0, 3, -2, 0, 4, 3, -2]
const hz = (semi: number) => 146.83 * 2 ** (semi / 12)
let next = 0, bar = 0, degree = 4
let battle = false
/** In battaglia entrano i tamburi e il bordone si incupisce. */
export function setBattle(on: boolean) { battle = on }

/** I brani registrati, in continuo: dal tema di pace a quello di guerra si passa sfumando. */
const TRACKS = { pace: ['pace1', 'pace2'], guerra: ['guerra'] }
const players: Partial<Record<keyof typeof TRACKS, HTMLAudioElement>> = {}
let broken = false, calm = 0
function band() {
  if (broken) return
  // qualche secondo di quiete prima di tornare alla musica di pace
  calm = battle ? 0 : calm + .1
  const wanted = !settings.music || ac!.state !== 'running' || document.hidden ? null : battle || (calm < 6 && players.guerra && !players.guerra.paused) ? 'guerra' : 'pace'
  for (const k of ['pace', 'guerra'] as const) {
    let p = players[k]
    if (k === wanted && !p) {
      let n = Math.floor(Math.random() * TRACKS[k].length)
      p = players[k] = new Audio(`./suoni/${TRACKS[k][n]}.mp3`)
      p.volume = 0
      p.onended = () => { n = (n + 1) % TRACKS[k].length; p!.src = `./suoni/${TRACKS[k][n]}.mp3`; void p!.play().catch(() => {}) }
      // senza rete torna il liuto sintetizzato
      p.onerror = () => { broken = true; for (const o of Object.values(players)) o.pause() }
    }
    if (!p) continue
    if (k === wanted && p.paused && !p.ended) void p.play().catch(() => {})
    p.volume = Math.max(0, Math.min(k === 'guerra' ? .3 : .24, p.volume + (k !== wanted ? -.012 : p.volume > (k === 'guerra' ? .3 : .24) * hush ? -.02 : .012)))
    if (k !== wanted && p.volume <= 0 && !p.paused) p.pause()
  }
}

function schedule() {
  if (!ac || !broken || !settings.music || ac.state !== 'running') return
  next = Math.max(next, ac.currentTime + .1)
  while (next < ac.currentTime + 1) {
    const root = CHORDS[bar % CHORDS.length]
    // bordone
    tone(musicOut, hz(root - 12), next, 2.4, .16, 'sine', 1, .5)
    tone(musicOut, hz(root - 5), next, 2.4, .09, 'sine', 1, .6)
    if (battle) {
      for (let i = 0; i < 12; i++) {
        const at = next + i * .2
        if (i % 3 !== 1) tone(musicOut, i % 6 ? 95 : 62, at, .22, i % 6 ? .35 : .7, 'sine', .5)
      }
      tone(musicOut, hz(root - 24), next, 2.4, .22, 'sawtooth', 1, .3)
    }
    for (let i = 0; i < 6; i++) {
      const at = next + i * .4
      if (i % 3 === 0) tone(musicOut, hz(root), at, .9, .22)
      // la melodia cammina per gradi vicini, con qualche pausa
      if (bar % 16 >= 2 && Math.random() < .72) {
        degree = Math.max(0, Math.min(SCALE.length - 1, degree + Math.round(Math.random() * 4 - 2)))
        tone(musicOut, hz(SCALE[degree] + (i === 0 ? root : 0)), at, .7, .2)
        tone(musicOut, hz(SCALE[degree] + 12), at, .25, .04)
      }
    }
    next += 2.4
    bar++
  }
}

// --- voci: battute recitate e incise (tools/voci.py); dove mancano, la migliore voce di sistema ---
let line: AudioBufferSourceNode | null = null, asked = 0
/** Chi parla abbassa la musica. */
let hush = 1
/** Il nome del file di una battuta, o niente se non è stata incisa. Le cifre nel testo non contano. */
export const lineOf = (text: string, lord: string) => {
  const n = (lines as Record<string, number>)[text.replace(/\d+/g, '#')]
  return n === undefined ? null : `./voci/${lord}-${n}.mp3`
}
/** Quanto promette una voce di sistema: le naturali e quelle in rete recitano, le compatte no. */
export function voiceRank(v: Pick<SpeechSynthesisVoice, 'name' | 'voiceURI' | 'localService'>) {
  const id = `${v.name} ${v.voiceURI}`.toLowerCase()
  return (/natural|neural|premium/.test(id) ? 6 : 0) + (/enhanced|migliorat|siri|online/.test(id) ? 4 : 0) + (/google/.test(id) ? 3 : 0) + (v.localService ? 0 : 1) - (/compact|espeak|eloquence/.test(id) ? 4 : 0)
}
const WOMEN = /alice|elsa|isabella|federica|emma|paola|carla|bianca|lucia|female/i, MEN = /luca|diego|cosimo|giuseppe|marco|rocko|reed|male/i
function systemVoice(text: string, lord: LordId) {
  if (typeof speechSynthesis === 'undefined') return
  const want = lord === 'ferro' ? WOMEN : MEN
  const voice = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith('it'))
    .sort((a, b) => voiceRank(b) + +want.test(b.name) - voiceRank(a) - +want.test(a.name))[0]
  if (!voice) return
  const [pitch, rate] = { fango: [.9, 1.02], ferro: [1.02, .95], corvo: [.88, .98], visir: [.95, .86] }[lord]
  // frase per frase: esclamazioni e domande salgono, le chiuse scendono
  for (const part of text.match(/[^.!?…:]+[.!?…:]*/g) ?? [text]) {
    const u = new SpeechSynthesisUtterance(part.trim()), last = part.trim().at(-1)
    u.lang = 'it-IT'; u.voice = voice
    u.pitch = pitch + (last === '!' ? .12 : last === '?' ? .1 : -.05)
    u.rate = rate + (last === '!' ? .06 : last === '…' ? -.1 : 0)
    speechSynthesis.speak(u)
  }
}
/** La battuta di un signore. */
export async function speak(text: string, lord: LordId) {
  if (!settings.voices) return
  const mine = ++asked, file = lineOf(text, lord)
  try { line?.stop() } catch { /* già finita */ }
  line = null; hush = 1
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  if (!ac) return
  if (file) try {
    const answer = await fetch(file)
    if (!answer.ok) throw new Error(file)
    const sound = await ac.decodeAudioData(await answer.arrayBuffer())
    if (mine !== asked) return
    const src = line = ac.createBufferSource(), g = ac.createGain()
    src.buffer = sound; g.gain.value = 1.9
    src.connect(g).connect(sfxOut)
    src.onended = () => { if (line === src) { line = null; hush = 1 } }
    hush = .35
    src.start()
    return
  } catch { /* senza rete: voce di sistema */ }
  if (mine === asked) systemVoice(text, lord)
}
