"""
RANDOM.JO — Wave 2A Blender 5.3 High-Fashion Sculpting & glTF Export Pipeline
Script 2: build_stage_crew.py (3× Detail Trendy Festival Stage Crew Kit)

Builds 4 distinct trendy high-fashion Asian/international festival stage crew characters
exported as named root empties inside ONE .glb (`stage_crew_kit.glb`):
  1. Crew_HypeMC       (H ~1.79m): textured wolf-cut + chrome festival shades, oversized cropped
                                   bomber jacket over graphic off-white tee, silver chain, baggy
                                   track pants, chunky sneakers, detailed wireless festival mic
                                   with glowing cyan ring on ArmRPivot!
  2. Crew_DancerA      (H ~1.72m): sculptural twin-buns + bangs, neon cyan cyber-visor shades,
                                   cropped streetwear mesh jersey + straps, pleated streetwear
                                   skirt + wide cargo leg straps, chunky platform boots, glowing
                                   LED wristbands!
  3. Crew_DancerB      (H ~1.77m): layered wolf-cut hair, oversized varsity/bomber jacket with
                                   contrasting off-white sleeves, crossbody chest bag, baggy
                                   cargos, high-top sneakers, glowing wristbands!
  4. Crew_Videographer (H ~1.76m): cuffed knit beanie, multi-pocket streetwear utility vest over
                                   matte hoodie, cargo pants, sneakers, holding a detailed 3-axis
                                   matte-black cinema gimbal + lens hood + glowing red REC tally LED!

All 4 characters:
  - Stand flush on Z = 0.000, face -Y (glTF +Z), ~8k-12k smooth-bevelled tris each
  - Share <= 12 clean PBR materials (natural fair/light-warm Asian & diverse realistic skin tones)
  - Preserve clean animation pivots: UpperBodyPivot, HeadPivot, ArmLPivot, ArmRPivot
  - Exported with root empties cleanly at (0, 0, 0) for instant Three.js cloning, while temporarily
    arranged side-by-side for the studio lineup preview PNG (`preview_stage_crew_v2.png`).
"""

import os
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(SCRIPT_DIR)
PROJECT_ROOT = os.path.dirname(BLENDER_DIR)
BLEND_OUT = os.path.join(BLENDER_DIR, "scenes", "stage_crew_kit.blend")
GLB_OUT = os.path.join(PROJECT_ROOT, "public", "assets", "models", "stage_crew_kit.glb")
PREVIEW_OUT = os.path.join(BLENDER_DIR, "previews", "preview_stage_crew_v2.png")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(hex_rgb: int):
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0

    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (conv(r), conv(g), conv(b), 1.0)


