"""Blender-side helper for headless lab work.

Runs inside Blender (see tools/blender-lab.sh), never inside the GUI session.
It opens the given .blend read-only and never saves it.

Why a separate render scene: several archived scenes have their render output
locked to FFMPEG (`image_settings.file_format` only accepts FFMPEG), so writing
a PNG still fails on them. A fresh scene defaults to PNG, so the helper builds
one, links the source scene's objects, camera, world and colour management into
it, and renders there. The source scene is untouched.

    blender -b scene.blend --python tools/blender_lab.py -- <mode> [options]

Modes
    inspect                     scene, cameras, lights, engine, counts
    render OUT.png              one still (plus receipt if --receipt given)
    glb OUT.glb                 GLB export (plus receipt if --receipt given)

Options
    --width N --height N --samples N --camera NAME --frame N
    --receipt PATH              write the JSON receipt here
    --allow-cpu                 permit CPU fallback (default: refuse)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
import time
from pathlib import Path

import bpy


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def png_size(path: Path) -> list[int] | None:
    raw = path.read_bytes()[:32]
    if len(raw) < 24 or raw[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    width, height = struct.unpack(">II", raw[16:24])
    return [width, height]


def tri_count() -> int:
    total = 0
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def enable_optix() -> dict:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    optix = [d.name for d in prefs.devices if d.type == "OPTIX" and d.use]
    return {"optix_devices": optix, "compute_device_type": prefs.compute_device_type}


def build_render_scene(args) -> tuple[object, dict]:
    src = bpy.context.scene
    lab = bpy.data.scenes.new("VERDICT_LAB_RENDER")

    linked = 0
    for obj in bpy.data.objects:
        try:
            lab.collection.objects.link(obj)
            linked += 1
        except Exception:
            pass

    lab.render.engine = "CYCLES"
    lab.cycles.device = "GPU"
    lab.cycles.samples = args.samples
    lab.cycles.use_adaptive_sampling = True
    lab.cycles.use_denoising = True
    try:
        lab.cycles.denoiser = "OPTIX"
    except TypeError:
        lab.cycles.denoiser = "OPENIMAGEDENOISE"

    lab.render.resolution_x = args.width
    lab.render.resolution_y = args.height
    lab.render.resolution_percentage = 100
    lab.render.image_settings.file_format = "PNG"
    lab.render.image_settings.color_mode = "RGB"
    lab.render.image_settings.color_depth = "8"
    lab.render.image_settings.compression = 15
    lab.render.use_sequencer = False
    lab.render.use_compositing = False
    lab.render.film_transparent = src.render.film_transparent

    lab.view_settings.view_transform = src.view_settings.view_transform
    lab.view_settings.look = src.view_settings.look
    lab.view_settings.exposure = src.view_settings.exposure
    lab.view_settings.gamma = src.view_settings.gamma
    lab.world = src.world

    camera = src.camera
    if args.camera:
        camera = bpy.data.objects.get(args.camera)
        if camera is None or camera.type != "CAMERA":
            raise SystemExit(f"camera not found: {args.camera}")
    if camera is None:
        raise SystemExit("scene has no active camera")
    lab.camera = camera
    if args.frame is not None:
        lab.frame_set(args.frame)

    return lab, {
        "linked_objects": linked,
        "camera": camera.name,
        "frame": lab.frame_current,
        "source_file_format": src.render.image_settings.file_format,
        "source_use_compositing": bool(src.render.use_compositing),
        "source_use_sequencer": bool(src.render.use_sequencer),
        "render_scene": lab.name,
    }


def describe() -> dict:
    scene = bpy.context.scene
    return {
        "file": bpy.data.filepath,
        "blender": bpy.app.version_string,
        "engine": scene.render.engine,
        "resolution": [scene.render.resolution_x, scene.render.resolution_y],
        "frames": [scene.frame_start, scene.frame_end, scene.frame_current],
        "camera_active": scene.camera.name if scene.camera else None,
        "cameras": [o.name for o in bpy.data.objects if o.type == "CAMERA"],
        "lights": [o.name for o in bpy.data.objects if o.type == "LIGHT"],
        "collections": [c.name for c in bpy.data.collections],
        "objects": len(bpy.data.objects),
        "meshes": len(bpy.data.meshes),
        "materials": len(bpy.data.materials),
        "images": len([i for i in bpy.data.images if i.type == "IMAGE"]),
        "triangles": tri_count(),
        "view_transform": scene.view_settings.view_transform,
        "look": scene.view_settings.look,
        "exposure": round(scene.view_settings.exposure, 4),
        "world": scene.world.name if scene.world else None,
    }


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["inspect", "render", "glb"])
    parser.add_argument("target", nargs="?")
    parser.add_argument("--width", type=int, default=1600)
    parser.add_argument("--height", type=int, default=900)
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--camera", default=None)
    parser.add_argument("--frame", type=int, default=None)
    parser.add_argument("--receipt", default=None)
    parser.add_argument("--allow-cpu", action="store_true")
    args = parser.parse_args(argv)

    source = Path(bpy.data.filepath).resolve()
    receipt: dict = {
        "kind": "HEADLESS_BLENDER_LAB",
        "mode": args.mode,
        "source": {"path": str(source), "bytes": source.stat().st_size, "sha256": sha256(source)},
        "not_production": True,
        "release_allowed": False,
    }

    if args.mode == "inspect":
        receipt["scene"] = describe()
    else:
        if not args.target:
            raise SystemExit("target output path required")

        receipt.update(enable_optix())
        if not receipt["optix_devices"] and not args.allow_cpu:
            raise SystemExit("Cycles OptiX unavailable; refusing CPU fallback")
        receipt["scene"] = describe()

        out = Path(args.target).resolve()
        out.parent.mkdir(parents=True, exist_ok=True)

        if args.mode == "render":
            lab, meta = build_render_scene(args)
            receipt["render_scene"] = meta
            receipt["samples"] = args.samples
            receipt["resolution"] = [args.width, args.height]
            receipt["denoiser"] = lab.cycles.denoiser
            lab.render.filepath = str(out)

            started = time.perf_counter()
            with bpy.context.temp_override(scene=lab):
                bpy.ops.render.render(write_still=True)
            elapsed = time.perf_counter() - started

            if not out.exists() or out.stat().st_size == 0:
                raise SystemExit(f"render produced no file: {out}")
            receipt["render"] = {
                "path": str(out),
                "bytes": out.stat().st_size,
                "sha256": sha256(out),
                "png_dimensions": png_size(out),
                "seconds": round(elapsed, 3),
                "camera": lab.camera.name,
                "frame": lab.frame_current,
                "samples": lab.cycles.samples,
            }
        else:
            started = time.perf_counter()
            bpy.ops.export_scene.gltf(
                filepath=str(out),
                export_format="GLB",
                export_yup=True,
                export_apply=True,
                export_animations=False,
                export_cameras=False,
                export_lights=False,
                export_materials="EXPORT",
                export_image_format="AUTO",
                use_visible=True,
                use_renderable=True,
                use_selection=False,
                check_existing=False,
            )
            elapsed = time.perf_counter() - started

            if not out.exists() or out.stat().st_size == 0:
                raise SystemExit(f"export produced no file: {out}")
            receipt["export"] = {
                "path": str(out),
                "bytes": out.stat().st_size,
                "sha256": sha256(out),
                "seconds": round(elapsed, 3),
            }

    if args.receipt:
        target = Path(args.receipt).resolve()
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")

    print("LAB_RECEIPT " + json.dumps(receipt))


if __name__ == "__main__":
    main()
