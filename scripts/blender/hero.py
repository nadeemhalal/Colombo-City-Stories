"""Midan: an ordinary man from the MakeHuman base mesh (CC0, see human.py), in real clothes: a camp shirt,
cargo trousers and sneakers, modelled round him, all hung on the skeleton in body.glb (Quaternius, CC0).

  blender -b -P hero.py -- <body.glb> <out player.glb>

Skeleton and clips are kept as they are, but for the places of the shoulders, neck and head.
y up, metres, facing +z, T-pose.
"""
import sys, json, math, struct, os
import bpy
import numpy as np
from mathutils import Vector, Matrix, noise, Quaternion
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from human import Human, MACRO, triangles

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
T = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
N = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

# ------------------------------------------------------------- the file
raw = open(SRC, 'rb').read()
n0 = struct.unpack_from('<I', raw, 12)[0]
J = json.loads(raw[20:20 + n0])
BIN = bytes(raw[28 + n0:])


def read(i):
    a = J['accessors'][i]
    v = J['bufferViews'][a['bufferView']]
    t, k = np.dtype(T[a['componentType']]), N[a['type']]
    o, w = v.get('byteOffset', 0) + a.get('byteOffset', 0), k * t.itemsize
    s = v.get('byteStride') or w
    b = np.frombuffer(BIN, np.uint8, s * (a['count'] - 1) + w, o)
    return b[np.arange(a['count'])[:, None] * s + np.arange(w)].copy().view(t).reshape(a['count'], k)


names = [n.get('name') for n in J['nodes']]
skin = J['skins'][0]
bone = {names[q]: i for i, q in enumerate(skin['joints'])}


def smooth(x, a, b):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


lerp = lambda a, b, t: a + (b - a) * t

# ------------------------------------------------------------- the build
IN = 0.022  # each shoulder comes in by this much


W0 = {}


def world(i, parent=np.eye(4)):
    n = J['nodes'][i]
    q = n.get('rotation', [0, 0, 0, 1])
    M = np.array(Matrix.LocRotScale(Vector(n.get('translation', [0, 0, 0])), Quaternion((q[3], q[0], q[1], q[2])), Vector(n.get('scale', [1, 1, 1]))))
    W0[i] = parent @ M
    for c in n.get('children', []): world(c, W0[i])


kids = {c for n in J['nodes'] for c in n.get('children', [])}
roots = [i for i in range(len(J['nodes'])) if i not in kids]
for i in roots: world(i)
OLD = {i: M.copy() for i, M in W0.items()}


def shift(name, to):
    """moves a joint, and whatever hangs on it"""
    i = names.index(name); up = next(k for k, n in enumerate(J['nodes']) if i in n.get('children', []))
    J['nodes'][i]['translation'] = (np.linalg.inv(W0[up]) @ np.append(to, 1))[:3].tolist()
    for r in roots: world(r)


for k, s in (('l', 1), ('r', -1)): shift('upperarm_' + k, W0[names.index('upperarm_' + k)][:3, 3] - [IN * s, 0, 0])
shift('neck_01', [0, 1.54, -0.042])
shift('Head', [0, 1.636, -0.012])


def normals(P, F):
    c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    k = {}
    ids = np.array([k.setdefault(tuple(q), len(k)) for q in np.round(P, 4).tolist()])
    n = np.zeros((len(k), 3))
    for i in range(3):
        np.add.at(n, ids[F[:, i]], c)
    n = n[ids]
    return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))


MH = 'data/raw/makehuman'
young = lambda k: f'{MACRO}{k}-male-young.target'
man = Human(MH, [(young('caucasian'), .68), (young('african'), .2), (young('asian'), .12),
                 (MACRO + 'universal-male-young-averagemuscle-averageweight.target', .6), (MACRO + 'universal-male-young-minmuscle-averageweight.target', .4),
                 (MACRO + 'proportions/male-young-averagemuscle-averageweight-idealproportions.target', .5)])
man.stand({n: W0[i][:3, 3] for i, n in enumerate(names) if i in W0}, -0.055)
SRCV, BUV, BF = triangles(man.P, man.T, [f for f, g in zip(man.F, man.G) if g == 'body'])
BP = man.P[SRCV].copy()
BN = normals(BP, BF)
BW = np.zeros((len(BP), len(bone)))
for b, w in man.W.items(): BW[:, bone[b]] += w[SRCV]
tree = BVHTree.FromPolygons([Vector(p) for p in BP], BF.tolist())


def on_body(p):
    """bone weights of the nearest bit of skin"""
    c, _, i, d = tree.find_nearest(Vector(p))
    t = BF[i]
    a, b, e = (Vector(BP[q]) for q in t)
    v0, v1, v2 = b - a, e - a, c - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    q = d00 * d11 - d01 * d01 or 1e-12
    v, w = (d11 * d20 - d01 * d21) / q, (d00 * d21 - d01 * d20) / q
    r = BW[t[0]] * (1 - v - w) + BW[t[1]] * v + BW[t[2]] * w
    r = np.maximum(r, 0)
    return r / r.sum(), d


# ------------------------------------------------------------- modelling
def rings(rows, n=36, power=2.3):
    """closed shape through (centre, half width, half depth) rows, across the way it runs"""
    P, F = [], []
    for i, (c, a, b) in enumerate(rows):
        c = Vector(c)
        d = (Vector(rows[min(i + 1, len(rows) - 1)][0]) - Vector(rows[max(i - 1, 0)][0])).normalized()
        u = Vector((0, 0, 1)).cross(d) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        u.normalize()
        v = d.cross(u)
        for k in range(n):
            t = k / n * math.tau
            f = lambda q: math.copysign(abs(q) ** (2 / power), q)
            P.append(c + u * (a * f(math.cos(t))) + v * (b * f(math.sin(t))))
    for i in range(len(rows) - 1):
        for k in range(n):
            q = (k + 1) % n
            F.append((i * n + k, i * n + q, i * n + n + q, i * n + n + k))
    F.append(tuple(range(n))[::-1])
    F.append(tuple(range((len(rows) - 1) * n, len(rows) * n)))
    return P, F