def make_material(
    name: str,
    hex_color: int,
    roughness: float = 0.55,
    metallic: float = 0.0,
    emission_hex: int = None,
    emission_strength: float = 0.0,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.18,
    linear_rgba=None,
):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    base_col = linear_rgba if linear_rgba is not None else srgb_to_linear(hex_color)
    bsdf.inputs["Base Color"].default_value = base_col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if emission_hex is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = srgb_to_linear(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    elif linear_rgba is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = linear_rgba
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_empty(name: str, location=(0.0, 0.0, 0.0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.10
    obj.location = Vector(location)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def finalize_mesh(
    name: str,
    bm: bmesh.types.BMesh,
    materials,
    parent=None,
    location=(0.0, 0.0, 0.0),
    smooth: bool = True,
    subsurf_levels: int = 0,
    clamp_min_z: float = None,
):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent

    if not isinstance(materials, (list, tuple)):
        materials = [materials]
    for m in materials:
        obj.data.materials.append(m)

    if subsurf_levels > 0:
        sub = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        sub.levels = subsurf_levels
        sub.render_levels = subsurf_levels
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        eval_obj = obj.evaluated_get(depsgraph)
        new_mesh = bpy.data.meshes.new_from_object(eval_obj)
        old_mesh = obj.data
        obj.modifiers.clear()
        obj.data = new_mesh
        obj.data.name = name
        bpy.data.meshes.remove(old_mesh)

    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    if clamp_min_z is not None:
        z_off = obj.location.z
        p = obj.parent
        while p is not None:
            z_off += p.location.z
            p = p.parent
        min_v = min(v.co.z + z_off for v in bm2.verts)
        if min_v < clamp_min_z:
            for v in bm2.verts:
                if v.co.z + z_off < clamp_min_z:
                    v.co.z = clamp_min_z - z_off
        elif min_v > clamp_min_z and min_v - clamp_min_z < 0.015:
            shift = min_v - clamp_min_z
            for v in bm2.verts:
                v.co.z -= shift
    bm2.to_mesh(obj.data)
    bm2.free()

    obj.data.polygons.foreach_set("use_smooth", [smooth] * len(obj.data.polygons))
    obj.data.update()
    return obj


# ---------------------------------------------------------------------------
# BMesh Primitives
# ---------------------------------------------------------------------------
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
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx

    if cap_start and created:
        f = bm.faces.new(list(reversed(created[0])))
        f.material_index = mat_idx
    if cap_end and created:
        f = bm.faces.new(created[-1])
        f.material_index = mat_idx
    return created


def add_tube_along_path(bm, pts, radii, segs=10, cap_start=True, cap_end=True, mat_idx=0):
    rings = []
    prev_t = None
    prev_u = None
    for idx, p in enumerate(pts):
        p = Vector(p)
        if idx == 0:
            t = (Vector(pts[1]) - p).normalized()
        elif idx == len(pts) - 1:
            t = (p - Vector(pts[-2])).normalized()
        else:
            t = ((Vector(pts[idx + 1]) - p).normalized() + (p - Vector(pts[idx - 1])).normalized()).normalized()
            if t.length < 1e-6:
                t = (Vector(pts[idx + 1]) - p).normalized()
        if prev_u is None:
            ref = Vector((0.0, 0.0, 1.0)) if abs(t.z) < 0.92 else Vector((1.0, 0.0, 0.0))
            u = ref.cross(t).normalized()
        else:
            u = prev_t.rotation_difference(t) @ prev_u
            u = (u - t * u.dot(t)).normalized()
        v = t.cross(u).normalized()
        rot = Matrix((u, v, t)).transposed()
        prev_t, prev_u = t, u
        if isinstance(radii, list) and len(radii) == len(pts):
            r = radii[idx]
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
        for f in bev["faces"]:
            if f.is_valid:
                f.material_index = mat_idx
    xform = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=xform, verts=verts)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx


def add_torus(bm, major_r, minor_r, major_segs=18, minor_segs=8, center=(0, 0, 0), rot_mat=None, scale=(1, 1, 1), arc=2.0 * math.pi, cap_ends=False, mat_idx=0):
    if rot_mat is None:
        rot_mat = Matrix.Identity(3)
    elif isinstance(rot_mat, Euler):
        rot_mat = rot_mat.to_matrix()
    c = Vector(center)
    closed = abs(arc - 2.0 * math.pi) < 1e-4
    ring_count = major_segs if closed else major_segs + 1
    rings = []
    for i in range(ring_count):
        t = (i / major_segs) * arc
        ct, st = math.cos(t), math.sin(t)
        ring = []
        for j in range(minor_segs):
            p = (2.0 * math.pi * j) / minor_segs
            cp, sp = math.cos(p), math.sin(p)
            r = major_r + minor_r * cp
            pt = Vector((r * ct * scale[0], r * st * scale[1], minor_r * sp * scale[2]))
            ring.append(bm.verts.new(c + (rot_mat @ pt)))
        rings.append(ring)
    for i in range(major_segs):
        r0, r1 = rings[i], rings[(i + 1) % len(rings)]
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            f = bm.faces.new((r0[j], r1[j], r1[nj], r0[nj]))
            f.material_index = mat_idx
    if not closed and cap_ends:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f0.material_index = mat_idx
        f1 = bm.faces.new(rings[-1])
        f1.material_index = mat_idx


def add_uv_sphere(bm, radius, u_segs=14, v_segs=10, center=(0, 0, 0), scale=(1, 1, 1), rot_euler=(0, 0, 0), mat_idx=0):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius)
    verts = ret["verts"]
    m = (
        Matrix.Translation(Vector(center))
        @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    )
    bmesh.ops.transform(bm, matrix=m, verts=verts)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx


def add_hair_lock(bm, ctrl_pts, widths, depths, samples=6, mat_idx=0):
    cps = [Vector(p) for p in ctrl_pts]

    def eval_bez(t):
        pts = list(cps)
        while len(pts) > 1:
            pts = [pts[i].lerp(pts[i + 1], t) for i in range(len(pts) - 1)]
        return pts[0]

    def ilist(vals, t):
        pos = t * (len(vals) - 1)
        i0 = min(len(vals) - 2, int(pos))
        f = pos - i0
        return vals[i0] * (1.0 - f) + vals[i0 + 1] * f

    prof = [(1.0, 0.0), (0.55, 0.72), (0.0, 1.0), (-0.55, 0.72), (-1.0, 0.0), (-0.55, -0.68), (0.0, -0.92), (0.55, -0.68)]
    path = [eval_bez(k / samples) for k in range(samples + 1)]
    rings = []
    prev_t, prev_u = None, None
    for k, p in enumerate(path):
        if k == 0:
            tang = (path[1] - p).normalized()
        elif k == samples:
            tang = (p - path[-2]).normalized()
        else:
            tang = ((path[k + 1] - p).normalized() + (p - path[k - 1]).normalized()).normalized()
        if prev_u is None:
            ref = Vector((0, -1, 0)) if abs(tang.y) < 0.90 else Vector((1, 0, 0))
            u = ref.cross(tang).normalized()
        else:
            u = prev_t.rotation_difference(tang) @ prev_u
            u = (u - tang * u.dot(tang)).normalized()
        v = tang.cross(u).normalized()
        prev_t, prev_u = tang, u
        t_p = k / samples
        w, d = ilist(widths, t_p) * 0.5, ilist(depths, t_p) * 0.5
        rings.append([bm.verts.new(p + u * (px * w) + v * (py * d)) for px, py in prof])

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(8):
            ni = (i + 1) % 8
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx
    f_b = bm.faces.new(list(reversed(rings[0])))
    f_b.material_index = mat_idx
    tip = bm.verts.new(path[-1] + (path[-1] - path[-2]).normalized() * (widths[-1] * 0.4 + 0.006))
    for i in range(8):
        ni = (i + 1) % 8
        ft = bm.faces.new((rings[-1][i], rings[-1][ni], tip))
        ft.material_index = mat_idx


# ---------------------------------------------------------------------------
# Shared Trendy Stylized Anatomy Parts (1.72–1.79m human scale, flush at Z = 0)
# ---------------------------------------------------------------------------
def add_chunky_sneaker(bm, foot_x, foot_y, toe_yaw, main_mat, sole_mat, accent_mat, boot_height=0.0):
    foot_rot = Euler((0.0, 0.0, toe_yaw), "XYZ").to_matrix()

    def fpt(lx, ly, lz):
        return Vector((foot_x, foot_y, 0.0)) + (foot_rot @ Vector((lx, ly, lz)))

    # Lugged outsole strictly flush on Z = 0.000
    add_lofted_tube(
        bm,
        [
            (fpt(0, -0.020, 0.000), 0.062, 0.132, foot_rot),
            (fpt(0, -0.020, 0.018), 0.067, 0.138, foot_rot),
            (fpt(0, -0.020, 0.036), 0.064, 0.133, foot_rot),
        ],
        segs=14, mat_idx=sole_mat, squircle=0.88,
    )
    # Chunky sculpted midsole
    mid_top = 0.072 + boot_height * 0.25
    add_lofted_tube(
        bm,
        [
            (fpt(0, -0.020, 0.032), 0.066, 0.136, foot_rot),
            (fpt(0, -0.022, (0.032 + mid_top) * 0.5), 0.071, 0.144, foot_rot),
            (fpt(0, -0.020, mid_top), 0.063, 0.130, foot_rot),
        ],
        segs=14, mat_idx=main_mat, squircle=0.88,
    )
    # Rounded toe box
    add_uv_sphere(
        bm, 0.060, u_segs=12, v_segs=8,
        center=fpt(0, -0.065, mid_top + 0.016), scale=(1.0, 1.38, 0.72),
        rot_euler=(0, 0, toe_yaw), mat_idx=main_mat,
    )
    # Side accent pod
    for s in (-1.0, 1.0):
        add_rounded_box(
            bm, (0.014, 0.056, 0.020), fpt(s * 0.064, 0.016, 0.048),
            rot_euler=(0, 0, toe_yaw), bevel=0.004, bevel_segs=1, mat_idx=accent_mat,
        )
    # Ankle / platform boot shaft
    shaft_top = 0.155 + boot_height
    add_lofted_tube(
        bm,
        [
            (fpt(0, 0.022, mid_top - 0.006), 0.060, 0.066, foot_rot),
            (fpt(0, 0.020, (mid_top + shaft_top) * 0.5), 0.057, 0.062, foot_rot),
            (fpt(0, 0.018, shaft_top), 0.055, 0.060, foot_rot),
        ],
        segs=12, mat_idx=main_mat,
    )
    # Instep strap / lace overlay
    add_rounded_box(
        bm, (0.118, 0.048, 0.024), fpt(0, -0.044, mid_top + 0.036),
        rot_euler=(-0.38, 0, toe_yaw), bevel=0.006, bevel_segs=1, mat_idx=sole_mat,
    )
    # Heel pull tab
    add_rounded_box(
        bm, (0.024, 0.016, 0.034), fpt(0, 0.078, shaft_top - 0.008),
        rot_euler=(0.28, 0, toe_yaw), bevel=0.003, bevel_segs=1, mat_idx=accent_mat,
    )


def add_stylized_head(bm, head_cz, skin_idx, dark_idx, feminine=False):
    """Sculpts a crisp, appealing Pop-Mart × Arcane stylized Asian/festival head + eyes & brows."""
    ret = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=12, radius=0.114)
    for v in ret["verts"]:
        x, y, z = v.co.x, v.co.y, v.co.z
        x *= 0.96 if feminine else 1.00
        y *= 0.96
        z *= 1.08
        if z < -0.015:
            t = min(1.0, (-0.015 - z) / 0.110)
            x *= 1.0 - (0.30 if feminine else 0.22) * (t ** 1.55)
            y *= 1.0 - 0.16 * (t ** 1.55)
        if y < -0.06:
            dx = x / 0.014
            dz = (z + 0.016) / 0.018
            r2 = dx * dx + dz * dz
            if r2 < 1.0:
                y -= 0.012 * ((1.0 - r2) ** 2)
        v.co = Vector((x, y, z + head_cz))
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = skin_idx

    # Sculpted ears
    for s in (-1.0, 1.0):
        add_uv_sphere(bm, 0.022, 10, 8, center=(s * 0.108, 0.006, head_cz - 0.006), scale=(0.65, 0.85, 1.15), mat_idx=skin_idx)
    # Subtle minimal eyes & brows (clean & crisp under shades or bare!)
    for s in (-1.0, 1.0):
        add_uv_sphere(bm, 0.013, 10, 8, center=(s * 0.038, -0.102, head_cz - 0.004), scale=(1.15, 0.42, 0.88), mat_idx=dark_idx)
        add_rounded_box(bm, (0.032, 0.006, 0.006), (s * 0.038, -0.101, head_cz + 0.022), rot_euler=(0, s * 0.08, 0), bevel=0.002, bevel_segs=1, mat_idx=dark_idx)
    # Minimal confident smile line
    add_rounded_box(bm, (0.026, 0.006, 0.005), (0.0, -0.098, head_cz - 0.052), bevel=0.002, bevel_segs=1, mat_idx=dark_idx)


