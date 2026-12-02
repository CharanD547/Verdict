"""Regression coverage for evidence freshness, transport and local mode boundaries."""

import base64
import json
import threading
from dataclasses import replace
from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import text

from mortgage.api.app import create_app
from mortgage.db import Database, clock, one
from mortgage.services import artifacts
from mortgage.worker.main import Worker
from tests.conftest import ADMIN, APPROVER, CLOSER, FIX, LIMITED, TITLE
from tests.integration.test_scenarios import correction_ops, load_cd
from tests.integration.test_worker_and_security import FakeExternal, _route_outbox_to

LOAN = "loan-demo-001"


def upload(env, payload):
    content = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
    return env.client.post(f"/v1/loans/{LOAN}/artifacts", headers=CLOSER, json={
        "kind": "closing_disclosure", "mime": "application/json",
        "content_base64": base64.b64encode(content).decode(),
    })


def disclosure(revision):
    value = json.loads((FIX / "scenario_a" / "closing_disclosure.json").read_text(encoding="utf-8"))
    value["closing_disclosure"]["revision"] = revision
    return value


def test_approval_and_evaluation_cannot_race_quarantine(env):
    proposal = env.propose(LOAN, correction_ops(load_cd(env)))
    assert upload(env, disclosure(2)).status_code == 202
    loan = env.loan(LOAN, APPROVER)
    assert (loan["version"], loan["readiness"], loan["readiness_reason"]) == (2, "HELD", "REQUIRED_DISCLOSURE_UNRESOLVED")
    assert "DECIDE_PROPOSAL" not in loan["allowed_actions"]
    assert env.decide(proposal, expect=409)["details"]["status"] == "STALE"
    evaluation = env.client.post(f"/v1/loans/{LOAN}/evaluations", headers=CLOSER, json={"expected_version": 2})
    assert evaluation.status_code == 409
    assert evaluation.json()["code"] == loan["readiness_reason"]
    assert env.loan(LOAN)["snapshot"]["cure_credit_minor"] == 0
    env.worker.run_until_idle()
    assert env.loan(LOAN)["version"] == 3


def test_newer_disclosure_cannot_be_replaced_by_late_older_ingest(env):
    older = upload(env, disclosure(1)).json()["artifact_id"]
    newer_payload = disclosure(2)
    newer_payload["closing_disclosure"]["untrusted_note"] = "must remain in the source artifact only"
    newer = upload(env, newer_payload).json()["artifact_id"]
    store = env.worker.store
    ctx = env.worker._ctx("tenant-demo", "test-ordering")
    assert artifacts.ingest(ctx, store, newer)["state"] == "APPLIED"
    assert artifacts.ingest(ctx, store, older)["state"] == "REJECTED"
    cd = env.loan(LOAN)["snapshot"]["disclosures"]["cd"]
    assert cd["revision"] == 2
    assert cd["source_artifact_id"] == newer
    assert "untrusted_note" not in cd


def test_invalid_latest_disclosure_stays_held_and_duplicate_keys_are_rejected(env):
    assert upload(env, b'{"synthetic": true,"synthetic":false}').json()["code"] == "ARTIFACT_MALFORMED"
    bad = disclosure(2)
    bad["closing_disclosure"]["fees"] = [None]
    assert upload(env, bad).status_code == 202
    env.worker.run_until_idle()
    assert env.loan(LOAN)["readiness_reason"] == "REQUIRED_DISCLOSURE_UNRESOLVED"
    assert env.loan(LOAN)["version"] == 1


def test_new_same_version_evaluation_stales_prior_approval(env):
    original = load_cd(env)
    proposal = env.propose(LOAN, correction_ops(original))
    held = env.client.post(f"/v1/loans/{LOAN}/evaluations", headers=CLOSER,
                           json={"expected_version": 2, "rule_pack_id": "missing-pack"})
    assert held.status_code == 200 and held.json()["status"] == "HELD"
    historical = env.client.get(f"/v1/evaluations/{original['evaluation_id']}", headers=CLOSER).json()
    assert not historical["is_current"] and historical["allowed_actions"] == []
    assert env.decide(proposal, expect=409)["details"]["status"] == "STALE"
    assert env.loan(LOAN)["version"] == 2
    assert env.evaluate(LOAN)["evaluation_id"] == original["evaluation_id"]
    assert env.loan(LOAN)["latest_evaluation_id"] == original["evaluation_id"]
    assert "PROPOSE_CORRECTION" in env.loan(LOAN)["allowed_actions"]


def test_evaluation_input_digest_binds_as_of_date(env):
    original = load_cd(env)
    clock.offset += timedelta(days=1)
    current = env.evaluate(LOAN)
    assert current["loan_version"] == original["loan_version"]
    assert current["inputs_hash"] != original["inputs_hash"]
    assert current["as_of"] != original["as_of"]


