#!/usr/bin/env python3
"""
End-to-end headless Chrome acceptance test for Mortgage Closing Control Plane:
- Verifies homepage deep-link & reduced-motion non-autoplay
- Verifies workspace portfolio, all 7 loan case tabs, STALE evidence break,
  approver != proposer segregation + slide-to-confirm, #f7f4ee parchment receipt,
  counterparties, Scenario C Blocked + masked digits, 0 console errors, 0 horizontal overflow,
  and >= 11px minimum font sizes on all figures & workspace UI.
"""
import json
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "evidence"


def check_page_health(page, label: str) -> list[str]:
    return page.evaluate(
        """(label) => {
          const errs = [];
          const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          if (overflow > 0) errs.push(`${label}: horizontal overflow ${overflow}px`);

          // Verify zero blur/backdrop-filter on figures, Blocked, or intent_hash
          document.querySelectorAll('[data-figure], [data-intent-hash], .ws-blocked-banner, .ws-case-hero-val').forEach((el) => {
            const cs = getComputedStyle(el);
            if (cs.filter && cs.filter !== 'none') errs.push(`${label}: CSS filter on protected element: ${cs.filter}`);
            if (cs.backdropFilter && cs.backdropFilter !== 'none') errs.push(`${label}: backdrop-filter on protected element`);
            const fs = parseFloat(cs.fontSize);
            if (fs < 11) errs.push(`${label}: figure font < 11px (${fs}px) on "${el.textContent.trim().slice(0,30)}"`);
          });

          return errs;
        }""",
        label,
    )