def spline(rows, k=6):
    out = []
    A = [np.array([*c, a, b], float) for c, a, b in rows]
    for i in range(len(A) - 1):
        p0, p1, p2, p3 = A[max(i - 1, 0)], A[i], A[i + 1], A[min(i + 2, len(A) - 1)]
        for t in np.arange(k) / k:
            q = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
            out.append((tuple(q[:3]), q[3], q[4]))
    out.append(rows[-1])
    return out


def melt(solids, voxel, soft, tris):
    P, F = [], []
    for p, f in solids:
        F += [tuple(i + len(P) for i in q) for q in f]
        P += p
    me = bpy.data.meshes.new('m')
    me.from_pydata([tuple(p) for p in P], [], F)
    ob = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(ob)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    m = ob.modifiers.new('r', 'REMESH'); m.mode, m.voxel_size = 'VOXEL', voxel
    s = ob.modifiers.new('s', 'SMOOTH'); s.factor, s.iterations = 0.5, soft
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    e.calc_loop_triangles()
    P = np.array([v.co for v in e.vertices]); F = np.array([t.vertices for t in e.loop_triangles])
    ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    bpy.data.objects.remove(ob)
    c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    if (c * (P[F].mean(1) - P.mean(0))).sum() < 0:
        F = F[:, ::-1]
    return P, F, tris


def compact(P, F, *more):
    used = np.unique(F)
    m = np.full(len(P), -1); m[used] = np.arange(len(used))
    return (P[used], m[F], *(x[used] for x in more))


def cut(P, F, d):
    """keep where d(point) > 0, with a clean edge"""
    v = np.array([d(p) for p in P])
    P, out, mid = list(P), [], {}

    def at(a, b):
        k = (min(a, b), max(a, b))
        if k not in mid:
            t = v[a] / (v[a] - v[b])
            mid[k] = len(P); P.append(P[a] + (P[b] - P[a]) * t)
        return mid[k]
    for f in F:
        q = []
        for i in range(3):
            a, b = f[i], f[(i + 1) % 3]
            if v[a] > 0: q.append(a)
            if (v[a] > 0) != (v[b] > 0): q.append(at(a, b))
        for i in range(1, len(q) - 1): out.append((q[0], q[i], q[i + 1]))
    return compact(np.array(P), np.array(out))


def thin(P, F, tris):
    me = bpy.data.meshes.new('t'); me.from_pydata(P.tolist(), [], F.tolist())
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / len(F))
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    P, F = np.array([v.co for v in e.vertices]), np.array([t.vertices for t in e.loop_triangles])
    bpy.data.objects.remove(ob)
    return P, F


def hem(P, F, depth=0.02, thick=0.006):
    """turn every open edge in on itself, so cloth has a thickness"""
    e = {}
    for f in F:
        for i in range(3): e[(f[i], f[(i + 1) % 3])] = 1
    edge = [k for k in e if (k[1], k[0]) not in e]
    n = normals(P, F)
    vs = sorted({a for k in edge for a in k})
    # inward along the cloth: away from the edge, from the neighbouring faces
    into = {a: np.zeros(3) for a in vs}
    es = set(vs)
    for f in F:
        for i in f:
            if i in es: into[i] += P[f].mean(0) - P[i]
    ids, Q = {}, list(P)
    for a in vs:
        d = into[a] / max(1e-9, np.linalg.norm(into[a]))
        ids[a] = (len(Q), len(Q) + 1)
        Q += [P[a] - n[a] * thick, P[a] - n[a] * thick + d * depth]
    G = F.tolist()
    for a, b in edge:
        for u, v in (((a, b), (ids[a][0], ids[b][0])), ((ids[a][0], ids[b][0]), (ids[a][1], ids[b][1]))):
            G += [(u[1], u[0], v[0]), (u[1], v[0], v[1])]
    return np.array(Q), np.array(G), len(P)


def near(P, F, W, times):
    """even out weights over the cloth"""
    a = np.concatenate([F[:, 0], F[:, 1], F[:, 2], F[:, 1], F[:, 2], F[:, 0]])
    b = np.concatenate([F[:, 1], F[:, 2], F[:, 0], F[:, 0], F[:, 1], F[:, 2]])
    c = np.maximum(1, np.bincount(a, minlength=len(P)))[:, None]
    for _ in range(times):
        s = np.zeros_like(W); np.add.at(s, a, W[b]); W = 0.5 * W + 0.5 * s / c
    return W


def nz(p, f, s=0.0):
    return noise.noise(Vector((p[0] * f[0] + s, p[1] * f[1] - s, p[2] * f[2] + 2 * s)))


parts = []  # name, positions, faces, normals, uv, colour, weights


def add(name, P, F, W, uv, shade, nrm=None):
    parts.append(dict(name=name, P=P, F=F, n=normals(P, F) if nrm is None else nrm, uv=uv, c=np.clip(shade, 0, 1), W=W / W.sum(1, keepdims=True)))


SX = 0.212 - IN
# ---- the shirt: straight and loose, worn out, with a short boxy sleeve
SH, SZ, HEM = 1.455, -0.065, 0.845
trunk = rings(spline([((0, 0.78, -0.03), .183, .137), ((0, 0.9, -0.028), .18, .134), ((0, 1.05, -0.018), .172, .124), ((0, 1.2, -0.012), .176, .123),
                      ((0, 1.32, -0.016), .188, .129), ((0, 1.4, -0.03), .184, .12), ((0, 1.455, -0.042), .168, .108), ((0, 1.5, -0.047), .14, .092), ((0, 1.53, -0.042), .102, .08), ((0, 1.56, -0.034), .076, .07), ((0, 1.6, -0.028), .066, .062)]), 44, 2.4)
sleeve = lambda s: rings(spline([((0.08 * s, 1.43, -0.05), .055, .07), ((0.15 * s, 1.43, -0.058), .06, .073), ((SX * s, 1.434, SZ), .064, .07), ((0.27 * s, 1.44, -0.069), .067, .069), ((0.36 * s, 1.444, -0.07), .072, .072), ((0.46 * s, 1.444, -0.07), .076, .075)]), 26, 2.1)
P, F, _ = melt([trunk, sleeve(1), sleeve(-1)], 0.0105, 7, 0)


