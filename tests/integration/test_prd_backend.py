"""PRD backend (§16–§19): state-digest locks, Regulation Z accuracy, agent-readable status, signed closing-to-servicing
boarding, and inbound servicing assist controls (D2-1-01, consent, contact window, promise filter)."""

from __future__ import annotations

import base64
import copy
import dataclasses
from datetime import datetime, timedelta, timezone

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi.testclient import TestClient

from mortgage.api.app import create_app
from mortgage.db import clock, execute
from mortgage.services import boarding
from mortgage.services.boarding import signing_payload
from tests.conftest import APPROVER, AUDITOR, CLOSER, auth
from tests.integration.test_scenarios import correction_ops, load_cd

LOAN = "loan-demo-001"
SAM = auth("specialist-sam")


# ----------------------------------------------------------------------------- helpers


def ready_for_external_review(env) -> dict:
    """Scenario A through correction approval and the ready-for-external-review approval."""
    env.decide(env.propose(LOAN, correction_ops(load_cd(env))), key="prd-correct")
    env.worker.run_until_idle()
    assert env.loan(LOAN)["readiness"] == "REVIEW_READY"
    env.decide(env.propose(LOAN, [], action="READY_FOR_EXTERNAL_REVIEW"), key="prd-ready", reason_code="READY_CONFIRMED")
    loan = env.loan(LOAN)
    assert loan["readiness"] == "READY_FOR_EXTERNAL_REVIEW"
    return loan


def simulate(env, loan_id=LOAN, **body) -> dict:
    r = env.client.post(f"/v1/demo/settlement-simulator/loans/{loan_id}/confirmations", headers=CLOSER, json=body)
    assert r.status_code == 200, r.text
    return r.json()["event"]


def board(env, event, expect=201) -> dict:
    r = env.client.post("/v1/boarding/closing-confirmations", headers=CLOSER, json=event)
    assert r.status_code == expect, r.text
    return r.json()


def boarded(env) -> dict:
    ready_for_external_review(env)
    return board(env, simulate(env))["servicing_account"]


def post(env, path, body, who=SAM, key=None, expect=201) -> dict:
    headers = {**who, **({"Idempotency-Key": key} if key else {})}
    r = env.client.post(path, headers=headers, json=body)
    assert r.status_code == expect, r.text
    return r.json()


