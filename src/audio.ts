/** Musica, effetti e voci. Le registrazioni (public/suoni) si scaricano al primo tocco; finché mancano suona la versione sintetizzata. */
import type { Teller } from './story'
import { settings } from './settings'
import type { Ambience } from './ambience'
import type { LordId, People } from './data'
import lines from './voci.json'
import { marked } from './mark'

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
    try { samples.set(name, await ac!.decodeAudioData(await (await fetch(marked(`suoni/${name}.mp3`))).arrayBuffer())) } catch { /* resta la versione sintetizzata */ }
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
  if (name === 'win' || name === 'lose') fanfare = ac!.currentTime + src.buffer.duration
  return true
}

export type Sound = 'click' | 'build' | 'arrow' | 'sword' | 'stone' | 'crumble' | 'horn' | 'coin' | 'recruit' | 'win' | 'lose' | 'clang' | 'bell'
const last: Partial<Record<Sound, number>> = {}

export function play(name: Sound) {
  if (!ac || !settings.sfx) return
  const t = ac.currentTime
  // in battaglia gli stessi suoni non si accavallano all'infinito
  if (t - (last[name] ?? -1) < (name === 'sword' || name === 'arrow' || name === 'clang' ? .12 : .06)) return
  last[name] = t
  if (name === 'win' || name === 'lose') fanfare = t + 2
  if (name === 'clang') { strike(sfxOut, 1.25 + Math.random() * .3, .3); return }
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
    // rintocchi a martello: la fondamentale e i suoi armonici storti, che si spengono uno dopo l'altro
    case 'bell': for (let i = 0; i < 7; i++) for (const [k, v, l] of [[.5, .16, 1.6], [1, .2, 1.3], [1.19, .13, .9], [1.5, .1, .7], [2, .12, .55], [2.74, .06, .3], [4.1, .04, .16]]) tone(sfxOut, 392 * k * (i % 2 ? 1 : 1.002), t + i * .42, l, v, 'sine', 1, .004); break
    case 'coin': tone(sfxOut, 1319, t, .12, .2); tone(sfxOut, 1976, t + .07, .25, .2); break
    case 'recruit': tone(sfxOut, 392, t, .12, .2, 'square'); tone(sfxOut, 523, t + .1, .2, .2, 'square'); break
    case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(sfxOut, f, t + i * .18, .6, .25)); break
    case 'lose': [392, 349, 311, 233].forEach((f, i) => tone(sfxOut, f, t + i * .28, .8, .25, 'sawtooth')); break
  }
}

