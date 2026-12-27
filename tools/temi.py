"""I temi degli avversari: musica nostra, composta e suonata qui. Corde pizzicate, archi, corni, flauti e tamburi sintetizzati.

python3 tools/temi.py [nomi…]  ->  public/suoni/tema-<signore>.mp3 (guerra) e quiete-<popolo>.mp3
"""
import os, subprocess, sys, tempfile, wave
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 32000
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'suoni')
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)
t_ = lambda sec: np.arange(int(sec * SR)) / SR
def band(x, lo, hi, order=2):
    if lo and hi: return sosfilt(butter(order, (lo, hi), 'band', fs=SR, output='sos'), x)
    return sosfilt(butter(order, lo or hi, 'high' if lo else 'low', fs=SR, output='sos'), x)

class Band:
    """Un'orchestra piccola: ogni strumento scrive sulla sua traccia, poi si mescola nella stessa sala."""
    def __init__(self, seconds, seed):
        self.n = int(seconds * SR); self.rng = np.random.default_rng(seed); self.dry = np.zeros((2, self.n)); self.wet = np.zeros((2, self.n))
    def put(self, x, at, vol=1, pan=0., room=.25):
        i = int(at * SR)
        # quel che sfora la fine ricomincia da capo: il brano gira senza cuciture
        idx = (i + np.arange(len(x))) % self.n; l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        for bus, k in ((self.dry, 1 - room), (self.wet, room)):
            np.add.at(bus[0], idx, x * vol * l * k); np.add.at(bus[1], idx, x * vol * r * k)

    # --- strumenti
    def pluck(self, note, dur, bright=.5, body=(180, 420), bend=0):
        """Corda pizzicata (Karplus-Strong) con la cassa: liuto, oud, tar."""
        f = hz(note) * (1 + self.rng.normal(0, .0012)); d = SR / f - .5; n = int(d); frac = d - n; N = int(dur * SR)
        burst = np.zeros(N); e = self.rng.uniform(-1, 1, n + 1); e = band(e, None, 1500 + 7000 * bright, 1); p = int(n * .18) or 1; e = e - np.roll(e, p) * .9; burst[:n + 1] = e
        # y[k] = x[k] + g*((1-a)*y[k-n] + a*y[k-n-1]) smorzato: la lunghezza frazionaria intona la corda
        g = .5 ** (1 / (f * (.35 + .9 * (60 / max(note, 30))))); s = .5 - .32 * bright; c = np.zeros(n + 3)
        c[0] = 1; w = np.convolve([1 - s, s], [1 - frac, frac]); c[n:n + 3] = -g * w
        y = lfilter([1], c, burst); y = y + .5 * band(y, *body) + .3 * band(y, 900, 2200)
        pick = self.rng.uniform(-1, 1, 260) * np.linspace(1, 0, 260) ** 2 * .25 * bright; y[:260] += pick
        k = min(N, int(.04 * SR)); y[-k:] *= np.linspace(1, 0, k); return y * .5
    def bow(self, note, dur, rough=.4, vib=.006, attack=.12, formant=(450, 1100), slide=0):
        """Archi: dente di sega vivo, col crine che gratta e il vibrato che entra tardi. Viella, kemençe, morin khuur."""
        t = t_(dur); f = hz(note) * 2 ** (slide / 12 * np.exp(-t * 14)); v = vib * np.clip((t - .25) * 2.5, 0, 1); f = f * (1 + v * np.sin(t * 2 * np.pi * (5.1 + self.rng.uniform(-.4, .4))) + .0016 * np.cumsum(self.rng.normal(0, 1, len(t))) / np.sqrt(SR * 2))
        ph = np.cumsum(f) / SR; x = np.zeros(len(t))
        for k in range(1, min(26, int(SR * .42 / hz(note)))): x += np.sin(2 * np.pi * k * ph + k * .7) / k ** (1.05 - .25 * rough) * (1 + .3 * np.sin(k * 2.1))
        x += band(self.rng.normal(0, 1, len(t)), 1800, 5200) * .09 * rough * (1 + np.sin(2 * np.pi * ph))
        y = .35 * x + band(x, *formant) * .9 + band(x, 2200, 3300) * .25
        env = np.clip(t / attack, 0, 1) ** .7 * np.clip((dur - t) / .14, 0, 1) * (.86 + .14 * np.sin(np.pi * np.clip(t / dur, 0, 1))); return y * env * .22
    def horn(self, note, dur, brass=.6, attack=.09, slide=-1.2):
        """Corni e lur: più si soffia, più armoniche escono."""
        t = t_(dur); f = hz(note) * 2 ** (slide / 12 * np.exp(-t * 22)) * (1 + .0028 * np.sin(2 * np.pi * 4.6 * t) * np.clip(t - .3, 0, 1)); ph = np.cumsum(f) / SR
        env = np.clip(t / attack, 0, 1) * np.clip((dur - t) / .18, 0, 1); push = env * (.7 + .3 * np.exp(-t * 3)); x = np.zeros(len(t))
        for k in range(1, 15): x += np.sin(2 * np.pi * k * ph + .3 * k) * push ** (1 + k * .32 / max(brass, .1)) / k ** .55 * np.exp(-((k * hz(note) - 520) / 900) ** 2 * .6)
        return (x + band(self.rng.normal(0, 1, len(t)), 300, 1800) * .03) * env * .22
    def zurna(self, note, dur, slide=.8):
        """Ancia doppia, stridula: la voce delle bande ottomane."""
        t = t_(dur); f = hz(note) * 2 ** (-slide / 12 * np.exp(-t * 20)) * (1 + .009 * np.sin(2 * np.pi * 5.8 * t) * np.clip(t * 3 - .4, 0, 1)); ph = np.cumsum(f) / SR; x = np.zeros(len(t))
        for k in range(1, min(22, int(SR * .42 / hz(note)))): x += np.sin(2 * np.pi * k * ph) * (np.exp(-((k * hz(note) - 1250) / 650) ** 2) + .55 * np.exp(-((k * hz(note) - 2900) / 700) ** 2) + .16 / k)
        return x * np.clip(t / .025, 0, 1) * np.clip((dur - t) / .05, 0, 1) * .17
    def flute(self, note, dur, breath=.35, slide=.5):
        """Ney e flauti di legno."""
        t = t_(dur); f = hz(note) * 2 ** (-slide / 12 * np.exp(-t * 12)) * (1 + .007 * np.sin(2 * np.pi * 4.9 * t) * np.clip(t * 1.5 - .4, 0, 1)); ph = np.cumsum(f) / SR
        x = np.sin(2 * np.pi * ph) + .42 * np.sin(4 * np.pi * ph + .5) + .16 * np.sin(6 * np.pi * ph) + .05 * np.sin(8 * np.pi * ph); air = self.rng.normal(0, 1, len(t)); fc = hz(note)
        air = band(air, fc * .8, min(fc * 2.6, SR * .45)) * breath
        env = np.clip(t / .07, 0, 1) * np.clip((dur - t) / .12, 0, 1); return (x + air) * env * .26
    def throat(self, note, dur, tune):
        """Canto di gola: un bordone ronzante e, sopra, un'armonica che fa la melodia."""
        t = t_(dur); ph = np.cumsum(hz(note) * (1 + .003 * np.sin(2 * np.pi * 5 * t))) / SR; x = np.zeros(len(t)); F = np.interp(t, np.linspace(0, dur, len(tune)), [hz(note) * h for h in tune])
        for k in range(1, 30):
            q = k * hz(note)
            if q > SR * .42: break
            x += np.sin(2 * np.pi * k * ph) * (.5 / k + 1.5 * np.exp(-((q - F) / 60) ** 2) + .25 * np.exp(-((q - 380) / 200) ** 2))
        return x * np.clip(t / .3, 0, 1) * np.clip((dur - t) / .4, 0, 1) * .16
    def drum(self, f=70, dur=.7, snap=.4, drop=.6, tone=1.):
        """Pelle tesa: il colpo scende di tono, il legno schiocca."""
        t = t_(dur); ph = np.cumsum(f * (1 + drop * np.exp(-t * 28))) / SR; x = tone * np.sin(2 * np.pi * ph) * np.exp(-t * 6 / dur) + .45 * np.sin(2 * np.pi * ph * 1.59) * np.exp(-t * 11 / dur) + .25 * np.sin(2 * np.pi * ph * 2.14) * np.exp(-t * 15 / dur)
        return (x + band(self.rng.normal(0, 1, len(t)), 700, 5200) * np.exp(-t * 90) * snap * 2.2 + band(self.rng.normal(0, 1, len(t)), 120, 600) * np.exp(-t * 26) * .5) * .8
    def rim(self, f=420): t = t_(.12); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 60) + band(self.rng.normal(0, 1, len(t)), 1500, 7000) * np.exp(-t * 70) * 1.4) * .5
    def metal(self, dur=.5, lo=3500, f=0):
        """Piatti, sonagli, ferro su ferro."""
        t = t_(dur); x = band(self.rng.normal(0, 1, len(t)), lo, SR * .45) * np.exp(-t * 7 / dur)
        for r in (1, 1.47, 2.09, 2.56, 3.3) if f else (): x += np.sin(2 * np.pi * f * r * t + r) * np.exp(-t * (3 + r) / dur) * .5
        return x * .35

    def save(self, name, loud=.2):
        # la sala: riflessi vicini e una coda di pietra, chiusi in tondo come il brano
        r = np.random.default_rng(7); L = int(1.9 * SR); t = np.arange(L) / SR; mix = []
        for ch in (0, 1):
            ir = r.normal(0, 1, L) * np.exp(-t * 3.4); ir = band(ir, 180, 5200) * .05; ir[:int(.012 * SR)] = 0
            for d, g in ((.013, .5), (.023, .38), (.037, .3), (.053, .22)): ir[int((d + ch * .0017) * SR)] += g
            tail = fftconvolve(np.concatenate([self.wet[ch][-L:], self.wet[ch]]), ir)[L:L + self.n]; mix.append(self.dry[ch] + tail)
        x = band(np.array(mix), 38, None); x = x / np.sqrt((x ** 2).mean()) * loud; x = np.tanh(x * 1.15) / 1.15; x *= min(1, .95 / np.abs(x).max())
        with tempfile.NamedTemporaryFile(suffix='.wav') as f:
            w = wave.open(f.name, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x.T * 32767).astype('<i2').tobytes()); w.close()
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f.name, '-c:a', 'libmp3lame', '-b:a', '72k', '-joint_stereo', '1', os.path.join(OUT, name + '.mp3')], check=True)
        print(name, f'{self.n / SR:.0f} s', flush=True)

