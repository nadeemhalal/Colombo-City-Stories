"""The people on the pavements: bodies, clothes, hair and what they carry, all in one file.

  blender -b -P people.py -- <player.glb> <out.bin> [preview folder]

Heads come from the MakeHuman base mesh (CC0; see faces.py, which also makes the picture of their faces,
faces.webp). Hands, arms, legs and feet come from the CC0 body in body.glb (Quaternius), slimmed from its
superhero build; everything they wear is modelled here around that body. Every outfit is in the one
mesh, and each person shows only their own (src/people/models.ts explains the numbering, and reads
the file). Three levels of detail: close up, across the street, far away.
"""
import sys, os, math, struct, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import Matrix, noise
import numpy as np
import faces
from human import Human, triangles

args = sys.argv[sys.argv.index('--') + 1:]
PLAYER, OUT = args[0], args[1]
SHOW = args[2] if len(args) > 2 else None
QUICK = os.environ.get('QUICK')  # a rough look: close up only, soft shading, and just these pictures (pa,pe,...)

# ------------------------------------------------------------- numbering, shared with models.ts
FIXED, SKIN, TOPC, LOWC, HAIRC, ACCENT, SHOE = range(7)
LOWER = dict(trousers=0, shorts=1, sarong=2, longSkirt=3, kneeDress=4, sareeSkirt=5)
TOP = dict(tshirt=0, shirt=1, hoodie=2, saree=3, vest=4, shortShirt=5, blouse=6, kurta=7, longSaree=8)
HAIR = dict(none=0, short=1, long=2, bun=3, ponytail=4, curly=5, bob=6, buzz=7, swept=8, sleek=9)
HEAD = dict(none=0, cap=1, sunhat=2, hijab=3, peaked=4)
ACC = dict(backpack=1, shoulderBag=2, camera=4, phone=8, umbrella=16, sunglasses=32, shoppingBag=64, sandals=128, moustache=256, beard=512, watch=1024, scruff=2048)
bits = lambda table, names: sum(1 << table[n] for n in names.split())
lower = lambda names: 1 * 4096 + bits(LOWER, names)
top = lambda names: 2 * 4096 + bits(TOP, names)
hair = lambda names: 3 * 4096 + bits(HAIR, names)
headwear = lambda names: 4 * 4096 + bits(HEAD, names)
acc = lambda name: 5 * 4096 + ACC[name]
without = lambda name: 6 * 4096 + ACC[name]
MALE, FEMALE = 7 * 4096 + 1, 7 * 4096 + 2  # + 4: except with the sleek hair, which has its own
BOY, GIRL = MALE + 8, FEMALE + 8

# joints (metres, for someone 1.73 m tall); models.ts bends the body about the same points
HIP, KNEE, SHOULDER, ELBOW = 0.928, 0.518, 1.34, 1.1
SX, LEGX = 0.17, 0.09
SLOPE = math.radians(42)  # clothes are modelled with the arms held out this far below level
REST = math.radians(83)
AX = Vector((math.cos(SLOPE), -math.sin(SLOPE), 0))

V = Vector
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (x - a) / (b - a))))
lerp = lambda a, b, t: a + (b - a) * t
bell = lambda x, c, w: math.exp(-((x - c) / w) ** 2)


# ------------------------------------------------------------- the body
class Shape:
    """points, faces and a tint for every point (1 = the plain colour of its slot)"""
    def __init__(self, p, f, tint=None):
        self.p, self.f = [Vector(v) for v in p], [tuple(q) for q in f]
        self.t = tint or [(1, 1, 1)] * len(self.p)
        self.cut = None  # an opening made last of all, so that its edge stays clean

    def pick(self, keep):
        ok = [keep(v) for v in self.p]
        f = [q for q in self.f if all(ok[i] for i in q)]
        used = sorted({i for q in f for i in q})
        m = {i: k for k, i in enumerate(used)}
        return Shape([self.p[i] for i in used], [tuple(m[i] for i in q) for q in f], [self.t[i] for i in used])

    def moved(self, fn):
        return Shape([fn(v.copy()) for v in self.p], self.f, list(self.t))

    def tree(self):
        return BVHTree.FromPolygons(self.p, self.f)

    def relax(self, n, where=lambda v: 1.0, k=0.5):
        nb = [set() for _ in self.p]
        for q in self.f:
            for a, b in zip(q, q[1:] + q[:1]):
                nb[a].add(b)
                nb[b].add(a)
        w = [where(v) for v in self.p]
        for _ in range(n):
            q = [sum((self.p[j] for j in nb[i]), Vector()) / len(nb[i]) if nb[i] else v for i, v in enumerate(self.p)]
            self.p = [v.lerp(q[i], k * w[i]) for i, v in enumerate(self.p)]
        return self


def oriented(s, about=None):
    """faces pointing outwards: by volume for closed shapes, or away from a point"""
    k = 0.0
    for q in s.f:
        a = s.p[q[0]]
        for i in range(1, len(q) - 1):
            n = (s.p[q[i]] - a).cross(s.p[q[i + 1]] - a)
            k += n.dot(a - about if about else a)
    if k < 0:
        s.f = [q[::-1] for q in s.f]
    return s


def add(*shapes):
    p, f, t = [], [], []
    for s in shapes:
        b = len(p)
        p += s.p
        t += s.t
        f += [tuple(b + i for i in q) for q in s.f]
    return Shape(p, f, t)


JOINT = {}  # the joints of the skeleton the old body hangs on


