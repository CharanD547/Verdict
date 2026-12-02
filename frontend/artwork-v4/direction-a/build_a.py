"""Direction A: Precision Closing Engine V4 — Dramatic low-key horological escrow chronometer."""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ART_V4 = ROOT.parent
sys.path.insert(0, str(ART_V4))

import bpy
import bmesh
from mathutils import Vector
import lib_v4 as lib

TAU = math.tau


def build_fastener(name, loc, radius, parent, mat_head, mat_slot):
    grp = lib.pivot(name, loc=loc, parent=parent)
    lib.create_lathe(
        name + "_Cap",
        [
            (radius * 0.72, -0.014),
            (radius * 1.0, -0.008),
            (radius * 1.0, 0.006),
            (radius * 0.80, 0.016),
            (radius * 0.35, 0.016),
            (radius * 0.35, 0.004),
            (0.001, 0.004),
        ],
        (0, 0, 0),
        mat_head,
        parent=grp,
        segments=40,
    )
    lib.create_box(name + "_Slot", (radius * 0.9, radius * 0.18, 0.008), (0, 0, 0.013), mat_slot, parent=grp, bevel_w=0.001)
    return grp


def create_chamfered_wing(name, r_in, r_out, a_start_deg, a_end_deg, z_bot, z_top, mat, parent, bevel_w=0.008):
    """Create a precision milled annular sector wing between arms."""
    n = 28
    a0, a1 = math.radians(a_start_deg), math.radians(a_end_deg)
    verts = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        verts.append((r_in * math.cos(a), r_in * math.sin(a), z_bot))
        verts.append((r_out * math.cos(a), r_out * math.sin(a), z_bot))
        verts.append((r_out * math.cos(a), r_out * math.sin(a), z_top))
        verts.append((r_in * math.cos(a), r_in * math.sin(a), z_top))
    faces = [(3, 2, 1, 0), (n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 3)]
    for i in range(n):
        for j in range(4):
            jn = (j + 1) % 4
            faces.append((i * 4 + j, (i + 1) * 4 + j, (i + 1) * 4 + jn, i * 4 + jn))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(mat)
    lib.add_bevel(obj, bevel_w, 3)
    return obj


