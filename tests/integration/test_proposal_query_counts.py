"""Round 2 — batched field lookup for proposal intents (regression coverage).

These tests pin the query budget of services/proposals.py `_field_lookup` and prove that
authorization, denial reasons, freshness and audit behaviour are byte-for-byte unchanged.
"""

from __future__ import annotations

import pytest
from sqlalchemy import event

from mortgage.db import one
from tests.conftest import AUDITOR, CLOSER, OTHER, Env
from tests.integration.test_scenarios import correction_ops, load_cd


@pytest.fixture
def lookups(env) -> list[str]:
    """Record every SQL statement that reads field_evidence during the test."""
    seen: list[str] = []

    @event.listens_for(env.db.engine, "before_cursor_execute")
    def _record(conn, cursor, statement, parameters, context, executemany):  # noqa: ANN001
        if "FROM field_evidence" in statement:
            seen.append(" ".join(statement.split()))

    return seen


def field_ids(env: Env) -> list[str]:
    art = env.upload("loan-demo-001", "scenario_a/closing_disclosure.json", "closing_disclosure")
    env.worker.run_until_idle()
    ev = env.client.get(f"/v1/artifacts/{art['artifact_id']}/evidence", headers=CLOSER)
    assert ev.status_code == 200, ev.text
    return [f["field_id"] for f in ev.json()["fields"]]


def sink_ops(ids: list[str]) -> list[dict]:
    return [{"op": "set_payment_destination", "source_field_id": fid} for fid in ids]


def test_single_field_reference_uses_one_lookup(env, lookups):
    ids = field_ids(env)
    lookups.clear()
    r = env.propose("loan-demo-001", sink_ops(ids[:1]), expect=403)
    assert r["code"] == "POLICY_DENIED" and r["details"]["outcome"] == "BLOCKED"
    assert len(lookups) == 1
    assert "SINK_PROHIBITED_IN_MVP:payment_destination" in r["details"]["reasons"]
    assert env.loan("loan-demo-001")["version"] == 2


def test_twenty_field_references_use_one_batched_lookup(env, lookups):
    ids = field_ids(env)
    assert len(ids) >= 20
    lookups.clear()
    r = env.propose("loan-demo-001", sink_ops(ids[:20]), expect=403)
    reasons = r["details"]["reasons"]
    # One denial reason pair per operation still, but one query for every distinct field.
    assert reasons.count("SINK_PROHIBITED_IN_MVP:payment_destination") == 20
    assert len(lookups) == 1, lookups
    # The single query is the scoped, parameter-expanding lookup (never a per-field loop).
    assert "fe.field_id IN " in lookups[0] and lookups[0].count("SELECT") == 1


def test_duplicate_field_references_are_looked_up_once(env, lookups):
    ids = field_ids(env)
    lookups.clear()
    r = env.propose("loan-demo-001", sink_ops([ids[0], ids[0]]), expect=403)
    assert len(lookups) == 1
    assert r["details"]["reasons"].count("SINK_PROHIBITED_IN_MVP:payment_destination") == 2


def test_unknown_field_is_still_reported_missing(env, lookups):
    ids = field_ids(env)
    missing = "fld-round2-does-not-exist"
    lookups.clear()
    r = env.propose("loan-demo-001", sink_ops([ids[0], missing]), expect=403)
    reasons = r["details"]["reasons"]
    assert f"SOURCE_FIELD_NOT_FOUND:{missing}" in reasons
    assert "SINK_PROHIBITED_IN_MVP:payment_destination" in reasons
    assert len(lookups) == 1


def test_unauthorized_requester_looks_up_no_field(env, lookups):
    ids = field_ids(env)
    lookups.clear()
    r = env.propose("loan-demo-001", sink_ops(ids[:10]), who=OTHER, expect=404)
    assert r["code"] == "NOT_FOUND"
    assert lookups == []


def test_blocked_batch_leaves_no_partial_state(env, lookups):
    ids = field_ids(env)
    lookups.clear()
    env.propose("loan-demo-001", sink_ops(ids[:20]), expect=403)
    with env.db.read() as conn:
        assert one(conn, "SELECT COUNT(*) AS n FROM proposal")["n"] == 0
        assert one(conn, "SELECT COUNT(*) AS n FROM decision")["n"] == 0
        assert one(conn, "SELECT COUNT(*) AS n FROM commit_record")["n"] == 0
    chain = env.client.get("/v1/loans/loan-demo-001/audit", headers=AUDITOR).json()["items"]
    assert [e for e in chain if e["event_type"] == "policy.blocked"]
    assert env.client.get("/v1/loans/loan-demo-001/audit/verify", headers=AUDITOR).json()["valid"] is True
    assert env.loan("loan-demo-001")["version"] == 2


def test_approved_correction_with_field_references_looks_up_once_per_request(env, lookups):
    """The decision re-checks the same intent: one batched lookup at create and one at decide."""
    ids = field_ids(env)
    loan = env.loan("loan-demo-001")
    ev = env.client.get(f"/v1/evaluations/{loan['latest_evaluation_id']}", headers=CLOSER).json()
    ops = correction_ops(ev)
    ops[0]["source_field_id"] = ids[0]
    ops[1]["source_field_id"] = ids[1]
    lookups.clear()
    prop = env.propose("loan-demo-001", ops)
    assert len(lookups) == 1, lookups
    lookups.clear()
    res = env.decide(prop, "APPROVE", key="round2-approve-refs")
    assert len(lookups) == 1, lookups
    assert res["proposal_status"] == "APPROVED" and res["loan_version"] == 3
    assert env.loan("loan-demo-001")["snapshot"]["cure_credit_minor"] == ev["computed"]["required_cure_minor"]
    assert env.client.get("/v1/loans/loan-demo-001/audit/verify", headers=AUDITOR).json()["valid"] is True


def test_field_from_another_loan_does_not_resolve(env, lookups):
    """Batching must keep the scope join: a field of loan-demo-003 is not evidence for loan-demo-001."""
    art = env.upload("loan-demo-003", "scenario_c/title_notice.json", "title_notice")
    env.worker.run_until_idle()
    fields = env.client.get(f"/v1/artifacts/{art['artifact_id']}/evidence", headers=CLOSER).json()["fields"]
    foreign = next(f["field_id"] for f in fields if f["source_region"]["json_pointer"] == "/notes")
    lookups.clear()
    r = env.propose("loan-demo-001", sink_ops([foreign]), expect=403)
    reasons = r["details"]["reasons"]
    assert f"SOURCE_FIELD_NOT_FOUND:{foreign}" in reasons
    assert len(lookups) == 1


def test_valid_correction_approval_is_unaffected(env, lookups):
    ev = load_cd(env)
    lookups.clear()
    prop = env.propose("loan-demo-001", correction_ops(ev))
    assert prop["status"] == "PENDING_REVIEW"
    assert lookups == []
    res = env.decide(prop, "APPROVE", key="round2-approve")
    assert res["proposal_status"] == "APPROVED" and res["loan_version"] == 3
    assert lookups == []
    assert env.client.get("/v1/loans/loan-demo-001/audit/verify", headers=AUDITOR).json()["valid"] is True