// --- ambiente: tappeti di rumore modellato e piccoli suoni sparsi, secondo ciò che si guarda ---
/** Un colpo di ferro: una registrazione di spada, più acuta o più grave; se manca, due note. */
function strike(out: GainNode, rate: number, volume: number, at = ac!.currentTime) {
  const ready = TAKES.sword!.filter(k => samples.has(k))
  if (!ready.length) { tone(out, 1500 * rate, at, .25, volume * .3, 'triangle', .9); tone(out, 2330 * rate, at, .16, volume * .2); return }
  const src = ac!.createBufferSource(), g = ac!.createGain()
  src.buffer = samples.get(ready[Math.floor(Math.random() * ready.length)])!; src.playbackRate.value = rate; g.gain.value = volume
  src.connect(g).connect(out); src.start(at)
}
interface Bed { gain: GainNode; level: number }
let airOut: GainNode | null = null, beds: Record<'wind' | 'leaves' | 'water' | 'rain' | 'fire' | 'murmur', Bed>, mood: Ambience | null = null, due: Partial<Record<string, number>> = {}
function air() {
  airOut = ac!.createGain(); airOut.gain.value = .8; airOut.connect(sfxOut)
  // sei secondi di rumore, più morbido del bianco: ripetuto non si riconosce
  const long = ac!.createBuffer(1, ac!.sampleRate * 6, ac!.sampleRate), d = long.getChannelData(0)
  for (let i = 0, v = 0; i < d.length; i++) { v = v * .94 + (Math.random() * 2 - 1) * .2; d[i] = v }
  for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[d.length - 4000 + i] * (1 - i / 4000)
  const bed = (type: BiquadFilterType, freq: number, q: number, sway: number, speed: number, rate = 1): Bed => {
    const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), swell = ac!.createGain(), gain = ac!.createGain(), lfo = ac!.createOscillator(), depth = ac!.createGain(), bend = ac!.createGain()
    src.buffer = long; src.loop = true; src.loopEnd = 6 - 4000 / ac!.sampleRate; src.playbackRate.value = rate
    f.type = type; f.frequency.value = freq; f.Q.value = q
    gain.gain.value = 0; lfo.frequency.value = speed; depth.gain.value = sway; bend.gain.value = freq * sway * .4
    lfo.connect(depth).connect(swell.gain); lfo.connect(bend).connect(f.frequency)
    src.connect(f).connect(swell).connect(gain).connect(airOut!); src.start(0, Math.random() * 5); lfo.start()
    return { gain, level: 0 }
  }
  beds = { wind: bed('bandpass', 320, .8, .45, .11), leaves: bed('highpass', 2600, .3, .4, .23, 1.3), water: bed('bandpass', 760, .7, .3, .7), rain: bed('highpass', 1800, .2, .08, .4, 1.6), fire: bed('lowpass', 420, .6, .35, 2.7), murmur: bed('bandpass', 480, 2.2, .4, 1.9, .8) }
}
/** Una voce della folla: qualche sillaba senza parole. */
function chatter(volume: number) {
  const t = ac!.currentTime, low = Math.random() < .6, base = (low ? 105 : 190) * (.9 + Math.random() * .3)
  for (let i = 0, at = t, n = 2 + Math.floor(Math.random() * 4); i < n; i++) {
    const o = ac!.createOscillator(), f = ac!.createBiquadFilter(), g = ac!.createGain(), long = .09 + Math.random() * .13
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base * (1 + Math.random() * .18), at); o.frequency.linearRampToValueAtTime(base * (.9 + Math.random() * .15), at + long)
    f.type = 'bandpass'; f.Q.value = 3; f.frequency.value = [420, 560, 720, 900][Math.floor(Math.random() * 4)] * (low ? 1 : 1.25)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(volume, at + .03); g.gain.exponentialRampToValueAtTime(.001, at + long + .05)
    o.connect(f).connect(g).connect(airOut!); o.start(at); o.stop(at + long + .1)
    at += long + .03 + Math.random() * .05
  }
}
function bird(volume: number) {
  const t = ac!.currentTime, f = 2300 + Math.random() * 1700
  for (let i = 0, n = 2 + Math.floor(Math.random() * 5); i < n; i++) tone(airOut!, f * (1 + Math.random() * .12), t + i * .11, .08, volume, 'sine', i % 2 ? .82 : 1.2)
}
/** Chiamata più volte al secondo con quel che c'è nell'inquadratura; `null` la spegne. */
export function setAmbience(a: Ambience | null) {
  if (!ac || ac.state !== 'running') return
  mood = settings.sfx ? a : null
  if (!airOut) { if (!mood) return; air() }
  const m = mood, t = ac.currentTime
  const want = { wind: m ? m.wind * .5 : 0, leaves: m ? m.wood * .34 : 0, water: m ? m.water * .55 : 0, rain: m ? m.rain * .5 : 0, fire: m ? m.fire * .5 : 0, murmur: m ? m.crowd * .4 : 0 }
  for (const k of Object.keys(want) as (keyof typeof want)[]) if (Math.abs(beds[k].level - want[k]) > .005) { beds[k].level = want[k]; beds[k].gain.gain.setTargetAtTime(want[k], t, .8) }
  if (!m) return
  // i suoni sparsi: più ce n'è, più sono fitti
  const now = (name: string, much: number, every: number, f: (v: number) => void) => {
    if (much < .08) return
    if (t < (due[name] ?? 0)) return
    if (due[name] !== undefined) f(much)
    due[name] = t + every / (.4 + much) * (.6 + Math.random() * .8)
  }
  now('voce', m.crowd, .55, v => chatter(.05 + .1 * v))
  now('incudine', m.forge, 1.9, v => { const r = .62 + Math.random() * .06, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) strike(airOut!, r * (i % 2 ? 1.06 : 1), .16 * v, ac!.currentTime + i * .42) })
  now('sega', m.saw, 2.6, v => { for (let i = 0; i < 5; i++) noise(ac!.currentTime + i * .34, .24, .09 * v, i % 2 ? 1500 : 1150, 1.6, i % 2 ? .8 : 1.25) })
  now('piccone', m.stone, 1.5, v => { strike(airOut!, 1.7 + Math.random() * .3, .08 * v); noise(ac!.currentTime, .09, .16 * v, 900, 1.5, .5) })
  now('mulino', m.mill, 2.2, v => { tone(airOut!, 92, ac!.currentTime, .7, .1 * v, 'sawtooth', 1.35, .2); noise(ac!.currentTime + .5, .5, .07 * v, 500, 1, .7) })
  now('scoppiettio', m.fire, .22, v => noise(ac!.currentTime, .025, .22 * v * Math.random(), 1800 + Math.random() * 2600, 3))
  now('gallina', m.animals * (1 - m.night), 2.4, v => { for (let i = 0; i < 3 + Math.random() * 3; i++) tone(airOut!, 520 + Math.random() * 120, ac!.currentTime + i * .16, .07, .05 * v, 'sawtooth', .75) })
  now('uccello', m.wood * (1 - m.night) * (1 - m.rain), 2.2, v => bird(.02 + .03 * v))
  now('grillo', m.night * (1 - m.rain) * (.3 + m.wood), 1.1, v => { for (let i = 0; i < 4; i++) tone(airOut!, 4300, ac!.currentTime + i * .055, .035, .014 * v, 'sine') })
}

