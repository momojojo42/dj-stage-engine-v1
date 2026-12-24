"""
RANDOM.JO — Wave 2A Blender 5.3 High-Fashion Sculpting & glTF Export Pipeline
Script 3: build_crowd_kit.py (3× Detail Sculpted Trendy Crowd Archetypes for 2,500-Fan GPU Instancing)

Sculpts 4 distinct trendy stylized festival fan silhouettes exported as 4 SINGLE-MESH objects
inside ONE .glb (`public/assets/models/crowd_hero_archetypes.glb`):
  1. Fan_StreetHoodie   (~850-950 tris, H ~1.72m): oversized streetwear hoodie + draped rear hood,
                                                   wolf-cut bangs, crossbody strap, baggy cargos,
                                                   chunky kicks, raised dancing arms + Xylobands
  2. Fan_TwinBunRaver   (~850-950 tris, H ~1.72m): sculptural twin-buns + bangs, neon cyber-visor,
                                                   cropped jersey, pleated skirt/cargos, platform
                                                   boots, cheering arms + glowing Xylobands
  3. Fan_BucketHatVibe  (~850-950 tris, H ~1.72m): sloped-brim streetwear bucket hat, cyber-visor,
                                                   boxy jacket collar/hem, tapered pants, chunky
                                                   kicks, dynamic asymmetric rave arms + Xylobands
  4. Fan_CatBeanieCyber (~850-950 tris, H ~1.72m): sculpted cat-ear knit beanie + side hair locks,
                                                   cyber-visor, cropped tech vest + crossbody strap,
                                                   flared cargos, chunky sneakers, poised rave arms

CRITICAL GPU SHADER CONTRACT (glTF COLOR_0 via Blender BYTE_COLOR attribute "Col"):
  - R (partId):        0.05 = Skin | 0.30 = Top/Hoodie/Jacket | 0.55 = Pants/Shoes/Strap
                       0.80 = Hair/Hat/Beanie | 1.00 = Glowing Xyloband / Neon Visor Accent
  - G (armWaveWeight): 0.00 = Legs/Feet | 0.25-0.45 = Torso/Head | 0.75-1.00 = Arms/Forearms/Hands
  - B (shadeAO):       0.45-1.00 subtle crease & vertical ambient-occlusion shading gradient
  - A:                 1.00

Outputs:
  - blender/scenes/crowd_hero_archetypes.blend
  - public/assets/models/crowd_hero_archetypes.glb (<= 1.5 MB)
  - blender/previews/preview_crowd_kit_v2.png (4-fan studio lineup rendered by decoding Col channels!)
"""

import os
import math
import struct
import json
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(SCRIPT_DIR)
PROJECT_ROOT = os.path.dirname(BLENDER_DIR)
BLEND_OUT = os.path.join(BLENDER_DIR, "scenes", "crowd_hero_archetypes.blend")
GLB_OUT = os.path.join(PROJECT_ROOT, "public", "assets", "models", "crowd_hero_archetypes.glb")
PREVIEW_OUT = os.path.join(BLENDER_DIR, "previews", "preview_crowd_kit_v2.png")

os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)

# Semantic Part IDs (exact linear values in Col.R)
PART_SKIN = 0.05
PART_TOP = 0.30
PART_PANTS = 0.55
PART_HAIR = 0.80
PART_GLOW = 1.00


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(hex_rgb: int):
    r = ((hex_rgb >> 16) & 0xFF) / 255.0
    g = ((hex_rgb >> 8) & 0xFF) / 255.0
    b = (hex_rgb & 0xFF) / 255.0

    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (conv(r), conv(g), conv(b), 1.0)


def linear_to_srgb(c: float) -> float:
    c = max(0.0, min(1.0, c))
    return c * 12.92 if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055


