"""Direction B: Architectural Verification System (Preferred) — Exploded modernist residence inside precision financial verification apparatus."""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ART_V4 = ROOT.parent
sys.path.insert(0, str(ART_V4))

import bpy
from mathutils import Vector
import lib_v4 as lib

MODE = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "hero"


def make_glass_panel(name, size, loc, mat, parent):
    return lib.create_box(name, size, loc, mat, parent=parent, bevel_w=0.004, segs=2)


def make_i_beam(name, length, axis, loc, width, height, flange_t, web_t, mat, parent):
    grp = lib.pivot(name, loc=loc, parent=parent)
    if axis == "X":
        lib.create_box(name + "_Top", (length, width, flange_t), (0, 0, height * 0.5 - flange_t * 0.5), mat, parent=grp, bevel_w=0.002)
        lib.create_box(name + "_Bot", (length, width, flange_t), (0, 0, -height * 0.5 + flange_t * 0.5), mat, parent=grp, bevel_w=0.002)
        lib.create_box(name + "_Web", (length, web_t, height - flange_t * 2), (0, 0, 0), mat, parent=grp, bevel_w=0.001)
    else:
        lib.create_box(name + "_Top", (width, length, flange_t), (0, 0, height * 0.5 - flange_t * 0.5), mat, parent=grp, bevel_w=0.002)
        lib.create_box(name + "_Bot", (width, length, flange_t), (0, 0, -height * 0.5 + flange_t * 0.5), mat, parent=grp, bevel_w=0.002)
        lib.create_box(name + "_Web", (web_t, length, height - flange_t * 2), (0, 0, 0), mat, parent=grp, bevel_w=0.001)
    return grp


def build_metrology_tower(name, x, y, height, arrested, parent, mats):
    """Build a vertical blackened-steel & brass verification calibration tower."""
    tower = lib.pivot(name, loc=(x, y, 0), parent=parent)
    # Heavy machined base flange
    lib.create_box(name + "_BasePlate", (0.46, 0.46, 0.12), (0, 0, 0.18), mats["dark_steel"], parent=tower, bevel_w=0.010)
    # Dual vertical steel columns
    for dx in (-0.11, 0.11):
        lib.create_cylinder(f"{name}_Col_{dx}", 0.042, height, (dx, 0, 0.24 + height * 0.5), mats["steel_chrome"], parent=tower, verts=32, bevel_w=0.003)
    # Rear brass spine bar
    lib.create_box(name + "_Spine", (0.30, 0.055, height), (0, 0.11 * (1 if y > 0 else -1), 0.24 + height * 0.5), mats["dark_steel"], parent=tower, bevel_w=0.006)
    # Elevation calibration ticks every 0.35 m
    steps = int(height / 0.35)
    for i in range(1, steps):
        tz = 0.24 + i * 0.35
        major = (i % 4 == 0)
        lib.create_box(
            f"{name}_Tick_{i:02d}",
            (0.28 if major else 0.16, 0.032, 0.016 if major else 0.008),
            (0, 0, tz),
            mats["brass"] if major else mats["steel_chrome"],
            parent=tower,
            bevel_w=0.002,
        )

    # Top actuator cap
    lib.create_box(name + "_Cap", (0.42, 0.42, 0.14), (0, 0, 0.24 + height + 0.07), mats["dark_steel"], parent=tower, bevel_w=0.010)

    if arrested:
        # ARRESTED COMPLIANCE GATE (Front-Right Tower):
        # Upper descending locking carriage stopped 0.52m short of the lower datum receiver!
        gate = lib.pivot(name + "_PolicyGate", parent=tower)
        # Lower datum receiver socket at Z = 4.55m
        lib.create_box(name + "_LowerSocket", (0.38, 0.38, 0.22), (0, 0, 4.52), mats["brass"], parent=gate, bevel_w=0.008)
        # Raised vermilion Policy Arrestor Jaw blocking descent at Z = 4.80m
        lib.create_box(name + "_ArrestorJaw", (0.48, 0.48, 0.16), (0, 0, 4.82), mats["vermilion_anodized"], parent=gate, bevel_w=0.008)
        # Optical crimson interruption beam plane inside the 0.52m gap
        lib.create_box(name + "_PolicyBeam", (0.58, 0.58, 0.024), (0, 0, 4.94), mats["signal_crimson"], parent=gate, bevel_w=0.003)
        # Descending upper compliance carriage held at Z = 5.30m
        lib.create_box(name + "_UpperCarriage", (0.42, 0.42, 0.30), (0, 0, 5.30), mats["brushed_titanium"], parent=gate, bevel_w=0.009)
        lib.create_box(name + "_UpperCollar", (0.34, 0.34, 0.08), (0, 0, 5.11), mats["vermilion_anodized"], parent=gate, bevel_w=0.005)
    else:
        # Normal synchronized locking collars at stratum elevations
        for cz in (1.58, 4.55, 6.02):
            lib.create_box(f"{name}_LockCollar_{cz:.2f}", (0.36, 0.36, 0.14), (0, 0, cz), mats["brass"], parent=tower, bevel_w=0.006)

    return tower


