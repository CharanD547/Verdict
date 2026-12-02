"""obsidian-travertine-arrestor: professional reusable V4 instrument, local-only Blender build.

Reads the original closing-engine-v4 scene read-only; writes only beside this script's output root.
Four named GLTF clips: 01_Converge, 02_Align_Check, 03_Arrest_Drop, 04_Human_Gate_Hold.
"""
from pathlib import Path
import json
import math
import struct
import sys

import bpy

HERE = Path(__file__).resolve().parent
OUT = HERE.parent
MORTGAGE = Path(r"C:\Users\tld\DevOS\projects\mortgage")
V4 = MORTGAGE / "artwork-v4"
sys.path.insert(0, str(V4))
import lib_v4 as lib  # noqa: E402

SOURCE = HERE / "closing-engine-v4-source.blend"
TRAVERTINE = HERE / "Travertine009-source"
BLEND_OUT = HERE / "obsidian-travertine-arrestor.blend"
GLB_OUT = OUT / "assets" / "obsidian-travertine-arrestor.glb"
RAW_GLB = HERE / "obsidian-travertine-arrestor.raw.glb"
RENDER_OUT = OUT / "assets" / "rendered"
CLIP_LENGTH = 24


def key(obj, prop, frame, value, index=-1):
    if isinstance(value, (tuple, list)):
        setattr(obj, prop, value)
        for i, _ in enumerate(value):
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


def animated_obj(name):
    obj = bpy.data.objects.get(name)
    if obj is None:
        raise RuntimeError(f"required reusable object missing: {name}")
    return obj


def make_travertine():
    folder = TRAVERTINE
    # Reuse CC0 ambientCG 2K source; keep obsidian separate from warm travertine.
    mat = lib.load_pbr_material(
        "ObsidianTravertineArrestor_Travertine009",
        folder,
        scale=0.42,
        tint=(0.72, 0.68, 0.61),
        tint_mix=0.34,
        roughness_bias=0.03,
        normal_strength=0.32,
        coat_weight=0.08,
    )
    return mat


def merge_gltf_clips(source, output):
    """Merge per-object Blender actions into four named clips without changing geometry/binary data."""
    raw = Path(source).read_bytes()
    json_len = struct.unpack_from("<I", raw, 12)[0]
    json_start = 20
    document = json.loads(raw[json_start:json_start + json_len].decode("utf-8"))
    bin_start = json_start + json_len + 8
    bin_len = struct.unpack_from("<I", raw, bin_start - 4)[0]
    binary = raw[bin_start:]
    groups = {}
    for animation in document.pop("animations", []):
        name = animation.get("name", "clip").split(".")[0]
        group = groups.setdefault(name, {"name": name, "channels": [], "samplers": []})
        offset = len(group["samplers"])
        samplers = animation.get("samplers", [])
        group["samplers"].extend(samplers)
        for channel in animation.get("channels", []):
            merged = dict(channel)
            merged["sampler"] = channel["sampler"] + offset
            group["channels"].append(merged)
    # Explicit settled human hold; no funding or approval animation.
    groups.setdefault("04_Human_Gate_Hold", {"name": "04_Human_Gate_Hold", "channels": [], "samplers": []})
    order = ["01_Converge", "02_Align_Check", "03_Arrest_Drop", "04_Human_Gate_Hold"]
    document["animations"] = [groups[name] for name in order if name in groups]
    document["animations"].extend(group for name, group in groups.items() if name not in order)
    json_bytes = json.dumps(document, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    result = bytearray()
    result += struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(json_bytes) + 8 + len(binary))
    result += struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes
    result += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    Path(output).write_bytes(result)