def build_arm(name, angle_deg, radial_offset, engaged, parent, mats):
    """Build a precision micrometer verification carriage + dual guide rails."""
    arm_root = lib.pivot(name, rot_deg=(0, 0, angle_deg), parent=parent)

    # Heavy forged structural outrigger cradle beneath rails
    lib.create_box(f"{name}_Outrigger", (1.02, 0.42, 0.055), (1.16, 0.0, 0.082), mats["dark_titanium"], parent=arm_root, bevel_w=0.008)
    lib.create_box(f"{name}_OutriggerChannel", (0.94, 0.22, 0.025), (1.16, 0.0, 0.105), mats["black_oxide"], parent=arm_root, bevel_w=0.003)

    # Dual ground steel guide rails fixed to outrigger (r = 0.72 .. 1.64)
    for side in (-1, 1):
        lib.create_cylinder(
            f"{name}_Rail_{side}",
            radius=0.017,
            depth=0.92,
            loc=(1.18, side * 0.155, 0.152),
            mat=mats["steel_chrome"],
            parent=arm_root,
            verts=36,
            bevel_w=0.002,
            rot_deg=(0, 90, 0),
        )
        for rx in (0.74, 1.62):
            lib.create_box(
                f"{name}_Stanchion_{side}_{rx}",
                (0.058, 0.058, 0.105),
                (rx, side * 0.155, 0.125),
                mats["dark_titanium"],
                parent=arm_root,
                bevel_w=0.005,
            )
            build_fastener(f"{name}_StanchScrew_{side}_{rx}", (rx, side * 0.155, 0.180), 0.015, arm_root, mats["brass"], mats["black_oxide"])

    # Sliding carriage body
    carriage = lib.pivot(f"{name}_Carriage", loc=(radial_offset, 0, 0), parent=arm_root)

    # Main CNC-milled titanium sled
    lib.create_box(f"{name}_SledBase", (0.56, 0.37, 0.064), (0.0, 0.0, 0.148), mats["brushed_titanium"], parent=carriage, bevel_w=0.007, segs=3)
    # Recessed dark anodized pocket
    lib.create_box(f"{name}_Pocket", (0.44, 0.25, 0.028), (-0.01, 0.0, 0.176), mats["black_oxide"], parent=carriage, bevel_w=0.004)
    # Brushed brass caliper yoke
    lib.create_box(f"{name}_BrassYoke", (0.34, 0.29, 0.026), (0.04, 0.0, 0.192), mats["brass"], parent=carriage, bevel_w=0.005)
    # Optical crystal inspection prism
    lib.create_box(
        f"{name}_CrystalWindow",
        (0.31, 0.105, 0.026),
        (-0.02, 0.0, 0.204),
        mats["sapphire"] if engaged else mats["ruby_glass"],
        parent=carriage,
        bevel_w=0.005,
    )
    # Knurled brass micrometer barrel at rear
    lib.create_cylinder(
        f"{name}_Micrometer",
        radius=0.046,
        depth=0.22,
        loc=(0.31, 0.0, 0.170),
        mat=mats["brass"],
        parent=carriage,
        verts=48,
        bevel_w=0.004,
        rot_deg=(0, 90, 0),
    )
    for k in range(18):
        ka = TAU * k / 18
        lib.create_box(
            f"{name}_Knurl_{k}",
            (0.11, 0.008, 0.008),
            (0.32, 0.047 * math.cos(ka), 0.170 + 0.047 * math.sin(ka)),
            mats["dark_titanium"],
            parent=carriage,
            bevel_w=0.001,
        )

    # Forward locking tongue
    tongue_mat = mats["brass"] if engaged else mats["vermilion_anodized"]
    lib.create_box(f"{name}_Tongue", (0.21, 0.074, 0.026), (-0.33, 0.0, 0.162), tongue_mat, parent=carriage, bevel_w=0.004)
    # Witness hairline inlay
    lib.create_box(
        f"{name}_WitnessLine",
        (0.42, 0.011, 0.008),
        (-0.12, 0.0, 0.216),
        mats["steel_chrome"] if engaged else mats["signal_crimson"],
        parent=carriage,
        bevel_w=0.002,
    )

    for sx in (-0.22, 0.22):
        for sy in (-0.14, 0.14):
            build_fastener(f"{name}_Bolt_{sx}_{sy}", (sx, sy, 0.182), 0.014, carriage, mats["steel_chrome"], mats["black_oxide"])

    # If arrested (Arm 4), precision mechanical stop-pawl + coiled return spring + crimson policy gate
    if not engaged:
        gate = lib.pivot(f"{name}_StopGate", loc=(0.71, 0.0, 0.0), parent=arm_root)
        lib.create_box(f"{name}_GateBase", (0.10, 0.28, 0.09), (0.0, 0.0, 0.12), mats["dark_titanium"], parent=gate, bevel_w=0.006)
        lib.create_box(f"{name}_StopBlock", (0.048, 0.16, 0.125), (0.0, 0.0, 0.195), mats["vermilion_anodized"], parent=gate, bevel_w=0.005)
        # Fine optical sensor beam interrupting the path
        lib.create_box(f"{name}_PolicyLaser", (0.008, 0.19, 0.010), (-0.026, 0.0, 0.225), mats["signal_crimson"], parent=gate, bevel_w=0.001)
        for sy in (-0.105, 0.105):
            lib.create_cylinder(f"{name}_StopPin_{sy}", 0.018, 0.17, (0.0, sy, 0.185), mats["brass"], parent=gate, verts=32, bevel_w=0.003)

    return arm_root


