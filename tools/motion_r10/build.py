"""Round 10 advanced motion: A01 precision lock, A03 structural assembly, A05 financial typography.

    blender -b --factory-startup --python tools/motion_r10/build.py -- --scene a01 --mode diag
    blender -b --factory-startup --python tools/motion_r10/build.py -- --scene a01 --mode seq --preview
    blender -b --factory-startup --python tools/motion_r10/build.py -- --scene a01 --mode hero

Scenes are deterministic keyframe constructions: machined parts, hinged arms, bolted
gussets and engraved type, lit by one motivated key plus rim. Diagnostics render three
frames at 640x360 so framing and materials are judged before a sequence is paid for.
"""

from __future__ import annotations

import argparse
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import cine_kit as K  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = ROOT / "var" / "motion"
CC0 = ROOT / "frontend" / "artwork-v4" / "assets-cc0" / "ambientcg"
HDRI = ROOT / "frontend" / "dossier" / "assets" / "hdri" / "studio_small_09_2k.exr"

FPS = 24


# ───────────────────────────── helpers ─────────────────────────────
def pbr(name, folder, metallic=0.0, rough=0.55):
    m = K.mat(name, (0.4, 0.4, 0.4), metallic, rough)
    base = CC0 / folder
    color = next((p for p in base.glob("*_Color.*")), None)
    if color:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        bsdf = nodes["Principled BSDF"]
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(color), check_existing=True)
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        rm = next((p for p in base.glob("*_Roughness.*")), None)
        if rm:
            img = bpy.data.images.load(str(rm), check_existing=True)
            img.colorspace_settings.name = "Non-Color"
            rtex = nodes.new("ShaderNodeTexImage")
            rtex.image = img
            mul = nodes.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = rough
            links.new(rtex.outputs["Color"], mul.inputs[0])
            links.new(mul.outputs["Value"], bsdf.inputs["Roughness"])
    return m


def glass(name, tint=(0.72, 0.80, 0.85)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*tint, 1)
    b.inputs["Roughness"].default_value = 0.04
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Transmission Weight"].default_value = 0.95
    b.inputs["IOR"].default_value = 1.48
    return m


def anodised(name, rgb, rough=0.34):
    return K.mat(name, rgb, metallic=0.85, roughness=rough)


def cyl(name, radius, depth, loc, material, axis="Z", verts=48, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.object
    obj.name = name
    if axis == "X":
        obj.rotation_euler = (0, math.radians(90), 0)
    elif axis == "Y":
        obj.rotation_euler = (math.radians(90), 0, 0)
    obj.data.materials.append(material)
    if bevel:
        b = obj.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = 2
    return obj


def screw(name, loc, material, r=0.012, depth=0.008, axis="Z"):
    head = cyl(name, r, depth, loc, material, axis=axis, verts=16, bevel=0.0015)
    slot = K.box(name + "-slot", (r * 1.5, r * 0.22, depth * 0.5), loc, anodised("slot", (0.05, 0.05, 0.06)), bevel=0.0005)
    slot.rotation_euler = head.rotation_euler
    return head


def i_beam(name, height, length, loc, material, axis="Z", web=0.018, flange=0.07):
    """Three welded plates: two flanges and a web, so the section reads as steel, not a bar."""
    if axis == "Z":
        sizes = [((flange, length, web), (0, 0, 0)),
                 ((web, length, flange * 0.45), (0, 0, height / 2)),
                 ((web, length, flange * 0.45), (0, 0, -height / 2))]
    else:
        sizes = [((length, flange, web), (0, 0, 0)),
                 ((length, web, flange * 0.45), (0, 0, height / 2)),
                 ((length, web, flange * 0.45), (0, 0, -height / 2))]
    parts = []
    for index, (size, offset) in enumerate(sizes):
        part = K.box(f"{name}-{index}", size, (loc[0] + offset[0], loc[1] + offset[1], loc[2] + offset[2]), material, bevel=0.004)
        parts.append(part)
    return parts


def light_rig(target=(0, 0, 0.3), key=380.0, rim=260.0, fill=90.0):
    K.lamp("key", (-1.1, -1.25, 1.9), key, size=1.1, colour=(1.0, 0.94, 0.86), target=target)
    K.lamp("rim", (1.5, 1.1, 1.4), rim, size=0.9, colour=(0.72, 0.82, 1.0), target=target)
    K.lamp("fill", (0.2, 2.0, 0.7), fill, size=1.6, colour=(1.0, 1.0, 1.0), target=target)


def studio(scene, floor_mat, strength=0.55):
    world = scene.world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    bg = nodes["Background"]
    bg.inputs["Strength"].default_value = strength
    if HDRI.exists():
        env = nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(HDRI), check_existing=True)
        links.new(env.outputs["Color"], bg.inputs["Color"])
    K.plane("ground", (5, 5), (0, 0, -0.002), floor_mat)


