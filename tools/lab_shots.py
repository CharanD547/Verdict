"""Exact-size screenshots for lab pages, using the installed Chrome headless.

Headless --window-size does not reliably decide the page's layout width, so each
page is rendered inside a frame of exactly the requested size: the screenshot is
then a 1:1 crop of a correctly laid out document, whatever the window does.

    python tools/lab_shots.py --out frontend/lab/r2 \
        --page /lab/r2/family-5/c1/ --page /lab/r2/family-5/c2/
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
]
SIZES = {"desktop": (1440, 900), "wide": (1280, 800), "tablet": (768, 1024), "mobile": (390, 844)}
FRAME_ROOT = "frontend/lab/_shots"

WRAPPER = """<!doctype html>
<html><head><meta charset="utf-8"><title>shot</title>
<style>
  html, body {{ margin: 0; padding: 0; background: #000; overflow: hidden; }}
  iframe {{ display: block; width: {w}px; height: {h}px; border: 0; }}
</style></head>
<body><iframe src="{src}" title="capture"></iframe></body></html>
"""


def find_chrome(explicit: str | None) -> str:
    if explicit and Path(explicit).exists():
        return explicit
    for candidate in CHROME_CANDIDATES:
        if Path(candidate).exists():
            return candidate
    found = shutil.which("chrome") or shutil.which("chrome.exe")
    if found:
        return found
    raise SystemExit("Chrome not found; pass --chrome")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:8765")
    parser.add_argument("--out", required=True, help="workspace-relative output root")
    parser.add_argument("--page", action="append", required=True, help="route, e.g. lab/r2/family-5/c1/")
    parser.add_argument("--chrome", default=None)
    parser.add_argument("--budget", type=int, default=3000, help="virtual time budget in ms")
    parser.add_argument("--sizes", default="", help="comma list: desktop,wide,tablet,mobile")
    args = parser.parse_args()

    chrome = find_chrome(args.chrome)
    root = Path(__file__).resolve().parent.parent
    out_root = Path(args.out)
    if not out_root.is_absolute():
        out_root = root / out_root
    frame_root = root / FRAME_ROOT
    frame_root.mkdir(parents=True, exist_ok=True)

    failures = []
    for raw_route in args.page:
        clean = raw_route.strip("/")
        # A file route must not gain a trailing slash, or the server answers 404.
        route = "/" + clean + ("" if "." in clean.rsplit("/", 1)[-1] else "/")
        parts = route.rstrip("/").split("/")
        family, slug = parts[-2], parts[-1]
        target = out_root / family / slug
        target.mkdir(parents=True, exist_ok=True)
        for label, (width, height) in SIZES.items():
            if args.sizes and label not in [s.strip() for s in args.sizes.split(",")]:
                continue
            shot = target / f"{label}.png"
            if shot.exists():
                shot.unlink()
            wrapper = frame_root / f"{family}-{slug}-{label}.html"
            wrapper.write_text(WRAPPER.format(w=width, h=height, src=route), encoding="utf-8")
            frame_route = "/" + FRAME_ROOT.split("frontend/", 1)[1].strip("/") + "/"
            url = args.base.rstrip("/") + frame_route + wrapper.name
            command = [
                chrome, "--headless=new", "--disable-gpu", "--enable-unsafe-swiftshader",
                "--hide-scrollbars", "--force-device-scale-factor=1", "--no-first-run",
                "--no-default-browser-check", "--disable-extensions",
                f"--window-size={width},{height}", f"--virtual-time-budget={args.budget}",
                f"--screenshot={shot}", url,
            ]
            result = subprocess.run(command, capture_output=True, text=True, timeout=90)
            if shot.exists():
                print(f"{route} {label} {width}x{height} -> {shot}", flush=True)
            else:
                failures.append(f"{route} {label}: {result.stderr.strip()[:200]}")
                print(f"FAILED {route} {label}: {result.stderr.strip()[:300]}", flush=True)

    if failures:
        print("FAILURES " + repr(failures))
        sys.exit(1)


if __name__ == "__main__":
    main()
