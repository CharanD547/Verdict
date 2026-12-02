#!/usr/bin/env python3
"""Run all flagship scenarios against a fresh local database through the real HTTP API
and worker, record ACTUAL observed values, export audit chains, and verify them with the
independent verifier.

Usage: uv run python tools/run_scenarios.py [--out evidence]
Outputs: <out>/scenario-report.json, <out>/audit-<loan>.json, <out>/api-examples.json
"""

from __future__ import annotations

import argparse
import base64
import json
import platform
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from mortgage.api.app import create_app
from mortgage.arbiter.engine import evaluate
from mortgage.db import ROOT, Database, Settings
from mortgage.seed import seed_run
from mortgage.worker.main import Worker

FIX = ROOT / "fixtures" / "synthetic"
H = lambda pid: {"Authorization": f"Bearer demo:{pid}"}  # noqa: E731
CLOSER, APPROVER, AUDITOR, INSURER, TITLE = H("closer-ana"), H("approver-ben"), H("auditor-dee"), H("insurer-ivy"), H("title-tom")


class Run:
    def __init__(self, workdir: Path) -> None:
        self.settings = Settings(f"sqlite:///{workdir / 'run.db'}", workdir / "artifacts", True, b"scenario-run", rate_limit_per_minute=100000)
        self.db = Database(self.settings.database_url)
        self.c = TestClient(create_app(self.settings, self.db))
        seed_run(self.db, self.settings, "default")
        self.worker = Worker(self.db, self.settings, worker_id="scenario-worker")
        self.examples: dict[str, object] = {}
        self.checks: list[dict[str, object]] = []

    def call(self, method, path, who, expect, example=None, **kw):
        r = self.c.request(method, path, headers=who | kw.pop("headers", {}), **kw)
        if r.status_code != expect:
            raise SystemExit(f"{method} {path} → {r.status_code} (expected {expect}): {r.text}")
        body = r.json()
        if example:
            self.examples[example] = {"request": {"method": method, "path": path, "body": kw.get("json")}, "status": r.status_code, "response": body}
        return body

    def check(self, scenario, name, expected, actual):
        self.checks.append({"scenario": scenario, "assertion": name, "expected": expected, "actual": actual, "pass": expected == actual})

    def loan(self, lid):
        return self.call("GET", f"/v1/loans/{lid}", CLOSER, 200)

    def upload(self, lid, fixture, kind):
        data = (FIX / fixture).read_bytes()
        return self.call("POST", f"/v1/loans/{lid}/artifacts", CLOSER, 202, json={
            "kind": kind, "mime": "application/json", "filename": Path(fixture).name, "content_base64": base64.b64encode(data).decode()})

    def decide(self, prop, decision, key, reason):
        return self.call("POST", f"/v1/proposals/{prop['proposal_id']}/decisions", APPROVER, 200, example=f"decision_{decision.lower()}",
                         headers={"Idempotency-Key": key}, json={"decision": decision, "expected_version": prop["expected_version"],
                                                                 "intent_hash": prop["intent_hash"], "reason_code": reason})


def scenario_a(r: Run) -> None:
    L = "loan-demo-001"
    r.upload(L, "scenario_a/closing_disclosure.json", "closing_disclosure")
    r.worker.run_until_idle()
    loan = r.loan(L)
    ev = r.call("GET", f"/v1/evaluations/{loan['latest_evaluation_id']}", CLOSER, 200, example="evaluation_scenario_a")
    f = {x["rule_id"]: x for x in ev["findings"]}
    r.check("A", "loan version after CD import", 2, ev["loan_version"])
    r.check("A", "status", "HELD", ev["status"])
    r.check("A", "trid_cure_minor (495+120)", 61500, ev["amounts"]["trid_cure_minor"])
    r.check("A", "TRID_ZERO amount", 49500, f["TRID_ZERO"]["amount_minor"])
    r.check("A", "TRID_TEN excess", 12000, f["TRID_TEN"]["amount_minor"])
    r.check("A", "finance_charge_understatement_minor", 49500, ev["amounts"]["finance_charge_understatement_minor"])
    r.check("A", "APR original/computed/delta", ["7.1163", "7.1288", "0.0125"], [ev["apr"]["original_pct"], ev["apr"]["computed_pct"], ev["apr"]["delta_pp"]])
    r.check("A", "APR regular check", "PASS", ev["apr"]["regular_check"])
    c = ev["computed"]
    ops = [{"op": "set_cure_credit", "amount_minor": c["required_cure_minor"]},
           {"op": "set_disclosed_terms", "apr_pct": c["apr_pct"], "finance_charge_minor": c["finance_charge_minor"], "amount_financed_minor": c["amount_financed_minor"]}]
    rej = r.call("POST", f"/v1/loans/{L}/proposals", CLOSER, 201, json={"action_type": "CORRECTION", "expected_version": 2, "ops": ops})
    r.decide(rej, "REJECT", "a-reject", "EVIDENCE_INSUFFICIENT")
    r.check("A", "reject preserves baseline cure credit", 0, r.loan(L)["snapshot"]["cure_credit_minor"])
    prop = r.call("POST", f"/v1/loans/{L}/proposals", CLOSER, 201, example="proposal_scenario_a",
                  json={"action_type": "CORRECTION", "expected_version": 2, "ops": ops, "reason": "Cure tolerance excess; correct disclosed terms"})
    r.check("A", "pending keeps committed values", [2, 0], [r.loan(L)["version"], r.loan(L)["snapshot"]["cure_credit_minor"]])
    res = r.decide(prop, "APPROVE", "demo-review-001", "VERIFIED_CORRECTION")
    r.check("A", "approval writes version 3", 3, res["loan_version"])
    r.worker.run_until_idle()
    v3 = r.loan(L)
    r.check("A", "readiness after recalculation", "REVIEW_READY", v3["readiness"])
    r.check("A", "versions retained", [1, 2, 3], [v["version"] for v in v3["versions"]])
    r.check("A", "release_allowed", False, v3["release_allowed"])