def add_hand(bm, wrist_pos, hand_dir, side, skin_idx):
    d = Vector(hand_dir).normalized()
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix()
    palm = Vector(wrist_pos) + d * 0.034
    add_uv_sphere(bm, 0.032, 10, 8, center=palm, scale=(0.88, 0.56, 1.12), rot_euler=rot.to_euler("XYZ"), mat_idx=skin_idx)
    # Curled finger block + thumb for clean 8k–12k silhouette
    for fi, fx in enumerate((-0.016, -0.005, 0.006, 0.017)):
        p0 = palm + (rot @ Vector((fx, 0.0, 0.022)))
        p1 = palm + (rot @ Vector((fx, -0.014, 0.052)))
        add_tube_along_path(bm, [p0, p1], [0.0065, 0.0045], segs=6, mat_idx=skin_idx)
    t0 = palm + (rot @ Vector((-side * 0.024, -0.004, 0.004)))
    t1 = palm + (rot @ Vector((-side * 0.034, -0.018, 0.030)))
    add_tube_along_path(bm, [t0, t1], [0.008, 0.0055], segs=6, mat_idx=skin_idx)


# ---------------------------------------------------------------------------
# 1. Crew_HypeMC (H ~ 1.79m): Wolf-cut + Chrome Shades + Cropped Bomber + Chain + Wireless Cyan Mic
# ---------------------------------------------------------------------------
def build_hype_mc(mat_list, idx):
    root = create_empty("Crew_HypeMC", (0.0, 0.0, 0.0))

    # LowerBody: Baggy track pants with cyan side stripes + chunky white/navy sneakers
    bm_lo = bmesh.new()
    add_lofted_tube(
        bm_lo,
        [
            ((0, 0, 0.78), 0.172, 0.122),
            ((0, 0, 0.90), 0.176, 0.124),
            ((0, 0, 1.02), 0.164, 0.114),
        ],
        segs=18, mat_idx=idx["obsidian"], squircle=0.90,
    )
    for side in (-1.0, 1.0):
        lx = side * 0.096
        add_lofted_tube(
            bm_lo,
            [
                ((lx + side * 0.016, 0.0, 0.110), 0.064, 0.064),
                ((lx + side * 0.016, -0.004, 0.175), 0.072, 0.070),
                ((lx + side * 0.015, -0.006, 0.340), 0.098, 0.095),
                ((lx + side * 0.010, -0.010, 0.560), 0.100, 0.098),
                ((lx + side * 0.004, -0.004, 0.780), 0.098, 0.096),
                ((lx - side * 0.012, 0.0, 0.910), 0.092, 0.092),
            ],
            segs=18, mat_idx=idx["obsidian"],
        )
        # Dual glowing cyan track pant side stripe flush along outer leg
        stripe_pts = [
            (lx + side * 0.090, -0.002, 0.210),
            (lx + side * 0.108, -0.008, 0.540),
            (lx + side * 0.098, -0.002, 0.870),
        ]
        add_tube_along_path(bm_lo, stripe_pts, (0.005, 0.010), segs=8, mat_idx=idx["cyan"])
        add_chunky_sneaker(bm_lo, lx + side * 0.018, -0.018, -side * 0.12, idx["offwhite"], idx["obsidian"], idx["cyan"])

    finalize_mesh("HypeMC_LowerBody", bm_lo, mat_list, parent=root, smooth=True, subsurf_levels=0, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.96m)
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.96), parent=root)
    bm_up = bmesh.new()
    # Graphic off-white inner tee draping cleanly over pants waistband (zero Z-fighting!)
    add_lofted_tube(
        bm_up,
        [
            ((0, 0, -0.02), 0.178, 0.126),
            ((0, 0, 0.08), 0.180, 0.128),
            ((0, -0.004, 0.28), 0.186, 0.130),
            ((0, 0, 0.45), 0.156, 0.110),
            ((0, 0, 0.49), 0.072, 0.066),
        ],
        segs=20, mat_idx=idx["offwhite"], squircle=0.90,
    )
    # Oversized cropped matte-navy streetwear bomber jacket (open front showing tee & chain!)
    for side in (-1.0, 1.0):
        add_rounded_box(
            bm_up, (0.155, 0.268, 0.375), (side * 0.124, 0.006, 0.278),
            rot_euler=(0.0, side * 0.03, 0.0), bevel=0.028, bevel_segs=2, mat_idx=idx["navy"],
        )
        # Rounded deltoid shoulder cap bridging seamlessly into sleeves
        add_uv_sphere(bm_up, 0.074, 14, 10, center=(side * 0.200, 0.0, 0.405), mat_idx=idx["navy"])
        # Bomber front pocket welt
        add_rounded_box(
            bm_up, (0.022, 0.022, 0.095), (side * 0.120, -0.128, 0.182),
            rot_euler=(0, side * 0.24, 0), bevel=0.005, bevel_segs=1, mat_idx=idx["obsidian"],
        )
    # Back jacket bridge
    add_rounded_box(bm_up, (0.28, 0.095, 0.37), (0.0, 0.094, 0.278), bevel=0.022, bevel_segs=2, mat_idx=idx["navy"])
    # Ribbed bomber collar & flush cropped waist hem
    add_torus(bm_up, 0.088, 0.018, 22, 8, center=(0, 0.004, 0.468), scale=(1.1, 0.96, 1.0), mat_idx=idx["obsidian"])
    add_torus(bm_up, 0.194, 0.016, 24, 8, center=(0, 0.006, 0.098), scale=(1.03, 0.70, 1.0), mat_idx=idx["obsidian"])
    # Graphic cyan chest emblem on inner tee
    add_rounded_box(bm_up, (0.096, 0.014, 0.042), (0.0, -0.132, 0.312), bevel=0.004, bevel_segs=1, mat_idx=idx["cyan"])
    # Chunky silver chain necklace
    chain_pts = []
    for k in range(19):
        a = -math.pi * 0.75 + (math.pi * 1.5) * (k / 18)
        cx = math.sin(a) * 0.088
        ff = max(0.0, math.cos(a))
        cz = 0.468 - 0.125 * (ff ** 1.3)
        cy = -0.134 * ff - 0.02 * (1.0 - ff)
        chain_pts.append((cx, cy, cz))
    add_tube_along_path(bm_up, chain_pts, 0.0065, segs=8, mat_idx=idx["chrome"])
    # Neck extending cleanly deep into torso & head!
    add_lofted_tube(bm_up, [((0, 0, 0.44), 0.056, 0.054), ((0, 0, 0.59), 0.048, 0.046)], segs=16, mat_idx=idx["skin_light"])

    finalize_mesh("HypeMC_Torso", bm_up, mat_list, parent=upper, smooth=True, subsurf_levels=0)

    # HeadPivot (Z = 0.54 local -> 1.50 world; head top ~ 1.79m!)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.54), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.115
    add_stylized_head(bm_hd, hcz, idx["skin_light"], idx["hair_dark"], feminine=False)
    # Textured fade / wolf-cut hair with sweeping layered locks
    add_uv_sphere(bm_hd, 0.118, 18, 14, center=(0, 0.014, hcz + 0.032), scale=(1.04, 1.04, 0.92), mat_idx=idx["hair_dark"])
    wolf_locks = [
        ([(-0.02, 0.02, hcz + 0.12), (-0.04, -0.09, hcz + 0.12), (-0.06, -0.13, hcz + 0.05)], [0.068, 0.056, 0.020], [0.044, 0.034, 0.014]),
        ([(0.02, 0.02, hcz + 0.12), (0.05, -0.09, hcz + 0.11), (0.07, -0.13, hcz + 0.04)], [0.072, 0.058, 0.022], [0.046, 0.036, 0.014]),
        ([(0.00, 0.04, hcz + 0.13), (0.01, 0.01, hcz + 0.17), (0.03, -0.07, hcz + 0.14)], [0.075, 0.064, 0.024], [0.048, 0.038, 0.016]),
        ([(-0.08, 0.04, hcz + 0.08), (-0.12, 0.06, hcz - 0.01), (-0.11, 0.08, hcz - 0.11)], [0.056, 0.046, 0.018], [0.036, 0.028, 0.012]),
        ([(0.08, 0.04, hcz + 0.08), (0.12, 0.06, hcz - 0.01), (0.11, 0.08, hcz - 0.11)], [0.056, 0.046, 0.018], [0.036, 0.028, 0.012]),
        ([(0.00, 0.08, hcz + 0.04), (0.00, 0.12, hcz - 0.05), (0.00, 0.12, hcz - 0.14)], [0.088, 0.072, 0.026], [0.048, 0.038, 0.016]),
    ]
    for pts, ws, ds in wolf_locks:
        add_hair_lock(bm_hd, pts, ws, ds, samples=6, mat_idx=idx["hair_dark"])
    # Sleek Chrome Festival Shades!
    add_rounded_box(bm_hd, (0.168, 0.024, 0.036), (0.0, -0.114, hcz + 0.002), bevel=0.008, bevel_segs=2, mat_idx=idx["chrome"])
    add_rounded_box(bm_hd, (0.174, 0.018, 0.010), (0.0, -0.110, hcz + 0.016), bevel=0.003, bevel_segs=1, mat_idx=idx["obsidian"])
    for s in (-1.0, 1.0):
        add_tube_along_path(bm_hd, [(s * 0.084, -0.106, hcz + 0.012), (s * 0.116, -0.025, hcz + 0.012), (s * 0.112, 0.028, hcz - 0.002)], 0.005, segs=6, mat_idx=idx["obsidian"])
    finalize_mesh("HypeMC_Head", bm_hd, mat_list, parent=head, smooth=True, subsurf_levels=0)

    # ArmLPivot (Left hype arm raised gesturing to crowd!)
    arm_l = create_empty("ArmLPivot", (-0.215, 0.0, 0.41), parent=upper)
    bm_al = bmesh.new()
    pts_l = [(0.0, 0.0, 0.0), (-0.08, -0.08, -0.14), (-0.11, -0.22, -0.06), (-0.10, -0.32, 0.08)]
    add_tube_along_path(bm_al, pts_l[:3], [0.068, 0.064, 0.056], segs=12, mat_idx=idx["navy"])
    add_tube_along_path(bm_al, pts_l[2:], [0.052, 0.044], segs=12, mat_idx=idx["navy"])
    add_torus(bm_al, 0.046, 0.009, 14, 6, center=pts_l[-1], rot_mat=Vector((0, 0, 1)).rotation_difference((Vector(pts_l[-1]) - Vector(pts_l[-2])).normalized()).to_matrix(), mat_idx=idx["obsidian"])
    add_hand(bm_al, pts_l[-1], (Vector(pts_l[-1]) - Vector(pts_l[-2])), -1.0, idx["skin_light"])
    finalize_mesh("HypeMC_ArmL", bm_al, mat_list, parent=arm_l, smooth=True)

    # ArmRPivot (Right arm holding detailed Wireless Festival Microphone with Glowing Cyan Ring!)
    arm_r = create_empty("ArmRPivot", (0.215, 0.0, 0.41), parent=upper)
    bm_ar = bmesh.new()
    pts_r = [(0.0, 0.0, 0.0), (0.06, -0.10, -0.16), (-0.02, -0.26, -0.10), (-0.09, -0.34, 0.04)]
    add_tube_along_path(bm_ar, pts_r[:3], [0.068, 0.064, 0.056], segs=12, mat_idx=idx["navy"])
    add_tube_along_path(bm_ar, pts_r[2:], [0.052, 0.044], segs=12, mat_idx=idx["navy"])
    r_dir = (Vector(pts_r[-1]) - Vector(pts_r[-2])).normalized()
    add_torus(bm_ar, 0.046, 0.009, 14, 6, center=pts_r[-1], rot_mat=Vector((0, 0, 1)).rotation_difference(r_dir).to_matrix(), mat_idx=idx["obsidian"])
    add_hand(bm_ar, pts_r[-1], r_dir, 1.0, idx["skin_light"])

    # Detailed Wireless Festival Microphone in Right Hand!
    mic_c = Vector(pts_r[-1]) + r_dir * 0.036
    mic_axis = Vector((-0.38, 0.45, 0.80)).normalized()
    mic_rot = Vector((0, 0, 1)).rotation_difference(mic_axis).to_matrix()
    add_lofted_tube(
        bm_ar,
        [
            (mic_c - mic_axis * 0.095, 0.014, 0.014, mic_rot),
            (mic_c - mic_axis * 0.020, 0.017, 0.017, mic_rot),
            (mic_c + mic_axis * 0.075, 0.021, 0.021, mic_rot),
        ],
        segs=14, mat_idx=idx["obsidian"],
    )
    # Glowing Cyan Wireless Status Ring on Mic Handle!
    add_torus(bm_ar, 0.021, 0.0045, 16, 8, center=mic_c + mic_axis * 0.058, rot_mat=mic_rot, mat_idx=idx["cyan"])
    # Chrome Mesh Microphone Capsule Grille
    add_uv_sphere(bm_ar, 0.030, 14, 10, center=mic_c + mic_axis * 0.102, scale=(1.0, 1.0, 1.08), mat_idx=idx["chrome"])
    add_torus(bm_ar, 0.030, 0.0035, 16, 6, center=mic_c + mic_axis * 0.102, rot_mat=mic_rot, mat_idx=idx["obsidian"])

    finalize_mesh("HypeMC_ArmR", bm_ar, mat_list, parent=arm_r, smooth=True)
    return root


