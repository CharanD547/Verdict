"""Record The Closing Engine film from COMBO C into evidence/closing-engine-film.mp4.

Adapted from C:\\Users\\tld\\DevOS\\projects\\mortgage\\recordings\\record_intro.py.
Usage: uv run --with playwright python tools/record_film.py [--base http://127.0.0.1:8103]
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
EVIDENCE = ROOT / "evidence"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8103")
    ap.add_argument("--width", type=int, default=1440)
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--tail", type=float, default=1.8)
    args = ap.parse_args()

    EVIDENCE.mkdir(parents=True, exist_ok=True)
    tmp = EVIDENCE / "_raw"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()

    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel="chrome",
            headless=True,
            args=["--autoplay-policy=no-user-gesture-required"],
        )
        ctx = browser.new_context(
            viewport={"width": args.width, "height": args.height},
            record_video_dir=str(tmp),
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
        final_url = page.url
        video = page.video
        ctx.close()
        raw = Path(video.path())
        browser.close()

    webm = EVIDENCE / "closing-engine-film-raw.webm"
    shutil.move(raw, webm)
    shutil.rmtree(tmp, ignore_errors=True)
    mp4 = EVIDENCE / "closing-engine-film.mp4"
    ss = max(0.0, start - 0.3)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-ss",
            f"{ss:.2f}",
            "-i",
            str(webm),
            "-c:v",
            "libx264",
            "-crf",
            "18",
            "-preset",
            "slow",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-an",
            str(mp4),
        ],
        check=True,
    )
    print(f"final_url={final_url} playing={start:.2f}s settled={end:.2f}s")
    print(f"mp4={mp4} ({mp4.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
