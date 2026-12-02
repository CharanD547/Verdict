"""Record the Combo A homepage intro film ("The Closing Engine") to evidence/closing-engine-intro.mp4.

Usage:
  uv run --with playwright python tools/record_film.py [--base http://127.0.0.1:8101]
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
    ap.add_argument("--base", default="http://127.0.0.1:8101")
    ap.add_argument("--width", type=int, default=1440)
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--tail", type=float, default=1.8, help="seconds to hold settled ending frame")
    ap.add_argument("--name", default="closing-engine-intro")
    args = ap.parse_args()

    EVIDENCE.mkdir(parents=True, exist_ok=True)
    tmp_dir = EVIDENCE / "_raw_video"
    shutil.rmtree(tmp_dir, ignore_errors=True)
    tmp_dir.mkdir(parents=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel="chrome",
            headless=True,
            args=["--autoplay-policy=no-user-gesture-required"],
        )
        ctx = browser.new_context(
            viewport={"width": args.width, "height": args.height},
            record_video_dir=str(tmp_dir),
            record_video_size={"width": args.width, "height": args.height},
            reduced_motion="no-preference",
        )
        t0 = time.monotonic()
        page = ctx.new_page()
        page.goto(f"{args.base}/", wait_until="load")
        page.wait_for_function("() => document.documentElement.dataset.state === 'playing'", timeout=30000)
        start = time.monotonic() - t0
        page.wait_for_function("() => document.documentElement.dataset.state === 'settled'", timeout=30000)
        end = time.monotonic() - t0
        page.wait_for_timeout(int(args.tail * 1000))
        video = page.video
        ctx.close()
        raw_path = Path(video.path())
        browser.close()

    webm_tmp = EVIDENCE / f"{args.name}-raw.webm"
    shutil.move(raw_path, webm_tmp)
    shutil.rmtree(tmp_dir, ignore_errors=True)

    mp4_path = EVIDENCE / f"{args.name}.mp4"
    ss = max(0.0, start - 0.35)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-ss",
            f"{ss:.2f}",
            "-i",
            str(webm_tmp),
            "-c:v",
            "libx264",
            "-crf",
            "17",
            "-preset",
            "slow",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-an",
            str(mp4_path),
        ],
        check=True,
    )
    webm_tmp.unlink(missing_ok=True)
    print(f"Film recorded: playing={start:.2f}s settled={end:.2f}s -> {mp4_path}")


if __name__ == "__main__":
    main()
