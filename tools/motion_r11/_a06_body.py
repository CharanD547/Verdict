# ═════════════════════════════ A06 · LEDGER LOOM ═════════════════════════════
def build_a06(portrait=False):
    frames = 216
    scene = setup_scene(frames, exposure=-1.15, refl=0.30, bg_strength=0.24)

    graphite = anodised("graphite", (0.020, 0.022, 0.026), 0.30)
    ally = machined("ally", (0.40, 0.42, 0.46), 0.32, 0.40)
    darksteel = pbr("darksteel", "Metal048A", 1.0, 0.44, normal=0.35)
    brassm = brass()
    white = K.mat("chalk", (0.86, 0.86, 0.82), 0.0, 0.42)
    red = K.mat("red-mark", (0.44, 0.012, 0.020), 0.18, 0.34)
    plate_mat = machined("plate", (0.19, 0.20, 0.23), 0.36, 0.30)
    redglow = emissive("loom-glow", (1.0, 0.05, 0.08), 5.0)

    wall = K.mat("wall", (0.007, 0.008, 0.010), 0.0, 0.92)
    backdrop(scene, wall, floor=False, wall_y=0.85, height=1.35)
    K.plane("bench", (2.2, 1.4), (0, 0, -0.002), pbr("bench", "Concrete048", 0.0, 0.82, normal=0.4))

    # Loom frame ------------------------------------------------------------
    box("loom-base", (0.80, 0.24, 0.050), (0, 0, 0.025), graphite, bevel=0.006)
    box("loom-base-lip", (0.84, 0.27, 0.010), (0, 0, 0.005), darksteel, bevel=0.002)
    for side in (-1, 1):
        box(f"upright-{side}", (0.032, 0.060, 0.690), (side * 0.300, 0, 0.395), graphite, bevel=0.004)
        box(f"upright-foot-{side}", (0.075, 0.090, 0.016), (side * 0.300, 0, 0.058), ally, bevel=0.003)
        for dy in (-0.030, 0.030):
            hexbolt(f"foot-bolt-{side}-{dy}", (side * 0.300, dy, 0.068), ally, r=0.006, depth=0.005)
    box("loom-head", (0.660, 0.060, 0.040), (0, 0, 0.750), graphite, bevel=0.005)
    box("loom-sill", (0.660, 0.060, 0.028), (0, 0, 0.120), graphite, bevel=0.004)
    box("anchor-bar", (0.600, 0.026, 0.014), (0, 0, 0.722), ally, bevel=0.002)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)

    # Thirteen tensioned filaments and their hanging plates -----------------
    xs = [-0.240 + i * 0.040 for i in range(13)]
    plates = []
    for index, x in enumerate(xs):
        crimson = index == 7
        mat = red if crimson else ally
        turn = cyl(f"turnbuckle-{index}", 0.007, 0.018, (x, 0, 0.710), brassm, axis="Z", verts=16)
        filament = cyl(f"filament-{index}", 0.0022, 0.575, (x, 0, 0.440), mat, axis="Z", verts=10)
        collar = cyl(f"collar-{index}", 0.006, 0.008, (x, 0, 0.480), brassm, axis="Z", verts=16)
        plate = box(f"plate-{index}", (0.034, 0.005, 0.024), (x, -0.010, 0.400),
                    red if crimson else plate_mat, bevel=0.0012)
        edge = box(f"plate-edge-{index}", (0.0345, 0.0015, 0.0030), (x, -0.0130, 0.411),
                   brassm, bevel=0.0003)
        tab = box(f"tab-{index}", (0.012, 0.010, 0.010), (x, 0.0, 0.414), darksteel, bevel=0.001)
        for part in (plate, edge, tab):
            part.rotation_euler = (0, math.radians(4), 0)
        plates.append((index, x, plate, tab, crimson))

    # One crimson record sits out of register: lower and twisted.
    crimson_plate = plates[7][2]
    crimson_tab = plates[7][3]
    crimson_plate.location.z = 0.388
    crimson_tab.location.z = 0.402
    crimson_plate.rotation_euler = (0, math.radians(6), 0)

    # Shuttle rail and the travelling shuttle --------------------------------
    cyl("shuttle-rail", 0.0045, 0.760, (0, -0.035, 0.490), ally, axis="X", verts=20)
    shuttle = rig("shuttle-rig", (-0.300, -0.035, 0.447))
    shuttle_body = box("shuttle", (0.090, 0.038, 0.026), (-0.300, -0.035, 0.447), graphite, bevel=0.004)
    shuttle_nose = box("shuttle-nose", (0.030, 0.020, 0.016), (-0.252, -0.030, 0.443), brassm, bevel=0.002)
    finger = box("shuttle-finger", (0.005, 0.005, 0.034), (-0.246, -0.030, 0.421), darksteel, bevel=0.0005)
    for part in (shuttle_body, shuttle_nose, finger):
        attach(part, shuttle)
    box("shuttle-stop", (0.014, 0.040, 0.020), (0.078, -0.030, 0.447), red, bevel=0.002)

    # The tension weight on the crimson filament: it swings when the row jams.
    weight_pivot = rig("weight-pivot", (xs[7], 0, 0.108))
    rod = cyl("weight-rod", 0.003, 0.080, (xs[7], 0, 0.070), ally, axis="Z", verts=12)
    child(rod, weight_pivot)
    weight = cyl("weight", 0.017, 0.044, (xs[7], 0, 0.020), darksteel, axis="Z", verts=28)
    child(weight, weight_pivot)
    for y in (-0.012, 0.012):
        hexbolt(f"weight-bolt-{y}", (xs[7], y, 0.020), brassm, r=0.004, depth=0.004, axis="X")
    box("loom-glow", (0.030, 0.002, 0.004), (xs[7], -0.020, 0.380), redglow, bevel=0.0)

    # Motion: the shuttle aligns each record until the crimson one jams ------
    anim(shuttle, 1, location=(-0.300, -0.035, 0.447))
    anim(shuttle, 34, location=(-0.300, -0.035, 0.447))
    anim(shuttle, 156, location=(0.040, -0.035, 0.447))
    anim(shuttle, 164, location=(0.046, -0.035, 0.447))
    anim(shuttle, 178, location=(0.038, -0.035, 0.447))
    anim(shuttle, 216, location=(0.038, -0.035, 0.447))

    for index, x, plate, tab, crimson in plates:
        hit = 34 + (x + 0.300) / 0.00272
        if index == 7:
            continue
        if index < 7:
            anim(plate, 1, rotation=(0, math.radians(4), 0))
            anim(plate, max(1, hit - 2), rotation=(0, math.radians(4), 0))
            anim(plate, hit + 4, rotation=(0, math.radians(-1.2), 0))
            anim(plate, hit + 10, rotation=(0, 0, 0))
            anim(plate, 1, location=(x, -0.010, 0.400))
            anim(plate, max(1, hit - 2), location=(x, -0.010, 0.400))
            anim(plate, hit + 4, location=(x, -0.010, 0.4105))
            anim(plate, hit + 12, location=(x, -0.010, 0.409))
            anim(tab, 1, rotation=(0, math.radians(4), 0))
            anim(tab, hit + 10, rotation=(0, 0, 0))
        else:
            # The row after the jam never receives its alignment pass.
            anim(plate, 1, rotation=(0, math.radians(4), 0))
            anim(plate, 216, rotation=(0, math.radians(4), 0))

    anim(crimson_plate, 156, rotation=(0, math.radians(6), 0))
    anim(crimson_plate, 168, rotation=(0, math.radians(8.5), 0))
    anim(crimson_plate, 216, rotation=(0, math.radians(7.2), 0))
    anim(crimson_plate, 156, location=(xs[7], -0.010, 0.388))
    anim(crimson_plate, 168, location=(xs[7], -0.010, 0.384))
    anim(crimson_plate, 216, location=(xs[7], -0.010, 0.3845))
    anim(weight_pivot, 1, rotation=(0, 0, 0))
    anim(weight_pivot, 158, rotation=(0, 0, 0))
    anim(weight_pivot, 182, rotation=(0, 0, math.radians(-7)))
    anim(weight_pivot, 202, rotation=(0, 0, math.radians(4)))
    anim(weight_pivot, 216, rotation=(0, 0, math.radians(-1.5)))

    # Engraved legend on the base.
    face_cam = (0.02, -0.65, 0.34)
    text3d("loom-legend", "LEDGER LOOM  ·  REGISTER OF RECORDS", 0.010, (0, -0.122, 0.028),
           white, face=face_cam, extrude=0.001, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    text3d("loom-count", "07 OF 13 ALIGNED  ·  HOLD", 0.0075, (0.20, -0.122, 0.012),
           red, face=face_cam, extrude=0.0006, bevel=0.0001, align_x="CENTER", align_y="CENTER")

    # Light: a hard backlight makes the filaments read; a low warm key on the plates.
    strip("backlight", (0.0, 0.42, 0.52), 60, length=0.70, width=0.028,
          colour=(0.66, 0.80, 1.0), target=(0.0, 0, 0.45))
    lamp("key", (-0.48, -0.52, 0.50), 18, size=0.40, size_y=0.20, colour=(1.0, 0.92, 0.82),
         target=(0.0, -0.02, 0.42))
    lamp("fill", (0.20, -0.60, 0.20), 4, size=0.60, colour=(0.90, 0.94, 1.0), target=(0.0, 0, 0.35))

    if portrait:
        camera(scene, [
            (1, -0.22, -0.78, 0.47), (0.0, 0, 0.405),
            (80, 0.0, -0.64, 0.45), (0.02, 0, 0.405),
            (156, 0.08, -0.52, 0.44), (0.04, 0, 0.40),
            (216, 0.06, -0.48, 0.43), (0.042, 0, 0.398),
        ], lens=72, fstop=2.8, focus=lambda f: (0.04, 0, 0.40))
    else:
        camera(scene, [
            (1, -0.30, -0.86, 0.49), (0.0, 0, 0.405),
            (80, -0.04, -0.70, 0.46), (0.02, 0, 0.405),
            (156, 0.06, -0.56, 0.44), (0.04, 0, 0.40),
            (216, 0.048, -0.50, 0.435), (0.042, 0, 0.398),
        ], lens=68, fstop=2.8, focus=lambda f: (0.04, 0, 0.40))

    ease_all()
    return scene, "a06"


