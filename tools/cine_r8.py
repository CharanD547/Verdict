"""Round 8 cinematics: C01 physical reconciliation, C02 structural integrity, C03 precision examination.

    blender -b --factory-startup --python tools/cine_r8.py -- --scene c01 --mode diag
    blender -b --factory-startup --python tools/cine_r8.py -- --scene c01 --mode seq

Diagnostics render three frames at 640x360 so framing can be rejected before a
full sequence is paid for. A sequence renders every frame at 960x540, encodes a
24 fps H.264 preview, and writes opening/settled stills at 1280x720.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cine_kit as K  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CC0 = ROOT / "frontend" / "artwork-v4" / "assets-cc0" / "ambientcg"
HDRI = ROOT / "frontend" / "dossier" / "assets" / "hdri" / "studio_small_09_2x.exr"
FALLBACK_HDRI = ROOT / "frontend" / "dossier" / "assets" / "hdri" / "studio_small_09_2k.exr"

FPS = 24
FRAMES = 192  # 8 s


def anim(obj, frame: int, location=None, rotation=None, scale=None):
    if location is not None:
        obj.location = location
        obj.keyframe_insert("location", frame=frame)
    if rotation is not None:
        obj.rotation_euler = rotation
        obj.keyframe_insert("rotation_euler", frame=frame)
    if scale is not None:
        obj.scale = scale
        obj.keyframe_insert("scale", frame=frame)


def pbr(material_name: str, folder: str, metallic=0.0, rough=0.6):
    material = K.mat(material_name, (0.5, 0.5, 0.5), metallic, rough)
    base = CC0 / folder
    colour = next((p for p in (base / f"{folder}_2K-JPG_Color.jpg", base / f"{folder}_2K-JPG_Color.png")), None)
    if colour and colour.exists():
        nodes = material.node_tree.nodes
        links = material.node_tree.links
        bsdf = nodes["Principled BSDF"]
        image = bpy.data.images.load(str(colour), check_existing=True)
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        rough_map = base / f"{folder}_2K-JPG_Roughness.jpg"
        if rough_map.exists():
            rimage = bpy.data.images.load(str(rough_map), check_existing=True)
            rimage.colorspace_settings.name = "Non-Color"
            rtex = nodes.new("ShaderNodeTexImage")
            rtex.image = rimage
            scale = nodes.new("ShaderNodeMath")
            scale.operation = "MULTIPLY"
            scale.inputs[1].default_value = rough
            links.new(rtex.outputs["Color"], scale.inputs[0])
            links.new(scale.outputs["Value"], bsdf.inputs["Roughness"])
    return material


def environment(scene, strength=0.8):
    world = scene.world
    if not world:
        world = bpy.data.worlds.new("env")
        scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    background = nodes["Background"]
    background.inputs["Strength"].default_value = strength
    path = HDRI if HDRI.exists() else FALLBACK_HDRI
    if path.exists():
        env = nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(path), check_existing=True)
        links.new(env.outputs["Color"], background.inputs["Color"])


# ───────────────────────────── C01 · physical reconciliation ─────────────────────────────
def build_c01():
    scene = K.setup(FRAMES, width=1280, height=720, samples=12, exposure=-1.75, world=0.30)
    environment(scene, 0.35)

    slate = pbr("slate", "Concrete048", 0.0, 0.9)
    paper = K.mat("paper", (0.46, 0.44, 0.38), 0.0, 0.82, sheen=0.2)
    ink = K.mat("ink", (0.035, 0.037, 0.042), 0.0, 0.55)
    crimson = K.mat("crimson", (0.36, 0.02, 0.04), 0.0, 0.4)
    brass = pbr("brass", "Metal009", 1.0, 0.4)

    K.plane("desk", (2.6, 1.9), (0, 0.2, 0), slate)
    K.box("tray", (1.5, 0.95, 0.02), (0, 0.10, 0.01), brass, bevel=0.006)

    # Sheets are deliberately smaller than the tray so the printed figures stay
    # visible once they land: paper must never cover the evidence it carries.
    sheet_a = K.plane("sheet-a", (0.40, 0.54), (-0.30, 0.10, 0.022), paper)
    sheet_b = K.plane("sheet-b", (0.40, 0.54), (0.30, 0.10, 0.022), paper)
    anim(sheet_a, 1, location=(-1.25, 0.0, 0.42), rotation=(math.radians(58), 0.0, math.radians(24)))
    anim(sheet_a, 44, location=(-0.30, 0.10, 0.036), rotation=(0.0, 0.0, math.radians(-3)))
    anim(sheet_a, 72, location=(-0.30, 0.10, 0.022), rotation=(0.0, 0.0, 0.0))
    anim(sheet_b, 1, location=(1.25, 0.18, 0.46), rotation=(math.radians(-54), 0.0, math.radians(-22)))
    anim(sheet_b, 56, location=(0.30, 0.10, 0.036), rotation=(0.0, 0.0, math.radians(3)))
    anim(sheet_b, 84, location=(0.30, 0.10, 0.022), rotation=(0.0, 0.0, 0.0))

    # Type is placed only after the paper has settled, and pops up from below the
    # desk so nothing floats over a moving sheet.
    cam_a = (-1.2, -1.35, 0.88)
    for body, size, home, start, material in (
        ("615.00", 0.082, (-0.26, 0.05, 0.0235), 74, ink),
        ("LOAN ESTIMATE", 0.015, (-0.26, 0.24, 0.0235), 76, ink),
        ("495.00", 0.078, (0.26, 0.02, 0.0235), 86, ink),
        ("CLOSING DISCLOSURE", 0.014, (0.26, 0.24, 0.0235), 88, ink),
    ):
        obj = K.text(body, size, home, cam_a, material)
        anim(obj, 1, scale=(0.001, 0.001, 0.001))
        anim(obj, start, scale=(1.0, 1.0, 1.0))

    card = K.box("difference", (0.32, 0.13, 0.004), (0.0, -0.24, 0.03), crimson, bevel=0.002)
    anim(card, 1, location=(0.0, -0.62, 0.30), rotation=(math.radians(58), 0, math.radians(6)))
    anim(card, 104, location=(0.0, -0.20, 0.028), rotation=(0, 0, math.radians(-2)))
    diff_cam = (-0.7, -0.85, 0.45)
    for body, size, home, start, material in (
        ("120.00", 0.048, (0.0, -0.185, 0.032), 116, paper),
        ("SHORTFALL", 0.014, (0.0, -0.262, 0.032), 118, paper),
    ):
        obj = K.text(body, size, home, diff_cam, material)
        anim(obj, 1, scale=(0.001, 0.001, 0.001))
        anim(obj, start, scale=(1.0, 1.0, 1.0))

    K.lamp("key", (-1.3, -1.1, 1.5), 115, 0.9)
    K.lamp("rim", (1.1, 1.2, 0.9), 38, 0.5, (0.62, 0.74, 1.0))

    K.camera([
        (1, (-1.20, -1.40, 0.88), (0.0, 0.08, 0.10)),
        (56, (-0.92, -1.05, 0.66), (-0.02, 0.06, 0.07)),
        (110, (-0.62, -0.78, 0.50), (0.0, 0.0, 0.05)),
        (150, (-0.44, -0.58, 0.37), (0.0, -0.05, 0.045)),
        (192, (-0.38, -0.50, 0.34), (0.0, -0.06, 0.045)),
    ], lens=42, fstop=8.0)
    return scene


# ───────────────────────────── C02 · structural integrity ─────────────────────────────
def build_c02():
    scene = K.setup(FRAMES, width=1280, height=720, samples=12, exposure=-1.30, world=0.28)
    environment(scene, 0.3)

    steel = pbr("steel", "Metal051A", 1.0, 0.6)
    stone = pbr("stone", "Marble016", 0.0, 0.5)
    crimson = K.mat("hold", (0.42, 0.03, 0.05), 0.0, 0.35)
    bone = K.mat("bone", (0.82, 0.79, 0.72), 0.0, 0.6)

    K.plane("base", (2.6, 2.6), (0, 0, 0), stone)

    # Six components assemble: two columns, two beams, a keystone and a brace.
    parts = [
        ("col-l", (0.12, 0.12, 0.9), (-0.52, 0.0, 0.45), 1, 46),
        ("col-r", (0.12, 0.12, 0.9), (0.52, 0.0, 0.45), 12, 58),
        ("beam-top", (1.16, 0.12, 0.10), (0.0, 0.0, 0.92), 40, 94),
        ("beam-mid", (1.16, 0.10, 0.08), (0.0, 0.0, 0.56), 56, 110),
        ("brace", (0.08, 0.08, 0.62), (-0.28, 0.16, 0.62), 74, 128),
        ("keystone", (0.18, 0.14, 0.14), (0.0, 0.0, 1.0), 92, 146),
    ]
    for name, size, home, start, end in parts:
        obj = K.box(name, size, (home[0], home[1], home[2] + 1.4), steel, bevel=0.006)
        obj.rotation_euler = (0, 0, math.radians(18 if "col" in name else -10))
        obj.keyframe_insert("rotation_euler", frame=start)
        obj.rotation_euler = (0, 0, 0)
        obj.keyframe_insert("rotation_euler", frame=end)
        anim(obj, start, location=(home[0], home[1], home[2] + 1.4))
        anim(obj, end, location=home)

    # The conflicting component arrives late and stops short: the gap is the point.
    conflict = K.box("conflict", (0.34, 0.12, 0.10), (0.0, -0.9, 0.62), crimson, bevel=0.005)
    anim(conflict, 1, location=(0.0, -1.6, 0.62), rotation=(0, 0, math.radians(-6)))
    anim(conflict, 118, location=(0.0, -0.42, 0.62), rotation=(0, 0, math.radians(-2)))
    anim(conflict, 152, location=(0.0, -0.46, 0.62))

    # The verdict appears only when the conflict actually blocks assembly.
    cam_hold = (-1.1, -1.35, 0.95)
    for body, size, home, start in (
        ("HELD", 0.10, (0.0, -0.47, 0.72), 126),
        ("120.00", 0.042, (0.0, -0.47, 0.665), 130),
        ("UNRECONCILED", 0.017, (0.0, -0.47, 0.625), 134),
    ):
        # The verdict waits off-camera to the right, then moves in: text scaled to
        # near-zero still interpolates into view too early with Bezier keys.
        obj = K.text(body, size, home, cam_hold, bone)
        anim(obj, 1, location=(3.4, home[1], home[2]))
        anim(obj, start, location=home)

    K.lamp("key", (-1.6, -1.4, 1.9), 260, 1.0)
    K.lamp("fill", (1.4, -0.6, 0.8), 55, 1.2, (0.7, 0.8, 1.0))

    K.camera([
        (1, (-1.85, -1.9, 1.25), (0.0, 0.0, 0.55)),
        (70, (-1.45, -1.55, 1.05), (0.0, -0.05, 0.6)),
        (128, (-1.15, -1.35, 0.92), (0.0, -0.2, 0.64)),
        (192, (-0.95, -1.20, 0.86), (0.0, -0.32, 0.66)),
    ], lens=45, fstop=8.0)
    return scene


# ───────────────────────────── C03 · precision examination ─────────────────────────────
def build_c03():
    scene = K.setup(FRAMES, width=1280, height=720, samples=16, exposure=-1.85, world=0.35)
    environment(scene, 0.35)

    brass = pbr("brass", "Metal009", 1.0, 0.28)
    steel = pbr("steel", "Metal051A", 1.0, 0.35)
    paper = K.mat("paper", (0.84, 0.81, 0.73), 0.0, 0.75, sheen=0.3)
    ink = K.mat("ink", (0.03, 0.032, 0.036), 0.0, 0.5)
    crimson = K.mat("crimson", (0.38, 0.02, 0.045), 0.0, 0.4)

    glass = bpy.data.materials.new("glass")
    glass.use_nodes = True
    bsdf = glass.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.94, 0.97, 1.0, 1)
    bsdf.inputs["Roughness"].default_value = 0.015
    bsdf.inputs["IOR"].default_value = 1.52
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 1.0

    K.plane("desk", (2.0, 1.6), (0, 0.1, 0), pbr("slate", "Concrete048", 0.0, 0.85))
    K.plane("sheet", (0.52, 0.64), (0.0, 0.02, 0.005), paper)

    cam_start = (-0.95, -1.05, 0.62)
    K.text("615.00", 0.050, (-0.02, 0.05, 0.007), cam_start, ink)
    K.text("495.00", 0.045, (-0.02, -0.055, 0.007), cam_start, crimson)
    K.text("DISCLOSED", 0.012, (-0.02, 0.128, 0.007), cam_start, ink)
    K.text("RECORDED", 0.012, (-0.02, -0.128, 0.007), cam_start, ink)

    # Instrument: a machined loupe above the record, tilted toward it as it racks
    # into focus. Kept small and off-axis so it never hides the printed figures.
    barrel = K.box("barrel", (0.10, 0.10, 0.26), (0.0, 0.0, 0.34), brass, bevel=0.008)
    barrel.rotation_euler = (math.radians(48), 0, 0)
    barrel.keyframe_insert("rotation_euler", frame=1)
    barrel.rotation_euler = (math.radians(66), 0, math.radians(4))
    barrel.keyframe_insert("rotation_euler", frame=110)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.058, minor_radius=0.012,
                                     location=(0.0, -0.01, 0.255))
    ring_obj = bpy.context.object
    ring_obj.name = "ring"
    ring_obj.rotation_euler = (math.radians(56), 0, 0)
    ring_obj.data.materials.append(steel)

    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.052, location=(0.0, 0.0, 0.275))
    lens = bpy.context.object
    lens.name = "lens"
    lens.data.materials.append(glass)
    lens.scale = (1, 1, 0.55)

    bpy.ops.mesh.primitive_cylinder_add(radius=0.008, depth=0.34, location=(0.0, 0.0, 0.50))
    stem = bpy.context.object
    stem.data.materials.append(steel)

    K.lamp("key", (-0.85, -0.85, 1.0), 95, 0.45)
    K.lamp("edge", (0.65, 0.55, 0.72), 60, 0.3, (1.0, 0.86, 0.62))
    K.lamp("rim", (0.0, 1.0, 0.45), 32, 0.5, (0.62, 0.74, 1.0))

    K.camera([
        (1, (-0.95, -1.05, 0.62), (0.0, 0.0, 0.14)),
        (60, (-0.58, -0.72, 0.46), (0.0, 0.0, 0.12)),
        (112, (-0.46, -0.58, 0.40), (0.0, 0.0, 0.08)),
        (150, (-0.40, -0.52, 0.36), (-0.02, -0.02, 0.03)),
        (192, (-0.37, -0.49, 0.345), (-0.02, -0.03, 0.025)),
    ], lens=45, fstop=8.0)
    return scene


BUILDERS = {"c01": build_c01, "c02": build_c02, "c03": build_c03}


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", required=True, choices=sorted(BUILDERS))
    parser.add_argument("--mode", default="diag", choices=["diag", "seq"])
    parser.add_argument("--out", default="")
    parser.add_argument("--limit", type=int, default=0, help="render only the first N frames (timing probe)")
    args = parser.parse_args(argv)

    out = Path(args.out or f"var/cine/r8/{args.scene}").resolve()
    out.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()

    scene = BUILDERS[args.scene]()

    if args.mode == "diag":
        (out / "diag").mkdir(exist_ok=True)
        shots = []
        for frame in (1, FRAMES // 2, FRAMES - 2):
            png = out / "diag" / f"{frame:03d}.png"
            scene.render.resolution_x = 640
            scene.render.resolution_y = 360
            K.still(scene, frame, png)
            shots.append({"frame": frame, "png": str(png), "bytes": png.stat().st_size})
            print(f"DIAG {args.scene} {frame} {png.stat().st_size}")
        K.receipt(out, {"scene": args.scene, "mode": "diag", "shots": shots,
                        "seconds": round(time.perf_counter() - started, 1)})
        return

    # Sequence: every frame, then encode. Quality settings are deliberately modest:
    # a measurable preview beats an unrendered ideal.
    frames_dir = out / "_frames"
    shutil.rmtree(frames_dir, ignore_errors=True)
    frames_dir.mkdir(parents=True)
    scene.render.resolution_x = 800
    scene.render.resolution_y = 450
    scene.cycles.samples = 6
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    total = args.limit or FRAMES
    for frame in range(1, total + 1):
        scene.frame_set(frame)
        scene.render.filepath = str(frames_dir / f"n{frame:04d}.png")
        bpy.ops.render.render(write_still=True)
        if frame % 12 == 0:
            print(f"FRAMES {args.scene} {frame}/{total}", flush=True)

    if args.limit:
        print(f"PROBE {args.scene} rendered {total} frames in {round(time.perf_counter() - started, 1)}s")
        return

    preview = out / "preview.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS),
                    "-i", str(frames_dir / "n%04d.png"), "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", str(preview)],
                   check=True)

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    opening = out / "opening.png"
    settled = out / "settled.png"
    K.still(scene, 1, opening)
    K.still(scene, FRAMES, settled)

    K.receipt(out, {
        "scene": args.scene, "mode": "sequence", "frames": FRAMES, "fps": FPS,
        "duration_seconds": round(FRAMES / FPS, 2), "resolution": "800x450",
        "preview": str(preview), "preview_bytes": preview.stat().st_size,
        "opening": str(opening), "settled": str(settled),
        "seconds": round(time.perf_counter() - started, 1),
    })
    print(f"SEQUENCE {args.scene} done {round(time.perf_counter() - started, 1)}s {preview.stat().st_size} bytes")


if __name__ == "__main__":
    main()
