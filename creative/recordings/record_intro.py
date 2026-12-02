"""Record the homepage intro film ("The Closing Engine") from a running lender demo.

Usage: uv run --with playwright python record_intro.py [--base http://127.0.0.1:8010] [--width 1440 --height 900]
Writes raw webm + trimmed mp4 into this folder. Read-only: only GETs the public homepage.
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8010")
    ap.add_argument("--width", type=int, default=1440)
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--tail", type=float, default=2.5, help="seconds to keep recording after the film settles")
    ap.add_argument("--name", default="closing-engine-intro")
    a = ap.parse_args()

    tmp = HERE / "_raw"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=["--autoplay-policy=no-user-gesture-required"])
        ctx = browser.new_context(
            viewport={"width": a.width, "height": a.height},
            record_video_dir=str(tmp), record_video_size={"width": a.width, "height": a.height},
            reduced_motion="no-preference")
        t0 = time.monotonic()
        page = ctx.new_page()
        page.goto(f"{a.base}/", wait_until="load")
        # Wait until the film has loaded and is about to play, then note when it actually starts.
        page.wait_for_function("() => document.documentElement.dataset.state === 'playing'", timeout=30000)
        start = time.monotonic() - t0
        page.wait_for_function("() => document.documentElement.dataset.state === 'settled'", timeout=30000)
        end = time.monotonic() - t0
        page.wait_for_timeout(int(a.tail * 1000))
        final_url = page.url
        video = page.video
        ctx.close()
        raw = Path(video.path())
        browser.close()

    webm = HERE / f"{a.name}-raw.webm"
    shutil.move(raw, webm)
    shutil.rmtree(tmp, ignore_errors=True)
    mp4 = HERE / f"{a.name}.mp4"
    ss = max(0.0, start - 0.6)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{ss:.2f}", "-i", str(webm),
                    "-c:v", "libx264", "-crf", "17", "-preset", "slow", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", "-an", str(mp4)], check=True)
    print(f"final url {final_url}; film playing at {start:.2f}s, settled at {end:.2f}s (page clock)")
    print(f"raw  : {webm}")
    print(f"mp4  : {mp4}")


if __name__ == "__main__":
    main()
