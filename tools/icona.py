"""L'icona: una torre di vedetta su uno sperone di roccia, il fuoco d'allarme acceso, i monti innevati al crepuscolo.

    PHOTO_DIR=... python tools/icona.py       (serve bpy, opencv e un compilatore C)

Pietra, roccia, neve e cielo sono scansioni di Poly Haven (CC0); il rilievo è geometria vera, non solo ombreggiatura.
Il rogo è un fluido in tre dimensioni (tools/rogo.c), su un piano che illumina davvero la torre.
SCALE=.5 SAMPLES=32 per una prova. KEEP=file.png conserva il quadro intero; READ=file.png riparte da quello.
"""
import math, os, random, subprocess, sys, tempfile
import numpy as np
import cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SIDE, SCALE, SAMPLES = 1024, float(os.environ.get('SCALE', 1)), int(os.environ.get('SAMPLES', 256))
rnd = random.Random(4)
HALF, TOP = .92, 4.0                           # mezzo lato della torre, quota del camminamento

# ---------------------------------------------------------------- superfici
RELIEF = {}
def relief(name):
    if name not in RELIEF:
        im = cv2.imread(assets.texture(name, '2k')[1], cv2.IMREAD_GRAYSCALE).astype(np.float32)
        lo, hi = np.percentile(im, (1, 99))
        RELIEF[name] = cv2.GaussianBlur(np.clip((im - lo) / (hi - lo), 0, 1), (0, 0), 1.6)
    return RELIEF[name]

def sample(im, u, v):
    h, w = im.shape
    x, y = (u % 1) * w - .5, ((1 - v) % 1) * h - .5
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = x - i, y - j
    g = lambda q, p: im[q % h, p % w]
    return (g(j, i) * (1 - a) + g(j, i + 1) * a) * (1 - b) + (g(j + 1, i) * (1 - a) + g(j + 1, i + 1) * a) * b

def noise2(x, y, seed):
    """Rumore di valori, liscio."""
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    a, b = x - i, y - j
    a, b = a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10)
    def h(p, q):
        n = (p * 374761393 + q * 668265263 + seed * 974634777) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffff) / 65535
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b

def ridged(x, y, seed, octaves=9, gain=.5):
    """Creste: ogni ottava pesa dove la precedente è alta, come fa l'erosione."""
    out, amp, weight = 0, .5, 1
    for o in range(octaves):
        n = (1 - np.abs(noise2(x, y, seed + o) * 2 - 1)) ** 2 * weight
        weight = np.clip(n * 1.6, 0, 1)
        out = out + n * amp
        amp *= gain
        x, y = x * 1.98 * .8 - y * 1.98 * .6 + 3.7, x * 1.98 * .6 + y * 1.98 * .8 + 1.3
    return out

def wobble(P):
    return (noise2(P[..., 0] * 5 + P[..., 2] * 3, P[..., 1] * 5 - P[..., 2] * 4, 7) - .5)

def grid(name, G, UV, mat):
    """Griglia di punti con le sue coordinate di trama."""
    import bpy
    h, w = G.shape[:2]
    k = np.arange(h * w).reshape(h, w)
    F = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.vertices.add(h * w); me.vertices.foreach_set('co', G.reshape(-1).astype(np.float32))
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.reshape(-1))
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 4))
    me.update(calc_edges=True)
    me.uv_layers.new(name='uv').data.foreach_set('uv', UV.reshape(-1, 2)[F.reshape(-1)].reshape(-1).astype(np.float32))
    me.shade_smooth()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o

