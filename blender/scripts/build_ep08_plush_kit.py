"""
RANDOM.JO — Gate 4 Blender Sculpting & glTF Export Pipeline
Script 2: build_ep08_plush_kit.py

Builds the EP.08 "Cloud Cat Cafe" North-Star Target B designer-toy plush asset kit,
saves `blender/scenes/ep08_plush_kit.blend`, and exports 3 standalone GLBs:
  1. public/assets/models/ep08_cat_chef.glb    (Pop Mart Cat-Chef on Glowing Hover-Skate)
  2. public/assets/models/ep08_marshmallow.glb (Soft pillowy beveled marshmallow)
  3. public/assets/models/ep08_croissant.glb   (Sculpted 7-segment curved golden croissant)

Also renders a studio trio preview PNG (`blender/previews/preview_ep08_plush_kit.png`) for visual QA.

Coordinate Convention:
  - Blender space: X right, -Y front, +Z up
  - glTF Y-up exported space (export_yup=True): (x_gltf, y_gltf, z_gltf) = (x_b, z_b, -y_b)
    -> Cat-Chef faces +Z in glTF and sits cleanly on y = 0.000!
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(SCRIPT_DIR)
PROJECT_ROOT = os.path.dirname(BLENDER_DIR)
BLEND_OUT = os.path.join(BLENDER_DIR, "scenes", "ep08_plush_kit.blend")
MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "models")
CAT_GLB = os.path.join(MODELS_DIR, "ep08_cat_chef.glb")
MALLOW_GLB = os.path.join(MODELS_DIR, "ep08_marshmallow.glb")
CROISSANT_GLB = os.path.join(MODELS_DIR, "ep08_croissant.glb")
PREVIEW_OUT = os.path.join(BLENDER_DIR, "previews", "preview_ep08_plush_kit.png")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)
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
    coat_weight: float = 0.0,
    coat_roughness: float = 0.12,
    sheen_weight: float = 0.0,
    emission_hex: int = None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen_weight
    if emission_hex is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = srgb_to_linear(emission_hex)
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
        bm2.to_mesh(obj.data)
        bm2.free()

    obj.data.polygons.foreach_set("use_smooth", [smooth] * len(obj.data.polygons))
    obj.data.update()
    return obj


def add_uv_sphere(
    bm: bmesh.types.BMesh,
    radius: float,
    u_segs: int = 18,
    v_segs: int = 14,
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
    return verts


def add_lofted_tube(
    bm: bmesh.types.BMesh,
    rings,
    segs: int = 16,
    cap_start: bool = True,
    cap_end: bool = True,
    mat_idx: int = 0,
):
    created = []
    for item in rings:
        center = Vector(item[0])
        rx = item[1]
        ry = item[2]
        rot = item[3] if len(item) > 3 and item[3] is not None else Matrix.Identity(3)
        if isinstance(rot, Euler):
            rot = rot.to_matrix()
        elif hasattr(rot, "to_matrix"):
            rot = rot.to_matrix()
        ring = []
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            pt = center + (rot @ Vector((math.cos(a) * rx, math.sin(a) * ry, 0.0)))
            ring.append(bm.verts.new(pt))
        created.append(ring)

    for r_i in range(len(created) - 1):
        r0 = created[r_i]
        r1 = created[r_i + 1]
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
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel,
            offset_type="OFFSET",
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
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


def add_cat_ear(bm, base_pos, side: float, scale: float = 1.0, mat_idx: int = 0):
    """Sculpts a plush rounded-triangle Pop Mart cat ear."""
    # Tilt slightly outward & slightly forward for extra charm
    rot = Euler((-0.10, side * 0.34, side * 0.08), "XYZ").to_matrix()
    bp = Vector(base_pos)
    rings = [
        (bp + (rot @ Vector((0.0, 0.0, 0.00))), 0.082 * scale, 0.056 * scale, rot),
        (bp + (rot @ Vector((0.0, 0.0, 0.045 * scale))), 0.072 * scale, 0.048 * scale, rot),
        (bp + (rot @ Vector((0.0, 0.0, 0.098 * scale))), 0.048 * scale, 0.034 * scale, rot),
        (bp + (rot @ Vector((0.0, 0.0, 0.138 * scale))), 0.020 * scale, 0.016 * scale, rot),
    ]
    add_lofted_tube(bm, rings, segs=14, cap_start=True, cap_end=True, mat_idx=mat_idx)


# ---------------------------------------------------------------------------
# 1. EP.08 Pop Mart Cat-Chef on Glowing Hover-Skate (~1.0m tall, grounded at Z=0)
# ---------------------------------------------------------------------------
def build_cat_chef(mats, root_offset=(0.0, 0.0, 0.0)):
    root = create_empty("Ep08CatChef", root_offset)

    # --- 1A. FurBody: Plump Cat Head + Ears + Chubby Pear Body + Stubby Arms & Legs + Curled Tail ---
    bm_fur = bmesh.new()

    # Big adorable chubby Pop Mart cat head (Z = 0.39 .. 0.77, wider plush cheeks!)
    head_cz = 0.585
    head_verts = add_uv_sphere(
        bm_fur,
        radius=0.205,
        u_segs=24,
        v_segs=18,
        center=(0.0, 0.0, head_cz),
        scale=(1.18, 1.00, 0.94),
        mat_idx=0,
    )
    # Soft chubby lower-cheek puffiness (classic Pop Mart silhouette!)
    for v in head_verts:
        dz = v.co.z - head_cz
        if dz < 0.02:
            cheek_factor = math.exp(-((dz + 0.05) / 0.09) ** 2)
            v.co.x *= 1.0 + 0.065 * cheek_factor
            if v.co.y < 0.0:
                v.co.y *= 1.0 + 0.04 * cheek_factor

    # Cute sculpted rounded-triangle cat ears perched left & right
    for side in (-1.0, 1.0):
        add_cat_ear(bm_fur, (side * 0.148, 0.004, head_cz + 0.125), side=side, scale=1.0, mat_idx=0)

    # Chubby rounded pear body (Z = 0.16 .. 0.43)
    body_rings = [
        ((0.0, 0.0, 0.165), 0.105, 0.098),
        ((0.0, -0.004, 0.215), 0.158, 0.145),
        ((0.0, -0.006, 0.285), 0.162, 0.148),
        ((0.0, -0.003, 0.355), 0.140, 0.128),
        ((0.0, 0.0, 0.415), 0.102, 0.096),
    ]
    add_lofted_tube(bm_fur, body_rings, segs=18, cap_start=True, cap_end=True, mat_idx=0)

    # Stubby cute plush arms (single continuous rounded capsule loft -> ZERO paw seam!)
    for side in (-1.0, 1.0):
        arm_dir = Vector((side * 0.90, -0.24, -0.14 if side < 0 else 0.14)).normalized()
        arm_rot = Vector((0, 0, 1)).rotation_difference(arm_dir).to_matrix()
        arm_p0 = Vector((side * 0.125, -0.015, 0.342))
        add_lofted_tube(
            bm_fur,
            [
                (arm_p0, 0.056, 0.052, arm_rot),
                (arm_p0 + arm_dir * 0.055, 0.052, 0.049, arm_rot),
                (arm_p0 + arm_dir * 0.105, 0.048, 0.046, arm_rot),
                (arm_p0 + arm_dir * 0.135, 0.042, 0.040, arm_rot),
                (arm_p0 + arm_dir * 0.156, 0.028, 0.026, arm_rot),
                (arm_p0 + arm_dir * 0.166, 0.012, 0.012, arm_rot),
            ],
            segs=14,
            cap_start=True,
            cap_end=True,
            mat_idx=0,
        )

    # Stubby cute legs & paws planted firmly on the hover-skateboard deck (Z = 0.075 .. 0.21)
    for side in (-1.0, 1.0):
        leg_x = side * 0.082
        leg_y = -0.018 if side < 0 else 0.022  # subtle dynamic skate stance!
        leg_rings = [
            ((leg_x, leg_y - 0.012, 0.074), 0.052, 0.068),
            ((leg_x, leg_y - 0.008, 0.105), 0.058, 0.066),
            ((leg_x, leg_y, 0.165), 0.060, 0.058),
            ((leg_x, leg_y, 0.215), 0.056, 0.054),
        ]
        add_lofted_tube(bm_fur, leg_rings, segs=14, cap_start=True, cap_end=True, mat_idx=0)

    # Cute curled plush cat tail swooping jauntily behind (+Y in Blender -> -Z in glTF)
    tail_pts = [
        (Vector((0.0, 0.132, 0.215)), 0.036),
        (Vector((0.025, 0.205, 0.228)), 0.038),
        (Vector((0.068, 0.268, 0.278)), 0.040),
        (Vector((0.098, 0.295, 0.348)), 0.041),
        (Vector((0.082, 0.272, 0.405)), 0.036),
    ]
    tail_rings = []
    for i, (pt, rad) in enumerate(tail_pts):
        if i == 0:
            tang = (tail_pts[1][0] - pt).normalized()
        elif i == len(tail_pts) - 1:
            tang = (pt - tail_pts[-2][0]).normalized()
        else:
            tang = (tail_pts[i + 1][0] - tail_pts[i - 1][0]).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(tang).to_matrix()
        tail_rings.append((pt, rad, rad, rot))
    add_lofted_tube(bm_fur, tail_rings, segs=12, cap_start=True, cap_end=True, mat_idx=0)
    add_uv_sphere(bm_fur, radius=0.038, u_segs=12, v_segs=10, center=tail_pts[-1][0], mat_idx=0)

    finalize_mesh("FurBody", bm_fur, mats["cat_fur"], parent=root, smooth=True, subsurf_levels=1)

    # --- 1B. InnerEars: Soft Pink Sculpted Ear Pillows ---
    bm_ie = bmesh.new()
    for side in (-1.0, 1.0):
        add_cat_ear(bm_ie, (side * 0.146, -0.024, head_cz + 0.136), side=side, scale=0.64, mat_idx=0)
    finalize_mesh("InnerEars", bm_ie, mats["pink_soft"], parent=root, smooth=True, subsurf_levels=1)

    # --- 1C. EyesGlossy: Shiny Round Black Vinyl Eyes + Tiny Crisp White Catchlight Dots ---
    bm_eyes = bmesh.new()
    for side in (-1.0, 1.0):
        ex = side * 0.092
        ey = -0.194
        ez = head_cz - 0.014
        # Glossy black vinyl button eye (mat_idx=0)
        add_uv_sphere(
            bm_eyes,
            radius=0.034,
            u_segs=16,
            v_segs=12,
            center=(ex, ey, ez),
            scale=(0.96, 0.62, 1.04),
            rot_euler=(0.0, 0.0, -side * 0.22),
            mat_idx=0,
        )
        # Primary crisp white specular catchlight dot (mat_idx=1)
        add_uv_sphere(
            bm_eyes,
            radius=0.0095,
            u_segs=10,
            v_segs=8,
            center=(ex - 0.011, ey - 0.018, ez + 0.012),
            mat_idx=1,
        )
        # Secondary tiny sparkle dot for Pop Mart Kawaii magic
        add_uv_sphere(
            bm_eyes,
            radius=0.0045,
            u_segs=8,
            v_segs=6,
            center=(ex + 0.009, ey - 0.019, ez - 0.009),
            mat_idx=1,
        )

    finalize_mesh("EyesGlossy", bm_eyes, [mats["eye_black"], mats["eye_catchlight"]], parent=root, smooth=True)

    # --- 1D. FaceDetail: Cute Pink Button Nose + Sculpted `:3` Mouth + Whiskers + Rosy Cheeks ---
    bm_face = bmesh.new()

    # Tiny pink rounded button nose (mat_idx=0)
    add_uv_sphere(
        bm_face,
        radius=0.018,
        u_segs=12,
        v_segs=10,
        center=(0.0, -0.212, head_cz - 0.036),
        scale=(1.22, 0.72, 0.85),
        mat_idx=0,
    )

    # Adorable `:3` curved cat smile (two tiny U-arcs meeting under nose, mat_idx=1)
    mouth_rot = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix()
    for side in (-1.0, 1.0):
        # Lower semicircle arc: rotate around Y so arc hangs like a U
        u_rot = Euler((math.pi * 0.5, math.pi, 0.0), "XYZ").to_matrix()
        add_torus(
            bm_face,
            major_r=0.017,
            minor_r=0.0042,
            major_segs=12,
            minor_segs=8,
            center=(side * 0.016, -0.207, head_cz - 0.056),
            rot_mat=u_rot,
            arc=math.pi,
            cap_ends=True,
            mat_idx=1,
        )

    # Tiny stubby cute whiskers on both cheeks (2 per side, mat_idx=1)
    for side in (-1.0, 1.0):
        for w_i, (dz, tilt) in enumerate(((0.004, 0.10), (-0.016, -0.10))):
            w_p0 = Vector((side * 0.155, -0.158, head_cz - 0.038 + dz))
            w_p1 = w_p0 + Vector((side * 0.056, -0.012, tilt * 0.05))
            w_dir = (w_p1 - w_p0).normalized()
            w_rot = Vector((0, 0, 1)).rotation_difference(w_dir).to_matrix()
            add_lofted_tube(
                bm_face,
                [
                    (w_p0, 0.0048, 0.0048, w_rot),
                    (w_p1, 0.0030, 0.0030, w_rot),
                ],
                segs=8,
                cap_start=True,
                cap_end=True,
                mat_idx=1,
            )

    # Soft rosy cheek blush pills (mat_idx=2)
    for side in (-1.0, 1.0):
        add_uv_sphere(
            bm_face,
            radius=0.028,
            u_segs=12,
            v_segs=10,
            center=(side * 0.132, -0.174, head_cz - 0.048),
            scale=(1.25, 0.35, 0.72),
            rot_euler=(0.0, 0.0, -side * 0.45),
            mat_idx=2,
        )

    finalize_mesh(
        "FaceDetail",
        bm_face,
        [mats["pink_nose"], mats["mouth_dark"], mats["cheek_blush"]],
        parent=root,
        smooth=True,
    )

    # --- 1E. ChefHat: Puffy 5-Lobe Pleated White Chef Toque Perched Jauntily Between the Ears! ---
    bm_hat = bmesh.new()
    hat_rot = Euler((-0.06, 0.08, 0.0), "XYZ").to_matrix()  # cute jaunty slight chef tilt!
    hat_base = Vector((0.0, 0.0, head_cz + 0.175))

    def hpt(lx, ly, lz):
        return hat_base + (hat_rot @ Vector((lx, ly, lz)))

    # Crisp pleated cylindrical chef band
    band_rings = [
        (hpt(0.0, 0.0, -0.015), 0.088, 0.084, hat_rot),
        (hpt(0.0, 0.0, 0.025), 0.092, 0.088, hat_rot),
        (hpt(0.0, 0.0, 0.068), 0.098, 0.094, hat_rot),
    ]
    add_lofted_tube(bm_hat, band_rings, segs=20, cap_start=True, cap_end=True, mat_idx=0)

    # Soft bottom rim cuff on chef hat
    add_torus(
        bm_hat,
        major_r=0.088,
        minor_r=0.012,
        major_segs=20,
        minor_segs=8,
        center=hpt(0.0, 0.0, 0.004),
        rot_mat=hat_rot,
        mat_idx=0,
    )

    # Puffy 5-lobe cloud-like chef toque crown!
    # Center top puff + 5 surrounding plump overlapping radial puffs
    add_uv_sphere(
        bm_hat,
        radius=0.082,
        u_segs=16,
        v_segs=12,
        center=hpt(0.0, 0.0, 0.145),
        scale=(1.08, 1.05, 0.92),
        mat_idx=0,
    )
    for k in range(5):
        ang = (2.0 * math.pi * k) / 5.0 + 0.3
        lx = math.cos(ang) * 0.068
        ly = math.sin(ang) * 0.064
        add_uv_sphere(
            bm_hat,
            radius=0.066,
            u_segs=14,
            v_segs=10,
            center=hpt(lx, ly, 0.118),
            scale=(1.06, 1.06, 0.96),
            mat_idx=0,
        )

    finalize_mesh("ChefHat", bm_hat, mats["chef_white"], parent=root, smooth=True, subsurf_levels=1)

    # --- 1F. ChefApron: Cute White Apron with Front Pocket, Collar Bow & Waist Tie ---
    bm_apron = bmesh.new()

    # Curved front apron bib + skirt wrapping smoothly around front belly (-Y)
    # Build curved patch grid from angle -72 deg to +72 deg around -Y
    a_cols = 10
    a_rows = 6
    apron_z_levels = [0.188, 0.228, 0.268, 0.308, 0.348, 0.382]
    apron_r_levels = [0.156, 0.168, 0.172, 0.164, 0.148, 0.130]
    apron_span_deg = [66.0, 68.0, 64.0, 48.0, 40.0, 36.0]

    outer_grid = []
    inner_grid = []
    for r_idx in range(a_rows):
        z = apron_z_levels[r_idx]
        rad = apron_r_levels[r_idx]
        half_ang = math.radians(apron_span_deg[r_idx])
        o_row, i_row = [], []
        for c_idx in range(a_cols + 1):
            t = -1.0 + 2.0 * (c_idx / a_cols)
            ang = t * half_ang
            # Front is -Y -> x = sin(ang), y = -cos(ang)
            nx = math.sin(ang)
            ny = -math.cos(ang)
            o_row.append(bm_apron.verts.new(Vector((nx * (rad + 0.010), ny * (rad * 0.93 + 0.010), z))))
            i_row.append(bm_apron.verts.new(Vector((nx * (rad - 0.004), ny * (rad * 0.93 - 0.004), z))))
        outer_grid.append(o_row)
        inner_grid.append(i_row)

    for r_i in range(a_rows - 1):
        for c_i in range(a_cols):
            # Front outer face
            f_out = bm_apron.faces.new(
                (outer_grid[r_i][c_i], outer_grid[r_i][c_i + 1], outer_grid[r_i + 1][c_i + 1], outer_grid[r_i + 1][c_i])
            )
            f_out.material_index = 0
            # Back inner face
            f_in = bm_apron.faces.new(
                (inner_grid[r_i][c_i + 1], inner_grid[r_i][c_i], inner_grid[r_i + 1][c_i], inner_grid[r_i + 1][c_i + 1])
            )
            f_in.material_index = 0

    # Stitch outer & inner borders cleanly for solid thickness
    for c_i in range(a_cols):
        # Bottom border
        f_b = bm_apron.faces.new((inner_grid[0][c_i], inner_grid[0][c_i + 1], outer_grid[0][c_i + 1], outer_grid[0][c_i]))
        f_b.material_index = 0
        # Top border
        f_t = bm_apron.faces.new(
            (outer_grid[-1][c_i], outer_grid[-1][c_i + 1], inner_grid[-1][c_i + 1], inner_grid[-1][c_i])
        )
        f_t.material_index = 0
    for r_i in range(a_rows - 1):
        # Left border
        f_l = bm_apron.faces.new(
            (inner_grid[r_i][0], outer_grid[r_i][0], outer_grid[r_i + 1][0], inner_grid[r_i + 1][0])
        )
        f_l.material_index = 0
        # Right border
        f_r = bm_apron.faces.new(
            (outer_grid[r_i][-1], inner_grid[r_i][-1], inner_grid[r_i + 1][-1], outer_grid[r_i + 1][-1])
        )
        f_r.material_index = 0

    # Cute stitched front pocket on apron belly!
    add_rounded_box(
        bm_apron,
        size=(0.098, 0.022, 0.068),
        center=(0.0, -0.166, 0.246),
        rot_euler=(0.06, 0.0, 0.0),
        bevel=0.008,
        bevel_segs=2,
        mat_idx=0,
    )

    # Waist strap wrapping around torso cleanly at Z = 0.292
    add_torus(
        bm_apron,
        major_r=0.162,
        minor_r=0.012,
        major_segs=24,
        minor_segs=8,
        center=(0.0, -0.004, 0.292),
        scale=(1.01, 0.94, 1.0),
        mat_idx=0,
    )

    # Cute pastel-pink chef neck ribbon / bow at collar (mat_idx=1)!
    add_torus(
        bm_apron,
        major_r=0.114,
        minor_r=0.013,
        major_segs=20,
        minor_segs=8,
        center=(0.0, -0.002, 0.390),
        scale=(1.02, 0.96, 1.0),
        mat_idx=1,
    )
    add_uv_sphere(bm_apron, radius=0.018, u_segs=10, v_segs=8, center=(0.0, -0.122, 0.388), mat_idx=1)
    for side in (-1.0, 1.0):
        add_uv_sphere(
            bm_apron,
            radius=0.022,
            u_segs=10,
            v_segs=8,
            center=(side * 0.026, -0.120, 0.388),
            scale=(1.25, 0.55, 0.78),
            rot_euler=(0.0, side * 0.18, -side * 0.22),
            mat_idx=1,
        )

    finalize_mesh("ChefApron", bm_apron, [mats["chef_white"], mats["pink_soft"]], parent=root, smooth=True, subsurf_levels=1)

    # --- 1G. HoverBoard: Rounded Pastel Skateboard Deck with Upturned Nose & Tail Kicktails ---
    bm_board = bmesh.new()

    # Build a smooth sculpted skateboard deck oriented along Y (-Y nose forward, +Y tail back)
    # Center deck at Z = 0.056, thickness = 0.028, width = 0.24, length = 0.56
    deck_stations = [
        # (y, half_width, z_center, half_thick)
        (-0.275, 0.055, 0.088, 0.011),  # upturned nose tip
        (-0.240, 0.100, 0.072, 0.013),  # nose curve
        (-0.175, 0.118, 0.058, 0.014),  # front foot flat
        (0.000, 0.120, 0.056, 0.014),   # center flat deck
        (0.175, 0.118, 0.058, 0.014),   # rear foot flat
        (0.240, 0.100, 0.072, 0.013),   # tail curve
        (0.275, 0.055, 0.088, 0.011),   # upturned tail tip
    ]

    # Create smooth oval cross-section rings along Y axis
    deck_rings = []
    ring_segs = 14
    for y_pos, hw, zc, ht in deck_stations:
        ring = []
        for i in range(ring_segs):
            a = (2.0 * math.pi * i) / ring_segs
            ca, sa = math.cos(a), math.sin(a)
            # Squircle rounded deck edge
            sx = math.copysign(abs(ca) ** 0.65, ca) * hw
            sz = math.copysign(abs(sa) ** 0.70, sa) * ht
            ring.append(bm_board.verts.new(Vector((sx, y_pos, zc + sz))))
        deck_rings.append(ring)

    for r_i in range(len(deck_rings) - 1):
        r0 = deck_rings[r_i]
        r1 = deck_rings[r_i + 1]
        for i in range(ring_segs):
            ni = (i + 1) % ring_segs
            f = bm_board.faces.new((r0[i], r1[i], r1[ni], r0[ni]))
            f.material_index = 0

    f_nose = bm_board.faces.new(deck_rings[0])
    f_nose.material_index = 0
    f_tail = bm_board.faces.new(list(reversed(deck_rings[-1])))
    f_tail.material_index = 0

    # Twin sleek thruster housings underneath deck (Z = 0.022 .. 0.048, mat_idx=1)
    for ty in (-0.135, 0.135):
        pod_rings = [
            ((0.0, ty, 0.048), 0.064, 0.064),
            ((0.0, ty, 0.026), 0.072, 0.072),
            ((0.0, ty, 0.018), 0.062, 0.062),
        ]
        add_lofted_tube(bm_board, pod_rings, segs=18, cap_start=True, cap_end=True, mat_idx=1)

    finalize_mesh("HoverBoard", bm_board, [mats["board_pastel"], mats["board_trim"]], parent=root, smooth=True, subsurf_levels=1)

    # --- 1H. BoardGlow: Twin Glowing Hover Thruster Rings Underneath (Z = 0.004 .. 0.022) ---
    bm_glow = bmesh.new()
    for ty in (-0.135, 0.135):
        add_torus(
            bm_glow,
            major_r=0.066,
            minor_r=0.014,
            major_segs=22,
            minor_segs=10,
            center=(0.0, ty, 0.015),
            mat_idx=0,
        )
        # Glowing thruster core disc tucked cleanly inside ring
        core_rings = [
            ((0.0, ty, 0.012), 0.048, 0.048),
            ((0.0, ty, 0.020), 0.052, 0.052),
        ]
        add_lofted_tube(bm_glow, core_rings, segs=16, cap_start=True, cap_end=True, mat_idx=0)

    finalize_mesh("BoardGlow", bm_glow, mats["board_glow"], parent=root, smooth=True)

    return root


# ---------------------------------------------------------------------------
# 2. EP.08 Soft Pillowy Beveled Marshmallow (centered at origin)
# ---------------------------------------------------------------------------
def build_marshmallow(mats, root_offset=(0.0, 0.0, 0.0)):
    bm = bmesh.new()

    # Smooth plump pillowy marshmallow profile along Z (-0.21 .. +0.21, radius ~0.175)
    # Subtle soft organic pillow waist fullness + smoothly domed cushioned end caps!
    rings = [
        ((0.0, 0.0, -0.212), 0.045, 0.045),
        ((0.0, 0.0, -0.206), 0.118, 0.118),
        ((0.0, 0.0, -0.184), 0.162, 0.162),
        ((0.0, 0.0, -0.130), 0.176, 0.176),
        ((0.0, 0.0, 0.000), 0.180, 0.180),
        ((0.0, 0.0, 0.130), 0.176, 0.176),
        ((0.0, 0.0, 0.184), 0.162, 0.162),
        ((0.0, 0.0, 0.206), 0.118, 0.118),
        ((0.0, 0.0, 0.212), 0.045, 0.045),
    ]
    add_lofted_tube(bm, rings, segs=22, cap_start=True, cap_end=True, mat_idx=0)

    obj = finalize_mesh(
        "MarshmallowMesh",
        bm,
        mats["marshmallow"],
        location=root_offset,
        smooth=True,
        subsurf_levels=2,
    )
    return obj


# ---------------------------------------------------------------------------
# 3. EP.08 Sculpted Multi-Segment Curved Golden Croissant (centered at origin)
# ---------------------------------------------------------------------------
def build_croissant(mats, root_offset=(0.0, 0.0, 0.0)):
    """
    Sculpts a plush designer-toy golden flaky croissant from 7 overlapping rolled
    dough segments curving along a graceful crescent arc, with crisp baked ridge
    contours between each rolled layer!
    """
    bm = bmesh.new()

    # Crescent centerline curve arching boldly in X-Z plane (classic bakery C-crescent silhouette!)
    def curve_pt(t):
        ang = t * 1.38
        x = 0.255 * math.sin(ang)
        y = 0.032 * (1.0 - math.cos(ang))
        z = 0.165 * (math.cos(ang) - 0.45)
        return Vector((x, y, z))

    def curve_tangent(t):
        dt = 0.005
        return (curve_pt(t + dt) - curve_pt(t - dt)).normalized()

    # Build continuous pinched-ridge 7-segment croissant shell along 36 densely sampled stations
    # with pronounced overlapping pillowed dough lobes separated by crisp flaky tuck grooves!
    # 7 lobes centered around t = -0.82, -0.58, -0.32, 0.0, +0.32, +0.58, +0.82
    groove_ts = [-0.70, -0.45, -0.18, 0.18, 0.45, 0.70]
    samples = 54
    rings = []

    for i in range(samples + 1):
        t = -1.0 + 2.0 * (i / samples)
        pt = curve_pt(t)
        tang = curve_tangent(t)
        rot = Vector((0, 0, 1)).rotation_difference(tang).to_matrix()

        # Overall plump croissant envelope (fat center -> cute tapered pinched crescent horns!)
        env = math.pow(max(0.0, 1.0 - t * t * 0.96), 0.62)
        base_r = 0.018 + 0.092 * env

        # Crisp flaky rolled-dough tuck creases at each segment boundary!
        crease = 1.0
        for gt in groove_ts:
            dist = abs(t - gt)
            if dist < 0.075:
                w = 1.0 - (dist / 0.075)
                crease *= 1.0 - 0.24 * (w * w)

        # Slight asymmetric puffiness on each rolled dough fold for authentic bakery silhouette!
        rx = base_r * crease * 0.96
        ry = base_r * crease * 1.08
        rings.append((pt, rx, ry, rot))

    add_lofted_tube(bm, rings, segs=18, cap_start=True, cap_end=True, mat_idx=0)

    # Add crisp overlapping dough-flap lip accents over the central 3 segments so the rolled flaky layers POP!
    for seg_t, rad_scale in ((-0.32, 0.86), (0.0, 1.02), (0.32, 0.86)):
        pt = curve_pt(seg_t)
        tang = curve_tangent(seg_t)
        rot = Vector((0, 0, 1)).rotation_difference(tang).to_matrix()
        add_torus(
            bm,
            major_r=0.074 * rad_scale,
            minor_r=0.016 * rad_scale,
            major_segs=18,
            minor_segs=8,
            center=pt + Vector((0.0, -0.004, 0.008)),
            rot_mat=rot,
            scale=(0.95, 1.08, 1.0),
            mat_idx=0,
        )

    obj = finalize_mesh(
        "CroissantMesh",
        bm,
        mats["croissant"],
        location=root_offset,
        smooth=True,
        subsurf_levels=1,
    )
    return obj


# ---------------------------------------------------------------------------
# Export & Verification Helpers
# ---------------------------------------------------------------------------
def gather_hierarchy(root_obj):
    out = [root_obj]
    for child in root_obj.children:
        out.extend(gather_hierarchy(child))
    return out


def compute_gltf_bounds_and_stats(objs):
    bpy.context.view_layer.update()
    min_g = Vector((1e9, 1e9, 1e9))
    max_g = Vector((-1e9, -1e9, -1e9))
    total_tris = 0
    for obj in objs:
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


def export_asset_at_origin(root_obj, glb_path: str, label: str):
    """Temporarily moves root_obj to (0,0,0), exports clean standalone GLB, restores position, and logs stats."""
    orig_loc = root_obj.location.copy()
    root_obj.location = Vector((0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    objs = gather_hierarchy(root_obj)
    min_g, max_g, total_tris = compute_gltf_bounds_and_stats(objs)

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = root_obj

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
    )

    file_kb = os.path.getsize(glb_path) / 1024.0
    print(f"\n---------------- {label} ----------------")
    print(f"GLB   : {glb_path} ({file_kb:.1f} KB)")
    print(f"TRIS  : {total_tris}")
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
    print("NODES:")
    for o in objs:
        extra = f" ({len(o.data.loop_triangles)} tris)" if o.type == "MESH" else ""
        print(f"  - {o.name} [{o.type}]{extra}")

    # Restore display layout offset for .blend showcase & trio preview render
    root_obj.location = orig_loc
    bpy.context.view_layer.update()


def render_trio_preview(filepath: str):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = filepath

    world = bpy.data.worlds.new("CloudSkyWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = srgb_to_linear(0x5EB6F2)
        bg.inputs[1].default_value = 0.85

    temp_objs = []

    def add_light(name, energy, color_hex, loc, rot_deg, size=2.2):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.color = srgb_to_linear(color_hex)[:3]
        ldata.size = size
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        lobj.location = Vector(loc)
        lobj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        scene.collection.objects.link(lobj)
        temp_objs.append(lobj)

    add_light("SunKey", 160.0, 0xFFF8EE, (2.2, -3.0, 2.8), (58, 0, 34), size=2.4)
    add_light("PastelFill", 80.0, 0xFFD9EE, (-2.6, -2.2, 1.6), (72, 0, -45), size=2.6)
    add_light("SkyRim", 110.0, 0x8CE8FF, (0.0, 2.6, 2.2), (62, 0, 180), size=2.6)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 46
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    cam_obj.location = Vector((0.18, -3.25, 0.72))
    direction = Vector((0.02, 0.0, 0.46)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    temp_objs.append(cam_obj)

    bpy.ops.render.render(write_still=True)

    for o in temp_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    scene.camera = None


def main():
    clear_scene()

    # Plush Pop Mart designer-toy pastel PBR materials matching EP.08 North-Star Target B
    mats = {
        # Neutral warm-pastel cream fur so Three.js can tint per-instance (matcha/pink/calico/lavender) cleanly!
        "cat_fur": make_material("Mat_CatFur", 0xF5EFE8, roughness=0.78, sheen_weight=0.55),
        "pink_soft": make_material("Mat_PinkSoft", 0xF8A6C0, roughness=0.62, sheen_weight=0.30),
        "pink_nose": make_material("Mat_PinkNose", 0xF484A8, roughness=0.38, coat_weight=0.30),
        "cheek_blush": make_material("Mat_CheekBlush", 0xFF9EB8, roughness=0.72),
        "eye_black": make_material("Mat_EyeGlossy", 0x0B0C11, roughness=0.06, coat_weight=1.0, coat_roughness=0.05),
        "eye_catchlight": make_material(
            "Mat_EyeCatchlight", 0xFFFFFF, roughness=0.05, emission_hex=0xFFFFFF, emission_strength=0.8
        ),
        "mouth_dark": make_material("Mat_MouthDark", 0x3D2B28, roughness=0.50),
        "chef_white": make_material("Mat_ChefWhite", 0xFCFAF7, roughness=0.64, sheen_weight=0.25),
        "board_pastel": make_material("Mat_BoardPastel", 0x9BE4FF, roughness=0.30, coat_weight=0.45),
        "board_trim": make_material("Mat_BoardTrim", 0xFFB8D8, roughness=0.35, coat_weight=0.30),
        "board_glow": make_material(
            "Mat_BoardGlow",
            0x5DF6FF,
            roughness=0.18,
            emission_hex=0x48F2FF,
            emission_strength=1.90,
        ),
        "marshmallow": make_material(
            "Mat_Marshmallow", 0xFFF6FA, roughness=0.38, coat_weight=0.22, sheen_weight=0.35
        ),
        "croissant": make_material(
            "Mat_CroissantGolden", 0xE29032, roughness=0.34, coat_weight=0.38, coat_roughness=0.18
        ),
    }

    # Place side-by-side for .blend & studio preview; each exports cleanly at (0, 0, 0)!
    cat_root = build_cat_chef(mats, root_offset=(0.0, 0.0, 0.0))
    mallow_obj = build_marshmallow(mats, root_offset=(-0.82, 0.0, 0.42))
    croissant_obj = build_croissant(mats, root_offset=(0.86, 0.0, 0.42))

    # Save master kit .blend
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    print("\n================ EP.08 PLUSH KIT EXPORT REPORT ================")
    print(f"BLEND : {BLEND_OUT}")
    export_asset_at_origin(cat_root, CAT_GLB, "EP.08 CAT-CHEF ON HOVER-SKATE")
    export_asset_at_origin(mallow_obj, MALLOW_GLB, "EP.08 PILLOWY MARSHMALLOW")
    export_asset_at_origin(croissant_obj, CROISSANT_GLB, "EP.08 GOLDEN CROISSANT")
    print("===============================================================\n")

    # Render trio studio preview PNG
    render_trio_preview(PREVIEW_OUT)


if __name__ == "__main__":
    main()