# ---------------------------------------------------------------------------
# Tagged BMesh Builder (stores EXACT linear RGBA -> glTF COLOR_0 via BYTE_COLOR sRGB encoding!)
# ---------------------------------------------------------------------------
class TaggedFanBuilder:
    def __init__(self, name: str):
        self.name = name
        self.bm = bmesh.new()
        self.col_layer = self.bm.loops.layers.color.new("Col")

    def _paint_faces(self, faces, part_id: float, arm_w_fn, ao_bias: float = 0.0):
        for f in faces:
            if not f.is_valid:
                continue
            f.smooth = True
            for loop in f.loops:
                p = loop.vert.co
                w = arm_w_fn(p) if callable(arm_w_fn) else float(arm_w_fn)
                w = max(0.0, min(1.0, w))
                z_ao = 0.50 + 0.46 * max(0.0, min(1.0, p.z / 1.72))
                inner_ao = 0.03 if abs(p.x) > 0.07 else -0.02
                ao = max(0.45, min(1.00, z_ao + inner_ao + ao_bias))
                # Encode desired LINEAR (part_id, w, ao) into BYTE_COLOR sRGB so Blender glTF exporter outputs EXACT linear values!
                loop[self.col_layer] = (linear_to_srgb(part_id), linear_to_srgb(w), linear_to_srgb(ao), 1.0)

    def add_tube(self, rings, segs=8, cap_start=True, cap_end=True, part_id=PART_TOP, arm_w=0.30, ao_bias=0.0, squircle=1.0):
        created = []
        for item in rings:
            c = Vector(item[0])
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
                ring.append(self.bm.verts.new(c + (rot @ Vector((ca * rx, sa * ry, 0.0)))))
            created.append(ring)

        new_faces = []
        for r_i in range(len(created) - 1):
            r0, r1 = created[r_i], created[r_i + 1]
            for i in range(segs):
                ni = (i + 1) % segs
                new_faces.append(self.bm.faces.new((r0[i], r0[ni], r1[ni], r1[i])))
        if cap_start and created:
            new_faces.append(self.bm.faces.new(list(reversed(created[0]))))
        if cap_end and created:
            new_faces.append(self.bm.faces.new(created[-1]))
        self._paint_faces(new_faces, part_id, arm_w, ao_bias)
        return created

    def add_path_tube(self, pts, radii, segs=6, cap_start=True, cap_end=True, part_id=PART_TOP, arm_w=0.85, ao_bias=0.0):
        rings = []
        prev_t, prev_u = None, None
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
                ref = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
                u = ref.cross(t).normalized()
            else:
                u = prev_t.rotation_difference(t) @ prev_u
                u = (u - t * u.dot(t)).normalized()
            v = t.cross(u).normalized()
            rot = Matrix((u, v, t)).transposed()
            prev_t, prev_u = t, u
            r = radii[idx] if (isinstance(radii, list) and len(radii) == len(pts)) else radii
            rx, ry = (r[0], r[1]) if isinstance(r, (list, tuple)) else (r, r)
            rings.append((p, rx, ry, rot))
        return self.add_tube(rings, segs=segs, cap_start=cap_start, cap_end=cap_end, part_id=part_id, arm_w=arm_w, ao_bias=ao_bias)

    def add_sphere(self, radius, u_segs=10, v_segs=7, center=(0, 0, 0), scale=(1, 1, 1), rot_euler=(0, 0, 0), part_id=PART_SKIN, arm_w=0.40, ao_bias=0.0):
        ret = bmesh.ops.create_uvsphere(self.bm, u_segments=u_segs, v_segments=v_segs, radius=radius)
        verts = ret["verts"]
        m = (
            Matrix.Translation(Vector(center))
            @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        )
        bmesh.ops.transform(self.bm, matrix=m, verts=verts)
        faces = list({f for v in verts for f in v.link_faces})
        self._paint_faces(faces, part_id, arm_w, ao_bias)
        return verts

    def add_box(self, size, center=(0, 0, 0), rot_euler=(0, 0, 0), bevel=0.005, part_id=PART_TOP, arm_w=0.30, ao_bias=0.0):
        ret = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = ret["verts"]
        bmesh.ops.transform(self.bm, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)), verts=verts)
        if bevel > 0.0:
            edges = list({e for v in verts for e in v.link_edges})
            bev = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=1, profile=0.5, affect="EDGES", clamp_overlap=True,
            )
            verts = [v for v in (set(verts) | set(bev["verts"])) if v.is_valid]
        xform = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=xform, verts=verts)
        faces = list({f for v in verts for f in v.link_faces})
        self._paint_faces(faces, part_id, arm_w, ao_bias)

    def add_torus(self, major_r, minor_r, major_segs=10, minor_segs=5, center=(0, 0, 0), rot_mat=None, scale=(1, 1, 1), arc=2.0 * math.pi, part_id=PART_GLOW, arm_w=0.92, ao_bias=0.08):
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
                ring.append(self.bm.verts.new(c + (rot_mat @ pt)))
            rings.append(ring)
        new_faces = []
        for i in range(major_segs):
            r0, r1 = rings[i], rings[(i + 1) % len(rings)]
            for j in range(minor_segs):
                nj = (j + 1) % minor_segs
                new_faces.append(self.bm.faces.new((r0[j], r1[j], r1[nj], r0[nj])))
        if not closed:
            new_faces.append(self.bm.faces.new(list(reversed(rings[0]))))
            new_faces.append(self.bm.faces.new(rings[-1]))
        self._paint_faces(new_faces, part_id, arm_w, ao_bias)

    def add_cone_ear(self, base_c, tip_c, rx, ry, segs=6, part_id=PART_HAIR, arm_w=0.42, ao_bias=0.06):
        b = Vector(base_c)
        t = Vector(tip_c)
        axis = (t - b).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(axis).to_matrix()
        ring = [self.bm.verts.new(b + (rot @ Vector((math.cos(2 * math.pi * i / segs) * rx, math.sin(2 * math.pi * i / segs) * ry, 0)))) for i in range(segs)]
        apex = self.bm.verts.new(t)
        faces = [self.bm.faces.new(list(reversed(ring)))]
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append(self.bm.faces.new((ring[i], ring[ni], apex)))
        self._paint_faces(faces, part_id, arm_w, ao_bias)

    def finalize(self, material):
        # Strictly ground min Z to 0.0000 and normalize height cleanly to ~1.72m!
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        min_z = min(v.co.z for v in self.bm.verts)
        for v in self.bm.verts:
            v.co.z -= min_z

        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        # Ensure BYTE_COLOR attribute "Col" is active for glTF COLOR_0 export!
        ca = mesh.color_attributes.get("Col")
        if ca is None:
            ca = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        mesh.color_attributes.active_color = ca
        mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(ca)

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(material)
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()
        return obj


