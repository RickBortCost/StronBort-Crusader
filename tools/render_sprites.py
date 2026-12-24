"""Modella in 3D e pre-renderizza tutti gli sprite (Blender come modulo Python).

    pip install bpy pillow        # Python 3.13
    python tools/render_sprites.py [--only nome,nome]

Scrive public/sprites.webp e src/atlas.json.
"""
import json, math, os, random, sys, tempfile
import bpy
from mathutils import Vector, Matrix
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
K = 1.0                           # una casella è larga 128*K px (2× a schermo)
PPU = 128 * K / math.sqrt(2)      # pixel per unità
ELEV = math.radians(30)
VIEW = Vector((math.cos(ELEV) / math.sqrt(2), -math.cos(ELEV) / math.sqrt(2), math.sin(ELEV)))
RIGHT = Vector((1, 1, 0)).normalized()
UP = VIEW.cross(RIGHT).normalized()
SAMPLES = 28
HERO = 1.5                        # i soldati hanno più pixel di tutto il resto

# ---------------------------------------------------------------- materiali
MATS = {}

def mat(name, color, rough=0.85, noise=0.25, scale=14.0, bump=0.3, metal=0.0, stretch=(1, 1, 1), emit=None):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = stretch
    nt.links.new(geo.outputs['Position'], mapping.inputs['Vector'])
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = 8
    tex.inputs['Roughness'].default_value = 0.65
    nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    lin = [srgb(c) for c in color]
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*[c * (1 - noise) for c in lin], 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + noise)) for c in lin], 1)
    nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    colour = ramp.outputs['Color']
    if name.startswith(('stone', 'keep', 'wood', 'tile', 'plaster', 'dirt', 'cap', 'brick')):
        colour = weather(nt, geo, colour)
    nt.links.new(colour, bsdf.inputs['Base Color'])
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = bump
    b.inputs['Distance'].default_value = 0.05
    nt.links.new(tex.outputs['Fac'], b.inputs['Height'])
    nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*[srgb(c) for c in emit], 1)
        bsdf.inputs['Emission Strength'].default_value = 1.5
    MATS[name] = m
    return m

def weather(nt, geo, colour):
    """Sporco a chiazze, più scuro e umido vicino a terra."""
    def remap(source, lo, hi, a, b):
        r = nt.nodes.new('ShaderNodeMapRange')
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = lo, hi
        r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = a, b
        nt.links.new(source, r.inputs['Value'])
        return r.outputs['Result']
    def times(a, factor):
        m = nt.nodes.new('ShaderNodeVectorMath')
        m.operation = 'SCALE'
        nt.links.new(a, m.inputs[0])
        nt.links.new(factor, m.inputs['Scale'])
        return m.outputs['Vector']
    grime = nt.nodes.new('ShaderNodeTexNoise')
    grime.inputs['Scale'].default_value = 2.6
    grime.inputs['Detail'].default_value = 6
    nt.links.new(geo.outputs['Position'], grime.inputs['Vector'])
    split = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], split.inputs['Vector'])
    colour = times(colour, remap(grime.outputs['Fac'], .35, .68, .68, 1.12))
    return times(colour, remap(split.outputs['Z'], 0.0, 0.34, .68, 1.0))

def srgb(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def stone(i=None):
    i = random.randrange(5) if i is None else i
    cols = [(152, 142, 124), (136, 128, 112), (166, 155, 134), (125, 119, 107), (148, 136, 114)]
    return mat(f'stone{i}', cols[i], noise=0.35, scale=11, bump=0.8)

def keepstone():
    i = random.randrange(4)
    cols = [(184, 164, 128), (170, 150, 115), (196, 176, 140), (158, 140, 108)]
    return mat(f'keep{i}', cols[i], noise=0.3, scale=11, bump=0.7)

def wood(i=None):
    i = random.randrange(3) if i is None else i
    cols = [(122, 84, 50), (102, 70, 42), (140, 100, 62)]
    return mat(f'wood{i}', cols[i], noise=0.45, scale=6, bump=0.6, stretch=(6, 6, 0.6))

def tile(base):
    i = random.randrange(4)
    k = [0.85, 1.0, 1.12, 0.94][i]
    return mat(f'tile{base}{i}', tuple(min(255, c * k) for c in base), rough=0.75, noise=0.25, scale=20)

TERRACOTTA, SLATE, THATCH = (158, 78, 52), (84, 72, 96), (168, 134, 72)
def plaster(): return mat('plaster', (214, 196, 160), noise=0.15, scale=7, bump=0.4)
def dark(): return mat('dark', (28, 21, 15), rough=1, noise=0.1)
def iron(): return mat('iron', (130, 132, 136), rough=0.4, metal=0.9, noise=0.2)
def steel(): return mat('steel', (200, 204, 210), rough=0.3, metal=0.9, noise=0.1)
def skin(i=0): return mat(f'skin{i}', [(206, 154, 118), (188, 132, 96), (224, 174, 138)][i], rough=0.55, noise=0.14, scale=45, bump=0.2)
def dirt(): return mat('dirt', (108, 82, 54), noise=0.4, scale=9, bump=0.8)
def cloth(name, c): return mat('cloth' + name, c, rough=0.92, noise=0.3, scale=55, bump=0.6)

# ---------------------------------------------------------------- forme
MESHES = {}
OBJS = []

def link(mesh, m, loc, rot=(0, 0, 0), scale=(1, 1, 1)):
    o = bpy.data.objects.new('o', mesh)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler, o.scale = loc, rot, scale
    if not mesh.materials:
        mesh.materials.append(m)
    o.material_slots[0].link = 'OBJECT'
    o.material_slots[0].material = m
    OBJS.append(o)
    return o

def mesh_from(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return me

CUBE_V = [(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)]
CUBE_F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]

def box(x, y, z, sx, sy, sz, m, rot=(0, 0, 0), bevel=0.012):
    """Parallelepipedo smussato, centrato in (x, y), con la base a z."""
    key = ('box', round(sx, 3), round(sy, 3), round(sz, 3), bevel)
    if key not in MESHES:
        me = mesh_from('box', [(a * sx, b * sy, c * sz) for a, b, c in CUBE_V], CUBE_F)
        if bevel:
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, sx / 3, sy / 3, sz / 3),
                            segments=2, affect='EDGES', profile=0.5)
            bm.to_mesh(me)
            bm.free()
        MESHES[key] = me
    return link(MESHES[key], m, (x, y, z + sz / 2), rot)

def prim(kind, m, loc, scale=(1, 1, 1), rot=(0, 0, 0), smooth=True, **kw):
    key = (kind, tuple(sorted(kw.items())), smooth)
    if key not in MESHES:
        getattr(bpy.ops.mesh, f'primitive_{kind}_add')(**kw)
        o = bpy.context.object
        me = o.data
        bpy.data.objects.remove(o)
        if smooth:
            for p in me.polygons:
                p.use_smooth = True
        MESHES[key] = me
    return link(MESHES[key], m, loc, rot, scale)

def sphere(x, y, z, r, m, sz=1.0):
    return prim('uv_sphere', m, (x, y, z), (r, r, r * sz), segments=16, ring_count=10, radius=1)