def build():
    if not SOURCE.exists():
        raise RuntimeError(f"missing reusable source {SOURCE}")
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    scene = bpy.context.scene
    scene.name = "ObsidianTravertineArrestor_M495"
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = 1
    scene.frame_end = 96
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(RENDER_OUT / "obsidian-travertine-arrestor.png")
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - High Contrast"
    scene.view_settings.exposure = -0.22
    scene.camera = bpy.data.objects.get("CamDesktop") or scene.camera
    travertine = make_travertine()
    for name in ("Plinth_SubBase", "StudioTable"):
        obj = bpy.data.objects.get(name)
        if obj:
            if obj.data.materials:
                obj.data.materials[0] = travertine
            else:
                obj.data.materials.append(travertine)
    # Semantic production nodes; no funding path is added.
    for marker in ("Chamber_HumanGate", "Deadbolt_FundingLock"):
        if marker not in bpy.data.objects:
            pivot = bpy.data.objects.new(marker, None)
            scene.collection.objects.link(pivot)
    human = bpy.data.objects["Chamber_HumanGate"]
    human.location = (3.6, 0.9, 0.65)
    funding = bpy.data.objects["Deadbolt_FundingLock"]
    funding.location = (4.5, 0.9, 0.65)

    pods = [animated_obj("Arm_01_Lender_Carriage"), animated_obj("Arm_02_TitleEscrow_Carriage"), animated_obj("Arm_03_HazardInsurance_Carriage")]
    gear = animated_obj("MainRingGear")
    pinion = animated_obj("CentralPinion")
    stop_gate = animated_obj("Arm_04_ComplianceArbiter_StopGate")
    camera = scene.camera

    # Clear only in-memory animation data on the copied output scene.
    for obj in pods + [gear, pinion, stop_gate, camera]:
        if obj.animation_data:
            obj.animation_data_clear()

    # 01_Converge: three independent scoped evidence sleds glide inward.
    for obj in pods:
        original = obj.location.x
        action = new_clip(obj, "01_Converge")
        key(obj, "location", 1, (original + 0.20, obj.location.y, obj.location.z))
        key(obj, "location", CLIP_LENGTH, (original - 0.12, obj.location.y, obj.location.z))
        obj.location.x = original
        commit_nla(obj, action, "01_Converge")

    # 02_Align_Check: deterministic tolerance indexing; separate FC remains separate in HTML.
    for obj, direction in ((gear, -1.0), (pinion, 1.0)):
        original = obj.rotation_euler.z
        action = new_clip(obj, "02_Align_Check")
        key(obj, "rotation_euler", 1, (obj.rotation_euler.x, obj.rotation_euler.y, original))
        key(obj, "rotation_euler", CLIP_LENGTH, (obj.rotation_euler.x, obj.rotation_euler.y, original + direction * (math.tau / 32.0)), index=2)
        obj.rotation_euler.z = original
        commit_nla(obj, action, "02_Align_Check")

    # 03_Arrest_Drop: physical latch drops; there is no automatic release/funding action.
    original_z = stop_gate.location.z
    action = new_clip(stop_gate, "03_Arrest_Drop")
    key(stop_gate, "location", 1, (stop_gate.location.x, stop_gate.location.y, original_z + 0.24))
    key(stop_gate, "location", CLIP_LENGTH, (stop_gate.location.x, stop_gate.location.y, original_z))
    stop_gate.location.z = original_z
    commit_nla(stop_gate, action, "03_Arrest_Drop")

    # 04_Human_Gate_Hold: camera settles; no funding transform, no human auto-approval.
    cam_original = camera.location.copy()
    action = new_clip(camera, "04_Human_Gate_Hold")
    key(camera, "location", 1, cam_original)
    key(camera, "location", CLIP_LENGTH, (cam_original.x + 0.06, cam_original.y + 0.04, cam_original.z - 0.03))
    camera.location = cam_original
    commit_nla(camera, action, "04_Human_Gate_Hold")

    # Ensure pods/gear hold their first hold state in default output; web drives clips explicitly.
    scene.frame_set(1)
    bpy.ops.file.pack_all()
    GLB_OUT.parent.mkdir(parents=True, exist_ok=True)
    RENDER_OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))
    bpy.ops.export_scene.gltf(
        filepath=str(RAW_GLB),
        export_format="GLB",
        export_apply=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    merge_gltf_clips(RAW_GLB, GLB_OUT)
    bpy.ops.render.render(write_still=True)
    print("WROTE", BLEND_OUT)
    print("WROTE", GLB_OUT)
    print("WROTE", scene.render.filepath)


if __name__ == "__main__":
    build()
