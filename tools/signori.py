"""I signori a mezzo busto, per le carte di scelta e i dialoghi: ognuno ha il suo volto, la sua età e i suoi panni.

RENDER_DIR=cartella PHOTO_DIR=… python3 tools/signori.py nome…      (SAMPLES, ALTA=1 per i definitivi)

Volti: deformazioni di MakeHuman (CC0). Capelli, barbe, sopracciglia e pellicce sono peli veri, cresciuti qui.
"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import render_sprites as rs
import persone as P
import umani as U
P.rs, P.UNIT, P.FINE = rs, 1.0, True
bpy, Vector, unit = rs.bpy, rs.Vector, U.unit
OUT = os.environ.get('RENDER_DIR', '/tmp/signori')

both = lambda name, k: {f'{name.replace("*", s)}': k for s in 'lr'}
face = lambda name, k: {f'expression/units/caucasian/{name}': k}
M = 'macrodetails/'
def man(race='caucasian', age=.4, muscle=.5, weight=.3):
    """Un adulto fra i venticinque (0) e i settant'anni (1)."""
    m = {}
    for a, k in (('young', 1 - age), ('old', age)):
        m[M + f'{race}-male-{a}'] = k
        for mu, x in (('maxmuscle', muscle), ('averagemuscle', 1 - muscle)):
            for w, y in (('maxweight', weight), ('averageweight', 1 - weight)):
                if k * x * y: m[M + f'universal-male-{a}-{mu}-{w}'] = k * x * y
    return m
def woman(age=.5, weight=0.0, thin=0.0):
    m = {}
    for a, k in (('young', 1 - age), ('old', age)):
        m[M + f'caucasian-female-{a}'] = k
        for w, y in (('maxweight', weight), ('minweight', thin), ('averageweight', 1 - weight - thin)):
            if k * y: m[M + f'universal-female-{a}-averagemuscle-{w}'] = k * y
    return m
def sided(seed, k=.35):
    """Nessun volto è simmetrico."""
    r = random.Random(seed)
    return {f'asym/asym-{w}-{r.choice("lr")}': r.uniform(.4, 1) * k for w in ('brown-1', 'brown-2', 'cheek-1', 'eye-1', 'eye-3', 'eye-4', 'jaw-1', 'mouth-1', 'mouth-2', 'nose-1', 'nose-2', 'nose-4', 'temple-1')}
scowl = lambda k: {**face('eyebrows-left-down', k), **face('eyebrows-right-down', k * .9), **face('eye-left-slit', k * .25), **face('eye-right-slit', k * .25)}

BLACK, DARK, BROWN, RED, BLOND, GREY, WHITE = (1.0, .1), (.9, .35), (.68, .55), (.5, 1.0), (.36, .5), (.17, .1), (.045, .1)
LORDS = {
    'fango': dict(mix={**man(age=.42, muscle=.35, weight=.8), 'head/head-fat-incr': .55, 'head/head-square': .4, 'nose/nose-scale-horiz-incr': .55, 'nose/nose-volume-incr': .5, 'nose/nose-hump-incr': .4, 'chin/chin-width-incr': .5, 'neck/neck-double-incr': .6, **both('cheek/*-cheek-volume-incr', .5), **both('eyes/*-eye-bag-incr', .7), **both('eyes/*-eye-scale-decr', .35), **both('ears/*-ear-wing-incr', .5), **sided(3, .7), **scowl(.55), **face('mouth-depression', .25)},
        skin='middleage_caucasian_male', tint=(.95, .74, .64), blush=.75, eyes='brownlight', turn=(12, -16, 5, 4), scalp=('incolto', BROWN, .11), beard=('piena', BROWN, .055), brow=(BROWN, 1.3), tunic=(92, 74, 50), mantle=(66, 50, 36), fur=(DARK, .05), trim=None, scar=True, hat='cuffia'),
    'ferro': dict(mix={**woman(.38, thin=.15), 'head/head-rectangular': .35, 'chin/chin-prominent-incr': .35, 'chin/chin-width-incr': .25, 'nose/nose-scale-vert-incr': .3, 'nose/nose-greek-incr': .3, **both('cheek/*-cheek-bones-incr', .6), 'mouth/mouth-scale-vert-decr': .3, **sided(8, .35), **scowl(.3), **face('mouth-compression', .3)},
        skin='middleage_caucasian_female', tint=(1, .88, .82), blush=.3, eyes='ice', turn=(-14, 14, -2, -3), scalp=('raccolti', BLOND, .3), brow=(BROWN, .7), tunic=(52, 64, 88), mantle=(40, 52, 80), fur=None, trim=(186, 188, 190), hat='cerchio', steel=True),
    'corvo': dict(mix={**man(age=.16, muscle=.45, weight=0), 'head/head-fat-decr': .7, 'head/head-triangular': .35, 'nose/nose-curve-convex': .55, 'nose/nose-scale-vert-incr': .5, 'nose/nose-point-down': .4, 'nose/nose-width1-decr': .4, **both('cheek/*-cheek-bones-incr', .7), **both('cheek/*-cheek-volume-decr', .6), 'chin/chin-prominent-incr': .4, 'mouth/mouth-scale-vert-decr': .3, **sided(5, .4), **scowl(.7), **face('mouth-corner-puller', .12)},
        skin='young_caucasian_male', tint=(.93, .8, .75), blush=.15, eyes='grey', turn=(16, -20, 7, -4), scalp=('indietro', BLACK, .13), beard=('pizzo', BLACK, .014), brow=(BLACK, 1.1), tunic=(34, 32, 38), mantle=(24, 23, 28), fur=(BLACK, .06), trim=None),
    'visir': dict(mix={**man('african', .0, .2, 0), **{k: v * .8 for k, v in man(age=.62, muscle=.2, weight=.1).items()}, M + 'african-male-young': .2, M + 'universal-male-young-maxmuscle-averageweight': .1, M + 'universal-male-young-averagemuscle-averageweight': .4, 'nose/nose-hump-incr': .6, 'nose/nose-curve-convex': .5, 'nose/nose-scale-vert-incr': .5, 'nose/nose-point-down': .5, **both('eyes/*-eye-bag-incr', .5), **both('cheek/*-cheek-bones-incr', .5), **sided(11, .4), **face('eyebrows-left-up', .35), **face('eye-right-slit', .3), **face('mouth-corner-puller', .15)},
        skin='middleage_african_male', tint=(1.5, 1.42, 1.36), blush=.15, eyes='brown', turn=(-15, 18, 2, 3), beard=('curata', GREY, .04), brow=(DARK, 1.3), tunic=(196, 178, 138), mantle=(112, 32, 40), fur=None, trim=(196, 152, 66), hat='turbante', cloth=(206, 196, 170)),
    'cenere': dict(mix={**woman(.8, thin=.3), 'head/head-rectangular': .3, 'nose/nose-scale-vert-incr': .4, 'nose/nose-point-down': .3, **both('cheek/*-cheek-bones-incr', .5), **both('cheek/*-cheek-volume-decr', .5), **both('eyes/*-eye-bag-incr', .5), 'mouth/mouth-scale-vert-decr': .5, 'mouth/mouth-laugh-lines-in': .5, **sided(21, .4), **scowl(.25), **face('mouth-compression', .5)},
        skin='old_caucasian_female', tint=(.98, .86, .8), blush=.2, eyes='grey', turn=(10, -14, 6, 2), brow=(GREY, .5), tunic=(120, 114, 106), mantle=(54, 52, 54), fur=None, trim=None, hat='velo', cross=True),
    'volpe': dict(mix={**man(age=.2, muscle=.3, weight=0), 'head/head-triangular': .5, 'head/head-fat-decr': .4, 'nose/nose-point-up': .35, 'nose/nose-scale-vert-incr': .3, 'chin/chin-triangle': .5, **both('cheek/*-cheek-bones-incr', .4), **both('eyes/*-eye-corner2-up', .5), **both('ears/*-ear-wing-incr', .3), **sided(9, .45), **face('eyebrows-left-extern-up', .7), **face('eyebrows-right-down', .25), **face('mouth-corner-puller', .55), **face('eye-right-slit', .35), 'mouth/mouth-dimples-in': .4},
        skin='young_caucasian_male2', tint=(1, .84, .76), blush=.55, freckles=1, eyes='green', turn=(-18, 20, 3, -7), scalp=('mossi', RED, .17), beard=('pizzo', RED, .022), brow=(RED, .9), tunic=(120, 78, 44), mantle=(50, 66, 42), fur=None, trim=(150, 118, 62), hat='berretto'),
    'pascia': dict(mix={**man(age=.55, muscle=.3, weight=.45), 'head/head-round': .3, 'nose/nose-hump-incr': .5, 'nose/nose-scale-depth-incr': .4, 'nose/nose-volume-incr': .3, **both('eyes/*-eye-bag-incr', .6), 'eyebrows/eyebrows-trans-down': .3, **sided(14, .4), **scowl(.2), **face('eyebrows-right-up', .3)},
        skin='middleage_caucasian_male', tint=(.86, .68, .56), blush=.35, eyes='brown', turn=(14, -18, 4, 2), beard=('lunga', GREY, .085), brow=(DARK, 1.5), tunic=(134, 34, 36), mantle=(104, 24, 32), fur=(BROWN, .045), trim=(200, 156, 68), hat='turbante', cloth=(226, 220, 206), big=1.25, plume=True),
    'jarl': dict(mix={**man(age=.48, muscle=.8, weight=.35), 'head/head-square': .5, 'chin/chin-width-incr': .4, 'nose/nose-scale-horiz-incr': .3, 'nose/nose-compression-compress': .3, 'forehead/forehead-nubian-incr': .3, 'eyebrows/eyebrows-trans-forward': .4, **both('cheek/*-cheek-bones-incr', .4), **sided(17, .6), **scowl(.35), **face('mouth-corner-puller', .2)},
        skin='middleage_caucasian_male', tint=(.98, .8, .71), blush=.8, eyes='lightblue', turn=(-16, 18, 4, 3), scalp=('lunghi', BLOND, .34), beard=('intrecciata', BLOND, .11), brow=(BLOND, 1.2), tunic=(56, 72, 80), mantle=(62, 54, 46), fur=(BROWN, .075), trim=(150, 126, 82), scar=False, torque=True),
    'khan': dict(mix={**man('asian', .4, .6, .25), 'head/head-round': .3, **both('cheek/*-cheek-bones-incr', .7), **both('eyes/*-eye-epicanthus-in', .5), 'nose/nose-scale-horiz-incr': .2, **sided(23, .4), **scowl(.4), **face('mouth-corner-puller', .1)},
        skin='middleage_asian_male', tint=(.9, .7, .56), blush=.65, eyes='brown', turn=(15, -19, 5, -3), scalp=('trecce', BLACK, .3), beard=('baffi', BLACK, .05), brow=(BLACK, .8), tunic=(140, 92, 38), mantle=(96, 44, 36), fur=(DARK, .06), trim=(190, 146, 66), hat='colbacco'),
    'siniscalco': dict(mix={**man(age=.8, muscle=.15, weight=.15), 'nose/nose-scale-vert-incr': .3, 'nose/nose-volume-incr': .3, **both('eyes/*-eye-bag-incr', .6), 'mouth/mouth-laugh-lines-in': .5, **both('ears/*-ear-scale-incr', .5), **sided(27, .4), **face('eyebrows-left-inner-up', .5), **face('eyebrows-right-inner-up', .5), **face('mouth-corner-puller', .3)},
        skin='old_caucasian_male', tint=(.97, .82, .74), blush=.45, eyes='blue', turn=(-12, 15, 5, 3), scalp=('corona', WHITE, .035), beard=('curata', WHITE, .035), brow=(WHITE, 1.4), tunic=(86, 38, 36), mantle=(46, 58, 82), fur=(GREY, .03), trim=None, chain=True),
}