def load():
    bpy.ops.import_scene.gltf(filepath=PLAYER)
    for o in scene.objects:
        if o.type == 'ARMATURE':
            o.data.pose_position = 'REST'
    out = {}
    for o in scene.objects:
        if o.type == 'ARMATURE':
            for b in o.data.bones: JOINT[b.name] = G(o.matrix_world @ b.head_local)
    for o in [o for o in scene.objects if o.type == 'MESH']:
        me = o.data
        if me.materials:
            img = next((n.image for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
            px = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4) if img else None
            tint = [(1, 1, 1)] * len(me.vertices)
            if px is not None and me.uv_layers:
                uv = me.uv_layers[0].data
                for l in me.loops:
                    u, v = uv[l.index].uv
                    c = px[min(img.size[1] - 1, max(0, int((v % 1) * img.size[1]))), min(img.size[0] - 1, max(0, int((u % 1) * img.size[0])))]
                    tint[l.vertex_index] = tuple(float(x) ** 2.2 for x in c[:3])
            # join points the file splits along texture seams
            seen, idx, p, t = {}, [], [], []
            for i, v in enumerate(me.vertices):
                g = G(o.matrix_world @ v.co)
                k = tuple(round(x, 4) for x in g)
                if k not in seen:
                    seen[k] = len(p)
                    p.append(g)
                    t.append(tint[i])
                idx.append(seen[k])
            f = [tuple(idx[i] for i in q.vertices) for q in me.polygons]
            out[o.name] = Shape(p, [q for q in f if len(set(q)) == len(q)], t)
    for o in list(scene.objects):
        bpy.data.objects.remove(o)
    return out


src = load()
K = 1.73 / 1.81


def slim(v):
    """from superhero to somebody on their way to work"""
    s, x, y, z = (1 if v.x >= 0 else -1), abs(v.x), v.y, v.z
    if x > 0.17 and y > 1.25:  # arms, along x
        k = smooth(x, 0.17, 0.3)
        cy, cz = 1.456, lerp(-0.055, -0.072, smooth(x, 0.2, 0.45))
        th = lerp(1.0, 0.74, k)
        th = lerp(th, 0.92, smooth(x, 0.62, 0.7))
        y, z = cy + (y - cy) * th, cz + (z - cz) * th
        if x > 0.79:  # relaxed fingers
            t = min(1.0, (x - 0.79) / 0.1)
            if z < 0.0 or x > 0.83:
                a = 0.75 * t
                y -= math.sin(a) * (x - 0.79) * 0.8
                x = 0.79 + (x - 0.79) * math.cos(a * 0.7)
        x -= 0.016
    else:
        if y < 1.0 and y > 0.0:  # legs
            k = smooth(y, 0.98, 0.8) if y < 0.98 else 0.0
            th = lerp(1, 0.86, k * smooth(y, 0.05, 0.16))
            x, z = 0.091 + (x - 0.091) * th, -0.045 + (z + 0.045) * th
        trunk = smooth(y, 0.9, 1.05) * (1 - smooth(y, 1.48, 1.56))
        x *= lerp(1, 0.88, trunk)
        z = -0.02 + (z + 0.02) * lerp(1, 0.86, trunk)
        neck = smooth(y, 1.45, 1.5) * (1 - smooth(y, 1.56, 1.63))
        x *= lerp(1, 0.84, neck)
        z = -0.03 + (z + 0.03) * lerp(1, 0.9, neck)
    h = smooth(y, 1.57, 1.63) if abs(x) < 0.17 else 0
    if y > 1.2:
        y -= 0.0523 * smooth(x, 0.05, 0.18) * (1 if x > 0.2 else smooth(y, 1.2, 1.4))
        if x < 0.17:
            y -= 0.024 * smooth(y, 1.5, 1.58)
    q = Vector((x * s, y, z))
    if h:  # an ordinary head size
        q = q.lerp(Vector((0, 1.6, -0.02)) + (q - Vector((0, 1.6, -0.02))) * 1.08, h)
    return q * K


ARMS = (Vector((SX, SHOULDER, -0.055)), 0.24)


def turn(v, a, w):
    """swing about the shoulder, sideways, by a * w"""
    s = 1 if v.x >= 0 else -1
    x, y = abs(v.x) - SX, v.y - SHOULDER
    c, q = math.cos(-a * w), math.sin(-a * w)
    return Vector(((SX + x * c - y * q) * s, SHOULDER + x * q + y * c, v.z))


def normals(s):
    me = bpy.data.meshes.new('n')
    me.from_pydata([tuple(v) for v in s.p], [], s.f)
    n = [v.normal.copy() for v in me.vertices]
    bpy.data.meshes.remove(me)
    return n


def natural():
    """an ordinary man's body (MakeHuman), its joints where the slimmed body has them, in the same T-pose"""
    h = Human(faces.MH, faces.mix('male', 'young', faces.RACE))
    J = {n: np.array(slim(v)) for n, v in JOINT.items()}
    print('JOINTS', {n: J[n].round(3).tolist() for n in ('upperarm_l', 'lowerarm_l', 'hand_l', 'middle_01_l', 'thigh_l', 'calf_l', 'foot_l')})
    h.stand(J, -0.035, hip=J['thigh_l'][1])
    f = [[a for a, _ in q] for q, g in zip(h.F, h.G) if g == 'body']
    used = sorted({i for q in f for i in q}); m = {i: k for k, i in enumerate(used)}
    global MESH
    MESH = used
    s = Shape([Vector(h.P[i]) for i in used], [tuple(m[i] for i in q) for q in f])
    print('BODY', len(s.p), 'top', max(v.y for v in s.p), 'low', min(v.y for v in s.p))
    return s


man = natural()
body = src['SuperHero_Male'].moved(slim)
body.relax(10, lambda v: smooth(v.y, 0.9, 0.98) * (1 - smooth(v.y, 1.36, 1.42)) * (1 if abs(v.x) < 0.2 else 0))
body.relax(12, lambda v: bell(v.y, 0.85, 0.07) if v.z > 0 and abs(v.x) < 0.11 else 0)
body.relax(3, lambda v: 0.6 if abs(v.x) > 0.2 and abs(v.x) < 0.6 or v.y < 0.8 and v.y > 0.12 else 0)
body = body.moved(lambda v: turn(v, SLOPE, smooth(abs(v.x), SX - 0.05, SX + 0.07) if v.y > 1.2 else 0))
mean = np.mean([body.t[i] for i, v in enumerate(body.p) if 1.2 < v.y < 1.36 and abs(v.x) < 0.1], axis=0)
LUM = Vector((0.3, 0.6, 0.1))
body.t = [tuple(min(1.1, max(0.12, c / m)) for c, m in zip(t, mean)) for t in body.t]


def along(p):
    """how far down the arm a point is, and how far from the arm's line"""
    r = Vector((abs(p.x) - SX, p.y - SHOULDER, p.z + 0.055))
    t = r.dot(AX)
    return t, (r - AX * t).length


def arm_weight(p):
    t, d = along(p)
    return smooth(t, -0.05, 0.07) * (1 - smooth(d, *((0.075, 0.135) if t < 0.3 else (0.17, 0.22))))


# parts of the body; the shorts painted on the model are always under clothes
head_m = body.pick(lambda v: v.y > 1.47 or v.y > 1.33 and abs(v.x) < 0.125 and arm_weight(v) < 0.05)
bust = body.pick(lambda v: 0.93 < v.y < 1.47 and arm_weight(v) < 0.995 and abs(v.x) < 0.25)


def tuck(v):
    """the nape and the shoulders draw in under the collar, so no skin comes through the shirt"""
    k = (1 - smooth(v.y, 1.41, 1.442)) * max(smooth(-v.z, 0.02, 0.05), smooth(abs(v.x), 0.055, 0.075))
    front = (1 - smooth(v.y, 1.395, 1.425)) * smooth(v.z, -0.01, 0.02)  # and the breastbone; open shirts show the bust part
    if front > 0:
        v = Vector((v.x, v.y, v.z - 0.014 * front))
    r = math.hypot(v.x, v.z + 0.035)
    if k <= 0 or r < 0.05:
        return v
    q = lerp(1, max(0.05 / r, 0.8), k)
    return Vector((v.x * q, v.y - 0.01 * k, -0.035 + (v.z + 0.035) * q))


head_m = head_m.moved(tuck)
# from the neck down, the ordinary man
old_body, body = body, man.moved(lambda v: turn(v, SLOPE, smooth(abs(v.x), SX - 0.05, SX + 0.07) if v.y > 1.2 else 0))
bust = body.pick(lambda v: 0.93 < v.y < 1.47 and arm_weight(v) < 0.995 and abs(v.x) < 0.25)
arm_all = body.pick(lambda v: along(v)[0] > 0.0 and along(v)[1] < 0.16 and v.y > 0.8 and (abs(v.x) > 0.21 or along(v)[1] < 0.088))
arm = arm_all.pick(lambda v: along(v)[0] < 0.455)
hand = arm_all.pick(lambda v: along(v)[0] > 0.425)
leg = body.pick(lambda v: 0.085 < v.y < 0.82)
foot = body.pick(lambda v: v.y < 0.115)
btree = body.pick(lambda v: v.y < 1.56).tree()

eye_y, eye_z = 1.7 * K, 0.066 * K
eyes, brows, parted = (src[n].moved(slim) for n in ('Eyes', 'Eyebrows', 'Hair_SimpleParted'))
_by = sum(v.y for v in brows.p) / len(brows.p)
brows = brows.moved(lambda v: V((v.x, _by + 0.002 + (v.y - _by - 0.0 * (abs(v.x) - 0.034)) * 0.72, v.z - 0.0008)))
top_y = max(v.y for v in head_m.p)
HC = Vector((0, 1.635, -0.012))  # middle of the skull


_ey = sum(v.y for v in eyes.p) / len(eyes.p)


def content(v):
    """the corners of the mouth lifted a touch"""
    k = bell(abs(v.x), 0.026, 0.013) * bell(v.y, _ey - 0.071, 0.014) * smooth(v.z, 0.03, 0.05)
    return V((v.x * (1 + 0.04 * k), v.y + 0.0055 * k, v.z))


head_m = head_m.moved(content)


def feminine(v):
    """a softer face: narrower jaw, smaller nose and brow, fuller lips, larger eyes, a slim neck"""
    x, y, z = v
    e = [p for p in eyes.p if p.x > 0]
    ex, ey = sum(p.x for p in e) / len(e), sum(p.y for p in e) / len(e)
    jaw = (1 - smooth(y, ey - 0.095, ey - 0.03)) * smooth(y, 1.475, 1.5)
    x *= 1 - 0.13 * jaw * smooth(z, -0.05, 0.03)
    y += 0.007 * (1 - smooth(y, ey - 0.1, ey - 0.07)) * smooth(z, 0, 0.04) * smooth(y, 1.48, 1.51)
    nose = bell(x, 0, 0.022) * bell(y, ey - 0.032, 0.03) * smooth(z, 0.07, 0.09)
    z -= 0.007 * nose
    x *= 1 - 0.16 * nose
    z -= 0.004 * bell(y, ey + 0.024, 0.012) * smooth(z, 0.05, 0.08)
    z += 0.0028 * bell(x, 0, 0.022) * bell(y, ey - 0.072, 0.01) * smooth(z, 0.04, 0.07)
    s = 1 if x >= 0 else -1
    g = bell(math.hypot(abs(x) - ex, (y - ey) * 1.3), 0, 0.022) * smooth(z, 0.03, 0.05)
    x += s * (abs(x) - ex) * 0.1 * g
    y += (y - ey) * 0.22 * g
    neck = (1 - smooth(y, 1.5, 1.55)) * smooth(y, 1.41, 1.45)
    x *= 1 - 0.14 * neck
    z = -0.03 + (z + 0.03) * (1 - 0.1 * neck)
    return Vector((x, y, z))


# ------------------------------------------------------------- heads and faces
BODY = dict(zip(MESH, body.p))  # the same points as in the heads, by number
_bn = dict(zip(MESH, normals(body)))


def chest(i, fem):
    """where a point of a head is on the body below; a little deep outside the neck, so that no cloth lets it through"""
    v = BODY[i]
    r = math.hypot(v.x, v.z + 0.035)
    v = v - _bn[i] * lerp(0.013, 0.008, smooth(v.z, -0.03, 0.02)) * smooth(r, 0.058, 0.08) * (1 - smooth(v.y, 1.45, 1.48))
    v = v - V((0, 0.019 * smooth(abs(v.x), 0.052, 0.085) * smooth(v.y, 1.37, 1.41) * (1 - smooth(v.y, 1.46, 1.49)), 0))
    return feminine(v) if fem else v


AT = dict(top=top_y, back=min(v.z for v in head_m.p if v.y > _ey + 0.02), scale=lambda size: 0.205 / size[1])
people = {n: faces.Head(sex, age, AT) for n, sex, age in (('man', 'male', 'young'), ('woman', 'female', 'young'), ('boy', 'male', 'child'), ('girl', 'female', 'child'))}
face_uv = faces.layout(people['man'].V)
if not QUICK: faces.atlas(people, face_uv, os.path.join(os.path.dirname(OUT), 'faces.webp'))


def hairline(a):
    """lowest elevation with hair, going round from the forehead (0) past the ear to the nape (pi)"""
    a = abs(math.atan2(math.sin(a), math.cos(a)))
    pts = [(0, 0.5), (0.45, 0.46), (0.75, 0.33), (0.95, 0.08), (1.15, -0.2), (1.35, -0.34), (1.5, -0.12), (1.85, -0.12), (2.1, -0.48), (2.4, -0.7), (math.pi, -0.8)]
    for (a0, e0), (a1, e1) in zip(pts, pts[1:]):
        if a <= a1:
            return lerp(e0, e1, smooth(a, a0, a1))
    return pts[-1][1]


def clip(s, inside):
    """keep the part of the surface where inside(point) holds, cut exactly along its edge"""
    ok = [inside(v) for v in s.p]
    p, tint, made, f = list(s.p), list(s.t), {}, []

    def between(a, b):  # a is in, b is out
        if (a, b) not in made:
            u, v = 0.0, 1.0
            for _ in range(12):
                m = (u + v) / 2
                u, v = (m, v) if inside(s.p[a].lerp(s.p[b], m)) else (u, m)
            made[(a, b)] = len(p)
            p.append(s.p[a].lerp(s.p[b], u))
            tint.append(s.t[a])
        return made[(a, b)]
    for q in s.f:
        out = []
        for a, b in zip(q, q[1:] + q[:1]):
            if ok[a]:
                out.append(a)
                if not ok[b]:
                    out.append(between(a, b))
            elif ok[b]:
                out.append(between(b, a))
        if len(out) > 2:
            f.append(tuple(out))
    used = sorted({i for q in f for i in q})
    m = {i: k for k, i in enumerate(used)}
    return Shape([p[i] for i in used], [tuple(m[i] for i in q) for q in f], [tint[i] for i in used]), {m[i] for i in made.values() if i in m}


def fitted(name, smile=0.0):
    """a head as a Shape, on the neck the clothes were made for; and its eyes"""
    h, fem = people[name], name in ('woman', 'girl')
    low = np.array([BODY[i].y > 1.285 and abs(BODY[i].x) < 0.128 and arm_weight(BODY[i]) < 0.05 and BODY[i].y < 1.5 for i in h.src])
    kept = set(np.unique(h.tri))
    high = np.array([k in kept and BODY[i].y > 1.47 for k, i in enumerate(h.src)])
    ok = low | high
    h.tri = h.all[ok[h.all].all(1)]
    used = np.unique(h.tri)
    at = {a: k for k, a in enumerate(used)}
    ref = h.src[used]
    p = [Vector(v) for v in h.V[ref]]
    lips = h.of(('oris',))
    m = h.V[lips > 0.6].mean(0)
    ball = [(np.mean([q for q in h.EP if q[0] * x > 0], axis=0)) for x in (1, -1)]
    rad = np.mean([np.linalg.norm(q - ball[0]) for q in h.EP if q[0] > 0])
    t = []
    for i, v in enumerate(p):
        b = BODY[ref[i]]
        k = 1 - smooth(b.y, 1.455, 1.535)
        if k: p[i] = v = v.lerp(chest(ref[i], fem), k)
        # no skull bigger than the one the hair is laid on
        d = (v - HC).normalized()
        lo = hairline(math.atan2(d.x, d.z))
        k = smooth(math.asin(d.y), lo - 0.14, lo - 0.03) * smooth(v.y, 1.5, 1.53)
        if name != 'man' and k:
            hit = SKULL.ray_cast(HC + d * 0.3, -d, 0.3)[0]
            r = (v - HC).length
            if hit and r > (hit - HC).length - 0.0008:
                p[i] = v = HC + d * lerp(r, (hit - HC).length - 0.0008, k)
        if smile:  # the corners of the mouth up and out, the cheeks with them
            x, y = abs(v.x), v.y - m[1]
            c = bell(x, 0.026, 0.012) * bell(y, 0.0, 0.012) * smooth(v.z, 0.02, 0.05)
            b = bell(x, 0.04, 0.014) * bell(y, 0.028, 0.016) * smooth(v.z, 0.02, 0.05)
            p[i] = v = V((v.x * (1 + smile * (0.13 * c + 0.02 * b)), v.y + smile * (0.0048 * c + 0.0022 * b), v.z + smile * (0.0024 * b - 0.0012 * c)))
        # the rims of the lids: lashes, near enough
        d = min(np.linalg.norm(np.array(v) - b) for b in ball) - rad
        t.append((lerp(0.35 if name in ('woman', 'girl') else 0.5, 1, smooth(d, 0.0004, 0.0026)),) * 3)
    s = Shape(p, [tuple(at[i] for i in f) for f in h.tri], t)
    s.uv = np.array(faces.in_atlas(face_uv[ref], fem))
    e = Shape(h.EP, h.EF.tolist())
    e.uv = faces.eye_in_atlas(h.EUV)
    return s, e, m


_old = head_m.tree()
SKULL = None
head_m, eyes, _m = fitted('man')
SKULL = head_m.tree()
head_f, eyes_f, _ = fitted('woman')
head_s, eyes_s, _ = fitted('woman', 1.0)
head_b, eyes_b, _ = fitted('boy')
head_g, eyes_g, _ = fitted('girl')
htree = SKULL


def rehung(v):
    """hair modelled for another skull"""
    d = (v - HC).normalized()
    a, b = (t.ray_cast(HC + d * 0.3, -d, 0.3)[0] for t in (_old, SKULL))
    return HC + d * ((v - HC).length + (b - a).length * (1 if (b - HC).length > (a - HC).length else -1)) if a and b else v


parted = parted.moved(rehung)


# ------------------------------------------------------------- making clothes
def ring_shape(rings, cap=True):
    n, p, f = len(rings[0]), [], []
    for r in rings:
        p += r
    for i in range(len(rings) - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            f.append((a, b, b + n, a + n))
    if cap:
        f += [tuple(range(n))[::-1], tuple((len(rings) - 1) * n + k for k in range(n))]
    return oriented(Shape(p, f))


def sup(q, p):
    c, s = math.cos(q), math.sin(q)
    return math.copysign(abs(c) ** (2 / p), c), math.copysign(abs(s) ** (2 / p), s)


def loft(rows, n=32, power=2.4, cap=True, folds=None):
    """rows of (height, half width, depth in front, depth behind, middle in z)"""
    rings = []
    for y, hw, zf, zb, *m in rows:
        r = []
        for k in range(n):
            q = k / n * math.tau
            x, z = sup(q, power)
            g = 1 + (folds(q, y) if folds else 0)
            r.append(Vector((x * hw * g, y, (m[0] if m else -0.02) + z * (zf if z > 0 else zb) * g)))
        rings.append(r)
    return ring_shape(rings, cap)


def pipe(pts, n=16, flat=1.0):
    """a round tube through (point, radius)"""
    rings, ref = [], None
    P = [(Vector(p), r) for p, r in pts]
    for i, (p, r) in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)][0] - P[max(i - 1, 0)][0]).normalized()
        ref = ref or (Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0)))
        a = (ref - d * ref.dot(d)).normalized()
        b = d.cross(a)
        rings.append([p + (a * math.cos(k / n * math.tau) * flat + b * math.sin(k / n * math.tau)) * r for k in range(n)])
    return ring_shape(rings)


def blob(c, r, n=16, m=10):
    c, r = Vector(c), Vector(r)
    return ring_shape([[c + Vector((math.cos(k / n * math.tau) * math.sin(a) * r.x, math.cos(a) * r.y, math.sin(k / n * math.tau) * math.sin(a) * r.z)) for k in range(n)]
                       for a in [math.pi * (0.03 + 0.94 * i / (m - 1)) for i in range(m)]])


def from_ob(ob):
    s = Shape([G(v.co) for v in ob.data.vertices], [tuple(q.vertices) for q in ob.data.polygons])
    bpy.data.objects.remove(ob)
    return s


def melt(solids, voxel=0.011, soft=4):
    """closed shapes melted into one"""
    obs = []
    for s in solids:
        o = raw('m', s.p, s.f, 'skin')
        outward(o)
        obs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    m = ob.modifiers.new('r', 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', voxel
    s = ob.modifiers.new('s', 'SMOOTH')
    s.factor, s.iterations = 0.5, soft
    apply(ob)
    return from_ob(ob)


def slice_(s, y, above=True):
    """keep what is above (or below) a level, closed off flat"""
    ob = raw('c', s.p, s.f, 'skin')
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=B(0, y, 0), plane_no=(0, 0, -1 if above else 1), clear_outer=True)
    e = [g for g in r['geom_cut'] if isinstance(g, bmesh.types.BMEdge)]
    bmesh.ops.holes_fill(bm, edges=e, sides=0)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    return from_ob(ob)


def crease(s, fn):
    """push the surface in and out by fn(point, normal) metres"""
    n = normals(s)
    s.p = [v + n[i] * fn(v, n[i]) for i, v in enumerate(s.p)]
    return s


def clear(s, gap, over=None, times=2):
    """keep cloth outside the body, and outside the clothes it goes over"""
    for _ in range(times):
        for i, v in enumerate(s.p):
            q, n, _f, d = btree.find_nearest(v, 0.12)
            if q is not None and (v - q).dot(n) < gap:
                s.p[i] = v + n * (gap - (v - q).dot(n))
    for tr in [o.tree() for o in (over or [])]:
        for i, v in enumerate(s.p):
            if arm_weight(v) > 0.05:
                continue
            c = V((0, v.y, -0.025))
            d = V((v.x, 0, v.z + 0.025))
            r = d.length
            if r < 0.03:
                continue
            d /= r
            for dy in (-0.013, 0, 0.013):
                h = tr.ray_cast(c + d * 0.6 + V((0, dy, 0)), -d, 0.55)
                if h[0] is not None and 0.6 - h[3] + gap > r and 0.6 - h[3] < r + 0.06:
                    r = 0.6 - h[3] + gap
            s.p[i] = c + d * r
    return s


