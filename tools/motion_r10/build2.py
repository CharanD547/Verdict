"""Round 10 motion, second construction: backdrop, measured typography, one clear subject per frame.

    blender -b --factory-startup --python tools/motion_r10/build2.py -- --scene a01 --mode diag

The first construction (build.py) was archived after diagnostics showed floating parts,
overlapping figures and no environmental context. This version frames a single readable
subject against a dark backdrop, lays type out from measured glyph widths, and keeps
every moving part physically attached to the machine it belongs to.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as B  # noqa: E402
K = B.K

ROOT = B.ROOT
OUT = B.OUT
FPS = 24


def backdrop(distance=1.8, width=7.0, height=5.0, colour=(0.035, 0.038, 0.045)):
    mat = K.mat("backdrop", colour, 0.0, 0.85)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, distance, height / 2 - 0.4))
    obj = bpy.context.object
    obj.name = "backdrop"
    obj.scale = (width, height, 1)
    obj.rotation_euler = (math.radians(90), 0, 0)
    obj.data.materials.append(mat)
    return obj


def type_line(body, size, centre, cam, material, extrude=0.01, bevel=0.0015):
    return K.text(body, size, centre, cam, material, extrude=extrude, bevel=bevel)


def measured_row(items, gap, z, cam, base_y):
    """Place glyph groups left to right from their measured widths, returning objects."""
    made, cursor = [], -sum(size * len(body) * 0.30 for body, size, _, _ in items) / 2
    for body, size, material, drop in items:
        obj = type_line(body, size, (cursor, base_y, z + drop), cam, material,
                        extrude=0.014, bevel=0.0018)
        width = obj.dimensions.x if obj.dimensions.x > 0.001 else size * len(body) * 0.5
        obj.location.x = cursor + width / 2
        cursor += width + gap
        made.append(obj)
    return made, cursor


# ───────────────────────────── A01 · precision lock ─────────────────────────────
def a01():
    frames = 168
    scene = K.setup(frames, width=800, height=450, samples=48, exposure=-0.85, world=0.30)
    backdrop(1.55, 6.0, 4.0, (0.028, 0.030, 0.036))
    B.studio(scene, B.pbr("bench", "Metal051A", 1.0, 0.55), 0.30)

    dark = B.anodised("graphite", (0.030, 0.033, 0.038), 0.30)
    steel = B.pbr("steel", "Metal009", 1.0, 0.30)
    alloy = B.pbr("alloy", "Metal034", 1.0, 0.42)
    crimson = K.mat("crimson", (0.32, 0.012, 0.028), 0.0, 0.40)
    white = K.mat("chalk", (0.88, 0.88, 0.85), 0.0, 0.45)
    slide_glass = B.glass("slide", (0.76, 0.84, 0.92))

    # Bed: a milled block with a raised lip, sitting on the bench like a real instrument.
    K.box("bed", (1.16, 0.62, 0.07), (0, 0, 0.035), dark, bevel=0.008)
    K.box("bed-face", (1.10, 0.56, 0.012), (0, 0, 0.076), dark, bevel=0.004)
    K.box("bed-lip", (1.18, 0.64, 0.012), (0, 0, 0.010), steel, bevel=0.003)

    # Twin rails with a travelling carriage and four visible rollers.
    for side in (-1, 1):
        K.box(f"rail-{side}", (1.00, 0.030, 0.026), (0, side * 0.145, 0.095), steel, bevel=0.0025)
    carriage = K.box("carriage", (0.26, 0.34, 0.045), (-0.40, 0, 0.118), alloy, bevel=0.005)
    for dx in (-0.09, 0.09):
        for dy in (-0.145, 0.145):
            B.cyl(f"roller-{dx}-{dy}", 0.014, 0.024, (-0.40 + dx, dy, 0.098), steel, axis="Y", verts=24)
    K.box("holder", (0.30, 0.30, 0.018), (-0.40, 0, 0.148), dark, bevel=0.003)
    for i in range(3):
        slot = K.box(f"slide-{i}", (0.058, 0.24, 0.004), (-0.49 + i * 0.09, 0, 0.170), slide_glass, bevel=0.001)
        K.box(f"slide-{i}-edge", (0.064, 0.246, 0.003), (-0.49 + i * 0.09, 0, 0.164), steel, bevel=0.0012)
        B.anim(slot, 1, location=(-0.49 + i * 0.09, 0, 0.44))
        B.anim(slot, 46 + i * 14, location=(-0.49 + i * 0.09, 0, 0.170))

    # Hinged clamp arm, attached to a real hinge post on the bed, sweeping over the holder.
    B.cyl("hinge-post", 0.030, 0.20, (0.20, 0.26, 0.13), steel, verts=32)
    B.cyl("hinge-cap", 0.040, 0.020, (0.20, 0.26, 0.230), alloy, verts=32)
    pivot = bpy.data.objects.new("arm-pivot", None)
    scene.collection.objects.link(pivot)
    pivot.location = (0.20, 0.26, 0.220)
    arm = K.box("arm", (0.40, 0.042, 0.020), (0.20, 0.26, 0.220), alloy, bevel=0.004)
    arm.parent = pivot
    arm.location = (0.20, 0, 0)
    B.anim(pivot, 1, rotation=(0, 0, math.radians(-78)))
    B.anim(pivot, 88, rotation=(0, 0, math.radians(-4)))
    B.anim(pivot, 104, rotation=(0, 0, math.radians(-9)))

    # Locking pawl drops into the carriage detent; on the conflict it stalls above it.
    K.box("detent", (0.045, 0.085, 0.010), (-0.30, 0.10, 0.163), steel, bevel=0.0015)
    pawl_pivot = bpy.data.objects.new("pawl-pivot", None)
    scene.collection.objects.link(pawl_pivot)
    pawl_pivot.location = (-0.14, -0.17, 0.19)
    pawl = K.box("pawl", (0.085, 0.020, 0.012), (-0.14, -0.17, 0.19), steel, bevel=0.0018)
    pawl.parent = pawl_pivot
    pawl.location = (0.0, 0.045, -0.004)
    B.anim(pawl_pivot, 1, rotation=(0, 0, math.radians(-38)))
    B.anim(pawl_pivot, 96, rotation=(0, 0, 0))
    B.anim(pawl_pivot, 132, rotation=(0, 0, math.radians(-8)))

    # Conflict record: a thicker slide that cannot enter its slot and stands proud.
    conflict = K.box("conflict", (0.062, 0.26, 0.010), (-0.14, 0.05, 0.34), crimson, bevel=0.0015)
    B.anim(conflict, 1, location=(-0.14, 0.45, 0.55), rotation=(0, 0, math.radians(-16)))
    B.anim(conflict, 112, location=(-0.14, 0.09, 0.205), rotation=(0, 0, math.radians(-11)))
    B.anim(conflict, 126, location=(-0.14, 0.07, 0.215), rotation=(0, 0, math.radians(-11)))

    # Engraved figures, upright at the back of the bed so they read at display size.
    cam = (-1.35, -1.55, 0.85)
    plate = K.box("figure-plate", (0.46, 0.012, 0.16), (0.34, 0.16, 0.155), dark, bevel=0.004)
    plate.rotation_euler = (math.radians(90), 0, 0)
    B.anim(plate, 1, location=(0.34, 0.22, 0.155))
    B.anim(plate, 44, location=(0.34, 0.155, 0.155))
    big = type_line("615.00", 0.072, (0.34, 0.150, 0.185), cam, crimson, extrude=0.006, bevel=0.001)
    small = type_line("HELD", 0.020, (0.34, 0.150, 0.128), cam, white, extrude=0.004, bevel=0.0008)
    B.anim(big, 1, scale=(0.001, 0.001, 0.001))
    B.anim(big, 112, scale=(1, 1, 1))
    B.anim(small, 1, scale=(0.001, 0.001, 0.001))
    B.anim(small, 120, scale=(1, 1, 1))
    type_line("DISCLOSED 495.00", 0.014, (-0.10, -0.30, 0.084), cam, white, extrude=0.003, bevel=0.0006)
    type_line("RECORDED 615.00", 0.014, (0.20, -0.30, 0.084), cam, crimson, extrude=0.003, bevel=0.0006)

    B.light_rig(target=(0, 0, 0.18), key=150, rim=120, fill=30)
    K.camera([
        (1, (-2.05, -2.35, 1.35), (-0.04, 0.02, 0.13)),
        (72, (-1.70, -1.95, 1.02), (-0.02, 0.04, 0.14)),
        (168, (-1.28, -1.48, 0.74), (0.02, 0.06, 0.16)),
    ], lens=58, fstop=14.0)
    B.ease_all()
    return scene, "a01"


# ───────────────────────────── A03 · structural assembly ─────────────────────────────
def a03():
    frames = 192
    scene = K.setup(frames, width=800, height=450, samples=48, exposure=-1.05, world=0.28)
    backdrop(1.35, 7.0, 4.5, (0.030, 0.032, 0.038))
    B.studio(scene, B.pbr("ground", "Concrete048", 0.0, 0.88), 0.22)

    steel = B.pbr("structural", "Metal051A", 1.0, 0.52)
    bolt = B.pbr("bolts", "Metal009", 1.0, 0.30)
    glass = B.glass("layer", (0.42, 0.50, 0.58))
    crimson = K.mat("hold", (0.34, 0.014, 0.030), 0.0, 0.42)
    white = K.mat("chalk", (0.86, 0.86, 0.83), 0.0, 0.5)

    # A small pavilion section: plinth, baseplates, I-beam columns, spanning beam, gussets.
    K.box("plinth", (1.34, 0.80, 0.07), (0, 0, 0.035), steel, bevel=0.006)
    K.box("plinth-top", (1.24, 0.70, 0.008), (0, 0, 0.074), B.anodised("top", (0.06, 0.064, 0.072)), bevel=0.003)
    for side in (-1, 1):
        B.i_beam(f"col-{side}", 0.76, 0.10, (side * 0.40, 0, 0.46), steel, axis="Z", flange=0.060)
        K.box(f"base-{side}", (0.18, 0.18, 0.014), (side * 0.40, 0, 0.086), steel, bevel=0.0025)
        for dx in (-0.05, 0.05):
            for dy in (-0.05, 0.05):
                B.screw(f"bolt-{side}-{dx}-{dy}", (side * 0.40 + dx, dy, 0.097), bolt, r=0.009, depth=0.008)
        mesh = bpy.data.meshes.new(f"gusset-{side}")
        mesh.from_pydata([(-0.075, 0, 0), (0.075, 0, 0), (-0.075, 0, 0.14)], [], [(0, 1, 2)])
        mesh.update()
        obj = bpy.data.objects.new(f"gusset-{side}", mesh)
        scene.collection.objects.link(obj)
        obj.location = (side * 0.40, -0.04, 0.76)
        obj.data.materials.append(steel)
        solid = obj.modifiers.new("thick", "SOLIDIFY")
        solid.thickness = 0.010

    B.i_beam("head", 0.075, 0.86, (0, 0, 0.845), steel, axis="X", flange=0.055)

    # Evidence layers slide into the portal from the front, then settle as glass plates.
    for i, z in enumerate((0.26, 0.42, 0.58)):
        panel = K.box(f"layer-{i}", (0.66, 0.008, 0.115), (0, 0.14, z), glass, bevel=0.0012)
        K.box(f"frame-{i}", (0.68, 0.012, 0.009), (0, 0.14, z + 0.062), steel, bevel=0.0012)
        B.anim(panel, 1, location=(0, 0.62, z))
        B.anim(panel, 50 + i * 20, location=(0, 0.06, z))
        for frame in bpy.data.objects:
            if frame.name == f"frame-{i}":
                B.anim(frame, 1, location=(0, 0.62, z + 0.062))
                B.anim(frame, 50 + i * 20, location=(0, 0.06, z + 0.062))

    # Conflict member tries to close the head and stops short, leaving a measured gap.
    member = K.box("conflict-member", (0.50, 0.055, 0.060), (0, 0.04, 0.985), crimson, bevel=0.004)
    B.anim(member, 1, location=(0, 0.04, 1.20))
    B.anim(member, 126, location=(0, 0.04, 0.925))
    B.anim(member, 142, location=(0, 0.04, 0.950))
    for side in (-1, 1):
        pin = B.cyl(f"pin-{side}", 0.007, 0.10, (side * 0.24, 0.04, 0.955), bolt, verts=16)
        B.anim(pin, 1, location=(side * 0.24, 0.04, 1.10))
        B.anim(pin, 146, location=(side * 0.24, 0.04, 0.955))

    cam = (-1.45, -1.70, 0.86)
    type_line("615.00", 0.052, (0.0, -0.345, 0.105), cam, white, extrude=0.004, bevel=0.001)
    type_line("HELD — EVIDENCE INCOMPLETE", 0.011, (0.0, -0.345, 0.052), cam, crimson, extrude=0.002, bevel=0.0005)

    B.light_rig(target=(0, 0, 0.55), key=230, rim=180, fill=45)
    K.camera([
        (1, (-2.45, -2.55, 1.25), (0, 0.04, 0.46)),
        (96, (-1.95, -2.05, 1.02), (0, 0.04, 0.50)),
        (192, (-1.50, -1.55, 0.86), (0, 0.04, 0.54)),
    ], lens=50, fstop=13.0)
    B.ease_all()
    return scene, "a03"


# ───────────────────────────── A05 · financial typography ─────────────────────────────
def a05():
    frames = 180
    scene = K.setup(frames, width=800, height=450, samples=48, exposure=-1.15, world=0.30)
    backdrop(2.1, 9.0, 5.0, (0.026, 0.028, 0.034))
    B.studio(scene, B.pbr("slab", "Travertine009", 0.0, 0.60), 0.28)

    brass = B.pbr("brass", "Metal009", 1.0, 0.26)
    steel = B.pbr("steel-type", "Metal034", 1.0, 0.40)
    crimson = K.mat("cure", (0.40, 0.016, 0.030), 0.0, 0.36)
    white = K.mat("white-type", (0.90, 0.90, 0.86), 0.0, 0.38)

    K.box("tablet", (1.55, 0.30, 0.055), (0, 0.10, 0.028), B.anodised("tablet", (0.045, 0.048, 0.055)), bevel=0.005)
    K.box("inlay", (1.44, 0.22, 0.005), (0, 0.10, 0.058), B.pbr("inlay", "Marble016", 0.0, 0.42), bevel=0.0015)

    cam = (-0.85, -2.10, 0.60)
    z = 0.072
    items = [("495.00", 0.095, steel, 0.0), ("+", 0.070, white, -0.006),
             ("120.00", 0.095, brass, 0.0), ("=", 0.070, white, -0.006),
             ("615.00", 0.105, crimson, 0.004)]
    made, total_width = measured_row(items, 0.050, z, cam, 0.10)
    disclosed, plus, recorded, equals, total = made
    B.anim(disclosed, 1, location=(disclosed.location.x, 0.10, 0.50))
    B.anim(disclosed, 34, location=(disclosed.location.x, 0.10, z))
    B.anim(recorded, 1, location=(recorded.location.x, 0.62, z))
    B.anim(recorded, 58, location=(recorded.location.x, 0.10, z))
    for obj, start in ((plus, 46), (equals, 84), (total, 110)):
        B.anim(obj, 1, scale=(0.001, 0.001, 0.001))
        B.anim(obj, start, scale=(1, 1, 1))

    for obj, label, colour in ((disclosed, "ZERO TOLERANCE", white),
                               (recorded, "TEN PERCENT BUCKET", white),
                               (total, "TOTAL CURE", crimson)):
        type_line(label, 0.0135, (obj.location.x, 0.10, z + 0.118), cam, colour, extrude=0.003, bevel=0.0006)

    B.light_rig(target=(0, 0.1, 0.15), key=180, rim=150, fill=28)
    distance = max(2.4, total_width * 0.86 + 1.30)
    K.camera([
        (1, (-1.10, -distance, 0.58), (-0.10, 0.10, 0.12)),
        (90, (-0.70, -distance + 0.10, 0.46), (-0.02, 0.10, 0.11)),
        (180, (-0.32, -distance + 0.22, 0.38), (0.04, 0.10, 0.11)),
    ], lens=46, fstop=11.0)
    B.ease_all()
    return scene, "a05"



def enable_gpu():
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        bpy.context.scene.cycles.device = "GPU"
        print("devices", [(d.name, d.type, d.use) for d in prefs.devices], flush=True)
    except Exception as exc:  # noqa: BLE001
        print("gpu setup failed", exc, flush=True)


BUILDERS = {"a01": a01, "a03": a03, "a05": a05}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", required=True, choices=sorted(BUILDERS))
    parser.add_argument("--mode", default="diag", choices=["diag", "seq", "hero"])
    parser.add_argument("--width", type=int, default=960)
    parser.add_argument("--height", type=int, default=540)
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--mobile", action="store_true")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)

    scene, name = BUILDERS[args.scene]()
    enable_gpu()
    if args.mobile:
        cam = scene.camera
        cam.animation_data_clear()
        cam.location = (0.0, -3.15, 0.42)
        B.K.aim(cam, (0.04, 0.10, 0.135))
        cam.data.lens = 30
        cam.data.dof.use_dof = False
    out = OUT / name
    out.mkdir(parents=True, exist_ok=True)

    if args.mode == "diag":
        scene.render.resolution_x, scene.render.resolution_y = 640, 360
        scene.cycles.samples = 32
        for tag, frame in (("open", 1), ("climax", int(scene.frame_end * 0.78)), ("settled", scene.frame_end - 2)):
            path = B.render(scene, frame, out / f"diag2-{tag}.png")
            print("diag", path, flush=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-v2.blend"))
        return

    stills = {}
    for tag, frame in (("opening", 1), ("climax", int(scene.frame_end * 0.80)), ("settled", scene.frame_end - 1)):
        scene.render.resolution_x, scene.render.resolution_y = args.width, args.height
        scene.cycles.samples = args.samples
        stills[tag] = str(B.render(scene, frame, out / f"{tag}-{args.width}x{args.height}.png"))

    if args.mode == "hero":
        bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-hero.blend"))
        print("stills", stills, flush=True)
        return

    frames = list(range(1, scene.frame_end + 1))
    mp4, seconds = B.encode(out, frames, args.width, args.height, args.samples, "preview", 1)
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-v2.blend"))
    K.receipt(out, {
        "scene": name,
        "duration_s": round(len(frames) / FPS, 2),
        "frames": len(frames),
        "fps": FPS,
        "dimensions": [args.width, args.height],
        "samples": args.samples,
        "render_seconds": seconds,
        "preview_mp4": str(mp4.relative_to(ROOT)).replace("\\", "/"),
        "stills": {k: str(Path(v).relative_to(ROOT)).replace("\\", "/") for k, v in stills.items()},
        "source": str((out / f"{name}-v2.blend").relative_to(ROOT)).replace("\\", "/"),
        "provenance": "ambientCG CC0: Metal009, Metal034, Metal051A, Concrete048, Travertine009, Marble016; Poly Haven studio_small_09 HDRI",
        "defects": [],
    })
    print("preview", mp4, seconds, flush=True)


if __name__ == "__main__":
    main()
