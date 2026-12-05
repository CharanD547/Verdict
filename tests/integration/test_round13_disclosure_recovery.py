"""Round 12/13 — one authoritative disclosure gate, and rejected-disclosure recovery (BE-01).

The regression: a rejected Closing Disclosure used to leave a previously valid loan held indefinitely,
because every path read the *newest upload* rather than the *document of record*. Re-uploading the
accepted document hit the duplicate path, so nothing could ever clear it.
"""

from __future__ import annotations

import base64
import json

from fastapi.testclient import TestClient

from mortgage import organizations
from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, all_rows, clock
from mortgage.services import accounts
from mortgage.worker.main import Worker

PASSPHRASE = "synthetic closing account"
ORIGIN = {"Origin": "http://127.0.0.1", "X-Verdict-Request": "1"}
SAMPLE = ROOT / "fixtures" / "synthetic" / "scenario_a"
LOAN_FIXTURE = json.loads((SAMPLE / "loan.json").read_bytes())
CD_FIXTURE = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())
REF = LOAN_FIXTURE["loan"]["external_ref"]


def ok(response, status=200):
    assert response.status_code == status, (response.status_code, response.text)
    return response.json()


def auth(identity, key=None):
    headers = {"Authorization": f"Bearer {identity['token']}"}
    if key is not None:
        headers["Idempotency-Key"] = key
    return headers


def browser_headers(client, response):
    ok(response)
    value = response.cookies[accounts.COOKIE]
    client.cookies.clear()
    return {**ORIGIN, "Cookie": f"{accounts.COOKIE}={value}"}


def accept(client, invite):
    return browser_headers(client, client.post("/v1/invitations/accept", headers=ORIGIN, json={
        "invitation_code": invite["invitation_code"], "passphrase": PASSPHRASE,
    }))


def terms():
    return {key: LOAN_FIXTURE["loan"][key] for key in ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}


DISCLOSURE_HOLD = "REQUIRED_DISCLOSURE_UNRESOLVED"


class Case:
    def __init__(self, client, db, closer, loan_id, tenant_id):
        self.client, self.db, self.closer, self.loan_id = client, db, closer, loan_id
        self.tenant_id = tenant_id

    def loan(self):
        return ok(self.client.get(f"/v1/loans/{self.loan_id}", headers=self.closer))

    def upload(self, data: bytes, *, filename="synthetic"):
        return ok(self.client.post(f"/v1/loans/{self.loan_id}/artifacts", headers=self.closer, json={
            "kind": "closing_disclosure", "mime": "application/json", "filename": filename,
            "content_base64": base64.b64encode(data).decode()}), 202)

    def evaluate(self, expect=200):
        version = self.loan()["version"]
        return self.client.post(f"/v1/loans/{self.loan_id}/evaluations", headers={**self.closer, "Idempotency-Key": f"eval-{version}"},
                                json={"expected_version": version})

    def evidence(self, artifact_id):
        return ok(self.client.get(f"/v1/artifacts/{artifact_id}/evidence", headers=self.closer))

    def audit_events(self, event_type):
        with self.db.read() as conn:
            return all_rows(conn, "SELECT event_type FROM audit_event WHERE tenant_id = :t AND loan_id = :l AND event_type = :e",
                            t=self.tenant_id, l=self.loan_id, e=event_type)


def prepare(tmp_path):
    """A workspace-mode case with an accepted Loan Estimate, ready to take a Closing Disclosure."""
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"disclosure-gate")
    db = Database(settings.database_url)
    client = TestClient(create_app(settings, db), base_url="http://127.0.0.1")
    client.__enter__()
    tenant = organizations.initialize(db, "Synthetic disclosure office")["tenant_id"]
    admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
    grant = ok(client.post("/v1/organization/invitations", headers=admin, json={
        "subject": "closer", "display_name": "Synthetic Closer", "role": "closer"}), 201)
    closer = accept(client, grant)
    loan = ok(client.post("/v1/loans", headers={**closer, "Idempotency-Key": "gate-loan"},
                          json={"external_ref": REF, "terms": terms()}), 201)
    ok(client.patch(f"/v1/loans/{loan['loan_id']}", headers={**closer, "Idempotency-Key": "gate-le"},
                    json={"expected_version": 1, "loan_estimate": LOAN_FIXTURE["disclosures"]["le"]}))
    return Case(client, db, closer, loan["loan_id"], tenant), settings, db


def accepted_closing_disclosure(case: Case, settings, db) -> dict:
    """Upload the valid CD and let the worker apply it."""
    artifact = case.upload((SAMPLE / "closing_disclosure.json").read_bytes())
    Worker(db, settings, worker_id="gate-worker").run_until_idle()
    assert case.evidence(artifact["artifact_id"])["processing"]["state"] == "APPLIED"
    ok(case.evaluate())
    return artifact