def test_task_reply_must_match_its_loan_version(env):
    task = env.client.post(f"/v1/loans/{LOAN}/tasks", headers=CLOSER,
                           json={"kind": "TITLE_FEE_REVISION", "assignee_principal_id": "title-tom"}).json()
    load_cd(env)
    reply = env.client.post(f"/v1/tasks/{task['task_id']}/submissions", headers=TITLE, json={
        "fields": {"fee_key": "title_settlement_fee", "amount_minor": 80000}})
    assert reply.status_code == 409 and reply.json()["code"] == "TASK_STALE"
    assert env.loan(LOAN)["version"] == 2


def test_non_demo_boot_has_no_seeded_identity_or_demo_routes(env, tmp_path):
    settings = replace(env.settings, demo_mode=False, database_url=f"sqlite:///{tmp_path / 'closed.db'}")
    db = Database(settings.database_url)
    with TestClient(create_app(settings, db)) as client:
        assert client.get("/healthz").status_code == 200
        assert client.get("/readyz").status_code == 503
        assert client.get("/v1/loans", headers=CLOSER).status_code == 401
        assert client.post("/v1/demo/runs", headers=ADMIN, json={"run_id": "new"}).status_code == 404
    with db.read() as conn:
        assert one(conn, "SELECT COUNT(*) AS n FROM membership")["n"] == 0
    db.engine.dispose()


def test_cursors_reject_invalid_values_and_paginate_after_loan_scope(env):
    assert env.client.get("/v1/loans?cursor=%25", headers=CLOSER).json()["code"] == "INVALID_CURSOR"
    event_url = f"/v1/loans/{LOAN}/events?wait=0"
    assert env.client.get(event_url, headers={**CLOSER, "Last-Event-ID": "42x"}).json()["code"] == "INVALID_CURSOR"
    assert env.client.get(event_url + "&cursor=-1", headers=CLOSER).status_code == 422
    with env.db.tx() as conn:
        conn.execute(text("""INSERT INTO loan
            (tenant_id, loan_id, external_ref, product_type, currency, closing_date, current_version,
             readiness, run_id, created_at, updated_at)
            SELECT tenant_id, :id, :id, product_type, currency, closing_date, 1, 'COLLECTING', run_id, created_at, updated_at
            FROM loan WHERE loan_id = :loan"""), [{"id": f"earlier-{i:04}", "loan": LOAN} for i in range(501)])
    page = env.client.get("/v1/loans?limit=1", headers=LIMITED).json()
    assert [row["loan_id"] for row in page["items"]] == [LOAN]
    assert page["next_cursor"] is None


def test_two_workers_never_call_adapter_for_same_claim(env):
    started = threading.Event()
    release = threading.Event()
    calls = []

    class PausedAdapter(FakeExternal):
        def deliver(self, key, payload):
            calls.append(key)
            if len(calls) == 1:
                started.set()
                if not release.wait(10):
                    raise RuntimeError("test blocked")
            return super().deliver(key, payload)

    adapter = PausedAdapter("ok")
    _route_outbox_to(env, "fake_external")
    first, second = (Worker(env.db, env.settings, {"fake_external": adapter}, worker_id=name) for name in ("one", "two"))
    thread = threading.Thread(target=first.deliver_outbox, kwargs={"limit": 1})
    thread.start()
    try:
        assert started.wait(5)
        second.deliver_outbox()
    finally:
        release.set()
        thread.join(10)
    assert not thread.is_alive()
    assert len(calls) > 1 and len(calls) == len(set(calls))
    with env.db.read() as conn:
        assert one(conn, "SELECT COUNT(*) AS n FROM outbox WHERE state != 'DELIVERED'")["n"] == 0


def test_lost_delivery_receipt_is_reconciled_without_second_send(env):
    adapter = FakeExternal("ok")
    _route_outbox_to(env, "fake_external")
    worker = Worker(env.db, env.settings, {"fake_external": adapter}, lease_seconds=2)
    row = worker._claim_delivery()
    key = row["idempotency_key"]
    adapter.deliver(key, json.loads(row["payload_json"]))
    clock.offset = timedelta(seconds=3)
    worker.deliver_outbox(limit=1)
    with env.db.read() as conn:
        status = one(conn, "SELECT state, attempts FROM outbox WHERE idempotency_key = :k", k=key)
    assert status == {"state": "UNCERTAIN", "attempts": 1}
    assert worker.reconcile_uncertain() == 1
    with env.db.read() as conn:
        assert one(conn, "SELECT state FROM outbox WHERE idempotency_key = :k", k=key)["state"] == "DELIVERED"
