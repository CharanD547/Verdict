"""Artwork V5.1 Direction B: Targeted polish over V5 The Suspended Estate.

Fixes from V5 visual inspection:
1. Eliminate clipped/overexposed interior highlights (visible area-light planes hidden from camera,
   interior pendant/wash reduced, travertine/rug albedo balanced, exposure=-0.28).
2. Reduce arrestor bloom (deep ruby anodized collar, subtle optical wafer strength=1.1,
   reduced highlight energy, positioned cleanly proud of corner glazing channel).
3. Tighten mobile camera vertical framing to remove dead void above bottom readout.
"""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MORTGAGE_ROOT = ROOT.parent.parent
ART_V4 = MORTGAGE_ROOT / "artwork-v4"
sys.path.insert(0, str(ART_V4))

import bpy
import lib_v4 as lib

MODE = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "all"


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


def build_tension_cable(name, x, y, z_bot, z_top, parent, mats):
    cab = lib.pivot(name, loc=(x, y, 0), parent=parent)
    length = z_top - z_bot
    z_mid = (z_bot + z_top) * 0.5
    lib.create_cylinder(name + "_Wire", 0.014, length, (0, 0, z_mid), mats["steel_chrome"], parent=cab, verts=24, bevel_w=0.001)
    for tz in (z_bot + 0.14, z_top - 0.14):
        lib.create_lathe(
            f"{name}_Turnbuckle_{tz:.2f}",
            [(0.022, -0.09), (0.042, -0.06), (0.042, 0.06), (0.022, 0.09)],
            (0, 0, tz),
            mats["brass"],
            parent=cab,
            segments=48,
        )
    return cab


def build_precision_arrestor(name, loc, parent, mats):
    """Refined compliance arrestor caliper with controlled deep-crimson finish and zero bloom blowout."""
    gate = lib.pivot(name, loc=loc, parent=parent)
    lib.create_box(name + "_Cradle", (0.34, 0.34, 0.09), (0, 0, -0.34), mats["dark_steel"], parent=gate, bevel_w=0.006)
    lib.create_lathe(
        name + "_ReceiverRing",
        [(0.08, -0.05), (0.145, -0.05), (0.145, 0.03), (0.115, 0.05), (0.08, 0.05)],
        (0, 0, -0.24),
        mats["brass"],
        parent=gate,
        segments=64,
    )
    for dx in (-0.095, 0.095):
        lib.create_cylinder(f"{name}_Shaft_{dx:+.3f}", 0.014, 0.92, (dx, 0, 0.10), mats["steel_chrome"], parent=gate, verts=28, bevel_w=0.001)
    lib.create_cylinder(name + "_LeadScrew", 0.020, 0.88, (0, 0, 0.10), mats["brass"], parent=gate, verts=32, bevel_w=0.002)
    lib.create_gear(name + "_LockGear", 28, 0.055, 0.125, 0.148, 0.042, (0, 0, 0.28), mats["brushed_titanium"], parent=gate, bevel_w=0.002)
    lib.create_lathe(
        name + "_CrimsonCollar",
        [(0.060, -0.045), (0.155, -0.045), (0.155, 0.035), (0.125, 0.055), (0.060, 0.055)],
        (0, 0, 0.18),
        mats["arrestor_crimson"],
        parent=gate,
        segments=72,
    )
    lib.create_box(name + "_ArrestorBridge", (0.36, 0.14, 0.055), (0, 0, 0.34), mats["dark_steel"], parent=gate, bevel_w=0.005)
    lib.create_box(name + "_OpticalWafer", (0.40, 0.020, 0.012), (0, -0.08, 0.02), mats["signal_crimson"], parent=gate, bevel_w=0.002)
    lib.create_cylinder(name + "_MicrometerKnob", 0.062, 0.10, (0, 0, 0.44), mats["brass"], parent=gate, verts=48, bevel_w=0.004)
    return gate


def add_studio_light(name, loc, target, energy, color, size_x, size_y, spread_deg, visible_glossy=False):
    obj = lib.add_area_light(name, loc, target, energy=energy, color=color, size_x=size_x, size_y=size_y, spread_deg=spread_deg)
    obj.visible_camera = False
    obj.visible_glossy = visible_glossy
    return obj