def rod(a, b, r, m, r2=None, verts=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_euler()
    ratio = 1.0 if r2 is None else r2 / r
    return prim('cone', m, tuple((a + b) / 2), (r, r, d.length), tuple(q), smooth=False,
                vertices=verts, radius1=1, radius2=ratio, depth=1)

def poly3(pts, m, thick=0.0):
    me = mesh_from('poly', pts, [tuple(range(len(pts)))])
    return link(me, m, (0, 0, 0))

# ---------------------------------------------------------------- elementi
def wall(x0, y0, x1, y1, z0, z1, thick, stonef=None, course=0.11, length=0.22):
    """Muro di conci veri, con giunti sfalsati."""
    stonef = stonef or stone
    d = Vector((x1 - x0, y1 - y0, 0))
    total = d.length
    ang = math.atan2(d.y, d.x)
    u = d.normalized()
    n = max(1, round((z1 - z0) / course))
    h = (z1 - z0) / n
    for k in range(n):
        s = -random.uniform(0, length) if k % 2 else 0.0
        while s < total - 1e-3:
            w = length * random.uniform(0.75, 1.3)
            a, b = max(0.0, s), min(total, s + w)
            if total - b < length * 0.35:
                b = total
            if b - a > 0.02:
                c = Vector((x0, y0, 0)) + u * ((a + b) / 2)
                box(c.x, c.y, z0 + k * h, b - a - 0.006, thick + random.uniform(-0.008, 0.008), h - 0.006,
                    stonef(), (0, 0, ang), 0.012)
            s = b if b == total else s + w

def shell(x0, y0, x1, y1, z0, z1, stonef=None, t=0.08, course=0.11, length=0.22):
    wall(x0, y0 + t / 2, x1, y0 + t / 2, z0, z1, t, stonef, course, length)
    wall(x0, y1 - t / 2, x1, y1 - t / 2, z0, z1, t, stonef, course, length)
    wall(x0 + t / 2, y0 + t, x0 + t / 2, y1 - t, z0, z1, t, stonef, course, length)
    wall(x1 - t / 2, y0 + t, x1 - t / 2, y1 - t, z0, z1, t, stonef, course, length)
    box((x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0 - 2 * t, y1 - y0 - 2 * t, z1 - z0 - 0.02, dark(), bevel=0)

def crenels(x0, y0, x1, y1, z, stonef=None, n=4, t=0.11, h=0.13):
    stonef = stonef or stone
    spots = set()          # gli angoli non vanno ripetuti: due cubi coincidenti escono neri
    for i in range(n):
        f = i / (n - 1)
        for x, y in ((x0 + t / 2 + (x1 - x0 - t) * f, y0 + t / 2), (x0 + t / 2 + (x1 - x0 - t) * f, y1 - t / 2),
                     (x0 + t / 2, y0 + t / 2 + (y1 - y0 - t) * f), (x1 - t / 2, y0 + t / 2 + (y1 - y0 - t) * f)):
            spots.add((round(x, 4), round(y, 4)))
    for x, y in sorted(spots):
        box(x, y, z, t, t, h, stonef(), bevel=0.02)

def hiproof(x0, y0, x1, y1, z, h, base, rows=11):
    """Tetto a padiglione coperto di tegole (o paglia) una per una."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    apex = Vector((cx, cy, z + h))
    corners = [Vector((x0, y0, z)), Vector((x1, y0, z)), Vector((x1, y1, z)), Vector((x0, y1, z))]
    for i in range(4):
        a, b = corners[i], corners[(i + 1) % 4]
        poly3([tuple(a), tuple(b), tuple(apex)], tile(base))
        edge = (b - a).normalized()
        slope = (apex - (a + b) / 2)
        sl = slope.length
        sv = slope.normalized()
        normal = edge.cross(sv).normalized()
        if normal.z < 0:
            normal = -normal
        basis = Matrix((edge, sv, edge.cross(sv))).transposed()
        rot = basis.to_euler()
        for r in range(rows):
            f = r / rows
            p, q = a.lerp(apex, f), b.lerp(apex, f)
            width = (q - p).length
            cnt = max(1, int(width / 0.11))
            for j in range(cnt):
                c = p.lerp(q, (j + 0.5) / cnt) + sv * (sl / rows * 0.5) + normal * 0.016
                o = box(c.x, c.y, c.z, width / cnt - 0.008, sl / rows * 1.15, 0.022, tile(base), bevel=0.006)
                o.location = c
                o.rotation_euler = rot
        rod(tuple(a), tuple(apex), 0.028, tile(base))
    sphere(cx, cy, z + h + 0.01, 0.05, iron())

def window(face, x, y, z, w=0.14, h=0.2, lit=False):
    m = mat('lit', (240, 190, 100), emit=(255, 190, 90)) if lit else dark()
    if face == 'y':            # facciata verso il basso a sinistra
        box(x, y, z, w, 0.02, h, m, bevel=0)
        box(x, y - 0.012, z - 0.03, w + 0.06, 0.05, 0.03, wood(1))
        box(x, y - 0.012, z + h, w + 0.06, 0.05, 0.035, wood(1))
        box(x, y - 0.012, z, 0.018, 0.02, h, wood(1))
    else:                      # facciata verso il basso a destra
        box(x, y, z, 0.02, w, h, m, bevel=0)
        box(x + 0.012, y, z - 0.03, 0.05, w + 0.06, 0.03, wood(1))
        box(x + 0.012, y, z + h, 0.05, w + 0.06, 0.035, wood(1))
        box(x + 0.012, y, z, 0.02, 0.018, h, wood(1))

def door(x, y, z, w=0.26, h=0.38):
    n = 5
    for i in range(n):
        box(x - w / 2 + (i + 0.5) * w / n, y, z, w / n - 0.004, 0.035, h, wood(i % 3))
    for k in (0.08, h - 0.09):
        box(x, y - 0.022, z + k, w, 0.012, 0.03, iron())

def tuft(x, y, h=0.12, col=(84, 118, 44)):
    m = mat(f'leafg{col[0]}', col, noise=0.3)
    for _ in range(5):
        dx, dy = random.uniform(-.03, .03), random.uniform(-.03, .03)
        rod((x, y, 0), (x + dx, y + dy, h * random.uniform(.6, 1)), 0.01, m, 0.001, 4)

def rubble(x, y, r=0.05):
    o = prim('ico_sphere', stone(), (x, y, r * 0.5), (r, r * random.uniform(.7, 1.3), r * .7),
             (random.random(), random.random(), random.random() * 6), smooth=False, subdivisions=1, radius=1)
    return o

def barrel(x, y, z=0.0):
    rod((x, y, z), (x, y, z + .2), 0.085, wood(2), 0.085, 14)
    for k in (0.04, 0.155):
        rod((x, y, z + k), (x, y, z + k + .018), 0.089, iron(), 0.089, 14)

# ---------------------------------------------------------------- edifici
def m_taverna():
    cx, cy = .5, -.5
    shell(cx - .7, cy - .7, cx + .7, cy + .7, 0, .1, t=.08)
    box(cx, cy, .08, 1.34, 1.34, .52, plaster())
    for s in (-.67, 0, .67):
        box(cx + s, cy - .678, .08, .06, .04, .52, wood(0))
        box(cx + .678, cy + s, .08, .04, .06, .52, wood(0))
    door(cx - .22, cy - .71, .02, .3, .4)
    window('y', cx + .36, cy - .69, .36, lit=True)
    window('x', cx + .69, cy - .3, .34, lit=True)
    window('x', cx + .69, cy + .3, .34, lit=True)
    hiproof(cx - .84, cy - .84, cx + .84, cy + .84, .6, .6, THATCH)
    rod((cx + .2, cy - .72, .58), (cx + .2, cy - .98, .58), .018, iron())
    box(cx + .2, cy - .94, .36, .03, .2, .18, wood(2))
    for i, (bx, by) in enumerate(((.82, -.72), (.86, -.48), (.62, -.86))):
        barrel(cx + bx, cy + by)

def m_cappella():
    cx, cy = .5, -.5
    shell(cx - .5, cy - .68, cx + .5, cy + .68, 0, .78, t=.1)
    hiproof(cx - .6, cy - .8, cx + .6, cy + .8, .78, .62, SLATE)
    door(cx, cy - .7, .02, .3, .48)
    for s in (-.35, .1, .5):
        window('x', cx + .51, cy + s, .28, .12, .3, lit=True)
    shell(cx - .2, cy - .72, cx + .2, cy - .36, .78, 1.5, t=.08, course=.09, length=.13)
    hiproof(cx - .27, cy - .79, cx + .27, cy - .29, 1.5, .34, SLATE, rows=6)
    box(cx, cy - .54, 1.82, .03, .03, .26, iron())
    box(cx, cy - .54, 1.97, .14, .03, .03, iron())

def bottega(base):
    """Tettoia aperta sul davanti: la base delle officine dei mestieri."""
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.8, 1.8, .012, dirt(), bevel=0)
    shell(cx - .66, cy + .1, cx + .46, cy + .66, 0, .6, t=.09)
    for x in (-.66, .46):
        box(cx + x, cy - .42, 0, .08, .08, .6, wood(0))
    box(cx - .1, cy - .42, .56, 1.22, .07, .07, wood(1))
    hiproof(cx - .82, cy - .56, cx + .62, cy + .8, .6, .46, base, rows=8)
    return cx, cy

def m_arcaio():
    cx, cy = bottega(THATCH)
    for i in range(3):
        x = cx + .56 + i * .1
        last = (x, cy - .72, .06)
        for j in range(1, 9):
            t = j / 8
            p = (x + .09 * math.sin(t * math.pi), cy - .72, .06 + t * .5)
            rod(last, p, .016, wood(2)); last = p
        rod((x, cy - .72, .06), (x, cy - .72, .56), .004, iron())
    box(cx - .2, cy - .2, 0, .5, .22, .2, wood(1))
    for i in range(5):
        rod((cx - .42 + i * .05, cy - .2, .22), (cx - .05 + i * .05, cy - .24, .23), .007, wood(2))

def m_lanciaio():
    cx, cy = bottega(TERRACOTTA)
    box(cx + .7, cy - .6, .3, .34, .05, .05, wood(1))
    for i in range(5):
        x = cx + .55 + i * .08
        rod((x, cy - .72, .02), (x, cy - .6, .78), .013, wood(2))
        rod((x, cy - .6, .78), (x, cy - .58, .9), .026, steel(), .001)
    for i in range(4):
        rod((cx - .6, cy - .3 - i * .07, .04), (cx + .1, cy - .3 - i * .07, .04), .022, wood(i % 3))

def m_fabbro():
    cx, cy = bottega(SLATE)
    shell(cx - .6, cy + .2, cx - .3, cy + .5, .6, 1.3, t=.08, course=.08, length=.12)
    box(cx - .2, cy + .06, 0, .34, .1, .26, stone(3))
    box(cx - .2, cy + .01, .08, .2, .04, .12, mat('brace', (255, 120, 30), emit=(255, 110, 20)))
    rod((cx + .2, cy - .2, 0), (cx + .2, cy - .2, .2), .09, wood(0))
    box(cx + .2, cy - .2, .2, .24, .11, .07, iron())
    box(cx + .34, cy - .2, .22, .08, .06, .04, iron())
    barrel(cx + .72, cy - .66)

def m_miniera():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.8, 1.8, .012, dirt(), bevel=0)
    for i in range(46):
        a, r = random.random() * math.tau, random.random() * .55
        rubble(cx - .15 + math.cos(a) * r, cy + .3 + math.sin(a) * r * .7, random.uniform(.12, .26) * (1.2 - r))
    box(cx - .15, cy - .1, 0, .36, .1, .44, dark())
    for x in (-.36, .06):
        box(cx + x, cy - .16, 0, .08, .08, .48, wood(0))
    box(cx - .15, cy - .16, .46, .54, .1, .08, wood(1))
    for x in (-.24, -.06):
        rod((cx + x, cy - .2, .02), (cx + x, cy - .82, .02), .01, iron())
    box(cx - .15, cy - .6, .07, .3, .26, .16, wood(2))
    for i in range(7):
        sphere(cx - .15 + random.uniform(-.1, .1), cy - .6 + random.uniform(-.08, .08), .25, .045, iron())

def m_fattoria():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.8, 1.8, .02, dirt(), bevel=0)
    gold = [mat(f'wheat{i}', c, noise=.3, scale=30) for i, c in enumerate(((214, 176, 72), (196, 156, 56), (228, 196, 98)))]
    for i in range(11):
        for j in range(9):
            x, y = cx - .78 + i * .155, cy - .8 + j * .12
            for _ in range(5):
                dx, dy = random.uniform(-.05, .05), random.uniform(-.04, .04)
                rod((x, y, 0), (x + dx, y + dy, random.uniform(.16, .24)), .006, random.choice(gold), .016, 4)
    shell(cx - .7, cy + .42, cx - .1, cy + .82, 0, .34, t=.07)
    hiproof(cx - .8, cy + .34, cx, cy + .9, .34, .34, THATCH, rows=6)

def m_mulino():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.6, 1.6, .012, dirt(), bevel=0)
    for k in range(9):
        rod((cx, cy, k * .12), (cx, cy, k * .12 + .115), .46 - k * .018, stone(k % 3), .45 - k * .018, 18)
    rod((cx, cy, 1.08), (cx, cy, 1.55), .4, mat('cap', THATCH, noise=.4, scale=30), .02, 18)
    door(cx, cy - .47, .02, .24, .36)
    hub = (cx + .06, cy - .47, .98)
    rod((cx + .06, cy - .3, .98), hub, .04, wood(0))
    for k in range(4):
        a = k * math.pi / 2 + .5
        d = (math.cos(a), math.sin(a))
        tip = (hub[0] + d[0] * .72, hub[1], hub[2] + d[1] * .72)
        rod(hub, tip, .018, wood(1))
        for j in range(3, 8):
            f = j / 8
            px, pz = hub[0] + d[0] * .72 * f, hub[2] + d[1] * .72 * f
            rod((px, hub[1] - .01, pz), (px - d[1] * .17, hub[1] - .01, pz + d[0] * .17), .008, plaster())
        rod((hub[0] + d[0] * .27 - d[1] * .17, hub[1] - .01, hub[2] + d[1] * .27 + d[0] * .17),
            (tip[0] - d[1] * .17, hub[1] - .01, tip[2] + d[0] * .17), .01, wood(1))
    for i in range(3):
        sphere(cx + .55 + i * .12, cy - .62 + i * .05, .1, .1, plaster(), 1.3)

def m_forno():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.8, 1.8, .012, dirt(), bevel=0)
    shell(cx - .66, cy - .1, cx + .1, cy + .66, 0, .52, t=.09)
    hiproof(cx - .76, cy - .2, cx + .2, cy + .76, .52, .44, TERRACOTTA, rows=7)
    sphere(cx + .3, cy - .34, .06, .36, mat('brick', (164, 92, 62), noise=.5, scale=18, bump=1), .9)
    box(cx + .3, cy - .68, .04, .2, .08, .2, dark())
    box(cx + .3, cy - .7, .05, .12, .04, .08, mat('brace', (255, 120, 30), emit=(255, 110, 20)))
    shell(cx + .2, cy - .2, cx + .4, cy, .3, .9, t=.06, course=.08, length=.1)
    box(cx - .4, cy - .5, 0, .44, .26, .2, wood(1))
    for i in range(4):
        sphere(cx - .55 + i * .11, cy - .5, .23, .055, mat('bread', (196, 134, 66), noise=.3), .7)

def m_mercato():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.8, 1.8, .012, dirt(), bevel=0)
    stripes = [cloth('red', (172, 52, 44)), cloth('cream', (226, 208, 168)), cloth('blue', (52, 92, 144))]
    for n, (ox, oy) in enumerate(((-.42, .4), (.4, -.36))):
        x, y = cx + ox, cy + oy
        for dx in (-.34, .34):
            for dy in (-.22, .22):
                box(x + dx, y + dy, 0, .05, .05, .5 if dy < 0 else .62, wood(0))
        for i in range(6):
            box(x - .3 + i * .12, y, .55, .118, .56, .03, stripes[0 if (i + n) % 2 == 0 and n == 0 else 2 if (i % 2 == 0) else 1], rot=(.27, 0, 0))
        box(x, y - .12, 0, .66, .24, .24, wood(1))
        for i in range(9):
            sphere(x - .26 + i * .065, y - .12 + random.uniform(-.06, .06), .27, .034,
                   mat(f'goods{i % 3}', ((196, 60, 50), (214, 168, 60), (104, 140, 60))[i % 3]))
    barrel(cx - .6, cy - .6)
    barrel(cx - .4, cy - .7)

def m_giardino():
    box(0, 0, 0, .94, .94, .03, mat('lawn', (78, 112, 44), noise=.35, scale=20), bevel=0)
    hedge = mat('hedge', (46, 80, 34), noise=.6, scale=30, bump=1)
    for x, y, sx, sy in ((0, .4, .9, .09), (0, -.4, .9, .09), (.4, 0, .09, .9), (-.4, 0, .09, .9)):
        box(x, y, .02, sx, sy, .11, hedge, bevel=.04)
    cols = [(196, 60, 70), (230, 200, 80), (220, 220, 232), (130, 90, 170)]
    for i in range(34):
        x, y = random.uniform(-.3, .3), random.uniform(-.3, .3)
        c = cols[i % 4]
        sphere(x, y, .06, .024, mat(f'fl{c[0]}', c, noise=.1))
    sphere(0, 0, .2, .13, hedge, 1.2)

def m_gogna():
    box(0, 0, 0, .8, .8, .03, dirt(), bevel=0)
    box(0, 0, .02, .56, .4, .08, wood(1))
    for s in (-.2, .2):
        box(s, 0, .08, .07, .07, .54, wood(0))
    box(0, 0, .42, .56, .07, .09, wood(2))
    box(0, 0, .52, .56, .07, .09, wood(2))
    for s in (-.11, 0, .11):
        sphere(s, -.04, .515, .028, dark())

def m_palma(seed):
    random.seed(300 + seed)
    bark = mat('palmbark', (122, 92, 60), noise=.5, scale=14, bump=1)
    h = random.uniform(.95, 1.25)
    lean = random.uniform(-.18, .18)
    prev = (0, 0, 0)
    for i in range(1, 9):
        f = i / 8
        p = (lean * f * f, lean * .4 * f * f, h * f)
        rod(prev, p, .062 - .022 * f, bark, .05 - .022 * f, 8)
        prev = p
    greens = [mat(f'palm{i}', c, noise=.35, scale=20) for i, c in enumerate(((78, 112, 46), (96, 130, 52), (64, 96, 40)))]
    for k in range(9):
        a = k / 9 * math.tau + random.uniform(-.2, .2)
        g = random.choice(greens)
        last = prev
        for j in range(1, 8):
            t = j / 7
            r = .5 * t
            q = (prev[0] + math.cos(a) * r, prev[1] + math.sin(a) * r, prev[2] + .2 * math.sin(t * 2.4) - .2 * t * t)
            rod(last, q, .016, g, .008, 5)
            for side in (-1, 1):
                b = a + side * 1.05
                tip = (q[0] + math.cos(b) * .15 * (1.1 - t), q[1] + math.sin(b) * .15 * (1.1 - t), q[2] - .06)
                rod(q, tip, .022, g, .002, 4)
            last = q
    for i in range(4):
        sphere(prev[0] + random.uniform(-.05, .05), prev[1] + random.uniform(-.05, .05), prev[2] - .06, .034, mat('dates', (168, 100, 40)))

# coordinate di gioco (gx, gy) -> Blender (gx, -gy). Origine: centro della
# casella (0, 0) dell'edificio. La facciata visibile guarda -y e +x.
def m_muro(mask):
    links = [bool(mask & (1 << i)) for i in range(4)]   # -gx, -gy, +gx, +gy
    dirs = [(-1, 0), (0, 1), (1, 0), (0, -1)]
    H = 0.56
    shell(-.24, -.24, .24, .24, 0, H + .05, t=.09)
    box(0, 0, H + .03, .46, .46, .05, stone(2))
    for dx, dy in ((-.17, -.17), (.17, .17), (-.17, .17), (.17, -.17)):
        box(dx, dy, H + .08, .13, .13, .12, stone(), bevel=.02)
    for on, (dx, dy) in zip(links, dirs):
        if not on:
            continue
        wall(dx * .22, dy * .22, dx * .5, dy * .5, 0, H - .04, .38)
        box(dx * .36, dy * .36, H - .05, .28 if dx else .42, .28 if dy else .42, .045, stone(2))
        for s in (-.155, .155):
            box(dx * .37 + abs(dy) * s, dy * .37 + abs(dx) * s, H - .01, .13, .13, .12, stone(), bevel=.02)

def m_porta(axis):
    ax = (1, 0) if axis == 0 else (0, 1)
    for s in (-.34, .34):
        cx, cy = ax[0] * s, ax[1] * s
        shell(cx - .17, cy - .17, cx + .17, cy + .17, 0, .78, t=.07)
        box(cx, cy, .76, .4, .4, .05, stone(2))
        crenels(cx - .2, cy - .2, cx + .2, cy + .2, .81, n=2, t=.12)
    for i in range(6):
        s = -.16 + (i + .5) * .32 / 6
        box(ax[0] * s, ax[1] * s, 0, .05 if ax[0] else .09, .05 if ax[1] else .09, .52, wood(i % 3))
    for z in (.1, .4):
        box(0, 0, z, .34 if ax[0] else .11, .34 if ax[1] else .11, .035, iron())
    wall(-ax[0] * .18, -ax[1] * .18, ax[0] * .18, ax[1] * .18, .54, .72, .24)

def banner_pole(x, y, z, h=0.55):
    rod((x, y, z), (x, y, z + h), 0.017, wood(1))
    sphere(x, y, z + h, 0.028, mat('gold', (212, 170, 70), rough=.35, metal=.9))

def m_torre():
    # impronta 2x2: più larga e più alta di una casa, con spazio per la balista
    cx, cy = .5, -.5
    shell(cx - .96, cy - .96, cx + .96, cy + .96, 0, .22, t=.1)
    shell(cx - .86, cy - .86, cx + .86, cy + .86, .22, 1.64, t=.1)
    for z in (.6, 1.12):
        for s in (-.45, .45):
            box(cx + s, cy - .863, z, .06, .012, .26, dark(), bevel=0)
            box(cx + .863, cy + s, z, .012, .06, .26, dark(), bevel=0)
    door(cx, cy - .97, .02, .32, .44)
    for i in range(8):
        s = -.77 + i * .22
        box(cx + s, cy - .91, 1.53, .09, .14, .12, stone(3))
        box(cx + .91, cy + s, 1.53, .14, .09, .12, stone(3))
    box(cx, cy, 1.64, 1.96, 1.96, .1, stone(1))
    box(cx, cy, 1.74, 1.68, 1.68, .012, wood(2))
    crenels(cx - .98, cy - .98, cx + .98, cy + .98, 1.75, n=6, t=.17, h=.17)
    banner_pole(cx - .78, cy + .78, 1.75, .6)

def m_casa():
    # impronta 2x2: centro in (.5, -.5)
    cx, cy = .5, -.5
    shell(cx - .72, cy - .72, cx + .72, cy + .72, 0, .12, t=.08)
    box(cx, cy, .1, 1.36, 1.36, .56, plaster())
    for s in (-.68, -.23, .23, .68):
        box(cx + s, cy - .685, .1, .065, .04, .56, wood(1))
        box(cx + .685, cy + s, .1, .04, .065, .56, wood(1))
    for z in (.1, .38, .63):
        box(cx, cy - .685, z, 1.42, .045, .055, wood(1))
        box(cx + .685, cy, z, .045, 1.42, .055, wood(1))
    for s in (-.45, .45):
        rod((cx + s - .2, cy - .69, .14), (cx + s + .2, cy - .69, .39), .022, wood(1))
    door(cx, cy - .72, .02, .3, .4)
    window('y', cx - .46, cy - .7, .43, lit=True)
    window('y', cx + .46, cy - .7, .43)
    window('x', cx + .7, cy - .4, .3, lit=True)
    window('x', cx + .7, cy + .4, .3, lit=True)
    hiproof(cx - .86, cy - .86, cx + .86, cy + .86, .66, .72, TERRACOTTA)
    shell(cx - .42, cy + .02, cx - .2, cy + .24, .7, 1.45, t=.07, course=.08, length=.12)
    box(cx - .31, cy + .13, 1.45, .28, .28, .06, stone(3))
    barrel(cx + .84, cy - .7)

def m_boscaiolo():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.8, 1.8, .012, dirt(), bevel=0)
    for k in range(6):                       # pareti di tronchi
        z = .06 + k * .095
        rod((cx - .76, cy - .25, z), (cx + .2, cy - .25, z), .05, wood(k % 3))
        rod((cx - .76, cy + .65, z), (cx + .2, cy + .65, z), .05, wood((k + 1) % 3))
        rod((cx - .72, cy - .3, z + .045), (cx - .72, cy + .7, z + .045), .05, wood((k + 2) % 3))
        rod((cx + .16, cy - .3, z + .045), (cx + .16, cy + .7, z + .045), .05, wood(k % 3))
    box(cx - .28, cy + .2, 0, .82, .82, .55, dark())
    door(cx - .3, cy - .3, .0, .26, .36)
    hiproof(cx - .86, cy - .38, cx + .3, cy + .78, .58, .55, THATCH, rows=12)
    for r, n in enumerate((4, 3, 2)):        # catasta
        for i in range(n):
            y = cy - .2 + i * .15 + r * .075
            z = .075 + r * .12
            rod((cx + .42, y, z), (cx + .84, y, z), .07, wood((i + r) % 3))
            sphere(cx + .84, y, z, .001, wood(2))
            rod((cx + .84, y, z), (cx + .848, y, z), .058, mat('cut', (196, 158, 104), scale=25), verts=12)
    rod((cx - .1, cy - .62, 0), (cx - .1, cy - .62, .14), .11, wood(2), verts=14)
    for _ in range(40):
        box(cx + random.uniform(-.6, .7), cy + random.uniform(-.8, -.45), .012,
            .04, .015, .008, mat('cut', (196, 158, 104), scale=25), (0, 0, random.random() * 6))

def m_cava():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.86, 1.86, .015, mat('gravel', (142, 132, 112), noise=.45, scale=28, bump=1), bevel=0)
    for i in range(3):
        for j in range(3 - i):
            box(cx - .65 + j * .27 + i * .13, cy + .55, i * .19, .25, .34, .185, stone(), bevel=.02)
    box(cx - .55, cy - .05, 0, .3, .26, .2, stone(2), (0, 0, .3), .02)
    box(cx - .28, cy - .48, 0, .34, .24, .15, stone(0), (0, 0, -.4), .02)
    base = (cx + .3, cy + .2, 0)
    rod(base, (cx + .3, cy + .2, .95), .05, wood(1))
    rod((cx + .3, cy + .2, .9), (cx - .18, cy - .1, 1.12), .035, wood(2))
    rod((cx + .3, cy + .2, .45), (cx + .06, cy + .05, 1.0), .025, wood(0))
    rod((cx - .18, cy - .1, 1.12), (cx - .18, cy - .1, .5), .007, dark())
    box(cx - .18, cy - .1, .32, .22, .2, .18, stone(2), bevel=.02)
    for dx, dy in ((.2, .2), (-.2, .2), (0, -.25)):
        rod((cx + .3 + dx, cy + .2 + dy, 0), (cx + .3, cy + .2, .3), .025, wood(1))
    for _ in range(70):
        rubble(cx + random.uniform(-.85, .85), cy + random.uniform(-.85, .85), random.uniform(.015, .05))

def m_orto():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.82, 1.82, .02, dirt(), bevel=0)
    grain = mat('grain', (214, 170, 66), noise=.3, scale=30)
    stalk = mat('stalk', (170, 146, 62), noise=.3)
    for i in range(7):
        y = cy - .7 + i * .233
        box(cx, y, .015, 1.62, .1, .03, dirt())
        for j in range(17):
            x = cx - .78 + j * .097
            for _ in range(3):
                px, py = x + random.uniform(-.03, .03), y + random.uniform(-.035, .035)
                h = random.uniform(.2, .29)
                tx, ty = px + random.uniform(-.025, .025), py + random.uniform(-.025, .025)
                rod((px, py, 0), (tx, ty, h), .006, stalk, .004, 4)
                prim('ico_sphere', grain, (tx, ty, h + .025), (.014, .014, .038), smooth=False, subdivisions=1, radius=1)
    for s in (-.92, -.46, 0, .46, .92):
        for p in ((cx + s, cy - .93), (cx + .93, cy + s)):
            box(p[0], p[1], 0, .035, .035, .2, wood(1))
    for z in (.08, .15):
        box(cx, cy - .93, z, 1.86, .018, .025, wood(0))
        box(cx + .93, cy, z, .018, 1.86, .025, wood(0))

def m_caserma():
    cx, cy = .5, -.5
    shell(cx - .76, cy - .76, cx + .76, cy + .76, 0, .72, t=.1)
    box(cx, cy, .7, 1.6, 1.6, .06, stone(2))
    door(cx, cy - .775, 0, .38, .5)
    for i in range(7):                        # arco
        a = math.pi * i / 6
        box(cx - math.cos(a) * .24, cy - .77, .47 + math.sin(a) * .13, .09, .06, .08, stone(2), (0, a - math.pi / 2, 0))
    for s in (-.4, .4):
        window('x', cx + .77, cy + s, .34, .09, .22)
    red = cloth('purple', (118, 66, 128))
    for s in (-.5, .5):
        box(cx + s, cy - .775, .2, .2, .02, .38, red, bevel=0)
        rod((cx + s - .13, cy - .79, .59), (cx + s + .13, cy - .79, .59), .016, wood(1))
    hiproof(cx - .86, cy - .86, cx + .86, cy + .86, .76, .72, SLATE)
    banner_pole(cx, cy, 1.46, .45)
    for k in range(4):                        # rastrelliera di lance
        x = cx + .86
        y = cy - .7 + k * .1
        rod((x + .05, y, 0), (x - .08, y, .66), .012, wood(2))
        rod((x - .08, y, .66), (x - .1, y, .76), .022, steel(), .001)

def m_rocca():
    # impronta 3x3: centro in (1, -1)
    cx, cy = 1.0, -1.0
    k = keepstone
    shell(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, 0, .2, t=.12, course=.1, length=.26)
    box(cx, cy, .18, 2.8, 2.8, .012, stone(3), bevel=0)
    shell(cx - 1.15, cy - 1.15, cx + 1.15, cy + 1.15, .2, .95, k, t=.11, course=.107, length=.25)
    box(cx, cy, .93, 2.36, 2.36, .07, keepstone())
    box(cx, cy, .998, 2.1, 2.1, .006, wood(2), bevel=0)
    crenels(cx - 1.18, cy - 1.18, cx + 1.18, cy + 1.18, 1.0, k, n=8, t=.16, h=.17)
    for sx in (-1.1, 1.1):
        for sy in (-1.1, 1.1):
            x, y = cx + sx, cy + sy
            shell(x - .24, y - .24, x + .24, y + .24, .2, 1.28, k, t=.08)
            box(x, y, 1.27, .58, .58, .06, keepstone())
            crenels(x - .29, y - .29, x + .29, y + .29, 1.33, k, n=3, t=.12, h=.13)
    shell(cx - .6, cy - .6, cx + .6, cy + .6, 1.0, 1.72, k, t=.1)
    hiproof(cx - .74, cy - .74, cx + .74, cy + .74, 1.72, .7, TERRACOTTA)
    for s in (-.55, .55):
        window('y', cx + s, cy - 1.155, .5, .11, .24)
        window('x', cx + 1.155, cy + s, .5, .11, .24)
    window('y', cx, cy - .605, 1.28, .16, .24, lit=True)
    window('x', cx + .605, cy, 1.28, .16, .24, lit=True)
    door(cx, cy - 1.19, .2, .46, .52)
    for i in range(9):
        a = math.pi * i / 8
        box(cx - math.cos(a) * .29, cy - 1.19, .68 + math.sin(a) * .16, .1, .07, .09, stone(2), (0, a - math.pi / 2, 0))
    for i in range(3):
        box(cx, cy - 1.5 - i * .08 + .08, 0, .66, .09, .18 - i * .06, stone(2))
    red = cloth('orange', (196, 82, 34))
    for s in (-.34, .34):
        box(cx + s * 1.6, cy - 1.165, .36, .18, .015, .46, red, bevel=0)
    banner_pole(cx, cy, 2.42, .4)

# ---------------------------------------------------------------- natura
def m_pino(seed):
    random.seed(100 + seed)
    h = random.uniform(1.05, 1.4)
    rod((0, 0, 0), (0, 0, h * .55), .055, mat('bark', (84, 60, 42), noise=.5, scale=9, stretch=(5, 5, .5), bump=1), .03)
    greens = [mat(f'pine{i}', c, noise=.45, scale=25) for i, c in enumerate(((40, 72, 34), (52, 88, 40), (32, 60, 34)))]
    tiers = 11
    for t in range(tiers):
        f = t / tiers
        z = .24 + f * (h - .3)
        r = .36 * (1 - f) + .05
        n = int(13 * (1 - f)) + 6
        for i in range(n):
            a = i / n * math.tau + t * 1.3 + random.uniform(-.2, .2)
            tip = (math.cos(a) * r * random.uniform(.8, 1.1), math.sin(a) * r * random.uniform(.8, 1.1), z - r * .28)
            rod((0, 0, z + .1), tip, .065 * (1 - f) + .022, random.choice(greens), .002, 5)
    rod((0, 0, h - .1), (0, 0, h + .08), .04, greens[1], .001, 6)

def m_quercia(seed):
    random.seed(200 + seed)
    bark = mat('bark', (84, 60, 42), noise=.5, scale=9, stretch=(5, 5, .5), bump=1)
    rod((0, 0, 0), (0, 0, .5), .08, bark, .05)
    greens = [mat(f'oak{i}', c, noise=.3) for i, c in enumerate(((74, 104, 38), (96, 124, 42), (58, 88, 34)))]
    centres = [(0, 0, .78, .28)] + [(random.uniform(-.24, .24), random.uniform(-.24, .24), random.uniform(.55, .9), .18) for _ in range(5)]
    for x, y, z, r in centres:
        rod((0, 0, .35), (x, y, z), .03, bark, .01, 6)
        for _ in range(int(r * 900)):
            v = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized() * r * random.uniform(.7, 1.05)
            prim('ico_sphere', random.choice(greens), (x + v.x, y + v.y, z + v.z), (.045, .03, .014),
                 (random.random() * 3, random.random() * 3, random.random() * 6), smooth=False, subdivisions=1, radius=1)

def m_roccia(seed):
    random.seed(300 + seed)
    import mathutils.noise as N
    m = mat('rock', (128, 122, 110), noise=.4, scale=6, bump=1)
    for i in range(4):
        r = random.uniform(.18, .34) if i else .42
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
        o = bpy.context.object
        me = o.data
        bpy.data.objects.remove(o)
        off = Vector((seed * 7 + i * 3, i, seed))
        for v in me.vertices:
            v.co *= 1 + N.noise(v.co * 1.4 + off) * .55 + N.noise(v.co * 4 + off) * .18
        ox, oy = (0, 0) if i == 0 else (random.uniform(-.38, .38), random.uniform(-.38, .38))
        link(me, m, (ox, oy, r * .22), (0, 0, random.random() * 6), (r, r, r * random.uniform(.7, 1.15)))
    for _ in range(14):
        rubble(random.uniform(-.48, .48), random.uniform(-.48, .48), random.uniform(.02, .05))
    for _ in range(5):
        tuft(random.uniform(-.45, .45), random.uniform(-.45, .45))

# ---------------------------------------------------------------- persone
def capsule(a, b, r, m, r2=None, verts=14):
    """Arto rastremato e liscio, con le giunture arrotondate."""
    r2 = r if r2 is None else r2
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_euler()
    prim('cone', m, tuple((a + b) / 2), (r, r, d.length), tuple(q), smooth=True,
         vertices=verts, radius1=1, radius2=r2 / r, depth=1, end_fill_type='NOTHING')
    sphere(*a, r, m)
    sphere(*b, r2, m)

def cloak(x, z, m, sway):
    """Mantello che scende dalle spalle, a pieghe."""
    top = [(x - .085, y, z + .52) for y in (-.09, -.045, 0, .045, .09)]
    low = [(x - .15 - sway - (.022 if i % 2 else 0), y * 1.45, z + .17) for i, (_, y, _) in enumerate(top)]
    for i in range(4):
        poly3([top[i], top[i + 1], low[i + 1], low[i]], m)

def face(head, tone, beard=None, hair=None):
    x, y, z = head
    capsule((x - .004, y, z - .085), (x, y, z - .045), .026, skin(tone))          # collo
    sphere(x, y, z, .06, skin(tone), 1.12)
    sphere(x + .06, y, z - .006, .012, skin(tone), 1.3)                           # naso
    for s in (-.022, .022):
        sphere(x + .053, y + s, z + .011, .0075, dark())
        rod((x + .056, y + s - .014, z + .026), (x + .056, y + s + .014, z + .028), .0042, mat('brow', (70, 46, 30)))
        sphere(x - .004, y + s * 2.75, z, .013, skin(tone), 1.4)                  # orecchie
    rod((x + .055, y - .016, z - .032), (x + .055, y + .016, z - .032), .0035, mat('lips', (140, 80, 68)))
    if hair:
        sphere(x - .016, y, z + .014, .062, mat('hair' + hair[0], hair[1], noise=.6, scale=90, bump=1), 1.05)
    if beard:
        m = mat('beard' + beard[0], beard[1], noise=.6, scale=90, bump=1)
        sphere(x + .028, y, z - .047, .034, m, 1.15)
        rod((x + .058, y - .022, z - .022), (x + .058, y + .022, z - .022), .007, m)

def person(kind, pose, phase=0.0, mounted=False, carry=None):
    """Figura rivolta verso +x. pose: idle | walk | attack | work."""
    tunic = {'arciere': (58, 98, 60), 'lanciere': (52, 76, 132), 'predone': (142, 44, 32), 'operaio': (130, 100, 70),
             'balestriere': (104, 112, 54), 'picchiere': (40, 108, 124), 'spadaccino': (74, 78, 96), 'cavaliere': (44, 62, 150),
             'fromboliere': (150, 92, 44), 'incursore': (128, 36, 40), 'bruto': (92, 48, 36),
             'uomo': (142, 108, 66), 'donna': (132, 66, 58), 'geniere': (96, 88, 74), 'scalatore': (70, 104, 96)}[kind]
    civil = kind in ('uomo', 'donna', 'operaio')
    armoured = kind in ('spadaccino', 'cavaliere')
    t = cloth(kind, tunic)
    trim = cloth(kind + 'trim', tuple(min(255, int(c * 1.45)) for c in tunic))
    hose = cloth('hose', (74, 58, 44))
    leather = mat('leather', (86, 56, 34), rough=.6, noise=.4, scale=40, bump=.7)
    boot = mat('boot', (52, 36, 24), rough=.55, noise=.35, scale=30, bump=.6)
    mail = mat('mail', (126, 130, 136), rough=.42, metal=.75, noise=.7, scale=95, bump=1)
    tone = random.randrange(3) if civil else 0
    swing = math.sin(phase * math.tau) * .13 if pose == 'walk' else 0.0
    lift = abs(math.cos(phase * math.tau)) * .018 if pose == 'walk' else 0.0
    lean = (.06 if phase > 0 else -.02) if pose == 'attack' else .025 if carry in ('legno', 'pietra', 'sacco') else 0.0
    for side, s in () if mounted else ((.048, swing), (-.048, -swing)):
        hip, knee, foot = (0, side, .26 + lift), (s * .55 + .016, side, .145 + lift), (s, side, .035 + max(0, -s) * .2)
        capsule(hip, knee, .044, mail if armoured else hose, .031)
        capsule(knee, foot, .032, mail if armoured else hose, .021)
        capsule((foot[0] - .002, side, foot[2] + .045), foot, .029, boot, .027)    # stivale
        capsule(foot, (foot[0] + .06, side, foot[2] - .008), .024, boot, .019)
        if armoured:
            sphere(knee[0] + .012, side, knee[2], .03, steel())
    z = lift
    skirt = .16 if kind == 'donna' else .105
    capsule((0, 0, .325 + z), (lean * .2, 0, (.1 if kind == 'donna' else .225) + z), .07, t, skirt)
    for k in range(9):                                                            # pieghe e orlo
        a = k * math.tau / 9 + .3
        low = .1 if kind == 'donna' else .225
        rod((math.cos(a) * .072, math.sin(a) * .072, .32 + z),
            (lean * .2 + math.cos(a) * skirt, math.sin(a) * skirt, low + z), .006, t, .014)
        a2 = a + math.tau / 9
        rod((lean * .2 + math.cos(a) * skirt, math.sin(a) * skirt, low + z),
            (lean * .2 + math.cos(a2) * skirt, math.sin(a2) * skirt, low + z), .0065, trim)
    capsule((lean * .5, 0, .33 + z), (lean, 0, .45 + z), .068, t, .083)           # vita e torace
    capsule((lean, -.062, .485 + z), (lean, .062, .485 + z), .05, mail if armoured else t)
    rod((lean * .5, 0, .322 + z), (lean * .5, 0, .352 + z), .077, leather, .079, 18)
    box(lean * .5 + .076, 0, .324 + z, .012, .03, .028, mat('gold', (212, 170, 70), rough=.35, metal=.9))
    sphere(lean * .5 + .02, .085, .3 + z, .027, leather, 1.2)                     # scarsella
    if not civil and not armoured and kind not in ('bruto', 'predone'):
        box(lean * .7 + .082, 0, .27 + z, .008, .062, .215, trim, bevel=.004)     # tabarro
    if kind in ('arciere', 'cavaliere', 'incursore'):
        cloak(lean, z, cloth(kind + 'cloak', {'arciere': (46, 70, 42), 'cavaliere': (150, 36, 36), 'incursore': (50, 30, 34)}[kind]),
              .03 if pose == 'walk' else 0)
    head = (lean + .01, 0, .605 + z)
    hair = random.choice((('br', (92, 58, 30)), ('bk', (38, 28, 22)), ('bl', (172, 128, 66)), ('gr', (150, 144, 132))))
    face(head, tone,
         beard=hair if kind in ('predone', 'bruto', 'lanciere', 'fromboliere') or (kind in ('uomo', 'operaio') and random.random() < .5) else None,
         hair=None if armoured or kind == 'arciere' else hair)
    sh_r, sh_l = (lean, -.108, .488 + z), (lean, .108, .488 + z)

    def arm(sh, elbow, hand):
        capsule(sh, elbow, .038, mail if armoured else t, .027)
        capsule(elbow, hand, .027, steel() if armoured else (t if civil else leather), .018)
        sphere(*hand, .022, skin(tone) if not armoured else leather, 1.1)
        sphere(hand[0] + .016, hand[1], hand[2] + .006, .011, skin(tone))
        if armoured:
            sphere(sh[0], sh[1] * 1.08, sh[2] + .012, .05, steel(), .85)
            sphere(*elbow, .032, steel())

    if kind in ('uomo', 'donna'):
        if kind == 'donna':
            sphere(head[0] - .016, 0, head[2] + .016, .07, cloth('scarf', (214, 202, 176)), 1.05)
            capsule((head[0] - .05, 0, head[2] - .02), (head[0] - .07, 0, head[2] - .09), .04, cloth('scarf', (214, 202, 176)), .012)
            box(.085, 0, .14 + z, .01, .09, .18, cloth('apron', (206, 196, 172)))
        elif hair[0] != 'gr':
            sphere(head[0] - .008, 0, head[2] + .042, .056, cloth('cap', (96, 74, 52)), .65)
        if carry == 'legno':
            for dz, dx in ((0, 0), (.055, .015), (.02, -.06)):
                capsule((dx - .02, -.2, .53 + dz + z), (dx - .02, .17, .53 + dz + z), .031, wood(1))
                sphere(dx - .02, -.205, .53 + dz + z, .027, wood(2), .9)
            arm(sh_r, (.04, -.16, .43 + z), (.01, -.13, .52 + z))
            arm(sh_l, (.03, .16, .38 + z), (.07 - swing * .5, .13, .32 + z))
        elif carry == 'sacco':
            sphere(-.1, -.01, .52 + z, .1, cloth('sack', (196, 176, 130)), 1.25)
            capsule((-.07, -.01, .62 + z), (-.04, -.01, .66 + z), .025, cloth('sack', (196, 176, 130)), .012)
            arm(sh_r, (.05, -.15, .48 + z), (-.03, -.07, .61 + z))
            arm(sh_l, (.03, .16, .38 + z), (.07 - swing * .5, .13, .32 + z))
        elif carry in ('pietra', 'cesto', 'armi'):
            hy = .34
            arm(sh_r, (.05, -.16, .36 + z), (.17, -.08, hy + z))
            arm(sh_l, (.05, .16, .36 + z), (.17, .08, hy + z))
            if carry == 'pietra':
                box(.19, 0, hy - .01 + z, .11, .16, .09, stone(1), bevel=.025)
            elif carry == 'armi':
                for k in (-.05, 0, .05):
                    rod((.18, k - .2, hy + .02 + z + k * .2), (.18, k + .2, hy + .02 + z - k * .2), .009, wood(2))
                    rod((.18, k + .2, hy + .02 + z - k * .2), (.18, k + .28, hy + .02 + z - k * .24), .02, steel(), .001, 6)
            else:
                capsule((.19, 0, hy - .03 + z), (.19, 0, hy + .02 + z), .07, mat('wicker', (150, 108, 56), noise=.6, scale=70, bump=1), .095)
                for k in range(5):
                    sphere(.19 + random.uniform(-.04, .04), random.uniform(-.05, .05), hy + .06 + z, .032,
                           mat('bread', (196, 134, 66), noise=.3), .75)
        else:
            arm(sh_r, (-.02 - swing * .4, -.15, .38 + z), (.01 - swing * .7, -.14, .28 + z))
            arm(sh_l, (-.02 + swing * .4, .15, .38 + z), (.01 + swing * .7, .14, .28 + z))
        return

    strike = phase if pose == 'attack' else 0.0
    gold = mat('gold', (212, 170, 70), rough=.35, metal=.9)
    bright = mat('plate', (188, 194, 204), rough=.22, metal=.95, noise=.35, scale=55, bump=.45)
    if armoured:
        rod((lean + .098, 0, .4 + z), (lean + .083, 0, .5 + z), .006, gold)                  # costolatura
        for k in (-1, 1):
            for j in range(3):                                                             # spallacci a lame
                y = k * (.108 + j * .019)
                sphere(lean, y, .522 + z - j * .024, .052 - j * .007, bright, .55)
                sphere(lean + .044 - j * .006, y, .522 + z - j * .024, .0075, gold)
            for j in range(3):                                                             # scarselle d'arme
                box(lean * .3 + .082 + j * .004, k * .04, .29 + z - j * .034, .012, .062, .036, bright, (0, -.2, k * .2), .005)
        rod((lean, 0, .53 + z), (lean, 0, .555 + z), .058, bright, .048, 16)                 # gorgiera
        for a in range(10):
            ang = a * math.tau / 10
            sphere(lean * .5 + math.cos(ang) * .079, math.sin(ang) * .079, .337 + z, .007, gold)
    else:
        rod((lean * .5 + .07, -.075, .34 + z), (lean + .06, .07, .52 + z), .011, leather)    # bandoliera
        sphere(lean * .7 + .085, 0, .43 + z, .013, gold)
        for k in (-1, 1):
            sphere(lean, k * .112, .505 + z, .046, leather, .62)                             # spalline di cuoio
            sphere(lean + .03, k * .12, .515 + z, .007, iron())
        rod((lean, 0, .53 + z), (lean, 0, .552 + z), .045, leather, .038, 16)                # colletto
    if kind == 'bruto':
        for k in (-1, 1):
            for j in range(3):
                rod((lean + .03 - j * .035, k * .13, .53 + z), (lean + .03 - j * .05, k * .185, .6 + z), .016, iron(), .001, 6)
    if kind == 'predone':
        for a in range(14):
            ang = a * math.tau / 14
            sphere(lean + math.cos(ang) * .06, math.sin(ang) * .085, .525 + z, .024,
                   mat('fur', (104, 82, 58), noise=.6, scale=55, bump=1), .8)
    if kind == 'arciere':
        sphere(head[0] - .012, 0, head[2] + .022, .075, cloth('hood', (48, 74, 46)), .85)
        hand = (.21, .03, .48 + z) if pose == 'attack' else (.1 - swing * .4, .15, .33 + z)
        arm(sh_l, (hand[0] * .5, .14, hand[2] - .01), hand)
        draw = (.02, -.05, .5 + z) if pose == 'attack' and strike < .5 else (.11 + swing * .5, -.13, .32 + z)
        arm(sh_r, (draw[0] - .07, -.17, draw[2] + .03), draw)
        pts = []
        for i in range(9):
            a = -1.25 + i * 2.5 / 8
            pts.append((hand[0] + math.cos(a) * .09 - .06, hand[1], hand[2] + math.sin(a) * .24))
        for a, b in zip(pts, pts[1:]):
            rod(a, b, .011, wood(2))
        mid = draw if pose == 'attack' and strike < .5 else (pts[0][0], hand[1], hand[2])
        for end in (pts[0], pts[-1]):
            rod(end, mid, .0025, mat('string', (220, 215, 200)))
        rod((-.1, -.04, .33 + z), (-.12, .05, .55 + z), .035, leather)
        for k in range(3):
            rod((-.115, .02 + k * .018, .5 + z), (-.14, .05 + k * .02, .66 + z), .005, wood(0))
    elif kind == 'geniere':
        sphere(head[0] - .006, 0, head[2] + .026, .072, leather, .82)
        rod((head[0], 0, head[2] + .014), (head[0], 0, head[2] + .028), .086, iron(), .082, 16)
        sphere(head[0] + .07, 0, head[2] + .035, .014, mat('lit', (240, 190, 100), emit=(255, 190, 90)))
        down = pose == 'attack' and strike >= .5
        hand = (.2, -.1, .3 + z) if down else (-.03, -.15, .64 + z) if pose == 'attack' else (.08 + swing * .5, -.16, .34 + z)
        tipv = Vector((.2, 0, -.16)) if down else Vector((-.2, 0, .14)) if pose == 'attack' else Vector((.1, 0, .24))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.17, (hand[2] + sh_r[2]) / 2 - .03), hand)
        h = Vector(hand)
        tip = h + tipv
        rod(h - tipv * .3, tip, .012, wood(1))                                   # piccone
        side = Vector((tipv.z, 0, -tipv.x)).normalized() * .11
        rod(tip, tip + side, .02, iron(), .003, 8)
        rod(tip, tip - side, .02, iron(), .006, 8)
        arm(sh_l, (.02, .17, .38 + z), (.08, .13, .32 + z))
        box(lean - .09, 0, .36 + z, .07, .14, .15, leather, bevel=.02)            # zaino
    elif kind == 'scalatore':
        sphere(head[0] - .006, 0, head[2] + .024, .07, leather, .8)
        up = strike >= .5
        foot_, top = (Vector((.3, 0, .02)), Vector((.12, 0, 1.0))) if up else (Vector((-.38, 0, .5 + z)), Vector((.42, 0, .74 + z)))
        side = Vector((0, .085, 0))
        for k in (-1, 1):
            rod(foot_ + side * k, top + side * k, .016, wood(1))
        for j in range(1, 8):
            c = foot_.lerp(top, j / 8)
            rod(c - side, c + side, .01, wood(2))
        mid = foot_.lerp(top, .55)
        arm(sh_r, (mid.x * .4, -.18, (mid.z + sh_r[2]) / 2), (mid.x, -.09, mid.z))
        arm(sh_l, (mid.x * .4, .18, (mid.z + sh_l[2]) / 2), (mid.x, .09, mid.z))
    elif kind == 'lanciere':
        sphere(head[0] - .004, 0, head[2] + .024, .073, steel(), .85)
        rod((head[0], 0, head[2] + .018), (head[0], 0, head[2] + .03), .095, steel(), .09, 16)
        sphere(lean + .02, 0, .45 + z, .082, mail, 1.1)
        thrust = strike * .22
        hand = (.06 + thrust, -.14, .38 + z)
        arm(sh_r, (-.02 + thrust * .5, -.17, .37 + z), hand)
        tilt = .9 * strike
        a = Vector((hand[0] - .12 * tilt, hand[1], hand[2] - .34 + .28 * tilt))
        b = Vector((hand[0] + .08 + .4 * tilt, hand[1], hand[2] + .55 - .42 * tilt))
        rod(a, b, .013, wood(0))
        rod(b, b + (b - a).normalized() * .11, .03, steel(), .001, 6)
        arm(sh_l, (.04, .17, .39 + z), (.12, .13, .37 + z))
        rod((.14, .14, .37 + z), (.165, .15, .37 + z), .14, mat('shieldb', (60, 82, 140), noise=.2), .14, 20)
        sphere(.17, .153, .37 + z, .035, steel())
    elif kind == 'predone':
        sphere(head[0] - .006, 0, head[2] + .028, .07, leather, .8)
        for s in (-1, 1):
            rod((head[0], s * .06, head[2] + .04), (head[0], s * .12, head[2] + .1), .018, mat('horn', (206, 196, 170)), .001)
        if pose == 'attack':
            hand = (-.04, -.15, .68 + z) if strike < .5 else (.22, -.11, .4 + z)
            tipv = Vector((-.2, 0, .1)) if strike < .5 else Vector((.18, 0, -.14))
        else:
            hand = (.06 + swing * .5, -.16, .33 + z)
            tipv = Vector((.14, 0, .2))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .05, -.17, (hand[2] + sh_r[2]) / 2 - .03), hand)
        h, tip = Vector(hand), Vector(hand) + tipv
        rod(h, tip, .012, wood(1))
        box(tip.x, tip.y, tip.z - .05, .075, .018, .1, iron(), (0, math.atan2(tipv.x, tipv.z), 0))
        arm(sh_l, (.03, .17, .39 + z), (.1, .14, .36 + z))
        rod((.12, .15, .36 + z), (.145, .16, .36 + z), .12, wood(0), .12, 18)
        sphere(.15, .163, .36 + z, .03, iron())
    elif kind == 'balestriere':
        sphere(head[0] - .004, 0, head[2] + .03, .07, steel(), .8)
        rod((head[0], 0, head[2] + .022), (head[0], 0, head[2] + .034), .11, steel(), .1, 16)
        up = pose == 'attack'
        hand = (.17, -.02, .47 + z) if up else (.1, -.05, .34 + z)
        arm(sh_r, (.04, -.17, hand[2] - .03), (hand[0] - .08, hand[1], hand[2]))
        arm(sh_l, (.1, .12, hand[2] - .03), hand)
        h = Vector(hand)
        rod(h + Vector((-.14, 0, 0)), h + Vector((.14, 0, 0)), .02, wood(1))
        for s in (-1, 1):
            rod(h + Vector((.13, 0, .01)), h + Vector((.07, s * .15, .01)), .012, iron(), .006)
            rod(h + Vector((.07, s * .15, .01)), h + Vector((.02 if up and phase == 0 else .12, 0, .01)), .0025, mat('string', (220, 215, 200)))
    elif kind == 'picchiere':
        sphere(head[0] - .004, 0, head[2] + .028, .072, steel(), .8)
        rod((head[0], 0, head[2] + .05), (head[0], 0, head[2] + .11), .014, steel(), .002)
        sphere(lean + .025, 0, .46 + z, .08, leather, 1.15)
        thrust = strike * .18
        lower = 1.0 if pose == 'attack' else 0.0
        hand = (.06 + thrust, -.13, .4 + z)
        direction = Vector((.25 + .75 * lower, 0, 1 - .85 * lower)).normalized()
        a = Vector(hand) - direction * .35
        b = Vector(hand) + direction * .85
        rod(a, b, .012, wood(2))
        rod(b, b + direction * .12, .028, steel(), .001, 6)
        arm(sh_r, (-.02, -.17, .36 + z), hand)
        arm(sh_l, (.1, .08, .36 + z), tuple(Vector(hand) + direction * .16))
    elif kind in ('spadaccino', 'cavaliere'):
        sphere(head[0], 0, head[2] + .008, .078, steel(), 1.05)
        box(head[0] + .072, 0, head[2] + .004, .012, .09, .014, dark())
        box(head[0] + .077, 0, head[2] - .035, .012, .016, .07, steel())
        sphere(lean + .012, 0, .455 + z, .098, steel(), 1.05)
        for s in (-.11, .11):
            sphere(lean, s, .5 + z, .045, steel())
        if pose == 'attack':
            hand = (-.03, -.16, .67 + z) if strike < .5 else (.23, -.12, .4 + z)
            blade = Vector((-.22, 0, .16)) if strike < .5 else Vector((.24, 0, -.1))
        else:
            hand = (.09 + swing * .4, -.16, .34 + z)
            blade = Vector((.13, 0, .24))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.18, (hand[2] + sh_r[2]) / 2 - .03), hand)
        h = Vector(hand)
        rod(h, h + blade, .017, steel(), .003, 6)
        rod(h + Vector((0, -.045, .005)), h + Vector((0, .045, .005)), .012, mat('gold', (212, 170, 70), rough=.35, metal=.9))
        arm(sh_l, (.03, .17, .39 + z), (.11, .14, .38 + z))
        shield = mat('shieldk', (52, 70, 150) if kind == 'cavaliere' else (168, 164, 150), noise=.15)
        box(.14, .165, .26 + z, .03, .17, .22, shield, (0, 0, .15), .012)
        prim('cone', shield, (.14, .165, .215 + z), (.085, .016, .09), (math.pi, 0, math.pi / 2), smooth=False, vertices=3, radius1=1, depth=1)
        emblem = cloth('emblem' + kind, (214, 176, 72) if kind == 'cavaliere' else (150, 38, 34))
        box(.158, .1655, .28 + z, .008, .03, .18, emblem, (0, 0, .15), .003)
        box(.158, .1655, .385 + z, .008, .14, .03, emblem, (0, 0, .15), .003)
        sphere(.162, .168, .37 + z, .028, steel())
        if kind == 'cavaliere':
            rod((head[0] - .02, 0, head[2] + .08), (head[0] - .09, 0, head[2] + .15), .03, cloth('plume', (200, 60, 50)), .004)
    elif kind == 'fromboliere':
        sphere(head[0] - .012, 0, head[2] + .022, .068, mat('hair', (92, 58, 30), noise=.5, scale=60), .85)
        if pose == 'attack' and strike < .5:
            hand = (-.06, -.14, .72 + z)
            pouch = Vector((-.24, -.06, .72 + z))
        elif pose == 'attack':
            hand = (.2, -.1, .55 + z)
            pouch = Vector((.34, -.08, .66 + z))
        else:
            hand = (.05 + swing * .5, -.16, .33 + z)
            pouch = Vector((.07 + swing * .5, -.17, .14 + z))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.18, (hand[2] + sh_r[2]) / 2), hand)
        arm(sh_l, (.02, .17, .38 + z), (.08 - swing * .4, .15, .33 + z))
        rod(hand, pouch, .004, leather)
        sphere(*pouch, .026, stone(1))
        sphere(-.04, .11, .33 + z, .055, leather)
    elif kind == 'incursore':
        sphere(head[0] - .01, 0, head[2] + .022, .074, cloth('turban', (60, 40, 40)), .9)
        hand = ((-.04, -.16, .68 + z) if strike < .5 else (.22, -.13, .38 + z)) if pose == 'attack' else (.08, -.16, .36 + z)
        blade = (Vector((-.2, 0, .12)) if strike < .5 else Vector((.2, 0, -.12))) if pose == 'attack' else Vector((.16, 0, .18))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.18, (hand[2] + sh_r[2]) / 2 - .02), hand)
        h = Vector(hand)
        rod(h, h + blade * .6, .013, steel(), .02, 6)
        rod(h + blade * .6, h + blade + Vector((.02, 0, .03)), .02, steel(), .002, 6)
        arm(sh_l, (.04, .17, .39 + z), (.12, .1, .36 + z))
    elif kind == 'bruto':
        sphere(lean - .01, 0, .48 + z, .125, mat('fur', (104, 82, 58), noise=.6, scale=55, bump=1), .9)
        if pose == 'attack' and strike >= .5:
            a, b = Vector((.06, 0, .42 + z)), Vector((.36, 0, .2 + z))
        elif pose == 'attack':
            a, b = Vector((.04, -.04, .55 + z)), Vector((-.2, -.04, .86 + z))
        else:
            a, b = Vector((.11 + swing * .4, -.08, .3 + z)), Vector((-.06, -.16, .7 + z))
        rod(a + (a - b) * .1, b, .018, wood(1))
        box(b.x, b.y, b.z - .06, .11, .16, .11, iron(), bevel=.02)
        arm(sh_r, (a.x * .4, -.19, (a.z + sh_r[2]) / 2 - .03), tuple(a))
        arm(sh_l, (a.x * .5 + .04, .16, (a.z + sh_l[2]) / 2 - .05), tuple(a.lerp(b, .25)))
    else:   # operaio
        sphere(head[0] - .008, 0, head[2] + .025, .068, mat('straw', (180, 146, 80), noise=.4, scale=50), .7)
        rod((head[0], 0, head[2] + .025), (head[0], 0, head[2] + .037), .1, mat('straw', (180, 146, 80)), .095, 16)
        hand = [(-.03, -.1, .72), (.16, -.08, .56), (.23, -.06, .25)][int(phase)]
        arm(sh_r, ((hand[0]) * .4, -.16, hand[2] - .08), hand)
        arm(sh_l, (hand[0] * .4, .14, hand[2] - .08), (hand[0], -.02, hand[2]))
        d = [Vector((-.14, 0, .12)), Vector((.12, 0, .14)), Vector((.16, 0, -.08))][int(phase)]
        h = Vector(hand)
        rod(h, h + d, .012, wood(2))
        box((h + d).x, (h + d).y, (h + d).z - .035, .09, .025, .07, iron(), (0, math.atan2(d.x, d.z), 0))

def m_ariete(phase, attack):
    for x in (-.3, .3):
        for y in (-.24, .24):
            rod((x, y - .035, .13), (x, y + .035, .13), .13, wood(1), verts=16)
            rod((x, y - .045, .13), (x, y + .045, .13), .04, iron())
            for k in range(3):
                a = phase * math.tau / 3 + k * math.tau / 6
                d = Vector((math.cos(a), 0, math.sin(a))) * .115
                c = Vector((x, y + (.04 if y > 0 else -.04), .13))
                rod(c - d, c + d, .012, wood(2))
    for y in (-.17, .17):
        box(0, y, .13, .85, .07, .08, wood(0))
        for x in (-.34, .34):
            rod((x, y * 1.15, .18), (x * .7, y, .62), .032, wood(1))
    sw = attack * .2
    rod((-.42 + sw, 0, .34), (.45 + sw, 0, .34), .085, wood(2), verts=14)
    rod((.45 + sw, 0, .34), (.58 + sw, 0, .34), .105, iron(), .06, 14)
    for x in (-.2, .2):
        rod((x, 0, .66), (x + sw, 0, .36), .008, dark())
    for side in (-1, 1):
        for i in range(12):
            x = -.42 + i * .076
            rod((x, 0, .76), (x, side * .3, .54), .04, wood(i % 3), verts=7)
    rod((-.46, 0, .77), (.46, 0, .77), .035, wood(1))

# ---------------------------------------------------------------- cavalleria e macchine
def scaled(f, k, offset=(0, 0, 0)):
    """Applica scala e traslazione a ciò che f crea."""
    start = len(OBJS)
    f()
    bpy.context.view_layer.update()
    t = Matrix.Translation(offset) @ Matrix.Scale(k, 4)
    for o in OBJS[start:]:
        o.matrix_world = t @ o.matrix_world

def horse(coat, barding, pose, phase):
    hide = mat('hide' + coat[0], coat[1], rough=.6, noise=.2, scale=20)
    mane = mat('mane', (40, 28, 20), noise=.3, scale=50)
    prim('uv_sphere', hide, (0, 0, .42), (.27, .12, .14), segments=20, ring_count=12, radius=1)
    sphere(.17, 0, .43, .12, hide)
    sphere(-.18, 0, .43, .125, hide)
    for i, (x, y) in enumerate(((.18, .075), (.18, -.075), (-.18, .075), (-.18, -.075))):
        off = (0, .5, .5, 0)[i]
        a = math.sin((phase + off) * math.tau) * .11 if pose == 'walk' else 0
        up = max(0, math.cos((phase + off) * math.tau)) * .07 if pose == 'walk' else 0
        knee, foot = (x + a * .5, y, .22 + up * .5), (x + a, y, .02 + up)
        rod((x, y, .38), knee, .045, hide, .027)
        rod(knee, foot, .027, hide, .02)
        box(foot[0] + .008, y, foot[2] - .02, .055, .045, .04, dark())
    rod((.23, 0, .46), (.38, 0, .66), .085, hide, .05)
    rod((.36, 0, .68), (.5, 0, .57), .058, hide, .03)
    for s in (-.028, .028):
        rod((.37, s, .7), (.36, s, .77), .018, hide, .001, 5)
        sphere(.42, s * 1.7, .66, .009, dark())
    rod((.21, 0, .53), (.35, 0, .72), .028, mane, .016)
    rod((-.28, 0, .47), (-.4, 0, .2), .045, mane, .008)
    if barding:
        box(-.01, 0, .34, .34, .26, .19, cloth('barding', barding), bevel=.05)
    box(-.02, 0, .535, .17, .17, .045, mat('leather', (86, 56, 34)), bevel=.015)
    for s in (-.14, .14):
        rod((0, s * .7, .54), (.06, s, .33), .035, cloth('hose', (74, 58, 44)), .028)

def mounted(kind, pose, phase):
    k = .92
    if kind == 'cavaliere':
        horse(('w', (170, 162, 150)), (44, 62, 150), pose, phase)
    else:
        horse(('b', (104, 68, 42)), None, pose, phase)
    bob = abs(math.cos(phase * math.tau)) * .025 if pose == 'walk' else 0
    scaled(lambda: person(kind, 'attack' if pose == 'attack' else 'idle', phase if pose == 'attack' else 0, mounted=True),
           k, (-.02, 0, .3 + bob))

def wheels(phase, xs, y, r):
    for x in xs:
        for s in (-y, y):
            rod((x, s - .035, r), (x, s + .035, r), r, wood(1), verts=16)
            rod((x, s - .048, r), (x, s + .048, r), r * .3, iron())
            for k in range(3):
                a = phase * math.tau / 3 + k * math.tau / 6
                d = Vector((math.cos(a), 0, math.sin(a))) * r * .85
                c = Vector((x, s + (.04 if s > 0 else -.04), r))
                rod(c - d, c + d, .012, wood(2))

def crewman(x, y, kind='operaio'):
    scaled(lambda: person(kind, 'idle'), .85, (x, y, 0))

def m_balista(phase, attack):
    wheels(phase, (-.18,), .2, .12)
    rod((.2, 0, 0), (.12, 0, .2), .03, wood(0))
    box(-.04, 0, .2, .56, .09, .06, wood(1))
    box(.2, 0, .2, .07, .42, .12, wood(0))
    for s in (-.18, .18):
        rod((.2, s, .14), (.2, s, .38), .035, iron())
        tip = (.1 + attack * .16, s * 1.9, .27)
        rod((.2, s, .28), tip, .022, wood(2), .012)
        rod(tip, (.18 if attack else -.2, 0, .28), .004, mat('string', (220, 215, 200)))
    if not attack:
        rod((-.2, 0, .285), (.34, 0, .285), .012, wood(2))
        rod((.34, 0, .285), (.44, 0, .285), .03, steel(), .001, 6)
    crewman(-.4, .1)

def m_carovana(phase, attack):
    wheels(phase, (-.3,), .22, .15)
    box(-.3, 0, .2, .56, .34, .06, wood(1))
    for s in (-.16, .16):
        box(-.3, s, .25, .58, .035, .13, wood(0))
        rod((-.05, s * .7, .2), (.36, s * .55, .3), .016, wood(2))                # stanghe
    canvas = cloth('telone', (196, 180, 142))
    for x, y, r in ((-.43, .06, .11), (-.3, -.07, .12), (-.17, .05, .1)):
        sphere(x, y, .36, r, canvas, .85)
    barrel(-.47, -.08)
    scaled(lambda: horse(('b', (104, 68, 42)), None, 'walk' if phase else 'idle', phase), .78, (.34, 0, 0))
    crewman(-.05, .36, 'uomo')

def m_catapulta(phase, attack, colour=(196, 82, 34)):
    wheels(phase, (-.27, .27), .23, .11)
    for s in (-.17, .17):
        box(0, s, .11, .78, .07, .08, wood(0))
        rod((.1, s, .18), (.02, s, .52), .035, wood(1))
        rod((.3, s, .18), (.02, s, .5), .028, wood(1))
    rod((.02, -.2, .46), (.02, .2, .46), .035, wood(2))
    rod((0, -.16, .2), (0, .16, .2), .055, mat('rope', (168, 140, 90), scale=60, noise=.4))
    end = Vector((.3, 0, .8)) if attack else Vector((-.46, 0, .24))
    rod((0, 0, .2), end, .035, wood(2), .028)
    sphere(end.x, end.y, end.z, .075, wood(0), .6)
    if not attack:
        sphere(end.x, end.y, end.z + .06, .065, stone(0))
    box(-.36, .0, .11, .07, .36, .07, wood(1))
    rod((.36, .17, .19), (.36, .17, .55), .01, wood(1))
    box(.42, .17, .44, .13, .012, .09, cloth('flag' + str(colour[0]), colour), bevel=0)
    crewman(-.5, -.2)

def m_trabucco(phase, attack):
    wheels(phase, (-.3, .3), .28, .09)
    for s in (-.22, .22):
        box(0, s, .09, .95, .08, .09, wood(0))
        rod((-.3, s, .17), (0, s * .6, 1.05), .04, wood(1))
        rod((.3, s, .17), (0, s * .6, 1.05), .04, wood(1))
    rod((0, -.18, 1.0), (0, .18, 1.0), .04, iron())
    pivot = Vector((0, 0, 1.0))
    arm = Vector((.75, 0, .6)) if attack else Vector((-.78, 0, -.62))
    tip = pivot + arm
    short = pivot - arm * .32
    rod(short, tip, .045, wood(2), .025)
    box(short.x, 0, short.z - .26, .24, .26, .22, wood(0), bevel=.02)
    for z in (.21, .05):
        box(short.x, 0, short.z - z, .26, .28, .025, iron())
    rod(short, (short.x, 0, short.z - .08), .012, iron())
    pouch = tip + (Vector((.1, 0, .16)) if attack else Vector((.3, 0, -.06)))
    rod(tip, pouch, .006, mat('rope', (168, 140, 90)))
    if not attack:
        sphere(pouch.x, pouch.y, pouch.z, .075, stone(1))
    crewman(-.45, .38)
    crewman(.45, -.38)

def m_torreassedio(phase):
    wheels(phase, (-.25, .25), .33, .13)
    for x in (-.28, .28):
        for y in (-.26, .26):
            rod((x, y, .13), (x * .72, y * .72, 1.55), .04, wood(1))
    hide = mat('hides', (128, 96, 66), noise=.5, scale=18, bump=.8)
    for k, z in enumerate((.16, .62, 1.08)):
        w = .58 - k * .06
        box(0, 0, z, w, w - .03, .05, wood(0))
        for i in range(6):
            y = -w / 2 + .06 + i * (w - .12) / 5
            box(w / 2 - .02, y, z + .05, .035, (w - .08) / 6, .4, wood(i % 3))
            box(y, -w / 2 + .03, z + .05, (w - .08) / 6, .035, .4, wood((i + 1) % 3) if k != 1 else hide)
    box(0, 0, 1.52, .5, .48, .05, wood(2))
    for x in (-.21, -.07, .07, .21):
        for y in (-.21, .21):
            box(x, y, 1.57, .09, .05, .12, wood(1))
    box(.3, 0, 1.57, .04, .34, .2, wood(2), (0, .5, 0))
    rod((-.18, 0, 1.55), (-.18, 0, 2.0), .012, wood(1))
    box(-.09, 0, 1.86, .17, .012, .11, cloth('flag150', (150, 40, 34)), bevel=0)

def m_rampa():
    for side in (0, 1, 2, 3):
        a = side * math.pi / 2
        r = Matrix.Rotation(a, 3, 'Z')
        for s in (-.13, .13):
            rod(r @ Vector((.6, s, 0)), r @ Vector((.22, s, .68)), .022, wood(0))
        for i in range(1, 7):
            f = i / 7
            rod(r @ Vector((.6 - .38 * f, -.13, .68 * f)), r @ Vector((.6 - .38 * f, .13, .68 * f)), .015, wood(2))

def m_officina():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.82, 1.82, .012, dirt(), bevel=0)
    for x in (-.75, .15):
        for y in (-.2, .72):
            rod((cx + x, cy + y, 0), (cx + x, cy + y, .72), .05, wood(1))
    shell(cx - .8, cy + .66, cx + .2, cy + .8, 0, .66, t=.09)
    hiproof(cx - .9, cy - .34, cx + .3, cy + .88, .72, .42, THATCH, rows=10)
    box(cx - .3, cy + .2, 0, .55, .28, .26, wood(0))
    for k in range(3):                       # travi
        rod((cx - .55, cy - .55 - k * .12, .05), (cx + .5, cy - .5 - k * .12, .05), .045, wood(k))
    wx = cx + .55
    rod((wx, cy + .25, .26), (wx + .07, cy + .25, .26), .26, wood(1), verts=20)
    rod((wx - .01, cy + .25, .26), (wx + .08, cy + .25, .26), .06, iron())
    for k in range(4):
        d = Vector((0, math.cos(k * math.pi / 4), math.sin(k * math.pi / 4))) * .23
        rod(Vector((wx + .08, cy + .25, .26)) - d, Vector((wx + .08, cy + .25, .26)) + d, .016, wood(2))
    box(cx + .55, cy - .25, 0, .16, .1, .14, iron(), bevel=.02)
    box(cx + .55, cy - .25, .14, .26, .12, .06, iron(), bevel=.02)
    barrel(cx - .72, cy - .66)
    barrel(cx - .52, cy - .72)
    banner_pole(cx + .66, cy + .7, 0, .9)
    box(cx + .76, cy + .7, .68, .18, .012, .14, cloth('flag196', (196, 82, 34)), bevel=0)

# ---------------------------------------------------------------- scena e render
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.gamma = 0.96
    sc.render.use_persistent_data = True
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.42, 0.55, 0.78, 1)
    bg.inputs['Strength'].default_value = 0.62
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 4.5
    sun.color = (1.0, 0.9, 0.74)
    sun.angle = math.radians(2)
    o = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(o)
    # luce da sinistra in alto: ombre verso destra
    o.rotation_euler = Vector((-.45, -.62, 1.0)).to_track_quat('Z', 'Y').to_euler()
    back = bpy.data.lights.new('rim', 'SUN')
    back.energy = 0
    back.color = (.72, .84, 1.0)
    back.use_shadow = False
    r = bpy.data.objects.new('rim', back)
    sc.collection.objects.link(r)
    r.rotation_euler = Vector((-.55, .75, .5)).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    plane = mesh_from('ground', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', plane)
    sc.collection.objects.link(g)
    g.is_shadow_catcher = True

def clear():
    for o in OBJS:
        bpy.data.objects.remove(o)
    OBJS.clear()

def render(path, w, h, ox, oy, res=1.0):
    """Immagine w×h in cui l'origine del mondo cade nel pixel (ox, oy)."""
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam = sc.camera
    cam.data.ortho_scale = max(w, h) / (PPU * res)
    centre = RIGHT * ((w / 2 - ox) / (PPU * res)) + UP * ((oy - h / 2) / (PPU * res))
    # i soldati hanno un controluce che ne stacca il profilo dal terreno
    bpy.data.objects['rim'].data.energy = 3.2 if res > 1 else 0.0
    cam.location = centre + VIEW * 12
    cam.rotation_euler = VIEW.to_track_quat('Z', 'Y').to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def jobs():
    """(nome, larghezza, altezza, ox, oy, funzione)"""
    out = []
    def add(n, w, h, ox, oy, f, margin=90, res=1.0):      # margine per le ombre
        k = K * res
        out.append((n, round((w + 2 * margin) * k), round((h + 2 * margin) * k),
                    round((ox + margin) * k), round((oy + margin) * k), f, res))
    add('rocca', 700, 500, 220, 260, m_rocca, margin=140)
    add('casa', 480, 320, 116, 180, m_casa)
    add('boscaiolo', 480, 300, 116, 160, m_boscaiolo)
    add('cava', 480, 300, 116, 160, m_cava)
    add('orto', 440, 240, 116, 100, m_orto)
    add('caserma', 480, 340, 116, 200, m_caserma)
    add('torre', 480, 420, 116, 290, m_torre)
    add('officina', 480, 320, 116, 180, m_officina)
    add('rampa', 290, 176, 90, 112, m_rampa)
    add('taverna', 480, 320, 116, 180, m_taverna)
    add('cappella', 480, 380, 116, 260, m_cappella)
    for n, f in (('arcaio', m_arcaio), ('lanciaio', m_lanciaio), ('fabbro', m_fabbro), ('miniera', m_miniera),
                 ('fattoria', m_fattoria), ('forno', m_forno), ('mercato', m_mercato)):
        add(n, 480, 340, 116, 200, f)
    add('mulino', 480, 430, 116, 290, m_mulino)
    add('giardino', 290, 176, 90, 100, m_giardino)
    add('gogna', 290, 190, 90, 130, m_gogna)
    for i in range(3):
        add(f'palma{i}', 320, 340, 130, 295, lambda i=i: m_palma(i))
    for k in range(16):
        add(f'muro{k}', 290, 176, 90, 112, lambda k=k: m_muro(k))
    for a in (0, 1):
        add(f'porta{a}', 330, 200, 100, 130, lambda a=a: m_porta(a))
    for i in range(4):
        add(f'pino{i}', 260, 200, 66, 160, lambda i=i: m_pino(i))
    for i in range(2):
        add(f'quercia{i}', 280, 180, 76, 130, lambda i=i: m_quercia(i))
    for i in range(3):
        add(f'roccia{i}', 240, 150, 82, 88, lambda i=i: m_roccia(i))
    # unità: 8 direzioni. d = angolo nel piano di gioco, 0 = +gx, 2 = +gy
    frames = [('i', 'idle', 0)] + [(f'w{i}', 'walk', i / 4) for i in range(4)] + [('a0', 'attack', 0), ('a1', 'attack', 1)]
    for kind in ('arciere', 'balestriere', 'lanciere', 'picchiere', 'spadaccino', 'predone', 'fromboliere', 'bruto', 'geniere', 'scalatore'):
        k = 1.18 if kind == 'bruto' else 1.0
        for d in range(8):
            for code, pose, ph in frames:
                add(f'{kind}_{d}_{code}', 230, 190, 100, 140,
                    lambda kind=kind, pose=pose, ph=ph, d=d, k=k: turned(d, lambda: scaled(lambda: person(kind, pose, ph), k)), margin=25, res=HERO)
        add(f'{kind}_dead', 200, 140, 100, 80, lambda kind=kind: lying(kind), margin=25, res=HERO)
    for kind in ('cavaliere', 'incursore'):
        for d in range(8):
            for code, pose, ph in frames:
                add(f'{kind}_{d}_{code}', 280, 260, 130, 170,
                    lambda kind=kind, pose=pose, ph=ph, d=d: turned(d, lambda: mounted(kind, pose, ph)), margin=25, res=HERO)
        add(f'{kind}_dead', 200, 140, 100, 80, lambda kind=kind: lying(kind), margin=25, res=HERO)
    engines = {
        'ariete': (m_ariete, 300, 220, 130, 150),
        'balista': (m_balista, 300, 220, 130, 150),
        'catapulta': (m_catapulta, 340, 500, 150, 420),
        'mangano': (lambda p, a: m_catapulta(p, a, (150, 40, 34)), 340, 500, 150, 420),
        'trabucco': (m_trabucco, 440, 400, 200, 290),
        'torreassedio': (lambda p, a: m_torreassedio(p), 380, 390, 160, 300),
        'carovana': (m_carovana, 380, 300, 170, 200),
    }
    for kind, (model, w, h, ox, oy) in engines.items():
        for d in range(8):
            for i in range(3):
                add(f'{kind}_{d}_w{i}', w, h, ox, oy, lambda model=model, d=d, i=i: turned(d, lambda: model(i / 3, 0)), margin=30)
            if kind not in ('torreassedio', 'carovana'):
                add(f'{kind}_{d}_a1', w, h, ox, oy, lambda model=model, d=d: turned(d, lambda: model(0, 1)), margin=30)
    for carry in ('uomo', 'donna', 'legno', 'pietra', 'sacco', 'cesto', 'armi'):
        who = 'donna' if carry == 'donna' else 'uomo'
        for d in range(8):
            for code, pose, ph in frames[:5]:
                add(f'popolo_{carry}_{d}_{code}', 180, 160, 90, 118,
                    lambda who=who, pose=pose, ph=ph, d=d, carry=carry: turned(d, lambda: person(who, pose, ph, carry=carry)), margin=25)
    for who in ('uomo', 'donna'):
        add(f'popolo_{who}_dead', 200, 140, 100, 80, lambda who=who: lying(who), margin=25)
    for i in range(3):
        add(f'operaio_{i}', 200, 140, 70, 104, lambda i=i: turned(1, lambda: person('operaio', 'work', i)))
    return out

def turned(d, f):
    f()
    r = Matrix.Rotation(-d * math.pi / 4, 4, 'Z')
    bpy.context.view_layer.update()
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world

def raise_walls():
    """Mura e porte in proporzione con soldati, case e torri."""
    bpy.context.view_layer.update()
    tall = Matrix.Scale(1.35, 4, (0, 0, 1))
    for o in OBJS:
        o.matrix_world = tall @ o.matrix_world

def lying(kind):
    person(kind, 'idle')
    bpy.context.view_layer.update()
    r = Matrix.Translation((-.25, 0, .09)) @ Matrix.Rotation(math.radians(88), 4, 'Y')
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world

# edificio -> caselle per lato
GROUNDED = {n: 2 for n in ('torre', 'casa', 'boscaiolo', 'cava', 'caserma', 'officina', 'taverna', 'arcaio', 'lanciaio',
                           'fabbro', 'miniera', 'fattoria', 'forno', 'mercato', 'mulino', 'cappella')}

def clutter(size):
    """Erba e sassolini lungo il bordo: l'edificio non sembra appoggiato sul prato."""
    lo, hi = -.45, size - .55
    for _ in range(22 * size):
        along, out = random.uniform(lo, hi), random.uniform(-.04, .05)
        side = random.randrange(4)
        x, y = ((along, -(lo - out)), (along, -(hi + out)), (lo - out, -along), (hi + out, -along))[side]
        if random.random() < .7:
            tuft(x, y, random.uniform(.05, .11))
        else:
            rubble(x, y, random.uniform(.015, .035))

def main():
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    tmp = os.environ.get('SPRITE_DIR') or tempfile.mkdtemp()
    os.makedirs(tmp, exist_ok=True)
    setup()
    todo = jobs()
    for n, (name, w, h, ox, oy, make, res) in enumerate(todo):
        path = os.path.join(tmp, name + '.png')
        if only and name not in only:
            continue
        if os.path.exists(path) and not only:
            continue
        bpy.context.scene.cycles.samples = 20 if '_' in name else SAMPLES
        random.seed(sum(map(ord, name.split('_')[0])))
        make()
        if name.startswith(('muro', 'porta', 'rampa')):
            raise_walls()
        if name in GROUNDED:
            clutter(GROUNDED[name])
        render(path, w, h, ox, oy, res)
        clear()
        print(f'SPRITE {n + 1}/{len(todo)} {name}', flush=True)
    if not only:
        pack(tmp, todo)

def pack(tmp, todo):
    items = []
    for name, w, h, ox, oy, _, res in todo:
        im = Image.open(os.path.join(tmp, name + '.png')).convert('RGBA')
        # via il rumore quasi invisibile dell'ombra, poi ritaglio
        a = im.getchannel('A').point(lambda v: max(0, v - 14) * 255 // 241)
        for edge in ((0, 0, w, 2), (0, h - 2, w, h), (0, 0, 2, h), (w - 2, 0, w, h)):   # pixel spuri sul bordo
            a.paste(0, edge)
        im.putalpha(a)
        bb = a.getbbox()
        if bb[0] <= 2 or bb[1] <= 2 or bb[2] >= w - 2 or bb[3] >= h - 2:
            print('TAGLIATO', name, bb, (w, h))
        items.append((name, im.crop(bb), ox - bb[0], oy - bb[1], res))
    items.sort(key=lambda i: -i[1].height)
    W, x, y, row, page, atlas, pages = 2048, 0, 0, 0, 0, {}, []
    for name, im, ox, oy, res in items:
        if x + im.width > W:
            x, y, row = 0, y + row + 2, 0
        if y + im.height > 2048:            # foglio nuovo: limite sicuro per i telefoni
            pages.append(y)
            x, y, row, page = 0, 0, 0, page + 1
        atlas[name] = [x, y, im.width, im.height, ox, oy, page, res]
        x += im.width + 2
        row = max(row, im.height)
    pages.append(y + row)
    for i, height in enumerate(pages):
        sheet = Image.new('RGBA', (W, height), (0, 0, 0, 0))
        for name, im, _, _, _ in items:
            if atlas[name][6] == i:
                sheet.paste(im, tuple(atlas[name][:2]))
        sheet.save(os.path.join(ROOT, 'public', f'sprites{i}.webp'), quality=86, method=6)
    with open(os.path.join(ROOT, 'src', 'atlas.json'), 'w') as f:
        json.dump(dict(sorted(atlas.items())), f, separators=(',', ':'))
    print('ATLAS', len(pages), 'fogli', len(atlas), 'sprite')
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from shrink_sprites import shrink
    shrink()

main()
