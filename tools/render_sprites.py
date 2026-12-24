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
PPU = 128 / math.sqrt(2)          # pixel per unità: una casella è larga 128 px
ELEV = math.radians(30)
VIEW = Vector((math.cos(ELEV) / math.sqrt(2), -math.cos(ELEV) / math.sqrt(2), math.sin(ELEV)))
RIGHT = Vector((1, 1, 0)).normalized()
UP = VIEW.cross(RIGHT).normalized()
SAMPLES = 32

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
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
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
def skin(): return mat('skin', (206, 154, 118), rough=0.6, noise=0.08)
def dirt(): return mat('dirt', (108, 82, 54), noise=0.4, scale=9, bump=0.8)
def cloth(name, c): return mat('cloth' + name, c, rough=0.9, noise=0.2, scale=30, bump=0.2)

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
    shell(-.42, -.42, .42, .42, 0, .16, t=.09)
    shell(-.34, -.34, .34, .34, .16, 1.04, t=.09)
    for z in (.45, .7):
        box(.0, -.343, z, .05, .012, .2, dark(), bevel=0)
        box(.343, 0.0, z, .012, .05, .2, dark(), bevel=0)
    for i in range(5):
        x = -.3 + i * .15
        box(x, -.39, .97, .07, .12, .09, stone(3))
        box(.39, x, .97, .12, .07, .09, stone(3))
    box(0, 0, 1.04, .94, .94, .09, stone(1))
    box(0, 0, 1.125, .8, .8, .012, wood(2))
    crenels(-.47, -.47, .47, .47, 1.13, n=4, t=.14, h=.16)
    banner_pole(-.34, .34, 1.13)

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
def person(kind, pose, phase=0.0):
    """Figura rivolta verso +x. pose: idle | walk | attack | dead."""
    tunic = {'arciere': (58, 98, 60), 'lanciere': (52, 76, 132), 'predone': (142, 44, 32), 'operaio': (130, 100, 70)}[kind]
    t = cloth(kind, tunic)
    hose = cloth('hose', (74, 58, 44))
    leather = mat('leather', (86, 56, 34), rough=.7, noise=.25)
    mail = mat('mail', (120, 124, 128), rough=.5, metal=.7, noise=.6, scale=60, bump=1)
    swing = math.sin(phase * math.tau) * .13 if pose == 'walk' else 0.0
    lift = abs(math.cos(phase * math.tau)) * .018 if pose == 'walk' else 0.0
    lean = (.06 if phase > 0 else -.02) if pose == 'attack' else 0.0
    for side, s in ((.055, swing), (-.055, -swing)):
        hip, knee, foot = (0, side, .25 + lift), (s * .55 + .012, side, .14 + lift), (s, side, .03 + max(0, -s) * .2)
        rod(hip, knee, .043, hose, .034)
        rod(knee, foot, .034, hose, .027)
        box(foot[0] + .025, side, foot[2] - .03, .09, .055, .045, leather, bevel=.015)
    z = lift
    rod((0, 0, .22 + z), (lean * .5, 0, .34 + z), .11, t, .085)          # gonnella
    rod((lean * .5, 0, .33 + z), (lean, 0, .5 + z), .085, t, .095)        # busto
    rod((lean * .5, 0, .325 + z), (lean * .5, 0, .355 + z), .09, leather, .09)
    sphere(lean, 0, .5 + z, .092, t, .65)
    head = (lean + .008, 0, .61 + z)
    sphere(*head, .064, skin())
    for s in (-.022, .022):
        sphere(head[0] + .058, s, head[2] + .008, .008, dark())
    sh_r, sh_l = (lean, -.11, .49 + z), (lean, .11, .49 + z)

    def arm(sh, elbow, hand):
        rod(sh, elbow, .037, t, .03)
        rod(elbow, hand, .03, leather, .022)
        sphere(*hand, .026, skin())

    strike = phase if pose == 'attack' else 0.0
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
        sphere(head[0] + .03, 0, head[2] - .035, .042, mat('beard', (86, 52, 28), noise=.4, scale=60))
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

# ---------------------------------------------------------------- scena e render
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.render.use_persistent_data = True
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.42, 0.55, 0.78, 1)
    bg.inputs['Strength'].default_value = 0.75
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.9
    sun.color = (1.0, 0.9, 0.74)
    sun.angle = math.radians(4)
    o = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(o)
    # luce da sinistra in alto: ombre verso destra
    o.rotation_euler = Vector((-.45, -.62, 1.0)).to_track_quat('Z', 'Y').to_euler()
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