def drape(P, F):
    n = normals(P, F)
    d = np.zeros(len(P))
    for i, p in enumerate(P):
        x, y, z = p
        ax = abs(x)
        arm = float(smooth(ax, SX - 0.03, SX + 0.05) * smooth(y, 1.3, 1.36))
        low = float(1 - smooth(y, 0.95, 1.3))
        # long soft folds falling from the chest and the shoulder blades, more towards the hem
        a = math.atan2(x, z + 0.02)
        f = 0.0075 * (0.35 + 0.65 * low) * nz((math.sin(a) * 1.5, y * 0.35, math.cos(a) * 1.5), (2.2, 2.0, 2.2), 3.1)
        # slack that gathers at the waist and slants to the side seams
        f += 0.0045 * math.exp(-((y - 1.08) / 0.1) ** 2) * math.sin(y * 62 + 9 * ax + 3 * nz(p, (5, 3, 5))) * float(smooth(ax, 0.05, 0.17))
        # drag lines from the armpit
        q = math.hypot((ax - SX) * 1.0, (y - 1.37) * 1.3)
        f += 0.005 * math.exp(-(q / 0.085) ** 2) * math.sin(70 * (ax - 0.6 * y) + 2 * nz(p, (8, 8, 8)))
        f = f * (1 - arm) + arm * (0.0042 * math.sin(ax * 44 + 1.6 * math.sin(2.2 * math.atan2(z - SZ, y - SH)) + 4 * nz(p, (6, 4, 4), 7)) * float(smooth(ax, 0.2, 0.26)) + 0.003 * nz(p, (12, 12, 12), 2))
        d[i] = f + 0.0012 * nz(p, (26, 20, 26), 5)
    return P + n * d[:, None], d


P, fold = drape(P, F)


def clear(P, gap, low=1.24):
    """nowhere nearer to the skin than this"""
    for i, p in enumerate(P):
        if p[1] < low: continue
        c, nn, _, d = tree.find_nearest(Vector(p))
        side = (Vector(p) - c).dot(nn)
        if d < 0.05 and side < gap: P[i] = np.array(Vector(p) + nn * (gap - side))
    return P


P = near(P, F, clear(P, 0.009), 2)
P = clear(P, 0.007)
P, F = cut(P, F, lambda p: p[1] - HEM - 0.012 * abs(p[2]) / 0.13)
P, F = cut(P, F, lambda p: 0.385 - abs(p[0]))
# the neck: round at the back, open to a V in front
VEE = 1.385
NAPE = 1.556  # top of the cloth behind


def neck(p):
    x, y, z = p
    back = NAPE - 0.03 * float(smooth(z, -0.09, 0.04)) - y + max(0, abs(x) - 0.12)
    front = max(abs(x) - 0.056 * max(0, (y - VEE) / 0.12) ** 0.85, (0.005 - z) * 3, VEE - y)
    return min(back, front)


P, F = cut(P, F, neck)
P, F = thin(P, F, 9000)
top = (P.copy(), F.copy())
P, F, outer = hem(P, F, 0.016, 0.004)


def shirt_weights(P, F):
    W = np.zeros((len(P), len(bone)))
    pel, tl, tr = bone['pelvis'], bone['thigh_l'], bone['thigh_r']
    for i, p in enumerate(P):
        w, _ = on_body(p)
        w = w.copy()
        for h, to in (('neck_01', 'spine_03'), ('Head', 'spine_03'), ('lowerarm_l', 'upperarm_l'), ('lowerarm_r', 'upperarm_r')):
            w[bone[to]] += w[bone[h]]; w[bone[h]] = 0
        # below the belt it hangs from the hips and only partly follows the legs
        if p[1] < 1.0:
            # (as closely as the trousers do in front and at the sides, or a lifted knee comes through)
            k = lerp(0.25, 0.0, float(smooth(p[2], -0.17, -0.12)))
            side = smooth(p[0], -0.05, 0.05)
            leg = w[tl] + w[tr]
            w[pel] += leg * k; w[tl] = leg * (1 - k) * side; w[tr] = leg * (1 - k) * (1 - side)
        W[i] = w
    return near(P, F, W, 9)


def cloth_uv(P, F, W, shade, n):
    """round the body and round each sleeve, split at the armhole"""
    mid = P[F].mean(1)
    arm = (abs(mid[:, 0]) > SX + 0.012) & (mid[:, 1] > 1.32)
    new, key, G, uv = [], {}, [], []
    for f, a, m in zip(F, arm, mid):
        g = []
        for v in f:
            x, y, z = P[v]
            if a:
                t = math.atan2(z - SZ, y - SH + 0.01); s = 1 if m[0] > 0 else -1
                mt = math.atan2(m[2] - SZ, m[1] - SH + 0.01)
                t += math.tau * round((mt - t) / math.tau)
                q = (t * 0.08 + 3 * s, abs(x)); k = (v, 1, round(mt - t, 0) if abs(mt - t) > 3 else 0, round(t, 2))
            else:
                t = math.atan2(x, z + 0.03); mt = math.atan2(m[0], m[2] + 0.03)
                t += math.tau * round((mt - t) / math.tau)
                q = (t * 0.16, y); k = (v, 0, round(t, 2))
            if k not in key:
                key[k] = len(new); new.append(v); uv.append(q)
            g.append(key[k])
        G.append(g)
    new = np.array(new)
    return P[new], np.array(G), W[new], np.array(uv), shade[new], n[new]


def ao(P, F, extra=0):
    """hollows darker: how far each point sits below its neighbourhood"""
    n = normals(P, F)
    s = near(P, F, P.copy(), 6)
    h = ((P - s) * n).sum(1)
    return np.clip(0.9 + h * 55, 0.55, 1.0)


sh = ao(P, F)
sh[outer:] = 0.3
W = shirt_weights(P, F)
SHIRT_W, shirt_at = W, KDTree(len(P))  # for the trousers, which move with it where they are under it
for i, p in enumerate(P): shirt_at.insert(p, i)
shirt_at.balance()
Q = cloth_uv(P, F, W, sh, normals(P, F))
add('Shirt', Q[0], Q[1], Q[2], Q[3], Q[4], Q[5])
stree = BVHTree.FromPolygons([Vector(p) for p in top[0]], top[1].tolist())


