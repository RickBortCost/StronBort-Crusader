"""Il titolo del menu: lettere gotiche fuse e cesellate, rose che bruciano, spine e fiamme.

    PHOTO_DIR=... FONT=UnifrakturCook-Bold.ttf python tools/titolo.py       (serve bpy, opencv, scipy e un compilatore C)

Carattere: UnifrakturCook di j. 'mach' wust (SIL Open Font License), npm @fontsource/unifrakturcook.
Blender rende lettere e rose; il fuoco è quello dell'icona (tools/rogo.c), che nasce dalle rose.
SCALE=.5 SAMPLES=32 per una prova.
"""
import math, os, random, sys, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(HERE), 'src', 'menu', 'titolo.webp'))
SCALE, SAMPLES = float(os.environ.get('SCALE', 1)), int(os.environ.get('SAMPLES', 220))
W, H = 1200, 420
WIDE = 4.02                                   # unità di scena nella larghezza
TALL = WIDE * H / W
LEFT, BASE = .17, .3                           # dove comincia la scritta, altezza della riga di base
TAU = math.tau
# x, y dal punto d'inizio della riga di base; raggio; inclinazione; giro
ROSES = [(.115, .16, .168, (.12, -.15), .3), (.575, .655, .085, (.25, .2), 4.2), (1.235, .035, .128, (.15, .1), 1.9), (2.30, .05, .115, (.1, -.2), .9),
         (2.925, .672, .108, (.05, -.1), 2.5), (3.425, .085, .132, (.1, .15), 3.1), (3.80, .60, .092, (.2, .2), 5.2)]

FIT = (WIDE - 2 * LEFT) / 3.82                  # le misure qui sopra valgono per una scritta larga 3.82
ROSES = [(x * FIT, y * FIT, r * FIT, tilt, spin) for x, y, r, tilt, spin in ROSES]

def scene():
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples, sc.cycles.use_denoising = SAMPLES, True
    sc.cycles.transparent_max_bounces = 24
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform, sc.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
    sc.view_settings.exposure = .55
    sc.render.resolution_x, sc.render.resolution_y = round(W * SCALE), round(H * SCALE)
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    sky = nt.nodes.new('ShaderNodeTexEnvironment')
    sky.image = bpy.data.images.load(assets.hdri('kloofendal_48d_partly_cloudy_puresky'))
    turn = nt.nodes.new('ShaderNodeMapping')
    turn.inputs['Rotation'].default_value = (math.radians(-60), 0, math.radians(30))
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'], turn.inputs['Vector'])
    nt.links.new(turn.outputs['Vector'], sky.inputs['Vector'])
    clip = nt.nodes.new('ShaderNodeVectorMath')
    clip.operation = 'MINIMUM'
    clip.inputs[1].default_value = (2, 2, 2)
    warm = nt.nodes.new('ShaderNodeVectorMath')          # cielo scaldato: l'oro non deve specchiare azzurro
    warm.operation = 'MULTIPLY'
    warm.inputs[1].default_value = (1.0, .78, .52)
    nt.links.new(sky.outputs['Color'], clip.inputs[0])
    nt.links.new(clip.outputs['Vector'], warm.inputs[0])
    nt.links.new(warm.outputs['Vector'], nt.nodes['Background'].inputs['Color'])
    nt.nodes['Background'].inputs['Strength'].default_value = .75
    for energy, col, at in ((4.2, (1, .86, .66), (-.75, .85, .62)), (.8, (.62, .76, 1), (.9, -.6, .45))):
        l = bpy.data.lights.new('l', 'SUN')
        l.energy, l.color, l.angle = energy, col, .1
        o = bpy.data.objects.new('l', l)
        sc.collection.objects.link(o)
        o.rotation_euler = Vector(at).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c')
    cam.type, cam.ortho_scale = 'ORTHO', WIDE
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    co.location = (WIDE / 2, TALL / 2, 10)
    sc.camera = co
    return bpy