// --- musica: un liuto su bordone, in modo dorico, composto mentre suona ---
const SCALE = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17]
const CHORDS = [0, 0, 3, -2, 0, 4, 3, -2]
const hz = (semi: number) => 146.83 * 2 ** (semi / 12)
let next = 0, bar = 0, degree = 4
let battle = false
/** In battaglia entrano i tamburi e il bordone si incupisce. */
export function setBattle(on: boolean) { battle = on }

/** I brani registrati. Un lettore solo: due musiche insieme non possono suonare. Si sfuma, si cambia brano, si riprende. */
const TRACKS = { pace: ['pace1', 'pace2'], guerra: ['guerra'], festa: ['festa-banchetto'] }
type Mood = keyof typeof TRACKS
const LOUD: Record<Mood, number> = { pace: .24, guerra: .3, festa: .27 }
let player: HTMLAudioElement | null = null, fader: GainNode, on: Mood | null = null, turnOf = Math.floor(Math.random() * 2)
let broken = false, calm = 0, level = 0
/** Fino a quando suona una fanfara: la musica tace. */
let fanfare = 0
/** Di chi è la musica: ogni signore ha un tema d'assedio, i popoli lontani anche uno di quiete (tools/temi.py). */
/** Il brano della festa in corso: banchetto, processione o piazza. */
let party: string | null = null
export function setFeast(v: string | null) { party = v && `festa-${v === 'processione' || v === 'piazza' ? v : 'banchetto'}` }
let theme: { lord?: LordId; folk?: People } = {}
export function setTheme(lord?: LordId, folk?: People) { if (theme.lord !== lord || theme.folk !== folk) theme = { lord, folk } }
export const tracksOf = (k: Mood, t = theme) => k === 'festa' ? [party ?? 'festa-banchetto'] : k === 'guerra' && t.lord ? [`tema-${t.lord}`, 'guerra'] : k === 'pace' && t.folk ? [`quiete-${t.folk}`, ...TRACKS.pace] : TRACKS[k]
let lastTheme = theme
function cue(k: Mood) {
  // a ogni avversario nuovo si comincia dal suo tema
  if (lastTheme !== theme) { lastTheme = theme; turnOf = 0 }
  on = k
  const list = tracksOf(k)
  // anche a ogni battaglia: gli altri brani vengono dopo
  player!.src = `./suoni/${list[(k === 'guerra' && theme.lord ? wars++ : turnOf++) % list.length]}.mp3`
}
let wars = 0
function band() {
  if (broken) return
  // qualche secondo di quiete prima di tornare alla musica di pace
  calm = battle ? 0 : calm + .1
  const wanted: Mood | null = !settings.music || ac!.state !== 'running' || document.hidden || ac!.currentTime < fanfare ? null : battle || (calm < 6 && on === 'guerra') ? 'guerra' : party ? 'festa' : 'pace'
  if (!player) {
    if (!wanted) return
    player = new Audio()
    // sull'iPhone il volume del lettore non si può cambiare: passa da qui
    fader = ac!.createGain(); fader.gain.value = 0
    ac!.createMediaElementSource(player).connect(fader).connect(musicOut.context.destination)
    player.onended = () => { cue(on!); void player!.play().catch(() => {}) }
    // senza rete torna il liuto sintetizzato
    player.onerror = () => { broken = true; player!.pause() }
  }
  // finché il brano sbagliato non tace, quello giusto aspetta
  if (wanted && wanted !== on && level <= 0) { player.pause(); wars = 0; cue(wanted) }
  const goal = wanted && wanted === on ? LOUD[wanted] * hush : 0
  level = level > goal ? Math.max(goal, level - .02) : Math.min(goal, level + .012)
  fader.gain.setTargetAtTime(level, ac!.currentTime, .05)
  if (goal > 0 && player.paused && !player.ended) void player.play().catch(() => {})
  if (!wanted && level <= 0 && !player.paused) player.pause()
}