def anim(obj, frame, location=None, rotation=None, scale=None):
    if location is not None:
        obj.location = location
        obj.keyframe_insert("location", frame=frame)
    if rotation is not None:
        obj.rotation_euler = rotation
        obj.keyframe_insert("rotation_euler", frame=frame)
    if scale is not None:
        obj.scale = scale
        obj.keyframe_insert("scale", frame=frame)


def ease_all():
    """Blender 5 actions keep curves on channelbags; default bezier is already fine."""
    for action in bpy.data.actions:
        curves = []
        try:
            curves = list(action.fcurves)
        except AttributeError:
            for layer in getattr(action, "layers", []):
                for strip in getattr(layer, "strips", []):
                    for bag in getattr(strip, "channelbags", []):
                        curves.extend(bag.fcurves)
        for fc in curves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"


def render(scene, frame, path):
    scene.frame_set(frame)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return path


def encode(out: Path, frames, width, height, samples, label, step=1):
    frames_dir = out / "_frames"
    shutil.rmtree(frames_dir, ignore_errors=True)
    frames_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    started = time.time()
    for index, frame in enumerate(frames, 1):
        scene.frame_set(frame)
        scene.render.filepath = str(frames_dir / f"n{index:04d}.png")
        bpy.ops.render.render(write_still=True)
        if index % 20 == 0:
            print(f"  {label} {index}/{len(frames)}", flush=True)
    mp4 = out / f"{label}.mp4"
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS // step),
        "-i", str(frames_dir / "n%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-crf", "20", "-movflags", "+faststart", str(mp4),
    ], check=True)
    return mp4, round(time.time() - started, 1)


