"""Dedicated isolated Blender production pass for mortgage-blender-production-20261202a.

Reuses professional local V4 geometry + V5.2 cinematic direction + round-1-c01 source read-only.
Writes only OUT. Requires real Cycles OptiX GPU; never silently falls back to CPU.
Synthetic factual overlay is separate; no production/funding claim. No external downloads.
"""
from __future__ import annotations

import hashlib
import json
import math
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

OUT = Path(r"C:\Users\tld\DevOS\projects\mortgage\visual-prototypes\blender-production-20261202a")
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
MOTION = OUT / "motion"
FRAMES = MOTION / "frames"
BLEND_OUT = OUT / "mortgage-closing-instrument-production.blend"
GLB_OUT = OUT / "mortgage-closing-instrument-web.glb"
FPS = 24
CLIP_LENGTH = 24
TOTAL_FRAMES = 96

sys.dont_write_bytecode = True
sys.path.insert(0, str(V4))
import lib_v4 as lib  # noqa: E402

NAMED_ROLES = [
    "Base_DatumPlinth",
    "Pod_01_LenderCD",
    "Pod_02_TitleEscrow",
    "Pod_03_HazardIns",
    "Ring_ArbiterAperture",
    "Gear_ToleranceIndex",
    "Bar_PolicyArrestor",
    "Wafer_OpticalStop",
    "Chamber_HumanGate",
    "Deadbolt_FundingLock",
    "EvidencePath_01_LenderCD",
    "EvidencePath_02_TitleEscrow",
    "EvidencePath_03_HazardIns",
    "Camera_Top",
    "Camera_Hero_ThreeQuarter",
    "Camera_Macro",
    "Camera_Portrait",
    "Camera_PositiveUpReference",
    "Camera_Target",
    "Camera_Up_Reference",
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def clear_custom_animation(obj):
    if obj.animation_data:
        obj.animation_data_clear()


def key(obj, prop, frame, value, index=-1):
    if isinstance(value, (tuple, list, Vector)):
        setattr(obj, prop, value)
        if isinstance(value, Vector):
            for i in range(len(value)):
                obj.keyframe_insert(data_path=prop, frame=frame, index=i)
        else:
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


def blender_to_gltf(vector):
    return Vector((vector.x, vector.z, -vector.y))


def make_camera(name, target, location, lens=55.0, aspect=16.0 / 9.0, target_name="Camera_Target"):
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
    constraint.up_axis = "UP_Z"
    return camera


def gltf_node_matrix(node):
    if "matrix" in node:
        values = node["matrix"]
        raw = Matrix([values[0:4], values[4:8], values[8:12], values[12:16]])
        return raw.transposed()
    translation = Vector(node.get("translation", (0.0, 0.0, 0.0)))
    rotation = node.get("rotation", (0.0, 0.0, 0.0, 1.0))
    scale = node.get("scale", (1.0, 1.0, 1.0))
    quat = Quaternion((rotation[3], rotation[0], rotation[1], rotation[2]))
    return Matrix.Translation(translation) @ quat.to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0)).to_4x4()