def future_utc(days: int, hour: int) -> str:
    d = (clock.now() + timedelta(days=days)).date()
    return datetime(d.year, d.month, d.day, hour, 0, tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


# ----------------------------------------------------------------------------- closing kernel


def test_regulation_z_accuracy_separates_apr_and_finance_charge(env):
    ev = load_cd(env)
    reg = ev["regulatory_accuracy"]
    # APR moved 0.0125 pp: inside the 1/8-point tolerance, so no new three-business-day waiting period.
    assert (reg["apr"]["delta_pp"], reg["apr"]["tolerance_pp"]) == ("0.0125", "0.125")
    assert reg["apr"]["within_tolerance"] is True and reg["apr"]["new_waiting_period_required"] is False
    # Finance charge understated by $495: beyond the $100 tolerance, so it must be corrected.
    fc = reg["finance_charge"]
    assert (fc["understatement_minor"], fc["tolerance_minor"]) == (49500, 10000)
    assert fc["within_tolerance"] is False and fc["correction_required"] is True
    assert ev["calc_receipt_id"] == f"calc_{ev['result_hash'][:24]}"


def test_loan_status_contract(env):
    before = env.client.get(f"/v1/loans/{LOAN}/status", headers=CLOSER).json()
    assert before["lifecycle_stage"] == "PRE_CLOSING_COLLECTION" and before["calc_receipt_id"] is None
    load_cd(env)
    s = env.client.get(f"/v1/loans/{LOAN}/status", headers=CLOSER).json()
    assert s["lifecycle_stage"] == "PRE_CLOSING_RECONCILIATION" and s["loan_version"] == 2
    assert (s["pending_cures_cents"], s["finance_charge_understatement_cents"]) == (61500, 49500)
    assert (s["apr_before_bps"], s["apr_corrected_bps"]) == ("711.6300", "712.8800")
    assert s["state_digest"] == env.loan(LOAN)["state_digest"] and s["state_digest"].startswith("sha256:")
    assert s["release_allowed"] is False and s["is_synthetic_demo"] is True
    # Out-of-scope loans look missing.
    assert env.client.get("/v1/loans/loan-demo-002/status", headers=auth("closer-limited")).status_code == 404


def test_decision_state_digest_lock(env):
    prop = env.propose(LOAN, correction_ops(load_cd(env)))
    current = env.loan(LOAN)["state_digest"]
    assert prop["expected_state_digest"] == current
    wrong = "sha256:" + "0" * 64
    err = env.decide(prop, expect=409, expected_state_digest=wrong)
    assert err["code"] == "STALE_STATE" and err["details"]["current_state_digest"] == current
    assert env.loan(LOAN)["version"] == 2  # nothing committed
    res = env.decide(prop, key="k2", expected_state_digest=current)
    assert res["loan_version"] == 3


def test_capability_tiers(env):
    by_tool = lambda who: {c["tool"]: c for c in env.client.get("/v1/capability-tiers", headers=who).json()["items"]}  # noqa: E731
    closer, approver = by_tool(CLOSER), by_tool(APPROVER)
    assert len(closer) == 9 and closer["record_human_decision"]["tier"] == "C"
    assert closer["record_human_decision"]["allowed_for_you"] is False and approver["record_human_decision"]["allowed_for_you"] is True
    assert by_tool(SAM)["create_assistance_case"]["allowed_for_you"] is True


# ----------------------------------------------------------------------------- boarding


def test_boarding_opens_servicing_account_once(env):
    assert env.client.get(f"/v1/loans/{LOAN}/payment-schedule", headers=CLOSER).json()["code"] == "NOT_BOARDED"
    loan = ready_for_external_review(env)
    event = simulate(env)
    assert event["final_cd_state_digest"] == loan["state_digest"] and all(event["boarding_checklist"].values())
    res = board(env, event)
    acct = res["servicing_account"]
    assert res["release_allowed"] is False
    # $400,000 at 7.000% for 360 months; hazard premium $1,500/yr escrowed monthly.
    assert (acct["monthly_pi_minor"], acct["monthly_escrow_minor"], acct["monthly_pitia_minor"]) == (266121, 12500, 278621)
    assert (acct["first_due_date"], acct["days_past_due"], acct["agent_access"]) == ("2027-02-01", 0, "read_only")

    sched = env.client.get(f"/v1/loans/{LOAN}/payment-schedule?count=2", headers=CLOSER).json()
    first = sched["rows"][0]
    assert (first["interest_minor"], first["principal_minor"], first["total_due_minor"]) == (233333, 32788, 278621)
    assert sched["rows"][1]["due_date"] == "2027-03-01" and sched["calc_receipt_id"].startswith("calc_")

    status = env.client.get(f"/v1/loans/{LOAN}/status", headers=CLOSER).json()
    assert status["lifecycle_stage"] == "BOARDED_TO_SERVICING" and status["servicing_account_id"] == acct["servicing_account_id"]
    # Replay is idempotent; a second confirmation for the same loan is refused.
    assert board(env, event, expect=200)["idempotent_replay"] is True
    assert board(env, simulate(env), expect=409)["code"] == "ALREADY_BOARDED"
    chain = env.client.get(f"/v1/loans/{LOAN}/audit", headers=AUDITOR).json()["items"]
    assert {"boarding.closing_confirmed", "servicing.account_activated"} <= {e["event_type"] for e in chain}
    assert env.client.get(f"/v1/loans/{LOAN}/audit/verify", headers=AUDITOR).json()["valid"] is True


def test_boarding_refuses_forged_stale_or_unready(env):
    load_cd(env)
    early = simulate(env)
    assert board(env, early, expect=409)["code"] == "LOAN_NOT_READY"
    ready_for_external_review(env)
    assert board(env, early, expect=409)["code"] == "STALE_STATE"  # signed against version 2

    good = simulate(env)
    tampered = copy.deepcopy(good)
    tampered["servicing_terms"]["initial_escrow_balance_cents"] = 999999
    assert board(env, tampered, expect=422)["code"] == "SIGNATURE_INVALID"
    unknown = copy.deepcopy(good)
    unknown["external_attestation"]["key_id"] = "not-a-key"
    assert board(env, unknown, expect=422)["code"] == "UNTRUSTED_ISSUER"
    incomplete = simulate(env, checklist_overrides={"hazard_binder_verified": False})
    assert board(env, incomplete, expect=422)["details"]["unconfirmed"] == ["hazard_binder_verified"]
    # Peers and read-only roles cannot submit; agents never can (human-only action).
    assert env.client.post("/v1/boarding/closing-confirmations", headers=APPROVER, json=good).status_code == 403
    assert env.client.get("/v1/servicing/accounts", headers=CLOSER).json()["items"] == []


def test_parity_check_rejects_a_trusted_issuer_that_contradicts_verdict(env, monkeypatch):
    """A correctly signed confirmation from a trusted issuer still cannot board facts Verdict's records contradict."""
    key = Ed25519PrivateKey.generate()
    pub = base64.b64encode(key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)).decode()
    settings = dataclasses.replace(env.settings, settlement_issuer_keys=(("title-key-1", "BEACON_TITLE", pub),))
    client = TestClient(create_app(settings, env.db))

    def signed(event):
        event["external_attestation"].update({"issuer": "BEACON_TITLE", "key_id": "title-key-1"})
        event["external_attestation"].pop("signature_ed25519", None)
        event["external_attestation"]["signature_ed25519"] = base64.b64encode(key.sign(signing_payload(event))).decode()
        return event

    ready_for_external_review(env)
    base = simulate(env)
    wrong_escrow = signed(copy.deepcopy(base))
    wrong_escrow["servicing_terms"]["monthly_escrow_cents"] = 9999
    wrong_escrow = signed(wrong_escrow)
    r = client.post("/v1/boarding/closing-confirmations", headers=CLOSER, json=wrong_escrow)
    assert r.status_code == 422 and r.json()["code"] == "BOARDING_PARITY_FAILED"
    assert r.json()["details"]["contradicted"] == ["monthly_escrow_cents"]
    # Committed versions are immutable, so model Verdict seeing an unverified wire destination at reconciliation time.
    real_reconcile = boarding.reconcile

    def unverified_wire(*args, **kwargs):
        out = real_reconcile(*args, **kwargs)
        out["facts"]["wire_destination_verified"] = False
        return out

    monkeypatch.setattr(boarding, "reconcile", unverified_wire)
    r = client.post("/v1/boarding/closing-confirmations", headers=CLOSER, json=signed(copy.deepcopy(base)))
    assert r.json()["code"] == "BOARDING_PARITY_FAILED" and "wire_destination_verified" in r.json()["details"]["contradicted"]
    real = signed({**copy.deepcopy(base), "external_attestation": {**base["external_attestation"], "is_synthetic_demo": False}})
    assert client.post("/v1/boarding/closing-confirmations", headers=CLOSER, json=real).json()["code"] == "NOT_SYNTHETIC"