def build_datum_ring(name, z, w, d, thickness, mat_glass, mat_brass, parent, broken_corner=False):
    """Build a perimeter optical-glass datum plane framed by brass corner clamps."""
    ring = lib.pivot(name, loc=(0, 0, z), parent=parent)
    bar_w = 0.16
    # Four perimeter optical glass beams
    if not broken_corner:
        lib.create_box(name + "_Front", (w, bar_w, thickness), (0, -d * 0.5, 0), mat_glass, parent=ring, bevel_w=0.005)
        lib.create_box(name + "_Right", (bar_w, d, thickness), (w * 0.5, 0, 0), mat_glass, parent=ring, bevel_w=0.005)
    else:
        # Interrupted pathway: front and right rails stop short of front-right corner (+w/2, -d/2)!
        lib.create_box(name + "_FrontSeg", (w - 0.85, bar_w, thickness), (-0.425, -d * 0.5, 0), mat_glass, parent=ring, bevel_w=0.005)
        lib.create_box(name + "_RightSeg", (bar_w, d - 0.85, thickness), (w * 0.5, 0.425, 0), mat_glass, parent=ring, bevel_w=0.005)
        # Crimson end-caps marking the interrupted boundary
        lib.create_box(name + "_StopCapF", (0.06, bar_w + 0.04, thickness + 0.02), (w * 0.5 - 0.85, -d * 0.5, 0), mat_brass, parent=ring, bevel_w=0.003)
        lib.create_box(name + "_StopCapR", (bar_w + 0.04, 0.06, thickness + 0.02), (w * 0.5, -d * 0.5 + 0.85, 0), mat_brass, parent=ring, bevel_w=0.003)

    lib.create_box(name + "_Back", (w, bar_w, thickness), (0, d * 0.5, 0), mat_glass, parent=ring, bevel_w=0.005)
    lib.create_box(name + "_Left", (bar_w, d, thickness), (-w * 0.5, 0, 0), mat_glass, parent=ring, bevel_w=0.005)

    # Brass corner brackets
    for sx in (-1, 1):
        for sy in (-1, 1):
            if broken_corner and sx == 1 and sy == -1:
                continue
            lib.create_box(
                f"{name}_Clamp_{sx}_{sy}",
                (0.28, 0.28, thickness + 0.03),
                (sx * w * 0.5, sy * d * 0.5, 0),
                mat_brass,
                parent=ring,
                bevel_w=0.006,
            )
    return ring


