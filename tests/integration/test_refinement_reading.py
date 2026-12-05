"""List read models must be indistinguishable from the single-resource reads they summarise.

These pin the batched projections in `services/queries.py` to the formatters the single-resource
endpoints use, so a performance change can never quietly alter a response shape the frontend reads.
"""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from mortgage import organizations
from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, clock, dumps, execute, one
from mortgage.services import accounts

PASSPHRASE = "synthetic closing account"
ORIGIN = {"Origin": "http://127.0.0.1", "X-Verdict-Request": "1"}
SAMPLE = ROOT / "fixtures" / "synthetic" / "scenario_a"
QUEUE_ONLY = {"external_ref", "loan_current_version", "is_fresh", "can_decide", "decide_blocker", "decide_blocker_message"}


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


def enroll(client, admin, role, subject):
    grant = ok(client.post("/v1/organization/invitations", headers=admin, json={
        "subject": subject, "display_name": f"Synthetic {subject}", "role": role,
    }), 201)
    return grant, accept(client, grant)


def terms():
    baseline = json.loads((SAMPLE / "loan.json").read_bytes())
    return {key: baseline["loan"][key] for key in ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}


def add_evaluation(db, tenant, loan_id, evaluation_id):
    with db.tx() as conn:
        pack = one(conn, "SELECT rule_pack_id FROM rule_pack LIMIT 1")["rule_pack_id"]
        digest = one(conn, "SELECT snapshot_hash FROM loan_version WHERE tenant_id = :t AND loan_id = :l AND version = 1",
                     t=tenant, l=loan_id)["snapshot_hash"]
        execute(conn, """INSERT INTO evaluation (tenant_id, evaluation_id, loan_id, loan_version, rule_pack_id, as_of,
                             inputs_hash, result_hash, status, result_json, created_by, created_at)
                         VALUES (:t, :e, :l, 1, :rp, :now, :ih, :rh, 'PASS', :result, 'synthetic', :now)""",
                t=tenant, e=evaluation_id, l=loan_id, rp=pack, now=clock.iso(), ih="1" * 64, rh="2" * 64,
                result=dumps({"status": "PASS", "findings": [], "recommended_actions": [], "amounts": {}, "apr": {}}))
        execute(conn, "UPDATE loan SET latest_evaluation_id = :e WHERE tenant_id = :t AND loan_id = :l",
                e=evaluation_id, t=tenant, l=loan_id)
        execute(conn, """INSERT INTO proposal (tenant_id, proposal_id, loan_id, action_type, expected_version, evaluation_id,
                             rule_pack_id, intent_json, intent_hash, preview_json, status, status_reason, expires_at, created_by,
                             created_at, updated_at)
                         VALUES (:t, 'prop-parity', :l, 'READY_FOR_EXTERNAL_REVIEW', 1, :e, :rp, :intent, :ih, '{"ops": []}',
                                 'PENDING_REVIEW', NULL, :exp, :cb, :now, :now)""",
                t=tenant, l=loan_id, e=evaluation_id, rp=pack, intent=dumps({"snapshot_hash": digest, "ops": []}),
                ih="3" * 64, exp=clock.iso(clock.now().replace(year=clock.now().year + 1)), cb="synthetic-closer", now=clock.iso())


def test_approval_queue_entries_match_the_proposal_resource(tmp_path):
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"parity")
    db = Database(settings.database_url)
    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic parity office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        approver_invite, approver = enroll(client, admin, "approver", "approver")

        loan = ok(client.post("/v1/loans", headers={**closer, "Idempotency-Key": "parity-loan"},
                              json={"external_ref": "SYN-PARITY-1", "terms": terms()}), 201)
        add_evaluation(db, tenant, loan["loan_id"], "eval-parity")

        item = ok(client.get("/v1/approvals", headers=approver))["items"][0]
        resource = ok(client.get("/v1/proposals/prop-parity", headers=approver))
        assert {key: value for key, value in item.items() if key not in QUEUE_ONLY} == resource
        assert QUEUE_ONLY.issubset(item)
    db.engine.dispose()


def test_task_lists_match_the_task_resource(tmp_path):
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"parity")
    db = Database(settings.database_url)
    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic task parity office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        insurer = organizations.enroll(db, tenant, "insurer", "Synthetic Insurer", "insurance_peer", 1,
                                       counterparty_org="insurer")
        loan = ok(client.post("/v1/loans", headers={**closer, "Idempotency-Key": "parity-task-loan"},
                              json={"external_ref": "SYN-PARITY-2", "terms": terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}/tasks"
        created = [ok(client.post(path, headers={**closer, "Idempotency-Key": f"parity-task-{n}"},
                                  json={"kind": "INSURANCE_BINDER", "assignee_principal_id": insurer["principal_id"]}), 201)
                   for n in (1, 2)]
        ok(client.post(f"/v1/tasks/{created[0]['task_id']}/submissions", headers=auth(insurer, "parity-submit"), json={
            "fields": {"binder_status": "BOUND", "coverage_amount_minor": 42000000,
                       "annual_premium_minor": 150000, "effective_date": "2026-12-10"}}), 201)

        listed = ok(client.get(path, headers=closer))["items"]
        assert sorted(item["task_id"] for item in listed) == sorted(task["task_id"] for task in created)
        stamps = [item["created_at"] for item in listed]
        assert stamps == sorted(stamps, reverse=True), "newest first, with a stable tiebreaker"
        for item in listed:
            single = ok(client.get(f"/v1/tasks/{item['task_id']}", headers=closer))
            assert {key: value for key, value in item.items()
                    if key not in {"created_at", "expected_version", "created_by"}} == single
        assert any(item["submissions"] for item in listed), "a submitted task must show its submission"

        peer_list = ok(client.get("/v1/assigned-tasks", headers=auth(insurer)))["items"]
        assert sorted(item["task_id"] for item in peer_list) == sorted(task["task_id"] for task in created)
        stamps = [item["created_at"] for item in peer_list]
        assert stamps == sorted(stamps, reverse=True), "newest first, with a stable tiebreaker"
        for item in peer_list:
            single = ok(client.get(f"/v1/tasks/{item['task_id']}", headers=auth(insurer)))
            assert {key: value for key, value in item.items()
                    if key not in {"created_at", "expected_version"}} == single
            assert "created_by" not in item, "a counterparty must not receive lender internals"
            for submission in item["submissions"]:
                assert "fields" not in submission
    db.engine.dispose()