# ---------------------------------------------------------------------------
# Shared Trendy Stylized Crowd Silhouette Helpers (~850-980 tris total per fan!)
# ---------------------------------------------------------------------------
def add_crowd_legs_and_kicks(fb: TaggedFanBuilder, flare=0.095, cropped_skirt=False, boot_h=0.14):
    # Grounded chunky platform sneakers / boots strictly at Z = 0.000! (armWaveWeight = 0.0!)
    for s in (-1.0, 1.0):
        fx = s * 0.102
        fy = -0.018
        rot = Euler((0, 0, -s * 0.12), "XYZ").to_matrix()
        # Platform sole + sculpted toe/collar
        fb.add_tube(
            [
                ((fx, fy - 0.018, 0.000), 0.062, 0.122, rot),
                ((fx, fy - 0.018, 0.056), 0.068, 0.128, rot),
                ((fx, fy - 0.004, boot_h), 0.056, 0.072, rot),
            ],
            segs=7, part_id=PART_PANTS, arm_w=0.0, ao_bias=-0.06, squircle=0.88,
        )
        # Pants or bare legs above boots
        if cropped_skirt:
            fb.add_tube(
                [
                    ((fx, 0.0, boot_h - 0.01), 0.050, 0.052),
                    ((fx * 0.96, -0.004, 0.48), 0.056, 0.058),
                    ((fx * 0.90, 0.0, 0.72), 0.068, 0.068),
                ],
                segs=7, part_id=PART_SKIN, arm_w=0.0, ao_bias=0.0,
            )
        else:
            fb.add_tube(
                [
                    ((fx, 0.0, boot_h - 0.01), 0.060, 0.060),
                    ((fx * 0.98, -0.008, 0.38), flare, flare * 0.96),
                    ((fx * 0.94, -0.010, 0.62), flare * 0.94, flare * 0.92),
                    ((fx * 0.86, 0.0, 0.86), 0.086, 0.086),
                ],
                segs=7, part_id=PART_PANTS, arm_w=0.0, ao_bias=-0.02,
            )

    if cropped_skirt:
        # Pleated flared festival streetwear skirt (Z = 0.60 .. 0.93)
        fb.add_tube(
            [
                ((0, 0, 0.60), 0.198, 0.150),
                ((0, 0, 0.76), 0.172, 0.128),
                ((0, 0, 0.92), 0.142, 0.102),
            ],
            segs=10, part_id=PART_PANTS, arm_w=lambda p: 0.0 if p.z < 0.88 else 0.12, ao_bias=-0.02,
        )
    else:
        # Pelvis bridge
        fb.add_tube(
            [
                ((0, 0, 0.76), 0.160, 0.114),
                ((0, 0, 0.92), 0.156, 0.110),
            ],
            segs=8, part_id=PART_PANTS, arm_w=lambda p: 0.0 if p.z < 0.88 else 0.12, ao_bias=-0.02, squircle=0.92,
        )


def add_crowd_head_and_neck(fb: TaggedFanBuilder, neck_z=1.37, head_cz=1.545, slim=False):
    # Neck extending cleanly into torso & head (skin, armWaveWeight = 0.36)
    fb.add_tube([((0, 0, neck_z - 0.02), 0.048, 0.046), ((0, 0, neck_z + 0.11), 0.044, 0.042)], segs=6, part_id=PART_SKIN, arm_w=0.36, ao_bias=-0.04)
    # Sculpted stylized head (oval V-line)
    verts = fb.add_sphere(0.112, u_segs=9, v_segs=6, center=(0, 0, head_cz), scale=(0.95 if slim else 1.0, 0.96, 1.08), part_id=PART_SKIN, arm_w=0.40, ao_bias=0.04)
    for v in verts:
        dz = v.co.z - head_cz
        if dz < -0.015:
            t = min(1.0, (-0.015 - dz) / 0.108)
            v.co.x *= 1.0 - (0.28 if slim else 0.20) * (t ** 1.5)


