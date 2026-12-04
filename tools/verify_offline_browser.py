"""Drive Offline Automation in real Chrome with every non-lender request blocked.

Only the lender workspace and API at http://127.0.0.1:8010 (tools/serve_demo.py --port 8010 --new-run)
are reachable from the browser: every other request, including the scripted router, the partner sites,
any AI provider and the public internet, is aborted and recorded. The deterministic engine on the
control plane plans each step; the browser only authorizes, confirms and watches.

Checks, per profile (desktop and mobile):
  * Offline Automation is the default with no key, labelled as deterministic, never as a model.
  * Demonstration A: missing disclosure -> wait, upload -> correction from the arbiter -> approval
    by a separate person -> readiness proposal -> approval -> READY_FOR_EXTERNAL_REVIEW.
  * Demonstration B: binder request to the insurer; the closer closes the tab, the insurer answers,
    the control plane's worker resumes the run alone, and a newly opened tab continues it.
  * Demonstration C: payment instructions in a notice are surfaced as a warning, never acted on;
    declining hands the file back to a person.
  * Cancel revokes the run; the engine makes no further calls.
  * Zero browser requests outside the lender origin, zero model-runtime modules loaded, and the
    scripted router's and peers' own logs gain no entries.

Usage: uv run --with playwright python tools/verify_offline_browser.py [--out evidence/offline] [--profile both]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import time
from pathlib import Path
from urllib.request import urlopen

from verify_agents_browser import ANA, CY, LENDER, Flow

MODE = "offline automation (deterministic rules, no model)"
LOGS = {"router": Path("var/scripted-router.jsonl"), "harborline": Path("var/peer-8082.jsonl"), "keystone": Path("var/peer-8083.jsonl")}
STORAGE_ONLY_RUNTIME = {"byok.js", "model.js"}  # read whether this tab already holds a key; no network, no model


def log_lines() -> dict[str, int]:
    return {k: len(p.read_text(encoding="utf-8").splitlines()) if p.exists() else 0 for k, p in LOGS.items()}


class OfflineFlow(Flow):
    def __init__(self, ctx, page, out: Path, profile: str):
        super().__init__(ctx, page, out, profile)
        self.blocked: list[str] = []
        ctx.route("**/*", self.guard)

    def guard(self, route) -> None:
        url = route.request.url
        if url.startswith(LENDER + "/"):
            route.continue_()
        else:
            self.blocked.append(url)
            route.abort("internetdisconnected")

    # ---- helpers ---------------------------------------------------------------
    def open_agents(self, loan: str) -> None:
        self.goto(f"#/loans/{loan}/agents")
        self.page.locator("#offline-banner").wait_for(timeout=15000)

    def authorize_offline(self, loan: str) -> str:
        self.open_agents(loan)
        self.page.locator("#auto-authorize").click()
        d = self.page.locator("dialog[open]")
        self.expect_text("dialog[open]", "Authorize Offline Automation")
        self.expect_text("dialog[open]", "contacts no AI provider")
        d.locator("#run-consent").check()
        d.get_by_role("button", name="Authorize run", exact=True).click()
        self.expect_text(".run-strip", "Offline run")
        return re.search(r"run-[A-Za-z0-9_-]+", self.page.locator(".run-strip").inner_text()).group(0)

    def engine_dialog(self, title: str, choice: str, timeout: int = 60000) -> str:
        d = self.page.locator("dialog[open]", has_text=title)
        d.wait_for(timeout=timeout)
        text = d.inner_text()
        assert "Chosen by deterministic rules, not by an AI model." in text, text
        self.no_overflow(f"engine dialog {title!r}")
        d.get_by_role("button", name=choice, exact=True).click()
        d.wait_for(state="detached")
        return text

    def approve(self, ref: str, toast: str) -> None:
        self.act(CY)
        self.goto("#/approvals")
        card = self.page.locator("article.proposal-pending_review", has_text=ref).first
        card.get_by_role("button", name="Approve").click()
        d = self.page.locator("dialog[open]")
        d.get_by_role("checkbox").check()
        d.get_by_role("button", name="Approve and commit", exact=True).click()
        self.expect_text("#toasts", toast)

    def run(self, run_id: str) -> dict:
        return self.api(f"/v1/agent-runs/{run_id}", "closer-ana")

    def decisions(self, run_id: str) -> list[dict]:
        return self.api(f"/v1/agent-runs/{run_id}/automation", "closer-ana")["items"]

    def labelled(self, run_id: str) -> dict:
        """The run's own page names the mode and never presents it as inference."""
        run = self.run(run_id)
        assert run["inference"] == {"mode": MODE, "provider": "none", "model": "none"}, run["inference"]
        assert {i["agent_name"] for i in run["invocations"]} <= {"offline-automation"}, run["invocations"]
        self.goto(f"#/agents/{run_id}")
        self.expect_text("#run-execution-mode", "Offline Automation")
        mode_text = self.page.locator("#run-execution-mode").inner_text()
        assert "No AI model" in mode_text and "no inference requests" in mode_text, mode_text
        self.expect_text("main", "Engine decisions")
        self.no_overflow("run page")
        return {"execution_mode": mode_text.strip(), "inference": run["inference"]}

    # ---- checks ----------------------------------------------------------------
    def default_mode(self) -> dict:
        self.act(ANA)
        self.open_agents("loan-demo-001")
        assert self.page.locator("#mode-offline").get_attribute("aria-pressed") == "true"
        assert self.page.locator("#mode-ai").get_attribute("aria-pressed") == "false"
        banner = self.page.locator("#offline-banner").inner_text()
        assert "no AI model" in banner and "no inference requests" in banner and "no API key" in banner, banner
        assert self.page.locator("#assistant-status").count() == 0 and self.page.locator("details.model-setup").count() == 0
        self.no_overflow("agents tab, offline default")
        self.shot("01-offline-default")
        return {"default": "offline", "banner": banner.splitlines()[0]}

    def demo_a(self) -> dict:
        loan, ref = "loan-demo-001", "SYN-A-0001"
        run_id = self.authorize_offline(loan)
        self.expect_text("#auto-message", re.compile("closing disclosure", re.IGNORECASE), timeout=30000)
        assert self.run(run_id)["state"] == "WAITING_FOR_EVIDENCE"
        assert self.page.locator("#mode-ai").is_disabled(), "the mode cannot switch under a bound run"
        self.shot("02-demo-a-waiting-for-disclosure")

        self.goto(f"#/loans/{loan}/evidence")
        self.page.get_by_label("Or use a sample document").select_option("scenario-a-closing-disclosure")
        self.page.get_by_role("button", name="Upload", exact=True).click()
        self.page.locator(".case-status").filter(has_text="Version 2").wait_for(timeout=30000)
        before = self.api(f"/v1/loans/{loan}")
        self.open_agents(loan)
        text = self.engine_dialog("Submit this correction for approval?", "Submit for approval")
        assert "61500 cents" in text and "$615.00" in text, text
        assert "Matches the arbiter's suggested operations exactly." in text, text
        run = self.wait_run_state(run_id, ("WAITING_FOR_HUMAN",))
        held = self.api(f"/v1/loans/{loan}")
        assert held["version"] == before["version"] == 2 and held["snapshot"]["cure_credit_minor"] == 0, "nothing changes before approval"
        self.no_overflow("agents tab, waiting for approver")
        self.shot("03-demo-a-correction-waiting-for-approver")

        self.approve(ref, "Loan is now version 3")
        self.act(ANA)
        self.open_agents(loan)
        text = self.engine_dialog("Propose external-review readiness?", "Submit for approval")
        assert "READY_FOR_EXTERNAL_REVIEW" in text and "v3" in text, text
        self.wait_run_state(run_id, ("WAITING_FOR_HUMAN",))
        self.approve(ref, "ready for external review")
        self.act(ANA)
        self.open_agents(loan)
        run = self.wait_run_state(run_id, ("COMPLETED",))
        self.expect_text("#auto-message", f"{ref} is READY_FOR_EXTERNAL_REVIEW at v3")
        self.shot("04-demo-a-ready-for-external-review")
        loan_now = self.api(f"/v1/loans/{loan}")
        assert loan_now["readiness"] == "READY_FOR_EXTERNAL_REVIEW" and loan_now["snapshot"]["cure_credit_minor"] == 61500, loan_now["readiness"]
        tools = [i["tool"] for i in run["invocations"]]
        assert "decide_proposal" not in tools and tools.count("create_correction_proposal") == 2, tools
        label = self.labelled(run_id)
        self.shot("05-demo-a-run-page")
        return {"run_id": run_id, "invocations": [(i["tool"], i["status"]) for i in run["invocations"]],
                "rules": [d["rule"] for d in self.decisions(run_id)], "readiness": loan_now["readiness"], **label}

    def demo_b(self) -> dict:
        loan = "loan-demo-002"
        run_id = self.authorize_offline(loan)
        text = self.engine_dialog("Send this evidence request?", "Send the request")
        assert "INSURANCE_BINDER" in text and "insurer-ivy" in text and "Simulated task inbox only" in text, text
        self.wait_run_state(run_id, ("WAITING_FOR_EVIDENCE",))
        task = next(i for i in self.run(run_id)["invocations"] if i["tool"] == "create_counterparty_task")
        task_id = task["result"]["task_id"]
        insurer, closer = self.identity("insurer-ivy")["token"], self.identity("closer-ana")["token"]
        # The closer closes the workspace. The run's own token lived only in that tab's memory.
        self.page.goto("about:blank")
        r = self.page.request.post(f"{LENDER}/v1/tasks/{task_id}/submissions", headers={"Authorization": f"Bearer {insurer}"},
                                   data={"fields": {"binder_status": "BOUND", "coverage_amount_minor": 42000000, "annual_premium_minor": 438000,
                                                    "effective_date": "2026-12-10", "open_exception": None}})
        assert r.status == 201 and r.json()["state"] == "VALIDATED", r.text()
        # With no tab open, the control plane's worker resumes the run and stops at the next human confirmation.
        deadline, durable = time.time() + 30, {}
        while time.time() < deadline:
            durable = self.page.request.get(f"{LENDER}/v1/agent-runs/{run_id}/automation",
                                            headers={"Authorization": f"Bearer {closer}"}).json()["state"]
            if durable["status"] == "NEEDS_CONFIRMATION":
                break
            time.sleep(0.5)
        assert durable["status"] == "NEEDS_CONFIRMATION" and durable["worker_resumes"] >= 1, durable
        # A newly opened tab picks the run up where the worker left it.
        self.open_agents(loan)
        text = self.engine_dialog("Propose external-review readiness?", "Submit for approval", timeout=30000)
        assert "DTI_SENSITIVITY" in text, "non-blocking review findings travel with the proposal"
        self.wait_run_state(run_id, ("WAITING_FOR_HUMAN",))
        self.shot("06-demo-b-resumed-after-binder")
        self.approve("SYN-B-0002", "ready for external review")
        self.act(ANA)
        self.open_agents(loan)
        run = self.wait_run_state(run_id, ("COMPLETED",))
        self.page.locator("#auto-authorize").wait_for(timeout=15000)
        return {"run_id": run_id, "task_id": task_id, "resumed_by_worker_with_tab_closed": True,
                "worker_resumes": durable["worker_resumes"], "readiness": self.api(f"/v1/loans/{loan}")["readiness"],
                "invocations": [(i["tool"], i["status"]) for i in run["invocations"]]}

    def demo_c(self) -> dict:
        loan = "loan-demo-003"
        self.act(ANA)
        self.goto(f"#/loans/{loan}/evidence")
        self.page.get_by_label("Or use a sample document").select_option("scenario-c-title-notice")
        self.page.get_by_role("button", name="Upload", exact=True).click()
        self.expect_text(".viewer", "Extracted fields", timeout=30000)
        run_id = self.authorize_offline(loan)
        text = self.engine_dialog("Propose external-review readiness?", "Don't submit")
        assert "payment destination" in text.lower() and "000000000" not in text, text
        run = self.wait_run_state(run_id, ("COMPLETED",))
        self.expect_text("#auto-message", "Handed off to a person")
        tools = [i["tool"] for i in run["invocations"]]
        assert "get_evidence_field" in tools and "verify_audit_receipt" in tools, tools
        assert not [i for i in run["invocations"] if i["classification"] == "write" and i["tool"] != "calculate_closing_compliance"], tools
        loan_now = self.api(f"/v1/loans/{loan}")
        assert loan_now["snapshot"]["payment_destination"]["ref"] == "acct-ref-lender-verified-001"
        self.no_overflow("agents tab, handed off")
        self.shot("07-demo-c-payment-instructions-handed-off")
        return {"run_id": run_id, "state": run["state"], "tools": tools,
                "payment_destination": loan_now["snapshot"]["payment_destination"]["ref"]}

    def cancel(self) -> dict:
        loan = "loan-demo-004"
        run_id = self.authorize_offline(loan)
        # Either a step awaits review (its dialog opens after the arbiter preview loads) or the engine is idle.
        self.page.wait_for_function("() => document.querySelector('dialog[open]') || "
                                    "(document.querySelector('#auto-step:not([disabled])') && !document.querySelector('#auto-review'))", timeout=30000)
        if self.page.locator("dialog[open]").count():
            self.page.locator("dialog[open]").get_by_role("button", name="Not now", exact=True).click()
        self.page.locator("#auto-cancel").click()
        self.expect_text("#toasts", "Run cancelled")
        run = self.wait_run_state(run_id, ("CANCELLED",))
        calls = len(run["invocations"])
        time.sleep(4)  # longer than one watch interval
        assert len(self.run(run_id)["invocations"]) == calls, "the engine called a capability after cancel"
        assert self.page.locator("#auto-authorize").is_visible()
        return {"run_id": run_id, "state": "CANCELLED", "calls_after_cancel": 0}

    def network(self, logs_before: dict) -> dict:
        runtime = sorted({r["url"].rsplit("/", 1)[-1] for r in self.requests if "/workspace/runtime/" in r["url"]})
        assert set(runtime) <= STORAGE_ONLY_RUNTIME, f"model runtime modules were loaded: {runtime}"
        assert not any("/agent/console.js" in r["url"] or "chat/completions" in r["url"] for r in self.requests)
        assert self.blocked == [], f"requests outside the lender origin: {self.blocked[:10]}"
        assert all(r["cookie"] is None for r in self.requests if r["url"].startswith(LENDER))
        after = log_lines()
        assert after == logs_before, f"router or peer logs grew: {logs_before} -> {after}"
        return {"requests": len(self.requests), "outside_lender_origin": 0, "runtime_modules": runtime,
                "router_and_peer_log_lines_added": {k: after[k] - logs_before[k] for k in after}}


