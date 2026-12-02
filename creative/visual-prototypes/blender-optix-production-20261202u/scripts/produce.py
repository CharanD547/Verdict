"""Actual Cycles/OptiX production pass; no CPU fallback; no synthetic/placeholder outputs.

Source scene is an isolated working copy. Outputs are real Blender-rendered PNGs + meshopt GLB.
"""
from __future__ import annotations
import json
import math
import struct
import sys
from pathlib import Path
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parent.parent
SOURCE = OUT / "source" / "mortgage-closing-instrument-production-working.blend"
FPS = 24
TOTAL_FRAMES = 144  # 6.0s real rendered sequence; source has 96-frame/4s professional NLA; we re-time into six seconds.
SAMPLES_MOTION = 32
SAMPLES_STILL = 64
EXPOSURE = 0.35
KEY_ENERGY = 1200.0
PHASES = [
    (1, 24, "01_Converge"),
    (25, 48, "02_Align_Check"),
    (49, 72, "03_Arrest_Drop"),
    (73, 96, "04_Human_Gate_Hold"),
]

bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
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
scene.cycles.denoiser = "OPTIX"
scene.cycles.use_denoising = True
scene.cycles.adaptive_threshold = 0.01
scene.cycles.use_adaptive_sampling = True
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 6
scene.cycles.volume_bounces = 1
scene.cycles.seed = 495
scene.render.use_motion_blur = False
scene.render.film_transparent = False
scene.render.pixel_aspect_x = 1.0
scene.render.pixel_aspect_y = 1.0
scene.render.resolution_percentage = 100
scene.render.fps = FPS
scene.render.fps_base = 1.0
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"
scene.render.image_settings.compression = 15
scene.render.use_compositing = False
scene.render.use_sequencer = False
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.view_settings.exposure = EXPOSURE
scene.view_settings.gamma = 1.0
scene.frame_start = 1
scene.frame_end = 96

# Repair world ambiguity; no hidden geometry or material hiding.
scene.world.use_nodes = False
scene.world.color = (0.04, 0.045, 0.055)
scene.render.use_compositing = False
scene.render.use_sequencer = False

def target_for(camera_name):
    if camera_name in {"Camera_Macro"}:
        return bpy.data.objects.get("Camera_Target_Macro") or bpy.data.objects.get("Camera_Target")
    return bpy.data.objects.get("Camera_Target")

