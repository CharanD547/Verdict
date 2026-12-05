"""Measure overflow and capture 390x844 mobile stills for the round-2 laboratory.

Runs the installed Playwright (DevOS runtime Python, no new dependencies) with an
explicit 390x844 viewport, device scale 1 and hidden scrollbars, so a screenshot
is exactly 390x844 device pixels and has no dark band.

    python capture.py measure          # measurement only, writes overflow-report.json
    python capture.py shoot 1 3 4 6    # recapture mobile.png for those families
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[5]
R2 = ROOT / "frontend" / "lab" / "r2"
BASE = "http://127.0.0.1:8765/lab/r2"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

MEASURE = """() => {
  const w = window.innerWidth;
  const offenders = [];
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 && r.height < 1) continue;
    if (r.right > w + 1 || r.left < -1) {
      offenders.push({
        tag: el.tagName.toLowerCase(),
        cls: String(el.className || '').slice(0, 60),
        left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width),
        position: cs.position, overflowX: cs.overflowX,
      });
    }
  }
  return {
    innerWidth: w,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    offenderCount: offenders.length,
    offenders: offenders.slice(0, 8),
  };
}"""


def pages() -> list[tuple[int, int]]:
    found = []
    for number in range(1, 7):
        for index in range(1, 6):
            if (R2 / f"family-{number}" / f"c{index}" / "index.html").exists():
                found.append((number, index))
    return found


def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else "measure"
    targets = pages()
    if mode == "shoot":
        wanted = {int(x) for x in sys.argv[2:]}
        targets = [p for p in targets if p[0] in wanted]

    overflow: dict[str, dict] = {}
    recaptured: dict[int, list[dict]] = {}

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, headless=True, args=["--hide-scrollbars"])
        context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        page = context.new_page()
        for family, index in targets:
            key = f"family-{family}/c{index}"
            url = f"{BASE}/{key}/"
            page.goto(url, wait_until="load")
            page.wait_for_timeout(450)
            result = page.evaluate(MEASURE)
            overflow[key] = result
            print(f"{key}: scrollWidth={result['scrollWidth']} viewport={result['innerWidth']} height={result['scrollHeight']} offenders={result['offenderCount']}")
            if mode == "shoot":
                target = R2 / f"family-{family}" / f"c{index}" / "mobile.png"
                page.screenshot(path=str(target), animations="disabled", caret="hide")
                recaptured.setdefault(family, []).append({
                    "candidate": f"c{index}", "file": f"family-{family}/c{index}/mobile.png",
                    "bytes": target.stat().st_size,
                    "scrollWidth": result["scrollWidth"],
                    "viewport": result["innerWidth"],
                    "pageHeight": result["scrollHeight"],
                })
        browser.close()

    if mode == "measure":
        offenders = {k: v for k, v in overflow.items() if v["scrollWidth"] > v["innerWidth"] + 1}
        (R2 / "overflow-report.json").write_text(json.dumps({
            "kind": "VERDICT_MOBILE_OVERFLOW_REPORT",
            "viewport": {"width": 390, "height": 844},
            "browser": "Chrome via Playwright, --hide-scrollbars, dsf=1",
            "checked": len(overflow),
            "offending": len(offenders),
            "offenders": offenders,
            "all": overflow,
        }, indent=2) + "\n", encoding="utf-8")
        print(f"\noverflow report: {len(offenders)} of {len(overflow)} pages overflow at 390 px")
        for key, value in offenders.items():
            print(" ", key, value["scrollWidth"], "vs", value["innerWidth"], "|", value["offenders"][:2])
    else:
        for family, rows in recaptured.items():
            (R2 / f"family-{family}" / "recapture-report.json").write_text(json.dumps({
                "kind": "MOBILE_RECAPTURE",
                "viewport": {"width": 390, "height": 844},
                "deviceScaleFactor": 1,
                "browser": "Chrome headless via Playwright, --hide-scrollbars",
                "captured": rows,
                "overflow": {r["candidate"]: r["scrollWidth"] - r["viewport"] for r in rows},
            }, indent=2) + "\n", encoding="utf-8")
        print(f"recaptured: {sum(len(v) for v in recaptured.values())} files")


if __name__ == "__main__":
    main()