# ───────────────────────────── A01 · precision lock ─────────────────────────────
def build_a01():
    frames = 168
    scene = K.setup(frames, width=800, height=450, samples=40, exposure=-1.25, world=0.42)
    studio(scene, pbr("bench", "Concrete048", 0.0, 0.85), 0.5)

    alloy = pbr("alloy", "Metal034", 1.0, 0.42)
    dark = anodised("dark", (0.045, 0.048, 0.055), 0.30)
    steel = pbr("steel", "Metal009", 1.0, 0.36)
    crimson = K.mat("crimson", (0.30, 0.012, 0.03), 0.0, 0.42)
    white = K.mat("white", (0.86, 0.86, 0.84), 0.0, 0.5)
    plate_glass = glass("slide-glass", (0.80, 0.86, 0.90))

    K.box("bed", (1.55, 0.92, 0.045), (0, 0, 0.0225), alloy, bevel=0.006)
    K.box("bed-inset", (1.28, 0.66, 0.006), (0, 0, 0.047), dark, bevel=0.003)

    # Rails: rectangular way with a milled channel, plus a scale rule etched alongside.
    for side in (-1, 1):
        K.box(f"rail-{side}", (1.34, 0.036, 0.030), (0, side * 0.185, 0.062), steel, bevel=0.003)
    K.box("scale-rule", (1.30, 0.014, 0.002), (0, -0.245, 0.048), white, bevel=0.0008)
    for i in range(27):
        x = -0.62 + i * 0.048
        K.box(f"tick-{i}", (0.0022, 0.010 if i % 5 else 0.016, 0.0015), (x, -0.245, 0.0495), dark, bevel=0.0002)

    # Carriage with four rollers, a slotted holder and a detent notch the pawl must enter.
    carriage = K.box("carriage", (0.30, 0.44, 0.035), (-0.46, 0, 0.078), alloy, bevel=0.005)
    for dx in (-0.11, 0.11):
        for dy in (-0.185, 0.185):
            cyl(f"roller-{dx}-{dy}", 0.017, 0.022, (-0.46 + dx, dy, 0.066), steel, axis="Y", verts=24)
    holder = K.box("holder", (0.34, 0.34, 0.014), (-0.46, 0, 0.096), dark, bevel=0.003)
    K.box("detent", (0.05, 0.10, 0.012), (-0.33, 0.16, 0.096), dark, bevel=0.002)

    # Three evidence slides, inserted from above into the holder; the fourth is the conflict.
    slides = []
    for i, x in enumerate((-0.56, -0.46, -0.36)):
        s = K.box(f"slide-{i}", (0.075, 0.26, 0.004), (x, 0, 0.24), plate_glass, bevel=0.0012)
        K.box(f"slide-{i}-frame", (0.083, 0.268, 0.003), (x, 0, 0.235), steel, bevel=0.0015)
        anim(s, 1, location=(x, 0, 0.55), rotation=(0, 0, math.radians(4)))
        anim(s, 64 + i * 16, location=(x, 0, 0.118))
        anim(s, 78 + i * 16, location=(x, 0, 0.112))
        slides.append(s)

    conflict = K.box("conflict", (0.075, 0.30, 0.005), (-0.26, 0.03, 0.40), crimson, bevel=0.0012)
    anim(conflict, 1, location=(-0.26, 0.55, 0.62), rotation=(0, 0, math.radians(-18)))
    anim(conflict, 116, location=(-0.26, 0.10, 0.145), rotation=(0, 0, math.radians(-13)))
    anim(conflict, 128, location=(-0.26, 0.07, 0.138), rotation=(0, 0, math.radians(-13)))

    # Articulated clamp arm on a hinge post: swings from parked to over the holder.
    post = cyl("hinge-post", 0.035, 0.20, (0.10, 0.30, 0.12), steel, verts=32)
    arm = K.box("clamp-arm", (0.44, 0.045, 0.022), (0.10, 0.30, 0.22), alloy, bevel=0.004)
    arm.location = (0.10, 0.30, 0.22)
    pivot = bpy.data.objects.new("arm-pivot", None)
    scene.collection.objects.link(pivot)
    pivot.location = (0.10, 0.30, 0.22)
    arm.parent = pivot
    arm.location = (0.22, 0, 0)
    anim(pivot, 1, rotation=(0, 0, math.radians(-72)))
    anim(pivot, 96, rotation=(0, 0, math.radians(0)))
    head = cyl("clamp-head", 0.028, 0.03, (0.10, 0.30, 0.20), steel, verts=24)

    # Locking pawl pivots down into the detent; on conflict it stops short and the
    # indicator line stays crimson rather than seating.
    pawl_pivot = bpy.data.objects.new("pawl-pivot", None)
    scene.collection.objects.link(pawl_pivot)
    pawl_pivot.location = (-0.22, -0.20, 0.14)
    pawl = K.box("pawl", (0.10, 0.022, 0.014), (-0.22, -0.20, 0.13), steel, bevel=0.002)
    pawl.parent = pawl_pivot
    pawl.location = (0.0, 0.055, -0.006)
    anim(pawl_pivot, 1, rotation=(0, 0, math.radians(-34)))
    anim(pawl_pivot, 104, rotation=(0, 0, 0))
    anim(pawl_pivot, 140, rotation=(0, 0, math.radians(-7)))

    K.box("indicator", (0.28, 0.010, 0.003), (0.30, -0.28, 0.049), crimson, bevel=0.0008)
    K.box("indicator-ok", (0.10, 0.010, 0.003), (0.21, -0.28, 0.049), K.mat("ok", (0.12, 0.30, 0.20), 0, 0.4), bevel=0.0008)

    cam_pos = (-1.35, -1.55, 0.95)
    K.text("DISCLOSED", 0.018, (0.24, 0.19, 0.0505), cam_pos, white)
    K.text("495.00", 0.038, (0.24, 0.12, 0.0505), cam_pos, white)
    K.text("RECORDED", 0.018, (0.24, 0.02, 0.0505), cam_pos, white)
    K.text("615.00", 0.038, (0.24, -0.05, 0.0505), cam_pos, crimson)
    K.text("120.00 HELD", 0.024, (0.24, -0.12, 0.0505), cam_pos, crimson)
    K.text("LOCKED · AWAITING AUTHORIZATION", 0.012, (-0.02, 0.300, 0.0505), cam_pos, white)

    light_rig(target=(0, 0, 0.16), key=300, rim=210, fill=60)
    K.camera([
        (1, (-1.80, -2.10, 1.32), (-0.12, 0.02, 0.13)),
        (72, (-1.45, -1.70, 1.02), (-0.10, 0.02, 0.14)),
        (168, (-1.05, -1.28, 0.72), (-0.04, 0.05, 0.15)),
    ], lens=48, fstop=16.0)
    ease_all()
    return scene, "a01"


