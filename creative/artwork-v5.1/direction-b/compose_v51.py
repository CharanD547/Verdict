"""Compose V5.1 Desktop (2880x1800) and Mobile (780x1688) hero stills with restored $615 cure hierarchy, CTAs, and shortened mobile authorization badge."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os

from playwright.sync_api import sync_playwright

DIR_B = Path(__file__).resolve().parent
ART_V51 = DIR_B.parent
MORTGAGE_ROOT = ART_V51.parent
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
    --muted: rgba(243, 239, 231, 0.76);
    --faint: rgba(243, 239, 231, 0.50);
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
                linear-gradient(180deg, rgba(8,11,16,0.48) 0%, transparent 16%, transparent 74%, rgba(8,11,16,0.94) 100%);
  }}
  .scrim-mobile {{
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(180deg, rgba(8,11,16,0.92) 0%, rgba(8,11,16,0.42) 28%, transparent 42%, transparent 62%, rgba(8,11,16,0.95) 100%);
  }}
  .masthead {{
    position: absolute; top: 0; left: 48px; right: 48px; height: 74px; z-index: 4;
    display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--hair);
  }}
  .brand {{ display: inline-flex; align-items: center; gap: 11px; font-family: 'HostGrotesk', sans-serif; font-weight: 600; font-size: 19px; }}
  .brand svg {{ color: var(--brass); }}
  .mast-meta {{ font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }}
  .auth-pill {{
    display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; white-space: nowrap;
    border: 1px solid rgba(227, 72, 55, 0.52); border-radius: 999px; background: rgba(18,12,14,0.72);
    font-family: 'JBMono', monospace; font-size: 10.5px; letter-spacing: 0.11em; text-transform: uppercase;
  }}
  .dot-live {{ width: 7px; height: 7px; border-radius: 50%; background: var(--crimson); flex: none; }}
  .copy-block {{ position: absolute; left: 48px; top: 150px; max-width: 450px; z-index: 4; }}
  .eyebrow {{ display: inline-flex; align-items: center; gap: 10px; margin-bottom: 16px; font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.14em; color: var(--brass); }}
  .eyebrow::before {{ content: ''; width: 22px; height: 1px; background: var(--brass); }}
  h1 {{ font-family: 'HostGrotesk', sans-serif; font-weight: 600; font-size: 64px; line-height: 0.94; letter-spacing: -0.035em; }}
  h1 em {{ font-family: 'InstrumentSerif', Georgia, serif; font-style: italic; font-weight: 400; font-size: 1.08em; color: #f6efe2; padding-right: 4px; }}
  h1 .dot {{ color: var(--crimson); }}
  .deck {{ margin-top: 20px; max-width: 410px; font-size: 15.5px; line-height: 1.55; color: var(--muted); }}
  .cta-row {{ margin-top: 26px; display: flex; align-items: center; gap: 12px; }}
  .btn-primary {{
    display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 999px;
    background: var(--ivory); color: #0c0e12; font-size: 13px; font-weight: 600;
  }}
  .btn-secondary {{
    display: inline-flex; align-items: center; gap: 8px; padding: 12px 18px; border-radius: 999px;
    border: 1px solid var(--hair); background: rgba(12,15,21,0.55); color: var(--ivory);
    font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;
  }}
  .ledger-footer {{
    position: absolute; bottom: 0; left: 48px; right: 48px; height: 96px; z-index: 4;
    border-top: 1px solid var(--hair); display: flex; align-items: center; justify-content: space-between;
  }}
  .cure-lead {{ display: flex; align-items: baseline; gap: 16px; }}
  .cure-lead strong {{ font-family: 'HostGrotesk', sans-serif; font-size: 46px; font-weight: 600; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }}
  .cure-lead strong span {{ font-size: 24px; color: var(--muted); }}
  .cure-lead em {{ font-style: normal; font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.11em; color: #ff8e80; text-transform: uppercase; }}
  .cure-cols {{ display: flex; gap: 30px; font-family: 'JBMono', monospace; font-variant-numeric: tabular-nums; }}
  .cure-cols div {{ display: grid; gap: 3px; text-align: right; }}
  .cure-cols span {{ font-size: 10px; letter-spacing: 0.1em; color: var(--faint); text-transform: uppercase; }}
  .cure-cols b {{ font-size: 13.5px; font-weight: 600; color: var(--ivory); }}
  .cure-cols .warn {{ color: #ff8e80; }}

  /* Mobile 390x844 @2x: compact auth pill + tighter vertical spacing */
  .mobile-mode .masthead {{ left: 20px; right: 20px; height: 56px; }}
  .mobile-mode .mast-meta {{ display: none; }}
  .mobile-mode .auth-pill {{ padding: 6px 11px; font-size: 9.5px; letter-spacing: 0.08em; }}
  .mobile-mode .copy-block {{ left: 20px; right: 20px; top: 76px; max-width: none; }}
  .mobile-mode h1 {{ font-size: 40px; }}
  .mobile-mode .deck {{ font-size: 13px; margin-top: 10px; }}
  .mobile-mode .cta-row {{ display: none; }}
  .mobile-mode .ledger-footer {{
    left: 20px; right: 20px; height: auto; padding: 14px 0 18px;
    flex-direction: column; align-items: stretch; gap: 12px;
  }}
  .mobile-mode .cure-lead {{ justify-content: space-between; }}
  .mobile-mode .cure-lead strong {{ font-size: 38px; }}
  .mobile-mode .cure-cols {{ justify-content: space-between; gap: 10px; }}
  .mobile-mode .cure-cols div {{ text-align: left; }}
  .mobile-mode .mob-ctas {{ display: flex; gap: 8px; }}
  .mob-ctas {{ display: none; }}
  .mobile-mode .mob-ctas .btn-primary, .mobile-mode .mob-ctas .btn-secondary {{ flex: 1; justify-content: center; padding: 11px 10px; font-size: 12px; }}
</style>
</head>
<body>
  <div class="canvas-frame {mode_cls}">
    <img class="hero-bg" src="/artwork-v5.1/direction-b/{img_name}" alt="">
    <div class="{scrim_cls}"></div>
    <header class="masthead">
      <div class="brand"><svg viewBox="0 0 32 24" width="24" height="18"><path d="M1 23V2l15 14L31 2v21M9 23l7-7 7 7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg> Mortgage</div>
      <div class="mast-meta">SYNTHETIC FILE M-495 · NO ACTUAL FUNDING</div>
      <div class="auth-pill"><span class="dot-live"></span> HUMAN AUTH REQUIRED</div>
    </header>
    <div class="copy-block">
      <div class="eyebrow">V5.1 / THE SUSPENDED ESTATE</div>
      <h1><em>Suspended</em><br>Estate<span class="dot">.</span></h1>
      <p class="deck">Exploded architectural strata suspended on tension cables. Precision compliance arrestor holds release prior to human approval.</p>
      <div class="cta-row">
        <span class="btn-primary">Inspect the exception ↗</span>
        <span class="btn-secondary">Explore motion</span>
      </div>
    </div>
    <footer class="ledger-footer">
      <div class="cure-lead">
        <strong>$615<span>.00</span></strong>
        <em>TOTAL LENDER CURE HELD</em>
      </div>
      <div class="cure-cols">
        <div><span>Box A Breach</span><b class="warn">+$495.00</b></div>
        <div><span>10% Bucket</span><b>+$120.00</b></div>
        <div><span>Sep. Fin. Charge</span><b class="warn">-$495.00</b></div>
      </div>
      <div class="mob-ctas">
        <span class="btn-primary">Inspect the exception ↗</span>
        <span class="btn-secondary">Explore motion</span>
      </div>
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
                page.goto(f"{base}/artwork-v5.1/direction-b/{tmp.name}", wait_until="networkidle")
                page.evaluate("document.fonts.ready")
                page.screenshot(path=DIR_B / out_name)
                page.close()
                tmp.unlink(missing_ok=True)
            browser.close()
        srv.shutdown()


if __name__ == "__main__":
    main()