# --- modi: semitoni dalla tonica
MODES = {'hijaz': (0, 1, 4, 5, 7, 8, 10), 'dorico': (0, 2, 3, 5, 7, 9, 10), 'eolio': (0, 2, 3, 5, 7, 8, 10), 'frigio': (0, 1, 3, 5, 7, 8, 10), 'penta': (0, 3, 5, 7, 10), 'misolidio': (0, 2, 4, 5, 7, 9, 10), 'nikriz': (0, 2, 3, 6, 7, 9, 10)}
def deg(root, mode, d): m = MODES[mode]; return root + 12 * (d // len(m)) + m[d % len(m)]

def phrase(rng, bars, beats, density, start=4, leap=.18):
    """Una melodia per gradi vicini, che respira: domanda, risposta, e ritorno a casa. Ogni nota: battito, durata, grado."""
    grid = [1, .5, .5, 1.5, .75, .25, 2]; cells = []
    def cell(d, home):
        out, at = [], 0
        while at < beats - 1e-6:
            l = min(rng.choice(grid, p=np.array([.3, .2, .16, .12, .06, .06, .1])), beats - at)
            if rng.random() < density or at == 0: out.append((at, l, d))
            d += int(rng.choice([-1, 1, -2, 2, 0], p=[.34, .3, .13, .13, .1])) + (int(rng.choice([-3, 3])) if rng.random() < leap * .5 else 0); d = max(-1, min(9, d)); at += l
        if home is not None: a, l, _ = out[-1]; out[-1] = (a, l, home)
        return out, d
    a, d = cell(start, None); b, d = cell(d, 4); c, _ = cell(4, 0); form = [a, b, a, c]
    return [(k * beats + at, l, g) for k in range(bars) for at, l, g in form[k % 4]]

# signore: modo, tonica, battiti al minuto, battiti per misura, strumenti, disegno dei tamburi
WAR = {
    'pascia': dict(mode='hijaz', root=50, bpm=112, beats=4, lead='zurna', pluck='oud', drums='mehter'),
    'jarl': dict(mode='eolio', root=45, bpm=88, beats=4, lead='horn', pluck='lira', drums='nord'),
    'khan': dict(mode='penta', root=45, bpm=132, beats=4, lead='morin', pluck='tov', drums='galoppo'),
    'visir': dict(mode='nikriz', root=50, bpm=100, beats=5, lead='flute', pluck='oud', drums='darbuka'),
    'fango': dict(mode='misolidio', root=43, bpm=104, beats=3, lead='viella', pluck='liuto', drums='villano'),
    'ferro': dict(mode='dorico', root=48, bpm=92, beats=4, lead='horn', pluck='liuto', drums='marcia'),
    'corvo': dict(mode='frigio', root=43, bpm=84, beats=4, lead='viella', pluck='liuto', drums='marcia'),
    'cenere': dict(mode='frigio', root=41, bpm=72, beats=4, lead='viella', pluck='liuto', drums='lento'),
    'volpe': dict(mode='dorico', root=50, bpm=126, beats=3, lead='flute', pluck='liuto', drums='villano'),
}
def beat(b, kind, at, q, beats, bar, bars):
    """Una misura di tamburi."""
    r = b.rng; h = lambda d, *a, vol=1., pan=0., room=.3, **k: b.put(b.drum(*a, **k), at + d * q + r.normal(0, .004), vol * r.uniform(.88, 1.08), pan, room); tick = lambda d, vol=.3, pan=.3, f=420: b.put(b.rim(f), at + d * q + r.normal(0, .004), vol * r.uniform(.7, 1.1), pan, .25)
    fill = bar % 4 == 3
    if kind == 'mehter':                                # tamburoni, naccare e piatti: il passo della banda
        for d, v in ((0, 1.1), (1.5, .6), (2, .95), (3, .7)): h(d, 58, .9, vol=v, pan=-.15)
        for d in (.5, 1, 1.25, 2.5, 3, 3.25, 3.5): tick(d, .34, .35, 610)
        b.put(b.metal(.9), at, .5, .2, .35); b.put(b.metal(.45), at + 2 * q, .3, .25, .35)
    elif kind == 'nord':
        for d, v in ((0, 1.25), (1.5, .55), (2, 1.0)) + (((3, .7), (3.5, .85)) if fill else ()): h(d, 48, 1.3, vol=v, room=.42)
        for d in (1, 3): b.put(b.metal(.25, 2400, 760), at + d * q, .2, -.4, .4); tick(d, .5, -.3, 210)
    elif kind == 'galoppo':
        for k in range(4):
            for d, v in ((0, .85 if k % 2 == 0 else .6), (.5, .38), (.75, .5)): h(k + d, 84 if d else 66, .45, vol=v, pan=.12 * (-1) ** k, snap=.7)
        b.put(b.metal(.2, 5200), at + 1 * q, .2, .4); b.put(b.metal(.2, 5200), at + 3 * q, .2, -.4)
    elif kind == 'darbuka':
        for d, v in ((0, 1.), (1.5, .55), (3, .8)): h(d, 92, .5, vol=v, snap=.6)
        for d in (.5, 1, 2, 2.5, 3.5, 4, 4.25, 4.5): tick(d, .42, .25, 780)
        b.put(b.metal(.18, 6000), at + 2 * q, .22, .5); b.put(b.metal(.18, 6000), at + 4 * q, .22, .5)
    elif kind == 'villano':
        for d, v in ((0, .95), (2, .5)): h(d, 78, .55, vol=v)
        for d in (1, 1.5, 2.5): tick(d, .4, .3, 520)
        b.put(b.metal(.16, 5600), at + 1 * q, .22, .4)
    elif kind == 'marcia':
        for d, v in ((0, 1.1), (2, .85)) + (((3, .6), (3.25, .5), (3.5, .7), (3.75, .8)) if fill else ()): h(d, 62, .8, vol=v)
        for d in (1, 1.5, 1.75, 3, 3.5): tick(d, .32, .3, 330)
    elif kind == 'condanna':                            # il rullo che cresce, poi il colpo
        for k in range(beats * 4): h(k / 4, 118, .16, vol=.16 + .34 * k / (beats * 4) * (1.4 if fill else 1), pan=.2 * (-1) ** k, snap=1.6, tone=.35)
        h(0, 42, 1.7, vol=1.25, room=.5); h(2, 46, 1.4, vol=.7, room=.45)
        if fill: b.put(b.metal(2.6, 900, 176), at, .5, 0, .6)
    elif kind == 'campane':
        for d, f in ((0, 330), (2, 247)) if bar % 2 == 0 else ((1, 294),): b.put(b.metal(3.2, 1600, f), at + d * q, .42, .3 * (-1) ** bar, .6)
    else:
        for d, v in ((0, 1.2), (.5, .55)): h(d, 44, 1.6, vol=v, room=.45)
        if fill: h(3, 52, 1.2, vol=.6, room=.45)

VOICE = {'zurna': lambda b, n, l: b.zurna(n, l), 'horn': lambda b, n, l: b.horn(n, l), 'morin': lambda b, n, l: b.bow(n, l, .75, .011, .05, (380, 900), -1), 'flute': lambda b, n, l: b.flute(n, l), 'viella': lambda b, n, l: b.bow(n, l, .5, .006, .07)}
OCT = {'zurna': 24, 'horn': 12, 'morin': 24, 'flute': 24, 'viella': 24}
def compose(name, cfg, war=True, bars=None):
    q = 60 / cfg['bpm'] * (1 if war else 1.35); beats, mode, root = cfg['beats'], cfg['mode'], cfg['root']; bars = bars or max(24, round(62 / (q * beats) / 8) * 8)
    b = Band(bars * beats * q, sum(map(ord, name)) * 7 + war); r = b.rng; one, two = phrase(r, 8, beats, .86 if war else .6), phrase(r, 8, beats, .8 if war else .55, 2)
    chords = [0, 0, 5 if mode in ('eolio', 'dorico') else 1 if mode in ('hijaz', 'frigio') else 3, 0, 3, 4 if mode != 'penta' else 2, 1 if mode in ('hijaz', 'frigio') else 6 if mode != 'penta' else 4, 0]
    N = lambda d: deg(root, mode, d)
    for s in range(bars // 8):                          # sezioni: attacco, tema, tema alto, respiro
        kind = (s % 4) if bars >= 32 else s % 3 + (s % 3 == 0); base = s * 8 * beats * q
        for k in range(8):
            at = base + k * beats * q; c = chords[k % 8]
            low = N(c) - 12
            # bordone
            if cfg['lead'] == 'morin' and k % 2 == 0: b.put(b.throat(root, beats * q * 2 + .4, r.choice([6, 8, 9, 10, 12], 7)), at, .5 if kind != 2 else .32, -.2, .35)
            else: b.put(b.bow(low, beats * q + .25, .35, .003, .25, (250, 700)), at, .55, -.25, .4); b.put(b.bow(low + 7, beats * q + .25, .3, .003, .3, (300, 800)), at, .28, .25, .4)
            # corde: arpeggio che spinge
            steps = beats * (4 if cfg['drums'] in ('galoppo', 'mehter') and war else 2)
            for i in range(steps):
                if r.random() < (.93 if war else .62):
                    d = c + (0, 4, 7, 4, 2, 4, 7, 9)[i % 8] if mode != 'penta' else c + (0, 3, 5, 3, 2, 3, 5, 6)[i % 8]
                    b.put(b.pluck(N(d) + (0 if cfg['pluck'] in ('oud', 'tov') else 12), .9 if war else 1.8, .62 if cfg['pluck'] == 'tov' else .45, (150, 380) if cfg['pluck'] == 'oud' else (200, 480)), at + i * beats * q / steps + r.normal(0, .005), (.5 if i % 2 == 0 else .33) * (1 if kind else .85), .3, .3)
            if war and not (kind == 0 and k < 2): beat(b, cfg['drums'], at, q, beats, k, 8)
            if war and kind == 2 and k in (3, 7): b.put(b.horn(root + 12, beats * q * .9, .8), at, .5, -.4, .45); b.put(b.horn(root + 19, beats * q * .9, .8), at, .34, .4, .45)
        if kind == 0 and s: continue
        tune = one if kind in (0, 1, 2) else two
        for at, l, d in tune:
            if kind == 0 and at < 4 * beats: continue
            n = N(d) + OCT[cfg['lead']] - (12 if cfg['lead'] == 'zurna' and d > 6 else 0); dur = max(.16, l * q * .96); vol = {'viella': .5, 'flute': .55, 'zurna': .55}.get(cfg['lead'], .75)
            b.put(VOICE[cfg['lead']](b, n, dur), base + at * q + r.normal(0, .006), vol, .08, .38)
            if war and kind == 2: b.put(VOICE['viella' if cfg['lead'] != 'viella' else 'horn'](b, n - 12, dur), base + at * q + .012, .42, -.35, .4)
            if l >= 1.5 and cfg['lead'] in ('flute', 'zurna') and d < 8: b.put(VOICE[cfg['lead']](b, N(d + 1) + OCT[cfg['lead']] - (12 if cfg['lead'] == 'zurna' and d > 6 else 0), .09), base + at * q - .07, vol * .5, .08, .38)
    b.save(name, .19 if war else .13)

CALM = {'ottomani': dict(WAR['pascia'], bpm=92, lead='flute'), 'nord': dict(WAR['jarl'], bpm=84, lead='viella'), 'steppa': dict(WAR['khan'], bpm=96)}
# banchetti e fiere, processioni, esecuzioni: brani brevi, quanto la festa
FEASTS = {'festa-banchetto': dict(mode='misolidio', root=48, bpm=144, beats=3, lead='flute', pluck='liuto', drums='villano'), 'festa-processione': dict(mode='dorico', root=45, bpm=76, beats=4, lead='viella', pluck='lira', drums='campane'), 'festa-piazza': dict(mode='frigio', root=38, bpm=70, beats=4, lead='horn', pluck='liuto', drums='condanna')}
if __name__ == '__main__':
    todo = {f'tema-{k}': (v, True) for k, v in WAR.items()} | {f'quiete-{k}': (v, False) for k, v in CALM.items()}
    for n in sys.argv[1:] or [*todo, *FEASTS]: compose(n, FEASTS[n], True, {'festa-banchetto': 24, 'festa-piazza': 8}.get(n, 16)) if n in FEASTS else compose(n, *todo[n])