def add_crowd_rave_arm(fb: TaggedFanBuilder, pts, sleeve_split_idx, sleeve_r, bare_r, side, has_long_sleeve=False):
    """Sculpts a continuous poised dancing/cheering arm with smooth armWaveWeight 0.75->1.00 & prominent glowing Xyloband!"""
    sh = Vector(pts[0])
    tip = Vector(pts[-1])
    total_len = max(0.01, (tip - sh).length)

    def arm_w_fn(p):
        t = min(1.0, (p - sh).length / total_len)
        return 0.75 + 0.25 * t

    if has_long_sleeve:
        fb.add_path_tube(pts, [sleeve_r, sleeve_r * 0.90, sleeve_r * 0.78, bare_r * 1.15], segs=6, part_id=PART_TOP, arm_w=arm_w_fn, ao_bias=0.02)
    else:
        # Smoothly overlapped short sleeve + continuous bare arm (zero elbow gap!)
        p_mid = Vector(pts[0]).lerp(Vector(pts[1]), 0.85)
        fb.add_path_tube([pts[0], p_mid], [sleeve_r, sleeve_r * 0.88], segs=6, part_id=PART_TOP, arm_w=arm_w_fn, ao_bias=0.02)
        fb.add_path_tube([p_mid, pts[1], pts[2], pts[3]], [bare_r * 1.15, bare_r * 1.05, bare_r * 0.92, bare_r * 0.80], segs=6, part_id=PART_SKIN, arm_w=arm_w_fn, ao_bias=0.04)

    # Prominent Glowing Xyloband Cuff Ring right above wrist (PART_GLOW = 1.00, armWaveWeight = 0.95!)
    w_dir = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
    band_c = Vector(pts[-1]) - w_dir * 0.024
    band_rot = Vector((0, 0, 1)).rotation_difference(w_dir).to_matrix()
    fb.add_torus(bare_r * 1.22, 0.011, major_segs=7, minor_segs=4, center=band_c, rot_mat=band_rot, part_id=PART_GLOW, arm_w=0.95, ao_bias=0.10)

    # Stylized raised hand / fist
    hand_c = Vector(pts[-1]) + w_dir * 0.036
    fb.add_sphere(0.034, u_segs=6, v_segs=4, center=hand_c, scale=(0.88, 0.72, 1.18), rot_euler=band_rot.to_euler("XYZ"), part_id=PART_SKIN, arm_w=1.00, ao_bias=0.05)


# ---------------------------------------------------------------------------
# Archetype 1: Fan_StreetHoodie
# ---------------------------------------------------------------------------
def build_fan_street_hoodie(mat):
    fb = TaggedFanBuilder("Fan_StreetHoodie")
    add_crowd_legs_and_kicks(fb, flare=0.098, cropped_skirt=False, boot_h=0.14)

    # Oversized streetwear hoodie torso with boxy hem & rounded shoulders
    fb.add_tube(
        [
            ((0, 0, 0.88), 0.178, 0.126),
            ((0, -0.004, 1.08), 0.194, 0.136),
            ((0, -0.004, 1.28), 0.204, 0.136),
            ((0, 0, 1.38), 0.168, 0.114),
            ((0, 0, 1.42), 0.088, 0.080),
        ],
        segs=9, part_id=PART_TOP, arm_w=lambda p: 0.25 + 0.14 * max(0.0, (p.z - 0.88) / 0.54), ao_bias=0.0, squircle=0.88,
    )
    # Sculpted draped rear hoodie collar/hood!
    fb.add_torus(0.102, 0.034, major_segs=10, minor_segs=5, center=(0, 0.048, 1.39), rot_mat=Euler((0.42, 0, 0), "XYZ").to_matrix(), scale=(1.12, 0.96, 0.90), part_id=PART_TOP, arm_w=0.38, ao_bias=-0.04)
    # Diagonal crossbody tech strap cleanly draped over hoodie chest
    fb.add_path_tube([(-0.14, -0.095, 1.37), (-0.02, -0.156, 1.15), (0.14, -0.110, 0.92)], (0.016, 0.008), segs=4, part_id=PART_PANTS, arm_w=0.30, ao_bias=-0.04)

    # Head + Wolf-Cut Hair Silhouette!
    add_crowd_head_and_neck(fb, neck_z=1.39, head_cz=1.555, slim=False)
    fb.add_sphere(0.118, u_segs=8, v_segs=5, center=(0, 0.014, 1.588), scale=(1.06, 1.06, 0.94), part_id=PART_HAIR, arm_w=0.42, ao_bias=0.04)
    # Front swept bangs + rear wolf-cut nape flare
    fb.add_box((0.155, 0.056, 0.052), (0.0, -0.098, 1.622), rot_euler=(-0.24, 0, 0), bevel=0.012, part_id=PART_HAIR, arm_w=0.42, ao_bias=0.04)
    fb.add_box((0.165, 0.068, 0.110), (0.0, 0.096, 1.495), rot_euler=(0.18, 0, 0), bevel=0.012, part_id=PART_HAIR, arm_w=0.40, ao_bias=-0.03)

    # Raised cheering festival arms with hoodie sleeves + glowing Xylobands!
    add_crowd_rave_arm(fb, [(-0.175, 0, 1.33), (-0.27, -0.07, 1.24), (-0.30, -0.16, 1.42), (-0.26, -0.19, 1.64)], 1, 0.060, 0.034, -1.0, has_long_sleeve=True)
    add_crowd_rave_arm(fb, [(0.175, 0, 1.33), (0.27, -0.07, 1.24), (0.30, -0.16, 1.42), (0.26, -0.19, 1.64)], 1, 0.060, 0.034, 1.0, has_long_sleeve=True)

    return fb.finalize(mat)


