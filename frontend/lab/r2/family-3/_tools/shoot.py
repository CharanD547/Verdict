"""Capture desktop and mobile evidence for family-3 candidates.

Uses the repo's existing Playwright + installed Chrome (no new dependency, no
browser tab in the shared task panel). Writes into each candidate directory.

    .venv/Scripts/python.exe frontend/lab/r2/family-3/_tools/shoot.py
"""

from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8765/lab/r2/family-3"
ROOT = Path(__file__).resolve().parent.parent
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SIZES = {"desktop": (1440, 900), "mobile": (390, 844)}


def main() -> None:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=CHROME, headless=True,
                                            args=["--hide-scrollbars", "--force-device-scale-factor=1"])
        for index in range(1, 6):
            folder = ROOT / f"c{index}"
            page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
            errors = []
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.goto(f"{BASE}/c{index}/", wait_until="load")
            page.wait_for_timeout(700)
            for name, (width, height) in SIZES.items():
                page.set_viewport_size({"width": width, "height": height})
                page.wait_for_timeout(450)
                target = folder / f"{name}.png"
                page.screenshot(path=str(target), full_page=False)
                print(f"c{index} {name} {width}x{height} -> {target.name} ({target.stat().st_size} bytes)")
            print(f"c{index} console_errors={len(errors)} {errors[:3]}")
            page.close()
        browser.close()


if __name__ == "__main__":
    main()
