# ═════════════════════════════ A05v2 · FINANCIAL TYPOGRAPHY ═════════════════════════════
def build_a05(portrait=False):
    frames = 192
    scene = setup_scene(frames, exposure=-1.15, refl=0.35, bg_strength=0.26)

    graphite = anodised("graphite", (0.020, 0.022, 0.026), 0.26)
    wall_mat = K.mat("wall", (0.005, 0.006, 0.008), 0.0, 0.88)
    steel = machined("steel", (0.23, 0.24, 0.27), 0.26, 0.50)
    alloy = machined("alloy", (0.18, 0.19, 0.22), 0.32, 0.30)
    brassm = brass()
    white = K.mat("chalk", (0.88, 0.87, 0.83), 0.0, 0.38)
    red_type = K.mat("red-type", (0.30, 0.005, 0.012), 0.10, 0.36)

    K.plane("bench", (2.6, 1.5), (0, -0.1, -0.001), pbr("bench", "Metal051A", 1.0, 0.42, normal=0.3))
    box("wall", (3.0, 0.04, 1.20), (0, 0.46, 0.60), wall_mat, bevel=0.002)
    box("wall-gap", (3.0, 0.045, 0.008), (0, 0.446, 0.105),
        K.mat("shadow-gap", (0.003, 0.003, 0.004), 0.0, 0.92), bevel=0.0)

    bodies = ["495.00", "+", "120.00", "=", "615.00"]
    wide_sizes = [0.106, 0.068, 0.106, 0.068, 0.118]
    portrait_sizes = [0.076, 0.050, 0.076, 0.050, 0.086]

    temp = []
    for body, size in zip(bodies, wide_sizes):
        temp.append(text3d(f"measure-{body}", body, size, (0, 0, 0), white, extrude=0.02, bevel=0.0012))
    wide_widths = [obj.dimensions.x for obj in temp]
    for obj in temp:
        bpy.data.objects.remove(obj, do_unlink=True)
    temp = []
    for body, size in zip(bodies, portrait_sizes):
        temp.append(text3d(f"measure-p-{body}", body, size, (0, 0, 0), white, extrude=0.02, bevel=0.0012))
    portrait_widths = [obj.dimensions.x for obj in temp]
    for obj in temp:
        bpy.data.objects.remove(obj, do_unlink=True)

    gap = 0.042
    base_z = 0.210

    if portrait:
        # Portrait composition: a vertical type magazine. Each carrier is pushed
        # forward out of its slot, so the equation assembles top to bottom.
        sizes = portrait_sizes
        widths = portrait_widths
        stack_z = [0.660, 0.552, 0.452, 0.344, 0.232]
        positions = [(0.0, z) for z in stack_z]
        box("pframe-base", (0.70, 0.30, 0.110), (0, 0.02, 0.055), graphite, bevel=0.008)
        box("pframe-base-lip", (0.74, 0.33, 0.012), (0, 0.02, 0.006), steel, bevel=0.003)
        for side in (-1, 1):
            cyl(f"ppost-{side}", 0.011, 0.720, (side * 0.185, 0.020, 0.470), steel, axis="Z", verts=28)
            box(f"ppost-foot-{side}", (0.060, 0.060, 0.018), (side * 0.185, 0.020, 0.118), alloy, bevel=0.003)
            hexbolt(f"ppost-bolt-{side}", (side * 0.185, -0.010, 0.118), steel, r=0.007, depth=0.005, axis="Y")
        box("prail-top", (0.430, 0.055, 0.026), (0, 0.02, 0.828), graphite, bevel=0.004)
        box("prail-bottom", (0.430, 0.055, 0.018), (0, 0.02, 0.128), graphite, bevel=0.004)
        box("magazine", (0.400, 0.100, 0.640), (0, 0.115, 0.490), graphite, bevel=0.006)
        for index, z in enumerate(stack_z):
            box(f"mag-slot-{index}", (0.360, 0.006, 0.026), (0, 0.063, z),
                K.mat(f"slot-{index}", (0.004, 0.004, 0.005), 0.0, 0.9), bevel=0.0)
        label_positions = None
    else:
        sizes = wide_sizes
        widths = wide_widths
        total = sum(widths) + gap * 4
        cursor = -total / 2
        positions = []
        for width in widths:
            positions.append((cursor + width / 2, base_z))
            cursor += width + gap
        box("plinth", (1.78, 0.24, 0.185), (0, 0.02, 0.0925), graphite, bevel=0.008)
        box("plinth-lip", (1.84, 0.28, 0.012), (0, 0.02, 0.006), alloy, bevel=0.003)
        box("channel", (1.64, 0.105, 0.016), (0, -0.010, 0.190),
            K.mat("channel", (0.006, 0.006, 0.008), 0.0, 0.72), bevel=0.002)
        for x in (-0.72, 0.72):
            hexbolt(f"plinth-bolt-{x}", (x, -0.115, 0.070), steel, r=0.008, depth=0.006, axis="Y")
        label_positions = positions

    groups = {}
    for index, (body, size, (px, pz), width) in enumerate(zip(bodies, sizes, positions, widths)):
        material = red_type if index == 4 else steel
        g = rig(f"carrier-{index}", (px, 0, pz))
        if index in (1, 3):
            sign = box(f"insert-{index}", (0.052, 0.022, 0.068 if index == 1 else 0.040),
                       (px, -0.006, pz + (0.030 if index == 1 else 0.018)), graphite, bevel=0.002)
            gl = text3d(f"sign-{index}", body, size, (px, -0.019, pz + 0.012), white,
                        face=(px, -1.0, pz), extrude=0.003, bevel=0.0006,
                        align_x="CENTER", align_y="CENTER")
            attach(sign, g)
            attach(gl, g)
            if portrait:
                anim(g, 1, location=(px, 0.105, pz))
                anim(g, 70 if index == 1 else 138, location=(px, 0.105, pz))
                anim(g, 86 if index == 1 else 152, location=(px, 0.005, pz))
                anim(g, 90 if index == 1 else 156, location=(px, 0.0, pz))
            else:
                anim(g, 1, location=(px, 0, pz - 0.40))
                anim(g, 54 if index == 1 else 118, location=(px, 0, pz - 0.40))
                anim(g, 78 if index == 1 else 140, location=(px, 0, pz + 0.004))
                anim(g, 84 if index == 1 else 146, location=(px, 0, pz))
            groups[index] = g
            continue
        carrier = box(f"carrier-block-{index}", (width + 0.038, 0.062, 0.016),
                      (px, 0.010, pz - 0.004),
                      K.mat(f"carrier-mat-{index}", (0.008, 0.009, 0.011), 0.0, 0.58), bevel=0.002)
        collar_a = cyl(f"collar-{index}-a", 0.016, 0.020, (px - width / 2 - 0.030, 0.020, pz),
                       alloy, axis="Z", verts=20)
        collar_b = cyl(f"collar-{index}-b", 0.016, 0.020, (px + width / 2 + 0.030, 0.020, pz),
                       alloy, axis="Z", verts=20)
        obj = text3d(f"figure-{index}", body, size, (px, -0.004, pz), material,
                     face=(px, -1.0, pz), extrude=0.024 if index != 4 else 0.030,
                     bevel=0.0016, align_x="CENTER", align_y="BOTTOM")
        for part in (carrier, collar_a, collar_b, obj):
            attach(part, g)
        groups[index] = g


    p0 = groups[0]
    if portrait:
        anim(p0, 1, location=(positions[0][0], 0.105, positions[0][1]))
        anim(p0, 20, location=(positions[0][0], 0.105, positions[0][1]))
        anim(p0, 38, location=(positions[0][0], 0.005, positions[0][1]))
        anim(p0, 44, location=(positions[0][0], 0.0, positions[0][1]))
    else:
        anim(p0, 1, location=(positions[0][0] - 0.18, 0, positions[0][1]))
        anim(p0, 16, location=(positions[0][0] - 0.18, 0, positions[0][1]))
        anim(p0, 52, location=(positions[0][0], 0, positions[0][1]))
        anim(p0, 58, location=(positions[0][0] + 0.004, 0, positions[0][1]))
        anim(p0, 64, location=(positions[0][0], 0, positions[0][1]))

    p2 = groups[2]
    if portrait:
        anim(p2, 1, location=(positions[2][0], 0.105, positions[2][1]))
        anim(p2, 92, location=(positions[2][0], 0.105, positions[2][1]))
        anim(p2, 110, location=(positions[2][0], 0.005, positions[2][1]))
        anim(p2, 116, location=(positions[2][0], 0.0, positions[2][1]))
    else:
        anim(p2, 1, location=(positions[2][0] + 0.66, 0, positions[2][1]))
        anim(p2, 74, location=(positions[2][0] + 0.66, 0, positions[2][1]))
        anim(p2, 104, location=(positions[2][0], 0, positions[2][1]))
        anim(p2, 110, location=(positions[2][0] - 0.003, 0, positions[2][1]))
        anim(p2, 116, location=(positions[2][0], 0, positions[2][1]))

    p4 = groups[4]
    if portrait:
        anim(p4, 1, location=(positions[4][0], 0.105, positions[4][1]))
        anim(p4, 158, location=(positions[4][0], 0.105, positions[4][1]))
        anim(p4, 172, location=(positions[4][0], 0.005, positions[4][1]))
        anim(p4, 178, location=(positions[4][0], 0.0, positions[4][1]))
        anim(p4, 184, location=(positions[4][0], 0.0, positions[4][1] - 0.0015))
        anim(p4, 190, location=(positions[4][0], 0.0, positions[4][1]))
    else:
        anim(p4, 1, location=(positions[4][0] + 0.78, 0, positions[4][1]))
        anim(p4, 148, location=(positions[4][0] + 0.78, 0, positions[4][1]))
        anim(p4, 172, location=(positions[4][0], 0, positions[4][1]))
        anim(p4, 180, location=(positions[4][0] + 0.004, 0, positions[4][1]))
        anim(p4, 186, location=(positions[4][0], 0, positions[4][1]))


    # Lighting: a raking strip reveals the bevels; a cool rim separates the wall.
    key = strip("rake", (-0.46, -0.78, 0.56), 46, length=0.90, width=0.030,
                colour=(1.0, 0.98, 0.95), target=(0.02, 0, 0.26))
    anim(key, 1, location=(-0.30, -0.86, 0.58))
    anim(key, 40, location=(-0.20, -0.80, 0.55))
    strip("rim", (0.46, 0.26, 0.55), 38, length=0.60, width=0.028,
          colour=(0.58, 0.74, 1.0), target=(0.05, 0, 0.24))
    lamp("ambient", (0.0, -1.20, 0.62), 6, size=1.2, colour=(1.0, 0.96, 0.92),
         target=(0.0, 0, 0.24))

    if portrait:
        camera(scene, [
            (1, (0.02, -1.26, 0.41), (0.0, 0.02, 0.45)),
            (96, (0.00, -1.19, 0.40), (0.0, 0.02, 0.44)),
            (192, (-0.02, -1.13, 0.39), (0.0, 0.02, 0.43)),
        ], lens=50, fstop=4.0, focus=lambda f: (0, 0.0, 0.46))
    else:
        camera(scene, [
            (1, (-0.317, -1.02, 0.49), (-0.317, 0.0, 0.262)),
            (54, (-0.317, -1.00, 0.48), (-0.317, 0.0, 0.260)),
            (96, (-0.001, -0.98, 0.48), (-0.001, 0.0, 0.260)),
            (148, (0.152, -0.96, 0.48), (0.152, 0.0, 0.260)),
            (168, (0.315, -0.95, 0.47), (0.315, 0.0, 0.282)),
            (192, (0.315, -0.88, 0.46), (0.315, 0.0, 0.290)),
        ], lens=60, fstop=4.0, focus=lambda f: (0.315 if f > 168 else 0.0, 0.0, 0.275))

    ease_all()
    return scene, "a05v2"


