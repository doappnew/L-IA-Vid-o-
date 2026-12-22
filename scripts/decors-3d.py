"""Décors 3D ORIGINAUX du studio créateur, modélisés et éclairés par ce script (Blender / Cycles, module « bpy »).
Usage : python scripts/decors-3d.py <dossier de sortie> [taille] [échantillons] [id…]"""
import bpy, math, random, sys, os
from mathutils import Vector
OUT, SIZE, SPP = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1920, int(sys.argv[3]) if len(sys.argv) > 3 else 96
ONLY = sys.argv[4:]
def hexc(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v / 12.92) if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c) + (1,)
M = {}
def mat(color, rough=.5, metal=0, emit=0, tex=None, scale=1, color2=None, bump=.3, coat=0):
    k = (color, rough, metal, emit, tex, scale, color2, bump, coat)
    if k in M: return M[k]
    m = bpy.data.materials.new("m"); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = hexc(color); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if coat: b.inputs["Coat Weight"].default_value = coat
    if emit: b.inputs["Emission Color"].default_value = hexc(color); b.inputs["Emission Strength"].default_value = emit
    if tex:
        co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); l.new(co.outputs["Object"], mp.inputs[0]); mp.inputs["Scale"].default_value = (scale,) * 3
        bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .02
        if tex == "brick":
            mp.inputs["Rotation"].default_value = (math.radians(90), 0, 0) # plan XZ
            t = n.new("ShaderNodeTexBrick"); t.inputs["Color1"].default_value = hexc(color); t.inputs["Color2"].default_value = hexc(color2 or color)
            t.inputs["Mortar"].default_value = tuple(x * .45 for x in hexc(color)[:3]) + (1,); t.inputs["Scale"].default_value = 3.2; t.inputs["Mortar Size"].default_value = .015; t.inputs["Bias"].default_value = -.1
            ns = n.new("ShaderNodeTexNoise"); ns.inputs["Scale"].default_value = 9; ns.inputs["Detail"].default_value = 8; mx = n.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs[0].default_value = .6
            l.new(mp.outputs[0], t.inputs[0]); l.new(mp.outputs[0], ns.inputs[0]); l.new(t.outputs["Color"], mx.inputs[6]); l.new(ns.outputs["Color"], mx.inputs[7]); l.new(mx.outputs[2], b.inputs["Base Color"])
            iv = n.new("ShaderNodeMath"); iv.operation = "SUBTRACT"; iv.inputs[0].default_value = 1; l.new(t.outputs["Fac"], iv.inputs[1]); ad = n.new("ShaderNodeMath"); ad.operation = "MULTIPLY_ADD"; ad.inputs[1].default_value = .35; l.new(ns.outputs["Fac"], ad.inputs[0]); l.new(iv.outputs[0], ad.inputs[2]); l.new(ad.outputs[0], bp.inputs["Height"])
        if tex == "wood":
            mp.inputs["Rotation"].default_value = (0, 0, math.radians(90))
            t = n.new("ShaderNodeTexBrick"); t.inputs["Color1"].default_value = hexc(color); t.inputs["Color2"].default_value = hexc(color2 or color); t.inputs["Mortar"].default_value = (.004, .003, .002, 1)
            t.inputs["Scale"].default_value = 1; t.inputs["Brick Width"].default_value = 2.6; t.inputs["Row Height"].default_value = .2; t.inputs["Mortar Size"].default_value = .004
            ns = n.new("ShaderNodeTexNoise"); ns.inputs["Detail"].default_value = 9; ns.inputs["Scale"].default_value = 3; st = n.new("ShaderNodeMapping"); st.inputs["Scale"].default_value = (1.2, 22, 1)
            l.new(mp.outputs[0], t.inputs[0]); l.new(mp.outputs[0], st.inputs[0]); l.new(st.outputs[0], ns.inputs[0]); mx = n.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs[0].default_value = .75
            rp = n.new("ShaderNodeValToRGB"); rp.color_ramp.elements[0].position = .3; rp.color_ramp.elements[0].color = (.35, .3, .27, 1); rp.color_ramp.elements[1].position = .65; l.new(ns.outputs["Fac"], rp.inputs[0])
            l.new(t.outputs["Color"], mx.inputs[6]); l.new(rp.outputs[0], mx.inputs[7]); l.new(mx.outputs[2], b.inputs["Base Color"]); l.new(ns.outputs["Fac"], bp.inputs["Height"]); bp.inputs["Strength"].default_value = .12
        if tex == "noise":
            ns = n.new("ShaderNodeTexNoise"); ns.inputs["Detail"].default_value = 10; ns.inputs["Scale"].default_value = 2.5; l.new(mp.outputs[0], ns.inputs[0]); rp = n.new("ShaderNodeValToRGB"); rp.color_ramp.elements[0].position = .3; rp.color_ramp.elements[1].position = .7
            rp.color_ramp.elements[0].color = hexc(color); rp.color_ramp.elements[1].color = hexc(color2 or color); l.new(ns.outputs["Fac"], rp.inputs[0]); l.new(rp.outputs[0], b.inputs["Base Color"]); l.new(ns.outputs["Fac"], bp.inputs["Height"])
        l.new(bp.outputs[0], b.inputs["Normal"])
    M[k] = m; return m
def add(o, m, bevel=0, smooth=False):
    o.data.materials.append(m)
    if bevel: v = o.modifiers.new("b", "BEVEL"); v.width = bevel; v.segments = 4
    if smooth or bevel:
        for p in o.data.polygons: p.use_smooth = True
        if bevel: o.modifiers.new("w", "WEIGHTED_NORMAL")
    return o
