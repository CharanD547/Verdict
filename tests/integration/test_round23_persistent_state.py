"""Round 23 — persistent data acceptance for an upgraded database.

A candidate is only usable if the database the accepted backend already wrote keeps working: organizations,
members and sessions, immutable loan versions, artifact processing states, proposals and decisions, counterparty
submissions, the audit chain — and a disclosure hold the previous release persisted, which this release now derives.

The upgrade path is exercised the way it happens: the previous release's persisted row is written, the migration
record for the normalisation is removed, and a fresh process (new engine, new app, same file) opens the database.
"""

from __future__ import annotations

import base64
import json

from fastapi.testclient import TestClient
from sqlalchemy import text

from mortgage.api.app import create_app
from mortgage.db import Database, all_rows, one
from mortgage.services.loans import disclosure_gate, unresolved_disclosure
from tests.integration.test_round13_disclosure_recovery import (CD_FIXTURE, DISCLOSURE_HOLD, SAMPLE, accept, ok,
                                                                prepare)
from tests.integration.test_scenarios import correction_ops


class Legacy:
    """A workspace that has been through the accepted flows and is now reopened by this release."""

    def __init__(self, client, db, settings, closer, approver, insurer, loan_id, task_id, submission, tenant):
        self.client, self.db, self.settings = client, db, settings
        self.closer, self.approver, self.insurer = closer, approver, insurer
        self.loan_id, self.task_id, self.submission, self.tenant = loan_id, task_id, submission, tenant

    def loan(self) -> dict:
        return ok(self.client.get(f"/v1/loans/{self.loan_id}", headers=self.closer))


def build(tmp_path) -> Legacy:
    """Every persistent record the accepted backend can write, in one workspace."""
    case, settings, db = prepare(tmp_path)
    from tests.integration.test_round21_disclosure_authority import add_member, document, upload
    from mortgage.worker.main import Worker

    case.upload((SAMPLE / "closing_disclosure.json").read_bytes())
    Worker(db, settings, worker_id="round23").run_until_idle()
    ok(case.evaluate())
    approver = add_member(case, "approver", "approver")
    loan = case.loan()
    ops = correction_ops(ok(case.client.get(f"/v1/evaluations/{loan['latest_evaluation_id']}", headers=case.closer)))
    proposal = ok(case.client.post(f"/v1/loans/{case.loan_id}/proposals", headers={**case.closer, "Idempotency-Key": "r23-proposal"},
                                   json={"action_type": "CORRECTION", "expected_version": loan["version"], "ops": ops,
                                         "reason": "round 23"}), 201)
    ok(case.client.post(f"/v1/proposals/{proposal['proposal_id']}/decisions", headers={**approver, "Idempotency-Key": "r23-decide"},
                        json={"decision": "APPROVE", "expected_version": proposal["expected_version"],
                              "intent_hash": proposal["intent_hash"], "reason_code": "VERIFIED_CORRECTION"}))
    # A counterparty request and its server-recorded submission.
    invitation = ok(case.client.post(f"/v1/loans/{case.loan_id}/counterparty-invitations",
                                     headers={**case.closer, "Idempotency-Key": "r23-invite"},
                                     json={"kind": "TITLE_FEE_REVISION", "display_name": "Synthetic Title", "fee_key": "title_settlement_fee",
                                           "expires_in_seconds": 3600}), 201)
    peer = accept(case.client, invitation)
    submission = ok(case.client.post(f"/v1/tasks/{invitation['task_id']}/submissions", headers=peer,
                                    json={"fields": {"fee_key": "title_settlement_fee", "amount_minor": 80000}}), 201)
    # An upload the accepted release refused: it used to leave a persisted hold behind.
    upload(case, document(loan_ref="SYN-SOMEBODY-ELSE"), filename="wrong-loan")
    Worker(db, settings, worker_id="round23").run_until_idle()
    return Legacy(case.client, db, settings, case.closer, approver, peer, case.loan_id, invitation["task_id"],
                  submission, case.tenant_id)


def reopen(legacy: Legacy) -> tuple[TestClient, Database]:
    """A new process: new engine, new application, same database file."""
    legacy.db.engine.dispose()
    db = Database(legacy.settings.database_url)
    db.migrate()
    return TestClient(create_app(legacy.settings, db), base_url="http://127.0.0.1"), db


