"""P01 · Physical Evidence — first cinematic diagnostic.

A brass closing case receives three paper disclosures from independent sources,
a conflicting disclosure interrupts the arrival, and the macro push lands on the
two figures that cannot be reconciled. Paper is a baked cloth simulation against
the case's collision geometry so timing is repeatable, not lucky.

    blender -b --factory-startup --python tools/cine_p01.py -- --out var/cine/p01

Renders six diagnostic keyframes plus a low-resolution preview sequence.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

FPS = 24
END = 168
KEYFRAMES = [1, 34, 68, 92, 118, 168]


def world_dark():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = END
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 700
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.55
    world = bpy.data.worlds.new("set")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.014, 0.018, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    scene.world = world


def material(name, color, metallic=0.0, roughness=0.5, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    if "Sheen Weight" in b.inputs:
        b.inputs["Sheen Weight"].default_value = sheen
    return m


def add_box(name, size, location, mat, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new("bevel", "BEVEL")
    bevel.width = 0.006
    bevel.segments = 3
    return obj


def add_text(body, size, location, rotation, mat, extrude=0.0012):
    curve = bpy.data.curves.new(body, type="FONT")
    curve.body = body
    curve.size = size
    curve.extrude = extrude
    curve.bevel_depth = 0.0004
    obj = bpy.data.objects.new(body, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    obj.data.materials.append(mat)
    return obj


def key_camera(camera, path):
    """path: list of (frame, location, target)."""
    for frame, location, target in path:
        camera.location = location
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.keyframe_insert("location", frame=frame)
        camera.keyframe_insert("rotation_euler", frame=frame)


def add_cloth_sheet(name, location, size, mat, start_frame, mass=0.06):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=22, y_subdivisions=22, size=size, location=location)
    sheet = bpy.context.object
    sheet.name = name
    sheet.rotation_euler = (0.035, -0.02, 0.12)
    sheet.data.materials.append(mat)
    cloth = sheet.modifiers.new("cloth", "CLOTH")
    cloth.settings.quality = 12
    cloth.settings.mass = mass
    # Paper must keep its sheet: high stretch stiffness and real bending stiffness,
    # otherwise the grid collapses into a pellet against the tray walls.
    cloth.settings.tension_stiffness = 20
    cloth.settings.compression_stiffness = 20
    cloth.settings.bending_stiffness = 2.0
    cloth.settings.shear_stiffness = 10
    cloth.point_cache.frame_start = start_frame
    sheet.animation_data_create()
    return sheet


def render(scene, frame, path: Path, width=None, height=None):
    if width:
        scene.render.resolution_x = width
        scene.render.resolution_y = height
    scene.frame_set(frame)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="var/cine/p01")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--stills", default="", help="comma frames: render only these as diagnostics")
    parser.add_argument("--width", type=int, default=0)
    parser.add_argument("--height", type=int, default=0)
    parser.add_argument("--tag", default="")
    args = parser.parse_args(argv)
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    world_dark()

    slate = material("slate", (0.045, 0.05, 0.062), 0.0, 0.42)
    brass = material("brass", (0.62, 0.45, 0.16), 1.0, 0.28)
    paper = material("paper", (0.82, 0.78, 0.68), 0.0, 0.82, sheen=0.4)
    ink = material("ink", (0.03, 0.032, 0.036), 0.0, 0.6)
    crimson = material("crimson", (0.42, 0.03, 0.055), 0.0, 0.35)

    add_box("table", (1.6, 1.1, 0.02), (0, 0, -0.01), slate)

    # The closing case: a shallow brass tray with a raised, opened lid behind it.
    add_box("tray_base", (0.62, 0.44, 0.03), (0, 0, 0.015), brass)
    for name, size, loc in (
        ("wall_front", (0.62, 0.018, 0.09), (0, -0.211, 0.06)),
        ("wall_back", (0.62, 0.018, 0.09), (0, 0.211, 0.06)),
        ("wall_left", (0.018, 0.44, 0.09), (-0.301, 0, 0.06)),
        ("wall_right", (0.018, 0.44, 0.09), (0.301, 0, 0.06)),
    ):
        add_box(name, size, loc, brass)
    add_box("tray_lining", (0.56, 0.38, 0.004), (0, 0, 0.033), material("lining", (0.028, 0.026, 0.024), 0, 0.62))

    lid_pivot = Vector((0, 0.222, 0.03))
    lid = add_box("lid", (0.62, 0.30, 0.022), (0, 0.372, 0.16), brass, rotation=(-1.05, 0, 0))
    lid.rotation_euler = (-1.05, 0, 0)
    lid.location = (0, 0.222 + 0.15 * 0.5, 0.03 + 0.15 * 0.86)

    # Collision geometry so the paper physically falls into the tray.
    for obj in bpy.data.objects:
        if obj.name.startswith(("tray", "wall", "lid")):
            obj.modifiers.new("collision", "COLLISION")

    # Three disclosures from independent organisations, staggered arrivals.
    # Sheets stay on the right of the tray: the printed figures on the left floor
    # must remain visible for the macro, so paper is never allowed to cover them.
    add_cloth_sheet("page-org-a", (0.135, 0.03, 0.26), 0.15, paper, 1, mass=0.03)
    add_cloth_sheet("page-org-b", (0.165, -0.05, 0.34), 0.13, paper, 9, mass=0.03)
    add_cloth_sheet("page-org-c", (0.12, 0.07, 0.42), 0.12, material("paper-b", (0.78, 0.75, 0.70), 0, 0.85), 17, mass=0.03)

    # The conflicting disclosure arrives late and stops short of the tray.
    conflict = add_box("conflict-card", (0.26, 0.16, 0.003), (0.62, -0.16, 0.036), crimson)
    conflict.keyframe_insert("location", frame=1)
    conflict.rotation_euler = (0, 0, -0.10)
    conflict.keyframe_insert("rotation_euler", frame=1)
    conflict.location = (0.20, -0.20, 0.037)
    conflict.rotation_euler = (0, 0, -0.26)
    conflict.keyframe_insert("location", frame=74)
    conflict.keyframe_insert("rotation_euler", frame=74)
    # Blender 5 actions are layered; default Bezier interpolation is what we want.

    # The camera looks along +Y, so type must be turned to face it or it reads mirrored.
    # The figures sit on a printed card that is tilted toward the final camera, so
    # the type is readable by construction instead of depending on view handedness.
    label_centre = Vector((-0.145, -0.015, 0.040))
    cam_end = Vector((-0.26, -0.36, 0.24))
    label_q = (cam_end - label_centre).to_track_quat("Z", "Y")
    card = add_box("label-card", (0.30, 0.21, 0.004), label_centre, material("label", (0.055, 0.05, 0.046), 0, 0.55))
    card.rotation_mode = "QUATERNION"
    card.rotation_quaternion = label_q
    for body, size, offset, mat in (
        ("615.00", 0.075, (0.010, 0.030), ink),
        ("495.00", 0.055, (0.006, -0.012), crimson),
        ("HELD", 0.018, (-0.006, -0.055), ink),
        ("ORIGINATION  ·  SERVICING  ·  TAX", 0.0075, (0.0, 0.088), ink),
    ):
        obj = add_text(body, size, (0, 0, 0), (0, 0, 0), mat)
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = label_q
        obj.location = label_centre + label_q @ Vector((offset[0], offset[1], 0.004))

    bpy.ops.ptcache.bake_all(bake=True)

    # Directional studio light: hard key from the left, cool rim behind, no fill.
    key = bpy.data.lights.new("key", type="AREA")
    key.energy = 185
    key.size = 0.6
    key_obj = bpy.data.objects.new("key", key)
    scene.collection.objects.link(key_obj)
    key_obj.location = (-1.1, -0.9, 1.25)
    key_obj.rotation_euler = (Vector((0, 0, 0.1)) - key_obj.location).to_track_quat("-Z", "Y").to_euler()

    rim = bpy.data.lights.new("rim", type="AREA")
    rim.energy = 90
    rim.size = 0.4
    rim.color = (0.62, 0.74, 1.0)
    rim_obj = bpy.data.objects.new("rim", rim)
    scene.collection.objects.link(rim_obj)
    rim_obj.location = (0.8, 1.0, 0.75)
    rim_obj.rotation_euler = (Vector((0, 0, 0.15)) - rim_obj.location).to_track_quat("-Z", "Y").to_euler()

    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 35
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = 8
    camera = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    focus = bpy.data.objects.new("focus", None)
    scene.collection.objects.link(focus)
    focus.location = (-0.16, 0.0, 0.04)
    cam_data.dof.focus_object = focus
    key_camera(camera, [
        (1, (0.55, -0.95, 0.62), (0.0, 0.03, 0.22)),
        (34, (0.30, -0.62, 0.44), (-0.02, 0.02, 0.18)),
        (68, (0.16, -0.40, 0.30), (-0.06, 0.0, 0.10)),
        (92, (-0.30, -0.48, 0.34), (-0.11, -0.01, 0.060)),
        (118, (-0.28, -0.42, 0.30), (-0.12, -0.02, 0.052)),
        (168, (-0.26, -0.36, 0.24), (-0.12, -0.02, 0.050)),
    ])

    if args.width:
        scene.render.resolution_x = args.width
        scene.render.resolution_y = args.height or int(args.width * 700 / 1100)

    frames = [int(f) for f in args.stills.split(",") if f.strip()] if args.stills else KEYFRAMES
    shots = []
    for frame in frames:
        png = out / f"p01{args.tag}-{frame:03d}.png"
        render(scene, frame, png)
        shots.append({"frame": frame, "png": str(png), "png_bytes": png.stat().st_size})
        print(f"KEYFRAME {frame} {png.stat().st_size}")

    preview = None
    if args.preview:
        frames_dir = out / "_frames"
        shutil.rmtree(frames_dir, ignore_errors=True)
        frames_dir.mkdir(exist_ok=True)
        for frame in range(1, END + 1, 2):
            render(scene, frame, frames_dir / f"{frame:03d}.png", 480, 306)
        listing = sorted(p.name for p in frames_dir.glob("*.png"))
        numbered = []
        for index, name in enumerate(listing, start=1):
            target = frames_dir / f"n{index:04d}.png"
            if not target.exists():
                (frames_dir / name).rename(target)
            numbered.append(str(target))
        preview = out / "p01-preview.mp4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS // 2),
                        "-i", str(frames_dir / "n%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-crf", "24", str(preview)], check=True)

    receipt = {
        "experiment": "P01 physical evidence",
        "duration_seconds": round(END / FPS, 2),
        "fps": FPS,
        "keyframes": shots,
        "preview": str(preview) if preview else None,
        "physics": {"paper": "cloth simulation baked via ptcache", "conflict card": "keyframed motion, no simulation"},
        "fixture": {"cure_held": 615.00, "understatement": 495.00, "release_allowed": False},
        "seconds": round(time.perf_counter() - started, 2),
    }
    (out / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(f"P01 done {receipt['seconds']}s shots={len(shots)} preview={bool(preview)}")


if __name__ == "__main__":
    main()
