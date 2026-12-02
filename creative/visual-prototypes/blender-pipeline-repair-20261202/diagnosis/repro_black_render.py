"""Minimal reproduction proving why blender-production-20261202a/_renders/ rendered black.

Opens mortgage-closing-instrument-production.blend read-only (never saves over it),
renders Camera_Hero_ThreeQuarter as-is (TRACK_TO up_axis='UP_Z', invalid), then
flips ONLY constraint.up_axis = 'UP_Y' on Camera_Hero_ThreeQuarter and re-renders.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

DIAG_DIR = Path(__file__).resolve().parent
SRC_BLEND = Path(
    r"C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\blender-production-20261202a\mortgage-closing-instrument-production.blend"
)


def enable_optix(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    optix = [d for d in prefs.devices if d.type == "OPTIX"]
    if not optix:
        raise RuntimeError("Cycles OptiX device unavailable")
    for d in prefs.devices:
        d.use = d in optix
    scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPTIX"
    return optix[0].name


def inspect_cam(scene, cam_obj):
    bpy.context.view_layer.update()
    mw = cam_obj.matrix_world
    fwd = mw.to_quaternion() @ Vector((0, 0, -1))
    deps = bpy.context.evaluated_depsgraph_get()
    hit, loc, _norm, _idx, hit_obj, _mat = scene.ray_cast(deps, mw.translation, fwd)
    cons = [
        {
            "name": c.name,
            "type": c.type,
            "track_axis": getattr(c, "track_axis", None),
            "up_axis": getattr(c, "up_axis", None),
            "is_valid": c.is_valid,
            "target": c.target.name if getattr(c, "target", None) else None,
        }
        for c in cam_obj.constraints
    ]
    return {
        "location": [round(v, 4) for v in mw.translation],
        "forward_world": [round(v, 4) for v in fwd],
        "center_ray_hit": bool(hit),
        "center_ray_obj": hit_obj.name if hit_obj else None,
        "center_ray_loc": [round(v, 4) for v in loc] if hit else None,
        "constraints": cons,
    }


def render_fast(scene, cam_obj, out_png: Path):
    scene.camera = cam_obj
    scene.frame_set(96)
    scene.render.resolution_x = 800
    scene.render.resolution_y = 450
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 32
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.03
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.open_mainfile(filepath=str(SRC_BLEND))
    scene = bpy.context.scene
    dev = enable_optix(scene)
    cam = bpy.data.objects["Camera_Hero_ThreeQuarter"]

    before_state = inspect_cam(scene, cam)
    before_png = DIAG_DIR / "repro-before-up_z.png"
    render_fast(scene, cam, before_png)

    # Minimal 1-line fix: TRACK_TO up_axis must be UP_Y (camera local +Y), not UP_Z (collinear with -Z).
    for c in cam.constraints:
        if c.type == "TRACK_TO":
            c.up_axis = "UP_Y"

    after_state = inspect_cam(scene, cam)
    after_png = DIAG_DIR / "repro-after-up_y.png"
    render_fast(scene, cam, after_png)

    report = {
        "source_blend": str(SRC_BLEND),
        "blender_version": bpy.app.version_string,
        "device": dev,
        "before_up_z": before_state,
        "after_up_y": after_state,
        "before_png": str(before_png),
        "after_png": str(after_png),
    }
    (DIAG_DIR / "repro-result.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
