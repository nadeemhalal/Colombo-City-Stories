"""An ordinary man from the MakeHuman base mesh (CC0), stood in the T-pose of the game's skeleton.

Used by hero.py. Reads data/raw/makehuman (see README.md): base.obj, the shapes ("targets"), bone weights, and the
separate pieces that sit on the body (eyes, brows, lashes, hair). y up, metres, facing +z.
"""
import json, math, os
import numpy as np

MACRO = 'targets/macrodetails/'


def obj(path):
    V, T, F, G, g = [], [], [], [], ''
    for l in open(path, encoding='utf8', errors='replace'):
        q = l.split()
        if not q: continue
        if q[0] == 'v': V.append([float(x) for x in q[1:4]])
        elif q[0] == 'vt': T.append([float(x) for x in q[1:3]])
        elif q[0] == 'g': g = q[1]
        elif q[0] == 'f':
            F.append([tuple(int(x) - 1 for x in p.split('/')[:2]) for p in q[1:]]); G.append(g)
    return np.array(V), np.array(T), F, G


def target(root, name, V, w):
    for l in open(os.path.join(root, name)):
        q = l.split()
        if len(q) == 4 and q[0][0] != '#': V[int(q[0])] += w * np.array([float(x) for x in q[1:]])


SIDE = {'L': '_l', 'R': '_r'}


