"""Exercise the unchanged public entry point in installed Chrome."""
from datetime import datetime, timezone
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import io
import json
import os

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
EVIDENCE = HERE / "evidence"
EVIDENCE.mkdir(exist_ok=True)
CHROME = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
SCENARIO = ["$495.00", "$120.00", "$615.00", "$495.00"]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


PERF_PROBE = """
window.probe = {lcp: null, cls: 0, longTaskMaxMs: 0, presented: [], raf: []};
for (const [type, write] of [
  ['largest-contentful-paint', e => probe.lcp = e.startTime],
  ['layout-shift', e => { if (!e.hadRecentInput) probe.cls += e.value; }],
  ['longtask', e => { probe.longTaskMaxMs = Math.max(probe.longTaskMaxMs,e.duration); }],
]) {
  if (PerformanceObserver.supportedEntryTypes.includes(type)) {
    new PerformanceObserver(list => list.getEntries().forEach(write)).observe({type, buffered: true});
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const v = document.querySelector('video');
  function logFrame(now, meta) {
    probe.presented.push([now,meta.mediaTime,meta.presentedFrames]);
    if (!v.ended) v.requestVideoFrameCallback(logFrame);
  }
  v.requestVideoFrameCallback(logFrame);
});
"""


def state(page, value):
    page.wait_for_function("v => document.documentElement.dataset.state === v", arg=value)


def percentile(values, fraction):
    if not values:
        return None
    values = sorted(values)
    return round(values[round((len(values)-1)*fraction)], 2)


def deltas(values):
    return [b-a for a,b in zip(values,values[1:])]


