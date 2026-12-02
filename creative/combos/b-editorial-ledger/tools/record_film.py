"""Record the homepage film ("The Closing Engine", Combo B) with Playwright + ffmpeg.

Usage:  uv run --with playwright python tools/record_film.py [--base http://127.0.0.1:8102] [--width 1440 --height 900] [--name film-1440x900]
Needs the build served first:  python -m http.server 8102   (from the combo B folder).
Adapted from projects/mortgage/recordings/record_intro.py (not edited). Writes evidence/<name>.mp4 (trimmed, no audio).
Only GETs the public homepage; the film is the only thing that plays.
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8102")
    ap.add_argument("--width", type=int, default=1440)
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--tail", type=float, default=2.0, help="seconds to keep recording after the film settles")
    ap.add_argument("--theme", default="light", choices=["light", "dark"])
    ap.add_argument("--name", default=None)
    a = ap.parse_args()
    name = a.name or f"film-{a.width}x{a.height}-{a.theme}"

    EVIDENCE.mkdir(exist_ok=True)
    tmp = EVIDENCE / "_raw"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(
            viewport={"width": a.width, "height": a.height}, color_scheme=a.theme,
            record_video_dir=str(tmp), record_video_size={"width": a.width, "height": a.height},
            reduced_motion="no-preference")
        t0 = time.monotonic()
        page = ctx.new_page()
        errors: list[str] = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"{a.base}/index.html", wait_until="load")
        page.wait_for_function("() => document.body.dataset.state === 'playing'", timeout=30000)
        start = time.monotonic() - t0
        page.wait_for_function("() => document.body.dataset.state === 'settled'", timeout=30000)
        end = time.monotonic() - t0
        plate = page.evaluate("document.body.dataset.plate")
        page.wait_for_timeout(int(a.tail * 1000))
        video = page.video
        ctx.close()
        raw = Path(video.path())
        browser.close()

    webm = tmp / f"{name}.webm"
    shutil.move(raw, webm)
    mp4 = EVIDENCE / f"{name}.mp4"
    ss = max(0.0, start - 0.5)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{ss:.2f}", "-i", str(webm), "-c:v", "libx264", "-crf", "20",
                    "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(mp4)], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(mp4)],
                           capture_output=True, text=True)
    print(f"film playing at {start:.2f}s, settled at {end:.2f}s (page clock); plate renderer: {plate}")
    print(f"console errors: {errors or 'none'}")
    print(f"mp4: {mp4}  duration {probe.stdout.strip()}s")


if __name__ == "__main__":
    main()