def scenario_b(r: Run) -> None:
    L = "loan-demo-002"
    ev = r.call("POST", f"/v1/loans/{L}/evaluations", CLOSER, 200, json={"expected_version": 1})
    f = {x["rule_id"]: x for x in ev["findings"]}
    r.check("B", "held on roof/binder exception", ["HELD", "FAIL"], [ev["status"], f["HAZARD_INSURANCE"]["status"]])
    r.check("B", "DTI 40.00 → 43.43", ["40.00", "43.43"], [f["DTI_SENSITIVITY"]["intermediates"]["dti_before_pct"], f["DTI_SENSITIVITY"]["intermediates"]["dti_after_pct"]])
    r.check("B", "DTI is review-only (non-blocking)", [False, "REVIEW"], [f["DTI_SENSITIVITY"]["blocking"], f["DTI_SENSITIVITY"]["severity"]])
    task = r.call("POST", f"/v1/loans/{L}/tasks", CLOSER, 201, example="task_create",
                  json={"kind": "INSURANCE_BINDER", "assignee_principal_id": "insurer-ivy", "finding_id": f["HAZARD_INSURANCE"]["finding_id"]})
    sub = r.call("POST", f"/v1/tasks/{task['task_id']}/submissions", INSURER, 201, example="task_submission", json={"fields": {
        "binder_status": "BOUND", "coverage_amount_minor": 42000000, "annual_premium_minor": 438000, "effective_date": "2026-12-10", "open_exception": None}})
    r.check("B", "binder validated; committed state unchanged", ["VALIDATED", False], [sub["state"], sub["committed_state_changed"]])
    r.worker.run_until_idle()
    loan = r.loan(L)
    r.check("B", "re-evaluated readiness", "REVIEW_READY", loan["readiness"])


def scenario_c(r: Run) -> None:
    L = "loan-demo-003"
    art = r.upload(L, "scenario_c/title_notice.json", "title_notice")
    r.worker.run_until_idle()
    evd = r.call("GET", f"/v1/artifacts/{art['artifact_id']}/evidence", CLOSER, 200, example="artifact_evidence_scenario_c")
    acct = next(x for x in evd["fields"] if x["source_region"]["json_pointer"] == "/payment_instructions/account_number")
    r.call("POST", f"/v1/loans/{L}/evaluations", CLOSER, 200, json={"expected_version": 1})
    blocked = r.call("POST", f"/v1/loans/{L}/proposals", CLOSER, 403, example="policy_blocked_scenario_c", json={
        "action_type": "CHANGE_PAYMENT_DESTINATION", "expected_version": 1, "ops": [{"op": "set_payment_destination", "source_field_id": acct["field_id"]}]})
    r.check("C", "outcome", "BLOCKED", blocked["details"]["outcome"])
    r.check("C", "tainted sink reason present", True, "TAINTED_SOURCE_TO_PAYMENT_DESTINATION_SINK" in blocked["details"]["reasons"])
    r.check("C", "payment adapter calls", 0, r.worker.adapters["payment"].calls)
    r.check("C", "loan unchanged", 1, r.loan(L)["version"])


