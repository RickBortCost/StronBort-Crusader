"""Il corpo del cavallo: la scansione CC0 «Horse Statue 01» di Poly Haven (un cavallo impennato) presa dal suo lato
più pulito, messa in piedi con uno scheletro, specchiata e chiusa. Si calcola una volta e resta nella cartella delle foto."""
import math, os
import bpy, bmesh
import numpy as np
import assets

A = np.array
# osso: a, b, raggio, rotazione nel piano (gradi), padre, rollio
B={'pelvis':((-4.6,.2,9.4),(-2.6,.15,9.9),2.0,-31,None),'loin':((-2.6,.15,9.9),(-.4,0,11.2),2.1,-33,'pelvis'),'chest':((-.4,0,11.2),(1.9,-.15,13.0),2.1,-34,'loin'),
'neck1':((1.9,-.15,13),(1.4,-.2,16),1.7,-44,'chest'),'neck2':((1.4,-.2,16),(1.6,.3,18),1.3,-32,'neck1'),'neck3':((1.6,.3,18),(3,1.14,19.2),1.15,-16,'neck2'),'head':((3,1.14,19.2),(5.6,1.1,17.3),.9,-16,'neck3'),
'thigh':((-3.9,-1.1,8.8),(-1.8,-1.5,7.6),1.3,-26,'pelvis'),'gaskin':((-1.8,-1.5,7.6),(-2.5,-.8,4.8),.6,-25,'thigh'),'hcan':((-2.5,-.8,4.8),(.1,-1.3,3.5),.42,-65,'gaskin'),'hhoof':((.1,-1.3,3.5),(.9,-1.4,2.4),.5,17,'hcan'),
'scap':((.6,-1.1,14.2),(3.0,-1.4,13.4),.9,-38,'chest'),'hum':((3.0,-1.4,13.4),(3.1,-1.5,12.7),.8,-75,'scap'),'fore':((3.1,-1.5,12.7),(5.6,-1.2,14.7),.5,-117,'hum'),'fcan':((5.6,-1.2,14.7),(7.7,-1,13.7),.35,-68,'fore'),'fhoof':((7.7,-1,13.7),(8.0,-.9,12.6),.45,17,'fcan')}
SIDE={'head':(-.387,.743,-.546),'neck3':(-.22,.92,-.32),'neck2':(-.06,.99,-.08)}
STRETCH=1.14
DROP=[((-6.2,.5,9.3),(-7.2,.8,7),.55),((-7.2,.8,7),(-6.9,1.5,5),.8),((-6.9,1.5,5),(-5,2.5,3.7),1.2),((-5,2.5,3.7),(-1,3.2,2.6),1.2),((-5.5,1,3),(-2.5,1,2.5),1),
((-.6,-.3,15.3),(-.9,-.2,17.5),.6),((-.9,-.2,17.5),(-.6,-.2,19.3),.8),((-.6,-.2,19.3),(1.3,.9,20.9),.9),((1.3,.9,20.9),(4.3,2.2,20.6),.8),((-1,-1,20),(-1,-1.5,20),.6),((-6,0,1.4),(6,0,1.4),.9),((0,-3,1.4),(0,3,1.4),.9),((0,4,1.4),(0,-4,1.4),.9)]
LEFT=[((-1.8,1.6,7.4),(-3.9,1.6,5),.6),((-3.9,1.6,5),(-1,1.8,3),.6),((3.4,1.7,12.7),(5.7,2,13.7),.6),((5.7,2,13.7),(7,2.2,11.5),.5),((7,2.2,11.5),(6.6,2,10.3),.6),((-1,1.8,3),(-.4,1.8,2.2),.6)]
def dist(P,a,b):
    a,b=A(a,float),A(b,float); u=b-a; t=np.clip((P-a)@u/(u@u),0,1); return np.linalg.norm(P-a-t[:,None]*u,axis=1)
def frame(a,b,side=(0,1,0)):
    x=A(b,float)-A(a,float); x/=np.linalg.norm(x); y=A(side,float); y-=x*(x@y); y/=np.linalg.norm(y); z=np.cross(x,y)
    return np.stack([x,y,z],1)
