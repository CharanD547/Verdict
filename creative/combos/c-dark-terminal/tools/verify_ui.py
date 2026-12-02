"""Playwright real-Chrome verification & screenshot capture for COMBO C Dark Terminal.

Usage: uv run --with playwright python tools/verify_ui.py [--base http://127.0.0.1:8103]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
EVIDENCE = ROOT / "evidence"


def check_page_invariants(page, label: str, allow_overflow: bool = False) -> dict:
    res = page.evaluate(
        """() => {
          const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          const privacyOn = document.documentElement.dataset.privacy === 'masked';
          const targets = Array.from(document.querySelectorAll(
            '.kpi-value, .stat-value, .intent-value, .intent-mono-box, .state-blocked, .nac-badge-blocked, .signal-banner-crimson, .num-col'
          ));
          const violations = [];
          for (const el of targets) {
            const st = getComputedStyle(el);
            const bf = st.backdropFilter || st.webkitBackdropFilter || 'none';
            if (bf && bf !== 'none') {
              violations.push({ type: 'backdrop-filter', text: el.textContent.trim().slice(0, 40), val: bf });
            }
            if (!privacyOn && st.filter && st.filter !== 'none' && st.filter.includes('blur')) {
              violations.push({ type: 'filter-blur', text: el.textContent.trim().slice(0, 40), val: st.filter });
            }
            if (st.animationName && st.animationName !== 'none') {
              violations.push({ type: 'animation', text: el.textContent.trim().slice(0, 40), val: st.animationName });
            }
          }
          return { overflow, count: targets.length, violations };
        }"""
    )
    if not allow_overflow and res["overflow"] > 1:
        raise AssertionError(f"[{label}] Horizontal overflow detected: {res['overflow']}px")
    if res["violations"]:
        raise AssertionError(f"[{label}] Blur/glass/animation violations on sensitive elements: {res['violations']}")
    return res


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8103")
    args = ap.parse_args()
    EVIDENCE.mkdir(parents=True, exist_ok=True)

    console_errors: list[str] = []
    page_errors: list[str] = []
    report: dict[str, object] = {"checks": []}

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)

        # ------------------------------------------------------------------
        # 1. DESKTOP 1440x900 (no-preference)
        # ------------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))

        # Film beats 1-4 + settled
        for beat in ["1", "2", "3", "4", "settled"]:
            page.goto(f"{args.base}/index.html?beat={beat}", wait_until="networkidle")
            page.wait_for_timeout(350)
            check_page_invariants(page, f"film-beat-{beat}")
            shot = EVIDENCE / f"film-beat-{beat}-1440x900.png"
            if beat == "settled":
                shot = EVIDENCE / "film-settled-1440x900.png"
            page.screenshot(path=str(shot), full_page=False)
            report["checks"].append(f"film-beat-{beat}: OK")

        # Verify deep link NEVER replays film (D20)
        page.goto(f"{args.base}/workspace/#loan/loan-demo-001/compliance", wait_until="networkidle")
        page.wait_for_timeout(300)
        assert "/workspace/" in page.url, f"Deep link redirected unexpectedly to {page.url}"
        assert page.locator("#sim-equation-output").is_visible(), "Deep link did not load Compliance tab directly"
        check_page_invariants(page, "ws-loan-case-compliance")
        page.screenshot(path=str(EVIDENCE / "ws-loan-case-compliance-1440x900.png"), full_page=False)

        # Test Cure Simulator integer arithmetic ($495 + $200 = $695)
        page.locator("[data-sim-preset='20000']").click()
        sim_text = page.locator("#sim-equation-output").inner_text()
        assert "$495.00 + $200.00 = $695.00" in sim_text, f"Unexpected simulator equation: {sim_text}"
        page.locator("[data-sim-preset='12000']").click()
        report["checks"].append("cure-simulator-arithmetic: $495 + $200 = $695 verified")

        # Portfolio Triage
        page.goto(f"{args.base}/workspace/#portfolio", wait_until="networkidle")
        page.wait_for_timeout(250)
        check_page_invariants(page, "ws-portfolio-1440x900")
        page.screenshot(path=str(EVIDENCE / "ws-portfolio-1440x900.png"), full_page=False)

        # Test Privacy toggle defaults OFF -> turns ON -> turns OFF
        assert page.locator("#btn-privacy-toggle").get_attribute("aria-pressed") == "false"
        page.locator("#btn-privacy-toggle").click()
        assert page.locator("#btn-privacy-toggle").get_attribute("aria-pressed") == "true"
        assert page.evaluate("() => document.documentElement.dataset.privacy") == "masked"
        page.locator("#btn-privacy-toggle").click()
        assert page.evaluate("() => document.documentElement.dataset.privacy") == "off"
        report["checks"].append("privacy-toggle-default-off: verified")

        # Test ⌘K Command Palette
        page.locator("#btn-cmdk").click()
        page.wait_for_timeout(150)
        assert not page.locator("#cmdk-backdrop").is_hidden()
        page.screenshot(path=str(EVIDENCE / "ws-cmdk-1440x900.png"), full_page=False)
        page.keyboard.press("Escape")
        assert page.locator("#cmdk-backdrop").is_hidden()
        report["checks"].append("cmdk-palette: verified")

        # Held / Blocked Signal Board
        page.goto(f"{args.base}/workspace/#held", wait_until="networkidle")
        page.wait_for_timeout(250)
        check_page_invariants(page, "ws-held-signal-1440x900")
        page.screenshot(path=str(EVIDENCE / "ws-held-signal-1440x900.png"), full_page=False)

        # Calibrated Ledger
        page.goto(f"{args.base}/workspace/#ledger", wait_until="networkidle")
        page.wait_for_timeout(250)
        check_page_invariants(page, "ws-ledger-1440x900")
        page.screenshot(path=str(EVIDENCE / "ws-ledger-1440x900.png"), full_page=False)

        # Approvals Inbox + Segregation of Duties Guard
        page.goto(f"{args.base}/workspace/#approvals", wait_until="networkidle")
        page.wait_for_timeout(250)
        page.select_option("#principal-select", "closer-ana")
        page.wait_for_timeout(150)
        assert page.locator(".sod-guard-banner").is_visible(), "Self-approval guard banner did not appear for closer-ana"
        assert page.locator("#btn-approve-proposal").is_disabled(), "Approve must be disabled for proposer"
        check_page_invariants(page, "ws-approvals-sod-1440x900")
        page.screenshot(path=str(EVIDENCE / "ws-approvals-sod-1440x900.png"), full_page=False)
        page.select_option("#principal-select", "approver-ben")
        report["checks"].append("segregation-of-duties-self-approval-blocked: verified")

        # Audit Log Viewer + Chain Verification + Pause
        page.goto(f"{args.base}/workspace/#audit", wait_until="networkidle")
        page.wait_for_timeout(250)
        page.locator("#btn-verify-all-chains").click()
        page.wait_for_timeout(200)
        chain_status = page.locator("#audit-chain-status").inner_text()
        assert "VERIFIED 4/4" in chain_status, f"Unexpected audit verify text: {chain_status}"
        page.locator("#btn-pause-tail").click()
        page.wait_for_timeout(150)
        check_page_invariants(page, "ws-audit-viewer-1440x900")
        page.screenshot(path=str(EVIDENCE / "ws-audit-viewer-1440x900.png"), full_page=False)
        report["checks"].append("audit-chain-webcrypto-4of4-and-pause: verified")

        # Evidence tab -> Simulate New Evidence -> STALE
        page.goto(f"{args.base}/workspace/#loan/loan-demo-001/evidence", wait_until="networkidle")
        page.wait_for_timeout(200)
        page.locator("#btn-sim-new-evidence").click()
        page.wait_for_timeout(200)
        page.goto(f"{args.base}/workspace/#loan/loan-demo-001/proposals", wait_until="networkidle")
        page.wait_for_timeout(200)
        assert "STALE" in page.locator("#ws-view-root").inner_text(), "New evidence did not mark proposal STALE"
        report["checks"].append("new-evidence-stale-guard: verified")

        ctx.close()

        # ------------------------------------------------------------------
        # 2. DESKTOP 1440x900 REDUCED MOTION
        # ------------------------------------------------------------------
        rm_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        rm_page = rm_ctx.new_page()
        rm_page.on("console", lambda m: console_errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        rm_page.goto(f"{args.base}/index.html", wait_until="networkidle")
        rm_page.wait_for_timeout(300)
        state = rm_page.evaluate("() => document.documentElement.dataset.state")
        assert state == "settled", f"Reduced motion film should settle immediately, got {state}"
        assert "$615.00" in rm_page.locator("#ticker-total").inner_text()
        check_page_invariants(rm_page, "film-reduced-motion-1440x900")
        rm_page.screenshot(path=str(EVIDENCE / "film-reduced-motion-1440x900.png"), full_page=False)
        rm_ctx.close()
        report["checks"].append("reduced-motion-static-settled: verified")

        # ------------------------------------------------------------------
        # 3. MOBILE 390x844
        # ------------------------------------------------------------------
        m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="no-preference")
        m_page = m_ctx.new_page()
        m_page.on("console", lambda m: console_errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)

        m_page.goto(f"{args.base}/index.html?beat=settled", wait_until="networkidle")
        m_page.wait_for_timeout(300)
        check_page_invariants(m_page, "film-mobile-390x844")
        m_page.screenshot(path=str(EVIDENCE / "film-mobile-390x844.png"), full_page=False)

        m_page.goto(f"{args.base}/workspace/#portfolio", wait_until="networkidle")
        m_page.wait_for_timeout(250)
        assert m_page.locator(".mobile-loan-card").count() == 4, "Mobile cards should render for 4 loans"
        check_page_invariants(m_page, "ws-mobile-cards-390x844")
        m_page.screenshot(path=str(EVIDENCE / "ws-mobile-cards-390x844.png"), full_page=False)
        m_page.locator(".mobile-loan-card").first.scroll_into_view_if_needed()
        m_page.wait_for_timeout(150)
        m_page.screenshot(path=str(EVIDENCE / "ws-mobile-cards-scrolled-390x844.png"), full_page=False)

        m_page.goto(f"{args.base}/workspace/#held", wait_until="networkidle")
        m_page.wait_for_timeout(250)
        check_page_invariants(m_page, "ws-mobile-held-390x844")
        m_page.screenshot(path=str(EVIDENCE / "ws-mobile-held-390x844.png"), full_page=False)

        m_page.goto(f"{args.base}/workspace/#loan/loan-demo-001/compliance", wait_until="networkidle")
        m_page.wait_for_timeout(250)
        check_page_invariants(m_page, "ws-mobile-case-390x844")
        m_page.screenshot(path=str(EVIDENCE / "ws-mobile-case-390x844.png"), full_page=False)

        m_ctx.close()
        browser.close()

    assert not console_errors, f"Console errors encountered: {console_errors}"
    assert not page_errors, f"Page errors encountered: {page_errors}"

    summary_path = EVIDENCE / "verification-report.json"
    summary_path.write_text(
        json.dumps(
            {
                "status": "PASSED",
                "console_errors": len(console_errors),
                "page_errors": len(page_errors),
                "checks": report["checks"],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"VERIFICATION PASSED ({len(report['checks'])} suites, 0 console/page errors).")


if __name__ == "__main__":
    main()