class Nodes:
    """Un materiale scritto in poche righe."""
    def __init__(self, bpy, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.p = self.t.nodes['Principled BSDF']
    def new(self, kind, **props):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n
    def link(self, a, b):
        self.t.links.new(a, b)
    def math(self, op, a, b):
        n = self.new('Math', operation=op)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]
    def noise(self, scale, detail=6, rough=.6):
        n = self.new('TexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = scale, detail, rough
        self.link(self.new('TexCoord').outputs['Object'], n.inputs['Vector'])
        return n.outputs[0]
    def ramp(self, value, stops):
        n = self.new('ValToRGB')
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(.5)
        for el, (at, col) in zip(e, stops):
            el.position = at
        for el, (at, col) in zip(n.color_ramp.elements, stops):
            el.color = (*col, 1)
        self.link(value, n.inputs[0])
        return n.outputs[0]
    def bump(self, height, strength, distance):
        b = self.new('Bump')
        b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = strength, distance
        self.link(height, b.inputs['Height'])
        self.link(b.outputs['Normal'], self.p.inputs['Normal'])

def gold(bpy):
    """Ottone dorato fuso e cesellato: oro sulle creste, bruno di fumo e d'anni nei fianchi e nei pori."""
    n = Nodes(bpy, 'oro')
    def photo(path, scale, raw):
        t = n.new('TexImage', projection='BOX', projection_blend=.3)
        t.image = bpy.data.images.load(path, check_existing=True)
        if raw: t.image.colorspace_settings.name = 'Non-Color'
        m = n.new('Mapping'); m.inputs['Scale'].default_value = (scale,) * 3
        n.link(n.new('TexCoord').outputs['Object'], m.inputs['Vector']); n.link(m.outputs[0], t.inputs[0])
        return t.outputs[0]
    pits, scars = photo(assets.texture('rusty_metal_04', '2k')[1], .9, True), photo(assets.texture('metal_plate', '2k')[0], .8, True)
    ridge = n.new('Attribute', attribute_name='cresta').outputs['Fac']
    low = n.new('SeparateXYZ'); n.link(n.new('TexCoord').outputs['Object'], low.inputs[0])
    worn = n.math('ADD', n.math('MULTIPLY', ridge, .42), n.math('MULTIPLY', n.noise(5, 10, .68), .72))
    worn = n.math('ADD', n.math('ADD', worn, n.math('MULTIPLY', scars, .22)), n.math('MULTIPLY', low.outputs[1], .10))
    n.link(n.ramp(worn, [(.46, (.030, .014, .006)), (.56, (.24, .11, .028)), (.68, (.72, .41, .115)), (.88, (1, .72, .30))]), n.p.inputs['Base Color'])
    n.link(n.ramp(worn, [(.46, (.72,) * 3), (.70, (.38,) * 3), (.95, (.20,) * 3)]), n.p.inputs['Roughness'])
    n.link(n.ramp(worn, [(.46, (.45,) * 3), (.62, (1,) * 3)]), n.p.inputs['Metallic'])
    n.bump(n.math('ADD', n.math('ADD', pits, scars), n.math('MULTIPLY', n.noise(38, 4, .55), .8)), .42, .011)
    return n.m

def letters(bpy):
    """Lettere scolpite: due falde che salgono dal contorno alla cresta, colpi di cesello, orlo sbeccato."""
    import cv2
    from PIL import Image, ImageDraw, ImageFont
    from scipy.ndimage import distance_transform_edt as far
    CELL, X4 = .0034, 4
    nx, ny = int(WIDE / CELL), int(TALL / CELL)
    f = ImageFont.truetype(os.environ['FONT'], 1000)
    big = Image.new('L', (nx * X4, ny * X4)); d = ImageDraw.Draw(big)
    gap, pen, places = 30, 0, []                      # un filo d'aria fra le lettere
    for c in 'Emberfief': places.append(pen); pen += f.getlength(c) + gap
    x0, x1 = f.getbbox('E')[0], places[-1] + f.getbbox('f')[2]
    k = (WIDE - 2 * LEFT) / (x1 - x0) * nx * X4 / WIDE
    f = ImageFont.truetype(os.environ['FONT'], 1000 * k)
    for c, x in zip('Emberfief', places): d.text((LEFT / WIDE * nx * X4 + (x - x0) * k, (1 - BASE / TALL) * ny * X4), c, 255, f, anchor='ls')
    m = np.array(big) > 127
    sd = (far(m) - far(~m)).astype(np.float32) * CELL / X4
    sd = cv2.resize(cv2.GaussianBlur(sd, (0, 0), 2), (nx, ny), interpolation=cv2.INTER_AREA)[::-1]
    g = np.random.default_rng(2)
    def lump(cells):
        q = g.random((max(2, int(TALL / cells)), max(2, int(WIDE / cells)))).astype(np.float32)
        return cv2.resize(q, (nx, ny), interpolation=cv2.INTER_CUBIC) - .5
    chip = np.clip(lump(.045) - .22, 0, 1) * .030 + np.abs(lump(.02)) * .003      # l'orlo non è mai perfetto
    sd = sd + .009 - chip
    top = .078
    h = top * (1 - np.exp(-np.clip(sd, 0, 1) / top * 1.25)) / (1 - math.exp(-1.25))
    h = np.minimum(h, .112 - .02 * np.exp(-np.abs(h - .112) / .01))
    h += (lump(.05) * .010 + lump(.024) * .006 + lump(.11) * .012) * np.clip(sd / .025, 0, 1)     # colpi di martello
    gy, gx = np.gradient(sd, CELL); L = np.maximum(np.hypot(gx, gy), .3)
    x, y = np.meshgrid((np.arange(nx) + .5) * CELL, (np.arange(ny) + .5) * CELL)
    use = sd > -2.2 * CELL
    out = sd <= 0
    x, y = np.where(out, x - sd * gx / L ** 2, x), np.where(out, y - sd * gy / L ** 2, y)     # il bordo si posa sul contorno
    z = np.where(out, np.where(sd > -1.1 * CELL, .0, -.11), h + .004)
    idx = np.full((ny, nx), -1); idx[use] = np.arange(use.sum())
    F = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4); F = F[(F >= 0).all(1)]
    me = bpy.data.meshes.new('titolo')
    me.vertices.add(int(use.sum())); me.vertices.foreach_set('co', np.stack([x[use], y[use], z[use]], -1).astype(np.float32).reshape(-1))
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.reshape(-1).astype(np.int32))
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 4, dtype=np.int32))
    me.update(calc_edges=True)
    me.attributes.new('cresta', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(h / .085, 0, 1)[use].astype(np.float32))
    me.shade_smooth(); me.materials.append(gold(bpy))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('titolo', me))