def strip(name, grid, both=True, th=0.003, shade=1.0, weights=None, uvscale=1.0):
    """a patch of cloth given as rows of points, with a little thickness"""
    r, c = len(grid), len(grid[0])
    P = np.array([p for row in grid for p in row], float)
    F = []
    for i in range(r - 1):
        for k in range(c - 1):
            a = i * c + k
            F += [(a, a + 1, a + c + 1), (a, a + c + 1, a + c)]
    F = np.array(F)
    n = normals(P, F)
    Pb = P - n * th
    rim = [k for k in range(c)] + [i * c + c - 1 for i in range(1, r)] + [(r - 1) * c + k for k in range(c - 2, -1, -1)] + [i * c for i in range(r - 2, 0, -1)]
    G = F.tolist() + (F[:, ::-1] + len(P)).tolist()
    for a, b in zip(rim, rim[1:] + rim[:1]):
        G += [(b, a, a + len(P)), (b, a + len(P), b + len(P))]
    PP = np.concatenate([P, Pb]); G = np.array(G)
    W = shirt_weights(PP, G) if weights is None else weights(PP, G)
    uv = np.array([(k * 0.02 * uvscale + 5, i * 0.02 * uvscale) for i in range(r) for k in range(c)] * 2)
    s = np.full(len(PP), shade); s[len(P):] *= 0.55
    add(name, PP, G, W, uv, s)


def drop(p, d, off):
    h = stree.ray_cast(Vector(p), Vector(d))
    return None if h[0] is None else np.array(h[0]) - np.array(Vector(d).normalized()) * off


def edge(out):
    y = NAPE - 0.002 - 0.03 * float(smooth(-0.042 + out[2] * 0.075, -0.09, 0.04))
    h = stree.ray_cast(Vector((0, y - 0.004, -0.042)), Vector(out))
    r = h[3] if h[0] is not None and h[3] < 0.12 else 0.085
    return np.array([0, y, -0.042]) + out * r


# the open collar: a band that stands at the nape and lies flat on the chest
for s in (1, -1):
    g = []
    for i in range(23):
        t = i / 22  # nape .. point of the V
        if t < 0.62:
            a = -math.pi / 2 + (t / 0.62) * math.pi * 0.86
            out = np.array([math.cos(a) * s, 0, math.sin(a)])
            q = edge(out)
        else:
            u = (t - 0.62) / 0.38
            a = -math.pi / 2 + math.pi * 0.86
            q0 = edge(np.array([math.cos(a) * s, 0, math.sin(a)]))
            q1 = np.array([0.004 * s, VEE, 0.12])
            q = q0 + (q1 - q0) * u
            out = np.array([0.9 * s, 0.1, 0.45])
        out = out / np.linalg.norm(out)
        wide = 0.05 + 0.022 * math.exp(-((t - 0.6) / 0.1) ** 2) - 0.03 * max(0, (t - 0.72) / 0.28)
        row = []
        for k in range(6):
            v = k / 5
            if t < 0.5:
                p = q + out * (0.006 + 0.03 * v) + np.array([0, 0.014 * math.sin(min(1, v * 2.2) * math.pi / 2) - 0.046 * v ** 1.3, 0])
            else:
                p = q + out * (wide * v) + np.array([0, -0.012 * v, 0])
            near_, nn, _, _ = stree.find_nearest(Vector(p))
            lift = 0.006 + 0.004 * math.sin(v * math.pi)
            side = (Vector(p) - near_).dot(nn)
            if t >= 0.42 or side < lift:
                k2 = float(smooth(t, 0.3, 0.5))
                target = np.array(near_ + nn * lift)
                p = p + (target - p) * max(k2, 1.0 if side < lift else 0)
            row.append(p)
        g.append(row)
    if s > 0: g = [r[::-1] for r in g]
    strip('Shirt', g, th=0.0025, shade=0.97)

# button band and buttons, breast pocket
def front(x, y, off):
    p = drop((x, y, 0.4), (0, 0, -1), off)
    if p is None:
        c, nn, _, _ = stree.find_nearest(Vector((x, y, 0.12)))
        p = np.array(c + nn * off)
    return p


ys = np.linspace(HEM + 0.014, VEE - 0.008, 26)
strip('Shirt', [[front(x, y, 0.0035) for x in (-0.004, 0.006, 0.017, 0.028)] for y in ys], th=0.003, shade=0.95)
strip('Shirt', [[front(x, y, 0.004) for x in np.linspace(0.062, 0.152, 7)] for y in np.linspace(1.2, 1.315, 8)], th=0.003, shade=0.96)


def disc(c, r, d, rgb):
    c = np.array(c)
    P = [c + np.array([0, 0, d])] + [c + np.array([math.cos(a) * r, math.sin(a) * r, d * 0.8]) for a in np.arange(9) / 9 * math.tau] + [c + np.array([math.cos(a) * r, math.sin(a) * r, 0]) for a in np.arange(9) / 9 * math.tau]
    F = [(0, 1 + k, 1 + (k + 1) % 9) for k in range(9)]
    for k in range(9):
        a, b = 1 + k, 1 + (k + 1) % 9
        F += [(a, a + 9, b + 9), (a, b + 9, b)]
    P, F = np.array(P), np.array(F)
    add('Trim', P, F, shirt_weights(P, F), np.zeros((len(P), 2)), np.full((len(P)), rgb))


for y in np.linspace(HEM + 0.07, VEE - 0.02, 5): disc(front(0.012, y, 0.006), 0.0055, 0.0022, 0.92)