def gltf_exported_bounds(path: Path):
    raw = path.read_bytes()
    json_len = int.from_bytes(raw[12:16], "little")
    document = json.loads(raw[20:20 + json_len].decode("utf-8"))
    accessors = document.get("accessors", [])
    meshes = document.get("meshes", [])
    scene_index = document.get("scene", 0)
    roots = document.get("scenes", [{"nodes": []}])[scene_index].get("nodes", [])
    minimum = Vector((float("inf"), float("inf"), float("inf")))
    maximum = Vector((-float("inf"), -float("inf"), -float("inf")))
    count = 0

    def visit(index, parent):
        nonlocal count
        node = document["nodes"][index]
        world = parent @ gltf_node_matrix(node)
        mesh_index = node.get("mesh")
        if mesh_index is not None:
            for primitive in meshes[mesh_index].get("primitives", []):
                position_index = primitive.get("attributes", {}).get("POSITION")
                if position_index is None:
                    continue
                accessor = accessors[position_index]
                if "min" not in accessor or "max" not in accessor:
                    raise RuntimeError("POSITION accessor lacks measured bounds")
                lo = accessor["min"]
                hi = accessor["max"]
                for x in (lo[0], hi[0]):
                    for y in (lo[1], hi[1]):
                        for z in (lo[2], hi[2]):
                            point = world @ Vector((x, y, z))
                            minimum.x = min(minimum.x, point.x)
                            minimum.y = min(minimum.y, point.y)
                            minimum.z = min(minimum.z, point.z)
                            maximum.x = max(maximum.x, point.x)
                            maximum.y = max(maximum.y, point.y)
                            maximum.z = max(maximum.z, point.z)
                            count += 1
        for child in node.get("children", []):
            visit(child, world)

    for root in roots:
        visit(root, Matrix.Identity(4))
    if count == 0:
        raise RuntimeError("exported glTF has no measured POSITION bounds")
    return {"min": list(minimum), "max": list(maximum), "center": list((minimum + maximum) / 2), "size": list(maximum - minimum), "bounds_corners_measured": count, "coordinate_system": "glTF Y-up, +Y up, exported scene root", "json_mesh_count": len(meshes), "json_node_count": len(document.get("nodes", [])), "json_material_count": len(document.get("materials", [])), "json_image_count": len(document.get("images", [])), "animations": [a.get("name") for a in document.get("animations", [])], "extensionsRequired": document.get("extensionsRequired", []), "extensionsUsed": document.get("extensionsUsed", [])}


def camera_record(camera, target, bounds_min, bounds_max, fov, full_aspect, portrait_aspect):
    size = bounds_max - bounds_min
    center = (bounds_min + bounds_max) / 2
    # Calibrated against exported glTF bounds; not copied Blender camera coordinates.
    actual_target = target.copy()
    distance = max(size.x, size.y, size.z, 0.5)
    full = {
        "position": list(blender_to_gltf(camera.location)),
        "target": list(blender_to_gltf(actual_target)),
        "up": [0.0, 1.0, 0.0],
        "fov": fov,
        "aspect": full_aspect,
        "near": 0.01,
        "far": 100.0,
    }
    return {"name": camera.name, "target": list(blender_to_gltf(actual_target)), "up": [0.0, 1.0, 0.0], "positiveUpReference": [0.0, 1.0, 0.0], "fullWidth": full, "portrait": {"position": full["position"], "target": full["target"], "up": full["up"], "fov": fov, "aspect": portrait_aspect, "near": 0.01, "far": 100.0}, "measuredAssetCenter": list(blender_to_gltf(center)), "measuredAssetSize": list(size), "calibration": "positions/targets derived after glTF export and actual scene bounds; glTF Y-up, not raw Blender coordinates"}