def burning(bpy, name, heart, edge, reach, glow=2.0):
    """Petalo o foglia che brucia dal bordo: vivo, poi brace, poi carbone, poi niente. `bordo` va da 0 a 1 verso l'orlo."""
    n = Nodes(bpy, name)
    a = n.new('Attribute', attribute_name='bordo')
    seed = n.new('Attribute', attribute_name='seme')
    d = n.math('ADD', a.outputs['Fac'], n.math('MULTIPLY', n.math('SUBTRACT', n.noise(9, 9, .72), .5), 1.7))
    d = n.math('ADD', d, n.math('MULTIPLY', seed.outputs['Fac'], reach))
    veins = n.noise(60, 2, .5)
    n.link(n.ramp(d, [(0, heart), (.55, edge), (.76, tuple(c * .3 for c in edge)), (.88, (.012, .008, .006))]), n.p.inputs['Base Color'])
    n.link(n.ramp(d, [(.83, (0, 0, 0)), (.91, (.10, .003, 0)), (.95, (.75, .11, .004)), (.965, (.12, .004, 0)), (.98, (0, 0, 0))]), n.p.inputs['Emission Color'])
    n.p.inputs['Emission Strength'].default_value = glow
    n.p.inputs['Roughness'].default_value = .55
    n.p.inputs['Sheen Weight'].default_value = .12
    n.p.inputs['Subsurface Weight'].default_value = .12
    n.p.inputs['Subsurface Radius'].default_value = (.03, .008, .005)
    n.link(n.math('LESS_THAN', d, 1.02), n.p.inputs['Alpha'])
    n.bump(veins, .25, .004)
    return n.m

