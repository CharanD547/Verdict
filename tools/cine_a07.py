"""A07 · kinetic typography — the printed record as a dimensional object.

A mounted, bevelled card carrying the financial figures travels in depth, tips into
the key light and settles while the camera tracks across it. Raking light gives the
card thickness and a long contact shadow.

    blender -b --factory-startup --python tools/cine_a07.py -- --out var/cine/a07 --preview
"""

from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cine_kit as K  # noqa: E402

FPS = 24
END = 144
LABEL = Path("var/cine/assets/label.png").resolve()


def build():
    scene = K.setup(END, fps=FPS, exposure=-0.6)
    floor_mat = K.mat("floor", (0.018, 0.02, 0.026), 0.0, 0.18)
    graphite = K.mat("graphite", (0.05, 0.052, 0.06), 0.1, 0.45)
    brass = K.mat("brass", (0.62, 0.45, 0.16), 1.0, 0.28)

    K.box("stage", (3.0, 3.0, 0.02), (0, 0, -0.011), floor_mat, bevel=0.001)
    K.box("plinth", (0.52, 0.40, 0.05), (0.0, 0.02, 0.024), graphite, bevel=0.006)
    K.box("plinth-trim", (0.53, 0.41, 0.004), (0.0, 0.02, 0.050), brass, bevel=0.001)

    card = bpy.data.objects.new("card", None)
    bpy.context.scene.collection.objects.link(card)
    card.location = (0.0, 0.05, 0.06)
    card.rotation_euler = (0, 0, 0)

    board = K.box("board", (0.44, 0.30, 0.008), (0, 0, 0.004), graphite, bevel=0.003)
    board.parent = card
    board.location = (0, 0, 0.004)
    sheet = K.label_plane("figures", (0.42, 0.28), (0, 0, 0.0085), (0, 0, 0), LABEL, mirror=False, flip_v=False)
    sheet.parent = card
    sheet.location = (0, 0, 0.0088)

    # Arrival in depth with anticipation, a tipping beat, then a settled hold.
    card.location = (0.0, 0.62, 0.10)
    card.rotation_euler = (math.radians(-6), math.radians(-9), 0)
    card.keyframe_insert("location", frame=12)
    card.keyframe_insert("rotation_euler", frame=12)
    card.location = (0.0, 0.05, 0.06)
    card.rotation_euler = (math.radians(2), math.radians(1.5), 0)
    card.keyframe_insert("location", frame=58)
    card.keyframe_insert("rotation_euler", frame=58)
    card.location = (0.0, 0.03, 0.062)
    card.rotation_euler = (0, 0, 0)
    card.keyframe_insert("location", frame=96)
    card.keyframe_insert("rotation_euler", frame=96)

    K.lamp("rake", (-1.05, -0.70, 0.20), 260, 0.30, target=(0, 0.06, 0.10))
    K.lamp("rim", (0.9, 0.9, 0.55), 60, 0.5, colour=(0.60, 0.72, 1.0), target=(0, 0.02, 0.1))

    focus = bpy.data.objects.new("focus", None)
    bpy.context.scene.collection.objects.link(focus)
    focus.location = (0.0, 0.04, 0.07)
    K.camera([
        (1, (-0.30, -0.92, 0.36), (0.0, 0.10, 0.11)),
        (48, (-0.26, -0.86, 0.34), (0.0, 0.06, 0.09)),
        (96, (-0.22, -0.78, 0.31), (0.0, 0.04, 0.08)),
        (144, (-0.20, -0.70, 0.29), (0.0, 0.03, 0.075)),
    ], lens=55, fstop=5.0, focus=focus)
    return scene


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="var/cine/a07")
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
    frames = [int(f) for f in args.stills.split(",") if f.strip()] if args.stills else [1, 84, 144]
    for frame in frames:
        png = out / f"a07-{frame:03d}.png"
        shots.append({"frame": frame, "png": str(png), "bytes": K.still(scene, frame, png)})
        print(f"KEYFRAME {frame} {png.stat().st_size}")

    preview = None
    if args.preview:
        preview = K.number_and_encode(scene, out, list(range(1, END + 1, 2)), 2, FPS, 720, 450)

    K.receipt(out, {
        "sequence": "A07 kinetic typography",
        "duration_seconds": round(END / FPS, 2),
        "fps": FPS,
        "samples": args.samples,
        "keyframes": shots,
        "preview": str(preview) if preview else None,
        "mechanism": "bevelled card in depth, keyframed arrival and tipping, tracked camera, raking key",
        "seconds": round(time.perf_counter() - started, 1),
    })
    print(f"A07 done {round(time.perf_counter() - started, 1)}s")


if __name__ == "__main__":
    main()
