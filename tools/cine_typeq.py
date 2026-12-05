"""Two UV combinations at the A07 camera; brass tab marks the sheet's top edge."""

import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cine_kit as K  # noqa: E402

LABEL = Path("var/cine/assets/label.png").resolve()
scene = K.setup(1, width=1100, height=560, samples=16)
K.box("stage", (2.0, 2.0, 0.02), (0, 0, -0.011), K.mat("stage", (0.02, 0.022, 0.028), 0, 0.3))
brass = K.mat("brass", (0.62, 0.45, 0.16), 1, 0.3)

K.label_plane("plain", (0.40, 0.27), (0.0, 0.0, 0.004), (0, 0, 0), LABEL, mirror=False, flip_v=False)
K.box("tab", (0.05, 0.02, 0.006), (0.0, 0.14, 0.007), brass, bevel=0.001)

K.lamp("key", (-0.6, -0.7, 0.9), 150, 0.6)
K.camera([(1, (-0.20, -0.90, 0.40), (0.0, 0.04, 0.05))], lens=50, fstop=11)
out = Path("var/cine/_typeq").resolve()
out.mkdir(parents=True, exist_ok=True)
K.still(scene, 1, out / "orientation.png")
print("TYPEQ done")
