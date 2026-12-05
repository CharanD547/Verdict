"""Round 21 — adversarial verification of the authoritative disclosure gate.

The policy these tests pin down: the *document of record* is the newest closing-disclosure upload that was not
refused. A refused upload is not a disclosure, so it can neither become the document of record, nor supersede a
younger upload, nor hide an intake that is still unresolved. A loan with no closing disclosure at all is not held.
The hold is derived from intake state and never stored, so the case view, the list filter, the dashboard totals,
the workflow, the evaluation, proposal create/decide and boarding all project one answer.

These are failing-first against the previous round: `document_of_record` did not exist, the gate derived from the
newest upload plus "any APPLIED ever", and a refused upload could discard a valid upload that was still in flight.
"""

from __future__ import annotations

import base64
import io
import json

import pytest
from pypdf import PdfWriter
from sqlalchemy import text

from mortgage import organizations
from mortgage.db import clock, insert, new_id, one
from mortgage.services import artifacts, boarding
from mortgage.services.accounts import new_invitation
from mortgage.services.loans import DISCLOSURE_HELD, disclosure_gate
from mortgage.worker.main import Worker
from tests.integration.test_round13_disclosure_recovery import (CD_FIXTURE, DISCLOSURE_HOLD, SAMPLE, Case, accept,
                                                                accepted_closing_disclosure, ok, prepare)
from tests.integration.test_scenarios import correction_ops

# ----------------------------------------------------------------------------- helpers


def document(*, revision: int | None = None, loan_ref: str | None = None) -> bytes:
    value = json.loads(json.dumps(CD_FIXTURE))
    if revision is not None:
        value["closing_disclosure"]["revision"] = revision
    if loan_ref is not None:
        value["loan_external_ref"] = loan_ref
    return json.dumps(value).encode()


def blank_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(case: Case, data: bytes, *, mime: str = "application/json", filename: str = "round21") -> dict:
    return ok(case.client.post(f"/v1/loans/{case.loan_id}/artifacts", headers=case.closer, json={
        "kind": "closing_disclosure", "mime": mime, "filename": filename,
        "content_base64": base64.b64encode(data).decode()}), 202)


def ingest(case: Case, settings, db, artifact_id: str) -> dict:
    """Drive one artifact through intake directly, so a test can choose the completion order."""
    worker = Worker(db, settings, worker_id="round21")
    return artifacts.ingest(worker._ctx(case.tenant_id, "round21"), worker.store, artifact_id)


def gate(case: Case, loan_id: str | None = None) -> dict:
    with case.db.read() as conn:
        return disclosure_gate(conn, case.tenant_id, loan_id or case.loan_id)


def sql_held(case: Case, loan_id: str | None = None) -> int:
    with case.db.read() as conn:
        return one(conn, f"SELECT {DISCLOSURE_HELD} AS held FROM loan l WHERE l.tenant_id = :t AND l.loan_id = :l",
                   t=case.tenant_id, l=loan_id or case.loan_id)["held"]


def add_artifact(case: Case, state: str, *, artifact_id: str | None = None, loan_id: str | None = None,
                 received_at: str | None = None, reason: str | None = None) -> str:
    """Insert one intake row in a chosen state and time, to shape a sequence the API cannot be talked into."""
    artifact_id = artifact_id or new_id("art")
    stamp = received_at or clock.iso()
    with case.db.tx() as conn:
        insert(conn, "artifact", {
            "tenant_id": case.tenant_id, "artifact_id": artifact_id, "loan_id": loan_id or case.loan_id,
            "sha256": artifact_id.replace("art-", "").ljust(64, "0")[:64], "object_key": f"test/{artifact_id}",
            "mime": "application/json", "size_bytes": 2, "kind": "closing_disclosure", "source": "test:round21",
            "received_by": "system", "received_at": stamp, "classification": "synthetic",
        })
        insert(conn, "artifact_processing", {"tenant_id": case.tenant_id, "artifact_id": artifact_id, "state": state,
                                             "reason": reason, "job_id": None, "updated_at": stamp})
    return artifact_id


def add_member(case: Case, role: str, subject: str) -> dict:
    with case.db.tx() as conn:
        principal_id = organizations._member(conn, case.tenant_id, subject, f"Synthetic {subject}", role, active=False)
        invitation = new_invitation(conn, case.tenant_id, principal_id, "enroll", "operator")
    return accept(case.client, invitation)


# ----------------------------------------------------------------------------- sequences


