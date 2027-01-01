"""The health bar of every fight: three metal frames with the shadow they throw on the bar, lit from the top left like
the other metal of the site. hp-steel is the one in use, the frame of the Extreme Diff sign.

    blender -b -P scripts/assets/build-health-bar.py     renders the frames into .tmp/health-bar/
    python scripts/assets/build-health-bar.py            cuts them into the nine-slice files in images/ui/made/

The long middle of a frame is squeezed, border-image stretches it again. No outside models or textures.
"""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / '.tmp' / 'health-bar'
RAW.mkdir(parents=True, exist_ok=True)

try:
    import bpy
    from mathutils import Vector
except ImportError:
    from PIL import Image
    made = ROOT / 'images' / 'ui' / 'made'
    made.mkdir(parents=True, exist_ok=True)
    for name in ('hp-steel', 'hp-gold', 'hp-slant'):
        frame = Image.open(RAW / f'{name}.png').convert('RGBA').resize((640, 96), Image.LANCZOS)
        cut = Image.new('RGBA', (168, 96))
        cut.paste(frame.crop((0, 0, 64, 96)), (0, 0))
        cut.paste(frame.crop((64, 0, 576, 96)).resize((40, 96), Image.LANCZOS), (64, 0))
        cut.paste(frame.crop((576, 0, 640, 96)), (104, 0))
        cut.save(made / f'{name}.webp', 'WEBP', quality=88, method=6)
    sys.exit()

W, H = 6.4, 0.96

def fresh(w, h, scale, samples=72):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                p.compute_device_type = kind; p.get_devices()
                if any(d.type == kind for d in p.devices):
                    for d in p.devices: d.use = True
                    s.cycles.device = 'GPU'; break
            except TypeError: pass
    except KeyError: pass
    s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = scale; cam.location = (0, 0, 8); s.camera = cam
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.09, .1, .12, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .8
    def area(x, y, z, sx, sy, power, color, to=(0, 0, 0)):
        d = bpy.data.lights.new('a', 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y, d.energy, d.color = sx, sy, power, color
        o = bpy.data.objects.new('a', d); s.collection.objects.link(o); o.location = (x, y, z)
        v = o.location.copy(); v.negate(); v += Vector(to); o.rotation_euler = v.to_track_quat('-Z', 'Y').to_euler()
    area(-1.5, 3.4, 3.2, 9, 1.9, 300, (1, .97, .92)); area(-5, 1.6, 3.5, 1.2, 3, 90, (1, .9, .76)); area(1, -3.6, 1.6, 9, .5, 46, (.55, .68, 1)); area(0, .4, 7, 7, .25, 60, (1, 1, 1))
    return s

def metal(name, color, rough, brushed=0, metallic=1):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metallic; b.inputs['Roughness'].default_value = rough
    if brushed:
        co, mp, no, bu = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeBump')
        mp.inputs['Scale'].default_value = (.35, 260, 1); no.inputs['Scale'].default_value = 4; no.inputs['Detail'].default_value = 3; bu.inputs['Strength'].default_value = brushed; bu.inputs['Distance'].default_value = .02
        l = m.node_tree.links; l.new(co.outputs['Object'], mp.inputs[0]); l.new(mp.outputs[0], no.inputs['Vector']); l.new(no.outputs[0], bu.inputs['Height']); l.new(bu.outputs[0], b.inputs['Normal'])
    return m

def rounded(w, h, r, n=12):
    pts = []
    for cx, cy, a in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)):
        pts += [(cx + r*math.cos(math.radians(a + 90*i/n)), cy + r*math.sin(math.radians(a + 90*i/n))) for i in range(n+1)]
    return pts

def slanted(w, h, lean):
    return [(w/2, h/2), (-w/2+lean, h/2), (-w/2, -h/2), (w/2-lean, -h/2)]

def tube(pts, thick, z, mat):
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = thick; c.bevel_resolution = 10; c.use_fill_caps = False
    sp = c.splines.new('POLY'); sp.points.add(len(pts)-1); sp.use_cyclic_u = True
    for p, (x, y) in zip(sp.points, pts): p.co = (x, y, z, 1)
    o = bpy.data.objects.new('t', c); o.data.materials.append(mat); bpy.context.scene.collection.objects.link(o); return o

def ring(outer, inner, z0, z1, bevel, mat):
    n = len(outer); v = [(x, y, z) for z in (z0, z1) for ps in (outer, inner) for x, y in ps]; f = []
    for i in range(n):
        j = (i+1) % n; a, b, c, d = i, n+i, 2*n+i, 3*n+i; A, B, C, D = j, n+j, 2*n+j, 3*n+j
        f += [(c, C, D, d), (a, A, C, c), (b, d, D, B), (a, b, B, A)]
    me = bpy.data.meshes.new('r'); me.from_pydata(v, [], f); me.update(); o = bpy.data.objects.new('r', me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    if bevel: m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 4; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(50)
    for p in me.polygons: p.use_smooth = False
    return o

def catcher(w, h):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -.12)); o = bpy.context.object; o.scale = (w, h, 1); o.is_shadow_catcher = True

def shot(name):
    bpy.context.scene.render.filepath = str(RAW / name); bpy.ops.render.render(write_still=True)

# hp-steel: the polished tube of the Extreme Diff sign
s = fresh(1280, 192, W)
steel = metal('steel', (.74, .78, .86), .17); iron = metal('iron', (.03, .032, .04), .4)
tube(rounded(W-.17, H-.17, .21), .066, .05, steel); tube(rounded(W-.34, H-.34, .14), .026, .0, iron); catcher(W-.3, H-.3); shot('hp-steel.png')
# hp-gold: the metal of the gold button
s = fresh(1280, 192, W)
gold = metal('gold', (1, .6, .1), .24, .14); dark = metal('dark', (.16, .07, .01), .45)
ring(rounded(W-.05, H-.05, .2), rounded(W-.29, H-.29, .11), -.1, .14, .055, gold); tube(rounded(W-.31, H-.31, .11), .02, .03, dark); catcher(W-.28, H-.28); shot('hp-gold.png')
# hp-slant: gunmetal with slanted ends and a thin gold edge
s = fresh(1280, 192, W)
gun = metal('gun', (.17, .185, .22), .27, .16); edge = metal('edge', (1, .62, .12), .18)
ring(slanted(W-.05, H-.05, .34), slanted(W-.39, H-.27, .258), -.1, .15, .05, gun); tube(slanted(W-.41, H-.285, .253), .034, .07, edge); catcher(W-.5, H-.3); shot('hp-slant.png')