def block(at, size, mat, skin, rep=.5, amp=.03, cell=.016, turn=0, wear=.03, shift=None):
    """Un corpo di pietra: sei facce col rilievo della scansione, spigoli consumati."""
    at, half = np.array(at, float), np.array(size, float) / 2
    du, dv = shift if shift is not None else (rnd.random(), rnd.random())
    c, s = math.cos(turn), math.sin(turn)
    for axis in range(3):
        for side in (-1, 1):
            a, b = [(1, 2), (0, 2), (0, 1)][axis]
            n = [max(2, int(2 * half[i] / cell)) for i in (a, b)]
            p, q = np.meshgrid(np.linspace(-1, 1, n[0] + 1), np.linspace(-1, 1, n[1] + 1))
            P = np.zeros(p.shape + (3,))
            P[..., a], P[..., b], P[..., axis] = p * half[a], q * half[b], side * half[axis]
            W = P + at
            u, v = W[..., a] * rep + du + axis * .37 + side * .11, W[..., b] * rep + dv
            edge = np.minimum((1 - np.abs(p)) * half[a], (1 - np.abs(q)) * half[b])
            keep = np.clip(edge / .03, 0, 1)
            P[..., axis] += side * (sample(relief(skin), u, v) - .55) * amp * keep
            # lo spigolo si arrotonda e si sbecca, uguale sulle facce che si toccano
            round_ = wear * (1 + 1.6 * wobble(W * 1.7))
            inner = np.maximum(half - round_[..., None], .001)
            core = np.clip(P, -inner, inner)
            d = P - core
            L = np.linalg.norm(d, axis=-1, keepdims=True)
            corner = (np.abs(d) > 1e-6).sum(-1, keepdims=True) > 1
            P = np.where(corner, core + d / np.maximum(L, 1e-6) * np.minimum(L, round_[..., None]), P)
            P += .012 * wobble(W * 2.3)[..., None] * np.sign(P)
            X = P.copy()
            X[..., 0], X[..., 1] = c * P[..., 0] - s * P[..., 1], s * P[..., 0] + c * P[..., 1]
            G = X + at
            if (side > 0) == (axis == 1):
                G, u, v = G[:, ::-1], u[:, ::-1], v[:, ::-1]
            grid('pietra', G, np.stack([u, v], -1), mat)

# ---------------------------------------------------------------- materiali
class Nodes:
    def __init__(self, name):
        import bpy
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True
        self.t = self.m.node_tree; self.p = self.t.nodes['Principled BSDF']
    def new(self, kind, **props):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in props.items(): setattr(n, k, v)
        return n
    def link(self, a, b): self.t.links.new(a, b)
    def math(self, op, a, b):
        n = self.new('Math', operation=op)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: self.link(v, n.inputs[i])
        return n.outputs[0]
    def image(self, path, raw=False):
        import bpy
        n = self.new('TexImage'); n.image = bpy.data.images.load(path, check_existing=True)
        if raw: n.image.colorspace_settings.name = 'Non-Color'
        return n.outputs[0]
    def mix(self, f, a, b, how='MIX'):
        n = self.new('MixRGB', blend_type=how)
        for i, v in enumerate((f, a, b)):
            if isinstance(v, tuple): n.inputs[i].default_value = (*v, 1)
            elif isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: self.link(v, n.inputs[i])
        return n.outputs[0]
    def noise(self, scale, detail=8, rough=.6):
        n = self.new('TexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = scale, detail, rough
        self.link(self.new('NewGeometry').outputs['Position'], n.inputs['Vector'])
        return n.outputs[0]
    def step(self, v, lo, hi):
        n = self.new('MapRange', interpolation_type='SMOOTHSTEP'); self.link(v, n.inputs[0])
        n.inputs[1].default_value, n.inputs[2].default_value = lo, hi
        return n.outputs[0]
    def bump(self, h, strength, distance):
        b = self.new('Bump'); b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = strength, distance
        self.link(h, b.inputs['Height']); self.link(b.outputs['Normal'], self.p.inputs['Normal'])
    def grey(self, c, f):
        b = self.new('RGBToBW'); self.link(c, b.inputs[0]); return self.mix(f, c, b.outputs[0])
    def up(self):
        s = self.new('SeparateXYZ'); self.link(self.new('NewGeometry').outputs['Normal'], s.inputs[0]); return s.outputs[2]

def masonry(name, photo, tint, snow=(.55, .85)):
    n = Nodes(name); col, disp = assets.texture(photo, '2k')
    c = n.mix(1, n.grey(n.image(col), .45), tint, 'MULTIPLY')
    c = n.mix(n.math('MULTIPLY', n.step(n.noise(1.6), .42, .68), .55), c, (.30, .27, .24), 'MULTIPLY')      # colature e umido
    w = n.step(n.math('ADD', n.up(), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(9), .5), .9)), *snow)
    n.link(n.mix(w, c, (.80, .84, .90)), n.p.inputs['Base Color'])
    n.p.inputs['Roughness'].default_value = .86
    n.bump(n.image(disp, True), .5, .02)
    return n.m

