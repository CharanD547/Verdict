"""Compose typography-integrated Desktop (2880x1800) and Mobile (780x1688) hero stills via local Playwright Chrome."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os

from playwright.sync_api import sync_playwright

ART_V4 = Path(__file__).resolve().parent
CHROME = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")

SPECS = [
    {
        "dir": "direction-a",
        "eyebrow": "01 / PRECISION CLOSING ENGINE",
        "title_top": "<em>Precision</em>",
        "title_bot": "Closing Engine<span class='dot'>.</span>",
        "deck": "Four verification carriages converge on one escrow hub. The $495.00 Box A breach arrests the compliance gate.",
        "action": "Inspect the exception",
        "secondary": "Separate assembly",
        "mode": "desktop-left",
    },
    {
        "dir": "direction-b",
        "eyebrow": "02 / ARCHITECTURAL VERIFICATION",
        "title_top": "<em>Architectural</em>",
        "title_bot": "Verification<span class='dot'>.</span>",
        "deck": "Title, lender, hazard envelope, and deterministic compliance lock every stratum of the property before human release.",
        "action": "Inspect the exception",
        "secondary": "Explore strata",
        "mode": "desktop-left",
    },
    {
        "dir": "direction-c",
        "eyebrow": "03 / OPTICAL COMPLIANCE INSTRUMENT",
        "title_top": "<em>Optical</em>",
        "title_bot": "Compliance<span class='dot'>.</span>",
        "deck": "Three verification layers pass the collimated beam. A raised Box A shutter intercepts release prior to authorization.",
        "action": "Inspect the exception",
        "secondary": "Trace optical path",
        "mode": "desktop-top-left",
    },
]

HTML_TMPL = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face {{ font-family: 'HostGrotesk'; src: url('/fonts/HostGrotesk-Latin.woff2') format('woff2'); font-weight: 400 700; font-display: swap; }}
  @font-face {{ font-family: 'InstrumentSerif'; src: url('/fonts/instrument-serif-italic.woff2') format('woff2'); font-style: italic; font-weight: 400; font-display: swap; }}
  @font-face {{ font-family: 'InterLocal'; src: url('/fonts/Inter.woff2') format('woff2'); font-weight: 300 700; font-display: swap; }}
  @font-face {{ font-family: 'JBMono'; src: url('/fonts/JetBrainsMono-Regular.woff2') format('woff2'); font-weight: 400; font-display: swap; }}
  @font-face {{ font-family: 'JBMono'; src: url('/fonts/JetBrainsMono-Bold.woff2') format('woff2'); font-weight: 700; font-display: swap; }}

  :root {{
    --ink: #080b10;
    --ivory: #f3efe7;
    --muted: rgba(243, 239, 231, 0.72);
    --faint: rgba(243, 239, 231, 0.44);
    --brass: #c9a46b;
    --crimson: #e64636;
    --hair: rgba(243, 239, 231, 0.14);
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 100%; height: 100%; overflow: hidden;
    background: var(--ink); color: var(--ivory);
    font-family: 'InterLocal', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }}
  .canvas-frame {{
    position: relative; width: 100vw; height: 100vh; overflow: hidden;
  }}
  .hero-bg {{
    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center;
  }}
  /* Subtle edge-protection gradient only in calm text margin so artwork stays crisp and pure */
  .scrim-desktop-left {{
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(90deg, rgba(8,11,16,0.92) 0%, rgba(8,11,16,0.52) 30%, rgba(8,11,16,0.0) 56%),
                linear-gradient(180deg, rgba(8,11,16,0.50) 0%, transparent 16%, transparent 78%, rgba(8,11,16,0.78) 90%, rgba(8,11,16,0.94) 100%);
  }}
  .scrim-desktop-top-left {{
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(180deg, rgba(8,11,16,0.90) 0%, rgba(8,11,16,0.45) 34%, rgba(8,11,16,0.0) 56%, rgba(8,11,16,0.78) 100%);
  }}
  .scrim-mobile {{
    position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(180deg, rgba(8,11,16,0.92) 0%, rgba(8,11,16,0.40) 28%, transparent 40%, transparent 66%, rgba(8,11,16,0.62) 78%, rgba(8,11,16,0.95) 100%);
  }}

  .masthead {{
    position: absolute; top: 0; left: 48px; right: 48px; height: 74px; z-index: 4;
    display: flex; align-items: center; justify-content: space-between;
    border-bottom: 1px solid var(--hair);
  }}
  .brand {{
    display: inline-flex; align-items: center; gap: 11px;
    font-family: 'HostGrotesk', sans-serif; font-weight: 600; font-size: 19px; letter-spacing: -0.025em;
  }}
  .brand svg {{ color: var(--brass); }}
  .mast-meta {{
    font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted);
  }}
  .mast-meta span {{ color: var(--brass); padding: 0 8px; }}
  .auth-pill {{
    display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px;
    border: 1px solid rgba(230, 70, 54, 0.45); border-radius: 999px;
    background: rgba(18, 12, 14, 0.65); backdrop-filter: blur(8px);
    font-family: 'JBMono', monospace; font-size: 10.5px; letter-spacing: 0.11em; text-transform: uppercase;
  }}
  .dot-live {{ width: 7px; height: 7px; border-radius: 50%; background: var(--crimson); box-shadow: 0 0 10px rgba(230,70,54,0.75); }}

  .copy-block {{
    position: absolute; left: 48px; top: 162px; max-width: 440px; z-index: 4;
  }}
  .copy-block.top-compact {{
    top: 98px; max-width: 780px;
  }}
  .eyebrow {{
    display: inline-flex; align-items: center; gap: 10px; margin-bottom: 18px;
    font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.14em; color: var(--brass);
  }}
  .eyebrow::before {{ content: ''; width: 22px; height: 1px; background: var(--brass); }}
  h1 {{
    font-family: 'HostGrotesk', sans-serif; font-weight: 600;
    font-size: 64px; line-height: 0.94; letter-spacing: -0.035em; color: var(--ivory);
  }}
  .copy-block.top-compact h1 {{ font-size: 56px; }}
  h1 em {{
    font-family: 'InstrumentSerif', Georgia, serif; font-style: italic; font-weight: 400;
    font-size: 1.08em; letter-spacing: -0.01em; color: #f6efe2; padding-right: 4px;
  }}
  h1 .dot {{ color: var(--crimson); }}
  .deck {{
    margin-top: 22px; max-width: 410px;
    font-size: 15.5px; line-height: 1.55; color: var(--muted); font-weight: 400;
  }}
  .copy-block.top-compact .deck {{ margin-top: 14px; max-width: 560px; font-size: 14.5px; }}

  .cta-row {{
    margin-top: 28px; display: flex; align-items: center; gap: 14px;
  }}
  .btn-primary {{
    display: inline-flex; align-items: center; gap: 10px; padding: 12px 20px; border-radius: 999px;
    background: var(--ivory); color: #0c0e12; font-size: 13px; font-weight: 600; letter-spacing: -0.01em;
  }}
  .btn-secondary {{
    display: inline-flex; align-items: center; gap: 8px; padding: 12px 18px; border-radius: 999px;
    border: 1px solid var(--hair); background: rgba(12,15,21,0.55); color: var(--ivory);
    font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;
  }}

  .ledger-footer {{
    position: absolute; bottom: 0; left: 48px; right: 48px; height: 92px; z-index: 4;
    border-top: 1px solid var(--hair);
    display: flex; align-items: center; justify-content: space-between;
  }}
  .cure-stat {{
    display: flex; align-items: baseline; gap: 16px;
  }}
  .cure-amount {{
    font-family: 'HostGrotesk', sans-serif; font-size: 42px; font-weight: 500;
    letter-spacing: -0.04em; font-variant-numeric: tabular-nums; color: var(--ivory);
  }}
  .cure-amount span {{ font-size: 22px; color: var(--muted); }}
  .cure-label {{
    font-family: 'JBMono', monospace; font-size: 11px; letter-spacing: 0.11em; text-transform: uppercase; color: var(--crimson);
  }}
  .breakdown {{
    display: flex; align-items: center; gap: 28px; font-family: 'JBMono', monospace; font-variant-numeric: tabular-nums;
  }}
  .metric {{ display: flex; flex-direction: column; gap: 3px; }}
  .metric dt {{ font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--faint); }}
  .metric dd {{ font-size: 13px; color: var(--ivory); letter-spacing: 0.02em; }}
  .metric.alert dd {{ color: #ff8e80; }}

  /* MOBILE LAYOUT (390x844) */
  body.mobile .masthead {{ left: 22px; right: 22px; height: 58px; }}
  body.mobile .brand {{ font-size: 17px; }}
  body.mobile .mast-meta {{ display: none; }}
  body.mobile .auth-pill {{ padding: 6px 10px; font-size: 9.5px; letter-spacing: 0.09em; }}
  body.mobile .copy-block {{ left: 22px; right: 22px; top: 78px; max-width: none; }}
  body.mobile .eyebrow {{ font-size: 9.5px; margin-bottom: 10px; }}
  body.mobile h1 {{ font-size: 44px; line-height: 0.94; }}
  body.mobile .deck {{ margin-top: 10px; font-size: 12.5px; line-height: 1.45; max-width: 335px; }}
  body.mobile .cta-row {{ display: none; }}
  body.mobile .ledger-footer {{
    left: 22px; right: 22px; height: auto; bottom: 20px; padding-top: 14px;
    flex-direction: column; align-items: stretch; gap: 12px;
  }}
  body.mobile .cure-stat {{ justify-content: space-between; align-items: center; }}
  body.mobile .cure-amount {{ font-size: 32px; }}
  body.mobile .cure-amount span {{ font-size: 17px; }}
  body.mobile .breakdown {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }}
  body.mobile .metric dt {{ font-size: 8.5px; }}
  body.mobile .metric dd {{ font-size: 11px; }}
  body.mobile .mobile-cta {{
    display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 4px;
  }}
  body.mobile .mobile-cta .btn-primary {{ padding: 10px 16px; font-size: 12px; }}
  body.mobile .mobile-cta .btn-secondary {{ padding: 10px 12px; font-size: 9.5px; }}
</style>
</head>
<body class="{body_class}">
  <div class="canvas-frame">
    <img class="hero-bg" src="/{dir}/{img_file}" alt="">
    <div class="{scrim_class}"></div>
    <header class="masthead">
      <div class="brand">
        <svg viewBox="0 0 32 24" width="24" height="18" aria-hidden="true"><path d="M1 23V2l15 14L31 2v21M9 23l7-7 7 7" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
        <span>Mortgage</span>
      </div>
      <div class="mast-meta">Closing Coordination <span>/</span> File M–495</div>
      <div class="auth-pill"><span class="dot-live"></span> Human Auth Required</div>
    </header>
    <div class="copy-block {copy_extra}">
      <div class="eyebrow">{eyebrow}</div>
      <h1>{title_top}<br>{title_bot}</h1>
      <p class="deck">{deck}</p>
      <div class="cta-row">
        <span class="btn-primary">{action} ↗</span>
        <span class="btn-secondary">{secondary}</span>
      </div>
    </div>
    <footer class="ledger-footer">
      <div class="cure-stat">
        <div class="cure-amount">$615<span>.00</span></div>
        <div class="cure-label">Total Lender Cure Held</div>
      </div>
      <dl class="breakdown">
        <div class="metric alert"><dt>Box A Breach</dt><dd>+$495.00</dd></div>
        <div class="metric"><dt>10% Bucket</dt><dd>+$120.00</dd></div>
        <div class="metric alert"><dt>Fin. Charge</dt><dd>−$495.00</dd></div>
      </dl>
      {mobile_cta}
    </footer>
  </div>
</body>
</html>"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ART_V4)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base_url = f"http://127.0.0.1:{server.server_port}"
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME)
            for spec in SPECS:
                d = spec["dir"]
                # Desktop 1440x900 @2x -> 2880x1800
                html_d = HTML_TMPL.format(
                    body_class="desktop",
                    img_file="hero-desktop-clean.png",
                    scrim_class="scrim-desktop-top-left" if spec["mode"] == "desktop-top-left" else "scrim-desktop-left",
                    copy_extra="top-compact" if spec["mode"] == "desktop-top-left" else "",
                    mobile_cta="",
                    **spec,
                )
                (ART_V4 / d / "_compose_d.html").write_text(html_d, encoding="utf-8")
                page_d = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
                page_d.goto(f"{base_url}/{d}/_compose_d.html", wait_until="networkidle")
                page_d.evaluate("document.fonts.ready")
                page_d.screenshot(path=ART_V4 / d / "hero-desktop.png")
                page_d.close()

                # Mobile 390x844 @2x -> 780x1688
                m_cta = f'<div class="mobile-cta"><span class="btn-primary">{spec["action"]} ↗</span><span class="btn-secondary">{spec["secondary"]}</span></div>'
                html_m = HTML_TMPL.format(
                    body_class="mobile",
                    img_file="hero-mobile-clean.png",
                    scrim_class="scrim-mobile",
                    copy_extra="",
                    mobile_cta=m_cta,
                    **spec,
                )
                (ART_V4 / d / "_compose_m.html").write_text(html_m, encoding="utf-8")
                page_m = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
                page_m.goto(f"{base_url}/{d}/_compose_m.html", wait_until="networkidle")
                page_m.evaluate("document.fonts.ready")
                page_m.screenshot(path=ART_V4 / d / "hero-mobile.png")
                page_m.close()

                (ART_V4 / d / "_compose_d.html").unlink(missing_ok=True)
                (ART_V4 / d / "_compose_m.html").unlink(missing_ok=True)
                print(f"Composed {d}: hero-desktop.png (2880x1800) & hero-mobile.png (780x1688)")
            browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