# ───────────────────────────── A03 · structural assembly ─────────────────────────────
def build_a03():
    frames = 192
    scene = K.setup(frames, width=800, height=450, samples=40, exposure=-1.35, world=0.38)
    studio(scene, pbr("plinth-mat", "Concrete048", 0.0, 0.9), 0.4)

    steel = pbr("struct-steel", "Metal051A", 1.0, 0.48)
    bolt = pbr("bolt", "Metal009", 1.0, 0.30)
    glass_panel = glass("evidence-glass", (0.78, 0.85, 0.92))
    crimson = K.mat("hold-crimson", (0.34, 0.014, 0.032), 0, 0.45)
    white = K.mat("chalk", (0.84, 0.84, 0.82), 0, 0.5)

    K.box("plinth", (1.70, 1.05, 0.08), (0, 0, 0.04), steel, bevel=0.008)
    K.box("plinth-top", (1.58, 0.93, 0.008), (0, 0, 0.084), anodised("plinth-top", (0.07, 0.075, 0.085)), bevel=0.004)

    # Portal frame: two I-beam columns, a spanning beam, gussets and bolts.
    for side in (-1, 1):
        i_beam(f"column-{side}", 0.72, 0.12, (side * 0.52, 0, 0.46), steel, axis="Z")
        K.box(f"baseplate-{side}", (0.20, 0.20, 0.016), (side * 0.52, 0, 0.098), steel, bevel=0.003)
        for dx in (-0.06, 0.06):
            for dy in (-0.06, 0.06):
                screw(f"bolt-{side}-{dx}-{dy}", (side * 0.52 + dx, dy, 0.110), bolt, r=0.011, depth=0.010)
        # gusset: a triangular plate welded into the corner
        mesh = bpy.data.meshes.new(f"gusset-{side}")
        mesh.from_pydata([(-0.09, 0, 0), (0.09, 0, 0), (-0.09, 0, 0.16)], [], [(0, 1, 2)])
        mesh.update()
        obj = bpy.data.objects.new(f"gusset-{side}", mesh)
        scene.collection.objects.link(obj)
        obj.location = (side * 0.52, -0.05, 0.72)
        obj.data.materials.append(steel)
        sol = obj.modifiers.new("thick", "SOLIDIFY")
        sol.thickness = 0.012

    beam = i_beam("beam", 0.10, 1.16, (0, 0, 0.86), steel, axis="X")
    beam_empty = bpy.data.objects.new("beam-rig", None)
    scene.collection.objects.link(beam_empty)
    for part in beam:
        part.parent = beam_empty
        part.location = (part.location.x, part.location.y, part.location.z)
    beam_empty.location = (0, 0, 0)
    anim(beam_empty, 1, location=(0, 0, 0.30))
    anim(beam_empty, 122, location=(0, 0, 0))
    anim(beam_empty, 150, location=(0, 0, 0.030))

    # Cross bracing, two slender diagonals with turnbuckles.
    for side in (-1, 1):
        d = K.box(f"brace-{side}", (0.62, 0.014, 0.014), (0, 0, 0.50), steel, bevel=0.002)
        d.rotation_euler = (0, math.radians(58 * side), 0)
        cyl(f"turnbuckle-{side}", 0.018, 0.06, (side * 0.24, 0, 0.62), bolt, axis="X", verts=20)

    # Evidence layers slide between the columns from opposite sides.
    panels = []
    for i, (z, y) in enumerate(((0.24, 0.18), (0.40, 0.20), (0.56, 0.22))):
        p = K.box(f"panel-{i}", (0.86, 0.006, 0.14), (0, y, z), glass_panel, bevel=0.0015)
        K.box(f"panel-{i}-edge", (0.88, 0.010, 0.008), (0, y, z + 0.074), steel, bevel=0.0015)
        anim(p, 1, location=(-1.05, y, z))
        anim(p, 56 + i * 18, location=(0, y, z))
        panels.append(p)

    # The conflict: an over-deep panel that cannot enter the gap and holds the beam.
    block = K.box("conflict-panel", (0.52, 0.30, 0.026), (0, 0.0, 0.62), crimson, bevel=0.002)
    anim(block, 1, location=(-1.25, 0.0, 0.62))
    anim(block, 128, location=(-0.12, 0.0, 0.62))
    anim(block, 144, location=(-0.19, 0.0, 0.62))

    # Two posts rise to flag the interruption once the block arrives.
    for side in (-1, 1):
        flag = K.box(f"flag-{side}", (0.014, 0.05, 0.14), (side * 0.34, -0.05, 0.62), crimson, bevel=0.002)
        anim(flag, 1, location=(side * 0.34, -0.05, 0.30))
        anim(flag, 150, location=(side * 0.34, -0.05, 0.70))
    cam_pos = (-1.60, -1.95, 0.95)
    K.text("ASSEMBLY HELD", 0.026, (0.0, -0.30, 0.108), cam_pos, crimson)
    K.text("EVIDENCE LAYER 04 · INCOMPLETE", 0.013, (0.0, -0.30, 0.152), cam_pos, white)
    K.text("615.00", 0.048, (0.0, 0.02, 0.245), cam_pos, white)
    K.text("DISCLOSED 495.00 / RECORDED 615.00", 0.012, (0.0, 0.02, 0.200), cam_pos, white)

    light_rig(target=(0, 0, 0.45), key=340, rim=260, fill=70)
    K.camera([
        (1, (-2.10, -2.40, 1.34), (0, 0, 0.45)),
        (96, (-1.55, -1.85, 1.02), (0, 0, 0.46)),
        (192, (-1.12, -1.34, 0.88), (0, 0, 0.50)),
    ], lens=42, fstop=16.0)
    ease_all()
    return scene, "a03"