def build_scene():
    scene, dev = lib.init_cycles_optix(samples=160, max_bounces=10, exposure=-0.28, look="AgX - High Contrast")
    print("Artwork V5.1 Direction B Device:", dev)

    hdri = lib.ASSETS_ROOT / "polyhaven" / "hdris" / "photo_studio_loft_hall" / "photo_studio_loft_hall_2k.exr"
    lib.setup_hdri_world(scene, hdri, strength=0.22, rotation_deg=34.0, bg_tint=(0.007, 0.010, 0.015))

    acg = lib.ASSETS_ROOT / "ambientcg"
    ph_tex = lib.ASSETS_ROOT / "polyhaven" / "textures"

    mats = {
        "obsidian_marble": lib.load_pbr_material("ObsidianSurveyBase", acg / "Marble016", scale=0.35, tint=(0.032, 0.037, 0.045), tint_mix=0.88, roughness_bias=0.04, normal_strength=0.18, coat_weight=0.35),
        "concrete": lib.load_pbr_material("BoardFormedConcrete", acg / "Concrete048", scale=0.42, tint=(0.40, 0.39, 0.37), tint_mix=0.50, roughness_bias=0.10, normal_strength=0.35),
        # Lowered travertine albedo to prevent clipped white floor highlights under interior + studio key
        "travertine": lib.load_pbr_material("ArchitecturalTravertineV51", acg / "Travertine009", scale=0.45, tint=(0.68, 0.63, 0.56), tint_mix=0.45, roughness_bias=0.07, normal_strength=0.28),
        "walnut": lib.load_pbr_material("SmokedWalnut", ph_tex / "walnut_veneer_02", scale=0.55, tint=(0.64, 0.52, 0.42), tint_mix=0.42, roughness_bias=0.05, normal_strength=0.25),
        "white_oak": lib.load_pbr_material("ArchitecturalWhiteOak", ph_tex / "white_oak_veneer", scale=0.55, tint=(0.80, 0.74, 0.65), tint_mix=0.32, roughness_bias=0.08, normal_strength=0.22),
        "brushed_titanium": lib.load_pbr_material("BrushedTitanium", acg / "Metal051A", scale=0.8, tint=(0.60, 0.64, 0.69), tint_mix=0.5, metallic_override=0.95, roughness_mult=0.65, normal_strength=0.22),
        "dark_steel": lib.load_pbr_material("BlackenedStructuralSteel", acg / "Metal009", scale=0.85, tint=(0.035, 0.040, 0.048), tint_mix=0.93, metallic_override=0.92, roughness_mult=0.68, normal_strength=0.20),
        "brass": lib.load_pbr_material("BrushedC360Brass", acg / "Metal009", scale=0.9, tint=(0.76, 0.54, 0.25), tint_mix=0.80, metallic_override=0.98, roughness_mult=0.52, normal_strength=0.20, anisotropic=0.35),
        "steel_chrome": lib.load_pbr_material("LappedGuideSteel", acg / "Metal034", scale=1.0, tint=(0.82, 0.85, 0.88), tint_mix=0.55, metallic_override=1.0, roughness_mult=0.36, normal_strength=0.10),
        "zinc_roof": lib.make_anodized_metal("StandingSeamZinc", (0.045, 0.051, 0.060), rough=0.30, metal=0.86, coat=0.14),
        # Deep calibrated ruby-crimson anodized finish (zero pink washout)
        "arrestor_crimson": lib.make_anodized_metal("ArrestorCrimsonV51", (0.38, 0.018, 0.014), rough=0.22, metal=0.90, coat=0.35),
        "clear_glazing": lib.make_ar_crystal("MuseumARGlazing", tint=(0.95, 0.98, 1.0), ior=1.52, roughness=0.010),
        "sapphire_datum": lib.make_optical_glass("DatumGlass", tint=(0.82, 0.92, 1.0), ior=1.50, roughness=0.020, coat=0.28, spec_level=0.45),
        "warm_led": lib.make_emissive_signal("WarmArchitecturalLED", color=(1.0, 0.72, 0.38), strength=2.6),
        "signal_crimson": lib.make_emissive_signal("PolicyHoldBeamV51", color=(0.78, 0.04, 0.025), strength=1.1),
        "rug_linen": lib.make_anodized_metal("WovenWoolRugV51", (0.24, 0.22, 0.19), rough=0.90, metal=0.0, coat=0.0),
    }

    lib.create_seamless_floor("StudioGround", acg / "Concrete048", scale=0.22, tint=(0.013, 0.016, 0.021), inner_r=8.5, outer_r=26.0, bg_rgb=(0.007, 0.010, 0.015))
    root = lib.pivot("TheSuspendedEstate_V51")

    # STRATUM 01: Foundation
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

    for cx in (-3.8, 3.8):
        for cy in (-2.6, 2.6):
            build_tension_cable(f"SuspensionCable_{cx}_{cy}", cx, cy, 0.80, 6.22, root, mats)

    # STRATUM 02: Suspended Living Volume
    Z2 = 1.85
    stratum_02 = lib.pivot("Stratum_02_LivingVolume", loc=(0, 0, Z2), parent=root)
    lib.create_box("GroundSlab_Travertine", (8.6, 6.4, 0.26), (0, 0, 0.13), mats["travertine"], parent=stratum_02, bevel_w=0.014)
    make_i_beam("GroundCantilever_F", 8.4, "X", (0, -2.95, -0.08), 0.18, 0.22, 0.024, 0.016, mats["dark_steel"], stratum_02)
    make_i_beam("GroundCantilever_B", 8.4, "X", (0, 2.95, -0.08), 0.18, 0.22, 0.024, 0.016, mats["dark_steel"], stratum_02)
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

    # Balanced warm interior lighting invisible to camera/reflections (eliminates white rectangle artifact)
    add_studio_light("InteriorPendantGlow", (-1.15, -0.75, Z2 + 2.18), (-1.15, -0.75, floor_z + Z2), energy=320, color=(1.0, 0.76, 0.44), size_x=0.70, size_y=0.70, spread_deg=135)
    add_studio_light("InteriorWallWash", (-1.45, 1.55, Z2 + 2.65), (-1.45, 2.55, Z2 + 1.2), energy=220, color=(1.0, 0.78, 0.48), size_x=3.8, size_y=0.4, spread_deg=95)

    # STRATUM 03: Suspended Mezzanine & Roof
    Z3 = 6.25
    stratum_03 = lib.pivot("Stratum_03_RoofAssembly", loc=(0, 0, Z3), parent=root)
    mezz = lib.pivot("FloatingMezzanine", loc=(1.35, 0.75, -0.95), parent=stratum_03)
    lib.create_box("Mezzanine_Deck", (4.6, 3.3, 0.16), (0, 0, 0), mats["travertine"], parent=mezz, bevel_w=0.010)
    lib.create_box("Mezzanine_SteelFascia", (4.66, 3.36, 0.06), (0, 0, -0.06), mats["dark_steel"], parent=mezz, bevel_w=0.005)
    lib.create_box("Mezzanine_RailF", (4.5, 0.03, 0.88), (0, -1.62, 0.52), mats["clear_glazing"], parent=mezz, bevel_w=0.002, segs=1)
    lib.create_box("Mezzanine_HandrailF", (4.56, 0.06, 0.035), (0, -1.62, 0.97), mats["brass"], parent=mezz, bevel_w=0.003)

    make_i_beam("RoofBeam_Front", 9.2, "X", (0, -3.15, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    make_i_beam("RoofBeam_Back", 9.2, "X", (0, 3.15, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    make_i_beam("RoofBeam_Left", 6.4, "Y", (-4.40, 0, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)
    make_i_beam("RoofBeam_Right", 6.4, "Y", (4.40, 0, 0.14), 0.20, 0.28, 0.028, 0.018, mats["dark_steel"], stratum_03)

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

    # STRATUM 04: Precision Arrestor positioned proud of front-right mullion
    build_precision_arrestor("PolicyArrestor_Micrometer", (4.14, -3.10, 4.92), root, mats)

    # Controlled directional lighting
    add_studio_light("StudioRakingKey", (-13.5, -11.0, 8.2), (0.0, 0.0, 2.8), energy=3400, color=(0.98, 0.94, 0.88), size_x=6.5, size_y=4.0, spread_deg=48, visible_glossy=True)
    add_studio_light("StudioCoolRim", (11.5, 11.5, 9.5), (0.0, 0.0, 3.2), energy=4200, color=(0.70, 0.84, 1.0), size_x=8.5, size_y=3.2, spread_deg=72, visible_glossy=True)
    add_studio_light("SkylightZenith", (0.0, -0.4, 14.5), (0.0, 0.0, 2.2), energy=1300, color=(0.95, 0.97, 1.0), size_x=4.0, size_y=4.0, spread_deg=55)
    add_studio_light("ArrestorHighlight", (5.6, -4.9, 5.4), (4.14, -3.10, 4.92), energy=95, color=(1.0, 0.22, 0.16), size_x=0.9, size_y=0.8, spread_deg=50)

    focus_pt = lib.pivot("FocusAnchor", loc=(0.6, -1.0, 3.1))

    cam_desk, _ = lib.add_camera("CamDesktop", loc=(11.6, -20.2, 7.2), target=(0.0, -0.1, 3.25), lens_mm=50.0, fstop=5.6, focus_obj=focus_pt, shift_x=-0.12, shift_y=0.01)
    # Tighter mobile camera framing to close excessive vertical gap above bottom ledger
    cam_mob, _ = lib.add_camera("CamMobile", loc=(13.8, -24.0, 7.8), target=(0.0, -0.1, 3.10), lens_mm=43.0, fstop=6.3, focus_obj=focus_pt, shift_x=0.0, shift_y=-0.04)

    if MODE in ("hero", "all"):
        scene_path = ROOT / "suspended-estate-v51.blend"
        bpy.ops.file.pack_all()
        lib.link_bundled_images(scene_path)
        bpy.ops.wm.save_as_mainfile(filepath=str(scene_path), relative_remap=False, compress=True)
        lib.render_still(scene, cam_desk, ROOT / "hero-desktop-clean.png", 2880, 1800, samples=160)
        lib.render_still(scene, cam_mob, ROOT / "hero-mobile-clean.png", 780, 1688, samples=160)

    if MODE in ("macro", "all"):
        m1_focus = lib.pivot("M1_Focus", loc=(4.14, -3.10, 4.92))
        c_m1, _ = lib.add_camera("CamMacroGate", loc=(6.15, -5.25, 5.35), target=(4.14, -3.10, 4.92), lens_mm=78.0, fstop=2.8, focus_obj=m1_focus)
        lib.render_still(scene, c_m1, ROOT / "macro-01-policy-gate.png", 1920, 1200, samples=160)

    if MODE in ("storyboard", "all"):
        s1_f = lib.pivot("S1_F", loc=(0.0, -3.02, 0.38))
        s1, _ = lib.add_camera("CamSB01", loc=(2.65, -5.65, 0.90), target=(0.0, -2.85, 0.42), lens_mm=72.0, fstop=2.8, focus_obj=s1_f)
        lib.render_still(scene, s1, ROOT / "storyboard-01-foundation.png", 1920, 1080, samples=120)

        s2_f = lib.pivot("S2_F", loc=(0.0, -1.2, 2.8))
        s2, _ = lib.add_camera("CamSB02", loc=(-8.2, -12.0, 3.0), target=(0.0, 0.0, 3.0), lens_mm=42.0, fstop=4.5, focus_obj=s2_f)
        lib.render_still(scene, s2, ROOT / "storyboard-02-assembly.png", 1920, 1080, samples=120)

        s3_f = lib.pivot("S3_F", loc=(-0.8, 0.2, 2.7))
        s3, _ = lib.add_camera("CamSB03", loc=(3.2, -7.8, 3.45), target=(-0.9, 0.45, 2.7), lens_mm=56.0, fstop=3.5, focus_obj=s3_f)
        lib.render_still(scene, s3, ROOT / "storyboard-03-evidence-verification.png", 1920, 1080, samples=120)

        s4_f = lib.pivot("S4_F", loc=(4.14, -3.10, 4.92))
        s4, _ = lib.add_camera("CamSB04", loc=(8.2, -8.2, 5.95), target=(2.8, -2.2, 4.85), lens_mm=52.0, fstop=3.5, focus_obj=s4_f)
        lib.render_still(scene, s4, ROOT / "storyboard-04-interrupted-release.png", 1920, 1080, samples=120)

        lib.render_still(scene, cam_desk, ROOT / "storyboard-05-hero-settle.png", 1920, 1080, samples=120)

        s6_f = lib.pivot("S6_F", loc=(0.0, 0.0, 3.4))
        s6, _ = lib.add_camera("CamSB06", loc=(11.2, -13.2, 14.0), target=(0.0, 0.0, 3.0), lens_mm=46.0, fstop=6.3, focus_obj=s6_f)
        lib.render_still(scene, s6, ROOT / "storyboard-06-audit-transition.png", 1920, 1080, samples=120)


if __name__ == "__main__":
    build_scene()
