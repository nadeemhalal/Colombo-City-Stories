"""Heads for the people on the street, from the MakeHuman base mesh (CC0; see human.py): a man, a woman, a boy and a girl.

They all have the same points, so they share one way of laying out a face picture. The picture (faces.webp) holds a
man's face, a woman's face, an eye and a plain patch. Colours are relative to plain skin, so that each person's own
skin tone goes on top; where the alpha falls below 1 there is eyebrow, which takes the colour of the hair.
"""
import math, os
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from human import Human, triangles

MH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/raw/makehuman')
W, H, TILE, EYE = 1024, 672, 504, 160  # the picture; one face (wide; 512 high); the eye
RANGE = 0.7  # stored colour = relative colour * RANGE
PLAIN = ((EYE + 40) / W, (512 + EYE / 2) / H)  # a point in the plain patch

M = 'targets/macrodetails/'
def mix(sex, age, race):
    s = [(M + f'{r}-{sex}-{age}.target', w) for r, w in race.items()]
    s.append((M + f'universal-{sex}-{age}-averagemuscle-averageweight.target', 1 if age == 'child' else 0.6))
    if age != 'child': s.append((M + f'universal-{sex}-{age}-averagemuscle-minweight.target', 0.4))
    return s


RACE = dict(caucasian=.62, african=.2, asian=.18)
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def picture(path):
    """rows from the bottom up, as the coordinates count"""
    im = bpy.data.images.load(os.path.abspath(os.path.join(MH, path))); im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(h, w, 4)


def look_up(a, uv):
    h, w = a.shape[:2]
    return a[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]


class Head:
    """P points, F triangles, uv (0..1 in its own tile), eyes likewise"""
    def __init__(self, sex, age, at):
        h = self.h = Human(MH, mix(sex, age, RACE))
        h.scale, h.dz = 1.0, 0.0
        eye, et, ef = h.piece('eyes/low-poly', 'low-poly')
        src, muv, tri = triangles(h.V, h.T, [f for f, g in zip(h.F, h.G) if g == 'body'])
        top = h.V[src, 1].max()
        c = eye.mean(0)
        # the same skull for everybody, so that the same hair and hats fit; a child's eyes sit lower in it
        up = (h.V[src, 1] > c[1] + 0.02)
        skull = h.V[src][up]
        self.size = (skull[:, 0].max() - skull[:, 0].min(), skull[:, 2].max() - skull[:, 2].min(), top - c[1])
        s = at['scale'](self.size)
        back = skull[:, 2].min()
        o = np.array([0, at['top'], at['back']]) - np.array([0, top, back]) * s
        self.V = h.V * s + o
        self.s, self.o = s, o
        keep = (self.V[src, 1] > 1.32) & (abs(self.V[src, 0]) < 0.135)
        self.src, self.muv, self.tri, self.all = src, muv, tri[keep[tri].all(1)], tri
        esrc, euv, etri = triangles(eye, et, ef)
        self.EP, self.EUV, self.EF = eye[esrc] * s + o, euv, etri

    def of(self, bones):
        k = np.zeros(len(self.V))
        for b, l in self.h.mh.items():
            if b.startswith(bones):
                for i, w in l: k[i] += w
        return k


def layout(P):
    """where each point of the (man's) head is in its tile: round the head and up it, the face getting most of it"""
    a = np.arctan2(P[:, 0], P[:, 2] + 0.01) / math.pi
    u = 0.5 + np.sign(a) * np.interp(abs(a), [0, 0.5, 1], [0, 0.43, 0.5])
    v = np.interp(P[:, 1], [1.32, 1.48, 1.69, 1.76], [0.0, 0.1, 0.94, 1.0])
    return np.stack([u, v], 1)


def unwrap(q):
    """a triangle over the seam at the back of the head: carry it past the right edge"""
    if q[:, 0].max() - q[:, 0].min() > 0.5: q = q.copy(); q[q[:, 0] < 0.5, 0] += 1
    return q


def fill(q, w, h):
    """pixels inside a triangle given in pixels, with how much of each corner"""
    a, b, c = q
    d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(d) < 1e-9: return None
    x0, y0 = np.maximum(np.floor(q.min(0)).astype(int), 0); x1, y1 = np.ceil(q.max(0)).astype(int)
    X, Y = np.meshgrid(np.arange(x0, min(x1, w - 1) + 1), np.arange(y0, min(y1, h - 1) + 1))
    p = ((X + .5 - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y + .5 - a[1])) / d
    r = ((b[0] - a[0]) * (Y + .5 - a[1]) - (X + .5 - a[0]) * (b[1] - a[1])) / d
    ok = (p >= -0.02) & (r >= -0.02) & (p + r <= 1.02)
    if not ok.any(): return None
    p, r = p[ok], r[ok]
    return X[ok], Y[ok], np.stack([1 - p - r, p, r], 1)


