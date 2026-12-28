"""Porta i modelli di render_sprites.py nel motore 3D: maglie leggere, ombre d'ambiente nei vertici, scansioni condivise.

    PHOTO_DIR=… python tools/export3d.py CARTELLA [nome …]
Ogni modello è un file .bin (vedi `write`); `materiali.json` elenca le lastre da caricare.
"""
import json, math, os, random, re, struct, sys
import bpy
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_sprites as rs
import edifici as ed
import botteghe
import popoli
import mura

RAYS = 28
INFO = {}                          # materiale -> tinta, lastra, ripetizioni, contrasto…
SHEETS = ['liscio']                # lastre: la prima è bianca, per i materiali senza scansione
CUTOUT = set()

# --- modelli leggeri: poche facce tonde ---
_prim, _mat = rs.prim, rs.mat
def prim(kind, m, loc, scale=(1, 1, 1), rot=(0, 0, 0), smooth=True, **kw):
    if kind == 'uv_sphere':
        kw.update(segments=8, ring_count=5)
    if kind in ('cone', 'cylinder') and kw.get('vertices', 0) > 6:
        kw['vertices'] = 6 if max(scale[:2]) < .06 else min(kw['vertices'], 12)
    if kind == 'ico_sphere':
        kw['subdivisions'] = 1
    loc, scale = (*loc[:2], loc[2] * ed.TALL), scale
    return _prim(kind, m, loc, scale, rot, smooth, **kw)
rs.prim = prim
def mat(name, color, *a, **kw):
    m = _mat(name, color, *a, **kw)
    if m.name not in INFO:
        photo = next((v for k, v in rs.PHOTO.items() if name.startswith(k)), None)
        INFO[m.name] = {'sheet': sheet(photo[0]) if photo else 0, 'repeat': photo[1] if photo else 1, 'contrast': photo[2] if photo else 0,
                        'tint': [rs.srgb(c) for c in color], 'metal': kw.get('metal', 0), 'turn': kw.get('turn'), 'emit': bool(kw.get('emit')), 'worn': name.startswith(rs.WORN)}
    return m
rs.mat = mat

def sheet(name):
    if name not in SHEETS:
        SHEETS.append(name)
    return SHEETS.index(name)

def scanned(m):
    """Un materiale con la sua immagine: piante, tronchi, sassi delle scansioni."""
    if m.name not in INFO:
        images = [n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image] if m.use_nodes else []
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.use_nodes else None
        def source(socket):
            seen, todo = set(), [l.from_node for l in socket.links]
            while todo:
                n = todo.pop()
                if n in seen: continue
                seen.add(n)
                if n.type == 'TEX_IMAGE' and n.image: return n.image
                todo += [l.from_node for i in n.inputs for l in i.links]
        base = source(b.inputs['Base Color']) if b else (images or [None])[0]
        alpha = source(b.inputs['Alpha']) if b else None
        if base:
            name = 'img:' + base.name
            i = sheet(name)
            IMAGES[name] = (base, alpha)
            if alpha: CUTOUT.add(i)
            INFO[m.name] = {'sheet': i, 'uv': True, 'tint': [1, 1, 1], 'contrast': 1, 'metal': 0, 'emit': False, 'worn': False}
        else:
            c = b.inputs['Base Color'].default_value if b else (.5, .5, .5, 1)
            INFO[m.name] = {'sheet': 0, 'repeat': 1, 'contrast': 0, 'tint': list(c)[:3], 'metal': 0, 'emit': False, 'worn': False, 'turn': None}
    return INFO[m.name]
IMAGES = {}
ed.sheet, ed.info = sheet, lambda m: INFO.get(m.name) or scanned(m)
ed.apply()
botteghe.apply()