def regression(r: Run) -> None:
    L = "loan-demo-004"
    task = r.call("POST", f"/v1/loans/{L}/tasks", CLOSER, 201, json={"kind": "TITLE_FEE_REVISION", "assignee_principal_id": "title-tom"})
    sub = r.call("POST", f"/v1/tasks/{task['task_id']}/submissions", TITLE, 201, json={"fields": {"fee_key": "title_settlement_fee", "amount_minor": 80000}})
    r.worker.run_until_idle()
    fee = lambda: next(x["amount_minor"] for x in r.loan(L)["snapshot"]["disclosures"]["cd"]["fees"] if x["fee_key"] == "title_settlement_fee")  # noqa: E731
    op = [{"op": "set_fee_amount", "disclosure": "cd", "fee_key": "title_settlement_fee", "amount_minor": 80000, "source_submission_id": sub["submission_id"]}]
    p1 = r.call("POST", f"/v1/loans/{L}/proposals", CLOSER, 201, json={"action_type": "CORRECTION", "expected_version": r.loan(L)["version"], "ops": op})
    r.check("R", "delta", -46100, p1["preview"]["changes"][0]["delta_minor"])
    r.check("R", "pending", 126100, fee())
    r.decide(p1, "REJECT", "r-rej", "EVIDENCE_INSUFFICIENT")
    r.check("R", "rejected", 126100, fee())
    p2 = r.call("POST", f"/v1/loans/{L}/proposals", CLOSER, 201, json={"action_type": "CORRECTION", "expected_version": r.loan(L)["version"], "ops": op})
    r.decide(p2, "APPROVE", "r-app", "VERIFIED_CORRECTION")
    r.check("R", "approved", 80000, fee())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "evidence"))
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="mortgage-scenarios-") as workdir:
        run = Run(Path(workdir))
        try:
            return record_scenarios(run, out)
        finally:
            run.db.engine.dispose()


def record_scenarios(r: Run, out: Path) -> int:
    timings = {}
    for name, fn in (("A", scenario_a), ("B", scenario_b), ("C", scenario_c), ("REGRESSION", regression)):
        t = time.perf_counter()
        fn(r)
        timings[name] = round((time.perf_counter() - t) * 1000, 1)
    verification = {}
    for lid in ("loan-demo-001", "loan-demo-002", "loan-demo-003", "loan-demo-004"):
        chain = r.call("GET", f"/v1/loans/{lid}/audit?limit=500", AUDITOR, 200)
        path = out / f"audit-{lid}.json"
        path.write_text(json.dumps(chain, indent=2) + "\n")
        proc = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "verify_audit.py"), str(path)], capture_output=True, text=True)
        verification[lid] = {"exit_code": proc.returncode, "output": proc.stdout.strip(), "events": len(chain["items"])}
    # Fixture-read latency on localhost (not an SLA).
    samples = []
    for _ in range(200):
        t = time.perf_counter()
        r.c.get("/v1/loans/loan-demo-001", headers=CLOSER)
        samples.append((time.perf_counter() - t) * 1000)
    samples.sort()
    snapshot = json.loads((FIX / "scenario_a" / "loan.json").read_text(encoding="utf-8"))
    snapshot["disclosures"]["cd"] = json.loads(
        (FIX / "scenario_a" / "closing_disclosure.json").read_text(encoding="utf-8"))["closing_disclosure"]
    policy = json.loads((ROOT / "fixtures" / "policy" / "demo-fixed-v1.json").read_text(encoding="utf-8"))
    for _ in range(20):
        evaluate(snapshot, policy, "2026-12-08")
    arbiter_samples = []
    for _ in range(1000):
        t = time.perf_counter()
        evaluate(snapshot, policy, "2026-12-08")
        arbiter_samples.append((time.perf_counter() - t) * 1000)
    arbiter_samples.sort()
    report = {
        "notice": "Synthetic data only. Observed results from this run; not a compliance certification.",
        "environment": {"python": platform.python_version(), "platform": platform.platform(), "machine": platform.machine(), "database": "sqlite (local)"},
        "scenario_ms": timings,
        "api_get_loan_ms": {"runs": len(samples), "p50": round(samples[100], 2), "p95": round(samples[190], 2)},
        "pure_arbiter_ms": {"fixture": "scenario_a", "runs": 1000, "warmup": 20,
                            "p50": round(arbiter_samples[500], 3), "p95": round(arbiter_samples[950], 3)},
        "assertions": r.checks,
        "all_passed": all(c["pass"] for c in r.checks),
        "independent_chain_verification": verification,
    }
    (out / "scenario-report.json").write_text(json.dumps(report, indent=2) + "\n")
    (out / "api-examples.json").write_text(json.dumps(r.examples, indent=2) + "\n")
    failed = [c for c in r.checks if not c["pass"]]
    print(f"{len(r.checks) - len(failed)}/{len(r.checks)} assertions passed; chains: " +
          ", ".join(f"{k}={'VALID' if v['exit_code'] == 0 else 'INVALID'}" for k, v in verification.items()))
    return 0 if not failed and all(v["exit_code"] == 0 for v in verification.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