def test_evidence_only_intake_stays_visible_when_a_later_upload_is_refused(tmp_path):
    """Sequence: APPLIED → EVIDENCE_ONLY → REJECTED. The refusal must not hide the unresolved intake."""
    case, settings, db = prepare(tmp_path)
    try:
        accepted_closing_disclosure(case, settings, db)
        version = case.loan()["version"]
        assert upload(case, blank_pdf(), mime="application/pdf", filename="scanned")["state"] == "QUARANTINED"
        Worker(db, settings, worker_id="round21").run_until_idle()
        refused = upload(case, document(loan_ref="SYN-SOMEBODY-ELSE"), filename="wrong-loan")
        Worker(db, settings, worker_id="round21").run_until_idle()
        assert case.evidence(refused["artifact_id"])["processing"]["state"] == "REJECTED"

        view = case.loan()
        assert view["readiness"] == "HELD", "a refusal must not release an intake that is still unresolved"
        assert view["workflow"]["disclosure_state"] == "REJECTED", "the newest upload is still reported"
        assert view["workflow"]["disclosure_of_record_state"] == "EVIDENCE_ONLY", "the governing upload is named"
        reasons = " | ".join(view["workflow"]["disclosure_reasons"])
        assert "manual review" in reasons and "different loan" in reasons, reasons
        assert case.evaluate().status_code == 409
        assert view["version"] == version and sql_held(case) == 1

        # Recovery is a plain upload; no hold-clearing operation exists.
        upload(case, document(revision=3), filename="recovered")
        Worker(db, settings, worker_id="round21").run_until_idle()
        assert case.loan()["readiness_reason"] != DISCLOSURE_HOLD
        assert case.evaluate().status_code == 200
    finally:
        case.db.engine.dispose()


def test_in_flight_intake_stays_held_when_a_newer_upload_is_refused(tmp_path):
    """Sequence: APPLIED → QUARANTINED → REJECTED. The case waits for the worker, not for the closer."""
    case, settings, db = prepare(tmp_path)
    try:
        accepted_closing_disclosure(case, settings, db)
        in_flight = upload(case, document(revision=2), filename="in-flight")
        refused = upload(case, document(loan_ref="SYN-SOMEBODY-ELSE"), filename="wrong-loan")
        assert ingest(case, settings, db, refused["artifact_id"])["state"] == "REJECTED"

        view = case.loan()
        assert view["readiness"] == "HELD"
        assert view["workflow"]["disclosure_of_record_state"] == "QUARANTINED"
        assert view["workflow"]["responsible_role"] == "system", "intake, not the closer, must finish first"
        assert view["workflow"]["next_action"] is None

        assert ingest(case, settings, db, in_flight["artifact_id"])["state"] == "APPLIED"
        assert case.loan()["readiness_reason"] != DISCLOSURE_HOLD
    finally:
        case.db.engine.dispose()


def test_a_refused_upload_cannot_supersede_an_older_valid_upload(tmp_path):
    """Sequence: a refused upload, then an older in-flight job completing. The valid upload must still apply."""
    case, settings, db = prepare(tmp_path)
    try:
        starting_version = case.loan()["version"]
        valid = upload(case, document(revision=2), filename="valid")
        refused = upload(case, document(loan_ref="SYN-SOMEBODY-ELSE"), filename="wrong-loan")
        assert ingest(case, settings, db, refused["artifact_id"])["state"] == "REJECTED"

        applied = ingest(case, settings, db, valid["artifact_id"])
        assert applied["state"] == "APPLIED", "a refused upload must not discard a valid one"
        view = case.loan()
        assert view["version"] == starting_version + 1 and view["readiness_reason"] != DISCLOSURE_HOLD
        assert view["snapshot"]["disclosures"]["cd"]["source_artifact_id"] == valid["artifact_id"]
        assert case.evaluate().status_code == 200
    finally:
        case.db.engine.dispose()


def test_equal_timestamps_resolve_to_one_deterministic_document_of_record(tmp_path):
    """Sequence: multiple uploads with equal timestamps. The artifact id breaks the tie, never chance."""
    case, settings, db = prepare(tmp_path)
    try:
        stamp = clock.iso()
        add_artifact(case, "APPLIED", artifact_id="art-tie-1", received_at=stamp)
        add_artifact(case, "REJECTED", artifact_id="art-tie-2", received_at=stamp)
        assert gate(case)["state"] == "REJECTED", "the newest row is what the client last sent"
        assert gate(case)["of_record_state"] == "APPLIED"
        assert gate(case)["hold"] is False and sql_held(case) == 0
        assert gate(case) == gate(case), "the same rows always resolve the same way"

        add_artifact(case, "QUARANTINED", artifact_id="art-tie-3", received_at=stamp)
        assert gate(case)["of_record_state"] == "QUARANTINED"
        assert gate(case)["hold"] is True and sql_held(case) == 1
        assert case.loan()["readiness"] == "HELD"
    finally:
        case.db.engine.dispose()