def wrinkle(p, _n=None):
    """soft creases: pulled from the armpits, gathered at the elbows and waist"""
    t, d = along(p)
    a = noise.noise(Vector((p.x * 9, p.y * 14, p.z * 9 + 3)))
    pit = math.hypot(abs(p.x) - 0.15, p.y - 1.27)
    w = 0.0035 * math.sin(pit * 95 + a * 3) * bell(pit, 0.07, 0.06)
    w += 0.004 * a * smooth(p.y, 1.32, 1.05)
    if d < 0.09 and t > 0.1:
        w += 0.0035 * math.sin(t * 150 + a * 4 + p.z * 25) * bell(t, 0.24, 0.07)
    return w


def torso(hem, loose=0.0, waist=0.0, neck=1.445):
    rows = [(hem - 0.03, 0.168 + loose, 0.118 + loose, 0.108 + loose), (0.93, 0.168 + loose, 0.118 + loose, 0.112 + loose), (1.0, 0.16 + loose - waist, 0.115 + loose - waist, 0.1 + loose - waist),
            (1.09, 0.156 + loose - waist, 0.112 + loose - waist, 0.1 + loose * 0.6 - waist), (1.2, 0.165 + loose * 0.7, 0.118 + loose * 0.5, 0.112), (1.28, 0.168, 0.112, 0.118), (1.32, 0.155, 0.097, 0.109, -0.03), (1.37, 0.112, 0.068, 0.084, -0.038), (1.42, 0.074, 0.05, 0.056, -0.035), (neck + 0.03, 0.06, 0.05, 0.05, -0.032)]
    rows = [r for r in rows if r[0] >= hem - 0.031]
    return loft([(rows[0][0], *rows[0][1:])] + [r for r in rows[1:] if r[0] > rows[0][0] + 0.01], 32)


def sleeves(length, r0, r1):
    out = []
    for s in both:
        S = Vector((SX, SHOULDER, -0.055))
        f = lambda t: (lambda q: Vector((q.x * s, q.y, q.z)))(S + AX * t)
        out.append(pipe([(f(-0.06), 0.045), (f(0.0), r0 - 0.008), (f(0.05), r0), (f(length * 0.5), (r0 + r1) / 2), (f(length), r1)]))
    return out


def rim_of(f):
    e = {}
    for q in f:
        for a, b in zip(q, q[1:] + q[:1]):
            e[(a, b)] = e.get((a, b), 0) + 1
    return [(a, b) for (a, b) in e if (b, a) not in e]


def hole(s, *how):
    s.cut = how
    return s


def open_up(s, f, lip=0.012):
    s, rim = clip(s, lambda v: f(v) >= 1)
    # ease the edge into an even curve
    side = {}
    for a, b in rim_of(s.f):
        if a in rim and b in rim:
            side.setdefault(a, []).append(b)
            side.setdefault(b, []).append(a)
    for _ in range(4):
        new = {i: s.p[i] * 0.5 + (s.p[k[0]] + s.p[k[1]]) * 0.25 for i, k in side.items() if len(k) == 2}
        for i, v in new.items():
            s.p[i] = v
    n = normals(s)
    m = {}
    for i in rim:
        m[i] = len(s.p)
        s.p.append(s.p[i] - n[i] * lip)
        s.t.append((0.6, 0.6, 0.6))
    s.f += [(b, a, m[a], m[b]) for a, b in rim_of(s.f) if a in m and b in m]
    return s


def neckline(s, rx=0.074, rz=0.068, dip=0.0):
    """open the top round the neck; dip lowers it at the front"""
    def f(v):
        if v.y < 1.2:
            return 9
        z = v.z + 0.034
        # the cloth runs nearly straight up beside the neck, so there the height decides where it ends
        top = 1.422 - (rx - 0.074) * 0.9 - dip * 0.7 * smooth(z, 0, 0.05)
        return math.hypot(v.x / rx, z / (rz + (dip if z > 0 else 0))) - (v.y - top) * 14
    return hole(s, f)


V = Vector


def throat(low, wide):
    """the opening of a shirt: round behind, down to a point in front"""
    def f(v):
        if v.y < 1.2:
            return 9
        z = v.z + 0.034
        back = math.hypot(v.x / 0.067, z / 0.062) - (v.y - 1.424 + 0.012 * smooth(z, 0, 0.05)) * 14
        return min(back, 1 + (abs(v.x) - wide * smooth(v.y, low, 1.425) ** 0.8) / 0.05) if z > 0.01 else back
    return f


def top_shape(hem, length, r0=0.064, r1=0.06, loose=0.0, waist=0.0, gap=0.007, neck=(0.074, 0.068, 0.012), amount=1.0, over=None):
    s = melt([torso(hem, loose, waist)] + (sleeves(length, r0, r1) if length else []))
    clear(s, gap, over)
    s.relax(3)
    crease(s, lambda p, n: wrinkle(p) * amount * 0.4)
    clear(s, 0.005, over, 3)
    if over:  # no ledge where the waistband is underneath
        s.relax(10, lambda v: bell(v.y, 0.985, 0.05) if arm_weight(v) < 0.02 else 0)
    return neckline(slice_(s, hem), *neck)


def skirt(rows, folds, n=56, thick=True):
    """rows are finely divided between the ones given"""
    fine = []
    for a, b in zip(rows, rows[1:]):
        for i in range(4):
            fine.append(tuple(lerp(x, y, i / 4) for x, y in zip(a, b)))
    return loft(fine + [rows[-1]], n, 2.1, True, folds)


# ------------------------------------------------------------- weights: which limb moves each point
def w_legs(p):
    k = smooth(p.y, KNEE + 0.06, KNEE - 0.06) if p.y < KNEE + 0.06 else 0
    k = 1 - smooth(p.y, KNEE - 0.06, KNEE + 0.06)
    w = (1 - smooth(p.y, 0.79, 0.97)) * lerp(1, smooth(abs(p.x), 0.0, 0.05), smooth(p.y, 0.74, 0.82))
    return (1 if p.x >= 0 else 2), w, k


def w_skirt(p):
    return 6, 1 - smooth(p.y, 0.8, 0.98), 1 - smooth(p.y, KNEE - 0.07, KNEE + 0.07)


def w_arm(p):
    t, _ = along(p)
    return (3 if p.x >= 0 else 4), arm_weight(p), smooth(t, 0.19, 0.29)


def w_top(p):
    if arm_weight(p) > 0.001:
        return w_arm(p)
    return w_skirt(p) if p.y < 0.98 else (0, 0, 0)


w_body = lambda p: (0, 0, 0)
w_head = lambda p: (5, smooth(p.y, 1.44, 1.53), 0)
w_left = lambda p: (3, 1, 1)
w_right = lambda p: (4, 1, 1)

parts = []


def part(name, shape, slot, tris, option=0, weights=w_body, rgb=None, ao=1.0, flat=False, posed=False, keep_tint=True):
    """tris: how many triangles close up, across the street and far away"""
    if rgb is not None:
        c = tuple(((rgb >> k & 255) / 255) ** 2.2 for k in (16, 8, 0))
        shape = Shape(shape.p, shape.f, [c] * len(shape.p))
    if SHOW:
        print("PART", round(time.time() - _t0, 1), name, len(shape.p), flush=True)
    parts.append(dict(name=name, s=shape, slot=slot, tris=tris, opt=option, w=weights, ao=ao, flat=flat, posed=posed))
    return shape


both = (1, -1)
import time
_t0 = time.time()
# ---- skin
for h_, e_, o_ in ((head_m, eyes, MALE), (head_f, eyes_f, FEMALE + 4), (head_s, eyes_s, hair('sleek')), (head_b, eyes_b, BOY), (head_g, eyes_g, GIRL)):
    part('head', h_, SKIN, (4200, 1000, 180), o_, w_head, ao=0.45)
    part('eyes', e_, FIXED, (400, 172, 0), o_, w_head, ao=0.3)
plain = lambda s: Shape(s.p, s.f)
# skin under the blouse lies a little deeper than the skin in its opening, or it would come through at the shoulders
bn = normals(bust)
bust = Shape([v - n * 0.017 * smooth(math.hypot(v.x / 0.1, (v.z + 0.034) / 0.09), 0.92, 1.12) * smooth(v.y, 1.15, 1.22) for v, n in zip(bust.p, bn)], bust.f, bust.t)
under = lambda v: V((v.x * (1 - 0.3 * smooth(v.y, 1.425, 1.465)), v.y - 0.012 * smooth(abs(v.x), 0.055, 0.085) * smooth(v.y, 1.37, 1.41), -0.035 + (v.z + 0.035) * (1 - 0.3 * smooth(v.y, 1.425, 1.465))))  # its upper edge inside the neck
bare = body.pick(lambda v: 0.93 < v.y < 1.47 and arm_weight(v) < 0.995 and abs(v.x) < 0.25)
bare = Shape([v - n * 0.006 * (1 - smooth(v.y, 1.33, 1.4)) for v, n in zip(bare.p, normals(bare))], bare.f).moved(under)
part('bare', clip(bare, lambda v: v.y < 1.33 or abs(v.x) > 0.1)[0], SKIN, (900, 380, 80), top('vest'), w_top, ao=0.6)
bust = clip(bust.moved(under), lambda v: v.y < 1.345)[0]
part('bust', bust, SKIN, (1000, 420, 90), top('saree'), w_top, ao=0.6)
part('barearm', arm, SKIN, (900, 320, 90), top('vest'), w_arm, ao=0.6)
# under a sleeve it lies deeper
sunk = Shape([v - n * 0.013 * (1 - smooth(along(v)[0], 0.07, 0.125)) for v, n in zip(arm.p, normals(arm))], arm.f, arm.t)
part('arm', sunk, SKIN, (900, 320, 90), top('tshirt shortShirt saree blouse kurta longSaree'), w_arm, ao=0.6)
part('hand', hand, SKIN, (1500, 320, 44), 0, w_arm, ao=0.5)
part('leg', leg, SKIN, (800, 300, 90), lower('shorts kneeDress sarong'), w_legs, ao=0.6)
part('foot', foot, SKIN, (900, 220, 44), acc('sandals'), w_legs, ao=0.6)
part('ankle', body.pick(lambda v: 0.06 < v.y < 0.17), SKIN, (160, 80, 30), 0, w_legs, ao=0.6)

# ---- shoes and sandals: soles follow the foot's outline
fz0, fz1 = min(v.z for v in foot.p), max(v.z for v in foot.p)
fx = sum(v.x for v in foot.p if v.x > 0) / sum(1 for v in foot.p if v.x > 0)
FL = fz1 - fz0


def last(y, grow, t0=0.0, t1=1.0, n=30, s=1):
    """a foot-shaped outline at height y"""
    r = []
    for k in range(n):
        q = k / n * math.tau
        t = 0.5 - 0.5 * math.cos(q)
        z = lerp(fz0 - grow, fz1 + grow, lerp(t0, t1, t))
        w = (0.030 + 0.014 * smooth(t, 0.25, 0.72)) * (max(0, 1 - abs(2 * t - 1) ** 3.2)) ** 0.5 + grow * abs(math.sin(q))
        r.append(Vector((s * (lerp(fx, LEGX, smooth(y, 0.045, 0.1)) + 0.004 * smooth(t, .4, .8) + (w if q < math.pi else -w)), y, z)))
    return r


def shoe(s):
    upper = [last(0.018, 0.008, s=s), last(0.035, 0.007, s=s), last(0.05, 0.002, 0.0, 0.97, s=s), last(0.066, -0.005, 0.0, 0.84, s=s), last(0.084, -0.006, 0.0, 0.6, s=s), last(0.1, -0.002, 0.0, 0.47, s=s)]
    return ring_shape(upper)


sole = lambda s, g, y: ring_shape([last(0.0, g - 0.003, s=s), last(0.004, g, s=s), last(y, g, s=s), last(y + 0.002, g - 0.002, s=s)])
part('shoe', add(*[shoe(s) for s in both]), SHOE, (560, 240, 60), without('sandals'), w_legs)
part('sole', add(*[sole(s, 0.012, 0.018) for s in both]), FIXED, (240, 0, 0), without('sandals'), w_legs, rgb=0x8a8680)
part('sandal', add(*[sole(s, 0.006, 0.012) for s in both]), SHOE, (240, 100, 40), acc('sandals'), w_legs)


def strap(s, z, w, lift):
    def f(u, v):
        a = math.pi * u
        q = Vector((s * (fx + 0.004 + math.cos(a) * 0.056), 0.012 + math.sin(a) * 0.075, z + (v - 0.5) * w - 0.02 * math.sin(a)))
        return q
    g = [[f(i / 12, j / 2) for j in range(3)] for i in range(13)]
    p = [q for r in g for q in r]
    out = Shape(p, [(i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3) for i in range(12) for j in range(2)])
    tr = foot.tree()
    for i, v in enumerate(out.p):
        c = Vector((s * fx, 0.02, v.z))
        h = tr.ray_cast(c + (v - c).normalized() * 0.15, -(v - c).normalized(), 0.15)
        if h[0]:
            out.p[i] = h[0] + (v - c).normalized() * lift
    return add(out, Shape(out.p, [q[::-1] for q in out.f]))


part('strap', add(*[strap(s, fz0 + FL * 0.66, 0.045, 0.004) for s in both]), SHOE, (190, 90, 0), acc('sandals'), w_legs)

# ---- tucked in
SHIRT_V, CAMP_V = 1.368, 1.335  # how far down the two shirts are open
shirt = part('shirt', hole(top_shape(0.975, 0.465, 0.062, 0.043, 0.004, 0.0, amount=1.2), throat(SHIRT_V, 0.036)), TOPC, (2200, 700, 170), top('shirt'), w_top)
blouse = part('blouse', top_shape(0.965, 0.12, 0.06, 0.058, 0.0, 0.008, 0.006, (0.085, 0.075, 0.03), 0.7), TOPC, (1400, 480, 130), top('blouse'), w_top)

# ---- below the waist
hips = lambda g: loft([(0.8, 0.155 + g, 0.105 + g, 0.125 + g, -0.03), (0.87, 0.162 + g, 0.11 + g, 0.13 + g, -0.03), (0.94, 0.155 + g, 0.112 + g, 0.11 + g, -0.025), (1.0, 0.142 + g, 0.106 + g, 0.092 + g)])


