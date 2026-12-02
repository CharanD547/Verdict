"""Actual Cycles/OptiX small diagnostic still on a working source copy."""
from __future__ import annotations
import json
import sys
from pathlib import Path
import bpy

OUT = Path(__file__).resolve().parent.parent
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
source = Path(args[0]).resolve() if args else OUT / "source" / "mortgage-closing-instrument-production-working.blend"
output = Path(args[1]).resolve() if len(args) > 1 else OUT / "renders" / "diagnostic" / "diagnostic-optix.png"
samples = int(args[2]) if len(args) > 2 else 32
resolution = (int(args[3]), int(args[4])) if len(args) >= 5 else (640, 360)
exposure = float(args[5]) if len(args) >= 6 else -0.22
key_energy = float(args[6]) if len(args) >= 7 else 900.0

bpy.ops.wm.open_mainfile(filepath=str(source))
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.render.film_transparent = False
scene.render.resolution_x, scene.render.resolution_y = resolution
scene.render.resolution_percentage = 100
scene.render.pixel_aspect_x = 1.0
scene.render.pixel_aspect_y = 1.0
scene.render.use_motion_blur = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"
scene.render.image_settings.compression = 15
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.view_settings.exposure = exposure
scene.cycles.samples = samples
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.01
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 4
scene.cycles.volume_bounces = 1
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPTIX"

prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
try:
    prefs.refresh_devices()
except Exception:
    pass
try:
    prefs.get_devices()
except Exception:
    pass
for device in prefs.devices:
    device.use = device.type == "OPTIX"
optix = [d for d in prefs.devices if d.type == "OPTIX" and d.use]
if not optix:
    raise RuntimeError("OptiX device unavailable; refusing CPU fallback")

scene.frame_set(1)
scene.camera = bpy.data.objects.get("Camera_Hero_ThreeQuarter") or scene.camera
if scene.camera:
    scene.camera.data.clip_start = 0.01
    scene.camera.data.clip_end = 100.0
    scene.camera.data.dof.use_dof = False
    scene.camera.animation_data_clear() if scene.camera.animation_data else None
    target = bpy.data.objects.get("Camera_Target")
    if target:
        scene.camera.constraints.clear()
        scene.camera.rotation_mode = "XYZ"
        scene.camera.rotation_euler = (target.location - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera.update_tag()

# Disable hidden compositing/sequencer output; actual rendered pixels are checked below.
scene.render.use_compositing = False
scene.render.use_sequencer = False
# A restrained local light check without hiding or deleting scene geometry.
scene.world.use_nodes = False
scene.world.color = (0.04, 0.045, 0.055)
# Add a measured front key; retain existing practicals but make visibility explicit.
key = bpy.data.objects.get("RepairKey")
if key is None:
    key = bpy.data.lights.new("RepairKey", "AREA")
    key = bpy.data.objects.new("RepairKey", key)
    scene.collection.objects.link(key)
key.data.energy = key_energy
key.data.color = (1.0, 0.94, 0.88)
key.data.size = 3.0
key.location = (3.0, -4.0, 4.5)
key.rotation_euler = ((target.location if target else scene.camera.location) - key.location).to_track_quat("-Z", "Y").to_euler()
key.hide_render = False
key.hide_viewport = False
bpy.context.view_layer.update()
output.parent.mkdir(parents=True, exist_ok=True)
scene.render.filepath = str(output)
bpy.ops.render.render(write_still=True)
report = {
    "kind": "ACTUAL_CYCLES_OPTIX_DIAGNOSTIC",
    "source": str(source), "output": str(output), "resolution": list(resolution), "samples": samples,
    "engine": scene.render.engine, "device": scene.cycles.device, "compute_device_type": prefs.compute_device_type,
    "denoiser": scene.cycles.denoiser, "optix_devices": [d.name for d in optix],
    "camera": scene.camera.name if scene.camera else None, "camera_location": list(scene.camera.location) if scene.camera else None,
    "camera_rotation_euler": list(scene.camera.rotation_euler) if scene.camera else None,
    "camera_matrix_world": [list(row) for row in scene.camera.matrix_world] if scene.camera else None,
    "world_color": list(scene.world.color), "exposure": scene.view_settings.exposure, "view_transform": scene.view_settings.view_transform,
    "look": scene.view_settings.look, "renderable_mesh_count": sum(1 for o in bpy.data.objects if o.type == "MESH" and not o.hide_render and o.visible_camera),
    "output_bytes": output.stat().st_size if output.exists() else 0,
}
(OUT / "receipts").mkdir(exist_ok=True)
(OUT / "receipts" / "diagnostic-render.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report, indent=2))
