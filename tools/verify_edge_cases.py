#!/usr/bin/env python3
"""Edge-case acceptance for the integrated workspace: disclosures, approvals, credentials and live updates.

Runs beside `verify_workspace_integration.py` (the full closing journey) against its own disposable loopback
instance — no shared, active or production database is opened. Every person is a real invitation and a real
cookie session; every assertion reads either a rendered screen or the same JSON the screen renders.

Cases
  A  accepted disclosure, then an unsupported document, then a refused upload — the record of record survives
  B  a pending approval invalidated by a newer disclosure
  C  an attempt to approve that stale proposal (the UI offers no control; the server refuses the request)
  D  a revoked counterparty credential, and the restricted portal after re-authentication
  E  receipt discovery in a fresh authorized browser (server record, not session storage)
  F  live event delivery, disconnect on API stop, and recovery after the API restarts

Usage: uv run --with playwright python tools/verify_edge_cases.py [--out evidence/edge-cases]
"""
from __future__ import annotations

import argparse
import json
import re
import socket
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from mortgage.db import ROOT, Database, Settings

sys.path.insert(0, str(ROOT / "tools"))
from mortgage.organizations import initialize  # noqa: E402
from mortgage.services import accounts  # noqa: E402
from acceptance.journey import (CHROME, PASS, Journey, Server, context, jcall, jget,  # noqa: E402
                                scenario_cd, wait_for)

UPLOAD_SETTLED = "() => !document.querySelector('.intake-result .state-loading')"


def workflow_of(page, loan_id: str) -> dict:
    return jget(page, f"/v1/loans/{loan_id}")["workflow"]


def wait_workflow(page, loan_id: str, predicate, tries: int = 45) -> dict:
    found = wait_for(lambda: (lambda w: w if predicate(w) else None)(workflow_of(page, loan_id)), tries=tries)
    if not found:
        raise AssertionError(f"workflow never matched: {workflow_of(page, loan_id)}")
    return found


def cd_variant(tmp: Path, name: str, ref: str, settlement_minor: int) -> Path:
    """A distinct disclosure for the same loan: identical bytes would be refused as a duplicate."""
    data = json.loads(scenario_cd(name, tmp, ref).read_text(encoding="utf-8"))
    fees = (data.get("closing_disclosure") or {}).get("fees") or []
    changed = [fee for fee in fees if fee.get("fee_key") == "title_settlement_fee"]
    assert changed, f"fixture has no title_settlement_fee: {[f.get('fee_key') for f in fees]}"
    for fee in changed:
        fee["amount_minor"] = settlement_minor
    path = tmp / f"{name}.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def case_status(page) -> str:
    return page.evaluate("() => document.querySelector('.case-status')?.textContent || ''")


def proposals(page, loan_id: str) -> list[dict]:
    return jget(page, f"/v1/loans/{loan_id}/proposals")["items"]