def dq(R,t):
    w=math.sqrt(max(0,1+np.trace(R)))/2
    if w>1e-4: q=A([w,(R[2,1]-R[1,2])/4/w,(R[0,2]-R[2,0])/4/w,(R[1,0]-R[0,1])/4/w])
    else: q=A([0,0,1,0.])
    q/=np.linalg.norm(q); tq=A([0,*t]); return q,.5*qm(tq,q)
def qm(a,b):
    w,x,y,z=np.moveaxis(a,-1,0); W,X,Y,Z=np.moveaxis(b,-1,0)
    return np.stack([w*W-x*X-y*Y-z*Z,w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W],-1)
def skin(P,W,tr):
    Q,D=zip(*[dq(R,t) for R,t in tr]); Q=np.stack(Q); D=np.stack(D)
    for i in range(1,len(Q)):
        if Q[i]@Q[0]<0: Q[i]*=-1; D[i]*=-1
    q,d=W@Q,W@D; n=np.linalg.norm(q,axis=1,keepdims=True); q/=n; d/=n; c=q*[1,-1,-1,-1]
    return qm(qm(q,np.concatenate([np.zeros((len(P),1)),P],1)),c)[:,1:]+2*qm(d,c)[:,1:]
def stand(P, T):
    """Dalla statua impennata alla posa in piedi."""
    names=list(B); D=np.stack([dist(P,b[0],b[1])/b[2] for b in B.values()],1)
    drop=np.stack([dist(P,*x[:2])/x[2] for x in DROP+LEFT],1).min(1)
    bad=drop<D.min(1)
    X=D-D.min(1,keepdims=True); W=np.exp(-X*5); W[X>1.2]=0; W/=W.sum(1,keepdims=True)
    # l'attaccatura si ammorbidisce sulla superficie
    T2=T[~bad[T].any(1)]; E=np.concatenate([T2[:,[0,1]],T2[:,[1,2]],T2[:,[2,0]]]); E=np.concatenate([E,E[:,::-1]])
    for _ in range(12):
        s=np.zeros_like(W); np.add.at(s,E[:,0],W[E[:,1]]); n=np.bincount(E[:,0],minlength=len(P))[:,None]; W=np.where(n>0,.5*W+.5*s/np.maximum(n,1),W)
    J={}; tr=[]
    for k,(a,b,r,rot,par) in B.items():
        a,b=A(a,float),A(b,float); F=frame(a,b,SIDE.get(k,(0,1,0))); ang=math.atan2(b[2]-a[2],b[0]-a[0])+math.radians(rot)
        G=frame((0,0,0),(math.cos(ang),0,math.sin(ang))); R=G@F.T
        if par is None: na=A([0,0,0.])
        else:
            Rp,tp=J[par]; na=Rp@a+tp
            if k in('loin','chest','neck1','neck2','neck3','head'): na[1]=0
        J[k]=(R,na-R@a); tr.append(J[k])
    Q=skin(P,W,tr); n0=list(B).index('fore'); jo={k:(J[k][0]@A(b[0])+J[k][1],J[k][0]@A(b[1])+J[k][1]) for k,b in B.items()}
    # le zampe davanti della statua sono un po' corte
    top=jo['fore'][0][2]; Q[:,2]=top+(Q[:,2]-top)*(1+(STRETCH-1)*W[:,n0:n0+3].sum(1)*(Q[:,2]<top))
    for k in('fore','fcan','fhoof'): jo[k]=tuple(A([x,y,top+(z-top)*STRETCH]) for x,y,z in jo[k])
    return Q,T2,jo,W

SCALE, HOLD, FLOOR = .052, 6.5, -8.9            # misure del gioco: garrese a .58, x del garrese a .1
def game(p): return (np.asarray(p, float) - [HOLD, 0, FLOOR]) * SCALE + [.1, 0, 0]

