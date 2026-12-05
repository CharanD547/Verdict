"""Write honest, scene-specific receipts and a delivery table from files on disk.

Run after all renders. Nothing is marked present unless ffprobe can read it.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
BASE = ROOT / "var" / "motion" / "r11"

DEFECTS = {
    "a01v2": [
        "The retained 960x540 preview was rendered before the bench was darkened; it still shows the light concrete bench. The delivered master and portrait use the corrected build.",
        "The feeler arm reads as a bracket projecting from the head; its pivot is plausible but the silhouette is not elegant.",
        "At the wide opening angle the 6 in the plate briefly reads like a 4; the settled close is unambiguous.",
    ],
    "a02": [
        "The lens and the screen are separate objects on the bench; the light path is implied by a spot, not by a visible beam or tube.",
        "The screen reads as a dark display rather than a ground-glass projection surface.",
        "No master or portrait render exists for this scene.",
    ],
    "a05v2": [
        "preview.mp4 is the rejected first composition (low camera, bottom-heavy). It is retained only as a record; use the master or web delivery clip.",
        "The master is 1440x810, not 1920x1080: a 1080p test measured about 5.1 s/frame, which did not fit the remaining render window. The measured 1440x810 render ran at about 3.0 s/frame.",
        "The portrait is 720x1280, not 1080x1920: a 1080x1920 test measured about 4.9 s/frame. The 720x1280 render is the delivery-resolution portrait, not a full portrait master.",
        "The final frame holds 615.00 low in the 16:9 frame with a large dark upper field. That field is usable for overlaid page copy, but it is not a tight typographic composition.",
        "Wall labels were removed after diagnostics showed them clipping at the top edge; the fee names are left to the page typography instead of the render.",
    ],
    "a06": [
        "Diagnostics only. No sequence, master or portrait exists.",
        "The register reads closer to hanging tags than to a precision loom; the shuttle is a block rather than an articulated mechanism.",
    ],
}

REVIEW = {
    "a01v2": "Accepted as the C1 hero: the corrected bench is dark, the slot grips the plate, and the 1440x810 master resolves 1,645.68 / +495.00 on a settled close. The retained preview is the older light-bench study, not the delivery master.",
    "a02": "Accepted as an optical reveal: the screen resolves 1,150.68 -> 1,645.68 -> +495.00 with rack focus. The optical train is not physically continuous. No master.",
    "a05v2": "Accepted as the strongest sequence: the equation assembles mechanically, 615 is the only crimson figure, and the master is clean at 1440x810. The composition is deliberately low in frame and leaves headroom for page copy.",
    "a06": "Rejected for production in this round: the idea is legible but the object language is not yet premium. Diagnostics are kept as evidence of the direction.",
}


def probe(path: Path) -> dict | None:
    try:
        out = subprocess.run([
            "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
            "stream=width,height,r_frame_rate,nb_frames:format=duration,size",
            "-of", "json", str(path),
        ], capture_output=True, text=True, check=True).stdout
    except Exception:  # noqa: BLE001
        return None
    data = json.loads(out)
    st = data["streams"][0]
    return {
        "width": st["width"], "height": st["height"], "fps": st["r_frame_rate"],
        "frames": st.get("nb_frames"), "duration_s": round(float(data["format"]["duration"]), 2),
        "bytes": int(data["format"]["size"]),
        "path": str(path.relative_to(ROOT)).replace("\\", "/"),
    }


def main() -> None:
    rows = []
    for scene in ("a01v2", "a02", "a05v2", "a06"):
        folder = BASE / scene
        if not folder.exists():
            continue
        receipt_path = folder / "receipt.json"
        receipt = json.loads(receipt_path.read_text()) if receipt_path.exists() else {"scene": scene}
        receipt["scene"] = scene
        receipt["defects"] = DEFECTS[scene]
        receipt["review"] = REVIEW[scene]
        receipt["omitted"] = [
            "No A03v2 rebuild; var/motion/a03 retains its recorded suspended-panes defect."
            if scene == "a01v2" else "None beyond the defects above."
        ]
        receipt.setdefault("renders", {})
        for path in sorted(folder.glob("*.mp4")):
            info = probe(path)
            if info:
                receipt["renders"][path.stem] = {
                    **receipt["renders"].get(path.stem, {}), **info,
                }
        receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")

        files = []
        for kind in ("preview", "master-*", "portrait-*", "web-*"):
            for path in sorted(folder.glob(f"{kind}.mp4")):
                info = probe(path)
                if info:
                    files.append(info)
        rows.append((scene, receipt.get("review", ""), files))

    lines = [
        "# Round 11 motion — delivery record",
        "",
        "Generated from files that exist under `var/motion/r11/` and from ffprobe.",
        "Nothing below is projected or pending.",
        "",
        "## Rendered files",
        "",
        "| Scene | File | Dimensions | Frames | Duration | Size |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for scene, _, files in rows:
        for info in files:
            lines.append(
                f"| {scene} | `{info['path']}` | {info['width']}x{info['height']} | "
                f"{info['frames']} | {info['duration_s']}s | {info['bytes'] // 1024} KB |"
            )
    lines += [
        "",
        "## Review",
        "",
    ]
    for scene, review, _ in rows:
        lines.append(f"- **{scene}** — {review}")
    lines += [
        "",
        "## Explicitly not delivered",
        "",
        "- No 1920x1080 A05 master. Measured 1080p at about 5.1 s/frame; the finished master is 1440x810 at about 3.0 s/frame.",
        "- No 1080x1920 A05 portrait. Measured 1080x1920 at about 4.9 s/frame; the finished portrait is 720x1280.",
        "- No A02 master or portrait. A01 and A05 now have 1440x810 masters and 720x1280 portraits.",
        "- No A06 sequence. Diagnostics only.",
        "- No A03v2 rebuild.",
        "",
        "## Financial content",
        "",
        "A05v2 contains exactly `495.00 + 120.00 = 615.00`, the representative fee-tolerance",
        "cure. The separate 494.88 finance-charge understatement and the APR change are not",
        "in this equation and are not implied by it.",
        "",
        "## Provenance",
        "",
        "Blender 5.2.5 / Cycles / OptiX, denoised, 24 fps. Sources in `tools/motion_r11/` and",
        "`var/motion/r11/<scene>/*.blend`. Materials: ambientCG CC0 (Metal048A, Concrete048),",
        "Poly Haven studio_small_09 HDRI (CC0), procedural machined steel. Typeface Bahnschrift",
        "(installed Windows font, baked into the scene). No third-party models or footage.",
        "",
        "Round 10 sources (`var/motion/a01`, `a03`, `a05`, `tools/motion_r10/`) were not modified.",
    ]
    (BASE / "DELIVERY.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
