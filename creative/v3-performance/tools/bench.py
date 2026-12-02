"""Measured browser benchmark for the Closing Engine candidates.

The same scripted film playback, scroll sweeps, direction flip and jump are run
against any URL, so v3-hd and v3-performance can be compared directly.

    python tools/bench.py --url v3-hd --label baseline
    python tools/bench.py --url v3-performance --label candidate
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
EVIDENCE = ROOT / "evidence"
CHROME = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")

PROBE = r"""
(() => {
  const perf = window.__perf = {draws: 0, gbc: 0, decodes: 0, longTasks: 0, longTaskMaxMs: 0,
                                presented: []};
  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    perf.draws++;
    return drawImage.apply(this, args);
  };
  const rect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    perf.gbc++;
    return rect.call(this);
  };
  const decode = HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode = function () {
    perf.decodes++;
    return decode.apply(this, arguments);
  };
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver(list => list.getEntries().forEach(entry => {
      perf.longTasks++;
      perf.longTaskMaxMs = Math.max(perf.longTaskMaxMs, entry.duration);
    })).observe({type: 'longtask', buffered: true});
  }
  document.addEventListener('DOMContentLoaded', () => {
    const video = document.querySelector('video');
    const logFrame = (now, meta) => {
      perf.presented.push([now, meta.mediaTime, meta.presentedFrames]);
      if (!video.ended) video.requestVideoFrameCallback(logFrame);
    };
    video.requestVideoFrameCallback(logFrame);
  });
  const geometry = () => {
    const runway = document.querySelector('.runway');
    const stage = document.querySelector('.stage');
    return {stage, canvas: document.querySelector('.explosion'),
            span: Math.max(1, runway.offsetHeight - stage.offsetHeight)};
  };
  window.__sweep = async (steps) => {
    const frame = () => new Promise(requestAnimationFrame);
    const {span, canvas} = geometry();
    const sample = () => [performance.now(), canvas.dataset.frame || null,
                          canvas.dataset.blend || null];
    window.scrollTo(0, 0);
    await frame(); await frame();
    const down = [], up = [];
    for (let i = 0; i <= steps; i++) {
      window.scrollTo(0, span * i / steps);
      await frame();
      down.push(sample());
    }
    for (let i = steps; i >= 0; i--) {
      window.scrollTo(0, span * i / steps);
      await frame();
      up.push(sample());
    }
    return {down, up, span};
  };
  window.__fineSweep = async (steps) => {
    const frame = () => new Promise(requestAnimationFrame);
    const {span, canvas} = geometry();
    const seen = new Set();
    for (let i = 0; i <= steps; i++) {
      window.scrollTo(0, span * (0.35 + 0.5 * i / steps));
      await frame();
      seen.add([canvas.dataset.frame, canvas.dataset.blend].join('|'));
    }
    return [...seen];
  };
  window.__jump = async () => {
    const frame = () => new Promise(requestAnimationFrame);
    const {span, canvas} = geometry();
    const cache = () => window.__frameCache ? window.__frameCache.stats() : null;
    window.scrollTo(0, span * 0.02);
    await frame(); await frame();
    const before = cache();
    window.scrollTo(0, span * 0.98);
    for (let i = 0; i < 8; i++) await frame();
    const after = cache();
    return {before, after, frame: canvas.dataset.frame,
            discarded: before && after ? after.discarded - before.discarded : null};
  };
})();
"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def percentile(values, fraction):
    if not values:
        return None
    values = sorted(values)
    return round(values[round((len(values) - 1) * fraction)], 2)


def deltas(rows):
    stamps = [row[0] for row in rows]
    return [b - a for a, b in zip(stamps, stamps[1:])]


def metrics(session):
    return {row["name"]: round(row["value"], 3) for row in session.send("Performance.getMetrics")["metrics"]}