def bone_of(n):
    """MakeHuman's bone → the game's"""
    b, _, s = n.partition('.')
    s = SIDE.get(s, '')
    if b in ('root', 'pelvis', 'spine05'): return 'pelvis'
    if b == 'spine04': return 'spine_01'
    if b == 'spine03': return 'spine_02'
    if b in ('spine02', 'spine01', 'breast'): return 'spine_03'
    if b in ('neck01', 'neck02'): return 'neck_01'
    if b in ('clavicle', 'shoulder01'): return 'clavicle' + s
    for a, c in (('upperarm', 'upperarm'), ('lowerarm', 'lowerarm'), ('upperleg', 'thigh'), ('lowerleg', 'calf'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('foot', 'foot'), ('toe', 'ball')):
        if b.startswith(a): return c + s
    if b.startswith('finger'):
        return ('thumb', 'index', 'middle', 'ring', 'pinky')[int(b[6]) - 1] + '_0' + b[8] + s
    return 'Head'


class Human:
    def __init__(self, root, shapes, tweak=None):
        self.root = root
        self.V, self.T, self.F, self.G = obj(os.path.join(root, '3dobjs/base.obj'))
        for n, w in shapes: target(root, n, self.V, w)
        self.V /= 10
        sk = json.load(open(os.path.join(root, 'rigs/default.mhskel')))
        self.sk = sk
        W = json.load(open(os.path.join(root, 'rigs/default_weights.mhw')))['weights']
        self.mh = W

    def joint(self, bone, end='head'):
        return self.V[self.sk['joints'][self.sk['bones'][bone][end]]].mean(0)

    # --------------------------------------------------------- into the game's pose
    def stand(self, J, dz, hip=0.971):
        """J: game bone → place of its joint (T-pose). Scales, moves and bends V to it; sets W (game weights)."""
        body = np.array(sorted({i for f, g in zip(self.F, self.G) if g == 'body' for i, _ in f}))
        lo = self.V[body, 1].min()
        s = hip / (self.joint('upperleg01.L')[1] - lo)
        self.V = (self.V - [0, lo, 0]) * s
        self.scale = s
        unit = lambda v: v / np.linalg.norm(v)

        def turn(a, b):
            """shortest rotation taking a to b"""
            a, b = unit(a), unit(b); v = np.cross(a, b); c = a @ b
            K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
            return np.eye(3) + K + K @ K / (1 + c)

        def about(ax, t):
            ax = unit(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
            return np.eye(3) + math.sin(t) * K + (1 - math.cos(t)) * K @ K
        X = {}  # MakeHuman bone → 3x4

        def place(R, src, dst, along=None, k=1.0):
            A = R.copy()
            if along is not None: u = unit(along); A = (np.eye(3) + (k - 1) * np.outer(u, u)) @ R
            return np.concatenate([A, (dst - A @ src)[:, None]], 1)
        still = place(np.eye(3), np.zeros(3), np.array([0, 0, dz]))
        for b in self.mh: X[b] = still
        for S, q in SIDE.items():
            j = lambda b: self.joint(b + '.' + S)
            # the arm
            a, e, w, m = j('upperarm01'), j('lowerarm01'), j('wrist'), j('finger3-1')
            A, E, H, M = (J[n + q] for n in ('upperarm', 'lowerarm', 'hand', 'middle_01'))
            R1 = turn(e - a, E - A)
            R2 = turn(R1 @ (w - e), H - E) @ R1
            R3 = turn(R2 @ (m - w), M - H) @ R2
            ax = unit(M - H)
            flat = lambda v: unit(v - ax * (v @ ax))
            p, t = flat(R3 @ (j('finger5-1') - j('finger2-1'))), flat(J['pinky_01' + q] - J['index_01' + q])
            tw = math.atan2(np.cross(p, t) @ ax, p @ t)
            self.twist = tw
            k1, k2 = np.linalg.norm(E - A) / np.linalg.norm(e - a), np.linalg.norm(H - E) / np.linalg.norm(w - e)
            for b in ('upperarm01', 'upperarm02'): X[b + '.' + S] = place(R1, a, A, E - A, k1)
            X['lowerarm01.' + S] = place(about(H - E, tw * 0.3) @ R2, e, E, H - E, k2)
            X['lowerarm02.' + S] = place(about(H - E, tw * 0.75) @ R2, e, E, H - E, k2)
            R3 = about(ax, tw) @ R3
            hand = place(R3, w, H, M - H, np.linalg.norm(M - H) / np.linalg.norm(m - w))
            X['wrist.' + S] = hand
            for i in range(1, 5): X[f'metacarpal{i}.{S}'] = hand
            for i, n in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')):
                R = R3
                for k in (1, 2, 3):
                    b = f'finger{i + 1}-{k}.{S}'
                    s0 = self.joint(b); s1 = self.joint(b, 'tail')
                    d0 = J[f'{n}_0{k}{q}']; d1 = J.get(f'{n}_0{k + 1}{q}', J.get(f'{n}_04_leaf{q}'))
                    R = turn(R @ (s1 - s0), d1 - d0) @ R
                    X[b] = place(R, s0, d0, d1 - d0, np.linalg.norm(d1 - d0) / np.linalg.norm(s1 - s0) if k < 3 else 1.0)
            # the leg
            a, e, w = j('upperleg01'), j('lowerleg01'), j('foot')
            A, E, H = (J[n + q] for n in ('thigh', 'calf', 'foot'))
            R1 = turn(e - a, E - A); R2 = turn(R1 @ (w - e), H - E) @ R1
            for b in ('upperleg01', 'upperleg02'): X[b + '.' + S] = place(R1, a, A, E - A, np.linalg.norm(E - A) / np.linalg.norm(e - a))
            for b in ('lowerleg01', 'lowerleg02'): X[b + '.' + S] = place(R2, e, E, H - E, np.linalg.norm(H - E) / np.linalg.norm(w - e))
            t = j('toe2-1') - w; yaw = math.atan2(t[0], t[2]); c, n = math.cos(-yaw), math.sin(-yaw)
            Rf = np.array([[c, 0, n], [0, 1, 0], [-n, 0, c]])
            for b in self.mh:
                if b.endswith('.' + S) and (b.startswith('foot') or b.startswith('toe')): X[b] = place(Rf, w, H)
        n = len(self.V)
        out, tot, self.W = np.zeros((n, 3)), np.zeros(n), {}
        for b, l in self.mh.items():
            i = np.array([q[0] for q in l], int); w = np.array([q[1] for q in l], float)
            out[i] += w[:, None] * (self.V[i] @ X[b][:, :3].T + X[b][:, 3]); tot[i] += w
            g = self.W.setdefault(bone_of(b), np.zeros(n)); np.add.at(g, i, w)
        ok = tot > 1e-6
        self.P = np.where(ok[:, None], out / np.maximum(tot, 1e-6)[:, None], self.V + [0, 0, dz])
        for g in self.W: self.W[g] = np.where(ok, self.W[g] / np.maximum(tot, 1e-6), 1.0 if g == 'Head' else 0.0)
        self.dz = dz

    def piece(self, folder, name):
        """something that sits on the head (eyes, hair, ...), following the shape under it"""
        d = os.path.join(self.root, folder)
        V, T, F, _ = obj(os.path.join(d, name + '.obj'))
        sc, rows, on = {}, [], False
        for l in open(os.path.join(d, name + '.mhclo'), encoding='utf8', errors='replace'):
            q = l.split()
            if not q or q[0][0] == '#': continue
            if q[0] in ('x_scale', 'y_scale', 'z_scale'):
                k = 'xyz'.index(q[0][0]); sc[k] = abs(self.V[int(q[1]), k] - self.V[int(q[2]), k]) / float(q[3])
            elif q[0] == 'verts': on = True
            elif on and q[0].isdigit() and len(q) in (1, 9): rows.append([float(x) for x in q])
        k = np.array([sc.get(i, self.scale / 10) for i in range(3)])
        P = np.array([self.V[int(r[0])] if len(r) == 1 else sum(self.V[int(r[i])] * r[3 + i] for i in range(3)) + np.array(r[6:9]) * k for r in rows])
        return P + [0, 0, self.dz], T, F


def triangles(P, T, F):
    """one point per place-and-picture-place: positions' index, uv, triangles"""
    key, src, uv, G = {}, [], [], []
    for f in F:
        q = []
        for a, b in f:
            if (a, b) not in key: key[a, b] = len(src); src.append(a); uv.append(T[b])
            q.append(key[a, b])
        # the shorter diagonal
        if len(q) == 4 and np.linalg.norm(P[f[0][0]] - P[f[2][0]]) > np.linalg.norm(P[f[1][0]] - P[f[3][0]]): q = q[1:] + q[:1]
        for i in range(1, len(q) - 1): G.append((q[0], q[i], q[i + 1]))
    return np.array(src), np.array(uv), np.array(G)
