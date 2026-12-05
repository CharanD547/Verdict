"""Round 23 — open a database written by the *accepted* backend with this candidate.

The seed step runs in a child process with `PYTHONPATH` pointing at the accepted tree, so the database really is
the previous release's output: seeded demo loans, an applied closing disclosure, an evaluation, a refused upload
and the disclosure hold that release persisted. This process then upgrades and reads that same file.

    uv run python tools/round23_legacy_db_check.py --canonical ../Verdict --report evidence/round23-legacy-db.json
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

SEED = r'''
import base64, json, sys
from pathlib import Path
root, workspace = Path(sys.argv[1]), Path(sys.argv[2])
sys.path.insert(0, str(root / "src"))
from fastapi.testclient import TestClient
from mortgage.api.app import create_app
from mortgage.db import Database, Settings
from mortgage.seed import seed_run
from mortgage.worker.main import Worker

settings = Settings(f"sqlite:///{workspace / 'legacy.db'}", workspace / "artifacts", True, b"legacy-seed")
db = Database(settings.database_url)
app = create_app(settings, db)
seed_run(db, settings, "default")
fixture = (root / "fixtures" / "synthetic" / "scenario_a").resolve()
closer = {"Authorization": "Bearer demo:closer-ana"}


def ok(response, status=200):
    assert response.status_code == status, (response.status_code, response.text)
    return response.json()


with TestClient(app) as client:
    def upload(payload: bytes) -> dict:
        return ok(client.post("/v1/loans/loan-demo-001/artifacts", headers=closer, json={
            "kind": "closing_disclosure", "mime": "application/json", "filename": "legacy",
            "content_base64": base64.b64encode(payload).decode()}), 202)
    upload((fixture / "closing_disclosure.json").read_bytes())
    Worker(db, settings, worker_id="legacy").run_until_idle()
    evaluation = ok(client.post("/v1/loans/loan-demo-001/evaluations", headers=closer, json={"expected_version": 2}))
    bad = json.loads((fixture / "closing_disclosure.json").read_text(encoding="utf-8"))
    bad["loan_external_ref"] = "SYN-SOMEBODY-ELSE"
    upload(json.dumps(bad).encode())
    Worker(db, settings, worker_id="legacy").run_until_idle()
    loan = ok(client.get("/v1/loans/loan-demo-001", headers=closer))
print(json.dumps({"version": loan["version"], "snapshot_hash": loan["snapshot_hash"], "readiness": loan["readiness"],
                  "readiness_reason": loan["readiness_reason"], "evaluation_id": evaluation["evaluation_id"]}))
'''


def seed_with_accepted_backend(canonical: Path, workspace: Path) -> dict:
    script = workspace / "seed.py"
    script.write_text(SEED, encoding="utf-8")
    env = {**os.environ, "PYTHONPATH": str(canonical / "src")}
    result = subprocess.run([sys.executable, "-I", str(script), str(canonical), str(workspace)],
                            capture_output=True, text=True, env=env, timeout=300)
    if result.returncode != 0:
        raise SystemExit(f"seeding with the accepted backend failed:\n{result.stdout[-2000:]}\n{result.stderr[-2000:]}")
    return json.loads(result.stdout.strip().splitlines()[-1])


def verify(workspace: Path, before: dict) -> dict:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
    from fastapi.testclient import TestClient

    from mortgage.api.app import create_app
    from mortgage.db import Database, Settings, all_rows, one
    from mortgage.services import audit
    from mortgage.services.loans import disclosure_gate

    settings = Settings(f"sqlite:///{workspace / 'legacy.db'}", workspace / "artifacts", True, b"legacy-verify")
    db = Database(settings.database_url)
    applied = db.migrate()
    checks: dict[str, object] = {"migrations_applied": applied}
    try:
        with TestClient(create_app(settings, db)) as client:
            closer = {"Authorization": "Bearer demo:closer-ana"}
            loan = client.get("/v1/loans/loan-demo-001", headers=closer)
            checks["api_ok"] = loan.status_code == 200
            body = loan.json()
        with db.read() as conn:
            tenant = "tenant-demo"
            states = [row["state"] for row in all_rows(
                conn, "SELECT p.state FROM artifact a JOIN artifact_processing p ON p.tenant_id = a.tenant_id "
                      "AND p.artifact_id = a.artifact_id WHERE a.tenant_id = :t AND a.loan_id = 'loan-demo-001'", t=tenant)]
            row = one(conn, "SELECT readiness, readiness_reason, current_version FROM loan WHERE tenant_id = :t AND loan_id = 'loan-demo-001'", t=tenant)
            checks.update({
                "artifact_states": sorted(states),
                "applied_and_refused_preserved": "APPLIED" in states and "REJECTED" in states,
                "loan_versions_intact": body["version"] == before["version"] and row["current_version"] == before["version"],
                "snapshot_unchanged": body["snapshot_hash"] == before["snapshot_hash"],
                "stored_hold_normalised": row["readiness_reason"] != "REQUIRED_DISCLOSURE_UNRESOLVED",
                "derived_gate_not_held": disclosure_gate(conn, tenant, "loan-demo-001")["hold"] is False,
                "readiness_reason_derived": body["readiness_reason"] != "REQUIRED_DISCLOSURE_UNRESOLVED",
                "audit_chain_valid": audit.verify_loan_chain(conn, tenant, "loan-demo-001")["valid"] is True,
                "evaluation_preserved": one(conn, "SELECT 1 AS x FROM evaluation WHERE tenant_id = :t AND evaluation_id = :e",
                                            t=tenant, e=before["evaluation_id"]) is not None,
                "release_allowed_false": body["release_allowed"] is False,
            })
    finally:
        db.engine.dispose()

    # Restart persistence: a second engine on the same file sees the same records.
    db2 = Database(settings.database_url)
    try:
        with db2.read() as conn:
            version = one(conn, "SELECT current_version FROM loan WHERE tenant_id = 'tenant-demo' AND loan_id = 'loan-demo-001'")["current_version"]
        checks["restart_persists"] = version == before["version"]
    finally:
        db2.engine.dispose()
    checks["legacy_readiness_reported"] = before["readiness_reason"]
    checks["all_checks_pass"] = all(value is True for key, value in checks.items()
                                    if key not in {"migrations_applied", "artifact_states", "legacy_readiness_reported"})
    return checks


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--canonical", type=Path, default=Path(__file__).resolve().parents[2] / "Verdict")
    parser.add_argument("--report", type=Path, default=None)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        workspace = Path(tmp)
        before = seed_with_accepted_backend(args.canonical, workspace)
        report = {"seed": before, **verify(workspace, before)}
    print(json.dumps(report, indent=2))
    if args.report:
        args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return 0 if report["all_checks_pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
