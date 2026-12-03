"""Verify the restored dossier using Chrome and a running loopback Verdict demo."""

import argparse
import json
import os
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def wait_for(page, expression):
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if page.evaluate(f"() => Boolean({expression})"):
            return
        page.wait_for_timeout(100)
    raise AssertionError(f"Dossier state did not reach {expression}")


def geometry(page):
    result = page.evaluate("""() => {
      const header = document.querySelector('.topbar').getBoundingClientRect();
      const art = document.querySelector('.hero-webgl:not([hidden])').getBoundingClientRect();
      const edge = [...document.querySelectorAll('.topbar a, .topbar button')]
        .map(el => el.getBoundingClientRect())
        .filter(r => r.width).reduce((max, r) => Math.max(max, r.right), 0);
      return {
        headerBottom: header.bottom, canvasTop: art.top, headerEdge: edge,
        viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth
      };
    }""")
    assert result["canvasTop"] >= result["headerBottom"] - 1, result
    assert result["scrollWidth"] <= result["viewport"] + 1, result
    assert result["headerEdge"] <= result["viewport"] + 1, result
    return result


def contrast(page):
    ratios = page.evaluate("""() => {
      function luminance(rgb) {
        const channels = rgb.match(/[\\d.]+/g).slice(0, 3)
          .map(v => Number(v) / 255)
          .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      }
      return Object.fromEntries([
        ['.brand-title', '.topbar'], ['.topbar-nav a', '.topbar'],
        ['.next-action__rule', '.next-action-card'], ['.next-action__meta', '.next-action-card']
      ].map(([fg, bg]) => {
        const a = luminance(getComputedStyle(document.querySelector(fg)).color);
        const b = luminance(getComputedStyle(document.querySelector(bg)).backgroundColor);
        return [fg, (Math.max(a, b) + .05) / (Math.min(a, b) + .05)];
      }));
    }""")
    assert min(ratios.values()) >= 4.5, ratios
    return {key: round(ratio, 2) for key, ratio in ratios.items()}


def animated(browser, base, out, name, width, height):
    with browser.new_context(viewport={"width": width, "height": height},
                             is_mobile=name == "mobile", has_touch=name == "mobile") as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.goto(base + "/dossier/?live")
        wait_for(page, "window.__closingFilm && window.__dossier?.renderCount > 0")
        page.keyboard.press("Tab")
        expect(page.get_by_role("link", name="Skip film and open Closing Control Workspace")).to_be_focused()
        expect(page.locator("#btn-open-workspace")).to_be_hidden()
        page.evaluate("document.activeElement.blur()")
        observed_beats = {1}
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            playback = page.evaluate("window.__closingFilm")
            observed_beats.add(playback["beat"])
            if playback["time"] == 9:
                break
            page.wait_for_timeout(100)
        assert playback["time"] == 9 and observed_beats == {1, 2, 3, 4, 5}, observed_beats
        assert geometry(page)
        ratios = contrast(page)
        elapsed = []
        captures = []
        for label, seconds in (("initial", 0.8), ("climax", 5.7), ("settled", 9)):
            page.evaluate("(t) => window.__setFilmTime(t)", seconds)
            if label == "settled":
                wait_for(page, "getComputedStyle(document.querySelector('#film-exits')).opacity === '1'")
            geometry(page)
            state = page.evaluate("window.__closingFilm")
            elapsed.append({"time": seconds, "beat": state["beat"], "bounds": state["instrumentBounds"]})
            filename = f"{name}-{label}.png"
            page.screenshot(path=out / filename)
            captures.append(filename)
        assert [state["beat"] for state in elapsed] == [1, 3, 5], elapsed
        page.get_by_role("button", name="Replay film").click()
        expect(page.get_by_role("button", name="Skip film")).to_be_focused()
        page.keyboard.press("Enter")
        expect(page.locator("#btn-open-workspace")).to_be_focused()
        page.keyboard.press("Enter")
        page.wait_for_url("**/workspace/**")
        expect(page.get_by_role("button", name="Start an isolated session")).to_be_visible()
        assert not errors, errors
        return {"viewport": [width, height], "frames": elapsed, "screenshots": captures,
                "runtime_finished_seconds": 9, "observed_beats": sorted(observed_beats),
                "contrast_ratios": ratios, "console_errors": errors,
                "workspace_entry": True, "keyboard_skip_and_replay": True}