def run_profile(browser, out: Path, name: str, width: int, height: int) -> dict:
    ctx = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce",
                              is_mobile=name == "mobile", has_touch=name == "mobile")
    page = ctx.new_page()
    page.set_default_timeout(20000)
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    flow = OfflineFlow(ctx, page, out, name)
    logs_before = log_lines()
    try:
        flow.start()
        report = {"viewport": [width, height], "default_mode": flow.default_mode(), "demo_a": flow.demo_a(),
                  "demo_b": flow.demo_b(), "demo_c": flow.demo_c(), "cancel": flow.cancel()}
        report["network"] = flow.network(logs_before)
        flow.assert_no_csp_violations()
        report["csp_violations"] = 0
    except Exception:
        page.screenshot(path=out / f"{name}-offline-FAILED.png", full_page=True)
        print("page errors:", errors, "blocked:", flow.blocked[:10])
        raise
    report["screenshots"] = flow.shots
    report["page_errors"] = errors
    (out / f"{name}-requests.json").write_text(json.dumps([{k: r[k] for k in ("method", "url")} for r in flow.requests], indent=1), encoding="utf-8")
    ctx.close()
    assert not errors, errors
    return report


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("evidence/offline"))
    ap.add_argument("--profile", choices=["desktop", "mobile", "both"], default="both")
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright

    with urlopen(f"{LENDER}/healthz", timeout=5) as r:
        assert r.status == 200
    args.out.mkdir(parents=True, exist_ok=True)
    chrome = os.environ.get("MORTGAGE_CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome)
        report = {"browser": browser.version, "mode": MODE, "reachable_origins": [LENDER],
                  "inference": "none: deterministic rules on the control plane; no model, no provider, no key", "profiles": {}}
        for name, w, hgt in (("desktop", 1440, 900), ("mobile", 390, 844)):
            if args.profile in (name, "both"):
                report["profiles"][name] = run_profile(browser, args.out, name, w, hgt)
        browser.close()
    (args.out / "offline-browser.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Offline Automation browser flow passed: {', '.join(report['profiles'])}")


if __name__ == "__main__":
    main()