# ----------------------------------------------------------------------------- inbound servicing assist


def intake(env, acct, final=True, key="hr-1", **extra):
    consent = post(env, f"/v1/servicing/accounts/{acct['servicing_account_id']}/consents",
                   {"channel": "PHONE", "category": "INFO", "source": "INBOUND_CALL"})
    body = {"servicing_account_id": acct["servicing_account_id"], "consent_id": consent["consent_id"], "hardship_type": "INCOME_REDUCTION",
            "income_change_pct": 40, "reserves_band": "UNDER_25K", "call_ref": "CA0001",
            "evidence_items": ["SIGNED_FORM_710", "HARDSHIP_STATEMENT", "RECENT_30_DAY_PAYSTUB"], "final": final, **extra}
    return consent, post(env, "/v1/servicing/hardship-reports", body, key=key)


def test_hardship_intake_never_fabricates_evidence(env):
    acct = boarded(env)
    _, draft = intake(env, acct, key="hr-draft", evidence_items=["HARDSHIP_STATEMENT"], reserves_band=None)
    assert draft["status"] == "DRAFT_INCOMPLETE" and draft["reserves_band"] == "UNDECLARED"
    assert draft["missing_items"] == ["SIGNED_FORM_710", "RECENT_30_DAY_PAYSTUB", "NON_RETIREMENT_RESERVES_DECLARATION"]
    consent, report = intake(env, acct, key="hr-final")
    assert report["status"] == "SUBMITTED" and report["missing_items"] == []
    # Same key, same body → same response; same key, different body → refused.
    body = {"servicing_account_id": acct["servicing_account_id"], "consent_id": consent["consent_id"], "hardship_type": "MEDICAL", "final": True}
    first = post(env, "/v1/servicing/hardship-reports", body, key="hr-replay")
    assert post(env, "/v1/servicing/hardship-reports", body, key="hr-replay")["idempotent_replay"] is True
    assert post(env, "/v1/servicing/hardship-reports", {**body, "hardship_type": "OTHER"}, key="hr-replay", expect=409)["code"] == \
        "IDEMPOTENCY_KEY_REUSED"
    assert first["status"] == "DRAFT_INCOMPLETE"
    assert post(env, "/v1/servicing/hardship-reports", body, who=CLOSER, key="x", expect=403)["code"] == "FORBIDDEN"
    assert post(env, "/v1/servicing/hardship-reports", body, expect=422)["code"] == "IDEMPOTENCY_KEY_REQUIRED"