def test_every_record_survives_a_restart_and_still_answers(tmp_path):
    legacy = build(tmp_path)
    try:
        before = legacy.loan()
        client, db = reopen(legacy)
        try:
            with db.read() as conn:
                counts = {t: one(conn, f"SELECT COUNT(*) AS n FROM {t} WHERE tenant_id = :t", t=legacy.tenant)["n"]
                          for t in ("membership", "loan", "loan_version", "artifact", "artifact_processing",
                                    "proposal", "decision", "task", "task_submission", "audit_event")}
            assert counts["loan_version"] >= 4 and counts["artifact"] >= 2 and counts["decision"] == 1
            assert counts["task_submission"] == 1 and counts["audit_event"] > 0

            # The same session cookie authenticates against the new process.
            after = ok(client.get(f"/v1/loans/{legacy.loan_id}", headers=legacy.closer))
            assert (after["version"], after["snapshot_hash"], after["state_digest"]) == \
                   (before["version"], before["snapshot_hash"], before["state_digest"])
            assert after["release_allowed"] is False
            ok(client.get("/v1/organization", headers=legacy.closer))

            receipt = ok(client.get(legacy.submission["receipt_url"], headers=legacy.insurer))
            assert receipt["submission_id"] == legacy.submission["submission_id"]
            assert receipt["state"] == "VALIDATED" and receipt.get("applied_to_version") is None

            audit = ok(client.get(f"/v1/loans/{legacy.loan_id}/audit/verify", headers=legacy.closer))
            with db.read() as conn:
                loan_events = one(conn, "SELECT COUNT(*) AS n FROM audit_event WHERE tenant_id = :t AND loan_id = :l",
                                  t=legacy.tenant, l=legacy.loan_id)["n"]
            assert audit["valid"] is True and audit["checked"] == loan_events, "the whole loan chain verifies once"
        finally:
            db.engine.dispose()
    finally:
        legacy.db.engine.dispose()


def test_an_upgraded_database_normalises_a_persisted_hold_and_keeps_its_records(tmp_path):
    legacy = build(tmp_path)
    try:
        with legacy.db.tx() as conn:
            conn.execute(text("""UPDATE loan SET readiness = 'HELD', readiness_reason = :r
                                  WHERE tenant_id = :t AND loan_id = :l"""),
                         {"r": DISCLOSURE_HOLD, "t": legacy.tenant, "l": legacy.loan_id})
            conn.execute(text("DELETE FROM schema_migrations WHERE version LIKE '0015%'"))
            versions = one(conn, "SELECT COUNT(*) AS n FROM loan_version WHERE tenant_id = :t", t=legacy.tenant)["n"]

        client, db = reopen(legacy)
        try:
            with db.read() as conn:
                # The upgrade keeps every immutable record and adds only the normalisation.
                assert one(conn, "SELECT COUNT(*) AS n FROM loan_version WHERE tenant_id = :t", t=legacy.tenant)["n"] == versions
                row = one(conn, "SELECT readiness, readiness_reason FROM loan WHERE tenant_id = :t AND loan_id = :l",
                          t=legacy.tenant, l=legacy.loan_id)
                assert row["readiness_reason"] != DISCLOSURE_HOLD
                assert unresolved_disclosure(conn, legacy.tenant, legacy.loan_id) is False
                assert disclosure_gate(conn, legacy.tenant, legacy.loan_id)["hold"] is False
                assert all_rows(conn, "SELECT version FROM schema_migrations WHERE version LIKE '0015%'")

            view = ok(client.get(f"/v1/loans/{legacy.loan_id}", headers=legacy.closer))
            assert view["readiness_reason"] != DISCLOSURE_HOLD
            assert view["workflow"]["stage"] != "DISCLOSURE_PROCESSING_OR_REVIEW"
            assert view["workflow"]["disclosure_state"] == "REJECTED", "the refusal is still reported"
            assert view["workflow"]["disclosure_reasons"]
            assert ok(client.get("/v1/approvals", headers=legacy.closer))["items"], "approvals still read"
            assert ok(client.get(f"/v1/tasks/{legacy.task_id}", headers=legacy.closer))["submissions"][0]["state"] == "VALIDATED"
            assert ok(client.get(f"/v1/loans/{legacy.loan_id}/audit/verify", headers=legacy.closer))["valid"] is True
        finally:
            db.engine.dispose()
    finally:
        legacy.db.engine.dispose()