def inspect(page, url, profile, width, height):
    errors = []
    failed = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("response", lambda res: failed.append((res.status, res.url)) if res.status >= 400 else None)
    page.add_init_script(PERF_PROBE)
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
    expected_h1_size = 110 if width == 1440 else 60
    layout = page.locator("h1").evaluate("""element => {
      const box = element.getBoundingClientRect();
      return {px:parseFloat(getComputedStyle(element).fontSize), right:box.right, bottom:box.bottom, viewport:innerWidth};
    }""")
    assert layout["px"] >= expected_h1_size and layout["right"] <= width, layout
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert page.locator(".hold").inner_text().strip().startswith("RELEASE HELD")
    assert page.locator(".case dd").all_inner_texts() == SCENARIO
    assert page.locator(".case-boundary").inner_text().strip() == "RELEASE HELD · HUMAN AUTHORIZATION REQUIRED"
    assert not page.get_by_role("button", name="Approve").count()

    performance = page.evaluate("""() => {
      const video = document.querySelector('video');
      const nav = performance.getEntriesByType('navigation')[0];
      const quality = video.getVideoPlaybackQuality();
      return {width:video.videoWidth,height:video.videoHeight,duration:video.duration,
        firstVideoFrameMs:probe.presented[0]?.[0],lcpMs:probe.lcp,cls:probe.cls,
        responseStartMs:nav.responseStart,domContentLoadedMs:nav.domContentLoadedEventEnd,
        videoFrames:quality.totalVideoFrames,droppedVideoFrames:quality.droppedVideoFrames,
        callbacks:probe.presented,longTaskMaxMs:probe.longTaskMaxMs,
        bytesByAsset:performance.getEntriesByType('resource').map(e=>[e.name.split('/').pop(),e.transferSize])};
    }""")
    callbacks = performance.pop("callbacks")
    performance["presentedCallbacks"] = len(callbacks)
    performance["presentationDeltaP95Ms"] = percentile(deltas([frame[0] for frame in callbacks]), .95)
    assert len(callbacks) >= 90, performance
    # Compare the region containing the iris. Exclude the masthead and controls.
    before = Image.open(EVIDENCE / f"{profile}-film-end.png").convert("RGB")
    after = Image.open(io.BytesIO(settled)).convert("RGB")
    region = (int(.56*width),int(.45*height),int(.76*width),int(.60*height)) if width>500 else (
        int(.30*width),int(.43*height),int(.65*width),int(.56*height))
    viewport_delta = round(sum(ImageStat.Stat(ImageChops.difference(before.crop(region),after.crop(region))).mean)/3,3)
    # Sample the retained, actually decoded last frame independently of screenshot timing.
    seam = page.evaluate("""() => {
      const roi = [130, 74, 57, 44];
      const surface = document.createElement('canvas');
      surface.width = 320;
      surface.height = 200;
      const ctx = surface.getContext('2d', {willReadFrequently:true});
      ctx.drawImage(document.querySelector('video'),0,0,320,200);
      const end = ctx.getImageData(...roi).data;
      ctx.drawImage(document.querySelector('.hero-poster'),0,0,320,200);
      const poster = ctx.getImageData(...roi).data;
      let difference = 0, energy = 0;
      for (let i=0;i<end.length;i++) {
        if (i%4===3) continue;
        difference += Math.abs(end[i]-poster[i]);
        energy += end[i];
      }
      if (energy === 0) throw new Error('No retained decoded video pixels');
      return Math.round(difference / (end.length*.75) * 1000)/1000;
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
    scroll_samples = page.evaluate("""async () => {
      const runway = document.querySelector('.runway');
      const stage = document.querySelector('.stage');
      const span = runway.offsetHeight - stage.offsetHeight;
      const records = [];
      for (let step=0; step<=48; step++) {
        window.scrollTo(0,span*(1-step/48));
        await new Promise(requestAnimationFrame);
        records.push([performance.now(),document.querySelector('canvas').dataset.frame || null]);
      }
      return records;
    }""")
    page.wait_for_function("document.documentElement.dataset.scrolled === 'false'")
    assert page.locator("canvas").get_attribute("data-ready") is None
    scroll_frame_values = [int(row[1]) for row in scroll_samples if row[1] is not None]
    assert len(set(scroll_frame_values)) >= 15, scroll_frame_values
    assert all(a>=b for a,b in zip(scroll_frame_values,scroll_frame_values[1:])), scroll_frame_values
    page.get_by_role("button", name="Replay film").click()
    state(page, "playing")
    page.keyboard.press("Escape")
    state(page, "settled")
    page.get_by_role("link", name="Inspect the exception").click()
    assert page.locator("#case").evaluate("(e)=>e.getBoundingClientRect().top <= innerHeight")
    page.screenshot(path=EVIDENCE / f"{profile}-case.png")
    assert not errors and not failed, (errors,failed)
    return {"viewport":[width,height], "touch_emulated":width<500, "chrome":performance,
            "headline":layout, "decoded_frame_vs_poster_iris_rgb_delta":seam,
            "viewport_capture_iris_rgb_delta":viewport_delta, "viewport_iris_sample_rect_px":region,
            "scroll":{"samples":len(scroll_samples),"distinct_atlas_frames":len(set(scroll_frame_values)),
                      "sample_delta_p95_ms":percentile(deltas([r[0] for r in scroll_samples]),.95)},
            "verified":["natural film completion", "same-pose handoff", "geometry separation",
                        "four projected part markers", "reverse scrub", "keyboard slider", "Escape skip", "replay", "case values",
                        "held approval boundary", "headline width", "no horizontal overflow"],
            "console_errors":errors, "failed_responses":failed}


if __name__ == "__main__":
    report = {"utc":datetime.now(timezone.utc).isoformat(), "profiles":{}}
    with ThreadingHTTPServer(("127.0.0.1",0), partial(QuietHandler,directory=HERE.parent)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/v3-hd/"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=CHROME)
            report["browser"] = browser.version
            for name,width,height in (("desktop",1440,900),("mobile",390,844)):
                viewport = {"width":width,"height":height}
                page = browser.new_page(viewport=viewport,device_scale_factor=1,
                                        has_touch=width<500,is_mobile=width<500)
                report["profiles"][name] = inspect(page,url,name,width,height)
                page.close()
                reduced = browser.new_page(viewport=viewport,reduced_motion="reduce")
                reduced.goto(url,wait_until="networkidle")
                assert reduced.locator("video").get_attribute("src") is None
                assert reduced.locator(".static-assembly img").is_visible()
                state(reduced,"settled")
                reduced.screenshot(path=EVIDENCE / f"{name}-reduced.png")
                static_art = reduced.locator(".static-assembly img")
                static_art.scroll_into_view_if_needed()
                static_art.evaluate("(img) => img.decode()")
                reduced.screenshot(path=EVIDENCE / f"{name}-reduced-assembly.png")
                reduced.close()
                report["profiles"][name]["reduced_motion"] = "Settled hero and static comparison. No film requested."
            failure = browser.new_page()
            failure.route("**/*.mp4",lambda route:route.abort())
            failure.goto(url,wait_until="networkidle")
            state(failure,"settled")
            assert failure.locator(".hero-poster").is_visible()
            assert failure.get_by_role("link",name="Inspect the exception").is_visible()
            report["failed_video_fallback"] = "Verified with intentionally aborted media request."
            browser.close()
        server.shutdown()
    report["render_files"] = {p.name: {"bytes":p.stat().st_size,"sha256":sha256(p.read_bytes()).hexdigest()}
                              for p in sorted((HERE/"media").iterdir()) if p.is_file()}
    report["result"] = "pass"
    (EVIDENCE/"browser.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8",newline="\n")
    for name,profile in report["profiles"].items():
        print(name, "video frames", profile["chrome"]["videoFrames"],
              "dropped", profile["chrome"]["droppedVideoFrames"],
              "seam", profile["decoded_frame_vs_poster_iris_rgb_delta"], profile["scroll"])