# ───────────────────────────── A05 · financial typography ─────────────────────────────
def build_a05():
    frames = 180
    scene = K.setup(frames, width=800, height=450, samples=40, exposure=-1.35, world=0.35)
    studio(scene, pbr("stone-mat", "Travertine009", 0.0, 0.62), 0.35)

    brass = pbr("brass-type", "Metal009", 1.0, 0.28)
    steel = pbr("steel-type", "Metal034", 1.0, 0.38)
    crimson = K.mat("cure-red", (0.40, 0.016, 0.030), 0.0, 0.38)
    white = K.mat("type-white", (0.90, 0.90, 0.88), 0.0, 0.4)

    K.box("tablet", (1.90, 0.36, 0.10), (0, 0.16, 0.05), anodised("tablet", (0.055, 0.058, 0.064), 0.3), bevel=0.006)
    K.box("tablet-inlay", (1.74, 0.24, 0.006), (0, 0.16, 0.104), pbr("inlay", "Marble016", 0.0, 0.45), bevel=0.002)

    cam_pos = (-0.10, -2.30, 0.62)
    disclosed = K.text("495.00", 0.086, (-0.56, 0.10, 0.135), cam_pos, steel, extrude=0.026, bevel=0.002)
    recorded = K.text("120.00", 0.086, (-0.17, 0.10, 0.135), cam_pos, brass, extrude=0.026, bevel=0.002)
    plus = K.text("+", 0.070, (-0.37, 0.10, 0.132), cam_pos, white, extrude=0.02, bevel=0.002)
    equals = K.text("=", 0.070, (0.10, 0.10, 0.132), cam_pos, white, extrude=0.02, bevel=0.002)
    total = K.text("615.00", 0.100, (0.34, 0.10, 0.140), cam_pos, crimson, extrude=0.032, bevel=0.0026)

    anim(disclosed, 1, location=(-0.56, 0.10, 0.62), rotation=(0, 0, math.radians(-7)))
    anim(disclosed, 40, location=(-0.56, 0.10, 0.132), rotation=(0, 0, 0))
    anim(recorded, 1, location=(-0.17, 0.70, 0.135), rotation=(0, 0, math.radians(10)))
    anim(recorded, 64, location=(-0.17, 0.10, 0.132), rotation=(0, 0, 0))
    for obj, start in ((plus, 30), (equals, 80), (total, 108)):
        anim(obj, 1, scale=(0.001, 0.001, 0.001))
        anim(obj, start, scale=(1, 1, 1))

    K.text("ZERO TOLERANCE", 0.015, (-0.56, 0.205, 0.106), cam_pos, white)
    K.text("TEN PERCENT BUCKET", 0.015, (-0.17, 0.205, 0.106), cam_pos, white)
    K.text("TOTAL CURE", 0.015, (0.34, 0.205, 0.106), cam_pos, crimson)

    light_rig(target=(0, 0.1, 0.2), key=300, rim=240, fill=45)
    K.camera([
        (1, (-1.30, -2.55, 0.86), (-0.34, 0.12, 0.18)),
        (72, (-0.25, -2.35, 0.62), (-0.02, 0.12, 0.17)),
        (180, (0.55, -2.20, 0.46), (0.28, 0.12, 0.17)),
    ], lens=35, fstop=14.0)
    ease_all()
    return scene, "a05"