def sheet(bpy, name, f, nu, nv, mat, seed):
    """Superficie f(u, v) con u in [-1, 1] e v in [0, 1]."""
    verts, edge = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = i / nu * 2 - 1, j / nv
            verts.append(f(u, v))
            edge.append(max(abs(u) ** 3 * min(1, v * 1.6), v ** 2.2))
    faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.attributes.new('bordo', 'FLOAT', 'POINT').data.foreach_set('value', edge)
    me.attributes.new('seme', 'FLOAT', 'POINT').data.foreach_set('value', [seed] * len(verts))
    me.shade_smooth()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o

def rose(bpy, at, r, tilt, spin, mat, rnd):
    """Trentaquattro petali a spirale: chiusi al centro, aperti e arricciati fuori."""
    from mathutils import Euler, Matrix
    place = Matrix.Translation(at) @ Euler((tilt[0], tilt[1], spin)).to_matrix().to_4x4()
    count = 34
    for i in range(count):
        t = i / (count - 1)
        ang = i * 2.39996 + rnd.uniform(-.2, .2)
        ring = .05 + .50 * t ** 1.1                     # distanza dall'asse alla base del bordo
        lean = -.12 + 1.22 * t ** 1.5 + rnd.uniform(-.08, .08)     # quanto si apre
        high = (.62 - .05 * t) * rnd.uniform(.92, 1.06)
        span = 1.25 - .62 * t ** .8                       # quanto abbraccia l'asse
        curl = .10 + .5 * t ** 1.3 * rnd.uniform(.7, 1.3)
        wob, ph = .02 + .035 * t, rnd.random() * TAU
        def f(u, v, ang=ang, ring=ring, lean=lean, high=high, span=span, curl=curl, wob=wob, ph=ph):
            taper = math.sin(min(1, v * 1.25 + .16) * math.pi / 2) * (1 - .42 * max(0, v - .72) ** 1.4 * 4 * u * u)
            b = v * high * (1 - .16 * u * u * v)
            back = max(0, v - .6) / .4
            out = ring * .42 + ring * .58 * min(1, v * 2.2) + math.sin(lean) * b + curl * .22 * back ** 2 + abs(u) ** 3 * curl * .10 * v
            z = math.cos(lean) * b - curl * .17 * back ** 2.4 + wob * math.sin(u * 5 + ph) * v * v
            a = ang + u * span * taper
            out *= 1 + .05 * math.sin(3 * u + ph) * v
            return (math.cos(a) * out * r, math.sin(a) * out * r, (z - .25) * r)
        o = sheet(bpy, 'petalo', f, 18, 16, mat, rnd.uniform(-.22, .16) * (.5 + .7 * t))
        o.matrix_world = place

def leaf(bpy, at, way, size, mat, rnd):
    from mathutils import Euler, Matrix
    fold, bend, ph = rnd.uniform(.25, .5), rnd.uniform(.1, .5), rnd.random() * 6
    def f(u, v):
        w = .33 * math.sin(math.pi * v ** .8) ** .8 * (1 + .07 * math.sin(v * 46))
        return (v * size, u * w * size, (abs(u) * w * fold - bend * v * v * .4 + .03 * math.sin(v * 9 + ph)) * size)
    o = sheet(bpy, 'foglia', f, 14, 30, mat, rnd.uniform(-.25, .12))
    o.matrix_world = Matrix.Translation(at) @ Euler((rnd.uniform(-.4, .4), rnd.uniform(-.35, .05), way)).to_matrix().to_4x4()

def stem(bpy, points, radius, mat, rnd):
    """Un ramo spinoso che passa per i punti."""
    from mathutils import Vector
    cu = bpy.data.curves.new('ramo', 'CURVE')
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = '3D', radius, 5, 14
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for i, (p, b) in enumerate(zip(points, sp.bezier_points)):
        b.co, b.handle_left_type, b.handle_right_type = p, 'AUTO', 'AUTO'
        b.radius = 1 - .5 * i / len(points)
    cu.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('ramo', cu))
    for a, b in zip(points, points[1:]):
        a, b = Vector(a), Vector(b)
        for _ in range(2):
            t, side = rnd.uniform(.15, .85), rnd.choice((-1, 1))
            d = (b - a).normalized()
            out = Vector((-d.y * side, d.x * side, rnd.uniform(.1, .7))).normalized()
            me = bpy.data.meshes.new('spina')
            bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=radius * .8, radius2=0, depth=radius * 4.2, location=a.lerp(b, t) + out * radius * 2.4)
            o = bpy.context.object
            o.rotation_euler = (out + d * .5).to_track_quat('Z', 'Y').to_euler()
            o.data.materials.append(mat)
            o.data.shade_smooth()

