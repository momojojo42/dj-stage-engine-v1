"""
RANDOM.JO — Wave 2B Blender 5.3 High-Fashion Sculpting & glTF Export Pipeline
Script 1: build_randomjo_dj.py (V3 — Concept Sheet Option B Dead-Ringer Edition)

Upgrades the RANDOM.JO "DJ OPTION B — FROST WHITE" Hero Female East Asian DJ Avatar:
  - Fair, luminous warm-ivory Chinese / East Asian skin (DJ_Skin, #F7D9C2)
  - Sleek designer-vinyl head with crisp V-chin, subtle cheekbones, cute sculpted nose tip,
    and slender chic neck matching Concept Sheet Option B proportions
  - Iconic cool, confident half-lidded designer-vinyl eyes (horizontal heavy upper eyelids,
    clean matte eyeliner, glossy dark obsidian irises with single minimal specular catchlight
    + subtle cyan lower rim, minimal cool neutral mouth — zero anime clutter / zero pink lipstick)
  - Crisp, angular, beveled neo-low-poly faceted Frost-White 5-point radial star-hair
    + chunky geometric layered bangs resting just above the cool eyes + 2 metallic cyan clips
  - High-fashion draped baggy charcoal streetwear cargo pants (tailored waist + cobra belt,
    sculpted knee pleats & diagonal shin drape folds, bunched elastic cuffs over sneaker collars,
    beveled 3D bellows cargo pockets)
  - Iconic oversized chunky designer platform sneakers (split-arch chunky platform outsole with
    distinct heel block + curved midfoot arch cutout + upturned cyan toe bumper, matte off-white
    sculptural upper, bold dark midfoot velcro strap, plush padded collar, flush at Z = 0.000)

Outputs:
  - blender/scenes/randomjo_dj_hero.blend
  - public/assets/models/randomjo_dj_hero.glb
  - blender/previews/preview_randomjo_dj_v3.png (4-panel studio turnaround + face & shoes close-ups)

Coordinate & Pivot Conventions (100% preserved for HeroDj.ts & 1.65m DJ Booth):
  - Blender space: X right, -Y front (facing audience), +Z up, feet flush on Z = 0.000
  - glTF Y-up exported space (export_yup=True): faces +Z, feet flush on Y = 0.000
  - Pivots: LowerBody, UpperBodyPivot (Z=1.620), HeadPivot, ArmLPivot, ArmRPivot
  - Clean materials: DJ_Hair, DJ_Top, DJ_Accent, DJ_Skin + HeroDj.ts compatible slot names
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
BLEND_OUT = os.path.join(BLENDER_DIR, "scenes", "randomjo_dj_hero.blend")
GLB_OUT = os.path.join(PROJECT_ROOT, "public", "assets", "models", "randomjo_dj_hero.glb")
PREVIEW_OUT = os.path.join(BLENDER_DIR, "previews", "preview_randomjo_dj_v3.png")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)


# ---------------------------------------------------------------------------
# Scene & PBR Material Helpers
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
    coat_roughness: float = 0.15,
    specular_ior: float = 0.5,
    linear_rgba=None,
):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    base_col = linear_rgba if linear_rgba is not None else srgb_to_linear(hex_color)
    bsdf.inputs["Base Color"].default_value = base_col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular_ior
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
    obj.empty_display_size = 0.12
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
    """Recalculates outward normals, applies optional subsurf cleanly, links to scene."""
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
        elif min_v > clamp_min_z and min_v - clamp_min_z < 0.01:
            shift = min_v - clamp_min_z
            for v in bm2.verts:
                v.co.z -= shift
    bm2.to_mesh(obj.data)
    bm2.free()

    obj.data.polygons.foreach_set("use_smooth", [smooth] * len(obj.data.polygons))
    obj.data.update()
    return obj


# ---------------------------------------------------------------------------
# Procedural BMesh Sculpting Primitives
# ---------------------------------------------------------------------------
def add_lofted_tube(
    bm: bmesh.types.BMesh,
    rings,
    segs: int = 16,
    cap_start: bool = True,
    cap_end: bool = True,
    mat_idx: int = 0,
    squircle: float = 1.0,
):
    created_rings = []
    for item in rings:
        center = Vector(item[0])
        rx = item[1]
        ry = item[2]
        rot = item[3] if len(item) > 3 and item[3] is not None else Matrix.Identity(3)
        if isinstance(rot, Euler):
            rot = rot.to_matrix()
        elif hasattr(rot, "to_matrix"):
            rot = rot.to_matrix()
        ring_verts = []
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            ca, sa = math.cos(a), math.sin(a)
            if squircle != 1.0:
                ca = math.copysign(abs(ca) ** squircle, ca)
                sa = math.copysign(abs(sa) ** squircle, sa)
            local_pt = Vector((ca * rx, sa * ry, 0.0))
            ring_verts.append(bm.verts.new(center + (rot @ local_pt)))
        created_rings.append(ring_verts)

    for r_idx in range(len(created_rings) - 1):
        r0 = created_rings[r_idx]
        r1 = created_rings[r_idx + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx

    if cap_start and created_rings:
        f = bm.faces.new(list(reversed(created_rings[0])))
        f.material_index = mat_idx
    if cap_end and created_rings:
        f = bm.faces.new(created_rings[-1])
        f.material_index = mat_idx
    return created_rings


def add_tube_along_path(
    bm: bmesh.types.BMesh,
    pts,
    radii,
    segs: int = 12,
    cap_start: bool = True,
    cap_end: bool = True,
    mat_idx: int = 0,
):
    """Lofts a smooth tube along a 3D polyline with parallel-transport frames."""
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
            rot_q = prev_t.rotation_difference(t)
            u = (rot_q @ prev_u)
            u = (u - t * u.dot(t)).normalized()
        v = t.cross(u).normalized()
        rot = Matrix((u, v, t)).transposed()
        prev_t = t
        prev_u = u

        r = radii[idx] if isinstance(radii, (list, tuple)) else radii
        if isinstance(r, (list, tuple)):
            rx, ry = r[0], r[1]
        else:
            rx, ry = r, r
        rings.append((p, rx, ry, rot))

    return add_lofted_tube(bm, rings, segs=segs, cap_start=cap_start, cap_end=cap_end, mat_idx=mat_idx)


def add_rounded_box(
    bm: bmesh.types.BMesh,
    size,
    center=(0, 0, 0),
    rot_euler=(0, 0, 0),
    bevel: float = 0.008,
    bevel_segs: int = 2,
    mat_idx: int = 0,
):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)), verts=verts)

    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bev_ret = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel,
            offset_type="OFFSET",
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        verts = [v for v in (set(verts) | set(bev_ret["verts"])) if v.is_valid]
        for f in bev_ret["faces"]:
            if f.is_valid:
                f.material_index = mat_idx

    xform = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=xform, verts=verts)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx


def add_torus(
    bm: bmesh.types.BMesh,
    major_r: float,
    minor_r: float,
    major_segs: int = 24,
    minor_segs: int = 10,
    center=(0, 0, 0),
    rot_mat=None,
    scale=(1.0, 1.0, 1.0),
    arc: float = 2.0 * math.pi,
    cap_ends: bool = False,
    mat_idx: int = 0,
):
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
        r0 = rings[i]
        r1 = rings[(i + 1) % len(rings)]
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            f = bm.faces.new((r0[j], r1[j], r1[nj], r0[nj]))
            f.material_index = mat_idx

    if not closed and cap_ends:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f0.material_index = mat_idx
        f1 = bm.faces.new(rings[-1])
        f1.material_index = mat_idx


def add_uv_sphere(
    bm: bmesh.types.BMesh,
    radius: float,
    u_segs: int = 16,
    v_segs: int = 12,
    center=(0, 0, 0),
    scale=(1.0, 1.0, 1.0),
    rot_euler=(0, 0, 0),
    mat_idx: int = 0,
):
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


def add_faceted_star_spike(
    bm: bmesh.types.BMesh,
    base_pt,
    mid_pt,
    tip_pt,
    w_base: float,
    w_mid: float,
    w_tip: float,
    d_base: float,
    d_mid: float,
    d_tip: float,
    roll_rad: float = 0.0,
    bevel_amt: float = 0.008,
    mat_idx: int = 0,
):
    """
    Sculpts a crisp, chiseled neo-low-poly faceted geometric star-hair spike (Concept Sheet Option B!).
    Uses a bold 6-point crystal-hex cross-section with flat-faceted planes and tight chamfered bevels
    so studio & club rim lights split cleanly across sculptural geometric planes.
    """
    p0 = Vector(base_pt)
    p1 = Vector(mid_pt)
    p2 = Vector(tip_pt)
    axis = (p2 - p0).normalized()
    ref = Vector((0.0, -1.0, 0.0)) if abs(axis.y) < 0.88 else Vector((0.0, 0.0, 1.0))
    u = ref.cross(axis).normalized()
    if abs(roll_rad) > 1e-5:
        u = (Matrix.Rotation(roll_rad, 3, axis) @ u).normalized()
    v = axis.cross(u).normalized()

    # 6-point architectural crystal-prism profile (sharp side ridges + crisp front/back diamond faces)
    profile = [
        (1.00, 0.00),
        (0.46, 0.92),
        (-0.46, 0.92),
        (-1.00, 0.00),
        (-0.46, -0.88),
        (0.46, -0.88),
    ]

    stations = [
        (p0, w_base * 0.5, d_base * 0.5),
        (p1, w_mid * 0.5, d_mid * 0.5),
        (p2, w_tip * 0.5, d_tip * 0.5),
    ]

    spike_verts = []
    rings = []
    for pos, hw, hd in stations:
        ring = []
        for px, py in profile:
            vv = bm.verts.new(pos + u * (px * hw) + v * (py * hd))
            ring.append(vv)
            spike_verts.append(vv)
        rings.append(ring)

    # Slightly chiseled blunt apex cap matching Concept Sheet Option B's bold architectural star tips
    tip_cap_c = p2 + axis * (w_tip * 0.24)
    tip_ring = []
    for px, py in profile:
        vv = bm.verts.new(tip_cap_c + u * (px * w_tip * 0.14) + v * (py * d_tip * 0.14))
        tip_ring.append(vv)
        spike_verts.append(vv)
    rings.append(tip_ring)

    spike_faces = []
    for r_i in range(len(rings) - 1):
        r0 = rings[r_i]
        r1 = rings[r_i + 1]
        for i in range(6):
            ni = (i + 1) % 6
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx
            spike_faces.append(f)

    f_base = bm.faces.new(list(reversed(rings[0])))
    f_base.material_index = mat_idx
    spike_faces.append(f_base)
    f_tip = bm.faces.new(rings[-1])
    f_tip.material_index = mat_idx
    spike_faces.append(f_tip)

    if bevel_amt > 0.0:
        edges = list({e for f in spike_faces for e in f.edges})
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel_amt,
            offset_type="OFFSET",
            segments=1,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        for f in bev["faces"]:
            if f.is_valid:
                f.material_index = mat_idx


def add_faceted_bang_wedge(
    bm: bmesh.types.BMesh,
    ctrl_pts,
    widths,
    depths,
    roll_rad: float = 0.0,
    samples: int = 5,
    bevel_amt: float = 0.0045,
    mat_idx: int = 0,
):
    """
    Sculpts a bold, crisp-faceted neo-low-poly geometric bang wedge (Concept Sheet Option B!).
    """
    cps = [Vector(p) for p in ctrl_pts]

    def eval_bezier(t):
        pts = list(cps)
        while len(pts) > 1:
            pts = [pts[i].lerp(pts[i + 1], t) for i in range(len(pts) - 1)]
        return pts[0]

    def interp_list(vals, t):
        pos = t * (len(vals) - 1)
        i0 = min(len(vals) - 2, int(pos))
        frac = pos - i0
        return vals[i0] * (1.0 - frac) + vals[i0 + 1] * frac

    # Crisp 6-point architectural bevel-ridge wedge profile
    profile = [
        (1.00, -0.10),
        (0.45, 0.85),
        (0.00, 1.00),
        (-0.45, 0.85),
        (-1.00, -0.10),
        (0.00, -0.75),
    ]

    path = [eval_bezier(k / samples) for k in range(samples + 1)]
    rings = []
    prev_t = None
    prev_u = None

    for k in range(samples + 1):
        t_param = k / samples
        p = path[k]
        if k == 0:
            tang = (path[1] - path[0]).normalized()
        elif k == samples:
            tang = (path[-1] - path[-2]).normalized()
        else:
            tang = ((path[k + 1] - p).normalized() + (p - path[k - 1]).normalized()).normalized()

        if prev_u is None:
            ref = Vector((0.0, -1.0, 0.0)) if abs(tang.y) < 0.90 else Vector((1.0, 0.0, 0.0))
            u = ref.cross(tang).normalized()
            if abs(roll_rad) > 1e-5:
                u = (Matrix.Rotation(roll_rad, 3, tang) @ u).normalized()
        else:
            q = prev_t.rotation_difference(tang)
            u = (q @ prev_u)
            u = (u - tang * u.dot(tang)).normalized()
        v = tang.cross(u).normalized()
        prev_t = tang
        prev_u = u

        w = interp_list(widths, t_param) * 0.5
        d = interp_list(depths, t_param) * 0.5
        ring = [bm.verts.new(p + u * (px * w) + v * (py * d)) for px, py in profile]
        rings.append(ring)

    wedge_faces = []
    for r_i in range(len(rings) - 1):
        r0 = rings[r_i]
        r1 = rings[r_i + 1]
        for i in range(6):
            ni = (i + 1) % 6
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx
            wedge_faces.append(f)

    f_base = bm.faces.new(list(reversed(rings[0])))
    f_base.material_index = mat_idx
    wedge_faces.append(f_base)

    tip_tang = (path[-1] - path[-2]).normalized()
    tip_apex = bm.verts.new(path[-1] + tip_tang * (widths[-1] * 0.42 + 0.010))
    last_r = rings[-1]
    for i in range(6):
        ni = (i + 1) % 6
        ft = bm.faces.new((last_r[i], last_r[ni], tip_apex))
        ft.material_index = mat_idx
        wedge_faces.append(ft)

    if bevel_amt > 0.0:
        edges = list({e for f in wedge_faces for e in f.edges})
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel_amt,
            offset_type="OFFSET",
            segments=1,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        for f in bev["faces"]:
            if f.is_valid:
                f.material_index = mat_idx


def add_sculpted_platform_sole(
    bm: bmesh.types.BMesh,
    foot_x: float,
    foot_y: float,
    toe_yaw: float,
    mat_cyan: int = 1,
    mat_white: int = 0,
):
    """
    Constructs ONE continuous, architectural Concept Sheet Option A × B chunky split-arch
    platform sole (lower electric-cyan outsole strictly flush at Z = 0.000 + upper matte
    off-white chunky midsole directly fused on top — ZERO bulbous marshmallow spheres!).
    """
    foot_rot = Euler((0.0, 0.0, toe_yaw), "XYZ").to_matrix()

    def fpt(lx, ly, lz):
        return Vector((foot_x, foot_y, 0.0)) + (foot_rot @ Vector((lx, ly, lz)))

    # 13 lengthwise stations from Heel (+Y) to Upturned Toe (-Y):
    # (ly, half_w_bot, half_w_top, z_bot, z_seam, z_top)
    # Heel flat on Z=0.000 (ly=+0.15..+0.04), sculpted arch cutout Z=0.032 (ly=+0.01..-0.05),
    # Forefoot flat on Z=0.000 (ly=-0.08..-0.21), smooth upturned cyan toe bumper (ly=-0.24..-0.275)!
    stations = [
        (+0.162, 0.058, 0.056, 0.008, 0.052, 0.126),  # 0: rounded rear heel edge
        (+0.135, 0.098, 0.095, 0.000, 0.044, 0.124),  # 1: heel rear contact (FLUSH Z=0)
        (+0.085, 0.110, 0.106, 0.000, 0.042, 0.122),  # 2: wide chunky heel block (FLUSH Z=0)
        (+0.038, 0.104, 0.100, 0.000, 0.042, 0.118),  # 3: front of heel block (FLUSH Z=0)
        (+0.008, 0.094, 0.092, 0.028, 0.058, 0.116),  # 4: arch cutout rise
        (-0.022, 0.090, 0.090, 0.034, 0.062, 0.114),  # 5: peak of split-arch cutout!
        (-0.052, 0.096, 0.095, 0.026, 0.056, 0.112),  # 6: arch drop into forefoot
        (-0.085, 0.114, 0.110, 0.000, 0.040, 0.110),  # 7: rear forefoot contact (FLUSH Z=0)
        (-0.145, 0.122, 0.116, 0.000, 0.038, 0.108),  # 8: widest chunky forefoot (FLUSH Z=0)
        (-0.200, 0.116, 0.110, 0.000, 0.040, 0.108),  # 9: front forefoot contact (FLUSH Z=0)
        (-0.238, 0.096, 0.090, 0.012, 0.052, 0.112),  # 10: upturned toe sweep
        (-0.264, 0.064, 0.058, 0.030, 0.072, 0.116),  # 11: chunky rounded cyan toe bumper
        (-0.276, 0.026, 0.022, 0.048, 0.084, 0.114),  # 12: front toe cap apex
    ]

    # Build 2 fused architectural bands per cross-section:
    # Band 0 (Cyan Outsole): z_bot -> z_seam (with crisp beveled lower & seam shoulders)
    # Band 1 (White Midsole): z_seam -> z_top (with crisp beveled upper shoulder)
    def build_band(band_specs, mat_idx):
        # Cross-section loop around X-Z plane at each ly station (10 points CCW looking from -Y)
        # Points: bottom-right, lower-bevel-right, upper-bevel-right, top-right, top-center,
        #         top-left, upper-bevel-left, lower-bevel-left, bottom-left, bottom-center
        rings = []
        for ly, wb, wt, z0, z1 in band_specs:
            h = max(0.008, z1 - z0)
            bev_z = min(0.008, h * 0.22)
            bev_x = 0.008
            w_mid = max(wb, wt) + 0.004
            pts_2d = [
                (0.0, z0),
                (max(0.006, wb - bev_x), z0),
                (w_mid, z0 + bev_z),
                (w_mid, z1 - bev_z),
                (max(0.006, wt - bev_x), z1),
                (0.0, z1),
                (-max(0.006, wt - bev_x), z1),
                (-w_mid, z1 - bev_z),
                (-w_mid, z0 + bev_z),
                (-max(0.006, wb - bev_x), z0),
            ]
            rings.append([bm.verts.new(fpt(px, ly, pz)) for (px, pz) in pts_2d])

        n_p = 10
        for r_i in range(len(rings) - 1):
            r0 = rings[r_i]
            r1 = rings[r_i + 1]
            for j in range(n_p):
                nj = (j + 1) % n_p
                f = bm.faces.new((r0[j], r0[nj], r1[nj], r1[j]))
                f.material_index = mat_idx

        # Cap rear heel & front toe cleanly
        f_heel = bm.faces.new(list(reversed(rings[0])))
        f_heel.material_index = mat_idx
        f_toe = bm.faces.new(rings[-1])
        f_toe.material_index = mat_idx

    cyan_specs = [(ly, wb, (wb + wt) * 0.5, zb, zs) for (ly, wb, wt, zb, zs, zt) in stations]
    white_specs = [(ly, (wb + wt) * 0.5 + 0.002, wt, zs - 0.003, zt) for (ly, wb, wt, zb, zs, zt) in stations]

    build_band(cyan_specs, mat_cyan)
    build_band(white_specs, mat_white)


# ---------------------------------------------------------------------------
# 1. Grounded Lower Body (Draped Baggy Cargo Pants + Oversized Chunky Split-Arch Platform Sneakers, Z = 0..1.64)
# ---------------------------------------------------------------------------
def build_lower_body(mats):
    lower_root = create_empty("LowerBody", (0.0, 0.0, 0.0))

    # --- 1A. UNIFIED SINGLE-MANIFOLD DRAPED BAGGY WIDE-LEG STREETWEAR CARGO PANTS (ZERO PELVIS SEAM!) ---
    bm_pants = bmesh.new()

    # Single continuous quad-topology trouser block:
    # Waistband (Z=1.645) -> Tailored Seat & Hip (Z=1.285) -> Smooth Crotch Gusset (Z=1.200) -> Wide Draped Cargo Legs (Z=0.220)
    M_HIP = 36
    # (z, y_off, rx, ry, squircle, back_seat_bulge, center_back_dip, front_flat)
    hip_specs = [
        (1.645, 0.000, 0.194, 0.126, 0.88, 0.000, 0.000, 0.006),  # 0: top of structured streetwear waistband
        (1.585, 0.001, 0.204, 0.132, 0.88, 0.003, 0.002, 0.008),  # 1: belt channel waist
        (1.505, 0.004, 0.232, 0.142, 0.86, 0.011, 0.005, 0.011),  # 2: upper hip / back welt pocket yoke
        (1.420, 0.006, 0.258, 0.150, 0.86, 0.016, 0.007, 0.012),  # 3: full hip & relaxed streetwear seat drape
        (1.345, 0.005, 0.274, 0.152, 0.88, 0.012, 0.008, 0.010),  # 4: lower seat smoothly feeding wide thighs
        (1.285, 0.003, 0.280, 0.148, 0.90, 0.006, 0.010, 0.006),  # 5: seamless bifurcation boundary ring
    ]

    hip_rings = []
    for r_idx, (z, y_off, rx, ry, sq, seat_b, cb_dip, f_flat) in enumerate(hip_specs):
        ring = []
        for i in range(M_HIP):
            a = (2.0 * math.pi * i) / M_HIP
            ca, sa = math.cos(a), math.sin(a)
            sq_x = math.copysign(abs(ca) ** sq, ca)
            sq_y = math.copysign(abs(sa) ** sq, sa)
            vx = sq_x * rx
            vy = sq_y * ry + y_off
            vz = z

            # Crisp flat-front trouser tailoring (sa < 0 is front -Y)
            if sa < -0.35 and f_flat > 0.0:
                vy += f_flat * ((-sa - 0.35) / 0.65)

            # Soft relaxed wide-leg streetwear seat drape on back (+Y) with gentle center-back rise seam
            if sa > 0.20 and seat_b > 0.0:
                back_w = (sa - 0.20) / 0.80
                vy += seat_b * back_w * (0.68 + 0.32 * (1.0 - math.exp(-((ca / 0.42) ** 2))))
            if sa > 0.50 and cb_dip > 0.0:
                vy -= cb_dip * ((sa - 0.50) / 0.50) * math.exp(-((ca / 0.22) ** 2))

            # Gentle midline dip on bifurcation boundary ring so crotch arch flows smoothly with zero kink
            if r_idx == len(hip_specs) - 1:
                mid_w = math.exp(-((ca / 0.28) ** 2))
                vz -= 0.018 * mid_w

            ring.append(bm_pants.verts.new(Vector((vx, vy, vz))))
        hip_rings.append(ring)

    # Connect upper hip/waist rings
    for r_idx in range(len(hip_rings) - 1):
        r0 = hip_rings[r_idx]
        r1 = hip_rings[r_idx + 1]
        for i in range(M_HIP):
            ni = (i + 1) % M_HIP
            f = bm_pants.faces.new((r1[i], r1[ni], r0[ni], r0[i]))
            f.material_index = 0
    # Cap waistband top cleanly
    f_waist_cap = bm_pants.faces.new(hip_rings[0])
    f_waist_cap.material_index = 0

    # Smooth 3-column × 8-row relaxed streetwear crotch gusset bridging front-center (idx 27) to back-center (idx 9)
    r_bif = hip_rings[-1]
    K_GUSSET = 7
    g_L = [r_bif[26]]
    g_C = [r_bif[27]]
    g_R = [r_bif[28]]

    p_f_c = r_bif[27].co
    p_b_c = r_bif[9].co
    p_f_r = r_bif[28].co
    p_b_r = r_bif[8].co

    for b in range(1, K_GUSSET + 1):
        t = b / float(K_GUSSET + 1)
        arch = math.sin(t * math.pi)
        yb = p_f_c.y * (1.0 - t) + p_b_c.y * t
        zc = (p_f_c.z * (1.0 - t) + p_b_c.z * t) - 0.068 * (arch ** 0.85)
        zs = (p_f_r.z * (1.0 - t) + p_b_r.z * t) - 0.056 * (arch ** 0.85)
        x_base = p_f_r.x * (1.0 - t) + p_b_r.x * t
        xs = x_base * (1.0 - 0.62 * arch)

        g_L.append(bm_pants.verts.new(Vector((-xs, yb, zs))))
        g_C.append(bm_pants.verts.new(Vector((0.0, yb, zc))))
        g_R.append(bm_pants.verts.new(Vector((xs, yb, zs))))

    g_L.append(r_bif[10])
    g_C.append(r_bif[9])
    g_R.append(r_bif[8])

    for b in range(K_GUSSET + 1):
        f1 = bm_pants.faces.new((g_L[b], g_L[b + 1], g_C[b + 1], g_C[b]))
        f1.material_index = 0
        f2 = bm_pants.faces.new((g_C[b], g_C[b + 1], g_R[b + 1], g_R[b]))
        f2.material_index = 0

    # Extract the two closed 24-vertex leg boundary loops (strictly CCW viewed from +Z, zero twist!)
    right_loop_0 = [r_bif[i % M_HIP] for i in range(28, M_HIP + 9)] + [g_R[b] for b in range(K_GUSSET, 0, -1)]
    left_loop_0 = [r_bif[i] for i in range(10, 27)] + [g_L[b] for b in range(1, K_GUSSET + 1)]
    SEGS_LEG = 24  # 17 outer hip vertices + 7 inner gusset vertices = 24 exact quads per leg!

    # Sculpted wide-leg cargo stations flowing seamlessly from bifurcation down to bunched ankle cuffs (Z = 0.220)
    leg_specs = [
        # (x_abs, y, z, rx, ry, fold_amp, pinch_y)
        (0.144,  0.001, 1.185, 0.140, 0.146, 0.004,  0.000),  # 0: seamless upper-thigh hip/seat drape
        (0.146, -0.005, 1.090, 0.148, 0.146, 0.007,  0.000),  # 1: relaxed baggy upper thigh (cargo pocket zone)
        (0.150, -0.012, 0.990, 0.156, 0.148, 0.009,  0.006),  # 2: relaxed wide mid-thigh
        (0.154, -0.026, 0.895, 0.162, 0.154, 0.013, -0.020),  # 3: upper knee pleat puff!
        (0.158, -0.014, 0.818, 0.140, 0.136, 0.010,  0.018),  # 4: crisp articulated knee crease valley!
        (0.164, -0.028, 0.745, 0.158, 0.152, 0.013, -0.018),  # 5: lower knee pleat overhang!
        (0.172, -0.018, 0.630, 0.160, 0.150, 0.012,  0.008),  # 6: draped mid-calf fold
        (0.180, -0.024, 0.505, 0.172, 0.160, 0.014, -0.016),  # 7: full baggy draped lower calf
        (0.186, -0.014, 0.398, 0.156, 0.148, 0.014,  0.014),  # 8: deep diagonal fabric crease above cuff!
        (0.192, -0.022, 0.318, 0.168, 0.162, 0.016, -0.020),  # 9: bold bunched baggy ankle blouson overhang!
        (0.194, -0.012, 0.262, 0.122, 0.126, 0.008, -0.006),  # 10: gathered elastic cuff swell
        (0.194, -0.006, 0.220, 0.096, 0.104, 0.000,  0.000),  # 11: inside elastic ankle cuff over shoe collar
    ]

    for side, start_loop in ((-1.0, left_loop_0), (1.0, right_loop_0)):
        cx0 = side * leg_specs[0][0]
        cy0 = leg_specs[0][1]
        # Unwrap start_loop polar angles monotonically CCW so quad flow has ZERO twist
        ang0 = []
        for j, v in enumerate(start_loop):
            a = math.atan2(v.co.y - cy0, v.co.x - cx0)
            if j > 0:
                while a < ang0[-1]:
                    a += 2.0 * math.pi
            ang0.append(a)
        ang_u = [ang0[0] + (2.0 * math.pi * j) / SEGS_LEG for j in range(SEGS_LEG)]

        prev_ring = start_loop
        for s_idx, (x_abs, cy, cz, rx, ry, fold_amp, pinch_y) in enumerate(leg_specs):
            cx = side * x_abs
            blend_u = min(1.0, (s_idx + 1) / 3.0)
            cur_ring = []
            for j in range(SEGS_LEG):
                ang = (1.0 - blend_u) * ang0[j] + blend_u * ang_u[j]
                ca, sa = math.cos(ang), math.sin(ang)
                sq_x = math.copysign(abs(ca) ** 0.90, ca)
                sq_y = math.copysign(abs(sa) ** 0.90, sa)
                vx = cx + sq_x * rx
                vy = cy + sq_y * ry
                vz = cz

                # 1. Diagonal draped streetwear folds spiraling cleanly across front & rear shins/knees
                if fold_amp > 0.0:
                    diag_phase = ang * 2.0 + side * (cz * 6.2)
                    ripple = fold_amp * (0.68 * math.sin(diag_phase) + 0.32 * math.cos(ang * 3.0 - side * 0.9))
                    vx += ca * ripple
                    vy += sa * ripple

                # 2. Subtle natural vertical rear-thigh & back-of-knee streetwear fabric drape folds (+Y back)
                if sa > 0.25 and 0 <= s_idx <= 8:
                    back_f = (sa - 0.25) / 0.75
                    rear_crease = 0.0055 * math.sin(cz * 8.5 + side * 0.7) * back_f
                    vy += rear_crease

                # 3. Front knee pleats & stacked ankle blouson gravity droop (sa < 0 is front!)
                if pinch_y != 0.0 and sa < -0.10:
                    front_w = ((-sa - 0.10) / 0.90) ** 1.15
                    vy += pinch_y * front_w
                    if s_idx == 9:
                        vz -= 0.028 * front_w
                    elif s_idx in (3, 5):
                        vz -= 0.014 * front_w

                cur_ring.append(bm_pants.verts.new(Vector((vx, vy, vz))))

            for j in range(SEGS_LEG):
                nj = (j + 1) % SEGS_LEG
                f = bm_pants.faces.new((cur_ring[j], cur_ring[nj], prev_ring[nj], prev_ring[j]))
                f.material_index = 0
            prev_ring = cur_ring

        # Cap bottom ankle cleanly inside cuff
        f_ank = bm_pants.faces.new(list(reversed(prev_ring)))
        f_ank.material_index = 0

    pants_obj = finalize_mesh("CargoPantsMesh", bm_pants, mats["cargo_pant"], parent=lower_root, smooth=True, subsurf_levels=1)

    # Measure exact post-Subsurf rear seat surface Y on CargoPantsMesh so flat back welt pockets hug 100% flush!
    rear_pant_verts = [v.co.copy() for v in pants_obj.data.vertices if v.co.y > 0.04 and 1.25 <= v.co.z <= 1.66]

    def pants_back_y(px, pz):
        dists = [((p.x - px) ** 2 + (p.z - pz) ** 2, p.y) for p in rear_pant_verts]
        dists.sort(key=lambda item: item[0])
        w_sum = 0.0
        y_sum = 0.0
        for d2, py in dists[:8]:
            w = 1.0 / (d2 + 2.0e-5)
            w_sum += w
            y_sum += py * w
        return y_sum / w_sum if w_sum > 0.0 else 0.148

    # --- 1B. Structured Waistband, Utility Belt, Crisp Flat Back Welt Pockets, Ankle Cuffs & Bellows Cargo Pockets ---
    bm_pockets = bmesh.new()
    # Materials order: 0=cargo_pocket, 1=trim_dark, 2=accent_cyan, 3=silver

    # Structured High-Fashion Streetwear Waistband Trim Band (Z = 1.568 .. 1.638)
    add_lofted_tube(
        bm_pockets,
        [
            ((0.0, 0.001, 1.568), 0.209, 0.136),
            ((0.0, 0.001, 1.602), 0.204, 0.133),
            ((0.0, 0.000, 1.638), 0.197, 0.128),
        ],
        segs=28,
        cap_start=False,
        cap_end=False,
        mat_idx=0,
        squircle=0.88,
    )

    # Sleek Matte-Black Utility Belt & Brushed-Silver Cobra Buckle at Tailored Waist (Z = 1.595)
    add_torus(
        bm_pockets,
        major_r=0.202,
        minor_r=0.013,
        major_segs=32,
        minor_segs=10,
        center=(0.0, 0.001, 1.595),
        scale=(1.0, 0.65, 1.32),
        mat_idx=1,
    )
    add_rounded_box(bm_pockets, (0.064, 0.022, 0.042), (0.0, -0.133, 1.595), bevel=0.005, bevel_segs=2, mat_idx=1)
    add_rounded_box(bm_pockets, (0.038, 0.026, 0.026), (0.0, -0.136, 1.595), bevel=0.004, bevel_segs=2, mat_idx=3)
    for b_side in (-1.0, 1.0):
        add_rounded_box(bm_pockets, (0.011, 0.024, 0.016), (b_side * 0.034, -0.134, 1.595), bevel=0.003, bevel_segs=1, mat_idx=3)
    # 5 Tailored Belt Loops (front-L, front-R, back-L, back-R, and center-back streetwear loop!)
    for ang_deg in (-135, -45, 45, 90, 135):
        ar = math.radians(ang_deg)
        bx = math.cos(ar) * 0.204
        by = math.sin(ar) * 0.133
        add_rounded_box(bm_pockets, (0.013, 0.017, 0.052), (bx, by, 1.595), rot_euler=(0, 0, ar), bevel=0.003, bevel_segs=1, mat_idx=0)
    # Tailored front trouser fly placket & subtle slanted hip pocket seam bars (breaks up flat front pelvis!)
    add_rounded_box(bm_pockets, (0.020, 0.010, 0.175), (0.0, -0.134, 1.472), bevel=0.003, bevel_segs=1, mat_idx=0)
    for h_side in (-1.0, 1.0):
        add_rounded_box(
            bm_pockets, (0.014, 0.012, 0.135), (h_side * 0.156, -0.104, 1.480),
            rot_euler=(0.06, -h_side * 0.30, -h_side * 0.45), bevel=0.003, bevel_segs=1, mat_idx=1,
        )

    # CRISP TAILORED BACK YOKE SEAM & FLAT STREETWEAR BACK WELT POCKETS (Rear Booth Showcase Detail!)
    yoke_pts = []
    for k in range(13):
        u = -1.0 + 2.0 * (k / 12.0)
        yx = u * 0.205
        yz = 1.538 - 0.016 * (1.0 - u * u)
        yy = pants_back_y(yx, yz) + 0.002
        yoke_pts.append(Vector((yx, yy, yz)))
    add_tube_along_path(bm_pockets, yoke_pts, 0.0038, segs=6, mat_idx=1)

    for b_side in (-1.0, 1.0):
        # Build a curved flat beveled back welt pocket panel conforming strictly to pants_back_y(x, z)!
        cx_p = b_side * 0.110
        z_bot, z_top = 1.384, 1.488
        hw = 0.058
        # Compute local yaw from surface slope dY/dX so pocket hugs seat seamlessly
        y_in = pants_back_y(cx_p - b_side * hw * 0.85, 1.436)
        y_out = pants_back_y(cx_p + b_side * hw * 0.85, 1.436)
        yaw_p = math.atan2(y_out - y_in, b_side * hw * 1.70)
        y_top_c = pants_back_y(cx_p, z_top)
        y_bot_c = pants_back_y(cx_p, z_bot)
        pitch_p = -math.atan2(y_top_c - y_bot_c, z_top - z_bot)
        y_mid = pants_back_y(cx_p, 1.436)

        # Flat beveled streetwear patch pocket body (Mat_CargoPocket)
        add_rounded_box(
            bm_pockets,
            size=(hw * 2.0, 0.016, z_top - z_bot),
            center=(cx_p, y_mid + 0.002, 1.436),
            rot_euler=(pitch_p, 0.0, yaw_p),
            bevel=0.004,
            bevel_segs=2,
            mat_idx=0,
        )
        # Crisp flat horizontal top welt lip / slim techwear pocket flap (Mat_TrimObsidian)
        add_rounded_box(
            bm_pockets,
            size=(hw * 2.08, 0.020, 0.024),
            center=(cx_p, y_top_c + 0.005, z_top - 0.004),
            rot_euler=(pitch_p + 0.06, 0.0, yaw_p),
            bevel=0.004,
            bevel_segs=2,
            mat_idx=1,
        )
        # Subtle brushed-silver micro-snap button centered on back welt lip
        add_uv_sphere(
            bm_pockets,
            0.0065,
            u_segs=10,
            v_segs=8,
            center=(cx_p, y_top_c + 0.014, z_top - 0.004),
            scale=(1.0, 0.45, 1.0),
            mat_idx=3,
        )
        # Refined electric-cyan woven designer tag tucked on outer-right edge of right back pocket!
        if b_side > 0:
            y_tag = pants_back_y(cx_p + hw * 0.92, 1.464)
            add_rounded_box(
                bm_pockets,
                size=(0.022, 0.010, 0.010),
                center=(cx_p + hw * 0.94, y_tag + 0.006, 1.464),
                rot_euler=(pitch_p, 0.0, yaw_p),
                bevel=0.002,
                bevel_segs=1,
                mat_idx=2,
            )
    # Short tailored hanging utility belt tail strap with cyan end-tip on left hip
    add_tube_along_path(
        bm_pockets,
        [(-0.070, -0.128, 1.585), (-0.110, -0.122, 1.500), (-0.128, -0.115, 1.415)],
        [(0.014, 0.0045), (0.014, 0.0045), (0.013, 0.004)],
        segs=8,
        mat_idx=1,
    )
    add_rounded_box(bm_pockets, (0.022, 0.010, 0.015), (-0.128, -0.115, 1.412), rot_euler=(0.05, 0.12, 0.2), bevel=0.003, bevel_segs=1, mat_idx=2)

    for side in (-1.0, 1.0):
        # Bunched ribbed elastic ankle cuff cinching cleanly RIGHT OVER the oversized sneaker collar (Z = 0.21..0.27)!
        ax = side * 0.194
        add_lofted_tube(
            bm_pockets,
            [
                ((ax, -0.008, 0.210), 0.102, 0.110),
                ((ax, -0.008, 0.240), 0.116, 0.122),
                ((ax, -0.008, 0.270), 0.108, 0.116),
            ],
            segs=22,
            cap_start=True,
            cap_end=True,
            mat_idx=1,
        )
        for rib_z in (0.228, 0.252):
            add_torus(
                bm_pockets, major_r=0.112, minor_r=0.009, major_segs=22, minor_segs=8,
                center=(ax, -0.008, rib_z), scale=(1.0, 1.05, 1.0), mat_idx=1,
            )
        add_uv_sphere(bm_pockets, 0.011, u_segs=10, v_segs=8, center=(ax + side * 0.118, -0.010, 0.240), scale=(0.9, 1.2, 1.1), mat_idx=2)

        # Crisp Beveled 3D Bellows Outer-Thigh Cargo Pocket (Concept Sheet Option A & B iconic silhouette!)
        px_base = side * 0.294
        # Main beveled 3D bellows pocket body
        add_rounded_box(
            bm_pockets,
            size=(0.068, 0.172, 0.244),
            center=(px_base, -0.008, 1.040),
            rot_euler=(0.0, side * 0.055, 0.0),
            bevel=0.012,
            bevel_segs=2,
            mat_idx=0,
        )
        # Crisp vertical central bellows pleat ridge
        add_rounded_box(
            bm_pockets,
            size=(0.016, 0.024, 0.190),
            center=(px_base + side * 0.032, -0.008, 1.025),
            rot_euler=(0.0, side * 0.055, 0.0),
            bevel=0.005,
            bevel_segs=2,
            mat_idx=1,
        )
        # Bold angled overhanging top cargo pocket flap (exact Option A & B look!)
        add_rounded_box(
            bm_pockets,
            size=(0.080, 0.184, 0.066),
            center=(px_base + side * 0.010, -0.008, 1.168),
            rot_euler=(0.0, side * 0.15, 0.0),
            bevel=0.010,
            bevel_segs=2,
            mat_idx=1,
        )
        # Twin brushed-silver snap rivets + clean cyan tech pull-tab under flap
        for sy_off in (-0.054, 0.054):
            add_uv_sphere(
                bm_pockets, 0.008, u_segs=10, v_segs=8,
                center=(px_base + side * 0.050, -0.008 + sy_off, 1.155),
                scale=(0.45, 1.0, 1.0), mat_idx=3,
            )
        add_rounded_box(
            bm_pockets,
            size=(0.016, 0.034, 0.038),
            center=(px_base + side * 0.048, -0.008, 1.124),
            bevel=0.004,
            bevel_segs=2,
            mat_idx=2,
        )
        # Sleek brushed-silver D-ring tucked cleanly at front-top pocket edge (zero awkward wing sticking out!)
        dring_rot = Euler((0.0, side * math.pi * 0.5, 0.0), "XYZ").to_matrix()
        add_torus(
            bm_pockets,
            major_r=0.016,
            minor_r=0.0038,
            major_segs=16,
            minor_segs=8,
            center=(px_base + side * 0.030, -0.078, 1.178),
            rot_mat=dring_rot,
            scale=(1.1, 0.85, 1.0),
            mat_idx=3,
        )

    finalize_mesh(
        "CargoPocketsMesh",
        bm_pockets,
        [mats["cargo_pocket"], mats["trim_dark"], mats["accent_cyan"], mats["silver"]],
        parent=lower_root,
        smooth=True,
    )

    # --- 1C. ICONIC OVERSIZED CHUNKY DESIGNER PLATFORM SNEAKERS (Concept Sheet Option A × B, FLUSH AT Z = 0.000!) ---
    bm_sneakers = bmesh.new()
    # Materials: 0=sneaker_white, 1=sneaker_cyan, 2=trim_dark, 3=silver, 4=cyan_glow

    for side in (-1.0, 1.0):
        foot_x = side * 0.198
        foot_y = -0.044
        toe_yaw = -side * 0.165  # confident designer-vinyl outward stance!
        foot_rot = Euler((0.0, 0.0, toe_yaw), "XYZ").to_matrix()

        def fpt(lx, ly, lz):
            return Vector((foot_x, foot_y, 0.0)) + (foot_rot @ Vector((lx, ly, lz)))

        # 1. CONTINUOUS ARCHITECTURAL SPLIT-ARCH CHUNKY PLATFORM SOLE (Cyan Outsole + Off-White Midsole!)
        add_sculpted_platform_sole(bm_sneakers, foot_x, foot_y, toe_yaw, mat_cyan=1, mat_white=0)

        # Subtle glowing cyan heel air-pod inset along outer & inner midsole heel wall
        for pod_side in (-1.0, 1.0):
            add_rounded_box(
                bm_sneakers,
                size=(0.016, 0.062, 0.026),
                center=fpt(pod_side * 0.106, 0.078, 0.084),
                rot_euler=(0.0, 0.0, toe_yaw),
                bevel=0.006,
                bevel_segs=2,
                mat_idx=4,
            )

        # 2. CLEAN SCULPTURAL MATTE OFF-WHITE DESIGNER-VINYL UPPER (Continuous smooth vamp & rounded toe dome!)
        add_uv_sphere(
            bm_sneakers,
            radius=0.108,
            u_segs=22,
            v_segs=14,
            center=fpt(0.0, -0.118, 0.128),
            scale=(1.02, 1.32, 0.72),
            rot_euler=(0.0, 0.0, toe_yaw),
            mat_idx=0,
        )

        # Sculpted sloped ankle collar & heel saddle (tucks cleanly right under bunched cargo ankle cuff at Z=0.23!)
        add_lofted_tube(
            bm_sneakers,
            [
                (fpt(0.0, 0.022, 0.102), 0.106, 0.128, foot_rot),
                (fpt(0.0, 0.028, 0.160), 0.102, 0.116, foot_rot),
                (fpt(0.0, 0.036, 0.214), 0.096, 0.104, foot_rot),
                (fpt(0.0, 0.038, 0.242), 0.094, 0.100, foot_rot),
            ],
            segs=22,
            cap_start=True,
            cap_end=True,
            mat_idx=0,
            squircle=0.88,
        )
        # Plush rolled sneaker collar rim meeting bunched elastic pant cuff cleanly
        add_torus(
            bm_sneakers,
            major_r=0.095,
            minor_r=0.022,
            major_segs=22,
            minor_segs=10,
            center=fpt(0.0, 0.036, 0.238),
            rot_mat=foot_rot,
            scale=(1.02, 1.08, 1.0),
            mat_idx=0,
        )

        # Bold chunky rounded sculptural sneaker tongue rising cleanly in front of ankle cuff
        add_rounded_box(
            bm_sneakers,
            size=(0.122, 0.046, 0.132),
            center=fpt(0.0, -0.048, 0.222),
            rot_euler=(-0.42, 0.0, toe_yaw),
            bevel=0.020,
            bevel_segs=2,
            mat_idx=0,
        )
        # Clean electric-cyan tongue badge
        add_rounded_box(
            bm_sneakers,
            size=(0.056, 0.014, 0.024),
            center=fpt(0.0, -0.078, 0.250),
            rot_euler=(-0.42, 0.0, toe_yaw),
            bevel=0.004,
            bevel_segs=2,
            mat_idx=1,
        )

        # 3. ICONIC WIDE BOLD FLAT-BEVELED DARK-CHARCOAL MIDFOOT VELCRO STRAP (Exact Concept Sheet Option B!)
        # Constructed as a crisp wide architectural arched strap hugging the smooth white vamp dome!
        strap_rings = []
        n_st = 12
        for k in range(n_st + 1):
            u = -1.0 + 2.0 * (k / n_st)
            ang = u * math.pi * 0.48
            sx = math.sin(ang) * 0.114
            sz = 0.120 + math.cos(ang) * 0.092
            sy = -0.104 + 0.012 * (u * u)
            # Radial outward normal in X-Z plane
            nx, nz = math.sin(ang), math.cos(ang)
            t_in = 0.000
            t_out = 0.020
            hw_y = 0.044  # bold wide 8.8cm streetwear velcro strap!
            p_f_in = fpt(sx + nx * t_in, sy - hw_y, sz + nz * t_in)
            p_b_in = fpt(sx + nx * t_in, sy + hw_y, sz + nz * t_in)
            p_b_out = fpt(sx + nx * t_out, sy + hw_y * 0.92, sz + nz * t_out)
            p_f_out = fpt(sx + nx * t_out, sy - hw_y * 0.92, sz + nz * t_out)
            strap_rings.append([bm_sneakers.verts.new(p) for p in (p_f_in, p_b_in, p_b_out, p_f_out)])

        for k in range(n_st):
            r0, r1 = strap_rings[k], strap_rings[k + 1]
            for j in range(4):
                nj = (j + 1) % 4
                f = bm_sneakers.faces.new((r0[j], r0[nj], r1[nj], r1[j]))
                f.material_index = 2
        bm_sneakers.faces.new(list(reversed(strap_rings[0]))).material_index = 2
        bm_sneakers.faces.new(strap_rings[-1]).material_index = 2

        # Electric-cyan outer velcro strap end-tab & subtle brushed-silver inner D-buckle
        add_rounded_box(
            bm_sneakers,
            size=(0.024, 0.062, 0.036),
            center=fpt(side * 0.118, -0.094, 0.138),
            rot_euler=(0.0, side * 0.18, toe_yaw),
            bevel=0.006,
            bevel_segs=2,
            mat_idx=1,
        )
        add_rounded_box(
            bm_sneakers,
            size=(0.014, 0.052, 0.018),
            center=fpt(-side * 0.116, -0.094, 0.138),
            rot_euler=(0.0, -side * 0.18, toe_yaw),
            bevel=0.004,
            bevel_segs=1,
            mat_idx=3,
        )

        # 4. Crisp Heel Stabilizer Counter & Electric-Cyan Heel Pull-Tab
        add_rounded_box(
            bm_sneakers,
            size=(0.148, 0.048, 0.088),
            center=fpt(0.0, 0.138, 0.162),
            rot_euler=(0.08, 0.0, toe_yaw),
            bevel=0.014,
            bevel_segs=2,
            mat_idx=2,
        )
        add_rounded_box(
            bm_sneakers,
            size=(0.044, 0.024, 0.056),
            center=fpt(0.0, 0.148, 0.236),
            rot_euler=(0.28, 0.0, toe_yaw),
            bevel=0.006,
            bevel_segs=2,
            mat_idx=1,
        )

    finalize_mesh(
        "SneakersMesh",
        bm_sneakers,
        [mats["sneaker_white"], mats["sneaker_cyan"], mats["trim_dark"], mats["silver"], mats["cyan_glow"]],
        parent=lower_root,
        smooth=True,
        subsurf_levels=1,
        clamp_min_z=0.0,
    )

    return lower_root


# ---------------------------------------------------------------------------
# 2. Tailored Cropped Summer Festival Streetwear Top + Half-Zip + Double Silver Chain
# ---------------------------------------------------------------------------
def build_seamless_summer_top(upper_pivot, mats):
    """
    Tailored cropped short-sleeve streetwear/techwear summer jersey (DJ_Top #D8DEE8 matte, roughness 0.62)
    with sculpted feminine streetwear silhouette, seamless extruded boxy short sleeves, ribbed collar & hem,
    matte-black front half-zip with silver ring pull, seam piping, and double silver chain necklace + star charm.
    """
    bm = bmesh.new()
    segs = 16

    # Sleeker, chic high-fashion female cropped streetwear silhouette (local to UpperBodyPivot Z = 1.62m)
    stations = [
        (0.052, 0.212, 0.146, 0.000),  # 0: hem tuck
        (0.072, 0.238, 0.164, -0.003), # 1: cropped bottom boxy hem
        (0.168, 0.244, 0.168, -0.006), # 2: sleek mid-torso
        (0.268, 0.262, 0.184, -0.014), # 3: sculpted bust/chest fullness (armhole bottom)
        (0.358, 0.266, 0.174, -0.008), # 4: upper chest / shoulder line
        (0.432, 0.218, 0.138, -0.002), # 5: shoulder top (armhole upper edge)
        (0.460, 0.104, 0.094, 0.000),  # 6: mock-crew neckline
    ]

    rings = []
    for st_idx, (z, rx, ry, y_off) in enumerate(stations):
        ring = []
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            ca, sa = math.cos(a), math.sin(a)
            sq_x = math.copysign(abs(ca) ** 0.90, ca)
            sq_y = math.copysign(abs(sa) ** 0.90, sa)
            # Subtle graceful bust contour on front chest (sa < 0) at station 3
            extra_y = 0.0
            extra_z = 0.0
            if 0.24 < z < 0.33 and sa < -0.25:
                extra_y = -0.014 * ((-sa - 0.25) / 0.75) * (0.75 + 0.25 * math.cos(ca * 2.4))
            # Loose boxy Seoul/Tokyo streetwear cropped-tee back hem overhang (drapes cleanly over cargo waistband!)
            if st_idx in (0, 1, 2) and sa > 0.0:
                back_w = sa ** 1.20
                if st_idx == 0:
                    extra_z = -0.042 * back_w
                    extra_y = 0.012 * back_w
                elif st_idx == 1:
                    extra_z = -0.040 * back_w
                    extra_y = 0.020 * back_w + 0.005 * math.cos(a * 4.0) * back_w
                elif st_idx == 2:
                    extra_y = 0.010 * back_w + 0.0035 * math.cos(a * 4.0) * back_w
            ring.append(bm.verts.new(Vector((sq_x * rx, sq_y * ry + y_off + extra_y, z + extra_z))))
        rings.append(ring)

    right_arm_faces = []
    left_arm_faces = []
    for r_i in range(len(rings) - 1):
        r0 = rings[r_i]
        r1 = rings[r_i + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            if r_i in (3, 4):
                if i in (15, 0):
                    right_arm_faces.append(f)
                elif i in (7, 8):
                    left_arm_faces.append(f)

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    sleeve_meta = {}

    def extrude_boxy_short_sleeve(arm_faces, side_sign: float):
        sleeve_dir = Vector((side_sign * 0.56, -0.34, -0.755)).normalized()
        up_ref = Vector((0.0, 0.0, 1.0))
        u_ax = up_ref.cross(sleeve_dir).normalized()
        v_ax = sleeve_dir.cross(u_ax).normalized()
        start_c = Vector((side_sign * 0.248, -0.010, 0.370))

        step_specs = [
            (0.055, 0.114),
            (0.145, 0.108),
            (0.210, 0.098),
            (0.186, 0.068),
        ]

        cur_faces = arm_faces
        for step_idx, (dist, target_r) in enumerate(step_specs):
            ret = bmesh.ops.extrude_face_region(bm, geom=cur_faces)
            ext_geom = ret["geom"]
            ext_verts = [g for g in ext_geom if isinstance(g, bmesh.types.BMVert)]
            ext_faces = [g for g in ext_geom if isinstance(g, bmesh.types.BMFace)]

            center_v = None
            boundary_verts = []
            for v in ext_verts:
                cap_count = sum(1 for f in v.link_faces if f in ext_faces)
                if cap_count == 4:
                    center_v = v
                else:
                    boundary_verts.append(v)

            ring_center = start_c + sleeve_dir * dist
            for v in boundary_verts:
                rel = v.co - ring_center
                cu = rel.dot(u_ax)
                cv = rel.dot(v_ax)
                ang = math.atan2(cv, cu)
                v.co = ring_center + (u_ax * math.cos(ang) + v_ax * math.sin(ang)) * target_r

            if center_v is not None:
                inward = -0.024 if step_idx == len(step_specs) - 1 else 0.008
                center_v.co = ring_center + sleeve_dir * inward

            cur_faces = ext_faces

        sleeve_meta[side_sign] = {
            "dir": sleeve_dir,
            "cuff_center": start_c + sleeve_dir * 0.194,
            "cuff_radius": 0.078,
            "u_ax": u_ax,
            "v_ax": v_ax,
        }

    extrude_boxy_short_sleeve(right_arm_faces, +1.0)
    extrude_boxy_short_sleeve(left_arm_faces, -1.0)

    top_obj = finalize_mesh(
        "TopMesh",
        bm,
        mats["top_white"],
        parent=upper_pivot,
        smooth=True,
        subsurf_levels=2,
    )

    # Measure ACTUAL post-Subsurf sleeve cuff & surface directly from TopMesh vertices
    top_verts = [v.co.copy() for v in top_obj.data.vertices]
    for side in (-1.0, 1.0):
        sm = sleeve_meta[side]
        s_dir = sm["dir"]
        s_orig = Vector((side * 0.248, -0.010, 0.370))
        sl_verts = [p for p in top_verts if p.x * side > 0.26]
        projs = [(p - s_orig).dot(s_dir) for p in sl_verts]
        max_proj = max(projs)
        cuff_band = [p for p, pr in zip(sl_verts, projs) if pr > max_proj - 0.022]
        cuff_c = sum(cuff_band, Vector((0, 0, 0))) / max(1, len(cuff_band))
        cuff_r = sum(((p - cuff_c) - s_dir * (p - cuff_c).dot(s_dir)).length for p in cuff_band) / max(1, len(cuff_band))
        sm["cuff_center"] = cuff_c
        sm["cuff_radius"] = cuff_r

        mid_proj = max_proj * 0.54
        mid_band = [p for p, pr in zip(sl_verts, projs) if abs(pr - mid_proj) < 0.028]
        mid_c = sum(mid_band, Vector((0, 0, 0))) / max(1, len(mid_band))
        out_n = Vector((side * 0.85, -0.18, 0.48)).normalized()
        out_n = (out_n - s_dir * out_n.dot(s_dir)).normalized()
        max_out = max((p - mid_c).dot(out_n) for p in mid_band)
        sm["patch_pos"] = mid_c + out_n * (max_out - 0.002)
        sm["patch_out_n"] = out_n

    # Helper: measure front chest surface Y at (x, z) on TopMesh so zippers/chains sit 100% flush!
    def top_front_y(qx, qz):
        near = [p.y for p in top_verts if p.y < 0.0 and abs(p.x - qx) < 0.045 and abs(p.z - qz) < 0.032]
        return min(near) if near else -0.165

    def top_back_y(qx, qz):
        near = [p.y for p in top_verts if p.y > 0.0 and abs(p.x - qx) < 0.045 and abs(p.z - qz) < 0.035]
        return max(near) if near else 0.165

    # --- TrimMesh: Ribbed Collar, Curved Drop-Tail Hem Trim, Front Half-Zip, Seam Piping & Back Yoke ---
    bm_trim = bmesh.new()

    # Sleek inner waist bridge tucked strictly inside cropped top & waistband (eliminates exposed rubber-tire waist!)
    add_lofted_tube(
        bm_trim,
        [
            ((0.0, 0.000, -0.018), 0.190, 0.123),
            ((0.0, 0.000,  0.024), 0.192, 0.125),
            ((0.0, 0.000,  0.068), 0.200, 0.132),
        ],
        segs=18,
        cap_start=True,
        cap_end=True,
        mat_idx=0,
    )

    # Tailored curved ribbed hem trim following the exact front crop + loose back drop-tail hem overhang!
    hem_pts = []
    n_hem = 32
    for k in range(n_hem + 1):
        a = (2.0 * math.pi * k) / n_hem
        ca, sa = math.cos(a), math.sin(a)
        sq_x = math.copysign(abs(ca) ** 0.90, ca)
        sq_y = math.copysign(abs(sa) ** 0.90, sa)
        back_w = max(0.0, sa) ** 1.20
        hx = sq_x * 0.228
        hy = sq_y * 0.156 - 0.003 + 0.016 * back_w + 0.004 * math.cos(a * 4.0) * back_w
        hz = 0.068 - 0.038 * back_w
        hem_pts.append(Vector((hx, hy, hz)))
    add_tube_along_path(bm_trim, hem_pts, 0.0085, segs=8, cap_start=False, cap_end=False, mat_idx=0)

    # Crisp back-of-tee tailored streetwear shoulder yoke seam & subtle center-back vertical stitch line (mat_idx=1)
    back_yoke_pts = []
    for k in range(11):
        u = -1.0 + 2.0 * (k / 10.0)
        bx = u * 0.215
        bz = 0.358 - 0.012 * (1.0 - u * u)
        by = top_back_y(bx, bz) + 0.0022
        back_yoke_pts.append(Vector((bx, by, bz)))
    add_tube_along_path(bm_trim, back_yoke_pts, 0.0028, segs=6, mat_idx=1)
    back_mid_pts = []
    for k in range(8):
        bz = 0.055 + k * 0.042
        by = top_back_y(0.0, bz) + 0.0020
        back_mid_pts.append(Vector((0.0, by, bz)))
    add_tube_along_path(bm_trim, back_mid_pts, 0.0024, segs=6, mat_idx=1)

    # Structured ribbed mock-crew collar
    add_lofted_tube(
        bm_trim,
        [
            ((0.0, -0.002, 0.448), 0.104, 0.092),
            ((0.0, -0.002, 0.468), 0.098, 0.088),
            ((0.0, -0.002, 0.484), 0.092, 0.084),
        ],
        segs=24,
        cap_start=True,
        cap_end=True,
        mat_idx=0,
    )
    add_torus(bm_trim, 0.094, 0.012, 24, 8, center=(0.0, -0.002, 0.482), scale=(1.04, 0.94, 1.0), mat_idx=0)

    # Matte-Black Front Half-Zip Placket (following exact chest contour from collar to mid-chest!)
    zip_pts = []
    for k in range(8):
        zz = 0.456 - k * 0.032
        zy = top_front_y(0.0, zz) - 0.004
        zip_pts.append(Vector((0.0, zy, zz)))
    add_tube_along_path(bm_trim, zip_pts, [(0.014, 0.006)] * len(zip_pts), segs=8, mat_idx=0)

    # Subtle tone-on-tone seam piping (mat_idx=1) + sleek diagonal techwear welts (mat_idx=0)!
    for side in (-1.0, 1.0):
        # Fine tailored princess-line seam piping in cool light-grey (never looks like black suspenders!)
        pipe_pts = []
        for k in range(7):
            zz = 0.088 + k * 0.052
            px = side * (0.124 + 0.020 * math.sin(k * 0.45))
            py = top_front_y(px, zz) - 0.0018
            pipe_pts.append(Vector((px, py, zz)))
        add_tube_along_path(bm_trim, pipe_pts, 0.0026, segs=6, mat_idx=1)

        # Diagonal techwear welt accent bars on lower front
        w_y = top_front_y(side * 0.105, 0.155) - 0.004
        add_rounded_box(
            bm_trim,
            size=(0.018, 0.016, 0.096),
            center=(side * 0.106, w_y, 0.154),
            rot_euler=(0.05, side * 0.34, 0.0),
            bevel=0.004,
            bevel_segs=2,
            mat_idx=0,
        )

        # Flush dark ribbed short-sleeve cuff ring
        sm = sleeve_meta[side]
        cuff_rot = Vector((0, 0, 1)).rotation_difference(sm["dir"]).to_matrix()
        add_torus(
            bm_trim,
            major_r=sm["cuff_radius"] * 0.985,
            minor_r=0.011,
            major_segs=22,
            minor_segs=8,
            center=sm["cuff_center"],
            rot_mat=cuff_rot,
            mat_idx=0,
        )

    finalize_mesh("TrimMesh", bm_trim, [mats["trim_dark"], mats["seam_pipe"]], parent=upper_pivot, smooth=True)

    # --- TopHardware: Brushed-Silver Zipper Teeth/Ring Pull + Double Silver Chain Necklace + Star Charm ---
    bm_hw = bmesh.new()

    # Silver zipper slider & iconic circular ring pull hanging cleanly on front half-zip!
    pull_z = 0.270
    pull_y = top_front_y(0.0, pull_z) - 0.011
    add_rounded_box(bm_hw, (0.014, 0.012, 0.024), (0.0, pull_y, pull_z + 0.008), bevel=0.003, bevel_segs=1, mat_idx=0)
    # Crisp circular silver ring pull
    add_torus(
        bm_hw,
        major_r=0.017,
        minor_r=0.0038,
        major_segs=20,
        minor_segs=8,
        center=(0.0, pull_y - 0.004, pull_z - 0.016),
        rot_mat=Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix(),
        mat_idx=0,
    )
    # Fine metallic zipper track ridges above slider
    for k in range(10):
        zz = 0.448 - k * 0.016
        zy = top_front_y(0.0, zz) - 0.009
        add_rounded_box(bm_hw, (0.009, 0.004, 0.006), (0.0, zy, zz), bevel=0.001, bevel_segs=1, mat_idx=0)

    # LAYERED DOUBLE SILVER CHAIN NECKLACE draping cleanly around collar + tiny geometric 4-point star charm!
    for chain_idx, (drop_z, radius_x, link_r) in enumerate(((0.068, 0.098, 0.0042), (0.118, 0.106, 0.0036))):
        chain_pts = []
        n_pts = 26
        for k in range(n_pts + 1):
            ang = -math.pi * 0.85 + (2.0 * math.pi * 0.85) * (k / n_pts)  # wraps from back-left around front to back-right
            # Front is ang = 0 -> (x=0, y=-)
            cx = math.sin(ang) * radius_x
            front_factor = max(0.0, math.cos(ang))
            cz = 0.468 - drop_z * (front_factor ** 1.35)
            if front_factor > 0.15:
                cy = top_front_y(cx, cz) - 0.007 - chain_idx * 0.003
            else:
                cy = -math.cos(ang) * 0.096
            chain_pts.append(Vector((cx, cy, cz)))
        add_tube_along_path(bm_hw, chain_pts, link_r, segs=8, cap_start=True, cap_end=True, mat_idx=0)
        # Subtle metallic chain beads along front curve for rich jewelry sparkle!
        for k in range(4, n_pts - 3, 2):
            add_uv_sphere(bm_hw, link_r * 1.45, u_segs=8, v_segs=6, center=chain_pts[k], mat_idx=0)

    # Tiny Geometric 4-Point Star Charm hanging at bottom center of lower silver chain!
    star_c = Vector((0.0, top_front_y(0.0, 0.336) - 0.014, 0.336))
    # Tiny bail ring
    add_torus(bm_hw, 0.006, 0.0018, 12, 6, center=star_c + Vector((0, 0, 0.014)), mat_idx=0)
    # 4-point diamond star rays
    for ang_deg in (0, 90):
        add_rounded_box(
            bm_hw,
            size=(0.032 if ang_deg == 0 else 0.009, 0.007, 0.009 if ang_deg == 0 else 0.038),
            center=star_c,
            bevel=0.002,
            bevel_segs=1,
            mat_idx=0,
        )
    add_uv_sphere(bm_hw, 0.006, u_segs=10, v_segs=8, center=star_c + Vector((0, -0.003, 0)), scale=(1.0, 0.5, 1.0), mat_idx=1)

    finalize_mesh("TopHardware", bm_hw, [mats["silver"], mats["cyan_glow"]], parent=upper_pivot, smooth=True)

    # --- AccentCyanMesh: Electric-Cyan Tech Chest Badge + Hem Tab + Flush Outer-Sleeve Bars ---
    bm_cyan = bmesh.new()

    # Sleek left-chest geometric electric-cyan streetwear badge (off-center so half-zip & star charm read crisply!)
    bx = 0.088
    bz = 0.336
    by = top_front_y(bx, bz) - 0.005
    add_rounded_box(bm_cyan, (0.068, 0.016, 0.024), (bx, by, bz), rot_euler=(-0.05, 0.0, -0.18), bevel=0.005, bevel_segs=2, mat_idx=0)
    # Secondary micro-bar beneath chest badge
    add_rounded_box(bm_cyan, (0.044, 0.014, 0.010), (bx + 0.008, by + 0.001, bz - 0.022), rot_euler=(-0.05, 0.0, -0.18), bevel=0.003, bevel_segs=1, mat_idx=0)

    # Small electric-cyan hem accent tile on front-right hem
    add_rounded_box(bm_cyan, (0.046, 0.020, 0.032), (0.078, top_front_y(0.078, 0.070) - 0.004, 0.070), bevel=0.004, bevel_segs=2, mat_idx=0)

    # Flush electric-cyan geometric sleeve patches hugging exact measured post-Subsurf sleeve wall!
    for side in (-1.0, 1.0):
        sm = sleeve_meta[side]
        out_n = sm["patch_out_n"]
        patch_pos = sm["patch_pos"]
        y_p = sm["dir"].cross(out_n).normalized()
        p_rot = Matrix((out_n, y_p, sm["dir"])).transposed().to_euler("XYZ")
        add_rounded_box(
            bm_cyan,
            size=(0.016, 0.058, 0.038),
            center=patch_pos,
            rot_euler=p_rot,
            bevel=0.004,
            bevel_segs=2,
            mat_idx=0,
        )

    finalize_mesh("AccentCyanMesh", bm_cyan, mats["accent_cyan"], parent=upper_pivot, smooth=True)
    return top_obj, sleeve_meta


# ---------------------------------------------------------------------------
# 3. Concept Sheet Option B Designer-Vinyl Face (Fair East Asian Skin),
#    Iconic Cool Half-Lidded Eyes, Faceted Geometric Frost-White Star-Hair
#    (+ 2 Metallic Cyan Clips) & Pro DJ Headphones
# ---------------------------------------------------------------------------
def build_head_assembly(upper_pivot, mats):
    # Slender, chic designer-vinyl neck matching Concept Sheet Option B silhouette!
    bm_neck = bmesh.new()
    add_lofted_tube(
        bm_neck,
        [
            ((0.0, 0.000, 0.435), 0.058, 0.054),
            ((0.0, -0.006, 0.495), 0.042, 0.040),
            ((0.0, -0.008, 0.566), 0.044, 0.042),
        ],
        segs=18,
        cap_start=True,
        cap_end=True,
        mat_idx=0,
    )
    finalize_mesh("NeckMesh", bm_neck, mats["skin"], parent=upper_pivot, smooth=True, subsurf_levels=1)

    # HeadPivot at neck top -> World Z = 2.120m; Head center local Z = +0.145 -> World Z = 2.265m!
    head_pivot = create_empty("HeadPivot", (0.0, -0.004, 0.500), parent=upper_pivot)
    head_cz = 0.145

    # --- 3A. Chic Designer-Vinyl Head with Tapered V-Chin, Soft Cheekbones & Cute Sculpted Nose Tip ---
    def deform_head_pt(x, y, z):
        """Deterministic analytical designer-vinyl head shaping (Concept Sheet Option B V-chin proportions!)."""
        # Chic Pop-Mart × Valorant designer head: sleek width, tapered jawline, smooth V-chin (NOT a round egg!)
        x *= 1.015
        y *= 0.96
        z *= 1.02

        # Soft high designer cheekbones (z = -0.025 .. +0.005, x = +-0.085..0.135)
        if y < -0.01:
            cb_dx = (abs(x) - 0.086) / 0.058
            cb_dz = (z - (-0.018)) / 0.042
            cb_r2 = cb_dx * cb_dx + cb_dz * cb_dz
            if cb_r2 < 1.0:
                cheek_lift = 0.011 * ((1.0 - cb_r2) ** 2)
                x += math.copysign(cheek_lift * 0.72, x)
                y -= cheek_lift * 0.80

        # Chic smooth tapered V-line jawline & delicate rounded-V chin (Option B exact silhouette!)
        if z < -0.012:
            t = min(1.0, (-0.012 - z) / 0.155)
            jaw_taper = 1.0 - 0.39 * (t ** 1.44)
            x *= jaw_taper
            y = y * (1.0 - 0.18 * (t ** 1.55)) - 0.011 * t * (1.0 - t)
            if t > 0.60 and abs(x) < 0.062 and y < -0.02:
                c_t = (t - 0.60) / 0.40
                y -= 0.007 * c_t * (1.0 - min(1.0, abs(x) / 0.062))
                z -= 0.006 * (c_t ** 1.35) * (1.0 - min(1.0, abs(x) / 0.062))

        # Cute, crisp designer-vinyl small sculpted nose button & subtle bridge
        if y < -0.10:
            # Fine sleek bridge
            nb_dx = x / 0.015
            nb_dz = (z - (-0.014)) / 0.024
            nb_r2 = nb_dx * nb_dx + nb_dz * nb_dz
            if nb_r2 < 1.0:
                y -= 0.012 * ((1.0 - nb_r2) ** 2)
            # Cute dainty upturned nose tip at z = -0.032
            nt_dx = x / 0.018
            nt_dz = (z - (-0.033)) / 0.015
            nt_r2 = nt_dx * nt_dx + nt_dz * nt_dz
            if nt_r2 < 1.0:
                y -= 0.019 * ((1.0 - nt_r2) ** 2)

        return Vector((x, y, z + head_cz))

    bm_head = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm_head, u_segments=28, v_segments=20, radius=0.162)
    for v in ret["verts"]:
        v.co = deform_head_pt(v.co.x, v.co.y, v.co.z)

    # Subtle ears tucked neatly beneath headphone pads
    for side in (-1.0, 1.0):
        add_uv_sphere(
            bm_head,
            radius=0.030,
            u_segs=12,
            v_segs=10,
            center=(side * 0.156, 0.010, head_cz - 0.010),
            scale=(0.65, 0.85, 1.08),
            mat_idx=0,
        )

    head_obj = finalize_mesh("HeadMesh", bm_head, mats["skin"], parent=head_pivot, smooth=True, subsurf_levels=1)

    # Measure exact smooth front surface Y on post-Subsurf HeadMesh via IDW interpolation
    # (prevents discrete vertex-stepping facets on glossy obsidian eyes!)
    front_head_verts = [v.co.copy() for v in head_obj.data.vertices if v.co.y < -0.04]

    def head_surface_y(px, pz):
        # Smooth inverse-distance-weighted surface height from nearest 8 front vertices
        dists = [((p.x - px) ** 2 + (p.z - pz) ** 2, p.y) for p in front_head_verts]
        dists.sort(key=lambda item: item[0])
        w_sum = 0.0
        y_sum = 0.0
        for d2, py in dists[:8]:
            w = 1.0 / (d2 + 1.5e-5)
            w_sum += w
            y_sum += py * w
        return y_sum / w_sum if w_sum > 0.0 else -0.152

    # --- 3B. ICONIC CONCEPT SHEET OPTION B COOL HALF-LIDDED DESIGNER-VINYL EYES & MINIMAL MOUTH ---
    # ZERO cartoon sparkles, ZERO pink lipstick, ZERO cheek blush stickers!
    # Materials on FaceEyes:
    # 0=eye_white, 1=eye_iris, 2=eye_highlight, 3=skin, 4=lash_dark, 5=eye_cyan_rim, 6=brow_soft, 7=mouth_neutral
    bm_eyes = bmesh.new()

    def add_curved_plate(cx, cz, rx, rz, y_front_off, thickness, segs=26, top_cut=None, bot_cut=None, tilt_rad=0.0, almond=0.0, mat_idx=0):
        front_ring = []
        back_ring = []
        ct, st = math.cos(tilt_rad), math.sin(tilt_rad)
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            ca, sa = math.cos(a), math.sin(a)
            ux = ca * rx
            uz = sa * rz
            if almond > 0.0:
                uz *= (1.0 - almond * (ca * ca) * 0.42)
            if top_cut is not None and uz > top_cut:
                uz = top_cut
            if bot_cut is not None and uz < bot_cut:
                uz = bot_cut
            px = cx + ux * ct - uz * st
            pz = cz + ux * st + uz * ct
            sy = head_surface_y(px, pz)
            front_ring.append(bm_eyes.verts.new(Vector((px, sy - y_front_off, pz))))
            back_ring.append(bm_eyes.verts.new(Vector((px, sy - y_front_off + thickness, pz))))

        # Center point clamped inside [bot_cut, top_cut] for clean planar-curved triangulation
        c_uz = 0.0
        if top_cut is not None:
            c_uz = min(c_uz, top_cut * 0.35)
        if bot_cut is not None:
            c_uz = max(c_uz, bot_cut * 0.35)
        c_px = cx - c_uz * st
        c_pz = cz + c_uz * ct
        sy_c = head_surface_y(c_px, c_pz)
        c_front = bm_eyes.verts.new(Vector((c_px, sy_c - y_front_off - 0.0005, c_pz)))
        c_back = bm_eyes.verts.new(Vector((c_px, sy_c - y_front_off + thickness, c_pz)))
        for i in range(segs):
            ni = (i + 1) % segs
            f_f = bm_eyes.faces.new((c_front, front_ring[i], front_ring[ni]))
            f_f.material_index = mat_idx
            f_b = bm_eyes.faces.new((c_back, back_ring[ni], back_ring[i]))
            f_b.material_index = mat_idx
            f_s = bm_eyes.faces.new((front_ring[i], back_ring[i], back_ring[ni], front_ring[ni]))
            f_s.material_index = mat_idx

    eye_z = head_cz - 0.010
    for side in (-1.0, 1.0):
        ex = side * 0.059
        # Subtle confident outer slant — nearly horizontal like Concept Sheet Option B!
        tilt = side * 0.042
        lid_cut = 0.0062  # Slices off top ~40% of the eye ellipse for iconic cool half-lidded look!

        # 1. Wide-Set Sleek Almond Eye White (clean bold D-shaped lower rim, crisply sliced flat on top!) (mat_idx=0)
        add_curved_plate(
            ex, eye_z, rx=0.0445, rz=0.0275, y_front_off=0.0036, thickness=0.0052,
            segs=28, top_cut=lid_cut, tilt_rad=tilt, almond=0.40, mat_idx=0,
        )

        # 2. Clean Glossy Dark Obsidian Iris/Pupil looking cool & relaxed straight ahead (top clipped by heavy lid!) (mat_idx=1)
        add_curved_plate(
            ex - side * 0.001, eye_z + 0.0005, rx=0.0240, rz=0.0240, y_front_off=0.0062, thickness=0.0030,
            segs=26, top_cut=lid_cut - 0.0004, tilt_rad=tilt, almond=0.0, mat_idx=1,
        )

        # 3. Ultra-Subtle Refined Cyan Lower Iris Rim Glint (clean & classy, never busy!) (mat_idx=5)
        add_curved_plate(
            ex - side * 0.001, eye_z - 0.0155, rx=0.0090, rz=0.0018, y_front_off=0.0070, thickness=0.0012,
            segs=16, top_cut=0.0009, tilt_rad=tilt, almond=0.0, mat_idx=5,
        )

        # 4. SINGLE Crisp Minimal White Specular Catchlight (clean Pop-Mart vinyl gleam!) (mat_idx=2)
        add_curved_plate(
            ex - 0.0092, eye_z - 0.0006, rx=0.0036, rz=0.0036, y_front_off=0.0080, thickness=0.0014,
            segs=12, tilt_rad=0.0, mat_idx=2,
        )

        # 5. CRISP HEAVY-LIDDED UPPER EYELID HOOD (DJ_Skin) + SLEEK HORIZONTAL MATTE EYELINER BAR (Mat_LashDark)!
        lash_steps = 14
        ct, st = math.cos(tilt), math.sin(tilt)
        l_bot_f, l_bot_b, l_top_f, h_mid, h_top = [], [], [], [], []
        for k in range(lash_steps + 1):
            u = -1.0 + 2.0 * (k / lash_steps)
            outer_u = u * side  # -1 inner corner -> +1 outer corner
            wing_x = 0.0078 * max(0.0, (outer_u - 0.62) / 0.38)
            wing_z = 0.0030 * max(0.0, (outer_u - 0.62) / 0.38)
            ux = u * 0.045 + side * wing_x

            # Nearly straight, ultra-cool horizontal upper eyelid slice!
            uz_b = lid_cut - 0.0010 * (u * u) + wing_z
            liner_h = 0.0046 + 0.0022 * max(0.0, outer_u)
            uz_t = uz_b + liner_h
            uz_hm = uz_t + 0.0090
            uz_ht = uz_t + 0.0180

            pxb, pzb = ex + ux * ct - uz_b * st, eye_z + ux * st + uz_b * ct
            pxt, pzt = ex + ux * ct - uz_t * st, eye_z + ux * st + uz_t * ct
            pxm, pzm = ex + ux * ct - uz_hm * st, eye_z + ux * st + uz_hm * ct
            pxh, pzh = ex + ux * ct - uz_ht * st, eye_z + ux * st + uz_ht * ct

            syb = head_surface_y(pxb, pzb)
            syt = head_surface_y(pxt, pzt)
            sym = head_surface_y(pxm, pzm)
            syh = head_surface_y(pxh, pzh)

            l_bot_f.append(bm_eyes.verts.new(Vector((pxb, syb - 0.0110, pzb))))
            l_bot_b.append(bm_eyes.verts.new(Vector((pxb, syb + 0.001, pzb))))
            l_top_f.append(bm_eyes.verts.new(Vector((pxt, syt - 0.0106, pzt))))
            h_mid.append(bm_eyes.verts.new(Vector((pxm, sym - 0.0070, pzm))))
            h_top.append(bm_eyes.verts.new(Vector((pxh, syh - 0.0005, pzh))))

        for k in range(lash_steps):
            for quad, mid in (
                ((l_bot_f[k], l_bot_f[k + 1], l_top_f[k + 1], l_top_f[k]), 4),
                ((l_bot_b[k], l_bot_f[k], l_bot_f[k + 1], l_bot_b[k + 1]), 4),
                ((l_top_f[k], l_top_f[k + 1], h_mid[k + 1], h_mid[k]), 3),
                ((h_mid[k], h_mid[k + 1], h_top[k + 1], h_top[k]), 3),
            ):
                f = bm_eyes.faces.new(quad)
                f.material_index = mid

        # Soft understated minimal brow tucked cleanly high under the white geometric bangs (mat_idx=6)
        brow_pts = []
        brow_r = []
        for k in range(9):
            u = -1.0 + 2.0 * (k / 8)
            bx = ex + side * (u * 0.032)
            bz = eye_z + 0.042 + 0.0024 * (1.0 - (u * u)) + 0.0012 * u
            sy = head_surface_y(bx, bz)
            brow_pts.append(Vector((bx, sy - 0.0036, bz)))
            brow_r.append(0.0018 * (1.0 - 0.45 * max(0.0, u)))
        add_tube_along_path(bm_eyes, brow_pts, brow_r, segs=8, mat_idx=6)

    # 6. MINIMAL COOL NEUTRAL-EXPRESSION MOUTH (tiny confident subtle smirk line — NO pink lipstick!) (mat_idx=7)
    mouth_z = head_cz - 0.080
    sm_pts = []
    sm_r = []
    for k in range(9):
        u = -1.0 + 2.0 * (k / 8)
        px = u * 0.0175
        # Subtle chic confident designer-vinyl minimal line (tiny asymmetric micro-smirk lift on right corner!)
        pz = mouth_z + 0.0014 * (u * u) + 0.0016 * max(0.0, u)
        sy = head_surface_y(px, pz)
        sm_pts.append(Vector((px, sy - 0.0036, pz)))
        sm_r.append(0.0019 * (0.55 + 0.45 * (1.0 - u * u)))
    add_tube_along_path(bm_eyes, sm_pts, sm_r, segs=8, mat_idx=7)

    finalize_mesh(
        "FaceEyes",
        bm_eyes,
        [
            mats["eye_white"],
            mats["eye_iris"],
            mats["eye_highlight"],
            mats["skin"],
            mats["lash_dark"],
            mats["eye_cyan_rim"],
            mats["brow_soft"],
            mats["mouth_neutral"],
        ],
        parent=head_pivot,
        smooth=True,
    )

    # --- 3C. EXACT OPTION B FACETED GEOMETRIC FROST-WHITE 5-POINT STAR-HAIR CROWN (HairCrown, DJ_Hair) ---
    # Crisp, angular, beveled neo-low-poly faceted star halo behind headphones (flat-shaded facets catch rim light!)
    bm_crown = bmesh.new()

    # Faceted low-poly sculptural cranium base (icosphere sub=2 so back & crown show crisp neo-low-poly facets!)
    ret_cap = bmesh.ops.create_icosphere(bm_crown, subdivisions=2, radius=0.172)
    for v in ret_cap["verts"]:
        x, y, z = v.co.x, v.co.y, v.co.z
        if y < -0.02:
            y = -0.02 + (y + 0.02) * 0.42
        if z < -0.04 and y > 0.0:
            z *= 1.15
            y *= 1.06
        v.co = Vector((x * 1.05, y * 1.06 + 0.028, z * 1.03 + head_cz + 0.026))

    c0 = Vector((0.0, 0.056, head_cz + 0.040))

    # 5 ICONIC CHUNKY FACETED GEOMETRIC RADIAL STAR SPIKES (Exact Concept Sheet Option B silhouette!)
    # (base_pt, mid_pt, tip_pt, w_base, w_mid, w_tip, d_base, d_mid, d_tip, roll_rad, bevel_amt)
    option_b_star_spikes = [
        # 1. Hero Top-Right Star Peak (boldest & tallest, tilted gracefully ~18° right just like Option B!)
        (c0 + Vector((0.01, -0.01, 0.05)), c0 + Vector((0.05, 0.03, 0.22)), c0 + Vector((0.10, 0.07, 0.37)),
         0.215, 0.205, 0.095, 0.145, 0.138, 0.068, 0.04, 0.008),
        # 2. Iconic Upper-Right Wide Star Point (bold radial wing framing above right headphone cup!)
        (c0 + Vector((0.07, -0.01, 0.03)), c0 + Vector((0.23, 0.04, 0.11)), c0 + Vector((0.36, 0.08, 0.16)),
         0.210, 0.200, 0.096, 0.138, 0.132, 0.068, 0.14, 0.008),
        # 3. Lower-Right Jaw Star Point (crisp architectural facet peeking behind lower right earcup!)
        (c0 + Vector((0.08, 0.01, -0.04)), c0 + Vector((0.21, 0.05, -0.11)), c0 + Vector((0.30, 0.09, -0.19)),
         0.185, 0.178, 0.086, 0.128, 0.122, 0.062, -0.12, 0.008),
        # 4. Iconic Upper-Left Star Point (asymmetric Option B balance — chunky upper-left crystal wing!)
        (c0 + Vector((-0.07, -0.01, 0.04)), c0 + Vector((-0.21, 0.04, 0.14)), c0 + Vector((-0.31, 0.08, 0.23)),
         0.205, 0.195, 0.092, 0.136, 0.130, 0.065, -0.16, 0.008),
        # 5. Lower-Left Jaw Star Point (peeking cleanly behind lower left earcup!)
        (c0 + Vector((-0.08, 0.01, -0.04)), c0 + Vector((-0.20, 0.05, -0.11)), c0 + Vector((-0.29, 0.09, -0.18)),
         0.185, 0.178, 0.086, 0.128, 0.122, 0.062, 0.12, 0.008),
    ]

    # 4 Sculptural Rear Crown & Nape Faceted Geometric Star Spikes (makes Rear 3/4 view look equally iconic!)
    rear_star_spikes = [
        # Rear Upper-Center Crystal Crest
        (c0 + Vector((0.00, 0.05, 0.04)), c0 + Vector((-0.02, 0.18, 0.12)), c0 + Vector((-0.04, 0.29, 0.15)),
         0.190, 0.182, 0.084, 0.135, 0.128, 0.062, 0.0, 0.008),
        # Rear Mid-Right Faceted Wing
        (c0 + Vector((0.06, 0.06, -0.02)), c0 + Vector((0.15, 0.17, -0.05)), c0 + Vector((0.22, 0.25, -0.09)),
         0.158, 0.150, 0.070, 0.115, 0.108, 0.054, 0.18, 0.007),
        # Rear Mid-Left Faceted Wing
        (c0 + Vector((-0.06, 0.06, -0.02)), c0 + Vector((-0.15, 0.17, -0.05)), c0 + Vector((-0.22, 0.25, -0.09)),
         0.158, 0.150, 0.070, 0.115, 0.108, 0.054, -0.18, 0.007),
        # Crisp Rear Nape Wedge framing back of collar
        (c0 + Vector((0.00, 0.07, -0.08)), c0 + Vector((0.00, 0.14, -0.18)), c0 + Vector((0.00, 0.18, -0.26)),
         0.165, 0.142, 0.064, 0.102, 0.088, 0.044, 0.0, 0.006),
    ]

    for spec in option_b_star_spikes + rear_star_spikes:
        add_faceted_star_spike(bm_crown, *spec, mat_idx=0)

    # Flat-shaded faceted normals (smooth=False) on beveled star planes = EXACT Concept Sheet Option B crisp facets!
    finalize_mesh("HairCrown", bm_crown, mats["hair_frost"], parent=head_pivot, smooth=False, subsurf_levels=0)

    # --- 3D. EXACT OPTION B CHUNKY FACETED GEOMETRIC LAYERED BANGS (HairBangs, DJ_Hair) + 2 CYAN CLIPS ---
    # Bold angular faceted geometric bangs resting cleanly JUST ABOVE her cool half-lidded eyes!
    bm_bangs = bmesh.new()

    # Faceted low-poly domed forehead crown cap tucked cleanly beneath headphone headband
    ret_fcap = bmesh.ops.create_icosphere(bm_bangs, subdivisions=2, radius=0.156)
    for v in ret_fcap["verts"]:
        vx, vy, vz = v.co.x, v.co.y, v.co.z
        if vz < -0.01:
            vz = -0.01 + (vz + 0.01) * 0.25
        v.co = Vector((vx * 1.03, vy * 0.84 - 0.022, vz * 0.68 + head_cz + 0.095))

    # 5 BOLD CHUNKY FACETED GEOMETRIC BANG WEDGES (NO thin spaghetti strands — exact Option B architecture!)
    option_b_bang_wedges = [
        # 1. Iconic Center Diamond Chevron Point descending right between her cool half-lidded eyes!
        ([Vector((0.000, -0.025, head_cz + 0.175)), Vector((0.000, -0.148, head_cz + 0.125)), Vector((0.000, -0.174, head_cz + 0.022))],
         [0.125, 0.118, 0.072, 0.020], [0.088, 0.072, 0.044, 0.014], 0.0),
        # 2. Chunky Left Forehead Faceted Bang Wedge resting cleanly right above left eye!
        ([Vector((-0.036, -0.020, head_cz + 0.172)), Vector((-0.082, -0.132, head_cz + 0.116)), Vector((-0.096, -0.156, head_cz + 0.026))],
         [0.132, 0.124, 0.076, 0.022], [0.082, 0.068, 0.042, 0.014], -0.20),
        # 3. Chunky Right Forehead Faceted Bang Wedge resting cleanly right above right eye!
        ([Vector((0.036, -0.020, head_cz + 0.172)), Vector((0.082, -0.132, head_cz + 0.116)), Vector((0.096, -0.156, head_cz + 0.026))],
         [0.132, 0.124, 0.076, 0.022], [0.082, 0.068, 0.042, 0.014], 0.20),
        # 4. Left Temple Framing Geometric Wedge curving between outer eye & headphone pad (holds the 2 cyan clips!)
        ([Vector((-0.076, -0.015, head_cz + 0.152)), Vector((-0.142, -0.088, head_cz + 0.078)), Vector((-0.146, -0.106, head_cz - 0.038))],
         [0.108, 0.098, 0.056, 0.018], [0.068, 0.056, 0.034, 0.012], -0.34),
        # 5. Right Temple Framing Geometric Wedge curving between outer eye & headphone pad
        ([Vector((0.076, -0.015, head_cz + 0.152)), Vector((0.142, -0.088, head_cz + 0.078)), Vector((0.146, -0.106, head_cz - 0.038))],
         [0.108, 0.098, 0.056, 0.018], [0.068, 0.056, 0.034, 0.012], 0.34),
    ]
    for pts, ws, ds, roll in option_b_bang_wedges:
        add_faceted_bang_wedge(bm_bangs, pts, ws, ds, roll_rad=roll, samples=4, bevel_amt=0.0045, mat_idx=0)

    # Flat-shaded beveled geometric planes on bangs match Concept Sheet Option B's faceted crystal fringe!
    finalize_mesh("HairBangs", bm_bangs, mats["hair_frost"], parent=head_pivot, smooth=False, subsurf_levels=0)

    # 2 Sleek Metallic Neon-Cyan Geometric Hair Clips pinned cleanly onto her Left Temple Wedge (-X side)!
    bm_clips = bmesh.new()
    clip_specs = [
        ((-0.122, -0.144, head_cz + 0.084), (0.24, -0.22, -0.52), (0.048, 0.012, 0.014)),
        ((-0.136, -0.130, head_cz + 0.058), (0.20, -0.12, -0.58), (0.042, 0.012, 0.012)),
    ]
    for c_pos, c_rot, c_size in clip_specs:
        add_rounded_box(bm_clips, c_size, c_pos, rot_euler=c_rot, bevel=0.0025, bevel_segs=2, mat_idx=0)
        add_rounded_box(
            bm_clips,
            (c_size[0] * 0.72, c_size[1] * 0.55, c_size[2] * 0.38),
            Vector(c_pos) + Vector((0.0, -0.003, 0.0)),
            rot_euler=c_rot,
            bevel=0.0012,
            bevel_segs=1,
            mat_idx=1,
        )
    finalize_mesh("HairClips", bm_clips, [mats["accent_cyan"], mats["silver"]], parent=head_pivot, smooth=True)

    # --- 3E. PRO DJ HEADPHONES (Cushioned Headband, Brushed-Aluminum Fork Yokes, Earpads, Cyan LED Rings & Coiled Cable!) ---
    bm_hp = bmesh.new()
    # Materials: 0=hp_shell, 1=hp_pad, 2=silver

    hb_rot = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix()
    # Matte-charcoal outer headband arch
    add_torus(
        bm_hp, major_r=0.194, minor_r=0.020, major_segs=32, minor_segs=12,
        center=(0.0, -0.004, head_cz + 0.018), rot_mat=hb_rot, scale=(1.0, 1.03, 1.24),
        arc=math.pi, cap_ends=True, mat_idx=0,
    )
    # Plush leatherette underside headband cushion pad
    add_torus(
        bm_hp, major_r=0.178, minor_r=0.015, major_segs=28, minor_segs=10,
        center=(0.0, -0.004, head_cz + 0.014), rot_mat=hb_rot, scale=(0.99, 1.00, 1.20),
        arc=math.pi * 0.78, cap_ends=True, mat_idx=1,
    )
    # Subtle silver top headband accent trim strip
    add_torus(
        bm_hp, major_r=0.208, minor_r=0.0055, major_segs=26, minor_segs=8,
        center=(0.0, -0.004, head_cz + 0.020), rot_mat=hb_rot, scale=(1.0, 1.03, 1.24),
        arc=math.pi * 0.55, cap_ends=True, mat_idx=2,
    )

    bm_hp_rings = bmesh.new()
    for side in (-1.0, 1.0):
        cup_rot = Euler((0.0, side * math.pi * 0.5, 0.0), "XYZ").to_matrix()
        cup_base_x = side * 0.160
        cup_y = -0.004
        cup_z = head_cz - 0.006

        # Brushed-aluminum adjustment slider block
        add_rounded_box(
            bm_hp, (0.022, 0.032, 0.058), (side * 0.198, cup_y, cup_z + 0.072),
            rot_euler=(0.0, side * 0.12, 0.0), bevel=0.004, bevel_segs=2, mat_idx=2,
        )
        # Articulated U-shaped Brushed-Aluminum Swivel Fork Yokes gripping front & back of earcup!
        for fy_off in (-0.068, 0.068):
            fork_pts = [
                (side * 0.198, cup_y + fy_off * 0.22, cup_z + 0.054),
                (side * 0.214, cup_y + fy_off * 0.85, cup_z + 0.032),
                (side * 0.218, cup_y + fy_off, cup_z),
                (side * 0.202, cup_y + fy_off, cup_z),
            ]
            add_tube_along_path(bm_hp, fork_pts, 0.0068, segs=8, mat_idx=2)
            # Swivel pivot pin cap
            add_uv_sphere(bm_hp, 0.009, u_segs=10, v_segs=8, center=(side * 0.218, cup_y + fy_off, cup_z), mat_idx=2)

        # Plush contoured leatherette earpad cushion (mat_idx=1)
        add_torus(
            bm_hp, major_r=0.058, minor_r=0.024, major_segs=26, minor_segs=12,
            center=(cup_base_x + side * 0.012, cup_y, cup_z), rot_mat=cup_rot, scale=(1.04, 0.94, 0.95), mat_idx=1,
        )
        # Inner acoustic mesh backing plate
        add_lofted_tube(
            bm_hp,
            [
                ((cup_base_x + side * 0.008, cup_y, cup_z), 0.052, 0.058, cup_rot),
                ((cup_base_x + side * 0.024, cup_y, cup_z), 0.062, 0.068, cup_rot),
            ],
            segs=22, mat_idx=1,
        )

        # Stepped machined matte-charcoal earcup housing (mat_idx=0)
        add_lofted_tube(
            bm_hp,
            [
                ((cup_base_x + side * 0.024, cup_y, cup_z), 0.074, 0.080, cup_rot),
                ((cup_base_x + side * 0.048, cup_y, cup_z), 0.078, 0.084, cup_rot),
                ((cup_base_x + side * 0.072, cup_y, cup_z), 0.068, 0.074, cup_rot),
                ((cup_base_x + side * 0.082, cup_y, cup_z), 0.054, 0.058, cup_rot),
            ],
            segs=24, cap_start=True, cap_end=True, mat_idx=0,
        )
        # Brushed-aluminum machined bezel ring on outer earcup
        add_torus(
            bm_hp, major_r=0.064, minor_r=0.0045, major_segs=24, minor_segs=8,
            center=(cup_base_x + side * 0.074, cup_y, cup_z), rot_mat=cup_rot, mat_idx=2,
        )

        # Crisp Glowing Cyan LED Accent Ring on each earcup
        add_torus(
            bm_hp_rings, major_r=0.048, minor_r=0.0085, major_segs=26, minor_segs=10,
            center=(cup_base_x + side * 0.080, cup_y, cup_z), rot_mat=cup_rot, mat_idx=0,
        )
        # Tiny glowing cyan center dot on earcup cap
        add_uv_sphere(bm_hp_rings, 0.009, u_segs=10, v_segs=8, center=(cup_base_x + side * 0.084, cup_y, cup_z), scale=(0.45, 1.0, 1.0), mat_idx=0)

    # Sculpted Coiled DJ Headphone Cable emerging from Left Earcup (-X) & tucking neatly behind her collar!
    # Jack strain-relief plug at bottom of left earcup
    plug_start = Vector((-0.200, -0.002, head_cz - 0.082))
    add_lofted_tube(
        bm_hp,
        [
            (plug_start + Vector((0.0, 0.0, 0.014)), 0.008, 0.008),
            (plug_start + Vector((0.006, 0.006, -0.016)), 0.006, 0.006),
        ],
        segs=10, mat_idx=2,
    )
    # 3D helical coiled cable spiraling cleanly behind left side of neck & tucking into collar!
    coil_pts = []
    n_coil = 72
    p_a = Vector((-0.194, 0.006, head_cz - 0.098))
    p_b = Vector((-0.140, 0.056, head_cz - 0.162))
    p_c = Vector((-0.072, 0.084, head_cz - 0.192))  # tucks cleanly into rear collar!
    for k in range(n_coil + 1):
        t = k / n_coil
        # Quadratic Bezier spine
        spine = p_a.lerp(p_b, t).lerp(p_b.lerp(p_c, t), t)
        tang = ((p_b - p_a) * (1.0 - t) + (p_c - p_b) * t).normalized()
        u = Vector((0.0, 1.0, 0.0)).cross(tang).normalized()
        v = tang.cross(u).normalized()
        # Coiled middle section (t in 0.14 .. 0.86)
        env = math.sin(min(1.0, max(0.0, (t - 0.10) / 0.80)) * math.pi)
        helix_r = 0.0105 * (env ** 0.7)
        ang = t * 9.5 * 2.0 * math.pi
        coil_pts.append(spine + (u * math.cos(ang) + v * math.sin(ang)) * helix_r)
    add_tube_along_path(bm_hp, coil_pts, 0.0038, segs=6, mat_idx=1)

    finalize_mesh("HeadphoneShell", bm_hp, [mats["hp_shell"], mats["hp_pad"], mats["silver"]], parent=head_pivot, smooth=True)
    finalize_mesh("HeadphoneCyanRings", bm_hp_rings, mats["cyan_glow"], parent=head_pivot, smooth=True)

    return head_pivot


# ---------------------------------------------------------------------------
# 4. Fair East Asian Forearms, Fingerless Tech-Gloves, Smart Cyan Wristbands & Mixing Hands
# ---------------------------------------------------------------------------
def build_arms(upper_pivot, sleeve_meta, mats):
    """
    ArmLPivot (-X shoulder, cueing left DDJ-400 jog wheel) and
    ArmRPivot (+X shoulder, riding center mixer faders).
    Fair East Asian bare arms & exposed fingers + sleek fingerless black/cyan tech-gloves + smart wristbands!
    """
    pivots = []
    for side, name_prefix in ((-1.0, "ArmL"), (1.0, "ArmR")):
        pivot_loc = Vector((side * 0.268, -0.015, 0.398))
        pivot = create_empty(f"{name_prefix}Pivot", pivot_loc, parent=upper_pivot)

        sm = sleeve_meta[side]
        cuff_local = sm["cuff_center"] - pivot_loc
        in_sleeve_local = cuff_local - sm["dir"] * 0.11

        if side < 0:
            wrist = Vector((0.012, -0.538, -0.306))
        else:
            wrist = Vector((-0.142, -0.522, -0.308))

        p_elbow = cuff_local + sm["dir"] * 0.082 + Vector((0.0, -0.044, -0.014))
        p_mid_fore = p_elbow.lerp(wrist, 0.50) + Vector((0.0, 0.0, -0.010))

        pts = [in_sleeve_local, cuff_local, p_elbow, p_mid_fore, wrist]
        # Graceful slender stylized female arms
        radii = [
            (0.050, 0.048),
            (0.047, 0.045),
            (0.044, 0.042),
            (0.039, 0.037),
            (0.032, 0.028),
        ]

        bm_arm = bmesh.new()
        add_tube_along_path(bm_arm, pts, radii, segs=14, mat_idx=0)

        # Sculpted stylized feminine hand (palm + 4 graceful curled mixing fingers + thumb)
        fore_dir = (wrist - p_elbow).normalized()
        hand_yaw = math.atan2(fore_dir.x, -fore_dir.y)
        hand_rot = Euler((0.18, 0.0, -hand_yaw), "XYZ").to_matrix()

        palm_c = wrist + Vector((0.0, -0.042, -0.008))
        add_uv_sphere(
            bm_arm, radius=0.042, u_segs=14, v_segs=10,
            center=palm_c, scale=(0.88, 1.15, 0.50), rot_euler=(0.18, 0.0, -hand_yaw), mat_idx=0,
        )

        # Exposed fair East Asian fingers & fingertips poised cleanly over the DDJ-400 decks!
        for f_i, fx in enumerate((-0.021, -0.007, 0.007, 0.021)):
            f_len = 0.046 if f_i in (1, 2) else 0.039
            f_base = palm_c + (hand_rot @ Vector((fx, -0.030, -0.002)))
            f_mid = palm_c + (hand_rot @ Vector((fx * 0.98, -0.030 - f_len * 0.55, -0.005)))
            f_tip = palm_c + (hand_rot @ Vector((fx * 0.95, -0.030 - f_len, -0.017)))
            add_tube_along_path(bm_arm, [f_base, f_mid, f_tip], [(0.0088, 0.0080), (0.0076, 0.0070), (0.0050, 0.0048)], segs=8, mat_idx=0)

        th_base = palm_c + (hand_rot @ Vector((-side * 0.030, -0.004, -0.004)))
        th_mid = palm_c + (hand_rot @ Vector((-side * 0.044, -0.020, -0.008)))
        th_tip = palm_c + (hand_rot @ Vector((-side * 0.052, -0.036, -0.014)))
        add_tube_along_path(bm_arm, [th_base, th_mid, th_tip], [(0.0115, 0.0105), (0.0095, 0.0088), (0.0062, 0.0058)], segs=8, mat_idx=0)

        finalize_mesh(f"{name_prefix}Mesh", bm_arm, mats["skin"], parent=pivot, smooth=True, subsurf_levels=1)

        # Sleek Fingerless Black & Cyan Tech-Gloves wrapping palm & knuckles (leaving fair fingers exposed!)
        bm_glove = bmesh.new()
        add_uv_sphere(
            bm_glove, radius=0.0445, u_segs=14, v_segs=10,
            center=palm_c + (hand_rot @ Vector((0.0, 0.005, 0.001))),
            scale=(0.91, 0.94, 0.54), rot_euler=(0.18, 0.0, -hand_yaw), mat_idx=0,
        )
        # Cyan tech-knuckle accent bar across back of glove
        add_rounded_box(
            bm_glove, (0.058, 0.016, 0.008),
            palm_c + (hand_rot @ Vector((0.0, -0.014, 0.022))),
            rot_euler=(0.18, 0.0, -hand_yaw), bevel=0.0025, bevel_segs=1, mat_idx=1,
        )
        # Glove wrist strap cuff
        glove_cuff_p = wrist - fore_dir * 0.006
        band_rot = Vector((0, 0, 1)).rotation_difference(fore_dir).to_matrix()
        add_lofted_tube(
            bm_glove,
            [
                (glove_cuff_p - fore_dir * 0.016, 0.036, 0.032, band_rot),
                (glove_cuff_p + fore_dir * 0.012, 0.038, 0.034, band_rot),
            ],
            segs=16, mat_idx=0,
        )
        finalize_mesh(f"TechGlove{name_prefix[-1]}", bm_glove, [mats["trim_dark"], mats["accent_cyan"]], parent=pivot, smooth=True)

        # Glowing Electric-Cyan Smart Festival Wristband with sleek dark smart-watch bezel!
        bm_band = bmesh.new()
        band_pos = wrist - fore_dir * 0.052
        add_lofted_tube(
            bm_band,
            [
                (band_pos - fore_dir * 0.015, 0.041, 0.037, band_rot),
                (band_pos, 0.043, 0.039, band_rot),
                (band_pos + fore_dir * 0.015, 0.040, 0.036, band_rot),
            ],
            segs=20, cap_start=True, cap_end=True, mat_idx=0,
        )
        # Smart-band dark display bezel on top of wrist
        add_rounded_box(
            bm_band, (0.026, 0.034, 0.012),
            band_pos + Vector((0.0, 0.0, 0.038)),
            rot_euler=(0.12, 0.0, -hand_yaw), bevel=0.003, bevel_segs=1, mat_idx=1,
        )
        finalize_mesh(f"Wristband{name_prefix[-1]}", bm_band, [mats["cyan_glow"], mats["trim_dark"]], parent=pivot, smooth=True)
        pivots.append(pivot)

    return pivots


# ---------------------------------------------------------------------------
# Verification, Multi-Angle Studio Turnaround Preview & glTF Export
# ---------------------------------------------------------------------------
def compute_gltf_bounds_and_stats(export_objects):
    bpy.context.view_layer.update()
    min_g = Vector((1e9, 1e9, 1e9))
    max_g = Vector((-1e9, -1e9, -1e9))
    total_tris = 0

    for obj in export_objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        total_tris += len(mesh.loop_triangles)
        mw = obj.matrix_world
        for v in mesh.vertices:
            wp = mw @ v.co
            gp = Vector((wp.x, wp.z, -wp.y))
            min_g.x = min(min_g.x, gp.x)
            min_g.y = min(min_g.y, gp.y)
            min_g.z = min(min_g.z, gp.z)
            max_g.x = max(max_g.x, gp.x)
            max_g.y = max(max_g.y, gp.y)
            max_g.z = max(max_g.z, gp.z)

    return min_g, max_g, total_tris


def render_studio_turnaround(filepath):
    """Renders 3 studio views (Front Full, Close-Up 3/4 Portrait, Rear 3/4 Full) and stitches into 1 crisp PNG!"""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 720
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = srgb_to_linear(0x162238)
        bg.inputs[1].default_value = 0.72

    temp_objs = []

    def add_light(name, ltype, energy, color_hex, loc, target, size=2.4):
        ldata = bpy.data.lights.new(name=name, type=ltype)
        ldata.energy = energy
        ldata.color = srgb_to_linear(color_hex)[:3]
        if ltype == "AREA":
            ldata.size = size
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        lobj.location = Vector(loc)
        lobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lobj)
        temp_objs.append(lobj)

    # Calibrated warm-neutral studio beauty lighting so fair East Asian skin reads true-to-life!
    add_light("KeyLight", "AREA", 240.0, 0xFFF9F4, (2.1, -3.2, 3.1), (0, 0, 1.8), size=2.6)
    add_light("FillLight", "AREA", 130.0, 0xEAF3FF, (-2.3, -2.8, 2.2), (0, 0, 1.7), size=3.2)
    add_light("CyanRim", "AREA", 170.0, 0x38F8FF, (-2.4, 2.4, 2.7), (0, 0, 1.7), size=2.2)
    add_light("RearWarmFill", "AREA", 150.0, 0xFFEEDB, (2.2, 2.8, 2.4), (0, 0, 1.5), size=2.6)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    temp_objs.append(cam_obj)

    views = [
        # (cam_loc, look_at, lens)
        ((0.68, -4.75, 1.48), (0.0, 0.0, 1.38), 54),    # Panel 1: Front 3/4 Full Body
        ((0.46, -1.72, 2.26), (0.0, 0.0, 2.18), 68),    # Panel 2: Hero Close-Up Portrait (Option B Eyes + Faceted Star-Hair + V-Chin!)
        ((1.35, -2.55, 0.68), (0.0, -0.04, 0.62), 54),  # Panel 3: Pants & Oversized Split-Arch Platform Sneakers Close-Up!
        ((-2.15, 3.95, 1.66), (0.0, 0.0, 1.40), 54),    # Panel 4: Rear 3/4 Full Body
    ]

    panels = []
    tmp_files = []
    for idx, (loc, tgt, lens) in enumerate(views):
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        cam_obj.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        tmp_path = f"{filepath}.panel{idx}.png"
        scene.render.filepath = tmp_path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp_path)
        w, h = img.size
        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        panels.append(arr)
        bpy.data.images.remove(img)
        tmp_files.append(tmp_path)

    # Stitch 4 panels horizontally with crisp 4px dark divider
    h, w, c = panels[0].shape
    sep = np.zeros((h, 4, 4), dtype=np.float32)
    sep[:, :, 0] = 0.04
    sep[:, :, 1] = 0.08
    sep[:, :, 2] = 0.14
    sep[:, :, 3] = 1.0
    combined = np.concatenate([panels[0], sep, panels[1], sep, panels[2], sep, panels[3]], axis=1)
    out_h, out_w = combined.shape[:2]

    out_img = bpy.data.images.new("TurnaroundOut", width=out_w, height=out_h, alpha=True)
    out_img.pixels.foreach_set(combined.ravel())
    out_img.filepath_raw = filepath
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)

    for tf in tmp_files:
        if os.path.exists(tf):
            os.remove(tf)
    for o in temp_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    scene.camera = None


def main():
    clear_scene()

    # Fair, luminous warm-ivory Chinese / East Asian skin (sRGB #F7DFCE -> linear ~(0.93, 0.74, 0.62))
    # Subtle warm ambient emission (0.055) guarantees fair East Asian tone even under dark club shadows!
    mats = {
        "skin": make_material(
            "DJ_Skin",
            0xF7D9C2,
            linear_rgba=(0.93, 0.71, 0.56, 1.0),
            roughness=0.50,
            metallic=0.0,
            emission_strength=0.055,
            coat_weight=0.06,
            coat_roughness=0.38,
            specular_ior=0.45,
        ),
        "eye_white": make_material("Mat_EyeWhite", 0xF4F7FC, roughness=0.30, metallic=0.0, coat_weight=0.45, coat_roughness=0.08),
        "eye_iris": make_material("Mat_EyeIris", 0x120E18, roughness=0.10, metallic=0.0, coat_weight=0.90, coat_roughness=0.05),
        "eye_cyan_rim": make_material(
            "Mat_EyeCyanRim", 0x3CE8FF, roughness=0.14, emission_hex=0x28D8F5, emission_strength=0.26, coat_weight=0.70
        ),
        "eye_highlight": make_material(
            "Mat_EyeHighlight", 0xFFFFFF, roughness=0.05, emission_hex=0xFFFFFF, emission_strength=1.10
        ),
        "lash_dark": make_material("Mat_LashDark", 0x16121A, roughness=0.48, metallic=0.02),
        "brow_soft": make_material("Mat_BrowSoft", 0x5C4946, roughness=0.62, metallic=0.0),
        "mouth_neutral": make_material("Mat_MouthNeutral", 0x7A5751, roughness=0.54, metallic=0.0),
        "hair_frost": make_material("DJ_Hair", 0xC8D2E0, roughness=0.56, metallic=0.04, coat_weight=0.04, coat_roughness=0.28),
        "top_white": make_material("DJ_Top", 0xC4CED9, roughness=0.94, metallic=0.0),
        "seam_pipe": make_material("Mat_SeamPipe", 0xB5C0D0, roughness=0.64, metallic=0.04),
        "trim_dark": make_material("Mat_TrimObsidian", 0x151A24, roughness=0.64, metallic=0.12),
        "accent_cyan": make_material(
            "DJ_Accent",
            0x2EF6FF,
            roughness=0.32,
            metallic=0.18,
            emission_hex=0x1AC8E8,
            emission_strength=0.65,
        ),
        "cyan_glow": make_material(
            "Mat_CyanGlow",
            0x30F8FF,
            roughness=0.18,
            metallic=0.06,
            emission_hex=0x2CF8FF,
            emission_strength=1.75,
        ),
        "silver": make_material("Mat_SilverMetal", 0xDCE3EE, roughness=0.22, metallic=0.92, coat_weight=0.20),
        "cargo_pant": make_material("Mat_CargoPant", 0x1A202B, roughness=0.80, metallic=0.06),
        "cargo_pocket": make_material("Mat_CargoPocket", 0x242C3A, roughness=0.76, metallic=0.08),
        "sneaker_white": make_material("Mat_SneakerWhite", 0xE6ECF5, roughness=0.42, metallic=0.05, coat_weight=0.16),
        "sneaker_cyan": make_material(
            "Mat_SneakerCyan",
            0x30E8F5,
            roughness=0.38,
            metallic=0.10,
            emission_hex=0x1096B0,
            emission_strength=0.35,
        ),
        "hp_shell": make_material("Mat_HeadphoneShell", 0x1C2230, roughness=0.36, metallic=0.48),
        "hp_pad": make_material("Mat_HeadphonePad", 0x0E121A, roughness=0.78, metallic=0.05),
    }

    build_lower_body(mats)
    upper_pivot = create_empty("UpperBodyPivot", (0.0, 0.0, 1.620))
    _, sleeve_meta = build_seamless_summer_top(upper_pivot, mats)
    build_head_assembly(upper_pivot, mats)
    build_arms(upper_pivot, sleeve_meta, mats)

    export_objs = list(bpy.context.scene.objects)
    min_g, max_g, total_tris = compute_gltf_bounds_and_stats(export_objs)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
    )

    render_studio_turnaround(PREVIEW_OUT)

    file_kb = os.path.getsize(GLB_OUT) / 1024.0
    print("\n================ RANDOM.JO DJ HERO V3 EXPORT REPORT ================")
    print(f"BLEND : {BLEND_OUT}")
    print(f"GLB   : {GLB_OUT} ({file_kb:.1f} KB / {file_kb/1024.0:.2f} MB)")
    print(f"TRIS  : {total_tris:,}")
    print(
        f"GLTF Y-UP BOUNDS (m): "
        f"X=[{min_g.x:.4f}, {max_g.x:.4f}]  "
        f"Y=[{min_g.y:.4f}, {max_g.y:.4f}]  "
        f"Z=[{min_g.z:.4f}, {max_g.z:.4f}]"
    )
    print(
        f"DIMENSIONS (m): W={max_g.x - min_g.x:.3f}, "
        f"H={max_g.y - min_g.y:.3f}, D={max_g.z - min_g.z:.3f}"
    )
    print("MATERIALS:", sorted([m.name for m in bpy.data.materials]))
    print("====================================================================\n")


if __name__ == "__main__":
    main()
