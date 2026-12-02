"""Compose typeset V5 Desktop (2880x1800) and Mobile (780x1688) hero stills from clean Blender renders."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os

from playwright.sync_api import sync_playwright

DIR_B = Path(__file__).resolve().parent
MORTGAGE_ROOT = DIR_B.parent.parent
CHROME = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")

HTML_TMPL = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face {{ font-family: 'HostGrotesk'; src: url('/artwork-v4/fonts/HostGrotesk-Latin.woff2') format('woff2'); font-weight: 400 700; }}
  @font-face {{ font-family: 'InstrumentSerif'; src: url('/artwork-v4/fonts/instrument-serif-italic.woff2') format('woff2'); font-style: italic; font-weight: 400; }}
  @font-face {{ font-family: 'InterLocal'; src: url('/artwork-v4/fonts/Inter.woff2') format('woff2'); font-weight: 300 700; }}
  @font-face {{ font-family: 'JBMono'; src: url('/artwork-v4/fonts/JetBrainsMono-Regular.woff2') format('woff2'); font-weight: 400; }}
  @font-face {{ font-family: 'JBMono'; src: url('/artwork-v4/fonts/JetBrainsMono-Bold.woff2') format('woff2'); font-weight: 700; }}

  :root {{
    --ink: #080b10;
    --ivory: #f3efe7;
    --muted: rgba(243, 239, 231, 0.74);
    --brass: #c9a46b;
    --crimson: #e34837;
    --hair: rgba(243, 239, 231, 0.14);
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{ width: 100%; height: 100%; overflow: hidden; background: var(--ink); color: var(--ivory); font-family: 'InterLocal', sans-serif; }}
  .canvas-frame {{ position: relative; width: 100vw; height: 100vh; overflow: hidden; }}
  .hero-bg {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }}
  .scrim-desktop {{
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(90deg, rgba(8,11,16,0.92) 0%, rgba(8,11,16,0.48) 32%, rgba(8,11,16,0.0) 56%),
                linear-gradient(180deg, rgba(8,11,16,0.48) 0%, transparent 16%, transparent 78%, rgba(8,11,16,0.92) 100%);
  }}
  .scrim-mobile {{
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(180deg, rgba(8,11,16,0.92) 0%, rgba(8,11,16,0.38) 28%, transparent 42%, transparent 66%, rgba(8,11,16,0.95) 100%);
  }}
  .masthead {{
    position: absolute; top: 0; left: 48px; right: 48px; height: 74px; z-index: 4;
    display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--hair);
  }}
  .brand {{ display: inline-flex; align-items: center; gap: 11px; font-family: 'HostGrotesk', sans-serif; font-weight: 600; font-size: 19px; }}
  .brand svg {{ color: var(--brass); }}
  .mast-meta {{ font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }}
  .auth-pill {{
    display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px;
    border: 1px solid rgba(227, 72, 55, 0.5); border-radius: 999px; background: rgba(18,12,14,0.68);
    font-family: 'JBMono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase;
  }}
  .dot-live {{ width: 7px; height: 7px; border-radius: 50%; background: var(--crimson); }}
  .copy-block {{ position: absolute; left: 48px; top: 158px; max-width: 460px; z-index: 4; }}
  .eyebrow {{ display: inline-flex; align-items: center; gap: 10px; margin-bottom: 16px; font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.14em; color: var(--brass); }}
  .eyebrow::before {{ content: ''; width: 22px; height: 1px; background: var(--brass); }}
  h1 {{ font-family: 'HostGrotesk', sans-serif; font-weight: 600; font-size: 64px; line-height: 0.94; letter-spacing: -0.035em; }}
  h1 em {{ font-family: 'InstrumentSerif', Georgia, serif; font-style: italic; font-weight: 400; font-size: 1.08em; color: #f6efe2; padding-right: 4px; }}
  h1 .dot {{ color: var(--crimson); }}
  .deck {{ margin-top: 20px; max-width: 410px; font-size: 15.5px; line-height: 1.55; color: var(--muted); }}
  .ledger-footer {{
    position: absolute; bottom: 0; left: 48px; right: 48px; height: 92px; z-index: 4;
    border-top: 1px solid var(--hair); display: flex; align-items: center; justify-content: space-between;
    font-family: 'JBMono', monospace; font-size: 11.5px;
  }}
  .mobile-mode .masthead {{ left: 20px; right: 20px; height: 58px; }}
  .mobile-mode .mast-meta {{ display: none; }}
  .mobile-mode .copy-block {{ left: 20px; right: 20px; top: 82px; max-width: none; }}
  .mobile-mode h1 {{ font-size: 40px; }}
  .mobile-mode .deck {{ font-size: 13.5px; margin-top: 12px; }}
  .mobile-mode .ledger-footer {{ left: 20px; right: 20px; height: auto; padding: 14px 0; flex-direction: column; align-items: flex-start; gap: 6px; font-size: 10px; }}
</style>
</head>
<body>
  <div class="canvas-frame {mode_cls}">
    <img class="hero-bg" src="/artwork-v5/direction-b/{img_name}" alt="">
    <div class="{scrim_cls}"></div>
    <header class="masthead">
      <div class="brand"><svg viewBox="0 0 32 24" width="24" height="18"><path d="M1 23V2l15 14L31 2v21M9 23l7-7 7 7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg> Mortgage</div>
      <div class="mast-meta">SYNTHETIC FILE M-495 · NO ACTUAL FUNDING</div>
      <div class="auth-pill"><span class="dot-live"></span> Human Authorization Required</div>
    </header>
    <div class="copy-block">
      <div class="eyebrow">V5 / THE SUSPENDED ESTATE</div>
      <h1><em>Suspended</em><br>Estate<span class="dot">.</span></h1>
      <p class="deck">Exploded architectural strata suspended on tension cables. Precision compliance arrestor holds release prior to human approval.</p>
    </div>
    <footer class="ledger-footer">
      <span>BOX A +$495.00 · 10% EXCESS +$120.00 · CURE HELD $615.00</span>
      <span>SEPARATE FINANCE CHARGE UNDERSTATEMENT: $495.00</span>
    </footer>
  </div>
</body>
</html>"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=MORTGAGE_ROOT)) as srv:
        Thread(target=srv.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{srv.server_port}"
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME)
            for out_name, w, h, dpr, img_name, mode_cls, scrim_cls in [
                ("hero-desktop.png", 1440, 900, 2, "hero-desktop-clean.png", "", "scrim-desktop"),
                ("hero-mobile.png", 390, 844, 2, "hero-mobile-clean.png", "mobile-mode", "scrim-mobile"),
            ]:
                tmp = DIR_B / f"_tmp_{out_name}.html"
                tmp.write_text(HTML_TMPL.format(img_name=img_name, mode_cls=mode_cls, scrim_cls=scrim_cls), encoding="utf-8")
                page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=dpr)
                page.goto(f"{base}/artwork-v5/direction-b/{tmp.name}", wait_until="networkidle")
                page.evaluate("document.fonts.ready")
                page.screenshot(path=DIR_B / out_name)
                page.close()
                tmp.unlink(missing_ok=True)
            browser.close()
        srv.shutdown()


if __name__ == "__main__":
    main()
