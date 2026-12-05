"""Collect actual rendered files into var/motion/r11/SUMMARY.json.

Only files that exist are recorded. Dimensions and durations come from ffprobe,
not from the build arguments.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
BASE = ROOT / "var" / "motion" / "r11"
WEB = BASE / "web"


def probe(path: Path) -> dict:
    out = subprocess.run([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "stream=width,height,r_frame_rate,nb_frames:format=duration,size",
        "-of", "json", str(path),
    ], capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    stream = data["streams"][0]
    return {
        "path": str(path.relative_to(ROOT)).replace("\\", "/"),
        "width": stream["width"],
        "height": stream["height"],
        "fps": stream["r_frame_rate"],
        "frames": stream.get("nb_frames"),
        "duration_s": round(float(data["format"]["duration"]), 2),
        "bytes": int(data["format"]["size"]),
    }


def main() -> None:
    WEB.mkdir(parents=True, exist_ok=True)
    summary = {
        "generated_by": "tools/motion_r11/summarise.py",
        "root": str(BASE.relative_to(ROOT)).replace("\\", "/"),
        "scenes": {},
        "web": {},
        "absent": [],
    }
    for scene in ("a01v2", "a02", "a05v2", "a06"):
        folder = BASE / scene
        entry = {"renders": {}, "stills": [], "source": None, "receipt": None}
        if not folder.exists():
            summary["absent"].append(scene)
            continue
        for path in sorted(folder.glob("*.mp4")):
            try:
                entry["renders"][path.stem] = probe(path)
            except subprocess.CalledProcessError:
                summary["absent"].append(str(path.relative_to(ROOT)))
        entry["stills"] = sorted(
            str(p.relative_to(ROOT)).replace("\\", "/") for p in folder.glob("*.png")
        )
        blends = sorted(folder.glob("*.blend"))
        if blends:
            entry["source"] = str(blends[-1].relative_to(ROOT)).replace("\\", "/")
        receipt = folder / "receipt.json"
        if receipt.exists():
            entry["receipt"] = str(receipt.relative_to(ROOT)).replace("\\", "/")
        summary["scenes"][scene] = entry

        # Delivery copies with stable names for the frontend integration.
        for stem, name in (
            ("web-960x540", f"{scene}-960x540.mp4"),
            ("web-1280x720", f"{scene}-1280x720.mp4"),
            ("web-720x1280", f"{scene}-720x1280.mp4"),
        ):
            src = folder / f"{stem}.mp4"
            if src.exists():
                dst = WEB / name
                shutil.copyfile(src, dst)
                summary["web"][name] = probe(dst)
        for poster in folder.glob("poster-*.jpg"):
            dst = WEB / f"{scene}-{poster.name}"
            shutil.copyfile(poster, dst)
            summary["web"][dst.name] = {
                "path": str(dst.relative_to(ROOT)).replace("\\", "/"),
                "bytes": dst.stat().st_size,
            }

    (BASE / "SUMMARY.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