def test_d2_1_01_blocks_unsolicited_workout_cases(env):
    acct = boarded(env)
    _, report = intake(env, acct)
    case_body = {"hardship_report_id": report["hardship_report_id"], "contact_channel": "VERIFIED_CALLBACK",
                 "proposed_pathways": ["FANNIE_IMMINENT_DEFAULT_REVIEW", "SHORT_TERM_FORBEARANCE_REVIEW"]}
    for trigger in ("PROACTIVE_SOLICITATION", "DELINQUENCY_EARLY_INTERVENTION"):
        err = post(env, "/v1/servicing/assistance-cases", {**case_body, "trigger_type": trigger}, key=f"c-{trigger}", expect=403)
        assert err["code"] == "POLICY_D2_1_01" and err["details"]["days_past_due"] == 0
    case = post(env, "/v1/servicing/assistance-cases", {**case_body, "trigger_type": "BORROWER_INITIATED_INBOUND"}, key="c-ok")
    assert case["status"] == "QUEUED_FOR_HUMAN_SPECIALIST" and case["evidence_completeness"] == "COMPLETE"
    clocks = case["regulatory_clocks"]
    assert (clocks["ack_notice_business_days"], clocks["imminent_default_decline_form_182_days"]) == (5, 30)
    assert case["prohibited_actions_notice"].startswith("No loan terms modified") and case["pathway_screen"] == []
    assert post(env, "/v1/servicing/assistance-cases", {**case_body, "trigger_type": "BORROWER_INITIATED_INBOUND"}, key="c-dup",
                expect=409)["code"] == "CASE_EXISTS"
    # Once 30+ days delinquent, early intervention is allowed.
    with env.db.tx() as conn:
        execute(conn, "UPDATE servicing_account SET days_past_due = 45 WHERE servicing_account_id = :a", a=acct["servicing_account_id"])
    _, report2 = intake(env, acct, key="hr-2")
    late = post(env, "/v1/servicing/assistance-cases", {**case_body, "hardship_report_id": report2["hardship_report_id"],
                                                        "trigger_type": "DELINQUENCY_EARLY_INTERVENTION"}, key="c-late")
    assert late["days_past_due_at_open"] == 45
    chain = env.client.get(f"/v1/loans/{LOAN}/audit", headers=AUDITOR).json()["items"]
    assert sum(e["event_type"] == "servicing.case.blocked" for e in chain) == 2  # every refusal is on the record
    # Review: claim, then close by the assigned specialist; the loan does not change.
    version = env.loan(LOAN)["version"]
    assert post(env, f"/v1/servicing/assistance-cases/{case['case_id']}/reviews", {"action": "CLAIM"}, expect=200)["status"] == "IN_REVIEW"
    closed = post(env, f"/v1/servicing/assistance-cases/{case['case_id']}/reviews",
                  {"action": "CLOSE", "outcome_code": "REFERRED_TO_LOSS_MITIGATION_UNDERWRITING"}, expect=200)
    assert closed["status"] == "CLOSED" and env.loan(LOAN)["version"] == version


