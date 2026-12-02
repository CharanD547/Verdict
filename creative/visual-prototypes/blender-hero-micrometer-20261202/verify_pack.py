"""Verification harness: render luminance audit + Playwright Three.js viewer screenshots."""

from __future__ import annotations

import json
import struct
import zlib
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

PACK_DIR = Path(__file__).resolve().parent
RENDERS_DIR = PACK_DIR / "renders"
EVIDENCE_DIR = PACK_DIR / "evidence"


def read_png_rgba(path: Path) -> np.ndarray:
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"Not PNG: {path}"
    pos = 8
    w = h = bit_depth = color_type = 0
    idat = bytearray()
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            w, h, bit_depth, color_type, *_ = struct.unpack(">IIBBBBB", chunk)
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break
    assert bit_depth == 8 and color_type in (2, 6), f"Unsupported PNG mode {color_type} bit={bit_depth}"
    ch = 4 if color_type == 6 else 3
    raw = zlib.decompress(bytes(idat))
    stride = w * ch + 1
    arr = np.frombuffer(raw, dtype=np.uint8).reshape(h, stride)
    recon = np.zeros((h, w * ch), dtype=np.uint8)
    for y in range(h):
        ft = arr[y, 0]
        row = arr[y, 1:].astype(np.int32)
        prev = recon[y - 1].astype(np.int32) if y > 0 else np.zeros(w * ch, dtype=np.int32)
        if ft == 0:
            recon[y] = row.astype(np.uint8)
        elif ft == 1:
            out = np.zeros(w * ch, dtype=np.int32)
            for x in range(w * ch):
                a = out[x - ch] if x >= ch else 0
                out[x] = (row[x] + a) & 0xFF
            recon[y] = out.astype(np.uint8)
        elif ft == 2:
            recon[y] = ((row + prev) & 0xFF).astype(np.uint8)
        elif ft == 3:
            out = np.zeros(w * ch, dtype=np.int32)
            for x in range(w * ch):
                a = out[x - ch] if x >= ch else 0
                b = prev[x]
                out[x] = (row[x] + ((a + b) >> 1)) & 0xFF
            recon[y] = out.astype(np.uint8)
        elif ft == 4:
            out = np.zeros(w * ch, dtype=np.int32)
            for x in range(w * ch):
                a = out[x - ch] if x >= ch else 0
                b = prev[x]
                c = prev[x - ch] if x >= ch else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                out[x] = (row[x] + pr) & 0xFF
            recon[y] = out.astype(np.uint8)
    img = recon.reshape(h, w, ch)
    if ch == 3:
        alpha = np.full((h, w, 1), 255, dtype=np.uint8)
        img = np.concatenate([img, alpha], axis=2)
    return img


def analyze_render(path: Path) -> dict:
    rgba = read_png_rgba(path)
    rgb = rgba[..., :3].astype(np.float32) / 255.0
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    fg = lum > 0.02
    alpha_fg = rgba[..., 3] > 16
    return {
        "file": path.name,
        "width": int(rgba.shape[1]),
        "height": int(rgba.shape[0]),
        "bytes": int(path.stat().st_size),
        "mean_luminance": round(float(lum.mean()), 4),
        "subject_mean_luminance": round(float(lum[fg].mean()) if fg.any() else 0.0, 4),
        "subject_coverage": round(float(fg.mean()), 4),
        "alpha_coverage": round(float(alpha_fg.mean()), 4),
        "p50": round(float(np.percentile(lum, 50)), 4),
        "p95": round(float(np.percentile(lum, 95)), 4),
        "p99": round(float(np.percentile(lum, 99)), 4),
        "clipped_white_frac": round(float((lum > 0.98).mean()), 5),
        "non_black_ok": bool(lum.mean() > 0.03 and (lum[fg].mean() if fg.any() else 0.0) > 0.12),
    }


def main() -> None:
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Verify all 5 Cycles renders
    render_names = [
        "hero-desktop.png",
        "hero-portrait.png",
        "macro-dial-arrestor.png",
        "hero-amber-raking.png",
        "hero-transparent.png",
    ]
    lum_report = {name: analyze_render(RENDERS_DIR / name) for name in render_names}
    (EVIDENCE_DIR / "luminance-report.json").write_text(json.dumps(lum_report, indent=2), encoding="utf-8")
    print("LUMINANCE_REPORT:", json.dumps(lum_report, indent=2))

    # 2. Playwright WebGL2 verification against http://127.0.0.1:8106/viewer/
    console_errors: list[str] = []
    page_errors: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel="chrome",
            headless=True,
            args=["--use-gl=angle", "--use-angle=d3d11", "--enable-webgl", "--ignore-gpu-blocklist"],
        )

        # Desktop 1440x900
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.goto("http://127.0.0.1:8106/viewer/?cam=hero", wait_until="networkidle")
        page.wait_for_function("() => window.__MICROMETER_READY__ === true", timeout=20000)
        page.wait_for_timeout(800)
        report = page.evaluate("() => window.__MICROMETER_REPORT__")
        page.screenshot(path=str(EVIDENCE_DIR / "viewer-desktop-1440x900.png"))

        # Clean HUD-free desktop shot for direct Cycles comparison
        page.goto("http://127.0.0.1:8106/viewer/?cam=hero&hud=0", wait_until="networkidle")
        page.wait_for_function("() => window.__MICROMETER_READY__ === true", timeout=20000)
        page.wait_for_timeout(600)
        page.screenshot(path=str(EVIDENCE_DIR / "viewer-desktop-clean-1440x900.png"))

        # Macro shot in Three.js
        page.goto("http://127.0.0.1:8106/viewer/?cam=macro&hud=0", wait_until="networkidle")
        page.wait_for_function("() => window.__MICROMETER_READY__ === true", timeout=20000)
        page.wait_for_timeout(600)
        page.screenshot(path=str(EVIDENCE_DIR / "viewer-macro-1440x900.png"))
        ctx.close()

        # Mobile 390x844
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        mpage = mctx.new_page()
        mpage.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        mpage.on("pageerror", lambda e: page_errors.append(str(e)))
        mpage.goto("http://127.0.0.1:8106/viewer/?cam=portrait", wait_until="networkidle")
        mpage.wait_for_function("() => window.__MICROMETER_READY__ === true", timeout=20000)
        mpage.wait_for_timeout(800)
        mpage.screenshot(path=str(EVIDENCE_DIR / "viewer-mobile-390x844.png"))
        mctx.close()
        browser.close()

    web_glb = PACK_DIR / "micrometer-hero-web.glb"
    dbg_glb = PACK_DIR / "micrometer-hero-debug.glb"
    glb_report = {
        "web_glb_bytes": int(web_glb.stat().st_size),
        "web_glb_mb": round(web_glb.stat().st_size / (1024 * 1024), 3),
        "debug_glb_bytes": int(dbg_glb.stat().st_size),
        "debug_glb_mb": round(dbg_glb.stat().st_size / (1024 * 1024), 3),
        "console_errors": console_errors,
        "page_errors": page_errors,
        **report,
    }
    (EVIDENCE_DIR / "glb-report.json").write_text(json.dumps(glb_report, indent=2), encoding="utf-8")
    print("GLB_REPORT:", json.dumps(glb_report, indent=2))


if __name__ == "__main__":
    main()