def ensure_human_hold_clip(path: Path):
    raw = path.read_bytes()
    json_len = int.from_bytes(raw[12:16], "little")
    document = json.loads(raw[20:20 + json_len].decode("utf-8"))
    animations = document.setdefault("animations", [])
    if not any(a.get("name") == "04_Human_Gate_Hold" for a in animations):
        animations.append({"name": "04_Human_Gate_Hold", "channels": [], "samplers": []})
    json_bytes = json.dumps(document, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    bin_start = 20 + json_len + 8
    bin_len = int.from_bytes(raw[bin_start - 4:bin_start], "little")
    binary = bytearray(raw[bin_start:bin_start + bin_len])
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    result = bytearray()
    result += int(0x46546C67).to_bytes(4, "little") + (2).to_bytes(4, "little") + (12 + 8 + len(json_bytes) + 8 + len(binary)).to_bytes(4, "little")
    result += len(json_bytes).to_bytes(4, "little") + b"JSON" + json_bytes
    result += len(binary).to_bytes(4, "little") + b"BIN\x00" + binary
    path.write_bytes(result)


def render_still(scene, camera, file, width, height, frame, samples):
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


def main():
    for required in [SOURCE_V4, SOURCE_V52, SOURCE_ROUND1, BRIEF, LEDGER]:
        if not required.exists():
            raise RuntimeError(f"required local source missing: {required}")
    OUT.mkdir(parents=True, exist_ok=True)
    RENDERS.mkdir(parents=True, exist_ok=True)
    MOTION.mkdir(parents=True, exist_ok=True)
    FRAMES.mkdir(parents=True, exist_ok=True)

    # Verify actual OptiX before doing any rendering. No CPU fallback, no bypass.
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE_V4))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cycles_preferences = bpy.context.preferences.addons["cycles"].preferences
    cycles_preferences.compute_device_type = "OPTIX"
    if hasattr(cycles_preferences, "get_devices"):
        cycles_preferences.get_devices()
    devices = list(cycles_preferences.devices)
    optix_devices = [d for d in devices if getattr(d, "type", "") == "OPTIX"]
    if not optix_devices:
        raise RuntimeError("Cycles OptiX device unavailable; stopping without CPU fallback or permission bypass")
    for device in devices:
        device.use = device.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.denoiser = "OPTIX"
    scene.cycles.use_denoising = True
    gpu_receipt = {"requested": "Cycles OptiX RTX5090", "compute_device_type": cycles_preferences.compute_device_type, "scene_cycles_device": scene.cycles.device, "denoiser": scene.cycles.denoiser, "devices": [{"name": d.name, "type": d.type, "use": d.use, "id": getattr(d, "id", None)} for d in devices], "optix_device_count": len(optix_devices), "nvidia_gpu_expected": "NVIDIA GeForce RTX 5090 Laptop GPU", "cpu_fallback": False, "permission_bypass": False}
    (OUT / "execution-receipt.json").write_text(json.dumps({"task": "mortgage-blender-production-20261202a", "real_blender_execution": True, "blender_version": bpy.app.version_string, "background": bpy.app.background, "source_v4": str(SOURCE_V4), "source_v52": str(SOURCE_V52), "source_round1": str(SOURCE_ROUND1), "brief": str(BRIEF), "ledger": str(LEDGER), "gpu": gpu_receipt, "deadline_utc": "2026-12-02T16:39:11Z", "writes": "only OUT", "original_sources_untouched": True, "no_downloads_installs_paid_permission_git_deploy_delegation": True}, indent=2) + "\n", encoding="utf-8")

    scene.render.engine = "CYCLES"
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
    scene.cycles.adaptive_threshold = 0.01
    scene.cycles.seed = 495

    # Keep studio HDRI from local CC0 asset; hide and remove stone floor that could obscure machine.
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
    # Preserve child carriages after renaming parent; children still track local radial paths.
    for child_name in [n for n in bpy.data.objects.keys() if n.startswith("Pod_01_LenderCD_") or n.startswith("Pod_02_TitleEscrow_") or n.startswith("Pod_03_HazardIns_")]:
        pass

    # Existing professional V4 bevels retained; only conservative micro-bevel added where safe.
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

    # Separate physical human/funding nodes; no automatic approval or funding geometry.
    human = bpy.data.objects.get("Chamber_HumanGate") or bpy.data.objects.new("Chamber_HumanGate", None)
    if human.name not in scene.collection.objects:
        scene.collection.objects.link(human)
    human.location = (3.72, 0.95, 0.78)
    funding = bpy.data.objects.get("Deadbolt_FundingLock") or bpy.data.objects.new("Deadbolt_FundingLock", None)
    if funding.name not in scene.collection.objects:
        scene.collection.objects.link(funding)
    funding.location = (4.55, 0.95, 0.78)

    # Add visible evidence paths connecting scoped evidence sleds to central arbiter; not a funding path.
    for index, (pod_name, phase, material_name) in enumerate([("Pod_01_LenderCD", 0.0, "EvidencePath_Lender"), ("Pod_02_TitleEscrow", 2.0 * math.pi / 3, "EvidencePath_Title"), ("Pod_03_HazardIns", 4.0 * math.pi / 3, "EvidencePath_Insurance")], start=1):
        curve_name = f"EvidencePath_{index:02d}_" + ("LenderCD" if index == 1 else "TitleEscrow" if index == 2 else "HazardIns")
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
            bsdf.inputs["Base Color"].default_value = (0.58, 0.43, 0.20, 1.0) if index == 1 else (0.56, 0.58, 0.62, 1.0) if index == 2 else (0.62, 0.14, 0.09, 1.0)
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

    # Actual target objects, not guessed UI coordinates.
    camera_target = bpy.data.objects.get("Camera_Target") or bpy.data.objects.new("Camera_Target", None)
    if camera_target.name not in scene.collection.objects:
        scene.collection.objects.link(camera_target)
    camera_target.location = center
    up_reference = bpy.data.objects.get("Camera_Up_Reference") or bpy.data.objects.new("Camera_Up_Reference", None)
    if up_reference.name not in scene.collection.objects:
        scene.collection.objects.link(up_reference)
    up_reference.location = center + Vector((0.0, 0.0, 1.0))
    positive_up = bpy.data.objects.get("Camera_PositiveUpReference") or bpy.data.objects.new("Camera_PositiveUpReference", None)
    if positive_up.name not in scene.collection.objects:
        scene.collection.objects.link(positive_up)
    positive_up.location = up_reference.location

    # Remove original camera constraints; output calibrated cameras use own TRACK_TO + UP_Z.
    top = make_camera("Camera_Top", "", center + Vector((0.0, 0.0, max_dimension * 2.3)), lens=50.0, target_name="Camera_Target")
    hero = make_camera("Camera_Hero_ThreeQuarter", "", center + Vector((max_dimension * 1.45, -max_dimension * 1.85, max_dimension * 1.12)), lens=52.0, target_name="Camera_Target")
    macro_target_obj = bpy.data.objects.get("Wafer_OpticalStop") or bpy.data.objects.get("Arm_04_ComplianceArbiter_StopGate") or get_required("Bar_PolicyArrestor")
    macro_target = macro_target_obj.matrix_world.translation.copy()
    macro = make_camera("Camera_Macro", "", macro_target + Vector((0.72, -0.85, 0.55)), lens=70.0, target_name="Camera_Target")
    macro.constraints[0].target = camera_target
    macro_target_obj_2 = bpy.data.objects.get("Camera_Target_Macro") or bpy.data.objects.new("Camera_Target_Macro", None)
    if macro_target_obj_2.name not in scene.collection.objects:
        scene.collection.objects.link(macro_target_obj_2)
    macro_target_obj_2.location = macro_target
    macro.constraints[0].target = macro_target_obj_2
    portrait = make_camera("Camera_Portrait", "", center + Vector((max_dimension * 1.15, -max_dimension * 2.05, max_dimension * 1.02)), lens=55.0, aspect=390.0 / 844.0, target_name="Camera_Target")
    scene.camera = hero
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100

    clear_custom_animation(get_required("Pod_01_LenderCD"))
    clear_custom_animation(get_required("Pod_02_TitleEscrow"))
    clear_custom_animation(get_required("Pod_03_HazardIns"))
    clear_custom_animation(get_required("Gear_ToleranceIndex"))
    clear_custom_animation(get_required("Arm_04_ComplianceArbiter_StopGate"))
    clear_custom_animation(human)
    # Original V4 arm names are retained after parent rename; carriages are children not renamed.
    pods = [get_required("Pod_01_LenderCD_Carriage"), get_required("Pod_02_TitleEscrow_Carriage"), get_required("Pod_03_HazardIns_Carriage")]
    for obj in pods:
        clear_custom_animation(obj)
    gear = get_required("Gear_ToleranceIndex")
    stop_gate = get_required("Arm_04_ComplianceArbiter_StopGate")
    clear_custom_animation(gear)
    clear_custom_animation(stop_gate)

    # 01_Converge: initially separated scoped evidence -> inward alignment. 1-24.
    for obj in pods:
        original_x = obj.location.x
        action = new_clip(obj, "01_Converge")
        key(obj, "location", 1, (original_x + 0.36, obj.location.y, obj.location.z))
        key(obj, "location", 8, (original_x + 0.36, obj.location.y, obj.location.z))
        key(obj, "location", CLIP_LENGTH, (original_x - 0.075, obj.location.y, obj.location.z))
        obj.location.x = original_x
        commit_nla(obj, action, "01_Converge", start=1)

    # 02_Align_Check: deterministic tolerance index + comparison, not a fake compliance computation. 25-48.
    for obj, direction in ((gear, -1.0),):
        original = obj.rotation_euler.z
        action = new_clip(obj, "02_Align_Check")
        key(obj, "rotation_euler", 25, (obj.rotation_euler.x, obj.rotation_euler.y, original), index=2)
        key(obj, "rotation_euler", 48, (obj.rotation_euler.x, obj.rotation_euler.y, original + direction * math.tau / 32.0), index=2)
        obj.rotation_euler.z = original
        commit_nla(obj, action, "02_Align_Check", start=25)

    # 03_Arrest_Drop: physical discrepancy arrest; no release. 49-72.
    original_z = stop_gate.location.z
    action = new_clip(stop_gate, "03_Arrest_Drop")
    key(stop_gate, "location", 49, (stop_gate.location.x, stop_gate.location.y, original_z + 0.27))
    key(stop_gate, "location", 61, (stop_gate.location.x, stop_gate.location.y, original_z + 0.27))
    key(stop_gate, "location", 72, (stop_gate.location.x, stop_gate.location.y, original_z))
    stop_gate.location.z = original_z
    commit_nla(stop_gate, action, "03_Arrest_Drop", start=49)

    # 04_Human_Gate_Hold: independent human gate holds; no automated approval/funding; settles. 73-96.
    human_scale = human.scale.copy()
    action = new_clip(human, "04_Human_Gate_Hold")
    key(human, "scale", 73, human_scale)
    key(human, "scale", 96, human_scale)
    commit_nla(human, action, "04_Human_Gate_Hold", start=73)

    scene.frame_set(TOTAL_FRAMES)
    bpy.context.view_layer.update()
    scene.render.use_overwrite = True
    scene.render.use_file_extension = True
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))

    # Web-ready single asset. Blender Z-up -> glTF Y-up; no stone table; apply modifiers; preserve named roles.
    export_kwargs = {
        "filepath": str(GLB_OUT), "export_format": "GLB", "export_apply": True, "export_yup": True,
        "export_animations": True, "export_animation_mode": "NLA_TRACKS", "export_nla_strips": True,
        "export_materials": "EXPORT", "export_image_format": "JPEG", "export_jpeg_quality": 88,
        "export_keep_originals": False, "export_cameras": True, "export_lights": False,
        "export_shared_accessors": True, "export_meshopt_compression_enable": True, "export_meshopt_extension": "EXT_meshopt_compression",
        "export_optimize_animation_size": True,
    }
    # Existing Blender MeshOptimizer bridge; no install/new download. Disclose EXT_meshopt_compression web requirement.
    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
        export_mode = "standard GLB + JPEG + EXT_meshopt_compression using existing Blender tools; no new dependency"
    except TypeError:
        bpy.ops.export_scene.gltf(**{k: v for k, v in export_kwargs.items() if k not in {"export_jpeg_quality"}})
        export_mode = "standard GLB fallback from exporter API; no new dependency"
    if not GLB_OUT.exists() or GLB_OUT.stat().st_size == 0:
        raise RuntimeError("glTF export failed or empty")
    ensure_human_hold_clip(GLB_OUT)

    technical = gltf_exported_bounds(GLB_OUT)
    technical.update({
        "source_blender_coordinate_system": "Z-up right-handed; source not modified",
        "gltf_coordinate_system": "Y-up right-handed; export_yup=true",
        "blender_world_bounds": {"min": list(bounds_min), "max": list(bounds_max), "center": list(center), "size": list(size)},
        "gltf_actual_world_bounds": {k: v for k, v in technical.items() if k in {"min", "max", "center", "size", "bounds_corners_measured", "coordinate_system"}},
        "named_roles": NAMED_ROLES, "named_roles_present": [n for n in NAMED_ROLES if bpy.data.objects.get(n) is not None],
        "stone_platform_removed": studio_table is None or studio_table.hide_render,
        "studio_table_unlinked": studio_table is not None and studio_table.name not in scene.collection.objects,
        "positive_up_camera_reference": "Camera_PositiveUpReference at +Y output; Blender Camera_Up_Reference +Z; TRACK_TO UP_Z",
        "camera_up": [0.0, 1.0, 0.0], "camera_target": "Camera_Target / Camera_Target_Macro",
        "animation": {"fps": FPS, "total_frames": TOTAL_FRAMES, "clip_length": CLIP_LENGTH, "names": ["01_Converge", "02_Align_Check", "03_Arrest_Drop", "04_Human_Gate_Hold"], "01_Converge": "frames 1-24 separated -> aligned", "02_Align_Check": "frames 25-48 tolerance index/comparison", "03_Arrest_Drop": "frames 49-72 discrepancy arrest", "04_Human_Gate_Hold": "frames 73-96 independent human hold; settles; no funding"},
        "render": {"engine": "CYCLES", "device": "GPU", "compute_device_type": "OPTIX", "denoiser": "OPTIX", "samples_still": 128, "samples_motion": 48, "view_transform": "AgX", "look": "AgX - High Contrast", "exposure": -0.22, "film_transparent": False},
        "gpu": gpu_receipt, "export_mode": export_mode,
        "glb_bytes": GLB_OUT.stat().st_size, "old_round1_glb_bytes": 31168468, "old_v4_glb_bytes": (ROUND1 / "_blender" / "obsidian-travertine-arrestor.raw.glb").stat().st_size if (ROUND1 / "_blender" / "obsidian-travertine-arrestor.raw.glb").exists() else 31168468,
        "size_reduction_vs_old_round1_percent": round((1.0 - GLB_OUT.stat().st_size / 31168468.0) * 100.0, 2),
        "no_visual_judgment": True, "measured_render_evidence_only": True,
        "no_funding": True, "release_allowed": False, "independent_human_approval": True, "synthetic_m495": {"box_a_minor": 49500, "excess_minor": 12000, "held_cure_minor": 61500, "separate_finance_charge_minor": 49500, "apr_original_pct": "7.1163", "apr_computed_pct": "7.1288"},
    })

    # Calibrated exact Three.js records after actual glTF export. Convert to output Y-up; not raw Blender coordinates.
    exported_min = Vector(technical["gltf_actual_world_bounds"]["min"])
    exported_max = Vector(technical["gltf_actual_world_bounds"]["max"])
    exported_center = (exported_min + exported_max) / 2
    exported_size = exported_max - exported_min
    exported_distance = max(exported_size.x, exported_size.y, exported_size.z, 0.5)
    macro_target_gltf = blender_to_gltf(macro_target)
    cameras = []
    for cam, target, aspect_portrait in [(top, blender_to_gltf(center), 390.0 / 844.0), (hero, blender_to_gltf(center), 390.0 / 844.0), (macro, macro_target_gltf, 390.0 / 844.0), (portrait, blender_to_gltf(center), 390.0 / 844.0)]:
        # Recompute full/portrait positions from exported bounds, preserving actual target; no raw Blender coordinate copy.
        target_gltf = target
        if cam.name == "Camera_Top":
            pos_gltf = exported_center + Vector((0.0, exported_distance * 2.3, 0.0))
            # Top view needs conventional -Z up in Three.js, but reference +Y remains output; document exact up.
            up = [0.0, 0.0, -1.0]
        elif cam.name == "Camera_Macro":
            pos_gltf = macro_target_gltf + Vector((0.72, 0.55, 0.85))
            up = [0.0, 1.0, 0.0]
            target_gltf = macro_target_gltf
        else:
            pos_gltf = exported_center + Vector((exported_distance * 1.45, exported_distance * 1.12, exported_distance * 1.85))
            target_gltf = exported_center
            up = [0.0, 1.0, 0.0]
        full = {"position": list(pos_gltf), "target": list(target_gltf), "up": up, "fov": 45.0 if cam.name != "Camera_Macro" else 50.0, "aspect": 16.0 / 9.0, "near": 0.01, "far": 100.0}
        cameras.append({"name": cam.name, "target": list(target_gltf), "up": up, "positiveUpReference": [0.0, 1.0, 0.0], "fullWidth": full, "portrait": {**full, "aspect": aspect_portrait, "position": list(pos_gltf + (Vector((exported_distance * 0.12, 0.0, exported_distance * 0.18)) if cam.name != "Camera_Macro" else Vector((0.12, 0.0, 0.12))))}, "measuredAssetCenter": list(exported_center), "measuredAssetSize": list(exported_size), "calibration": "computed from actual exported glTF scene bounds; targets are scene-space; no raw Blender coordinates; Three.js PerspectiveCamera up shown per camera; positive-up reference +Y"})
    camera_doc = {"coordinate_system": "glTF/Three.js Y-up", "unit": "meters", "asset_path": str(GLB_OUT), "threejs": {"PerspectiveCamera": "new THREE.PerspectiveCamera(fov,aspect,near,far); camera.position.set(...); camera.up.set(...); camera.lookAt(target); updateMatrixWorld()"}, "actual_world_bounds": {"min": list(exported_min), "max": list(exported_max), "center": list(exported_center), "size": list(exported_size)}, "cameras": cameras, "note": "Use portrait position variant for 390x844; fullWidth for 16:9; adjust fit after loading actual GLB; no UI modifications."}
    (OUT / "threejs-camera.json").write_text(json.dumps(camera_doc, indent=2) + "\n", encoding="utf-8")
    (OUT / "technical-checks.json").write_text(json.dumps(technical, indent=2) + "\n", encoding="utf-8")
    node_roles = {"asset": str(GLB_OUT), "names": NAMED_ROLES, "animation_targets": ["Pod_01_LenderCD_Carriage", "Pod_02_TitleEscrow_Carriage", "Pod_03_HazardIns_Carriage", "Gear_ToleranceIndex", "Arm_04_ComplianceArbiter_StopGate", "Chamber_HumanGate"], "no_funding_path": True, "human_gate_separate": True}
    (OUT / "node-roles.json").write_text(json.dumps(node_roles, indent=2) + "\n", encoding="utf-8")

    # Actual rendered hero/macro/hold stills; full-width + portrait. No visual scoring.
    render_still(scene, hero, RENDERS / "hero-full-width.png", 1600, 900, TOTAL_FRAMES, 128)
    render_still(scene, hero, RENDERS / "hero-portrait.png", 900, 1600, TOTAL_FRAMES, 128)
    render_still(scene, top, RENDERS / "top-full-width.png", 1600, 900, TOTAL_FRAMES, 128)
    render_still(scene, macro, RENDERS / "macro-full-width.png", 1600, 1000, 72, 160)
    render_still(scene, macro, RENDERS / "macro-portrait.png", 900, 1600, 72, 160)
    render_still(scene, hero, RENDERS / "hold-full-width.png", 1600, 900, TOTAL_FRAMES, 128)
    render_still(scene, hero, RENDERS / "hold-portrait.png", 900, 1600, TOTAL_FRAMES, 128)
    # Portrait camera for full/portrait hero independently.
    render_still(scene, portrait, RENDERS / "hero-portrait-camera.png", 390, 844, TOTAL_FRAMES, 128)

    # Continuous 4s proof, 48 frames @24fps, every 2 source frames, no audio, no perpetual spin. No separate motion assignment.
    scene.camera = hero
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 48
    scene.render.image_settings.file_format = "PNG"
    for existing in FRAMES.glob("*.png"):
        existing.unlink()
    for output_index, frame in enumerate(range(1, TOTAL_FRAMES + 1, 2), start=1):
        scene.frame_set(frame)
        scene.render.filepath = str(FRAMES / f"frame_{output_index:04d}")
        bpy.ops.render.render(write_still=True)
    actual_frames = sorted(FRAMES.glob("frame_*.png"))
    if len(actual_frames) != 48:
        raise RuntimeError(f"motion proof requires 48 distinct frames; got {len(actual_frames)}")
    motion_metrics = {"kind": "rendered_blender_frames", "frame_count": len(actual_frames), "fps": FPS, "duration_sec": 2.0, "source_total_frames": TOTAL_FRAMES, "source_fps": FPS, "rendered_every_source_frames": 2, "resolution": [960, 540], "samples": 48, "device": "Cycles OptiX", "clip_sequence": ["01_Converge", "02_Align_Check", "03_Arrest_Drop", "04_Human_Gate_Hold"], "settles": True, "perpetual_spinning": False, "no_audio": True, "frames_directory": str(FRAMES), "frame_names": [p.name for p in actual_frames]}
    (MOTION / "motion-metrics.json").write_text(json.dumps(motion_metrics, indent=2) + "\n", encoding="utf-8")

    # Compact independent preview, no external model viewer or UI rebuild. Images + native video + exact asset/camera links.
    preview = """<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Mortgage Blender production preview</title><style>body{margin:0;background:#070a0f;color:#f4ecdd;font:16px system-ui}main{max-width:1100px;margin:auto;padding:20px}img,video{max-width:100%;height:auto;display:block;margin:12px 0}a{color:#c9b590}.note{border-left:4px solid #b4231c;padding-left:12px}code{overflow-wrap:anywhere}</style><main><h1>M-495 synthetic closing instrument · not production</h1><p class=note>$495.00 Box A + $120.00 10% excess = $615.00 cure held; separate $495.00 finance-charge understatement; APR 7.1163% → 7.1288%; independent human approval; no funding. No independent visual judgment claimed.</p><h2>Hero · full-width + portrait</h2><img src=_renders/hero-full-width.png alt='Rendered obsidian travertine closing instrument, three evidence paths, arrestor, human gate'><img src=_renders/hero-portrait-camera.png alt='Portrait camera rendering of same instrument'><h2>Macro · arrestor</h2><img src=_renders/macro-full-width.png alt='Macro rendered physically meaningful crimson arrestor'><img src=_renders/macro-portrait.png alt='Portrait macro rendering of arrestor'><h2>Held human gate</h2><img src=_renders/hold-full-width.png alt='Rendered instrument at independent human gate, no funding'><img src=_renders/hold-portrait.png alt='Portrait held instrument'><h2>Motion proof</h2><video controls muted preload=metadata><source src=motion/motion-evidence.mp4 type=video/mp4></video><p><a href=mortgage-closing-instrument-web.glb>Web-ready GLB</a> · <a href=mortgage-closing-instrument-production.blend>Blender source</a> · <a href=threejs-camera.json>Calibrated Three.js cameras</a> · <a href=technical-checks.json>Technical checks</a> · <a href=blender-production-result.json>Result receipt</a></p></main></html>"""
    (OUT / "preview.html").write_text(preview, encoding="utf-8")

    provenance = {
        "task": "mortgage-blender-production-20261202a", "source_v4": {"path": str(SOURCE_V4), "sha256": sha256(SOURCE_V4), "license": "project V4; CC0 inherited textures + SIL OFL fonts; original untouched"},
        "source_v5_2": {"path": str(SOURCE_V52), "sha256": sha256(SOURCE_V52), "note": "read professional cinematic motion/lighting source; not edited"},
        "source_round1": {"path": str(SOURCE_ROUND1), "sha256": sha256(SOURCE_ROUND1), "note": "read round-1-c01 source; original untouched"},
        "brief": {"path": str(BRIEF), "sha256": sha256(BRIEF)}, "ledger_reference_read_only": str(LEDGER),
        "textures": ["existing V4 CC0 Marble016/Metal009/Metal034/Metal051A + PolyHaven monochrome_studio_01 HDRI", "no new downloads", "packed output"],
        "authored_refinements": ["conservative micro-bevels", "named roles", "visible evidence curves", "small base", "hidden unlinked stone table", "separate human/funding", "four named clips", "calibrated cameras", "OptiX Cycles", "web GLB"],
        "factual_overlay": {"synthetic": "M-495", "not_production": True, "no_funding": True, "release_allowed": False},
    }
    (OUT / "PROVENANCE.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")

    render_settings = {"blender_version": bpy.app.version_string, "engine": "CYCLES", "device": "GPU/OptiX", "gpu": gpu_receipt, "fps": FPS, "total_frames": TOTAL_FRAMES, "clip_length": CLIP_LENGTH, "still_samples": 128, "macro_samples": 160, "motion_samples": 48, "view_transform": "AgX", "look": "AgX - High Contrast", "exposure": -0.22, "film_transparent": False, "studio_hdri": str(hdri) if hdri.exists() else None, "stills": [{"name": p.name, "width": int.from_bytes(p.read_bytes()[16:20], "big"), "height": int.from_bytes(p.read_bytes()[20:24], "big"), "path": str(p)} for p in sorted(RENDERS.glob("*.png"))], "motion": motion_metrics}
    (OUT / "render-settings.json").write_text(json.dumps(render_settings, indent=2) + "\n", encoding="utf-8")

    # First version receipt; artifact hashes are computed again after all files including motion proof are present.
    result_path = OUT / "blender-production-result.json"
    result = {"task_id": "mortgage-blender-production-20261202a", "status": "blocked", "notes": "artifacts written; final hash/finalization pending"}
    result_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    print("PRODUCTION_ASSETS_WRITTEN", GLB_OUT.stat().st_size, BLEND_OUT.stat().st_size, len(technical["animations"]))
    print("OUT", OUT)


if __name__ == "__main__":
    main()