def render(path):
    bpy = scene()
    rnd = random.Random(8)
    letters(bpy)
    red = [burning(bpy, 'rosso', (.16, .001, .004), (.36, .004, .007), .9), burning(bpy, 'cupo', (.10, .0008, .004), (.27, .003, .006), 1.0)]
    green = burning(bpy, 'verde', (.03, .062, .014), (.075, .10, .022), .8, 2.2)
    wood = Nodes(bpy, 'ramo')
    wood.link(wood.ramp(wood.noise(14), [(.35, (.018, .012, .007)), (.6, (.07, .055, .022)), (.8, (.13, .08, .035))]), wood.p.inputs['Base Color'])
    wood.p.inputs['Roughness'].default_value = .7
    wood.bump(wood.noise(50), .4, .006)
    X, Y = LEFT, BASE
    for pts in ([(.115, .14, .08), (.33, -.03, .15), (.62, .05, .13), (.9, -.04, .14), (1.235, .02, .1)], [(1.235, .02, .1), (1.5, -.05, .14), (1.8, .03, .15), (2.05, -.04, .14), (2.30, .03, .1)],
                [(2.30, .04, .1), (2.6, -.03, .14), (2.72, .25, .14), (2.63, .48, -.12), (2.925, .64, .06)], [(2.30, .03, .1), (2.6, .06, -.12), (3.0, -.05, .14), (3.425, .07, .1)],
                [(3.425, .08, .1), (3.63, .2, .14), (3.52, .42, -.13), (3.80, .58, .06)], [(.115, .16, .08), (.02, .4, .13), (.2, .62, .14), (.4, .7, -.1), (.575, .64, .06)]):
        stem(bpy, [(x * FIT + X, y * FIT + Y, z) for x, y, z in pts], .0135, wood.m, rnd)
    for i, (x, y, r, tilt, spin) in enumerate(ROSES):
        rose(bpy, (X + x, Y + y, .16), r, tilt, spin, red[i % 2], rnd)
        for j in range(3 if r > .1 else 2):
            a = spin + j * TAU / 4 + rnd.uniform(-.4, .4)
            leaf(bpy, (X + x + math.cos(a) * r * .75, Y + y + math.sin(a) * r * .75, .12), a, r * rnd.uniform(1.0, 1.35), green, rnd)
        l = bpy.data.lights.new('fuoco', 'POINT')
        l.energy, l.color, l.shadow_soft_size = 2.6 * r, (1, .36, .08), .05
        lo = bpy.data.objects.new('fuoco', l)
        lo.location = (X + x + .02, Y + y + r * 1.25, .42)
        bpy.context.scene.collection.objects.link(lo)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

def fire(folder):
    """Il rogo dell'icona, ripreso da più lati e in più momenti, su ogni rosa: uno strato dietro alle lettere, uno davanti."""
    import cv2, icona
    shots = []
    for seed in (3, 7, 12):
        V = icona.burn(folder, 96, seed, 235)
        for W_ in (V, V.transpose(0, 2, 1)): shots += [icona.look(W_)[::-1], icona.look(W_)[::-1, ::-1]]
    layers = []
    for part, (wide, sink, power) in enumerate(((5.3, .55, 5.0), (3.5, -.10, 3.4))):
        C, A = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32)
        for i, (x, y, r, *_) in enumerate(ROSES):
            F = shots[(i * 5 + part * 7) % len(shots)]
            w = int(wide * r / WIDE * W); h = int(w * 1.5 * (1.12 if part == 0 else 1.25))
            F = cv2.resize(F, (w, h), interpolation=cv2.INTER_AREA if w < 96 else cv2.INTER_CUBIC).clip(0)
            F *= np.clip((h - np.arange(h)) / (h * (.10 if part == 0 else .22)), 0, 1)[:, None, None]       # la base sfuma: il fuoco esce dai petali
            left, top = int((LEFT + x) / WIDE * W - w / 2), int((1 - (BASE + y - sink * r) / TALL) * H - h)
            a, b, c, d = max(0, top), min(H, top + h), max(0, left), min(W, left + w)
            F = F[a - top:b - top, c - left:d - left]
            f = icona.film(F[..., :3], power).astype(np.float32)
            C[a:b, c:d] = 1 - (1 - C[a:b, c:d]) * (1 - f)
            A[a:b, c:d] = np.maximum(A[a:b, c:d], np.maximum(f.max(2), F[..., 3]))
        layers.append((C, np.clip(A, 0, 1)))
    return layers