def build_scene():
    scene, dev = lib.init_cycles_optix(samples=160, max_bounces=10, exposure=-0.25, look="AgX - High Contrast")
    print("Direction A Device:", dev)

    hdri = lib.ASSETS_ROOT / "polyhaven" / "hdris" / "monochrome_studio_01" / "monochrome_studio_01_2k.exr"
    lib.setup_hdri_world(scene, hdri, strength=0.45, rotation_deg=42.0, bg_tint=(0.008, 0.010, 0.014))

    acg = lib.ASSETS_ROOT / "ambientcg"
    ph_tex = lib.ASSETS_ROOT / "polyhaven" / "textures"

    mats = {
        "obsidian_marble": lib.load_pbr_material("ObsidianMarblePlinth", acg / "Marble016", scale=0.65, tint=(0.025, 0.029, 0.036), tint_mix=0.92, roughness_bias=0.02, normal_strength=0.16, coat_weight=0.45),
        "brushed_titanium": lib.load_pbr_material("CircularBrushedTitanium", acg / "Metal051A", scale=1.5, tint=(0.56, 0.60, 0.65), tint_mix=0.55, metallic_override=0.96, roughness_mult=0.62, normal_strength=0.25, anisotropic=0.48),
        "dark_titanium": lib.load_pbr_material("DarkGunmetalTitanium", acg / "Metal009", scale=1.6, tint=(0.045, 0.052, 0.062), tint_mix=0.94, metallic_override=0.92, roughness_mult=0.65, normal_strength=0.20),
        "brass": lib.load_pbr_material("BrushedC360Brass", acg / "Metal009", scale=1.8, tint=(0.76, 0.54, 0.25), tint_mix=0.82, metallic_override=0.98, roughness_mult=0.52, normal_strength=0.22, anisotropic=0.40),
        "steel_chrome": lib.load_pbr_material("LappedSteel", acg / "Metal034", scale=2.0, tint=(0.82, 0.85, 0.88), tint_mix=0.60, metallic_override=1.0, roughness_mult=0.36, normal_strength=0.10),
        "black_oxide": lib.make_anodized_metal("BlackOxide", (0.016, 0.018, 0.023), rough=0.30, metal=0.88, coat=0.15),
        "vermilion_anodized": lib.make_anodized_metal("VermilionAnodized", (0.68, 0.075, 0.048), rough=0.22, metal=0.88, coat=0.40),
        "sapphire": lib.make_ar_crystal("SapphireCrystal", tint=(0.94, 0.98, 1.0), ior=1.77, roughness=0.02),
        "ruby_glass": lib.make_optical_glass("RubyBearing", tint=(0.82, 0.09, 0.10), ior=1.77, roughness=0.015, coat=0.45),
        "signal_crimson": lib.make_emissive_signal("PolicyCrimsonLine", color=(0.95, 0.14, 0.07), strength=5.0),
    }

    lib.create_seamless_floor("StudioTable", acg / "Concrete048", scale=0.45, tint=(0.014, 0.017, 0.022), inner_r=3.2, outer_r=11.0, bg_rgb=(0.008, 0.010, 0.014))

    root = lib.pivot("ClosingEngineV4")

    # 1. Stepped architectural obsidian sub-base & skeletonized radial wings (replaces pancake circle!)
    lib.create_cylinder("Plinth_SubBase", 1.24, 0.055, (0, 0, 0.028), mats["obsidian_marble"], parent=root, verts=128, bevel_w=0.010)
    lib.create_cylinder("Chassis_CoreDeck", 0.96, 0.048, (0, 0, 0.068), mats["black_oxide"], parent=root, verts=128, bevel_w=0.008)

    # Four sculpted radial wings spanning between the 4 arm angles (160, 92, 34, -36)
    arm_angles = [160.0, 92.0, 34.0, -36.0]
    wing_spans = [(48, 78), (106, 146), (174, 310), (-22, 20)]
    for idx, (a0, a1) in enumerate(wing_spans):
        create_chamfered_wing(f"SkeletonWing_{idx}", 0.85, 1.48, a0, a1, 0.038, 0.088, mats["dark_titanium"], root, bevel_w=0.009)
        create_chamfered_wing(f"WingInlay_{idx}", 1.32, 1.40, a0 + 3, a1 - 3, 0.084, 0.098, mats["brass"], root, bevel_w=0.003)

    # Milled outer gimbal bezel with recessed inner well
    lib.create_lathe(
        "OuterGimbalBezel",
        [
            (0.65, 0.085),
            (0.86, 0.085),
            (0.88, 0.185),
            (0.78, 0.215),
            (0.69, 0.215),
            (0.67, 0.175),
            (0.67, 0.085),
        ],
        (0, 0, 0),
        mats["brushed_titanium"],
        parent=root,
        segments=128,
    )
    # Dark interior well floor so gold/steel gears contrast sharply!
    lib.create_cylinder("InnerWellFloor", 0.675, 0.025, (0, 0, 0.082), mats["black_oxide"], parent=root, verts=96, bevel_w=0.002)

    # 72 precision vernier index ticks
    for i in range(72):
        a = TAU * i / 72
        major = (i % 6 == 0)
        len_t = 0.056 if major else 0.030
        t_obj = lib.create_box(
            f"VernierTick_{i:02d}",
            (len_t, 0.008 if major else 0.0045, 0.008),
            (0.735 * math.cos(a), 0.735 * math.sin(a), 0.217),
            mats["brass"] if major else mats["steel_chrome"],
            parent=root,
            bevel_w=0.001,
        )
        t_obj.rotation_euler.z = a

    # 2. Internal Horological Gear Train
    lib.create_gear("MainRingGear", 54, 0.51, 0.585, 0.625, 0.036, (0, 0, 0.118), mats["brass"], parent=root)
    for k in range(3):
        a = math.radians(k * 120 + 25)
        gx, gy = 0.34 * math.cos(a), 0.34 * math.sin(a)
        lib.create_gear(f"PlanetaryGear_{k}", 24, 0.06, 0.155, 0.185, 0.032, (gx, gy, 0.125), mats["steel_chrome"], parent=root)
        lib.create_cylinder(f"PlanetaryAxle_{k}", 0.045, 0.052, (gx, gy, 0.132), mats["brass"], parent=root, verts=32, bevel_w=0.003)
        lib.create_cylinder(f"PlanetaryRuby_{k}", 0.024, 0.015, (gx, gy, 0.160), mats["ruby_glass"], parent=root, verts=24, bevel_w=0.002)

    # Central 12-spoke balance wheel (hollow chamfered annular rim so gears beneath stay 100% visible!)
    lib.create_gear("CentralPinion", 28, 0.08, 0.18, 0.21, 0.044, (0, 0, 0.148), mats["brass"], parent=root)
    lib.create_lathe(
        "BalanceRim",
        [
            (0.39, 0.165),
            (0.45, 0.165),
            (0.45, 0.188),
            (0.39, 0.188),
            (0.39, 0.165),
        ],
        (0, 0, 0),
        mats["brushed_titanium"],
        parent=root,
        segments=96,
    )
    for s in range(12):
        a = TAU * s / 12
        sp = lib.create_box(
            f"BalanceSpoke_{s:02d}",
            (0.38, 0.018, 0.020),
            (0.20 * math.cos(a), 0.20 * math.sin(a), 0.177),
            mats["brass"] if s % 2 == 0 else mats["steel_chrome"],
            parent=root,
            bevel_w=0.002,
        )
        sp.rotation_euler.z = a

    lib.create_box("EscapementBridge", (1.00, 0.13, 0.026), (0, 0, 0.206), mats["dark_titanium"], parent=root, bevel_w=0.006)
    lib.create_cylinder("CenterCap", 0.105, 0.050, (0, 0, 0.208), mats["brass"], parent=root, verts=64, bevel_w=0.005)
    lib.create_cylinder("CenterRuby", 0.046, 0.016, (0, 0, 0.236), mats["ruby_glass"], parent=root, verts=48, bevel_w=0.003)

    # 3. Thin AR-coated Sapphire Exhibition Ring/Crystal (hollow center aperture ring + crystal clear window!)
    lib.create_cylinder("ExhibitionSapphire", 0.675, 0.008, (0, 0, 0.232), mats["sapphire"], parent=root, verts=128, bevel_w=0.002)

    # 4. Four Articulated Verification Arms (3 seated, 1 arrested at Box A stop-gate)
    build_arm("Arm_01_Lender", 160.0, 1.04, True, root, mats)
    build_arm("Arm_02_TitleEscrow", 92.0, 1.04, True, root, mats)
    build_arm("Arm_03_HazardInsurance", 34.0, 1.04, True, root, mats)
    build_arm("Arm_04_ComplianceArbiter", -36.0, 1.24, False, root, mats)

    # Perimeter screws on wings
    for a_deg in (63, 126, 200, 240, 280, -2):
        a = math.radians(a_deg)
        build_fastener(f"WingScrew_{a_deg}", (1.18 * math.cos(a), 1.18 * math.sin(a), 0.092), 0.020, root, mats["brass"], mats["black_oxide"])

    # Dramatic Studio Lighting (low-key luxury watchmaking photography; lights positioned off-axis so crystal stays clear!)
    lib.add_area_light("KeyRakingWarm", (-3.8, -2.5, 2.8), (0.3, -0.2, 0.15), energy=480, color=(1.0, 0.90, 0.78), size_x=2.6, size_y=1.4, spread_deg=70)
    lib.add_area_light("CoolEdgeRim", (3.2, 3.8, 2.0), (0.0, 0.0, 0.16), energy=520, color=(0.72, 0.85, 1.0), size_x=4.2, size_y=0.7, spread_deg=68)
    lib.add_area_light("InternalWellSpot", (-1.4, 0.6, 1.6), (0.0, 0.0, 0.14), energy=220, color=(1.0, 0.92, 0.80), size_x=0.6, size_y=0.6, spread_deg=45)
    lib.add_area_light("CrimsonGateAccent", (1.6, -1.5, 0.8), (0.75, -0.55, 0.18), energy=42, color=(1.0, 0.28, 0.18), size_x=0.6, size_y=0.4, spread_deg=65)

    focus_pt = lib.pivot("FocusAnchor", loc=(0.45, -0.35, 0.18))

    # Desktop Camera (entire silhouette visible on right 62%, calm obsidian left)
    cam_desk, _ = lib.add_camera(
        "CamDesktop",
        loc=(1.65, -4.85, 2.95),
        target=(-0.10, -0.05, 0.12),
        lens_mm=50.0,
        fstop=5.0,
        focus_obj=focus_pt,
        shift_x=-0.15,
        shift_y=0.01,
    )

    # Mobile Camera (portrait composition: full instrument framed cleanly with margins)
    cam_mob, _ = lib.add_camera(
        "CamMobile",
        loc=(1.45, -6.10, 4.10),
        target=(0.02, -0.08, 0.10),
        lens_mm=42.0,
        fstop=5.6,
        focus_obj=focus_pt,
        shift_x=0.0,
        shift_y=0.01,
    )

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "closing-engine-v4.blend"))

    lib.render_still(scene, cam_desk, ROOT / "hero-desktop-clean.png", 2880, 1800, samples=160)
    lib.render_still(scene, cam_mob, ROOT / "hero-mobile-clean.png", 780, 1688, samples=160)
    print("Direction A renders complete.")


if __name__ == "__main__":
    build_scene()
