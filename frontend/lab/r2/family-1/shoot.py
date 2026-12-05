"""Capture family-1 evidence at exact viewport sizes.

Writes desktop.png (1440x900) and mobile.png (390x844) into each candidate
folder and reports document height so overflow is visible in the log.

    ..\\..\\..\\..\\.venv\\Scripts\\python.exe shoot.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
BASE = "http://127.0.0.1:8765/lab/r2/family-1"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CANDIDATES = ["c1", "c2", "c3", "c4", "c5"]
VIEWPORTS = {"desktop": (1440, 900), "mobile": (390, 844)}


def main() -> int:
    results = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=CHROME, headless=True,
            args=["--hide-scrollbars", "--force-device-scale-factor=1"],
        )
        for candidate in CANDIDATES:
            for label, (width, height) in VIEWPORTS.items():
                page = browser.new_page(viewport={"width": width, "height": height},
                                        device_scale_factor=1)
                page.goto(f"{BASE}/{candidate}/", wait_until="load")
                page.evaluate("() => document.fonts.ready")
                page.wait_for_timeout(250)
                metrics = page.evaluate(
                    "() => ({scrollHeight: document.documentElement.scrollHeight,"
                    " scrollWidth: document.documentElement.scrollWidth,"
                    " innerWidth: innerWidth, innerHeight: innerHeight})"
                )
                target = HERE / candidate / f"{label}.png"
                page.screenshot(path=str(target), full_page=False)
                results.append({"candidate": candidate, "viewport": label, **metrics,
                                "file": str(target.relative_to(HERE))})
                page.close()
        browser.close()

    (HERE / "capture-report.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    for row in results:
        flag = "OVERFLOW" if row["scrollHeight"] > row["innerHeight"] + 1 else "fits"
        print(f"{row['candidate']} {row['viewport']:>7} {row['innerWidth']}x{row['innerHeight']} "
              f"scrollH={row['scrollHeight']} {flag}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