def main():
    import cv2
    with tempfile.TemporaryDirectory() as folder:
        png = os.environ.get('KEEP') or os.path.join(folder, 'titolo.png')
        if not os.environ.get('FIRE_ONLY'):
            render(png)
        im = cv2.resize(cv2.imread(png, cv2.IMREAD_UNCHANGED), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        rgb, a = im[..., 2::-1], im[..., 3]
        rgb = rgb * a[..., None]
        (cb, ab), (cf, af) = fire(folder)
        # sui petali la fiamma si dirada, o le rose diventano tutte arancioni
        yy, xx = np.mgrid[0:H, 0:W]
        thin = np.ones((H, W), np.float32)
        for x, y, r, *_ in ROSES:
            d = np.hypot(xx / W * WIDE - LEFT - x, (1 - yy / H) * TALL - BASE - y + r * .15) / r
            thin = np.minimum(thin, .5 + .5 * np.clip((d - .55) / .5, 0, 1))
        cf, af = cf * thin[..., None], af * thin
        out = rgb + cb * (1 - a[..., None])
        oa = a + ab * (1 - a)
        # davanti il fuoco si somma alla luce, più che coprire
        out = 1 - (1 - np.clip(out, 0, 1)) * (1 - cf * .82)
        oa = np.maximum(oa + af * .82 * (1 - oa), out.max(2))
        # faville che salgono
        rnd = np.random.default_rng(5)
        for x, y, r, *_ in ROSES:
            for _ in range(int(60 * r)):
                up = rnd.random() ** 1.3
                px, py = (LEFT + x + (rnd.random() - .5) * r * (1.6 + 3 * up)) / WIDE * W, (1 - (BASE + y + r * (.6 + 3.6 * up)) / TALL) * H
                size, lit = rnd.uniform(.7, 1.7) * (1 - .4 * up), 1 - .55 * up
                if not 6 < py < H - 4 or not 6 < px < W - 6:
                    continue
                yy, xx = np.mgrid[int(py) - 5:int(py) + 6, int(px) - 5:int(px) + 6]
                g = np.exp(-(((xx - px) ** 2 + (yy - py) ** 2 * .6) / size ** 2)) * lit
                c = g[..., None] * np.array([1, .52, .13])
                yy, xx = np.clip(yy, 0, H - 1), np.clip(xx, 0, W - 1)
                out[yy, xx] = 1 - (1 - out[yy, xx]) * (1 - c)
                oa[yy, xx] = np.maximum(oa[yy, xx], out[yy, xx].max(2))
        # ai lati svanisce: niente tagli netti
        x = np.minimum(np.arange(W), W - 1 - np.arange(W)) / 26
        y = np.minimum(np.arange(H) / 20, 99)
        fade = np.maximum(np.clip(np.minimum(x[None, :], y[:, None]), 0, 1), a)
        out, oa = out * fade[..., None], oa * fade
        straight = np.where(oa[..., None] > 1e-3, out / np.maximum(oa[..., None], 1e-3), 0)
        res = (np.clip(np.dstack([straight, oa]), 0, 1) * 255 + .5).astype(np.uint8)
        from PIL import Image
        Image.fromarray(res, 'RGBA').save(OUT, quality=88, method=6, alpha_quality=90)
        print(OUT, os.path.getsize(OUT))

if __name__ == '__main__':
    main()
