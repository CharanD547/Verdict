"""Verify the browser-viewable Creative Review Board in installed Chrome."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os

from playwright.sync_api import sync_playwright

ART_V4 = Path(__file__).resolve().parent
CHROME = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    report = {}
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ART_V4)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/index.html"
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME)
            for name, w, h in (("desktop", 1440, 900), ("mobile", 390, 844)):
                errors, failed = [], []
                page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1, has_touch=w < 500)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                page.on("response", lambda r: failed.append((r.status, r.url)) if r.status >= 400 else None)
                page.goto(url, wait_until="networkidle")
                page.evaluate("document.fonts.ready")
                overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
                imgs = page.evaluate("Array.from(document.images).filter(i => i.id !== 'lb-img').map(i => ({src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth}))")
                broken = [i for i in imgs if not i["ok"]]

                # Test interactive controls: Mobile toggle, Clean render toggle, Storyboard beat 4, Lightbox
                page.get_by_role("button", name="Mobile Crop (390×844 @2×)").click()
                mob_src = page.locator(".dir-stage img").first.get_attribute("src")
                page.get_by_role("button", name="Pure 3D Studio Render").click()
                clean_src = page.locator(".dir-stage img").first.get_attribute("src")
                page.get_by_role("button", name="Typography Integrated").click()
                page.get_by_role("button", name="Desktop Hero (1440×900 @2×)").click()
                page.locator(".sb-thumb").nth(3).click()
                sb_title = page.locator("#sb-title").inner_text()
                zoom_trigger = page.locator(".dir-stage").nth(1)
                zoom_trigger.focus()
                zoom_trigger.press("Enter")
                lb_open = page.locator("#lightbox[open]").count() == 1
                assert page.locator("#lb-close").evaluate("(button) => button === document.activeElement")
                page.keyboard.press("Escape")
                page.wait_for_function("document.activeElement === document.querySelector('[data-dir=direction-b]')")

                if name == "desktop":
                    page.locator(".sb-thumb").nth(0).click()
                    page.screenshot(path=ART_V4 / "review-board-desktop.png")
                else:
                    page.screenshot(path=ART_V4 / "review-board-mobile.png")
                page.close()
                report[name] = {
                    "overflow": overflow,
                    "images_total": len(imgs),
                    "broken_images": broken,
                    "errors": errors,
                    "failed": failed,
                    "mob_toggle_src": mob_src,
                    "clean_toggle_src": clean_src,
                    "sb_beat4_title": sb_title,
                    "lightbox_ok": lb_open,
                    "lightbox_keyboard_focus_restored": True,
                }
                assert not overflow and not broken and not errors and not failed and lb_open, report[name]
            browser.close()
        server.shutdown()
    (ART_V4 / "review-board-check.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("Review board verified:", json.dumps(report))


if __name__ == "__main__":
    main()
