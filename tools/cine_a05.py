"""A05 · document choreography — blank pages turn away to reveal the printed record.

Rigid leaves hinged on a spine, deterministic keyframes (no cloth), and the printed
sheet is the bottom leaf: nothing can ever cover the figures because the turning
pages leave the frame before the reveal.

    blender -b --factory-startup --python tools/cine_a05.py -- --out var/cine/a05 --preview
"""

from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cine_kit as K  # noqa: E402

FPS = 24
END = 132
LABEL = Path("var/cine/assets/label-180.png").resolve()


def build():
    scene = K.setup(END, fps=FPS, exposure=-1.35)
    desk = K.mat("desk", (0.05, 0.052, 0.06), 0.0, 0.4)
    paper = K.mat("paper", (0.78, 0.75, 0.67), 0.0, 0.8, sheen=0.3)
    paper2 = K.mat("paper-b", (0.70, 0.68, 0.62), 0.0, 0.82)
    brass = K.mat("brass", (0.60, 0.44, 0.16), 1.0, 0.3)

    K.box("table", (1.5, 1.1, 0.02), (0, 0, -0.011), desk, bevel=0.002)
    K.box("tray", (0.54, 0.40, 0.004), (0, 0, 0.001), brass, bevel=0.002)

    spine_x = -0.21
    sheets = []
    for index, material in enumerate((paper, paper2)):
        z = 0.020 - index * 0.003
        spine = bpy.data.objects.new(f"spine-{index}", None)
        spine.location = (spine_x, 0, z)
        bpy.context.scene.collection.objects.link(spine)
        leaf = K.plane(f"leaf-{index}", (0.40, 0.29), (spine_x, 0, z), material)
        leaf.parent = spine
        leaf.location = (0, 0.145, 0)
        sheets.append(spine)

    # The printed record is the sheet underneath, facing the camera it will be read from.
    K.label_plane("record", (0.40, 0.29), (spine_x + 0.20, 0.0, 0.007), (0, 0, 0), LABEL, mirror=False, flip_v=False)

    for spine, start in zip(sheets, (18, 62)):
        spine.rotation_euler = (0, 0, 0)
        spine.keyframe_insert("rotation_euler", frame=start)
        spine.rotation_euler = (0, math.radians(-172), 0)
        spine.keyframe_insert("rotation_euler", frame=start + 32)

    K.lamp("key", (-0.72, -0.55, 1.0), 22, 0.55, target=(-0.05, 0, 0.04))
    K.lamp("rim", (0.65, 0.7, 0.5), 45, 0.4, colour=(0.62, 0.74, 1.0), target=(0, 0, 0.05))

    K.camera([
        (1, (-0.86, -0.94, 0.62), (0.0, 0.02, 0.02)),
        (44, (-0.72, -0.84, 0.56), (-0.02, 0.01, 0.02)),
        (88, (-0.60, -0.76, 0.50), (-0.04, 0.0, 0.015)),
        (132, (-0.52, -0.70, 0.46), (-0.05, -0.01, 0.012)),
    ], lens=50, fstop=6.3)
    return scene


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="var/cine/a05")
    parser.add_argument("--stills", default="")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--width", type=int, default=960)
    parser.add_argument("--height", type=int, default=600)
    parser.add_argument("--samples", type=int, default=24)
    args = parser.parse_args(argv)
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()

    scene = build()
    scene.cycles.samples = args.samples
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height

    shots = []
    frames = [int(f) for f in args.stills.split(",") if f.strip()] if args.stills else [1, 72, 132]
    for frame in frames:
        png = out / f"a05-{frame:03d}.png"
        shots.append({"frame": frame, "png": str(png), "bytes": K.still(scene, frame, png)})
        print(f"KEYFRAME {frame} {png.stat().st_size}")

    preview = None
    if args.preview:
        preview = K.number_and_encode(scene, out, list(range(1, END + 1, 2)), 2, FPS, 720, 450)

    K.receipt(out, {
        "sequence": "A05 document choreography",
        "duration_seconds": round(END / FPS, 2),
        "fps": FPS,
        "samples": args.samples,
        "keyframes": shots,
        "preview": str(preview) if preview else None,
        "mechanism": "rigid leaves on spine empties, keyframed 172 degree turns, printed sheet revealed underneath",
        "seconds": round(time.perf_counter() - started, 1),
    })
    print(f"A05 done {round(time.perf_counter() - started, 1)}s")


if __name__ == "__main__":
    main()