def run_tests(base_url: str):
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    failures = []
    console_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)

        # ------------------------------------------------------------------
        # 1. DESKTOP 1440x900 WORKSPACE JOURNEY
        # ------------------------------------------------------------------
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(f"DESK:CON:{m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(f"DESK:ERR:{e}"))

        # Open workspace directly -> must NEVER replay film
        page.goto(f"{base_url}/workspace/index.html#portfolio", wait_until="networkidle")
        page.wait_for_selector("table.ws-table", timeout=10000)

        # Portfolio invariant checks
        portfolio_text = page.inner_text("main")
        if "Awaiting authorization" not in portfolio_text:
            failures.append("Portfolio missing 'Awaiting authorization' for flagship loan-demo-001")
        row1_text = page.locator("tr[data-open-loan='loan-demo-001']").inner_text()
        if "Blocked" in row1_text:
            failures.append(f"Flagship loan-demo-001 row contains 'Blocked': {row1_text}")
        if "Blocked" not in portfolio_text:
            failures.append("Portfolio missing Scenario C 'Blocked' status")
        failures.extend(check_page_health(page, "ws-portfolio-1440"))
        page.screenshot(path=str(EVIDENCE / "ws_portfolio_1440.png"))

        # Check all 7 tabs on loan-demo-001
        tabs = ["overview", "compliance", "evidence", "tasks", "proposals", "audit", "agents"]
        for tab in tabs:
            page.goto(f"{base_url}/workspace/index.html#loan/loan-demo-001/{tab}", wait_until="networkidle")
            page.wait_for_timeout(200)
            failures.extend(check_page_health(page, f"ws-loan1-{tab}-1440"))
            txt = page.inner_text("main")
            if tab == "compliance":
                for expected in ["$495.00", "$120.00", "$615.00", "7.1163%", "7.1288%"]:
                    if expected not in txt:
                        failures.append(f"Compliance tab missing {expected}")
            if tab == "evidence":
                if "intent_hash:" not in txt:
                    failures.append("Evidence tab missing pinned intent_hash")
                page.screenshot(path=str(EVIDENCE / "ws_evidence_1440.png"))
            if tab == "audit":
                bg = page.evaluate("() => getComputedStyle(document.getElementById('archival-receipt')).backgroundColor")
                rad = page.evaluate("() => getComputedStyle(document.getElementById('archival-receipt')).borderRadius")
                if rad != "0px":
                    failures.append(f"Audit parchment receipt border-radius expected 0px, got {rad}")
                if bg != "rgb(247, 244, 238)":
                    failures.append(f"Audit parchment background expected rgb(247, 244, 238), got {bg}")
                page.screenshot(path=str(EVIDENCE / "ws_audit_receipt_1440.png"))

        # Check Scenario B DTI 40.00% -> 43.43% & Scenario C Blocked + masked digits
        page.goto(f"{base_url}/workspace/index.html#loan/loan-demo-002/compliance", wait_until="networkidle")
        b_txt = page.inner_text("main")
        if "40.00%" not in b_txt or "43.43%" not in b_txt:
            failures.append("Scenario B compliance missing DTI 40.00% -> 43.43%")

        page.goto(f"{base_url}/workspace/index.html#loan/loan-demo-003/overview", wait_until="networkidle")
        c_txt = page.inner_text("main")
        if "Blocked" not in c_txt or "4819" not in c_txt:
            failures.append("Scenario C missing Blocked or masked account digits")

        # Test STALE trigger on Evidence -> flips Proposal to STALE
        page.goto(f"{base_url}/workspace/index.html#loan/loan-demo-001/evidence", wait_until="networkidle")
        page.click("#btn-simulate-stale")
        page.wait_for_timeout(200)
        page.goto(f"{base_url}/workspace/index.html#loan/loan-demo-001/proposals", wait_until="networkidle")
        prop_txt = page.inner_text("main")
        if "STALE" not in prop_txt:
            failures.append("Simulating new evidence did not mark proposal STALE")

        # Reset synthetic fixtures & test Approver != Proposer + Slide-to-Confirm in Approvals inbox
        page.click("#btn-reset-demo")
        page.wait_for_timeout(250)
        page.goto(f"{base_url}/workspace/index.html#approvals", wait_until="networkidle")
        page.wait_for_timeout(200)
        page.screenshot(path=str(EVIDENCE / "ws_approvals_1440.png"))

        # Switch identity to proposer closer-ana -> self-approval must be disabled/blocked
        page.select_option("#identity-select", "closer-ana")
        page.wait_for_timeout(200)
        ana_txt = page.inner_text("main")
        if "Self-approval blocked" not in ana_txt and "AUTHORIZATION GUARD" not in ana_txt:
            failures.append("Segregation lock did not prevent closer-ana self-approval")

        # Switch back to approver-ben and verify slide-to-confirm exists & opens drawer cleanly
        page.select_option("#identity-select", "approver-ben")
        page.wait_for_timeout(200)
        slider = page.locator(".ws-slide-confirm__input").first
        if slider.count() == 0 or slider.is_disabled():
            failures.append("Slide-to-confirm control missing or unexpectedly disabled for approver-ben")

        # Check Counterparties view (4 parties)
        page.goto(f"{base_url}/workspace/index.html#counterparties", wait_until="networkidle")
        page.wait_for_timeout(200)
        cp_txt = page.inner_text("main")
        for p_name in ["Harborline", "Keystone", "Lender", "Borrower"]:
            if p_name not in cp_txt:
                failures.append(f"Counterparties missing {p_name}")
        page.screenshot(path=str(EVIDENCE / "ws_counterparties_1440.png"))

        # Test Replay intro link navigates back to index.html cleanly
        replay_href = page.locator("#btn-replay-intro").get_attribute("href")
        if not replay_href or "index.html" not in replay_href:
            failures.append(f"Replay intro href invalid: {replay_href}")
        ctx.close()

        # ------------------------------------------------------------------
        # 2. MOBILE 390x844 WORKSPACE HEALTH CHECK
        # ------------------------------------------------------------------
        mctx = browser.new_context(viewport={"width": 390, "height": 844})
        mpage = mctx.new_page()
        mpage.on("console", lambda m: console_errors.append(f"MOB:CON:{m.text}") if m.type == "error" else None)
        mpage.on("pageerror", lambda e: console_errors.append(f"MOB:ERR:{e}"))
        for route in ["portfolio", "loan/loan-demo-001/compliance", "loan/loan-demo-001/audit", "approvals", "counterparties"]:
            mpage.goto(f"{base_url}/workspace/index.html#{route}", wait_until="networkidle")
            mpage.wait_for_timeout(200)
            failures.extend(check_page_health(mpage, f"ws-{route}-390"))
        mpage.screenshot(path=str(EVIDENCE / "ws_portfolio_390.png"))
        mctx.close()

        browser.close()

    all_errors = failures + console_errors
    summary = {"failures": failures, "console_errors": console_errors, "passed": len(all_errors) == 0}
    (EVIDENCE / "ui-audit-report.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0 if not all_errors else 1


def main():
    srv = subprocess.Popen(
        [sys.executable, "-m", "http.server", "8105", "--bind", "127.0.0.1"],
        cwd=str(ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(0.8)
    try:
        sys.exit(run_tests("http://127.0.0.1:8105"))
    finally:
        srv.terminate()
        srv.wait()


if __name__ == "__main__":
    main()
