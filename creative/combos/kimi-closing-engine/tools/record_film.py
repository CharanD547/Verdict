#!/usr/bin/env python3
"""
Record Closing Engine 8.5s film (desktop 1440x900 + mobile 390x844),
capture timed beat frames + scroll sections + reduced-motion + deep-link checks,
build side-by-side KIMI vs Closing Engine contact sheets, and audit DOM invariants.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"
FRAMES_DIR = EVIDENCE / "frames"

ALLOWED_FILM_DOLLARS = {"$495.00", "$120.00", "$615.00", "$495", "$120", "$615"}
BEAT_TIMES = [
    ("05s", 0.5),
    ("15s", 1.5),
    ("30s", 3.0),
    ("50s", 5.0),
    ("70s", 7.0),
    ("settled", 8.5),
]


def find_ffmpeg() -> str:
    # Prefer WinGet ffmpeg if present, else Playwright ffmpeg
    candidates = [
        r"C:\Users\tld\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe",
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    # Locate playwright's bundled ffmpeg
    pw_cache = Path.home() / "AppData" / "Local" / "ms-playwright"
    if pw_cache.exists():
        for exe in pw_cache.rglob("ffmpeg.exe"):
            return str(exe)
    return "ffmpeg"


def audit_film_dom(page, label: str) -> dict:
    return page.evaluate(
        """(label) => {
          const errs = [];
          const stage = document.getElementById('hero-stage');
          const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          if (overflowPx > 0) errs.push(`${label}: horizontal overflow ${overflowPx}px`);

          // Check visible text inside #hero-stage
          const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT, null);
          const dollarHits = [];
          const smallFonts = [];
          let n;
          while ((n = walker.nextNode())) {
            const txt = (n.nodeValue || '').trim();
            if (!txt) continue;
            const el = n.parentElement;
            if (!el) continue;
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.05) continue;
            // Check parent visibility chain up to hero-stage
            let cur = el;
            let visible = true;
            while (cur && cur !== stage) {
              const cs = getComputedStyle(cur);
              if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
                visible = false;
                break;
              }
              cur = cur.parentElement;
            }
            if (!visible) continue;

            const fs = parseFloat(style.fontSize);
            if (/\\$[0-9]|7\\.1163|7\\.1288|8a18a8fd/.test(txt) && fs < 11) {
              smallFonts.push({ txt, fs });
            }
            const dollars = txt.match(/\\$[0-9][0-9.,]*/g);
            if (dollars) {
              dollarHits.push(...dollars);
            }
            if (/\\bBlocked\\b/i.test(txt)) {
              errs.push(`${label}: 'Blocked' found in flagship film text: "${txt}"`);
            }
          }

          const filmState = window.__closingFilm || null;
          // Check instrument vs trace node occlusion (especially at Beat 2 / 3.0s)
          const overlaps = [];
          if (filmState && filmState.instrumentBounds) {
            const ib = filmState.instrumentBounds;
            const boxes = [
              ...Array.from(document.querySelectorAll('.trace-node[data-lit="true"] .trace-node__label')),
            ];
            for (const el of boxes) {
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) continue;
              const ix = Math.max(0, Math.min(ib.maxX, r.right) - Math.max(ib.minX, r.left));
              const iy = Math.max(0, Math.min(ib.maxY, r.bottom) - Math.max(ib.minY, r.top));
              if (ix > 2 && iy > 2) {
                overlaps.push({ text: el.textContent.trim(), ix: Math.round(ix), iy: Math.round(iy), ibTop: ib.minY, nodeBottom: Math.round(r.bottom) });
              }
            }
          }
          if (overlaps.length) {
            errs.push(`${label}: instrument occludes trace labels: ${JSON.stringify(overlaps)}`);
          }

          return {
            label,
            overflowPx,
            dollarHits,
            smallFonts,
            overlaps,
            errs,
            filmState,
          };
        }""",
        label,
    )


def make_contact_sheet(left_paths, right_paths, labels, out_path: Path, thumb_w=640):
    assert len(left_paths) == len(right_paths) == len(labels)
    rows = []
    for lp, rp in zip(left_paths, right_paths):
        li = Image.open(lp).convert("RGB")
        ri = Image.open(rp).convert("RGB")
        aspect = li.height / li.width
        tw = thumb_w
        th = int(round(tw * aspect))
        li = li.resize((tw, th), Image.Resampling.LANCZOS)
        ri = ri.resize((tw, int(round(tw * (ri.height / ri.width)))), Image.Resampling.LANCZOS)
        row_h = max(li.height, ri.height)
        rows.append((li, ri, row_h))

    pad = 16
    hdr = 34
    total_w = thumb_w * 2 + pad * 3
    total_h = pad + sum(r[2] + hdr + pad for r in rows)
    sheet = Image.new("RGB", (total_w, total_h), (12, 15, 22))
    draw = ImageDraw.Draw(sheet)

    y = pad
    for (li, ri, row_h), lbl in zip(rows, labels):
        draw.text((pad, y + 6), f"KIMI (90/100) · {lbl}", fill=(212, 178, 104))
        draw.text((pad * 2 + thumb_w, y + 6), f"CLOSING ENGINE · {lbl}", fill=(245, 242, 235))
        y += hdr
        sheet.paste(li, (pad, y))
        sheet.paste(ri, (pad * 2 + thumb_w, y))
        y += row_h + pad

    sheet.save(out_path)


def trim_and_encode_mp4(ffmpeg_bin: str, raw_webm: Path, out_mp4: Path, trim_sec: float = 0.65):
    cmd = [
        ffmpeg_bin,
        "-y",
        "-ss",
        f"{trim_sec:.2f}",
        "-i",
        str(raw_webm),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "18",
        "-movflags",
        "+faststart",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def run_capture(own_url: str, kimi_url: str):
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    kimi_frames_dir = EVIDENCE / "kimi-ref"
    kimi_frames_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = find_ffmpeg()

    report = {"desktop": {}, "mobile": {}, "checks": {}, "errors": []}

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)

        # ------------------------------------------------------------------
        # 1. RECORD REAL-TIME FILM VIDEO (Desktop 1440x900 & Mobile 390x844)
        # ------------------------------------------------------------------
        for tag, vp, out_name in [
            ("desktop", {"width": 1440, "height": 900}, "closing-engine-film.mp4"),
            ("mobile", {"width": 390, "height": 844}, "closing-engine-film-mobile.mp4"),
        ]:
            vid_dir = EVIDENCE / f"_vid_{tag}"
            vid_dir.mkdir(parents=True, exist_ok=True)
            ctx = browser.new_context(viewport=vp, record_video_dir=str(vid_dir), record_video_size=vp)
            page = ctx.new_page()
            errs = []
            page.on("console", lambda m: errs.append(f"{tag}:CON:{m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errs.append(f"{tag}:PAGEERR:{e}"))
            page.goto(own_url, wait_until="domcontentloaded")
            page.wait_for_function("() => document.documentElement.dataset.heroReady === 'true'", timeout=15000)
            page.wait_for_timeout(9200)
            vid_path = Path(page.video.path())
            ctx.close()
            out_mp4 = EVIDENCE / out_name
            trim_and_encode_mp4(ffmpeg_bin, vid_path, out_mp4, trim_sec=0.45)
            # Clean temp webm
            try:
                vid_path.unlink()
                vid_dir.rmdir()
            except OSError:
                pass
            report["errors"].extend(errs)

        # ------------------------------------------------------------------
        # 2. CAPTURE TIMED FILM BEATS + DOM INVARIANT AUDIT (1440x900 & 390x844)
        # ------------------------------------------------------------------
        for tag, vp in [("desktop", {"width": 1440, "height": 900}), ("mobile", {"width": 390, "height": 844})]:
            ctx = browser.new_context(viewport=vp)
            page = ctx.new_page()
            errs = []
            page.on("console", lambda m: errs.append(f"{tag}-frames:CON:{m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errs.append(f"{tag}-frames:PAGEERR:{e}"))
            page.goto(own_url, wait_until="networkidle")
            page.wait_for_function("() => document.documentElement.dataset.heroReady === 'true'", timeout=15000)
            page.wait_for_timeout(700)  # Let EXR HDRI compile cleanly

            audits = []
            for label, sec in BEAT_TIMES:
                page.evaluate(f"() => {{ window.__setFilmTime({sec}); }}")
                page.wait_for_timeout(120)
                page.evaluate(f"() => {{ window.dispatchEvent(new Event('resize')); window.__setFilmTime({sec}); }}")
                page.wait_for_timeout(240)
                shot = FRAMES_DIR / f"own_{tag}_{label}.png"
                page.screenshot(path=str(shot))
                a = audit_film_dom(page, f"{tag}:{label}")
                for d in a["dollarHits"]:
                    if d not in ALLOWED_FILM_DOLLARS:
                        a["errs"].append(f"{tag}:{label}: transient/unexpected dollar '{d}'")
                if a["smallFonts"]:
                    a["errs"].append(f"{tag}:{label}: small fonts <11px: {a['smallFonts']}")
                audits.append(a)
                report["errors"].extend(a["errs"])

            # Scroll sections on desktop & mobile
            for sec_id in ["route", "timeline", "journal", "parties"]:
                page.evaluate(f"() => {{ document.getElementById('{sec_id}').scrollIntoView({{behavior:'instant'}}); }}")
                page.wait_for_timeout(350)
                page.screenshot(path=str(FRAMES_DIR / f"own_{tag}_sec_{sec_id}.png"))

            report[tag] = {"audits": audits, "console_errors": errs}
            report["errors"].extend(errs)
            ctx.close()

        # ------------------------------------------------------------------
        # 3. REDUCED MOTION & DEEP LINK HASH CHECKS
        # ------------------------------------------------------------------
        rm_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        rm_page = rm_ctx.new_page()
        rm_page.goto(own_url, wait_until="networkidle")
        rm_page.wait_for_function("() => document.documentElement.dataset.heroReady === 'true'", timeout=15000)
        rm_page.wait_for_timeout(450)
        rm_state = rm_page.evaluate("() => window.__closingFilm")
        rm_page.screenshot(path=str(FRAMES_DIR / "own_desktop_reduced_motion.png"))
        rm_ctx.close()

        dl_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        dl_page = dl_ctx.new_page()
        dl_page.goto(f"{own_url}#route", wait_until="networkidle")
        dl_page.wait_for_timeout(400)
        dl_state = dl_page.evaluate("() => window.__closingFilm")
        dl_ctx.close()
        report["checks"] = {"reduced_motion": rm_state, "deep_link_hash": dl_state}

        # ------------------------------------------------------------------
        # 4. CAPTURE MATCHING KIMI BENCHMARK FRAMES FOR CONTACT SHEETS
        # ------------------------------------------------------------------
        for tag, vp in [("desktop", {"width": 1440, "height": 900}), ("mobile", {"width": 390, "height": 844})]:
            kctx = browser.new_context(viewport=vp)
            kpage = kctx.new_page()
            kpage.goto(kimi_url, wait_until="networkidle")
            kpage.wait_for_timeout(3000)
            kpage.screenshot(path=str(kimi_frames_dir / f"cmp_{tag}_hero.png"))
            # Pointer hover frame
            kpage.mouse.move(vp["width"] * 0.42, vp["height"] * 0.48, steps=8)
            kpage.wait_for_timeout(450)
            kpage.screenshot(path=str(kimi_frames_dir / f"cmp_{tag}_hover.png"))
            # Scroll frames matching Season (~22% scroll), Timeline (~48%), Paddock (~72%), Footer (~96%)
            total_h = kpage.evaluate("() => document.body.scrollHeight")
            for name, frac in [("route", 0.28), ("timeline", 0.50), ("journal", 0.72), ("footer", 0.96)]:
                kpage.evaluate(f"() => window.scrollTo(0, Math.round({total_h * frac}))")
                kpage.wait_for_timeout(500)
                kpage.screenshot(path=str(kimi_frames_dir / f"cmp_{tag}_{name}.png"))
            kctx.close()

        browser.close()

    # Build side-by-side contact sheets (KIMI vs Closing Engine)
    for tag, tw in [("desktop", 680), ("mobile", 360)]:
        kimi_list = [
            kimi_frames_dir / f"cmp_{tag}_hero.png",
            kimi_frames_dir / f"cmp_{tag}_hover.png",
            kimi_frames_dir / f"cmp_{tag}_hero.png",
            kimi_frames_dir / f"cmp_{tag}_route.png",
            kimi_frames_dir / f"cmp_{tag}_timeline.png",
            kimi_frames_dir / f"cmp_{tag}_journal.png",
            kimi_frames_dir / f"cmp_{tag}_footer.png",
        ]
        own_list = [
            FRAMES_DIR / f"own_{tag}_05s.png",
            FRAMES_DIR / f"own_{tag}_30s.png",
            FRAMES_DIR / f"own_{tag}_settled.png",
            FRAMES_DIR / f"own_{tag}_sec_route.png",
            FRAMES_DIR / f"own_{tag}_sec_timeline.png",
            FRAMES_DIR / f"own_{tag}_sec_journal.png",
            FRAMES_DIR / f"own_{tag}_sec_parties.png",
        ]
        labels = [
            "01 HERO BEAT 1 (0.5s)",
            "02 TRACE / HOVER BEAT 2 (3.0s)",
            "03 HERO SETTLED DECISION (8.5s)",
            "04 PROOF ROUTE / SEASON",
            "05 VERSION TIMELINE / STALE",
            "06 AUDIT JOURNAL / PADDOCK",
            "07 COUNTERPARTY FOOTER",
        ]
        make_contact_sheet(
            kimi_list,
            own_list,
            labels,
            EVIDENCE / f"contact-sheet-{tag}-{1440 if tag == 'desktop' else 390}.png",
            thumb_w=tw,
        )

    (EVIDENCE / "film-audit-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"errors": report["errors"], "checks": report["checks"]}, indent=2))
    return 1 if report["errors"] else 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8105)
    parser.add_argument("--kimi-port", type=int, default=8104)
    args = parser.parse_args()

    srv = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(args.port), "--bind", "127.0.0.1"],
        cwd=str(ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(0.8)
    try:
        rc = run_capture(f"http://127.0.0.1:{args.port}/index.html", f"http://127.0.0.1:{args.kimi_port}/index.html")
        sys.exit(rc)
    finally:
        srv.terminate()
        srv.wait()


if __name__ == "__main__":
    main()