# ---------------------------------------------------------------------------
# 2. Crew_DancerA (H ~ 1.72m): Twin-Buns + Neon Cyan Cyber-Visor + Cropped Jersey + Pleated Skirt + Platform Boots
# ---------------------------------------------------------------------------
def build_dancer_a(mat_list, idx):
    root = create_empty("Crew_DancerA", (0.0, 0.0, 0.0))

    # LowerBody: Platform boots + sculpted legs + cargo thigh straps + pleated streetwear skirt
    bm_lo = bmesh.new()
    for side in (-1.0, 1.0):
        lx = side * 0.092
        add_chunky_sneaker(bm_lo, lx + side * 0.014, -0.016, -side * 0.10, idx["obsidian"], idx["obsidian"], idx["cyan"], boot_height=0.14)
        # Sculpted legs tucked cleanly deep inside chunky platform boots & up into skirt!
        add_lofted_tube(
            bm_lo,
            [
                ((lx + side * 0.014, 0.0, 0.22), 0.048, 0.048),
                ((lx + side * 0.012, 0.0, 0.32), 0.052, 0.052),
                ((lx + side * 0.008, -0.005, 0.48), 0.056, 0.058),
                ((lx + side * 0.004, -0.003, 0.68), 0.068, 0.068),
                ((lx - side * 0.008, 0.0, 0.88), 0.072, 0.072),
            ],
            segs=16, mat_idx=idx["skin_fair"],
        )
        # Trendy tech thigh garter strap + mini buckle
        add_torus(bm_lo, 0.068, 0.008, 18, 6, center=(lx + side * 0.004, -0.003, 0.62), mat_idx=idx["obsidian"])
        add_rounded_box(bm_lo, (0.014, 0.022, 0.022), (lx + side * 0.072, -0.003, 0.62), bevel=0.003, bevel_segs=1, mat_idx=idx["chrome"])

    # Pleated streetwear mini-skirt (Z = 0.62 .. 0.96)
    skirt_rings = []
    for rz, rx, ry, wave_amp in ((0.62, 0.200, 0.150, 0.012), (0.76, 0.178, 0.132, 0.009), (0.91, 0.148, 0.108, 0.003), (0.96, 0.142, 0.102, 0.0)):
        ring = []
        for i in range(28):
            a = (2.0 * math.pi * i) / 28
            pleat = wave_amp * math.sin(a * 14.0)
            ring.append(bm_lo.verts.new(Vector((math.cos(a) * (rx + pleat), math.sin(a) * (ry + pleat), rz))))
        skirt_rings.append(ring)
    for r_i in range(len(skirt_rings) - 1):
        r0, r1 = skirt_rings[r_i], skirt_rings[r_i + 1]
        for i in range(28):
            ni = (i + 1) % 28
            f = bm_lo.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = idx["obsidian"]
    f_sk_top = bm_lo.faces.new(skirt_rings[-1])
    f_sk_top.material_index = idx["obsidian"]
    f_sk_bot = bm_lo.faces.new(list(reversed(skirt_rings[0])))
    f_sk_bot.material_index = idx["obsidian"]
    # Snug skirt utility belt + flush cyan hem trim
    add_torus(bm_lo, 0.144, 0.011, 24, 8, center=(0, 0, 0.945), scale=(1.0, 0.72, 1.15), mat_idx=idx["chrome"])
    add_torus(bm_lo, 0.194, 0.007, 26, 6, center=(0, 0, 0.635), scale=(1.0, 0.76, 1.0), mat_idx=idx["cyan"])

    finalize_mesh("DancerA_LowerBody", bm_lo, mat_list, parent=root, smooth=True, subsurf_levels=0, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.94m)
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.94), parent=root)
    bm_up = bmesh.new()
    # Fair East Asian midriff seamlessly bridging deep inside skirt & cropped jersey!
    add_lofted_tube(bm_up, [((0, 0, -0.05), 0.132, 0.094), ((0, 0, 0.05), 0.126, 0.090), ((0, 0, 0.16), 0.132, 0.094)], segs=18, mat_idx=idx["skin_fair"])
    # Cropped trendy coral-pink & off-white streetwear mesh jersey
    add_lofted_tube(
        bm_up,
        [
            ((0, -0.004, 0.11), 0.146, 0.104),
            ((0, -0.012, 0.24), 0.166, 0.122),
            ((0, -0.006, 0.36), 0.160, 0.108),
            ((0, 0.0, 0.43), 0.132, 0.090),
            ((0, 0.0, 0.45), 0.068, 0.060),
        ],
        segs=20, mat_idx=idx["coral"], squircle=0.92,
    )
    # Rounded jersey shoulder caps bridging smoothly into sleeves
    for s in (-1.0, 1.0):
        add_uv_sphere(bm_up, 0.056, 12, 10, center=(s * 0.162, 0.0, 0.375), mat_idx=idx["coral"])
    # Snug flush off-white cropped hem rib
    add_torus(bm_up, 0.145, 0.011, 24, 8, center=(0, -0.004, 0.114), scale=(1.0, 0.72, 1.0), mat_idx=idx["offwhite"])
    # Criss-cross black tech chest harness straps + silver buckle
    for s in (-1.0, 1.0):
        add_tube_along_path(bm_up, [(s * 0.115, -0.088, 0.40), (s * 0.035, -0.126, 0.25), (-s * 0.095, -0.108, 0.12)], (0.011, 0.005), segs=6, mat_idx=idx["obsidian"])
    add_rounded_box(bm_up, (0.036, 0.014, 0.032), (0, -0.128, 0.24), bevel=0.004, bevel_segs=1, mat_idx=idx["chrome"])
    # Neck extending cleanly deep into torso & head!
    add_lofted_tube(bm_up, [((0, 0, 0.40), 0.048, 0.046), ((0, 0, 0.56), 0.042, 0.040)], segs=16, mat_idx=idx["skin_fair"])

    finalize_mesh("DancerA_Torso", bm_up, mat_list, parent=upper, smooth=True, subsurf_levels=0)

    # HeadPivot (Z = 0.50 local -> 1.44 world; twin buns reach ~1.72m!)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.50), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.112
    add_stylized_head(bm_hd, hcz, idx["skin_fair"], idx["hair_dark"], feminine=True)
    # Sculpted Twin-Buns + Wispy Bangs!
    add_uv_sphere(bm_hd, 0.118, 18, 14, center=(0, 0.012, hcz + 0.022), scale=(1.03, 1.02, 0.94), mat_idx=idx["hair_dark"])
    for s in (-1.0, 1.0):
        bun_c = (s * 0.112, 0.018, hcz + 0.115)
        add_uv_sphere(bm_hd, 0.062, 16, 12, center=bun_c, scale=(1.0, 0.96, 1.04), mat_idx=idx["hair_dark"])
        bun_rot = Vector((0, 0, 1)).rotation_difference(Vector((s * 0.65, 0.12, 0.75)).normalized()).to_matrix()
        add_torus(bm_hd, 0.042, 0.008, 16, 6, center=(s * 0.088, 0.014, hcz + 0.088), rot_mat=bun_rot, mat_idx=idx["cyan"])
        add_hair_lock(bm_hd, [(s * 0.03, -0.02, hcz + 0.12), (s * 0.08, -0.10, hcz + 0.08), (s * 0.10, -0.10, hcz - 0.04)], [0.056, 0.044, 0.014], [0.038, 0.028, 0.010], samples=6, mat_idx=idx["hair_dark"])
    add_hair_lock(bm_hd, [(0.0, -0.02, hcz + 0.12), (0.0, -0.11, hcz + 0.09), (0.0, -0.12, hcz + 0.035)], [0.072, 0.058, 0.018], [0.040, 0.030, 0.012], samples=6, mat_idx=idx["hair_dark"])
    add_torus(bm_hd, 0.112, 0.016, 20, 8, center=(0.0, -0.012, hcz + 0.004), rot_mat=Euler((0, 0, math.pi), "XYZ").to_matrix(), scale=(1.02, 1.05, 1.35), arc=math.pi * 0.72, cap_ends=True, mat_idx=idx["cyan"])
    finalize_mesh("DancerA_Head", bm_hd, mat_list, parent=head, smooth=True, subsurf_levels=0)

    # Dynamic Dancing Arms with Glowing Cyan LED Wristbands! (Pivot cleanly inside shoulder cap!)
    for side, name, pts in (
        (-1.0, "ArmL", [(0, 0, 0), (-0.10, -0.06, -0.06), (-0.17, -0.14, 0.08), (-0.15, -0.20, 0.24)]),
        (1.0, "ArmR", [(0, 0, 0), (0.09, -0.08, -0.10), (0.15, -0.18, -0.04), (0.09, -0.26, 0.08)]),
    ):
        piv = create_empty(f"{name}Pivot", (side * 0.164, 0.0, 0.375), parent=upper)
        bm_a = bmesh.new()
        add_tube_along_path(bm_a, pts[:2], [0.054, 0.046], segs=14, mat_idx=idx["coral"])
        add_tube_along_path(bm_a, pts[1:], [0.036, 0.031, 0.026], segs=14, mat_idx=idx["skin_fair"])
        adir = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
        add_torus(bm_a, 0.032, 0.009, 16, 8, center=Vector(pts[-1]) - adir * 0.032, rot_mat=Vector((0, 0, 1)).rotation_difference(adir).to_matrix(), mat_idx=idx["cyan"])
        add_hand(bm_a, pts[-1], adir, side, idx["skin_fair"])
        finalize_mesh(f"DancerA_{name}", bm_a, mat_list, parent=piv, smooth=True)

    return root