def bake(head, uv, light, dark, much, brow, strength, lips):
    """this head's skin, laid out in the shared way"""
    n = 2  # painted at twice the size
    w, h = TILE * n, 512 * n
    out, far = np.zeros((h, w, 4)), np.full((h, w), -1.0)
    P = head.V[head.src]
    r = np.hypot(P[:, 0], P[:, 2] + 0.01)
    skin = lin(light[..., :3]) * much + lin(dark[..., :3]) * (1 - much)
    for t in head.tri:
        got = fill(unwrap(uv[head.src[t]]) * [w, h], w, h)
        if got is None: continue
        X, Y, k = got
        rr = k @ r[t]
        new = rr > far[Y, X]
        if not new.any(): continue
        X, Y, k = X[new], Y[new], k[new]
        far[Y, X] = rr[new]; out[Y, X, :3] = look_up(skin, k @ head.muv[t])
    plain = out[int(h * .07):int(h * .11), int(w * .4):int(w * .6), :3].reshape(-1, 3)
    plain = plain[plain.sum(1) > 0].mean(0)
    cheek = out[int(h * .42):int(h * .5), int(w * .3):int(w * .36), :3].reshape(-1, 3).mean(0)
    base = plain * .35 + cheek * .65
    out[..., :3] /= base
    # down at the collar it runs into the plain skin of the body
    k = step((np.arange(h) + .5) / h, 0.03, 0.11)[:, None, None]
    gap = out[..., :3].sum(2, keepdims=True) == 0
    out[..., :3] = np.where(gap, 1, 1 + (out[..., :3] - 1) * k)
    # eyebrows
    bp, bt, bf = head.h.piece(f'eyebrows/{brow}', brow); bi, bu, bg = triangles(bp, bt, bf)
    hair = picture(f'eyebrows/{brow}/{brow}.png')
    tree = BVHTree.FromPolygons([Vector(p) for p in P], head.tri.tolist())
    at = []
    for p in bp[bi] * head.s + head.o:
        q, _, f, _ = tree.find_nearest(Vector(p)); t = head.tri[f]
        A = np.stack([P[j] for j in t], 1); k = np.linalg.lstsq(np.vstack([A, np.ones(3) * 9]), np.append(np.array(q), 9), rcond=None)[0]
        at.append(k @ uv[head.src[t]])
    at = np.array(at)
    for t in bg:
        got = fill(at[t] * [w, h], w, h)
        if got is None: continue
        X, Y, k = got
        out[Y, X, 3] = np.maximum(out[Y, X, 3], 1 - (1 - look_up(hair, k @ bu[t])[:, 3]) ** strength)
    # lips browner than in the pictures, which are of fair people
    y0, y1, x0, x1 = int(h * .22), int(h * .42), int(w * .38), int(w * .62)
    m = out[y0:y1, x0:x1, :3]; red = step(m[..., 0] / np.maximum(m[..., 1], 1e-3), 1.1, 1.3)[..., None]
    out[y0:y1, x0:x1, :3] = m * (1 - red + red * np.array(lips))
    small = out.reshape(512, n, TILE, n, 4).mean((1, 3))
    return small


def atlas(heads, uv, out):
    a = np.zeros((H, W, 4)); a[..., :3] = 1
    P = lambda s, t: picture(f'skins/young_{s}/young_{t}_diffuse.png')
    a[:512, 0:TILE] = bake(heads['man'], uv, P('caucasian_male', 'lightskinned_male'), P('african_male', 'darkskinned_male'), .6, 'eyebrow001', 1.9, (.84, .82, .78))
    a[:512, W - TILE:] = bake(heads['woman'], uv, P('caucasian_female', 'lightskinned_female'), P('african_female', 'darkskinned_female'), .6, 'eyebrow010', 1.5, (.92, .76, .76))
    e = picture('eyes/materials/brown_eye.png'); k = e.shape[0]
    i = ((np.arange(EYE * 4) + .5) / (EYE * 4) * k).astype(int)
    e = lin(e[i][:, i, :3]).reshape(EYE, 4, EYE, 4, 3).mean((1, 3))
    a[512:, :EYE, :3] = e * 0.9
    a[..., :3] = srgb(np.clip(a[..., :3] * RANGE, 0, 1))
    a[..., 3] = 1 - 0.9 * np.clip(a[..., 3], 0, 1)  # never quite clear: WebP forgets the colour of clear pixels
    im = bpy.data.images.new('faces', W, H, alpha=True, float_buffer=False); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(a.astype(np.float32).ravel()); im.update()
    im.file_format = 'WEBP'; im.save(filepath=os.path.abspath(out), quality=88)
    return a


def in_atlas(uv, woman):
    u = np.clip(uv, 0.002, 0.998)
    return np.stack([(u[:, 0] * TILE + (W - TILE if woman else 0)) / W, u[:, 1] * 512 / H], 1)


def eye_in_atlas(uv):
    return np.stack([np.clip(uv[:, 0], .01, .99) * EYE / W, (512 + np.clip(uv[:, 1], .01, .99) * EYE) / H], 1)
