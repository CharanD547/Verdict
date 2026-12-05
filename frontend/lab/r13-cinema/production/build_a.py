"""Round 13 Candidate A — Dossier Remastered.

A physically built closing portfolio on a dark desk: leather boards, machined
brass, stitched edges, layered printed sections and a route strip. Pre-rendered
in Cycles/OptiX; browser typography joins the settled top-down composition.

Run:
  blender --background --factory-startup --python build_a.py -- --diag
  blender --background --factory-startup --python build_a.py -- --anim desktop
  blender --background --factory-startup --python build_a.py -- --anim portrait
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LAB = ROOT.parent
ART_V4 = LAB.parent.parent / "artwork-v4"
sys.path.insert(0, str(ART_V4))
sys.path.insert(0, str(ROOT))

import bpy
import bmesh
from mathutils import Vector, Quaternion
import lib_v4 as lib

ASSETS = LAB / "assets"
TEX = ASSETS / "tex"
PAGES = ASSETS / "pages"
TABS = ASSETS / "tabs"
OUT = LAB.parent.parent.parent / "var" / "r13"
ACG = ART_V4 / "assets-cc0" / "ambientcg"
HDRI = ART_V4 / "assets-cc0" / "polyhaven" / "hdris" / "studio_small_09" / "studio_small_09_2k.exr"

BW, BH = 1.15, 1.55
BOARD_T = 0.07
COVER_T = 0.055
PAGE_W, PAGE_H = 0.33, 0.474
# The five sections overlap inside the base board; their tabs remain visible.
PAGE_X = [0.26, 0.42, 0.58, 0.74, 0.90]
PAGE_KEYS = ["borrower", "property", "underwriting", "compliance", "closing"]
PAGE_TITLES = ["BORROWER", "PROPERTY", "UNDERWRITING REVIEW", "COMPLIANCE", "CLOSING"]
COVER_Z = 0.112
PAGE_Z = 0.0845
ROUTE_Z = 0.0835
FRAME_END = 240


def image_mat(name, path, *, rough=0.82, metallic=0.0, alpha=False, bump_path=None, uv=True, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(path), check_existing=True)
    tex.image.colorspace_settings.name = "sRGB"
    tex.interpolation = "Linear"
    if uv:
        coord = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(coord.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.surface_render_method = "DITHERED"
    if emission:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    if bump_path:
        bt = nt.nodes.new("ShaderNodeTexImage")
        bt.image = bpy.data.images.load(str(bump_path), check_existing=True)
        bt.image.colorspace_settings.name = "Non-Color"
        coord = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(coord.outputs["UV"], bt.inputs["Vector"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.16
        nt.links.new(bt.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def leather_mat():
    mat = bpy.data.materials.new("R13Leather")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.6, 1.6, 1.6)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])
    col = nt.nodes.new("ShaderNodeTexImage")
    col.image = bpy.data.images.load(str(TEX / "leather_color.png"), check_existing=True)
    col.image.colorspace_settings.name = "sRGB"
    col.projection = "BOX"
    col.projection_blend = 0.35
    nt.links.new(mapping.outputs["Vector"], col.inputs["Vector"])
    rough = nt.nodes.new("ShaderNodeTexImage")
    rough.image = bpy.data.images.load(str(TEX / "leather_rough.png"), check_existing=True)
    rough.image.colorspace_settings.name = "Non-Color"
    rough.projection = "BOX"
    rough.projection_blend = 0.35
    nt.links.new(mapping.outputs["Vector"], rough.inputs["Vector"])
    nt.links.new(rough.outputs["Color"], bsdf.inputs["Roughness"])
    nrm = nt.nodes.new("ShaderNodeTexImage")
    nrm.image = bpy.data.images.load(str(TEX / "leather_normal.png"), check_existing=True)
    nrm.image.colorspace_settings.name = "Non-Color"
    nrm.projection = "BOX"
    nrm.projection_blend = 0.35
    nt.links.new(mapping.outputs["Vector"], nrm.inputs["Vector"])
    nrmap = nt.nodes.new("ShaderNodeNormalMap")
    nrmap.inputs["Strength"].default_value = 0.78
    nt.links.new(nrm.outputs["Color"], nrmap.inputs["Color"])
    nt.links.new(nrmap.outputs["Normal"], bsdf.inputs["Normal"])
    # Dense espresso aniline. The scanned hide supplies tooth and roughness;
    # the visible colour is controlled here so it stays brown under the key.
    bsdf.inputs["Base Color"].default_value = (0.0052, 0.0021, 0.0009, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = 0.10
    bsdf.inputs["Coat Roughness"].default_value = 0.40
    return mat


def felt_mat():
    mat = bpy.data.materials.new("R13Felt")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.008, 0.0095, 0.009, 1)
    bsdf.inputs["Roughness"].default_value = 0.97
    # faint woven tooth
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 260.0
    noise.inputs["Detail"].default_value = 2.0
    noise.inputs["Roughness"].default_value = 0.6
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def paper_mat(name="R13Page"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.79, 0.73, 0.62, 1)
    bsdf.inputs["Roughness"].default_value = 0.94
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    nrm = bpy.data.images.load(str(TEX / "paper_normal.png"), check_existing=True)
    nrm.colorspace_settings.name = "Non-Color"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = nrm
    tex.interpolation = "Linear"
    coord = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coord.outputs["UV"], tex.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def page_mesh(name, w, h, *, curl=0.004, sheets=False):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=12, y_subdivisions=16, size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (w, h, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    me = obj.data
    # move the origin to the bottom edge; add a believable gentle wave
    for v in me.vertices:
        u = v.co.x / w
        t = (v.co.y + h * 0.5) / h
        v.co.y += h * 0.5
        v.co.z = curl * (u * u * 0.42 + (1 - t) * 0.18) + 0.0012 * math.sin(u * math.pi * 2.2 + t * 3.0)
    obj.data.update()
    # UVs survive the translation; solidify gives the visible paper edge
    sol = obj.modifiers.new("PaperThickness", "SOLIDIFY")
    sol.thickness = 0.0012
    sol.offset = -1.0
    sol.use_rim = True
    bevel = obj.modifiers.new("Edge", "BEVEL")
    bevel.width = 0.0008
    bevel.segments = 2
    return obj


def page_texture_mat(key):
    mat = bpy.data.materials.new("Page_" + key)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(PAGES / f"{key}.png"), check_existing=True)
    tex.image.colorspace_settings.name = "sRGB"
    tex.interpolation = "Linear"
    coord = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coord.outputs["UV"], tex.inputs["Vector"])
    contrast = nt.nodes.new("ShaderNodeBrightContrast")
    contrast.inputs["Bright"].default_value = -0.075
    contrast.inputs["Contrast"].default_value = 1.10
    nt.links.new(tex.outputs["Color"], contrast.inputs["Color"])
    tone = nt.nodes.new("ShaderNodeMixRGB")
    tone.blend_type = "MULTIPLY"
    tone.inputs["Fac"].default_value = 1.0
    nt.links.new(contrast.outputs["Color"], tone.inputs["Color1"])
    tone.inputs["Color2"].default_value = (0.74, 0.69, 0.60, 1.0)
    nt.links.new(tone.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.97
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    nrm = nt.nodes.new("ShaderNodeTexImage")
    nrm.image = bpy.data.images.load(str(TEX / "paper_normal.png"), check_existing=True)
    nrm.image.colorspace_settings.name = "Non-Color"
    coord2 = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coord2.outputs["UV"], nrm.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.06
    nt.links.new(nrm.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def add_tab(parent, key, label, mat_tab, mat_edge):
    # physical index tab standing just above the top edge of the leaf
    tab = bpy.data.objects.new("Tab_" + key, None)
    bpy.context.collection.objects.link(tab)
    tab.parent = parent
    tab.location = (0, PAGE_H + 0.012, 0.0016)
    box = lib.create_box("TabBody_" + key, (0.30, 0.055, 0.006), (0, 0, 0), mat_edge, parent=tab, bevel_w=0.002, segs=3)
    face = bpy.data.meshes.new("TabFace_" + key)
    face.from_pydata([(-0.145, -0.023, 0.0035), (0.145, -0.023, 0.0035), (0.145, 0.023, 0.0035), (-0.145, 0.023, 0.0035)], [], [(0, 1, 2, 3)])
    face.uv_layers.new(name="UVMap")
    face.uv_layers[0].data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    face.update()
    f = bpy.data.objects.new("TabPrint_" + key, face)
    bpy.context.collection.objects.link(f)
    f.parent = tab
    f.data.materials.append(mat_tab)
    return tab


def build_page(key, label, x_final, index, mats):
    root = bpy.data.objects.new("Section_" + key, None)
    bpy.context.collection.objects.link(root)
    root.location = (BW * 0.5, -PAGE_H * 0.5, PAGE_Z)
    root.rotation_euler = (0, 0, 0)
    top = page_mesh("PageTop_" + key, PAGE_W, PAGE_H, curl=0.0045 if index in (2, 4) else 0.003)
    top.data.materials.append(mats["page_" + key])
    top.data.materials.append(mats["paper"])
    top.parent = root
    top.location = (0, 0, 0.0015)
    for s in range(1, 6):
        sh = page_mesh(f"Page_{key}_{s}", PAGE_W, PAGE_H, curl=0.003 + 0.0006 * s)
        sh.data.materials.append(mats["paper"])
        sh.parent = root
        sh.location = (0.005 * s * (1 if s % 2 else -1), -0.006 * s, 0.0015 - 0.0013 * s)
        sh.rotation_euler.z = (s - 2.5) * 0.0015
    add_tab(root, key, label, mats["tab_" + key], mats["paper_edge"])
    return root


def l_corner(name, size, thick, mat, loc, rot_z, parent):
    pts = [(0, 0), (size, 0), (size, thick), (thick, size), (0, size)]
    verts = [(x, y, 0) for x, y in pts] + [(x, y, 0.012) for x, y in pts]
    faces = [tuple(range(4, -1, -1)), tuple(range(5, 10))]
    for i in range(5):
        j = (i + 1) % 5
        faces.append((i, j, j + 5, i + 5))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    o.rotation_euler.z = rot_z
    o.data.materials.append(mat)
    lib.add_bevel(o, 0.0022, 3)
    return o


def screw(name, loc, radius, parent, mat, slot_mat):
    lib.create_cylinder(name, radius, 0.006, loc, mat, parent=parent, verts=24, bevel_w=0.0012)
    lib.create_box(name + "_Slot", (radius * 1.2, radius * 0.18, 0.004), (loc[0], loc[1], loc[2] + 0.0035), slot_mat, parent=parent, bevel_w=0.0005)


def stitch_run(parent, prefix, x0, y0, x1, y1, n, mat, z):
    for i in range(n):
        t = (i + 0.5) / n
        x = x0 + (x1 - x0) * t
        y = y0 + (y1 - y0) * t
        ang = math.atan2(y1 - y0, x1 - x0)
        lib.create_box(f"{prefix}_{i}", (0.0125, 0.0024, 0.0016), (x, y, z), mat, parent=parent, bevel_w=0.0008, segs=2).rotation_euler.z = ang


def build():
    scene, gpu = lib.init_cycles_optix(samples=96, max_bounces=10, exposure=-0.40, look="AgX - Medium High Contrast")
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.film_transparent = False
    scene.render.fps = 24
    scene.render.use_file_extension = True

    lib.setup_hdri_world(scene, HDRI, strength=0.14, rotation_deg=34, bg_tint=(0.002, 0.0023, 0.0035))

    mats = {}
    mats["leather"] = leather_mat()
    mats["felt"] = felt_mat()
    mats["paper"] = paper_mat()
    mats["paper_edge"] = paper_mat("R13PaperEdge")
    mats["paper_edge"].node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.67, 0.59, 0.46, 1)
    mats["brass"] = lib.load_pbr_material("R13Brass", ACG / "Metal009", scale=1.6, tint=(0.84, 0.56, 0.22), tint_mix=0.92, metallic_override=0.98, roughness_mult=0.38, normal_strength=0.20, anisotropic=0.32, coat_weight=0.12, coat_roughness=0.22)
    mats["brass_dark"] = lib.load_pbr_material("R13BrassDark", ACG / "Metal009", scale=2.1, tint=(0.36, 0.24, 0.11), tint_mix=0.92, metallic_override=0.94, roughness_mult=0.68, normal_strength=0.26)
    mats["thread"] = bpy.data.materials.new("R13WaxedThread")
    mats["thread"].use_nodes = True
    tb = mats["thread"].node_tree.nodes.get("Principled BSDF")
    tb.inputs["Base Color"].default_value = (0.235, 0.155, 0.065, 1)
    tb.inputs["Metallic"].default_value = 0.12
    tb.inputs["Roughness"].default_value = 0.62
    mats["slot"] = bpy.data.materials.new("R13Slot")
    mats["slot"].use_nodes = True
    mats["slot"].node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.008, 0.007, 0.006, 1)
    mats["inner"] = image_mat("R13InnerCover", TEX / "inner_cover.png", rough=0.72)
    mats["plate"] = image_mat("R13Plate", TEX / "plate.png", rough=0.30, metallic=0.72)
    mats["stamp"] = image_mat("R13HeldStamp", TEX / "held_stamp.png", rough=0.62, alpha=True)
    mats["route"] = image_mat("R13Route", TEX / "route.png", rough=0.78)
    for key in PAGE_KEYS:
        mats["page_" + key] = page_texture_mat(key)
        mats["tab_" + key] = image_mat("TabMat_" + key, TABS / f"{key}.png", rough=0.75)

    # --- desk / staging -----------------------------------------------------
    lib.create_seamless_floor("R13Void", ACG / "Concrete048", scale=0.28, tint=(0.010, 0.011, 0.013), inner_r=2.5, outer_r=8.0, bg_rgb=(0.003, 0.004, 0.005))
    mats["desk"] = lib.load_pbr_material("R13Walnut", ACG / "Wood049", scale=0.42, tint=(0.017, 0.011, 0.007), tint_mix=0.98, roughness_bias=0.02, roughness_mult=0.54, normal_strength=0.38, coat_weight=0.26, coat_roughness=0.24)
    lib.create_box("DeskSlab", (4.6, 3.1, 0.10), (0.35, 0, -0.052), mats["desk"], bevel_w=0.035, segs=5)
    mats["pad"] = felt_mat()
    mats["pad"].name = "R13DeskPad"
    lib.create_box("DeskPad", (3.35, 2.20, 0.010), (0.22, -0.02, 0.002), mats["pad"], bevel_w=0.008, segs=3)

    # --- case body ----------------------------------------------------------
    back = lib.create_box("BackBoard", (BW, BH, BOARD_T), (BW / 2, 0, BOARD_T / 2 + 0.010), mats["leather"], bevel_w=0.014, segs=5)
    lib.create_box("BackLining", (BW - 0.13, BH - 0.13, 0.003), (BW / 2, 0, BOARD_T + 0.011), mats["felt"], bevel_w=0.002, segs=2)
    # a fine brass frame around the back lining
    for sx, sy, w, h in [(0, -0.665, 1.00, 0.010), (0, 0.665, 1.00, 0.010)]:
        lib.create_box("BackFrame", (w, h, 0.006), (BW / 2 + sx, sy, BOARD_T + 0.012), mats["brass"], bevel_w=0.002, segs=2)
    for ix, iy, rz in [(0.055, 0.695, 0), (1.095, 0.695, math.pi / 2), (1.095, -0.695, math.pi), (0.055, -0.695, -math.pi / 2)]:
        l_corner("BackCorner", 0.20, 0.035, mats["brass"], (ix, iy, BOARD_T + 0.015), rz, None)
        screw("BackScrew", (ix + 0.065, iy + 0.065 * (1 if iy > 0 else -1), BOARD_T + 0.024), 0.010, None, mats["brass_dark"], mats["slot"])

    # spine + raised bands
    lib.create_box("Spine", (0.062, BH, 0.115), (0, 0, 0.066), mats["leather"], bevel_w=0.014, segs=5)
    for i, y in enumerate((-0.52, 0.0, 0.52)):
        lib.create_box(f"SpineBand_{i}", (0.070, 0.044, 0.120), (0, y, 0.067), mats["leather"], bevel_w=0.008, segs=3)
        lib.create_box(f"SpineBandInlay_{i}", (0.030, 0.008, 0.003), (-0.034, y, 0.067), mats["brass"], bevel_w=0.001, segs=2)

    cover_pivot = lib.pivot("CoverPivot", loc=(0, 0, COVER_Z))
    cover = lib.create_box("CoverBoard", (BW, BH, COVER_T), (BW / 2, 0, 0), mats["leather"], parent=cover_pivot, bevel_w=0.016, segs=5)
    # inner cover lining (centred, so it sits inside the board when closed and
    # reads upright once the cover has opened 180 deg)
    iw, ih = BW - 0.065, BH - 0.065
    imesh = bpy.data.meshes.new("InnerCoverFace")
    imesh.from_pydata([(-iw / 2, -ih / 2, 0), (iw / 2, -ih / 2, 0), (iw / 2, ih / 2, 0), (-iw / 2, ih / 2, 0)], [], [(0, 1, 2, 3)])
    imesh.uv_layers.new(name="UVMap")
    imesh.uv_layers[0].data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    imesh.update()
    inner = bpy.data.objects.new("InnerCoverFace", imesh)
    bpy.context.collection.objects.link(inner)
    inner.data.materials.append(mats["inner"])
    inner.parent = cover_pivot
    inner.location = (BW / 2, 0.0, -COVER_T / 2 - 0.0018)
    inner.rotation_euler = (math.pi, 0.0, math.pi)
    for sx, sy, w, h in [(0, -0.69, 1.02, 0.012), (0, 0.69, 1.02, 0.012), (-0.515, 0, 0.012, 1.38), (0.515, 0, 0.012, 1.38)]:
        lib.create_box("InnerFrame", (w, h, 0.004), (BW / 2 + sx, sy, -COVER_T / 2 - 0.001), mats["brass"], parent=cover_pivot, bevel_w=0.001, segs=2)
    # exterior brass plate + stamp + corner caps + gilding
    plate = bpy.data.meshes.new("PlateFace")
    plate.from_pydata([(-0.34, -0.16, 0), (0.34, -0.16, 0), (0.34, 0.16, 0), (-0.34, 0.16, 0)], [], [(0, 1, 2, 3)])
    plate.uv_layers.new(name="UVMap")
    plate.uv_layers[0].data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    plate.update()
    pl = bpy.data.objects.new("PlateFace", plate)
    bpy.context.collection.objects.link(pl)
    pl.parent = cover_pivot
    pl.location = (BW / 2, 0.29, COVER_T / 2 + 0.0015)
    pl.data.materials.append(mats["plate"])
    lib.create_box("PlateBed", (0.72, 0.35, 0.006), (BW / 2, 0.29, COVER_T / 2 + 0.0002), mats["brass_dark"], parent=cover_pivot, bevel_w=0.003, segs=3)
    # the decal must be slightly above the bed
    pl.location.z = COVER_T / 2 + 0.0042
    stamp = bpy.data.meshes.new("StampFace")
    stamp.from_pydata([(-0.24, -0.105, 0), (0.24, -0.105, 0), (0.24, 0.105, 0), (-0.24, 0.105, 0)], [], [(0, 1, 2, 3)])
    stamp.uv_layers.new(name="UVMap")
    stamp.uv_layers[0].data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    stamp.update()
    st = bpy.data.objects.new("StampFace", stamp)
    bpy.context.collection.objects.link(st)
    st.parent = cover_pivot
    st.location = (BW / 2, -0.17, COVER_T / 2 + 0.0018)
    st.rotation_euler.z = math.radians(4.0)
    st.data.materials.append(mats["stamp"])
    for ix, iy, rz in [(0.055, 0.695, 0), (1.095, 0.695, math.pi / 2), (1.095, -0.695, math.pi), (0.055, -0.695, -math.pi / 2)]:
        l_corner("CoverCorner", 0.21, 0.038, mats["brass"], (ix, iy, COVER_T / 2 + 0.001), rz, cover_pivot)
        screw("CoverScrew", (ix + 0.065, iy + 0.065 * (1 if iy > 0 else -1), COVER_T / 2 + 0.010), 0.010, cover_pivot, mats["brass_dark"], mats["slot"])
    # gilded perimeter
    for sx, sy, w, h in [(0, -0.686, 1.09, 0.012), (0, 0.686, 1.09, 0.012), (-0.531, 0, 0.012, 1.35), (0.531, 0, 0.012, 1.35)]:
        lib.create_box("GildLine", (w, h, 0.003), (BW / 2 + sx, sy, COVER_T / 2 + 0.001), mats["brass"], parent=cover_pivot, bevel_w=0.001, segs=2)
    for i in range(4):
        if i == 0:
            stitch_run(cover_pivot, "StitchTop", 0.11, 0.625, 1.04, 0.625, 34, mats["thread"], COVER_T / 2 + 0.0015)
        elif i == 1:
            stitch_run(cover_pivot, "StitchBottom", 0.11, -0.625, 1.04, -0.625, 34, mats["thread"], COVER_T / 2 + 0.0015)
        elif i == 2:
            stitch_run(cover_pivot, "StitchLeft", 0.11, -0.59, 0.11, 0.59, 42, mats["thread"], COVER_T / 2 + 0.0015)
        else:
            stitch_run(cover_pivot, "StitchRight", 1.04, -0.59, 1.04, 0.59, 42, mats["thread"], COVER_T / 2 + 0.0015)
    # latch / clasp on the fore edge
    lib.create_box("ClaspBed", (0.11, 0.20, 0.012), (1.155, 0, 0.002), mats["brass_dark"], parent=cover_pivot, bevel_w=0.004, segs=3)
    lib.create_box("Clasp", (0.065, 0.15, 0.020), (1.175, 0, 0.018), mats["brass"], parent=cover_pivot, bevel_w=0.005, segs=4)
    lib.create_box("ClaspTongue", (0.030, 0.070, 0.010), (1.210, 0, 0.010), mats["brass"], parent=cover_pivot, bevel_w=0.002, segs=2)

    # hinges: three barrels fixed to the spine, with cover leaves
    for i, y in enumerate((-0.58, 0.0, 0.58)):
        lib.create_cylinder(f"HingeBarrel_{i}", 0.023, 0.24, (0, y, 0.092), mats["brass"], verts=40, bevel_w=0.004, rot_deg=(90, 0, 0))
        for s in (-1, 1):
            lib.create_cylinder(f"HingePin_{i}_{s}", 0.012, 0.015, (0, y + s * 0.127, 0.092), mats["brass_dark"], verts=28, bevel_w=0.002, rot_deg=(90, 0, 0))
        lib.create_box(f"HingeLeaf_{i}", (0.070, 0.19, 0.012), (0.070, y, 0.089), mats["brass"], parent=cover_pivot, bevel_w=0.003, segs=3)
        for s in (-1, 1):
            screw(f"HingeScrew_{i}_{s}", (0.086, y + s * 0.055, 0.098), 0.007, cover_pivot, mats["brass_dark"], mats["slot"])

    # --- pages --------------------------------------------------------------
    page_roots = []
    for i, (key, label) in enumerate(zip(PAGE_KEYS, PAGE_TITLES)):
        r = build_page(key, label, PAGE_X[i], i, mats)
        page_roots.append(r)

    # --- route strip --------------------------------------------------------
    route_root = bpy.data.objects.new("RouteStrip", None)
    bpy.context.collection.objects.link(route_root)
    route_root.location = (BW * 0.5, 0.0, ROUTE_Z)
    route_root.rotation_euler.z = math.pi / 2
    route_box = lib.create_box("RoutePaper", (1.52, 0.363, 0.0025), (0, 0, 0), mats["paper_edge"], parent=route_root, bevel_w=0.0015, segs=2)
    route_face = bpy.data.meshes.new("RouteFace")
    route_face.from_pydata([(-0.75, -0.180, 0), (0.75, -0.180, 0), (0.75, 0.180, 0), (-0.75, 0.180, 0)], [], [(0, 1, 2, 3)])
    route_face.uv_layers.new(name="UVMap")
    route_face.uv_layers[0].data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    route_face.update()
    rf = bpy.data.objects.new("RoutePrint", route_face)
    bpy.context.collection.objects.link(rf)
    rf.parent = route_root
    rf.location = (0, 0, 0.0022)
    rf.data.materials.append(mats["route"])

    # --- lighting -----------------------------------------------------------
    key = lib.add_area_light("KeyWarm", (1.25, -1.40, 2.22), (0.28, -0.02, 0.08), 100, (1.0, 0.70, 0.44), 1.55, 1.02, 92)
    fill = lib.add_area_light("FillCool", (-2.4, -1.3, 2.1), (0.2, 0, 0.08), 7, (0.55, 0.66, 0.90), 2.2, 1.4, 110)
    rim = lib.add_area_light("Rim", (1.1, 2.5, 2.5), (0.2, 0, 0.12), 42, (1.0, 0.58, 0.30), 1.8, 1.0, 90)
    sweep = lib.add_area_light("SweepAmber", (-1.9, 0.0, 2.5), (0.5, 0, 0.05), 20, (1.0, 0.42, 0.14), 0.22, 1.9, 38)
    page_light = lib.add_area_light("PageLift", (0.62, -0.72, 1.55), (0.32, -0.12, 0.085), 6, (1.0, 0.93, 0.80), 0.36, 0.52, 52)

    # --- camera -------------------------------------------------------------
    cam = bpy.data.cameras.new("CameraA")
    cam.lens = 58
    cam.sensor_width = 36.0
    cam.sensor_fit = "AUTO"
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = 4.2
    cam_obj = bpy.data.objects.new("CameraA", cam)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    focus = bpy.data.objects.new("CameraFocus", None)
    bpy.context.collection.objects.link(focus)
    focus.location = (BW / 2, 0, 0.10)
    cam.dof.focus_object = focus

    def look(loc, target, lens, fstop, frame):
        q = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
        cam_obj.location = loc
        cam_obj.rotation_mode = "QUATERNION"
        cam_obj.rotation_quaternion = q
        cam.lens = lens
        cam.dof.aperture_fstop = fstop
        cam_obj.keyframe_insert("location", frame=frame)
        cam_obj.keyframe_insert("rotation_quaternion", frame=frame)
        cam_obj.keyframe_insert("rotation_euler", frame=frame)
        cam.keyframe_insert("lens", frame=frame)
        cam.dof.keyframe_insert("aperture_fstop", frame=frame)
        focus.location = target
        focus.keyframe_insert("location", frame=frame)

    # The camera starts low and close; it finds the object's silhouette, rises
    # with the opening cover, tracks the fan, then settles into the landing shot.
    look((1.90, -3.35, 1.64), (0.58, 0.0, 0.10), 55, 3.6, 1)
    look((1.78, -3.25, 1.75), (0.58, 0.0, 0.10), 55, 3.6, 36)
    look((2.02, -3.72, 2.58), (0.38, 0.0, 0.40), 49, 4.4, 72)
    look((1.72, -3.48, 2.70), (0.16, -0.02, 0.20), 49, 5.0, 120)
    look((0.68, -2.30, 1.92), (0.65, -0.01, 0.090), 85, 9.0, 172)
    look((0.72, -1.95, 2.02), (0.24, -0.04, 0.09), 62, 4.0, 196)
    look((0.48, -2.78, 3.14), (0.0, -0.02, 0.055), 48, 8.0, 240)

    # Object animation. The cover has a tiny release hesitation, then a weighted
    # 180-degree arc; pages follow in staggered, overlapping moves.
    cover_pivot.rotation_mode = "XYZ"
    cover_pivot.rotation_euler = (0, 0, 0)
    for f, ang, z in [(1, 0, COVER_Z), (34, 0, COVER_Z), (40, math.radians(-3), COVER_Z), (52, math.radians(-18), 0.118), (88, math.radians(-82), 0.080), (104, math.radians(-158), 0.058), (112, math.radians(-180), 0.055), (240, math.radians(-180), 0.055)]:
        cover_pivot.rotation_euler.y = ang
        cover_pivot.location.z = z
        cover_pivot.keyframe_insert("rotation_euler", frame=f)
        cover_pivot.keyframe_insert("location", frame=f)
    for i, r in enumerate(page_roots):
        start = 94 + i * 7
        end = 146 + i * 8
        z0 = PAGE_Z + 0.0015 * i
        py = -PAGE_H * 0.5 + (i - 2) * 0.012
        r.location = (BW * 0.5, -PAGE_H * 0.5, z0)
        r.rotation_euler.z = 0
        r.keyframe_insert("location", frame=1)
        r.keyframe_insert("location", frame=start)
        r.keyframe_insert("rotation_euler", frame=start)
        r.location = (PAGE_X[i], py, z0 + 0.022)
        r.keyframe_insert("location", frame=(start + end) // 2)
        r.rotation_euler.z = math.radians((i - 2) * 4.0)
        r.location = (PAGE_X[i], py, z0)
        r.keyframe_insert("location", frame=end)
        r.keyframe_insert("rotation_euler", frame=end)


    # route is revealed by sliding out from under the page group
    route_root.location = (BW * 0.5, 0.0, ROUTE_Z)
    route_root.rotation_euler.z = math.pi / 2
    route_root.keyframe_insert("location", frame=1)
    route_root.keyframe_insert("rotation_euler", frame=1)
    route_root.keyframe_insert("location", frame=150)
    route_root.keyframe_insert("rotation_euler", frame=150)
    route_root.location = (0.58, -0.34, 0.092)
    route_root.rotation_euler.z = math.radians(62)
    route_root.keyframe_insert("location", frame=162)
    route_root.keyframe_insert("rotation_euler", frame=162)
    route_root.location = (0.0, -0.93, 0.010)
    route_root.rotation_euler.z = 0.0
    route_root.keyframe_insert("location", frame=192)
    route_root.keyframe_insert("rotation_euler", frame=192)
    route_root.keyframe_insert("location", frame=240)
    route_root.keyframe_insert("rotation_euler", frame=240)

    # lighting beat: amber sweep crosses the closed leather, warm reveal, broad landing
    for f, x, e in [(1, -1.9, 20), (28, -0.8, 30), (62, 0.8, 40), (96, 1.9, 24), (160, 1.9, 16), (240, 1.9, 14)]:
        sweep.location.x = x
        sweep.data.energy = e
        sweep.keyframe_insert("location", frame=f)
        sweep.data.keyframe_insert("energy", frame=f)
    key.data.energy = 100
    key.data.keyframe_insert("energy", frame=1)
    key.data.energy = 130
    key.data.keyframe_insert("energy", frame=96)
    key.data.energy = 120
    key.data.keyframe_insert("energy", frame=172)
    key.data.energy = 90
    key.data.keyframe_insert("energy", frame=240)

    # A separately authored vertical cut, not a crop of the desktop frame.
    pcam = bpy.data.cameras.new("CameraAPortrait")
    pcam.lens = 48
    pcam.sensor_width = 36.0
    pcam.sensor_fit = "AUTO"
    pcam.dof.use_dof = True
    pcam.dof.aperture_fstop = 4.0
    pobj = bpy.data.objects.new("CameraAPortrait", pcam)
    bpy.context.collection.objects.link(pobj)
    pfocus = bpy.data.objects.new("CameraAPortraitFocus", None)
    bpy.context.collection.objects.link(pfocus)
    pfocus.location = (BW / 2, 0, 0.10)
    pcam.dof.focus_object = pfocus

    def lookp(loc, target, lens, fstop, frame):
        q = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
        pobj.location = loc
        pobj.rotation_mode = "QUATERNION"
        pobj.rotation_quaternion = q
        pcam.lens = lens
        pcam.dof.aperture_fstop = fstop
        pobj.keyframe_insert("location", frame=frame)
        pobj.keyframe_insert("rotation_quaternion", frame=frame)
        pcam.keyframe_insert("lens", frame=frame)
        pcam.dof.keyframe_insert("aperture_fstop", frame=frame)
        pfocus.location = target
        pfocus.keyframe_insert("location", frame=frame)

    lookp((1.80, -3.75, 1.94), (0.55, 0.0, 0.12), 48, 4.2, 1)
    lookp((1.84, -3.90, 2.18), (0.48, 0.0, 0.16), 47, 4.4, 36)
    lookp((1.88, -4.15, 2.42), (0.38, 0.0, 0.30), 45, 4.8, 72)
    lookp((1.62, -3.92, 2.54), (0.14, -0.02, 0.14), 45, 5.2, 120)
    lookp((0.34, -2.00, 1.48), (0.36, 0.035, 0.088), 72, 11.0, 172)
    lookp((0.58, -2.55, 2.16), (0.20, -0.03, 0.09), 55, 5.0, 196)
    lookp((0.55, -4.30, 3.35), (0.0, -0.55, 0.06), 44, 8.0, 240)

    scene.frame_start = 1
    scene.frame_end = FRAME_END
    bpy.context.scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "a_dossier.blend"))
    print("R13 A built", gpu, "objects", len(bpy.data.objects))
    return scene, cam_obj, pobj


def render_diag(scene, cam):
    out = OUT / "diag"
    out.mkdir(parents=True, exist_ok=True)
    frames = [(24, "a1_closed"), (90, "a2_opening"), (166, "a3_numbers"), (240, "a4_settled")]
    for frame, name in frames:
        scene.frame_set(frame)
        lib.render_still(scene, cam, out / f"{name}.png", 1600, 900, samples=96)
        print("R13 A diag", frame, name)


def render_anim(scene, cam, mode, portrait_cam=None):
    scene.camera = portrait_cam if mode == "portrait" and portrait_cam is not None else cam
    scene.cycles.samples = 48 if mode == "desktop" else 40
    scene.render.resolution_x = 1280 if mode == "desktop" else 540
    scene.render.resolution_y = 720 if mode == "desktop" else 960
    scene.render.resolution_percentage = 100
    d = OUT / "frames" / f"a_{mode}"
    d.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(d / "a_")
    scene.render.image_settings.file_format = "PNG"
    scene.frame_start = 1
    scene.frame_end = FRAME_END
    bpy.ops.render.render(animation=True)
    print("R13 A frames", mode, d)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    scene, cam, portrait_cam = build()
    if "--diag" in args:
        render_diag(scene, cam)
    elif "--anim" in args:
        mode = args[args.index("--anim") + 1] if args.index("--anim") + 1 < len(args) else "desktop"
        render_anim(scene, cam, mode, portrait_cam)
