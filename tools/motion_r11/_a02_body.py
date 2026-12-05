# ═════════════════════════════ A02 · OPTICAL CROSS-EXAMINATION ═════════════════════════════
def build_a02(portrait=False):
    frames = 216
    scene = setup_scene(frames, exposure=-1.30, refl=0.28, bg_strength=0.24)

    graphite = anodised("graphite", (0.020, 0.022, 0.026), 0.32)
    ally = machined("ally", (0.48, 0.50, 0.55), 0.28, 0.30)
    darksteel = pbr("darksteel", "Metal048A", 1.0, 0.44, normal=0.4)
    brassm = brass()
    leather = K.mat("bellows", (0.012, 0.012, 0.014), 0.0, 0.70)
    optical = glass("optical", (0.93, 0.96, 1.0), 0.008, 1.52)
    white = K.mat("chalk", (0.88, 0.88, 0.84), 0.0, 0.40)
    red = crimson()
    screen_mat = K.mat("screen", (0.020, 0.022, 0.026), 0.0, 0.55)
    screen_glow = emissive("screen-glow", (0.30, 0.34, 0.37), 0.18)
    lamp_glow = emissive("lamp-filament", (1.0, 0.78, 0.50), 30.0)

    wall = K.mat("wall", (0.007, 0.008, 0.010), 0.0, 0.95)
    backdrop(scene, wall, floor=False, wall_y=0.95, height=1.5)
    K.plane("bench", (2.4, 1.5), (0, 0, -0.002), pbr("bench", "Concrete048", 0.0, 0.82, normal=0.4))

    # Optical bench ----------------------------------------------------------
    box("rail-base", (1.04, 0.34, 0.028), (0.04, 0.03, 0.014), graphite, bevel=0.005)
    box("rail-top", (1.02, 0.32, 0.007), (0.04, 0.03, 0.0315), darksteel, bevel=0.002)
    for ix in range(10):
        for iy in range(3):
            cyl(f"hole-{ix}-{iy}", 0.0048, 0.0018, (-0.42 + ix * 0.102, -0.06 + iy * 0.09, 0.0355),
                graphite, axis="Z", verts=12)
    for x in (-0.42, 0.50):
        hexbolt(f"base-bolt-{x}", (x, -0.135, 0.020), ally, r=0.007, depth=0.005, axis="Y")

    # Lamphouse --------------------------------------------------------------
    box("lamp-foot", (0.085, 0.085, 0.012), (-0.365, 0.035, 0.040), ally, bevel=0.003)
    cyl("lamp-post", 0.011, 0.110, (-0.365, 0.035, 0.101), ally, axis="Z", verts=24)
    box("lamp-bracket", (0.045, 0.060, 0.045), (-0.365, 0.035, 0.155), graphite, bevel=0.004)
    cyl("lamp-body", 0.050, 0.135, (-0.355, 0.035, 0.205), graphite, axis="X", verts=48)
    cyl("lamp-cap", 0.044, 0.014, (-0.424, 0.035, 0.205), ally, axis="X", verts=40)
    cyl("lamp-nose", 0.038, 0.026, (-0.281, 0.035, 0.205), brassm, axis="X", verts=40)
    sphere("condenser", 0.036, (-0.270, 0.035, 0.205), optical, scale=(0.22, 1, 1))
    for i in range(6):
        ring(f"lamp-fin-{i}", 0.052, 0.0028, (-0.404 + i * 0.019, 0.035, 0.205), darksteel,
             axis="X", major_seg=48, minor_seg=8)
    cyl("lamp-emitter", 0.026, 0.005, (-0.288, 0.035, 0.205), lamp_glow, axis="X", verts=32)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        hexbolt(f"lamp-foot-bolt-{i}", (-0.365 + math.cos(a) * 0.030, 0.035 + math.sin(a) * 0.030,
                                        0.047), ally, r=0.005, depth=0.004)
    tube("lamp-cable", [(-0.390, 0.070, 0.160), (-0.330, 0.140, 0.070), (-0.190, 0.115, 0.036),
                        (-0.040, 0.095, 0.034)], 0.0040, K.mat("rubber", (0.006, 0.006, 0.007), 0, 0.62))

    # Document stage with the engraved fee line ------------------------------
    box("stage-foot", (0.080, 0.080, 0.012), (-0.020, 0.030, 0.040), ally, bevel=0.003)
    cyl("stage-post", 0.010, 0.120, (-0.020, 0.030, 0.102), ally, axis="Z", verts=24)
    box("stage-frame", (0.026, 0.165, 0.140), (-0.020, 0.010, 0.190), graphite, bevel=0.004)
    box("stage-platen", (0.003, 0.130, 0.105), (-0.004, 0.010, 0.190), optical, bevel=0.0006)
    box("stage-cap", (0.020, 0.175, 0.012), (-0.020, 0.010, 0.266), ally, bevel=0.003)
    box("document", (0.0016, 0.095, 0.082), (-0.001, 0.010, 0.192),
        K.mat("paper", (0.55, 0.54, 0.49), 0, 0.74), bevel=0.0002)
    text3d("doc-line-a", "1,150.68", 0.012, (0.001, 0.010, 0.208),
           K.mat("ink", (0.015, 0.015, 0.015), 0, 0.6), face=(1.0, 0.01, 0.208),
           extrude=0.0002, bevel=0.0, align_x="CENTER", align_y="CENTER")
    text3d("doc-line-b", "1,645.68", 0.012, (0.001, 0.010, 0.180),
           K.mat("ink2", (0.015, 0.015, 0.015), 0, 0.6), face=(1.0, 0.01, 0.18),
           extrude=0.0002, bevel=0.0, align_x="CENTER", align_y="CENTER")

    # Projection lens on a dovetail carriage ---------------------------------
    lens_x = 0.150
    box("lens-carriage", (0.115, 0.135, 0.022), (lens_x, 0.025, 0.045), ally, bevel=0.004)
    box("lens-dovetail", (0.135, 0.050, 0.014), (lens_x, 0.025, 0.061), darksteel, bevel=0.002)
    cyl("lens-post", 0.012, 0.115, (lens_x, 0.025, 0.125), ally, axis="Z", verts=24)
    box("lens-saddle", (0.032, 0.055, 0.060), (lens_x, 0.025, 0.190), graphite, bevel=0.004)
    cyl("lens-barrel", 0.048, 0.080, (lens_x, 0.025, 0.193), graphite, axis="X", verts=48)
    ring("lens-rim-a", 0.048, 0.005, (lens_x - 0.040, 0.025, 0.193), brassm, axis="X", major_seg=64)
    ring("lens-rim-b", 0.049, 0.004, (lens_x + 0.040, 0.025, 0.193), darksteel, axis="X", major_seg=64)
    sphere("front-element", 0.041, (lens_x + 0.045, 0.025, 0.193), optical, scale=(0.20, 1, 1))
    sphere("rear-element", 0.036, (lens_x - 0.045, 0.025, 0.193), optical, scale=(0.20, 1, 1))
    focus_rig = rig("focus-rig", (lens_x + 0.016, 0.025, 0.193))
    focus_parts = knurl("focus-ring", 0.051, 0.018, (lens_x + 0.016, 0.025, 0.193), ally, axis="X",
                        ribs=46, rib=0.0013, length=0.015)
    for part in focus_parts:
        attach(part, focus_rig)
    ring("aperture-ring", 0.050, 0.0035, (lens_x - 0.020, 0.025, 0.193), brassm, axis="X", major_seg=64)
    for i in range(16):
        a = 2 * math.pi * i / 16
        box(f"aperture-tick-{i}", (0.002, 0.0014, 0.0014),
            (lens_x - 0.020, 0.025 + math.cos(a) * 0.049, 0.193 + math.sin(a) * 0.049),
            white, bevel=0.0, rot=(a, 0, 0))


    # Ground-glass screen, hood and projected figures ------------------------
    screen_rig = rig("screen-rig", (0.345, 0.010, 0.205))
    screen_rig.rotation_euler = (math.radians(90), 0, math.radians(-24))
    screen_parts = [box("screen-panel", (0.245, 0.185, 0.007), (0, 0, 0), screen_mat, bevel=0.002),
                    box("screen-face", (0.228, 0.168, 0.001), (0, 0, 0.0045), screen_glow, bevel=0.0),
                    box("screen-frame-t", (0.265, 0.016, 0.018), (0, 0.092, 0.010), graphite, bevel=0.003),
                    box("screen-frame-b", (0.265, 0.016, 0.018), (0, -0.092, 0.010), graphite, bevel=0.003),
                    box("screen-frame-l", (0.016, 0.200, 0.018), (-0.130, 0, 0.010), graphite, bevel=0.003),
                    box("screen-frame-r", (0.016, 0.200, 0.018), (0.130, 0, 0.010), graphite, bevel=0.003),
                    box("screen-hood-t", (0.245, 0.030, 0.012), (0, 0.096, 0.018), graphite, bevel=0.003),
                    box("screen-hood-b", (0.245, 0.026, 0.012), (0, -0.092, -0.014), graphite, bevel=0.003)]
    for part in screen_parts:
        child(part, screen_rig)

    screen_text = {}
    for key, body, size, pos, mat in (
        ("a", "1,150.68", 0.044, (0, 0.010, 0.0055), white),
        ("b", "1,645.68", 0.044, (0, 0.010, 0.0055), white),
        ("delta", "+495.00", 0.034, (0, -0.062, 0.0055), red),
        ("cap_a", "AS DISCLOSED", 0.0105, (0, 0.070, 0.0055), white),
        ("cap_b", "AS RECORDED", 0.0105, (0, 0.070, 0.0055), white),
        ("cap_delta", "ZERO TOLERANCE", 0.0095, (0, -0.094, 0.0055), red),
    ):
        obj = text3d(f"screen-{key}", body, size, pos, mat, extrude=0.0006, bevel=0.0002,
                     align_x="CENTER", align_y="CENTER", flat=True)
        child(obj, screen_rig)
        screen_text[key] = obj

    for key in screen_text:
        anim(screen_text[key], 1, scale=(0.001, 0.001, 0.001))
    anim(screen_text["a"], 66, scale=(1, 1, 1))
    anim(screen_text["cap_a"], 74, scale=(1, 1, 1))
    anim(screen_text["a"], 128, scale=(0.001, 0.001, 0.001))
    anim(screen_text["cap_a"], 128, scale=(0.001, 0.001, 0.001))
    anim(screen_text["b"], 146, scale=(1, 1, 1))
    anim(screen_text["cap_b"], 152, scale=(1, 1, 1))
    anim(screen_text["delta"], 168, scale=(1, 1, 1))
    anim(screen_text["cap_delta"], 174, scale=(1, 1, 1))

    # Projector spot for the screen face.
    spot = bpy.data.lights.new("projector", type="SPOT")
    spot.spot_size = math.radians(26)
    spot.spot_blend = 0.6
    spot.color = (1.0, 0.90, 0.76)
    spot_obj = bpy.data.objects.new("projector", spot)
    scene.collection.objects.link(spot_obj)
    spot_obj.location = (lens_x + 0.060, 0.025, 0.193)
    K.aim(spot_obj, (0.372, 0.010, 0.205))
    spot.energy = 0.0
    spot.keyframe_insert("energy", frame=1)
    spot.energy = 0.0
    spot.keyframe_insert("energy", frame=40)
    spot.energy = 2.4
    spot.keyframe_insert("energy", frame=90)
    spot.keyframe_insert("energy", frame=216)

    # Focus mechanism: ring and front cell move as the screen is read.
    anim(focus_rig, 60, rotation=(0, 0, 0))
    anim(focus_rig, 132, rotation=(math.radians(150), 0, 0))
    anim(bpy.data.objects["front-element"], 60, location=(lens_x + 0.045, 0.025, 0.193))
    anim(bpy.data.objects["front-element"], 132, location=(lens_x + 0.051, 0.025, 0.193))

    # Lighting: a soft key from the front-left, a cool rim, practical spill.
    lamp("key", (-0.46, -0.62, 0.72), 20, size=0.55, size_y=0.32, colour=(1.0, 0.93, 0.85),
         target=(0.08, 0.02, 0.18))
    strip("rim", (0.36, 0.34, 0.50), 16, length=0.50, width=0.035, colour=(0.60, 0.76, 1.0),
          target=(0.16, 0.02, 0.20))
    lamp("fill", (0.0, -0.86, 0.20), 5, size=0.7, colour=(0.90, 0.94, 1.0), target=(0.05, 0.02, 0.15))
    lamp("lamp-spill", (-0.27, 0.05, 0.24), 6, size=0.12, colour=(1.0, 0.72, 0.45),
         target=(-0.10, 0.02, 0.20))

    if portrait:
        camera(scene, [
            (1, (-0.12, -1.24, 0.40), (0.12, 0.02, 0.20)),
            (70, (-0.10, -1.06, 0.29), (0.18, 0.02, 0.20)),
            (130, (-0.10, -0.92, 0.25), (0.30, 0.01, 0.20)),
            (170, (-0.08, -0.70, 0.21), (0.33, 0.01, 0.205)),
            (216, (-0.10, -0.78, 0.22), (0.32, 0.01, 0.203)),
        ], lens=58, fstop=2.4,
           focus=lambda f: (0.20, 0.02, 0.20) if f < 80 else (0.345 if f < 165 else 0.31, 0.01, 0.205))
    else:
        camera(scene, [
            (1, (-0.24, -1.38, 0.44), (0.10, 0.02, 0.20)),
            (70, (-0.20, -1.20, 0.31), (0.16, 0.02, 0.20)),
            (130, (-0.16, -1.02, 0.26), (0.27, 0.01, 0.20)),
            (170, (-0.10, -0.74, 0.21), (0.33, 0.01, 0.205)),
            (216, (-0.10, -0.82, 0.23), (0.32, 0.01, 0.203)),
        ], lens=52, fstop=2.4,
           focus=lambda f: (0.20, 0.02, 0.20) if f < 80 else (0.345 if f < 165 else 0.31, 0.01, 0.205))

    ease_all()
    return scene, "a02"