def render(path, w, h, ox, oy):
    """Immagine w×h in cui l'origine del mondo cade nel pixel (ox, oy)."""
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam = sc.camera
    cam.data.ortho_scale = max(w, h) / PPU
    centre = RIGHT * ((w / 2 - ox) / PPU) + UP * ((oy - h / 2) / PPU)
    cam.location = centre + VIEW * 12
    cam.rotation_euler = VIEW.to_track_quat('Z', 'Y').to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def jobs():
    """(nome, larghezza, altezza, ox, oy, funzione)"""
    out = []
    def add(n, w, h, ox, oy, f, margin=90):      # margine per le ombre
        out.append((n, w + 2 * margin, h + 2 * margin, ox + margin, oy + margin, f))
    add('rocca', 700, 500, 220, 260, m_rocca)
    add('casa', 480, 320, 116, 180, m_casa)
    add('boscaiolo', 480, 300, 116, 160, m_boscaiolo)
    add('cava', 480, 300, 116, 160, m_cava)
    add('orto', 440, 240, 116, 100, m_orto)
    add('caserma', 480, 340, 116, 200, m_caserma)
    add('torre', 360, 270, 90, 200, m_torre)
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
    # persone: 8 direzioni. d = angolo nel piano di gioco, 0 = +gx, 2 = +gy
    for kind in ('arciere', 'lanciere', 'predone'):
        for d in range(8):
            frames = [('i', 'idle', 0)] + [(f'w{i}', 'walk', i / 6) for i in range(6)] + [('a0', 'attack', 0), ('a1', 'attack', 1)]
            for code, pose, ph in frames:
                add(f'{kind}_{d}_{code}', 200, 140, 70, 104, lambda kind=kind, pose=pose, ph=ph, d=d: turned(d, lambda: person(kind, pose, ph)))
        add(f'{kind}_dead', 150, 100, 75, 60, lambda kind=kind: lying(kind))
    for d in range(8):
        for i in range(3):
            add(f'ariete_{d}_w{i}', 300, 200, 108, 130, lambda d=d, i=i: turned(d, lambda: m_ariete(i / 3, 0)))
        add(f'ariete_{d}_a1', 300, 200, 108, 130, lambda d=d: turned(d, lambda: m_ariete(0, 1)))
    for i in range(3):
        add(f'operaio_{i}', 200, 140, 70, 104, lambda i=i: turned(1, lambda: person('operaio', 'work', i)))
    return out

def turned(d, f):
    f()
    r = Matrix.Rotation(-d * math.pi / 4, 4, 'Z')
    bpy.context.view_layer.update()
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world

def lying(kind):
    person(kind, 'idle')
    bpy.context.view_layer.update()
    r = Matrix.Translation((-.25, 0, .09)) @ Matrix.Rotation(math.radians(88), 4, 'Y')
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world

def main():
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    tmp = os.environ.get('SPRITE_DIR') or tempfile.mkdtemp()
    os.makedirs(tmp, exist_ok=True)
    setup()
    todo = jobs()
    for n, (name, w, h, ox, oy, make) in enumerate(todo):
        path = os.path.join(tmp, name + '.png')
        if only and name not in only:
            continue
        random.seed(sum(map(ord, name.split('_')[0])))
        make()
        render(path, w, h, ox, oy)
        clear()
        print(f'SPRITE {n + 1}/{len(todo)} {name}', flush=True)
    if not only:
        pack(tmp, todo)

def pack(tmp, todo):
    items = []
    for name, w, h, ox, oy, _ in todo:
        im = Image.open(os.path.join(tmp, name + '.png')).convert('RGBA')
        # via il rumore quasi invisibile dell'ombra, poi ritaglio
        a = im.getchannel('A').point(lambda v: max(0, v - 14) * 255 // 241)
        im.putalpha(a)
        bb = a.getbbox()
        if bb[0] == 0 or bb[1] == 0 or bb[2] == w or bb[3] == h:
            print('TAGLIATO', name, bb, (w, h))
        items.append((name, im.crop(bb), ox - bb[0], oy - bb[1]))
    items.sort(key=lambda i: -i[1].height)
    W, x, y, row, atlas = 2048, 0, 0, 0, {}
    for name, im, ox, oy in items:
        if x + im.width > W:
            x, y, row = 0, y + row + 2, 0
        atlas[name] = [x, y, im.width, im.height, ox, oy]
        x += im.width + 2
        row = max(row, im.height)
    sheet = Image.new('RGBA', (W, y + row), (0, 0, 0, 0))
    for name, im, _, _ in items:
        sheet.paste(im, tuple(atlas[name][:2]))
    sheet.save(os.path.join(ROOT, 'public', 'sprites.webp'), quality=88, method=6)
    with open(os.path.join(ROOT, 'src', 'atlas.json'), 'w') as f:
        json.dump(dict(sorted(atlas.items())), f, separators=(',', ':'))
    print('ATLAS', sheet.size)

main()