function schedule() {
  if (!ac || !broken || !settings.music || ac.state !== 'running' || ac.currentTime < fanfare) return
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
  return n === undefined ? null : marked(`voci/${lord}-${n}.mp3`)
}
/** Quanto promette una voce di sistema: le naturali e quelle in rete recitano, le compatte no. */
export function voiceRank(v: Pick<SpeechSynthesisVoice, 'name' | 'voiceURI' | 'localService'>) {
  const id = `${v.name} ${v.voiceURI}`.toLowerCase()
  return (/natural|neural|premium/.test(id) ? 6 : 0) + (/enhanced|migliorat|siri|online/.test(id) ? 4 : 0) + (/google/.test(id) ? 3 : 0) + (v.localService ? 0 : 1) - (/compact|espeak|eloquence/.test(id) ? 4 : 0)
}
const WOMEN = /alice|elsa|isabella|federica|emma|paola|carla|bianca|lucia|female/i, MEN = /luca|diego|cosimo|giuseppe|marco|rocko|reed|male/i
function systemVoice(text: string, lord: Teller) {
  if (typeof speechSynthesis === 'undefined') return
  const want = lord === 'ferro' || lord === 'cenere' ? WOMEN : MEN
  const voice = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith('it'))
    .sort((a, b) => voiceRank(b) + +want.test(b.name) - voiceRank(a) - +want.test(a.name))[0]
  if (!voice) return
  const [pitch, rate] = { fango: [.9, 1.02], ferro: [1.02, .95], corvo: [.88, .98], visir: [.95, .86], cenere: [1, .84], volpe: [1.05, 1], pascia: [.94, .9], jarl: [.86, 1], khan: [.9, .95], siniscalco: [.92, .94] }[lord]
  // frase per frase: esclamazioni e domande salgono, le chiuse scendono
  for (const part of text.match(/[^.!?…:]+[.!?…:]*/g) ?? [text]) {
    const u = new SpeechSynthesisUtterance(part.trim()), last = part.trim().at(-1)
    u.lang = 'it-IT'; u.voice = voice
    u.pitch = pitch + (last === '!' ? .12 : last === '?' ? .1 : -.05)
    u.rate = rate + (last === '!' ? .06 : last === '…' ? -.1 : 0)
    speechSynthesis.speak(u)
  }
}
/** Zittisce chi sta parlando. */
export function silence() {
  asked++
  try { line?.stop() } catch { /* già finita */ }
  line = null; hush = 1
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
}
const heard = new Map<string, Promise<AudioBuffer>>()
let shoutAt = 0
/** La risposta di un soldato: corta, mai sopra un signore che parla, e ciascuno con un timbro un poco suo. */
export async function shout(text: string, crew: string, who: number) {
  const file = lineOf(text, crew)
  if (!settings.voices || !ac || line || !file || ac.currentTime < shoutAt) return
  shoutAt = ac.currentTime + 1.1
  try {
    if (!heard.has(file)) heard.set(file, fetch(file).then(a => { if (!a.ok) throw new Error(file); return a.arrayBuffer() }).then(a => ac!.decodeAudioData(a)))
    // si tengono le ultime: decodificate pesano cento volte il file
    const wanted = heard.get(file)!
    if (heard.size > 16) heard.delete(heard.keys().next().value!)
    const sound = await wanted
    if (line) return
    const src = ac.createBufferSource(), g = ac.createGain()
    src.buffer = sound; src.playbackRate.value = .93 + who * 7 % 13 / 100; g.gain.value = 1.15
    src.connect(g).connect(sfxOut); src.start()
    shoutAt = ac.currentTime + sound.duration * .8
  } catch { heard.delete(file) }
}
/** La battuta di un signore. `done` quando la voce incisa ha finito. */
export async function speak(text: string, lord: Teller, done = () => {}) {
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
    src.onended = () => { if (line === src) { line = null; hush = 1; done() } }
    hush = .35
    src.start()
    return
  } catch { /* senza rete: voce di sistema */ }
  // senza incisione si legge soltanto: la voce di sistema serve quando manca la rete
  if (file && mine === asked) systemVoice(text, lord)
}
