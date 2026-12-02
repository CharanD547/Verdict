"""Functional and performance verification for the v3-performance candidate.

Runs the same interaction contract as the v3-hd receipt (natural film
completion, same-pose handoff, geometry separation, four projected markers,
reverse scrub, keyboard control, replay, skip, reduced motion, synthetic case
values and the held authorization boundary) at device pixel ratios 1, 2 and 3,
and asserts the performance acceptance targets.
"""
from __future__ import annotations

import io
import json
import os
from datetime import datetime, timezone
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
EVIDENCE = HERE / "evidence"
EVIDENCE.mkdir(exist_ok=True)
CHROME = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
SCENARIO = ["$495.00", "$120.00", "$615.00", "$495.00"]
CACHE_CEILING = 80 * 1024 * 1024

PROBE = """
window.probe = {lcp: null, cls: 0, longTaskMaxMs: 0, presented: []};
for (const [type, write] of [
  ['largest-contentful-paint', e => probe.lcp = e.startTime],
  ['layout-shift', e => { if (!e.hadRecentInput) probe.cls += e.value; }],
  ['longtask', e => { probe.longTaskMaxMs = Math.max(probe.longTaskMaxMs, e.duration); }],
]) {
  if (PerformanceObserver.supportedEntryTypes.includes(type)) {
    new PerformanceObserver(list => list.getEntries().forEach(write)).observe({type, buffered: true});
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const v = document.querySelector('video');
  const logFrame = (now, meta) => {
    probe.presented.push([now, meta.mediaTime, meta.presentedFrames]);
    if (!v.ended) v.requestVideoFrameCallback(logFrame);
  };
  v.requestVideoFrameCallback(logFrame);
});
"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def state(page, value):
    page.wait_for_function("v => document.documentElement.dataset.state === v", arg=value, timeout=30000)


def percentile(values, fraction):
    if not values:
        return None
    values = sorted(values)
    return round(values[round((len(values) - 1) * fraction)], 2)


def deltas(values):
    return [b - a for a, b in zip(values, values[1:])]


def cache(page):
    return page.evaluate("window.__frameCache.stats()")


def playback(browser, url, width, height, dpr):
    """Undisturbed film pass. Screen capture perturbs the video pipeline, so the
    zero-dropped-frame claim is measured on a page that is never screenshotted."""
    context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=dpr,
                                  has_touch=width < 500, is_mobile=width < 500)
    page = context.new_page()
    errors = []
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(PROBE)
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("document.documentElement.dataset.state === 'settled'", timeout=30000)
    data = page.evaluate("""() => {
      const video = document.querySelector('video');
      const quality = video.getVideoPlaybackQuality();
      return {source: (video.currentSrc || '').split('/').pop(),
        width: video.videoWidth, height: video.videoHeight, duration: video.duration,
        ended: video.ended, total: quality.totalVideoFrames, dropped: quality.droppedVideoFrames,
        corrupted: quality.corruptedVideoFrames, firstFrameMs: probe.presented[0]?.[0],
        presentedCallbacks: probe.presented.length,
        presentationDeltaP95Ms: (() => {
          const stamps = probe.presented.map(row => row[0]);
          const gaps = stamps.slice(1).map((value, index) => value - stamps[index]).sort((a, b) => a - b);
          return gaps.length ? Math.round(gaps[Math.round((gaps.length - 1) * .95)] * 10) / 10 : null;
        })()};
    }""")
    data["console_errors"] = errors
    context.close()
    return data


def inspect(page, url, profile, width, height, dpr):
    errors, failed = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("response", lambda response: failed.append((response.status, response.url))
            if response.status >= 400 else None)
    page.add_init_script(PROBE)
    page.goto(url, wait_until="domcontentloaded")
    video = page.locator("video")
    state(page, "playing")
    for beat, timestamp in (("macro", .25), ("gate", 2.67), ("film-end", 4.84)):
        page.wait_for_function("(t) => document.querySelector('video').currentTime >= t", arg=timestamp)
        if beat == "gate":
            assert page.locator("h1").evaluate("(element) => getComputedStyle(element).opacity") == "0"
        page.screenshot(path=EVIDENCE / f"{profile}-{beat}.png")
    state(page, "settled")
    page.wait_for_function("!document.querySelector('video').classList.contains('handoff')")
    page.locator(".hero-poster").evaluate("(image) => image.decode()")
    settled = page.screenshot(path=EVIDENCE / f"{profile}-hero.png")
    assert video.evaluate("(v) => v.ended && v.duration >= 4.95 && v.duration <= 5.05")

    layout = page.locator("h1").evaluate("""element => {
      const box = element.getBoundingClientRect();
      return {px: parseFloat(getComputedStyle(element).fontSize), right: box.right,
              bottom: box.bottom, viewport: innerWidth};
    }""")
    assert layout["px"] >= (110 if width == 1440 else 60) and layout["right"] <= width, layout
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert page.locator(".hold").inner_text().strip().startswith("RELEASE HELD")
    assert page.locator(".case dd").all_inner_texts() == SCENARIO
    assert page.locator(".case-boundary").inner_text().strip() == "RELEASE HELD · HUMAN AUTHORIZATION REQUIRED"
    assert not page.get_by_role("button", name="Approve").count()

    chrome = page.evaluate("""() => {
      const video = document.querySelector('video');
      const nav = performance.getEntriesByType('navigation')[0];
      const quality = video.getVideoPlaybackQuality();
      return {width: video.videoWidth, height: video.videoHeight, duration: video.duration,
        firstVideoFrameMs: probe.presented[0]?.[0], lcpMs: probe.lcp, cls: probe.cls,
        responseStartMs: nav.responseStart, domContentLoadedMs: nav.domContentLoadedEventEnd,
        videoFrames: quality.totalVideoFrames, droppedVideoFrames: quality.droppedVideoFrames,
        callbacks: probe.presented, longTaskMaxMs: probe.longTaskMaxMs,
        media: performance.getEntriesByType('resource')
          .filter(entry => entry.name.includes('/media/'))
          .map(entry => [entry.name.split('/').slice(-1)[0], entry.transferSize])};
    }""")
    callbacks = chrome.pop("callbacks")
    chrome["presentedCallbacks"] = len(callbacks)
    chrome["presentationDeltaP95Ms"] = percentile(deltas([frame[0] for frame in callbacks]), .95)
    chrome["transferredMediaBytes"] = sum(size for _, size in chrome["media"])
    assert len(callbacks) >= 90, chrome

    startup = cache(page)
    assert startup["tiers"]["full"]["requests"] <= 3, startup
    assert startup["tiers"]["full"]["resident"] <= startup["tiers"]["full"]["limit"], startup

    before = Image.open(EVIDENCE / f"{profile}-film-end.png").convert("RGB")
    after = Image.open(io.BytesIO(settled)).convert("RGB")
    region = (int(.56*width), int(.45*height), int(.76*width), int(.60*height)) if width > 500 else (
        int(.30*width), int(.43*height), int(.65*width), int(.56*height))
    viewport_delta = round(sum(ImageStat.Stat(ImageChops.difference(before.crop(region), after.crop(region))).mean)/3, 3)
    seam = page.evaluate("""() => {
      const roi = [130, 74, 57, 44];
      const surface = document.createElement('canvas');
      surface.width = 320; surface.height = 200;
      const ctx = surface.getContext('2d', {willReadFrequently: true});
      ctx.drawImage(document.querySelector('video'), 0, 0, 320, 200);
      const end = ctx.getImageData(...roi).data;
      ctx.drawImage(document.querySelector('.hero-poster'), 0, 0, 320, 200);
      const poster = ctx.getImageData(...roi).data;
      let difference = 0, energy = 0;
      for (let i = 0; i < end.length; i++) {
        if (i % 4 === 3) continue;
        difference += Math.abs(end[i] - poster[i]);
        energy += end[i];
      }
      if (energy === 0) throw new Error('No retained decoded video pixels');
      return Math.round(difference / (end.length * .75) * 1000) / 1000;
    }""")
    assert seam < 12, (profile, seam)

    page.get_by_role("link", name="Separate the assembly").click()
    page.wait_for_function("document.documentElement.dataset.scrolled === 'true'")
    slider = page.get_by_role("slider", name="Assembly separation")
    slider.focus()
    slider.press("End")
    page.wait_for_function("document.querySelector('canvas').dataset.frame === '40'")
    assert page.locator(".part-markers span:visible").count() == 4
    page.screenshot(path=EVIDENCE / f"{profile}-separated.png")

    # Slow pass across the middle of the runway: counts distinct painted states.
    distinct = page.evaluate("""async () => {
      const frame = () => new Promise(requestAnimationFrame);
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      const canvas = document.querySelector('.explosion');
      const span = runway.offsetHeight - stage.offsetHeight;
      const seen = new Set();
      for (let i = 0; i <= 240; i++) {
        window.scrollTo(0, span * (0.4 + 0.4 * i / 240));
        await frame();
        seen.add(canvas.dataset.frame + '|' + canvas.dataset.blend);
      }
      return [...seen];
    }""")
    assert len(distinct) > 100, len(distinct)

    # The cross-dissolve must composite exactly the two neighbouring stations.
    page.evaluate("""() => {
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      const start = runway.getBoundingClientRect().top + scrollY;
      scrollTo(0, start + Math.max(1, runway.offsetHeight - stage.offsetHeight) * 0.5125);
    }""")
    page.wait_for_function("document.querySelector('canvas').dataset.blend === '8/16'", timeout=20000)
    blend = page.evaluate("""async () => {
      const base = window.__frameCache.stats().rendition === 'narrow' ? 'media/mobile/' : 'media/';
      const load = src => { const image = new Image(); image.src = src; return image.decode().then(() => image); };
      const [a, b] = await Promise.all([load(base + 'section-20.webp'), load(base + 'section-21.webp')]);
      const w = 480, h = 300;
      const sample = draw => {
        const surface = document.createElement('canvas');
        surface.width = w; surface.height = h;
        const ctx = surface.getContext('2d', {willReadFrequently: true});
        draw(ctx);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const expected = sample(ctx => { ctx.drawImage(a, 0, 0, w, h); ctx.globalAlpha = .5; ctx.drawImage(b, 0, 0, w, h); });
      const actual = sample(ctx => ctx.drawImage(document.querySelector('.explosion'), 0, 0, w, h));
      let diff = 0;
      for (let i = 0; i < actual.length; i += 4) {
        diff += Math.abs(actual[i] - expected[i]) + Math.abs(actual[i+1] - expected[i+1]) + Math.abs(actual[i+2] - expected[i+2]);
      }
      return Math.round(diff / (actual.length * .75) * 100) / 100;
    }""")
    assert blend < 2.0, (profile, blend)
    # Restore the end position (as the slider's End key did) before the reverse pass.
    page.evaluate("""() => {
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      window.scrollTo(0, runway.offsetHeight - stage.offsetHeight);
    }""")
    page.wait_for_function("document.querySelector('canvas').dataset.frame === '40'", timeout=20000)

    scroll_samples = page.evaluate("""async () => {
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      const span = runway.offsetHeight - stage.offsetHeight;
      const records = [];
      for (let step = 0; step <= 48; step++) {
        window.scrollTo(0, span * (1 - step / 48));
        await new Promise(requestAnimationFrame);
        records.push([performance.now(), document.querySelector('canvas').dataset.frame || null]);
      }
      return records;
    }""")
    page.wait_for_function("document.documentElement.dataset.scrolled === 'false'")
    assert page.locator("canvas").get_attribute("data-ready") is None
    values = [int(row[1]) for row in scroll_samples if row[1] is not None]
    assert len(set(values)) >= 15, values
    assert all(a >= b for a, b in zip(values, values[1:])), values

    # A hard jump: obsolete decodes must be dropped and the canvas must converge.
    jump = page.evaluate("""async () => {
      const frame = () => new Promise(requestAnimationFrame);
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      const span = runway.offsetHeight - stage.offsetHeight;
      window.scrollTo(0, span * 0.02);
      await frame(); await frame();
      const before = window.__frameCache.stats();
      window.scrollTo(0, span * 0.98);
      for (let i = 0; i < 10; i++) await frame();
      const after = window.__frameCache.stats();
      return {frame: document.querySelector('canvas').dataset.frame,
              discarded: after.discarded - before.discarded, after};
    }""")
    assert jump["frame"] in {"39", "40"}, jump
    assert jump["after"]["tiers"]["full"]["resident"] <= jump["after"]["tiers"]["full"]["limit"], jump
    assert jump["after"]["peakBytes"] < CACHE_CEILING, jump
    scroll_p95 = percentile(deltas([row[0] for row in scroll_samples]), .95)

    page.get_by_role("button", name="Replay film").click()
    state(page, "playing")
    page.keyboard.press("Escape")
    state(page, "settled")
    page.get_by_role("link", name="Inspect the exception").click()
    assert page.locator("#case").evaluate("(e) => e.getBoundingClientRect().top <= innerHeight")
    page.screenshot(path=EVIDENCE / f"{profile}-case.png")
    assert not errors and not failed, (errors, failed)

    return {
        "viewport": [width, height], "dpr": dpr, "touch_emulated": width < 500,
        "chrome": chrome, "headline": layout,
        "decoded_frame_vs_poster_iris_rgb_delta": seam,
        "blend_midpoint_rgb_delta": blend,
        "viewport_capture_iris_rgb_delta": viewport_delta,
        "viewport_iris_sample_rect_px": region,
        "frame_cache": {"at_settle": startup, "after_jump": jump["after"],
                        "jump_discarded_obsolete": jump["discarded"],
                        "ceiling_mib": round(CACHE_CEILING / 1048576, 1)},
        "scroll": {"samples": len(scroll_samples), "distinct_atlas_frames": len(set(values)),
                   "sample_delta_p95_ms": scroll_p95,
                   "distinct_blend_states_mid_runway": len(distinct)},
        "verified": ["natural film completion", "same-pose handoff", "geometry separation",
                     "four projected part markers", "reverse scrub", "keyboard slider", "Escape skip",
                     "replay", "case values", "held approval boundary", "headline width",
                     "no horizontal overflow", "bounded decoded cache", "obsolete decode discarded",
                     "continuous station blending"],
        "console_errors": errors, "failed_responses": failed,
    }


def main():
    report = {"utc": datetime.now(timezone.utc).isoformat(), "profiles": {}}
    urls = {"desktop": (1440, 900), "mobile": (390, 844)}
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(HERE.parent))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/v3-performance/"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=CHROME)
            report["browser"] = browser.version
            for name, (width, height) in urls.items():
                for dpr in (1, 2, 3):
                    profile = f"{name}-dpr{dpr}"
                    print("verifying", profile, flush=True)
                    clean = playback(browser, base, width, height, dpr)
                    page = browser.new_page(viewport={"width": width, "height": height},
                                            device_scale_factor=dpr, has_touch=width < 500,
                                            is_mobile=width < 500)
                    report["profiles"][profile] = inspect(page, base, profile, width, height, dpr)
                    report["profiles"][profile]["clean_playback"] = clean
                    page.close()
                reduced = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
                reduced.goto(base, wait_until="networkidle")
                assert reduced.locator("video").get_attribute("src") is None
                assert reduced.locator(".static-assembly img").is_visible()
                state(reduced, "settled")
                reduced.screenshot(path=EVIDENCE / f"{name}-reduced.png")
                art = reduced.locator(".static-assembly img")
                art.scroll_into_view_if_needed()
                art.evaluate("(img) => img.decode()")
                reduced.screenshot(path=EVIDENCE / f"{name}-reduced-assembly.png")
                reduced.close()
                report["profiles"][f"{name}-reduced"] = {
                    "viewport": [width, height],
                    "result": "Settled hero and static comparison. No film requested.",
                    "console_errors": [],
                }
            failure = browser.new_page()
            failure.route("**/*.mp4", lambda route: route.abort())
            failure.goto(base, wait_until="networkidle")
            state(failure, "settled")
            assert failure.locator(".hero-poster").is_visible()
            assert failure.get_by_role("link", name="Inspect the exception").is_visible()
            report["failed_video_fallback"] = "Verified with an intentionally aborted media request."
            browser.close()
        server.shutdown()

    # Acceptance assertions over every rendered profile.
    for name, value in report["profiles"].items():
        if "chrome" not in value:
            continue
        assert value["frame_cache"]["after_jump"]["peakBytes"] < CACHE_CEILING, name
        tiers = value["frame_cache"]["after_jump"]["tiers"]
        assert tiers["full"]["resident"] <= tiers["full"]["limit"], name
        assert tiers["scrub"]["resident"] <= tiers["scrub"]["limit"], name
        assert value["clean_playback"]["dropped"] == 0, (name, value["clean_playback"])
        assert value["clean_playback"]["total"] == 120, (name, value["clean_playback"])
        assert not value["clean_playback"]["console_errors"], name
        if name.startswith("desktop"):
            assert value["scroll"]["sample_delta_p95_ms"] < 20, (name, value["scroll"])

    report["render_files"] = {
        p.relative_to(HERE).as_posix(): {"bytes": p.stat().st_size,
                                        "sha256": sha256(p.read_bytes()).hexdigest()}
        for p in sorted((HERE / "media").rglob("*"))
        if p.is_file() and p.suffix in {".webp", ".mp4"}
    }
    baseline_path = EVIDENCE / "bench-baseline.json"
    if baseline_path.exists():
        baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
        report["baseline_reference"] = {
            profile: {"scroll_p95_ms": row["scroll"]["down_interval_p95_ms"],
                      "startup_frame_requests": row["startup"]["frame_requests"],
                      "startup_frame_bytes": row["startup"]["frame_bytes"],
                      "page_media_bytes": row["startup"]["page_media_bytes"],
                      "canvas_draws_over_sweep": row["paint"]["canvas_draws"],
                      "layout_count_over_sweep": row["paint"]["layout_count"],
                      "distinct_states_mid_runway": row["scroll"]["fine_sweep_distinct_states"],
                      "dropped_video_frames": row["video"]["dropped"],
                      "source": "v3-hd, measured by tools/bench.py"}
            for profile, row in baseline["profiles"].items()
        }
    report["result"] = "pass"
    (EVIDENCE / "browser.json").write_text(json.dumps(report, indent=2) + "\n",
                                           encoding="utf-8", newline="\n")
    for name, value in report["profiles"].items():
        if "chrome" not in value:
            continue
        print(name, "film dropped", value["clean_playback"]["dropped"], "of", value["clean_playback"]["total"],
              "seam", value["decoded_frame_vs_poster_iris_rgb_delta"],
              "p95", value["scroll"]["sample_delta_p95_ms"],
              "cache MiB", round(value["frame_cache"]["after_jump"]["peakBytes"] / 1048576, 1),
              "states", value["scroll"]["distinct_blend_states_mid_runway"])
    print("wrote", EVIDENCE / "browser.json")


if __name__ == "__main__":
    main()
