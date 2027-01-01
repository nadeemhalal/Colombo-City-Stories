"""A picture of the hero's own fist, for the panel at the top left of the screen.
blender -b -P scripts/blender/fist.py -- out.png [turn tilt roll]   (several sets, parted by commas, for quick drafts)"""
import math, sys
from pathlib import Path
import bpy
from mathutils import Matrix, Quaternion, Vector

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
CURL = [[8, 22, 22], [6, 20, 22], [6, 20, 22], [8, 20, 20]]
views = [[float(x) for x in v.split()] for v in ' '.join(args[1:]).split(',') if v.strip()] or [[40, 12, -6]]
root = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root / 'public/models/player.glb'))
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == 'ARMATURE')
act = next(a for a in bpy.data.actions if a.name.startswith('Punch_Jab'))
if arm.animation_data:
    for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
else: arm.animation_data_create()
arm.animation_data.action = act
if hasattr(arm.animation_data, 'action_slot') and act.slots: arm.animation_data.action_slot = act.slots[0]
scene.frame_set(int(act.frame_range[0] + 0.1 * (act.frame_range[1] - act.frame_range[0])))
bpy.context.view_layer.update()
W = arm.matrix_world
at = lambda n: W @ arm.pose.bones[n].head
wrist, mid, ind, pin = at('hand_r'), at('middle_01_r'), at('index_01_r'), at('pinky_01_r')
# the hand's own axes: up from the wrist to the knuckles, across from the little finger to the first
up = (mid - wrist).normalized()
across = (ind - pin); across = (across - up * across.dot(up)).normalized()
back = up.cross(across).normalized()
tips = (at('middle_03_r') + at('ring_03_r')) / 2
if (tips - mid).dot(back) > 0: palm = back
else: palm = -back
size = (mid - wrist).length


def bend(name, axis, deg):
    """turns a joint about an axis of the world"""
    b = arm.pose.bones[name]
    m = W @ b.matrix
    p = m.to_translation()
    t = Matrix.Translation(p) @ Quaternion(axis, math.radians(deg)).to_matrix().to_4x4() @ Matrix.Translation(-p)
    b.matrix = W.inverted() @ t @ m
    bpy.context.view_layer.update()


# the pose is for a punch seen from afar: close the fingers right into the palm
keep = {b.name: b.matrix_basis.copy() for b in arm.pose.bones}
arm.animation_data.action = None
for n, m in keep.items(): arm.pose.bones[n].matrix_basis = m
bpy.context.view_layer.update()
closing = up.cross(palm).normalized()
for f, angles in {'index': CURL[0], 'middle': CURL[1], 'ring': CURL[2], 'pinky': CURL[3]}.items():
    for i, d in enumerate(angles): bend(f'{f}_0{i + 1}_r', closing, d)

deps = bpy.context.evaluated_depsgraph_get()
body = next(o for o in scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].name.startswith('MI_Skin'))
me = bpy.data.meshes.new_from_object(body.evaluated_get(deps), depsgraph=deps)
me.transform(body.matrix_world)
import bmesh
bm = bmesh.new(); bm.from_mesh(me)
ours = {g.index for g in body.vertex_groups if g.name.endswith('_r') and g.name.split('_')[0] in ('hand', 'lowerarm', 'index', 'middle', 'ring', 'pinky', 'thumb')}
weight = bm.verts.layers.deform.active
bmesh.ops.delete(bm, geom=[v for v in bm.verts if sum(w for g, w in v[weight].items() if g in ours) < 0.5], context='VERTS')
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(me)
hand = bpy.data.objects.new('hand', me); scene.collection.objects.link(hand)
for p in me.polygons: p.use_smooth = True
s = hand.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 2
for o in list(scene.objects):
    if o is not hand: o.hide_render = True
m = hand.data.materials[0]
b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
for l in list(b.inputs['Roughness'].links) + list(b.inputs['Metallic'].links): m.node_tree.links.remove(l)
b.inputs['Roughness'].default_value = 0.5; b.inputs['Metallic'].default_value = 0
b.inputs['Subsurface Weight'].default_value = 0.12; b.inputs['Subsurface Radius'].default_value = (0.01, 0.004, 0.002)

mid_at = wrist + up * size * 0.74 + palm * size * 0.25
def aim(o, p, roll=0.0):
    f = (mid_at - p).normalized(); r = f.cross(up).normalized(); u = r.cross(f)
    o.matrix_world = Matrix.Translation(p) @ Matrix((r, u, -f)).transposed().to_4x4() @ Matrix.Rotation(math.radians(roll), 4, 'Z')


cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * 1.62; cam.data.clip_start = 0.001


def lamp(p, power, wide, colour):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = wide; l.color = colour
    o = bpy.data.objects.new('l', l); scene.collection.objects.link(o); aim(o, mid_at + p)
    return o


draft = len(views) > 1
scene.render.engine = 'CYCLES'; scene.cycles.samples = 16 if draft else 128; scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 200 if draft else 384
scene.view_settings.view_transform = 'Standard'
for n, (turn, tilt, roll) in enumerate(views):
    a, e = math.radians(turn), math.radians(tilt)
    way = (palm * math.cos(a) + across * math.sin(a)) * math.cos(e) + up * math.sin(e)
    aim(cam, mid_at + way, roll)
    side = way.cross(up).normalized()
    lamps = [lamp((way * 0.6 + up * 0.9 - side * 0.7) * 0.8, 13, 0.25, (1, 0.95, 0.88)),
             lamp((way * 1.0 - up * 0.3 + side * 0.4) * 0.9, 9, 0.6, (0.85, 0.9, 1)),
             lamp((-way * 0.8 + up * 0.5 + side * 0.9) * 0.7, 9, 0.2, (1, 0.72, 0.4))]
    scene.render.filepath = out.replace('.png', f'-{n}.png') if draft else out
    bpy.ops.render.render(write_still=True)
    for l in lamps: bpy.data.objects.remove(l)