def test_callbacks_respect_consent_window_and_do_not_contact(env):
    acct = boarded(env)
    consent, report = intake(env, acct)
    case = post(env, "/v1/servicing/assistance-cases", {"hardship_report_id": report["hardship_report_id"],
                                                        "trigger_type": "BORROWER_INITIATED_INBOUND", "contact_channel": "PHONE"}, key="c")
    base = {"servicing_account_id": acct["servicing_account_id"], "case_id": case["case_id"]}
    late_night = post(env, "/v1/servicing/callback-requests", {**base, "scheduled_for_utc": future_utc(2, 3)}, key="cb-night", expect=403)
    assert late_night["code"] == "OUTSIDE_CONTACT_WINDOW"
    ok = [post(env, "/v1/servicing/callback-requests", {**base, "scheduled_for_utc": future_utc(2 + i, 16)}, key=f"cb-{i}") for i in range(3)]
    assert all(c["status"] == "SCHEDULED" for c in ok)
    assert post(env, "/v1/servicing/callback-requests", {**base, "scheduled_for_utc": future_utc(6, 16)}, key="cb-4",
                expect=409)["code"] == "RETRY_CAP_REACHED"
    # STOP keyword: every consent revoked, every scheduled callback cancelled, new contact refused.
    rev = post(env, f"/v1/servicing/consents/{consent['consent_id']}/revocations", {"method": "OPT_OUT_KEYWORD"}, expect=200)
    assert rev["do_not_contact"] is True and sorted(rev["callbacks_cancelled"]) == sorted(c["callback_id"] for c in ok)
    view = env.client.get(f"/v1/servicing/accounts/{acct['servicing_account_id']}", headers=SAM).json()
    assert view["do_not_contact"] is True and {c["status"] for c in view["callbacks"]} == {"CANCELLED"}
    assert post(env, "/v1/servicing/callback-requests", {**base, "scheduled_for_utc": future_utc(7, 16)}, key="cb-5",
                expect=403)["code"] == "DO_NOT_CONTACT"
    assert post(env, f"/v1/servicing/accounts/{acct['servicing_account_id']}/consents",
                {"channel": "PHONE", "category": "INFO", "source": "VERIFIED_CALLBACK"}, expect=403)["code"] == "DO_NOT_CONTACT"
    released = post(env, f"/v1/servicing/accounts/{acct['servicing_account_id']}/consents",
                    {"channel": "PHONE", "category": "INFO", "source": "INBOUND_CALL", "releases_do_not_contact": True})
    assert released["active"] is True


@pytest.mark.parametrize("note", ["your fee is waived", "payments are paused", "you are approved", "you qualify for a modification"])
def test_outreach_drafts_block_promises(env, note):
    acct = boarded(env)
    _, report = intake(env, acct)
    case = post(env, "/v1/servicing/assistance-cases", {"hardship_report_id": report["hardship_report_id"],
                                                        "trigger_type": "BORROWER_INITIATED_INBOUND", "contact_channel": "PHONE"}, key="c")
    body = {"case_id": case["case_id"], "template_key": "CASE_ACKNOWLEDGEMENT", "channel": "PHONE"}
    err = post(env, "/v1/servicing/outreach-drafts", {**body, "variables": {"first_name": f"Maria, {note}"}}, expect=403)
    assert err["code"] == "PROMISE_LANGUAGE_BLOCKED"
    draft = post(env, "/v1/servicing/outreach-drafts", {**body, "variables": {"first_name": "Maria"}})
    assert draft["status"] == "PENDING_HUMAN_REVIEW" and draft["sent"] is False and case["case_id"] in draft["body"]
    assert post(env, "/v1/servicing/outreach-drafts", {**body, "channel": "EMAIL"}, expect=403)["code"] == "CONSENT_REQUIRED"
    assert post(env, "/v1/servicing/outreach-drafts", {**body, "template_key": "FREEFORM"}, expect=422)["code"] == "UNKNOWN_TEMPLATE"