@pytest.mark.parametrize(("shape", "states", "held"), [
    (0, (), False),
    (1, ("QUARANTINED",), True),
    (2, ("APPLIED",), False),
    (3, ("EVIDENCE_ONLY",), True),
    (4, ("REJECTED",), True),
    (5, ("APPLIED", "REJECTED"), False),
    (6, ("REJECTED", "APPLIED"), False),
    (7, ("APPLIED", "EVIDENCE_ONLY"), True),
    (8, ("APPLIED", "EVIDENCE_ONLY", "REJECTED"), True),
    (9, ("REJECTED", "REJECTED"), True),
    (10, ("APPLIED", "QUARANTINED"), True),
])
def test_one_authority_projects_the_same_hold_everywhere(tmp_path, shape, states, held):
    """The gate, its SQL twin, the case view, the list filter, the workflow, boarding and evaluation agree."""
    case, _, db = prepare(tmp_path)
    try:
        loan = ok(case.client.post("/v1/loans", headers={**case.closer, "Idempotency-Key": f"matrix-{shape}"},
                                  json={"external_ref": f"SYN-R21-{shape}", "terms": terms()}), 201)
        for index, state in enumerate(states, start=1):
            add_artifact(case, state, artifact_id=f"art-m{index:02d}", loan_id=loan["loan_id"])
        with case.db.read() as conn:
            gated = disclosure_gate(conn, case.tenant_id, loan["loan_id"])
            twin = one(conn, f"SELECT {DISCLOSURE_HELD} AS held FROM loan l WHERE l.tenant_id = :t AND l.loan_id = :l",
                       t=case.tenant_id, l=loan["loan_id"])["held"]
        listed = {item["loan_id"]: item for item in ok(case.client.get("/v1/loans?limit=100", headers=case.closer))["items"]}
        filtered = {item["loan_id"] for item in ok(case.client.get("/v1/loans?readiness=HELD&limit=100", headers=case.closer))["items"]}
        detail = ok(case.client.get(f"/v1/loans/{loan['loan_id']}", headers=case.closer))
        dashboard = ok(case.client.get("/v1/dashboard", headers=case.closer))
        evaluation = case.client.post(f"/v1/loans/{loan['loan_id']}/evaluations",
                                      headers={**case.closer, "Idempotency-Key": f"matrix-eval-{shape}"},
                                      json={"expected_version": 1})

        assert gated["hold"] is held, gated
        assert twin == int(held)
        assert (detail["readiness"] == "HELD") is held
        assert (detail["readiness_reason"] == DISCLOSURE_HOLD) is held
        assert (loan["loan_id"] in filtered) is held
        assert (listed[loan["loan_id"]]["readiness"] == "HELD") is held
        assert (detail["workflow"]["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW") is held
        assert (evaluation.status_code == 409) is held
        if held:
            assert evaluation.json()["code"] == DISCLOSURE_HOLD
            assert "RUN_EVALUATION" not in detail["workflow"]["available_operations"]
            proposal = case.client.post(f"/v1/loans/{loan['loan_id']}/proposals",
                                        headers={**case.closer, "Idempotency-Key": f"matrix-proposal-{shape}"},
                                        json={"action_type": "CORRECTION", "expected_version": 1, "ops": [], "reason": "shape"})
            assert proposal.status_code == 409 and proposal.json()["code"] == DISCLOSURE_HOLD, \
                "proposal creation reads the same gate as the view"
        else:
            assert evaluation.status_code == 200
            assert ok(evaluation)["is_current"] is True, "the evaluation service reads the same gate"
        assert dashboard["held_count"] >= (1 if held else 0)
        assert sum(1 for item in listed.values() if item["readiness"] == "HELD") == dashboard["held_count"]
    finally:
        case.db.engine.dispose()


def test_a_persisted_hold_from_the_previous_release_is_normalised_on_upgrade(tmp_path):
    """Sequence: an existing database carrying a previously persisted disclosure hold."""
    case, settings, db = prepare(tmp_path)
    try:
        accepted_closing_disclosure(case, settings, db)
        with db.tx() as conn:
            conn.execute(text("""UPDATE loan SET readiness = 'HELD', readiness_reason = :r
                                  WHERE tenant_id = :t AND loan_id = :l"""),
                         {"r": DISCLOSURE_HOLD, "t": case.tenant_id, "l": case.loan_id})
            conn.execute(text("DELETE FROM schema_migrations WHERE version LIKE '0015%'"))

        legacy = case.loan()
        assert legacy["readiness_reason"] == DISCLOSURE_HOLD, "the stored hold the old release wrote"
        assert gate(case)["hold"] is False and sql_held(case) == 0, "the derived authority never stored it"
        assert legacy["workflow"]["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW", "the stale row used to drive the workflow"
        assert "PROPOSE_CORRECTION" in legacy["workflow"]["available_operations"], \
            "capabilities were already derived, so the stored hold only disagreed where readiness was read"

        assert db.migrate() == ["0015_disclosure_hold_derived.sqlite.sql"]
        repaired = case.loan()
        assert repaired["readiness_reason"] != DISCLOSURE_HOLD
        assert repaired["workflow"]["stage"] != "DISCLOSURE_PROCESSING_OR_REVIEW"
        assert repaired["latest_evaluation_id"] == legacy["latest_evaluation_id"]
        assert "PROPOSE_CORRECTION" in repaired["workflow"]["available_operations"]
        assert case.evaluate().status_code == 200
    finally:
        case.db.engine.dispose()


def test_a_refused_upload_with_a_pending_approval_does_not_strand_the_case(tmp_path):
    """Sequence: a refused upload while an independent approval is pending."""
    case, settings, db = prepare(tmp_path)
    try:
        accepted_closing_disclosure(case, settings, db)
        approver = add_member(case, "approver", "approver")
        loan = case.loan()
        evaluation = ok(case.client.get(f"/v1/evaluations/{loan['latest_evaluation_id']}", headers=case.closer))
        ops = correction_ops(evaluation)

        def propose(key: str) -> dict:
            return ok(case.client.post(f"/v1/loans/{case.loan_id}/proposals", headers={**case.closer, "Idempotency-Key": key},
                                       json={"action_type": "CORRECTION", "expected_version": loan["version"], "ops": ops,
                                             "reason": "round 21"}), 201)

        def decide(proposal: dict, key: str):
            return case.client.post(f"/v1/proposals/{proposal['proposal_id']}/decisions",
                                    headers={**approver, "Idempotency-Key": key},
                                    json={"decision": "APPROVE", "expected_version": proposal["expected_version"],
                                          "intent_hash": proposal["intent_hash"], "reason_code": "VERIFIED_CORRECTION"})

        proposal = propose("r21-proposal")
        assert ok(case.client.get("/v1/approvals", headers=approver))["items"][0]["can_decide"] is True
        upload(case, document(loan_ref="SYN-SOMEBODY-ELSE"), filename="wrong-loan")
        Worker(db, settings, worker_id="round21").run_until_idle()
        assert case.loan()["readiness_reason"] != DISCLOSURE_HOLD, "the refusal leaves the accepted document in force"
        stale = decide(proposal, "r21-decide")
        assert stale.status_code == 409 and stale.json()["details"]["status"] == "STALE", \
            "an in-flight disclosure stales a pending approval by design; it is not re-armed afterwards"

        # Nothing is stranded: the same correction is proposed and decided at the unchanged version. The approvals
        # read model must agree with the decision endpoint — a refused upload on top of an accepted document used to
        # mark the row undecidable while POST /decisions would have accepted it.
        retry = propose("r21-proposal-2")
        listed = {row["proposal_id"]: row for row in ok(case.client.get("/v1/approvals", headers=approver))["items"]}
        assert listed[retry["proposal_id"]]["can_decide"] is True and listed[retry["proposal_id"]]["decide_blocker"] is None
        decision = decide(retry, "r21-decide-2")
        assert decision.status_code == 200, decision.text
        assert case.loan()["version"] == loan["version"] + 1
        assert ok(case.client.get(f"/v1/loans/{case.loan_id}/audit/verify", headers=case.closer))["valid"] is True
    finally:
        case.db.engine.dispose()


def test_boarding_cannot_use_an_evaluation_under_a_hold(tmp_path):
    """Boarding projects the same authority: it never reconciles against a document of record that is unresolved."""
    case, settings, db = prepare(tmp_path)
    try:
        accepted_closing_disclosure(case, settings, db)

        def plan() -> dict:
            with case.db.read() as conn:
                return boarding.reconcile(conn, case.tenant_id,
                                          one(conn, "SELECT * FROM loan WHERE tenant_id = :t AND loan_id = :l",
                                              t=case.tenant_id, l=case.loan_id))

        assert plan()["evaluation"] is not None
        upload(case, document(revision=2), filename="in-flight")
        held = plan()
        assert held["evaluation"] is None, "boarding cannot board on an intake that is still unresolved"
        assert held["facts"]["trid_cures_settled"] is False
        Worker(db, settings, worker_id="round21").run_until_idle()
        assert plan()["evaluation"] is not None
    finally:
        case.db.engine.dispose()


def terms():
    baseline = json.loads((SAMPLE / "loan.json").read_bytes())
    return {key: baseline["loan"][key] for key in
            ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}
