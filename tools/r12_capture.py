"""Capture deterministic beats from the Round 12 cinema studies.

Usage:
  python tools/r12_capture.py five-bays 0 3 6 9 12 14
  python tools/r12_capture.py all
Requires the repository demo server on 127.0.0.1:8768.
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8768/lab/r12-cinema"
OUT = os.path.join("var", "r12", "captures")
PAGES = {
    "five-bays": ("01-five-bays", [0, 2.4, 4.6, 6.4, 8.6, 10.4, 12.2, 14]),
    "sounding": ("02-sounding", [0, 2.6, 4.8, 7.1, 8.2, 10.2, 12.4, 14]),
    "terrain": ("03-terrain", [0, 2.4, 4.6, 6.8, 9.0, 11.2, 13.0, 14.5]),
    "orchard": ("04-orchard", [0, 2.6, 5.0, 7.6, 9.6, 11.2, 12.6, 14]),
}


def shot(page, name, t, width, height, outdir, errors, hold=False):
    page.set_viewport_size({"width": width, "height": height})
    page.goto(f"{BASE}/{PAGES[name][0]}/?capture", wait_until="networkidle")
    page.wait_for_timeout(800)
    page.evaluate("(t) => window.__setFilmTime(t)", t)
    page.wait_for_timeout(2900 if hold else 260)
    suffix = "desktop" if width >= 1000 else "mobile"
    path = os.path.join(outdir, f"{name}-{t:04.1f}-{suffix}.jpg")
    page.screenshot(path=path, type="jpeg", quality=88)
    print("wrote", path)


def main():
    names = sys.argv[1:] or ["all"]
    if names == ["all"]:
        names = list(PAGES)
    times = None
    if names and names[0] in PAGES and len(names) > 1:
        times = [float(x) for x in names[1:]]
        names = [names[0]]
    os.makedirs(OUT, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--use-angle=default"])
        page = browser.new_page(device_scale_factor=1)
        page.on("console", lambda msg: errors.append(f"console:{msg.type}:{msg.text}") if msg.type == "error" else None)
        page.on("pageerror", lambda err: errors.append(f"pageerror:{err}"))
        for name in names:
            beats = times or PAGES[name][1]
            for i, t in enumerate(beats):
                shot(page, name, t, 1440, 900, OUT, errors, hold=(i == len(beats) - 1))
            final = beats[-1]
            shot(page, name, final, 390, 844, OUT, errors, hold=True)
        browser.close()
    if errors:
        print("\nERRORS")
        for e in errors:
            print(e)
    else:
        print("\nNo console or page errors.")


if __name__ == "__main__":
    main()