# ---- cargo trousers
LX, LZ, CUFF = 0.114, -0.04, 0.052
hips = rings(spline([((0, 1.06, -0.024), .152, .112), ((0, 0.98, -0.03), .163, .117), ((0, 0.9, -0.034), .172, .123), ((0, 0.83, -0.036), .172, .118), ((0, 0.8, -0.036), .165, .108)]), 40, 2.5)
legs = [rings(spline([((0.088 * s, 0.9, -0.036), .085, .108), ((0.095 * s, 0.8, -0.036), .088, .103), ((0.108 * s, 0.66, -0.036), .084, .094), ((LX * s, 0.52, -0.034), .076, .084), ((LX * s, 0.32, -0.048), .071, .08), ((LX * s, 0.14, -0.064), .07, .084), ((LX * s, 0.02, -0.068), .074, .094)]), 30, 2.15) for s in (1, -1)]
P, F, _ = melt([hips, *legs], 0.0105, 6, 0)
n = normals(P, F)
d = np.zeros(len(P))
for i, p in enumerate(P):
    x, y, z = p
    s = 1 if x > 0 else -1
    a = math.atan2(x - LX * s, z - LZ)
    # stacked at the ankle, creased behind the knee, whiskers at the hips
    f = 0.0062 * math.exp(-((y - 0.12) / 0.085) ** 2) * math.sin(y * 105 + 1.5 * math.sin(a + s) + 3 * nz(p, (7, 3, 7), s))
    f += 0.005 * math.exp(-((y - 0.53) / 0.09) ** 2) * math.sin(y * 72 + 1.7 * a * s + 3 * nz(p, (6, 3, 6), s)) * (0.4 + 0.6 * (z < LZ))
    f += 0.0046 * math.exp(-((y - 0.86) / 0.07) ** 2) * math.sin(60 * (y + 0.6 * abs(x)) + 2 * nz(p, (6, 6, 6)))
    f += 0.007 * nz(p, (5, 2.2, 5), 9 * s) * float(1 - smooth(y, 0.75, 0.95)) + 0.0014 * nz(p, (22, 18, 22), 4)
    f -= 0.013 * float(smooth(y, 0.82, 0.86))  # under the shirt
    d[i] = f
P = P + n * d[:, None]
P, F = cut(P, F, lambda p: p[1] - CUFF + 0.018 * float(smooth(-p[2], 0.02, 0.12)))
P, F = cut(P, F, lambda p: 0.895 - p[1])  # the rest is never seen, and would come through the shirt when he runs
P, F = thin(P, F, 8000)
ltree = BVHTree.FromPolygons([Vector(p) for p in P], F.tolist())


def leg_weights(P, F, times=7):
    W = np.zeros((len(P), len(bone)))
    for i, p in enumerate(P):
        q = np.array(p, float)
        if q[1] < 0.13: q[1] = 0.13  # cuffs follow the shin, not the shoe
        w, _ = on_body(q)
        w = w.copy()
        for k in ('l', 'r'):
            for b in ('foot_', 'ball_', 'ball_leaf_'):
                w[bone['calf_' + k]] += w[bone[b + k]]; w[bone[b + k]] = 0
        side = float(smooth(p[0], -0.03, 0.03))
        for b in ('thigh_', 'calf_'):
            t = w[bone[b + 'l']] + w[bone[b + 'r']]
            w[bone[b + 'l']], w[bone[b + 'r']] = t * side, t * (1 - side)
        W[i] = w
    W = near(P, F, W, times)
    for i, p in enumerate(P):
        k = float(smooth(p[1], 0.79, 0.845))
        if k:
            got = shirt_at.find_n(p, 4); g = np.array([1 / (d + 0.004) for _, _, d in got])
            W[i] = W[i] * (1 - k) + k * (SHIRT_W[[j for _, j, _ in got]] * (g / g.sum())[:, None]).sum(0)
    return W


P, F, outer = hem(P, F, 0.02, 0.005)
sh = ao(P, F); sh[outer:] = 0.3
uv = np.stack([np.arctan2(P[:, 0] - np.sign(P[:, 0]) * LX, P[:, 2] - LZ) * 0.08, P[:, 1]], 1)
add('Trousers', P, F, leg_weights(P, F), uv, sh)


def outside(s, y, z, off):
    h = ltree.ray_cast(Vector((0.5 * s, y, z)), Vector((-s, 0, 0)))
    return np.array(h[0]) + np.array([off * s, 0, 0])


# thigh pockets with a flap
for s in (1, -1):
    puff = lambda u, v: 0.004 + 0.011 * (math.sin(math.pi * u) * math.sin(math.pi * v)) ** 0.5
    g = [[outside(s, 0.57 + 0.15 * v, -0.115 + 0.13 * u, puff(u, v)) for u in np.linspace(0, 1, 8)] for v in np.linspace(0, 1, 9)]
    f = [[outside(s, 0.683 + 0.05 * v, -0.119 + 0.138 * u, 0.0135 - 0.006 * v) for u in np.linspace(0, 1, 8)] for v in np.linspace(0, 1, 4)]
    for q, c in ((g, 0.93), (f, 1.0)):
        strip('Trousers', [r[::-1] for r in q] if s > 0 else q, th=0.004, shade=c, weights=lambda P, F: leg_weights(P, F, 3))

# ---- sneakers
foot = BP[(BP[:, 1] < 0.1) & (BP[:, 0] > 0)]
fz0, fz1 = foot[:, 2].min(), foot[:, 2].max()
FX = 0.114
print('foot', fz0, fz1, foot[:, 0].min(), foot[:, 0].max())


def last(y, g, s, t1=1.0, n=36, rise=0.0):
    """outline of a foot at height y"""
    r = []
    for k in range(n):
        q = k / n * math.tau
        t = 0.5 - 0.5 * math.cos(q)
        z = lerp(fz0 - g, fz1 + g, t * t1)
        w = (0.034 + 0.013 * float(smooth(t * t1, 0.3, 0.72))) * max(0, 1 - abs(2 * t - 1) ** 3.0) ** 0.5 + g * abs(math.sin(q))
        toe = rise * float(smooth(t * t1, 0.72, 1.0))
        r.append((s * (FX + 0.006 * float(smooth(t * t1, .35, .8)) + (w if q < math.pi else -w)), y + toe, z))
    return r


