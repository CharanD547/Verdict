"""Exact-viewport capture + measurement for round 3 evidence.

Uses the DevOS runtime Python (Playwright is installed there) with the system
Chrome. Never reuses the preview panel: every capture sets its own viewport so
the PNG is the page at 1440x900 or 390x844, device scale 1.

    python capture.py shot --url URL --out PATH --width 1440 --height 900
    python capture.py baseline --base http://127.0.0.1:8765 --out DIR
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

MEASURE = """() => {
  const interactive = document.querySelectorAll('a[href], button, input, select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])');
  let minFont = Infinity, minFontText = "";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = (node.textContent || "").trim();
    if (text.length < 2) continue;
    const el = node.parentElement;
    if (!el) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) continue;
    const size = parseFloat(style.fontSize);
    if (size && size < minFont) { minFont = size; minFontText = text.slice(0, 40); }
  }
  const hero = document.querySelector('#hero-stage, #hero-video, #hero-canvas, .hero, main') || document.body;
  const video = document.querySelector('video');
  const canvas = document.querySelector('canvas');
  return {
    url: location.href,
    title: document.title,
    innerWidth,
    innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    bodyTextLength: (document.body.innerText || "").replace(/\\s+/g, " ").trim().length,
    interactiveCount: interactive.length,
    minFontSize: Number.isFinite(minFont) ? Math.round(minFont * 100) / 100 : null,
    minFontSample: minFontText,
    heroTag: hero.tagName.toLowerCase(),
    heroId: hero.id || null,
    heroDataset: Object.assign({}, document.documentElement.dataset),
    heroState: {
      hasVideo: Boolean(video),
      videoReadyState: video ? video.readyState : null,
      videoSrc: video ? (video.currentSrc || video.src || "").split("/").pop() : null,
      hasCanvas: Boolean(canvas),
      canvasHidden: canvas ? canvas.hidden : null,
    },
  };
}"""

WIDE = [("a", "body *"), ("a", "header *"), ("a", "main *"), ("a", "footer *")]


def settle(page, ms: int = 1800) -> None:
    page.wait_for_timeout(ms)


def overflow_offenders(page):
    return page.evaluate("""() => {
      const w = innerWidth;
      const out = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > w + 1 || r.left < -1) {
          out.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 40),
                     left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) });
        }
      }
      return out.slice(0, 25);
    }""")


def shot(args) -> None:
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True)
        page = browser.new_page(viewport={"width": args.width, "height": args.height}, device_scale_factor=1)
        page.goto(args.url, wait_until="load")
        settle(page, args.settle)
        page.screenshot(path=str(out), full_page=bool(args.full_page))
        data = page.evaluate(MEASURE)
        data["viewportRequested"] = [args.width, args.height]
        data["file"] = str(out)
        if data["overflowX"] > 1:
            data["offenders"] = overflow_offenders(page)
        browser.close()
    print(json.dumps(data, indent=2))
    if data["overflowX"] > 1:
        print("HORIZONTAL OVERFLOW", data["overflowX"], file=sys.stderr)


def baseline(args) -> None:
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    pages = [("dossier", args.base.rstrip("/") + "/dossier/"),
             ("workspace", args.base.rstrip("/") + "/workspace/")]
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True)
        for name, url in pages:
            for label, width, height in (("desktop", 1440, 900), ("mobile", 390, 844)):
                page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
                page.goto(url, wait_until="load")
                settle(page, 2600)
                target = out / f"{name}-{label}.png"
                page.screenshot(path=str(target))
                data = page.evaluate(MEASURE)
                data.update({"surface": name, "profile": label, "viewport": [width, height],
                             "file": str(target)})
                if data["overflowX"] > 1:
                    data["offenders"] = overflow_offenders(page)
                results.append(data)
                page.close()
                print(f"{name} {label}: {width}x{height} -> {target}", flush=True)
        browser.close()
    (out / "measurements.json").write_text(json.dumps({"kind": "BASELINE_MEASUREMENTS", "pages": results}, indent=2) + "\n",
                                           encoding="utf-8")
    for row in results:
        print(f"{row['surface']}/{row['profile']}: overflow {row['overflowX']}px · text {row['bodyTextLength']} · "
              f"interactive {row['interactiveCount']} · min font {row['minFontSize']} · hero {row['heroTag']}"
              f" video={row['heroState']['hasVideo']} canvas={row['heroState']['hasCanvas']} state={row['heroDataset']}")


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="mode", required=True)
    s = sub.add_parser("shot")
    s.add_argument("--url", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--width", type=int, default=1440)
    s.add_argument("--height", type=int, default=900)
    s.add_argument("--settle", type=int, default=1500)
    s.add_argument("--full-page", action="store_true")
    s.set_defaults(func=shot)
    b = sub.add_parser("baseline")
    b.add_argument("--base", default="http://127.0.0.1:8765")
    b.add_argument("--out", default="frontend/lab/r2/baseline")
    b.set_defaults(func=baseline)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
