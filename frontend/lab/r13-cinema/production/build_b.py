"""Round 13 Candidate B — The Hanging Record: Cinematic Edition.

A monumental concrete archive, hundreds of suspended records, one red-threaded
closing document descending into the light. Built and rendered in Cycles/OptiX;
the browser only supplies the final typographic layer over the settled frame.

Run:
  blender --background --factory-startup --python build_b.py -- --diag
  blender --background --factory-startup --python build_b.py -- --anim desktop
"""
from __future__ import annotations

import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LAB = ROOT.parent
ART_V4 = LAB.parent.parent / "artwork-v4"
sys.path.insert(0, str(ART_V4))

import bpy
import bmesh
from mathutils import Vector
import lib_v4 as lib

ASSETS = LAB / "assets"
HALL = ASSETS / "hall"
TEX = ASSETS / "tex"
OUT = LAB.parent.parent.parent / "var" / "r13"
ACG = ART_V4 / "assets-cc0" / "ambientcg"

FRAME_END = 240
HERO_Y = 19.0
HERO_X = 0.0
HERO_W, HERO_H = 1.05, 1.46
HERO_TOP_RAIL = 9.15


def page_material(name, path, *, rough=0.93, spec=0.08):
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
    coord = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coord.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    nrm = nt.nodes.new("ShaderNodeTexImage")
    nrm.image = bpy.data.images.load(str(TEX / "paper_normal.png"), check_existing=True)
    nrm.image.colorspace_settings.name = "Non-Color"
    coord2 = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coord2.outputs["UV"], nrm.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.055
    nt.links.new(nrm.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def simple_mat(name, color, rough=0.8, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def page_mesh(name, w, h, curl, *, subdiv_x=10, subdiv_y=14, seed=0):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=subdiv_x, y_subdivisions=subdiv_y, size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (w, h, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    rng = random.Random(seed)
    phase = rng.uniform(0, math.tau)
    twist = rng.uniform(-0.14, 0.14)
    for v in obj.data.vertices:
        u = v.co.x / w
        t = v.co.y / h + 0.5
        # a suspension wave: soft along the centre, lifted at the corners
        v.co.z = (
            curl * ((u * 2) ** 2 * 0.52 + (t - 0.55) ** 2 * 0.20)
            + curl * 0.20 * math.sin(u * math.pi * 1.7 + phase)
            + twist * u * t * 0.35
        )
    obj.data.update()
    sol = obj.modifiers.new("Paper", "SOLIDIFY")
    sol.thickness = 0.0016
    sol.offset = 0.0
    sol.use_rim = True
    bevel = obj.modifiers.new("Edge", "BEVEL")
    bevel.width = 0.0012
    bevel.segments = 2
    obj.rotation_euler.x = math.pi / 2.0
    return obj


def thread_between(name, a, b, mat, radius=0.0022, verts=6):
    a, b = Vector(a), Vector(b)
    d = b - a
    length = d.length
    if length < 0.01:
        return None
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=length, location=(a + b) / 2)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(mat)
    return obj


def build_page_group(name, x, y, z, w, h, mat, paper_mat, folder_mat, *, seed, yaw=0, curl=0.012, thread_mat, rail=HERO_TOP_RAIL):
    grp = lib.pivot(name, loc=(x, y, z), rot_deg=(0, 0, yaw))
    page = page_mesh(name + "_Sheet", w, h, curl, seed=seed)
    page.data.materials.append(mat)
    page.data.materials.append(paper_mat)
    page.parent = grp
    page.location = (0, 0, 0)
    # A manila backing gives the record body and hides the print through the back.
    back = page_mesh(name + "_Backing", w * 1.035, h * 1.03, curl * 0.65, subdiv_x=6, subdiv_y=8, seed=seed + 9)
    back.data.materials.append(folder_mat)
    back.parent = grp
    back.location = (0, 0.0045, 0)
    # two suspension threads, attached at the top corners
    top = z + h * 0.5
    for side in (-1, 1):
        tx = x + side * w * 0.31 * math.cos(math.radians(yaw))
        ty = y - side * w * 0.31 * math.sin(math.radians(yaw))
        thread_between(name + f"_Thread{side}", (tx, ty, top - 0.01), (tx, ty, rail), thread_mat, 0.0016)
    # brass clips at the top edge
    for side in (-1, 1):
        lib.create_cylinder(name + f"_Clip{side}", 0.008, 0.007, (x + side * w * 0.31, y - 0.008, top - 0.018), simple_brass, verts=16, bevel_w=0.001)
    return grp


def make_rack(side, bay_y, mats, rng):
    x = side * 6.65
    frame = simple_mat("RackSteel", (0.026, 0.030, 0.032), 0.48, 0.7)
    for z in (1.05, 2.05, 3.05, 4.05, 5.05, 6.05):
        lib.create_box(f"RackShelf_{side}_{bay_y}_{z}", (0.72, 3.35, 0.045), (x, bay_y, z), frame, bevel_w=0.008, segs=2)
        for j in range(5):
            yy = bay_y - 1.3 + j * 0.64 + rng.uniform(-0.04, 0.04)
            hh = rng.uniform(0.22, 0.38)
            dep = rng.uniform(0.08, 0.16)
            lib.create_box(
                f"Folder_{side}_{bay_y}_{z}_{j}",
                (dep, rng.uniform(0.34, 0.48), hh),
                (x - side * 0.18, yy, z + 0.023 + hh * 0.5),
                rng.choice(mats),
                bevel_w=0.006,
                segs=2,
            )
    for yy in (bay_y - 1.62, bay_y + 1.62):
        lib.create_box(f"RackPost_{side}_{bay_y}_{yy}", (0.24, 0.10, 5.4), (x, yy, 3.45), frame, bevel_w=0.008, segs=2)


def add_spot(name, loc, target, energy, color, angle_deg=26, blend=0.3, size=0.18):
    ld = bpy.data.lights.new(name, "SPOT")
    ld.energy = energy
    ld.color = color
    ld.spot_size = math.radians(angle_deg)
    ld.spot_blend = blend
    ld.shadow_soft_size = size
    obj = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return obj


simple_brass = None


def build():
    global simple_brass
    scene, gpu = lib.init_cycles_optix(samples=64, max_bounces=9, exposure=-0.20, look="AgX - Medium High Contrast")
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.fps = 24
    scene.render.film_transparent = False
    scene.cycles.volume_bounces = 2
    # dark studio world outside the hall; the hall itself is the light stage
    world = bpy.data.worlds.new("ArchiveWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.004, 0.0055, 0.008, 1)
    bg.inputs["Strength"].default_value = 0.30
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    concrete = lib.load_pbr_material(
        "ArchiveConcrete", ACG / "Concrete048", scale=0.20, tint=(0.12, 0.125, 0.13),
        tint_mix=0.80, roughness_bias=0.16, roughness_mult=0.82, normal_strength=0.30,
    )
    concrete_wall = lib.load_pbr_material(
        "ArchiveWallConcrete", ACG / "Concrete048", scale=0.16, tint=(0.075, 0.080, 0.085),
        tint_mix=0.90, roughness_bias=0.26, roughness_mult=0.86, normal_strength=0.38,
    )
    floor_mat = lib.load_pbr_material(
        "ArchivePolishedFloor", ACG / "Concrete048", scale=0.11, tint=(0.034, 0.038, 0.042),
        tint_mix=0.94, roughness_bias=-0.03, roughness_mult=0.46, normal_strength=0.16,
        coat_weight=0.36, coat_roughness=0.22,
    )
    steel = lib.load_pbr_material(
        "ArchiveSteel", ACG / "Metal009", scale=1.4, tint=(0.045, 0.050, 0.055),
        tint_mix=0.94, metallic_override=0.88, roughness_mult=0.68, normal_strength=0.18,
    )
    brass = lib.load_pbr_material(
        "ArchiveBrass", ACG / "Metal009", scale=1.8, tint=(0.72, 0.48, 0.19),
        tint_mix=0.90, metallic_override=0.97, roughness_mult=0.44, normal_strength=0.22,
        anisotropic=0.30, coat_weight=0.12, coat_roughness=0.24,
    )
    simple_brass = brass
    red_thread = simple_mat("RedThread", (0.30, 0.018, 0.012), 0.62, 0.0)
    folder_mats = [
        simple_mat("FolderManila", (0.32, 0.24, 0.14), 0.92),
        simple_mat("FolderOchre", (0.23, 0.16, 0.09), 0.90),
        simple_mat("FolderBuff", (0.41, 0.32, 0.20), 0.94),
        simple_mat("FolderOxide", (0.13, 0.055, 0.040), 0.88),
        simple_mat("FolderSlate", (0.08, 0.095, 0.10), 0.86),
    ]
    paper_edge = simple_mat("ArchivePaperEdge", (0.57, 0.50, 0.38), 0.94)
    backing_mat = simple_mat("ArchiveFolderBacking", (0.20, 0.155, 0.10), 0.96)
    page_mats = [page_material(f"ArchivePage_{i:02d}", HALL / f"page_{i:02d}.png") for i in range(8)]
    hero_mat = page_material("ArchiveHeroRecord", HALL / "hero_page.png", rough=0.92, spec=0.07)

    # Ground / architecture -------------------------------------------------
    lib.create_box("ArchiveFloor", (15.2, 52.0, 0.12), (0, 18.0, -0.06), floor_mat, bevel_w=0.005, segs=2)
    lib.create_box("AisleBrassLine", (0.026, 35.0, 0.004), (0, 18.0, 0.003), brass, bevel_w=0.001, segs=2)
    for side in (-1, 1):
        lib.create_box(f"SideWall_{side}", (0.50, 48.0, 11.0), (side * 7.55, 18.0, 5.5), concrete_wall, bevel_w=0.02, segs=3)
        for i in range(10):
            y = 1.0 + i * 4.0
            lib.create_box(f"Pilaster_{side}_{i}", (0.58, 0.50, 10.6), (side * 7.16, y, 5.3), concrete_wall, bevel_w=0.018, segs=3)
            lib.create_box(f"PilasterFoot_{side}_{i}", (0.86, 0.78, 0.28), (side * 7.10, y, 0.14), concrete, bevel_w=0.015, segs=3)
        # catwalk along the archive walls
        lib.create_box(f"Catwalk_{side}", (0.95, 36.0, 0.10), (side * 6.12, 18.0, 6.25), steel, bevel_w=0.008, segs=2)
        for i in range(19):
            y = 0.6 + i * 2.0
            lib.create_box(f"RailPost_{side}_{i}", (0.035, 0.035, 1.05), (side * 6.42, y, 6.85), steel, bevel_w=0.003, segs=2)
        lib.create_box(f"CatwalkRail_{side}", (0.045, 36.0, 0.045), (side * 6.42, 18.0, 7.38), steel, bevel_w=0.003, segs=2)
        lib.create_box(f"CatwalkRailLow_{side}", (0.032, 36.0, 0.032), (side * 6.42, 18.0, 6.92), steel, bevel_w=0.002, segs=2)

    for i in range(10):
        lib.create_box(f"CeilingBeam_{i}", (15.0, 0.42, 0.62), (0, 1.0 + i * 4.0, 10.72), concrete, bevel_w=0.02, segs=3)
    lib.create_box("CeilingDeck", (15.2, 40.0, 0.24), (0, 18.0, 11.06), concrete, bevel_w=0.01, segs=2)
    for side in (-1, 1):
        lib.create_box(f"SkylightMullion_{side}", (0.08, 36.0, 0.20), (side * 1.55, 18.0, 10.86), steel, bevel_w=0.004, segs=2)
    for i in range(15):
        lib.create_box(f"SkylightCross_{i}", (3.15, 0.06, 0.10), (0, 1.0 + i * 2.45, 10.85), steel, bevel_w=0.003, segs=2)
    sky_glow_mat = lib.make_emissive_signal("SkylightGlow", (0.72, 0.83, 0.98), 3.6, 0.0, 0.55)
    lib.create_box("SkylightGlow", (2.9, 35.0, 0.02), (0, 18.0, 10.84), sky_glow_mat, bevel_w=0.0, segs=1)
    lib.create_box("FarWall", (15.2, 0.55, 11.0), (0, 38.1, 5.5), concrete_wall, bevel_w=0.02, segs=3)
    # The luminous archive window at the end of the aisle.
    # An actual opening: the luminous pane sits just inside the far wall, with
    # a steel surround and deep mullions silhouetted against it.
    lib.create_box("FarWindowHead", (7.4, 0.24, 0.24), (0, 37.58, 8.55), steel, bevel_w=0.01, segs=2)
    lib.create_box("FarWindowSill", (7.4, 0.24, 0.24), (0, 37.58, 1.25), steel, bevel_w=0.01, segs=2)
    lib.create_box("FarWindowJambL", (0.24, 0.24, 7.3), (-3.58, 37.58, 4.9), steel, bevel_w=0.01, segs=2)
    lib.create_box("FarWindowJambR", (0.24, 0.24, 7.3), (3.58, 37.58, 4.9), steel, bevel_w=0.01, segs=2)
    for i in range(5):
        lib.create_box(f"FarWindowMullion_{i}", (0.075, 0.13, 7.1), (-3.4 + i * 1.7, 37.52, 4.9), steel, bevel_w=0.004, segs=2)
    for z in (2.2, 4.0, 5.8, 7.6):
        lib.create_box(f"FarWindowCross_{z}", (7.0, 0.10, 0.06), (0, 37.51, z), steel, bevel_w=0.003, segs=2)
    glass = lib.make_emissive_signal("ArchiveWindowLight", (0.62, 0.74, 0.90), 1.65, 0.0, 0.6)
    lib.create_box("FarWindowGlow", (7.0, 0.03, 7.0), (0, 37.72, 4.9), glass, bevel_w=0.0, segs=1)
    # high clerestory slots and their frames
    for side in (-1, 1):
        for i in range(7):
            y = 3.2 + i * 4.8
            lib.create_box(f"Clerestory_{side}_{i}", (0.04, 2.6, 2.2), (side * 7.27, y, 9.15), glass, bevel_w=0.0, segs=1)

    # Archive racks
    rng = random.Random(1304)
    for side in (-1, 1):
        for bay in range(8):
            make_rack(side, 2.7 + bay * 4.3, folder_mats, rng)

    # Suspended record field ------------------------------------------------
    page_positions = []
    for row in range(15):
        y = 4.2 + row * 1.82
        count = 3 if row % 3 else 4
        for j in range(count):
            side = -1 if (j % 2 == 0) else 1
            x = side * (1.55 + 0.78 * (j // 2) + rng.uniform(-0.15, 0.15))
            if abs(x) < 1.25:
                continue
            z = rng.uniform(2.65, 6.15)
            page_positions.append((x, y, z, rng.choice(page_mats), rng.uniform(-11, 11), rng.uniform(0.010, 0.031), rng.randint(1, 9999)))
    # foreground cluster, for parallax as the camera enters
    for j in range(8):
        page_positions.append(((-1 if j % 2 else 1) * rng.uniform(1.6, 2.7), 3.1 + j * 0.62, rng.uniform(2.5, 5.8), rng.choice(page_mats), rng.uniform(-16, 16), rng.uniform(0.015, 0.038), 9000 + j))
    # low foreground pages catch the first shafts and give the dolly parallax
    for j in range(6):
        page_positions.append(((-1 if j % 2 else 1) * rng.uniform(1.8, 3.1), 1.8 + j * 0.48, rng.uniform(1.35, 2.35), rng.choice(page_mats), rng.uniform(-20, 20), rng.uniform(0.018, 0.042), 9500 + j))
    # far cluster around the hero
    for j in range(14):
        a = j / 14 * math.tau
        x = 2.55 * math.cos(a) + rng.uniform(-0.4, 0.4)
        y = HERO_Y + 2.15 * math.sin(a) + rng.uniform(-0.4, 0.4)
        z = rng.uniform(3.0, 7.3)
        page_positions.append((x, y, z, rng.choice(page_mats), rng.uniform(-22, 22), rng.uniform(0.015, 0.040), 8000 + j))

    sway_groups = []
    page_positions = [p for p in page_positions if not (p[1] < 11.2 and abs(p[0]) < 4.8)]
    for idx, (x, y, z, mat, yaw, curl, seed) in enumerate(page_positions):
        gw = 0.55 * rng.uniform(0.84, 1.12)
        gh = 0.77 * rng.uniform(0.88, 1.10)
        g = build_page_group(f"Record_{idx:03d}", x, y, z, gw, gh, mat, paper_edge, backing_mat, seed=seed, yaw=yaw, curl=curl, thread_mat=steel, rail=9.0 + rng.uniform(-0.2, 0.2))
        if idx % 9 == 0:
            sway_groups.append((g, yaw))

    # Overhead suspension grid
    wire_mat = simple_mat("SuspensionWire", (0.014, 0.016, 0.018), 0.42, 0.65)
    for i in range(19):
        y = 0.5 + i * 2.1
        lib.create_cylinder(f"WireX_{i}", 0.006, 14.2, (0, y, 9.25), wire_mat, verts=6, bevel_w=0.0, rot_deg=(0, 90, 0))
    for i in range(8):
        x = -6.3 + i * 1.8
        lib.create_cylinder(f"WireY_{i}", 0.005, 37.0, (x, 18.0, 9.24), wire_mat, verts=6, bevel_w=0.0, rot_deg=(90, 0, 0))

    # Hero record -----------------------------------------------------------
    hero_grp = lib.pivot("HeroRecord", loc=(HERO_X, HERO_Y, 4.15))
    hero = page_mesh("HeroSheet", HERO_W, HERO_H, 0.016, subdiv_x=13, subdiv_y=18, seed=495)
    hero.data.materials.append(hero_mat)
    # A real bend, not a rigid rectangle: the record flexes as it leaves the field.
    hero_bend = hero.modifiers.new("HeroPaperBend", "SIMPLE_DEFORM")
    hero_bend.deform_method = "BEND"
    hero_bend.deform_axis = "Y"
    for f, ang in [(1, 0.04), (116, 0.04), (146, 0.14), (176, 0.20), (210, 0.13), (240, 0.11)]:
        hero_bend.angle = ang
        hero_bend.keyframe_insert("angle", frame=f)
    hero.data.materials.append(paper_edge)
    hero.parent = hero_grp
    # backing folio
    hero_back = page_mesh("HeroBacking", HERO_W * 1.08, HERO_H * 1.04, 0.010, subdiv_x=7, subdiv_y=9, seed=491)
    hero_back.data.materials.append(backing_mat)
    hero_back.parent = hero_grp
    hero_back.location = (0, 0.008, 0)
    # red stitched edge, physical stitches on the front
    for i in range(17):
        z = -HERO_H / 2 + 0.08 + i * (HERO_H - 0.16) / 16
        lib.create_box(f"HeroRedStitch_{i}", (0.010, 0.004, 0.026), (-HERO_W / 2 + 0.070, -0.018, z), red_thread, parent=hero_grp, bevel_w=0.0018, segs=2)
    # brass eyelets and the long red cord
    for side in (-1, 1):
        lib.create_cylinder(f"HeroEyelet_{side}", 0.022, 0.012, (side * HERO_W * 0.30, -0.010, HERO_H / 2 - 0.045), brass, parent=hero_grp, verts=28, bevel_w=0.003, rot_deg=(90, 0, 0))
    cord_top = HERO_TOP_RAIL
    cord_bottom = 4.15 + HERO_H / 2 - 0.03
    cord_len = cord_top - cord_bottom
    cord = lib.create_cylinder("HeroRedCord", 0.019, cord_len, (0, HERO_Y + 0.012, (cord_top + cord_bottom) / 2), red_thread, verts=14, bevel_w=0.0015)
    # a hanging red index ribbon makes the one record legible at hall scale
    lib.create_box("HeroRibbon", (0.062, 0.012, 0.34), (0.11, 0.020, HERO_H / 2 + 0.13), red_thread, parent=hero_grp, bevel_w=0.004, segs=2)
    # thread tail draped down the left edge
    for i in range(5):
        z = HERO_H / 2 - 0.08 - i * 0.075
        lib.create_box(f"HeroCordTail_{i}", (0.007, 0.007, 0.065), (-HERO_W / 2 + 0.07, -0.012, z), red_thread, parent=hero_grp, bevel_w=0.0015, segs=2)

    # Lighting --------------------------------------------------------------
    vol_mat = bpy.data.materials.new("ArchiveFog")
    vol_mat.use_nodes = True
    vnt = vol_mat.node_tree
    vnt.nodes.clear()
    vout = vnt.nodes.new("ShaderNodeOutputMaterial")
    vb = vnt.nodes.new("ShaderNodeVolumePrincipled")
    vb.inputs["Color"].default_value = (0.55, 0.66, 0.82, 1)
    vb.inputs["Density"].default_value = 0.0060
    vb.inputs["Anisotropy"].default_value = 0.38
    vnt.links.new(vb.outputs["Volume"], vout.inputs["Volume"])
    lib.create_box("ArchiveVolume", (14.8, 51.0, 10.9), (0, 18.0, 5.45), vol_mat, bevel_w=0.0, segs=1)

    sky = lib.add_area_light("Skylight", (0, 18.0, 10.45), (0, 18.0, 0.0), 520, (0.76, 0.85, 1.0), 2.7, 27.0, 110)
    # Fine emissive haze cones sit inside the true volume and make the four
    # skylight shafts legible at hall scale without flattening the paper.
    haze_nt = bpy.data.materials.new("ArchiveShaftHaze")
    haze_nt.use_nodes = True
    hnt = haze_nt.node_tree
    hnt.nodes.clear()
    hout = hnt.nodes.new("ShaderNodeOutputMaterial")
    htrans = hnt.nodes.new("ShaderNodeBsdfTransparent")
    hemit = hnt.nodes.new("ShaderNodeEmission")
    hemit.inputs["Color"].default_value = (0.58, 0.72, 0.92, 1)
    hemit.inputs["Strength"].default_value = 0.55
    htc = hnt.nodes.new("ShaderNodeTexCoord")
    hsep = hnt.nodes.new("ShaderNodeSeparateXYZ")
    hnt.links.new(htc.outputs["Object"], hsep.inputs["Vector"])
    hmap = hnt.nodes.new("ShaderNodeMapRange")
    hmap.inputs["From Min"].default_value = -5.0
    hmap.inputs["From Max"].default_value = 5.0
    hnt.links.new(hsep.outputs["Z"], hmap.inputs["Value"])
    hfade = hnt.nodes.new("ShaderNodeMath")
    hfade.operation = "MULTIPLY"
    hfade.inputs[1].default_value = 0.11
    hnt.links.new(hmap.outputs["Result"], hfade.inputs[0])
    hface = hnt.nodes.new("ShaderNodeLayerWeight")
    hface.inputs["Blend"].default_value = 0.35
    hfac = hnt.nodes.new("ShaderNodeMath")
    hfac.operation = "MULTIPLY"
    hnt.links.new(hfade.outputs["Value"], hfac.inputs[0])
    hnt.links.new(hface.outputs["Facing"], hfac.inputs[1])
    hmix = hnt.nodes.new("ShaderNodeMixShader")
    hnt.links.new(hfac.outputs["Value"], hmix.inputs["Fac"])
    hnt.links.new(htrans.outputs["BSDF"], hmix.inputs[1])
    hnt.links.new(hemit.outputs["Emission"], hmix.inputs[2])
    hnt.links.new(hmix.outputs["Shader"], hout.inputs["Surface"])
    haze_nt.surface_render_method = "DITHERED"
    for i, yy in enumerate((7.0, 16.0, 25.0, 32.0)):
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.22, radius2=1.15, depth=9.8, location=(0.4 + (i - 1.5) * 0.4, yy + 0.7, 5.35))
        cone = bpy.context.active_object
        cone.name = f"ShaftHazeCone_{i}"
        cone.rotation_euler.x = math.radians(-4 if i % 2 else 3)
        cone.data.materials.append(haze_nt)
        cone.visible_shadow = False
    far = lib.add_area_light("FarWindowFill", (0, 37.4, 4.9), (0, 12.0, 3.8), 980, (0.72, 0.82, 1.0), 6.7, 7.0, 90)
    hero_spot = add_spot("HeroSpot", (1.6, 15.8, 8.6), (0.0, HERO_Y, 3.0), 2200, (1.0, 0.84, 0.62), 24, 0.32, 0.13)
    # vertical shafts visible through the volume; the archive breathes around them
    for i, yy in enumerate((7.0, 16.0, 25.0, 32.0)):
        add_spot(f"SkyShaft_{i}", (0.4, yy, 10.55), (0.4 + (i - 1.5) * 0.5, yy + 1.6, 0.2), 2400 - i * 160, (0.72, 0.84, 1.0), 15, 0.22, 0.30)
    shaft_l = add_spot("ShaftLeft", (-6.4, 7.2, 9.8), (1.4, 12.0, 1.0), 3200, (0.64, 0.78, 1.0), 20, 0.25, 0.18)
    shaft_r = add_spot("ShaftRight", (6.2, 27.0, 9.8), (-1.0, 21.0, 1.3), 3800, (1.0, 0.76, 0.47), 17, 0.22, 0.16)
    shaft_far = add_spot("ShaftFar", (-4.8, 33.0, 9.2), (0, 27.0, 1.8), 1800, (0.70, 0.83, 1.0), 22, 0.28, 0.22)
    # two shafts that cross the foreground of the establishing shot
    add_spot("ShaftNearCool", (-5.2, 5.0, 9.2), (2.0, 12.5, 0.0), 3600, (0.62, 0.78, 1.0), 17, 0.25, 0.22)
    add_spot("ShaftNearWarm", (5.0, 10.0, 8.8), (-2.0, 17.5, 0.0), 3000, (1.0, 0.70, 0.42), 16, 0.22, 0.20)
    hero_key = lib.add_area_light("HeroKey", (0.8, 15.0, 4.8), (0.0, HERO_Y, 2.9), 210, (1.0, 0.90, 0.76), 0.75, 0.55, 60)
    fill = lib.add_area_light("AisleFill", (0.0, 12.0, 1.0), (0, 18.0, 3.0), 55, (0.55, 0.70, 0.90), 2.0, 1.2, 100)
    # practical warmth on the catwalk, tiny against the concrete
    sconce_mat = lib.make_emissive_signal("ArchiveSconce", (1.0, 0.58, 0.27), 3.2, 0.0, 0.4)
    for side in (-1, 1):
        for i in range(5):
            sy = 5.0 + i * 6.2
            lib.create_box(f"Sconce_{side}_{i}", (0.10, 0.06, 0.035), (side * 6.32, sy, 6.38), sconce_mat, bevel_w=0.005, segs=2)
            pl = bpy.data.lights.new(f"SconceLight_{side}_{i}", "POINT")
            pl.energy = 22
            pl.color = (1.0, 0.58, 0.26)
            pl.shadow_soft_size = 0.18
            po = bpy.data.objects.new(f"SconceLight_{side}_{i}", pl)
            bpy.context.collection.objects.link(po)
            po.location = (side * 6.20, sy, 6.30)
    # A few broad aisle lamps reveal the shelving instead of leaving it in silhouette.
    for i, yy in enumerate((7.0, 15.0, 23.0, 31.0)):
        for side in (-1, 1):
            add_spot(f"AisleLamp_{side}_{i}", (side * 4.9, yy, 8.2), (side * 6.7, yy + 1.8, 2.8), 520, (1.0, 0.72, 0.42), 34, 0.30, 0.22)

    # Camera ----------------------------------------------------------------
    cam = bpy.data.cameras.new("CameraB")
    cam.lens = 30
    cam.sensor_width = 36.0
    cam.sensor_fit = "AUTO"
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = 8.0
    cam_obj = bpy.data.objects.new("CameraB", cam)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    focus = bpy.data.objects.new("BFocus", None)
    bpy.context.collection.objects.link(focus)
    focus.location = (0, HERO_Y, 3.6)
    cam.dof.focus_object = focus

    def look(loc, target, lens, fstop, frame):
        cam_obj.location = loc
        cam_obj.rotation_mode = "QUATERNION"
        cam_obj.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
        cam.lens = lens
        cam.dof.aperture_fstop = fstop
        cam_obj.keyframe_insert("location", frame=frame)
        cam_obj.keyframe_insert("rotation_quaternion", frame=frame)
        cam.keyframe_insert("lens", frame=frame)
        cam.dof.keyframe_insert("aperture_fstop", frame=frame)
        focus.location = (target[0] * 0.35, HERO_Y, target[2])
        focus.keyframe_insert("location", frame=frame)

    look((0.0, -3.8, 1.62), (0.0, 20.0, 4.10), 28, 9.0, 1)
    look((0.0, -2.1, 1.82), (0.0, 19.0, 4.05), 30, 9.0, 42)
    look((0.0, -0.4, 2.15), (0.0, 18.5, 3.8), 32, 8.0, 84)
    look((0.18, 4.8, 2.34), (0.0, 19.0, 3.35), 36, 7.0, 120)
    look((0.32, 10.0, 2.52), (0.0, 19.0, 2.95), 42, 5.6, 150)
    look((0.38, 14.6, 2.64), (0.0, 19.0, 2.65), 52, 4.0, 176)
    look((0.35, 15.38, 2.56), (0.0, 19.0, 2.48), 48, 4.2, 198)
    look((0.56, 15.25, 2.62), (-0.15, 19.0, 2.46), 46, 4.0, 218)
    look((1.55, 14.75, 2.82), (-1.05, 19.0, 2.46), 48, 2.8, 240)

    # Hero descent, cord length, and the final human pause.
    for f, z in [(1, 4.15), (116, 4.15), (146, 3.85), (172, 3.05), (194, 2.55), (240, 2.48)]:
        hero_grp.location.z = z
        hero_grp.keyframe_insert("location", frame=f)
    for f, rz in [(1, 0.0), (110, 0.0), (150, math.radians(-1.4)), (190, math.radians(0.5)), (240, math.radians(-0.5))]:
        hero_grp.rotation_euler.z = rz
        hero_grp.keyframe_insert("rotation_euler", frame=f)
    # animate the red cord to keep its lower end on the page
    cord_center0 = cord_bottom
    for f, z in [(1, 4.15), (116, 4.15), (146, 3.85), (172, 3.05), (194, 2.55), (240, 2.48)]:
        top = z + HERO_H / 2 - 0.02
        length = cord_top - top
        cord.location.z = (cord_top + top) / 2
        cord.scale.z = length / cord_len
        cord.keyframe_insert("location", frame=f)
        cord.keyframe_insert("scale", frame=f)

    # A little living paper around the hero; no uniform rigid rectangles.
    for i, (g, yaw) in enumerate(sway_groups[:14]):
        base = math.radians(yaw)
        for f, amp in [(1, 0.0), (80, math.radians(1.6 if i % 2 else -1.2)), (160, math.radians(-1.0 if i % 2 else 0.8)), (240, base)]:
            g.rotation_euler.z = base + amp
            g.keyframe_insert("rotation_euler", frame=f)

    # Light beat: the window holds; the hero beam tightens as the record drops.
    hero_key.data.energy = 80
    hero_key.data.keyframe_insert("energy", frame=1)
    hero_key.data.energy = 115
    hero_key.data.keyframe_insert("energy", frame=150)
    hero_key.data.energy = 185
    hero_key.data.keyframe_insert("energy", frame=198)
    hero_key.data.energy = 125
    hero_key.data.keyframe_insert("energy", frame=240)
    far.data.energy = 780
    far.data.keyframe_insert("energy", frame=1)
    far.data.energy = 1180
    far.data.keyframe_insert("energy", frame=198)
    far.data.energy = 900
    far.data.keyframe_insert("energy", frame=240)

    # Portrait camera: the hall compresses to a vertical processional, then the
    # one record fills the upper two-thirds above the browser title block.
    pcam = bpy.data.cameras.new("CameraBPortrait")
    pcam.lens = 26
    pcam.sensor_width = 36.0
    pcam.sensor_fit = "AUTO"
    pcam.dof.use_dof = True
    pcam.dof.aperture_fstop = 7.0
    pobj = bpy.data.objects.new("CameraBPortrait", pcam)
    bpy.context.collection.objects.link(pobj)
    pfocus = bpy.data.objects.new("BFocusPortrait", None)
    bpy.context.collection.objects.link(pfocus)
    pfocus.location = (0, HERO_Y, 3.8)
    pcam.dof.focus_object = pfocus

    def lookp(loc, target, lens, fstop, frame):
        pobj.location = loc
        pobj.rotation_mode = "QUATERNION"
        pobj.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
        pcam.lens = lens
        pcam.dof.aperture_fstop = fstop
        pobj.keyframe_insert("location", frame=frame)
        pobj.keyframe_insert("rotation_quaternion", frame=frame)
        pcam.keyframe_insert("lens", frame=frame)
        pcam.dof.keyframe_insert("aperture_fstop", frame=frame)
        pfocus.location = (target[0] * 0.35, HERO_Y, target[2])
        pfocus.keyframe_insert("location", frame=frame)

    lookp((0.0, -4.4, 1.80), (0.0, 20.0, 4.10), 26, 9.0, 1)
    lookp((0.0, -1.0, 2.05), (0.0, 19.0, 3.80), 28, 8.5, 84)
    lookp((0.20, 5.0, 2.35), (0.0, 19.0, 3.20), 34, 6.0, 132)
    lookp((0.30, 13.8, 2.55), (0.0, 19.0, 2.60), 46, 4.4, 176)
    lookp((0.25, 15.2, 2.55), (0.0, 19.0, 2.48), 42, 4.2, 198)
    lookp((0.40, 15.0, 2.62), (-0.10, 19.0, 2.45), 48, 3.8, 218)
    lookp((0.80, 14.6, 2.90), (-0.40, 19.0, 2.46), 46, 3.0, 240)

    scene.frame_start = 1
    scene.frame_end = FRAME_END
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "b_hanging_record.blend"))
    print("R13 B built", gpu, "objects", len(bpy.data.objects), "pages", len(page_positions))
    return scene, cam_obj, pobj


def render_diag(scene, cam):
    out = OUT / "diag"
    out.mkdir(parents=True, exist_ok=True)
    for frame, name in [(24, "b1_hall"), (132, "b2_reveal"), (198, "b3_record"), (240, "b4_settled")]:
        scene.frame_set(frame)
        lib.render_still(scene, cam, out / f"{name}.png", 1600, 900, samples=64)
        print("R13 B diag", frame, name)


def render_anim(scene, cam, mode, portrait_cam=None):
    scene.camera = portrait_cam if mode == "portrait" and portrait_cam is not None else cam
    scene.cycles.samples = 12 if mode == "desktop" else 8
    scene.cycles.max_bounces = 6
    scene.cycles.volume_bounces = 1
    scene.render.resolution_x = 1280 if mode == "desktop" else 540
    scene.render.resolution_y = 720 if mode == "desktop" else 960
    scene.render.resolution_percentage = 100
    d = OUT / "frames" / f"b_{mode}"
    d.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(d / "b_")
    scene.render.image_settings.file_format = "PNG"
    scene.frame_start = 1
    scene.frame_end = FRAME_END
    bpy.ops.render.render(animation=True)
    print("R13 B frames", mode, d)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    scene, cam, portrait_cam = build()
    if "--diag" in args:
        render_diag(scene, cam)
    elif "--anim" in args:
        mode = args[args.index("--anim") + 1] if args.index("--anim") + 1 < len(args) else "desktop"
        render_anim(scene, cam, mode, portrait_cam)
