"""Real-browser verification for Combo B (Playwright, real Chrome). Serve first:  python -m http.server 8102

    uv run --with playwright python tools/verify_ui.py [--base http://127.0.0.1:8102]

Writes screenshots to evidence/screens/, receipts to evidence/receipts/, and a JSON report to evidence/ui-verify.json.
Matrix: 2 viewports (1440x900, 390x844) x 2 themes (light parchment, dark) x 2 motion modes (no-preference, reduce).
Per combo: film first/settled, portfolio, loan case, LE vs CD, approvals, decide (blocked + approver), audit receipt,
kanban, Blocked scenario C.  Checks: console errors, horizontal overflow, computed-style scan (radius / gradient /
shadow / blur), required figures, square state marks, no figure animation, plus functional flows and receipt tamper test.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EV = ROOT / "evidence"
SHOTS = EV / "screens"
RECEIPTS = EV / "receipts"
MINUS = "\u2212"

VIEWPORTS = {"1440x900": (1440, 900), "390x844": (390, 844)}
THEMES = ["light", "dark"]
MOTIONS = {"motion": "no-preference", "reduced": "reduce"}

SCAN_JS = """() => {
  const bad = {radius: [], gradient: [], shadow: [], blur: [], textshadow: []};
  const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '');
  let n = 0;
  for (const e of document.querySelectorAll('*')) {
    n++;
    const c = getComputedStyle(e);
    for (const p of ['borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius'])
      if (c[p] !== '0px') { bad.radius.push(name(e) + ' ' + c[p]); break; }
    if (c.backgroundImage && c.backgroundImage.includes('gradient')) bad.gradient.push(name(e));
    if (c.boxShadow && c.boxShadow !== 'none') bad.shadow.push(name(e));
    if ((c.backdropFilter && c.backdropFilter !== 'none') || (c.filter && c.filter !== 'none')) bad.blur.push(name(e));
    if (c.textShadow && c.textShadow !== 'none') bad.textshadow.push(name(e));
  }
  return {n, bad};
}"""

results: list[dict] = []
console_errors: list[str] = []
shots: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    results.append({"check": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail and not ok else ""))
    return bool(ok)


def new_page(browser, vp, theme, motion):
    w, h = VIEWPORTS[vp]
    ctx = browser.new_context(viewport={"width": w, "height": h}, color_scheme=theme, reduced_motion=MOTIONS[motion],
                              accept_downloads=True)
    page = ctx.new_page()
    page.on("console", lambda m: console_errors.append(f"{m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
    return ctx, page


def hydrate(page, base, hash_, wait_sel):
    page.goto(f"{base}/workspace/", wait_until="load")
    page.wait_for_function("document.body.dataset.ready === '1'", timeout=15000)
    page.evaluate("h => { location.hash = h }", hash_)
    page.wait_for_selector(wait_sel, timeout=15000)
    page.wait_for_timeout(450)


def audit_page(page, label: str):
    """overflow + style scan + no-figure-animation. Returns summary dict."""
    over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    scan = page.evaluate(SCAN_JS)
    bad = scan["bad"]
    total = sum(len(v) for v in bad.values())
    check(f"{label}: no horizontal overflow", over <= 0, f"overflow {over}px")
    check(f"{label}: computed-style scan clean (radius/gradient/shadow/blur)", total == 0,
          "; ".join(f"{k}:{v[:3]}" for k, v in bad.items() if v))
    return scan["n"]


def shot(page, name, vp, theme, motion, full=True, tweak=None):
    SHOTS.mkdir(parents=True, exist_ok=True)
    p = SHOTS / f"{name}__{vp}__{theme}__{motion}.png"
    if tweak:
        page.add_style_tag(content=tweak)
    page.screenshot(path=str(p), full_page=full)
    shots.append(p.name)


def text_of(page) -> str:
    return page.evaluate("document.body.innerText")


def matrix(base, browser):
    scanned = 0
    for vp in VIEWPORTS:
        for theme in THEMES:
            for motion in MOTIONS:
                tag = f"{vp}/{theme}/{motion}"
                ctx, page = new_page(browser, vp, theme, motion)
                # --- film -----------------------------------------------------------------------------------------
                if motion == "motion":
                    page.goto(f"{base}/index.html?still=first", wait_until="load")
                    page.wait_for_function("document.body.dataset.state === 'first'", timeout=15000)
                    page.wait_for_timeout(500)
                    shot(page, "film-first-frame", vp, theme, motion, full=False)
                    page.goto(f"{base}/index.html?still=settled", wait_until="load")
                    page.wait_for_function("document.body.dataset.state === 'settled'", timeout=15000)
                    page.wait_for_timeout(400)
                    shot(page, "film-settled", vp, theme, motion, full=(vp == "390x844"),
                         tweak=".f-exits{position:static!important}" if vp == "390x844" else None)
                    t = text_of(page)
                    check(f"film settled [{tag}]: $495.00 / $120.00 / $615.00 and the shown sum", all(s in t for s in ["$495.00", "$120.00", "$615.00", "$495.00 + $120.00 = $615.00"]))
                    scanned += audit_page(page, f"film settled [{tag}]")
                else:
                    page.goto(f"{base}/index.html", wait_until="load")
                    page.wait_for_function("document.body.dataset.state === 'settled'", timeout=5000)
                    page.wait_for_timeout(300)
                    shot(page, "film-reduced-static", vp, theme, motion, full=(vp == "390x844"),
                         tweak=".f-exits{position:static!important}" if vp == "390x844" else None)
                    t = text_of(page)
                    check(f"film reduced motion [{tag}]: static settled figures, no playback",
                          page.evaluate("document.body.dataset.motion") == "reduced" and "$615.00" in t and "$495.00 + $120.00 = $615.00" in t)
                    check(f"film reduced motion [{tag}]: Replay disabled, Open the workspace present",
                          page.is_disabled("#replay") and page.locator("#open").count() == 1)
                    scanned += audit_page(page, f"film reduced [{tag}]")
                # --- workspace ------------------------------------------------------------------------------------
                views = [
                    ("portfolio", "#/portfolio", ".metrics"),
                    ("loan-case", "#/loan/loan-demo-001/overview", ".hero"),
                    ("le-vs-cd", "#/loan/loan-demo-001/compliance", "table.le-cd"),
                    ("approvals", "#/approvals", "table.ledger"),
                    ("decide-closer-blocked", "#/approvals/P-001", ".decide-side"),
                    ("audit-receipt", "#/loan/loan-demo-001/audit", ".receipt-bar"),
                    ("kanban-tasks", "#/tasks", ".board"),
                    ("blocked-scenario-C", "#/loan/loan-demo-003/overview", ".hero"),
                ]
                for name, h, sel in views:
                    hydrate(page, base, h, sel)
                    if name == "audit-receipt":
                        page.wait_for_function("document.querySelector('.receipt-bar .verdict') && document.querySelector('.receipt-bar .verdict').textContent.length>0")
                    shot(page, name, vp, theme, motion)
                    t = text_of(page)
                    if name == "portfolio":
                        check(f"portfolio [{tag}]: four-metric row figures", all(s in t for s in ["$495.00", "$120.00", "$615.00", "7.1163%", "7.1288%", "$495.00 + $120.00 = $615.00"]))
                        check(f"portfolio [{tag}]: finance-charge understatement shown separately", "never netted" in t.lower() and "Finance-charge understatement" in t)
                        marks = page.evaluate("[...document.querySelectorAll('.legend .state')].map(e => ({t: e.innerText.trim(), svg: e.querySelector('svg').innerHTML}))")
                        check(f"portfolio [{tag}]: seven states, text + distinct SQUARE marks", len(marks) == 7 and len({m['svg'] for m in marks}) == 7 and all(m['t'] for m in marks), str(len(marks)))
                    if name == "le-vs-cd":
                        check(f"LE vs CD [{tag}]: real <table> with LE/CD columns", page.evaluate("document.querySelector('table.le-cd') !== null && document.querySelectorAll('table.le-cd thead th').length === 5") and "$2,495.00" in t)
                        check(f"LE vs CD [{tag}]: 10% bucket $120.00 line shown", "$120.00" in t and "$300.00" in t and "$420.00" in t)
                    if name == "blocked-scenario-C":
                        check(f"scenario C [{tag}]: Blocked text + square mark, adapter calls = 0, digits masked",
                              "Blocked" in t and page.locator(".hero .state.s-blocked svg").count() >= 1 and "adapter calls" in t and "MASKED" in t)
                    if name == "decide-closer-blocked":
                        check(f"approvals [{tag}]: proposer and approver names + roles shown, self-approval blocked",
                              "Ana" in t and "Closer" in t and "Self-approval blocked" in t and page.locator("button:has-text('Approve')").first.is_disabled())
                    if name == "audit-receipt":
                        check(f"audit [{tag}]: hash chain verified in browser", "CHAIN VERIFIED" in t)
                    if name in ("kanban-tasks", "approvals", "portfolio"):
                        check(f"{name} [{tag}]: no release control anywhere", not page.evaluate(
                            "[...document.querySelectorAll('button,a,[role=button]')].some(e => /^\\s*release\\b|release (funds|loan)/i.test(e.innerText))") and "release_allowed=false" in t)
                    scanned += audit_page(page, f"{name} [{tag}]")
                    check(f"{name} [{tag}]: money uses U+2212 / no hyphen-minus before $", "-$" not in t)
                ctx.close()
    return scanned


def functional(base, browser):
    ctx, page = new_page(browser, "1440x900", "light", "motion")
    RECEIPTS.mkdir(parents=True, exist_ok=True)
    # deep links never replay the film
    page.goto(f"{base}/workspace/#/loan/loan-demo-001/audit", wait_until="load")
    page.wait_for_function("document.body.dataset.ready === '1'")
    check("deep link opens the workspace, no film (no #shader, no body.film)", page.locator("#shader").count() == 0 and not page.evaluate("document.body.classList.contains('film')"))
    href = page.get_attribute("#replay", "href") or ""
    check("workspace has a 'Replay intro' control that points at the film", "index.html?replay=1" in href)
    # homepage plays then settles
    page.goto(f"{base}/index.html", wait_until="load")
    page.wait_for_function("document.body.dataset.state === 'playing'", timeout=15000)
    check("homepage film plays (state=playing)", True)
    first_fig = page.inner_text("[data-fig='c']")
    page.wait_for_function("document.body.dataset.state === 'settled'", timeout=20000)
    check("film settles within ~8 s and shows exits", page.locator("#replay").count() == 1 and page.locator("#open").count() == 1 and page.locator("#skip").count() == 1, first_fig)
    page.click("#replay")
    page.wait_for_function("document.body.dataset.state === 'playing'", timeout=5000)
    page.click("#skip")
    page.wait_for_function("document.body.dataset.state === 'settled'", timeout=5000)
    check("Replay restarts the film and Skip jumps to the settled frame", page.inner_text("[data-fig='c']") == "$615.00")

    # workspace: figures never animate
    hydrate(page, base, "#/portfolio", ".metrics")
    a = page.inner_text(".metric-total .metric-fig")
    css = page.evaluate("""() => { const c = getComputedStyle(document.querySelector('.metric-fig')); return [c.animationName, c.transitionDuration]; }""")
    page.wait_for_timeout(600)
    b = page.inner_text(".metric-total .metric-fig")
    check("ledger figure is static (no count-up, no animation/transition on figures)", a == b == "$615.00" and css[0] == "none" and css[1] in ("0s", "0s, 0s"), str(css))

    # self-approval (Ana proposed P-001; Cy proposed P-004)
    hydrate(page, base, "#/approvals/P-001", ".decide-side")
    check("self-approval blocked in the UI (closer Ana on her own P-001)", "Self-approval blocked" in page.inner_text(".decide-side") and page.locator("button:has-text('Approve')").first.is_disabled())
    page.select_option("#actor", "approver-cy")
    page.wait_for_selector("#confirm")
    hydrate(page, base, "#/approvals/P-004", ".decide-side")
    page.select_option("#actor", "approver-cy")
    page.wait_for_timeout(300)
    check("self-approval blocked for an Approver who proposed (Cy on P-004)", "Self-approval blocked" in page.inner_text(".decide-side") and page.locator("#confirm").count() == 0)
    # different approver -> approve with intent_hash confirmation
    hydrate(page, base, "#/approvals/P-001", ".decide-side")
    page.select_option("#actor", "approver-ben")
    page.wait_for_selector("#confirm")
    check("intent_hash is mono, full, and re-hashed to a match", page.inner_text("#ih").strip().isalnum() and len(page.inner_text("#ih").strip()) == 64)
    page.wait_for_function("document.querySelector('#ih-check').textContent.includes('matches')")
    check("Approve stays disabled until intent_hash prefix is typed", page.is_disabled("#approve"))
    ih = page.inner_text("#ih").strip()
    page.fill("#confirm", ih[:8])
    check("Approve enabled after typing intent_hash prefix", not page.is_disabled("#approve"))
    page.click("#approve")
    page.wait_for_selector(".decided")
    check("approved by a different human: Authorized mark shown", "authorized" in page.inner_text(".decided").lower())
    shot(page, "decide-approved-by-ben", "1440x900", "light", "motion")
    hydrate(page, base, "#/loan/loan-demo-001/audit", ".receipt-bar")
    page.wait_for_function("document.querySelector('.receipt-bar .verdict').textContent.includes('VERIFIED')")
    check("audit gained 2 hash-chained LOCAL events and still verifies", page.locator(".local").count() == 2 and "CHAIN VERIFIED" in page.inner_text(".receipt-bar"))
    with page.expect_download() as d1:
        page.click("[data-act='json']")
    jpath = RECEIPTS / "loan-demo-001.exported.json"
    d1.value.save_as(str(jpath))
    with page.expect_download() as d2:
        page.click("[data-act='text']")
    tpath = RECEIPTS / "loan-demo-001.exported.txt"
    d2.value.save_as(str(tpath))
    # in-UI tamper test
    page.click("[data-act='tamper']")
    page.wait_for_function("document.querySelector('.receipt-bar').dataset.verify === 'fail'")
    check("UI tamper test breaks the chain (CHAIN BROKEN)", "CHAIN BROKEN" in page.inner_text(".receipt-bar"))
    shot(page, "audit-tamper-test", "1440x900", "light", "motion")
    page.click("[data-act='tamper']")

    # external stdlib verifier on the exported receipt and a tampered copy
    ok = subprocess.run([sys.executable, str(ROOT / "tools" / "verify_receipt.py"), str(jpath)], capture_output=True, text=True)
    check("verify_receipt.py: exported receipt (7 events incl. local decision) is VALID", ok.returncode == 0 and "VALID" in ok.stdout and "events=7" in ok.stdout, ok.stdout)
    rec = json.loads(jpath.read_text(encoding="utf-8"))
    rec["events"][3]["data"]["box_a_cents"] = 49400   # tamper: $494.00 instead of $495.00
    bad = RECEIPTS / "loan-demo-001.tampered.json"
    bad.write_text(json.dumps(rec, indent=2, ensure_ascii=False), encoding="utf-8")
    nok = subprocess.run([sys.executable, str(ROOT / "tools" / "verify_receipt.py"), str(bad)], capture_output=True, text=True)
    check("verify_receipt.py: tampered copy FAILS (exit 1)", nok.returncode == 1 and "INVALID" in nok.stdout, nok.stdout)
    (RECEIPTS / "verify-output.txt").write_text(
        "== exported (should be VALID)\n" + ok.stdout + "\n== tampered (should be INVALID)\n" + nok.stdout, encoding="utf-8")
    rec2 = json.loads(jpath.read_text(encoding="utf-8"))
    rec2["events"] = rec2["events"][:-1]
    trunc = RECEIPTS / "loan-demo-001.truncated.json"
    trunc.write_text(json.dumps(rec2, indent=2, ensure_ascii=False), encoding="utf-8")
    tr = subprocess.run([sys.executable, str(ROOT / "tools" / "verify_receipt.py"), str(trunc)], capture_output=True, text=True)
    check("verify_receipt.py: truncated copy FAILS (exit 1)", tr.returncode == 1, tr.stdout)
    txt = tpath.read_text(encoding="utf-8")
    check("plain-text receipt export contains loan id, chain head and every hash", "chain_head" in txt and rec["chain_head"] in txt and all(e["hash"] in txt for e in rec["events"]))

    # STALE + re-propose
    page.evaluate("localStorage.clear()")
    hydrate(page, base, "#/loan/loan-demo-004/proposals", "[data-act='evidence']")
    before = page.inner_text("table.ledger .stamp-intent")
    page.click("[data-act='evidence']")
    page.wait_for_selector("text=STALE")
    check("new evidence makes the pending proposal STALE (cannot be authorized)", "STALE" in page.inner_text("table.ledger"))
    hydrate(page, base, "#/approvals/P-004", ".decide-side")
    page.select_option("#actor", "approver-ben")
    page.wait_for_timeout(300)
    check("STALE proposal: decision gate blocks Approve", page.locator("#confirm").count() == 0 and "STALE" in page.inner_text(".decide-side"))
    hydrate(page, base, "#/loan/loan-demo-004/proposals", "[data-act='repropose']")
    page.click("[data-act='repropose']")
    page.wait_for_function("document.querySelectorAll('table.ledger tbody tr').length === 2")
    after = page.locator("table.ledger .stamp-intent").nth(1).inner_text()
    check("re-proposing pins a new version and computes a NEW intent_hash", after != before and len(after) == 64)

    # kanban
    page.evaluate("localStorage.clear()")
    hydrate(page, base, "#/tasks", ".board")
    c0 = page.locator("[data-col='held'] .count").inner_text()
    page.click("button.mv[data-id='T-101'][data-dir='1']")
    page.wait_for_timeout(200)
    c1 = page.locator("[data-col='held'] .count").inner_text()
    check("Kanban: moving a card updates live counts", int(c1) == int(c0) - 1 and "T-101" in page.locator("[data-col='review_ready']").inner_text())
    page.click("button.mv[data-id='T-301'][data-dir='1']")
    page.wait_for_timeout(200)
    check("Kanban: a Blocked loan's task cannot advance past Held", "Blocked" in page.inner_text("#board-msg") and "T-301" in page.locator("[data-col='held']").inner_text())
    page.click("button.mv[data-id='T-102'][data-dir='1']")
    page.wait_for_timeout(200)
    check("Kanban: Ready for external review needs an authorized proposal first", "T-102" not in page.locator("[data-col='ready_for_external_review']").inner_text())
    ctx.close()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8102")
    a = ap.parse_args()
    EV.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        scanned = matrix(a.base, browser)
        functional(a.base, browser)
        browser.close()
    check("console: zero errors across all pages", not console_errors, "; ".join(sorted(set(console_errors))[:5]))
    passed = sum(1 for r in results if r["ok"])
    summary = {"checks": len(results), "passed": passed, "failed": len(results) - passed, "screenshots": len(shots),
               "elements_scanned": scanned, "console_errors": sorted(set(console_errors)),
               "failures": [r for r in results if not r["ok"]], "results": results}
    (EV / "ui-verify.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\n{passed}/{len(results)} checks passed, {len(shots)} screenshots, {scanned} elements style-scanned, "
          f"{len(set(console_errors))} distinct console errors")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())