def profile(browser, url, name, width, height, dpr, shots):
    context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=dpr,
                                  has_touch=width < 500, is_mobile=width < 500)
    page = context.new_page()
    errors, failed = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("response", lambda response: failed.append((response.status, response.url))
            if response.status >= 400 else None)
    page.add_init_script(PROBE)
    session = context.new_cdp_session(page)
    session.send("Performance.enable")

    started = metrics(session)
    page.goto(url, wait_until="domcontentloaded")
    # Let the film play out naturally, as a first-time visitor sees it.
    page.wait_for_function("document.documentElement.dataset.state === 'settled'", timeout=30000)
    page.evaluate("document.querySelector('.hero-poster').decode()")
    page.wait_for_timeout(1400)
    ready = metrics(session)
    early = page.evaluate("({...__perf})")
    early_resources = page.evaluate("""() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/media/') && entry.name.includes('section-'))
      .map(entry => [entry.name.split('/').pop(), entry.transferSize])""")
    all_media = page.evaluate("""() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/media/'))
      .map(entry => [entry.name.split('/').slice(-2).join('/'), entry.transferSize])""")
    callbacks = early["presented"]
    startup = {
        "long_tasks": early["longTasks"],
        "long_task_max_ms": round(early["longTaskMaxMs"], 2),
        "task_ms": round((ready.get("TaskDuration", 0) - started.get("TaskDuration", 0)) * 1000, 1),
        "script_ms": round((ready.get("ScriptDuration", 0) - started.get("ScriptDuration", 0)) * 1000, 1),
        "layout_ms": round((ready.get("LayoutDuration", 0) - started.get("LayoutDuration", 0)) * 1000, 1),
        "style_ms": round((ready.get("RecalcStyleDuration", 0) - started.get("RecalcStyleDuration", 0)) * 1000, 1),
        "frame_requests": len(early_resources),
        "frame_bytes": sum(size for _, size in early_resources),
        "page_media_bytes": sum(size for _, size in all_media),
        "page_media_assets": all_media,
    }
    startup["page_media_bytes"] = sum(size for _, size in all_media if size)
    quality = page.evaluate("""() => {
      const video = document.querySelector('video');
      const q = video.getVideoPlaybackQuality();
      return {width: video.videoWidth, height: video.videoHeight,
        total: q.totalVideoFrames, dropped: q.droppedVideoFrames,
        duration: video.duration, ended: video.ended,
        source: (video.currentSrc || '').split('/').pop()};
    }""")
    video = dict(quality)
    video["presented_callbacks"] = len(callbacks)
    video["presentation_delta_p95_ms"] = percentile(
        deltas([[row[0]] for row in callbacks]), .95)
    video["first_frame_ms"] = round(callbacks[0][0], 1) if callbacks else None

    if shots:
        page.screenshot(path=EVIDENCE / f"{name}-hero.png")
    page.evaluate("performance.clearResourceTimings()")
    before = metrics(session)
    page.evaluate("__perf.draws = 0; __perf.gbc = 0; __perf.decodes = 0")
    sweep = page.evaluate("__sweep(64)")
    after = metrics(session)
    paint = page.evaluate("({...__perf})")
    fine = page.evaluate("__fineSweep(400)")
    jump = page.evaluate("__jump()")
    resources = page.evaluate("""() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/media/'))
      .map(entry => [entry.name.split('/').slice(-2).join('/'), entry.transferSize])""")
    frame_resources = [(path, size) for path, size in resources if "section-" in path]
    memory = page.evaluate("""() => ({
      heap: performance.memory ? performance.memory.usedJSHeapSize : null,
      cache: window.__frameCache && window.__frameCache.stats ? window.__frameCache.stats() : null
    })""")

    page.evaluate("""() => {
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      window.scrollTo(0, (runway.offsetHeight - stage.offsetHeight) * 0.52);
    }""")
    page.wait_for_timeout(400)
    if shots:
        page.screenshot(path=EVIDENCE / f"{name}-mid.png")
    page.evaluate("""() => {
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      window.scrollTo(0, runway.offsetHeight - stage.offsetHeight);
    }""")
    page.wait_for_timeout(400)
    if shots:
        page.screenshot(path=EVIDENCE / f"{name}-separated.png")

    distinct = sorted({row[1] for row in sweep["down"] if row[1]}, key=lambda value: int(value))
    result = {
        "viewport": [width, height], "dpr": dpr, "touch_emulated": width < 500,
        "video": video, "startup": startup,
        "scroll": {
            "samples": len(sweep["down"]),
            "down_interval_p95_ms": percentile(deltas(sweep["down"]), .95),
            "down_interval_p99_ms": percentile(deltas(sweep["down"]), .99),
            "down_interval_median_ms": percentile(deltas(sweep["down"]), .5),
            "down_interval_max_ms": percentile(deltas(sweep["down"]), 1),
            "up_interval_p95_ms": percentile(deltas(sweep["up"]), .95),
            "frames_over_20ms": sum(1 for value in deltas(sweep["down"]) if value > 20),
            "distinct_stations": len(distinct),
            "fine_sweep_distinct_states": len(fine),
            "monotonic_down": distinct == sorted(distinct, key=int),
        },
        "paint": {
            "canvas_draws": paint["draws"], "getBoundingClientRect": paint["gbc"],
            "image_decodes": paint["decodes"], "long_tasks": paint["longTasks"],
            "long_task_max_ms": round(paint["longTaskMaxMs"], 2),
            "layout_count": round(after.get("LayoutCount", 0) - before.get("LayoutCount", 0), 1),
            "style_recalc_count": round(after.get("RecalcStyleCount", 0) - before.get("RecalcStyleCount", 0), 1),
            "layout_duration_ms": round((after.get("LayoutDuration", 0) - before.get("LayoutDuration", 0)) * 1000, 1),
            "style_duration_ms": round((after.get("RecalcStyleDuration", 0) - before.get("RecalcStyleDuration", 0)) * 1000, 1),
            "script_duration_ms": round((after.get("ScriptDuration", 0) - before.get("ScriptDuration", 0)) * 1000, 1),
            "task_duration_ms": round((after.get("TaskDuration", 0) - before.get("TaskDuration", 0)) * 1000, 1),
        },
        "delivery": {
            "scroll_frame_requests": len(frame_resources),
            "scroll_frame_bytes": sum(size for _, size in frame_resources),
            "total_transfer_bytes": sum(size for _, size in resources),
            "assets": resources,
        },
        "jump": jump,
        "memory": memory,
        "console_errors": errors, "failed_responses": failed,
    }
    context.close()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="v3-performance")
    parser.add_argument("--label", default="candidate")
    parser.add_argument("--profiles", default="desktop,mobile")
    parser.add_argument("--dprs", default="1,2,3")
    parser.add_argument("--no-shots", action="store_true")
    parser.add_argument("--headful", action="store_true")
    args = parser.parse_args()

    EVIDENCE.mkdir(exist_ok=True)
    report = {"utc": datetime.now(timezone.utc).isoformat(), "label": args.label,
              "url": args.url, "profiles": {}}
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT.parent))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/{args.url.strip('/')}/"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=CHROME, headless=not args.headful)
            report["browser"] = browser.version
            for name in args.profiles.split(","):
                size = (1440, 900) if name == "desktop" else (390, 844)
                for dpr in (int(value) for value in args.dprs.split(",")):
                    label = f"{name}-dpr{dpr}"
                    print("measuring", label, flush=True)
                    report["profiles"][label] = profile(browser, url, label, size[0], size[1], dpr,
                                                       not args.no_shots)
            browser.close()
        server.shutdown()
    path = EVIDENCE / f"bench-{args.label}.json"
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    for key, value in report["profiles"].items():
        print(key, "p95", value["scroll"]["down_interval_p95_ms"],
              "draws", value["paint"]["canvas_draws"],
              "decodes", value["paint"]["image_decodes"],
              "layout", value["paint"]["layout_count"],
              "startup frames", value["startup"]["frame_requests"],
              "states", value["scroll"]["fine_sweep_distinct_states"],
              "dropped", value["video"]["dropped"], "errors", len(value["console_errors"]))
    print("wrote", path)


if __name__ == "__main__":
    main()