Y_FORE = -.95
FOOT = ((0, 1.62, .33, .28), (0, 1.45, .4, .34), (.1, 1.2, .36, .31), (.27, .92, .29, .27), (.4, .7, .36, .35), (.47, .6, .43, .41), (.5, .5, .46, .43), (.62, .02, .61, .5), (.62, 0, .58, .47))   # nodello, pastorale, zoccolo
FORE = ((7.95, -1.1, .9, .5), (8.05, -1.9, .84, .54), (8.2, -2.6, .7, .5), (8.31, -3.3, .54, .42), (8.4, -4.0, .42, .35), (8.45, -4.5, .42, .37), (8.49, -4.9, .47, .41), (8.44, -5.25, .42, .36), (8.41, -5.7, .33, .27), (8.39, -6.4, .3, .24), (8.38, -7.0, .31, .25))
def limb(bm, y, rings, n=28):
    """Zampa come pila di sezioni orizzontali (x, z, mezza lunghezza, mezza larghezza)."""
    rows = [[bm.verts.new((x + math.cos(i / n * math.tau) * a, y + math.sin(i / n * math.tau) * b, z)) for i in range(n)] for x, z, a, b in rings]
    for p, q in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((p[i], q[i], q[(i + 1) % n], p[(i + 1) % n]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1][::-1])

