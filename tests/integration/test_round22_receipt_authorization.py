"""Round 22 — counterparty receipt authorization and discovery.

`submission_receipt` compared the submitting principal and the tenant, but never the task-restricted credential's
own task scope against the task id in the path. A role says what a principal may do; only the task scope says which
request it may do it for. These tests cover the full adversarial matrix, and the discovery path a counterparty has
after signing in through a fresh browser with no stored submission ids or receipt URLs.
"""

from __future__ import annotations

from sqlalchemy import text

from mortgage import organizations
from mortgage.db import clock, insert, one
from tests.integration.test_round16_counterparty_receipts import FIELDS, ok, prepare

ROUND22 = {"kind": "INSURANCE_BINDER", "display_name": "Synthetic Scoped Insurer", "expires_in_seconds": 3600}


def scoped_peer(case, key: str = "round22-invite") -> dict:
    """A counterparty credential bound to exactly one evidence request, as an invited peer really signs in."""
    from tests.integration.test_round16_counterparty_receipts import accept

    invitation = ok(case.client.post(f"/v1/loans/{case.loan_id}/counterparty-invitations",
                                     headers={**case.closer, "Idempotency-Key": key}, json=ROUND22), 201)
    return {"invitation": invitation, "headers": accept(case.client, invitation), "task_id": invitation["task_id"]}


def add_submission(case, *, task_id: str, submission_id: str, submitted_by: str) -> None:
    """A stored submission for a principal that did not reach it through `submit` (a scope change or data repair)."""
    import json

    with case.db.tx() as conn:
        insert(conn, "task_submission", {
            "tenant_id": case.tenant_id, "submission_id": submission_id, "task_id": task_id,
            "submitted_by": submitted_by, "fields_json": json.dumps(FIELDS), "state": "VALIDATED",
            "reasons_json": "[]", "applied_version": None, "created_at": clock.iso(),
        })


def test_a_task_bound_credential_reads_only_its_own_task_receipt(tmp_path):
    case = prepare(tmp_path)
    try:
        scoped = scoped_peer(case)
        submitted = ok(case.client.post(f"/v1/tasks/{scoped['task_id']}/submissions", headers=scoped["headers"],
                                        json={"fields": FIELDS}), 201)
        mine = ok(case.client.get(submitted["receipt_url"], headers=scoped["headers"]))
        assert mine["submission_id"] == submitted["submission_id"]
        assert mine["fields"] == FIELDS
        assert mine["applied_to_version"] is None, "a task-bound credential never learns the loan version"
        assert ok(case.receipt(case.closer))["applied_to_version"] is not None, "the lender's record keeps it"

        # Same principal, another request: the receipt exists but this credential's scope does not name it.
        principal_id = scoped["invitation"]["principal_id"]
        add_submission(case, task_id=case.task_id, submission_id="sub-round22-foreign", submitted_by=principal_id)
        foreign = case.client.get(f"/v1/tasks/{case.task_id}/submissions/sub-round22-foreign", headers=scoped["headers"])
        assert foreign.status_code == 404, "task authorization is not role authorization"
        assert foreign.json()["code"] == "NOT_FOUND"

        # The same row is readable by the lender and by a non-scoped principal that submitted it.
        assert ok(case.client.get(f"/v1/tasks/{case.task_id}/submissions/sub-round22-foreign", headers=case.closer))["state"] == "VALIDATED"
        add_submission(case, task_id=case.task_id, submission_id="sub-round22-unscoped",
                       submitted_by=case.insurer["principal_id"])
        from tests.integration.test_round16_counterparty_receipts import auth
        assert ok(case.client.get(f"/v1/tasks/{case.task_id}/submissions/sub-round22-unscoped",
                                  headers=auth(case.insurer)))["state"] == "VALIDATED"
    finally:
        case.db.engine.dispose()


def test_receipt_authorization_matrix(tmp_path):
    case = prepare(tmp_path)
    try:
        # Matching principal and task: readable.
        assert ok(case.receipt(case.insurer))["fields"] == FIELDS
        # A different submitting principal (same role, same organization) cannot read it.
        assert case.receipt(case.title).status_code == 404
        # A different tenant cannot read it, even with a valid counterparty credential.
        other = organizations.initialize(case.db, "Synthetic other office")["tenant_id"]
        stranger = organizations.enroll(case.db, other, "insurer", "Other Insurer", "insurance_peer", 1, counterparty_org="other")
        assert case.receipt(stranger).status_code == 404
        # The submission id must belong to the task in the path.
        assert case.receipt(case.insurer, submission_id="sub-does-not-exist").status_code == 404
        # A rotated credential reads the same server record; the credential it replaced is revoked.
        rotated = organizations.rotate(case.db, case.tenant_id, case.insurer["principal_id"], 1)
        assert ok(case.receipt(rotated))["submission_id"] == case.submission["submission_id"]
        assert case.receipt(case.insurer).status_code == 401
        # An expired task keeps its receipts readable and says so.
        with case.db.tx() as conn:
            conn.execute(text("UPDATE task SET expires_at = :p, state = 'INVITED' WHERE tenant_id = :t AND task_id = :k"),
                         {"p": "2026-01-01T00:00:00.000000Z", "t": case.tenant_id, "k": case.task_id})
        assert ok(case.receipt(rotated))["task_state"] == "EXPIRED"
        # A deactivated membership is refused before any record is read.
        ok(case.client.patch(f"/v1/organization/members/{case.insurer['principal_id']}", headers=case.admin,
                             json={"active": False}), 200)
        assert case.receipt(rotated).status_code == 401
        assert clock.now() is not None
    finally:
        case.db.engine.dispose()


def test_a_fresh_browser_discovers_its_receipts_from_the_task_it_can_see(tmp_path):
    case = prepare(tmp_path)
    try:
        from tests.integration.test_round16_counterparty_receipts import auth

        fresh = organizations.rotate(case.db, case.tenant_id, case.insurer["principal_id"], 1)
        listing = ok(case.client.get("/v1/assigned-tasks", headers=auth(fresh)))
        item = next(entry for entry in listing["items"] if entry["task_id"] == case.task_id)
        assert item["submissions"], "a counterparty can find its receipts without holding a stored id"
        receipt_entry = item["submissions"][0]
        assert receipt_entry["submission_id"] == case.submission["submission_id"]
        assert receipt_entry["state"] == "VALIDATED"
        assert "fields" not in receipt_entry, "the task list does not re-expose the evidence fields"
        receipt = ok(case.client.get(receipt_entry["receipt_url"], headers=auth(fresh)))
        assert receipt["fields"] == FIELDS and receipt["receipt_source"] == "SERVER_RECORD"

        single = ok(case.client.get(f"/v1/tasks/{case.task_id}", headers=auth(fresh)))
        assert [entry["receipt_url"] for entry in single["submissions"]] == [receipt_entry["receipt_url"]]

        # Another counterparty's own list never contains this submission.
        other = ok(case.client.get("/v1/assigned-tasks", headers=auth(case.title)))
        assert all(entry["submission_id"] != case.submission["submission_id"]
                   for task in other["items"] for entry in task.get("submissions", []))
        with case.db.read() as conn:
            assert one(conn, "SELECT submitted_by FROM task_submission WHERE tenant_id = :t AND submission_id = :s",
                       t=case.tenant_id, s=case.submission["submission_id"])["submitted_by"] == case.insurer["principal_id"]
    finally:
        case.db.engine.dispose()