def static_checks(browser, base, out):
    with browser.new_context(viewport={"width": 900, "height": 850}, reduced_motion="reduce") as context:
        page = context.new_page()
        page.goto(base + "/dossier/")
        wait_for(page, "window.__closingFilm?.staticMode")
        assert page.evaluate("window.__closingFilm.time") == 9
        metrics = geometry(page)
        expect(page.get_by_role("button", name="Replay film")).to_be_hidden()
        page.screenshot(path=out / "compact-reduced-motion.png")
        page.get_by_role("link", name="AUDIT JOURNAL", exact=True).click()
        expect(page.locator("#journal")).to_be_in_viewport()
        assert page.locator("#journal").bounding_box()["y"] >= metrics["headerBottom"] - 1
        audit = page.get_by_role("link", name="OPEN CASE AUDIT IN WORKSPACE", exact=False)
        expect(audit).to_have_attribute("href", "/workspace/#/loans/loan-demo-001/audit")
        audit.click()
        page.get_by_role("button", name="Start an isolated session").click()
        page.wait_for_url("**/workspace/#/loans/loan-demo-001/audit")
        expect(page.get_by_role("tab", name="Audit", exact=True)).to_have_attribute("aria-selected", "true")
    with browser.new_context(viewport={"width": 390, "height": 844}) as context:
        page = context.new_page()
        page.add_init_script("""const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return kind === 'webgl2' ? null : get.call(this, kind, ...args);
        };""")
        page.goto(base + "/dossier/?live")
        wait_for(page, "document.documentElement.dataset.heroFallback === 'true'")
        expect(page.get_by_text("lender cure held $615.00", exact=False)).to_be_visible()
        expect(page.locator("#btn-open-workspace")).to_be_visible()
        page.screenshot(path=out / "mobile-no-webgl.png", full_page=True)
    return {"compact_viewport": metrics, "reduced_motion": True, "anchor_clearance": True,
            "no_webgl": True, "cold_session_audit_link": True}


def video_profile(browser, base, out, name, width, height):
    with browser.new_context(viewport={"width": width, "height": height},
                             is_mobile=name == "mobile", has_touch=name == "mobile") as context:
        page = context.new_page()
        errors, requested = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.on("request", lambda request: requested.append(request.url))
        page.goto(base + "/")
        assert page.url.endswith("/dossier/")
        wait_for(page, "document.querySelector('#hero-video').currentTime > 0")
        geometry(page)
        for label, seconds in (("initial", 0.4), ("climax", 5.65)):
            wait_for(page, f"document.querySelector('#hero-video').currentTime >= {seconds}")
            page.screenshot(path=out / f"{name}-video-{label}.png")
        wait_for(page, "window.__closingFilm.time === 9")
        geometry(page)
        page.screenshot(path=out / f"{name}-video-settled.png")
        playback = page.locator("#hero-video").evaluate("""video => {
            const quality = video.getVideoPlaybackQuality();
            return {duration: video.duration, frames: quality.totalVideoFrames,
                    dropped: quality.droppedVideoFrames, paused: video.paused, src: new URL(video.src).pathname};
        }""")
        assert playback["duration"] == 9 and playback["frames"] > 0 and playback["paused"], playback
        assert playback["src"].endswith(f"/{name}.mp4"), playback
        assert not any("/vendor/three/" in url or "/assets/hdri/" in url for url in requested), requested
        page.get_by_role("button", name="Replay film").click()
        expect(page.get_by_role("button", name="Skip film")).to_be_focused()
        page.keyboard.press("Enter")
        expect(page.locator("#btn-open-workspace")).to_be_focused()
        expect(page.locator("#hero-still")).to_be_visible()
        assert not errors, errors
        return playback


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:8002")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    chrome = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=chrome, args=["--enable-unsafe-swiftshader"])
        report = {"browser": browser.version,
                  "video_desktop": video_profile(browser, args.base, args.out, "desktop", 1440, 900),
                  "video_mobile": video_profile(browser, args.base, args.out, "mobile", 390, 844),
                  "desktop": animated(browser, args.base, args.out, "desktop", 1440, 900),
                  "mobile": animated(browser, args.base, args.out, "mobile", 390, 844),
                  "static": static_checks(browser, args.base, args.out)}
    (args.out / "dossier-browser.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("Verdict dossier browser checks passed")


if __name__ == "__main__":
    main()