# ---------------------------------------------------------------------------
# 3. Crew_DancerB (H ~ 1.77m): Layered Wolf-Cut + Varsity Bomber + Crossbody Chest Bag + Baggy Cargos
# ---------------------------------------------------------------------------
def build_dancer_b(mat_list, idx):
    root = create_empty("Crew_DancerB", (0.0, 0.0, 0.0))

    # LowerBody: Baggy navy cargos + side pockets + high-top off-white/coral sneakers
    bm_lo = bmesh.new()
    add_lofted_tube(bm_lo, [((0, 0, 0.78), 0.172, 0.120), ((0, 0, 0.90), 0.174, 0.122), ((0, 0, 1.01), 0.160, 0.112)], segs=18, mat_idx=idx["navy"], squircle=0.90)
    for side in (-1.0, 1.0):
        lx = side * 0.096
        add_lofted_tube(
            bm_lo,
            [
                ((lx + side * 0.015, 0.0, 0.130), 0.062, 0.062),
                ((lx + side * 0.014, -0.008, 0.360), 0.098, 0.094),
                ((lx + side * 0.010, -0.012, 0.560), 0.098, 0.096),
                ((lx + side * 0.004, -0.004, 0.780), 0.096, 0.094),
                ((lx - side * 0.012, 0.0, 0.900), 0.090, 0.090),
            ],
            segs=18, mat_idx=idx["navy"],
        )
        add_rounded_box(bm_lo, (0.042, 0.102, 0.148), (lx + side * 0.098, -0.006, 0.620), bevel=0.008, bevel_segs=1, mat_idx=idx["obsidian"])
        add_chunky_sneaker(bm_lo, lx + side * 0.016, -0.018, -side * 0.12, idx["offwhite"], idx["obsidian"], idx["coral"], boot_height=0.04)

    finalize_mesh("DancerB_LowerBody", bm_lo, mat_list, parent=root, smooth=True, subsurf_levels=0, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.95m): Oversized varsity jacket (obsidian body + off-white contrast sleeves) + Crossbody Sling Bag!
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.95), parent=root)
    bm_up = bmesh.new()
    add_lofted_tube(
        bm_up,
        [
            ((0, 0, -0.02), 0.184, 0.128),
            ((0, -0.004, 0.20), 0.202, 0.138),
            ((0, -0.004, 0.36), 0.206, 0.138),
            ((0, 0, 0.45), 0.172, 0.114),
            ((0, 0, 0.48), 0.078, 0.070),
        ],
        segs=20, mat_idx=idx["obsidian"], squircle=0.88,
    )
    # Rounded off-white varsity shoulder caps bridging seamlessly into sleeves!
    for s in (-1.0, 1.0):
        add_uv_sphere(bm_up, 0.070, 14, 10, center=(s * 0.198, 0.0, 0.402), mat_idx=idx["offwhite"])
    # Snug Varsity ribbed collar & hem with coral stripe
    add_torus(bm_up, 0.082, 0.016, 22, 8, center=(0, 0, 0.468), scale=(1.08, 0.96, 1.0), mat_idx=idx["offwhite"])
    add_torus(bm_up, 0.186, 0.016, 24, 8, center=(0, 0, 0.004), scale=(1.02, 0.72, 1.0), mat_idx=idx["offwhite"])
    add_torus(bm_up, 0.192, 0.007, 24, 6, center=(0, 0, 0.004), scale=(1.02, 0.72, 1.0), mat_idx=idx["coral"])
    # Diagonal Crossbody Chest Sling Bag + Chrome Buckle cleanly resting ON TOP of front chest!
    strap_pts = [(-0.145, -0.088, 0.440), (-0.030, -0.152, 0.285), (0.095, -0.148, 0.120), (0.180, -0.068, 0.035)]
    add_tube_along_path(bm_up, strap_pts, (0.018, 0.007), segs=8, mat_idx=idx["offwhite"])
    add_rounded_box(bm_up, (0.125, 0.048, 0.088), (-0.025, -0.160, 0.280), rot_euler=(0.06, 0.0, -0.58), bevel=0.012, bevel_segs=2, mat_idx=idx["navy"])
    add_rounded_box(bm_up, (0.042, 0.018, 0.022), (0.052, -0.158, 0.192), rot_euler=(0.0, 0.0, -0.58), bevel=0.004, bevel_segs=1, mat_idx=idx["chrome"])
    add_rounded_box(bm_up, (0.052, 0.010, 0.014), (-0.025, -0.186, 0.288), rot_euler=(0.06, 0.0, -0.58), bevel=0.003, bevel_segs=1, mat_idx=idx["cyan"])
    # Neck extending cleanly deep into torso & head!
    add_lofted_tube(bm_up, [((0, 0, 0.43), 0.054, 0.052), ((0, 0, 0.58), 0.046, 0.044)], segs=16, mat_idx=idx["skin_fair"])

    finalize_mesh("DancerB_Torso", bm_up, mat_list, parent=upper, smooth=True, subsurf_levels=0)

    # HeadPivot (Z = 0.53 local -> 1.48 world; frosted silver-tipped wolf-cut reaches ~1.77m!)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.53), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.114
    add_stylized_head(bm_hd, hcz, idx["skin_fair"], idx["hair_dark"], feminine=False)
    add_uv_sphere(bm_hd, 0.118, 18, 14, center=(0, 0.012, hcz + 0.028), scale=(1.04, 1.04, 0.94), mat_idx=idx["hair_silver"])
    for pts, ws, ds in (
        ([(0.0, 0.02, hcz + 0.13), (-0.05, -0.09, hcz + 0.11), (-0.08, -0.13, hcz + 0.03)], [0.070, 0.056, 0.018], [0.046, 0.034, 0.012]),
        ([(0.0, 0.02, hcz + 0.13), (0.05, -0.09, hcz + 0.11), (0.08, -0.13, hcz + 0.03)], [0.070, 0.056, 0.018], [0.046, 0.034, 0.012]),
        ([(-0.08, 0.04, hcz + 0.08), (-0.12, 0.05, hcz - 0.02), (-0.11, 0.06, hcz - 0.12)], [0.058, 0.046, 0.018], [0.038, 0.030, 0.012]),
        ([(0.08, 0.04, hcz + 0.08), (0.12, 0.05, hcz - 0.02), (0.11, 0.06, hcz - 0.12)], [0.058, 0.046, 0.018], [0.038, 0.030, 0.012]),
        ([(0.00, 0.08, hcz + 0.06), (0.00, 0.13, hcz - 0.04), (0.00, 0.13, hcz - 0.14)], [0.092, 0.076, 0.026], [0.050, 0.040, 0.016]),
    ):
        add_hair_lock(bm_hd, pts, ws, ds, samples=6, mat_idx=idx["hair_silver"])
    finalize_mesh("DancerB_Head", bm_hd, mat_list, parent=head, smooth=True, subsurf_levels=0)

    # Varsity Off-White Contrast Sleeves + Glowing Wristbands!
    for side, name, pts in (
        (-1.0, "ArmL", [(0, 0, 0), (-0.09, -0.09, -0.14), (-0.13, -0.22, -0.05), (-0.08, -0.32, 0.08)]),
        (1.0, "ArmR", [(0, 0, 0), (0.10, -0.07, -0.12), (0.16, -0.16, 0.02), (0.14, -0.22, 0.18)]),
    ):
        piv = create_empty(f"{name}Pivot", (side * 0.198, 0.0, 0.402), parent=upper)
        bm_a = bmesh.new()
        add_tube_along_path(bm_a, pts[:3], [0.066, 0.062, 0.052], segs=12, mat_idx=idx["offwhite"])
        add_tube_along_path(bm_a, pts[2:], [0.048, 0.040], segs=12, mat_idx=idx["offwhite"])
        adir = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
        add_torus(bm_a, 0.042, 0.009, 14, 6, center=Vector(pts[-1]) - adir * 0.022, rot_mat=Vector((0, 0, 1)).rotation_difference(adir).to_matrix(), mat_idx=idx["cyan"])
        add_hand(bm_a, pts[-1], adir, side, idx["skin_fair"])
        finalize_mesh(f"DancerB_{name}", bm_a, mat_list, parent=piv, smooth=True)

    return root