# ------------------------------------------------------------------ peli
def shade(c, name):
    if name in rs.MATS: return rs.MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    h, o = nt.nodes.new('ShaderNodeBsdfHairPrincipled'), nt.nodes.new('ShaderNodeOutputMaterial')
    h.parametrization = 'MELANIN'
    for k, v in (('Melanin', c[0]), ('Melanin Redness', c[1]), ('Roughness', .32), ('Radial Roughness', .42), ('Random Color', .7), ('Random Roughness', .2), ('Coat', .05)):
        if k in h.inputs: h.inputs[k].default_value = v
    nt.links.new(h.outputs[0], o.inputs['Surface']); rs.MATS[name] = m
    return m

def curves(pts, r, m):
    """pts: (quanti, passi, 3). Grossi alla radice, a niente in punta."""
    n, k = pts.shape[:2]
    h = bpy.data.hair_curves.new('peli'); h.add_curves([k] * n)
    h.attributes['position'].data.foreach_set('vector', pts.astype('f').ravel())
    a = h.attributes.get('radius') or h.attributes.new('radius', 'FLOAT', 'POINT')
    a.data.foreach_set('value', (np.linspace(1, 0, k) ** .55 * np.ones((n, 1)) * r + r * .08).astype('f').ravel())
    h.materials.append(m); o = bpy.data.objects.new('peli', h); bpy.context.scene.collection.objects.link(o)
    return o