def test_in_flight_disclosure_holds_the_case(tmp_path):
    case, _, _ = prepare(tmp_path)
    try:
        case.upload((SAMPLE / "closing_disclosure.json").read_bytes())
        view = case.loan()
        assert view["readiness"] == "HELD", "a disclosure still being processed must hold the case"
        assert view["workflow"]["disclosure_state"] == "QUARANTINED"
        assert view["workflow"]["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW"
        blocked = case.evaluate()
        assert blocked.status_code == 409 and blocked.json()["code"] == "REQUIRED_DISCLOSURE_UNRESOLVED"
    finally:
        case.db.engine.dispose()


def test_rejected_disclosure_cannot_strand_an_accepted_loan(tmp_path):
    case, settings, db = prepare(tmp_path)
    try:
        accepted = accepted_closing_disclosure(case, settings, db)
        version, evaluation_id = case.loan()["version"], case.loan()["latest_evaluation_id"]
        assert evaluation_id

        wrong_loan = json.loads(json.dumps(CD_FIXTURE))
        wrong_loan["loan_external_ref"] = "SYN-SOMEBODY-ELSE"
        rejected = case.upload(json.dumps(wrong_loan).encode(), filename="wrong-loan")
        Worker(db, settings, worker_id="gate-worker").run_until_idle()
        processing = case.evidence(rejected["artifact_id"])["processing"]
        assert processing["state"] == "REJECTED" and "different loan" in processing["reason"]
        assert case.audit_events("artifact.rejected"), "the rejection is audited, not silently dropped"

        # The rejected upload is not a disclosure: the accepted document of record still governs the loan.
        view = case.loan()
        assert view["readiness_reason"] != DISCLOSURE_HOLD, "a rejected upload must not hold a loan that has a valid disclosure"
        assert view["workflow"]["stage"] != "DISCLOSURE_PROCESSING_OR_REVIEW"
        assert view["workflow"]["disclosure_state"] == "REJECTED"
        assert view["workflow"]["disclosure_reasons"], "the refusal reason reaches the client"
        assert view["latest_evaluation_id"] == evaluation_id and view["version"] == version
        assert case.evaluate().status_code == 200, "evaluation must not stay blocked by a rejected upload"

        # Resubmitting the accepted document is a duplicate; it must still leave the case usable.
        again = case.upload((SAMPLE / "closing_disclosure.json").read_bytes(), filename="accepted-again")
        assert again["duplicate"] and again["artifact_id"] == accepted["artifact_id"]
        assert case.loan()["readiness_reason"] != DISCLOSURE_HOLD and case.evaluate().status_code == 200
    finally:
        case.db.engine.dispose()


def test_rejected_disclosure_without_a_document_of_record_stays_held(tmp_path):
    """A case with no accepted disclosure has nothing to proceed on, so it stays held — with the reason."""
    case, settings, db = prepare(tmp_path)
    try:
        wrong_loan = json.loads(json.dumps(CD_FIXTURE))
        wrong_loan["loan_external_ref"] = "SYN-SOMEBODY-ELSE"
        case.upload(json.dumps(wrong_loan).encode())
        Worker(db, settings, worker_id="gate-worker").run_until_idle()
        view = case.loan()
        assert view["readiness_reason"] == DISCLOSURE_HOLD
        assert view["workflow"]["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW"
        assert view["workflow"]["disclosure_state"] == "REJECTED"
        assert view["workflow"]["disclosure_reasons"], "the client learns why the upload was refused"
        assert view["workflow"]["next_action"] == "UPLOAD_ARTIFACT"
        assert case.evaluate().status_code == 409

        # A valid disclosure then recovers the case without any hold-clearing operation.
        case.upload((SAMPLE / "closing_disclosure.json").read_bytes(), filename="valid")
        Worker(db, settings, worker_id="gate-worker").run_until_idle()
        assert case.loan()["readiness_reason"] != DISCLOSURE_HOLD
        assert case.evaluate().status_code == 200
    finally:
        case.db.engine.dispose()


def test_gate_reports_the_same_state_everywhere(tmp_path):
    """One authority: the case view, the list filter and the evaluation gate agree."""
    case, settings, db = prepare(tmp_path)
    try:
        accepted_closing_disclosure(case, settings, db)
        assert case.loan()["readiness_reason"] != DISCLOSURE_HOLD
        listed = ok(case.client.get("/v1/loans", headers=case.closer))["items"]
        entry = next(item for item in listed if item["loan_id"] == case.loan_id)
        assert entry["readiness"] == case.loan()["readiness"]
        assert clock.now() is not None
    finally:
        case.db.engine.dispose()