# ---------------------------------------------------------------------------
# Archetype 2: Fan_TwinBunRaver
# ---------------------------------------------------------------------------
def build_fan_twin_bun_raver(mat):
    fb = TaggedFanBuilder("Fan_TwinBunRaver")
    add_crowd_legs_and_kicks(fb, flare=0.085, cropped_skirt=True, boot_h=0.22)

    # Midriff + Cropped Streetwear Rave Jersey
    fb.add_tube([((0, 0, 0.90), 0.128, 0.092), ((0, 0, 1.04), 0.124, 0.090)], segs=8, part_id=PART_SKIN, arm_w=0.26, ao_bias=0.0)
    fb.add_tube(
        [
            ((0, -0.004, 1.03), 0.146, 0.104),
            ((0, -0.012, 1.18), 0.164, 0.120),
            ((0, -0.004, 1.34), 0.150, 0.102),
            ((0, 0, 1.39), 0.082, 0.072),
        ],
        segs=9, part_id=PART_TOP, arm_w=lambda p: 0.28 + 0.12 * max(0.0, (p.z - 1.03) / 0.36), ao_bias=0.02, squircle=0.92,
    )

    # Head + Sculptural High Twin-Buns + Glowing Cyber-Visor Shades!
    add_crowd_head_and_neck(fb, neck_z=1.37, head_cz=1.535, slim=True)
    fb.add_sphere(0.116, u_segs=8, v_segs=5, center=(0, 0.014, 1.560), scale=(1.04, 1.02, 0.94), part_id=PART_HAIR, arm_w=0.42, ao_bias=0.04)
    for s in (-1.0, 1.0):
        fb.add_sphere(0.060, u_segs=7, v_segs=5, center=(s * 0.110, 0.018, 1.650), part_id=PART_HAIR, arm_w=0.44, ao_bias=0.08)
        fb.add_box((0.036, 0.038, 0.128), (s * 0.106, -0.046, 1.515), rot_euler=(0.08, s * 0.10, 0), bevel=0.008, part_id=PART_HAIR, arm_w=0.41, ao_bias=0.02)
    fb.add_torus(0.110, 0.015, major_segs=8, minor_segs=4, center=(0.0, -0.012, 1.540), rot_mat=Euler((0, 0, math.pi), "XYZ").to_matrix(), scale=(1.02, 1.06, 1.35), arc=math.pi * 0.72, part_id=PART_GLOW, arm_w=0.43, ao_bias=0.10)

    # Dynamic cheering arms (short sleeves + bare forearms + glowing Xylobands!)
    add_crowd_rave_arm(fb, [(-0.145, 0, 1.32), (-0.24, -0.05, 1.30), (-0.28, -0.12, 1.48), (-0.23, -0.15, 1.68)], 1, 0.048, 0.028, -1.0, has_long_sleeve=False)
    add_crowd_rave_arm(fb, [(0.145, 0, 1.32), (0.24, -0.05, 1.30), (0.28, -0.12, 1.48), (0.23, -0.15, 1.68)], 1, 0.048, 0.028, 1.0, has_long_sleeve=False)

    return fb.finalize(mat)


