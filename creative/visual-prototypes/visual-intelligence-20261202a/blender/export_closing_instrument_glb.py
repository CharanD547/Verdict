"""Blender Cycles OptiX Builder & GLB Exporter — The Convergent Compliance Instrument.

Reuses project-local PBR/studio materials (`artwork-v4/lib_v4.py`, `artwork-v5.1/direction-b/build_v51.py`)
to construct a named, beveled multi-assembly closing instrument with baked 2K maps, Cycles OptiX hero/storyboard
stills, and multi-clip animated GLB export for real-time Three.js integration.

Usage (from host PowerShell with Blender installed):
  blender --background --factory-startup --python-exit-code 1 ^
    --python blender/export_closing_instrument_glb.py -- --mode all
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MORTGAGE_ROOT = ROOT.parent.parent
ART_V4 = MORTGAGE_ROOT / "artwork-v4"
if str(ART_V4) not in sys.path:
    sys.path.insert(0, str(ART_V4))

import bpy  # type: ignore
import lib_v4 as lib  # type: ignore

FPS = 24
TOTAL_FRAMES = 192  # 8.0 seconds across 4 continuous beats


def parse_args():
    raw = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Export Closing Instrument GLB + Cycles OptiX stills")
    p.add_argument("--mode", choices=("all", "glb-only", "stills-only"), default="all")
    p.add_argument("--samples", type=int, default=128)
    return p.parse_args(raw)


def clamp_bezier(obj, data_path=None):
    ad = getattr(obj, "animation_data", None)
    if not ad or not ad.action:
        return
    for fc in ad.action.fcurves:
        if data_path and fc.data_path != data_path:
            continue
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()


def build_evidence_pod(name: str, angle_deg: float, root, mats: dict) -> tuple:
    """Machined radial carriage sliding along twin lapped chrome shafts."""
    pod_track = lib.pivot(name + "_Track", rot_deg=(0, 0, angle_deg), parent=root)
    # Guide rails mounted radially to plinth
    for dy in (-0.36, 0.36):
        lib.create_cylinder(f"{name}_Rail_{dy:+.2f}", 0.022, 3.2, (2.6, dy, 0.36), mats["steel_chrome"], parent=pod_track, verts=28, bevel_w=0.002).rotation_euler.y = math.radians(90)
    lib.create_cylinder(f"{name}_LeadScrew", 0.030, 3.3, (2.6, 0.0, 0.36), mats["brass"], parent=pod_track, verts=32, bevel_w=0.002).rotation_euler.y = math.radians(90)
    lib.create_box(f"{name}_EndStop", (0.18, 0.96, 0.28), (4.25, 0.0, 0.34), mats["dark_steel"], parent=pod_track, bevel_w=0.008)

    carriage = lib.pivot(name, loc=(3.20, 0.0, 0.40), parent=pod_track)
    lib.create_box(name + "_Chassis", (1.35, 0.88, 0.22), (0, 0, 0), mats["brushed_titanium"], parent=carriage, bevel_w=0.012)
    lib.create_box(name + "_BrassTrim", (1.28, 0.80, 0.04), (0, 0, 0.12), mats["brass"], parent=carriage, bevel_w=0.004)
    lib.create_box(name + "_SapphireWafer", (0.95, 0.56, 0.03), (-0.06, 0, 0.155), mats["sapphire_datum"], parent=carriage, bevel_w=0.004)
    lib.create_box(name + "_DatumLed", (0.82, 0.04, 0.015), (-0.06, 0, 0.145), mats["warm_led"], parent=carriage, bevel_w=0.001)
    return pod_track, carriage


def build_closing_instrument():
    scene, dev = lib.init_cycles_optix(samples=128, max_bounces=10, exposure=-0.22, look="AgX - High Contrast")
    print("Closing Instrument Render Device:", dev)
    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    scene.render.fps = FPS

    hdri = lib.ASSETS_ROOT / "polyhaven" / "hdris" / "photo_studio_loft_hall" / "photo_studio_loft_hall_2k.exr"
    lib.setup_hdri_world(scene, hdri, strength=0.22, rotation_deg=32.0, bg_tint=(0.007, 0.010, 0.015))

    acg = lib.ASSETS_ROOT / "ambientcg"
    mats = {
        "obsidian_marble": lib.load_pbr_material("ObsidianDatumBase", acg / "Marble016", scale=0.35, tint=(0.032, 0.037, 0.045), tint_mix=0.88, roughness_bias=0.04, normal_strength=0.18, coat_weight=0.35),
        "dark_steel": lib.load_pbr_material("BlackenedSteelV52", acg / "Metal009", scale=0.85, tint=(0.035, 0.040, 0.048), tint_mix=0.93, metallic_override=0.92, roughness_mult=0.68, normal_strength=0.20),
        "brushed_titanium": lib.load_pbr_material("BrushedTitaniumV52", acg / "Metal051A", scale=0.8, tint=(0.60, 0.64, 0.69), tint_mix=0.5, metallic_override=0.95, roughness_mult=0.62, normal_strength=0.22),
        "brass": lib.load_pbr_material("BrushedC360Brass", acg / "Metal009", scale=0.9, tint=(0.76, 0.54, 0.25), tint_mix=0.80, metallic_override=0.98, roughness_mult=0.48, normal_strength=0.20, anisotropic=0.35),
        "steel_chrome": lib.load_pbr_material("LappedGuideSteel", acg / "Metal034", scale=1.0, tint=(0.82, 0.85, 0.88), tint_mix=0.55, metallic_override=1.0, roughness_mult=0.34, normal_strength=0.10),
        "arrestor_crimson": lib.make_anodized_metal("ArrestorCrimsonCalibrated", (0.38, 0.018, 0.014), rough=0.22, metal=0.90, coat=0.35),
        "sapphire_datum": lib.make_optical_glass("SapphireOptic", tint=(0.82, 0.92, 1.0), ior=1.50, roughness=0.018, coat=0.28, spec_level=0.45),
        "warm_led": lib.make_emissive_signal("DatumWarmLED", color=(1.0, 0.72, 0.38), strength=2.2),
        "signal_crimson": lib.make_emissive_signal("ArrestorHoldWafer", color=(0.78, 0.04, 0.025), strength=1.15),
    }

    lib.create_seamless_floor("StudioGround", acg / "Concrete048", scale=0.22, tint=(0.013, 0.016, 0.021), inner_r=7.0, outer_r=26.0, bg_rgb=(0.007, 0.010, 0.015))
    root = lib.pivot("Root_ClosingInstrument")

    # 1. Plinth + Central Compliance Arbiter Turret
    plinth = lib.pivot("Base_DatumPlinth", parent=root)
    lib.create_cylinder("Plinth_OuterMarble", 2.35, 0.22, (0, 0, 0.11), mats["obsidian_marble"], parent=plinth, verts=64, bevel_w=0.015)
    lib.create_lathe("Ring_ArbiterAperture", [(1.02, -0.10), (1.42, -0.10), (1.42, 0.14), (1.18, 0.18), (1.02, 0.14)], (0, 0, 0.34), mats["brushed_titanium"], parent=root, segments=72)
    gear = lib.create_gear("Gear_ToleranceIndex", 32, 0.38, 0.92, 1.04, 0.14, (0, 0, 0.34), mats["brass"], parent=root, bevel_w=0.004)

    # 2. Three Radial Evidence Pods (Lender 145 deg, Title 180 deg, Hazard 215 deg)
    _, pod_lender = build_evidence_pod("Pod_01_LenderCD", 140.0, root, mats)
    _, pod_title = build_evidence_pod("Pod_02_TitleEscrow", 180.0, root, mats)
    _, pod_hazard = build_evidence_pod("Pod_03_HazardIns", 220.0, root, mats)

    # 3. Calibrated Policy Arrestor Bridge + Optical Stop Bar (Proud right-front quadrant at 325 deg)
    arrestor_grp = lib.pivot("Gate_PolicyArrestorAssembly", loc=(1.55, -0.82, 0.26), rot_deg=(0, 0, -28.0), parent=root)
    lib.create_box("Arrestor_Cradle", (0.58, 0.58, 0.14), (0, 0, 0.07), mats["dark_steel"], parent=arrestor_grp, bevel_w=0.008)
    for dy in (-0.18, 0.18):
        lib.create_cylinder(f"Arrestor_Rod_{dy:+.2f}", 0.022, 0.95, (0, dy, 0.52), mats["steel_chrome"], parent=arrestor_grp, verts=28, bevel_w=0.002)
    arrestor_bar = lib.pivot("Bar_PolicyArrestor", loc=(0, 0, 0.78), parent=arrestor_grp)
    lib.create_box("Arrestor_CrimsonCaliper", (0.54, 0.72, 0.13), (0, 0, 0), mats["arrestor_crimson"], parent=arrestor_bar, bevel_w=0.010)
    lib.create_box("Wafer_OpticalStop", (0.56, 0.04, 0.022), (0, -0.34, -0.09), mats["signal_crimson"], parent=arrestor_bar, bevel_w=0.003)

    # 4. Separate Independent Human Authorization Chamber + Severed Funding Deadbolt (15 deg)
    gate_track = lib.pivot("Chamber_HumanGate", rot_deg=(0, 0, -28.0), parent=root)
    lib.create_box("HumanGate_Housing", (1.10, 0.96, 0.24), (2.75, 0, 0.34), mats["dark_steel"], parent=gate_track, bevel_w=0.010)
    lib.create_cylinder("HumanGate_KeyCam", 0.24, 0.12, (2.75, 0, 0.48), mats["brass"], parent=gate_track, verts=48, bevel_w=0.006)
    # Physical air-gap deadbolt (never reaches closed state)
    lib.create_box("Deadbolt_FundingLock", (0.85, 0.80, 0.18), (4.45, 0, 0.30), mats["dark_steel"], parent=gate_track, bevel_w=0.008)

    # Studio 3-point lighting (all planes hidden from camera to avoid white rectangles)
    for name, loc, tgt, energy, col, sx, sy, spr in [
        ("Key_WarmRaking", (-9.5, -8.5, 6.2), (0.2, 0.0, 0.4), 2600, (0.98, 0.93, 0.86), 5.5, 3.2, 46),
        ("Rim_CoolSteel", (8.5, 8.2, 7.0), (0.0, 0.0, 0.4), 3200, (0.72, 0.85, 1.0), 6.5, 2.8, 65),
        ("Zenith_Ambient", (0.0, -0.5, 11.0), (0.0, 0.0, 0.3), 1100, (0.95, 0.97, 1.0), 4.0, 4.0, 58),
    ]:
        lobj = lib.add_area_light(name, loc, tgt, energy=energy, color=col, size_x=sx, size_y=sy, spread_deg=spr)
        lobj.visible_camera = False

    # Keyframed 4-Beat Choreography (1..192 @ 24fps = 8.0s)
    # Beat 1 (1..52): 3 Radial pods converge from X=3.45 -> X=2.25
    for pod in (pod_lender, pod_title, pod_hazard):
        for f, xval in ((1, 3.45), (52, 2.25), (TOTAL_FRAMES, 2.25)):
            pod.location.x = xval
            pod.keyframe_insert(data_path="location", index=0, frame=f)
        clamp_bezier(pod)

    # Beat 2 (53..106): Brass tolerance gear rotates -42 deg indexing discrepancies
    for f, rot in ((1, 0.0), (52, 0.0), (106, math.radians(-42.0)), (TOTAL_FRAMES, math.radians(-42.0))):
        gear.rotation_euler.z = rot
        gear.keyframe_insert(data_path="rotation_euler", index=2, frame=f)
    clamp_bezier(gear)

    # Beat 3 (107..150): PolicyArrestor Bar drops from Z=0.78 -> Z=0.38 cleanly locking mechanism
    for f, zval in ((1, 0.78), (106, 0.78), (150, 0.38), (TOTAL_FRAMES, 0.38)):
        arrestor_bar.location.z = zval
        arrestor_bar.keyframe_insert(data_path="location", index=2, frame=f)
    clamp_bezier(arrestor_bar)

    focus_anchor = lib.pivot("Focus_Arbiter", loc=(0.4, -0.2, 0.42))
    cam_desk, _ = lib.add_camera("CamDesktop", loc=(6.8, -8.4, 5.2), target=(0.2, -0.1, 0.35), lens_mm=48.0, fstop=4.5, focus_obj=focus_anchor, shift_x=-0.16, shift_y=0.0)
    cam_mob, _ = lib.add_camera("CamMobile", loc=(7.6, -9.8, 6.2), target=(0.2, -0.1, 0.35), lens_mm=42.0, fstop=5.6, focus_obj=focus_anchor, shift_x=0.0, shift_y=0.0)
    scene.camera = cam_desk
    return scene, cam_desk, cam_mob, dev


def main():
    args = parse_args()
    scene, cam_desk, cam_mob, dev = build_closing_instrument()

    blend_path = ROOT / "blender" / "closing-instrument-v6.blend"
    blend_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.file.pack_all()
    lib.link_bundled_images(blend_path)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), relative_remap=False, compress=True)

    if args.mode in ("all", "glb-only"):
        glb_path = ROOT / "assets" / "closing-instrument.glb"
        glb_path.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=str(glb_path),
            export_format="GLB",
            export_animations=True,
            export_frame_range=True,
            export_apply=False,
        )
        print(f"Exported GLB: {glb_path}")

    if args.mode in ("all", "stills-only"):
        out_dir = ROOT / "renders"
        out_dir.mkdir(parents=True, exist_ok=True)
        for frame_num, tag in ((1, "storyboard-01-converge-start"), (52, "storyboard-02-converged"), (106, "storyboard-03-index-check"), (150, "storyboard-04-arrestor-locked")):
            scene.frame_set(frame_num)
            lib.render_still(scene, cam_desk, out_dir / f"{tag}.png", 1440, 900, samples=args.samples)
        scene.frame_set(150)
        lib.render_still(scene, cam_desk, out_dir / "1440x900-hero.png", 1440, 900, samples=args.samples)
        lib.render_still(scene, cam_mob, out_dir / "390x844-hero.png", 780, 1688, samples=args.samples)

    meta = {"device": dev, "fps": FPS, "total_frames": TOTAL_FRAMES, "mode": args.mode}
    (ROOT / "blender" / "export-manifest.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
