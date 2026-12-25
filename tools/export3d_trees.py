"""Alberi, cespugli e canne per la vista 3D: ogni pianta scansionata (fino a un milione e mezzo di facce) diventa
una ventina di fette, fotografate con la loro ombra, che insieme ridanno il volume da ogni lato.

    PHOTO_DIR=… python tools/export3d_trees.py CARTELLA [nome …]
"""
import json, math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_sprites as rs
import export3d as ex

SIDE = 1024
# nome -> (fette lungo x, lungo y, in altezza, riquadri per lato della lastra)
CUTS = {'pino': (5, 5, 5, 4), 'quercia': (5, 5, 5, 4), 'palma': (4, 4, 3, 4), 'cespuglio': (3, 3, 0, 4), 'canna': (3, 3, 0, 4)}

def light():
    """Solo cielo bianco: resta il colore, scurito dove le foglie si coprono."""
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT': o.hide_render = True
    w = bpy.data.worlds.new('bianco'); w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1
    sc.world = w
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.view_settings.exposure = 0; sc.view_settings.gamma = 1
    sc.use_nodes = False
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.cycles.samples = 20; sc.cycles.use_denoising = False; sc.cycles.filter_width = 1

def export(name, build, out):
    rs.LIVE, rs.STATIC = False, True
    build()
    for o in bpy.data.objects:                     # via il piano che raccoglie le ombre
        if o.type == 'MESH' and o not in rs.OBJS: o.hide_render = True
    kind = name.rstrip('0123456789'); nx, ny, nz, per = CUTS[kind]
    bpy.context.view_layer.update()
    pts = np.concatenate([np.array([o.matrix_world @ Vector(c) for c in o.bound_box]) for o in rs.OBJS if o.type == 'MESH'])
    lo, hi = pts.min(0), pts.max(0); lo[2] = max(0, lo[2])
    cam = bpy.data.objects.new('fetta', bpy.data.cameras.new('fetta')); bpy.context.scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    sc = bpy.context.scene; sc.camera = cam
    tile = SIDE // per; sheet = np.zeros((SIDE, SIDE, 4), 'u1')
    mid = (lo + hi) / 2; span = hi - lo
    P, N, T, A = [], [], [], []
    slot = 0
    for axis, n in ((0, nx), (1, ny), (2, nz)):
        # gli assi del riquadro: u a destra, v in alto, guardando lungo -axis
        U, V, D = ((np.array([0, 1., 0]), np.array([0, 0, 1.]), np.array([1., 0, 0])), (np.array([-1., 0, 0]), np.array([0, 0, 1.]), np.array([0, 1., 0])), (np.array([1., 0, 0]), np.array([0, 1., 0]), np.array([0, 0, 1.])))[axis]
        su, sv = abs(U @ span), abs(V @ span)
        big = max(su, sv) * 1.02
        for i in range(n):
            a, b = lo[axis] + span[axis] * i / n, lo[axis] + span[axis] * (i + 1) / n
            centre = mid.copy(); centre[axis] = b + 1
            cam.matrix_world = Matrix(((U[0], V[0], D[0], centre[0]), (U[1], V[1], D[1], centre[1]), (U[2], V[2], D[2], centre[2]), (0, 0, 0, 1)))
            cam.data.ortho_scale = big; cam.data.clip_start = 1; cam.data.clip_end = 1 + b - a
            sc.render.resolution_x = sc.render.resolution_y = tile * 2; sc.render.resolution_percentage = 100
            path = os.path.join(out, f'.{name}.png'); sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
            im = np.asarray(Image.open(path).convert('RGBA')); os.remove(path)
            full = im[..., 3] > 60
            if full.sum() < 40: continue
            ys, xs = np.flatnonzero(full.any(1)), np.flatnonzero(full.any(0))
            x0, x1, y0, y1 = xs[0], xs[-1] + 1, ys[0], ys[-1] + 1
            r, q = divmod(slot, per); slot += 1
            # premoltiplicata, perché rimpicciolendo i bordi non si anneriscano
            small = Image.fromarray(im[y0:y1, x0:x1]).convert('RGBa').resize((tile - 4, tile - 4), Image.LANCZOS).convert('RGBA')
            sheet[r * tile + 2:(r + 1) * tile - 2, q * tile + 2:(q + 1) * tile - 2] = np.asarray(small)
            where = mid.copy(); where[axis] = (a + b) / 2
            w = tile * 2
            for x, y in ((0, 0), (1, 0), (1, 1), (0, 0), (1, 1), (0, 1)):
                A.append(axis + 1)
                P.append(where + U * ((x0 + (x1 - x0) * x) / w - .5) * big + V * (.5 - (y1 - (y1 - y0) * y) / w) * big)
                T.append(((q * tile + 2 + x * (tile - 4)) / SIDE, 1 - ((r + 1) * tile - 2 - y * (tile - 4)) / SIDE))
    P, T = np.array(P), np.array(T)
    # luce tonda, come se la chioma fosse una nuvola
    heart = mid.copy(); heart[2] = lo[2] + span[2] * .35
    N = (P - heart) / span; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    ex.SHEETS[:] = ['liscio', 'albero:' + name]
    r = ex.write(os.path.join(out, name + '.bin'), P, N, T, np.full(len(P), 32769), np.ones((len(P), 4)), np.ones(len(P)), np.array(A))
    # il colore corre sotto i bordi trasparenti: da lontano niente aloni
    a = sheet[..., 3:] / 255.; c = sheet[..., :3].astype('f')
    fill, w = c * a, a.copy()
    for k in (1, 2, 4, 8, 16, 32):
        for ax in (0, 1):
            fill = fill + np.roll(fill, k, ax) * .5 + np.roll(fill, -k, ax) * .5; w = w + np.roll(w, k, ax) * .5 + np.roll(w, -k, ax) * .5
    c = np.where(a > .5, c, fill / np.maximum(w, 1e-6))
    Image.fromarray(np.concatenate([np.clip(c, 0, 255).astype('u1'), sheet[..., 3:]], 2)).save(os.path.join(out, 'albero_' + name + '.png'))
    json.dump({'lastre': ex.SHEETS, 'ritagliate': [1]}, open(os.path.join(out, name + '.json'), 'w'))
    print('ALBERO', name, *r, flush=True)
    bpy.data.objects.remove(cam); rs.clear()

if __name__ == '__main__':
    out, names = sys.argv[1], sys.argv[2:]
    os.makedirs(out, exist_ok=True)
    rs.setup(); light()
    jobs = {j[0]: j[5] for j in rs.jobs()}
    for n in names: export(n, jobs[n], out)
