#!/usr/bin/env python3
"""Round 2 evidence: count the SQL statements each proposal request issues.

Runs the real HTTP API + worker on a fresh temporary database, uploads the
scenario A closing disclosure (which creates field_evidence rows), then records
statement counts for proposal workloads of 1, 10 and 50 field-referencing ops.

Usage: uv run python tools/measure_field_lookup.py --out evidence/round2/baseline.json
"""

from __future__ import annotations

import argparse
import base64
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, Callable

from fastapi.testclient import TestClient
from sqlalchemy import event

from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings
from mortgage.seed import seed_run
from mortgage.worker.main import Worker

FIX = ROOT / "fixtures" / "synthetic"
CLOSER = {"Authorization": "Bearer demo:closer-ana"}
APPROVER = {"Authorization": "Bearer demo:approver-ben"}
OTHER = {"Authorization": "Bearer demo:other-closer"}


def run(out_path: Path) -> None:
    report: dict[str, Any] = {"workloads": {}}
    with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        work = Path(tmp)
        settings = Settings(f"sqlite:///{work / 'measure.db'}", work / "artifacts", True, b"measure-secret",
                            rate_limit_per_minute=100_000)
        db = Database(settings.database_url)
        client = TestClient(create_app(settings, db))
        seed_run(db, settings, "default")
        worker = Worker(db, settings, worker_id="measure-worker")

        statements: list[str] = []
        counting = {"on": False}

        @event.listens_for(db.engine, "before_cursor_execute")
        def _record(conn, cursor, statement, parameters, context, executemany):  # noqa: ANN001
            if counting["on"]:
                statements.append(" ".join(statement.split()))

        def measure(call: Callable[[], Any]) -> tuple[Any, dict[str, Any]]:
            statements.clear()
            counting["on"] = True
            try:
                result = call()
            finally:
                counting["on"] = False
            lookups = [s for s in statements if "FROM field_evidence" in s]
            return result, {"statements": len(statements), "field_evidence_selects": len(lookups),
                            "lookup_sql": lookups[0][:120] if lookups else None}

        data = (FIX / "scenario_a" / "closing_disclosure.json").read_bytes()
        r = client.post("/v1/loans/loan-demo-001/artifacts", headers=CLOSER, json={
            "kind": "closing_disclosure", "mime": "application/json", "filename": "closing_disclosure.json",
            "content_base64": base64.b64encode(data).decode()})
        assert r.status_code == 202, r.text
        artifact_id = r.json()["artifact_id"]
        worker.run_until_idle()

        evidence = client.get(f"/v1/artifacts/{artifact_id}/evidence", headers=CLOSER).json()
        report["evidence_summary"] = {"processing": evidence["processing"], "fields": len(evidence["fields"]),
                                      "integrities": sorted({f["taint"]["integrity"] for f in evidence["fields"]})}
        field_ids = [f["field_id"] for f in evidence["fields"]]
        report["field_ids"] = len(field_ids)
        assert len(field_ids) >= 50, report["evidence_summary"]

        def proposal(ids: list[str], who: dict[str, str] = CLOSER) -> Any:
            ops = [{"op": "set_payment_destination", "source_field_id": fid} for fid in ids]
            return client.post("/v1/loans/loan-demo-001/proposals", headers=who, json={
                "action_type": "CORRECTION", "expected_version": 2, "ops": ops, "reason": "round-2 measurement"})

        # The API caps one request at 20 ops, so that is the maximum valid operation count.
        for n in (1, 10, 20):
            res, stats = measure(lambda n=n: proposal(field_ids[:n]))
            assert res.status_code == 403, res.text  # the payment sink is prohibited in this MVP
            report["workloads"][f"blocked_{n}_ops"] = {"status": res.status_code, **stats}

        totals = {"statements": 0, "field_evidence_selects": 0}
        for start in range(0, 50, 10):
            res, stats = measure(lambda start=start: proposal(field_ids[start:start + 10]))
            assert res.status_code == 403, res.text
            totals["statements"] += stats["statements"]
            totals["field_evidence_selects"] += stats["field_evidence_selects"]
        report["workloads"]["blocked_50_ops_over_5_requests"] = totals

        res, stats = measure(lambda: proposal([field_ids[0], field_ids[0]]))
        assert res.status_code == 403, res.text
        report["workloads"]["duplicate_field_refs"] = {"status": res.status_code, **stats}

        res, stats = measure(lambda: proposal(field_ids[:10], who=OTHER))
        assert res.status_code == 404, res.text
        report["workloads"]["unauthorized_10_ops"] = {"status": res.status_code, **stats}

        # An allowed correction whose two ops carry field references: the decision re-checks the same
        # intent, so this measures the repeated lookup (create once, decide once) end to end.
        loan = client.get("/v1/loans/loan-demo-001", headers=CLOSER).json()
        evaluation = client.get(f"/v1/evaluations/{loan['latest_evaluation_id']}", headers=CLOSER).json()
        computed = evaluation["computed"]
        ops = [{"op": "set_cure_credit", "amount_minor": computed["required_cure_minor"],
                "source_field_id": field_ids[0]},
               {"op": "set_disclosed_terms", "apr_pct": computed["apr_pct"],
                "finance_charge_minor": computed["finance_charge_minor"],
                "amount_financed_minor": computed["amount_financed_minor"], "source_field_id": field_ids[1]}]
        res, stats = measure(lambda: client.post("/v1/loans/loan-demo-001/proposals", headers=CLOSER, json={
            "action_type": "CORRECTION", "expected_version": 2, "ops": ops, "reason": "round-2 measurement"}))
        assert res.status_code == 201, res.text
        proposal_body = res.json()
        report["workloads"]["field_refs_correction_create"] = {"status": res.status_code, **stats}
        res, stats = measure(lambda: client.post(f"/v1/proposals/{proposal_body['proposal_id']}/decisions",
                                                 headers={**APPROVER, "Idempotency-Key": "measure-1"},
                                                 json={"decision": "APPROVE", "expected_version": 2,
                                                       "intent_hash": proposal_body["intent_hash"],
                                                       "reason_code": "VERIFIED_CORRECTION"}))
        assert res.status_code == 200, res.text
        report["workloads"]["field_refs_correction_decide"] = {"status": res.status_code, **stats}

        report["database"] = "sqlite (temporary)"
        report["note"] = ("Statement counts include BEGIN/COMMIT and every SQL statement the request issues; "
                          "field_evidence_selects counts only the field lookup queries.")
        db.engine.dispose()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["workloads"], indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="evidence/round2/measurement.json")
    args = parser.parse_args()
    run(ROOT / args.out if not Path(args.out).is_absolute() else Path(args.out))
