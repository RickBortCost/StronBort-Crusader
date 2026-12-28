"""Il titolo del menu: lettere gotiche dorate, rose che bruciano, spine e fiamme.

    PHOTO_DIR=... FONT=UnifrakturCook-Bold.ttf python tools/titolo.py       (serve bpy, opencv e un compilatore C)

Carattere: UnifrakturCook di j. 'mach' wust (SIL Open Font License), npm @fontsource/unifrakturcook.
Blender rende lettere e rose; il fuoco è un fluido in due dimensioni (tools/fuoco.c) che nasce dalle rose.
SCALE=.5 SAMPLES=32 per una prova.
"""
import math, os, random, subprocess, sys, tempfile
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
    warm.inputs[1].default_value = (1.05, .70, .36)
    nt.links.new(sky.outputs['Color'], clip.inputs[0])
    nt.links.new(clip.outputs['Vector'], warm.inputs[0])
    nt.links.new(warm.outputs['Vector'], nt.nodes['Background'].inputs['Color'])
    nt.nodes['Background'].inputs['Strength'].default_value = .5
    for energy, col, at in ((3.3, (1, .85, .62), (-.6, .8, .9)), (.7, (.8, .85, 1), (.8, -.5, .5))):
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
    """Oro battuto e vissuto, annerito dal fumo verso il basso."""
    n = Nodes(bpy, 'oro')
    worn, dents = n.noise(9, 10, .7), n.noise(26, 3, .5)
    low = n.new('SeparateXYZ')
    n.link(n.new('TexCoord').outputs['Object'], low.inputs[0])
    soot = n.math('ADD', worn, n.math('MULTIPLY', low.outputs[1], .2))
    n.link(n.ramp(soot, [(.32, (.035, .013, .004)), (.44, (.34, .125, .018)), (.57, (.84, .41, .06)), (.8, (1, .66, .17))]), n.p.inputs['Base Color'])
    n.link(n.ramp(soot, [(.32, (.7,) * 3), (.55, (.24,) * 3)]), n.p.inputs['Roughness'])
    n.p.inputs['Metallic'].default_value = .72
    n.bump(n.math('ADD', dents, n.math('MULTIPLY', worn, .7)), .5, .012)
    return n.m

def burning(bpy, name, heart, edge, reach, glow=3.2):
    """Petalo o foglia che brucia dal bordo: vivo, poi brace, poi carbone, poi niente. `bordo` va da 0 a 1 verso l'orlo."""
    n = Nodes(bpy, name)
    a = n.new('Attribute', attribute_name='bordo')
    seed = n.new('Attribute', attribute_name='seme')
    d = n.math('ADD', a.outputs['Fac'], n.math('MULTIPLY', n.math('SUBTRACT', n.noise(9, 9, .72), .5), 1.7))
    d = n.math('ADD', d, n.math('MULTIPLY', seed.outputs['Fac'], reach))
    veins = n.noise(60, 2, .5)
    n.link(n.ramp(d, [(0, heart), (.55, edge), (.76, tuple(c * .3 for c in edge)), (.88, (.012, .008, .006))]), n.p.inputs['Base Color'])
    n.link(n.ramp(d, [(.83, (0, 0, 0)), (.90, (.30, .010, 0)), (.945, (1, .20, .008)), (.965, (.25, .008, 0)), (.98, (0, 0, 0))]), n.p.inputs['Emission Color'])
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
    cu = bpy.data.curves.new('titolo', 'FONT')
    cu.font = bpy.data.fonts.load(os.environ['FONT'])
    cu.body, cu.size, cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.space_character = 'Emberfief', 1.0, .055, .02, 5, 1.03
    cu.offset = -.016
    cu.resolution_u = 24
    cu.materials.append(gold(bpy))
    o = bpy.data.objects.new('titolo', cu)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    k = (WIDE - 2 * LEFT) / o.dimensions.x
    o.scale = (k, k, k)
    bpy.context.view_layer.update()
    low = min((o.matrix_world @ __import__('mathutils').Vector(c)).x for c in o.bound_box)
    o.location = (LEFT - low, BASE, 0)
    print('scala', k, 'dimensioni', tuple(o.dimensions))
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
    """Due momenti dello stesso fuoco: uno dietro alle lettere, uno davanti."""
    exe = os.path.join(folder, 'fuoco')
    subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-o', exe, os.path.join(HERE, 'fuoco.c'), '-lm'], check=True)
    spots = [str(round(v, 5)) for x, y, r, *_ in ROSES for v in ((LEFT + x) / WIDE, 1 - (BASE + y) / TALL, r / WIDE)]
    out = []
    for seed in (3, 11):
        raw = os.path.join(folder, f'{seed}.raw')
        subprocess.run([exe, raw, str(W * 2 // 3), str(H * 2 // 3), str(seed), *spots], check=True)
        import cv2
        out.append(cv2.GaussianBlur(cv2.resize(np.fromfile(raw, np.float32).reshape(H * 2 // 3, W * 2 // 3), (W, H), interpolation=cv2.INTER_CUBIC), (0, 0), .9))
    return out

def heat(t):
    """Da temperatura (0..1) a colore di fiamma, già moltiplicato per l'opacità."""
    t = np.clip(t, 0, 1.15)[..., None]
    c = np.concatenate([np.clip(t * 2.1, 0, 1) ** 1.25, np.clip((t - .16) * 1.35, 0, 1) ** 1.55, np.clip((t - .55) * 1.25, 0, 1) ** 2], 2)
    return c, np.clip(c.max(2) * .96, 0, 1)

def main():
    import cv2
    with tempfile.TemporaryDirectory() as folder:
        png = os.environ.get('KEEP') or os.path.join(folder, 'titolo.png')
        if not os.environ.get('FIRE_ONLY'):
            render(png)
        im = cv2.resize(cv2.imread(png, cv2.IMREAD_UNCHANGED), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        rgb, a = im[..., 2::-1], im[..., 3]
        rgb = rgb * a[..., None]
        behind, front = fire(folder)
        cb, ab = heat(behind)
        # sui petali la fiamma si dirada, o le rose diventano tutte arancioni
        yy, xx = np.mgrid[0:H, 0:W]
        thin = np.ones((H, W), np.float32)
        for x, y, r, *_ in ROSES:
            d = np.hypot(xx / W * WIDE - LEFT - x, (1 - yy / H) * TALL - BASE - y + r * .15) / r
            thin = np.minimum(thin, .5 + .5 * np.clip((d - .55) / .5, 0, 1))
        cf, af = heat(front * .74 * thin)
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