def trouser_legs(bottom, r, flare=0.0):
    out = []
    for s in both:
        x = LEGX * s
        path = [(0.9, 0.084, -0.03), (0.72, 0.08, -0.03), (0.6, 0.071, -0.028), (0.5, 0.064, -0.03), (0.36, 0.06, -0.045), (0.2, 0.055, -0.06), (0.05, 0.056, -0.06)]
        pts = [((x, y, z), q * r + flare) for y, q, z in path if y > bottom] + [((x, bottom, path[-1][2] if bottom < 0.2 else -0.03), (0.055 * r if bottom < .2 else 0.08 * r) + flare)]
        out.append(pipe(pts, 18))
    return out


def leg_folds(p, n):
    a = noise.noise(Vector((p.x * 12, p.y * 9, p.z * 12)))
    w = 0.004 * math.sin(p.y * 120 + a * 5 + p.z * 30) * (bell(p.y, 0.5, 0.08) + 0.9 * bell(p.y, 0.13, 0.06))
    return w + 0.003 * math.sin(math.hypot(p.x, p.y - 0.8) * 110 + a * 3) * bell(math.hypot(p.x, p.y - 0.82), 0.05, 0.06) * (1 if p.z > -0.03 else .4)


def trousers(bottom, r, flare=0.0):
    s = melt([hips(0.004)] + trouser_legs(bottom - 0.03, r, flare), 0.011, 4)
    clear(s, 0.006, [shirt])
    s.relax(14, lambda v: bell(v.y, 0.87, 0.07) if v.z > 0 and abs(v.x) < 0.09 else 0)
    s.relax(1)
    return slice_(slice_(crease(s, lambda p, n: leg_folds(p, n) * 0.45), bottom), 0.99, above=False)


long_t = part('trousers', trousers(0.07, 1.06), LOWC, (1700, 560, 150), lower('trousers'), w_legs)
short_t = part('shorts', trousers(0.5, 1.1, 0.006), LOWC, (1100, 380, 100), lower('shorts'), w_legs)
belt = loft([(0.965, 0.151, 0.115, 0.101), (0.968, 0.153, 0.117, 0.103), (0.996, 0.151, 0.115, 0.101), (0.999, 0.149, 0.113, 0.099)], 28)
part('belt', clear(belt, 0.011), FIXED, (190, 90, 0), lower('trousers'), w_body, rgb=0x1c1512)
part('buckle', add(blob((0, 0.981, 0.098), (0.018, 0.014, 0.006), 8, 5)), FIXED, (60, 0, 0), lower('trousers'), w_body, rgb=0xb9b2a0)

wrap = [(0.075, 0.178, 0.135, 0.135, -0.03), (0.3, 0.172, 0.13, 0.13, -0.03), (0.6, 0.176, 0.134, 0.142, -0.03), (0.86, 0.174, 0.124, 0.14, -0.03), (0.95, 0.166, 0.12, 0.118, -0.025), (1.0, 0.15, 0.113, 0.1)]


def sarong_folds(q, y):
    f = smooth(1.05 - y, 0.1, 0.8)
    front = math.atan2(math.sin(q - 1.9), math.cos(q - 1.9))
    return 0.05 * smooth(front, -0.06, 0.0) * (1 - smooth(front, 0.0, 0.9)) * (0.5 + f) + 0.02 * f * math.sin(q * 7 + y * 3)


s_ = clear(skirt(wrap, sarong_folds, 60), 0.01, [shirt])
part('sarong', s_, LOWC, (900, 380, 100), lower('sarong'), w_skirt)

line = [(0.05, 0.27, 0.225, 0.225, -0.03), (0.3, 0.232, 0.19, 0.195, -0.03), (0.6, 0.198, 0.155, 0.165, -0.03), (0.86, 0.174, 0.122, 0.142, -0.03), (0.95, 0.162, 0.116, 0.114, -0.025), (1.0, 0.146, 0.11, 0.097)]
swing = lambda k, a: (lambda q, y: a * smooth(1.0 - y, 0.05, 0.9) * (math.sin(q * k + math.sin(q * 2) * 1.2 + y * 2) + 0.4 * math.sin(q * (k * 2 - 1) + 2)))
part('skirt', clear(skirt(line, swing(11, 0.055), 72), 0.009, [blouse, shirt]), LOWC, (1500, 460, 100), lower('longSkirt'), w_skirt)
knee = [(0.46, 0.245, 0.2, 0.205, -0.03), (0.6, 0.222, 0.175, 0.185, -0.03), (0.75, 0.196, 0.145, 0.165, -0.03), (0.88, 0.172, 0.12, 0.138, -0.03), (0.95, 0.16, 0.115, 0.113, -0.025), (1.0, 0.146, 0.11, 0.097)]
part('dress', clear(skirt(knee, swing(10, 0.06), 64), 0.009, [blouse, shirt]), LOWC, (1100, 400, 100), lower('kneeDress'), w_skirt)


def pleats(q, y):
    """a saree: straight, with pressed pleats tucked in at the front"""
    f = smooth(1.0 - y, 0.0, 0.9)
    d = math.atan2(math.sin(q - 1.45), math.cos(q - 1.45))
    m = 1 - smooth(abs(d), 0.32, 0.5)
    return m * (0.05 + 0.05 * f) * (0.6 + 0.5 * math.sin(d * 34)) + 0.025 * f * math.sin(q * 5 + y * 5) * (1 - m)


fall = [(0.045, 0.205, 0.165, 0.165, -0.03), (0.3, 0.187, 0.148, 0.15, -0.03), (0.6, 0.182, 0.14, 0.152, -0.03), (0.86, 0.174, 0.122, 0.142, -0.03), (0.95, 0.163, 0.116, 0.115, -0.025), (1.0, 0.148, 0.111, 0.098)]
sk = clear(skirt(fall, pleats, 110), 0.009)
part('sareeskirt', sk, LOWC, (1700, 480, 110), lower('sareeSkirt'), w_skirt)
hem_ = skirt([(0.047, 0.208, 0.168, 0.168, -0.03), (0.062, 0.2075, 0.1675, 0.1675, -0.03), (0.078, 0.2065, 0.1665, 0.1665, -0.03)], pleats, 80)
part('hem', hem_, FIXED, (420, 160, 0), lower('sareeSkirt'), w_skirt, rgb=0xc79a3a)

# ---- above the waist
tee = part('tshirt', top_shape(0.85, 0.165, 0.066, 0.07, 0.006, 0.0, over=[long_t, short_t, s_]), TOPC, (1700, 560, 150), top('tshirt'), w_top)
camp = part('camp', hole(top_shape(0.835, 0.19, 0.068, 0.076, 0.011, 0.0, over=[long_t, short_t, s_]), throat(CAMP_V, 0.05)), TOPC, (1800, 560, 150), top('shortShirt'), w_top)
hood = part('hoodie', top_shape(0.86, 0.46, 0.074, 0.056, 0.018, -0.002, 0.014, (0.08, 0.075, 0.012), 1.7, [long_t, short_t, s_]), TOPC, (2000, 640, 160), top('hoodie'), w_top)
crop = part('choli', top_shape(1.13, 0.14, 0.057, 0.054, -0.004, 0.0, 0.005, (0.1, 0.085, 0.045), 0.5), TOPC, (1100, 400, 110), top('saree'), w_top)
vest = melt([torso(0.86, 0.002)], 0.011, 4)
clear(vest, 0.006, [long_t, short_t, s_])
vest = crease(vest.relax(2), lambda p, n: wrinkle(p) * 0.3)
clear(vest, 0.009, [long_t, short_t, s_], 3)
vest = neckline(slice_(vest, 0.86), 0.092, 0.085, 0.05)
part('vest', vest, TOPC, (1200, 420, 120), top('vest'), w_top)


def band(name, pts, width, over, lift, n=30, m=4, ripple=None, snap=0.0):
    """cloth or webbing laid over the body along a line; width goes along the given side vector"""
    P = [Vector(p) for p, _ in pts]
    S = [Vector(q) for _, q in pts]
    g = []
    for i in range(n + 1):
        t = i / n * (len(P) - 1)
        a = min(int(t), len(P) - 2)
        u = t - a
        c = lambda L: 0.5 * ((2 * L[a]) + (L[a + 1] - L[max(a - 1, 0)]) * u + (2 * L[max(a - 1, 0)] - 5 * L[a] + 4 * L[a + 1] - L[min(a + 2, len(L) - 1)]) * u * u + (3 * L[a] - L[max(a - 1, 0)] - 3 * L[a + 1] + L[min(a + 2, len(L) - 1)]) * u ** 3)
        g.append([c(P) + c(S) * (j / m - 0.5) * width for j in range(m + 1)])
    p = [q for r in g for q in r]
    f = [(i * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j + 1, (i + 1) * (m + 1) + j) for i in range(n) for j in range(m)]
    s = Shape(p, f)
    trees = [btree] + [o.tree() for o in over]
    for _ in range(3):
        for i, v in enumerate(s.p):
            for tr in trees:
                q, nn, _f, d = tr.find_nearest(v, 0.2)
                if q is not None and (v - q).dot(nn) < lift:
                    s.p[i] = v = v + nn * (lift - (v - q).dot(nn))
        if snap:  # no floating either
            for i, v in enumerate(s.p):
                q, nn, _f, d = min((tr.find_nearest(v, 0.2) for tr in trees[1:]), key=lambda h: h[3] if h[0] else 9)
                if q is not None and lift < d < snap:
                    s.p[i] = q + (v - q) * (lift / d)
        else:
            s.relax(1, k=0.4)
    if ripple:
        for i in range(n + 1):
            for j in range(m + 1):
                s.p[i * (m + 1) + j] += ripple(i / n, j / m)
    back = Shape([v.copy() for v in s.p], [q[::-1] for q in f])
    return add(s, back), s