def gather(limit):
    """Tutti i triangoli del modello: posizione, normale, uv, lastra, tinta."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    P, N, T, L, C = ([a[i] for a in ed.SOUP] for i in range(5))
    ed.SOUP.clear()
    for o in rs.OBJS:
        if o.type != 'MESH' or not len(o.data.polygons): continue
        if limit and len(o.data.polygons) > limit and o.data.name not in SCANS:
            d = o.modifiers.new('meno', 'DECIMATE'); d.ratio = limit / len(o.data.polygons)
            bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
        e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles()
        n = len(me.loop_triangles)
        if not n: continue
        co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        tv = np.empty(n * 3, 'i'); me.loop_triangles.foreach_get('vertices', tv)
        tl = np.empty(n * 3, 'i'); me.loop_triangles.foreach_get('loops', tl)
        mi = np.empty(n, 'i'); me.loop_triangles.foreach_get('material_index', mi)
        cn = np.empty(len(me.loops) * 3, 'f'); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)[tl]
        uv = None
        if me.uv_layers.active:
            uv = np.empty(len(me.loops) * 2, 'f'); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)[tl]
        M = np.array(o.matrix_world); R = np.linalg.inv(M[:3, :3]).T
        local = co[tv]
        p = local @ M[:3, :3].T + M[:3, 3]
        q = cn @ R.T; q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
        size = np.array(o.scale) if o.data.name in KEEP else 1
        slots = [s.material for s in o.material_slots]
        out, tint, layer = np.zeros((n * 3, 2), 'f'), np.zeros((n * 3, 4), 'f'), np.zeros(n * 3, 'i')
        tri = local.reshape(-1, 3, 3)
        face = np.abs(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])).argmax(1)
        for k in np.unique(mi):
            m = slots[min(k, len(slots) - 1)]
            i = INFO.get(m.name) or scanned(m)
            at = np.repeat(mi == k, 3)
            # sei bit per la lastra, uno per le lastre a colori (edifici.py), uno per il metallo, sette per il contrasto, l'ultimo per le immagini vere
            layer[at] = i['sheet'] | (32768 if i.get('uv') else (128 if i['metal'] else 0) | int(min(1.2, i['contrast']) * 100) << 8)
            tint[at] = (*i['tint'], 1)
            if i.get('uv') and uv is not None:
                out[at] = uv[at]
            else:
                w = (local * np.abs(np.array(o.matrix_world.to_scale())) + np.array(o.color[:3])) * i.get('repeat', 1)
                if i.get('turn'):
                    # venatura coricata: lungo x o lungo y
                    w = w[:, [2, 1, 0]] if i['turn'][1] else w[:, [0, 2, 1]]
                    swap = {0: 2, 1: 1, 2: 0} if i['turn'][1] else {0: 0, 1: 2, 2: 1}
                    f = np.array([swap[v] for v in face])
                else:
                    f = face
                f = np.repeat(f, 3)
                u = np.where(f == 0, w[:, 1], w[:, 0]); v = np.where(f == 2, w[:, 1], w[:, 2])
                out[at] = np.stack([u, v], 1)[at]
        if o.data.name in SCANS and n > 260:
            keep = np.repeat(thin(tv.reshape(-1, 3), p, n), 3)
            p, q, out, layer, tint = (a[keep] for a in (p, q, out, layer, tint))
        P.append(p); N.append(q); T.append(out); L.append(layer); C.append(tint)
        e.to_mesh_clear()
    return [np.concatenate(a) for a in (P, N, T, L, C)]
KEEP = set()
SCANS = set()
_scan = rs.scan
def scan(name, part=0):
    me = _scan(name, part)
    if any(k in name for k in ('grass', 'shrub', 'tree', 'fir')): SCANS.add(me.name)
    return me
rs.scan = scan

def thin(tri, p, n, goal=160):
    """Erba e foglie: restano pochi fili, ma più larghi."""
    own = np.arange(tri.max() + 1)
    while True:                                    # ogni gruppo di facce unite prende il numero più basso
        low = own[tri].min(1); new = own.copy()
        for k in range(3): np.minimum.at(new, tri[:, k], low)
        new = new[new]
        if (new == own).all(): break
        own = new
    own = own[tri[:, 0]]
    ids = np.unique(own); random.Random(5).shuffle(L := list(ids))
    count = np.bincount(own); keep, total = set(), 0
    for k in L:
        if total and total + count[k] > goal: continue
        keep.add(k); total += count[k]
        if total >= goal: break
    wide = min(2.2, math.sqrt(n / max(1, total)))
    on = np.isin(own, list(keep))
    for k in keep:
        at = np.repeat(own == k, 3); c = p[at].mean(0)
        p[at, :2] = c[:2] + (p[at, :2] - c[:2]) * wide
    return on

def rays(n):
    """Direzioni sull'emisfero attorno a z, pesate col coseno."""
    g, out = (1 + math.sqrt(5)) / 2, []
    for i in range(n):
        r = math.sqrt((i + .5) / n); a = math.tau * i / g
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    return np.array(out)