def sample(co, faces, weight, n, rnd):
    """Punti a caso su una superficie, più fitti dove `weight` (per faccia) è più alto; con le normali e i pesi per tornare ai vertici."""
    q = np.array([x if len(x) == 4 else [*x, x[-1]] for x in faces]); a = co[q]
    area = np.linalg.norm(np.cross(a[:, 2] - a[:, 0], a[:, 3] - a[:, 1]), axis=1) * weight
    if area.sum() <= 0: raise ValueError('nessuna zona per i peli')
    i = rnd.choice(len(q), n, p=area / area.sum()); u, v = rnd.random((2, n))
    w = np.stack([(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v], 1)[..., None]
    return q[i], w

class Skin:
    """Tutto quello che i peli non devono attraversare."""
    def __init__(self, *parts):
        self.p = np.concatenate([c for c, _ in parts]); self.n = np.concatenate([n for _, n in parts])
    def push(self, x, gap):
        out = np.empty_like(x)
        for s in range(0, len(x), 1500):
            y = x[s:s + 1500]; d = ((y[:, None] - self.p[None]) ** 2).sum(2); j = d.argmin(1)
            h = ((y - self.p[j]) * self.n[j]).sum(1); near = d[np.arange(len(y)), j] < .0025
            out[s:s + 1500] = y + self.n[j] * (np.maximum(0, gap - h) * near)[:, None]
        return out

def grow(roots, way, length, wall, rnd, steps=18, weight=.35, stiff=.6, curl=0.0, gap=.003):
    """Ciocche guida: partono secondo `way`, poi pesano e scorrono sulla testa. length e weight anche per ciocca."""
    n = len(roots); pts = np.empty((n, steps, 3)); pts[0:, 0] = roots; d = way / np.linalg.norm(way, axis=1, keepdims=True); x = roots.copy()
    L = np.broadcast_to(length, n)[:, None] / (steps - 1); g = np.broadcast_to(weight, n)[:, None]; ph = rnd.uniform(0, math.tau, (n, 2))
    for k in range(1, steps):
        d = d + np.array([0, 0, -1.]) * g * (1 - stiff * .5) * (.25 + k / steps)
        if curl: d = d + curl * np.stack([np.sin(k * .9 + ph[:, 0]), np.cos(k * .9 + ph[:, 1]), 0 * ph[:, 0]], 1)
        d = d / np.linalg.norm(d, axis=1, keepdims=True); y = wall.push(x + d * L, gap)
        d = .6 * d + .4 * (y - x) / np.maximum(1e-9, np.linalg.norm(y - x, axis=1, keepdims=True)); x = y; pts[:, k] = x
    return pts

def lock(guides, each, width, rnd, tip=.35, frizz=.0012):
    """Da ogni ciocca guida, tanti peli: larghi alla radice, raccolti in punta, qualcuno ribelle."""
    n, k = guides.shape[:2]; t = np.linspace(0, 1, k)[None, None, :, None]
    side = rnd.normal(0, 1, (n, each, 1, 3)) * width; out = guides[:, None] + side * (1 - (1 - tip) * t)
    wild = rnd.normal(0, 1, (n, each, 1, 3)) * frizz * rnd.choice([1, 1, 1, 1, 1, 2.2], (n, each, 1, 1)); out = out + wild * (np.arange(k)[None, None, :, None] / k * 2.2) ** 1.2
    wave = rnd.uniform(0, math.tau, (n, each, 1, 3)); out = out + np.sin(np.arange(k)[None, None, :, None] * 1.1 + wave) * frizz * t
    cut = rnd.uniform(.72, 1, (n, each)); out = out.reshape(n * each, k, 3)      # non tutti arrivano in fondo
    s = np.clip(np.arange(k)[None] * cut.reshape(-1)[:, None], 0, k - 1.001); i = s.astype(int); f = (s - i)[..., None]; r = np.arange(len(out))[:, None]
    return out[r, i] * (1 - f) + out[r, np.minimum(i + 1, k - 1)] * f

# ------------------------------------------------------------------ il volto
def complexion(c):
    """Pelle: scansione, rossori, pori e rughe in rilievo, luce che entra."""
    m = bpy.data.materials.new('pelle'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; new, join = nt.nodes.new, nt.links.new
    im = new('ShaderNodeTexImage'); im.image = rs.picture(P.good('skins', c['skin'], '.png')); im.interpolation = 'Cubic'
    where = new('ShaderNodeTexCoord')
    def noise(scale, detail=3, rough=.5):
        n = new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = scale, detail, rough; join(where.outputs['Object'], n.inputs['Vector']); return n.outputs['Fac']
    def ramp(x, a, z, lo=0., hi=1.):
        n = new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; join(x, n.inputs['Value'])
        for k, v in zip(('From Min', 'From Max', 'To Min', 'To Max'), (a, z, lo, hi)): n.inputs[k].default_value = v
        return n.outputs['Result']
    def mix(f, a, col, kind='MULTIPLY'):
        n = new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = kind; (join(f, n.inputs['Factor']) if hasattr(f, 'links') else setattr(n.inputs['Factor'], 'default_value', f))
        join(a, n.inputs['A']); n.inputs['B'].default_value = (*col, 1); return n.outputs['Result']
    def times(a, v):
        n = new('ShaderNodeMath'); n.operation = 'MULTIPLY'; join(a, n.inputs[0]); (join(v, n.inputs[1]) if hasattr(v, 'links') else setattr(n.inputs[1], 'default_value', v)); return n.outputs[0]
    col = mix(1.0, im.outputs['Color'], c['tint'])
    red = new('ShaderNodeVertexColor'); red.layer_name = 'rosso'; sep = new('ShaderNodeSeparateColor'); join(red.outputs['Color'], sep.inputs['Color'])
    col = mix(times(times(sep.outputs['Red'], ramp(noise(55, 5), .32, .62, .35, 1)), c.get('blush', .3)), col, (.92, .5, .44))
    col = mix(ramp(noise(26, 6, .65), .4, .72, 0, .45), col, (.84, .72, .66))
    if c.get('freckles'): col = mix(times(ramp(noise(330, 1), .6, .68, 0, .7), sep.outputs['Red']), col, (.66, .4, .26))
    col = mix(times(sep.outputs['Green'], ramp(noise(900, 2), .3, .7, .75, 1)), col, (.62, .6, .62))        # ombra della barba rasa
    col = mix(sep.outputs['Blue'], col, (.92, .55, .52))                                               # cicatrice
    join(col, b.inputs['Base Color'])
    grey = new('ShaderNodeRGBToBW'); join(im.outputs['Color'], grey.inputs['Color'])
    prev = None
    vor = new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 950; join(where.outputs['Object'], vor.inputs['Vector'])
    for h, s, d in ((grey.outputs['Val'], .9, .006), (noise(240, 4, .6), .4, .0009), (vor.outputs['Distance'], .45, .0005)):
        n = new('ShaderNodeBump'); join(h, n.inputs['Height']); n.inputs['Strength'].default_value, n.inputs['Distance'].default_value = s, d
        if prev: join(prev, n.inputs['Normal'])
        prev = n.outputs['Normal']
    join(prev, b.inputs['Normal']); join(ramp(noise(90, 4), .3, .7, .4, .58), b.inputs['Roughness'])
    b.inputs['Subsurface Weight'].default_value = .4; b.inputs['Subsurface Radius'].default_value = (1, .4, .22); b.inputs['Subsurface Scale'].default_value = .0032
    b.inputs['Specular IOR Level'].default_value = .42
    return m

import time; T0 = time.time()
def portrait(name):
    c = LORDS[name]; rnd = np.random.default_rng(sum(map(ord, name))); random.seed(4)
    she = name in ('ferro', 'cenere'); b = U.Body(c['mix'], 1.68 if she else 1.8); P._bodies['signore'] = b; who = 'signore'
    chest, look, nod, tilt = c['turn']
    p = U.Pose(b, (0, 0, 0), np.eye(3), P.yaw(chest) @ P.pitch(3), P.yaw(look + chest * .3) @ P.pitch(nod) @ P.roll(tilt))
    for s, k in (('L', 1), ('R', -1)): p.arm(s, p.at(f'upperarm01.{s}') + P.yaw(chest) @ np.array([.06, k * .1, -.5]))
    base = U.base(); v = b.v; co = p.skin(v, b.W); g = base['g']['body']
    headw = P.group(b, 'head', 'neck', 'jaw', 'eye', 'special', 'orbic', 'levator', 'oris', 'risorius', 'temporalis', 'oculi', 'tongue')
    top = v[headw > .5][:, 2].max(); show = (v[:, 2] > top - .5) & (np.abs(v[:, 1]) < .2)
    used, f, t = U.part(g, show); me = P.mesh('pelle', co[used], f, t, base['vt'])
    lips = v[[i for q, _ in base['g']['helper-lower-teeth'] for i in q]].mean(0); jaw = b.head['jaw']; (xc, _, _), rx, ry = P.skull(who); r = v[used]
    # zone: rossori (guance, naso, orecchie), barba rasa, cicatrice
    nose = r[(np.abs(r[:, 1]) < .02) & (r[:, 2] > lips[2]) & (r[:, 2] < lips[2] + .07)]; tip = nose[nose[:, 0].argmax()]
    blob = lambda at, s: np.exp(-(((r - at) / s) ** 2).sum(1))
    red = np.clip(sum(blob([tip[0] - .035, k * .042, tip[2] + .0], [.05, .024, .02]) for k in (-1, 1)) + 1.1 * blob(tip, [.02, .014, .012]) + (np.abs(r[:, 1]) > ry + .003) * (r[:, 2] > lips[2]) * .8, 0, 1)
    shave = whiskers(r, lips, jaw, wide=True) * (0 if she else .55)
    scar = np.zeros(len(r))
    if c.get('scar'):
        a, z = np.array([tip[0] - .025, -.03, tip[2] + .062]), np.array([tip[0] - .03, -.05, tip[2] - .02]); s = np.clip(((r - a) @ (z - a)) / ((z - a) @ (z - a)), 0, 1)
        scar = np.exp(-(np.linalg.norm(r - a - s[:, None] * (z - a), axis=1) / .0035) ** 2)
    layer = me.color_attributes.new('rosso', 'FLOAT_COLOR', 'POINT'); layer.data.foreach_set('color', np.stack([red, shave, scar, np.ones(len(r))], 1).astype('f').ravel())
    P.place(me, complexion(c), ('SUBSURF', {'render_levels': 2, 'levels': 0}))
    e, vt, ef, W = b.fit(P.good('eyes', 'high-poly', '.mhclo'))
    P.place(P.mesh('occhi', p.skin(e, W), [x[0] for x in ef], [x[1] for x in ef], vt), P.pictured('occhi', os.path.join(U.GOODS, 'eyes', 'materials', c['eyes'] + '_eye.png'), .04, True, (.5, .47, .45)), ('SUBSURF', {'render_levels': 1, 'levels': 0}))
    P.attach(who, p, 'eyelashes', 'eyelashes01', (.12, .09, .07) if name not in ('siniscalco', 'cenere') else (.5, .45, .4))
    n = U.normals(co[used], f); posed = co[used]; R = p.R['head']; T = p.T['head']; rest = lambda x: (x - T) @ R
    # --- panni
    dress(c, name, p, b, who, she)
    cloth = [(np.array([o.matrix_world @ q.co for q in o.data.vertices]), np.array([q.normal for q in o.data.vertices])) for o in rs.OBJS if o.data and o.data.name.startswith(('tunica', 'manto'))]
    wall = Skin((posed[::1], n), *[(a[::3], q[::3]) for a, q in cloth])
    faces = np.array([x if len(x) == 4 else [*x, x[-1]] for x in f]); mid = r[faces].mean(1)
    def roots(w, k):
        q, u = sample(posed, f, w, k, rnd); m_ = (n[q] * u).sum(1); return (posed[q] * u).sum(1), m_ / np.linalg.norm(m_, axis=1, keepdims=True), (r[q] * u).sum(1)
    # --- sopracciglia
    colour, thick = c['brow']; eye = np.array([b.at if False else e[:, i].mean() for i in range(3)]); ex = e[e[:, 1] > 0].mean(0)
    arch = lambda y: ex[2] + .021 + .006 * np.sin(np.clip((y - .012) / .05, 0, 1) * math.pi * .8)
    ay = np.abs(mid[:, 1]); w = np.exp(-((mid[:, 2] - arch(ay)) / (.0042 if not she else .003)) ** 2) * (ay > .011) * (ay < .056) * (mid[:, 0] > ex[0] - .01) * np.clip((.062 - ay) / .03, .3, 1)
    a, m_, q = roots(w, int(850 * thick)); s = np.sign(q[:, 1])
    way = R @ np.stack([.1 + 0 * s, s * (.35 + np.abs(q[:, 1]) * 14), .75 - np.abs(q[:, 1]) * 19], 0); way = way.T + m_ * .35 + rnd.normal(0, .16, m_.shape)
    L = (.009 if thick < 1.25 else .013) * rnd.uniform(.6, 1.1, len(a)); curves(grow(a, way, L, wall, rnd, 7, .05, gap=.0008), .0001, shade(colour, 'ciglio'))
    if c.get('scalp'): scalp(c, name, mid, xc, top, ry, roots, R, wall, rnd, p, b)
    if c.get('beard'): beard(c, mid, lips, jaw, roots, R, wall, rnd, r)
    # peluria: un velo che prende la luce di taglio
    a, m_, _ = roots((mid[:, 2] > lips[2] - .06) * (mid[:, 0] > jaw[0]) * 1., 5000); curves(grow(a, m_ + [0, 0, -.8], .0035, wall, rnd, 4, .1, gap=.0004), .00002, shade(WHITE, 'peluria'))
    if c.get('fur') and getattr(dress, 'ring', None) is not None: ruff(c, rnd, wall)
    shoot(name, p, top, b)

def whiskers(q, lips, jaw, wide=False):
    """Dove cresce la barba, sul volto a riposo."""
    f = np.clip((q[:, 0] - jaw[0]) / (lips[0] - jaw[0]), 0, 1.2); y = np.abs(q[:, 1]); dz = q[:, 2] - lips[2]
    high = np.interp(f, [0, .25, .55, .8, 1], [.045, .03, .004, .006, .019]); low = np.interp(f, [0, .4, 1], [-.055, -.075, -.075])
    w = 1 / (1 + np.exp((dz - high) / .003)) / (1 + np.exp((low - dz) / .006)) * (q[:, 0] > jaw[0] - .004)
    mouth = np.exp(-(((y / .027) ** 2 + ((dz + .001) / .0115) ** 2) ** 2)); return w * (1 - np.clip(mouth * 1.6, 0, 1))

def beard(c, mid, lips, jaw, roots, R, wall, rnd, r):
    style, colour, length = c['beard']; w = whiskers(mid, lips, jaw); y = np.abs(mid[:, 1]); dz = mid[:, 2] - lips[2]; m = shade(colour, 'barba')
    front = np.clip((mid[:, 0] - jaw[0]) / (lips[0] - jaw[0]), 0, 1.2)
    if style == 'pizzo': w = w * np.where((y < .03) & (front > .55), 1, .03)
    if style == 'baffi': w = w * np.where((y < .034) & (dz > .0), 1, np.where((y < .014) & (dz < -.012), .8, 0))
    k = {'pizzo': 2600, 'baffi': 1500, 'curata': 4200}.get(style, 5200)
    a, n, q = roots(w, k); yy, z = q[:, 1], q[:, 2] - lips[2]; lip = (z > .002) & (np.abs(yy) < .036)
    down = R @ np.stack([np.where(lip, .25, .3), np.where(lip, np.sign(yy) * (.35 + np.abs(yy) * 16), yy * 2.5), np.where(lip, -.75, -1.0)], 0)
    way = down.T + n * np.where(lip, .55, .75)[:, None] + rnd.normal(0, .1 if style != 'piena' else .28, n.shape)
    chin = np.clip(1 - np.abs(yy) / .055, 0, 1) * np.clip((-.005 - z) / .03, 0, 1)
    L = np.where(lip, np.minimum(length, .03 if style != 'baffi' else length), length * (.3 + .7 * chin if style != 'curata' else .5 + .5 * chin)) * rnd.uniform(.7, 1.12, len(a))
    if style in ('pizzo',): L = L * np.where(chin > .3, 1.5, np.where(w[0] * 0 + lip, .8, .35))
    g = grow(a, way, L, wall, rnd, 14, .3, curl={'piena': .2, 'lunga': .08, 'intrecciata': .06}.get(style, .05), gap=.0025)
    if style == 'intrecciata':                                      # due trecce legate, dal mento
        low = (chin > .35) & ~lip
        for s in (-1, 1):
            i = np.nonzero(low & (np.sign(yy) == s))[0]
            if len(i) < 5: continue
            c0 = g[i, 5].mean(0); t = np.linspace(0, 1, 9)[:, None]; line = c0 + (R @ np.array([.012, s * .006, -.115])) * t; ph = i % 3 * math.tau / 3
            spin = np.stack([np.cos(np.linspace(0, 11, 9)[None] + ph[:, None]), np.sin(np.linspace(0, 22, 9)[None] + 2 * ph[:, None]), 0 * ph[:, None] + np.zeros(9)], 2) * .0062 * (1 - .5 * t.T[..., None])
            g[i, 5:] = line[None] + spin
            at = line[-2]; P.tube([at + [0, 0, .006], at - [0, 0, .008]], .0068, P.brass(), 14)
    curves(lock(g, 7, .0016, rnd, .75, .0008), .000075, m)

def scalp(c, name, mid, xc, top, ry, roots, R, wall, rnd, p, b):
    style, colour, length = c['scalp']; m = shade(colour, 'capelli')
    a = np.degrees(np.abs(np.arctan2(mid[:, 1], mid[:, 0] - xc))); z = mid[:, 2] - top
    line = np.interp(a, [0, 28, 48, 64, 74, 80, 104, 112, 145, 180], [-.05, -.047, -.05, -.068, -.12, -.1, -.1, -.165, -.2, -.205])
    w = 1 / (1 + np.exp((line - z) / .0025)) * (np.abs(mid[:, 1]) < ry + .008)
    if style == 'corona': w = w * np.clip((-z - .075) / .02, 0, 1) * (a > 62)
    if c.get('hat') in ('cuffia', 'berretto', 'colbacco'): w = w * np.clip((-z - .098) / .01, 0, 1)      # sotto il copricapo no
    q_, n, q = roots(w, 2400 if style != 'corona' else 1700); x = (q[:, 0] - xc) / .1; s = np.sign(q[:, 1] + 1e-9); side = np.abs(q[:, 1]) / ry; g = .3; curl = .03; lift = .5; stiff = .6
    if style == 'indietro': way = np.stack([-1.2 + 0 * x, q[:, 1] * 2, -.1 - .3 * side], 1); lift = .32; g = .16; length = np.where(x > .2, length, length * .75)
    elif style == 'incolto': way = np.stack([.35 * x - .2, s * (.7 + 0 * x), -.8 + 0 * x], 1); curl = .16; lift = .35; g = .45
    elif style == 'corona': way = np.stack([-.5 + 0 * x, s * .3, -.8 + 0 * x], 1); lift = .45; curl = .1
    elif style == 'mossi': way = np.stack([-.35 + 0 * x, s * (.8 + 0 * x), -.55 + 0 * x], 1); curl = .2; lift = .4; g = .4
    elif style == 'lunghi': way = np.stack([-.75 + 0 * x, s * .55, -.5 + 0 * x], 1); lift = .3; g = .5; curl = .05
    elif style in ('raccolti', 'trecce'): way = np.stack([-1.0 + 0 * x, s * (.35 + .2 * side), -.45 - .3 * side], 1); lift = .1; g = .3; length = .17
    if c.get('hat') in ('cuffia', 'berretto', 'colbacco'): lift *= .5
    way = (R @ way.T).T + n * lift + rnd.normal(0, .07 if style in ('raccolti', 'indietro', 'trecce') else .14, n.shape)
    gd = grow(q_, way, np.broadcast_to(length, len(q_)) * rnd.uniform(.82, 1.08, len(q_)), wall, rnd, 22 if style in ('lunghi', 'mossi') else 16, g, stiff, curl, gap=.004)
    curves(lock(gd, 22, .0021, rnd, .5, .0007 if style != 'incolto' else .0013), .000085, m)
    if style in ('raccolti', 'trecce'):                             # due trecce che scendono davanti alle spalle
        for s in (-1, 1):
            h = p.skin(b.v, b.W); start = R @ np.array([xc - .012, s * (ry + .004), top - .135]) + p.T['head']
            chain = [start]
            d = np.array([.05, s * .5, -1.])
            for k in range(34):
                nx = wall.push((chain[-1] + unit(d) * .0105)[None], .017)[0]; d = np.array([.12 if k > 8 else .0, s * (.35 if k < 10 else -.05), -1.]); chain.append(nx)
            line = np.array(chain); t = np.linspace(0, 1, len(line))[None, :, None]; ways = np.gradient(line, axis=0); ways /= np.linalg.norm(ways, axis=1, keepdims=True); e1 = np.cross(ways, [1, 0, .2]); e1 /= np.linalg.norm(e1, axis=1, keepdims=True); e2 = np.cross(ways, e1)
            ph = np.repeat(np.arange(3) * math.tau / 3, 420); u = np.linspace(0, 19, len(line))[None]
            c1, c2 = np.cos(u + ph[:, None])[..., None] * .0095, np.sin(2 * (u + ph[:, None]))[..., None] * .0055
            jit = rnd.normal(0, .0027, (len(ph), 1, 2)); fat = 1 - .45 * t
            curves(line[None] + (e1[None] * (c1 + jit[..., :1]) + e2[None] * (c2 + jit[..., 1:])) * fat + rnd.normal(0, .00035, (len(ph), len(line), 3)), .00012, m)
            P.tube([line[-3] + [0, 0, .004], line[-3] - [0, 0, .01]], .0085, P.brass() if style == 'trecce' else P.polished(), 14)

# ------------------------------------------------------------------ i panni
def weave(name, c, gold=False):
    """Panno fitto; con `gold` un broccato a losanghe."""
    m = P.stuff('tela ' + name, c, 'rough_linen', 5.5, .75, .0022, .82, dirt=.3, folds=.0022, sheen=.25)
    if gold and not m.get('broccato'):
        m['broccato'] = 1; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value = .55; b.inputs['Roughness'].default_value = .42
    return m

def dress(c, name, p, b, who, she):
    cut = P.garment(who, .5, .98, .014, 1.3, top=1.56 if not she else 1.55)
    solid = (p.skin(b.v, b.W), [x for x, _ in U.base()['g']['body']]); n = max(max(x) for x in solid[1]) + 1; solid = (solid[0][:n], solid[1])
    tunic = P.drape(cut, p, belt=.1, collider=solid, stiff=.3, gap=.008); m = weave('tunica', c['tunic'])
    P.place(P.mesh('tunica', tunic, cut['faces']), m if not c.get('steel') else m, ('SOLIDIFY', {'thickness': .003}), ('SUBSURF', {'render_levels': 2, 'levels': 0}))
    neck = p.at('neck01'); C = p.R['spine01']; dress.ring = None
    # scollo: un colletto alto, orlato
    base_ = p.at('spine01', 'tail') * .5 + neck * .5; pts = []
    skin = solid[0]
    def around(z, more, k=48, tilt=.0):
        near = skin[np.abs(skin[:, 2] - z) < .012]; near = near[np.linalg.norm(near[:, :2] - base_[:2], axis=1) < .1]; o = []
        for i in range(k):
            a = i / k * math.tau; d = np.array([math.cos(a), math.sin(a)]); s = (near[:, :2] - near[:, :2].mean(0)) @ d; r_ = s.max() + more; o.append([*(near[:, :2].mean(0) + d * r_), z + tilt * math.cos(a)])
        return np.array(o)
    z0 = neck[2] - .005; rings = [around(z0 + h, more, tilt=-.012) for h, more in ((-.035, .02), (-.02, .012), (0, .008), (.016, .009), (.018, .012), (.0, .013))]
    k = 48; co = np.concatenate(rings); f = [(j * k + i, j * k + (i + 1) % k, (j + 1) * k + (i + 1) % k, (j + 1) * k + i) for j in range(len(rings) - 1) for i in range(k)]
    P.place(P.mesh('colletto', co, f), weave('orlo', c['trim'], True) if c.get('trim') else weave('camicia', (190, 178, 152)), ('SUBSURF', {'render_levels': 2, 'levels': 0}))
    # il manto: un cerchio di panno posato sulle spalle, aperto davanti
    nx, nz = 84, 40; ct = (p.at('upperarm01.L') + p.at('upperarm01.R')) / 2; top_ = tunic[np.linalg.norm(tunic[:, :2] - ct[:2], axis=1) < .1][:, 2].max(); g = []
    open_ = math.radians(30 if name not in ('cenere',) else 7); front = math.atan2(C[1, 0], C[0, 0])
    for j in range(nz + 1):
        v = j / nz
        for i in range(nx + 1):
            a = open_ * (.45 + .75 * v) + (math.tau - 2 * open_ * (.45 + .75 * v)) * i / nx; wave = 1 + .05 * v * math.sin(a * 11 + 1.3 * math.sin(a * 3)); h = min(v / .42, 1); d = max(0, v - .42) / .58
            lx, ly = (.088 + .125 * h) * wave, (.092 + .19 * h) * wave; q = np.array([math.cos(a) * lx - .012, math.sin(a) * ly]); w = front
            g.append([ct[0] + q[0] * math.cos(w) - q[1] * math.sin(w), ct[1] + q[0] * math.sin(w) + q[1] * math.cos(w), top_ + .022 - .027 * h - .34 * d])
    g = np.array(g); f = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(nz) for i in range(nx)]
    pin = np.zeros(len(g)); pin[:nx + 1] = .55
    cutm = {'co': g, 'faces': f, 'body': None, 'key': ('manto', name, 6), 'waist': 0, 'arm': np.zeros(len(g)), 'W': None}
    class Still: skin = staticmethod(lambda a, w: g)
    out = P.drape(cutm, Still, collider=(tunic, cut['faces']), gap=.012, pinned=pin, frames=34, stiff=.12)
    cols = [f_[0] % (nx + 1) for f_ in f]; edge = np.array([q < 2 or q >= nx - 2 or f_[0] < 2 * (nx + 1) for q, f_ in zip(cols, f)])
    thick = ('SOLIDIFY', {'thickness': .005}), ('SUBSURF', {'render_levels': 2, 'levels': 0})
    for keep, mt, nm in ((~edge if c.get('trim') else edge | True, weave('manto', c['mantle']), 'manto'), (edge if c.get('trim') else edge & False, weave('orlo', c.get('trim') or (0, 0, 0), True), 'mantorlo')):
        u, fs = P.some(f, keep)
        if fs: P.place(P.mesh(nm, out[u], fs), mt, *thick)
    ring = out[:3 * (nx + 1)].reshape(3, nx + 1, 3); dress.ring = (ring, U.normals(out, f)[:3 * (nx + 1)].reshape(3, nx + 1, 3))
    # fibbia, dove i lembi si incontrano
    l, r_ = out[7 * (nx + 1)], out[7 * (nx + 1) + nx]; way = C @ np.array([1, 0, 0.])
    if name != 'cenere':
        for q in (l, r_):
            with P.On(at=q + way * .012, up=way, front=(0, 0, 1)): P.lathe([(.001, .005), (.006, .0045), (.0085, .002), (.012, .0035), (.0135, 0)], P.brass(), n=28)
        P.tube([l + (r_ - l) * t + way * .012 - [0, 0, .035 * math.sin(math.pi * t)] for t in np.linspace(0, 1, 14)], .0022, P.brass(), 8)
    if c.get('torque'):
        o = around(z0 - .012, .024, 60); P.tube([q + [0, 0, .0] for q in o[4:-4]] if False else list(np.roll(o, -30, 0)[3:-3]) if False else [*o, o[0]], .0065, P.brass(), 10)
    if c.get('chain') or c.get('cross'):
        n_ = 44; line = []
        for i in range(n_ + 1):
            t = i / n_ * 2 - 1; q = ct + C @ np.array([.3, t * .085, -.02 - .15 * (1 - t * t)]); near = tunic[np.argsort(((tunic - q)[:, 1:] ** 2).sum(1) - (tunic[:, 0] > ct[0]) * 1)[:6]]; line.append([near[:, 0].max() + .012, q[1], q[2]])
        for i, q in enumerate(line[:-1]): P.tube([q, line[i + 1]], .0038 if i % 2 else .0024, P.brass() if c.get('chain') else P.iron(), 8)
        m_ = np.array(line[n_ // 2]); mt = P.brass()
        if c.get('cross'): P.tube([m_ + [.002, 0, 0], m_ + [.002, 0, -.06]], .0045, P.iron(), 8); P.tube([m_ + [.002, -.017, -.02], m_ + [.002, .017, -.02]], .0045, P.iron(), 8)
        else:
            with P.On(at=m_ - [0, 0, .02], up=way, front=(0, 0, 1)): P.lathe([(.001, .006), (.012, .005), (.016, .002), (.021, .005), (.024, 0)], mt, n=32)
    if c.get('steel'):                                              # gorgiera d'acciaio
        o = [around(z0 + h, more, 56, -.02) for h, more in ((.02, .016), (.01, .013), (-.012, .015), (-.03, .024), (-.046, .036), (-.05, .038))]; q = np.concatenate(o); k = 56
        P.place(P.mesh('gorgiera', q, [(j * k + i, j * k + (i + 1) % k, (j + 1) * k + (i + 1) % k, (j + 1) * k + i) for j in range(len(o) - 1) for i in range(k)]), P.polished(), ('SOLIDIFY', {'thickness': .003}), ('SUBSURF', {'render_levels': 2, 'levels': 0}))
        for r_ in (o[0], o[-1]): P.tube([*r_, r_[0]], .0032, P.brass(), 8)
    hats(c, name, p, b, who)

def hats(c, name, p, b, who):
    hat = c.get('hat')
    if not hat: return
    (x, _, top), rx, ry = P.skull(who); R = ry + .012; sq = ((rx + .012) / R, 1)
    if hat == 'velo':
        veil(c, p, b, who, x, top, ry); return
    wrap.pose = p
    with P.On(p, 'head'):
        if hat == 'cuffia':                                       # cuffia di cuoio cucita a spicchi, coi lacci sciolti
            m = P.leather('cuffia', (74, 48, 30), .6)
            P.lathe(soft([(.001, .102), (R * .45, .098), (R * .8, .074), (R * .99, .03), (R * 1.02, -.004), (R * 1.0, -.016)]), m, (x, 0, top - .093), sq, n=96, thick=.004, bumps=lambda a, z: -.012 * math.exp(-((((a / math.tau * 6) % 1) - .5) / .03) ** 2) + .006 * math.sin(a * 5 + z * 60))
            P.tube([(x + math.cos(a) * R * 1.03 * sq[0], math.sin(a) * R * 1.03, top - .104) for a in np.linspace(0, math.tau, 49)], .0062, P.leather('orlo cuffia', (48, 32, 22), .5), 8)
        elif hat == 'cerchio':                                    # un cerchio d'acciaio e oro, sulla fronte
            for h, r_, m in ((-.062, .0045, P.brass()), (-.052, .0065, P.polished()), (-.042, .0045, P.brass())):
                P.tube([(x + math.cos(a) * (R + .004) * sq[0], math.sin(a) * (R + .004), top + h + .012 * math.cos(a)) for a in np.linspace(0, math.tau, 65)], r_, m, 8)
            for k in range(-2, 3):
                a = k * .42; rs.sphere(x + math.cos(a) * (R + .011) * sq[0], math.sin(a) * (R + .011), top - .052 + .012 * math.cos(a), .0052 if k else .0085, rs.mat('zaffiro', (24, 52, 120), rough=.08))
        elif hat == 'turbante': wrap(c, x, top, R, sq)
        elif hat == 'berretto':
            m = weave('berretto', (52, 72, 44))
            P.lathe(soft([(.001, .118), (R * .35, .12), (R * .75, .112), (R * 1.08, .085), (R * 1.2, .05), (R * 1.12, .018), (R * 1.02, .002), (R * 1.03, -.012)]), m, (x - .008, .012, top - .088), sq, n=96, thick=.004, bumps=lambda a, z: (.05 * math.sin(a * 2 + 1) + .02 * math.sin(a * 7 + z * 40) + .012 * math.sin(a * 17)) * min(1, max(0, z) * 25))
            P.tube([(x + math.cos(a) * R * 1.05 * sq[0], math.sin(a) * R * 1.05, top - .094 + .006 * math.cos(a)) for a in np.linspace(0, math.tau, 65)], .0085, weave('fascia', (36, 48, 32)), 10)
            rnd = np.random.default_rng(2); t = np.linspace(0, 1, 30)[:, None]; at = lambda t: np.array([x + .02, -R * 1.08, top - .085]) * (1 - t) + np.array([x - .15, -R * 1.5, top + .11]) * t + np.array([.0, -.01, .055]) * np.sin(t * math.pi)
            P.tube(list(at(t)), [.0016 * (1 - .8 * q) for q in t[:, 0]], P.cloth('rachide', (206, 190, 150)), 6)
            u = rnd.uniform(.12, .99, 5200)[:, None]; s = rnd.choice([-1, 1], (5200, 1)); wid = .02 * np.sin(np.clip(u * 1.05, 0, 1) * math.pi) ** .6; e = at(u); d = np.array([-.4, -.25, .5]); o = np.array([.3, -.35, -.05]) / .46
            strands_ = np.stack([e + (d * .5 * (k / 5) + o * s * (k / 5)) * wid * rnd.uniform(.9, 1.05, (5200, 1)) for k in range(6)], 1); M4 = p.R['head']; curves(strands_ @ M4.T + p.T['head'], .00014, shade((.35, 1.0), 'penna'))
        elif hat == 'colbacco':
            m = weave('feltro', (112, 36, 32))
            P.lathe(soft([(.001, .2), (.012, .19), (R * .35, .15), (R * .7, .1), (R * .98, .04), (R * 1.02, .0)]), m, (x, 0, top - .085), sq, n=72, thick=.004, bumps=lambda a, z: .012 * math.sin(a * 6))
            rs.sphere(x, 0, top + .118, .012, P.brass())
            for k in range(6): a = k * math.tau / 6; P.tube([(x + math.cos(a) * r_ * sq[0], math.sin(a) * r_, top - .085 + h) for r_, h in soft([(R * 1.03, .0), (R * .99, .041), (R * .71, .101), (R * .36, .151), (.014, .191)])], .0028, P.brass(), 6)
            P.tube([(x + math.cos(a) * (R + .006) * sq[0], math.sin(a) * (R + .006), top - .058) for a in np.linspace(0, math.tau, 65)], .0175, weave('sotto il pelo', (44, 32, 24)), 12)
            rnd = np.random.default_rng(6); n = 26000; a, q = rnd.uniform(0, math.tau, n), rnd.uniform(-1.5, 1.9, n); rad = np.stack([np.cos(a) * sq[0], np.sin(a), 0 * a], 1); z = np.array([0, 0, 1.])
            o = rad * (R + .008) + (rad * np.cos(q)[:, None] + z * np.sin(q)[:, None]) * .017 + [x, 0, top - .058]; d = rad * np.cos(q)[:, None] + z * (np.sin(q)[:, None] * .8 - .1) + rnd.normal(0, .3, (n, 3))
            t = np.linspace(0, 1, 6)[None, :, None]; h = o[:, None] + d[:, None] * .026 * t + np.array([0, 0, -.006]) * t ** 2; curves(h @ p.R['head'].T + p.T['head'], .00011, shade(DARK, 'colbacco'))

def soft(prof, times=2):
    """Smussa un profilo: niente spigoli da pentolone."""
    for _ in range(times): prof = [prof[0], *[tuple(a * (1 - t) + b * t for a, b in zip(p, q)) for p, q in zip(prof, prof[1:]) for t in (.25, .75)], prof[-1]]
    return prof

def wrap(c, x, top, R, sq):
    """Turbante: fasce sovrapposte, avvolte di sbieco una sull'altra; una pelle sola, senza buchi."""
    big = c.get('big', .9); m = weave('fascia turbante', c['cloth']); rnd = random.Random(5); low, high = top - .092, top + .012 + .03 * big; tall = high - low
    P.lathe(soft([(.001, tall + .022), (R * .45, tall + .018), (R * .8, tall - .012), (R * .9, .02)]), weave('calotta', c['mantle']), (x - .004, 0, low), sq, n=64, bumps=lambda a, z: .008 * math.sin(a * 14))
    n, rows = 288, 130; a = np.linspace(0, math.tau, n, endpoint=False)[None]; t = np.linspace(0, 1, rows)[:, None]
    body = R * (1.0 + (.03 + .19 * big) * np.sin(math.pi * np.clip(.12 + t * .86, 0, 1)) ** .8) - .012 * t; relief = np.zeros((rows, n)); bands = 15 if big < 1.2 else 19
    for k in range(bands):
        q = k / (bands - 1); ph = rnd.uniform(0, 6); lean = (1 if k % 2 else -1) * rnd.uniform(.1, .2) * (1 - .3 * q); w = rnd.uniform(.085, .13)
        mid = .05 + .9 * q + lean * np.sin(a + (0 if k % 2 else .5)) * np.sin(math.pi * np.clip(q + .12, 0, 1)) + .012 * np.sin(a * 3 + ph); d = (t - mid) / w
        relief = np.maximum(relief, np.sqrt(np.clip(1 - d * d, 0, 1)) * (.0135 + .0025 * np.sin(a * 2 + ph)) + (np.abs(d) < 1) * .0011 * np.sin(d * 8 + a * 2 + ph) + rnd.uniform(0, .0025) * (np.abs(d) < 1))
    rad = body + relief; z = low + tall * t + .006 * np.sin(a * 2 + 1) * t; co = np.stack([x - .004 + np.cos(a) * rad * sq[0], np.sin(a) * rad, np.broadcast_to(z, rad.shape)], 2)
    lid = co[-1] * 1; ring2 = np.stack([x - .004 + np.cos(a[0]) * R * .72 * sq[0], np.sin(a[0]) * R * .72, 0 * a[0] + high - .012], 1); foot = np.stack([x - .004 + np.cos(a[0]) * R * .96 * sq[0], np.sin(a[0]) * R * .96, 0 * a[0] + low + .006], 1)
    co = np.concatenate([foot, co.reshape(-1, 3), ring2]); rows += 2
    P.place(P.mesh('turbante', co, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(rows - 1) for i in range(n)]), m)
    if c.get('plume'):
        rnd2 = np.random.default_rng(1); at = np.array([x + R * 1.36 * sq[0], 0, top - .012])
        rs.sphere(at[0] + .012, 0, at[2], .0125, rs.mat('rubino', (150, 14, 24), rough=.06)); P.tube([(at[0] + .01 + .0 * math.cos(a), math.sin(a) * .016, at[2] + math.cos(a) * .016) for a in np.linspace(0, math.tau, 25)], .0035, P.brass(), 8)
        n = 5200; u = rnd2.uniform(.02, 1, (n, 1)); e = at + [.004, 0, .014] + np.array([.012, 0, .1]) * u + np.array([.03, 0, 0]) * u ** 3; s = rnd2.normal(0, 1, (n, 3)) * [.5, 1, .3]     # l'aigrette: un ciuffo d'airone
        k = np.linspace(0, 1, 7)[None, :, None]; h = e[:, None] + (s * .02 * np.sin(np.clip(u + .12, 0, 1) * math.pi) ** .7)[:, None] * k + np.array([0, 0, .02]) * k * (1 - .5 * k)
        curves(h @ wrap.pose.R['head'].T + wrap.pose.T['head'], .00012, shade((.02, .1), 'airone'))

def veil(c, p, b, who, x, top, ry):
    """Soggolo di lino attorno al viso e, sopra, un velo di lana che cade sulle spalle."""
    v = b.v; f_, _ = zip(*U.base()['g']['body']); co = p.skin(v, b.W); z = v[:, 2] - top; y = np.abs(v[:, 1]); near = P.group(b, 'head', 'neck', 'jaw', 'eye', 'special', 'orbic', 'levator', 'oris', 'risorius', 'temporalis', 'oculi') > .5
    oval = ((y / .06) ** 2 + ((z + .128) / .084) ** 2 < 1) & (v[:, 0] > x - .005); lino = weave('lino', (206, 200, 186))
    P.shell(who, co, near & ~oval & (z > -.27), lino, .006, 14, .004)
    # il velo: un telo ad arco, tenuto in cima, che il corpo sostiene
    nx, ny = 46, 100; R = ry + .024; arc = math.pi * R / 2; drop = .27; g = []
    for i in range(nx + 1):
        u = i / nx; xx = x + .082 - .24 * u; rr = R * (1 - .55 * max(0, u - .5) ** 1.5); up = -.028 * (max(0, .3 - u) / .3) ** 2 - .1 * max(0, u - .55) ** 1.4
        for j in range(ny + 1):
            s = (j / ny * 2 - 1) * (arc + drop); a = min(abs(s), arc) / R; d = max(0, abs(s) - arc); w = 1 if s > 0 else -1
            g.append([xx - .02 * (abs(s) / arc if d == 0 else 1) - .1 * d - .012 * d / drop * math.sin(u * 19), w * (math.sin(a) * rr + d * .3 + .016 * d / drop * math.sin(u * 23 + 1)), top - R * .98 + math.cos(a) * R * 1.12 + up - d])
    g = np.array(g); f = [(i * (ny + 1) + j, i * (ny + 1) + j + 1, (i + 1) * (ny + 1) + j + 1, (i + 1) * (ny + 1) + j) for i in range(nx) for j in range(ny)]
    M4, T4 = p.R['head'], p.T['head']; w_ = np.clip((g[:, 2] - (top - .2)) / .06, 0, 1)[:, None]; posed = (g @ M4.T + T4) * w_ + (g @ (M4 * .5 + p.R['spine01'] * .5).T + T4 * .5 + p.T['spine01'] * .5) * (1 - w_)
    pin = np.where(g[:, 2] > top - .06, .8, 0.); solid = np.concatenate([co]); fs = [q for q in f_]; n = max(max(q) for q in fs) + 1
    class Still: skin = staticmethod(lambda a, w: posed)
    out = P.drape({'co': posed, 'faces': f, 'body': None, 'key': ('velo', 3), 'waist': 0, 'arm': np.zeros(len(g)), 'W': None}, Still, collider=(solid[:n], fs), gap=.016, pinned=pin, frames=22, stiff=.2)
    P.place(P.mesh('velo', out, f), weave('velo', (48, 46, 49)), ('SOLIDIFY', {'thickness': .004}), ('SUBSURF', {'render_levels': 2, 'levels': 0}))

def ruff(c, rnd, wall):
    """Collo di pelliccia, folto, sull'orlo del manto."""
    colour, length = c['fur']; (ring, nor) = dress.ring; n = 110000; i = rnd.integers(0, ring.shape[1] - 1, n); t, u = rnd.random((2, n, 1)); spread = .035 + length * .55
    a = ring[1][i] * (1 - t) + ring[1][i + 1] * t; m = nor[1][i]; out = ring[2][i] - ring[0][i]; out = out / np.linalg.norm(out, axis=1, keepdims=True); out[:, 2] -= .0
    s = (u - .35) * spread * 2; base = wall.push(a + out * np.maximum(-.012, s), .004); fall = np.array([0, 0, -1.])
    d = m * rnd.uniform(.4, 1.1, (n, 1)) + out * (.75 + 0 * s) + fall * .3 + rnd.normal(0, .28, (n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); L = length * rnd.uniform(.35, 1.15, (n, 1)) * (1 - .35 * np.abs(u - .35)); k = np.linspace(0, 1, 8)[None, :, None]
    clump = np.sin(i * .9)[:, None] * .15; curves(base[:, None] + (d + clump * out)[:, None] * L[:, None] * k + fall * L[:, None] * .45 * k ** 2, .00015, shade(colour, 'pelliccia'))

# ------------------------------------------------------------------ la posa
def shoot(name, p, top, b):
    sc = bpy.context.scene; hi = 1.5 if os.environ.get('ALTA') else 1
    sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples = round(420 * hi), round(480 * hi), int(os.environ.get('SAMPLES', 96))
    sc.cycles.transparent_max_bounces = 16; sc.cycles.max_bounces = 6; sc.cycles.denoising_prefilter, sc.cycles.denoising_quality = 'ACCURATE', 'HIGH'
    sc.cycles_curves.shape = 'RIBBONS'
    crown = p.R['head'] @ np.array([P.skull('signore')[0][0], 0, top]) + p.T['head']; tall = {'pascia': .1, 'visir': .055, 'khan': .1, 'volpe': .06}.get(name, .0)
    mid = Vector((crown[0] * .6, crown[1] * .6, crown[2] - .15 + tall * .55)); high = .47 + tall * .75
    look = Vector((1, -.12, .03)).normalized(); cam = sc.camera; cam.data.type, cam.data.lens, cam.data.sensor_fit, cam.data.sensor_height = 'PERSP', 105, 'VERTICAL', 24
    far = high / 24 * 105; cam.location = mid + look * far; cam.rotation_euler = look.to_track_quat('Z', 'Y').to_euler(); cam.data.clip_start = .01
    for n in ('sun', 'rim', 'ground'):
        if n in bpy.data.objects: bpy.data.objects[n].hide_render = True
    def lamp(way, dist, size, power, tint):
        l = bpy.data.lights.new('luce', 'AREA'); l.shape, l.size, l.energy, l.color = 'DISK', size, power, tint; o = bpy.data.objects.new('luce', l); sc.collection.objects.link(o)
        w = Vector(way).normalized(); o.location = mid + w * dist; o.rotation_euler = w.to_track_quat('Z', 'Y').to_euler()
    # finestra alta di lato, focolare dall'altra parte, e un taglio freddo alle spalle
    lamp((1, -.95, .85), 1.3, .38, 24, (1, .95, .88)); lamp((.8, 1.2, -.15), 1.5, .8, 2.6, (1, .76, .54)); lamp((1, -.1, -.1), 1.6, .28, 3.2, (1, .96, .9)); lamp((-1, .9, .7), 1.2, .35, 20, (.72, .84, 1)); lamp((-.9, -1, .35), 1.3, .3, 8, (1, .8, .6))
    bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value, bg.inputs['Strength'].default_value = (.5, .46, .42, 1), .16
    sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .35
    print('PRONTO', name, round(time.time() - T0), flush=True); os.makedirs(OUT, exist_ok=True); sc.render.filepath = os.path.join(OUT, f'signore-{name}.png'); bpy.ops.render.render(write_still=True); print('SIGNORE', name, flush=True)

if __name__ == '__main__':
    for who in sys.argv[1:] or LORDS:
        rs.setup(); rs.LIVE, rs.STATIC = True, False; rs.MATS.clear(); rs.OBJS.clear(); P._bodies.clear(); P._cuts.clear(); portrait(who)