def terrain(name, tint, snow, haze=0, scale=1.0):
    """Roccia dove è ripido, neve dove si posa; la distanza vela di blu."""
    n = Nodes(name); col, disp = assets.texture('rock_face_03', '2k')
    c = n.mix(1, n.grey(n.image(col), .72), tint, 'MULTIPLY')
    w = n.step(n.math('ADD', n.up(), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(3.5 * scale), .5), .55)), *snow)
    n.link(n.mix(w, c, (.82, .87, .94)), n.p.inputs['Base Color'])
    n.p.inputs['Roughness'].default_value = .85
    n.bump(n.image(disp, True), .7, .05 / scale)
    if haze:
        out = n.t.nodes['Material Output']; e = n.new('Emission'); e.inputs[0].default_value = (.075, .115, .22, 1); e.inputs[1].default_value = 1
        x = n.new('MixShader'); x.inputs[0].default_value = haze
        n.link(n.p.outputs[0], x.inputs[1]); n.link(e.outputs[0], x.inputs[2]); n.link(x.outputs[0], out.inputs['Surface'])
    return n.m

def plain(name, col, rough=.8, metal=0, glow=None):
    n = Nodes(name); n.p.inputs['Base Color'].default_value = (*col, 1); n.p.inputs['Roughness'].default_value = rough; n.p.inputs['Metallic'].default_value = metal
    if glow: n.p.inputs['Emission Color'].default_value = (*glow[0], 1); n.p.inputs['Emission Strength'].default_value = glow[1]
    return n.m

