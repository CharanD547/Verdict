"""Fixed copy of blender-production-20261202a/build_production.py.

Reads original V4/V5.2/round-1 sources read-only and writes ONLY inside this
folder (production-rerender/). Fixes the camera TRACK_TO constraint bug:
  - build_production.py set `track_axis='TRACK_NEGATIVE_Z'` with `up_axis='UP_Z'`,
    which is collinear/invalid (`constraint.is_valid == False`) and left all new
    cameras pointing straight down world -Z, causing 6 of 8 stills + 48 motion
    frames to miss the instrument and render black.
  - Fixed to `up_axis='UP_Y'` (camera local +Y up), with a tiny -1e-3 Y offset on
    Camera_Top to avoid the overhead gimbal singularity, plus strict GPU OptiX
    verification and camera constraint validation via toolkit/blender_env.py.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

OUT = Path(__file__).resolve().parent
REPAIR_ROOT = OUT.parent
TOOLKIT_DIR = REPAIR_ROOT / "toolkit"
MORTGAGE = Path(r"C:\Users\tld\DevOS\projects\mortgage")
V4 = MORTGAGE / "artwork-v4"
V52 = MORTGAGE / "artwork-v5.2-cinematic"
ROUND1 = MORTGAGE / "visual-prototypes" / "grand-prix-20261202a" / "rounds" / "round-1-c01"
BRIEF = MORTGAGE / "visual-prototypes" / "visual-intelligence-20261202a" / "ART-DIRECTION-BRIEF.md"
SOURCE_V4 = V4 / "direction-a" / "closing-engine-v4.blend"
SOURCE_V52 = V52 / "blender" / "build_v52_motion.py"
SOURCE_ROUND1 = ROUND1 / "_blender" / "build_obsidian_travertine.py"
LEDGER = MORTGAGE.parent / "mortgage-backend" / "frontend" / "workspace" / "js" / "views" / "ledger.js"
RENDERS = OUT / "_renders"
BLEND_OUT = OUT / "mortgage-closing-instrument-fixed.blend"
FPS = 24
CLIP_LENGTH = 24
TOTAL_FRAMES = 96

sys.dont_write_bytecode = True
for p in (str(V4), str(TOOLKIT_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import blender_env  # noqa: E402
import lib_v4 as lib  # noqa: E402


def parse_args():
    raw = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Fixed production stills build & re-render")
    p.add_argument("--samples-still", type=int, default=128)
    p.add_argument("--samples-macro", type=int, default=160)
    p.add_argument("--save-blend", action="store_true", help="Save fixed .blend inside production-rerender/")
    return p.parse_args(raw)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def clear_custom_animation(obj):
    if obj.animation_data:
        obj.animation_data_clear()


def key(obj, prop, frame, value, index=-1):
    if isinstance(value, (tuple, list, Vector)):
        setattr(obj, prop, value)
        for i in range(len(value)):
            obj.keyframe_insert(data_path=prop, frame=frame, index=i)
    else:
        setattr(obj, prop, value)
        if index >= 0:
            obj.keyframe_insert(data_path=prop, frame=frame, index=index)
        else:
            obj.keyframe_insert(data_path=prop, frame=frame)


def new_clip(obj, name):
    if obj.animation_data is None:
        obj.animation_data_create()
    obj.animation_data.action = None
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    obj.animation_data.action = action
    return action


def commit_nla(obj, action, track_name, start=1):
    if obj.animation_data is None:
        obj.animation_data_create()
    obj.animation_data.action = None
    track = obj.animation_data.nla_tracks.new()
    track.name = track_name
    strip = track.strips.new(track_name, start, action)
    strip.name = track_name
    obj.animation_data.action = None


def get_required(name):
    obj = bpy.data.objects.get(name)
    if obj is None:
        raise RuntimeError(f"required professional source object missing: {name}")
    return obj


def rename(old, new):
    obj = bpy.data.objects.get(old)
    if obj is None:
        raise RuntimeError(f"required source object missing: {old}")
    obj.name = new
    if obj.data:
        obj.data.name = new + "_Mesh"
    return obj


def bounds_of(objects):
    minimum = Vector((float("inf"), float("inf"), float("inf")))
    maximum = Vector((-float("inf"), -float("inf"), -float("inf")))
    for obj in objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            minimum = Vector(map(min, minimum, point))
            maximum = Vector(map(max, maximum, point))
    if not minimum.x < maximum.x:
        raise RuntimeError("no visible mesh bounds")
    return minimum, maximum


def make_camera_fixed(name, location, lens=55.0, target_name="Camera_Target"):
    """Fixed camera constructor: uses UP_Y (camera local +Y), never collinear UP_Z."""
    camera_data = bpy.data.cameras.new(name)
    camera_data.lens = lens
    camera_data.sensor_width = 36.0
    camera_data.clip_start = 0.01
    camera_data.clip_end = 100.0
    camera_data.sensor_fit = "HORIZONTAL"
    camera = bpy.data.objects.new(name, camera_data)
    bpy.context.scene.collection.objects.link(camera)
    camera.location = location
    target_obj = bpy.data.objects.get(target_name)
    constraint = camera.constraints.new("TRACK_TO")
    constraint.target = target_obj
    constraint.track_axis = "TRACK_NEGATIVE_Z"
    constraint.up_axis = "UP_Y"
    return camera


def render_still(scene, camera, file: Path, width: int, height: int, frame: int, samples: int):
    t0 = time.perf_counter()
    scene.camera = camera
    scene.frame_set(frame)
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.filepath = str(file)
    bpy.ops.render.render(write_still=True)
    if not file.exists() or file.stat().st_size == 0:
        raise RuntimeError(f"render failed or empty: {file}")
    return round(time.perf_counter() - t0, 4)


def main():
    args = parse_args()
    for required in [SOURCE_V4, SOURCE_V52, SOURCE_ROUND1, BRIEF, LEDGER]:
        if not required.exists():
            raise RuntimeError(f"required local source missing: {required}")
    OUT.mkdir(parents=True, exist_ok=True)
    RENDERS.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=str(SOURCE_V4))
    scene = bpy.context.scene

    gpu_receipt = blender_env.verify_and_configure_gpu(scene, require="optix", denoiser="OPTIX")

    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    scene.frame_set(1)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - High Contrast"
    scene.view_settings.exposure = -0.22
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.seed = 495

    hdri = V4 / "assets-cc0" / "polyhaven" / "hdris" / "monochrome_studio_01" / "monochrome_studio_01_2k.exr"
    if hdri.exists():
        lib.setup_hdri_world(scene, hdri, strength=0.42, rotation_deg=42.0, bg_tint=(0.006, 0.008, 0.012))
    studio_table = bpy.data.objects.get("StudioTable")
    if studio_table:
        studio_table.hide_render = True
        studio_table.hide_viewport = True
        if studio_table.name in scene.collection.objects:
            scene.collection.objects.unlink(studio_table)

    rename("Plinth_SubBase", "Base_DatumPlinth")
    rename("Arm_01_Lender", "Pod_01_LenderCD")
    rename("Arm_02_TitleEscrow", "Pod_02_TitleEscrow")
    rename("Arm_03_HazardInsurance", "Pod_03_HazardIns")
    rename("Arm_01_Lender_Carriage", "Pod_01_LenderCD_Carriage")
    rename("Arm_02_TitleEscrow_Carriage", "Pod_02_TitleEscrow_Carriage")
    rename("Arm_03_HazardInsurance_Carriage", "Pod_03_HazardIns_Carriage")
    rename("Arm_04_ComplianceArbiter", "Arm_04_ComplianceArbiter")
    rename("MainRingGear", "Gear_ToleranceIndex")
    rename("OuterGimbalBezel", "Ring_ArbiterAperture")
    rename("CrimsonGateAccent", "Bar_PolicyArrestor")
    rename("Arm_04_ComplianceArbiter_StopBlock", "Wafer_OpticalStop")
    base = get_required("Base_DatumPlinth")
    base.scale = (0.86, 0.86, 1.0)

    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or not obj.data or len(obj.data.vertices) < 4 or obj.hide_render:
            continue
        if any(mod.type == "BEVEL" for mod in obj.modifiers):
            continue
        mod = obj.modifiers.new("ProductionMicroBevel", "BEVEL")
        mod.width = min(0.0015, max(0.00005, obj.dimensions.length * 0.0005))
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(30)
        if hasattr(mod, "harden_normals"):
            mod.harden_normals = True
        if hasattr(mod, "clamp_overlap"):
            mod.clamp_overlap = True

    human = bpy.data.objects.get("Chamber_HumanGate") or bpy.data.objects.new("Chamber_HumanGate", None)
    if human.name not in scene.collection.objects:
        scene.collection.objects.link(human)
    human.location = (3.72, 0.95, 0.78)
    funding = bpy.data.objects.get("Deadbolt_FundingLock") or bpy.data.objects.new("Deadbolt_FundingLock", None)
    if funding.name not in scene.collection.objects:
        scene.collection.objects.link(funding)
    funding.location = (4.55, 0.95, 0.78)

    for index, (pod_name, phase, material_name) in enumerate(
        [
            ("Pod_01_LenderCD", 0.0, "EvidencePath_Lender"),
            ("Pod_02_TitleEscrow", 2.0 * math.pi / 3, "EvidencePath_Title"),
            ("Pod_03_HazardIns", 4.0 * math.pi / 3, "EvidencePath_Insurance"),
        ],
        start=1,
    ):
        curve_name = f"EvidencePath_{index:02d}_" + (
            "LenderCD" if index == 1 else "TitleEscrow" if index == 2 else "HazardIns"
        )
        if curve_name in bpy.data.objects:
            continue
        curve_data = bpy.data.curves.new(curve_name, type="CURVE")
        curve_data.dimensions = "3D"
        curve_data.resolution_u = 24
        curve_data.bevel_depth = 0.0065
        curve_data.bevel_resolution = 4
        curve_data.use_fill_caps = True
        spline = curve_data.splines.new("BEZIER")
        points = []
        for i in range(13):
            t = i / 12.0
            angle = phase + t * math.pi * 0.45
            radius = 1.43 - t * 0.48
            points.append((radius * math.cos(angle), radius * math.sin(angle), 0.14 + 0.025 * math.sin(math.pi * t)))
        spline.bezier_points.add(len(points) - 1)
        for i, point in enumerate(points):
            item = spline.bezier_points[i]
            item.co = point
            item.handle_left_type = "AUTO"
            item.handle_right_type = "AUTO"
        obj = bpy.data.objects.new(curve_name, curve_data)
        scene.collection.objects.link(obj)
        evidence_mat = bpy.data.materials.get(material_name) or bpy.data.materials.new(material_name)
        evidence_mat.use_nodes = True
        bsdf = evidence_mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (
                (0.58, 0.43, 0.20, 1.0)
                if index == 1
                else (0.56, 0.58, 0.62, 1.0)
                if index == 2
                else (0.62, 0.14, 0.09, 1.0)
            )
            bsdf.inputs["Metallic"].default_value = 0.65
            bsdf.inputs["Roughness"].default_value = 0.30
        obj.data.materials.append(evidence_mat)

    bpy.context.view_layer.update()
    scene.frame_set(TOTAL_FRAMES)
    bpy.context.view_layer.update()
    mesh_objects = [o for o in scene.objects if o.type == "MESH" and not o.hide_render]
    bounds_min, bounds_max = bounds_of(mesh_objects)
    center = (bounds_min + bounds_max) / 2
    size = bounds_max - bounds_min
    max_dimension = max(size.x, size.y, size.z, 0.5)

    camera_target = bpy.data.objects.get("Camera_Target") or bpy.data.objects.new("Camera_Target", None)
    if camera_target.name not in scene.collection.objects:
        scene.collection.objects.link(camera_target)
    camera_target.location = center

    macro_target_obj = (
        bpy.data.objects.get("Wafer_OpticalStop")
        or bpy.data.objects.get("Arm_04_ComplianceArbiter_StopGate")
        or get_required("Bar_PolicyArrestor")
    )
    macro_target = macro_target_obj.matrix_world.translation.copy()
    macro_target_obj_2 = bpy.data.objects.get("Camera_Target_Macro") or bpy.data.objects.new("Camera_Target_Macro", None)
    if macro_target_obj_2.name not in scene.collection.objects:
        scene.collection.objects.link(macro_target_obj_2)
    macro_target_obj_2.location = macro_target

    # Fixed cameras (UP_Y + tiny -1e-3 Y offset on Camera_Top to prevent zenith TRACK_TO singularity)
    top = make_camera_fixed(
        "Camera_Top",
        center + Vector((0.0, -0.001, max_dimension * 2.3)),
        lens=50.0,
        target_name="Camera_Target",
    )
    hero = make_camera_fixed(
        "Camera_Hero_ThreeQuarter",
        center + Vector((max_dimension * 1.45, -max_dimension * 1.85, max_dimension * 1.12)),
        lens=52.0,
        target_name="Camera_Target",
    )
    macro = make_camera_fixed(
        "Camera_Macro",
        macro_target + Vector((0.72, -0.85, 0.55)),
        lens=70.0,
        target_name="Camera_Target_Macro",
    )
    portrait = make_camera_fixed(
        "Camera_Portrait",
        center + Vector((max_dimension * 1.15, -max_dimension * 2.05, max_dimension * 1.02)),
        lens=55.0,
        target_name="Camera_Target",
    )
    scene.camera = hero

    # Validate all newly created cameras before rendering
    cam_checks = []
    for cam in (top, hero, macro, portrait):
        v = blender_env.validate_scene_cameras(scene, cam)[0]
        cam_checks.append(v)
        if v["broken_constraints"]:
            raise RuntimeError(f"Camera {cam.name} has broken constraints: {v['broken_constraints']}")

    # Preserve animations so frame 72 (arrest drop) & frame 96 (hold) match original build_production.py
    clear_custom_animation(get_required("Pod_01_LenderCD"))
    clear_custom_animation(get_required("Pod_02_TitleEscrow"))
    clear_custom_animation(get_required("Pod_03_HazardIns"))
    clear_custom_animation(get_required("Gear_ToleranceIndex"))
    clear_custom_animation(get_required("Arm_04_ComplianceArbiter_StopGate"))
    clear_custom_animation(human)
    pods = [
        get_required("Pod_01_LenderCD_Carriage"),
        get_required("Pod_02_TitleEscrow_Carriage"),
        get_required("Pod_03_HazardIns_Carriage"),
    ]
    for obj in pods:
        clear_custom_animation(obj)
    gear = get_required("Gear_ToleranceIndex")
    stop_gate = get_required("Arm_04_ComplianceArbiter_StopGate")
    clear_custom_animation(gear)
    clear_custom_animation(stop_gate)

    for obj in pods:
        original_x = obj.location.x
        action = new_clip(obj, "01_Converge")
        key(obj, "location", 1, (original_x + 0.36, obj.location.y, obj.location.z))
        key(obj, "location", 8, (original_x + 0.36, obj.location.y, obj.location.z))
        key(obj, "location", CLIP_LENGTH, (original_x - 0.075, obj.location.y, obj.location.z))
        obj.location.x = original_x
        commit_nla(obj, action, "01_Converge", start=1)

    original = gear.rotation_euler.z
    action = new_clip(gear, "02_Align_Check")
    key(gear, "rotation_euler", 25, (gear.rotation_euler.x, gear.rotation_euler.y, original), index=2)
    key(gear, "rotation_euler", 48, (gear.rotation_euler.x, gear.rotation_euler.y, original - math.tau / 32.0), index=2)
    gear.rotation_euler.z = original
    commit_nla(gear, action, "02_Align_Check", start=25)

    original_z = stop_gate.location.z
    action = new_clip(stop_gate, "03_Arrest_Drop")
    key(stop_gate, "location", 49, (stop_gate.location.x, stop_gate.location.y, original_z + 0.27))
    key(stop_gate, "location", 61, (stop_gate.location.x, stop_gate.location.y, original_z + 0.27))
    key(stop_gate, "location", 72, (stop_gate.location.x, stop_gate.location.y, original_z))
    stop_gate.location.z = original_z
    commit_nla(stop_gate, action, "03_Arrest_Drop", start=49)

    human_scale = human.scale.copy()
    action = new_clip(human, "04_Human_Gate_Hold")
    key(human, "scale", 73, human_scale)
    key(human, "scale", 96, human_scale)
    commit_nla(human, action, "04_Human_Gate_Hold", start=73)

    scene.frame_set(TOTAL_FRAMES)
    bpy.context.view_layer.update()
    scene.render.use_overwrite = True
    scene.render.use_file_extension = True

    if args.save_blend:
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))

    jobs = [
        ("hero-full-width.png", hero, 1600, 900, TOTAL_FRAMES, args.samples_still),
        ("hero-portrait.png", hero, 900, 1600, TOTAL_FRAMES, args.samples_still),
        ("hero-portrait-camera.png", portrait, 390, 844, TOTAL_FRAMES, args.samples_still),
        ("top-full-width.png", top, 1600, 900, TOTAL_FRAMES, args.samples_still),
        ("macro-full-width.png", macro, 1600, 1000, 72, args.samples_macro),
        ("macro-portrait.png", macro, 900, 1600, 72, args.samples_macro),
        ("hold-full-width.png", hero, 1600, 900, TOTAL_FRAMES, args.samples_still),
        ("hold-portrait.png", hero, 900, 1600, TOTAL_FRAMES, args.samples_still),
    ]

    render_log = []
    for fname, cam, w, h, frame, samples in jobs:
        out_p = RENDERS / fname
        elapsed = render_still(scene, cam, out_p, w, h, frame, samples)
        render_log.append(
            {
                "file": fname,
                "camera": cam.name,
                "width": w,
                "height": h,
                "frame": frame,
                "samples": samples,
                "render_sec": elapsed,
                "path": str(out_p),
            }
        )
        print(f"[production_fixed] rendered {fname} ({w}x{h} @{samples}) in {elapsed:.2f}s", flush=True)

    receipt = {
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "source_v4": str(SOURCE_V4),
        "source_v4_sha256": sha256(SOURCE_V4),
        "fix_applied": "Camera TRACK_TO up_axis='UP_Y' (replacing invalid 'UP_Z'), Camera_Top -0.001 Y offset, strict OptiX GPU + camera validation",
        "gpu": gpu_receipt,
        "camera_validation": cam_checks,
        "renders": render_log,
    }
    (OUT / "rerender-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print("PRODUCTION_RERENDER_OK", len(render_log))


if __name__ == "__main__":
    main()
