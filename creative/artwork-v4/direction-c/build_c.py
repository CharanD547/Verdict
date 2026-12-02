"""Direction C: Optical Compliance Instrument — Apochromatic interferometer bench with interrupted beam pathway."""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ART_V4 = ROOT.parent
sys.path.insert(0, str(ART_V4))

import bpy
from mathutils import Vector
import lib_v4 as lib

TAU = math.tau


def build_optical_barrel(name, x_center, parent, mats):
    """Build a multi-stage Leica/Zeiss-grade stepped condenser & iris objective barrel along +X."""
    grp = lib.pivot(name, loc=(x_center, 0, 0.58), rot_deg=(0, 90, 0), parent=parent)
    # Crisp stepped cylindrical Leica-style lens barrel (sharp machined shoulders, no organic bulge)
    profile = [
        (0.32, -0.52),
        (0.35, -0.50),
        (0.35, -0.34),
        (0.38, -0.32),
        (0.38, -0.10),
        (0.345, -0.08),
        (0.345, 0.14),
        (0.37, 0.16),
        (0.37, 0.34),
        (0.335, 0.36),
        (0.335, 0.49),
        (0.28, 0.51),
        (0.25, 0.38),
        (0.25, -0.42),
        (0.29, -0.52),
    ]
    lib.create_lathe(f"{name}_Housing", profile, (0, 0, 0), mats["dark_steel"], parent=grp, segments=96)
    # Accent titanium focus collar + fine ribs
    lib.create_cylinder(f"{name}_TitaniumCollar", 0.375, 0.16, (0, 0, 0.25), mats["brushed_titanium"], parent=grp, verts=72, bevel_w=0.004)

    # Brushed brass focus ring & 36 fine knurled ribs
    lib.create_cylinder(f"{name}_BrassFocusRing", 0.386, 0.16, (0, 0, -0.19), mats["brass"], parent=grp, verts=72, bevel_w=0.004)
    for i in range(36):
        a = TAU * i / 36
        rib = lib.create_box(
            f"{name}_Knurl_{i:02d}",
            (0.012, 0.014, 0.145),
            (0.386 * math.cos(a), 0.386 * math.sin(a), -0.19),
            mats["dark_steel"],
            parent=grp,
            bevel_w=0.001,
        )
        rib.rotation_euler.z = a

    # Lapped steel front retaining flange + 48 aperture tick marks
    lib.create_cylinder(f"{name}_RetainerRing", 0.355, 0.04, (0, 0, 0.49), mats["steel_chrome"], parent=grp, verts=72, bevel_w=0.003)
    # 10 overlapping curved iris diaphragm blades inside bore
    for i in range(10):
        a = TAU * i / 10
        blade = lib.create_box(
            f"{name}_IrisBlade_{i:02d}",
            (0.20, 0.095, 0.008),
            (0.16 * math.cos(a), 0.16 * math.sin(a), 0.34 + i * 0.0015),
            mats["black_oxide"] if i % 2 == 0 else mats["dark_steel"],
            parent=grp,
            bevel_w=0.001,
        )
        blade.rotation_euler.z = a + 0.52

    # Coated convex objective lens element
    lib.create_lathe(
        f"{name}_ObjectiveLens",
        [
            (0.001, 0.44),
            (0.12, 0.435),
            (0.23, 0.415),
            (0.27, 0.39),
            (0.27, 0.35),
            (0.22, 0.335),
            (0.11, 0.325),
            (0.001, 0.322),
        ],
        (0, 0, 0),
        mats["coated_crown_glass"],
        parent=grp,
        segments=80,
    )
    # Support pedestal saddle clamping barrel to optical bench
    lib.create_box(f"{name}_Saddle", (0.76, 0.48, 0.24), (0, 0, -0.05), mats["dark_steel"], parent=parent, bevel_w=0.008)
    # Note: Saddle placed in world-parent below barrel
    bpy.data.objects[f"{name}_Saddle"].location = (x_center, 0, 0.22)
    return grp


