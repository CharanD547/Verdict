"""Fixed, isolated copy of artwork-v5.2-cinematic/blender/build_v52_motion.py.

Reads original artwork-v4 and artwork-v5.1 modules & local CC0 assets read-only
and outputs ONLY inside blender-pipeline-repair-20261202/v52-render/.

Fixes two Blender 5.2 runtime bugs discovered in the unexecuted original V5.2 script:
  1. `kf_attr(obj, frame, attr, value, index)`: assigned scalar `value` to vector
     attribute (`setattr(obj, 'location', float)`) instead of indexing (`getattr(obj, attr)[index] = value`).
  2. `clamp_bezier_handles(...)`: accessed removed `action.fcurves` instead of
     Blender 5.x layered Action channelbags (`action.layers -> strip.channelbags -> fcurves`).
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

OUT_ROOT = Path(__file__).resolve().parent
REPAIR_ROOT = OUT_ROOT.parent
TOOLKIT_DIR = REPAIR_ROOT / "toolkit"
MORTGAGE_ROOT = Path(r"C:\Users\tld\DevOS\projects\mortgage")
ART_V4 = MORTGAGE_ROOT / "artwork-v4"
ART_V51 = MORTGAGE_ROOT / "artwork-v5.1" / "direction-b"

sys.dont_write_bytecode = True
for extra in (str(TOOLKIT_DIR), str(ART_V4), str(ART_V51)):
    if extra not in sys.path:
        sys.path.insert(0, extra)

import bpy  # noqa: E402
import blender_env  # noqa: E402
import lib_v4 as lib  # noqa: E402
import build_v51 as v51  # noqa: E402

TOTAL_FRAMES = 216
FPS = 24

Z2_REST = 0.84
Z2_LIFTED = 1.85
Z3_REST = 4.20
Z3_LIFTED = 6.25
CABLE_BOT_Z = 0.80
CABLE_BASE_LEN = 6.22 - CABLE_BOT_Z


def parse_args():
    raw = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Build V5.2 animated .blend in v52-render/")
    p.add_argument("--blend-out", default=str(OUT_ROOT / "suspended-estate-v52.blend"))
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--adaptive-threshold", type=float, default=0.03)
    p.add_argument("--max-bounces", type=int, default=8)
    return p.parse_args(raw)


def _iter_action_fcurves(action):
    """Iterate FCurves across both Blender 4.x (`action.fcurves`) and Blender 5.x layered Actions."""
    legacy = getattr(action, "fcurves", None)
    if legacy is not None:
        yield from legacy
        return
    for layer in getattr(action, "layers", ()):
        for strip in getattr(layer, "strips", ()):
            for cb in getattr(strip, "channelbags", ()):
                yield from cb.fcurves


def clamp_bezier_handles(obj_or_id, data_path=None):
    """Set smooth AUTO_CLAMPED Bezier handles on animation fcurves to prevent overshoot."""
    ad = getattr(obj_or_id, "animation_data", None)
    if not ad or not ad.action:
        return
    for fc in _iter_action_fcurves(ad.action):
        if data_path and fc.data_path != data_path:
            continue
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()


def kf_attr(obj, frame, attr, value, index=-1):
    if index >= 0:
        getattr(obj, attr)[index] = value
        obj.keyframe_insert(data_path=attr, index=index, frame=frame)
    else:
        setattr(obj, attr, value)
        obj.keyframe_insert(data_path=attr, frame=frame)


def kf_vec(obj, frame, attr, vec):
    setattr(obj, attr, vec)
    obj.keyframe_insert(data_path=attr, frame=frame)


def animate_emission_strength(mat_name, keyframes):
    mat = bpy.data.materials.get(mat_name)
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    emission = next((n for n in nt.nodes if n.type == "EMISSION"), None)
    if not emission:
        return
    inp = emission.inputs["Strength"]
    for frame, strength in keyframes:
        inp.default_value = strength
        inp.keyframe_insert(data_path="default_value", frame=frame)
    clamp_bezier_handles(nt)


def animate_cable_rig(cables, frames_z3):
    for cab in cables:
        wire = next((c for c in cab.children if c.name.endswith("_Wire")), None)
        turnbuckles = sorted(
            [c for c in cab.children if "_Turnbuckle_" in c.name],
            key=lambda o: o.location.z,
        )
        top_tb = turnbuckles[-1] if turnbuckles else None
        for frame, z3 in frames_z3:
            span = max(0.5, z3 - 0.03 - CABLE_BOT_Z)
            if wire:
                wire.location.z = CABLE_BOT_Z + span * 0.5
                wire.scale.z = span / CABLE_BASE_LEN
                wire.keyframe_insert(data_path="location", index=2, frame=frame)
                wire.keyframe_insert(data_path="scale", index=2, frame=frame)
            if top_tb:
                top_tb.location.z = (z3 - 0.03) - 0.14
                top_tb.keyframe_insert(data_path="location", index=2, frame=frame)
        if wire:
            clamp_bezier_handles(wire)
        if top_tb:
            clamp_bezier_handles(top_tb)


def create_motion_camera(name, keyframes):
    cam_data = bpy.data.cameras.new(name)
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 250.0
    cam_data.dof.use_dof = True

    cam_obj = bpy.data.objects.new(name, cam_data)
    bpy.context.collection.objects.link(cam_obj)

    tgt = lib.pivot(name + "_Target", loc=keyframes[0]["target"])
    focus = lib.pivot(name + "_Focus", loc=keyframes[0]["focus"])
    cam_data.dof.focus_object = focus

    tr = cam_obj.constraints.new("TRACK_TO")
    tr.target = tgt
    tr.track_axis = "TRACK_NEGATIVE_Z"
    tr.up_axis = "UP_Y"

    for kf in keyframes:
        f = kf["frame"]
        kf_vec(cam_obj, f, "location", kf["loc"])
        kf_vec(tgt, f, "location", kf["target"])
        kf_vec(focus, f, "location", kf["focus"])

        cam_data.lens = kf["lens"]
        cam_data.shift_x = kf.get("shift_x", 0.0)
        cam_data.shift_y = kf.get("shift_y", 0.0)
        cam_data.dof.aperture_fstop = kf.get("fstop", 5.6)

        cam_data.keyframe_insert(data_path="lens", frame=f)
        cam_data.keyframe_insert(data_path="shift_x", frame=f)
        cam_data.keyframe_insert(data_path="shift_y", frame=f)
        cam_data.keyframe_insert(data_path="dof.aperture_fstop", frame=f)

    clamp_bezier_handles(cam_obj)
    clamp_bezier_handles(tgt)
    clamp_bezier_handles(focus)
    clamp_bezier_handles(cam_data)
    return cam_obj


def desktop_camera_keyframes():
    return [
        {"frame": 1, "loc": (2.65, -5.65, 0.90), "target": (0.0, -2.85, 0.42), "focus": (0.0, -3.02, 0.38), "lens": 68.0, "fstop": 3.2, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 34, "loc": (0.40, -8.30, 1.55), "target": (-0.2, -1.60, 1.35), "focus": (0.0, -1.50, 1.20), "lens": 54.0, "fstop": 3.8, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 58, "loc": (-7.60, -12.40, 3.15), "target": (0.0, 0.0, 2.75), "focus": (-0.5, -1.0, 2.60), "lens": 44.0, "fstop": 4.5, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 82, "loc": (-2.40, -10.80, 3.30), "target": (-0.5, 0.15, 2.75), "focus": (-0.6, -0.5, 2.65), "lens": 48.0, "fstop": 4.2, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 104, "loc": (3.40, -8.10, 3.45), "target": (-0.90, 0.35, 2.70), "focus": (-0.8, 0.2, 2.70), "lens": 54.0, "fstop": 3.6, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 124, "loc": (5.25, -7.85, 4.35), "target": (1.60, -1.20, 3.90), "focus": (2.2, -2.0, 4.00), "lens": 58.0, "fstop": 3.5, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 140, "loc": (7.45, -7.55, 5.65), "target": (4.00, -3.00, 4.92), "focus": (4.14, -3.10, 4.92), "lens": 66.0, "fstop": 3.2, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 156, "loc": (6.75, -6.95, 5.42), "target": (4.14, -3.10, 4.92), "focus": (4.14, -3.10, 4.92), "lens": 64.0, "fstop": 3.4, "shift_x": 0.0, "shift_y": 0.0},
        {"frame": 176, "loc": (10.30, -16.80, 6.65), "target": (0.85, -0.75, 3.55), "focus": (1.20, -1.20, 3.30), "lens": 52.0, "fstop": 5.0, "shift_x": -0.09, "shift_y": 0.01},
        {"frame": 190, "loc": (11.60, -20.20, 7.20), "target": (0.00, -0.10, 3.25), "focus": (0.60, -1.00, 3.10), "lens": 50.0, "fstop": 5.6, "shift_x": -0.12, "shift_y": 0.01},
        {"frame": 216, "loc": (11.30, -18.50, 9.50), "target": (0.00, -0.10, 3.15), "focus": (0.60, -1.00, 3.10), "lens": 48.0, "fstop": 6.0, "shift_x": -0.12, "shift_y": 0.00},
    ]


def mobile_camera_keyframes():
    return [
        {"frame": 1, "loc": (3.20, -7.40, 1.25), "target": (0.0, -2.50, 0.70), "focus": (0.0, -2.80, 0.50), "lens": 48.0, "fstop": 3.6, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 34, "loc": (0.60, -10.80, 2.00), "target": (0.0, -1.20, 1.55), "focus": (0.0, -1.40, 1.40), "lens": 42.0, "fstop": 4.2, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 58, "loc": (-9.20, -15.40, 3.70), "target": (0.0, 0.0, 2.85), "focus": (0.0, -0.8, 2.70), "lens": 38.0, "fstop": 5.0, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 82, "loc": (-2.80, -13.20, 3.90), "target": (0.0, 0.0, 2.95), "focus": (-0.5, -0.5, 2.75), "lens": 40.0, "fstop": 4.8, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 104, "loc": (3.80, -10.20, 4.00), "target": (-0.65, 0.20, 2.75), "focus": (-0.75, 0.2, 2.70), "lens": 44.0, "fstop": 4.0, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 140, "loc": (8.40, -9.20, 6.10), "target": (3.60, -2.60, 4.90), "focus": (4.14, -3.10, 4.92), "lens": 50.0, "fstop": 3.5, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 156, "loc": (7.80, -8.40, 5.85), "target": (4.14, -3.10, 4.92), "focus": (4.14, -3.10, 4.92), "lens": 50.0, "fstop": 3.6, "shift_x": 0.0, "shift_y": -0.02},
        {"frame": 190, "loc": (13.80, -24.00, 7.80), "target": (0.0, -0.10, 3.10), "focus": (0.60, -1.00, 3.10), "lens": 43.0, "fstop": 6.3, "shift_x": 0.0, "shift_y": -0.04},
        {"frame": 216, "loc": (13.40, -22.50, 9.40), "target": (0.0, -0.10, 3.05), "focus": (0.60, -1.00, 3.10), "lens": 42.0, "fstop": 6.3, "shift_x": 0.0, "shift_y": -0.04},
    ]


def build_animated_scene(*, samples=48, adaptive_threshold=0.03, max_bounces=8):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    gpu_info = blender_env.verify_and_configure_gpu(scene, require="optix", denoiser="OPTIX")

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = adaptive_threshold
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPTIX"
    scene.cycles.max_bounces = max_bounces
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 8
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 8.0
    scene.render.fps = FPS
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - High Contrast"
    scene.view_settings.exposure = -0.28
    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES

    hdri = lib.ASSETS_ROOT / "polyhaven" / "hdris" / "photo_studio_loft_hall" / "photo_studio_loft_hall_2k.exr"
    lib.setup_hdri_world(scene, hdri, strength=0.22, rotation_deg=34.0, bg_tint=(0.007, 0.010, 0.015))

    acg = lib.ASSETS_ROOT / "ambientcg"
    ph_tex = lib.ASSETS_ROOT / "polyhaven" / "textures"

    mats = {
        "obsidian_marble": lib.load_pbr_material("ObsidianSurveyBase", acg / "Marble016", scale=0.35, tint=(0.032, 0.037, 0.045), tint_mix=0.88, roughness_bias=0.04, normal_strength=0.18, coat_weight=0.35),
        "concrete": lib.load_pbr_material("BoardFormedConcrete", acg / "Concrete048", scale=0.42, tint=(0.40, 0.39, 0.37), tint_mix=0.50, roughness_bias=0.10, normal_strength=0.35),
        "travertine": lib.load_pbr_material("ArchitecturalTravertineV51", acg / "Travertine009", scale=0.45, tint=(0.68, 0.63, 0.56), tint_mix=0.45, roughness_bias=0.07, normal_strength=0.28),
        "walnut": lib.load_pbr_material("SmokedWalnut", ph_tex / "walnut_veneer_02", scale=0.55, tint=(0.64, 0.52, 0.42), tint_mix=0.42, roughness_bias=0.05, normal_strength=0.25),
        "white_oak": lib.load_pbr_material("ArchitecturalWhiteOak", ph_tex / "white_oak_veneer", scale=0.55, tint=(0.80, 0.74, 0.65), tint_mix=0.32, roughness_bias=0.08, normal_strength=0.22),
        "brushed_titanium": lib.load_pbr_material("BrushedTitanium", acg / "Metal051A", scale=0.8, tint=(0.60, 0.64, 0.69), tint_mix=0.5, metallic_override=0.95, roughness_mult=0.65, normal_strength=0.22),
        "dark_steel": lib.load_pbr_material("BlackenedStructuralSteel", acg / "Metal009", scale=0.85, tint=(0.035, 0.040, 0.048), tint_mix=0.93, metallic_override=0.92, roughness_mult=0.68, normal_strength=0.20),
        "brass": lib.load_pbr_material("BrushedC360Brass", acg / "Metal009", scale=0.9, tint=(0.76, 0.54, 0.25), tint_mix=0.80, metallic_override=0.98, roughness_mult=0.52, normal_strength=0.20, anisotropic=0.35),
        "steel_chrome": lib.load_pbr_material("LappedGuideSteel", acg / "Metal034", scale=1.0, tint=(0.82, 0.85, 0.88), tint_mix=0.55, metallic_override=1.0, roughness_mult=0.36, normal_strength=0.10),
        "zinc_roof": lib.make_anodized_metal("StandingSeamZinc", (0.045, 0.051, 0.060), rough=0.30, metal=0.86, coat=0.14),
        "arrestor_crimson": lib.make_anodized_metal("ArrestorCrimsonV51", (0.38, 0.018, 0.014), rough=0.22, metal=0.90, coat=0.35),
        "clear_glazing": lib.make_ar_crystal("MuseumARGlazing", tint=(0.95, 0.98, 1.0), ior=1.52, roughness=0.010),
        "sapphire_datum": lib.make_optical_glass("DatumGlass", tint=(0.82, 0.92, 1.0), ior=1.50, roughness=0.020, coat=0.28, spec_level=0.45),
        "warm_led": lib.make_emissive_signal("WarmArchitecturalLED", color=(1.0, 0.72, 0.38), strength=2.6),
        "signal_crimson": lib.make_emissive_signal("PolicyHoldBeamV51", color=(0.78, 0.04, 0.025), strength=1.1),
        "rug_linen": lib.make_anodized_metal("WovenWoolRugV51", (0.24, 0.22, 0.19), rough=0.90, metal=0.0, coat=0.0),
    }

    lib.create_seamless_floor("StudioGround", acg / "Concrete048", scale=0.22, tint=(0.013, 0.016, 0.021), inner_r=8.5, outer_r=26.0, bg_rgb=(0.007, 0.010, 0.015))
    root = lib.pivot("TheSuspendedEstate_V52")

    stratum_01 = lib.pivot("Stratum_01_Foundation", parent=root)
    lib.create_box("SitePlinth_Marble", (10.2, 8.0, 0.16), (0, 0, 0.08), mats["obsidian_marble"], parent=stratum_01, bevel_w=0.018)
    for sx in (-4.65, 4.65):
        lib.create_box(f"SurveyInlay_X_{sx}", (0.04, 7.1, 0.018), (sx, 0, 0.162), mats["brass"], parent=stratum_01, bevel_w=0.002)
    for sy in (-3.55, 3.55):
        lib.create_box(f"SurveyInlay_Y_{sy}", (9.3, 0.04, 0.018), (0, sy, 0.162), mats["brass"], parent=stratum_01, bevel_w=0.002)

    lib.create_box("Foundation_Pad", (8.6, 6.4, 0.22), (0, 0, 0.27), mats["concrete"], parent=stratum_01, bevel_w=0.015)
    lib.create_box("EscrowTrench_Glass", (7.8, 0.24, 0.04), (0, -3.02, 0.38), mats["sapphire_datum"], parent=stratum_01, bevel_w=0.004)
    lib.create_box("EscrowTrench_Glow", (7.6, 0.06, 0.02), (0, -3.02, 0.365), mats["warm_led"], parent=stratum_01, bevel_w=0.002)

    for px in (-3.6, 0.0, 3.6):
        for py in (-2.5, 2.5):
            lib.create_box(f"FoundationPier_{px}_{py}", (0.48, 0.48, 0.44), (px, py, 0.56), mats["concrete"], parent=stratum_01, bevel_w=0.012)
            lib.create_box(f"PierCap_{px}_{py}", (0.40, 0.40, 0.04), (px, py, 0.79), mats["dark_steel"], parent=stratum_01, bevel_w=0.004)

    cables = []
    for cx in (-3.8, 3.8):
        for cy in (-2.6, 2.6):
            cables.append(v51.build_tension_cable(f"SuspensionCable_{cx}_{cy}", cx, cy, 0.80, 6.22, root, mats))

    stratum_02 = lib.pivot("Stratum_02_LivingVolume", loc=(0, 0, Z2_LIFTED), parent=root)
    lib.create_box("GroundSlab_Travertine", (8.6, 6.4, 0.26), (0, 0, 0.13), mats["travertine"], parent=stratum_02, bevel_w=0.014)
    v51.make_i_beam("GroundCantilever_F", 8.4, "X", (0, -2.95, -0.08), 0.18, 0.22, 0.024, 0.016, mats["dark_steel"], stratum_02)
    v51.make_i_beam("GroundCantilever_B", 8.4, "X", (0, 2.95, -0.08), 0.18, 0.22, 0.024, 0.016, mats["dark_steel"], stratum_02)
    lib.create_box("SlabUnderGlow_F", (7.6, 0.05, 0.02), (0, -2.85, -0.045), mats["warm_led"], parent=stratum_02, bevel_w=0.0)

    lib.create_box("CoreWall_RearConcrete", (8.2, 0.34, 2.95), (0, 2.85, 0.26 + 1.475), mats["concrete"], parent=stratum_02, bevel_w=0.012)
    lib.create_box("CoreWall_WalnutFeature", (4.8, 0.10, 2.82), (-1.4, 2.62, 0.26 + 1.41), mats["walnut"], parent=stratum_02, bevel_w=0.008)
    lib.create_box("CoreWall_LeftConcrete", (0.34, 5.8, 2.95), (-3.95, 0.0, 0.26 + 1.475), mats["concrete"], parent=stratum_02, bevel_w=0.012)
    lib.create_box("WalnutBrassReveal", (4.82, 0.04, 0.03), (-1.4, 2.57, 2.85), mats["brass"], parent=stratum_02, bevel_w=0.002)

    lib.create_box("CurtainGlass_Front", (7.8, 0.028, 2.85), (0.05, -2.92, 0.26 + 1.425), mats["clear_glazing"], parent=stratum_02, bevel_w=0.002, segs=1)
    lib.create_box("CurtainGlass_Right", (0.028, 5.7, 2.85), (3.98, 0.0, 0.26 + 1.425), mats["clear_glazing"], parent=stratum_02, bevel_w=0.002, segs=1)
    for mx in (-3.80, -1.20, 1.40, 3.96):
        lib.create_box(f"Mullion_F_{mx}", (0.065, 0.10, 2.92), (mx, -2.92, 0.26 + 1.46), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)
    for my in (-1.0, 1.0, 2.82):
        lib.create_box(f"Mullion_R_{my}", (0.10, 0.065, 2.92), (3.98, my, 0.26 + 1.46), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)
    lib.create_box("GlazeChannel_TopF", (7.95, 0.12, 0.08), (0.08, -2.92, 0.26 + 2.88), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)
    lib.create_box("GlazeChannel_TopR", (0.12, 5.85, 0.08), (3.98, 0.0, 0.26 + 2.88), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)

    stair_grp = lib.pivot("ArchitecturalStair", loc=(2.45, 1.95, 0.26), parent=stratum_02)
    lib.create_box("Stair_Spine", (3.2, 0.18, 0.16), (0.0, 0.25, 1.55), mats["dark_steel"], parent=stair_grp, bevel_w=0.006).rotation_euler.y = math.radians(-36)
    for step in range(11):
        t = step / 10.0
        lib.create_box(f"StairTread_{step:02d}", (0.34, 1.05, 0.065), (-1.25 + t * 2.55, 0.0, 0.24 + t * 2.55), mats["white_oak"], parent=stair_grp, bevel_w=0.005)
    lib.create_box("StairGlassRail", (2.8, 0.025, 0.95), (0.05, -0.52, 2.0), mats["clear_glazing"], parent=stair_grp, bevel_w=0.002, segs=1).rotation_euler.y = math.radians(-36)

    lib.create_box("LivingRug", (4.2, 3.2, 0.024), (-0.85, -0.35, 0.272), mats["rug_linen"], parent=stratum_02, bevel_w=0.006)
    floor_z = 0.284
    lib.import_gltf_model("sofa_02", "Interior_Sofa", loc=(-1.25, 0.55, floor_z), rot_deg=(0, 0, -90), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("modern_coffee_table_01", "Interior_CoffeeTable", loc=(-1.15, -0.75, floor_z), rot_deg=(0, 0, 90), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("mid_century_lounge_chair", "Interior_LoungeChair", loc=(0.85, -0.85, floor_z), rot_deg=(0, 0, 145), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("modern_wooden_cabinet", "Interior_Credenza", loc=(-1.45, 2.22, floor_z - 0.02), rot_deg=(0, 0, 0), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("potted_plant_01", "Interior_Plant", loc=(-3.25, -2.15, floor_z - 0.02), rot_deg=(0, 0, 25), scale=1.05, parent=stratum_02)
    lib.import_gltf_model("modern_ceiling_lamp_01", "Interior_PendantLamp", loc=(-1.15, -0.75, 2.02), rot_deg=(0, 0, 0), scale=1.0, parent=stratum_02)

    pendant_light = v51.add_studio_light("InteriorPendantGlow", (-1.15, -0.75, Z2_LIFTED + 2.18), (-1.15, -0.75, floor_z + Z2_LIFTED), energy=320, color=(1.0, 0.76, 0.44), size_x=0.70, size_y=0.70, spread_deg=135)
    wallwash_light = v51.add_studio_light("InteriorWallWash", (-1.45, 1.55, Z2_LIFTED + 2.65), (-1.45, 2.55, Z2_LIFTED + 1.2), energy=220, color=(1.0, 0.78, 0.48), size_x=3.8, size_y=0.4, spread_deg=95)

    stratum_03 = lib.pivot("Stratum_03_RoofAssembly", loc=(0, 0, Z3_LIFTED), parent=root)
    mezz = lib.pivot("FloatingMezzanine", loc=(1.35, 0.75, -0.95), parent=stratum_03)
    lib.create_box("Mezzanine_Deck", (4.6, 3.3, 0.16), (0, 0, 0), mats["travertine"], parent=mezz, bevel_w=0.010)
    lib.create_box("Mezzanine_SteelFascia", (4.66, 3.36, 0.06), (0, 0, -0.06), mats["dark_steel"], parent=mezz, bevel_w=0.005)
    lib.create_box("Mezzanine_RailF", (4.5, 0.03, 0.88), (0, -1.62, 0.52), mats["clear_glazing"], parent=mezz, bevel_w=0.002, segs=1)
    lib.create_box("Mezzanine_HandrailF", (4.56, 0.06, 0.035), (0, -1.62, 0.97), mats["brass"], parent=mezz, bevel_w=0.003)

    v51.make_i_beam("RoofBeam_Front", 9.2, "X", (0, -3.15, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    v51.make_i_beam("RoofBeam_Back", 9.2, "X", (0, 3.15, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    v51.make_i_beam("RoofBeam_Left", 6.4, "Y", (-4.40, 0, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    v51.make_i_beam("RoofBeam_Right", 6.4, "Y", (4.40, 0, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)

    for i in range(18):
        bx = -4.0 + i * 0.47
        if -1.4 < bx < 1.4:
            lib.create_box(f"SoffitSlat_F_{i}", (0.12, 1.95, 0.10), (bx, -2.02, 0.14), mats["white_oak"], parent=stratum_03, bevel_w=0.004)
            lib.create_box(f"SoffitSlat_B_{i}", (0.12, 1.95, 0.10), (bx, 2.02, 0.14), mats["white_oak"], parent=stratum_03, bevel_w=0.004)
        else:
            lib.create_box(f"SoffitSlat_{i}", (0.12, 6.0, 0.10), (bx, 0.0, 0.14), mats["white_oak"], parent=stratum_03, bevel_w=0.004)

    lib.create_box("RoofDeck_F", (9.6, 2.45, 0.22), (0, -2.28, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)
    lib.create_box("RoofDeck_B", (9.6, 2.45, 0.22), (0, 2.28, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)
    lib.create_box("RoofDeck_L", (3.35, 2.2, 0.22), (-3.125, 0, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)
    lib.create_box("RoofDeck_R", (3.35, 2.2, 0.22), (3.125, 0, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)

    for i in range(13):
        rx = -4.2 + i * 0.70
        if -1.35 < rx < 1.35:
            lib.create_box(f"SeamRib_F_{i}", (0.045, 2.42, 0.055), (rx, -2.28, 0.475), mats["brushed_titanium"], parent=stratum_03, bevel_w=0.003)
            lib.create_box(f"SeamRib_B_{i}", (0.045, 2.42, 0.055), (rx, 2.28, 0.475), mats["brushed_titanium"], parent=stratum_03, bevel_w=0.003)
        else:
            lib.create_box(f"SeamRib_{i}", (0.045, 6.95, 0.055), (rx, 0, 0.475), mats["brushed_titanium"], parent=stratum_03, bevel_w=0.003)

    lib.create_box("SkylightCurb_F", (3.0, 0.12, 0.28), (0, -1.06, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("SkylightCurb_B", (3.0, 0.12, 0.28), (0, 1.06, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("SkylightCurb_L", (0.12, 2.0, 0.28), (-1.44, 0, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("SkylightCurb_R", (0.12, 2.0, 0.28), (1.44, 0, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("Skylight_Glass", (2.82, 2.02, 0.03), (0, 0, 0.50), mats["clear_glazing"], parent=stratum_03, bevel_w=0.002, segs=1)

    v51.build_precision_arrestor("PolicyArrestor_Micrometer", (4.14, -3.10, 4.92), root, mats)

    v51.add_studio_light("StudioRakingKey", (-13.5, -11.0, 8.2), (0.0, 0.0, 2.8), energy=3400, color=(0.98, 0.94, 0.88), size_x=6.5, size_y=4.0, spread_deg=48, visible_glossy=True)
    v51.add_studio_light("StudioCoolRim", (11.5, 11.5, 9.5), (0.0, 0.0, 3.2), energy=4200, color=(0.70, 0.84, 1.0), size_x=8.5, size_y=3.2, spread_deg=72, visible_glossy=True)
    v51.add_studio_light("SkylightZenith", (0.0, -0.4, 14.5), (0.0, 0.0, 2.2), energy=1300, color=(0.95, 0.97, 1.0), size_x=4.0, size_y=4.0, spread_deg=55)
    arrestor_hi = v51.add_studio_light("ArrestorHighlight", (5.6, -4.9, 5.4), (4.14, -3.10, 4.92), energy=95, color=(1.0, 0.22, 0.16), size_x=0.9, size_y=0.8, spread_deg=50)

    z2_frames = [(1, Z2_REST), (34, Z2_REST), (82, Z2_LIFTED), (TOTAL_FRAMES, Z2_LIFTED)]
    z3_frames = [(1, Z3_REST), (34, Z3_REST), (82, Z3_LIFTED), (TOTAL_FRAMES, Z3_LIFTED)]

    for f, val in z2_frames:
        kf_attr(stratum_02, f, "location", val, index=2)
        pendant_light.location.z = val + 2.18
        wallwash_light.location.z = val + 2.65
        pendant_light.keyframe_insert(data_path="location", index=2, frame=f)
        wallwash_light.keyframe_insert(data_path="location", index=2, frame=f)

    for f, val in z3_frames:
        kf_attr(stratum_03, f, "location", val, index=2)

    clamp_bezier_handles(stratum_02)
    clamp_bezier_handles(stratum_03)
    clamp_bezier_handles(pendant_light)
    clamp_bezier_handles(wallwash_light)
    animate_cable_rig(cables, z3_frames)

    for light_obj, lo, hi in ((pendant_light, 35.0, 320.0), (wallwash_light, 20.0, 220.0)):
        for f, e in ((1, lo), (76, lo), (120, hi), (TOTAL_FRAMES, hi)):
            light_obj.data.energy = e
            light_obj.data.keyframe_insert(data_path="energy", frame=f)
        clamp_bezier_handles(light_obj.data)

    collar = bpy.data.objects.get("PolicyArrestor_Micrometer_CrimsonCollar")
    lock_gear = bpy.data.objects.get("PolicyArrestor_Micrometer_LockGear")
    bridge = bpy.data.objects.get("PolicyArrestor_Micrometer_ArrestorBridge")
    knob = bpy.data.objects.get("PolicyArrestor_Micrometer_MicrometerKnob")

    if collar:
        for f, z in ((1, 0.36), (120, 0.36), (152, 0.18), (TOTAL_FRAMES, 0.18)):
            kf_attr(collar, f, "location", z, index=2)
        clamp_bezier_handles(collar)
    if bridge:
        for f, z in ((1, 0.42), (120, 0.42), (152, 0.34), (TOTAL_FRAMES, 0.34)):
            kf_attr(bridge, f, "location", z, index=2)
        clamp_bezier_handles(bridge)
    if lock_gear:
        for f, z, rot in ((1, 0.46, 0.0), (120, 0.46, 0.0), (152, 0.28, -2.356), (TOTAL_FRAMES, 0.28, -2.356)):
            kf_attr(lock_gear, f, "location", z, index=2)
            kf_attr(lock_gear, f, "rotation_euler", rot, index=2)
        clamp_bezier_handles(lock_gear)
    if knob:
        for f, rot in ((1, 0.0), (120, 0.0), (152, -4.712), (TOTAL_FRAMES, -4.712)):
            kf_attr(knob, f, "rotation_euler", rot, index=2)
        clamp_bezier_handles(knob)

    for f, e in ((1, 35.0), (120, 45.0), (144, 110.0), (168, 95.0), (TOTAL_FRAMES, 95.0)):
        arrestor_hi.data.energy = e
        arrestor_hi.data.keyframe_insert(data_path="energy", frame=f)
    clamp_bezier_handles(arrestor_hi.data)

    animate_emission_strength("WarmArchitecturalLED", [(1, 0.55), (26, 2.85), (42, 2.20), (TOTAL_FRAMES, 2.60)])
    animate_emission_strength("PolicyHoldBeamV51", [(1, 0.08), (118, 0.12), (144, 1.45), (168, 1.10), (TOTAL_FRAMES, 1.10)])

    cam_desktop = create_motion_camera("CamMotionDesktop", desktop_camera_keyframes())
    cam_mobile = create_motion_camera("CamMotionMobile", mobile_camera_keyframes())
    scene.camera = cam_desktop
    return scene, cam_desktop, cam_mobile, gpu_info


def main():
    args = parse_args()
    scene, cam_desk, cam_mob, gpu_info = build_animated_scene(
        samples=args.samples,
        adaptive_threshold=args.adaptive_threshold,
        max_bounces=args.max_bounces,
    )
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100

    for check_frame in (1, 82, 144, 190, 216):
        scene.frame_set(check_frame)
        for cam in (cam_desk, cam_mob):
            res = blender_env.validate_scene_cameras(scene, cam)[0]
            if res["broken_constraints"]:
                raise RuntimeError(f"Camera {cam.name} broken at frame {check_frame}: {res['broken_constraints']}")
    scene.frame_set(1)

    blend_out = Path(args.blend_out).resolve()
    blend_out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_out), relative_remap=False, compress=True)
    print(f"V52_BLEND_BUILT: {blend_out} ({blend_out.stat().st_size} bytes) | GPU: {gpu_info['active_devices']}")


if __name__ == "__main__":
    main()
