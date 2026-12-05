# ═════════════════════════════ A01v2 · PRECISION LOCK ═════════════════════════════
def build_a01(portrait=False):
    frames = 216
    scene = setup_scene(frames, exposure=-1.25, refl=0.30, bg_strength=0.26)

    graphite = anodised("graphite", (0.022, 0.024, 0.028), 0.30)
    ally = machined("ally", (0.36, 0.38, 0.42), 0.34, 0.35)
    darksteel = pbr("darksteel", "Metal048A", 1.0, 0.44, normal=0.35)
    brassm = brass()
    white = K.mat("chalk", (0.86, 0.85, 0.80), 0.0, 0.44)
    red = K.mat("red-mark", (0.52, 0.018, 0.028), 0.15, 0.30)
    redglow = emissive("gap-glow", (1.0, 0.05, 0.08), 7.0)
    glassm = glass("gauge-glass", (0.88, 0.93, 0.97), 0.02)

    wall = K.mat("wall", (0.008, 0.009, 0.011), 0.0, 0.94)
    backdrop(scene, wall, floor=False, wall_y=0.95, height=1.5)
    K.plane("bench", (2.6, 1.6), (0, 0, -0.002), K.mat("bench-dark", (0.016, 0.017, 0.020), 0.0, 0.78))
    box("bench-mat", (1.70, 1.05, 0.008), (0, 0, 0.002), K.mat("mat", (0.010, 0.011, 0.013), 0, 0.88), bevel=0.004)

    # Base and bed ------------------------------------------------------------
    box("base", (1.10, 0.46, 0.072), (0, 0, 0.036), graphite, bevel=0.009)
    box("base-lip", (1.14, 0.50, 0.010), (0, 0, 0.007), darksteel, bevel=0.003)
    box("bed", (1.02, 0.39, 0.014), (0, 0, 0.079), darksteel, bevel=0.004)
    for x in (-0.47, 0.0, 0.47):
        hexbolt(f"base-bolt-{x}", (x, -0.216, 0.042), ally, r=0.008, depth=0.006, axis="Y")

    # Twin ways and a visible leadscrew --------------------------------------
    for side in (-1, 1):
        box(f"way-{side}", (0.94, 0.022, 0.016), (0, side * 0.128, 0.096), ally, bevel=0.0022)
        for x in (-0.40, 0.04, 0.38):
            box(f"way-block-{side}-{x}", (0.040, 0.038, 0.010), (x, side * 0.128, 0.087),
                graphite, bevel=0.002)
    screw_rig = rig("leadscrew-rig", (0, 0.172, 0.100))
    shaft = cyl("leadscrew", 0.009, 0.92, (0, 0.172, 0.100), ally, axis="X", verts=32)
    key = box("leadscrew-key", (0.92, 0.0018, 0.0035), (0, 0.172, 0.109), darksteel, bevel=0.0004)
    wheel = cyl("handwheel", 0.048, 0.018, (0.500, 0.172, 0.100), ally, axis="X", verts=48)
    knob = knurl("handwheel-knurl", 0.048, 0.016, (0.500, 0.172, 0.100), ally, axis="X", ribs=44,
                 rib=0.0013, length=0.014)
    hub = cyl("wheel-hub", 0.014, 0.026, (0.503, 0.172, 0.100), brassm, axis="X", verts=24)
    spoke_a = box("wheel-spoke-a", (0.012, 0.004, 0.076), (0.509, 0.172, 0.100), ally, bevel=0.001)
    spoke_b = box("wheel-spoke-b", (0.012, 0.076, 0.004), (0.509, 0.172, 0.100), ally, bevel=0.001)
    for part in [shaft, key, wheel, *knob, hub, spoke_a, spoke_b]:
        attach(part, screw_rig)
    cyl("screw-bearing", 0.020, 0.018, (0.470, 0.172, 0.100), graphite, axis="X", verts=28)

    # Traveling carriage ------------------------------------------------------
    carriage = rig("carriage-rig", (0.60, 0, 0))
    parts = [box("carriage", (0.22, 0.28, 0.034), (0.60, 0, 0.121), ally, bevel=0.005),
             box("carriage-top", (0.235, 0.265, 0.012), (0.60, 0, 0.144), graphite, bevel=0.003),
             box("carriage-nut", (0.080, 0.045, 0.022), (0.60, 0.172, 0.102), brassm, bevel=0.003)]
    rollers = []
    for dx in (-0.075, 0.075):
        for side in (-1, 1):
            roller_rig = rig(f"roller-rig-{dx}-{side}", (0.60 + dx, side * 0.128, 0.096))
            roller = cyl(f"roller-{dx}-{side}", 0.012, 0.020, (0.60 + dx, side * 0.128, 0.096),
                         darksteel, axis="Y", verts=24)
            marker = box(f"roller-mark-{dx}-{side}", (0.0028, 0.0014, 0.021),
                         (0.60 + dx, side * 0.128 - 0.0112, 0.096), red, bevel=0.0)
            attach(roller, roller_rig)
            attach(marker, roller_rig)
            rollers.append(roller_rig)
    for part in parts:
        attach(part, carriage)

    # Cradle and the upright evidence plate ----------------------------------
    cradle = box("cradle", (0.275, 0.105, 0.018), (0.60, 0.010, 0.155), graphite, bevel=0.003)
    back = box("cradle-back", (0.290, 0.016, 0.150), (0.60, 0.072, 0.225), ally, bevel=0.003)
    for part in (cradle, back):
        attach(part, carriage)

    plate_rig = rig("plate-rig", (0.60, 0.010, 0.255))
    plate_rig.rotation_euler = (math.radians(7), 0, 0)
    attach(plate_rig, carriage)
    plate = box("record-plate", (0.235, 0.015, 0.162), (0, 0, 0), ally, bevel=0.0018)
    child(plate, plate_rig)
    shoulder = box("record-shoulder", (0.235, 0.017, 0.008), (0, 0, 0.083), graphite, bevel=0.001)
    child(shoulder, plate_rig)
    inlay = box("plate-inlay", (0.175, 0.0022, 0.036), (0, -0.0088, -0.044), graphite, bevel=0.001)
    child(inlay, plate_rig)
    for name, body, size, loc, mat in (
        ("plate-line", "1,645.68", 0.034, (0, -0.0088, 0.020), white),
        ("plate-cap", "AS RECORDED", 0.0095, (0, -0.0088, -0.002), white),
        ("plate-delta", "+495.00", 0.024, (0, -0.0102, -0.044), red),
    ):
        obj = text3d(name, body, size, (0, 0, 0), mat, extrude=0.0008, bevel=0.0002,
                     align_x="CENTER", align_y="CENTER", flat=True)
        obj.rotation_euler = (math.radians(90), 0, 0)
        obj.parent = plate_rig
        obj.location = loc
    # Hinged side jaws close on the plate once the carriage parks.
    for side in (-1, 1):
        jaw_pivot = rig(f"jaw-pivot-{side}", (0.60 + side * 0.146, -0.005, 0.200))
        attach(jaw_pivot, carriage)
        jaw = box(f"jaw-{side}", (0.016, 0.070, 0.090), (0, 0, 0), ally, bevel=0.002)
        child(jaw, jaw_pivot)
        anim(jaw_pivot, 1, rotation=(0, 0, math.radians(side * 18)))
        anim(jaw_pivot, 96, rotation=(0, 0, math.radians(side * 18)))
        anim(jaw_pivot, 114, rotation=(0, 0, 0))

    # Gauge head, slot lips, guides and micrometer ---------------------------
    head = rig("gauge-head-rig", (0.10, 0, 0.395))
    head_body = box("gauge-body", (0.275, 0.195, 0.055), (0.10, 0, 0.395), graphite, bevel=0.006)
    head_face = box("gauge-face", (0.240, 0.165, 0.006), (0.10, 0, 0.424), ally, bevel=0.002)
    lips = []
    for side in (-1, 1):
        lips.append(box(f"slot-lip-{side}", (0.190, 0.021, 0.020), (0.10, side * 0.0175, 0.361),
                        brassm, bevel=0.002))
    for part in [head_body, head_face, *lips]:
        attach(part, head)
    for side in (-1, 1):
        cyl(f"guide-rod-{side}", 0.008, 0.300, (0.10 + side * 0.104, 0.070, 0.240),
            ally, axis="Z", verts=24)
        bush = cyl(f"guide-bush-{side}", 0.015, 0.028, (0.10 + side * 0.104, 0.070, 0.380),
                   brassm, axis="Z", verts=28)
        attach(bush, head)

    dial = rig("dial-rig", (0.10, -0.108, 0.395))
    attach(dial, head)
    dial_case = cyl("dial-case", 0.030, 0.009, (0, 0, 0), darksteel, axis="Y", verts=48)
    dial_face = cyl("dial-face", 0.025, 0.003, (0, -0.0055, 0), K.mat("dial-paper", (0.55, 0.55, 0.52), 0, 0.5),
                    axis="Y", verts=48)
    child(dial_case, dial)
    child(dial_face, dial)
    for i in range(30):
        a = 2 * math.pi * i / 30
        tick = box(f"dial-tick-{i}", (0.0012, 0.0010, 0.0042 if i % 5 else 0.0068),
                   (math.cos(a) * 0.020, -0.0072, math.sin(a) * 0.020), graphite, bevel=0.0,
                   rot=(0, -a, 0))
        child(tick, dial)
    needle_pivot = rig("needle-pivot", (0.10, -0.115, 0.395))
    attach(needle_pivot, head)
    needle = box("needle", (0.0016, 0.0012, 0.021), (0, 0, 0.0095), red, bevel=0.0)
    child(needle, needle_pivot)
    anim(needle_pivot, 1, rotation=(0, 0, 0))
    anim(needle_pivot, 140, rotation=(0, 0, 0))
    anim(needle_pivot, 160, rotation=(0, -math.radians(212), 0))
    anim(needle_pivot, 178, rotation=(0, -math.radians(198), 0))


    # Feeler arm: a hardened blade tries the slot mouth and stops on the plate.
    feeler = rig("feeler-rig", (0.360, -0.075, 0.355))
    feeler_arm = box("feeler-arm", (0.130, 0.014, 0.009), (-0.065, 0, 0), darksteel, bevel=0.0015)
    blade = box("feeler-blade", (0.050, 0.0030, 0.0055), (-0.155, 0, -0.001), ally, bevel=0.0004)
    for part in (feeler_arm, blade):
        child(part, feeler)
    bracket = box("feeler-bracket", (0.130, 0.026, 0.016), (0.300, -0.075, 0.370),
                  graphite, bevel=0.002)
    attach(bracket, head)
    bpy.context.view_layer.update()
    attach(feeler, head)
    anim(feeler, 1, rotation=(0, 0, math.radians(42)))
    anim(feeler, 168, rotation=(0, 0, math.radians(42)))
    anim(feeler, 188, rotation=(0, 0, math.radians(0)))
    anim(feeler, 198, rotation=(0, 0, math.radians(5)))

    # Crimson light in the unseated slot.
    box("gap-light", (0.170, 0.0020, 0.0020), (0.10, -0.030, 0.3505), redglow, bevel=0.0)
    gap = bpy.data.lights.new("gap-point", type="POINT")
    gap.color = (1.0, 0.05, 0.08)
    gap.shadow_soft_size = 0.015
    gap_obj = bpy.data.objects.new("gap-point", gap)
    scene.collection.objects.link(gap_obj)
    gap_obj.location = (0.10, -0.055, 0.352)
    gap.energy = 0.0
    gap.keyframe_insert("energy", frame=1)
    gap.keyframe_insert("energy", frame=168)
    gap.energy = 18.0
    gap.keyframe_insert("energy", frame=190)
    gap.keyframe_insert("energy", frame=216)

    text3d("head-mark", "VERDICT · 04", 0.0075, (0.175, -0.084, 0.4255), white,
           face=(-0.30, -1.0, 0.42), extrude=0.0004, bevel=0.0001,
           align_x="CENTER", align_y="CENTER")

    # Instrument engraving and scale
    face_cam = (-0.62, -1.20, 0.40)
    text3d("legend", "TOLERANCE COMPARATOR  ·  SERIES 04", 0.0125, (-0.18, -0.234, 0.050),
           white, face=face_cam, extrude=0.0012, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    text3d("legend-2", "CERTIFIED SLOT  0.014", 0.0090, (0.28, -0.234, 0.050), white,
           face=face_cam, extrude=0.001, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    held = text3d("legend-3", "HELD  ·  SLOT NOT SEATED", 0.0100, (0.10, -0.234, 0.026), red,
                  face=face_cam, extrude=0.001, bevel=0.0002, align_x="CENTER", align_y="CENTER")
    anim(held, 1, scale=(0.001, 1, 1))
    anim(held, 178, scale=(0.001, 1, 1))
    anim(held, 196, scale=(1, 1, 1))
    box("scale-rule", (0.80, 0.010, 0.0014), (0, -0.196, 0.0885), darksteel, bevel=0.0)
    for i in range(27):
        box(f"tick-{i}", (0.0012, 0.006 if i % 5 else 0.010, 0.0010),
            (-0.39 + i * 0.030, -0.196, 0.0898), white, bevel=0.0)

    # Mechanism motion
    anim(carriage, 1, location=(0.60, 0, 0))
    anim(carriage, 34, location=(0.60, 0, 0))
    anim(carriage, 96, location=(0.10, 0, 0))
    anim(carriage, 104, location=(0.098, 0, 0))
    anim(carriage, 112, location=(0.10, 0, 0))
    anim(screw_rig, 34, rotation=(0, 0, 0))
    anim(screw_rig, 96, rotation=(math.radians(470), 0, 0))
    for roller_rig in rollers:
        anim(roller_rig, 34, rotation=(0, 0, 0))
        anim(roller_rig, 96, rotation=(0, math.radians(-390), 0))
    anim(head, 1, location=(0.10, 0, 0.500))
    anim(head, 128, location=(0.10, 0, 0.500))
    anim(head, 158, location=(0.10, 0, 0.395))
    anim(head, 166, location=(0.10, 0, 0.397))
    anim(head, 176, location=(0.10, 0, 0.3955))

    # Light: one raking key, a cool rim, a small kick on the plate.
    strip("key", (-0.52, -0.44, 0.78), 34, length=0.55, width=0.060, colour=(0.94, 0.96, 1.0),
          target=(0.02, 0, 0.22))
    lamp("rim", (0.46, 0.28, 0.46), 18, size=0.28, colour=(0.62, 0.76, 1.0), target=(0.10, 0, 0.24))
    lamp("fill", (0.02, -0.80, 0.24), 6, size=0.8, colour=(0.92, 0.95, 1.0), target=(0.08, 0, 0.18))
    strip("plate-kick", (0.10, -0.34, 0.30), 5, length=0.22, width=0.012,
          colour=(1.0, 0.90, 0.80), target=(0.10, 0, 0.27))

    if portrait:
        camera(scene, [
            (1, (-0.48, -1.12, 0.58), (0.10, 0, 0.28)),
            (96, (-0.42, -1.02, 0.52), (0.10, 0, 0.26)),
            (160, (-0.34, -0.94, 0.44), (0.10, 0, 0.27)),
            (216, (-0.28, -0.80, 0.36), (0.10, 0, 0.27)),
        ], lens=66, fstop=4.0, focus=lambda f: (0.10, 0, 0.28 if f > 150 else 0.20))
    else:
        camera(scene, [
            (1, (-0.78, -1.52, 0.62), (0.06, 0, 0.20)),
            (96, (-0.70, -1.42, 0.57), (0.08, 0, 0.22)),
            (158, (-0.58, -1.28, 0.48), (0.10, 0, 0.25)),
            (216, (-0.34, -0.92, 0.37), (0.10, 0, 0.268)),
        ], lens=58, fstop=4.0, focus=lambda f: (0.10, 0, 0.27 if f > 150 else 0.20))

    ease_all()
    return scene, "a01v2"