def box(x, y, z, sx, sy, sz, m, bevel=.012, rot=(0, 0, 0)):
    """Boîte posée : z = bas."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + sz / 2), rotation=rot); o = bpy.context.object; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); return add(o, m, bevel)
def cyl(a, b, r, m, r2=None, v=24):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r, radius2=r if r2 is None else r2, depth=d.length, location=(a + b) / 2, rotation=d.to_track_quat("Z", "Y").to_euler()); o = bpy.context.object
    add(o, m); 
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    return o
def ball(x, y, z, r, m, s=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=32, ring_count=16); o = bpy.context.object; o.scale = s; return add(o, m, smooth=True)
def tube(a, b, color, power=14, r=.022): return cyl(a, b, r, mat(color, emit=power * .3))
def area(x, y, z, to, color, power, size=1, sy=None):
    d = bpy.data.lights.new("a", "AREA"); d.energy = power; d.color = hexc(color)[:3]; d.size = size
    if sy: d.shape = "RECTANGLE"; d.size_y = sy
    o = bpy.data.objects.new("a", d); o.location = (x, y, z); o.rotation_euler = (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(o); o.visible_camera = False; return o
def spot(x, y, z, to, color, power, angle=40, blend=.7):
    d = bpy.data.lights.new("s", "SPOT"); d.energy = power; d.color = hexc(color)[:3]; d.spot_size = math.radians(angle); d.spot_blend = blend; d.shadow_soft_size = .08
    o = bpy.data.objects.new("s", d); o.location = (x, y, z); o.rotation_euler = (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(o); return o
BLACK = lambda: mat("#0b0b0d", .45); METAL = lambda: mat("#8a8d92", .3, 1)
def room(wall, floor, side=None, ceil="#0a0a0c", W=9, D=8, H=4.6, y=3):
    box(0, y + .1, 0, W, .2, H, wall, 0); box(0, y - D / 2, -.1, W, D, .1, floor, 0); s = side or wall
    for k in (-1, 1): # murs de côté tournés pour garder la texture
        o = box(0, 0, 0, D, .2, H, s, 0); o.location = (k * (W / 2 + .1), y - D / 2, H / 2); o.rotation_euler = (0, 0, math.radians(90))
    box(0, y - D / 2, H, W, D, .1, mat(ceil, .9), 0)
def speaker(x, y, z=0, w=.42, h=1.15, rot=0, cone="#1a1a1d", n=2):
    g = []; g.append(box(x, y, z, w, w * .9, h, mat("#0e0e10", .38), .02))
    f = y - w * .45
    rs = [w * .36, w * .22][:n]; zs = [z + h * .32, z + h * .74]
    for r, zz in zip(rs, zs):
        for (q, c, e) in ((r, METAL(), .012), (r * .9, mat(cone, .55), .02), (r * .35, mat("#2c2c31", .25), .035)): g.append(cyl((x, f + .01, zz), (x, f - e, zz), q, c, v=48))
    return turn(g, x, y, rot)
def turn(objs, x, y, rot):
    if rot:
        a = math.radians(rot); c, s = math.cos(a), math.sin(a)
        for o in objs:
            dx, dy = o.location.x - x, o.location.y - y; o.location.x, o.location.y = x + c * dx - s * dy, y + s * dx + c * dy
            e = o.rotation_euler.to_matrix(); from mathutils import Matrix; o.rotation_euler = (Matrix.Rotation(a, 3, "Z") @ e).to_euler()
    return objs
def desk(y, w=2.6, d=.75, h=.76, top="#3a2417", legs="#101012", x=0):
    box(x, y, h - .05, w, d, .05, mat(top, .35, tex="wood", scale=.6, color2=top), .008)
    for k in (-1, 1): box(x + k * (w / 2 - .12), y, 0, .07, d * .85, h - .05, mat(legs, .4), .005)
def screen(x, y, z, w, h, c, emit=1.6, frame="#070708", rot=0, stand=True):
    g = [box(x, y, z, w, .035, h, mat(frame, .3), .008), box(x, y - .02, z + .02, w - .04, .01, h - .04, mat(c, .2, emit=emit), 0)]
    if stand: g += [box(x, y + .03, z - .14, .05, .04, .16, METAL(), .004), box(x, y, z - .15, .26, .17, .012, METAL(), .004)]
    return turn(g, x, y, rot)
def keyboard(x, y, z, w=1.3):
    box(x, y, z, w, .3, .08, BLACK(), .01); n = int(w / .035)
    for i in range(n): box(x - w / 2 + .03 + i * (w - .06) / n, y - .06, z + .08, .029, .15, .014, mat("#e8e6e0", .3), .003)
    for i in range(n):
        if i % 7 not in (2, 6): box(x - w / 2 + .046 + i * (w - .06) / n, y - .02, z + .09, .016, .09, .014, BLACK(), .002)
def console(x, y, z, w=1.5, d=.62):
    box(x, y, z, w, d, .09, mat("#17181b", .4), .012); random.seed(4)
    n = int(w / .055)
    for i in range(n):
        px = x - w / 2 + .05 + i * (w - .1) / (n - 1)
        for j in range(5): cyl((px, y + .24 - j * .065, z + .09), (px, y + .24 - j * .065, z + .112), .011, mat(random.choice(["#c9ccd1", "#e8a13a", "#3aa0e8", "#d6493c"]), .35), v=12)
        box(px, y - .2 + random.random() * .12, z + .09, .022, .03, .018, mat("#d9dbe0", .3), .002)
def plant(x, y, h=1.5, pot="#1a1a1c", color="#2f7a35", n=26, seed=1, z=0):
    random.seed(seed); cyl((x, y, z), (x, y, z + .32), .13, mat(pot, .45), .17, 32); cyl((x, y, z + .30), (x, y, z + .325), .155, mat("#1a120c", .9))
    m = mat(color, .42); 
    for i in range(n):
        a = random.random() * 6.283; L = h * (.55 + .5 * random.random()); lean = .25 + .75 * random.random(); wv = .035 + .03 * random.random(); vs = []; fs = []; S = 9
        for k in range(S + 1):
            t = k / S; r = lean * L * .55 * t ** 1.6; zz = z + .32 + L * (t - .38 * lean * t ** 2.6); w = wv * math.sin(math.pi * min(1, .06 + t * .96)) ** .7 * (1 if t < .99 else .1)
            cx, cy = x + math.cos(a) * r, y + math.sin(a) * r; px, py = -math.sin(a) * w, math.cos(a) * w; vs += [(cx - px, cy - py, zz + w * .35), (cx, cy, zz), (cx + px, cy + py, zz + w * .35)]
        for k in range(S): b = k * 3; fs += [(b, b + 1, b + 4, b + 3), (b + 1, b + 2, b + 5, b + 4)]
        me = bpy.data.meshes.new("f"); me.from_pydata(vs, [], fs); o = bpy.data.objects.new("f", me); bpy.context.collection.objects.link(o); add(o, m, smooth=True)
def armchair(x, y, rot, c="#8a3a1c", s=1):
    m = mat(c, .42, coat=.15); g = [box(x, y, .30 * s, .66 * s, .62 * s, .17 * s, m, .06), box(x, y + .30 * s, .40 * s, .66 * s, .16 * s, .72 * s, m, .07, (math.radians(-12), 0, 0))]
    for k in (-1, 1): g.append(box(x + k * .38 * s, y + .02, .32 * s, .13 * s, .62 * s, .36 * s, m, .055))
    g += [cyl((x, y, .05), (x, y, .32 * s), .03, METAL())]
    for a in range(4): t = math.radians(45 + a * 90); g.append(cyl((x, y, .07), (x + .32 * math.cos(t), y + .32 * math.sin(t), .025), .018, METAL()))
    return turn(g, x, y, rot)
def legchair(x, y, rot, c):
    g = armchair(x, y, 0, c); 
    return turn(g, x, y, rot)
def sofa(x, y, w=2.3, c="#a3392c"):
    m = mat(c, .75); box(x, y, .12, w, .9, .3, m, .06); box(x, y + .38, .3, w, .24, .58, m, .09)
    for k in (-1, 1): box(x + k * (w / 2 + .02), y, .12, .24, .92, .52, m, .08); box(x + k * w / 4, y - .06, .4, w / 2 - .12, .72, .17, m, .06); box(x + k * w / 4, y + .22, .54, w / 2 - .16, .18, .4, m, .08, (math.radians(-10), 0, 0))
    for k in (-1, 1): box(x + k * (w / 2 - .32), y + .04, .56, .42, .14, .4, mat("#26262e", .8), .06, (math.radians(-18), 0, math.radians(k * -14)))
def rug(x, y, rx, ry, c1, c2, rnd=True):
    if rnd:
        for i, (k, c) in enumerate(((1, c1), (.93, c2), (.86, c1), (.5, c2), (.44, c1))): o = cyl((x, y, 0), (x, y, .012 + i * .003), 1, mat(c, .95, tex="noise", scale=9, color2=c), v=96); o.scale = (rx * k, ry * k, 1)
    else:
        for i, (k, c) in enumerate(((0, c1), (.09, c2), (.16, c1))): box(x, y, 0, 2 * (rx - k), 2 * (ry - k), .012 + i * .003, mat(c, .95, tex="noise", scale=9, color2=c), .003)
def table(x, y, r=.38, h=.46, c="#3a2214"):
    cyl((x, y, h - .035), (x, y, h), r, mat(c, .3), v=64)
    for a in range(3): t = math.radians(30 + a * 120); cyl((x + r * .75 * math.cos(t), y + r * .75 * math.sin(t), 0), (x + r * .35 * math.cos(t), y + r * .35 * math.sin(t), h - .03), .014, BLACK())
def tripod(x, y, h, m=None):
    m = m or BLACK()
    for a in range(3): t = math.radians(90 + a * 120); cyl((x, y, h * .42), (x + .34 * math.cos(t), y + .34 * math.sin(t), 0), .012, m)
    cyl((x, y, h * .2), (x, y, h), .013, m)
def softbox(x, y, z, face, w=.75, h=.95, power=9, light=140, color="#fff4e6"):
    tripod(x, y, z); d = (Vector(face) - Vector((x, y, z))).normalized(); q = d.to_track_quat("-Z", "Y").to_euler()
    for dist, sx, t, m in ((.10, 1, .02, mat(color, emit=power)), (.0, 1.03, .16, BLACK()), (-.14, .6, .2, BLACK())):
        p = Vector((x, y, z)) + d * dist; bpy.ops.mesh.primitive_cube_add(size=1, location=p, rotation=q); o = bpy.context.object; o.scale = (w * sx, h * sx, t); add(o, m)
    p = Vector((x, y, z)) + d * .2; area(*p, face, color, light, w, h)
def fixture(x, y, z, to, color, power=0, lens=20):
    d = (Vector(to) - Vector((x, y, z))).normalized(); p = Vector((x, y, z)); cyl(p - d * .16, p + d * .1, .085, BLACK(), .1); cyl(p + d * .1, p + d * .108, .088, mat(color, emit=lens)); cyl(p, p + Vector((0, 0, .3)), .015, BLACK())
    if power: spot(*(p + d * .14), to, color, power, 46)
def curtain(x0, x1, y, h, c, folds=5, depth=.09, z0=.02, flare=0):
    n = int((x1 - x0) * folds * 14); vs = []; fs = []; R = 14
    for r in range(R + 1):
        t = r / R
        for i in range(n + 1):
            u = i / n; X = x0 + u * (x1 - x0); ph = u * (x1 - x0) * folds * 6.283; a = depth * (.55 + .45 * math.sin(X * 3.1 + 1)) * (.7 + .5 * (1 - t)); vs.append((X + .03 * math.sin(ph * .5 + t * 2) + flare * (1 - t) ** 3 * (u - .5), y + a * math.sin(ph + .5 * math.sin(t * 3 + X)), z0 + t * h))
    for r in range(R):
        for i in range(n): k = r * (n + 1) + i; fs.append((k, k + 1, k + n + 2, k + n + 1))
    me = bpy.data.meshes.new("c"); me.from_pydata(vs, [], fs); o = bpy.data.objects.new("c", me); bpy.context.collection.objects.link(o); return add(o, mat(c, .8), smooth=True)
def foam(x, y, z, nx, nz, c, s=.5):
    m = mat(c, .95)
    for i in range(nx):
        for j in range(nz):
            for k in range(4):
                X, Z = x + i * s, z + j * s; hz = (i + j) % 2
                bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=s * .177, radius2=0, depth=.09, location=(X, Z, 0)); o = bpy.context.object; o.rotation_euler = (0, 0, math.radians(45)); bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
                o.scale = (1, 4, 1) if not hz else (4, 1, 1); o.location = ((X - s * .375 + k * s * .25), y - .045, Z) if not hz else (X, y - .045, Z - s * .375 + k * s * .25); o.rotation_euler = (math.radians(90), 0, 0); add(o, m)
def micstand(x, y, h=1.45):
    tripod(x, y, h); cyl((x, y - .02, h), (x, y - .02, h + .19), .034, METAL(), .034); ball(x, y - .02, h + .2, .036, mat("#5a5d63", .35, 1))
def shelfunit(x, y, w, h=.34, z=.3, c="#17181c"): box(x, y, z, w, .45, h, mat(c, .35), .008)

WOOD = lambda a="#5a3820", b="#3b2413": mat(a, .32, tex="wood", scale=1, color2=b)
def wbrick(a="#7a3b28", b="#4f2418"): return mat(a, .85, tex="brick", scale=1, color2=b, bump=.7)

def studio_orange():
    room(mat("#4b2a1e", .8, tex="noise", scale=.6, color2="#6a3a26"), WOOD("#6b3c1f", "#4a2814"), mat("#14141a", .8))
    for x in (-2.6, 2.6): box(x, 2.9, 1.5, .95, .12, 2.2, mat("#2a1a14", .9), .03); 
    desk(1.9, 2.9, .85, top="#2b1a10"); console(0, 1.78, .76, 1.7); screen(0, 2.08, 1.02, .95, .54, "#141a2b", .5)
    for k in (-1, 1): speaker(k * .98, 2.05, .76, .26, .44, k * -14); speaker(k * 1.95, 2.45, 0, .46, 1.35, k * -12); speaker(k * 2.75, 2.2, 0, .4, 1.0, k * -20); box(k * 1.05, 1.95, 0, .5, .6, .6, mat("#101013", .4))
    for x in (-1.5, 0, 1.5): fixture(x, 2.0, 3.75, (x, 2.95, .8), "#ff8a2b", 520, 30)
    for k in (-1, 1): tube((k * 3.6, 2.85, .1), (k * 3.6, 2.85, 2.6), "#2b8cff", 5)
    area(-3.4, 0, 2.6, (0, 2, .8), "#3f7bff", 45, 1.4); area(3.4, 0, 2.6, (0, 2, .8), "#ff9c4a", 45, 1.4)
def studio_rouge_bleu():
    room(mat("#0f1118", .9), WOOD("#3b2a2a", "#241a1c"), mat("#101015", .9)); foam(-1.5, 2.98, .75, 7, 6, "#20242e")
    for k in (-1, 1):
        for x, c in ((1.95, "#2aa8ff"), (2.55, "#ff2f2a"), (2.95, "#ff2f2a")): tube((k * x, 2.85, .35), (k * x, 2.85, 3.0), c, 16)
        speaker(k * 1.55, 2.5, 0, .4, 1.25, k * -8); speaker(k * 2.3, 2.3, 0, .44, 1.5, k * -12)
        g = [box(k * 2.7, .9, .7, .8, 1.6, .1, mat("#191a20", .4)), box(k * 2.7, .9, 0, .7, 1.4, .7, mat("#0f0f13", .5))]
        console(k * 2.65, 1.25, .8, .75, .6); screen(k * 3.05, .7, 1.02, .6, .4, "#152238", .8, rot=k * -50)
    for x in (-.75, 0, .75): tube((x - .3, 2.2, 3.55), (x + .3, 2.2, 3.55), "#8fd4ff", 10)
    micstand(-.62, 2.0, 1.35); micstand(.1, 2.2, 1.5); micstand(.72, 2.05, 1.42); box(0, 1.1, 0, 2.6, 1.4, .012, mat("#141b3a", .95), .003)
    area(0, 1.8, 3.6, (0, 2.9, 1.5), "#58b7ff", 110, 2.4, .5); area(-3.6, 1, 2.5, (0, 2, .7), "#ff3a30", 55, 1); area(3.6, 1, 2.5, (0, 2, .7), "#ff3a30", 55, 1)
def briques_neon():
    room(wbrick("#6a3a3a", "#3f2024"), mat("#1d1822", .22, tex="noise", scale=.7, color2="#2b2430", bump=.1))
    screen(0, 2.93, 1.45, 1.9, 1.05, "#2a7fb0", .8, stand=False)
    for a, b, c in (((-1.02, 2.94, 1.4), (-1.02, 2.94, 2.56), "#ff3fa8"), ((1.02, 2.94, 1.4), (1.02, 2.94, 2.56), "#ff3fa8"), ((-1.02, 2.94, 2.56), (1.02, 2.94, 2.56), "#ff3fa8"), ((-1.02, 2.94, 1.4), (1.02, 2.94, 1.4), "#38c8ff")): tube(a, b, c, 13)
    tube((-2.75, 2.88, .5), (-2.75, 2.88, 3.5), "#ff5a36", 16); tube((2.75, 2.88, .5), (2.75, 2.88, 3.5), "#ff3fd0", 16)
    desk(2.3, 1.7, .5, .78, "#17171b"); keyboard(0, 2.25, .78, 1.45)
    for k in (-1, 1): speaker(k * 1.42, 2.55, 0, .42, 1.5, k * -6); desk(2.0, 1.0, .5, .82, "#17171b", x=k * 2.25); console(k * 2.25, 2.0, .82, .9, .45); box(k * 2.3, 2.4, .95, .6, .35, .4, mat("#131318", .4)); speaker(k * 3.2, 1.7, 0, .55, .75, k * -25, n=1)
    area(-3.2, .8, 3, (0, 2.6, 1), "#ff5a3c", 90, 1.2); area(3.2, .8, 3, (0, 2.6, 1), "#ff3fc8", 90, 1.2)
def plateau_interview():
    room(wbrick("#8a4a30", "#5c2d1c"), WOOD("#5a3820", "#38220f"), mat("#15110f", .9)); rug(0, 1.0, 2.1, 1.35, "#5b2d25", "#2d4a4d")
    armchair(-1.15, 1.25, 38, "#a4431c", 1.12); armchair(1.15, 1.25, -38, "#23495a", 1.12); table(0, 1.05, .3, .48); cyl((0, 1.05, .48), (0, 1.05, .6), .05, mat("#d9d4c7", .3)); cyl((.12, 1.0, .48), (.12, 1.0, .57), .035, mat("#a8432a", .3))
    shelfunit(0, 2.7, 1.5, .55, .1, "#2a1a10"); screen(0, 2.92, 1.25, 1.3, .74, "#11161d", .3, stand=False)
    for k in (-1, 1):
        plant(k * 1.25, 2.6, 1.7, seed=3 + k); tripod(k * 2.35, 2.35, 3.0)
        for z in (1.3, 1.75, 2.2, 2.65): box(k * 2.35, 2.25, z, .26, .08, .26, BLACK()); box(k * 2.35, 2.2, z + .02, .22, .01, .22, mat("#ff5a22", emit=9), 0)
        area(k * 2.2, 2.0, 2.1, (0, 1.6, .8), "#ff6a2e", 85, .5, 1.6)
    cyl((-3.4, 1.8, 3.7), (3.4, 1.8, 3.7), .03, BLACK())
    for i, x in enumerate((-2, -1.2, -.4, .4, 1.2, 2)): fixture(x, 1.8, 3.4, (x * .5, 2.4, 0), "#bfe6ff" if i % 2 else "#ffb36b", 160, 26)
    area(0, -2.5, 3.2, (0, 1.5, .8), "#ffd9b5", 60, 2.5)
def plateau_bleu():
    room(mat("#16456b", .55, tex="noise", scale=.5, color2="#1c5a86", bump=.15), mat("#5b5a60", .18, tex="noise", scale=.6, color2="#6d6a6c", bump=.05), mat("#121319", .7))
    pts = [(-1.0, 3.7), (-2.05, 2.75), (-2.05, .5)]
    for i, (dy, s, c) in enumerate(((0, 1, "#ff6a3a"), (-.55, 1.17, None), (-1.1, 1.34, "#ff6a3a"))):
        P = [(x * s, 2.86 + dy, .02 if n == 2 else 1.7 + (z - 1.7) * (1 + (s - 1) * .55)) for n, (x, z) in enumerate(pts)]
        for k in (-1, 1):
            Q = [(k * x, y, z) for x, y, z in P]
            for a, b in ((Q[0], Q[1]), (Q[1], Q[2])): cyl((a[0] + k * .1, a[1] + .12, a[2] + .05), (b[0] + k * .1, b[1] + .12, b[2]), .13, mat("#17181f", .45), v=4); (tube(a, b, c, 9, .018) if c else None)
        a = P[0]; cyl((-abs(a[0]), a[1] + .12, a[2] + .08), (abs(a[0]), a[1] + .12, a[2] + .08), .13, mat("#17181f", .45), v=4)
        if c: tube((-abs(a[0]), a[1], a[2]), (abs(a[0]), a[1], a[2]), c, 9, .018)
    box(0, 2.6, 0, 3.9, .55, .42, mat("#1b2a3b", .7), .05)
    for k in (-1, 1):
        for z in (1.35, 1.95): 
            for r, m, e in ((.24, METAL(), .03), (.2, mat("#131419", .5), .05), (.07, mat("#3a3c44", .25), .08)): cyl((k * 1.2, 2.99, z), (k * 1.2, 2.99 - e, z), r, m, v=48)
        plant(k * 2.75, 1.7, 1.25, seed=8 + k); fixture(k * .55, 2.1, 3.5, (k * .6, 2.9, 1.2), "#ffe2b8", 140, 22); box(k * 1.55, 2.5, .42, .42, .16, .4, mat("#35506b", .8), .06, (math.radians(-15), 0, k * .2))
    armchair(-1.3, 1.1, 36, "#c4512a", 1.18); armchair(1.3, 1.1, -36, "#c4512a", 1.18); table(0, 1.15, .36, .5, "#7a3a26"); plant(0, 1.15, .3, "#8a4a30", "#5f9a5a", 22, 5, .5)
    area(0, 1.2, 3.9, (0, 2.9, 1.4), "#5fbcff", 130, 2.4, .6); area(0, -2.5, 3.4, (0, 1.2, .6), "#ffe4cf", 85, 2.4)
def salon_neon():
    room(wbrick("#5a2c34", "#351a22"), mat("#1c1418", .3, tex="noise", scale=.8, color2="#2a1c20", bump=.1)); rug(0, 1.0, 1.75, .95, "#272c46", "#6b2f35", False); sofa(0, 2.25, 2.3, "#b0402f"); table(0, 1.05, .45, .4, "#16161a"); plant(0, 1.05, .28, "#2a2a30", "#3e7a4a", 18, 2, .4)
    screen(0, 2.94, 1.55, 1.75, .95, "#d99a3a", 1.0, stand=False)
    for k in (-1, 1): box(k * 1.65, 2.95, 1.65, .52, .05, .75, mat("#ffb01f", emit=5)); [tube((k * 1.65 + a, 2.9, 1.62), (k * 1.65 + a, 2.9, 2.43), "#ff3a2a", 12, .014) for a in (-.29, .29)]; speaker(k * 2.35, 2.55, .45, .42, 1.2, k * -10); box(k * 2.2, 2.55, 0, .75, .45, .45, mat("#d8d4cc", .5)); plant(k * 3.2, 1.9, 1.6, seed=12 + k)
    armchair(-2.2, 1.15, 52, "#a33a30", 1.12); armchair(2.2, 1.15, -52, "#1f4a78", 1.12)
    area(0, 2.4, 4.3, (0, 2.95, 2.8), "#2f8dff", 120, 5, .3); area(-3.3, .6, 2.6, (-.5, 2, .5), "#ff4030", 90, 1); area(3.3, .6, 2.6, (.5, 2, .5), "#ff4030", 80, 1); area(0, -2.5, 3, (0, 1.5, .5), "#ff9a7a", 25, 2)
def salon_elegant():
    room(mat("#5a6068", .7, tex="noise", scale=.7, color2="#7b8189", bump=.25), WOOD("#7a5a3e", "#5f432b"), mat("#23262c", .7), "#3a3d44")
    for x in (-1.75, -.58, .58, 1.75): box(x, 2.995, 0, .008, .02, 4.6, mat("#30343a", .8), 0)
    box(0, 2.98, 2.95, 4.3, .06, .02, mat("#ffc27a", emit=14), 0); screen(0, 2.88, 1.2, 1.9, 1.08, "#1c3f7a", .9, stand=False); box(0, 2.68, .42, 4.0, .48, .3, mat("#1a1c21", .3), .01); box(0, 2.72, .39, 3.8, .3, .015, mat("#ffc27a", emit=12), 0)
    for x, h in ((-1.3, .24), (1.35, .2)): cyl((x, 2.6, .72), (x, 2.6, .72 + h), .05, mat("#0f1013", .3))
    box(0, 2.6, .72, .5, .12, .07, mat("#0f1013", .3)); 
    for i in range(3): box(.95, 2.62, .72 + i * .035, .26, .18, .032, mat(["#7d8590", "#c9b79a", "#39414c"][i], .6), .003)
    for k in (-1, 1): plant(k * 2.4, 2.4, 1.75, "#8f949b" if k > 0 else "#2a2d33", "#3f8a45", 24, 20 + k); [box(k * (3.15 + i * .17), 2.92, 0, .09, .1, 4.6, mat("#4a3020", .5), .005) for i in range(8)]
    box(0, .75, 0, 1.5, .8, .32, mat("#20232a", .3), .012); box(0, .75, .32, .4, .28, .03, mat("#c9ccd1", .4), .003); box(0, 1.0, 0, 3.4, 1.9, .015, mat("#56647c", .95, tex="noise", scale=8, color2="#3f4c63"), .004)
    for k in (-1, 1): box(k * 2.55, .7, .1, .9, 1.8, .32, mat("#4b5668", .8), .07); box(k * 2.95, .7, .1, .22, 1.8, .7, mat("#4b5668", .8), .08)
    area(0, 2.4, 3.6, (0, 3, 1.8), "#ffc48a", 50, 4, .15); area(-3.8, .5, 2.6, (0, 1.8, .7), "#6fa2ff", 150, 2.2); area(0, -2.5, 3.6, (0, 1.6, .6), "#c5d6ff", 70, 3)
def bureau_colore():
    room(wbrick("#8a4550", "#5a2c3c"), WOOD("#7a4524", "#532c15"), mat("#7a2f35", .8)); desk(2.4, 2.9, .75, .78, "#7a4a28"); screen(0, 2.5, 1.03, .95, .55, "#2b9be0", 1.4, "#c9ccd1"); box(0, 2.2, .78, .45, .14, .015, mat("#d5d7db", .4), .004)
    for k in (-1, 1): tube((k * .75, 2.93, 1.2), (k * 2.0, 2.93, 1.2), "#ffb01f", 16); plant(k * 2.55, 2.2, 2.0, "#7c8fa8" if k > 0 else "#7a4a3a", "#3c8a4a", 26, 30 + k); plant(k * 3.3, 1.5, 1.7, seed=33 + k)
    cyl((-1.2, 2.45, .78), (-1.2, 2.45, .81), .09, BLACK()); cyl((-1.2, 2.45, .8), (-1.05, 2.45, 1.25), .012, BLACK()); cyl((-1.05, 2.45, 1.25), (-.85, 2.38, 1.42), .012, BLACK()); cyl((-.86, 2.38, 1.45), (-.76, 2.3, 1.3), .04, mat("#c0503a", .4), .1)
    for i, c in enumerate(("#d9493c", "#e8a13a", "#2f6fb0", "#e9e4d8")): box(.92 + i * .055, 2.45, .78, .045, .17, .22 - .02 * (i % 2), mat(c, .6), .003)
    cyl((.66, 2.42, .78), (.66, 2.42, .9), .04, mat("#d8dade", .4))
    area(0, 2.3, 1.6, (0, 3, 2.2), "#b84dff", 60, 1.6, .3); area(-2.6, 1.9, 2.9, (-1.2, 3, 1.6), "#ff5a3c", 80, 1); area(2.6, 1.9, 2.9, (1.2, 3, 1.6), "#ff5a3c", 80, 1); area(-3.6, -.5, 2.8, (0, 1.4, 0), "#6fa8ff", 60, 1.6); area(0, -2.5, 3.4, (0, 1.6, .5), "#ffb59a", 55, 2.4)
def podium_noir():
    room(mat("#1b1c1f", .75, tex="noise", scale=3, color2="#26272b", bump=.5), mat("#d9d8d5", .4, tex="noise", scale=.8, color2="#c9c8c4", bump=.08), None, "#141416")
    for k in (-1, 1): [box(k * (2.25 + i * .28), 2.9, 0, .14, .2, 4.6, mat("#17181b", .6), .01) for i in range(9)]
    for w, dy, c in ((1.72, .02, "#232428"), (1.52, -.05, "#1a1b1e"), (1.3, -.12, "#101114")):
        r = w; vs = [(-r, 0), (r, 0)] + [(r * math.cos(a * math.pi / 48), 2.05 + r * math.sin(a * math.pi / 48)) for a in range(49)]
        n = len(vs); V = [(x, 2.9 + dy, z) for x, z in vs] + [(x, 3.0, z) for x, z in vs]; F = [tuple(range(n))[::-1]] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        me = bpy.data.meshes.new("a"); me.from_pydata(V, [], F); o = bpy.data.objects.new("a", me); bpy.context.collection.objects.link(o); add(o, mat(c, .45)); o.modifiers.new("b", "BEVEL").width = .015
    cyl((0, 1.5, 0), (0, 1.5, .16), 1.55, mat("#131417", .35), v=128); cyl((0, 1.5, .16), (0, 1.5, .175), 1.5, mat("#1b1c20", .5), v=128)
    plant(-1.95, 2.2, 1.55, "#26272b", "#6fae35", 30, 41); plant(1.95, 2.2, 1.0, "#26272b", "#3f8a3a", 34, 42); random.seed(9)
    for i in range(26): a = random.random() * 6.28; r = random.random() * .38; ball(1.95 + r * math.cos(a), 2.2 + r * math.sin(a) - .05, 1.0 + random.random() * .42, .038 + random.random() * .018, mat("#d8342a", .5), (1, 1, .8))
    area(-2.6, -1, 4.2, (0, 2.2, 1), "#ffffff", 260, 1.6); area(2.8, -.5, 3.6, (0, 2.4, 1.2), "#dfe8ff", 120, 1.6); spot(0, .8, 4.4, (0, 2.9, 1.6), "#ffffff", 170, 60)
def rideaux_blancs():
    room(mat("#d3d5d8", .8), mat("#e4e4e2", .18, tex="noise", scale=.6, color2="#dadad8", bump=.04), None, "#c6c8cb"); curtain(-2.2, 2.2, 2.75, 3.5, "#eeeeec", 4.2); curtain(-2.5, -1.2, 2.35, 3.5, "#f6f6f4", 5, .1, flare=.9); curtain(1.2, 2.5, 2.35, 3.5, "#f6f6f4", 5, .1, flare=.9)
    box(0, 2.45, 3.52, 5.3, .5, .1, mat("#f0f0ee", .6))
    for k in (-1, 1):
        o = curtain(-2.8, 2.6, 0, 4.0, "#ececea", 3.6, .1); o.rotation_euler = (0, 0, math.radians(90)); o.location = (k * 4.1, -.2, 0); fixture(k * 2.75, 1.6, 1.95, (0, 2.6, 1.6), "#fff6e6", 60, 12); tripod(k * 2.75, 1.6, 1.8)
        cyl((k * 1.2, 2.9, 4.3), (k * 1.7, -2, 4.3), .025, BLACK())
    area(0, 1.0, 4.3, (0, 2.6, 1.3), "#ffffff", 150, 3, 1); area(0, -2.8, 3.8, (0, 2, 1), "#ffffff", 130, 3); spot(0, 1.4, 4.3, (0, 2.7, 1.6), "#ffffff", 120, 55)
def studio_photo():
    room(mat("#6a2a26", .85, tex="noise", scale=.6, color2="#7c342e"), WOOD("#7a5a3c", "#4d3622"), mat("#3a2a22", .85)); box(0, 2.85, .35, 3.9, .03, 3.2, mat("#22272e", .8, tex="noise", scale=.5, color2="#2d333b", bump=.1), 0); cyl((-2.2, 2.8, 3.6), (2.2, 2.8, 3.6), .05, METAL())
    desk(2.35, 1.75, .6, .78, "#6a3f22", "#4a2a16"); box(.6, 2.4, .78, .26, .2, .26, mat("#3a2417", .5)); box(.9, 2.42, .78, .2, .18, .3, mat("#7a5a3a", .5))
    for x, h in ((-.62, .22), (-.5, .28), (-.38, .18)): cyl((x, 2.4, .78), (x, 2.4, .78 + h), .035, mat("#1b1d20", .3))
    w = mat("#a05a28", .4); box(-.15, 1.75, .44, .42, .42, .035, w, .012)
    for a in (-.17, .17):
        for b in (-.17, .17): cyl((-.15 + a * 1.15, 1.75 + b * 1.15, 0), (-.15 + a, 1.75 + b, .45), .017, w)
    for i in range(6): cyl((-.32 + i * .068, 1.95, .47), (-.33 + i * .072, 2.0, .9), .009, w)
    box(-.15, 2.0, .88, .46, .03, .08, w, .012)
    softbox(-2.25, 1.55, 2.25, (0, 1.6, .8), .95, 1.1, 7, 190); softbox(2.2, 1.7, 2.45, (0, 1.7, .7), .55, 1.0, 7, 150); tripod(-1.55, 2.1, 1.95); box(-1.55, 2.1, 1.9, .16, .3, .16, BLACK()); tripod(1.75, 2.35, 1.8); box(2.65, 1.2, 0, .55, .4, .38, BLACK())
    spot(0, .8, 4.3, (0, 2.8, 1.6), "#dfe9ff", 90, 60)
def atelier_lumineux():
    room(mat("#e9dcc3", .8), WOOD("#b57a42", "#9a6332"), mat("#efe4d0", .8), "#f2ece0"); box(0, 2.88, .3, 2.7, .02, 3.1, mat("#d9a24e", .85), 0); cyl((-1.5, 2.85, 3.42), (1.5, 2.85, 3.42), .07, mat("#2a2522", .5)); cyl((-1.4, 2.8, .3), (1.4, 2.8, .3), .05, mat("#d9a24e", .8))
    box(2.85, 2.4, 0, 1.25, .5, .85, mat("#6a2622", .45), .02); [cyl((2.85 + x, 2.14, .45), (2.85 + x, 2.11, .45), .02, mat("#c9a45a", .3, 1)) for x in (-.32, .32)]; plant(2.6, 2.4, .5, "#b8623a", "#4f9a4a", 24, 51, .85); plant(1.8, 2.45, 1.7, "#6b5138", "#4a8f45", 26, 52)
    for k in (-1, 1): cyl((-2.35 + k * .22, 2.45 + .1 * k, 0), (-2.35 + k * .15, 2.75, 2.3), .025, mat("#a8713c", .6))
    for i in range(6): cyl((-2.54, 2.42 + .055 * i, .35 + i * .33), (-2.16, 2.52 + .035 * i, .35 + i * .33), .017, mat("#a8713c", .6))
    armchair(-1.75, 1.75, 35, "#c8b592", 1.05); table(-.95, 1.5, .25, .5, "#a8713c"); cyl((-.95, 1.5, .5), (-.95, 1.5, .72), .05, mat("#e6ddd0", .4), .035)
    d = bpy.data.lights.new("sun", "SUN"); d.energy = 5; d.color = (1, .82, .58); d.angle = .012; o = bpy.data.objects.new("sun", d); o.rotation_euler = (Vector((-.75, .55, -.62))).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(o)
    area(0, -2.8, 3.4, (0, 2, 1), "#fff3e0", 170, 3); area(-3.8, 0, 2.6, (0, 2.6, 1.2), "#ffe9c9", 90, 2); area(0, 1, 4.4, (0, 2, 0), "#fff6ea", 90, 3)

def planks(vertical, a, b, y=3, W=9, H=4.6, w=.34):
    """Mur de planches : une teinte et un relief légèrement différents par planche."""
    random.seed(7); n = int((W if vertical else H) / w) + 1
    for i in range(n):
        m = mat(a if random.random() < .5 else b, .6, tex="wood", scale=.9 + .02 * (i % 5), color2=b); d = random.random() * .012
        if vertical: o = box(-W / 2 + i * w, y - d, 0, H, .03, w - .012, m, .004); o.rotation_euler = (0, math.radians(90), 0); o.location.z = H / 2
        else: box(0, y - d, i * w, W, .03, w - .012, m, .004)
def lamp(x, y, z, face, s=1):
    m = mat("#111113", .4); cyl((x, y, z), (x, y, z + .03), .11 * s, m, v=48); cyl((x, y, z), (x - .02 * s, y, z + .5 * s), .011, m); k = face; cyl((x - .02 * s, y, z + .5 * s), (x + k * .1 * s, y - .03, z + .62 * s), .011, m)
    a = Vector((x + k * .1 * s, y - .03, z + .64 * s)); d = Vector((k * .35, -.1, -1)).normalized(); cyl(a, a + d * .17 * s, .04 * s, m, .11 * s, 48); ball(*(a + d * .15 * s), .05 * s, mat("#ffd9a0", emit=12)); spot(*(a + d * .2 * s), a + d * 2, "#ffb870", 26 * s, 120, .6)
def bois_lampes():
    room(mat("#101012", .9), WOOD("#3a2618", "#24170e")); planks(False, "#3b3230", "#2a2422"); box(0, 2.45, .72, 6.4, 1.0, .07, mat("#7a4e2c", .4, tex="wood", scale=.8, color2="#5a3820"), .008); box(0, 2.75, 0, 6.2, .1, .72, mat("#0f0e0e", .7))
    screen(0, 2.55, 1.0, 2.0, 1.14, "#1a222c", .35); lamp(-1.75, 2.4, .79, 1, 1.35); lamp(1.75, 2.4, .79, -1, 1.35)
    area(0, 1.6, 4.4, (0, 3, 2.6), "#cfdcff", 60, 3, .5); area(0, -2.5, 3, (0, 2, .8), "#ffd9b5", 28, 2.5)
def salon_sombre():
    room(mat("#2b2d31", .8, tex="noise", scale=.6, color2="#383b40", bump=.15), WOOD("#6b4226", "#472a17")); [box(-3.0, 2.98, i * .26, 3.0, .03, .245, mat("#7a7f86" if i % 3 else "#6b7078", .7, tex="noise", scale=2, color2="#8a8f96"), .004) for i in range(18)]
    screen(0, 2.9, 1.25, 2.1, 1.18, "#12161c", .3, stand=False); box(0, 2.68, .42, 2.9, .48, .07, WOOD("#6a4024", "#4a2b17"), .008); box(0, 2.68, .74, 2.9, .48, .05, WOOD("#6a4024", "#4a2b17"), .008); [box(x, 2.68, .49, .05, .46, .25, WOOD("#6a4024", "#4a2b17"), .004) for x in (-1.42, -.5, .5, 1.42)]
    plant(-1.15, 2.62, .42, "#3a3d42", "#4a8a4a", 22, 61, .79); [cyl((x, 2.6, .79), (x, 2.6, .79 + h), .035, mat("#c7cad0", .3)) for x, h in ((1.0, .2), (1.12, .13))]
    for a in range(3): t = math.radians(90 + a * 120); cyl((2.15, 2.3, 1.25), (2.15 + .36 * math.cos(t), 2.3 + .36 * math.sin(t), 0), .018, mat("#8a5a34", .4))
    cyl((2.15, 2.3, 1.25), (2.15, 2.3, 1.68), .3, mat("#e8b87a", .8, emit=1.1), .24, 64); spot(2.15, 2.3, 1.2, (2.15, 2.3, 0), "#ffc07a", 35, 110); area(2.15, 2.1, 1.8, (2.3, 3, 2.6), "#ffb870", 18, .3)
    area(-3.4, 1.4, 3.6, (-2.2, 3, 1.6), "#f3f6ff", 110, .8); area(0, -2.5, 3.6, (0, 2, .8), "#dfe6f2", 75, 3)
def bureau_nuit():
    room(mat("#101626", .9), WOOD("#2c3340", "#1c222c")); planks(True, "#33486a", "#26385a", w=.42); box(0, 2.35, .74, 7, 1.1, .07, mat("#3a4048", .45, tex="wood", scale=.8, color2="#2b3038"), .008); box(0, 2.8, 0, 7, .1, .74, mat("#0c1018", .7))
    lamp(-1.35, 2.35, .81, 1, 1.75); screen(1.25, 2.45, 1.03, 1.15, .68, "#0f141c", .3); keyboard(-.15, 2.05, .81, .62); ball(.42, 2.02, .82, .055, mat("#e8e6e0", .3), (.75, 1.15, .5))
    box(-.72, 2.3, .81, .3, .16, .2, BLACK(), .02); cyl((-.72, 2.22, .91), (-.72, 2.12, .91), .075, METAL(), .07, 48); cyl((-.72, 2.125, .91), (-.72, 2.115, .91), .055, mat("#1c2740", .08), v=48); box(-2.2, 2.4, .81, .5, .4, .3, BLACK(), .02); box(2.45, 2.75, 2.1, 1.2, .4, .05, mat("#22304a", .5), .006)
    for i, c in enumerate(("#8a2f2a", "#c9a25a", "#3a5a8a", "#d7d3c8", "#4a6a4a")): box(2.1 + i * .075, 2.72, 2.15, .06, .24, .32 - .03 * (i % 3), mat(c, .6), .003)
    area(2.8, .4, 3.8, (.4, 3, 1.8), "#6f9cff", 150, 1.6); area(0, -2.5, 3.2, (0, 2, .8), "#9ab8ff", 50, 2.5)
def salon_clair():
    room(mat("#cfc6bb", .85, tex="noise", scale=.8, color2="#c2b8ac", bump=.12), WOOD("#c99a62", "#b07f49"), mat("#ece8e2", .8), "#f3f1ed"); box(0, 2.98, 4.52, 6.4, .06, .03, mat("#ffd9a6", emit=6), 0); screen(0, 2.9, 1.2, 1.9, 1.08, "#15181d", .25, stand=False)
    box(0, 2.66, .28, 3.1, .5, .52, mat("#33343a", .5), .01); [box(-1.5 + i * .055, 2.4, .3, .03, .03, .48, mat("#3d3e45", .5), .004) for i in range(55) if abs(i - 27) > 10]; box(0, 2.4, .53, 1.1, .012, .015, mat("#c99a4a", .3, 1), 0)
    plant(-2.05, 2.5, 2.1, "#3a3b40", "#4a9048", 22, 71); [cyl((x, 2.6, .8), (x, 2.6, .8 + h), .012, mat("#b8893f", .3, 1)) for x, h in ((1.1, .28), (1.25, .2))]
    box(-3.35, 2.8, 0, 1.3, .4, 3.7, mat("#54565c", .6), .01)
    for i in range(5):
        z = .35 + i * .66; box(-3.35, 2.62, z, 1.14, .12, .56, mat("#e9c391", .7, emit=.35), .003); box(-3.35, 2.52, z - .04, 1.2, .3, .03, mat("#46484d", .5), .003); random.seed(80 + i)
        for j in range(4): h = .12 + random.random() * .2; c = random.choice(["#e9e4da", "#b8623a", "#7a8a6a", "#3b3d42", "#d8a84a"]); cyl((-3.75 + j * .26, 2.44, z - .01), (-3.75 + j * .26, 2.44, z - .01 + h), .055, mat(c, .5), .035 + random.random() * .03, 32)
    armchair(2.15, 2.15, -30, "#ddd6ca", 1.05); cyl((2.85, 2.5, 0), (2.85, 2.5, .03), .16, BLACK(), v=48); cyl((2.85, 2.5, 0), (2.85, 2.5, 1.75), .015, BLACK()); cyl((2.85, 2.5, 1.75), (2.6, 2.4, 1.6), .06, BLACK(), .13, 48); spot(2.58, 2.4, 1.55, (2.2, 2.1, 0), "#ffd9a6", 40, 100)
    area(-3.6, -.5, 3.4, (0, 2.4, .6), "#fff2dd", 190, 2); area(0, -2.8, 3.6, (0, 2, 1), "#ffffff", 150, 3); area(0, 1, 4.4, (0, 2, 0), "#fff8ee", 70, 3); area(0, 2.6, 4.4, (0, 3, 2.6), "#ffd9a6", 40, 5, .15)

EXPOSURE = {"studio-orange": 1.5, "studio-rouge-bleu": 1.5, "briques-neon": 1.3, "plateau-interview": .9, "plateau-bleu": .3, "salon-neon": 1.0, "salon-elegant": .6, "bureau-colore": .5, "bois-lampes": .8, "salon-sombre": .5, "bureau-nuit": .8}
SCENES = {"studio-orange": studio_orange, "studio-rouge-bleu": studio_rouge_bleu, "briques-neon": briques_neon, "plateau-interview": plateau_interview, "plateau-bleu": plateau_bleu, "salon-neon": salon_neon, "salon-elegant": salon_elegant,
          "bureau-colore": bureau_colore, "podium-noir": podium_noir, "rideaux-blancs": rideaux_blancs, "studio-photo": studio_photo, "atelier-lumineux": atelier_lumineux,
          "bois-lampes": bois_lampes, "salon-sombre": salon_sombre, "bureau-nuit": bureau_nuit, "salon-clair": salon_clair}
for name, build in SCENES.items():
    if ONLY and name not in ONLY: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); M.clear(); s = bpy.context.scene; s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True; s.world.node_tree.nodes["Background"].inputs[1].default_value = .02
    build(); c = bpy.data.cameras.new("c"); o = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(o); s.camera = o
    o.location = (0, -4.1, 1.45); o.rotation_euler = (math.radians(89.2), 0, 0); c.lens = 36; c.sensor_width = 36; c.shift_y = .03
    s.render.engine = "CYCLES"; s.cycles.samples = SPP; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .03; s.cycles.use_denoising = True; s.cycles.max_bounces = 6; s.cycles.sample_clamp_indirect = 6
    s.render.resolution_x = s.render.resolution_y = SIZE; s.render.image_settings.file_format = "PNG"; s.render.filepath = os.path.join(OUT, name + ".png")
    for t in ("AgX", "Filmic", "Standard"):
        try: s.view_settings.view_transform = t; break
        except TypeError: pass
    try: s.view_settings.look = "AgX - Medium High Contrast"
    except TypeError: pass
    s.view_settings.exposure = EXPOSURE.get(name, 0)
    bpy.ops.render.render(write_still=True); print("DECOR", name, s.view_settings.view_transform, flush=True)