drape = [((-0.175, 0.985, -0.02), (0.1, 1, 0.1)), ((-0.12, 1.04, 0.1), (0.35, 1, 0)), ((-0.01, 1.16, 0.15), (-0.75, 0.8, 0)), ((0.07, 1.31, 0.12), (-0.95, 0.55, 0)), ((0.115, 1.42, 0.0), (-0.8, 0.1, 0.1)), ((0.12, 1.34, -0.13), (-0.9, 0.0, 0)), ((0.115, 1.1, -0.17), (-1.0, 0, 0)), ((0.12, 0.85, -0.2), (-1.05, 0, 0)), ((0.125, 0.62, -0.2), (-1.05, 0, 0))]
pal, front = band('pallu', drape, 0.17, [crop, sk], 0.013, 44, 12, lambda u, v: V((0, 0, 0.006 * math.sin(v * 22) * (1 if u < .5 else -1))))
w_pallu = lambda p: (6, (1 - smooth(p.y, 0.7, 1.0)) * 0.6, 0) if p.y < 1.0 else (0, 0, 0)
part('pallu', pal, LOWC, (1500, 440, 110), top('saree'), w_pallu)
rows_ = 13
edge = [i for i in range(len(front.p)) if i % rows_ in (0, 1)]
gold = Shape([front.p[i // rows_ * rows_ + i % rows_] + normals(front)[i] * 0.0018 * k for k in (1, -1) for i in edge],
             [(a * 2 + o, a * 2 + 1 + o, a * 2 + 3 + o, a * 2 + 2 + o)[::d] for o, d in ((0, 1), (len(edge), -1)) for a in range(len(edge) // 2 - 1)])
part('border', gold, FIXED, (170, 86, 0), top('saree'), w_pallu, rgb=0xc79a3a)


def collar(base, f, low, fall, spread):
    """a turned-down collar: it stands on the edge of the opening, folds over and lies on the shirt, with a point each side"""
    op = open_up(Shape(base.p, base.f), f)
    n0, tr = len(op.p), base.tree()
    inner = [v for v in op.p if v.y > low + 0.02 and 0.9 < f(v) < 1.3 and v.y > 1.3]
    out = []
    for s in both:
        # the edge from the nape round to the front, evened out
        pts = {}
        for v in inner:
            if v.x * s < -0.004: continue
            a = math.atan2(v.x * s, -(v.z + 0.034)); pts.setdefault(round(a * 9), []).append(v)
        line = [sum(q, V()) / len(q) for _, q in sorted(pts.items())]
        line[0].x = 0
        for _ in range(3): line = [line[0]] + [(line[i - 1] + line[i] * 2 + line[i + 1]) / 4 for i in range(1, len(line) - 1)] + [line[-1]]
        high = max(v.y for v in line if v.z < -0.02)  # level round the back
        for i, v in enumerate(line): v.y = lerp(high, v.y, smooth(v.z, -0.05, 0.01))
        run = [0.0]
        for u, w in zip(line, line[1:]): run.append(run[-1] + (w - u).length)
        def at(t):
            t *= run[-1]; i = max(1, next((k for k, q in enumerate(run) if q >= t), len(run) - 1))
            return line[i - 1].lerp(line[i], (t - run[i - 1]) / max(1e-6, run[i] - run[i - 1]))
        n, g = 22, []
        for i in range(n + 1):
            u = i / n * 0.97; q = at(u); o = V((q.x, 0, q.z + 0.034)).normalized(); fr = smooth(u, 0.5, 1.0)
            o = (o + V((s * 0.9 * fr, 0, 0))).normalized()
            up = 0.017 * (1 - 0.7 * smooth(u, 0.45, 1.0)); wide = fall + spread * bell(u, 0.86, 0.2) - 0.012 * smooth(u, 0.9, 1.0)
            row = [q - o * 0.002 - V((0, 0.006, 0)), q - o * 0.003 + V((0, up * 0.55, 0)), q - o * 0.002 + V((0, up, 0)), q + o * 0.004 + V((0, up + 0.004, 0)), q + o * 0.010 + V((0, up - 0.002, 0))]
            # over and down: along the shirt from there
            for k in range(1, 5):
                d = k / 4; p = q + o * (0.012 + wide * (0.32 + 0.5 * fr) * d) + V((0, (up - 0.008) * (1 - d) - wide * (0.95 - 0.25 * fr) * d, 0.004 * d))
                c, nn, _f, dd = tr.find_nearest(p, 0.2)
                if c is not None:
                    side, want = (p - c).dot(nn), 0.0045 + 0.005 * (1 - d)
                    if side < want or d > 0.4: p += nn * ((want - side) * (1 if side < want else smooth(d, 0.4, 1.0)))
                row.append(p)
            g.append(row)
        for _ in range(3):
            g = [g[0]] + [[a.lerp((b + c) / 2, 0.5 if k > 4 else 0.25) for k, (b, a, c) in enumerate(zip(g[i - 1], g[i], g[i + 1]))] for i in range(1, n)] + [g[-1]]
        m = len(g[0]); p = [q for row in g for q in row]
        q = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(n) for j in range(m - 1)]
        t = [((0.8, 0.86, 0.95, 1, 1, 1, 1, 1, 0.94)[k % m],) * 3 for k in range(len(p))]
        out += [Shape(p, q, t), Shape([v.copy() for v in p], [x[::-1] for x in q], list(t))]
    return add(*out)


part('collar', collar(shirt, throat(SHIRT_V, 0.036), SHIRT_V, 0.034, 0.022), TOPC, (720, 220, 60), top('shirt'), w_body, ao=0.6)
part('collar', collar(camp, throat(CAMP_V, 0.05), CAMP_V, 0.04, 0.026), TOPC, (720, 220, 60), top('shortShirt'), w_body, ao=0.6)
for base, names, y0, y1 in ((shirt, 'shirt', 0.985, SHIRT_V), (camp, 'shortShirt', 0.85, CAMP_V)):
    pl, one = band('placket', [((0, y0 + (y1 - 0.004 - y0) * i / 4, 0.16), (1, 0, 0)) for i in range(5)], 0.026, [base], 0.0025, 20, 2, snap=0.2)
    part('placket', Shape(one.p, one.f), TOPC, (56, 28, 0), top(names), w_body, ao=0.4)
    btn = []
    tr = base.tree()
    for i in range(6):
        y = y0 + 0.04 + i * (y1 - 0.02 - y0 - 0.04) / 5
        h = tr.ray_cast(V((0, y, 0.4)), V((0, 0, -1)))
        if h[0]:
            btn.append(blob((0, y, h[0].z + 0.005), (0.005, 0.005, 0.002), 7, 4))
    part('buttons', add(*btn), FIXED, (150, 0, 0), top(names), w_body, rgb=0xe6e2d8)
part('hoodback', (lambda s: s.relax(4))(clear(melt([pipe([((-0.105, 1.425, -0.07), 0.034), ((-0.06, 1.41, -0.135), 0.045), ((0, 1.4, -0.15), 0.05), ((0.06, 1.41, -0.135), 0.045), ((0.105, 1.425, -0.07), 0.034)])], 0.011, 4), 0.02)), TOPC, (520, 200, 60), top('hoodie'), w_body)
pk = band('pocket', [((-0.09, 0.97, 0.16), (0, 1, 0)), ((0, 0.97, 0.18), (0, 1, 0)), ((0.09, 0.97, 0.16), (0, 1, 0))], 0.13, [hood], 0.006, 12, 5, snap=0.2)[1]
part('pocket', Shape(pk.p, pk.f), TOPC, (80, 40, 0), top('hoodie'), w_body)

# ------------------------------------------------------------- hair, laid over the skull
def skull(a, e):
    d = V((math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)))
    h = htree.ray_cast(HC + d * 0.3, -d, 0.3)
    return (h[0] - HC).length if h[0] else 0.1, d


def strands(a, e, k=1.0):
    n = noise.noise(V((a * 9, e * 1.2, 1.7))) * 0.6 + noise.noise(V((a * 23, e * 2.1, 5))) * 0.4
    return tuple([max(0.35, min(1.25, 0.95 + 0.75 * n * k))] * 3)


def cap(thick, n=60, m=16, line=hairline, bump=None, part_=True, k=1.0, fade=0.13):
    p, f, t = [], [], []
    for i in range(n):
        a = i / n * math.tau - math.pi
        lo = line(a)
        for j in range(m):
            v = j / (m - 1)
            e = lerp(lo, math.pi / 2 - 0.02, v)
            r, d = skull(a, max(e, -0.75) if e < 0 else e)
            th = thick(a, e) * (0.12 + 0.88 * smooth(v, 0, 0.16))
            q = HC + d * (r + max(th, 0.0024))  # never so thin that the scalp comes through
            if bump:
                q += d * bump(q)
            if part_ and q.z > -0.05:  # a parting on top
                q.y -= 0.005 * bell(q.x - 0.012, 0, 0.007) * smooth(e, 0.7, 1.0)
            p.append(q)
            t.append(strands(a if part_ else a * 2, e, k))
    for i in range(n):
        for j in range(m - 1):
            a, b = i * m + j, ((i + 1) % n) * m + j
            f.append((a, b, b + 1, a + 1))
    f.append(tuple(i * m + m - 1 for i in range(n))[::-1])
    s = oriented(Shape(p, f, t), HC)

    def thinning(v):
        d = (v - HC).normalized(); a = math.atan2(d.x, d.z)
        return 1 - smooth(math.asin(max(-1, min(1, d.y))), line(a) - 0.03, line(a) + fade * 1.15)
    s.hairy = thinning
    return s


def curtain(bottom, thick, a0, spread=0.0, n=44, m=16, tuck=0.0):
    """hair hanging from the crown: from a0 round the back to -a0"""
    p, f, t = [], [], []
    for side in (0, 1):
        for i in range(n + 1):
            a = lerp(a0, math.tau - a0, i / n)
            edge = smooth(min(i, n - i) / n, 0, 0.09)
            for j in range(m):
                v = j / (m - 1)
                y = lerp(HC.y + 0.075, bottom + 0.012 * math.sin(a * 5), v)
                e = math.asin(max(-0.42, min(0.8, (y - HC.y) / 0.105)))
                r, d = skull(a, e)
                rr = r * math.cos(e)
                back = 0.5 - 0.5 * math.cos(a)
                hang = smooth(HC.y - 0.02 - y, 0, 0.1)
                rr = lerp(rr, 0.088 + spread * back, hang) + thick * (0.35 + 0.65 * edge) * (1 - tuck * smooth(v, 0.7, 1))
                rr -= side * lerp(0.004, 0.02, hang) * edge
                x, z = math.sin(a) * rr, math.cos(a) * rr
                q = V((x, y, HC.z + z))
                if q.y < 1.47:  # over the shoulders and down the back
                    c, nn, _f, dd = btree.find_nearest(q, 0.2)
                    if c is not None and (q - c).dot(nn) < 0.022 - side * 0.012:
                        q += nn * (0.022 - side * 0.012 - (q - c).dot(nn))
                p.append(q)
                t.append(strands(a * 1.6, y * 5))
    w = (n + 1) * m
    for i in range(n):
        for j in range(m - 1):
            a, b = i * m + j, (i + 1) * m + j
            f += [(a, a + 1, b + 1, b), (w + a, w + b, w + b + 1, w + a + 1)]
        f.append((i * m + m - 1, w + i * m + m - 1, w + (i + 1) * m + m - 1, (i + 1) * m + m - 1))
    for i in (0, n):
        for j in range(m - 1):
            a = i * m + j
            q = (a, w + a, w + a + 1, a + 1)
            f.append(q if i == 0 else q[::-1])
    return oriented(Shape(p, f, t))


parted.t = [strands(math.atan2(v.x, v.z - HC.z) * 1.5, v.y * 8) for v in parted.p]
side = lambda q: q.x - 0.028
crop_ = cap(lambda a, e: 0.0045 + 0.0135 * smooth(e, 0.15, 0.85), 84, 24, part_=False, fade=0.2,
            bump=lambda q: smooth(q.y, 1.645, 1.7) * (0.005 * noise.noise(V((q.x * 34 + q.z * 20, q.y * 20, q.z * 60))) + 0.0025 * noise.noise(q * 110) - 0.006 * bell(side(q), 0, 0.004) * smooth(q.z, -0.04, 0.0)))
part('hair', crop_, HAIRC, (1700, 440, 90), hair('short'), w_head, ao=0.5)
part('buzz', cap(lambda a, e: 0.0032, 44, 12, part_=False, k=0.25, fade=0.24), HAIRC, (520, 200, 70), hair('buzz'), w_head, ao=0.3)
part('haircap', cap(lambda a, e: 0.011), HAIRC, (1300, 380, 90), hair('long bun ponytail bob'), w_head, ao=0.4)
part('longhair', curtain(1.27, 0.013, 1.78, 0.02, m=22), HAIRC, (1300, 380, 90), hair('long'), w_head, ao=0.5)
part('bob', curtain(1.505, 0.018, 1.0, 0.026, tuck=0.6), HAIRC, (900, 300, 80), hair('bob'), w_head, ao=0.5)


def tinted(s, c):
    s.t = [strands(math.atan2(v.y - c[1], v.x - c[0]) * 1.3, v.z * 9) for v in s.p]
    return s


bun_c = (0, 1.655, -0.135)
part('bun', tinted(crease(blob(bun_c, (0.05, 0.047, 0.036), 26, 16), lambda p, n: 0.0035 * math.sin(math.atan2(p.y - bun_c[1], p.x) * 2 + math.hypot(p.x, p.y - bun_c[1]) * 240)), bun_c), HAIRC, (420, 150, 40), hair('bun'), w_head, ao=0.6)
tail = melt([pipe([((0, 1.68, -0.105), 0.022), ((0, 1.685, -0.135), 0.024), ((0, 1.655, -0.165), 0.032), ((0, 1.57, -0.175), 0.034), ((0, 1.47, -0.17), 0.028), ((0, 1.38, -0.168), 0.012)], 20)], 0.008, 2)
tail.t = [strands(v.x * 40, v.y * 3 + v.z * 9) for v in tail.p]
part('tail', tail, HAIRC, (520, 170, 44), hair('ponytail'), w_head, ao=0.5)
curl = cap(lambda a, e: 0.007 + 0.017 * smooth(e, -0.1, 0.8), 84, 24, bump=lambda q: 0.006 * noise.noise(q * 62) + 0.003 * noise.noise(q * 130), part_=False, fade=0.18)
curl.t = [tuple([max(0.4, min(1.25, 0.95 + 1.1 * noise.noise(v * 62)))] * 3) for v in curl.p]
part('curls', curl, HAIRC, (1500, 420, 90), hair('curly'), w_head, ao=0.5)


def finer(s, cuts):
    ob = raw('f', s.p, s.f, 'skin')
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    bm.to_mesh(ob.data)
    bm.free()
    return from_ob(ob)


fine_face = finer(head_m.pick(lambda v: v.y < 1.62 and v.z > -0.04 and v.y > 1.45), 1)


ey = sum(p.y for p in eyes.p) / len(eyes.p)
mouth = float(_m[1])
def closest_tint(tr, s, v):
    q, n, f, d = tr.find_nearest(v)
    w = [1 / ((s.p[i] - q).length + 1e-5) for i in s.f[f]]
    return s.f[f], [x / sum(w) for x in w]


def on_arm(s, t):
    q = V((SX, SHOULDER, -0.055)) + AX * t
    return V((q.x * s, q.y, q.z))


# ---- a loose collarless shirt with the sleeves rolled up, worn out
kurta = top_shape(0.8, 0.238, 0.066, 0.055, 0.012, 0.004, 0.012, (0.096, 0.088, 0.016), 1.4, [long_t, short_t])
kurta.relax(8, lambda v: bell(v.y, 0.95, 0.08) if arm_weight(v) < 0.02 else 0)
clear(kurta, 0.011)
for i, v in enumerate(kurta.p):  # smooth where the cuffs go round
    t, d = along(v)
    if t > 0.2 and arm_weight(v) > 0.9 and d > 0.064:
        c = on_arm(1 if v.x > 0 else -1, t)
        kurta.p[i] = c + (v - c) * (0.064 / d)
hole(kurta, lambda v: 9 if v.y < 1.2 else math.hypot(v.x / 0.096, (v.z + 0.034) / (0.088 + (0.016 if v.z > -0.034 else 0))) - max(0, v.y - 1.47) * 14)
part('kurta', kurta, TOPC, (2700, 760, 170), top('kurta'), w_top)


# two turns of cloth at each elbow
part('cuff', add(*[pipe([(on_arm(s, t), r) for t, r in ((0.216, 0.06), (0.221, 0.073), (0.25, 0.073), (0.254, 0.068), (0.258, 0.071), (0.278, 0.069), (0.282, 0.055))], 18) for s in both]), TOPC, (560, 200, 40), top('kurta'), w_top, ao=0.7)


def stand():
    """a band collar, open at the throat"""
    out, seam = [], kurta.tree()
    ang = lambda u: lerp(math.pi * 0.5 * 0.86, -math.pi * 0.5, u)
    rim = lambda a, k, s=1: V((s * math.cos(a) * 0.096 * k, 1.7, -0.034 + math.sin(a) * (0.088 + (0.016 if math.sin(a) > 0 else 0)) * k))
    # it stands on the shirt just outside the opening, whose height varies round the neck
    ys = [(lambda h: h[0].y if h[0] else 1.4)(seam.ray_cast(rim(ang(i / 16), 1.05), V((0, -1, 0)))) for i in range(17)]
    ys = [max(ys[10:]) - 0.004 if i > 10 else y for i, y in enumerate(ys)]  # level round the back
    for _ in range(3):
        ys = [(ys[max(i - 1, 0)] + 2 * ys[i] + ys[min(i + 1, 16)]) / 4 for i in range(17)]
    for s in both:
        def f(u, v):
            q = rim(ang(u), 1.05 + 0.05 * smooth(u, 0.55, 0.75) - 0.12 * v, s)
            q.y = ys[round(u * 16)] - 0.008 + (0.042 - 0.012 * (1 - u) ** 6) * v
            return q
        n, m = 16, 2
        p = [f(i / n, j / m) for i in range(n + 1) for j in range(m + 1)]
        q = [(i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3) for i in range(n) for j in range(m)]
        out += [Shape(p, q), Shape([v.copy() for v in p], [x[::-1] for x in q])]
    # a yoke under the shirt, so that nothing shows below the band at the back
    n, p = 24, []
    for i in range(n + 1):
        a = lerp(-0.5, -math.pi + 0.5, i / n)
        for k, dy in ((1.02, 0.004), (1.12, -0.012), (1.2, -0.03), (1.26, -0.055)):
            q = rim(a, k)
            q.y = max(ys[10:]) + dy
            c, nn, _f, d = btree.find_nearest(q, 0.2)
            if (q - c).dot(nn) < 0.0075:
                q += nn * (0.0075 - (q - c).dot(nn))
            p.append(q)
    q = [(i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4) for i in range(n) for j in range(3)]
    out += [Shape(p, q), Shape([v.copy() for v in p], [x[::-1] for x in q])]
    return add(*out)


part('collar', stand(), TOPC, (560, 200, 40), top('kurta'), w_body, ao=0.6)
one = band('placket', [((0, 0.815 + 0.575 * i / 4, 0.16), (1, 0, 0)) for i in range(5)], 0.03, [kurta], 0.0028, 20, 2, snap=0.2)[1]
part('placket', Shape(one.p, one.f, [((0.86, 1, 0.86)[i % 3],) * 3 for i in range(len(one.p))]), TOPC, (80, 28, 0), top('kurta'), w_body, ao=0.4)
tr = kurta.tree()
btn = [blob((0, y, h[0].z + 0.005), (0.0055, 0.0055, 0.002), 7, 4) for y in (0.88, 0.99, 1.1, 1.21, 1.32) for h in [tr.ray_cast(V((0, y, 0.4)), V((0, 0, -1)))] if h[0]]
part('buttons', add(*btn), FIXED, (140, 0, 0), top('kurta'), w_body, rgb=0xc9c4b8)
one = band('pocket', [((x, 1.215, 0.16), (0, 1, 0)) for x in (0.045, 0.08, 0.115)], 0.09, [kurta], 0.0035, 10, 5, snap=0.2)[1]
part('pocket', Shape(one.p, one.f, [((0.82 if i // 6 in (0, 10) or i % 6 in (0, 5) else 1),) * 3 for i in range(len(one.p))]), TOPC, (100, 30, 0), top('kurta'), w_body, ao=0.4)

# ---- short at the sides, longer and tousled on top, brushed up off the forehead
up = lambda e: smooth(e, 0.45, 1.05)
front = lambda a: 0.5 + 0.5 * math.cos(a)
low = lambda a: hairline(a) - 0.13 * bell(math.atan2(math.sin(a), math.cos(a)), 0, 0.75)
swept = cap(lambda a, e: 0.006 + up(e) * (0.012 + 0.012 * front(a)), 84, 24, line=low, part_=False,
            bump=lambda q: smooth(q.y, 1.665, 1.71) * (0.0085 * noise.noise(V((q.x * 75, q.y * 24, q.z * 30))) + 0.004 * noise.noise(q * 120)))
swept.t = [tuple([max(0.45, min(1.25, 0.9 + 0.9 * noise.noise(V((v.x * 90, v.y * 30, v.z * 36)))))] * 3) for v in swept.p]
part('swept', swept, HAIRC, (2000, 460, 90), hair('swept'), w_head, ao=0.5)

# ---- a trimmed beard: a thin layer over the lower face, tinted from bare skin to full beard, so that
# it has no hard edge anywhere
def beard(v):
    x, y, z = abs(v.x), v.y - mouth, v.z
    side = smooth(x, 0.02, 0.062)
    jaw = 0.42 * smooth(y, lerp(-0.004, 0.05, side), lerp(-0.018, 0.012, side)) * smooth(y, -0.062, -0.046) * smooth(z, -0.004, 0.016)
    jaw *= 1 - 0.8 * bell(x, 0, 0.026) * smooth(y, -0.021, -0.013)  # not on the lower lip
    c = 0.0125 - 9 * max(0, x - 0.012) ** 2
    lip_ = 0.72 * smooth(abs(y - c), 0.0065, 0.003) * smooth(x, 0.04, 0.028) * (0.55 + 0.45 * smooth(x, 0.0, 0.007)) * smooth(z, 0.03, 0.05)
    chin = 0.86 * smooth(x, 0.036, 0.016) * smooth(y, -0.018, -0.028) * smooth(y, -0.062, -0.048) * smooth(z, 0.02, 0.045)
    corner = 0.4 * bell(x, 0.034, 0.007) * smooth(y, 0.012, 0.0) * smooth(y, -0.04, -0.02) * smooth(z, 0.02, 0.04)
    tuft = 0.6 * smooth(x, 0.01, 0.004) * bell(y, -0.0185, 0.005) * smooth(z, 0.03, 0.05)
    return max(jaw, lip_, chin, corner, tuft)


# smooth() with its ends swapped falls instead of rising
_rise = smooth
smooth = lambda x, a, b: _rise(x, a, b) if b > a else 1 - _rise(x, b, a)
face = finer(fine_face.pick(lambda v: v.y > mouth - 0.075 and v.y < mouth + 0.065 and v.z > -0.02), 1)
fn, ht = normals(face), head_m.tree()
scruff = Shape(face.p, face.f)
for i, v in enumerate(face.p):
    k = beard(v)
    idx, w = closest_tint(ht, head_m, v)
    m = 1 - k * (0.96 + 0.25 * noise.noise(V((v.x * 260, v.y * 110, v.z * 260))))
    scruff.t[i] = tuple(sum(head_m.t[j][c] * u for j, u in zip(idx, w)) * max(0.05, m) for c in range(3))
    scruff.p[i] = v + fn[i] * (0.0003 + 0.0016 * k)
scruff = clip(scruff, lambda v: beard(v) > 0.004)[0]
part('scruff', scruff, SKIN, (2400, 320, 50), acc('scruff'), w_head, ao=0.45)


# ---- a moustache, and a full beard: also thin layers over the skin, but these take the colour of the hair, more or
# less of it from point to point
def moustache(v):
    x, y = abs(v.x), v.y - mouth
    c = 0.0135 - 11 * max(0, x - 0.01) ** 2
    return smooth(abs(y - c), 0.0085 - 0.05 * x, 0.0045 - 0.05 * x) * smooth(x, 0.039, 0.026) * (0.55 + 0.45 * smooth(x, 0.0, 0.006)) * smooth(v.z, 0.03, 0.05)


def full_beard(v):
    x, y, z = abs(v.x), v.y - mouth, v.z
    side = smooth(x, 0.02, 0.06)
    k = smooth(y, lerp(-0.006, 0.05, side), lerp(-0.02, 0.018, side)) * smooth(y, -0.066, -0.05) * smooth(z, -0.012, 0.012)
    k *= 1 - 0.85 * bell(x, 0, 0.024) * smooth(y, -0.021, -0.012)  # not on the lower lip
    return max(0.85 * k, 0.8 * bell(x, 0.033, 0.007) * smooth(y, 0.014, 0.0) * smooth(y, -0.04, -0.02) * smooth(z, 0.02, 0.04))


def whiskers(fn_, lift):
    w = Shape([v + fn[i] * (0.0004 + lift * fn_(v)) for i, v in enumerate(face.p)], face.f, [closest_tint_of(v) for v in face.p])
    w = clip(w, lambda v: fn_(v) > 0.006)[0]
    w.hairy = lambda v: min(1.0, max(0.0, fn_(v) * (0.92 + 0.5 * noise.noise(V((v.x * 300, v.y * 90, v.z * 300))))))
    return w


def closest_tint_of(v):
    idx, w = closest_tint(ht, head_m, v)
    return tuple(sum(head_m.t[j][c] * u for j, u in zip(idx, w)) for c in range(3))


part('moustache', whiskers(moustache, 0.002), SKIN, (560, 90, 0), acc('moustache'), w_head, ao=0.3)
part('beard', whiskers(full_beard, 0.0022), SKIN, (1200, 170, 30), acc('beard'), w_head, ao=0.3)

# ---- a saree with a V-necked blouse whose sleeves come below the elbow, and a wide plain fall over the shoulder
def vee(v):
    if v.y < 1.2:
        return 9
    z = v.z + 0.034
    r = math.hypot(v.x / 0.078, z / 0.068) - max(0, v.y - 1.43) * 14
    return min(r, 1 + (abs(v.x) - 0.074 * smooth(v.y, 1.285, 1.43)) / 0.06) if z > 0 else r


longcholi = clear(top_shape(1.0, 0.315, 0.066, 0.05, -0.003, 0.0, 0.008, amount=0.45), 0.012)
hole(longcholi, vee)
part('longcholi', longcholi, TOPC, (2600, 560, 130), top('longSaree'), w_top)
fall_ = [(p, tuple(c * (1.0 if i < 2 else 1.25) for c in q)) for i, (p, q) in enumerate(drape)]
wide, front_ = band('pallu', fall_, 0.185, [longcholi, sk], 0.013, 48, 14, lambda u, v: V((0, 0, 0.005 * math.sin(v * 24) * (1 if u < .5 else -1))))
part('pallu', wide, LOWC, (1900, 500, 110), top('longSaree'), w_pallu)
edge_ = [i for i in range(len(front_.p)) if i % 15 in (0, 1)]
nn_ = normals(front_)
hem_ = Shape([front_.p[i] + nn_[i] * 0.0018 * k for k in (1, -1) for i in edge_],
             [(a * 2 + o, a * 2 + 1 + o, a * 2 + 3 + o, a * 2 + 2 + o)[::d] for o, d in ((0, 1), (len(edge_), -1)) for a in range(len(edge_) // 2 - 1)], [(0.45, 0.45, 0.45)] * (len(edge_) * 2))
part('border', hem_, LOWC, (190, 86, 0), top('longSaree'), w_pallu)

# ---- hair parted in the middle, combed flat to a low bun
combed = cap(lambda a, e: 0.0045 + 0.004 * smooth(abs(math.sin(a)), 0.1, 0.6), 72, 20, line=lambda a: hairline(a) - 0.1 * bell(math.atan2(math.sin(a), math.cos(a)), 0, 0.7), part_=False,
             bump=lambda q: -0.0035 * bell(q.x, 0, 0.0035) * smooth(q.z, -0.06, -0.03) + 0.0006 * math.sin(math.atan2(q.y - 1.6, q.z + 0.12) * 70))
combed.t = [tuple([max(0.45, min(1.2, 0.95 + 0.4 * noise.noise(V((math.atan2(v.y - 1.6, v.z + 0.12) * 26, v.x * 6, 3))))) * (1 - 0.35 * bell(v.x, 0, 0.004) * smooth(v.z, -0.05, 0.0))] * 3) for v in combed.p]
part('combed', combed, HAIRC, (1500, 420, 90), hair('sleek'), w_head, ao=0.4)
low_ = (0, 1.6, -0.122)
part('lowbun', tinted(crease(blob(low_, (0.046, 0.042, 0.032), 26, 16), lambda p, n: 0.003 * math.sin(math.atan2(p.y - low_[1], p.x) * 2 + math.hypot(p.x, p.y - low_[1]) * 240)), low_), HAIRC, (420, 150, 40), hair('sleek'), w_head, ao=0.6)

# ---- a wristwatch on the left arm: dark strap, silver case, pale dial
wrist = [v for v in arm.p if v.x > 0 and 0.4 < along(v)[0] < 0.435]
WU = V((math.sin(SLOPE), math.cos(SLOPE), 0))  # towards the back of the hand
wc = sum(wrist, V()) / len(wrist)
wh, wz = max((v - wc).dot(WU) for v in wrist), max(abs(v.z - wc.z) for v in wrist)


def ring(t, g):
    return [wc + AX * t + WU * (math.sin(k / 24 * math.tau) * (wh + g)) + V((0, 0, math.cos(k / 24 * math.tau) * (wz + g))) for k in range(24)]


def plate(a, z, lo, hi, round_=0.8):
    rs = []
    for h, k in ((lo, 1), (hi - 0.001, 1), (hi, 0.93)):
        rs.append([wc + WU * (wh + h) + AX * (sup(i / 24 * math.tau, 5)[0] * a * k) + V((0, 0, sup(i / 24 * math.tau, 5)[1] * z * k)) for i in range(24)])
    return ring_shape(rs)


part('watch', oriented(ring_shape([ring(-0.011, 0.001), ring(-0.01, 0.0035), ring(0.01, 0.0035), ring(0.011, 0.001)]), wc), FIXED, (180, 70, 0), acc('watch'), w_arm, rgb=0x14110f, ao=0.4)
part('case', oriented(plate(0.019, 0.016, 0.0, 0.009), wc + WU * wh), FIXED, (120, 40, 0), acc('watch'), w_arm, rgb=0xb4b6ba, ao=0.3)
part('dial', oriented(plate(0.0155, 0.0125, 0.0085, 0.0098), wc + WU * wh), FIXED, (100, 24, 0), acc('watch'), w_arm, rgb=0xe9e9e4, ao=0)

# ---- on the head
crown = 0.017
dome = cap(lambda a, e: crown + 0.004 * smooth(e, 0.4, 1.2), 32, 9, lambda a: 0.42, part_=False, k=0)
dome.hairy = lambda v: 0
dome.t = [(1, 1, 1)] * len(dome.p)
part('cap', dome, ACCENT, (420, 180, 60), headwear('cap'), w_head)


def brim(r0, r1, y, a0, a1, droop, n=24, m=4, th=0.004):
    p, f = [], []
    for side in (0, 1):
        for i in range(n + 1):
            a = lerp(a0, a1, i / n)
            for j in range(m + 1):
                v = j / m
                r = lerp(r0, r1(a), v)
                p.append(HC + V((math.sin(a) * r * 0.88, y - HC.y - droop(a, v) - side * th, math.cos(a) * r)))
    w = (n + 1) * (m + 1)
    for i in range(n):
        for j in range(m):
            a = i * (m + 1) + j
            b = a + m + 1
            f += [(a, a + 1, b + 1, b), (w + a, w + b, w + b + 1, w + a + 1)]
        a = i * (m + 1) + m
        f.append((a, w + a, w + a + m + 1, a + m + 1))
    return oriented(Shape(p, f))


part('peak', brim(0.1, lambda a: 0.105 + 0.085 * max(0, math.cos(a * 1.35)) ** 0.6, HC.y + 0.052, -0.95, 0.95, lambda a, v: 0.018 * v + 0.028 * (math.sin(a) ** 2) * v), ACCENT, (220, 90, 24), headwear('cap'), w_head)
hat = cap(lambda a, e: 0.02 + 0.01 * smooth(e, 0.4, 1.1), 32, 9, lambda a: 0.4, part_=False, k=0)
hat.hairy = lambda v: 0
hat.t = [(1, 1, 1)] * len(hat.p)
part('hat', hat, ACCENT, (420, 180, 60), headwear('sunhat'), w_head)
# the black belt that goes with it
duty = loft([(0.956, 0.166, 0.13, 0.114), (0.96, 0.169, 0.133, 0.117), (0.998, 0.167, 0.131, 0.115), (1.002, 0.163, 0.127, 0.111)], 28)
part('duty', duty, FIXED, (170, 80, 40), headwear('peaked'), rgb=0x101114, ao=0.3)
# a police officer's cap: a dark band, a flat top wider than the head and tipped up at the front, a black peak
def disc_rows(rows, n=30):
    """rows: (height above the band, half width, half depth, tip)"""
    return ring_shape([[HC + V((math.sin(i / n * math.tau) * a, 0.05 + h + tip * math.cos(i / n * math.tau), math.cos(i / n * math.tau) * b + 0.004)) for i in range(n)] for h, a, b, tip in rows])
part('band', disc_rows([(-0.022, 0.0905, 0.112, 0.0), (0.02, 0.0925, 0.114, 0.0)]), FIXED, (240, 90, 40), headwear('peaked'), w_head, rgb=0x15161a, ao=0.3)
part('crown', disc_rows([(0.019, 0.0915, 0.113, 0.0), (0.042, 0.115, 0.134, 0.012), (0.052, 0.118, 0.137, 0.016), (0.059, 0.109, 0.127, 0.018), (0.062, 0.05, 0.06, 0.012)]), ACCENT, (420, 160, 60), headwear('peaked'), w_head, ao=0.3)
part('visor', brim(0.098, lambda a: 0.1 + 0.062 * max(0, math.cos(a * 1.35)) ** 0.6, HC.y + 0.04, -1.05, 1.05, lambda a, v: 0.02 * v + 0.02 * (math.sin(a) ** 2) * v), FIXED, (200, 80, 20), headwear('peaked'), w_head, rgb=0x0c0c0e, ao=0.2)
part('badge', oriented(Shape([HC + V((x, 0.04 + y, 0.122)) for x, y in ((-0.013, 0.004), (0.013, 0.004), (0.016, 0.02), (0, 0.034), (-0.016, 0.02))] + [HC + V((x, 0.04 + y, 0.113)) for x, y in ((-0.013, 0.004), (0.013, 0.004), (0.016, 0.02), (0, 0.034), (-0.016, 0.02))], [(0, 1, 2, 3, 4), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)])), FIXED, (24, 12, 0), headwear('peaked'), w_head, rgb=0xc9b26a, ao=0)
part('hatbrim', brim(0.1, lambda a: 0.215 + 0.006 * math.sin(a * 5), HC.y + 0.054, 0, math.tau, lambda a, v: 0.03 * v * v + 0.008 * v * math.sin(a * 3), 40), ACCENT, (520, 200, 60), headwear('sunhat'), w_head)
part('hatband', loft([(HC.y + 0.052, 0.104, 0.126, 0.126, HC.z), (HC.y + 0.056, 0.105, 0.127, 0.127, HC.z), (HC.y + 0.076, 0.101, 0.121, 0.121, HC.z), (HC.y + 0.08, 0.098, 0.118, 0.118, HC.z)], 28, 2.0), FIXED, (170, 90, 0), headwear('sunhat'), w_head, rgb=0x2a2622)

scarf = melt([blob((0, HC.y + 0.004, HC.z), (0.103, 0.132, 0.125), 28, 18), pipe([((0, 1.56, -0.02), 0.085), ((0, 1.5, -0.025), 0.082), ((0, 1.45, -0.03), 0.1)], 24),
              loft([(1.2, 0.125, 0.13, 0.135, -0.03), (1.27, 0.138, 0.128, 0.135, -0.03), (1.32, 0.136, 0.12, 0.128, -0.03), (1.38, 0.118, 0.105, 0.11, -0.03), (1.44, 0.1, 0.09, 0.095, -0.03), (1.5, 0.075, 0.075, 0.08, -0.025)], 32, 2.1)], 0.008, 6)
low = lambda s, g: (lambda q: [s.p.__setitem__(i, q.p[i]) for i in range(len(s.p)) if s.p[i].y < 1.42 and arm_weight(s.p[i]) < 0.2])(clear(Shape(s.p, s.f), g, [blouse, shirt]))
low(scarf, 0.02)
scarf.relax(3)
scarf.relax(8, lambda v: 1 if v.y < 1.46 else 0.2)
crease(scarf, lambda p, n: 0.001 * math.sin(p.y * 105 + abs(p.x) * 55 + 3 * noise.noise(p * 11)) * (1 - smooth(p.y, 1.5, 1.6)) + 0.002 * math.sin(math.atan2(p.x, p.z) * 13) * (1 - smooth(p.y, 1.36, 1.44)))
low(scarf, 0.013)
face = lambda v: math.hypot(v.x / 0.066, (v.y - (ey - 0.02)) / 0.094) if v.z > 0.0 else 9
scarf.relax(4, lambda v: 1 if v.y < 1.44 else 0)
low(scarf, 0.012)
scarf = hole(slice_(scarf, 1.235), lambda v: min(face(v), 1 + (v.y - 1.262 - 0.95 * max(0, abs(v.x) - 0.055)) * 14, 1 + (0.168 - abs(v.x)) * 14), 0.016)
part('hijab', scarf, ACCENT, (2000, 600, 150), headwear('hijab'), lambda p: (5, smooth(p.y, 1.42, 1.54), 0))

# ------------------------------------------------------------- things they carry
def roundbox(w, h, l, x, y, z, r=0.012, puff=0.0):
    s = loft([(y - h / 2, w / 2 - r, l / 2 - r, l / 2 - r, z), (y - h / 2 + r, w / 2, l / 2, l / 2, z), (y, w / 2 + puff, l / 2 + puff, l / 2 + puff, z), (y + h / 2 - r, w / 2, l / 2, l / 2, z), (y + h / 2, w / 2 - r, l / 2 - r, l / 2 - r, z)], 28, 5)
    return Shape([v + V((x, 0, 0)) for v in s.p], s.f)


part('pack', roundbox(0.27, 0.38, 0.13, 0, 1.2, -0.215, 0.035, 0.008), ACCENT, (300, 150, 44), acc('backpack'))
part('packpocket', roundbox(0.2, 0.16, 0.05, 0, 1.115, -0.29, 0.016, 0.004), ACCENT, (200, 80, 0), acc('backpack'))
straps = [band('s', [((0.085 * s, 1.36, -0.16), (1, 0, 0)), ((0.09 * s, 1.44, -0.05), (1, 0, 0)), ((0.1 * s, 1.36, 0.1), (1, 0, 0)), ((0.12 * s, 1.2, 0.13), (1, 0, 0)), ((0.165 * s, 1.08, 0.02), (0.3, 0, 0.9)), ((0.13 * s, 1.05, -0.13), (0.3, 0.9, 0))], 0.04, [tee, hood], 0.006, 26, 2)[0] for s in both]
part('straps', add(*straps), ACCENT, (320, 130, 30), acc('backpack'))
part('bag', roundbox(0.24, 0.18, 0.075, 0.0, 0, 0, 0.02, 0.006).moved(lambda v: V((0.215 + v.z, 0.93 + v.y, -0.05 + v.x))), ACCENT, (280, 130, 44), acc('shoulderBag'))
part('bagstrap', band('b', [((0.2, 1.0, 0.03), (0, 0, 1)), ((0.13, 1.12, 0.12), (1, .5, 0)), ((0.0, 1.27, 0.15), (.7, .7, 0)), ((-0.09, 1.42, 0.02), (1, 0.2, 0)), ((-0.05, 1.33, -0.14), (.7, .7, 0)), ((0.08, 1.15, -0.15), (.7, .7, 0)), ((0.2, 1.0, -0.12), (0, 0, 1))], 0.028, [tee, hood, shirt], 0.007, 38, 2)[0], ACCENT, (270, 130, 30), acc('shoulderBag'))
part('camera', add(roundbox(0.12, 0.075, 0.045, 0, 1.13, 0.165, 0.008), roundbox(0.04, 0.02, 0.03, 0, 1.175, 0.165, 0.005), pipe([((0, 1.13, 0.185), 0.03), ((0, 1.13, 0.225), 0.03), ((0, 1.13, 0.226), 0.022)], 16)), FIXED, (320, 120, 24), acc('camera'), rgb=0x17171a)
part('camstrap', add(*[band('c', [((0.055 * s, 1.15, 0.165), (1, 0, 0)), ((0.075 * s, 1.3, 0.13), (1, 0, 0)), ((0.07 * s, 1.44, 0.0), (1, 0, 0)), ((0.0, 1.43, -0.1), (0, 1, 0))], 0.016, [tee, shirt, camp], 0.006, 16, 1)[0] for s in both]), FIXED, (110, 56, 0), acc('camera'), rgb=0x222226)


def shades():
    out = []
    ez = max(v.z for v in eyes.p)
    ex = sum(p.x for p in eyes.p if p.x > 0) / sum(1 for p in eyes.p if p.x > 0)
    for s in both:
        r = [[V((s * (ex + sup(k / 18 * math.tau, 2.8)[0] * w), ey + 0.001 + sup(k / 18 * math.tau, 2.8)[1] * h, ez + zz - 0.18 * max(0, sup(k / 18 * math.tau, 2.8)[0]) * 0.05)) for k in range(18)] for w, h, zz in ((0.025, 0.019, 0.006), (0.027, 0.021, 0.0085), (0.027, 0.021, 0.0105), (0.0235, 0.0175, 0.012))]
        out.append(ring_shape(r))
        out.append(pipe([((s * (ex + 0.025), ey + 0.01, ez + 0.006), 0.0028), ((s * 0.074, ey + 0.008, ez - 0.03), 0.0028), ((s * 0.081, ey + 0.004, -0.01), 0.0028)], 6))
    out.append(pipe([((-0.012, ey + 0.008, ez + 0.01), 0.0024), ((0, ey + 0.011, ez + 0.012), 0.0024), ((0.012, ey + 0.008, ez + 0.01), 0.0024)], 6))
    return add(*out)


part('shades', shades(), FIXED, (440, 160, 24), acc('sunglasses'), w_head, rgb=0x08090b)
# held things are placed where the hand is once the arms hang down
hands = [turn(v, REST - SLOPE, 1) for v in hand.p if v.x > 0]
HX = sum(v.x for v in hands) / len(hands)
HZ = sum(v.z for v in hands) / len(hands)
HY = min(v.y for v in hands)
part('phone', roundbox(0.009, 0.15, 0.072, -HX + 0.022, HY + 0.035, HZ + 0.012, 0.003), FIXED, (90, 44, 12), acc('phone'), w_right, rgb=0x0c0d10, posed=True)
part('stick', pipe([((-HX + 0.012, HY + 0.12, HZ), 0.009), ((-HX + 0.012, HY + 0.02, HZ), 0.009), ((-HX + 0.012, HY, HZ), 0.005), ((-HX + 0.012, HY - 0.74, HZ), 0.005)], 8), FIXED, (90, 44, 14), acc('umbrella'), w_right, rgb=0x25211e, posed=True)


def canopy():
    n, m, p, f = 32, 6, [], []
    for side in (0, 1):
        for i in range(n):
            a = i / n * math.tau
            rib = abs(math.cos(a * 4))
            for j in range(m + 1):
                v = j / m
                r = 0.5 * math.sin(v * 1.25) / math.sin(1.25) * (1 - 0.06 * (1 - rib) * v * v)
                p.append(V((-HX + 0.012 + math.cos(a) * r, HY - 0.75 + 0.2 * (1 - math.cos(v * 1.25)) / (1 - math.cos(1.25)) + 0.012 * (1 - rib) * v * v + side * 0.003, HZ + math.sin(a) * r)))
    w = n * (m + 1)
    for i in range(n):
        for j in range(m):
            a, b = i * (m + 1) + j, ((i + 1) % n) * (m + 1) + j
            f += [(a, a + 1, b + 1, b), (w + a, w + b, w + b + 1, w + a + 1)]
    return oriented(Shape(p, f))


part('canopy', canopy(), ACCENT, (700, 260, 64), acc('umbrella'), w_right, ao=0.6, posed=True)
sack = loft([(HY - 0.3, 0.05, 0.1, 0.1, HZ), (HY - 0.28, 0.06, 0.115, 0.115, HZ), (HY - 0.16, 0.055, 0.12, 0.12, HZ), (HY - 0.06, 0.03, 0.105, 0.105, HZ), (HY - 0.055, 0.02, 0.1, 0.1, HZ)], 28, 3, folds=lambda q, y: 0.05 * math.sin(q * 6 + y * 40))
handles = [pipe([((e, HY - 0.06, HZ - 0.05), 0.004), ((e * 0.4, HY + 0.012, HZ - 0.018), 0.004), ((e * 0.4, HY + 0.014, HZ + 0.018), 0.004), ((e, HY - 0.06, HZ + 0.05), 0.004)], 5) for e in (0.02, -0.02)]
part('sack', add(sack, *handles).moved(lambda v: v + V((HX - 0.01, 0, 0))), FIXED, (420, 150, 44), acc('shoppingBag'), w_left, rgb=0xe9e4d6, posed=True)


# ------------------------------------------------------------- write three levels of detail
R = random.Random(4)
DIRS = [V((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized() for _ in range(9 if QUICK else 40)]


def hang(s):
    """let the arms down"""
    return s.moved(lambda v: settle(turn(v, REST - SLOPE, arm_weight(v))))


def settle(v):
    """shoulders slope and sit a little further in than the clothes were cut for"""
    x = abs(v.x)
    if v.y > 1.5 or x < 0.07: return v
    k = smooth(x, 0.09, 0.2)
    return V((v.x - math.copysign(0.017 * k, v.x), v.y - 0.02 * smooth(x, 0.07, 0.19) * smooth(v.y, 1.16, 1.34), v.z))


body_ = [q['s'] for q in parts if q['name'] in ('bust', 'arm', 'hand', 'leg', 'foot')]


def shade_of(head):
    u = hang(add(*body_, head))
    gb = len(u.p)
    return Shape(u.p + [V((-9, 0, -9)), V((9, 0, -9)), V((9, 0, 9)), V((-9, 0, 9))], u.f + [(gb + 3, gb + 2, gb + 1, gb)])


# each face is shaded by its own head: against another's it could be inside it
ground = shade_of(head_m)
own_ground = {FEMALE + 4: shade_of(head_f), hair('sleek'): shade_of(head_s), BOY: shade_of(head_b), GIRL: shade_of(head_g)}


def lighten(s, tris):
    """fewer triangles, keeping the tint of the nearest original point"""
    n = sum(len(q) - 2 for q in s.f)
    if n <= tris:
        return Shape(s.p, s.f, list(s.t))
    ob = raw('d', s.p, s.f, 'skin')
    m = ob.modifiers.new('t', 'TRIANGULATE')
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = tris / n
    apply(ob)
    return from_ob(ob)


def closest(tr, s, v):
    """tint and smooth normal of the detailed shape at v"""
    q, n, f, d = tr.find_nearest(v)
    idx = s.f[f]
    w = [1 / ((s.p[i] - q).length + 1e-5) for i in idx]
    k = sum(w)
    return idx, [x / k for x in w]


print('TIME shapes', round(time.time() - _t0, 1))
levels = []
for lv in range(1 if QUICK else 3):
    P, N, C, L, O, I, U = [], [], [], [], [], [], []
    count = 0
    for q in parts:
        if not q['tris'][lv]:
            continue
        s = q['s']
        if 'known' not in q:  # the detailed shape's normals, search tree and a thinner copy to start from
            q['known'] = (getattr(s, 'n', None) or normals(s), s.tree(), s)
        sn, tr, start = q['known']
        lo = lighten(start, q['tris'][lv])
        q['known'] = (sn, tr, Shape(lo.p, lo.f, list(lo.t)))
        same = len(lo.p) == len(s.p) and not s.cut and start is s
        if s.cut:
            lo = open_up(lo, *s.cut)
        W = [q['w'](v) for v in lo.p]
        # colours and smooth normals from the detailed shape
        two = len({tuple(sorted(f)) for f in s.f}) < len(s.f) or q['name'] in ('pallu', 'straps', 'bagstrap', 'camstrap', 'strap', 'collar', 'border', 'canopy')
        ln = normals(lo)
        tint, nn = [], []
        for i, v in enumerate(lo.p):
            if same:
                tint.append(s.t[i])
                nn.append(sn[i])
                continue
            idx, w = closest(tr, s, v)
            tint.append(tuple(sum(s.t[j][c] * x for j, x in zip(idx, w)) for c in range(3)))
            m = sum((sn[j] * x for j, x in zip(idx, w)), V())
            nn.append(ln[i] if two or m.length < 0.2 or m.dot(ln[i]) < 0.2 else m.normalized())
        if not q['posed']:  # arms down, normals with them
            for i, v in enumerate(lo.p):
                w = arm_weight(v) if W[i][0] in (0, 3, 4, 6) else 0
                if w:
                    a = v + nn[i] * 0.001
                    lo.p[i] = turn(v, REST - SLOPE, w)
                    nn[i] = (turn(a, REST - SLOPE, w) - lo.p[i]).normalized()
        if q['opt'] != acc('umbrella'): lo.p = [settle(v) for v in lo.p]
        else: lo.p = [v + V((0.017, 0, 0)) for v in lo.p]
        _t1 = time.time()
        base = len(P)
        gr = own_ground.get(q['opt'], ground)
        own = BVHTree.FromPolygons(gr.p + lo.p, gr.f + [tuple(len(gr.p) + i for i in f) for f in lo.f])
        for i, v in enumerate(lo.p):
            k = 1.0
            if q['ao']:
                o = v + nn[i] * 0.006
                hit = tot = 0.0
                for d in DIRS:
                    c = d.dot(nn[i])
                    if c <= 0.05:
                        continue
                    tot += c
                    h = own.ray_cast(o, d, 0.5)
                    if h[0] is not None:
                        hit += c * (1 - 0.7 * h[3] / 0.5)
                k = 1 - q['ao'] * 0.85 * hit / max(tot, 1e-6)
            P.append(v)
            N.append(nn[i])
            C.append([min(1.25, x * k) for x in tint[i]] + [q['slot']])
            L.append((*W[i][:3], q['s'].hairy(v) if hasattr(q['s'], 'hairy') else 0))
            O.append(q['opt'])
        # where each point is in the picture of faces
        faced = s if hasattr(s, 'uv') else head_m if q['name'] in ('scruff', 'moustache', 'beard') else None
        tris = [(f[0], f[a], f[a + 1]) for f in lo.f for a in range(1, len(f) - 1)]
        if faced is None:
            U += [faces.PLAIN] * len(lo.p)
        else:
            ft = tr if faced is s else htree
            wide = faces.TILE / faces.W
            left = 0.0 if faced.uv[:, 0].max() < 0.5 else 1 - wide
            un = lambda u: np.where((u[:, :1] < left + wide / 2) & (np.ptp(u[:, 0]) > wide / 2), u + [wide, 0], u)
            for i, v in enumerate(lo.p):
                idx, w = closest(ft, faced, v)
                u = np.array(w) @ un(faced.uv[list(idx)])
                if u[0] > left + wide: u[0] -= wide
                U.append(tuple(u))
            if q['name'] == 'head':  # the seam at the back of the head: its points once for each side
                twin = {}
                for n, f in enumerate(tris):
                    u = [U[base + i][0] for i in f]
                    if max(u) - min(u) > wide / 2:
                        g = []
                        for i, x in zip(f, u):
                            if x < left + wide / 2:
                                if i not in twin:
                                    twin[i] = len(P) - base
                                    for a in (P, N, C, L, O): a.append(a[base + i])
                                    U.append((left + wide * 0.998, U[base + i][1]))
                                i = twin[i]
                            g.append(i)
                        tris[n] = tuple(g)
        if SHOW:
            print('LEVEL', lv, q['name'], len(lo.p), round(_t1 - _t0, 1), round(time.time() - _t0, 1), flush=True)
        for f in tris:
            I += [base + i for i in f]
        count += len(tris)
    print('TRIS people', ('close', 'street', 'far')[lv], count, 'points', len(P))
    print('TIME', round(time.time() - _t0, 1))
    levels.append((P, N, C, L, O, I, U))

# little endian: 'PPL2', header length, header (counts per level), then each level's arrays, each
# starting on a multiple of 4 bytes: position i16 x3 (1/12000 m), option u16, normal i8 x4,
# colour u8 x3 (255 = 1.25) + slot, limb u8 x4 (limb, weight, second joint, how hairy),
# place in the picture of faces u16 x2, index u16
head = json.dumps([dict(points=len(l[0]), index=len(l[5])) for l in levels]).encode()
head += b' ' * (-len(head) % 4)
buf = bytearray(b'PPL2' + struct.pack('<I', len(head)) + head)
for P, N, C, L, O, I, U in levels:
    assert len(P) < 65536
    def put(a):
        buf.extend(a.tobytes())
        buf.extend(b'\0' * (-len(buf) % 4))
    put(np.array([[round(c * 12000) for c in v] for v in P], '<i2'))
    put(np.array(O, '<u2'))
    put(np.array([[round(c * 127) for c in v] + [0] for v in N], 'i1'))
    put(np.array([[round(min(1, c[k] / 1.25) * 255) for k in range(3)] + [c[3]] for c in C], 'u1'))
    put(np.array([[l[0], round(l[1] * 255), round(l[2] * 255), round(l[3] * 255)] for l in L], 'u1'))
    put(np.array([[round(min(1, max(0, c)) * 65535) for c in u] for u in U], '<u2'))
    put(np.array(I, '<u2'))
open(OUT, 'wb').write(buf)

if SHOW:
    # a few people put together from the parts, to check by eye
    def dressed(fem, lo, to, ha, he=0, ac=0, lv=0, x=0.0, rgb=None):
        rgb = rgb or {SKIN: (0.27, 0.12, 0.06), TOPC: (0.55, 0.6, 0.65), LOWC: (0.06, 0.09, 0.2), HAIRC: (0.012, 0.01, 0.008), ACCENT: (0.3, 0.05, 0.1), SHOE: (0.06, 0.035, 0.02)}
        P, N, C, L, O, I, U = levels[lv]
        def on(o):
            g, m = o // 4096, o % 4096
            return g == 0 or (m >> [0, lo, to, ha, he][g] & 1 if g < 5 else bool(ac & m) if g == 5 else not (ac & m) if g == 6 else bool(m & (2 if fem else 1)) and not (m & 4 and ha == 9))
        f = [I[i:i + 3] for i in range(0, len(I), 3) if on(O[I[i]])]
        me = bpy.data.meshes.new('p')
        used = sorted({i for t in f for i in t})
        m = {i: k for k, i in enumerate(used)}
        me.from_pydata([B(P[i].x + x, P[i].y, P[i].z) for i in used], [], [[m[i] for i in t] for t in f])
        ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for i, k in m.items():
            c = C[i]
            b = rgb.get(c[3], (1, 1, 1))
            ca.data[k].color = (*(c[j] * b[j] for j in range(3)), 1)
        me.color_attributes.active_color = ca
        me.normals_split_custom_set_from_vertices([B(*N[i]) for i in used])
        o = bpy.data.objects.new('p', me)
        scene.collection.objects.link(o)
        return len(f)
    A = ACC
    saree = {SKIN: (0.27, 0.12, 0.06), TOPC: (0.6, 0.4, 0.05), LOWC: (0.5, 0.02, 0.12), HAIRC: (0.012, 0.01, 0.008), ACCENT: (0.3, 0.05, 0.1), SHOE: (0.06, 0.035, 0.02)}
    line_ = [(0, 0, 1, 1, 0, 0), (1, 5, 3, 3, 0, A['sandals']), (0, 2, 5, 7, 0, A['sandals'] | A['moustache']), (1, 4, 6, 2, 0, A['shoulderBag'] | A['sandals']), (0, 1, 0, 5, 0, A['backpack'] | A['beard']), (1, 3, 1, 0, 3, A['shoppingBag']), (0, 0, 2, 7, 1, A['phone']), (1, 1, 4, 4, 2, A['camera'] | A['sunglasses'])]
    for lv in range(len(levels)):
        for i, q in enumerate(line_):
            n = dressed(*q, lv=lv, x=i * 0.75 + lv * 100, rgb=saree if i == 1 else None)
            print('PERSON', lv, i, n)
    plum = {SKIN: (0.42, 0.19, 0.1), TOPC: (0.07, 0.012, 0.065), LOWC: (0.27, 0.014, 0.17), HAIRC: (0.012, 0.01, 0.008), ACCENT: (0.02, 0.02, 0.02), SHOE: (0.06, 0.035, 0.02)}
    for lv in range(len(levels)):
        print('PERSON mayor', lv, dressed(1, 5, 8, 9, 0, A['sandals'], lv=lv, x=60 + lv, rgb=plum))
    white = {SKIN: (0.29, 0.125, 0.06), TOPC: (0.85, 0.86, 0.87), LOWC: (0.02, 0.022, 0.03), HAIRC: (0.012, 0.01, 0.008), ACCENT: (0.02, 0.02, 0.02), SHOE: (0.06, 0.035, 0.02)}
    for lv in range(len(levels)):
        print('PERSON manoj', lv, dressed(0, 0, 7, 8, 0, A['watch'] | A['scruff'], lv=lv, x=50 + lv, rgb=white))
    khaki = {SKIN: (0.2, 0.09, 0.045), TOPC: (0.36, 0.25, 0.12), LOWC: (0.36, 0.25, 0.12), HAIRC: (0.012, 0.01, 0.008), ACCENT: (0.02, 0.026, 0.06), SHOE: (0.01, 0.01, 0.01)}
    for lv in range(len(levels)):
        print('PERSON police', lv, dressed(0, 0, 1, 7, 4, A['moustache'], lv=lv, x=70 + lv, rgb=khaki))
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light, sh.color_type, sh.show_backface_culling = 'STUDIO', 'VERTEX', True
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1066
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = 'ORTHO'
    def shot(name, p, l, w):
        if QUICK and name not in QUICK.split(','): return
        cam.location, cam.data.ortho_scale = B(*p), w
        cam.rotation_euler = (Vector(B(*l)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(SHOW, name + '.png')
        bpy.ops.render.render(write_still=True)
    shot('ma', (50.0, 1.2, 9), (50.0, 0.9, 0), 2.9)
    shot('mb', (52.0, 1.7, 9), (50.0, 1.55, 0), 0.62)
    shot('mc', (56.0, 1.7, 6), (50.0, 1.45, 0), 0.9)
    shot('md', (54.0, 1.3, -7), (50.0, 1.1, 0), 1.6)
    for n, x in (('ma', 60.0), ('mb', 62.0), ('mc', 66.0), ('md', 64.0)) if 'mayor' in args else ():
        shot(n, *{'ma': ((x, 1.2, 9), (60, 0.9, 0), 2.9), 'mb': ((x, 1.7, 9), (60, 1.55, 0), 0.62), 'mc': ((x, 1.7, 6), (60, 1.4, 0), 1.0), 'md': ((x, 1.3, -7), (60, 1.1, 0), 1.6)}[n])
    if 'police' in args:
        shot('oa', (70.0, 1.2, 9), (70.0, 0.9, 0), 2.9)
        shot('ob', (72.0, 1.75, 9), (70.0, 1.62, 0), 0.62)
        shot('oc', (79.0, 1.7, 1), (70.0, 1.6, 0), 0.62)
    if 'manoj' in args or 'mayor' in args or 'police' in args:
        sys.exit()
    shot('pa', (1.6, 1.3, 9), (1.12, 0.93, 0), 3.1)
    shot('pb', (4.6, 1.3, 9), (4.12, 0.93, 0), 3.1)
    shot('pc', (0.0, 1.3, -9), (1.12, 0.93, 0), 3.1)
    shot('pd', (3.0, 1.3, -9), (4.12, 0.93, 0), 3.1)
    shot('pe', (0.6, 1.65, 9), (0.37, 1.6, 0), 1.25)
    shot('pf', (2.2, 1.65, 9), (1.87, 1.6, 0), 1.25)
    shot('pg', (3.7, 1.65, 9), (3.37, 1.6, 0), 1.25)
    shot('ph', (5.2, 1.65, 9), (4.87, 1.6, 0), 1.25)
    shot('pi', (101.6, 1.3, 9), (102.6, 0.93, 0), 6)
    shot('pj', (201.6, 1.3, 9), (202.6, 0.93, 0), 6)