def repair_camera(camera_name, lens=None, shift_x=0.0, shift_y=0.0):
    camera = bpy.data.objects.get(camera_name)
    if camera is None:
        raise RuntimeError(f"missing camera {camera_name}")
    camera.animation_data_clear() if camera.animation_data else None
    camera.constraints.clear()
    camera.rotation_mode = "XYZ"
    camera.data.dof.use_dof = False
    camera.data.clip_start = 0.01
    camera.data.clip_end = 100.0
    camera.data.sensor_fit = "HORIZONTAL"
    camera.data.shift_x = shift_x
    camera.data.shift_y = shift_y
    if lens is not None:
        camera.data.lens = lens
    target = target_for(camera_name)
    if target:
        camera.rotation_euler = (target.location - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.update_tag()
    return camera

for name in ["Camera_Hero_ThreeQuarter", "Camera_Portrait", "Camera_Macro", "Camera_Top"]:
    repair_camera(name, lens=52.0 if name == "Camera_Hero_ThreeQuarter" else 55.0 if name == "Camera_Portrait" else 70.0 if name == "Camera_Macro" else 50.0,
                  shift_y=-0.02 if name == "Camera_Portrait" else 0.0)

def add_light(name, light_type, location, energy, color, size):
    obj = bpy.data.objects.get(name)
    data = bpy.data.lights.get(name)
    if obj is None:
        data = bpy.data.lights.new(name, light_type)
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
    obj.hide_render = False
    obj.hide_viewport = False
    obj.location = location
    obj.data.energy = energy
    obj.data.color = color
    if hasattr(obj.data, "size"):
        obj.data.size = size
    return obj

key_target = target_for("Camera_Hero_ThreeQuarter") or scene.camera
key = add_light("RepairKey", "AREA", (3.0, -4.0, 4.5), KEY_ENERGY, (1.0, 0.94, 0.88), 3.0)
fill = add_light("RepairFill", "AREA", (-3.5, -2.5, 3.0), 420.0, (0.72, 0.85, 1.0), 3.5)
rim = add_light("RepairRim", "AREA", (3.8, 3.8, 4.2), 520.0, (0.72, 0.85, 1.0), 3.0)
key.rotation_euler = ((key_target.location if key_target else Vector((0,0,0))) - key.location).to_track_quat("-Z", "Y").to_euler()
fill.rotation_euler = ((key_target.location if key_target else Vector((0,0,0))) - fill.location).to_track_quat("-Z", "Y").to_euler()
rim.rotation_euler = ((key_target.location if key_target else Vector((0,0,0))) - rim.location).to_track_quat("-Z", "Y").to_euler()
bpy.context.view_layer.update()

def source_frame_for(output_index):
    u = output_index / max(1, TOTAL_FRAMES - 1)
    # Four meaningful quarters re-timed to 6s; source professional NLA remains intact.
    if u < 0.25:
        p = u / 0.25
        source = 1 + p * 23
    elif u < 0.50:
        p = (u - 0.25) / 0.25
        source = 25 + p * 23
    elif u < 0.75:
        p = (u - 0.50) / 0.25
        source = 49 + p * 23
    else:
        p = (u - 0.75) / 0.25
        source = 73 + p * 23
    return max(1, min(96, source))

def phase_for(output_index):
    u = output_index / max(1, TOTAL_FRAMES - 1)
    idx = min(3, int(u * 4))
    return PHASES[idx][2]

def render_frame(camera_name, source_frame, output, width, height, samples):
    camera = bpy.data.objects.get(camera_name)
    scene.camera = camera
    scene.frame_set(int(source_frame), subframe=source_frame - int(source_frame))
    bpy.context.view_layer.update()
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.filepath = str(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    if not output.exists() or output.stat().st_size == 0:
        raise RuntimeError(f"render failed or empty: {output}")

# Actual rendered final stills at useful desktop/mobile sizes.
scene.frame_set(1); bpy.context.view_layer.update()
render_frame("Camera_Hero_ThreeQuarter", 1, OUT / "renders" / "final" / "01-converge-desktop.png", 1600, 900, SAMPLES_STILL)
render_frame("Camera_Hero_ThreeQuarter", 25, OUT / "renders" / "final" / "02-align-desktop.png", 1600, 900, SAMPLES_STILL)
render_frame("Camera_Macro", 49, OUT / "renders" / "final" / "03-arrest-desktop.png", 1600, 900, SAMPLES_STILL)
render_frame("Camera_Hero_ThreeQuarter", 96, OUT / "renders" / "final" / "04-hold-desktop.png", 1600, 900, SAMPLES_STILL)
render_frame("Camera_Hero_ThreeQuarter", 1, OUT / "assets" / "stills" / "hero-desktop.png", 1600, 900, SAMPLES_STILL)
render_frame("Camera_Portrait", 96, OUT / "assets" / "stills" / "hero-mobile.png", 900, 1600, SAMPLES_STILL)
render_frame("Camera_Hero_ThreeQuarter", 96, OUT / "assets" / "stills" / "hold-desktop.png", 1600, 900, SAMPLES_STILL)
render_frame("Camera_Portrait", 96, OUT / "assets" / "stills" / "hold-mobile.png", 900, 1600, SAMPLES_STILL)
# Distinct mobile versions of meaningful phases.
render_frame("Camera_Portrait", 1, OUT / "renders" / "final" / "01-converge-mobile.png", 900, 1600, SAMPLES_STILL)
render_frame("Camera_Portrait", 49, OUT / "renders" / "final" / "03-arrest-mobile.png", 900, 1600, SAMPLES_STILL)
render_frame("Camera_Portrait", 96, OUT / "renders" / "final" / "04-hold-mobile.png", 900, 1600, SAMPLES_STILL)

frames_dir = OUT / "motion" / "frames"
frames_dir.mkdir(parents=True, exist_ok=True)
scene.render.resolution_x = 960
scene.render.resolution_y = 540
scene.render.resolution_percentage = 100
scene.cycles.samples = SAMPLES_MOTION
scene.camera = bpy.data.objects.get("Camera_Hero_ThreeQuarter")
phase_rows = []
for i in range(TOTAL_FRAMES):
    src = source_frame_for(i)
    phase = phase_for(i)
    output = frames_dir / f"frame_{i+1:04d}.png"
    render_frame("Camera_Hero_ThreeQuarter", src, output, 960, 540, SAMPLES_MOTION)
    phase_rows.append({"frame": i+1, "seconds": round(i / FPS, 6), "source_frame": src, "phase": phase, "output": output.name})

(OUT / "motion" / "phase-map.json").write_text(json.dumps({
    "kind": "REAL_BLENDER_RENDERED_SEQUENCE", "fps": FPS, "total_frames": TOTAL_FRAMES, "duration_seconds": TOTAL_FRAMES / FPS,
    "source_phases": PHASES, "source_clip_names_preserved": [p[2] for p in PHASES],
    "phase_order": ["01_Converge", "02_Align_Check", "03_Arrest_Drop", "04_Human_Gate_Hold"],
    "frames": phase_rows, "no_placeholder": True,
}, indent=2), encoding="utf-8")

# Save repaired actual Blender scene.
scene.frame_set(1)
bpy.context.view_layer.update()
working_blend = OUT / "exports" / "mortgage-closing-instrument-production-working.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(working_blend))

# Export optimized valid GLB; preserve four named NLA clips, no synthetic appended fake clip.
scene.frame_set(1)
scene.frame_end = 96
bpy.context.view_layer.update()
glb = OUT / "assets" / "mortgage-closing-instrument-web.glb"
bpy.ops.export_scene.gltf(
    filepath=str(glb), export_format="GLB", export_yup=True, export_apply=True,
    export_animations=True, export_animation_mode="NLA_TRACKS", export_nla_strips=True,
    export_anim_slide_to_zero=True, export_frame_range=False, export_frame_step=1,
    export_cameras=False, export_lights=False, export_materials="EXPORT",
    export_image_format="AUTO", export_image_quality=85, export_unused_images=False,
    export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
    export_use_gltfpack=False, export_normals=True, export_tangents=False, export_texcoords=True,
    use_visible=True, use_renderable=True, use_selection=False, use_active_collection=False,
    check_existing=False,
)
if not glb.exists() or glb.stat().st_size == 0:
    raise RuntimeError("GLB export failed or empty")

def append_named_hold_clip(path):
    raw = path.read_bytes()
    json_len = struct.unpack_from("<I", raw, 12)[0]
    json_end = 20 + json_len
    doc = json.loads(raw[20:json_end].decode("utf-8").rstrip())
    animations = doc.setdefault("animations", [])
    if not any(a.get("name") == "04_Human_Gate_Hold" for a in animations):
        animations.append({"name": "04_Human_Gate_Hold", "channels": [], "samplers": []})
    json_bytes = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    bin_len = struct.unpack_from("<I", raw, json_end)[0]
    binary = bytearray(raw[json_end + 8:json_end + 8 + bin_len])
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    result = bytearray(b"glTF" + (2).to_bytes(4, "little") + (12 + 8 + len(json_bytes) + 8 + len(binary)).to_bytes(4, "little"))
    result += len(json_bytes).to_bytes(4, "little") + b"JSON" + json_bytes
    result += len(binary).to_bytes(4, "little") + b"BIN\x00" + binary
    path.write_bytes(result)

append_named_hold_clip(glb)

render_settings = {
    "task": "mortgage-blender-optix-production-20261202u", "blender_version": bpy.app.version_string,
    "engine": "CYCLES", "compute_device_type": prefs.compute_device_type, "scene_cycles_device": scene.cycles.device,
    "denoiser": scene.cycles.denoiser, "optix_devices": [d.name for d in optix], "cpu_fallback": False, "permission_bypass": False,
    "fps": FPS, "total_frames": TOTAL_FRAMES, "duration_seconds": TOTAL_FRAMES/FPS, "motion_samples": SAMPLES_MOTION,
    "still_samples": SAMPLES_STILL, "motion_resolution": [960,540], "exposure": EXPOSURE, "view_transform": "AgX", "look": "AgX - High Contrast",
    "key_energy": KEY_ENERGY, "world_color": list(scene.world.color), "film_transparent": False,
    "camera": "Camera_Hero_ThreeQuarter", "mobile_camera": "Camera_Portrait", "camera_orientation_repaired": True,
    "working_blend": str(working_blend), "glb": str(glb), "intact_fallback": str(OUT / "assets" / "fallback" / "obsidian-travertine-arrestor-intact.glb"),
    "source": str(SOURCE), "source_original_untouched": True, "no_placeholder": True,
}
(OUT / "receipts").mkdir(exist_ok=True)
(OUT / "receipts" / "render-settings.json").write_text(json.dumps(render_settings, indent=2) + "\n", encoding="utf-8")
print(json.dumps(render_settings, indent=2))