def build_scene():
    scene, dev = lib.init_cycles_optix(samples=144, max_bounces=10, exposure=-0.18, look="AgX - High Contrast")
    print("Direction B Device:", dev)

    hdri = lib.ASSETS_ROOT / "polyhaven" / "hdris" / "photo_studio_loft_hall" / "photo_studio_loft_hall_2k.exr"
    lib.setup_hdri_world(scene, hdri, strength=0.30, rotation_deg=28.0, bg_tint=(0.008, 0.011, 0.016))

    acg = lib.ASSETS_ROOT / "ambientcg"
    ph_tex = lib.ASSETS_ROOT / "polyhaven" / "textures"

    mats = {
        "obsidian_marble": lib.load_pbr_material("ObsidianSurveyBase", acg / "Marble016", scale=0.35, tint=(0.035, 0.040, 0.048), tint_mix=0.88, roughness_bias=0.04, normal_strength=0.18, coat_weight=0.35),
        "concrete": lib.load_pbr_material("BoardFormedConcrete", acg / "Concrete048", scale=0.42, tint=(0.48, 0.47, 0.44), tint_mix=0.45, roughness_bias=0.10, normal_strength=0.35),
        "travertine": lib.load_pbr_material("ArchitecturalTravertine", acg / "Travertine009", scale=0.45, tint=(0.86, 0.82, 0.75), tint_mix=0.35, roughness_bias=0.05, normal_strength=0.28),
        "walnut": lib.load_pbr_material("SmokedWalnut", ph_tex / "walnut_veneer_02", scale=0.55, tint=(0.68, 0.56, 0.46), tint_mix=0.4, roughness_bias=0.05, normal_strength=0.25),
        "white_oak": lib.load_pbr_material("ArchitecturalWhiteOak", ph_tex / "white_oak_veneer", scale=0.55, tint=(0.90, 0.84, 0.74), tint_mix=0.25, roughness_bias=0.08, normal_strength=0.22),
        "brushed_titanium": lib.load_pbr_material("BrushedTitanium", acg / "Metal051A", scale=0.8, tint=(0.62, 0.66, 0.71), tint_mix=0.5, metallic_override=0.95, roughness_mult=0.65, normal_strength=0.22),
        "dark_steel": lib.load_pbr_material("BlackenedStructuralSteel", acg / "Metal009", scale=0.85, tint=(0.035, 0.040, 0.048), tint_mix=0.93, metallic_override=0.92, roughness_mult=0.68, normal_strength=0.20),
        "brass": lib.load_pbr_material("BrushedC360Brass", acg / "Metal009", scale=0.9, tint=(0.78, 0.56, 0.27), tint_mix=0.80, metallic_override=0.98, roughness_mult=0.52, normal_strength=0.20, anisotropic=0.35),
        "steel_chrome": lib.load_pbr_material("LappedGuideSteel", acg / "Metal034", scale=1.0, tint=(0.84, 0.87, 0.90), tint_mix=0.55, metallic_override=1.0, roughness_mult=0.36, normal_strength=0.10),
        "zinc_roof": lib.make_anodized_metal("StandingSeamZinc", (0.048, 0.054, 0.062), rough=0.30, metal=0.86, coat=0.14),
        "vermilion_anodized": lib.make_anodized_metal("PolicyVermilion", (0.72, 0.08, 0.05), rough=0.22, metal=0.88, coat=0.40),
        "arch_glass": lib.make_optical_glass("LowIronArchitecturalGlass", tint=(0.94, 0.98, 1.0), ior=1.32, roughness=0.002, coat=0.04, spec_level=0.18),
        "sapphire_datum": lib.make_optical_glass("DatumGlass", tint=(0.82, 0.92, 1.0), ior=1.50, roughness=0.020, coat=0.28, spec_level=0.45),
        "warm_led": lib.make_emissive_signal("WarmArchitecturalLED", color=(1.0, 0.72, 0.38), strength=4.2),
        "signal_crimson": lib.make_emissive_signal("PolicyHoldBeam", color=(0.96, 0.15, 0.08), strength=6.0),
        "rug_linen": lib.make_anodized_metal("WovenWoolRug", (0.36, 0.33, 0.29), rough=0.88, metal=0.0, coat=0.0),
    }

    # Seamless infinite dark obsidian floor (melts smoothly into #080B10 with zero hard horizon!)
    lib.create_seamless_floor("StudioGround", acg / "Concrete048", scale=0.22, tint=(0.014, 0.017, 0.023), inner_r=8.5, outer_r=26.0, bg_rgb=(0.008, 0.011, 0.016))

    root = lib.pivot("ArchitecturalVerificationSystem")

    # =========================================================================
    # STRATUM 01: Foundation & Survey Datum Assembly (Title & Escrow)
    # =========================================================================
    stratum_01 = lib.pivot("Stratum_01_Foundation", parent=root)
    # Main dark marble site plinth (10.6m x 8.4m)
    lib.create_box("SitePlinth_Marble", (10.6, 8.4, 0.16), (0, 0, 0.08), mats["obsidian_marble"], parent=stratum_01, bevel_w=0.018)
    # Recessed brass lot-boundary survey frame inlaid around perimeter
    for sx in (-4.85, 4.85):
        lib.create_box(f"SurveyInlay_X_{sx}", (0.045, 7.54, 0.02), (sx, 0, 0.162), mats["brass"], parent=stratum_01, bevel_w=0.002)
    for sy in (-3.75, 3.75):
        lib.create_box(f"SurveyInlay_Y_{sy}", (9.74, 0.045, 0.02), (0, sy, 0.162), mats["brass"], parent=stratum_01, bevel_w=0.002)

    # Architectural Concrete Foundation Walls & Stepped Piers
    lib.create_box("Foundation_Pad", (8.6, 6.4, 0.22), (0, 0, 0.27), mats["concrete"], parent=stratum_01, bevel_w=0.015)
    # Recessed illuminated Escrow Ledger trench along front step
    lib.create_box("EscrowTrench_Glass", (7.8, 0.24, 0.04), (0, -3.02, 0.38), mats["arch_glass"], parent=stratum_01, bevel_w=0.004)
    lib.create_box("EscrowTrench_Glow", (7.6, 0.06, 0.02), (0, -3.02, 0.365), mats["warm_led"], parent=stratum_01, bevel_w=0.002)

    # Six concrete foundation piers supporting the floating ground floor
    for px in (-3.6, 0.0, 3.6):
        for py in (-2.5, 2.5):
            lib.create_box(f"FoundationPier_{px}_{py}", (0.52, 0.52, 0.42), (px, py, 0.56), mats["concrete"], parent=stratum_01, bevel_w=0.012)
            lib.create_box(f"PierCap_{px}_{py}", (0.44, 0.44, 0.04), (px, py, 0.78), mats["dark_steel"], parent=stratum_01, bevel_w=0.004)
            # Slender stainless datum guide rod linking foundation through exploded strata
            lib.create_cylinder(f"DatumRod_{px}_{py}", 0.024, 5.7, (px, py, 3.30), mats["steel_chrome"], parent=root, verts=24, bevel_w=0.002)

    # =========================================================================
    # STRATUM 02: Ground Living Volume & Furnished Interior (Lender Layer)
    # =========================================================================
    Z2 = 1.52  # Exploded 0.74m clear above foundation pier caps!
    stratum_02 = lib.pivot("Stratum_02_LivingVolume", loc=(0, 0, Z2), parent=root)

    # Travertine main floor slab + cantilevered front terrace step
    lib.create_box("GroundSlab_Travertine", (8.4, 6.2, 0.26), (0, 0, 0.13), mats["travertine"], parent=stratum_02, bevel_w=0.014)
    lib.create_box("GroundSlab_UndersideFrame", (8.2, 6.0, 0.06), (0, 0, -0.02), mats["dark_steel"], parent=stratum_02, bevel_w=0.006)
    # Warm cove light under the floating ground slab illuminating the foundation piers
    lib.create_box("SlabUnderGlow_F", (7.6, 0.06, 0.02), (0, -2.85, -0.045), mats["warm_led"], parent=stratum_02, bevel_w=0.0)
    lib.create_box("SlabUnderGlow_R", (0.06, 5.4, 0.02), (3.95, 0, -0.045), mats["warm_led"], parent=stratum_02, bevel_w=0.0)

    # Architectural Core Shear Walls (Rear concrete + Left walnut feature wall)
    lib.create_box("CoreWall_RearConcrete", (8.2, 0.34, 2.95), (0, 2.85, 0.26 + 1.475), mats["concrete"], parent=stratum_02, bevel_w=0.012)
    lib.create_box("CoreWall_WalnutFeature", (4.8, 0.10, 2.82), (-1.4, 2.62, 0.26 + 1.41), mats["walnut"], parent=stratum_02, bevel_w=0.008)
    lib.create_box("CoreWall_LeftConcrete", (0.34, 5.8, 2.95), (-3.95, 0.0, 0.26 + 1.475), mats["concrete"], parent=stratum_02, bevel_w=0.012)
    # Brass reveal strip along walnut wall
    lib.create_box("WalnutBrassReveal", (4.82, 0.04, 0.03), (-1.4, 2.57, 2.85), mats["brass"], parent=stratum_02, bevel_w=0.002)

    # Low-iron Structural Glass Curtain Walls (Front + Right facades) with blackened steel mullions
    make_glass_panel("CurtainGlass_Front", (7.8, 0.045, 2.85), (0.05, -2.92, 0.26 + 1.425), mats["arch_glass"], stratum_02)
    make_glass_panel("CurtainGlass_Right", (0.045, 5.7, 2.85), (3.98, 0.0, 0.26 + 1.425), mats["arch_glass"], stratum_02)
    for mx in (-3.80, -1.20, 1.40, 3.96):
        lib.create_box(f"Mullion_F_{mx}", (0.075, 0.11, 2.92), (mx, -2.92, 0.26 + 1.46), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)
    for my in (-1.0, 1.0, 2.82):
        lib.create_box(f"Mullion_R_{my}", (0.11, 0.075, 2.92), (3.98, my, 0.26 + 1.46), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)
    # Top & bottom steel glazing channels
    lib.create_box("GlazeChannel_TopF", (7.95, 0.12, 0.08), (0.08, -2.92, 0.26 + 2.88), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)
    lib.create_box("GlazeChannel_TopR", (0.12, 5.85, 0.08), (3.98, 0.0, 0.26 + 2.88), mats["dark_steel"], parent=stratum_02, bevel_w=0.004)

    # Cantilevered Oak-and-Steel Staircase ascending on the right-rear wall
    stair_grp = lib.pivot("ArchitecturalStair", loc=(2.45, 1.95, 0.26), parent=stratum_02)
    lib.create_box("Stair_Spine", (3.2, 0.18, 0.16), (0.0, 0.25, 1.55), mats["dark_steel"], parent=stair_grp, bevel_w=0.006).rotation_euler.y = math.radians(-36)
    for step in range(11):
        t = step / 10.0
        sx = -1.25 + t * 2.55
        sz = 0.24 + t * 2.55
        lib.create_box(f"StairTread_{step:02d}", (0.34, 1.05, 0.065), (sx, 0.0, sz), mats["white_oak"], parent=stair_grp, bevel_w=0.005)
    # Minimal glass stair guard
    make_glass_panel("StairGlassRail", (2.8, 0.03, 0.95), (0.05, -0.52, 2.0), mats["arch_glass"], stair_grp).rotation_euler.y = math.radians(-36)

    # Woven Area Rug under Living Ensemble
    lib.create_box("LivingRug", (4.2, 3.2, 0.024), (-0.85, -0.35, 0.272), mats["rug_linen"], parent=stratum_02, bevel_w=0.006)

    # IMPORTED CC0 POLY HAVEN ARCHITECTURAL FURNITURE (at real 1:1 metric scale!)
    floor_z = 0.284
    lib.import_gltf_model("sofa_02", "Interior_Sofa", loc=(-1.25, 0.55, floor_z), rot_deg=(0, 0, -90), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("modern_coffee_table_01", "Interior_CoffeeTable", loc=(-1.15, -0.75, floor_z), rot_deg=(0, 0, 90), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("mid_century_lounge_chair", "Interior_LoungeChair", loc=(0.85, -0.85, floor_z), rot_deg=(0, 0, 145), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("modern_wooden_cabinet", "Interior_Credenza", loc=(-1.45, 2.22, floor_z - 0.02), rot_deg=(0, 0, 0), scale=1.0, parent=stratum_02)
    lib.import_gltf_model("potted_plant_01", "Interior_Plant", loc=(-3.25, -2.15, floor_z - 0.02), rot_deg=(0, 0, 25), scale=1.05, parent=stratum_02)
    lib.import_gltf_model("modern_ceiling_lamp_01", "Interior_PendantLamp", loc=(-1.15, -0.75, 2.02), rot_deg=(0, 0, 0), scale=1.0, parent=stratum_02)

    # Warm interior architectural lights (inside pendant + credenza wall wash + subtle reading pool)
    lib.add_area_light("InteriorPendantGlow", (-1.15, -0.75, Z2 + 2.22), (-1.15, -0.75, floor_z + Z2), energy=880, color=(1.0, 0.78, 0.46), size_x=0.75, size_y=0.75, spread_deg=145)
    lib.add_area_light("InteriorWallWash", (-1.45, 1.55, Z2 + 2.65), (-1.45, 2.55, Z2 + 1.2), energy=620, color=(1.0, 0.80, 0.52), size_x=4.2, size_y=0.5, spread_deg=110)

    # =========================================================================
    # STRATUM 03: Upper Mezzanine & Cantilevered Roof Assembly (Hazard Insurance)
    # =========================================================================
    Z3 = 5.95  # Exploded 1.50m clear above ground glazing top so sky & separation read cleanly!
    stratum_03 = lib.pivot("Stratum_03_RoofAssembly", loc=(0, 0, Z3), parent=root)

    # Floating Mezzanine Observation Gallery suspended between Floor 1 & Roof (Z = 5.05m)
    mezz = lib.pivot("FloatingMezzanine", loc=(1.35, 0.75, -0.90), parent=stratum_03)
    lib.create_box("Mezzanine_Deck", (4.6, 3.3, 0.16), (0, 0, 0), mats["travertine"], parent=mezz, bevel_w=0.010)
    lib.create_box("Mezzanine_SteelFascia", (4.66, 3.36, 0.06), (0, 0, -0.06), mats["dark_steel"], parent=mezz, bevel_w=0.005)
    make_glass_panel("Mezzanine_RailF", (4.5, 0.035, 0.88), (0, -1.62, 0.52), mats["arch_glass"], mezz)
    make_glass_panel("Mezzanine_RailL", (0.035, 3.2, 0.88), (-2.26, 0, 0.52), mats["arch_glass"], mezz)
    lib.create_box("Mezzanine_HandrailF", (4.56, 0.06, 0.035), (0, -1.62, 0.97), mats["brass"], parent=mezz, bevel_w=0.003)
    lib.create_box("Mezzanine_HandrailL", (0.06, 3.26, 0.035), (-2.26, 0, 0.97), mats["brass"], parent=mezz, bevel_w=0.003)
    lib.create_box("Mezzanine_WarmCove", (4.3, 0.05, 0.02), (0, -1.52, -0.10), mats["warm_led"], parent=mezz, bevel_w=0.0)

    # Upper Structural Steel Wide-Flange Perimeter Frame
    make_i_beam("RoofBeam_Front", 9.0, "X", (0, -3.15, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    make_i_beam("RoofBeam_Back", 9.0, "X", (0, 3.15, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    make_i_beam("RoofBeam_Left", 6.4, "Y", (-4.40, 0, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    make_i_beam("RoofBeam_Right", 6.4, "Y", (4.40, 0, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)

    # Oak-Slatted Soffit Ceiling (18 individual timber battens around central skylight well)
    for i in range(18):
        bx = -4.0 + i * 0.47
        if -1.4 < bx < 1.4:
            # Split around skylight opening (y in [-1.0, 1.0])
            lib.create_box(f"SoffitSlat_F_{i}", (0.12, 1.95, 0.10), (bx, -2.02, 0.14), mats["white_oak"], parent=stratum_03, bevel_w=0.004)
            lib.create_box(f"SoffitSlat_B_{i}", (0.12, 1.95, 0.10), (bx, 2.02, 0.14), mats["white_oak"], parent=stratum_03, bevel_w=0.004)
        else:
            lib.create_box(f"SoffitSlat_{i}", (0.12, 6.0, 0.10), (bx, 0.0, 0.14), mats["white_oak"], parent=stratum_03, bevel_w=0.004)

    # Cantilevered Dark-Zinc Roof Deck (4 panels framing the skylight well) + Brass Skylight Curb
    lib.create_box("RoofDeck_F", (9.4, 2.45, 0.22), (0, -2.28, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)
    lib.create_box("RoofDeck_B", (9.4, 2.45, 0.22), (0, 2.28, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)
    lib.create_box("RoofDeck_L", (3.25, 2.2, 0.22), (-3.075, 0, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)
    lib.create_box("RoofDeck_R", (3.25, 2.2, 0.22), (3.075, 0, 0.34), mats["zinc_roof"], parent=stratum_03, bevel_w=0.014)

    # Standing-seam zinc ribs across roof
    for i in range(13):
        rx = -4.2 + i * 0.70
        if -1.35 < rx < 1.35:
            lib.create_box(f"SeamRib_F_{i}", (0.045, 2.42, 0.055), (rx, -2.28, 0.475), mats["brushed_titanium"], parent=stratum_03, bevel_w=0.003)
            lib.create_box(f"SeamRib_B_{i}", (0.045, 2.42, 0.055), (rx, 2.28, 0.475), mats["brushed_titanium"], parent=stratum_03, bevel_w=0.003)
        else:
            lib.create_box(f"SeamRib_{i}", (0.045, 6.95, 0.055), (rx, 0, 0.475), mats["brushed_titanium"], parent=stratum_03, bevel_w=0.003)

    # Brass-trimmed Skylight Aperture + Glass Cover
    lib.create_box("SkylightCurb_F", (3.0, 0.12, 0.28), (0, -1.06, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("SkylightCurb_B", (3.0, 0.12, 0.28), (0, 1.06, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("SkylightCurb_L", (0.12, 2.0, 0.28), (-1.44, 0, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    lib.create_box("SkylightCurb_R", (0.12, 2.0, 0.28), (1.44, 0, 0.38), mats["brass"], parent=stratum_03, bevel_w=0.006)
    make_glass_panel("Skylight_Glass", (2.82, 2.02, 0.04), (0, 0, 0.50), mats["arch_glass"], stratum_03)

    # =========================================================================
    # STRATUM 04: Precision Financial Verification Apparatus & Compliance Hold
    # =========================================================================
    apparatus = lib.pivot("Stratum_04_VerificationRig", parent=root)
    # Four corner metrology towers (Front-Right (+4.85, -3.75) holds the arrested Policy Gate!)
    build_metrology_tower("Tower_FL_Lender", -4.85, -3.75, 6.85, False, apparatus, mats)
    build_metrology_tower("Tower_BL_Title", -4.85, 3.75, 6.85, False, apparatus, mats)
    build_metrology_tower("Tower_BR_Insurance", 4.85, 3.75, 6.85, False, apparatus, mats)
    build_metrology_tower("Tower_FR_ComplianceGate", 4.85, -3.75, 6.85, True, apparatus, mats)

    # Three floating Sapphire Optical Datum Rings encircling the exploded strata
    build_datum_ring("DatumRing_01_Title", 0.88, 9.70, 7.50, 0.055, mats["sapphire_datum"], mats["brass"], apparatus, broken_corner=False)
    build_datum_ring("DatumRing_02_Lender", 1.58, 9.70, 7.50, 0.055, mats["sapphire_datum"], mats["brass"], apparatus, broken_corner=False)
    # Upper Compliance Datum Ring is INTERRUPTED at the front-right Policy Gate!
    build_datum_ring("DatumRing_03_Compliance", 4.94, 9.70, 7.50, 0.065, mats["sapphire_datum"], mats["vermilion_anodized"], apparatus, broken_corner=True)

    # Studio Lighting (Architectural twilight contrast: restrained exterior key, bright warm interior, cool steel rim)
    lib.add_area_light("StudioKeyLeft", (-12.0, -10.5, 11.5), (0.0, 0.0, 3.0), energy=5200, color=(0.96, 0.94, 0.90), size_x=8.5, size_y=5.5, spread_deg=80)
    lib.add_area_light("StudioCoolRim", (11.5, 11.0, 9.0), (0.0, 0.0, 3.2), energy=5800, color=(0.72, 0.85, 1.0), size_x=9.0, size_y=3.5, spread_deg=78)
    lib.add_area_light("SkylightTopFill", (0.5, -0.5, 14.5), (0.0, 0.0, 2.2), energy=2600, color=(0.95, 0.97, 1.0), size_x=4.5, size_y=4.5, spread_deg=65)
    lib.add_area_light("GateCrimsonAccent", (6.5, -5.8, 5.4), (4.85, -3.75, 4.94), energy=520, color=(1.0, 0.22, 0.14), size_x=1.4, size_y=1.2, spread_deg=65)

    focus_pt = lib.pivot("FocusAnchor", loc=(0.8, -1.2, 2.9))

    # Desktop Camera (entire silhouette + all 4 towers framed cleanly on right 62%, calm obsidian left)
    cam_desk, _ = lib.add_camera(
        "CamDesktop",
        loc=(12.2, -21.4, 7.6),
        target=(0.0, -0.1, 3.10),
        lens_mm=48.0,
        fstop=5.6,
        focus_obj=focus_pt,
        shift_x=-0.12,
        shift_y=0.01,
    )

    # Mobile Camera (portrait architectural composition: ALL 4 towers & marble base comfortably inside 390x844)
    cam_mob, _ = lib.add_camera(
        "CamMobile",
        loc=(16.2, -28.0, 8.9),
        target=(0.0, -0.1, 2.95),
        lens_mm=39.0,
        fstop=6.3,
        focus_obj=focus_pt,
        shift_x=0.0,
        shift_y=0.01,
    )

    if MODE in ("hero", "all"):
        scene_path = ROOT / "architectural-verification.blend"
        bpy.ops.file.pack_all()
        lib.link_bundled_images(scene_path)
        bpy.ops.wm.save_as_mainfile(filepath=str(scene_path), relative_remap=False, compress=True)
        lib.render_still(scene, cam_desk, ROOT / "hero-desktop-clean.png", 2880, 1800, samples=144)
        lib.render_still(scene, cam_mob, ROOT / "hero-mobile-clean.png", 780, 1688, samples=144)
        print("Direction B hero renders complete.")

    if MODE in ("macros", "all"):
        # 4 Macro Detail Studies (1920x1200, f/2.8 shallow cinematic DoF)
        m1_focus = lib.pivot("M1_Focus", loc=(4.85, -3.75, 4.88))
        c_m1, _ = lib.add_camera("CamMacro1", loc=(7.15, -6.25, 5.45), target=(4.75, -3.65, 4.88), lens_mm=72.0, fstop=2.8, focus_obj=m1_focus)
        lib.render_still(scene, c_m1, ROOT / "macro-01-policy-gate.png", 1920, 1200, samples=144)

        m2_focus = lib.pivot("M2_Focus", loc=(-0.7, -0.35, 2.35))
        c_m2, _ = lib.add_camera("CamMacro2", loc=(4.65, -4.95, 2.95), target=(-0.95, 0.35, 2.35), lens_mm=60.0, fstop=3.5, focus_obj=m2_focus)
        lib.render_still(scene, c_m2, ROOT / "macro-02-interior-living.png", 1920, 1200, samples=144)

        m3_focus = lib.pivot("M3_Focus", loc=(0.8, -3.0, 0.55))
        c_m3, _ = lib.add_camera("CamMacro3", loc=(4.45, -6.95, 1.35), target=(0.55, -2.25, 0.62), lens_mm=62.0, fstop=3.2, focus_obj=m3_focus)
        lib.render_still(scene, c_m3, ROOT / "macro-03-foundation-escrow.png", 1920, 1200, samples=144)

        m4_focus = lib.pivot("M4_Focus", loc=(2.4, 1.5, 3.65))
        c_m4, _ = lib.add_camera("CamMacro4", loc=(5.95, -2.95, 3.95), target=(2.05, 1.45, 3.65), lens_mm=56.0, fstop=3.5, focus_obj=m4_focus)
        lib.render_still(scene, c_m4, ROOT / "macro-04-cantilever-stair-roof.png", 1920, 1200, samples=144)
        print("Direction B macro renders complete.")

    if MODE in ("storyboard", "all"):
        # 6 Cinematic Storyboard Keyframes (1920x1080)
        # 01: Survey Datum Opening Macro
        s1_f = lib.pivot("S1_F", loc=(0.0, -3.02, 0.38))
        s1, _ = lib.add_camera("CamSB01", loc=(2.65, -5.65, 0.85), target=(0.0, -2.85, 0.42), lens_mm=75.0, fstop=2.8, focus_obj=s1_f)
        lib.render_still(scene, s1, ROOT / "storyboard-01-survey-datum.png", 1920, 1080, samples=112)

        # 02: Vertical Explosion Pullback (low-angle strata reveal)
        s2_f = lib.pivot("S2_F", loc=(0.0, -1.5, 2.4))
        s2, _ = lib.add_camera("CamSB02", loc=(-7.8, -11.5, 2.9), target=(0.0, 0.0, 2.75), lens_mm=40.0, fstop=4.5, focus_obj=s2_f)
        lib.render_still(scene, s2, ROOT / "storyboard-02-foundation-lift.png", 1920, 1080, samples=112)

        # 03: Interior Architectural & Lender Verification Glide
        s3_f = lib.pivot("S3_F", loc=(-0.8, 0.2, 2.35))
        s3, _ = lib.add_camera("CamSB03", loc=(3.2, -7.8, 3.15), target=(-0.9, 0.45, 2.35), lens_mm=55.0, fstop=3.5, focus_obj=s3_f)
        lib.render_still(scene, s3, ROOT / "storyboard-03-interior-verification.png", 1920, 1080, samples=112)

        # 04: Climax — Policy Arrestor Jaw & Interrupted Datum Ring (wider establishing 3/4 vs macro-01)
        s4_f = lib.pivot("S4_F", loc=(4.85, -3.75, 4.90))
        s4, _ = lib.add_camera("CamSB04", loc=(9.6, -9.4, 6.25), target=(3.2, -2.4, 4.75), lens_mm=48.0, fstop=3.5, focus_obj=s4_f)
        lib.render_still(scene, s4, ROOT / "storyboard-04-policy-interlock.png", 1920, 1080, samples=112)

        # 05: Settled Hero Editorial Frame (registered to desktop hero pose)
        lib.render_still(scene, cam_desk, ROOT / "storyboard-05-hero-settle.png", 1920, 1080, samples=112)

        # 06: Elevated Isometric Audit Overlook (scroll 100% inspection state)
        s6_f = lib.pivot("S6_F", loc=(0.0, 0.0, 3.2))
        s6, _ = lib.add_camera("CamSB06", loc=(11.5, -13.5, 13.8), target=(0.0, 0.0, 2.75), lens_mm=46.0, fstop=6.3, focus_obj=s6_f)
        lib.render_still(scene, s6, ROOT / "storyboard-06-elevated-audit.png", 1920, 1080, samples=112)
        print("Direction B storyboard renders complete.")


if __name__ == "__main__":
    build_scene()