def build_scene():
    scene, dev = lib.init_cycles_optix(samples=160, max_bounces=12, exposure=-0.15, look="AgX - High Contrast")
    print("Direction C Device:", dev)

    hdri = lib.ASSETS_ROOT / "polyhaven" / "hdris" / "studio_small_09" / "studio_small_09_2k.exr"
    lib.setup_hdri_world(scene, hdri, strength=0.45, rotation_deg=18.0, bg_tint=(0.007, 0.009, 0.013))

    acg = lib.ASSETS_ROOT / "ambientcg"

    mats = {
        "obsidian_marble": lib.load_pbr_material("OpticalBenchSlab", acg / "Marble016", scale=0.55, tint=(0.022, 0.026, 0.032), tint_mix=0.92, roughness_bias=0.02, normal_strength=0.15, coat_weight=0.45),
        "brushed_titanium": lib.load_pbr_material("BrushedTitanium", acg / "Metal051A", scale=1.4, tint=(0.58, 0.62, 0.67), tint_mix=0.52, metallic_override=0.96, roughness_mult=0.60, normal_strength=0.22),
        "dark_steel": lib.load_pbr_material("AnodizedOpticalSteel", acg / "Metal009", scale=1.5, tint=(0.038, 0.042, 0.050), tint_mix=0.94, metallic_override=0.92, roughness_mult=0.64, normal_strength=0.18),
        "brass": lib.load_pbr_material("PrecisionBrass", acg / "Metal009", scale=1.7, tint=(0.78, 0.56, 0.26), tint_mix=0.82, metallic_override=0.98, roughness_mult=0.50, normal_strength=0.20, anisotropic=0.35),
        "steel_chrome": lib.load_pbr_material("LappedSteel", acg / "Metal034", scale=2.0, tint=(0.84, 0.87, 0.90), tint_mix=0.58, metallic_override=1.0, roughness_mult=0.34, normal_strength=0.08),
        "black_oxide": lib.make_anodized_metal("BlackOxide", (0.015, 0.017, 0.021), rough=0.32, metal=0.88, coat=0.10),
        "vermilion_anodized": lib.make_anodized_metal("PolicyShutterVermilion", (0.72, 0.075, 0.045), rough=0.22, metal=0.88, coat=0.42),
        "coated_crown_glass": lib.make_optical_glass("ARCoatedCrownGlass", tint=(0.86, 0.96, 0.94), ior=1.52, roughness=0.004, coat=0.35),
        "bk7_prism": lib.make_optical_glass("BK7Beamsplitter", tint=(0.94, 0.97, 1.0), ior=1.517, roughness=0.003, coat=0.45),
        "sapphire_plate": lib.make_optical_glass("SapphireReticle", tint=(0.88, 0.94, 1.0), ior=1.77, roughness=0.008, coat=0.30),
        "beam_gold": lib.make_emissive_signal("CollimatedVerificationBeam", color=(1.0, 0.78, 0.42), strength=7.5),
        "beam_crimson": lib.make_emissive_signal("ArrestedCrimsonBeam", color=(0.98, 0.16, 0.08), strength=8.5),
    }

    lib.create_seamless_floor("LabTable", acg / "Concrete048", scale=0.42, tint=(0.012, 0.015, 0.020), inner_r=3.5, outer_r=12.0, bg_rgb=(0.007, 0.009, 0.013))

    root = lib.pivot("OpticalComplianceInstrument")

    # 1. Precision Damped Optical Rail Bed (X = -2.2 to +2.2, Y = 0)
    lib.create_box("OpticalBed_Marble", (4.80, 1.48, 0.09), (0, 0, 0.045), mats["obsidian_marble"], parent=root, bevel_w=0.012)
    lib.create_box("OpticalBed_DovetailRail", (4.40, 0.62, 0.06), (0, 0, 0.115), mats["dark_steel"], parent=root, bevel_w=0.008)
    for side in (-1, 1):
        lib.create_cylinder(f"BenchRail_{side}", 0.022, 4.35, (0, side * 0.26, 0.155), mats["steel_chrome"], parent=root, verts=32, bevel_w=0.002, rot_deg=(0, 90, 0))
    # Linear micrometer tick strip along front of rail
    for i in range(41):
        tx = -2.0 + i * 0.10
        major = (i % 5 == 0)
        lib.create_box(f"RailTick_{i:02d}", (0.006, 0.045 if major else 0.024, 0.006), (tx, -0.36, 0.093), mats["brass"] if major else mats["steel_chrome"], parent=root, bevel_w=0.001)

    # 2. Sub-Assembly 1: Condenser & Collimator Objective Barrel (Left: X = -1.45)
    build_optical_barrel("CollimatorBarrel", -1.45, root, mats)

    # 3. Sub-Assembly 2: Kinematic BK7 Beamsplitter Cube & Gimbal (Center-Left: X = -0.35)
    prism_mount = lib.pivot("BeamsplitterAssembly", loc=(-0.35, 0, 0.14), parent=root)
    lib.create_box("Prism_BaseCarriage", (0.58, 0.68, 0.08), (0, 0, 0.04), mats["brushed_titanium"], parent=prism_mount, bevel_w=0.007)
    lib.create_cylinder("Prism_RotaryStage", 0.24, 0.045, (0, 0, 0.095), mats["brass"], parent=prism_mount, verts=64, bevel_w=0.004)
    # Kinematic 3-column brass cradle around cube
    for a_deg in (45, 135, 225, 315):
        a = math.radians(a_deg)
        lib.create_cylinder(f"PrismPost_{a_deg}", 0.016, 0.56, (0.24 * math.cos(a), 0.24 * math.sin(a), 0.39), mats["brass"], parent=prism_mount, verts=24, bevel_w=0.002)
    # Chamfered BK7 optical glass cube rotated 45 deg
    cube = lib.create_box("BK7_BeamsplitterCube", (0.34, 0.34, 0.34), (0, 0, 0.44), mats["bk7_prism"], parent=prism_mount, bevel_w=0.012, segs=3)
    cube.rotation_euler.z = math.radians(45)
    # Top kinematic clamp plate
    lib.create_box("Prism_TopClamp", (0.38, 0.38, 0.028), (0, 0, 0.65), mats["dark_steel"], parent=prism_mount, bevel_w=0.005)
    lib.create_cylinder("Prism_MicrometerThumb", 0.042, 0.09, (0, 0, 0.70), mats["brass"], parent=prism_mount, verts=48, bevel_w=0.004)

    # 4. Sub-Assembly 3: Layered Sapphire Reticle Verification Plates (X = 0.28, 0.52, 0.76)
    for idx, rx in enumerate((0.28, 0.52, 0.76)):
        plate_grp = lib.pivot(f"ReticleStage_{idx+1}", loc=(rx, 0, 0.14), parent=root)
        lib.create_box(f"ReticleForkBase_{idx}", (0.09, 0.62, 0.06), (0, 0, 0.03), mats["dark_steel"], parent=plate_grp, bevel_w=0.005)
        for sy in (-0.25, 0.25):
            lib.create_box(f"ReticleArm_{idx}_{sy}", (0.055, 0.05, 0.54), (0, sy, 0.33), mats["brushed_titanium"], parent=plate_grp, bevel_w=0.004)
        # Parallel chamfered sapphire verification plate
        lib.create_box(f"SapphirePlate_{idx+1}", (0.024, 0.44, 0.48), (0, 0, 0.44), mats["sapphire_plate"], parent=plate_grp, bevel_w=0.004, segs=2)
        # Subtle brass witness reticle ring etched on each plate perimeter
        lib.create_cylinder(f"ReticleRing_{idx+1}", 0.16, 0.028, (0, 0, 0.44), mats["brass"], parent=plate_grp, verts=64, bevel_w=0.002, rot_deg=(0, 90, 0))
        # Hollow center of ring by scaling a small dark ring? Better: make reticle ring thin outer rim!
        bpy.data.objects[f"ReticleRing_{idx+1}"].scale = (1.0, 0.12, 0.12)  # wait: replace with crisp corner target brackets instead of solid disc!
        bpy.data.objects.remove(bpy.data.objects[f"ReticleRing_{idx+1}"], do_unlink=True)
        for cz in (-0.14, 0.14):
            lib.create_box(f"ReticleBar_{idx}_{cz}", (0.030, 0.18, 0.012), (0, 0, 0.44 + cz), mats["brass"], parent=plate_grp, bevel_w=0.002)

    # 5. Sub-Assembly 4: Interrupted Verification Pathway & Vermilion Policy Shutter (X = 1.04)
    shutter_grp = lib.pivot("PolicyShutterGate", loc=(1.04, 0, 0.14), parent=root)
    lib.create_box("Shutter_BaseCarriage", (0.18, 0.72, 0.09), (0, 0, 0.045), mats["dark_steel"], parent=shutter_grp, bevel_w=0.007)
    for sy in (-0.30, 0.30):
        lib.create_cylinder(f"ShutterGuideRod_{sy}", 0.020, 0.72, (0, sy, 0.42), mats["steel_chrome"], parent=shutter_grp, verts=32, bevel_w=0.002)
    # Raised anodized vermilion guillotine shutter blade physically arresting the optical beam!
    lib.create_box("Shutter_VermilionBlade", (0.048, 0.54, 0.38), (0, 0, 0.44), mats["vermilion_anodized"], parent=shutter_grp, bevel_w=0.007)
    lib.create_box("Shutter_BrassCrown", (0.075, 0.64, 0.065), (0, 0, 0.65), mats["brass"], parent=shutter_grp, bevel_w=0.005)
    # Vertical policy gap ring immediately behind shutter
    lib.create_box("Shutter_InterruptGlow", (0.012, 0.56, 0.016), (-0.028, 0, 0.44), mats["beam_crimson"], parent=shutter_grp, bevel_w=0.002)

    # 6. Sub-Assembly 5: Downstream Release Seal Receiver Objective (X = 1.68) — IN SHADOW / UNLIT!
    recv_grp = lib.pivot("ReleaseReceiver", loc=(1.68, 0, 0.14), parent=root)
    lib.create_box("Receiver_Base", (0.48, 0.64, 0.10), (0, 0, 0.05), mats["dark_steel"], parent=recv_grp, bevel_w=0.007)
    lib.create_lathe(
        "Receiver_Housing",
        [
            (0.28, -0.22),
            (0.30, -0.20),
            (0.30, 0.17),
            (0.26, 0.22),
            (0.20, 0.22),
            (0.20, -0.22),
        ],
        (0, 0, 0.44),
        mats["brushed_titanium"],
        parent=recv_grp,
        segments=80,
    )
    rh_obj = bpy.data.objects["Receiver_Housing"]
    rh_obj.rotation_euler.y = math.radians(90)
    lib.add_bevel(rh_obj, 0.006, 3)
    lib.create_cylinder("Receiver_TargetLens", 0.20, 0.035, (-0.18, 0, 0.44), mats["sapphire_plate"], parent=recv_grp, verts=64, bevel_w=0.004, rot_deg=(0, 90, 0))

    # 7. The Collimated Verification Beam (from Collimator -0.95 through Prism & 3 Reticle Plates, STOPPING AT X = 1.01!)
    lib.create_cylinder(
        "OpticalBeam_Active",
        radius=0.009,
        depth=1.74,
        loc=(-0.08, 0, 0.58),
        mat=mats["beam_gold"],
        parent=root,
        verts=24,
        bevel_w=0.0,
        rot_deg=(0, 90, 0),
    )
    # Refracted secondary branch beam deflected cleanly through the BK7 cube
    lib.create_cylinder(
        "OpticalBeam_Refracted",
        radius=0.007,
        depth=0.52,
        loc=(-0.35, -0.26, 0.58),
        mat=mats["beam_gold"],
        parent=root,
        verts=24,
        bevel_w=0.0,
        rot_deg=(90, 0, 0),
    )
    # Interrupted red beam segment right before the Policy Shutter (X = 0.78 to 1.01) + impact spot on shutter!
    lib.create_cylinder(
        "OpticalBeam_Interrupted",
        radius=0.011,
        depth=0.22,
        loc=(0.89, 0, 0.58),
        mat=mats["beam_crimson"],
        parent=root,
        verts=24,
        bevel_w=0.0,
        rot_deg=(0, 90, 0),
    )
    lib.create_cylinder(
        "Shutter_ImpactSpot",
        radius=0.032,
        depth=0.008,
        loc=(1.012, 0, 0.58),
        mat=mats["beam_crimson"],
        parent=root,
        verts=32,
        bevel_w=0.002,
        rot_deg=(0, 90, 0),
    )

    # Dramatic Darkroom Optical Studio Lighting
    lib.add_area_light("KeyOverheadRaking", (-1.8, -3.5, 3.8), (0.1, 0.0, 0.50), energy=480, color=(0.98, 0.94, 0.88), size_x=4.2, size_y=1.4, spread_deg=65)
    lib.add_area_light("CoolBackRim", (1.6, 4.0, 2.4), (0.0, 0.0, 0.50), energy=620, color=(0.70, 0.84, 1.0), size_x=5.2, size_y=0.9, spread_deg=68)
    lib.add_area_light("ShutterCrimsonRim", (1.2, -1.5, 1.1), (1.04, 0.0, 0.55), energy=75, color=(1.0, 0.24, 0.14), size_x=0.8, size_y=0.6, spread_deg=60)

    focus_pt = lib.pivot("FocusAnchor", loc=(0.45, 0.0, 0.55))

    # Desktop Camera (full bench end-to-end shifted cleanly below upper-left editorial copy)
    cam_desk, _ = lib.add_camera(
        "CamDesktop",
        loc=(0.25, -6.75, 2.45),
        target=(0.05, 0.0, 0.50),
        lens_mm=44.0,
        fstop=5.0,
        focus_obj=focus_pt,
        shift_x=-0.03,
        shift_y=0.09,
    )

    # Mobile Camera (diagonal 3/4 portrait composition showing entire bench end-to-end without clipping)
    cam_mob, _ = lib.add_camera(
        "CamMobile",
        loc=(4.15, -8.85, 3.65),
        target=(0.05, 0.0, 0.45),
        lens_mm=34.0,
        fstop=5.6,
        focus_obj=focus_pt,
        shift_x=0.0,
        shift_y=0.02,
    )

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "optical-compliance.blend"))

    lib.render_still(scene, cam_desk, ROOT / "hero-desktop-clean.png", 2880, 1800, samples=160)
    lib.render_still(scene, cam_mob, ROOT / "hero-mobile-clean.png", 780, 1688, samples=160)
    print("Direction C renders complete.")


if __name__ == "__main__":
    build_scene()
