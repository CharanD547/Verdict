"""Calibration: which text transform reads correctly from a 3/4 camera?"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cine_kit as K  # noqa: E402

cam = Vector((0.30, -0.52, 0.44))
scene = K.setup(1, width=1100, height=360, samples=12)
K.box("stage", (3.0, 1.6, 0.02), (0, 0, -0.011), K.mat("stage", (0.03, 0.032, 0.04), 0, 0.5))
ink = K.mat("ink", (0.02, 0.02, 0.02), 0, 0.6)

for index, (label, flip_roty, mirror) in enumerate((
    ("plain", False, False),
    ("roty", True, False),
    ("mirror", False, True),
    ("mirror-roty", True, True),
)):
    x = -0.45 + index * 0.30
    centre = Vector((x, 0.0, 0.02))
    obj = K.text("615.00", 0.075, tuple(centre), tuple(cam), ink)
    quat = (cam - centre).to_track_quat("Z", "Y")
    if flip_roty:
        quat = quat @ Quaternion((0, 1, 0), math.pi)
    obj.rotation_quaternion = quat
    if mirror:
        obj.scale.x = -1

K.lamp("key", (-0.7, -0.6, 1.0), 120, 0.5)
K.camera([(1, tuple(cam), (0.0, 0.0, 0.02))], lens=45, fstop=11)
out = Path("var/cine/_textcal").resolve()
out.mkdir(parents=True, exist_ok=True)
K.still(scene, 1, out / "calibration.png")
print("CAL done", (out / "calibration.png").stat().st_size)
