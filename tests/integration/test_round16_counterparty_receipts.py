"""Round 16 — server-backed counterparty receipts.

A counterparty must be able to retrieve, from a fresh session days later, what the server recorded it
submitted: the accepted fields, the validation state, and the server's timestamp. Task expiry is not
credential revocation, and neither one may widen who can read the record.
"""

from __future__ import annotations

import json

from fastapi.testclient import TestClient
from sqlalchemy import text

from mortgage import organizations
from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, clock, one
from mortgage.services import accounts

PASSPHRASE = "synthetic closing account"
ORIGIN = {"Origin": "http://127.0.0.1", "X-Verdict-Request": "1"}
SAMPLE = ROOT / "fixtures" / "synthetic" / "scenario_a"
FIELDS = {"binder_status": "BOUND", "coverage_amount_minor": 42_000_000, "annual_premium_minor": 150_000,
          "effective_date": "2026-12-10"}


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
    baseline = json.loads((SAMPLE / "loan.json").read_bytes())
    return {key: baseline["loan"][key] for key in ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}


class Setup:
    """A lender case with one insurer task already submitted."""

    def __init__(self, client, db, closer, admin, tenant, insurer, title, loan_id, task_id, submission):
        self.client, self.db, self.closer, self.admin = client, db, closer, admin
        self.tenant_id, self.insurer, self.title = tenant, insurer, title
        self.loan_id, self.task_id, self.submission = loan_id, task_id, submission

    def receipt(self, who, submission_id=None, task_id=None):
        """`who` is an issued credential (dict with a token) or ready-made request headers."""
        headers = auth(who) if "token" in who else dict(who)
        return self.client.get(f"/v1/tasks/{task_id or self.task_id}/submissions/{submission_id or self.submission['submission_id']}",
                               headers=headers)


def prepare(tmp_path) -> Setup:
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"receipts")
    db = Database(settings.database_url)
    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic receipt office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        grant = ok(client.post("/v1/organization/invitations", headers=admin, json={
            "subject": "closer", "display_name": "Synthetic Closer", "role": "closer"}), 201)
        closer = accept(client, grant)
        insurer = organizations.enroll(db, tenant, "insurer", "Synthetic Insurer", "insurance_peer", 1, counterparty_org="insurer")
        title = organizations.enroll(db, tenant, "title", "Synthetic Title", "title_peer", 1, counterparty_org="title-co")
        baseline = json.loads((SAMPLE / "loan.json").read_bytes())
        loan = ok(client.post("/v1/loans", headers={**closer, "Idempotency-Key": "receipt-loan"},
                              json={"external_ref": baseline["loan"]["external_ref"], "terms": terms()}), 201)
        task = ok(client.post(f"/v1/loans/{loan['loan_id']}/tasks", headers={**closer, "Idempotency-Key": "receipt-task"},
                              json={"kind": "INSURANCE_BINDER", "assignee_principal_id": insurer["principal_id"]}), 201)
        submitted = ok(client.post(f"/v1/tasks/{task['task_id']}/submissions", headers=auth(insurer, "receipt-submit"),
                                   json={"fields": FIELDS}), 201)
        assert submitted["state"] == "VALIDATED" and submitted["receipt_url"].endswith(submitted["submission_id"])
        return Setup(client, db, closer, admin, tenant, insurer, title, loan["loan_id"], task["task_id"], submitted)


def test_submitter_retrieves_the_server_record_from_a_fresh_session(tmp_path):
    case = prepare(tmp_path)
    try:
        fresh = organizations.rotate(case.db, case.tenant_id, case.insurer["principal_id"], 1)
        receipt = ok(case.receipt(fresh))
        with case.db.read() as conn:
            stored = one(conn, "SELECT * FROM task_submission WHERE tenant_id = :t AND submission_id = :s",
                         t=case.tenant_id, s=case.submission["submission_id"])
        assert receipt["fields"] == FIELDS, "the receipt holds the fields the server accepted, not a client echo"
        assert receipt["state"] == "VALIDATED" and receipt["reasons"] == []
        assert receipt["submitted_by"] == case.insurer["principal_id"]
        assert receipt["received_at"] == stored["created_at"], "the timestamp is the server's record"
        assert receipt["receipt_source"] == "SERVER_RECORD" and receipt["kind"] == "INSURANCE_BINDER"
    finally:
        case.db.engine.dispose()


def test_receipt_is_scoped_to_the_submitter_and_its_task(tmp_path):
    case = prepare(tmp_path)
    try:
        assert case.receipt(case.title).status_code == 404, "another counterparty cannot read this receipt"
        lender = ok(case.receipt(case.closer))
        assert lender["fields"] == FIELDS and lender["applied_to_version"] == 2
        second = ok(case.client.post(f"/v1/loans/{case.loan_id}/tasks", headers={**case.closer, "Idempotency-Key": "receipt-task-2"},
                                     json={"kind": "INSURANCE_BINDER", "assignee_principal_id": case.insurer["principal_id"]}), 201)
        assert case.receipt(case.insurer, task_id=second["task_id"]).status_code == 404, "the task id must match"
        assert case.receipt(case.insurer, submission_id="sub-does-not-exist").status_code == 404
    finally:
        case.db.engine.dispose()


def test_an_expired_task_keeps_its_receipt_readable(tmp_path):
    case = prepare(tmp_path)
    try:
        with case.db.tx() as conn:
            conn.execute(text("UPDATE task SET expires_at = :p, state = 'INVITED' WHERE tenant_id = :t AND task_id = :k"),
                         {"p": "2026-01-01T00:00:00.000000Z", "t": case.tenant_id, "k": case.task_id})
        receipt = ok(case.receipt(case.insurer))
        assert receipt["task_state"] == "EXPIRED", "expiry is reported, not hidden"
        assert receipt["fields"] == FIELDS and receipt["state"] == "VALIDATED"
    finally:
        case.db.engine.dispose()


def test_revoked_credential_cannot_read_the_receipt(tmp_path):
    case = prepare(tmp_path)
    try:
        ok(case.receipt(case.insurer))
        ok(case.client.patch(f"/v1/organization/members/{case.insurer['principal_id']}", headers=case.admin,
                             json={"revoke_sessions": True}))
        assert case.receipt(case.insurer).status_code == 401
        assert ok(case.receipt(case.closer))["fields"] == FIELDS, "the lender's record survives the revocation"
        assert clock.now() is not None
    finally:
        case.db.engine.dispose()