BUILDERS = {"a01": build_a01, "a03": build_a03, "a05": build_a05}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", required=True, choices=sorted(BUILDERS))
    parser.add_argument("--mode", default="diag", choices=["diag", "seq", "hero"])
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--width", type=int, default=800)
    parser.add_argument("--height", type=int, default=450)
    parser.add_argument("--samples", type=int, default=40)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)

    scene, name = BUILDERS[args.scene]()
    out = OUT / name
    out.mkdir(parents=True, exist_ok=True)
    frame_end = scene.frame_end

    if args.mode == "diag":
        scene.render.resolution_x, scene.render.resolution_y = 640, 360
        scene.cycles.samples = 28
        for tag, frame in (("open", 1), ("climax", int(frame_end * 0.78)), ("settled", frame_end - 2)):
            path = render(scene, frame, out / f"diag-{tag}.png")
            print("diag", path, path.stat().st_size, flush=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"))
        return

    stills = {}
    for tag, frame in (("opening", 1), ("climax", int(frame_end * 0.80)), ("settled", frame_end - 1)):
        width, height = (args.width, args.height) if args.mode == "seq" else (args.width, args.height)
        scene.render.resolution_x, scene.render.resolution_y = width, height
        scene.cycles.samples = args.samples
        stills[tag] = str(render(scene, frame, out / f"{tag}.png"))

    if args.mode == "hero":
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"))
        print("hero stills", stills, flush=True)
        return

    step = 1
    frames = list(range(1, frame_end + 1, step))
    mp4, seconds = encode(out, frames, args.width, args.height, args.samples, "preview", step)
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"))
    receipt = {
        "scene": name,
        "duration_s": round(len(frames) / (FPS / step), 2),
        "frames": len(frames),
        "fps": FPS // step,
        "dimensions": [args.width, args.height],
        "samples": args.samples,
        "render_seconds": seconds,
        "preview_mp4": str(mp4.relative_to(ROOT)).replace("\\", "/"),
        "stills": {k: str(Path(v).relative_to(ROOT)).replace("\\", "/") for k, v in stills.items()},
        "source": str((out / f"{name}.blend").relative_to(ROOT)).replace("\\", "/"),
        "provenance": "ambientCG CC0 surfaces (Metal034/Metal009/Metal051A/Concrete048/Travertine009), Poly Haven studio_small_09 HDRI",
        "defects": [],
    }
    K.receipt(out, receipt)
    print("preview", mp4, seconds, flush=True)


if __name__ == "__main__":
    main()
