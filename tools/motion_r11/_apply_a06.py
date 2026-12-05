from pathlib import Path

here = Path(__file__).resolve().parent
body_path = here / "_a06_body.py"
s = body_path.read_text(encoding="utf-8")

# refinements judged from the first diagnostics
s = s.replace('''    red = K.mat("red-mark", (0.50, 0.016, 0.026), 0.15, 0.30)
    redglow = emissive("loom-glow", (1.0, 0.05, 0.08), 5.0)''', '''    red = K.mat("red-mark", (0.44, 0.012, 0.020), 0.18, 0.34)
    plate_mat = machined("plate", (0.19, 0.20, 0.23), 0.36, 0.30)
    redglow = emissive("loom-glow", (1.0, 0.05, 0.08), 5.0)''')
s = s.replace('''    box("anchor-bar", (0.600, 0.026, 0.014), (0, 0, 0.722), ally, bevel=0.002)''', '''    box("anchor-bar", (0.600, 0.026, 0.014), (0, 0, 0.722), ally, bevel=0.002)
    box("ledger-rail", (0.620, 0.014, 0.012), (0, 0.014, 0.392), graphite, bevel=0.002)
    for index in range(13):
        x = -0.240 + index * 0.040
        box(f"index-tick-{index}", (0.0012, 0.006, 0.006), (x, 0.006, 0.372), white, bevel=0.0)''')
s = s.replace('''        plate = box(f"plate-{index}", (0.030, 0.006, 0.022), (x, -0.010, 0.400), mat, bevel=0.0012)
        tab = box(f"tab-{index}", (0.012, 0.010, 0.010), (x, 0.0, 0.414), darksteel, bevel=0.001)''', '''        plate = box(f"plate-{index}", (0.034, 0.005, 0.024), (x, -0.010, 0.400),
                    red if crimson else plate_mat, bevel=0.0012)
        edge = box(f"plate-edge-{index}", (0.0345, 0.0015, 0.0030), (x, -0.0130, 0.411),
                   brassm, bevel=0.0003)
        tab = box(f"tab-{index}", (0.012, 0.010, 0.010), (x, 0.0, 0.414), darksteel, bevel=0.001)''')
s = s.replace('''        for part in (plate, tab):
            part.rotation_euler = (0, math.radians(4), 0)''', '''        for part in (plate, edge, tab):
            part.rotation_euler = (0, math.radians(4), 0)''')
for old, new in [
    ('shuttle = rig("shuttle-rig", (-0.300, -0.035, 0.470))', 'shuttle = rig("shuttle-rig", (-0.300, -0.035, 0.447))'),
    ('(-0.300, -0.035, 0.470), ally', '(-0.300, -0.035, 0.447), graphite'),
    ('(-0.252, -0.030, 0.466), brassm', '(-0.252, -0.030, 0.443), brassm'),
    ('(-0.246, -0.030, 0.448), darksteel', '(-0.246, -0.030, 0.421), darksteel'),
    ('(0.078, -0.030, 0.470), red', '(0.078, -0.030, 0.447), red'),
    ('(-0.300, -0.035, 0.470)', '(-0.300, -0.035, 0.447)'),
    ('(0.040, -0.035, 0.470)', '(0.040, -0.035, 0.447)'),
    ('(0.046, -0.035, 0.470)', '(0.046, -0.035, 0.447)'),
    ('(0.038, -0.035, 0.470)', '(0.038, -0.035, 0.447)'),
    ('(-0.36, -0.72, 0.50), (0.0, 0, 0.41)', '-0.30, -0.86, 0.49), (0.0, 0, 0.405'),
    ('(-0.08, -0.54, 0.47), (0.02, 0, 0.405)', '-0.04, -0.70, 0.46), (0.02, 0, 0.405'),
    ('(0.06, -0.40, 0.45), (0.04, 0, 0.40)', '0.06, -0.56, 0.44), (0.04, 0, 0.40'),
    ('(0.045, -0.30, 0.435), (0.042, 0, 0.398)', '0.048, -0.50, 0.435), (0.042, 0, 0.398'),
    ('lens=78, fstop=2.2', 'lens=68, fstop=2.8'),
    ('(-0.26, -0.60, 0.48), (0.02, 0, 0.41)', '-0.22, -0.78, 0.47), (0.0, 0, 0.405'),
    ('(-0.02, -0.46, 0.46), (0.03, 0, 0.405)', '0.0, -0.64, 0.45), (0.02, 0, 0.405'),
    ('(0.10, -0.34, 0.44), (0.04, 0, 0.40)', '0.08, -0.52, 0.44), (0.04, 0, 0.40'),
    ('(0.075, -0.26, 0.43), (0.042, 0, 0.398)', '0.06, -0.48, 0.43), (0.042, 0, 0.398'),
    ('lens=82, fstop=2.2', 'lens=72, fstop=2.8'),
]:
    s = s.replace(old, new)
body_path.write_text(s, encoding="utf-8")

target = here / "build.py"
b = target.read_text(encoding="utf-8")
# remove any previous A06 block, then insert this one before BUILDERS
marker = "# ═════════════════════════════ A06"
if marker in b:
    start = b.index(marker)
    end = b.index('BUILDERS = {', start)
    b = b[:start] + b[end:]
b = b.replace('BUILDERS = {', s + '\nBUILDERS = {', 1)
target.write_text(b, encoding="utf-8")
print("a06 inserted", len(b))