# ---------------------------------------------------------------- fuoco
def burn(folder, n, seed, steps):
    """Il volume del rogo: alto una volta e mezza la base."""
    exe, raw, h = os.path.join(folder, 'rogo'), os.path.join(folder, 'r.raw'), n * 3 // 2
    subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-o', exe, os.path.join(HERE, 'rogo.c'), '-lm'], check=True)
    subprocess.run([exe, raw, str(n), str(h), str(seed), str(steps * n // 96)], check=True)
    return np.fromfile(raw, np.float32).reshape(h, n, n)

def look(V):
    """Il rogo visto da davanti: luce e copertura lungo lo sguardo, in valori lineari, dal basso in su."""
    h, n = V.shape[:2]
    light, clear, k = np.zeros((h, n, 3), np.float32), np.ones((h, n), np.float32), 7 / n
    for y in range(n):                                # dal davanti al fondo
        t = np.clip((V[:, y] - .10) / .62, 0, 1)
        e = np.stack([t ** 1.2, t ** 2.5 * .34, t ** 4.2 * .03], -1)
        light += e * clear[..., None] * k; clear *= np.exp(-t * k * .8)
    return np.dstack([light, 1 - clear])

def film(light, power=3.4):
    """Da luce lineare a colore di schermo."""
    return np.clip(1 - np.exp(-light * power), 0, 1) ** np.array([1 / 1.5, 1 / 1.9, 1 / 2.2])

def flames(folder):
    n = int(os.environ.get('FIRE_N', 144)); h = n * 3 // 2
    F = look(burn(folder, n, os.environ.get('FIRE', '3'), int(os.environ.get('STEPS', 235))))
    z = 5
    F = cv2.resize(F, (n * z, h * z), interpolation=cv2.INTER_CUBIC).clip(0)[::-1]
    g = np.random.default_rng(3)
    for _ in range(46):                               # faville, tirate dalla corsa
        up = g.random(); x, y = (.52 + (g.random() - .5) * (.3 + .35 * up) + .06 * up) * n * z, (.62 - .56 * up) * h * z
        r, lean = g.uniform(.9, 1.9), g.normal(0, .5); q = 14
        if not (q < x < n * z - q and q < y < h * z - q): continue
        yy, xx = np.mgrid[int(y) - q:int(y) + q, int(x) - q:int(x) + q]
        d = np.exp(-((xx - x - lean * (yy - y)) / r) ** 2 - ((yy - y) / r / 2.6) ** 2)
        F[yy, xx, :3] += d[..., None] * np.array([1.3, .34, .04], np.float32) * (1 - .6 * up)
    path = os.path.join(folder, 'fuoco.npy'); np.save(path, F.astype(np.float32))
    return path

def fire_plane(path, at, size, toward, power):
    import bpy
    from mathutils import Vector
    F = np.load(path)[::-1]; h, w = F.shape[:2]
    im = bpy.data.images.new('fuoco', w, h, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(F.reshape(-1)); im.pack()
    n = Nodes('fuoco'); t = n.new('TexImage'); t.image = im; t.extension = 'CLIP'
    e, a, x, m = n.new('Emission'), n.new('BsdfTransparent'), n.new('AddShader'), n.new('Math', operation='SUBTRACT')
    m.inputs[0].default_value = 1; k = n.math('MULTIPLY', t.outputs[1], .8); n.link(k, m.inputs[1])
    n.link(t.outputs[0], e.inputs[0]); e.inputs[1].default_value = power; n.link(m.outputs[0], a.inputs[0])
    n.link(e.outputs[0], x.inputs[0]); n.link(a.outputs[0], x.inputs[1]); n.link(x.outputs[0], n.t.nodes['Material Output'].inputs['Surface'])
    s, u = size / 2, size * h / w; G = np.array([[(-s, 0, 0), (s, 0, 0)], [(-s, 0, u), (s, 0, u)]], float)
    o = grid('fuoco', G, np.array([[(0, 0), (1, 0)], [(0, 1), (1, 1)]], float), n.m)
    d = Vector(toward) - Vector(at); o.location = at; o.rotation_euler = (0, 0, math.atan2(d.y, d.x) + math.pi / 2)
    o.visible_shadow = o.visible_camera = False
    return o

# ---------------------------------------------------------------- scena
def tower():
    wall = masonry('muro', 'castle_wall_slates', (.86, .80, .72)); cut = masonry('conci', 'medieval_blocks_05', (.80, .78, .76)); dark = plain('buio', (.004, .003, .003))
    H = HALF
    block((0, 0, TOP / 2 - .6), (2 * H, 2 * H, TOP + 1.2), wall, 'castle_wall_slates', .5, .07, .0115)
    z = -.5                                           # cantonali: conci alternati, lunghi e corti
    k = 0
    while z < TOP - .42:
        h = rnd.uniform(.17, .24)
        for x in (-1, 1):
            for y in (-1, 1):
                long = (k + (x > 0) + (y > 0)) % 2; lx, ly = (.42, .25) if long else (.25, .42)
                block((x * (H + .025 - lx / 2), y * (H + .025 - ly / 2), z + h / 2), (lx, ly, h - .012), cut, 'medieval_blocks_05', .22, .035, .012, wear=.022)
        z += h; k += 1
    out = H + .2                                      # beccatelli, cordolo, parapetto
    for i in range(6):
        s = -H + .08 + (2 * H - .16) * i / 5
        for f in (-1, 1):
            for w, d, zz in ((.17, .13, TOP - .40), (.18, .24, TOP - .25)):
                block((s, f * (H + d / 2 - .02), zz), (w, d, .16), cut, 'medieval_blocks_05', .22, .025, .012)
                block((f * (H + d / 2 - .02), s, zz), (d, w, .16), cut, 'medieval_blocks_05', .22, .025, .012)
    block((0, 0, TOP - .08), (2 * out + .06, 2 * out + .06, .17), cut, 'medieval_blocks_05', .42, .035, .012)
    t = .24
    for f in (-1, 1):
        block((0, f * (out - t / 2), TOP + .17), (2 * out, t, .36), wall, 'castle_wall_slates', .5, .05, .012)
        block((f * (out - t / 2), 0, TOP + .17), (t, 2 * out - .02, .36), wall, 'castle_wall_slates', .5, .05, .012)
    n, w = 4, .36                                     # merli, col cappello di pietra
    for i in range(n):
        s = -out + w / 2 + (2 * out - w) * i / (n - 1)
        for f in (-1, 1):
            for x, y, sx, sy in ((s, f * (out - t / 2), w, t), (f * (out - t / 2), s, t, w)):
                if abs(x) > abs(y) + .01 and i in (0, n - 1) or (i in (0, n - 1) and x == f * (out - t / 2)): continue
                corner = i in (0, n - 1); sy2 = w if corner else sy
                yy = f * (out - w / 2) if corner else y
                h = .46 + rnd.uniform(-.03, .03) + .07 * corner
                block((x, yy, TOP + .34 + h / 2), (sx, sy2, h), wall, 'castle_wall_slates', .5, .04, .012, rnd.uniform(-.02, .02), .035)
                block((x, yy, TOP + .34 + h + .04), (sx + .07, sy2 + .07, .10), cut, 'medieval_blocks_05', .22, .025, .012, rnd.uniform(-.03, .03), .035)
    warm = plain('lume', (.02, .01, .005), glow=((1, .20, .012), 1.5))
    for ax, s, z, w, h, lit in ((1, 0, 2.75, .26, .50, True), (0, .05, 2.75, .26, .50, True), (1, .1, 1.35, .15, .52, False), (0, -.1, 1.45, .15, .52, False)):
        # la feritoia guarda verso chi osserva: -y (ax 0) o +x (ax 1)
        put = (lambda a, d, zz: (a, -(H + d), zz)) if ax == 0 else (lambda a, d, zz: (H + d, a, zz))
        size = (lambda a, d, zz: (a, d, zz)) if ax == 0 else (lambda a, d, zz: (d, a, zz))
        import bpy
        for d, m, k in ((.035, warm if lit else dark, 1),):
            bpy.ops.mesh.primitive_cube_add(size=1, location=put(s, d - .02, z)); o = bpy.context.object; o.scale = size(w * k, .06, h); o.data.materials.append(m)
        for q in (-1, 1): block(put(s + q * (w / 2 + .06), .045, z), size(.13, .16, h), cut, 'medieval_blocks_05', .22, .025, .012)
        block(put(s, .05, z + h / 2 + .07), size(w + .34, .18, .16), cut, 'medieval_blocks_05', .22, .025, .012)
        block(put(s, .055, z - h / 2 - .05), size(w + .30, .20, .11), cut, 'medieval_blocks_05', .22, .025, .012)
        if lit:
            iron = plain('ferro', (.02, .018, .016), .5, .8)
            for a in (-.045, .045):
                bpy.ops.mesh.primitive_cylinder_add(radius=.011, depth=h, location=put(s + a, .035, z)); bpy.context.object.data.materials.append(iron)
            l = bpy.data.lights.new('lume', 'POINT'); l.energy, l.color, l.shadow_soft_size = 3, (1, .33, .05), .06
            lo = bpy.data.objects.new('lume', l); lo.location = put(s, .28, z - .05); bpy.context.scene.collection.objects.link(lo)

def land():
    # lo sperone sotto la torre
    x, y = np.meshgrid(np.linspace(-7, 7, 900), np.linspace(-7, 5, 800))
    r = np.maximum(np.abs(x), np.abs(y)); r = .5 * r + .5 * np.hypot(x, y)
    z = .22 - np.clip(r - 1.15, 0, 9) ** 1.05 * .82 + (ridged(x * .55 + 3, y * .55 + 8, 21, 9, .52) - .45) * np.clip((r - .9) * .9, .10, 1.5) * 1.25
    G = np.stack([x, y, z], -1)
    grid('sperone', G, np.stack([x * .28, (y + z) * .28], -1), terrain('sperone', (.62, .58, .56), (.55, .85)))
    # i monti: tre quinte, sempre più velate
    back = np.array([-.6, .8]); side = np.array([.8, .6])
    for seed, dist, width, high, base, haze in ((5, 30, 60, 11, -7, .10), (33, 60, 120, 25, -11, .30)):
        u, v = np.meshgrid(np.linspace(-1, 1, 1500), np.linspace(-1, 1, 640))
        P = back * (dist + v[..., None] * width * .26) + side * u[..., None] * width * .5
        f = 5.0 / width * 2
        h = ridged(P[..., 0] * f * .55 + seed, P[..., 1] * f * .55, seed, 11, .43)
        h = base + high * h ** .85 * np.clip(1.25 - np.abs(v) ** 1.6, 0, 1)
        G = np.stack([P[..., 0], P[..., 1], h], -1)
        k = 5 / width
        grid('monti', G, np.stack([u * width * .5 * k, (v * width * .26 + h) * k], -1), terrain(f'monti{seed}', (.42, .44, .50), (.42, .58), haze, 9 / width))

def scene(fire):
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = SAMPLES, True, 5
    sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = 'AgX', 'AgX - High Contrast', .35
    sc.render.resolution_x = sc.render.resolution_y = round(SIDE * SCALE)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    nt = sc.world.node_tree; sky = nt.nodes.new('ShaderNodeTexEnvironment'); sky.image = bpy.data.images.load(assets.hdri(os.environ.get('HDRI', 'kloppenheim_06_puresky'), '4k'))
    m = nt.nodes.new('ShaderNodeMapping'); m.inputs['Rotation'].default_value = (0, 0, math.radians(float(os.environ.get('SKY', 150))))
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'], m.inputs[0]); nt.links.new(m.outputs[0], sky.inputs[0])
    tint = nt.nodes.new('ShaderNodeVectorMath'); tint.operation = 'MULTIPLY'; tint.inputs[1].default_value = (.50, .66, 1.0)
    nt.links.new(sky.outputs[0], tint.inputs[0]); nt.links.new(tint.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = float(os.environ.get('SKYPOW', .105))
    for energy, col, at in ((3.2, (1, .62, .36), (.9, -.25, .42)), (.35, (.5, .66, 1), (-.7, -.8, .9))):
        l = bpy.data.lights.new('l', 'SUN'); l.energy, l.color, l.angle = energy, col, .06
        o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.rotation_euler = Vector(at).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); cam.lens, cam.sensor_width = 60, 36
    co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    eye, look = Vector((6.9, -9.3, 1.7)), Vector((0, 0, 4.05))
    co.location = eye; co.rotation_euler = (look - eye).to_track_quat('-Z', 'Y').to_euler()
    tower(); land()
    fire = fire_plane(fire, (0, 0, TOP + .10), 4.0, eye, 3)
    for z, e in ((TOP + .75, 150), (TOP + 1.5, 60)):
        l = bpy.data.lights.new('fuoco', 'POINT'); l.energy, l.color, l.shadow_soft_size = e, (1, .40, .10), .3
        o = bpy.data.objects.new('fuoco', l); o.location = (0, 0, z); sc.collection.objects.link(o)
    return bpy, fire

def shoot(png, fire):
    """Due riprese: la scena, e il solo fuoco dietro ai merli, che la curva della pellicola farebbe rosa."""
    bpy, plane = scene(fire); sc = bpy.context.scene
    sc.render.filepath = png; bpy.ops.render.render(write_still=True)
    for o in sc.objects:
        if o.type == 'MESH' and o is not plane: o.is_holdout = True
    plane.visible_camera, sc.render.film_transparent, sc.cycles.samples, sc.cycles.use_denoising = True, True, 48, False
    sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = 'Raw', 'None', 0
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode, sc.render.image_settings.color_depth = 'OPEN_EXR', 'RGBA', '32'
    sc.render.filepath = png[:-4] + '.exr'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath); w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); np.save(png[:-4] + '.npy', a.reshape(h, w, 4)[::-1])

def finish(im, fire):
    """Il fuoco sulla scena, il suo alone, bordi appena più scuri."""
    f = im.astype(np.float32) / 255; n = f.shape[0]
    light, cover = np.clip(fire[..., :3], 0, None) / 3, np.clip(fire[..., 3:], 0, 1)
    flame = film(light)[..., ::-1]
    f = 1 - (1 - f * (1 - .97 * cover ** .7)) * (1 - flame)
    for s, k in ((.012, .20), (.055, .34)): f = 1 - (1 - f) * (1 - np.clip(cv2.GaussianBlur(flame, (0, 0), n * s) * k, 0, 1))
    y, x = np.mgrid[0:n, 0:n] / (n - 1) - .5
    f *= (1 - .42 * np.clip(np.hypot(x, y) / .707, 0, 1) ** 3)[..., None]
    return (np.clip(f, 0, 1) * 255 + .5).astype(np.uint8)

def rounded(im, r):
    n = im.shape[0]; k = 4; m = np.zeros((n * k, n * k), np.uint8); r = int(r * n * k)
    cv2.rectangle(m, (r, 0), (n * k - r - 1, n * k), 255, -1); cv2.rectangle(m, (0, r), (n * k, n * k - r - 1), 255, -1)
    for a in (r, n * k - r - 1):
        for b in (r, n * k - r - 1): cv2.circle(m, (a, b), r, 255, -1)
    return np.dstack([im, cv2.resize(m, (n, n), interpolation=cv2.INTER_AREA)])

def small(im, n, crop=1.0, up=0.0):
    """Riduzione; da piccola si stringe sul soggetto e si affila."""
    s = im.shape[0]; w = int(s * crop); x = (s - w) // 2; y = int((s - w) * (.5 - up)); out = cv2.resize(im[y:y + w, x:x + w], (n, n), interpolation=cv2.INTER_AREA)
    return cv2.addWeighted(out, 1.35, cv2.GaussianBlur(out, (0, 0), .8), -.35, 0)

def main():
    with tempfile.TemporaryDirectory() as folder:
        png = os.environ.get('READ') or os.environ.get('KEEP') or os.path.join(folder, 'icona.png')
        if not os.environ.get('READ'):
            shoot(png, flames(folder))
        im = finish(cv2.imread(png)[..., :3], np.load(png[:-4] + '.npy'))
    if os.environ.get('PROVA'): return cv2.imwrite(os.environ['PROVA'], im)
    save = lambda path, a: cv2.imwrite(os.path.join(ROOT, path), a, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    save('public/icon-512.png', small(im, 512)); save('public/icon-192.png', small(im, 192))
    save('public/icon-apple.png', small(im, 180, .94)); save('public/icon-48.png', rounded(small(im, 48, .80, .12), .2))
    save('desktop/icona.png', rounded(cv2.resize(im, (1024, 1024), interpolation=cv2.INTER_AREA), .19))

if __name__ == '__main__':
    main()
