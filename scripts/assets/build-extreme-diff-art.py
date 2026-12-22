"""Renders the Extreme Diff game's art in Blender: the stone pit, the same pit sunk under the sea,
and the wordmark, clawed through and standing on a health bar with a sliver left.

    blender -b -P scripts/assets/build-extreme-diff-art.py -- <land|water|logo> <out.png> [samples] [scale%] [font.ttf]

scripts/assets/export-extreme-diff-art.py turns the renders into the files in images/games/extreme-diff/. No outside
models or textures.
"""
import math
import random
import sys

import bmesh
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
kind, out = args[0], args[1]
samples = int(args[2]) if len(args) > 2 else 64
percent = int(args[3]) if len(args) > 3 else 100
font_path = args[4] if len(args) > 4 else ''
random.seed(7)
water = kind == 'water'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.volume_bounces = 0
scene.cycles.max_bounces = 5
scene.render.resolution_percentage = percent
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = out
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == 'OPTIX'
    if any(device.use for device in prefs.devices):
        scene.cycles.device = 'GPU'
except Exception as error:  # the CPU gives the same picture, slower
    print('CPU render:', error)


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def stone(name, dark, light, scale=1.4, blocks=False, rough=0.9, bump=0.55):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    coord = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 12
    noise.inputs['Roughness'].default_value = 0.66
    links.new(coord.outputs['Object'], noise.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.32
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].color = (*light, 1)
    links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    color, height = ramp.outputs['Color'], noise.outputs['Fac']
    if blocks:
        brick = nodes.new('ShaderNodeTexBrick')
        brick.inputs['Scale'].default_value = 1
        brick.inputs['Brick Width'].default_value = 0.95
        brick.inputs['Row Height'].default_value = 0.46
        brick.inputs['Mortar Size'].default_value = 0.022
        brick.inputs['Mortar Smooth'].default_value = 0.35
        brick.inputs['Color1'].default_value = (1, 1, 1, 1)
        brick.inputs['Color2'].default_value = (0.62, 0.62, 0.62, 1)
        brick.inputs['Mortar'].default_value = (0.08, 0.08, 0.08, 1)
        links.new(coord.outputs['UV'], brick.inputs['Vector'])
        mix = nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1
        links.new(color, mix.inputs['A'])
        links.new(brick.outputs['Color'], mix.inputs['B'])
        color = mix.outputs['Result']
        add = nodes.new('ShaderNodeMath')
        add.operation = 'MULTIPLY_ADD'
        add.inputs[1].default_value = 0.35
        links.new(noise.outputs['Fac'], add.inputs[0])
        links.new(brick.outputs['Color'], add.inputs[2])
        height = add.outputs['Value']
    links.new(color, bsdf.inputs['Base Color'])
    node = nodes.new('ShaderNodeBump')
    node.inputs['Strength'].default_value = bump
    node.inputs['Distance'].default_value = 0.12
    links.new(height, node.inputs['Height'])
    links.new(node.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def glow(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (*color, 1)
    emit.inputs['Strength'].default_value = strength
    mat.node_tree.links.new(emit.outputs[0], nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
    return mat


def mesh_object(name, verts, faces, mat, uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    if uvs:
        layer = mesh.uv_layers.new()
        for loop in mesh.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    mesh.materials.append(mat)
    mesh.update()
    return link(bpy.data.objects.new(name, mesh))


def ring_wall(radius, low, high, mat, a0=-0.2, a1=math.pi + 0.2, steps=160):
    verts, faces, uvs = [], [], []
    for i in range(steps + 1):
        angle = a0 + (a1 - a0) * i / steps
        x, y = radius * math.cos(angle), radius * math.sin(angle)
        for z in (low, high):
            verts.append((x, y, z))
            uvs.append((radius * angle, z))
    for i in range(steps):
        j = i * 2
        faces.append((j, j + 1, j + 3, j + 2))
    return mesh_object('wall', verts, faces, mat, uvs)


def ring_ledge(r0, r1, low, high, mat, steps=160):
    for radius in (r0, r1):
        ring_wall(radius, low, high, mat, steps=steps)
    verts, faces = [], []
    for i in range(steps + 1):
        angle = -0.2 + (math.pi + 0.4) * i / steps
        for radius in (r0, r1):
            verts.append((radius * math.cos(angle), radius * math.sin(angle), high))
    for i in range(steps):
        j = i * 2
        faces.append((j, j + 1, j + 3, j + 2))
    mesh_object('ledge', verts, faces, mat)


def arch_panel(width, height, opening, spring, depth, mat):
    """A stone panel with an arched opening (a flat curve with a hole, extruded)."""
    curve = bpy.data.curves.new('arch', 'CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    curve.extrude = depth / 2
    curve.bevel_depth = 0.035
    half, gap = width / 2, opening / 2
    outer = [(-half, 0), (half, 0), (half, height), (-half, height)]
    inner = [(-gap, 0.02), (-gap, spring)]
    inner += [(-gap * math.cos(t), spring + gap * math.sin(t)) for t in [math.pi * k / 18 for k in range(1, 18)]]
    inner += [(gap, spring), (gap, 0.02)]
    for points in (outer, inner):
        spline = curve.splines.new('POLY')
        spline.points.add(len(points) - 1)
        spline.use_cyclic_u = True
        for point, (x, y) in zip(spline.points, points):
            point.co = (x, y, 0, 1)
    curve.materials.append(mat)
    return curve


def rock(location, size, mat):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=size, location=location)
    obj = bpy.context.object
    texture = bpy.data.textures.new('rock', 'VORONOI')
    texture.noise_scale = size * 1.1
    push = obj.modifiers.new('rock', 'DISPLACE')
    push.texture = texture
    push.strength = size * 0.55
    push.texture_coords = 'GLOBAL'
    obj.scale = (random.uniform(0.8, 1.5), random.uniform(0.7, 1.2), random.uniform(0.45, 0.85))
    obj.rotation_euler = (random.random(), random.random(), random.random() * 6)
    obj.data.materials.append(mat)
    return obj


def fire(x, y, z, size, tall, mat):
    """One tongue of flame: a ball drawn out to a point."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=1, location=(x, y, z))
    obj = bpy.context.object
    lean = random.uniform(-0.5, 0.5)
    for vertex in obj.data.vertices:
        up = max(0.0, vertex.co.z)
        vertex.co.x = vertex.co.x * (1 - up) ** 0.45 + lean * up * up
        vertex.co.z = up * tall if up else vertex.co.z * 0.8
    obj.scale = (size, size, size)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)


def lamp(kind_, location, energy, color, size=0.5, target=None, angle=40, blend=0.7):
    data = bpy.data.lights.new('lamp', kind_)
    data.energy = energy
    data.color = color
    if kind_ == 'SPOT':
        data.spot_size = math.radians(angle)
        data.spot_blend = blend
        data.shadow_soft_size = size
    elif kind_ == 'POINT':
        data.shadow_soft_size = size
    elif kind_ == 'AREA':
        data.size = size
    obj = link(bpy.data.objects.new('lamp', data))
    obj.location = location
    if target is not None:
        obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    return obj


def camera(location, target, lens):
    data = bpy.data.cameras.new('camera')
    data.lens = lens
    obj = link(bpy.data.objects.new('camera', data))
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = obj


def world(color, strength, density=0.0, scatter=(1, 1, 1), absorb=None):
    env = bpy.data.worlds.new('world')
    env.use_nodes = True
    scene.world = env
    nodes, links = env.node_tree.nodes, env.node_tree.links
    background = nodes.get('Background') or nodes.new('ShaderNodeBackground')
    background.inputs['Color'].default_value = (*color, 1)
    background.inputs['Strength'].default_value = strength
    if density:
        # A box of haze around the set, so the lights show as beams.
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 9))
        box = bpy.context.object
        box.scale = (60, 60, 20)
        mat = bpy.data.materials.new('haze')
        mat.use_nodes = True
        n, l = mat.node_tree.nodes, mat.node_tree.links
        n.clear()
        volume = n.new('ShaderNodeVolumePrincipled')
        volume.inputs['Color'].default_value = (*scatter, 1)
        volume.inputs['Density'].default_value = density
        volume.inputs['Anisotropy'].default_value = 0.35
        if absorb:
            volume.inputs['Absorption Color'].default_value = (*absorb, 1)
        l.new(volume.outputs[0], n.new('ShaderNodeOutputMaterial').inputs['Volume'])
        box.data.materials.append(mat)


def arena():
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    if water:
        wall = stone('wall', (0.018, 0.05, 0.055), (0.10, 0.19, 0.18), 0.9, blocks=True)
        trim = stone('trim', (0.03, 0.07, 0.07), (0.16, 0.26, 0.23), 1.2)
        sand = stone('sand', (0.10, 0.14, 0.12), (0.34, 0.38, 0.30), 0.8, bump=0.35)
    else:
        wall = stone('wall', (0.045, 0.036, 0.03), (0.22, 0.17, 0.13), 0.9, blocks=True)
        trim = stone('trim', (0.07, 0.055, 0.045), (0.32, 0.25, 0.18), 1.2)
        sand = stone('sand', (0.13, 0.08, 0.045), (0.42, 0.28, 0.16), 0.8, bump=0.35)
    void = glow('void', (0, 0, 0), 0)
    iron = stone('iron', (0.01, 0.01, 0.012), (0.05, 0.05, 0.055), 4, rough=0.45)

    # the floor: raked sand with low drifts
    n, span = 150, 44.0
    verts, faces = [], []
    for iy in range(n + 1):
        for ix in range(n + 1):
            x, y = (ix / n - 0.5) * span, (iy / n - 0.5) * span
            z = 0.05 * math.sin(x * 1.3 + 0.8 * math.sin(y * 0.7)) + 0.035 * math.sin(y * 2.3 + x * 0.5) + random.uniform(-0.012, 0.012)
            z += 0.55 * max(0.0, (math.hypot(x, y) - 10.8) / 2.2) ** 2 if math.hypot(x, y) < 13.5 else 0
            verts.append((x, y, z))
    for iy in range(n):
        for ix in range(n):
            j = iy * (n + 1) + ix
            faces.append((j, j + 1, j + n + 2, j + n + 1))
    floor = mesh_object('floor', verts, faces, sand)
    for poly in floor.data.polygons:
        poly.use_smooth = True

    # the pit: a block wall, a ledge, then two tiers of arches
    radius = 13.0
    ring_wall(radius, 0, 3.1, wall)
    ring_ledge(radius - 0.35, radius + 1.2, 3.1, 3.45, trim)
    for tier, (base, height) in enumerate([(3.45, 3.3), (7.1, 2.9)]):
        r = radius + 0.9 + tier * 0.5
        count = 21 + tier * 2
        width = math.pi * r / count
        panel = arch_panel(width, height, width * 0.62, height * 0.5, 0.7, trim if tier else wall)
        for i in range(-1, count + 1):
            broken = water and random.random() < 0.3
            if broken and tier:
                continue
            angle = math.pi * (i + 0.5) / count
            obj = link(bpy.data.objects.new('arch', panel))
            obj.location = (r * math.cos(angle), r * math.sin(angle), base)
            obj.rotation_euler = (math.pi / 2, 0, angle + math.pi / 2)
        ring_ledge(r - 0.5, r + 0.7, base + height, base + height + 0.32, trim)
        ring_wall(r + 2.4, base, base + height, void)

    # the crowd: dark shoulders in the lower arches, a few of them carrying lights
    if not water:
        shade = stone('crowd', (0.012, 0.01, 0.01), (0.05, 0.035, 0.03), 3)
        spark = glow('spark', (1.0, 0.55, 0.2), 5)
        for _ in range(330):
            angle, tier = random.uniform(0.02, math.pi - 0.02), random.random() < 0.4
            r = radius + (1.65 if tier else 1.1) + random.uniform(0, 0.8)
            z = (7.1 if tier else 3.45) + random.uniform(0.9, 1.35)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.17, location=(r * math.cos(angle), r * math.sin(angle), z))
            bpy.context.object.data.materials.append(shade)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.36, location=(r * math.cos(angle), r * math.sin(angle), z - 0.48))
            bpy.context.object.data.materials.append(shade)
            if random.random() < 0.1:
                bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=0.035, location=((r - 0.4) * math.cos(angle), (r - 0.4) * math.sin(angle), z + 0.2))
                bpy.context.object.data.materials.append(spark)

    # the gate, dead centre
    gate = arch_panel(4.4, 3.35, 2.7, 1.55, 0.7, trim)
    obj = link(bpy.data.objects.new('gate', gate))
    obj.location = (0, radius - 0.35, 0)
    obj.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, radius - 0.1, 1.5), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.scale = (2.8, 3.0, 1)
    bpy.context.object.data.materials.append(void)
    for k in range(-4, 5):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.055, depth=3, location=(k * 0.29, radius - 0.4, 1.45))
        bpy.context.object.data.materials.append(iron)
    for z in (0.55, 1.25, 1.95):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=2.6, location=(0, radius - 0.44, z), rotation=(0, math.pi / 2, 0))
        bpy.context.object.data.materials.append(iron)

    for _ in range(34 if water else 22):
        angle = random.uniform(0.02, math.pi - 0.02)
        if abs(angle - math.pi / 2) < 0.2:
            continue
        r = random.uniform(10.6, 12.6)
        rock((r * math.cos(angle), r * math.sin(angle), 0.12), random.uniform(0.12, 0.62 if water else 0.42), trim)

    if water:
        weed = bpy.data.materials.new('weed')
        weed.use_nodes = True
        weed.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.13, 0.06, 1)
        for _ in range(230):
            angle = random.uniform(0.02, math.pi - 0.02)
            if abs(angle - math.pi / 2) < 0.24:
                continue
            r = random.uniform(9.8, 12.7)
            curve = bpy.data.curves.new('weed', 'CURVE')
            curve.dimensions = '3D'
            curve.bevel_depth = random.uniform(0.02, 0.05)
            spline = curve.splines.new('NURBS')
            spline.points.add(6)
            tall, phase = random.uniform(0.7, 2.7), random.random() * 6
            for k, point in enumerate(spline.points):
                t = k / 6
                point.co = (0.22 * math.sin(phase + t * 5) * t, 0.12 * math.cos(phase + t * 4) * t, tall * t, 1)
                point.radius = 1 - 0.8 * t
            curve.materials.append(weed)
            link(bpy.data.objects.new('weed', curve)).location = (r * math.cos(angle), r * math.sin(angle), 0)
        world((0.02, 0.16, 0.2), 0.75, 0.02, (0.5, 0.92, 1.0), (0.3, 0.8, 0.9))
        for x, energy, angle in [(-6.5, 60000, 13), (-2.6, 52000, 9), (2.8, 70000, 12), (7.4, 46000, 11)]:
            lamp('SPOT', (x - 5, 5, 20), energy, (0.45, 0.95, 1.0), 0.25, (x, 5.5, 0), angle, 0.55)
        lamp('AREA', (0, -9, 9), 2600, (0.4, 0.85, 1.0), 9, (0, 6, 0))
        for x in (-8.6, 8.6):
            lamp('POINT', (x, 8.6, 1.6), 300, (0.15, 1.0, 0.75), 0.5)
    else:
        flame = glow('flame', (1.0, 0.16, 0.008), 2.4)
        for angle in (0.42, 0.95, 1.27, math.pi - 1.27, math.pi - 0.95, math.pi - 0.42):
            x, y = (radius - 0.15) * math.cos(angle), (radius - 0.15) * math.sin(angle)
            bpy.ops.mesh.primitive_cone_add(radius1=0.12, radius2=0.42, depth=0.42, location=(x, y, 3.7))
            bpy.context.object.data.materials.append(iron)
            for _ in range(6):
                fire(x + random.uniform(-0.2, 0.2), y + random.uniform(-0.1, 0.1), 3.94, random.uniform(0.13, 0.22), random.uniform(2.2, 4.6), flame)
            lamp('POINT', (x * 0.94, y * 0.94, 4.35), 300, (1.0, 0.42, 0.13), 0.3)
        world((0.03, 0.05, 0.1), 0.7, 0.0085, (1.0, 0.9, 0.78))
        lamp('SPOT', (-9, 3, 19), 30000, (1.0, 0.8, 0.5), 0.35, (-3.4, 4.6, 0), 17, 0.5)
        lamp('SPOT', (9, 3, 19), 30000, (1.0, 0.8, 0.5), 0.35, (3.4, 4.6, 0), 17, 0.5)
        lamp('SPOT', (0, 20, 17), 26000, (0.42, 0.6, 1.0), 0.6, (0, 5, 0), 36, 0.8)
        lamp('AREA', (0, -9, 8), 420, (0.55, 0.68, 1.0), 9, (0, 6, 0))
    camera((0, -6.4, 2.15), (0, 9, 3.05), 27)


def words(text, size, mat, z, width):
    """One line of solid letters, stretched to `width` and standing on z."""
    font = bpy.data.fonts.load(font_path, check_existing=True)
    letters, x = [], 0.0
    for letter in text:
        curve = bpy.data.curves.new(letter, 'FONT')
        curve.body = letter
        curve.font = font
        curve.size = size
        curve.extrude = 0.3
        curve.bevel_depth = 0.05
        curve.bevel_resolution = 4
        curve.materials.append(mat)
        obj = link(bpy.data.objects.new(letter, curve))
        bpy.context.view_layer.update()
        low = min(corner[0] for corner in obj.bound_box)
        obj.rotation_euler = (math.pi / 2, 0, 0)
        obj['x'] = x - low
        x += obj.dimensions.x + size * 0.045
        letters.append(obj)
    scale = width / (x - size * 0.045)
    for obj in letters:
        obj.location = (obj['x'] * scale, 0, z)
        obj.scale = (scale, 1, 1)
    return letters


def claw(x, z, length, lean, wide, mat):
    """One claw stroke: a long sliver that is cut out of the letters."""
    steps, verts, faces = 28, [], []
    for i in range(steps + 1):
        t = i / steps
        half = wide * math.sin(math.pi * min(1, t * 1.08 + 0.02)) ** 0.75 * (0.55 + 0.45 * t)
        bow = 0.16 * math.sin(math.pi * t)
        px, pz = x - lean * (t - 0.5) * length + bow, z + (0.5 - t) * length
        for side in (-half, half):
            for y in (-0.75, 0.12):
                verts.append((px + side + random.uniform(-0.012, 0.012), y, pz + side * lean))
    for i in range(steps):
        a, b = i * 4, i * 4 + 4
        faces += [(a, a + 2, b + 2, b), (a + 1, b + 1, b + 3, a + 3), (a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2)]
    faces += [(0, 1, 3, 2), (steps * 4, steps * 4 + 2, steps * 4 + 3, steps * 4 + 1)]
    mesh = bpy.data.meshes.new('claw')
    mesh.from_pydata(verts, [], faces)
    solid = bmesh.new()
    solid.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(solid, faces=solid.faces)
    solid.to_mesh(mesh)
    solid.free()
    mesh.materials.append(mat)
    obj = link(bpy.data.objects.new('claw', mesh))
    obj.hide_render = True
    return obj


def logo():
    """EXTREME in steel over DIFF in gold, clawed through, standing on a health bar with 1 HP left."""
    scene.render.resolution_x, scene.render.resolution_y = 1500, 1060
    scene.render.film_transparent = True

    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'

    def metal(name, stops, z0, z1, rough):
        """Polished metal whose colour runs from the foot of a line of letters to its top."""
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = nodes['Principled BSDF']
        bsdf.inputs['Metallic'].default_value = 0.92
        bsdf.inputs['Roughness'].default_value = rough
        split = nodes.new('ShaderNodeSeparateXYZ')
        links.new(nodes.new('ShaderNodeNewGeometry').outputs['Position'], split.inputs['Vector'])
        height = nodes.new('ShaderNodeMapRange')
        height.inputs['From Min'].default_value = z0
        height.inputs['From Max'].default_value = z1
        links.new(split.outputs['Z'], height.inputs['Value'])
        ramp = nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = stops[0][0], stops[-1][0]
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (*stops[0][1], 1), (*stops[-1][1], 1)
        for at, color in stops[1:-1]:
            ramp.color_ramp.elements.new(at).color = (*color, 1)
        links.new(height.outputs['Result'], ramp.inputs['Fac'])
        links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
        noise = nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 5
        noise.inputs['Detail'].default_value = 10
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.05
        bump.inputs['Distance'].default_value = 0.05
        links.new(noise.outputs['Fac'], bump.inputs['Height'])
        links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
        return mat

    gold = metal('gold', [(0, (0.7, 0.2, 0.008)), (0.44, (1.0, 0.42, 0.02)), (0.56, (1.0, 0.58, 0.045)), (1, (1.0, 0.76, 0.16))], 0.42, 3.5, 0.3)
    steel = metal('steel', [(0, (0.3, 0.34, 0.42)), (0.46, (0.62, 0.67, 0.76)), (0.54, (0.86, 0.89, 0.95)), (1, (1, 1, 1))], 3.6, 5.3, 0.3)
    iron = metal('iron', [(0, (0.03, 0.032, 0.04)), (1, (0.07, 0.075, 0.09))], -0.4, 0.2, 0.42)
    width = 8.0
    top = words('EXTREME', 2.35, steel, 3.62, width)
    big = words('DIFF', 4.35, gold, 0.42, width)
    bpy.context.view_layer.update()

    wound = stone('wound', (0.006, 0.004, 0.004), (0.03, 0.014, 0.01), 3)
    cuts = [claw(4.62 + i * 0.84, 2.02 + (0.1, 0.16, -0.02)[i], (4.5, 5.4, 4.3)[i], 0.46, (0.12, 0.16, 0.11)[i], wound) for i in range(3)]
    for obj in top + big:
        bpy.context.view_layer.objects.active = obj
        for other in bpy.context.selected_objects:
            other.select_set(False)
        obj.select_set(True)
        bpy.ops.object.convert(target='MESH')
        obj = bpy.context.object
        for cut in cuts:
            boolean = obj.modifiers.new('claw', 'BOOLEAN')
            boolean.operation = 'DIFFERENCE'
            boolean.solver = 'EXACT'
            boolean.use_self = True
            boolean.material_mode = 'TRANSFER'
            boolean.object = cut

    # the health bar under the letters
    def box(x0, x1, z0, z1, y0, y1, mat, round_=0.04):
        bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
        obj = bpy.context.object
        obj.scale = (x1 - x0, y1 - y0, z1 - z0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bevel = obj.modifiers.new('bevel', 'BEVEL')
        bevel.width = round_
        bevel.segments = 3
        obj.data.materials.append(mat)
        return obj

    low, high = -0.42, 0.2
    box(-0.12, width + 0.12, low, low + 0.11, -0.5, 0.42, steel)
    box(-0.12, width + 0.12, high - 0.11, high, -0.5, 0.42, steel)
    box(-0.12, 0.0, low, high, -0.5, 0.42, steel)
    box(width, width + 0.12, low, high, -0.5, 0.42, steel)
    box(0, width, low + 0.1, high - 0.1, -0.1, 0.3, iron, 0.01)
    box(0.03, 0.5, low + 0.13, high - 0.13, -0.38, -0.08, glow('life', (1.0, 0.035, 0.01), 1.5), 0.03)
    lamp('POINT', (0.4, -0.95, -0.1), 26, (1.0, 0.16, 0.05), 0.2)

    world((0.42, 0.4, 0.38), 0.2)
    middle = width / 2
    lamp('AREA', (middle, -24, 5), 1500, (1, 0.97, 0.9), 11, (middle, 0, 2.4))
    lamp('AREA', (middle - 5, -7, 9), 1700, (1, 0.94, 0.84), 5, (middle, 0, 2.4))
    lamp('AREA', (middle + 8, -5, 4), 900, (1.0, 0.72, 0.34), 3, (middle + 2, 0, 2))
    lamp('AREA', (middle, 6, 8), 1500, (0.55, 0.7, 1.0), 6, (middle, 0, 3))
    lamp('AREA', (middle, -8, -4), 200, (0.7, 0.8, 1.0), 6, (middle, 0, 1))
    camera((middle, -19, 0.9), (middle, 0, 2.62), 62)


logo() if kind == 'logo' else arena()
bpy.ops.render.render(write_still=True)