# ---------------------------------------------------------------------------
# Archetype 3: Fan_BucketHatVibe
# ---------------------------------------------------------------------------
def build_fan_bucket_hat(mat):
    fb = TaggedFanBuilder("Fan_BucketHatVibe")
    add_crowd_legs_and_kicks(fb, flare=0.088, cropped_skirt=False, boot_h=0.14)

    # Tailored Boxy Festival Overshirt / Jacket Torso with Sculpted Lapel Collar!
    fb.add_tube(
        [
            ((0, 0, 0.87), 0.172, 0.122),
            ((0, -0.004, 1.12), 0.186, 0.132),
            ((0, -0.004, 1.30), 0.196, 0.132),
            ((0, 0, 1.39), 0.158, 0.108),
            ((0, 0, 1.42), 0.082, 0.074),
        ],
        segs=9, part_id=PART_TOP, arm_w=lambda p: 0.25 + 0.14 * max(0.0, (p.z - 0.87) / 0.55), ao_bias=0.0, squircle=0.90,
    )
    # Crisp streetwear collar lapels
    fb.add_torus(0.086, 0.020, major_segs=10, minor_segs=4, center=(0, -0.004, 1.405), scale=(1.12, 0.96, 1.1), part_id=PART_TOP, arm_w=0.38, ao_bias=0.02)

    # Head + Iconic Coachella/Seoul Sloped-Brim Bucket Hat + Sleek Glowing Visor Shades!
    add_crowd_head_and_neck(fb, neck_z=1.39, head_cz=1.550, slim=False)
    # Hair peeking below bucket hat at rear
    fb.add_sphere(0.114, u_segs=8, v_segs=5, center=(0, 0.022, 1.545), scale=(1.02, 1.0, 0.86), part_id=PART_HAIR, arm_w=0.41, ao_bias=-0.02)
    # Bucket hat crown + sloped wide brim (reaches Z ~ 1.725m!)
    fb.add_tube(
        [
            ((0, 0.002, 1.572), 0.186, 0.192),
            ((0, 0.002, 1.616), 0.124, 0.128),
            ((0, 0.002, 1.702), 0.112, 0.116),
            ((0, 0.002, 1.720), 0.096, 0.100),
        ],
        segs=9, part_id=PART_HAIR, arm_w=0.43, ao_bias=0.06,
    )
    fb.add_torus(0.123, 0.009, major_segs=9, minor_segs=4, center=(0, 0.002, 1.624), part_id=PART_GLOW, arm_w=0.43, ao_bias=0.10)
    fb.add_box((0.156, 0.022, 0.032), (0, -0.108, 1.552), bevel=0.005, part_id=PART_GLOW, arm_w=0.42, ao_bias=0.08)

    # Dynamic asymmetric dancing pose (left arm raised high vibing, right poised mid-chest!)
    add_crowd_rave_arm(fb, [(-0.165, 0, 1.33), (-0.26, -0.06, 1.28), (-0.29, -0.14, 1.48), (-0.24, -0.16, 1.68)], 1, 0.055, 0.032, -1.0, has_long_sleeve=False)
    add_crowd_rave_arm(fb, [(0.165, 0, 1.33), (0.25, -0.08, 1.18), (0.23, -0.22, 1.18), (0.14, -0.28, 1.30)], 1, 0.055, 0.032, 1.0, has_long_sleeve=False)

    return fb.finalize(mat)


# ---------------------------------------------------------------------------
# Archetype 4: Fan_CatBeanieCyber
# ---------------------------------------------------------------------------
def build_fan_cat_beanie(mat):
    fb = TaggedFanBuilder("Fan_CatBeanieCyber")
    add_crowd_legs_and_kicks(fb, flare=0.104, cropped_skirt=False, boot_h=0.16)

    # Cropped Techwear Vest / Jacket + Crossbody Strap
    fb.add_tube(
        [
            ((0, 0, 0.90), 0.164, 0.116),
            ((0, -0.006, 1.12), 0.182, 0.128),
            ((0, -0.004, 1.30), 0.188, 0.126),
            ((0, 0, 1.39), 0.150, 0.104),
            ((0, 0, 1.42), 0.080, 0.072),
        ],
        segs=9, part_id=PART_TOP, arm_w=lambda p: 0.25 + 0.14 * max(0.0, (p.z - 0.90) / 0.52), ao_bias=0.0, squircle=0.90,
    )
    # Crossbody sling strap + chest pouch cleanly draped over vest front!
    fb.add_path_tube([(0.14, -0.088, 1.37), (0.01, -0.146, 1.16), (-0.13, -0.105, 0.94)], (0.015, 0.007), segs=4, part_id=PART_PANTS, arm_w=0.30, ao_bias=-0.04)
    fb.add_box((0.092, 0.036, 0.066), (0.01, -0.152, 1.16), rot_euler=(0, 0, 0.45), bevel=0.006, part_id=PART_PANTS, arm_w=0.30, ao_bias=-0.02)

    # Head + Iconic Tokyo/Shanghai Sculpted Cat-Ear Knit Beanie + Cyber-Visor!
    add_crowd_head_and_neck(fb, neck_z=1.38, head_cz=1.540, slim=True)
    fb.add_sphere(0.118, u_segs=8, v_segs=5, center=(0, 0.008, 1.584), scale=(1.03, 1.04, 0.98), part_id=PART_HAIR, arm_w=0.42, ao_bias=0.04)
    fb.add_torus(0.114, 0.022, major_segs=9, minor_segs=4, center=(0, 0.004, 1.586), rot_mat=Euler((-0.14, 0, 0), "XYZ").to_matrix(), scale=(1.02, 1.04, 1.25), part_id=PART_HAIR, arm_w=0.42, ao_bias=0.02)
    for s in (-1.0, 1.0):
        fb.add_cone_ear((s * 0.072, 0.006, 1.662), (s * 0.112, 0.008, 1.724), 0.042, 0.030, segs=5, part_id=PART_HAIR, arm_w=0.44, ao_bias=0.08)
        fb.add_box((0.034, 0.036, 0.122), (s * 0.104, -0.038, 1.505), bevel=0.007, part_id=PART_HAIR, arm_w=0.41, ao_bias=0.0)
    fb.add_torus(0.108, 0.014, major_segs=8, minor_segs=4, center=(0, -0.012, 1.544), rot_mat=Euler((0, 0, math.pi), "XYZ").to_matrix(), scale=(1.02, 1.06, 1.30), arc=math.pi * 0.68, part_id=PART_GLOW, arm_w=0.42, ao_bias=0.10)

    # Poised festival rave arms with long sleeves + prominent glowing Xyloband cuffs!
    add_crowd_rave_arm(fb, [(-0.160, 0, 1.32), (-0.25, -0.08, 1.20), (-0.24, -0.22, 1.28), (-0.17, -0.27, 1.46)], 1, 0.052, 0.030, -1.0, has_long_sleeve=True)
    add_crowd_rave_arm(fb, [(0.160, 0, 1.32), (0.25, -0.07, 1.26), (0.28, -0.15, 1.45), (0.23, -0.18, 1.65)], 1, 0.052, 0.030, 1.0, has_long_sleeve=True)

    return fb.finalize(mat)