def half():
    """Il lato destro della statua, in piedi: punti, triangoli e articolazioni."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=assets.model('horse_statue_01'))
    new = [o for o in bpy.data.objects if o not in before]
    o = next(o for o in new if o.type == 'MESH'); me = o.data; me.calc_loop_triangles(); m = np.array(o.matrix_world)
    P = np.array([v.co for v in me.vertices]) @ m[:3, :3].T + m[:3, 3]
    T = np.array([t.vertices[:] for t in me.loop_triangles if t.material_index == 0])
    for o in new: bpy.data.objects.remove(o)
    P, T0 = np.unique(np.round(P, 6), axis=0, return_inverse=True); T = T0.ravel()[T]
    P = P * 100; P[:, :2] *= -1                    # centimetri, muso verso +x
    Q, T, J, W = stand(P, T)
    n = list(B); w = lambda *k: W[:, [n.index(x) for x in k]].sum(1)
    trunk = w('pelvis', 'loin', 'chest')
    Q[:, 2] += .4 * np.exp(-((Q[:, 0] - 4.4) / 1.5) ** 2) * np.clip(Q[:, 2], 0, 1) * trunk     # schiena meno insellata
    # collo più asciutto, testa più grande che nella porcellana
    for k, f in (('neck1', .95), ('neck2', .88), ('neck3', .84)):
        a, b = J[k]; u = (b - a) / np.linalg.norm(b - a); r = Q - a; r -= (r @ u)[:, None] * u; Q -= r * ((1 - f) * w(k))[:, None]
    Q += (Q - J['head'][0]) * .15 * w('head')[:, None]; J['head'] = (J['head'][0], J['head'][0] + (J['head'][1] - J['head'][0]) * 1.15)
    # groppa: meno tonda, la natica scende in diagonale verso la gamba
    back = np.clip((.6 - Q[:, 0]) / 2.4, 0, 1) * (w('pelvis', 'thigh', 'loin')); low = np.clip(-Q[:, 2] / 2.4, 0, 1.2)
    Q[:, 0] += back * low * .85; Q[:, 1] *= 1 - .07 * back
    # articolazioni delle zampe rifatte
    J['fore'] = (A([7.95, Y_FORE, -1.4]), A([8.46, Y_FORE, -4.95])); J['fcan'] = (J['fore'][1], A([8.38, Y_FORE, -7.45])); J['fhoof'] = (J['fcan'][1], A([8.85, Y_FORE, -8.35]))
    x, z = J['hcan'][1][[0, 2]]; J['hcan'] = (J['hcan'][0], A([x, J['hcan'][0][1], -7.45])); J['hhoof'] = (J['hcan'][1], A([x + .47, J['hcan'][0][1], -8.35]))
    Q[:, 0] -= .45 * w('fore') * np.clip(-Q[:, 2] - .6, 0, 1)
    (hx, hy, hz), (fx, _, fz) = J['hcan']; f = np.clip((hz + .1 - Q[:, 2]) / 1.5, 0, 1) * w('hcan', 'hhoof'); mid = hx + (fx - hx) * (Q[:, 2] - hz) / (fz - hz)
    Q[:, 0] -= (Q[:, 0] - mid) * .4 * f; Q[:, 1] -= (Q[:, 1] - hy) * .25 * f       # il garretto si assottiglia nello stinco
    gone = (w('fore', 'fcan', 'fhoof') > .5) & (Q[:, 2] < -1.9) | (w('hcan', 'hhoof') > .5) & (Q[:, 2] < -6.6)
    T = T[~gone[T].any(1)]
    return Q, T, J

def whole():
    """Specchia, chiude i vuoti lasciati da coda e criniera, e rifà una pelle continua."""
    where = os.path.join(assets.CACHE, 'horse_statue_01', 'in_piedi.npz')
    if not os.path.exists(where):
        Q, T, J = half()
        bm = bmesh.new(); used = np.unique(T); vs = {i: bm.verts.new(Q[i]) for i in used}
        for t in T:
            try: bm.faces.new([vs[i] for i in t])
            except ValueError: pass
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_outer=True)
        seen, best = set(), []                     # solo il pezzo grande: via i resti di criniera
        for v in bm.verts:
            if v in seen: continue
            heap, c = [v], []; seen.add(v)
            while heap:
                x = heap.pop(); c.append(x)
                for e in x.link_edges:
                    y = e.other_vert(x)
                    if y not in seen: seen.add(y); heap.append(y)
            if len(c) > len(best): best = c
        keep = set(best); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS')
        g = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.faces[:])['geom']
        flip = [x for x in g if isinstance(x, bmesh.types.BMFace)]
        for v in (x for x in g if isinstance(x, bmesh.types.BMVert)): v.co.y *= -1
        bmesh.ops.reverse_faces(bm, faces=flip)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.02)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary])
        # anima del collo e del tronco: chiude quel che resta aperto
        for c, r in (((.2, 0, -.6), (2, 1.6, 1.7)), ((4.5, 0, -.7), (4, 1.7, 1.7)), ((7.6, 0, .4), (1.6, 1.3, 1.9)), ((8.4, 0, 1.7), (1.4, .75, 1.6)), ((9.6, 0, 2.9), (1.4, .6, 1.4)), ((10.7, 0, 3.9), (1.3, .55, 1.05)), ((12.1, 0, 4.3), (1.2, .55, .85))):
            s = bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)['verts']
            for v in s: v.co = [c[k] + v.co[k] * r[k] for k in range(3)]
        for s in (-1, 1):
            foot = lambda x: [(x + a, FLOOR + b, c, d) for a, b, c, d in FOOT]
            limb(bm, s * Y_FORE, list(FORE) + foot(J['fcan'][1][0]))
            (hx, y, hz), (fx, _, fz) = J['hcan']; at = lambda z: fx + (hx + .02 - fx) * (z - fz) / (hz - fz)
            limb(bm, s * y, [(at(z), z, a, b) for z, a, b in ((hz - .3, .4, .36), (-5.8, .41, .32), (-6.4, .35, .27), (-7.0, .34, .27))] + foot(fx))
            kx, ky, kz = J['gaskin'][0]
            for c, r in (((kx - 1.3, s * ky, kz + .35), (.8, .5, 1.0)), ((kx - 1.45, s * ky, kz - .75), (.55, .4, 1.1)), ((7.9, s * .98, -1.5), (.95, .5, 1.1))):       # dietro la coscia, avambraccio
                for v in bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)['verts']: v.co = [c[k] + v.co[k] * r[k] for k in range(3)]
        for s in (-1, 1):                          # orecchie
            for x, y, z, a, b in ((12.95, .5, 4.95, .2, .26), (12.97, .55, 5.2, .22, .32), (13.0, .6, 5.45, .2, .33), (13.05, .63, 5.7, .17, .29), (13.1, .65, 5.92, .14, .21), (13.15, .65, 6.1, .11, .13)):
                for v in bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)['verts']: v.co = [x + v.co.x * a, s * (y + v.co.y * b), z + v.co.z * .2]
        me = bpy.data.meshes.new('cavallo'); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new('cavallo', me); bpy.context.scene.collection.objects.link(o)
        r = o.modifiers.new('r', 'REMESH'); r.mode, r.voxel_size = 'VOXEL', .095
        k = o.modifiers.new('s', 'SMOOTH'); k.factor, k.iterations = .5, 8
        bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); m.calc_loop_triangles()
        P = np.array([v.co for v in m.vertices]); F = np.array([t.vertices[:] for t in m.loop_triangles]); e.to_mesh_clear()
        bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
        np.savez(where, P=game(P), F=F, names=list(J), J=np.stack([game(np.stack(J[k])) for k in J]))
    d = np.load(where)
    return d['P'], d['F'], {str(k): v for k, v in zip(d['names'], d['J'])}