def run(browser, server: Server, org: str, codes: dict, out: Path, tmp: Path) -> dict:
    base = server.base
    report: dict = {"base": "loopback, disposable SQLite, workspace mode", "cases": {}}

    # enrollment ---------------------------------------------------------------------------------------
    admin = Journey(context(browser).new_page(), base, out)
    admin.accept_invitation(codes["admin"])
    admin.page.wait_for_url(re.compile(r"#/team"), timeout=30000)
    closer_code = admin.invite("closer@example.com", "Casey Closer", "closer")
    approver_code = admin.invite("approver@example.com", "Robin Approver", "approver")
    admin.page.get_by_text("Robin Approver").wait_for(timeout=30000)

    closer = Journey(context(browser).new_page(), base, out)
    closer.accept_invitation(closer_code)
    closer.page.wait_for_url(re.compile(r"#/dashboard"), timeout=30000)
    loan_id = closer.create_loan("SYN-EDGE-0001", "2026-12-18", "400000.00", "7.000", "2661.21", "360",
                                 "2026-10-20", "7.1163", "562686.28", "395349.32")
    closer.upload(loan_id, scenario_cd("edge-cd-1", tmp, "SYN-EDGE-0001"))
    wait_workflow(closer.page, loan_id, lambda w: w.get("disclosure_of_record_state") == "APPLIED")
    closer.run_checks(2)

    # A · an unsupported document, then a refused one, on top of an accepted disclosure ------------------
    unsupported = tmp / "unsupported.json"
    # A title notice is external and unverified: the server records it as EVIDENCE_ONLY, with every field left
    # PENDING review. That is the genuinely unresolved-evidence state; a refused file is not.
    notice = json.loads((ROOT / "fixtures" / "synthetic" / "scenario_c" / "title_notice.json").read_text(encoding="utf-8"))
    notice["loan_external_ref"] = "SYN-EDGE-0001"
    unsupported = tmp / "edge-notice.json"
    unsupported.write_text(json.dumps(notice), encoding="utf-8")
    before_a = jget(closer.page, f"/v1/loans/{loan_id}")
    evidence_only = closer.upload(loan_id, unsupported)
    assert evidence_only["state"] == "EVIDENCE_ONLY", evidence_only
    assert evidence_only["field_count"] > 0, evidence_only
    fields = jget(closer.page, f"/v1/artifacts/{evidence_only['artifact_id']}/evidence")["fields"]
    assert fields and {field["review_status"] for field in fields} == {"PENDING"}, fields
    unresolved = workflow_of(closer.page, loan_id)
    assert unresolved["disclosure_of_record_state"] == "APPLIED", unresolved
    assert jget(closer.page, f"/v1/loans/{loan_id}")["version"] == before_a["version"], "evidence alone moved the loan"
    closer.page.wait_for_function(UPLOAD_SETTLED, timeout=60000)
    intake = closer.page.locator(".intake-result").first.inner_text()[:200]
    after_unsupported = {"intake_visible": intake, "artifact_state": evidence_only["state"],
                         "pending_fields": len(fields), "record": unresolved["disclosure_of_record_state"],
                         "version": before_a["version"]}

    wrong = scenario_cd("edge-wrong", tmp, "SYN-SOMEBODY-ELSE")
    refused_artifact = closer.upload(loan_id, wrong)
    assert refused_artifact["state"] == "REJECTED", refused_artifact
    refused = wait_workflow(closer.page, loan_id, lambda w: w.get("disclosure_state") == "REJECTED")
    assert refused["disclosure_of_record_state"] == "APPLIED", refused
    assert refused["disclosure_reasons"] == ["artifact refers to a different loan"], refused
    assert refused["required_version"] == before_a["version"], refused
    # The unresolved evidence is still unresolved after the refusal: a refusal must not resolve it.
    still_unverified = jget(closer.page, f"/v1/artifacts/{evidence_only['artifact_id']}/evidence")
    assert still_unverified["processing"]["state"] == "EVIDENCE_ONLY", still_unverified["processing"]
    closer.goto(f"#/loans/{loan_id}")
    closer.page.get_by_text("The case is not blocked.").wait_for(timeout=30000)
    panel = closer.authority_text()
    assert "Rejected" in panel and "Applied" in panel, panel
    closer.shot("edge-01-evidence-only-then-refused")
    report["cases"]["A_evidence_only_then_refused"] = {
        "after_evidence_only": after_unsupported,
        "after_refused": {"artifact_state": refused_artifact["state"], "state": refused["disclosure_state"],
                          "record": refused["disclosure_of_record_state"], "reasons": refused["disclosure_reasons"],
                          "version": refused["required_version"], "evidence_still_pending": True, "blocked": False},
    }

    # B · a pending approval, invalidated by a newer disclosure ------------------------------------------
    closer.goto(f"#/loans/{loan_id}/compliance")
    closer.page.get_by_role("button", name="Propose the fix").click()
    closer.page.locator("dialog[open]").wait_for()
    closer.page.get_by_role("button", name="Submit for approval").click()
    closer.page.get_by_text(re.compile("pending", re.I)).first.wait_for(timeout=30000)
    pending = wait_for(lambda: next((p for p in proposals(closer.page, loan_id) if p["status"] == "PENDING_REVIEW"), None))
    assert pending, proposals(closer.page, loan_id)
    detail = jget(closer.page, f"/v1/proposals/{pending['proposal_id']}")
    old_version, intent_hash = detail.get("expected_version", pending.get("expected_version")), detail.get("intent_hash")

    applied = closer.upload(loan_id, cd_variant(tmp, "edge-cd-2", "SYN-EDGE-0001", 95000))
    # The exact expectation: the newer document is accepted, becomes the record in a new version, and the
    # pending approval against the old version is invalidated.
    assert applied["state"] == "APPLIED", applied
    stale = wait_workflow(closer.page, loan_id, lambda w: w.get("required_version") == old_version + 1, tries=60)
    assert stale["disclosure_of_record_state"] == "APPLIED", stale
    assert stale["disclosure_state"] == "APPLIED" and stale["disclosure_reasons"] == [], stale
    assert stale["next_action"] != "DECIDE_PROPOSAL", stale
    assert stale["stage"] == "EXCEPTION_REVIEW", stale
    assert stale["next_action_for_role"] in ("REQUEST_EVIDENCE", "PROPOSE_CORRECTION"), stale
    states = [p["status"] for p in proposals(closer.page, loan_id)]
    assert states == ["STALE"], states
    closer.goto(f"#/loans/{loan_id}/proposals")
    closer.page.get_by_text(re.compile("stale", re.I)).first.wait_for(timeout=30000)
    closer.shot("edge-02-pending-invalidated")
    report["cases"]["B_pending_invalidated"] = {
        "proposal_id": pending["proposal_id"], "was_version": old_version,
        "upload_settled_as": applied["state"], "now_version": stale["required_version"],
        "next_action": stale["next_action"], "next_action_for_role": stale["next_action_for_role"],
        "stage": stale["stage"], "proposal_states": [p["status"] for p in proposals(closer.page, loan_id)],
    }

    # C · attempting the stale approval -----------------------------------------------------------------
    approver_ctx = context(browser)
    approver = Journey(approver_ctx.new_page(), base, out)
    approver.accept_invitation(approver_code)
    approver.page.wait_for_url(re.compile(r"#/dashboard"), timeout=30000)
    approver.goto("#/approvals")
    stale_link = approver.page.get_by_role("link", name=re.compile(r"^Stale", re.I))
    if stale_link.count():
        stale_link.first.click()
        approver.page.wait_for_timeout(1200)
    stale_cards = approver.page.locator("article.proposal-stale")
    stale_visible = stale_cards.count()
    controls = stale_cards.first.get_by_role("button", name="Approve").count() if stale_visible else 0
    assert controls == 0, "the UI offered an approve control for a stale proposal"
    approver.shot("edge-03-stale-proposal-no-approve")
    attempt = jcall(approver.page, f"/v1/proposals/{pending['proposal_id']}/decisions", "POST",
                    {"decision": "APPROVE", "expected_version": old_version, "intent_hash": intent_hash},
                    headers={"Idempotency-Key": f"edge-stale-{pending['proposal_id']}"})
    assert attempt["status"] in (409, 412, 422), attempt
    report["cases"]["C_stale_approval"] = {"stale_card_visible": stale_visible, "ui_approve_controls": controls,
                                           "status": attempt["status"],
                                           "code": (attempt["body"] or {}).get("code"), "blocked": True}
    approver_ctx.close()

    # D/E · counterparty: submission, receipt in a fresh browser, revoked credential ----------------------
    closer.goto(f"#/loans/{loan_id}")
    closer.open_tab("Requests")
    closer.page.get_by_label("Evidence needed").select_option("INSURANCE_BINDER")
    closer.page.get_by_label("Counterparty name").fill("Beacon Insurance (simulated)")
    closer.page.get_by_role("button", name="Create request and access code").click()
    peer_code = closer.page.locator("input.invite-code").input_value()
    peer_subject = closer.page.locator("dialog[open] dd code").first.inner_text()
    closer.page.get_by_role("button", name="Done").click()

    peer_ctx = context(browser)
    peer = Journey(peer_ctx.new_page(), base, out)
    peer.accept_invitation(peer_code)
    peer.page.wait_for_url(re.compile(r"#/counterparty"), timeout=30000)
    peer.page.get_by_role("link", name=re.compile("Insurance Binder", re.I)).first.click()
    peer.page.get_by_label("Binder Status").select_option("BOUND")
    peer.page.get_by_label("Coverage Amount (USD)").fill("400000.00")
    peer.page.get_by_label("Annual Premium (USD)").fill("4200.00")
    peer.page.get_by_label("Effective Date").fill("2026-12-12")
    peer.page.get_by_role("button", name="Submit evidence").click()
    peer.page.get_by_text(re.compile("Submission validated", re.I)).first.wait_for(timeout=60000)

    # E · a completely fresh browser, signed in again, discovers the same server receipt
    fresh_ctx = context(browser)
    fresh = Journey(fresh_ctx.new_page(), base, out)
    fresh.sign_in(org, peer_subject)
    fresh.page.wait_for_url(re.compile(r"#/counterparty"), timeout=30000)
    fresh.page.get_by_role("link", name=re.compile("Insurance Binder", re.I)).first.click()
    fresh.page.get_by_role("button", name="Receipt", exact=True).first.click()
    fresh.page.locator("dialog[open]").wait_for()
    fresh.page.get_by_text("SERVER_RECORD").first.wait_for(timeout=30000)
    fresh.shot("edge-04-receipt-fresh-browser")
    fresh_ctx.close()

    # the counterparty cannot open the loan case it has no permission for
    peer.goto(f"#/loans/{loan_id}")
    peer.page.wait_for_timeout(1500)
    restricted = "SYN-EDGE-0001" not in peer.page.locator("main").inner_text()
    peer.goto("#/counterparty")

    # D · credential lifecycle: the one-use code is revoked as soon as it is accepted
    peer_ctx.close()
    replay_ctx = context(browser)
    replay = Journey(replay_ctx.new_page(), base, out)
    invite = replay.sel["invitation"]
    replay.page.goto(f"{base}/workspace/")
    replay.page.locator("summary", has_text=invite["summary"]).click()
    replay.page.locator(invite["code"]).first.fill(peer_code)
    replay.page.locator(invite["passphrase"]).fill(PASS)
    replay.page.get_by_role("button", name=invite["submit"]).click()
    replayed = wait_for(lambda: re.search(r"(no longer|already|invalid|expired|refused|not found|did not match)",
                                          replay.page.locator("main").inner_text(), re.I), tries=20)
    assert replayed, replay.page.locator("main").inner_text()[:400]
    replay.shot("edge-05-revoked-code-replay")
    replay.page.goto(f"{base}/workspace/#/counterparty")
    # Signed out, the portal route falls back to the workspace start screen (sign-in + invitation forms).
    # Signed out, any protected route sends the browser to the start screen: #/start?next=...
    signed_out = wait_for(lambda: replay.page.evaluate("() => location.hash").startswith("#/start"), tries=30)
    assert signed_out, replay.page.evaluate("() => location.hash")
    replay_ctx.close()
    report["cases"]["D_credential"] = {
        "code_replay_refused": True,
        "signed_out_browser_refused": True,
        "restricted_loan_access": restricted,
        "reauth_receipt": {"fresh_browser": True, "source": "SERVER_RECORD"},
        "revocation_surface": (
            "A lender can end one counterparty's access through POST /v1/tasks/{task_id}/access/revoke (permission "
            "task.revoke_access, closing role only, human only). The reference workspace still renders no button "
            "for it, so this browser pass covers the credential lifecycle only: code-replay refusal and "
            "signed-out refusal. The route itself is covered by tests/integration/test_task_access_revocation.py."),
    }

    # F · live event delivery, disconnect, restart and recovery -------------------------------------------
    closer.goto(f"#/loans/{loan_id}")
    closer.page.locator(".authority").wait_for(timeout=30000)
    assert "Live · updated" in closer.freshness_text(), closer.freshness_text()
    before_version = case_status(closer.page)

    writer_ctx = context(browser)
    writer = Journey(writer_ctx.new_page(), base, out)
    writer.sign_in(org, "closer@example.com")
    writer.upload(loan_id, cd_variant(tmp, "edge-cd-3", "SYN-EDGE-0001", 93000))
    # Only the header's own version is a delivery signal: the live region keeps its last announcement, so a
    # previous step's "Case updated" text would satisfy a wait that has not observed this upload at all.
    delivered = wait_for(lambda: case_status(closer.page).strip() != before_version, tries=40)
    assert delivered, {"before": before_version, "server_version": jget(closer.page, f"/v1/loans/{loan_id}")["version"],
                       "screen": case_status(closer.page).strip(), "console": closer.console[-6:]}
    after_version = case_status(closer.page).strip()
    assert after_version != before_version, {
        "before": before_version, "after": after_version,
        "server_version": jget(closer.page, f"/v1/loans/{loan_id}")["version"],
        "written": [(a["state"], a["sha256"][:12]) for a in jget(closer.page, f"/v1/loans/{loan_id}/artifacts")["items"]][-2:],
        "freshness": closer.freshness_text(), "console": closer.console[-6:]}
    closer.shot("edge-06-live-delivery")

    server.stop()
    # The server finishes its current 55 s stream window before closing, so allow for that plus the retry.
    disconnected = wait_for(lambda: re.search(r"Live updates (unavailable|disconnected)", closer.freshness_text()), tries=150)
    assert disconnected, closer.freshness_text()
    closer.shot("edge-07-live-disconnected")

    server = Server(server.settings, server.port).start()
    recovered = wait_for(lambda: "unavailable" not in closer.freshness_text(), tries=150)
    assert recovered, closer.freshness_text()
    writer.upload(loan_id, cd_variant(tmp, "edge-cd-4", "SYN-EDGE-0001", 94000))
    resumed = wait_for(lambda: case_status(closer.page).strip() != after_version, tries=40)
    assert resumed, {"screen": case_status(closer.page).strip(),
                     "server_version": jget(closer.page, f"/v1/loans/{loan_id}")["version"],
                     "artifacts": [(a["state"], a["sha256"][:12]) for a in jget(closer.page, f"/v1/loans/{loan_id}/artifacts")["items"]],
                     "freshness": closer.freshness_text(), "main": closer.page.locator("main").inner_text()[:400]}
    closer.shot("edge-08-live-recovered")
    server.stop()   # the restarted instance owns the database file until this point
    report["cases"]["F_live_updates"] = {"delivered": True, "version_before": before_version.strip(),
                                         "version_after": after_version, "disconnected_shown": True,
                                         "recovered_after_restart": True,
                                         "delivered_after_restart": case_status(closer.page).strip()}
    writer_ctx.close()
    return report


def main() -> None:
    args = argparse.Namespace(out=Path("evidence/edge-cases"))
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("evidence/edge-cases"))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    from playwright.sync_api import sync_playwright

    with TemporaryDirectory(prefix="verdict-edge-", ignore_cleanup_errors=True) as directory:
        root = Path(directory)
        probe = socket.socket()
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
        probe.close()
        settings = Settings(f"sqlite:///{root / 'workspace.db'}", root / "artifacts", False, b"edge-case-view-secret",
                            public_origin=f"http://127.0.0.1:{port}", frontend_home="/workspace/", embed_worker=True)
        server = Server(settings, port).start()
        try:
            db = Database(settings.database_url)
            db.migrate()
            org = initialize(db, "Synthetic edge-case office")["tenant_id"]
            admin = accounts.bootstrap_admin(db, org, "admin", "Synthetic Administrator")
            db.engine.dispose()
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=CHROME)
                report = {"browser": browser.version, "organization": org}
                report.update(run(browser, server, org, {"admin": admin["invitation_code"]}, args.out, root))
                browser.close()
        finally:
            server.stop()
    (args.out / "workspace-edge-cases.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    print(f"Edge-case acceptance passed. Screenshots in {args.out}")


if __name__ == "__main__":
    main()