def loops(R, cap=True):
    n = len(R[0]); P = [p for r in R for p in r]; F = []
    for i in range(len(R) - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            F += [(a, b, b + n), (a, b + n, a + n)]
    for i, top_ in ((0, 0), (len(R) - 1, 1)):
        c = len(P); P.append(tuple(np.mean(R[i], 0)))
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            F.append((a, b, c) if top_ else (b, a, c))
    P, F = np.array(P), np.array(F)
    c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    if (c * (P[F].mean(1) - P.mean(0))).sum() < 0: F = F[:, ::-1]
    return P, F


def foot_weights(P, F):
    W = np.zeros((len(P), len(bone)))
    for i, p in enumerate(P):
        k = 'l' if p[0] > 0 else 'r'
        b = float(smooth(p[2], 0.03, 0.085)); c = float(smooth(p[1], 0.1, 0.15)) * 0.5
        W[i, bone['ball_' + k]] = b * (1 - c); W[i, bone['foot_' + k]] = (1 - b) * (1 - c); W[i, bone['calf_' + k]] = c
    return W


for s in (1, -1):
    up = [last(0.026, 0.007, s, rise=0.006), last(0.04, 0.007, s, rise=0.006), last(0.054, 0.002, s, 0.985, rise=0.005), last(0.068, -0.004, s, 0.92, rise=0.002), last(0.082, -0.004, s, 0.78), last(0.096, -0.002, s, 0.62), last(0.11, 0.001, s, 0.53), last(0.12, 0.002, s, 0.49)]
    P, F = loops(up)
    add('Shoes', P, F, foot_weights(P, F), P[:, [0, 2]], np.full(len(P), 1.0))
    so = [last(0.0, 0.004, s, rise=0.012), last(0.006, 0.011, s, rise=0.01), last(0.02, 0.012, s, rise=0.007), last(0.03, 0.0105, s, rise=0.006), last(0.031, 0.006, s, rise=0.006)]
    P, F = loops(so)
    add('Soles', P, F, foot_weights(P, F), P[:, [0, 2]], np.full(len(P), 1.0))
    # laces across the tongue
    ut = BVHTree.FromPolygons([Vector(p) for p in loops(up)[0]], loops(up)[1].tolist())
    for z in np.linspace(0.028, 0.088, 5):
        row = []
        for x in np.linspace(-0.02, 0.02, 6):
            q = []
            for dz in (-0.0035, 0, 0.0035):
                h = ut.ray_cast(Vector((s * FX + x, 0.3, z + dz + x * 0.12)), Vector((0, -1, 0)))
                q.append(np.array(h[0]) + np.array([0, 0.003 if dz else 0.0045, 0]))
            row.append(q)
        strip('Soles', [r for r in row], th=0.002, weights=foot_weights)

# ------------------------------------------------------------- skin that shows
mid = BP[BF].mean(1)
ax = abs(mid[:, 0])
covered = (ax < 0.36) & ~((ax < 0.095) & (mid[:, 1] > 1.34) & (mid[:, 2] > -0.03)) & ~((ax < 0.15) & (mid[:, 1] > 1.47))
hide = covered | (mid[:, 1] < 1.2)
BFk = BF[~hide]
# what is under the cloth's edge stays under it
for i in np.unique(BFk):
    p = BP[i]
    if p[1] < 1.56 and abs(p[0]) < 0.17:
        c, nn, _, dd = stree.find_nearest(Vector(p))
        side = (Vector(p) - c).dot(nn)
        inside = p[1] < NAPE - 0.006 - 0.03 * float(smooth(p[2], -0.09, 0.04)) and (p[2] < 0 or abs(p[0]) > 0.056 * max(0, (p[1] - VEE) / 0.12) ** 0.85 + 0.006)
        if inside and side > -0.005 and dd < 0.035: BP[i] = np.array(Vector(p) - nn * (side + 0.005))

# ------------------------------------------------------------- pictures


def load(path):
    im = bpy.data.images.load(os.path.abspath(os.path.join(MH, path))); im.colorspace_settings.name = 'Non-Color'
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)  # bottom row first, as uv


def webp(a, quality, alpha=False):
    h, w = a.shape[:2]
    im = bpy.data.images.new('o', w, h, alpha=True, float_buffer=False); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.clip(a, 0, 1).astype(np.float32).ravel())
    im.file_format = 'WEBP'; q = os.path.join(bpy.app.tempdir, 'o.webp'); im.save(filepath=q, quality=quality)
    return open(q, 'rb').read()


def half(a):
    h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
    a = a[:h, :w]; return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


light, dark = load('skins/young_caucasian_male/young_lightskinned_male_diffuse.png'), load('skins/young_african_male/young_darkskinned_male_diffuse.png')
SKIN = light.copy()
SKIN[..., :3] = (light[..., :3] ** 1.15 * 0.6 + dark[..., :3] * 0.4) * np.array([1.0, 0.97, 0.93])
SKIN[..., 3] = 1
SZ_ = SKIN.shape[0]


def skin_uv(p):
    c, _, i, _ = tree0.find_nearest(Vector(p)); t = BF[i]
    a, b, e = (Vector(P0[q]) for q in t); v0, v1, v2 = b - a, e - a, c - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1); q = d00 * d11 - d01 * d01 or 1e-12
    v, w = (d11 * d20 - d01 * d21) / q, (d00 * d21 - d01 * d20) / q
    return BUV[t[0]] * (1 - v - w) + BUV[t[1]] * v + BUV[t[2]] * w


# the eyebrows are painted on
P0 = man.P[SRCV]; tree0 = tree
bp, bt, bf = man.piece('eyebrows/eyebrow001', 'eyebrow001'); bi, bu, bg = triangles(bp, bt, bf); brow = load('eyebrows/eyebrow001/eyebrow001.png')
at = np.array([skin_uv(p) for p in bp[bi]]) * SZ_
for t in bg:
    a, b, c = at[t]; x0, y0 = np.floor(np.min(at[t], 0)).astype(int); x1, y1 = np.ceil(np.max(at[t], 0)).astype(int)
    if x1 - x0 > 400 or y1 - y0 > 400: continue
    X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(d) < 1e-9: continue
    v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
    ok = (v >= 0) & (w >= 0) & (v + w <= 1)
    if not ok.any(): continue
    u = bu[t[0]] * (1 - v - w)[ok][:, None] + bu[t[1]] * v[ok][:, None] + bu[t[2]] * w[ok][:, None]
    A = brow[np.clip((u[:, 1] * brow.shape[0]).astype(int), 0, brow.shape[0] - 1), np.clip((u[:, 0] * brow.shape[1]).astype(int), 0, brow.shape[1] - 1), 3][:, None]; A = 1 - (1 - A) ** 1.9
    SKIN[Y[ok], X[ok], :3] = SKIN[Y[ok], X[ok], :3] * (1 - A) + np.array([0.07, 0.05, 0.04]) * A