# ---------------------------------------------------------------------------
# Verification of Exported glTF COLOR_0 & Decoded Preview Render
# ---------------------------------------------------------------------------
def verify_glb_color0(glb_path):
    with open(glb_path, "rb") as f:
        data = f.read()
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20: 20 + jlen])
    bin_off = 20 + jlen + 8
    print("GLB COLOR_0 VERIFICATION:")
    for m in j.get("meshes", []):
        prim = m["primitives"][0]
        assert "COLOR_0" in prim["attributes"], f"Missing COLOR_0 on {m['name']}!"
        acc = j["accessors"][prim["attributes"]["COLOR_0"]]
        bv = j["bufferViews"][acc["bufferView"]]
        start = bin_off + bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        count = acc["count"]
        rs, gs, bs = [], [], []
        if acc["componentType"] == 5123:  # UNSIGNED_SHORT normalized
            for k in range(count):
                r, g, b, a = struct.unpack_from("<4H", data, start + k * 8)
                rs.append(r / 65535.0)
                gs.append(g / 65535.0)
                bs.append(b / 65535.0)
        elif acc["componentType"] == 5126:
            for k in range(count):
                r, g, b, a = struct.unpack_from("<4f", data, start + k * 16)
                rs.append(r)
                gs.append(g)
                bs.append(b)
        unique_r = sorted({round(v, 2) for v in rs})
        print(f"  - {m['name']:20s}: verts={count:4d} | partIds(R)={unique_r} | armW(G)=[{min(gs):.2f},{max(gs):.2f}] | AO(B)=[{min(bs):.2f},{max(bs):.2f}]")