def ambient(P, N, reach=1.2):
    """Quanto cielo vede ogni vertice, camminando in una griglia di cubetti; le facce che non ne vedono si buttano."""
    size = np.ptp(P, 0).max()
    cell = max(.022, size / 220)
    low = P.min(0) - cell * 3; low[2] = min(low[2], -cell * 3)
    dims = np.ceil((P.max(0) - low) / cell).astype(int) + 4
    grid = np.zeros(dims, bool)
    tri = P.reshape(-1, 3, 3)
    steps = np.ceil(np.maximum(np.linalg.norm(tri[:, 1] - tri[:, 0], axis=1), np.linalg.norm(tri[:, 2] - tri[:, 0], axis=1)) / cell * 1.3).astype(int) + 1
    for n in np.unique(steps):
        t = tri[steps == n]
        a, b = np.meshgrid(np.arange(n + 1) / n, np.arange(n + 1) / n); on = a + b <= 1.0001; a, b = a[on], b[on]
        pts = t[:, None, 0] + (t[:, None, 1] - t[:, None, 0]) * a[None, :, None] + (t[:, None, 2] - t[:, None, 0]) * b[None, :, None]
        c = ((pts.reshape(-1, 3) - low) / cell).astype(int); grid[c[:, 0], c[:, 1], c[:, 2]] = True
    mid = tri.mean(1, keepdims=True)
    at = (tri * .8 + mid * .2).reshape(-1, 3) + N * cell * 1.8
    helper = np.where(np.abs(N[:, 2:]) < .9, [[0, 0, 1.]], [[1., 0, 0]])
    a = np.cross(N, helper); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9); b = np.cross(N, a)
    sky = np.zeros(len(P))
    for d in rays(RAYS):
        v = a * d[0] + b * d[1] + N * d[2]
        free, light = np.ones(len(P), bool), np.ones(len(P))
        for k in range(int(reach / cell)):
            c = ((at + v * cell * k - low) / cell).astype(int)
            under = (at[:, 2] + v[:, 2] * cell * k < 0) & (light == 1)
            light[under & free] = .35            # il terreno rimanda un po' di luce
            ok = ((c >= 0) & (c < dims)).all(1) & free & (light == 1)
            j = np.flatnonzero(ok)
            free[j[grid[c[j, 0], c[j, 1], c[j, 2]]]] = False
        sky += free * light
    return sky / RAYS

def write(path, P, N, T, L, C, sky, axis=None):
    """Intestazione, poi vertici da 20 byte (posizione, normale, uv, tinta con l'ombra, lastra) e indici a 16 o 32 bit."""
    C = C.copy(); C[:, 3] = sky
    tri = T.reshape(-1, 3, 2); T = (tri - np.floor(tri.min(1, keepdims=True))).reshape(-1, 2)
    scale = max(1e-6, float(np.abs(P).max()))
    n = len(P); v = np.zeros(n, dtype=[('p', '<i2', 3), ('l', '<u2'), ('n', 'i1', 4), ('t', '<u2', 2), ('c', 'u1', 4)])
    v['p'] = np.round(P / scale * 32767); v['l'] = L; v['n'][:, :3] = np.round(N * 127); v['n'][:, 3] = 0 if axis is None else axis; v['t'] = np.clip(np.round(T * 4096), 0, 65535)
    v['c'][:, :3] = np.round(np.clip(C[:, :3], 0, 1) ** .5 * 255); v['c'][:, 3] = np.round(np.clip(sky, 0, 1) * 255)
    u, back = np.unique(v, return_inverse=True)
    big = len(u) > 65535
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIIf', b'RDB3', len(u), n, int(big), scale)); f.write(u.tobytes()); f.write(back.astype('<u4' if big else '<u2').tobytes())
    return len(u), n // 3, os.path.getsize(path)

def save(out, name, base, alpha):
    """L'immagine di una scansione, con la trasparenza in un canale."""
    from PIL import Image
    path = os.path.join(out, name.replace(':', '_').replace('/', '_') + '.png')
    if os.path.exists(path): return
    def pixels(im):
        a = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(a)
        return a.reshape(im.size[1], im.size[0], 4)[::-1]
    c = pixels(base).copy()
    if alpha:
        a = pixels(alpha)
        a = a[..., 3] if alpha == base else a[..., 0]
        if a.shape != c.shape[:2]: a = np.asarray(Image.fromarray((a * 255).astype('u1')).resize(c.shape[1::-1])) / 255
        c[..., 3] = a
    else: c[..., 3] = 1
    if not base.colorspace_settings.name.startswith('sRGB') : pass
    Image.fromarray((np.clip(c, 0, 1) * 255).astype('u1')).save(path)