# a day's stubble: over the lip, down the sides and under the jaw
lips = np.zeros(len(man.P))
for b, l in man.mh.items():
    if b.startswith('oris'):
        for i, w in l: lips[i] += w
face = np.array([i for i in range(len(man.P)) if lips[i] > 0.6])
mc = man.P[face].mean(0); mw = abs(man.P[face, 0]).max()
print('mouth', mc, mw)
px, py, pz = P0[:, 0], P0[:, 1], P0[:, 2]
ear = -0.03  # where the ears are, front to back
line = lerp(mc[1] + 0.016, mc[1] + 0.05, smooth(mc[2] - pz, 0.035, 0.09))  # the upper edge, from the lip to the sideburns
BEARD = (1 - smooth(py, line - 0.004, line + 0.007)) * smooth(py, 1.56, 1.59) * smooth(pz, ear + 0.0, ear + 0.025)
BEARD *= 0.55 + 0.45 * np.maximum(1 - smooth(abs(px), 0.024, 0.04), 1 - smooth(py, mc[1] - 0.03, mc[1] - 0.012))
BEARD *= smooth(np.hypot((px - 0) / 0.027, (py - mc[1]) / 0.0095), 0.9, 1.2)
LIPS = lips[SRCV] * (P0[:, 2] > 0.06) * (abs(px) < 0.04)
rnd = np.random.default_rng(4).random((SZ_, SZ_)); rnd = 0.55 + 0.9 * (rnd * 0.6 + np.roll(rnd, 1, 0) * 0.4)
for t in BF[(np.maximum(BEARD, LIPS)[BF].max(1) > 0.01)]:
    a, b, c = BUV[t] * SZ_; lo_, hi_ = np.floor(np.min((a, b, c), 0)).astype(int), np.ceil(np.max((a, b, c), 0)).astype(int)
    X, Y = np.meshgrid(np.arange(lo_[0], hi_[0] + 1), np.arange(lo_[1], hi_[1] + 1)); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(d) < 1e-9: continue
    v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
    ok = (v >= 0) & (w > 0) & (v + w < 1)
    if not ok.any(): continue
    A = ((BEARD[t[0]] * (1 - v - w) + BEARD[t[1]] * v + BEARD[t[2]] * w)[ok] * 0.3 * rnd[Y[ok], X[ok]])[:, None]
    L = np.clip(LIPS[t[0]] * (1 - v - w) + LIPS[t[1]] * v + LIPS[t[2]] * w, 0, 1)[ok][:, None]
    c0 = SKIN[Y[ok], X[ok], :3]; c0 = c0 * (1 - L + L * np.array([0.88, 0.9, 0.84]))
    SKIN[Y[ok], X[ok], :3] = c0 * (1 - A) + np.array([0.1, 0.075, 0.065]) * A

# only the bits of skin that show, packed closely
group = np.arange(len(BP))


def find(i):
    while group[i] != i: group[i] = group[group[i]]; i = group[i]
    return i


for f in BFk:
    a = find(f[0])
    for q in f[1:]: group[find(q)] = a
used = np.unique(BFk)
G = np.array([find(i) for i in used]); boxes = []
for g in np.unique(G):
    q = BUV[used[G == g]] * SZ_; lo, hi = np.floor(q.min(0)).astype(int) - 4, np.ceil(q.max(0)).astype(int) + 5
    boxes.append((g, np.maximum(lo, 0), np.minimum(hi, SZ_)))
boxes.sort(key=lambda b: -(b[2] - b[1])[1])
AW, x, y, row, where = 1536, 0, 0, 0, {}
for g, lo, hi in boxes:
    w, h = hi - lo
    if x + w > AW: x, y, row = 0, y + row, 0
    where[g] = (lo, hi, x, y); x += w; row = max(row, h)
AH = math.ceil((y + row) / 64) * 64
sheet = np.ones((AH, AW, 4), np.float32); sheet[..., :3] = SKIN[..., :3].mean((0, 1))
for lo, hi, x, y in where.values(): sheet[y:y + hi[1] - lo[1], x:x + hi[0] - lo[0]] = SKIN[lo[1]:hi[1], lo[0]:hi[0]]
print('skin picture', AW, AH, [(tuple(hi - lo)) for _, lo, hi in boxes][:12])
uv = np.array([(BUV[i] * SZ_ - where[g][0] + where[g][2:]) / (AW, AH) for i, g in zip(used, G)])

pictures = []  # name, picture, how see-through, both sides, roughness
meshes = []    # node, positions, faces, normals, uv, weights


def head(P):
    w = np.zeros((len(P), len(bone))); w[:, bone['Head']] = 1
    return w


m = np.full(len(BP), -1); m[used] = np.arange(len(used))
NN = normals(BP, BF)
pictures.append(('MI_Skin', webp(sheet, 86), None, False, .66)); meshes.append(('SuperHero_Male', BP[used], m[BFk], NN[used], uv, BW[used]))
for node, folder, name in (('Eyes', 'eyes/low-poly', 'low-poly'), ('Hair', 'hair/short02', 'short02'), ('Eyelashes', 'eyelashes/eyelashes01', 'eyelashes01')):
    p, t, f = man.piece(folder, name); i, u, g = triangles(p, t, f); p = p[i]
    if node == 'Eyes':
        pic = half(load('eyes/materials/brown_eye.png')); pic[..., :3] *= 0.92; pic[..., 3] = 1; pictures.append(('MI_Eyes', webp(pic, 84), None, False, .55))
    elif node == 'Hair':
        pic = half(load('hair/short02/short02_diffuse.png')); l = pic[..., :3].mean(2, keepdims=True); l = np.clip((l - l.mean()) * 5.5 + 0.42, 0.06, 1); pic[..., :3] = l
        pictures.append(('MI_Hair', webp(pic, 84, True), 0.4, True, .78))
    else:
        pic = load('eyelashes/eyelashes01/eyelashes01.png'); pic[..., :3] = 0.03
        while pic.shape[0] > 256: pic = half(pic)
        pictures.append(('MI_Lashes', webp(pic, 80, True), 0.3, True, .8))
    meshes.append((node, p, g, normals(p, g), u, head(p)))

