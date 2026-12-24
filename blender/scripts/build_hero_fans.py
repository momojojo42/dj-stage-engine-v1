"""
RANDOM.JO — Blender 5.3 Stylized Festival Hero Fans Sculpting & glTF Export Pipeline
Script: build_hero_fans.py

Builds 4 joyful, expressive high-fashion Seoul/Tokyo/Coachella festival front-row fans
exported as named root empties inside ONE .glb (`hero_fans_kit.glb`):
  1. HeroFan_HappyGirl     (H ~1.71m): Fair ivory skin, happy ^_^ laughing eye arcs, peach blush,
                                       open cheering smile + teeth, glossy twin space-buns & bangs,
                                       cropped coral/sage puffer-vest over off-white rib tee,
                                       glowing Xyloband, wide cargos & sneakers, both arms cheering!
  2. HeroFan_HypeGuy       (H ~1.78m): Warm skin, bright smiling glossy eyes + raised brows + big
                                       singing grin, dark-espresso wolf-cut + tilted-back matte-black
                                       bucket hat (eyes 100% unobstructed), cobalt/cream varsity jacket,
                                       crossbody sling bag, Xyloband, baggy cargos, left fist-pump!
  3. HeroFan_CoolViber     (H ~1.72m): Fair skin, bright glossy eyes + sweet curved smile + blush
                                       + silver hoop earrings, ash-lilac bob + teal cat-ear beanie
                                       (mini cyber visor centered on brim), cropped black & cyber-lime
                                       techwear hoodie + silver chain, Xylobands, wide pants & boots!
  4. HeroFan_PhoneRecorder (H ~1.77m): Warm golden-tan skin, wide sparkling excited eyes + huge
                                       beaming grin, curly fade/undercut, terracotta & charcoal
                                       bomber over cream tee, Xyloband on left wrist, raised right
                                       hand holding glowing smartphone (emissive screen + rear cams)!

All 4 characters:
  - Root empties at (0, 0, 0), facing Blender -Y (glTF +Z), grounded strictly at Z = 0.0000
  - Exact animation pivots: UpperBodyPivot, HeadPivot, ArmLPivot, ArmRPivot
  - ~6k-10k smooth-beveled tris each, semantic material names matching `src/entities/HeroFans.ts`
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(SCRIPT_DIR)
PROJECT_ROOT = os.path.dirname(BLENDER_DIR)
BLEND_OUT = os.path.join(BLENDER_DIR, "scenes", "hero_fans_kit.blend")
GLB_OUT = os.path.join(PROJECT_ROOT, "public", "assets", "models", "hero_fans_kit.glb")
PREVIEW_OUT = os.path.join(BLENDER_DIR, "previews", "preview_hero_fans.png")

for _p in (BLEND_OUT, GLB_OUT, PREVIEW_OUT):
    os.makedirs(os.path.dirname(_p), exist_ok=True)


# ---------------------------------------------------------------------------
# Scene & Material Helpers
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(hex_rgb: int):
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0

    def c(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    return (c(r), c(g), c(b), 1.0)


def make_material(
    name: str,
    hex_color: int,
    roughness: float = 0.55,
    metallic: float = 0.0,
    emission_hex: int = None,
    emission_strength: float = 0.0,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.12,
    alpha: float = 1.0,
):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission_hex is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = srgb_to_linear(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_empty(name: str, location=(0.0, 0.0, 0.0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.08
    obj.location = Vector(location)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def finalize_mesh(name, bm, materials, parent=None, location=(0.0, 0.0, 0.0), smooth=True, clamp_min_z=None):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if clamp_min_z is not None:
        z_off = location[2]
        p = parent
        while p is not None:
            z_off += p.location.z
            p = p.parent
        min_v = min(v.co.z + z_off for v in bm.verts)
        if min_v < clamp_min_z:
            for v in bm.verts:
                if v.co.z + z_off < clamp_min_z:
                    v.co.z = clamp_min_z - z_off
        elif 0.0 < (min_v - clamp_min_z) < 0.02:
            shift = min_v - clamp_min_z
            for v in bm.verts:
                v.co.z -= shift

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    for m in materials:
        obj.data.materials.append(m)
    obj.data.polygons.foreach_set("use_smooth", [smooth] * len(obj.data.polygons))
    obj.data.update()
    return obj


# ---------------------------------------------------------------------------
# Compact BMesh Primitives
# ---------------------------------------------------------------------------
def sample_bezier(ctrl_pts, samples=6):
    cps = [Vector(p) for p in ctrl_pts]
    out = []
    for k in range(samples + 1):
        t = k / samples
        pts = list(cps)
        while len(pts) > 1:
            pts = [pts[i].lerp(pts[i + 1], t) for i in range(len(pts) - 1)]
        out.append(pts[0])
    return out


def add_lofted_tube(bm, rings, segs=12, cap_start=True, cap_end=True, mat_idx=0, squircle=1.0):
    created = []
    for item in rings:
        center = Vector(item[0])
        rx, ry = item[1], item[2]
        rot = item[3] if len(item) > 3 and item[3] is not None else Matrix.Identity(3)
        if isinstance(rot, Euler):
            rot = rot.to_matrix()
        ring = []
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            ca, sa = math.cos(a), math.sin(a)
            if squircle != 1.0:
                ca = math.copysign(abs(ca) ** squircle, ca)
                sa = math.copysign(abs(sa) ** squircle, sa)
            ring.append(bm.verts.new(center + (rot @ Vector((ca * rx, sa * ry, 0.0)))))
        created.append(ring)
    for r_i in range(len(created) - 1):
        r0, r1 = created[r_i], created[r_i + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i])).material_index = mat_idx
    if cap_start and created:
        bm.faces.new(list(reversed(created[0]))).material_index = mat_idx
    if cap_end and created:
        bm.faces.new(created[-1]).material_index = mat_idx
    return created


def add_tube_along_path(bm, pts, radii, segs=10, cap_start=True, cap_end=True, mat_idx=0):
    rings = []
    prev_t = prev_u = None
    for i, p in enumerate(pts):
        p = Vector(p)
        if i == 0:
            t = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1:
            t = (p - Vector(pts[-2])).normalized()
        else:
            t = ((Vector(pts[i + 1]) - p).normalized() + (p - Vector(pts[i - 1])).normalized()).normalized()
            if t.length < 1e-6:
                t = (Vector(pts[i + 1]) - p).normalized()
        if prev_u is None:
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
            u = ref.cross(t).normalized()
        else:
            u = prev_t.rotation_difference(t) @ prev_u
            u = (u - t * u.dot(t)).normalized()
        v = t.cross(u).normalized()
        rot = Matrix((u, v, t)).transposed()
        prev_t, prev_u = t, u
        if isinstance(radii, list) and len(radii) == len(pts):
            r = radii[i]
        elif isinstance(radii, list) and len(radii) == 2:
            f = i / max(1, len(pts) - 1)
            r = radii[0] * (1.0 - f) + radii[1] * f
        else:
            r = radii
        rx, ry = (r[0], r[1]) if isinstance(r, (list, tuple)) else (r, r)
        rings.append((p, rx, ry, rot))
    return add_lofted_tube(bm, rings, segs=segs, cap_start=cap_start, cap_end=cap_end, mat_idx=mat_idx)


def add_rounded_box(bm, size, center=(0, 0, 0), rot_euler=(0, 0, 0), bevel=0.006, bevel_segs=2, mat_idx=0):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)), verts=verts)
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bev = bmesh.ops.bevel(
            bm, geom=edges, offset=bevel, offset_type="OFFSET",
            segments=bevel_segs, profile=0.5, affect="EDGES", clamp_overlap=True,
        )
        verts = [v for v in (set(verts) | set(bev["verts"])) if v.is_valid]
    xform = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=xform, verts=verts)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx


def add_torus(bm, major_r, minor_r, major_segs=18, minor_segs=8, center=(0, 0, 0), rot_mat=None, scale=(1, 1, 1), arc=2.0 * math.pi, start_ang=0.0, cap_ends=False, mat_idx=0):
    if rot_mat is None:
        rot_mat = Matrix.Identity(3)
    elif isinstance(rot_mat, Euler):
        rot_mat = rot_mat.to_matrix()
    c = Vector(center)
    closed = abs(arc - 2.0 * math.pi) < 1e-4
    rings = []
    for i in range(major_segs if closed else major_segs + 1):
        t = start_ang + (i / major_segs) * arc
        ct, st = math.cos(t), math.sin(t)
        ring = []
        for j in range(minor_segs):
            p = (2.0 * math.pi * j) / minor_segs
            r = major_r + minor_r * math.cos(p)
            pt = Vector((r * ct * scale[0], r * st * scale[1], minor_r * math.sin(p) * scale[2]))
            ring.append(bm.verts.new(c + (rot_mat @ pt)))
        rings.append(ring)
    for i in range(major_segs):
        r0, r1 = rings[i], rings[(i + 1) % len(rings)]
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            bm.faces.new((r0[j], r1[j], r1[nj], r0[nj])).material_index = mat_idx
    if not closed and cap_ends:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
        bm.faces.new(rings[-1]).material_index = mat_idx


def add_uv_sphere(bm, radius, u_segs=12, v_segs=9, center=(0, 0, 0), scale=(1, 1, 1), rot_euler=(0, 0, 0), mat_idx=0):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius)
    m = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=ret["verts"])
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx


def add_hair_lock(bm, ctrl_pts, widths, depths, samples=5, mat_idx=0):
    path = sample_bezier(ctrl_pts, samples=samples)

    def ilist(vals, t):
        pos = t * (len(vals) - 1)
        i0 = min(len(vals) - 2, int(pos))
        f = pos - i0
        return vals[i0] * (1.0 - f) + vals[i0 + 1] * f

    prof = [(1.0, 0.0), (0.55, 0.72), (0.0, 1.0), (-0.55, 0.72), (-1.0, 0.0), (-0.55, -0.68), (0.0, -0.92), (0.55, -0.68)]
    rings = []
    prev_t = prev_u = None
    for k, p in enumerate(path):
        tang = (path[1] - p).normalized() if k == 0 else ((p - path[-2]).normalized() if k == samples else ((path[k + 1] - p).normalized() + (p - path[k - 1]).normalized()).normalized())
        if prev_u is None:
            ref = Vector((0, -1, 0)) if abs(tang.y) < 0.90 else Vector((1, 0, 0))
            u = ref.cross(tang).normalized()
        else:
            u = prev_t.rotation_difference(tang) @ prev_u
            u = (u - tang * u.dot(tang)).normalized()
        v = tang.cross(u).normalized()
        prev_t, prev_u = tang, u
        w, d = ilist(widths, k / samples) * 0.5, ilist(depths, k / samples) * 0.5
        rings.append([bm.verts.new(p + u * (px * w) + v * (py * d)) for px, py in prof])
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(8):
            ni = (i + 1) % 8
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i])).material_index = mat_idx
    bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
    tip = bm.verts.new(path[-1] + (path[-1] - path[-2]).normalized() * (widths[-1] * 0.38 + 0.005))
    for i in range(8):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % 8], tip)).material_index = mat_idx


# ---------------------------------------------------------------------------
# Shared Expressive Pop-Mart × Arcane Stylized Parts
# ---------------------------------------------------------------------------
def add_sneaker(bm, fx, fy, yaw, main_mat, sole_mat, accent_mat, boot_h=0.0):
    rot = Euler((0, 0, yaw), "XYZ").to_matrix()

    def fp(lx, ly, lz):
        return Vector((fx, fy, 0.0)) + (rot @ Vector((lx, ly, lz)))

    add_lofted_tube(bm, [(fp(0, -0.02, 0.000), 0.060, 0.128, rot), (fp(0, -0.02, 0.026 + boot_h * 0.18), 0.064, 0.134, rot)], segs=12, mat_idx=sole_mat, squircle=0.88)
    mid_top = 0.068 + boot_h * 0.25
    add_lofted_tube(bm, [(fp(0, -0.02, 0.024 + boot_h * 0.18), 0.065, 0.134, rot), (fp(0, -0.02, mid_top), 0.061, 0.126, rot)], segs=12, mat_idx=main_mat, squircle=0.88)
    add_uv_sphere(bm, 0.058, 10, 8, center=fp(0, -0.062, mid_top + 0.015), scale=(1.0, 1.35, 0.72), rot_euler=(0, 0, yaw), mat_idx=main_mat)
    for s in (-1.0, 1.0):
        add_rounded_box(bm, (0.012, 0.052, 0.018), fp(s * 0.061, 0.014, 0.044), rot_euler=(0, 0, yaw), bevel=0.003, bevel_segs=1, mat_idx=accent_mat)
    shaft_top = 0.145 + boot_h
    add_lofted_tube(bm, [(fp(0, 0.020, mid_top - 0.005), 0.058, 0.062, rot), (fp(0, 0.018, shaft_top), 0.052, 0.056, rot)], segs=10, mat_idx=main_mat)
    add_rounded_box(bm, (0.108, 0.044, 0.020), fp(0, -0.040, mid_top + 0.032), rot_euler=(-0.35, 0, yaw), bevel=0.005, bevel_segs=1, mat_idx=sole_mat)


def add_baggy_lower(bm, pants_mat, pocket_mat, shoe_main, shoe_sole, shoe_accent, hip_w=0.168, leg_w=0.090, boot_h=0.0):
    # Clean pelvis block blending smoothly into baggy trouser legs with ZERO waist Z-fighting
    add_lofted_tube(
        bm,
        [
            ((0, 0, 0.74), hip_w * 0.99, 0.114),
            ((0, 0, 0.85), hip_w, 0.118),
            ((0, 0, 0.95), hip_w * 0.90, 0.106),
        ],
        segs=18, mat_idx=pants_mat, squircle=0.90,
    )
    for side in (-1.0, 1.0):
        lx = side * 0.088
        add_lofted_tube(
            bm,
            [
                ((lx + side * 0.016, 0.0, 0.11 + boot_h * 0.5), 0.062, 0.062),
                ((lx + side * 0.014, -0.006, 0.36), leg_w, leg_w * 0.96),
                ((lx + side * 0.010, -0.008, 0.58), leg_w + 0.004, leg_w),
                ((lx + side * 0.004, -0.003, 0.76), leg_w * 0.98, leg_w * 0.95),
                ((lx - side * 0.012, 0.0, 0.88), leg_w * 0.86, leg_w * 0.86),
            ],
            segs=14, mat_idx=pants_mat,
        )
        if pocket_mat is not None:
            add_rounded_box(bm, (0.036, 0.092, 0.130), (lx + side * (leg_w + 0.002), -0.004, 0.56), bevel=0.007, bevel_segs=1, mat_idx=pocket_mat)
        add_sneaker(bm, lx + side * 0.015, -0.016, -side * 0.11, shoe_main, shoe_sole, shoe_accent, boot_h=boot_h)


def add_hand(bm, wrist_pos, hand_dir, side, skin_idx, fist=False):
    d = Vector(hand_dir).normalized()
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix()
    palm = Vector(wrist_pos) + d * 0.036
    add_uv_sphere(bm, 0.035, 11, 8, center=palm, scale=(0.92, 0.62 if fist else 0.56, 1.06 if fist else 1.12), rot_euler=rot.to_euler("XYZ"), mat_idx=skin_idx)
    if fist:
        add_rounded_box(bm, (0.062, 0.038, 0.042), palm + (rot @ Vector((0, -0.010, 0.028))), rot_euler=rot.to_euler("XYZ"), bevel=0.012, bevel_segs=2, mat_idx=skin_idx)
        add_tube_along_path(bm, [palm + (rot @ Vector((-side * 0.030, -0.010, 0.006))), palm + (rot @ Vector((side * 0.008, -0.030, 0.030)))], [0.0095, 0.0075], segs=7, mat_idx=skin_idx)
    else:
        for fx in (-0.020, -0.007, 0.007, 0.020):
            p0 = palm + (rot @ Vector((fx, 0.0, 0.022)))
            p1 = palm + (rot @ Vector((fx * 1.14, -0.008, 0.058)))
            add_tube_along_path(bm, [p0, p1], [0.0080, 0.0058], segs=7, mat_idx=skin_idx)
        t0 = palm + (rot @ Vector((-side * 0.028, -0.004, 0.004)))
        t1 = palm + (rot @ Vector((-side * 0.044, -0.014, 0.034)))
        add_tube_along_path(bm, [t0, t1], [0.0090, 0.0068], segs=7, mat_idx=skin_idx)


def add_sleeved_arm(bm, ctrl_pts, r_start, r_end, sleeve_mat, cuff_mat, skin_mat, side, fist=False, xylo_mat=None):
    """Smooth continuous bezier sleeved arm with zero elbow seam + cuff/Xyloband + sculpted hand."""
    path = sample_bezier(ctrl_pts, samples=7)
    add_tube_along_path(bm, path, [r_start, r_end], segs=13, mat_idx=sleeve_mat)
    adir = (path[-1] - path[-2]).normalized()
    wrot = Vector((0, 0, 1)).rotation_difference(adir).to_matrix()
    # Small skin wrist peek inside sleeve cuff so hand connects organically
    add_tube_along_path(bm, [path[-1] - adir * 0.022, path[-1] + adir * 0.012], [r_end * 0.72, r_end * 0.68], segs=10, mat_idx=skin_mat)
    add_torus(bm, r_end * 1.04, 0.0095, 16, 7, center=path[-1] - adir * 0.016, rot_mat=wrot, mat_idx=xylo_mat if xylo_mat is not None else cuff_mat)
    add_hand(bm, path[-1] + adir * 0.004, adir, side, skin_mat, fist=fist)
    return path[-1], adir


def add_joyful_head(bm, hcz, skin_idx, brow_idx, idx, feminine=False, eye_style="bright", smile_style="open", blush=True):
    """
    Sculpts an adorable Pop-Mart × Arcane stylized festival head with crisp joyful facial features:
      - eye_style: "happy_arc" (^_^ happy laughing eyes), "bright" (glossy smiling eyes),
                   "wide_sparkle" (wide excited beaming eyes)
      - smile_style: "open" (cheering D-smile + teeth), "grin" (big singing grin + teeth),
                     "sweet" (beaming curved smile + delicate teeth), "huge" (wide ecstatic grin + teeth)
    """
    ret = bmesh.ops.create_uvsphere(bm, u_segments=22, v_segments=15, radius=0.122)
    for v in ret["verts"]:
        x, y, z = v.co.x, v.co.y, v.co.z
        x *= 0.96 if feminine else 1.01
        y *= 0.95
        z *= 1.05
        if z < -0.012:
            t = min(1.0, (-0.012 - z) / 0.118)
            x *= 1.0 - (0.29 if feminine else 0.21) * (t ** 1.55)
            y *= 1.0 - 0.15 * (t ** 1.55)
        # Cute subtle button nose
        if y < -0.06:
            dx = x / 0.014
            dz = (z + 0.015) / 0.015
            r2 = dx * dx + dz * dz
            if r2 < 1.0:
                y -= 0.012 * ((1.0 - r2) ** 2)
        v.co = Vector((x, y, z + hcz))
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = skin_idx

    # Sculpted ears
    for s in (-1.0, 1.0):
        add_uv_sphere(bm, 0.022, 10, 7, center=(s * 0.116, 0.008, hcz - 0.006), scale=(0.62, 0.85, 1.14), mat_idx=skin_idx)

    # Soft peach cheek blush ovals
    if blush:
        for s in (-1.0, 1.0):
            add_uv_sphere(bm, 0.021, 10, 7, center=(s * 0.066, -0.097, hcz - 0.025), scale=(1.18, 0.22, 0.62), rot_euler=(0.0, 0.0, s * 0.44), mat_idx=idx["blush"])

    # Eyes & Eyebrows
    if eye_style == "happy_arc":
        for s in (-1.0, 1.0):
            ex = s * 0.045
            arc_pts = sample_bezier([
                (ex - s * 0.025, -0.110, hcz - 0.005),
                (ex - s * 0.006, -0.117, hcz + 0.019),
                (ex + s * 0.018, -0.110, hcz + 0.010),
                (ex + s * 0.030, -0.100, hcz - 0.002),
            ], samples=6)
            radii = [0.0036, 0.0052, 0.0058, 0.0056, 0.0050, 0.0040, 0.0024]
            add_tube_along_path(bm, arc_pts, radii, segs=8, mat_idx=idx["eye_iris"])
            # Happy raised brows
            brow_pts = sample_bezier([
                (ex - s * 0.020, -0.108, hcz + 0.032),
                (ex, -0.113, hcz + 0.043),
                (ex + s * 0.022, -0.103, hcz + 0.033),
            ], samples=4)
            add_tube_along_path(bm, brow_pts, [0.0028, 0.0038, 0.0040, 0.0035, 0.0024], segs=6, mat_idx=brow_idx)
    else:
        wide = (eye_style == "wide_sparkle")
        ey_z = hcz + 0.002
        for s in (-1.0, 1.0):
            ex = s * 0.043
            rot_y = s * 0.34
            # Glossy white sclera
            sc_h = 0.98 if wide else (0.94 if feminine else 0.84)
            add_uv_sphere(bm, 0.0225, 13, 9, center=(ex, -0.105, ey_z), scale=(1.06, 0.42, sc_h), rot_euler=(0.0, 0.0, rot_y), mat_idx=idx["eye_white"])
            # Big glossy warm dark iris
            ir_r = 0.0168 if wide else (0.0164 if feminine else 0.0150)
            add_uv_sphere(bm, ir_r, 12, 9, center=(ex + s * 0.001, -0.112, ey_z + 0.001), scale=(1.00, 0.36, 1.04), rot_euler=(0.0, 0.0, rot_y), mat_idx=idx["eye_iris"])
            # Crisp double specular catchlights!
            add_uv_sphere(bm, 0.0056 if wide else 0.0050, 8, 6, center=(ex + s * 0.0068, -0.118, ey_z + 0.0068), scale=(1.0, 0.45, 1.0), mat_idx=idx["eye_hi"])
            add_uv_sphere(bm, 0.0030, 7, 5, center=(ex - s * 0.0058, -0.1176, ey_z - 0.0058), scale=(1.0, 0.45, 1.0), mat_idx=idx["eye_hi"])
            # Sleek curved upper lash hugging top rim of eye
            lash_pts = sample_bezier([
                (ex - s * 0.022, -0.109, ey_z + 0.006),
                (ex - s * 0.002, -0.116, ey_z + 0.023),
                (ex + s * 0.020, -0.108, ey_z + 0.016),
                (ex + s * 0.030, -0.099, ey_z + (0.009 if feminine else 0.003)),
            ], samples=5)
            add_tube_along_path(bm, lash_pts, [0.0024, 0.0038, 0.0044, 0.0042, 0.0032, 0.0020], segs=6, mat_idx=idx["eye_iris"])
            # Cheerful upbeat raised eyebrows
            bz = ey_z + (0.038 if wide else 0.035)
            brow_pts = sample_bezier([
                (ex - s * 0.022, -0.107, bz - 0.002),
                (ex, -0.112, bz + 0.010),
                (ex + s * 0.025, -0.100, bz - 0.001),
            ], samples=4)
            bw = 0.0046 if not feminine else 0.0036
            add_tube_along_path(bm, brow_pts, [bw * 0.72, bw, bw * 1.04, bw * 0.90, bw * 0.62], segs=6, mat_idx=brow_idx)

    # Joyful Smiles
    mz = hcz - 0.049
    if smile_style == "sweet":
        m_pts = sample_bezier([(-0.026, -0.101, mz + 0.010), (0.0, -0.112, mz - 0.006), (0.026, -0.101, mz + 0.010)], samples=6)
        add_tube_along_path(bm, m_pts, [0.0024, 0.0040, 0.0048, 0.0052, 0.0048, 0.0040, 0.0024], segs=7, mat_idx=idx["smile"])
        t_pts = sample_bezier([(-0.015, -0.109, mz + 0.005), (0.0, -0.113, mz + 0.000), (0.015, -0.109, mz + 0.005)], samples=4)
        add_tube_along_path(bm, t_pts, [0.0020, 0.0028, 0.0030, 0.0028, 0.0020], segs=6, mat_idx=idx["eye_white"])
    else:
        w = 0.036 if smile_style == "huge" else (0.033 if smile_style == "grin" else 0.030)
        open_h = 0.020 if smile_style in ("open", "huge") else 0.016
        # Clean curved coral-pink open cheering mouth
        add_uv_sphere(bm, w * 0.80, 12, 8, center=(0.0, -0.102, mz - 0.002), scale=(1.10, 0.34, open_h / (w * 0.80)), mat_idx=idx["smile"])
        # Crisp bright smiling upper teeth strip
        teeth_pts = sample_bezier([
            (-w * 0.72, -0.106, mz + open_h * 0.42),
            (0.0, -0.114, mz + open_h * 0.14),
            (w * 0.72, -0.106, mz + open_h * 0.42),
        ], samples=6)
        add_tube_along_path(bm, teeth_pts, [0.0024, 0.0044, 0.0052, 0.0054, 0.0052, 0.0044, 0.0024], segs=7, mat_idx=idx["eye_white"])


# ---------------------------------------------------------------------------
# 1. HeroFan_HappyGirl (H ~1.71m)
# ---------------------------------------------------------------------------
def build_happy_girl(mat_list, idx):
    root = create_empty("HeroFan_HappyGirl", (0.0, 0.0, 0.0))

    bm_lo = bmesh.new()
    add_baggy_lower(bm_lo, idx["pants_sage"], idx["pants_charcoal"], idx["top_offwhite"], idx["pants_charcoal"], idx["top_coral"], hip_w=0.160, leg_w=0.092)
    finalize_mesh("HappyGirl_Lower", bm_lo, mat_list, parent=root, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.93): Off-white rib tee + tailored cropped coral/sage puffer-vest
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.93), parent=root)
    bm_up = bmesh.new()
    # Rib tee draping cleanly outside pants waistband
    add_lofted_tube(bm_up, [((0, 0, -0.04), 0.170, 0.122), ((0, -0.004, 0.18), 0.168, 0.118), ((0, 0, 0.40), 0.150, 0.102), ((0, 0, 0.45), 0.068, 0.060)], segs=18, mat_idx=idx["top_offwhite"], squircle=0.92)
    # Cohesive cropped coral/sage festival puffer-vest (open center front + quilted horizontal ribs!)
    add_lofted_tube(
        bm_up,
        [
            ((0, 0.004, 0.08), 0.188, 0.132),
            ((0, 0.002, 0.15), 0.198, 0.142),
            ((0, 0.004, 0.21), 0.190, 0.134),
            ((0, 0.002, 0.28), 0.198, 0.142),
            ((0, 0.004, 0.34), 0.186, 0.130),
        ],
        segs=20, mat_idx=idx["top_coral"], squircle=0.88,
    )
    # Sage color-block upper yoke & cozy puffer stand collar
    add_lofted_tube(
        bm_up,
        [
            ((0, 0.004, 0.33), 0.188, 0.132),
            ((0, 0.004, 0.39), 0.178, 0.122),
            ((0, 0.004, 0.44), 0.126, 0.094),
        ],
        segs=20, mat_idx=idx["pants_sage"], squircle=0.88,
    )
    # Center front tee peek + metallic zipper trim
    add_rounded_box(bm_up, (0.064, 0.022, 0.34), (0.0, -0.134, 0.25), bevel=0.006, bevel_segs=1, mat_idx=idx["top_offwhite"])
    for s in (-1.0, 1.0):
        add_rounded_box(bm_up, (0.008, 0.012, 0.33), (s * 0.036, -0.142, 0.25), bevel=0.002, bevel_segs=1, mat_idx=idx["metal"])
        add_uv_sphere(bm_up, 0.056, 12, 8, center=(s * 0.176, 0.0, 0.376), mat_idx=idx["top_offwhite"])
    add_torus(bm_up, 0.088, 0.022, 20, 8, center=(0, 0.006, 0.428), scale=(1.08, 0.96, 1.15), mat_idx=idx["pants_sage"])
    add_lofted_tube(bm_up, [((0, 0, 0.39), 0.048, 0.046), ((0, 0, 0.54), 0.042, 0.040)], segs=14, mat_idx=idx["skin_fair"])
    finalize_mesh("HappyGirl_Torso", bm_up, mat_list, parent=upper)

    # HeadPivot (Z = 0.48 local -> 1.41 world; twin space-buns top ~1.71m)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.48), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.118
    add_joyful_head(bm_hd, hcz, idx["skin_fair"], idx["hair_black"], idx, feminine=True, eye_style="happy_arc", smile_style="open", blush=True)
    # Glossy jet-black twin space-buns + clean crown cap & airy bangs ABOVE her ^_^ eyes!
    add_uv_sphere(bm_hd, 0.126, 18, 14, center=(0, 0.020, hcz + 0.032), scale=(1.03, 1.02, 0.92), mat_idx=idx["hair_black"])
    for s in (-1.0, 1.0):
        add_uv_sphere(bm_hd, 0.066, 15, 11, center=(s * 0.118, 0.016, hcz + 0.118), scale=(1.02, 0.96, 1.04), mat_idx=idx["hair_black"])
        brot = Vector((0, 0, 1)).rotation_difference(Vector((s * 0.65, 0.12, 0.75)).normalized()).to_matrix()
        add_torus(bm_hd, 0.046, 0.0085, 14, 6, center=(s * 0.092, 0.012, hcz + 0.090), rot_mat=brot, mat_idx=idx["top_coral"])
        add_hair_lock(bm_hd, [(s * 0.07, -0.01, hcz + 0.11), (s * 0.125, -0.055, hcz + 0.02), (s * 0.11, -0.07, hcz - 0.10)], [0.056, 0.044, 0.016], [0.034, 0.026, 0.010], samples=5, mat_idx=idx["hair_black"])
    # Cute layered bangs ending cleanly above her eyebrows (z = hcz + 0.066) so ^_^ eyes shine 100% clearly!
    for bx, bw in ((-0.052, 0.054), (-0.017, 0.050), (0.017, 0.050), (0.052, 0.054)):
        add_hair_lock(bm_hd, [(bx * 0.45, 0.00, hcz + 0.134), (bx, -0.100, hcz + 0.112), (bx * 1.08, -0.112, hcz + 0.068)], [bw, bw * 0.85, 0.016], [0.032, 0.024, 0.010], samples=5, mat_idx=idx["hair_black"])
    finalize_mesh("HappyGirl_Head", bm_hd, mat_list, parent=head)

    # Both arms raised happily cheering! Glowing cyan Xyloband on right wrist
    for side, name, xylo in ((-1.0, "ArmL", False), (1.0, "ArmR", True)):
        piv = create_empty(f"{name}Pivot", (side * 0.176, 0.0, 0.376), parent=upper)
        bm_a = bmesh.new()
        ctrl = [(0, 0, 0), (side * 0.12, -0.04, 0.02), (side * 0.19, -0.09, 0.16), (side * 0.16, -0.11, 0.31)]
        path = sample_bezier(ctrl, samples=7)
        add_tube_along_path(bm_a, path[:3], [0.054, 0.046], segs=12, mat_idx=idx["top_offwhite"])
        add_tube_along_path(bm_a, path[1:], [0.036, 0.027], segs=12, mat_idx=idx["skin_fair"])
        adir = (path[-1] - path[-2]).normalized()
        if xylo:
            add_torus(bm_a, 0.033, 0.0095, 16, 7, center=path[-1] - adir * 0.032, rot_mat=Vector((0, 0, 1)).rotation_difference(adir).to_matrix(), mat_idx=idx["xylo"])
        add_hand(bm_a, path[-1], adir, side, idx["skin_fair"], fist=False)
        finalize_mesh(f"HappyGirl_{name}", bm_a, mat_list, parent=piv)

    return root


# ---------------------------------------------------------------------------
# 2. HeroFan_HypeGuy (H ~1.78m)
# ---------------------------------------------------------------------------
def build_hype_guy(mat_list, idx):
    root = create_empty("HeroFan_HypeGuy", (0.0, 0.0, 0.0))

    bm_lo = bmesh.new()
    add_baggy_lower(bm_lo, idx["pants_slate"], idx["pants_charcoal"], idx["top_offwhite"], idx["pants_charcoal"], idx["top_cobalt"], hip_w=0.172, leg_w=0.096)
    finalize_mesh("HypeGuy_Lower", bm_lo, mat_list, parent=root, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.94): Oversized cobalt-blue & cream varsity streetwear jacket + crossbody sling bag
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.94), parent=root)
    bm_up = bmesh.new()
    add_lofted_tube(bm_up, [((0, 0, -0.04), 0.190, 0.132), ((0, -0.004, 0.22), 0.206, 0.140), ((0, -0.002, 0.38), 0.202, 0.134), ((0, 0, 0.45), 0.168, 0.112), ((0, 0, 0.48), 0.076, 0.068)], segs=18, mat_idx=idx["top_cobalt"], squircle=0.88)
    for s in (-1.0, 1.0):
        add_uv_sphere(bm_up, 0.070, 12, 9, center=(s * 0.202, 0.0, 0.402), mat_idx=idx["top_offwhite"])
    add_torus(bm_up, 0.084, 0.016, 20, 8, center=(0, 0, 0.468), scale=(1.08, 0.96, 1.0), mat_idx=idx["top_offwhite"])
    add_torus(bm_up, 0.192, 0.016, 22, 8, center=(0, 0, -0.022), scale=(1.02, 0.72, 1.0), mat_idx=idx["top_offwhite"])
    add_rounded_box(bm_up, (0.026, 0.016, 0.44), (0, -0.138, 0.22), bevel=0.004, bevel_segs=1, mat_idx=idx["top_offwhite"])
    # Crossbody sling bag cleanly resting ON TOP of front chest from shoulder to hip!
    add_tube_along_path(bm_up, sample_bezier([(-0.146, -0.104, 0.436), (-0.006, -0.180, 0.255), (0.172, -0.102, 0.020)], samples=8), (0.019, 0.008), segs=8, mat_idx=idx["pants_charcoal"])
    add_rounded_box(bm_up, (0.122, 0.048, 0.086), (-0.024, -0.170, 0.275), rot_euler=(0.06, 0, -0.56), bevel=0.012, bevel_segs=2, mat_idx=idx["pants_charcoal"])
    add_rounded_box(bm_up, (0.036, 0.018, 0.022), (0.052, -0.156, 0.182), rot_euler=(0, 0, -0.56), bevel=0.004, bevel_segs=1, mat_idx=idx["metal"])
    add_lofted_tube(bm_up, [((0, 0, 0.42), 0.056, 0.054), ((0, 0, 0.56), 0.048, 0.046)], segs=14, mat_idx=idx["skin_warm"])
    finalize_mesh("HypeGuy_Torso", bm_up, mat_list, parent=upper)

    # HeadPivot (Z = 0.51 local -> 1.45 world; bucket hat top ~1.77m <= 1.80m!)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.51), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.118
    add_joyful_head(bm_hd, hcz, idx["skin_warm"], idx["hair_espresso"], idx, feminine=False, eye_style="bright", smile_style="grin", blush=True)
    # Layered dark-espresso wolf-cut framing temples & nape
    add_uv_sphere(bm_hd, 0.125, 16, 12, center=(0, 0.014, hcz + 0.024), scale=(1.04, 1.03, 0.92), mat_idx=idx["hair_espresso"])
    for pts, ws, ds in (
        ([(-0.08, 0.03, hcz + 0.06), (-0.13, 0.02, hcz - 0.02), (-0.12, 0.04, hcz - 0.11)], [0.056, 0.046, 0.016], [0.036, 0.028, 0.012]),
        ([(0.08, 0.03, hcz + 0.06), (0.13, 0.02, hcz - 0.02), (0.12, 0.04, hcz - 0.11)], [0.056, 0.046, 0.016], [0.036, 0.028, 0.012]),
        ([(0.0, 0.08, hcz + 0.04), (0.0, 0.13, hcz - 0.05), (0.0, 0.12, hcz - 0.13)], [0.090, 0.074, 0.024], [0.048, 0.038, 0.014]),
        ([(-0.05, -0.02, hcz + 0.10), (-0.09, -0.09, hcz + 0.070), (-0.11, -0.09, hcz + 0.02)], [0.044, 0.034, 0.012], [0.026, 0.020, 0.008]),
        ([(0.05, -0.02, hcz + 0.10), (0.09, -0.09, hcz + 0.070), (0.11, -0.09, hcz + 0.02)], [0.044, 0.034, 0.012], [0.026, 0.020, 0.008]),
    ):
        add_hair_lock(bm_hd, pts, ws, ds, samples=5, mat_idx=idx["hair_espresso"])

    # Tilted-BACK matte-black Bucket Hat (NEGATIVE X rotation = tilted up/back so eyes & brows are 100% clear!)
    hrot = Euler((-0.26, -0.05, 0.0), "XYZ").to_matrix()
    hbase = Vector((0.0, 0.024, hcz + 0.086))
    add_lofted_tube(
        bm_hd,
        [
            (hbase + (hrot @ Vector((0, 0, -0.008))), 0.126, 0.130, hrot),
            (hbase + (hrot @ Vector((0, 0, 0.052))), 0.118, 0.122, hrot),
            (hbase + (hrot @ Vector((0, 0, 0.098))), 0.104, 0.108, hrot),
        ],
        segs=20, mat_idx=idx["pants_charcoal"],
    )
    add_lofted_tube(
        bm_hd,
        [
            (hbase + (hrot @ Vector((0, 0, -0.032))), 0.172, 0.176, hrot),
            (hbase + (hrot @ Vector((0, 0, -0.020))), 0.168, 0.172, hrot),
            (hbase + (hrot @ Vector((0, 0, -0.002))), 0.126, 0.130, hrot),
        ],
        segs=22, cap_start=False, cap_end=False, mat_idx=idx["pants_charcoal"],
    )
    add_torus(bm_hd, 0.124, 0.007, 20, 6, center=hbase + (hrot @ Vector((0, 0, 0.008))), rot_mat=hrot, mat_idx=idx["top_cobalt"])
    finalize_mesh("HypeGuy_Head", bm_hd, mat_list, parent=head)

    # Left Arm fist-pumping with Xyloband! Right arm grooving upbeat!
    arm_l = create_empty("ArmLPivot", (-0.202, 0.0, 0.402), parent=upper)
    bm_al = bmesh.new()
    add_sleeved_arm(bm_al, [(0, 0, 0), (-0.12, -0.06, -0.02), (-0.18, -0.14, 0.14), (-0.14, -0.16, 0.29)], 0.064, 0.040, idx["top_offwhite"], idx["top_cobalt"], idx["skin_warm"], -1.0, fist=True, xylo_mat=idx["xylo"])
    finalize_mesh("HypeGuy_ArmL", bm_al, mat_list, parent=arm_l)

    arm_r = create_empty("ArmRPivot", (0.202, 0.0, 0.402), parent=upper)
    bm_ar = bmesh.new()
    add_sleeved_arm(bm_ar, [(0, 0, 0), (0.11, -0.05, -0.14), (0.14, -0.16, -0.12), (0.09, -0.24, 0.02)], 0.064, 0.040, idx["top_offwhite"], idx["top_cobalt"], idx["skin_warm"], 1.0, fist=False)
    finalize_mesh("HypeGuy_ArmR", bm_ar, mat_list, parent=arm_r)

    return root


# ---------------------------------------------------------------------------
# 3. HeroFan_CoolViber (H ~1.72m)
# ---------------------------------------------------------------------------
def build_cool_viber(mat_list, idx):
    root = create_empty("HeroFan_CoolViber", (0.0, 0.0, 0.0))

    bm_lo = bmesh.new()
    add_baggy_lower(bm_lo, idx["pants_charcoal"], idx["pants_slate"], idx["pants_charcoal"], idx["pants_charcoal"], idx["top_lime"], hip_w=0.162, leg_w=0.095, boot_h=0.06)
    finalize_mesh("CoolViber_Lower", bm_lo, mat_list, parent=root, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.93): Cropped matte-black & cyber-lime techwear hoodie + silver chain
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.93), parent=root)
    bm_up = bmesh.new()
    # Off-white inner crop hem cleanly bridging outside pants waistband
    add_lofted_tube(bm_up, [((0, 0, -0.04), 0.168, 0.118), ((0, 0, 0.11), 0.164, 0.116)], segs=18, mat_idx=idx["top_offwhite"], squircle=0.90)
    add_lofted_tube(bm_up, [((0, -0.004, 0.07), 0.178, 0.126), ((0, -0.008, 0.24), 0.186, 0.132), ((0, -0.004, 0.38), 0.174, 0.120), ((0, 0, 0.44), 0.140, 0.098), ((0, 0, 0.46), 0.072, 0.064)], segs=18, mat_idx=idx["top_charcoal"], squircle=0.90)
    for s in (-1.0, 1.0):
        add_uv_sphere(bm_up, 0.062, 12, 9, center=(s * 0.178, 0.0, 0.382), mat_idx=idx["top_charcoal"])
    add_torus(bm_up, 0.178, 0.014, 22, 8, center=(0, -0.004, 0.076), scale=(1.01, 0.72, 1.0), mat_idx=idx["top_lime"])
    add_torus(bm_up, 0.098, 0.032, 20, 9, center=(0.0, 0.048, 0.422), rot_mat=Euler((0.42, 0, 0), "XYZ").to_matrix(), scale=(1.14, 0.96, 0.90), mat_idx=idx["top_charcoal"])
    add_rounded_box(bm_up, (0.140, 0.018, 0.026), (0.0, -0.132, 0.245), bevel=0.004, bevel_segs=1, mat_idx=idx["top_lime"])
    # Silver chain necklace gleaming cleanly IN FRONT of hoodie chest!
    c_pts = []
    for k in range(15):
        a = -math.pi * 0.58 + (math.pi * 1.16) * (k / 14)
        ff = max(0.0, math.cos(a))
        c_pts.append((math.sin(a) * 0.088, -0.149 * (ff ** 0.7) - 0.02, 0.435 - 0.125 * (ff ** 1.2)))
    add_tube_along_path(bm_up, c_pts, 0.0070, segs=8, mat_idx=idx["metal"])
    add_lofted_tube(bm_up, [((0, 0, 0.40), 0.048, 0.046), ((0, 0, 0.55), 0.042, 0.040)], segs=14, mat_idx=idx["skin_fair"])
    finalize_mesh("CoolViber_Torso", bm_up, mat_list, parent=upper)

    # HeadPivot (Z = 0.49 local -> 1.42 world; cat-ear beanie tips ~1.73m)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.49), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.116
    add_joyful_head(bm_hd, hcz, idx["skin_fair"], idx["hair_black"], idx, feminine=True, eye_style="bright", smile_style="sweet", blush=True)
    # Cute Silver Hoop Earrings!
    for s in (-1.0, 1.0):
        add_torus(bm_hd, 0.021, 0.0036, 16, 6, center=(s * 0.124, 0.002, hcz - 0.032), rot_mat=Euler((0, math.pi * 0.5, s * 0.22), "XYZ").to_matrix(), mat_idx=idx["metal"])
    # Ash-lilac layered chin-length bob!
    add_uv_sphere(bm_hd, 0.125, 16, 12, center=(0, 0.012, hcz + 0.014), scale=(1.04, 1.04, 0.92), mat_idx=idx["hair_lilac"])
    for s in (-1.0, 1.0):
        add_hair_lock(bm_hd, [(s * 0.08, 0.00, hcz + 0.06), (s * 0.135, -0.04, hcz - 0.02), (s * 0.10, -0.07, hcz - 0.12)], [0.066, 0.062, 0.024], [0.042, 0.036, 0.014], samples=5, mat_idx=idx["hair_lilac"])
        add_hair_lock(bm_hd, [(s * 0.06, 0.05, hcz + 0.06), (s * 0.115, 0.08, hcz - 0.03), (s * 0.09, 0.07, hcz - 0.13)], [0.068, 0.058, 0.022], [0.042, 0.034, 0.014], samples=5, mat_idx=idx["hair_lilac"])
    add_hair_lock(bm_hd, [(0.0, 0.08, hcz + 0.05), (0.0, 0.13, hcz - 0.03), (0.0, 0.12, hcz - 0.13)], [0.110, 0.096, 0.036], [0.048, 0.038, 0.016], samples=5, mat_idx=idx["hair_lilac"])
    # Soft side-swept ash-lilac bangs tucked cleanly UNDER the beanie cuff!
    for s in (-1.0, 1.0):
        add_hair_lock(bm_hd, [(s * 0.01, -0.04, hcz + 0.082), (s * 0.065, -0.104, hcz + 0.066), (s * 0.105, -0.092, hcz + 0.025)], [0.046, 0.036, 0.012], [0.022, 0.016, 0.008], samples=5, mat_idx=idx["hair_lilac"])

    # Cute Teal Cat-Ear Knit Beanie tilted BACK (-0.22 rad around X) so brows & happy eyes shine!
    brot = Euler((-0.22, 0, 0), "XYZ").to_matrix()
    bbase = Vector((0.0, 0.016, hcz + 0.068))
    add_uv_sphere(bm_hd, 0.127, 18, 12, center=bbase + (brot @ Vector((0, 0, 0.026))), scale=(1.03, 1.05, 0.88), rot_euler=(-0.22, 0, 0), mat_idx=idx["hat_teal"])
    add_torus(bm_hd, 0.122, 0.022, 22, 8, center=bbase, rot_mat=brot, scale=(1.03, 1.05, 1.24), mat_idx=idx["hat_teal"])
    for s in (-1.0, 1.0):
        erot = Euler((-0.22, s * 0.28, 0.0), "XYZ").to_matrix()
        ec = bbase + (brot @ Vector((s * 0.076, 0.006, 0.086)))
        add_lofted_tube(bm_hd, [(ec, 0.044, 0.030, erot), (ec + (erot @ Vector((0, 0, 0.044))), 0.026, 0.018, erot), (ec + (erot @ Vector((0, 0, 0.072))), 0.008, 0.007, erot)], segs=10, mat_idx=idx["hat_teal"])
    # Symmetrically centered mini cyber-visor perched UP on beanie cuff (centered on -Y = -pi/2!)
    v_arc = math.pi * 0.54
    add_torus(bm_hd, 0.130, 0.013, 18, 7, center=bbase + (brot @ Vector((0, -0.012, 0.008))), rot_mat=brot, scale=(1.02, 1.04, 1.35), arc=v_arc, start_ang=-math.pi * 0.5 - v_arc * 0.5, cap_ends=True, mat_idx=idx["visor"])
    finalize_mesh("CoolViber_Head", bm_hd, mat_list, parent=head)

    # Both arms grooving happily with glowing Xylobands!
    for side, name, ctrl in (
        (-1.0, "ArmL", [(0, 0, 0), (-0.11, -0.06, -0.09), (-0.17, -0.16, 0.03), (-0.12, -0.22, 0.18)]),
        (1.0, "ArmR", [(0, 0, 0), (0.11, -0.06, -0.09), (0.17, -0.15, 0.05), (0.13, -0.20, 0.21)]),
    ):
        piv = create_empty(f"{name}Pivot", (side * 0.178, 0.0, 0.382), parent=upper)
        bm_a = bmesh.new()
        add_sleeved_arm(bm_a, ctrl, 0.058, 0.036, idx["top_charcoal"], idx["top_lime"], idx["skin_fair"], side, fist=False, xylo_mat=idx["xylo"])
        finalize_mesh(f"CoolViber_{name}", bm_a, mat_list, parent=piv)

    return root


# ---------------------------------------------------------------------------
# 4. HeroFan_PhoneRecorder (H ~1.77m)
# ---------------------------------------------------------------------------
def build_phone_recorder(mat_list, idx):
    root = create_empty("HeroFan_PhoneRecorder", (0.0, 0.0, 0.0))

    bm_lo = bmesh.new()
    add_baggy_lower(bm_lo, idx["pants_charcoal"], idx["pants_slate"], idx["top_offwhite"], idx["pants_charcoal"], idx["top_terracotta"], hip_w=0.172, leg_w=0.094)
    finalize_mesh("PhoneRec_Lower", bm_lo, mat_list, parent=root, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.94): Oversized terracotta-orange & charcoal bomber jacket over cream tee
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.94), parent=root)
    bm_up = bmesh.new()
    add_lofted_tube(bm_up, [((0, 0, -0.04), 0.182, 0.128), ((0, -0.004, 0.24), 0.186, 0.130), ((0, 0, 0.44), 0.158, 0.110), ((0, 0, 0.48), 0.072, 0.064)], segs=18, mat_idx=idx["top_offwhite"], squircle=0.90)
    for s in (-1.0, 1.0):
        add_rounded_box(bm_up, (0.156, 0.266, 0.400), (s * 0.122, 0.006, 0.248), rot_euler=(0, s * 0.03, 0), bevel=0.026, bevel_segs=2, mat_idx=idx["top_terracotta"])
        add_uv_sphere(bm_up, 0.072, 12, 9, center=(s * 0.200, 0.0, 0.402), mat_idx=idx["top_terracotta"])
        add_rounded_box(bm_up, (0.022, 0.022, 0.092), (s * 0.118, -0.128, 0.158), rot_euler=(0, s * 0.22, 0), bevel=0.005, bevel_segs=1, mat_idx=idx["pants_charcoal"])
    add_rounded_box(bm_up, (0.28, 0.096, 0.39), (0.0, 0.092, 0.248), bevel=0.022, bevel_segs=2, mat_idx=idx["top_terracotta"])
    add_torus(bm_up, 0.086, 0.017, 20, 8, center=(0, 0.004, 0.462), scale=(1.1, 0.96, 1.0), mat_idx=idx["pants_charcoal"])
    add_torus(bm_up, 0.194, 0.016, 22, 8, center=(0, 0.006, 0.048), scale=(1.03, 0.70, 1.0), mat_idx=idx["pants_charcoal"])
    add_lofted_tube(bm_up, [((0, 0, 0.42), 0.056, 0.054), ((0, 0, 0.57), 0.048, 0.046)], segs=14, mat_idx=idx["skin_tan"])
    finalize_mesh("PhoneRec_Torso", bm_up, mat_list, parent=upper)

    # HeadPivot (Z = 0.52 local -> 1.46 world; curly fade top ~1.76m)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.52), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.118
    add_joyful_head(bm_hd, hcz, idx["skin_tan"], idx["hair_black"], idx, feminine=False, eye_style="wide_sparkle", smile_style="huge", blush=True)
    # Stylish Curly Fade / Undercut: clean fade cap set slightly back + lush crown curls!
    add_uv_sphere(bm_hd, 0.121, 16, 11, center=(0, 0.022, hcz + 0.044), scale=(1.01, 1.02, 0.86), mat_idx=idx["hair_black"])
    curl_coords = [
        (0.0, -0.068, 0.112, 0.040), (-0.044, -0.064, 0.108, 0.038), (0.044, -0.064, 0.108, 0.038),
        (-0.082, -0.038, 0.098, 0.034), (0.082, -0.038, 0.098, 0.034),
        (0.0, -0.022, 0.134, 0.048), (-0.052, -0.018, 0.124, 0.044), (0.052, -0.018, 0.124, 0.044),
        (-0.094, 0.010, 0.100, 0.036), (0.094, 0.010, 0.100, 0.036),
        (0.0, 0.032, 0.136, 0.050), (-0.056, 0.034, 0.124, 0.044), (0.056, 0.034, 0.124, 0.044),
        (0.0, 0.078, 0.112, 0.046), (-0.062, 0.072, 0.100, 0.040), (0.062, 0.072, 0.100, 0.040),
    ]
    for cx, cy, cz, cr in curl_coords:
        add_uv_sphere(bm_hd, cr, 8, 6, center=(cx, cy, hcz + cz), scale=(1.08, 1.0, 0.90), mat_idx=idx["hair_black"])
    finalize_mesh("PhoneRec_Head", bm_hd, mat_list, parent=head)

    # Left Arm grooving with glowing Xyloband!
    arm_l = create_empty("ArmLPivot", (-0.200, 0.0, 0.402), parent=upper)
    bm_al = bmesh.new()
    add_sleeved_arm(bm_al, [(0, 0, 0), (-0.10, -0.06, -0.14), (-0.13, -0.18, -0.06), (-0.08, -0.26, 0.07)], 0.064, 0.040, idx["top_terracotta"], idx["pants_charcoal"], idx["skin_tan"], -1.0, fist=False, xylo_mat=idx["xylo"])
    finalize_mesh("PhoneRec_ArmL", bm_al, mat_list, parent=arm_l)

    # Right Arm raised holding a Glowing Smartphone filming RANDOM.JO!
    arm_r = create_empty("ArmRPivot", (0.200, 0.0, 0.402), parent=upper)
    bm_ar = bmesh.new()
    wrist_p, _ = add_sleeved_arm(bm_ar, [(0, 0, 0), (0.10, -0.06, -0.02), (0.13, -0.20, 0.12), (0.06, -0.26, 0.27)], 0.064, 0.040, idx["top_terracotta"], idx["pants_charcoal"], idx["skin_tan"], 1.0, fist=True)

    # Detailed Festival Smartphone: emissive Fan_PhoneScreen + triple camera lenses on back!
    pc = wrist_p + Vector((-0.010, -0.024, 0.072))
    prot = (0.08, 0.06, -0.32)
    pm = Euler(prot, "XYZ").to_matrix()
    add_rounded_box(bm_ar, (0.082, 0.012, 0.158), pc, rot_euler=prot, bevel=0.004, bevel_segs=2, mat_idx=idx["pants_charcoal"])
    # Emissive screen on fan-facing side (+Y) + slim glowing edge glow peeking cleanly around sides!
    add_rounded_box(bm_ar, (0.076, 0.006, 0.148), pc + (pm @ Vector((0.0, 0.0058, 0.0))), rot_euler=prot, bevel=0.002, bevel_segs=1, mat_idx=idx["phone_screen"])
    add_rounded_box(bm_ar, (0.084, 0.003, 0.150), pc + (pm @ Vector((0.0, 0.0045, 0.0))), rot_euler=prot, bevel=0.001, bevel_segs=1, mat_idx=idx["phone_screen"])
    # Triple metallic camera module on stage-facing back (-Y)
    add_rounded_box(bm_ar, (0.036, 0.006, 0.040), pc + (pm @ Vector((0.016, -0.007, 0.048))), rot_euler=prot, bevel=0.002, bevel_segs=1, mat_idx=idx["pants_slate"])
    for lx, lz in ((0.008, 0.058), (0.008, 0.038), (0.025, 0.048)):
        add_uv_sphere(bm_ar, 0.0068, 8, 6, center=pc + (pm @ Vector((lx, -0.0105, lz))), scale=(1.0, 0.45, 1.0), rot_euler=prot, mat_idx=idx["metal"])
        add_uv_sphere(bm_ar, 0.0042, 7, 5, center=pc + (pm @ Vector((lx, -0.012, lz))), scale=(1.0, 0.45, 1.0), rot_euler=prot, mat_idx=idx["phone_screen"])
    finalize_mesh("PhoneRec_ArmR", bm_ar, mat_list, parent=arm_r)

    return root


# ---------------------------------------------------------------------------
# Stats, Studio Face/Upper-Body Preview Render & Export
# ---------------------------------------------------------------------------
def compute_stats(root):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    tris = 0

    def walk(o):
        nonlocal tris
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
            mw = o.matrix_world
            for v in o.data.vertices:
                wp = mw @ v.co
                gp = Vector((wp.x, wp.z, -wp.y))
                mn.x, mn.y, mn.z = min(mn.x, gp.x), min(mn.y, gp.y), min(mn.z, gp.z)
                mx.x, mx.y, mx.z = max(mx.x, gp.x), max(mx.y, gp.y), max(mx.z, gp.z)
        for c in o.children:
            walk(c)

    walk(root)
    return mn, mx, tris


def render_preview(roots, filepath):
    offsets = [-1.26, -0.42, 0.42, 1.26]
    for r, ox in zip(roots, offsets):
        r.location = Vector((ox, 0.0, 0.0))

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("HeroFansStudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = srgb_to_linear(0x18253C)
        bg.inputs[1].default_value = 0.80

    temp = []

    def add_light(name, energy, col_hex, loc, target, size=3.2):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.color = srgb_to_linear(col_hex)[:3]
        ld.size = size
        lo = bpy.data.objects.new(name=name, object_data=ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
        temp.append(lo)

    add_light("Key", 290.0, 0xFFF8F2, (1.8, -3.9, 2.7), (0, 0, 1.42), size=3.5)
    add_light("Fill", 190.0, 0xEAF4FF, (-2.5, -3.6, 2.0), (0, 0, 1.38), size=3.8)
    add_light("CyanRim", 200.0, 0x38F8FF, (-2.4, 2.5, 2.6), (0, 0, 1.42), size=3.0)
    add_light("WarmRim", 170.0, 0xFFC888, (2.6, 2.5, 2.5), (0, 0, 1.42), size=3.0)

    # Wide enough to cleanly frame ALL 4 fans from hips up to raised hands, buns, hats & smartphone!
    cam_d = bpy.data.cameras.new("HeroFansCam")
    cam_d.lens = 50
    cam_o = bpy.data.objects.new("HeroFansCam", cam_d)
    cam_o.location = Vector((0.0, -4.95, 1.42))
    cam_o.rotation_euler = (Vector((0.0, 0.0, 1.36)) - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    temp.append(cam_o)

    scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)

    for o in temp:
        bpy.data.objects.remove(o, do_unlink=True)
    scene.camera = None
    for r in roots:
        r.location = Vector((0.0, 0.0, 0.0))


def main():
    clear_scene()

    mat_defs = [
        ("skin_fair", make_material("Fan_Skin_Fair", 0xF7DFCE, roughness=0.50)),
        ("skin_warm", make_material("Fan_Skin_Warm", 0xECC8AC, roughness=0.52)),
        ("skin_tan", make_material("Fan_Skin_Tan", 0xD9A482, roughness=0.54)),
        ("hair_black", make_material("Fan_Hair_Black", 0x15161F, roughness=0.40, coat_weight=0.18)),
        ("hair_espresso", make_material("Fan_Hair_Espresso", 0x2C1E19, roughness=0.44, coat_weight=0.12)),
        ("hair_lilac", make_material("Fan_Hair_Lilac", 0xC8BEDC, roughness=0.42, coat_weight=0.16)),
        ("top_coral", make_material("Fan_Top_Coral", 0xF26D7C, roughness=0.62)),
        ("top_offwhite", make_material("Fan_Top_OffWhite", 0xF2EFEA, roughness=0.68)),
        ("top_cobalt", make_material("Fan_Top_Cobalt", 0x2956CF, roughness=0.60)),
        ("top_charcoal", make_material("Fan_Top_Charcoal", 0x1A1F2B, roughness=0.74)),
        ("top_lime", make_material("Fan_Top_CyberLime", 0xA8F63A, roughness=0.54)),
        ("top_terracotta", make_material("Fan_Top_Terracotta", 0xD85C34, roughness=0.62)),
        ("pants_sage", make_material("Fan_Pants_Sage", 0x5E7A68, roughness=0.72)),
        ("pants_slate", make_material("Fan_Pants_Slate", 0x252E3E, roughness=0.74)),
        ("pants_charcoal", make_material("Fan_Pants_Charcoal", 0x171C26, roughness=0.76)),
        ("hat_teal", make_material("Fan_Pants_HatTeal", 0x2EB8B2, roughness=0.72)),
        ("metal", make_material("Fan_Pants_Metal", 0xDFE6F2, roughness=0.18, metallic=0.92, coat_weight=0.22)),
        ("eye_white", make_material("Fan_EyeWhite", 0xFBFDFE, roughness=0.10, coat_weight=1.0, coat_roughness=0.04)),
        ("eye_iris", make_material("Fan_EyeIris", 0x181622, roughness=0.10, coat_weight=1.0, coat_roughness=0.04)),
        ("eye_hi", make_material("Fan_EyeHighlight", 0xFFFFFF, roughness=0.05, emission_hex=0xFFFFFF, emission_strength=0.6, coat_weight=1.0)),
        ("smile", make_material("Fan_SmileMouth", 0xE65F70, roughness=0.28, coat_weight=0.45)),
        ("blush", make_material("Fan_CheekBlush", 0xF5A4A0, roughness=0.56)),
        ("visor", make_material("Fan_VisorGlass", 0x4AF2FF, roughness=0.08, metallic=0.15, coat_weight=1.0, alpha=0.68)),
        ("xylo", make_material("Fan_XyloGlow", 0x30F8FF, roughness=0.20, emission_hex=0x2CF8FF, emission_strength=1.80)),
        ("phone_screen", make_material("Fan_PhoneScreen", 0x90EEFF, roughness=0.12, emission_hex=0x78E6FF, emission_strength=1.65)),
    ]
    mat_list = [m for _, m in mat_defs]
    idx = {k: i for i, (k, _) in enumerate(mat_defs)}

    roots = [
        build_happy_girl(mat_list, idx),
        build_hype_guy(mat_list, idx),
        build_cool_viber(mat_list, idx),
        build_phone_recorder(mat_list, idx),
    ]

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
    )

    render_preview(roots, PREVIEW_OUT)

    file_kb = os.path.getsize(GLB_OUT) / 1024.0
    print("\n================ HERO FANS KIT EXPORT REPORT ================")
    print(f"BLEND     : {BLEND_OUT}")
    print(f"GLB       : {GLB_OUT} ({file_kb:.1f} KB / {file_kb/1024.0:.2f} MB)")
    print(f"MATERIALS : {len(bpy.data.materials)}")
    total_tris = 0
    for r in roots:
        mn, mx, tr = compute_stats(r)
        total_tris += tr
        print(f"  - {r.name:22s}: {tr:6,d} tris | H={mx.y - mn.y:.3f}m | Y=[{mn.y:.4f}, {mx.y:.4f}]")
    print(f"TOTAL TRIS: {total_tris:,}")
    print("=============================================================\n")


if __name__ == "__main__":
    main()
