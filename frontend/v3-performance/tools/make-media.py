"""Derive responsive delivery renditions from the existing v3-hd masters.

No Blender work: every source here is an already rendered v3-hd asset. The wide
rendition is a byte-identical copy of the v3-hd delivery file, so desktop quality
cannot regress. The narrow rendition and the two film encodes are new.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SOURCE = ROOT.parent / "v3-hd" / "media"
MEDIA = ROOT / "media"
NARROW = MEDIA / "mobile"
SCRUB = MEDIA / "scrub"
REPORT = ROOT / "evidence" / "media-report.json"

FRAMES = range(41)
STILLS = (("hero", "hero"), ("hero-occluder", "hero-occluder"), ("macro", "macro"))
NARROW_SIZE = (1280, 800)
SCRUB_SIZE = (320, 200)

FFMPEG = shutil.which("ffmpeg") or "ffmpeg"


def run(args: list[str]) -> str:
    result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode:
        raise SystemExit(f"failed: {' '.join(args)}\n{result.stderr[-3000:]}")
    return result.stderr


def still(source: Path, target: Path, size: tuple[int, int], quality: int = 86) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        if image.size == size:
            shutil.copy2(source, target)
            return
        image = image.convert("RGBA" if image.mode in {"RGBA", "LA", "P"} else "RGB")
        resized = image.resize(size, Image.LANCZOS)
        resized.save(target, "WEBP", quality=quality, method=6)


def encode(target: Path, scale: tuple[int, int] | None, crf: int) -> None:
    source = SOURCE / "opening0001-0120.mp4"
    args = [FFMPEG, "-y", "-v", "error", "-i", str(source)]
    if scale:
        args += ["-vf", f"scale={scale[0]}:{scale[1]}:flags=lanczos"]
    args += [
        "-c:v", "libx264", "-preset", "slow", "-crf", str(crf),
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
        "-g", "24", "-keyint_min", "24", "-sc_threshold", "0",
        str(target),
    ]
    run(args)


def ssim(candidate: Path, reference: Path, target: tuple[int, int] | None = None) -> float:
    graph = "ssim"
    if target:
        graph = f"[0:v]scale={target[0]}:{target[1]}:flags=lanczos[a];[a][1:v]ssim"
    log = run([FFMPEG, "-v", "info", "-i", str(candidate), "-i", str(reference),
               "-lavfi", graph, "-f", "null", "-"])
    match = re.findall(r"All:([0-9.]+)", log)
    return float(match[-1]) if match else -1.0


def psnr(candidate: Path, reference: Path) -> float:
    log = run([FFMPEG, "-v", "info", "-i", str(candidate), "-i", str(reference),
               "-lavfi", "psnr", "-f", "null", "-"])
    match = re.findall(r"average:([0-9.]+)", log)
    return float(match[-1]) if match else -1.0


def main() -> None:
    MEDIA.mkdir(parents=True, exist_ok=True)
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    report: dict[str, object] = {"renditions": {}, "video": {}}

    # Wide delivery: unchanged bytes from v3-hd, so the desktop path is the master.
    wide = {}
    for index in FRAMES:
        name = f"section-{index:02}.webp"
        shutil.copy2(SOURCE / name, MEDIA / name)
        wide[name] = (MEDIA / name).stat().st_size
    for source, target in STILLS:
        name = f"{target}.webp"
        shutil.copy2(SOURCE / name, MEDIA / name)
        wide[name] = (MEDIA / name).stat().st_size
    report["renditions"]["wide"] = {"size": "1920x1200 / 2560x1600 posters",
                                    "files": len(wide), "bytes": sum(wide.values())}

    # Narrow delivery for phones: the artwork box on a 390 px viewport is 421 CSS
    # px wide mid-scroll, so 1280 px covers a DPR 3 phone at ~3 px per CSS px.
    narrow = {}
    for index in FRAMES:
        name = f"section-{index:02}.webp"
        still(SOURCE / name, NARROW / name, NARROW_SIZE)
        narrow[name] = (NARROW / name).stat().st_size
    for source, target in STILLS:
        name = f"{target}.webp"
        still(SOURCE / name, NARROW / name, NARROW_SIZE)
        narrow[name] = (NARROW / name).stat().st_size
    report["renditions"]["narrow"] = {"size": "1280x800", "files": len(narrow),
                                      "bytes": sum(narrow.values())}

    # Progressive scrub tier: small enough to decode inside a single frame, so a
    # fast drag or a jump never shows an older station.
    scrubs = {}
    for index in FRAMES:
        name = f"section-{index:02}.webp"
        still(SOURCE / name, SCRUB / name, SCRUB_SIZE, quality=72)
        scrubs[name] = (SCRUB / name).stat().st_size
    report["renditions"]["scrub"] = {"size": "320x200", "files": len(scrubs),
                                      "bytes": sum(scrubs.values())}

    # Film encodes. Both are measured against the existing 2560x1600 master.
    master = SOURCE / "opening0001-0120.mp4"
    variants = [
        ("film-2560.mp4", None, 20, "desktop"),
        ("film-1280.mp4", (1280, 800), 23, "mobile"),
    ]
    for name, scale, crf, label in variants:
        target = MEDIA / name
        if target.exists() and target.stat().st_mtime >= master.stat().st_mtime:
            pass  # already encoded from this master
        else:
            encode(target, scale, crf)
        report["video"][name] = {"label": label, "crf": crf,
                                 "bytes": target.stat().st_size,
                                 "ssim_vs_master": round(ssim(target, master, (2560, 1600)), 5)}
    report["video"]["opening0001-0120.mp4"] = {"label": "existing master",
                                               "bytes": master.stat().st_size}

    # Perceived-quality check at the device pixels each profile actually paints.
    # The mobile artwork box is ~421 CSS px wide mid-scroll, so these are the
    # real device widths a phone needs from the narrow rendition.
    displays = {"mobile-dpr1": 421, "mobile-dpr2": 842, "mobile-dpr3": 1263}
    quality = {}
    for label, device_width in displays.items():
        check = {}
        for index in (0, 10, 20, 30, 40):
            ideal = ROOT / "evidence" / "tmp-ideal.png"
            delivered = ROOT / "evidence" / "tmp-delivered.png"
            run([FFMPEG, "-y", "-v", "error", "-i", str(MEDIA / f"section-{index:02}.webp"),
                 "-vf", f"scale={device_width}:-2:flags=lanczos", str(ideal)])
            run([FFMPEG, "-y", "-v", "error", "-i", str(NARROW / f"section-{index:02}.webp"),
                 "-vf", f"scale={device_width}:-2:flags=lanczos", str(delivered)])
            check[f"section-{index:02}"] = {
                "ssim_delivered_vs_ideal": round(ssim(delivered, ideal), 5),
                "ssim_delivered_vs_ideal_db": round(psnr(delivered, ideal), 2)}
        ideal.unlink(missing_ok=True)
        delivered.unlink(missing_ok=True)
        quality[label] = check
    report["narrow_vs_wide_at_display_width"] = quality

    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