# ------------------------------------------------------------- write it all back
blob, views, accs = bytearray(), [], []
old_views, old_accs = J['bufferViews'], J['accessors']


def view(b, target=None):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})})
    blob.extend(b)
    return len(views) - 1


def put(a, kind, target=None, norm=False):
    a = np.ascontiguousarray(a)
    ct = {np.dtype(v): k for k, v in T.items()}[a.dtype]
    A = {'bufferView': view(a.tobytes(), target), 'componentType': ct, 'count': len(a), 'type': kind}
    if norm: A['normalized'] = True
    if kind == 'VEC3' and target: A['min'], A['max'] = a.min(0).tolist(), a.max(0).tolist()
    accs.append(A)
    return len(accs) - 1


same = {}


def keep(i, kind=None):
    if i not in same:
        a = read(i); same[i] = put(a, old_accs[i]['type'])
        for k in ('min', 'max', 'normalized'):
            if k in old_accs[i]: accs[same[i]][k] = old_accs[i][k]
    return same[i]


for a in J['animations']:
    for s in a['samplers']: s['input'], s['output'] = keep(s['input']), keep(s['output'])
for s in J['skins']:
    I = read(s['inverseBindMatrices']).reshape(-1, 4, 4).copy()
    for k, q in enumerate(s['joints']):
        # the mesh's own place in the skeleton's space stays; only what moved is put right
        S = np.eye(4); S[:3, 3] = OLD[q][:3, 3] - W0[q][:3, 3]; I[k] = (I[k].T @ S).T
    s['inverseBindMatrices'] = put(I.reshape(-1, 16).astype(np.float32), 'MAT4')


def prim(P, F, n, uv, col, J4, W4, mat):
    f = np.float32
    a = {'POSITION': put(P.astype(f), 'VEC3', 34962), 'NORMAL': put(n.astype(f), 'VEC3', 34962), 'TEXCOORD_0': put(uv.astype(f), 'VEC2', 34962), 'JOINTS_0': put(J4.astype(np.uint8), 'VEC4', 34962), 'WEIGHTS_0': put(W4.astype(f), 'VEC4', 34962)}
    if col is not None: a['COLOR_0'] = put(col.astype(np.uint8), 'VEC4', 34962, True)
    return {'attributes': a, 'indices': put(F.astype(np.uint16).reshape(-1, 1), 'SCALAR', 34963), 'material': mat}


J['meshes'], J['materials'], J['textures'], J['images'] = [], [], [], []
J['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
J['extensionsUsed'] = J['extensionsRequired'] = ['EXT_texture_webp']
for old, new in (('Hair_SimpleParted', 'Hair'), ('Eyebrows', 'Eyelashes')): J['nodes'][names.index(old)]['name'] = new; names[names.index(old)] = new
for (name, pic, mask, both, rough), (node, P, F, n, uv, W) in zip(pictures, meshes):
    J4 = np.argsort(-W, 1)[:, :4]; W4 = np.take_along_axis(W, J4, 1); W4 /= W4.sum(1, keepdims=True); J4 = np.where(W4 > 0, J4, 0)
    J['images'].append({'mimeType': 'image/webp', 'bufferView': view(pic)})
    J['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(J['images']) - 1}}})
    J['materials'].append({'name': name, 'doubleSided': both, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': rough, 'baseColorTexture': {'index': len(J['textures']) - 1}}, **({'alphaMode': 'MASK', 'alphaCutoff': mask} if mask else {})})
    J['meshes'].append({'name': node, 'primitives': [prim(P, F, n, np.stack([uv[:, 0], 1 - uv[:, 1]], 1), None, J4, W4, len(J['materials']) - 1)]})
    J['nodes'][names.index(node)]['mesh'] = len(J['meshes']) - 1
    print(node, len(P), 'points', len(F), 'triangles', len(pic) // 1024, 'KB')
arm = next(n for n in J['nodes'] if names.index('SuperHero_Male') in n.get('children', []))
for name in ('Shirt', 'Trousers', 'Shoes', 'Soles', 'Trim'):
    ps = [p for p in parts if p['name'] == name]
    P = np.concatenate([p['P'] for p in ps]); off = np.cumsum([0] + [len(p['P']) for p in ps])
    F = np.concatenate([p['F'] + o for p, o in zip(ps, off)]); W = np.concatenate([p['W'] for p in ps])
    J4 = np.argsort(-W, 1)[:, :4]; W4 = np.take_along_axis(W, J4, 1); W4 /= W4.sum(1, keepdims=True); J4 = np.where(W4 > 0, J4, 0)
    c = np.concatenate([p['c'] for p in ps]); c = np.stack([c, c, c, np.ones(len(c))], 1) * 255
    J['materials'].append({'name': 'MI_' + name, 'doubleSided': name == 'Shirt', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.85}})
    J['meshes'].append({'name': name, 'primitives': [prim(P, F, np.concatenate([p['n'] for p in ps]), np.concatenate([p['uv'] for p in ps]), c, J4, W4, len(J['materials']) - 1)]})
    J['nodes'].append({'name': name, 'mesh': len(J['meshes']) - 1, 'skin': 0}); arm['children'].append(len(J['nodes']) - 1)
    print(name, len(P), 'points', len(F), 'triangles')
while len(blob) % 4: blob.append(0)
J['bufferViews'], J['accessors'], J['buffers'] = views, accs, [{'byteLength': len(blob)}]
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(OUT, 'wb').write(struct.pack('<III', 0x46546c67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4e4f534a) + js + struct.pack('<II', len(blob), 0x4e4942) + blob)