# ---------------------------------------------------------------------------
# 4. Crew_Videographer (H ~ 1.76m): Cuffed Beanie + Utility Vest + Hoodie + 3-Axis Cinema Gimbal + Red REC LED!
# ---------------------------------------------------------------------------
def build_videographer(mat_list, idx):
    root = create_empty("Crew_Videographer", (0.0, 0.0, 0.0))

    # LowerBody: Tapered obsidian cargo pants + rugged dark/offwhite sneakers
    bm_lo = bmesh.new()
    add_lofted_tube(bm_lo, [((0, 0, 0.78), 0.170, 0.120), ((0, 0, 0.90), 0.174, 0.122), ((0, 0, 1.01), 0.160, 0.112)], segs=18, mat_idx=idx["obsidian"], squircle=0.90)
    for side in (-1.0, 1.0):
        lx = side * 0.096
        add_lofted_tube(
            bm_lo,
            [
                ((lx + side * 0.014, 0.0, 0.110), 0.060, 0.060),
                ((lx + side * 0.012, -0.006, 0.350), 0.088, 0.086),
                ((lx + side * 0.008, -0.010, 0.560), 0.094, 0.092),
                ((lx + side * 0.004, -0.004, 0.780), 0.096, 0.094),
                ((lx - side * 0.012, 0.0, 0.900), 0.090, 0.090),
            ],
            segs=18, mat_idx=idx["obsidian"],
        )
        add_rounded_box(bm_lo, (0.040, 0.100, 0.142), (lx + side * 0.092, -0.006, 0.620), bevel=0.008, bevel_segs=1, mat_idx=idx["navy"])
        add_chunky_sneaker(bm_lo, lx + side * 0.016, -0.018, -side * 0.10, idx["obsidian"], idx["offwhite"], idx["cyan"])

    finalize_mesh("Videographer_LowerBody", bm_lo, mat_list, parent=root, smooth=True, subsurf_levels=0, clamp_min_z=0.0)

    # UpperBodyPivot (Z = 0.95m): Matte hoodie + Multi-pocket Utility Tech Vest + Draped Rear Hood!
    upper = create_empty("UpperBodyPivot", (0.0, 0.0, 0.95), parent=root)
    bm_up = bmesh.new()
    add_lofted_tube(
        bm_up,
        [
            ((0, 0, -0.04), 0.174, 0.122),
            ((0, -0.002, 0.22), 0.188, 0.130),
            ((0, 0, 0.44), 0.164, 0.112),
            ((0, 0, 0.48), 0.074, 0.068),
        ],
        segs=20, mat_idx=idx["obsidian"], squircle=0.90,
    )
    add_torus(bm_up, 0.105, 0.036, 22, 10, center=(0.0, 0.055, 0.435), rot_mat=Euler((0.45, 0, 0), "XYZ").to_matrix(), scale=(1.15, 0.95, 0.90), mat_idx=idx["obsidian"])
    for s in (-1.0, 1.0):
        add_rounded_box(bm_up, (0.145, 0.258, 0.365), (s * 0.104, 0.004, 0.255), bevel=0.018, bevel_segs=2, mat_idx=idx["navy"])
        add_uv_sphere(bm_up, 0.066, 12, 10, center=(s * 0.195, 0.0, 0.400), mat_idx=idx["obsidian"])
        add_rounded_box(bm_up, (0.088, 0.036, 0.082), (s * 0.098, -0.136, 0.320), bevel=0.006, bevel_segs=1, mat_idx=idx["obsidian"])
        add_rounded_box(bm_up, (0.096, 0.042, 0.102), (s * 0.102, -0.138, 0.155), bevel=0.007, bevel_segs=1, mat_idx=idx["obsidian"])
        add_rounded_box(bm_up, (0.024, 0.014, 0.022), (s * 0.098, -0.156, 0.368), bevel=0.003, bevel_segs=1, mat_idx=idx["chrome"])
    add_rounded_box(bm_up, (0.072, 0.018, 0.026), (0.0, -0.138, 0.235), bevel=0.004, bevel_segs=1, mat_idx=idx["chrome"])
    # Neck extending cleanly deep into torso & head!
    add_lofted_tube(bm_up, [((0, 0, 0.43), 0.054, 0.052), ((0, 0, 0.58), 0.046, 0.044)], segs=16, mat_idx=idx["skin_tan"])

    finalize_mesh("Videographer_Torso", bm_up, mat_list, parent=upper, smooth=True, subsurf_levels=0)

    # HeadPivot (Z = 0.53 local -> 1.48 world; cuffed knit beanie reaches ~1.76m!)
    head = create_empty("HeadPivot", (0.0, 0.0, 0.53), parent=upper)
    bm_hd = bmesh.new()
    hcz = 0.114
    add_stylized_head(bm_hd, hcz, idx["skin_tan"], idx["hair_dark"], feminine=False)
    add_uv_sphere(bm_hd, 0.122, 20, 14, center=(0, 0.008, hcz + 0.044), scale=(1.02, 1.04, 1.02), mat_idx=idx["obsidian"])
    add_torus(bm_hd, 0.114, 0.024, 24, 10, center=(0, 0.004, hcz + 0.042), rot_mat=Euler((-0.18, 0, 0), "XYZ").to_matrix(), scale=(1.02, 1.06, 1.25), mat_idx=idx["navy"])
    add_rounded_box(bm_hd, (0.032, 0.012, 0.018), (0.052, -0.126, hcz + 0.050), rot_euler=(-0.18, 0, -0.40), bevel=0.002, bevel_segs=1, mat_idx=idx["coral"])
    finalize_mesh("Videographer_Head", bm_hd, mat_list, parent=head, smooth=True, subsurf_levels=0)

    # Both Arms holding Detailed 3-Axis Matte-Black Cinema Gimbal + Lens Hood + Glowing Red REC Tally LED!
    arm_l = create_empty("ArmLPivot", (-0.205, 0.0, 0.40), parent=upper)
    bm_al = bmesh.new()
    pts_l = [(0, 0, 0), (-0.06, -0.12, -0.15), (-0.02, -0.28, -0.14), (0.09, -0.38, -0.06)]
    add_tube_along_path(bm_al, pts_l, [0.060, 0.054, 0.046, 0.038], segs=12, mat_idx=idx["obsidian"])
    add_hand(bm_al, pts_l[-1], (Vector(pts_l[-1]) - Vector(pts_l[-2])), -1.0, idx["skin_tan"])
    finalize_mesh("Videographer_ArmL", bm_al, mat_list, parent=arm_l, smooth=True)

    arm_r = create_empty("ArmRPivot", (0.205, 0.0, 0.40), parent=upper)
    bm_ar = bmesh.new()
    pts_r = [(0, 0, 0), (0.06, -0.12, -0.15), (0.02, -0.28, -0.14), (-0.09, -0.38, -0.06)]
    add_tube_along_path(bm_ar, pts_r, [0.060, 0.054, 0.046, 0.038], segs=12, mat_idx=idx["obsidian"])
    add_hand(bm_ar, pts_r[-1], (Vector(pts_r[-1]) - Vector(pts_r[-2])), 1.0, idx["skin_tan"])

    # Detailed 3-Axis Cinema Gimbal + Camera Body + Matte Box Lens Hood + Glowing Red REC LED!
    # Centered cleanly between both hands (ArmRPivot is at X = +0.205, so body center is local X = -0.205!)
    gc = Vector((-0.205, -0.425, -0.055))
    # Dual-grip ergonomic gimbal crossbar & side handles
    add_tube_along_path(bm_ar, [gc + Vector((-0.13, 0, -0.05)), gc + Vector((-0.13, 0, 0.06)), gc + Vector((0.13, 0, 0.06)), gc + Vector((0.13, 0, -0.05))], 0.014, segs=10, mat_idx=idx["obsidian"])
    # Central vertical gimbal battery grip
    add_lofted_tube(bm_ar, [(gc + Vector((0, 0.02, -0.13)), 0.018, 0.020), (gc + Vector((0, 0.02, 0.06)), 0.020, 0.022)], segs=12, mat_idx=idx["obsidian"])
    # 3-Axis Brushless Gimbal L-Arm & Motor Drums (chrome + obsidian)
    add_tube_along_path(bm_ar, [gc + Vector((0, 0.02, 0.06)), gc + Vector((0, 0.09, 0.10)), gc + Vector((0.08, 0.09, 0.16)), gc + Vector((0.08, 0.0, 0.16))], 0.011, segs=8, mat_idx=idx["chrome"])
    for m_pos in (gc + Vector((0, 0.02, 0.06)), gc + Vector((0, 0.09, 0.10)), gc + Vector((0.08, 0.0, 0.16))):
        add_uv_sphere(bm_ar, 0.020, 10, 8, center=m_pos, mat_idx=idx["obsidian"])
    # Cinema Camera Body (matte black) + Top Monitor Screen
    cam_c = gc + Vector((0.0, 0.0, 0.16))
    add_rounded_box(bm_ar, (0.118, 0.108, 0.088), cam_c, bevel=0.008, bevel_segs=2, mat_idx=idx["obsidian"])
    # Top field monitor
    add_rounded_box(bm_ar, (0.096, 0.016, 0.056), cam_c + Vector((0.0, 0.032, 0.072)), rot_euler=(-0.25, 0, 0), bevel=0.004, bevel_segs=1, mat_idx=idx["obsidian"])
    add_rounded_box(bm_ar, (0.082, 0.006, 0.044), cam_c + Vector((0.0, 0.040, 0.072)), rot_euler=(-0.25, 0, 0), bevel=0.002, bevel_segs=1, mat_idx=idx["cyan"])
    # Cinema Prime Lens Barrel + Chrome Focus Gear Ring + Flared Matte-Box Lens Hood!
    lens_rot = Euler((math.pi * 0.5, 0, 0), "XYZ").to_matrix()
    add_lofted_tube(
        bm_ar,
        [
            (cam_c + Vector((0, -0.052, 0)), 0.036, 0.036, lens_rot),
            (cam_c + Vector((0, -0.118, 0)), 0.038, 0.038, lens_rot),
        ],
        segs=16, mat_idx=idx["obsidian"],
    )
    add_torus(bm_ar, 0.039, 0.004, 18, 6, center=cam_c + Vector((0, -0.088, 0)), rot_mat=lens_rot, mat_idx=idx["chrome"])
    # Flared rectangular Cinema Matte Box Lens Hood
    add_rounded_box(bm_ar, (0.112, 0.054, 0.082), cam_c + Vector((0, -0.142, 0)), bevel=0.006, bevel_segs=1, mat_idx=idx["obsidian"])
    # Prominent Glowing Red REC Tally LED on front-top of camera!
    add_uv_sphere(bm_ar, 0.011, 10, 8, center=cam_c + Vector((-0.042, -0.058, 0.034)), mat_idx=idx["red_rec"])
    add_rounded_box(bm_ar, (0.022, 0.010, 0.010), cam_c + Vector((0.0, -0.156, 0.044)), bevel=0.002, bevel_segs=1, mat_idx=idx["red_rec"])

    finalize_mesh("Videographer_ArmR", bm_ar, mat_list, parent=arm_r, smooth=True)
    return root