def make_preview_decoder_material(top_hex, pants_hex, hair_hex, glow_hex):
    """Temporary studio QA material decoding Col.R (partId) & Col.B (shadeAO) to verify every painted region!"""
    mat = bpy.data.materials.new("PreviewCrowdDecoder")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.62
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Col"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(attr.outputs["Color"], sep.inputs["Color"])

    # ColorRamp on R (partId) using CONSTANT interpolation at exact thresholds:
    # 0.05 Skin | 0.30 Top | 0.55 Pants | 0.80 Hair/Hat | 1.00 Glow!
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    elems = ramp.color_ramp.elements
    elems[0].position = 0.0
    elems[0].color = (0.92, 0.71, 0.56, 1.0)  # Fair warm Asian skin
    elems[1].position = 0.18
    elems[1].color = srgb_to_linear(top_hex)
    e2 = ramp.color_ramp.elements.new(0.42)
    e2.color = srgb_to_linear(pants_hex)
    e3 = ramp.color_ramp.elements.new(0.68)
    e3.color = srgb_to_linear(hair_hex)
    e4 = ramp.color_ramp.elements.new(0.90)
    e4.color = srgb_to_linear(glow_hex)
    nt.links.new(sep.outputs["Red"], ramp.inputs["Fac"])

    # Multiply Base Color by shadeAO (Blue channel)
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.75
    nt.links.new(ramp.outputs["Color"], mix_ao.inputs["A"])
    nt.links.new(sep.outputs["Blue"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    # Glow mask when Red > 0.90 -> drives Emission Strength for Xylobands & Visors!
    gt = nt.nodes.new("ShaderNodeMath")
    gt.operation = "GREATER_THAN"
    gt.inputs[1].default_value = 0.90
    nt.links.new(sep.outputs["Red"], gt.inputs[0])
    mul_em = nt.nodes.new("ShaderNodeMath")
    mul_em.operation = "MULTIPLY"
    mul_em.inputs[1].default_value = 2.2
    nt.links.new(gt.outputs["Value"], mul_em.inputs[0])
    bsdf.inputs["Emission Color"].default_value = srgb_to_linear(glow_hex)
    nt.links.new(mul_em.outputs["Value"], bsdf.inputs["Emission Strength"])
    return mat


def render_crowd_lineup(objs, filepath):
    offsets = [-1.50, -0.50, 0.50, 1.50]
    palettes = [
        (0xDCE4F0, 0x1A2232, 0x1B1D26, 0x30F8FF),  # StreetHoodie: frost-white hoodie + cyan Xylobands
        (0xE85888, 0x161B26, 0x181922, 0x30F8FF),  # TwinBunRaver: coral-pink cropped top + cyan visor/bands
        (0x28406E, 0x1A202B, 0xE6EEF8, 0xFF70D8),  # BucketHatVibe: navy overshirt + white bucket hat + pink glow
        (0x1C2332, 0x263248, 0x181A24, 0x30F8FF),  # CatBeanieCyber: obsidian cyber vest + cat beanie + cyan glow
    ]
    orig_mats = []
    for o, ox, pal in zip(objs, offsets, palettes):
        o.location = Vector((ox, 0.0, 0.0))
        orig_mats.append(o.data.materials[0])
        o.data.materials[0] = make_preview_decoder_material(*pal)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 860
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("CrowdStudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = srgb_to_linear(0x142034)
        bg.inputs[1].default_value = 0.72

    temp_objs = []

    def add_light(name, energy, color_hex, loc, target, size=3.4):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.color = srgb_to_linear(color_hex)[:3]
        ld.size = size
        lo = bpy.data.objects.new(name=name, object_data=ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
        temp_objs.append(lo)

    add_light("KeyLight", 320.0, 0xFFF8F0, (2.4, -4.4, 3.2), (0, 0, 0.95), size=3.6)
    add_light("FillLight", 150.0, 0xE6F2FF, (-3.0, -3.6, 2.2), (0, 0, 0.95), size=4.0)
    add_light("CyanRim", 200.0, 0x38F8FF, (-2.8, 2.8, 2.6), (0, 0, 0.95), size=3.0)

    cam_d = bpy.data.cameras.new("CrowdCam")
    cam_d.lens = 48
    cam_o = bpy.data.objects.new("CrowdCam", cam_d)
    cam_o.location = Vector((0.30, -5.60, 1.18))
    cam_o.rotation_euler = (Vector((0.0, 0.0, 0.90)) - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    temp_objs.append(cam_o)

    scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)

    for o in temp_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    scene.camera = None
    for o, m in zip(objs, orig_mats):
        o.location = Vector((0.0, 0.0, 0.0))
        o.data.materials[0] = m


def main():
    clear_scene()

    # Single clean neutral PBR material shared across all 4 instanced crowd archetypes
    # (Wave 3's custom Three.js GPU Choreography Shader reads COLOR_0 semantic RGBA directly!)
    crowd_mat = bpy.data.materials.new("Crowd_GPU_Instanced")
    bsdf = crowd_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.65
    bsdf.inputs["Metallic"].default_value = 0.04

    objs = [
        build_fan_street_hoodie(crowd_mat),
        build_fan_twin_bun_raver(crowd_mat),
        build_fan_bucket_hat(crowd_mat),
        build_fan_cat_beanie(crowd_mat),
    ]

    # Save .blend and export .glb FIRST with all 4 single-mesh archetypes cleanly at (0,0,0)!
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=True,
    )

    # Render decoded Col studio lineup preview PNG
    render_crowd_lineup(objs, PREVIEW_OUT)

    file_kb = os.path.getsize(GLB_OUT) / 1024.0
    print("\n================ CROWD HERO ARCHETYPES V2 EXPORT REPORT ================")
    print(f"BLEND : {BLEND_OUT}")
    print(f"GLB   : {GLB_OUT} ({file_kb:.1f} KB / {file_kb/1024.0:.2f} MB)")
    total_tris = 0
    for o in objs:
        o.data.calc_loop_triangles()
        tr = len(o.data.loop_triangles)
        total_tris += tr
        zs = [v.co.z for v in o.data.vertices]
        print(f"  - {o.name:20s}: {tr:4d} tris | H={max(zs)-min(zs):.3f}m | Z=[{min(zs):.4f}, {max(zs):.4f}]")
    print(f"TOTAL TRIS: {total_tris:,}")
    verify_glb_color0(GLB_OUT)
    print("========================================================================\n")


if __name__ == "__main__":
    main()
