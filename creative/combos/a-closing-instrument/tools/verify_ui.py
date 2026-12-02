"""Comprehensive Playwright UI, visual-invariant & responsive verification for Combo A.

Usage:
  uv run --with playwright python tools/verify_ui.py [--base http://127.0.0.1:8101]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"


def check_page_invariants(page, label: str, allow_hero_motion: bool = False) -> list[str]:
    """Verify no console errors, no horizontal overflow, and zero blur/motion overlap on figures/Blocked/intent_hash."""
    result = page.evaluate(
        """(allowHeroMotion) => {
          const issues = [];
          const docW = document.documentElement.scrollWidth;
          const winW = window.innerWidth;
          if (docW > winW + 1) {
            issues.push(`Horizontal overflow: scrollWidth=${docW} > innerWidth=${winW}`);
          }

          // Check every protected node (figures, intent_hash, Blocked banners/marks)
          const protectedEls = document.querySelectorAll(
            '[data-figure], [data-intent-hash], .ws-blocked-banner, .ws-blocked-inline, .status-mark[data-state="Blocked"]'
          );

          // Any element with backdrop-filter or blur filter on page
          const allEls = Array.from(document.querySelectorAll('*'));
          const blurRects = [];
          for (const el of allEls) {
            const cs = getComputedStyle(el);
            const bf = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
            const fl = cs.filter || 'none';
            if ((bf && bf !== 'none') || (fl && fl.includes('blur'))) {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) blurRects.push({ tag: el.tagName, cls: el.className, r });
            }
          }

          for (const target of protectedEls) {
            const tr = target.getBoundingClientRect();
            if (tr.width === 0 || tr.height === 0) continue;
            const tcs = getComputedStyle(target);
            if (!allowHeroMotion && tcs.animationName && tcs.animationName !== 'none') {
              issues.push(`Animated protected element in ledger: ${target.className || target.tagName} (${tcs.animationName})`);
            }
            for (const b of blurRects) {
              const overlap = !(tr.right <= b.r.left || tr.left >= b.r.right || tr.bottom <= b.r.top || tr.top >= b.r.bottom);
              if (overlap) {
                issues.push(`Blur/glass overlaps protected element ${target.textContent.slice(0, 30)} via ${b.tag}.${b.cls}`);
              }
            }
          }

          return { issues, protectedCount: protectedEls.length, blurCount: blurRects.length };
        }""",
        allow_hero_motion,
    )
    out = [f"[{label}] {msg}" for msg in result["issues"]]
    print(f"  checked {label}: protected={result['protectedCount']} blurEls={result['blurCount']} issues={len(out)}")
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8101")
    args = ap.parse_args()
    base = args.base.rstrip("/")
    EVIDENCE.mkdir(parents=True, exist_ok=True)

    all_errors: list[str] = []
    console_errors: list[str] = []
    page_errors: list[str] = []
    bad_requests: list[str] = []

    def attach_listeners(page):
        page.on("console", lambda msg: console_errors.append(f"{msg.type}: {msg.text}") if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda res: bad_requests.append(f"{res.status} {res.url}") if res.status >= 400 else None,
        )

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)

        # 1. Desktop 1440x900 — Film first frame & settled frame
        ctx_film = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
        page = ctx_film.new_page()
        attach_listeners(page)
        page.goto(f"{base}/", wait_until="load")
        page.wait_for_function("() => document.documentElement.dataset.state === 'playing'", timeout=15000)
        page.wait_for_timeout(120)
        page.screenshot(path=str(EVIDENCE / "01-film-first-frame-1440.png"))
        all_errors.extend(check_page_invariants(page, "film-first-1440", allow_hero_motion=True))

        page.wait_for_function("() => document.documentElement.dataset.state === 'settled'", timeout=20000)
        page.wait_for_timeout(250)
        page.screenshot(path=str(EVIDENCE / "02-film-settled-1440.png"))
        all_errors.extend(check_page_invariants(page, "film-settled-1440", allow_hero_motion=True))
        settled_text = page.locator("body").inner_text()
        for expected in ["$495.00", "$120.00", "$615.00", "SPECIMEN M-495"]:
            if expected not in settled_text:
                all_errors.append(f"[film-settled-1440] Missing {expected}")
        ctx_film.close()

        # 2. Desktop 1440x900 — Film with prefers-reduced-motion: reduce
        ctx_rm = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        page = ctx_rm.new_page()
        attach_listeners(page)
        page.goto(f"{base}/", wait_until="load")
        page.wait_for_timeout(150)
        ds = page.evaluate("() => document.documentElement.dataset.state")
        if ds != "settled":
            all_errors.append(f"[film-reduced-1440] Expected immediate settled state, got {ds!r}")
        page.screenshot(path=str(EVIDENCE / "03-film-reduced-1440.png"))
        all_errors.extend(check_page_invariants(page, "film-reduced-1440", allow_hero_motion=False))
        ctx_rm.close()

        # 3. Mobile 390x844 — Film settled (?still for crisp immediate capture + full motion check)
        ctx_m_film = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="no-preference")
        page = ctx_m_film.new_page()
        attach_listeners(page)
        page.goto(f"{base}/?still=1", wait_until="load")
        page.wait_for_timeout(200)
        page.screenshot(path=str(EVIDENCE / "04-film-settled-390.png"))
        all_errors.extend(check_page_invariants(page, "film-settled-390", allow_hero_motion=False))
        ctx_m_film.close()

        # 4. Desktop 1440x900 — Full Workspace Flow + D20 + Governance + Screenshots
        ctx_ws = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
        page = ctx_ws.new_page()
        attach_listeners(page)

        # D20: Deep link directly to loan compliance must NOT redirect to film
        page.goto(f"{base}/workspace/index.html#loan/loan-demo-001/compliance", wait_until="networkidle")
        page.wait_for_selector(".ws-case-head", timeout=15000)
        if "/workspace/" not in page.url:
            all_errors.append(f"[D20] Deep link redirected unexpectedly to {page.url}")
        page.screenshot(path=str(EVIDENCE / "08-loan-compliance-1440.png"))
        all_errors.extend(check_page_invariants(page, "loan-compliance-1440"))

        # Portfolio
        page.goto(f"{base}/workspace/index.html#portfolio", wait_until="networkidle")
        page.wait_for_selector(".ws-table", timeout=15000)
        page.screenshot(path=str(EVIDENCE / "05-portfolio-1440.png"))
        all_errors.extend(check_page_invariants(page, "portfolio-1440"))

        # Calibrated Ledger
        page.goto(f"{base}/workspace/index.html#ledger", wait_until="networkidle")
        page.wait_for_selector(".ws-ledger-grid", timeout=15000)
        page.screenshot(path=str(EVIDENCE / "05b-calibrated-ledger-1440.png"))
        all_errors.extend(check_page_invariants(page, "calibrated-ledger-1440"))

        # Loan 001 tabs
        for hash_route, shot in [
            ("#loan/loan-demo-001/overview", "07-loan-overview-1440.png"),
            ("#loan/loan-demo-001/evidence", "09-loan-evidence-1440.png"),
            ("#loan/loan-demo-001/proposals", "10-loan-proposals-1440.png"),
            ("#loan/loan-demo-001/audit", "11-loan-audit-parchment-1440.png"),
            ("#loan/loan-demo-001/agents", "12-loan-agents-1440.png"),
        ]:
            page.goto(f"{base}/workspace/index.html{hash_route}", wait_until="networkidle")
            page.wait_for_timeout(350)
            page.screenshot(path=str(EVIDENCE / shot))
            all_errors.extend(check_page_invariants(page, shot))

        # Open Approvals Drawer from Proposals tab & test self-approval guard + approval flow
        page.goto(f"{base}/workspace/index.html#loan/loan-demo-001/proposals", wait_until="networkidle")
        page.click("[data-open-drawer='loan-demo-001:PROP-M495-CURE']")
        page.wait_for_selector("#approvals-drawer:not([hidden])")
        page.wait_for_timeout(150)
        page.screenshot(path=str(EVIDENCE / "13-approvals-drawer-1440.png"))
        all_errors.extend(check_page_invariants(page, "approvals-drawer-1440"))

        # Verify self-approval is blocked when actor is closer-ana
        page.select_option("#identity-select", "closer-ana")
        page.wait_for_timeout(150)
        drawer_txt = page.locator("#approvals-drawer").inner_text()
        if "Self-approval blocked" not in drawer_txt:
            all_errors.append("[governance] Expected self-approval block banner for closer-ana")

        # Switch to approver-ben and authorize M-495 via accessible confirm
        page.select_option("#identity-select", "approver-ben")
        page.wait_for_timeout(150)
        page.click("[data-confirm-approve-accessible='loan-demo-001:PROP-M495-CURE']")
        page.wait_for_timeout(300)
        post_txt = page.locator("#approvals-drawer").inner_text()
        if "REVIEW_READY" not in post_txt:
            all_errors.append("[governance] Expected REVIEW_READY after separate approver authorization")
        # Separate human step to READY_FOR_EXTERNAL_REVIEW
        page.click("[data-mark-external='loan-demo-001']")
        page.wait_for_timeout(300)
        case_txt = page.locator("#ws-content").inner_text()
        if "READY_FOR_EXTERNAL_REVIEW" not in case_txt:
            all_errors.append("[governance] Expected READY_FOR_EXTERNAL_REVIEW after second human gate")
        if "Release Funds" in case_txt:
            all_errors.append("[governance] Forbidden release button detected")

        # Close drawer cleanly and capture Approvals Inbox & Counterparties views
        page.click("#btn-close-drawer")
        page.goto(f"{base}/workspace/index.html#approvals", wait_until="networkidle")
        page.wait_for_timeout(200)
        page.screenshot(path=str(EVIDENCE / "13b-approvals-inbox-1440.png"))
        all_errors.extend(check_page_invariants(page, "approvals-inbox-1440"))

        page.goto(f"{base}/workspace/index.html#counterparties", wait_until="networkidle")
        page.wait_for_timeout(200)
        page.screenshot(path=str(EVIDENCE / "13c-counterparties-1440.png"))
        all_errors.extend(check_page_invariants(page, "counterparties-1440"))

        # Simulate STALE on loan-demo-004
        page.goto(f"{base}/workspace/index.html#loan/loan-demo-004/evidence", wait_until="networkidle")
        page.click("#btn-simulate-stale")
        page.wait_for_timeout(250)
        page.goto(f"{base}/workspace/index.html#loan/loan-demo-004/proposals", wait_until="networkidle")
        prop4_txt = page.locator("#ws-content").inner_text()
        if "STALE" not in prop4_txt:
            all_errors.append("[freshness] Expected STALE badge after simulating new evidence on loan-demo-004")

        # Reset fixtures so subsequent checks start pristine
        page.click("#btn-reset-demo")
        page.wait_for_timeout(250)

        # Scenario C Blocked screenshot
        page.goto(f"{base}/workspace/index.html#loan/loan-demo-003/overview", wait_until="networkidle")
        page.wait_for_timeout(200)
        page.screenshot(path=str(EVIDENCE / "14-blocked-scenario-c-1440.png"))
        all_errors.extend(check_page_invariants(page, "blocked-c-1440"))

        # Scenario B DTI screenshot
        page.goto(f"{base}/workspace/index.html#loan/loan-demo-002/evidence", wait_until="networkidle")
        page.wait_for_timeout(250)
        page.screenshot(path=str(EVIDENCE / "14b-scenario-b-dti-1440.png"))
        all_errors.extend(check_page_invariants(page, "scenario-b-dti-1440"))

        ctx_ws.close()

        # 5. Mobile 390x844 — Portfolio, Loan Tabs, Blocked C, Light Parchment Receipt
        ctx_mob = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="no-preference")
        page = ctx_mob.new_page()
        attach_listeners(page)

        for route, shot in [
            ("#portfolio", "06-portfolio-390.png"),
            ("#loan/loan-demo-003/overview", "15-blocked-scenario-c-390.png"),
            ("#loan/loan-demo-001/audit", "16-loan-audit-parchment-390.png"),
            ("#loan/loan-demo-001/overview", "17-loan-overview-390.png"),
        ]:
            page.goto(f"{base}/workspace/index.html{route}", wait_until="networkidle")
            page.wait_for_timeout(300)
            page.screenshot(path=str(EVIDENCE / shot))
            all_errors.extend(check_page_invariants(page, shot))

        ctx_mob.close()
        browser.close()

    for err in console_errors:
        all_errors.append(f"[console] {err}")
    for err in page_errors:
        all_errors.append(f"[pageerror] {err}")
    for err in bad_requests:
        all_errors.append(f"[http] {err}")

    if all_errors:
        print("\nVERIFICATION FAILED:")
        for e in all_errors:
            print(" -", e)
        return 1

    print("\nALL PLAYWRIGHT VERIFICATIONS PASSED (0 overflow, 0 blur/motion overlaps, 0 console/http errors).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