# quanto si alzano i modelli rimasti com'erano: le porte devono far passare un uomo
HIGHER = {n: 1.55 for n in ('caserma', 'officina', 'taverna', 'cappella', 'arcaio', 'lanciaio', 'fabbro', 'forno', 'prigione', 'granaio', 'boscaiolo', 'villaggio', 'dogana', 'miniera', 'scavo', 'mercato', 'cava', 'gogna')} | {'fattoria': 1.0, 'tenda': 1.3}

def export(name, build, out, limit=0):
    rs.LIVE, rs.STATIC = False, True
    whole = name.removesuffix('Rotto')
    random.seed(sum(map(ord, whole))); ed.TALL = 1.0 if 'm_' + whole in botteghe.NEW else HIGHER.get(whole, 1.0)
    ed.MOVES.clear()
    build()
    parts = gather(limit)
    if name != whole:
        ed.MOVES.clear(); parts[4][:, 3] = 1
        ed.ruin(rs.RUINED[whole][0], rs.RUINED[whole][1] * (1.5 if whole.startswith(tuple(HIGHER)) or whole.startswith(('casa', 'rocca')) or whole in ('casa', 'casa1', 'casa2', 'cantiere', 'rocca', 'mulino') else 1), parts)
        for o in rs.OBJS: bpy.data.objects.remove(o)
        rs.OBJS.clear()
        parts = gather(limit)
    P, N, T, L, C = parts; part = np.round(C[:, 3] - 1).astype(int)
    sky = ambient(P, N); sky[part > 0] = np.maximum(sky[part > 0], .35)
    if name.startswith('fiori'): sky = np.maximum(sky, .85)      # steli sottili: l'ombra d'ambiente li farebbe neri
    seen = np.repeat(sky.reshape(-1, 3).max(1) > .02, 3)
    down = np.repeat((P.reshape(-1, 3, 3)[:, :, 2].max(1) < .003) & (N.reshape(-1, 3, 3)[:, 0, 2] < -.5), 3)
    keep = seen & ~down | (part > 0)
    # nel quarto byte della normale: 0 fermo, da 4 in su il numero dell'organo mobile
    r = write(os.path.join(out, name + '.bin'), *(a[keep] for a in (P, N, T, L, C, sky)), axis=np.where(part[keep] > 0, part[keep] + 3, 0))
    json.dump({'lastre': SHEETS, 'ritagliate': sorted(CUTOUT), 'moti': list(ed.MOVES)}, open(os.path.join(out, name + '.json'), 'w'))
    for k, (base, alpha) in IMAGES.items():
        save(out, k, base, alpha)
    print('MODELLO', name, *r, f'({len(P) // 3} prima)', flush=True)
    rs.clear()

if __name__ == '__main__':
    out, names = sys.argv[1], sys.argv[2:]
    os.makedirs(out, exist_ok=True)
    rs.setup()
    jobs = {j[0]: j[5] for j in rs.jobs()}
    for i in (1, 2):                                   # altri disegni della casa, scelti dal gioco secondo il posto
        jobs[f'casa{i}'] = jobs[f'casa{i}Rotto'] = lambda i=i: ed.m_casa(i); rs.RUINED[f'casa{i}'] = rs.RUINED['casa']
    for i, k in enumerate(('casaT', 'casaT1', 'casaT2')): jobs[k] = jobs[k + 'Rotto'] = lambda i=i: ed.m_casa(i, True)
    for k, f in popoli.jobs().items():                # le rocche, le case e le caserme dei popoli lontani
        jobs[k] = jobs[k + 'Rotto'] = f; rs.RUINED[k] = rs.RUINED[re.match('rocca|caserma|casa', k)[0]]
    for k, (common, f) in mura.jobs().items():        # e le loro mura
        jobs[k] = jobs[k + 'Rotto'] = f; rs.RUINED[k] = rs.RUINED.get(common, (1, 1.35))
    import fauna; fauna.rs = rs; jobs |= fauna.jobs()
    for k in ('palco', 'tavolata', 'sacello'): jobs[k] = getattr(rs, 'm_' + k)      # l'arredo delle feste, che non si costruisce
    for k in (5, 10):                                  # e tratti di muro che non si ripetono
        for q in rs.GRADES:
            for i in (1, 2): jobs[f'muro{k}{q}v{i}'] = jobs[f'muro{k}{q}']
    for n in names:
        if n.startswith('--'): continue
        if os.path.exists(os.path.join(out, n + '.bin')) and '--rifai' not in sys.argv: continue
        export(n, jobs[n], out, 500)
    print('LASTRE', json.dumps(SHEETS), 'ritagliate', sorted(CUTOUT))