# ---------------------------------------------------------------------------
# Stats, Lineup Studio Preview Render & Export
# ---------------------------------------------------------------------------
def compute_character_stats(root):
    bpy.context.view_layer.update()
    min_g = Vector((1e9, 1e9, 1e9))
    max_g = Vector((-1e9, -1e9, -1e9))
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
                min_g.x, min_g.y, min_g.z = min(min_g.x, gp.x), min(min_g.y, gp.y), min(min_g.z, gp.z)
                max_g.x, max_g.y, max_g.z = max(max_g.x, gp.x), max(max_g.y, gp.y), max(max_g.z, gp.z)
        for c in o.children:
            walk(c)

    walk(root)
    return min_g, max_g, tris


def render_crew_lineup(roots, filepath):
    # Temporarily line up the 4 crew characters cleanly side-by-side for studio QA render!
    offsets = [-1.65, -0.55, 0.55, 1.65]
    for r, ox in zip(roots, offsets):
        r.location = Vector((ox, 0.0, 0.0))

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("CrewStudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = srgb_to_linear(0x162238)
        bg.inputs[1].default_value = 0.72

    temp_objs = []

    def add_light(name, energy, color_hex, loc, target, size=3.2):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.color = srgb_to_linear(color_hex)[:3]
        ld.size = size
        lo = bpy.data.objects.new(name=name, object_data=ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
        temp_objs.append(lo)

    add_light("KeyLight", 320.0, 0xFFF8F0, (2.6, -4.4, 3.4), (0, 0, 1.0), size=3.6)
    add_light("FillLight", 160.0, 0xE6F2FF, (-3.2, -3.8, 2.2), (0, 0, 1.0), size=4.0)
    add_light("CyanRim", 210.0, 0x38F8FF, (-3.0, 3.0, 2.8), (0, 0, 1.0), size=3.2)
    add_light("WarmRim", 170.0, 0xFFD08A, (3.2, 3.0, 2.6), (0, 0, 1.0), size=3.2)

    cam_d = bpy.data.cameras.new("CrewCam")
    cam_d.lens = 46
    cam_o = bpy.data.objects.new("CrewCam", cam_d)
    cam_o.location = Vector((0.35, -6.10, 1.22))
    cam_o.rotation_euler = (Vector((0.0, 0.0, 0.92)) - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    temp_objs.append(cam_o)

    scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)

    for o in temp_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    scene.camera = None
    for r in roots:
        r.location = Vector((0.0, 0.0, 0.0))


def main():
    clear_scene()

    # Compact shared PBR palette: EXACTLY 12 clean materials (<= 12 budget!)
    mat_defs = [
        ("skin_fair", make_material("Crew_Skin_FairAsian", 0xF5D8C2, linear_rgba=(0.92, 0.71, 0.56, 1.0), roughness=0.52, emission_strength=0.05)),
        ("skin_light", make_material("Crew_Skin_LightWarm", 0xEAC1A3, linear_rgba=(0.82, 0.54, 0.37, 1.0), roughness=0.54, emission_strength=0.04)),
        ("skin_tan", make_material("Crew_Skin_Tan", 0xC99672, linear_rgba=(0.58, 0.31, 0.17, 1.0), roughness=0.56, emission_strength=0.03)),
        ("hair_dark", make_material("Crew_Hair_Dark", 0x1A1B24, roughness=0.46, metallic=0.04)),
        ("hair_silver", make_material("Crew_Hair_Silver", 0xDCE5F2, roughness=0.38, metallic=0.08, coat_weight=0.18)),
        ("obsidian", make_material("Crew_Fabric_Obsidian", 0x171C27, roughness=0.78, metallic=0.06)),
        ("offwhite", make_material("Crew_Fabric_OffWhite", 0xDCE2EC, roughness=0.62, metallic=0.02)),
        ("navy", make_material("Crew_Fabric_Navy", 0x1D2B48, roughness=0.74, metallic=0.06)),
        ("coral", make_material("Crew_Fabric_Coral", 0xE0587A, roughness=0.58, metallic=0.04)),
        ("chrome", make_material("Crew_Metal_Chrome", 0xDCE4F0, roughness=0.20, metallic=0.92, coat_weight=0.20)),
        ("cyan", make_material("Crew_Glow_Cyan", 0x30F8FF, roughness=0.20, metallic=0.06, emission_hex=0x2CF8FF, emission_strength=1.65)),
        ("red_rec", make_material("Crew_Glow_Red", 0xFF2A44, roughness=0.18, emission_hex=0xFF2240, emission_strength=2.20)),
    ]
    mat_list = [m for _, m in mat_defs]
    idx = {k: i for i, (k, _) in enumerate(mat_defs)}

    roots = [
        build_hype_mc(mat_list, idx),
        build_dancer_a(mat_list, idx),
        build_dancer_b(mat_list, idx),
        build_videographer(mat_list, idx),
    ]

    # Save .blend and export .glb with all 4 named root empties cleanly at origin (0,0,0)!
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
    )

    # Render side-by-side studio lineup preview
    render_crew_lineup(roots, PREVIEW_OUT)

    file_kb = os.path.getsize(GLB_OUT) / 1024.0
    print("\n================ STAGE CREW KIT V2 EXPORT REPORT ================")
    print(f"BLEND     : {BLEND_OUT}")
    print(f"GLB       : {GLB_OUT} ({file_kb:.1f} KB / {file_kb/1024.0:.2f} MB)")
    print(f"MATERIALS : {len(bpy.data.materials)} (budget <= 12)")
    total_tris = 0
    for r in roots:
        mn, mx, tr = compute_character_stats(r)
        total_tris += tr
        print(f"  - {r.name:18s}: {tr:6,d} tris | H={mx.y - mn.y:.3f}m | Y=[{mn.y:.4f}, {mx.y:.4f}]")
    print(f"TOTAL TRIS: {total_tris:,}")
    print("=================================================================\n")


if __name__ == "__main__":
    main()
