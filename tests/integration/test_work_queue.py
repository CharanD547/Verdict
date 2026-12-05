"""Work queue (/v1/queue) and decision availability: the server says who each item waits on, and never offers a
decision the decision endpoint would refuse."""

from __future__ import annotations

from datetime import timedelta

from mortgage.db import clock
from tests.conftest import APPROVER, APPROVER2, AUDITOR, CLOSER, INSURER, LIMITED, TITLE, auth
from tests.integration.test_scenarios import correction_ops, load_cd

LOAN = "loan-demo-001"


def queue(env, who, **params):
    r = env.client.get("/v1/queue", headers=who, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def by_loan(q, loan_id):
    return [i for i in q["items"] if i.get("loan_id") == loan_id]


def test_fresh_loans_wait_on_closer_to_evaluate(env):
    q = queue(env, CLOSER)
    assert q["release_allowed"] is False
    assert {i["loan_id"] for i in q["items"]} == {"loan-demo-001", "loan-demo-002", "loan-demo-003", "loan-demo-004"}
    for i in q["items"]:
        assert (i["kind"], i["next_action"], i["waiting_on"]["role"]) == ("LOAN_NEXT_STEP", "RUN_EVALUATION", "closer")
        assert i["actionable_by_me"] is True
    # Same items for an approver, but none are theirs to act on.
    aq = queue(env, APPROVER)
    assert aq["counts"]["total"] == 4 and aq["counts"]["actionable_by_me"] == 0
    assert queue(env, APPROVER, mine=True)["items"] == []


def test_held_loan_headline_and_scope(env):
    load_cd(env)
    [item] = by_loan(queue(env, CLOSER), LOAN)
    assert item["kind"] == "LOAN_BLOCKER" and item["severity"] == "block"
    assert item["headline"] == "$615.00 TRID cure required"
    assert item["next_action"] == "PROPOSE_CORRECTION" and item["actionable_by_me"] is True
    assert item["loan_ref"] and item["loan_version"] == 2
    # Held items sort ahead of the other loans' warnings.
    assert queue(env, CLOSER)["items"][0]["item_id"] == item["item_id"]
    # A one-loan closer sees only that loan.
    assert {i["loan_id"] for i in queue(env, LIMITED)["items"]} == {LOAN}


def test_decision_waits_on_a_different_approver(env):
    prop = env.propose(LOAN, correction_ops(load_cd(env)))

    [closer_item] = by_loan(queue(env, CLOSER), LOAN)
    assert (closer_item["kind"], closer_item["waiting_on"]["role"]) == ("DECISION", "approver")
    assert closer_item["actionable_by_me"] is False and closer_item["unavailable"]["reason"] == "NOT_APPROVER"
    assert closer_item["refs"]["proposal_id"] == prop["proposal_id"]

    [approver_item] = queue(env, APPROVER, mine=True)["items"]
    assert approver_item["next_action"] == "DECIDE_PROPOSAL" and approver_item["unavailable"] is None
    assert "DECIDE_PROPOSAL" in env.loan(LOAN, APPROVER)["allowed_actions"]
    assert env.loan(LOAN, APPROVER)["unavailable_actions"] == []

    env.decide(prop, "APPROVE", key="queue-approve")
    env.worker.run_until_idle()
    [after] = by_loan(queue(env, CLOSER), LOAN)
    assert (after["kind"], after["next_action"], after["severity"]) == ("LOAN_NEXT_STEP", "PROPOSE_READY_FOR_EXTERNAL_REVIEW", "info")


def test_proposer_is_not_offered_their_own_decision(env, database_url):
    """An approver who created the proposal: DECIDE_PROPOSAL is withheld with SAME_ACTOR, and the server agrees."""
    ev = load_cd(env)
    # The approver role cannot create proposals through the API, so plant authorship directly to model the case.
    prop = env.propose(LOAN, correction_ops(ev))
    with env.db.tx() as conn:
        from mortgage.db import execute
        execute(conn, "UPDATE proposal SET created_by = 'approver-ben' WHERE proposal_id = :p", p=prop["proposal_id"])

    loan = env.loan(LOAN, APPROVER)
    assert "DECIDE_PROPOSAL" not in loan["allowed_actions"]
    [u] = loan["unavailable_actions"]
    assert (u["reason"], u["proposal_id"]) == ("SAME_ACTOR", prop["proposal_id"])
    [item] = by_loan(queue(env, APPROVER), LOAN)
    assert item["actionable_by_me"] is False and item["unavailable"]["reason"] == "SAME_ACTOR"
    # The decision endpoint refuses for the same reason; a different approver can decide.
    assert env.decide(prop, who=APPROVER, expect=403)["code"] == "SEGREGATION_OF_DUTIES"
    assert "DECIDE_PROPOSAL" in env.loan(LOAN, APPROVER2)["allowed_actions"]


def test_expired_proposal_is_not_offered_and_returns_to_closer(env):
    prop = env.propose(LOAN, correction_ops(load_cd(env)))
    try:
        clock.offset = timedelta(days=30)
        loan = env.loan(LOAN, APPROVER)
        assert "DECIDE_PROPOSAL" not in loan["allowed_actions"]
        assert loan["unavailable_actions"][0]["reason"] == "PROPOSAL_EXPIRED"
        [item] = by_loan(queue(env, CLOSER), LOAN)
        assert (item["kind"], item["waiting_on"]["role"], item["next_action"]) == ("STALE_PROPOSAL", "closer", "RECREATE_PROPOSAL")
        assert item["refs"]["proposal_id"] == prop["proposal_id"]
        assert env.decide(prop, expect=409)["code"] == "PROPOSAL_EXPIRED"
    finally:
        clock.offset = timedelta(0)


def test_counterparty_task_in_both_queues(env):
    ev = env.evaluate("loan-demo-002")
    f = {x["rule_id"]: x for x in ev["findings"]}
    task = env.client.post("/v1/loans/loan-demo-002/tasks", headers=CLOSER, json={
        "kind": "INSURANCE_BINDER", "assignee_principal_id": "insurer-ivy", "finding_id": f["HAZARD_INSURANCE"]["finding_id"],
        "instructions": "Provide updated binder."}).json()

    [lender_item] = by_loan(queue(env, CLOSER), "loan-demo-002")
    assert lender_item["kind"] == "COUNTERPARTY_TASK" and lender_item["actionable_by_me"] is False
    assert lender_item["waiting_on"] == {"role": "insurance_peer", "principal_id": "insurer-ivy"}
    assert lender_item["due_at"] == task["expires_at"]

    peer = queue(env, INSURER)
    [peer_item] = peer["items"]
    assert peer_item["actionable_by_me"] is True and peer_item["next_action"] == "SUBMIT_EVIDENCE"
    assert "loan_id" not in peer_item and peer_item["loan_ref"]  # counterparties never see internal loan ids
    assert queue(env, TITLE)["items"] == []  # another organization's task is invisible


def test_read_only_and_unknown_principals(env):
    assert queue(env, AUDITOR)["counts"]["actionable_by_me"] == 0
    assert env.client.get("/v1/queue", headers=auth("demo-admin")).status_code == 403
    assert env.client.get("/v1/queue").status_code == 401
