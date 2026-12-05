"""Round 4 regressions for defects found in the backend audit.

Every test here fails against the accepted Round 3 baseline and passes after the
targeted corrections in `arbiter/rules.py`, `services/queries.py`, `services/loans.py`,
`services/drafts.py`, `services/artifacts.py`, `services/proposals.py`, `services/audit.py`
and `api/app.py`.
"""

from __future__ import annotations

import json
from datetime import timedelta

from fastapi.testclient import TestClient

from mortgage import organizations
from mortgage.api.app import create_app
from mortgage.arbiter import rules
from mortgage.db import ROOT, Database, Settings, clock, execute, one
from mortgage.errors import Unauthenticated
from mortgage.services import accounts, drafts, queries, sessions
from mortgage.worker.main import Worker

PASSPHRASE = "synthetic closing account"
ORIGIN = {"Origin": "http://127.0.0.1", "X-Verdict-Request": "1"}
SAMPLE = ROOT / "fixtures" / "synthetic" / "scenario_a"


# --------------------------------------------------------------------------- helpers


def ok(response, status=200):
    assert response.status_code == status, (response.status_code, response.text)
    return response.json()


def auth(identity, key=None):
    headers = {"Authorization": f"Bearer {identity['token']}"}
    if key is not None:
        headers["Idempotency-Key"] = key
    return headers


def keyed(headers, key):
    return {**headers, "Idempotency-Key": key}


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


def client_for(settings, db):
    return TestClient(create_app(settings, db), base_url="http://127.0.0.1")


def setup(tmp_path):
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"test-only")
    return settings, Database(settings.database_url)


def loan_terms():
    baseline = json.loads((SAMPLE / "loan.json").read_bytes())
    return {key: baseline["loan"][key] for key in ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}


def add_proposal(db, tenant, loan_id, evaluation_id, proposal_id, created_at, *, created_by="synthetic-closer"):
    """Insert a read-model fixture proposal. Valid JSON intent and an existing evaluation are required."""
    with db.tx() as conn:
        pack = one(conn, "SELECT rule_pack_id FROM rule_pack LIMIT 1")["rule_pack_id"]
        version = one(conn, "SELECT current_version FROM loan WHERE tenant_id = :t AND loan_id = :l", t=tenant, l=loan_id)["current_version"]
        digest = one(conn, "SELECT snapshot_hash FROM loan_version WHERE tenant_id = :t AND loan_id = :l AND version = :v",
                     t=tenant, l=loan_id, v=version)["snapshot_hash"]
        execute(conn, """INSERT INTO proposal (tenant_id, proposal_id, loan_id, action_type, expected_version, evaluation_id,
                             rule_pack_id, intent_json, intent_hash, preview_json, status, status_reason, expires_at, created_by,
                             created_at, updated_at)
                         VALUES (:t, :p, :l, 'READY_FOR_EXTERNAL_REVIEW', :v, :e, :rp, :intent, :ih, '{}', 'PENDING_REVIEW', NULL,
                                 :ex, :cb, :c, :c)""",
                t=tenant, p=proposal_id, l=loan_id, v=version, e=evaluation_id, rp=pack,
                intent=json.dumps({"snapshot_hash": digest, "ops": []}), ih="0" * 64,
                ex=clock.iso(clock.now() + timedelta(hours=4)), cb=created_by, c=created_at)


def fee(key, amount, category, payer="BORROWER"):
    return {"fee_key": key, "amount_minor": amount, "tolerance_category": category, "payer": payer,
            "provider_choice": "BORROWER_SELECTED", "finance_charge": False}


def snapshot(le_fees, cd_fees, credit=0):
    return {"disclosures": {"le": {"fees": le_fees}, "cd": {"fees": cd_fees}}, "cure_credit_minor": credit}


def by_rule(results):
    return {result.rule_id: result for result in results}


# --------------------------------------------------------------------------- finance


def test_closing_disclosure_cannot_relabel_a_zero_tolerance_fee():
    """The Loan Estimate owns the tolerance classification. A Closing Disclosure that restates the same
    fee as UNLIMITED must not escape the zero-tolerance bucket, because the CD is untrusted intake."""
    baseline = [fee("orig", 100000, "ZERO"), fee("svc", 10000, "TEN_PERCENT")]
    honest = [fee("orig", 200000, "ZERO"), fee("svc", 10000, "TEN_PERCENT")]
    disguised = [fee("orig", 200000, "UNLIMITED"), fee("svc", 10000, "TEN_PERCENT")]

    control = by_rule(rules.reconcile_trid(snapshot(baseline, honest), {"ten_percent_tolerance": "0.10"}))
    sneaky = by_rule(rules.reconcile_trid(snapshot(baseline, disguised), {"ten_percent_tolerance": "0.10"}))

    assert control["TRID_ZERO"].amount_minor == 100000
    assert sneaky["TRID_ZERO"].amount_minor == control["TRID_ZERO"].amount_minor
    assert sneaky["TRID_ZERO"].status is control["TRID_ZERO"].status
    assert sneaky["TRID_CURE"].amount_minor == 100000


def test_closing_disclosure_cannot_relabel_a_ten_percent_fee():
    baseline = [fee("orig", 100000, "ZERO"), fee("svc", 10000, "TEN_PERCENT")]
    disguised = [fee("orig", 100000, "ZERO"), fee("svc", 50000, "UNLIMITED")]

    result = by_rule(rules.reconcile_trid(snapshot(baseline, disguised), {"ten_percent_tolerance": "0.10"}))

    assert result["TRID_TEN"].amount_minor == 39000
    assert result["TRID_CURE"].amount_minor == 39000


def test_closing_disclosure_cannot_move_a_zero_tolerance_fee_off_the_borrower():
    baseline = [fee("orig", 100000, "ZERO")]
    disguised = [fee("orig", 150000, "ZERO", payer="SELLER")]

    result = by_rule(rules.reconcile_trid(snapshot(baseline, disguised), {"ten_percent_tolerance": "0.10"}))

    assert result["TRID_ZERO"].amount_minor == 50000


def test_representative_fixture_is_unchanged():
    loan = json.loads((SAMPLE / "loan.json").read_bytes())
    disclosure = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())["closing_disclosure"]
    result = by_rule(rules.reconcile_trid(
        {"disclosures": {"le": loan["disclosures"]["le"], "cd": disclosure}, "cure_credit_minor": loan.get("cure_credit_minor", 0)},
        {"ten_percent_tolerance": "0.10"}))

    assert result["TRID_ZERO"].amount_minor == 49500
    assert result["TRID_TEN"].amount_minor == 12000
    assert result["TRID_CURE"].amount_minor == 61500


def test_independent_synthetic_case_matches_hand_calculation():
    """Different magnitudes, independently computed: zero 1500, 10% cap 163240 against 190500, excess 27260."""
    baseline = [fee("orig", 250000, "ZERO"), fee("svc", 128400, "TEN_PERCENT"), fee("title", 20000, "TEN_PERCENT")]
    actual = [fee("orig", 251500, "ZERO"), fee("svc", 170000, "TEN_PERCENT"), fee("title", 20500, "TEN_PERCENT")]

    result = by_rule(rules.reconcile_trid(snapshot(baseline, actual), {"ten_percent_tolerance": "0.10"}))

    assert result["TRID_ZERO"].amount_minor == 1500
    assert result["TRID_TEN"].amount_minor == 27260
    assert result["TRID_CURE"].amount_minor == 28760


# --------------------------------------------------------------------------- scoped read models


def test_approval_queue_filters_scope_before_its_window(tmp_path, monkeypatch):
    """A loan-scoped approver must still see the proposal on their loan when newer proposals for
    other loans fill the tenant-wide window."""
    settings, db = setup(tmp_path)
    disclosure = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())
    disclosure["loan_external_ref"] = "SYN-REFINE-APPROVALS"
    artifact = {"kind": "closing_disclosure", "mime": "application/json", "filename": "synthetic-disclosure",
                "content_base64": __import__("base64").b64encode(json.dumps(disclosure).encode()).decode()}
    estimate = json.loads((SAMPLE / "loan.json").read_bytes())["disclosures"]["le"]

    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic approval scope office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        approver_invite, approver = enroll(client, admin, "approver", "approver")

        terms = loan_terms()
        created = [ok(client.post("/v1/loans", headers=keyed(closer, f"scope-{n}"),
                                  json={"external_ref": ref, "terms": terms}), 201)
                   for n, ref in enumerate((disclosure["loan_external_ref"], "SYN-REFINE-OTHER-1", "SYN-REFINE-OTHER-2"))]
        first = created[0]["loan_id"]
        ok(client.patch(f"/v1/loans/{first}", headers=keyed(closer, "scope-estimate"),
                        json={"expected_version": 1, "loan_estimate": estimate}), 200)
        ok(client.post(f"/v1/loans/{first}/artifacts", headers=keyed(closer, "scope-disclosure"), json=artifact), 202)
        Worker(db, settings).run_until_idle()
        evaluation = ok(client.post(f"/v1/loans/{first}/evaluations", headers=keyed(closer, "scope-eval"),
                                    json={"expected_version": 3}))

        now = clock.iso()
        older = clock.iso(clock.now() - timedelta(hours=6))
        add_proposal(db, tenant, first, evaluation["evaluation_id"], "prop-scoped", older)
        add_proposal(db, tenant, created[1]["loan_id"], evaluation["evaluation_id"], "prop-other-1", now)
        add_proposal(db, tenant, created[2]["loan_id"], evaluation["evaluation_id"], "prop-other-2", now)
        with db.tx() as conn:
            execute(conn, "UPDATE membership SET loan_scope_json = :j WHERE tenant_id = :t AND principal_id = :p",
                    j=json.dumps([first]), t=tenant, p=approver_invite["principal_id"])

        monkeypatch.setattr(queries, "APPROVALS_WINDOW", 2)
        items = ok(client.get("/v1/approvals", headers=approver))["items"]
        assert [item["proposal_id"] for item in items] == ["prop-scoped"]
        assert items[0]["can_decide"] is True

        monkeypatch.setattr(queries, "APPROVALS_WINDOW", 500)
        everything = {item["proposal_id"] for item in ok(client.get("/v1/approvals", headers=approver))["items"]}
        assert everything == {"prop-scoped"}, "a scoped approver must never see another loan's proposal"


def test_counterparty_task_list_filters_before_its_window(tmp_path, monkeypatch):
    """A counterparty's own open task must not fall out of an unscoped tenant-wide window."""
    settings, db = setup(tmp_path)
    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic counterparty scope office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        first = organizations.enroll(db, tenant, "insurer-one", "Synthetic Insurer One", "insurance_peer", 1,
                                     counterparty_org="insurer-one")
        other = organizations.enroll(db, tenant, "insurer-two", "Synthetic Insurer Two", "insurance_peer", 1,
                                     counterparty_org="insurer-two")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "task-scope-loan"),
                              json={"external_ref": "SYN-REFINE-TASKS", "terms": loan_terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}/tasks"
        mine = ok(client.post(path, headers=keyed(closer, "task-mine"),
                              json={"kind": "INSURANCE_BINDER", "assignee_principal_id": first["principal_id"]}), 201)
        for index in (1, 2):
            ok(client.post(path, headers=keyed(closer, f"task-other-{index}"),
                           json={"kind": "INSURANCE_BINDER", "assignee_principal_id": other["principal_id"]}), 201)

        monkeypatch.setattr(queries, "ASSIGNED_TASKS_WINDOW", 2)
        items = ok(client.get("/v1/assigned-tasks", headers=auth(first)))["items"]
        assert [item["task_id"] for item in items] == [mine["task_id"]]
        assert ok(client.get("/v1/assigned-tasks", headers=auth(other)))["items"]


# --------------------------------------------------------------------------- authority and idempotency


def test_evaluation_write_rechecks_revoked_authority_inside_its_transaction(tmp_path, monkeypatch):
    """Every authenticated human write must pass the workspace credential fence. The evaluation route
    opened the raw database transaction, so a revoked session could still commit."""
    settings, db = setup(tmp_path)
    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic revocation office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "fence-loan"),
                              json={"external_ref": "SYN-REFINE-FENCE", "terms": loan_terms()}), 201)

        def revoked(*_args, **_kwargs):
            raise Unauthenticated("unknown, revoked or expired credential")

        monkeypatch.setattr(sessions, "verify_workspace_credential", revoked)
        response = client.post(f"/v1/loans/{loan['loan_id']}/evaluations", headers=keyed(closer, "fence-eval"),
                               json={"expected_version": 1})
        assert response.status_code == 401, response.text
        with db.read() as conn:
            assert one(conn, "SELECT COUNT(*) AS n FROM evaluation")["n"] == 0


def test_concurrent_reference_collision_is_a_conflict_not_a_server_error(tmp_path, monkeypatch):
    """A unique-constraint loss on (tenant_id, external_ref) must map to 409 LOAN_REF_EXISTS.
    The pre-check is bypassed here to reproduce the interleaving deterministically."""
    settings, db = setup(tmp_path)
    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic collision office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        body = {"external_ref": "SYN-REFINE-COLLIDE", "terms": loan_terms()}
        ok(client.post("/v1/loans", headers=keyed(closer, "collision-one"), json=body), 201)

        real_one = drafts.one

        def racy(conn, sql, **params):
            if isinstance(sql, str) and sql.startswith("SELECT 1 FROM loan WHERE tenant_id = :t AND external_ref"):
                return None
            return real_one(conn, sql, **params)

        monkeypatch.setattr(drafts, "one", racy)
        response = client.post("/v1/loans", headers=keyed(closer, "collision-two"), json=body)
        assert response.status_code == 409, response.text
        assert response.json()["code"] == "LOAN_REF_EXISTS"


# --------------------------------------------------------------------------- document intake recovery


def test_dead_lettered_ingest_is_recoverable_by_reupload(tmp_path):
    """A re-upload of the same bytes must revive an ingest job that exhausted its retry budget,
    otherwise the loan stays HELD and every evaluation fails on the unresolved disclosure."""
    settings, db = setup(tmp_path)
    disclosure = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())
    disclosure["loan_external_ref"] = "SYN-REFINE-RECOVER"
    artifact = {"kind": "closing_disclosure", "mime": "application/json", "filename": "synthetic-disclosure",
                "content_base64": __import__("base64").b64encode(json.dumps(disclosure).encode()).decode()}
    estimate = json.loads((SAMPLE / "loan.json").read_bytes())["disclosures"]["le"]

    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic recovery office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "recover-loan"),
                              json={"external_ref": "SYN-REFINE-RECOVER", "terms": loan_terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}"
        ok(client.patch(path, headers=keyed(closer, "recover-estimate"),
                        json={"expected_version": 1, "loan_estimate": estimate}), 200)
        uploaded = ok(client.post(path + "/artifacts", headers=keyed(closer, "recover-upload"), json=artifact), 202)
        with db.tx() as conn:
            execute(conn, """UPDATE job SET state = 'DEAD', attempt = max_attempts, last_error = 'synthetic exhausted budget',
                                lease_owner = NULL, lease_expires_at = NULL WHERE job_id = :j""", j=uploaded["job_id"])

        replay = ok(client.post(path + "/artifacts", headers=keyed(closer, "recover-reupload"), json=artifact), 202)
        assert replay["duplicate"] is True
        assert replay.get("requeued") is True, "a dead-lettered ingest must be re-enqueued by a re-upload"

        Worker(db, settings).run_until_idle()
        fields = ok(client.get(f"/v1/artifacts/{uploaded['artifact_id']}/evidence", headers=closer))
        assert fields["processing"]["state"] == "APPLIED"
        # The recovered disclosure must clear the hold, so reconciliation is possible again.
        ok(client.post(path + "/evaluations", headers=keyed(closer, "recover-eval"), json={"expected_version": 3}))


def test_redelivered_artifact_stays_deduplicated(tmp_path):
    """A healthy re-upload must still deduplicate without changing state."""
    settings, db = setup(tmp_path)
    disclosure = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())
    disclosure["loan_external_ref"] = "SYN-REFINE-DEDUPE"
    artifact = {"kind": "closing_disclosure", "mime": "application/json", "filename": "synthetic-disclosure",
                "content_base64": __import__("base64").b64encode(json.dumps(disclosure).encode()).decode()}
    estimate = json.loads((SAMPLE / "loan.json").read_bytes())["disclosures"]["le"]

    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic dedupe office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "dedupe-loan"),
                              json={"external_ref": "SYN-REFINE-DEDUPE", "terms": loan_terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}"
        ok(client.patch(path, headers=keyed(closer, "dedupe-estimate"),
                        json={"expected_version": 1, "loan_estimate": estimate}), 200)
        uploaded = ok(client.post(path + "/artifacts", headers=keyed(closer, "dedupe-upload"), json=artifact), 202)
        Worker(db, settings).run_until_idle()
        replay = ok(client.post(path + "/artifacts", headers=keyed(closer, "dedupe-reupload"), json=artifact), 202)
        assert replay["artifact_id"] == uploaded["artifact_id"]
        assert replay["duplicate"] is True and replay.get("requeued") in (False, None)
        assert replay["state"] == "APPLIED"


# --------------------------------------------------------------------------- workflow guidance


def test_workflow_reports_real_operations_and_an_authoritative_stage(tmp_path):
    """`workflow` must not advertise an operation that no route implements, and it must name the
    responsible role, the blocking state and the version identifiers the next write needs."""
    settings, db = setup(tmp_path)
    disclosure = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())
    disclosure["loan_external_ref"] = "SYN-REFINE-WORKFLOW"
    artifact = {"kind": "closing_disclosure", "mime": "application/json", "filename": "synthetic-disclosure",
                "content_base64": __import__("base64").b64encode(json.dumps(disclosure).encode()).decode()}
    estimate = json.loads((SAMPLE / "loan.json").read_bytes())["disclosures"]["le"]

    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic workflow office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "workflow-loan"),
                              json={"external_ref": "SYN-REFINE-WORKFLOW", "terms": loan_terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}"

        draft = ok(client.get(path, headers=closer))["workflow"]
        assert draft["stage"] == "LOAN_ESTIMATE_REQUIRED"
        assert draft["next_action"] == "ENTER_LOAN_ESTIMATE"
        assert draft["responsible_role"] == "closer"
        assert draft["required_version"] == 1
        assert "ENTER_LOAN_ESTIMATE" in draft["available_operations"]

        ok(client.patch(path, headers=keyed(closer, "workflow-estimate"),
                        json={"expected_version": 1, "loan_estimate": estimate}), 200)
        ok(client.post(path + "/artifacts", headers=keyed(closer, "workflow-upload"), json=artifact), 202)

        processing = ok(client.get(path, headers=closer))["workflow"]
        assert processing["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW"  # published name, unchanged
        assert processing["disclosure_state"] == "QUARANTINED"
        assert processing["next_action"] is None, "nothing is actionable while intake is still running"
        assert processing["responsible_role"] == "system"
        assert processing["blockers"]

        with db.tx() as conn:
            execute(conn, "UPDATE artifact_processing SET state = 'REJECTED', reason = 'synthetic rejection'")
        rejected = ok(client.get(path, headers=closer))["workflow"]
        assert rejected["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW"
        assert rejected["disclosure_state"] == "REJECTED"
        assert rejected["next_action"] == "UPLOAD_ARTIFACT"
        assert rejected["blockers"], "the rejected disclosure must be reported as a current blocker"
        assert rejected["responsible_role"] == "closer"

    assert not {"REVIEW_DISCLOSURE_EVIDENCE"} & {draft.get("next_action"), processing.get("next_action"), rejected.get("next_action")}


# --------------------------------------------------------------------------- adversarial boundaries


def test_concurrent_evaluations_keep_one_authoritative_result(tmp_path):
    """Same-key replays and independent-key competitors must both converge on one stored evaluation."""
    settings, db = setup(tmp_path)
    disclosure = json.loads((SAMPLE / "closing_disclosure.json").read_bytes())
    disclosure["loan_external_ref"] = "SYN-REFINE-EVAL-RACE"
    artifact = {"kind": "closing_disclosure", "mime": "application/json", "filename": "synthetic-disclosure",
                "content_base64": __import__("base64").b64encode(json.dumps(disclosure).encode()).decode()}
    estimate = json.loads((SAMPLE / "loan.json").read_bytes())["disclosures"]["le"]

    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic evaluation race office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "race-loan"),
                              json={"external_ref": "SYN-REFINE-EVAL-RACE", "terms": loan_terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}"
        ok(client.patch(path, headers=keyed(closer, "race-estimate"),
                        json={"expected_version": 1, "loan_estimate": estimate}), 200)
        ok(client.post(path + "/artifacts", headers=keyed(closer, "race-upload"), json=artifact), 202)
        Worker(db, settings).run_until_idle()

        from concurrent.futures import ThreadPoolExecutor

        def evaluate(key):
            return client.post(path + "/evaluations", headers=keyed(closer, key), json={"expected_version": 3})

        with ThreadPoolExecutor(max_workers=2) as pool:
            same = list(pool.map(evaluate, ("race-eval", "race-eval")))
        assert [response.status_code for response in same] == [200, 200], [r.text for r in same]
        assert len({ok(response)["evaluation_id"] for response in same}) == 1

        with ThreadPoolExecutor(max_workers=2) as pool:
            competing = list(pool.map(evaluate, ("race-a", "race-b")))
        codes = sorted(response.status_code for response in competing)
        assert codes[0] == 200 and codes[-1] in (200, 409), [r.text for r in competing]
        succeeded = [ok(response) for response in competing if response.status_code == 200]
        assert len({result["evaluation_id"] for result in succeeded}) == 1
        with db.read() as conn:
            assert one(conn, "SELECT COUNT(*) AS n FROM evaluation WHERE loan_id = :l", l=loan["loan_id"])["n"] == 1


def test_counterparty_cannot_read_lender_read_models(tmp_path):
    """A counterparty session sees its assigned task and nothing else in the workspace."""
    settings, db = setup(tmp_path)
    with client_for(settings, db) as client:
        tenant = organizations.initialize(db, "Synthetic counterparty boundary office")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Synthetic Administrator"))
        closer_invite, closer = enroll(client, admin, "closer", "closer")
        insurer = organizations.enroll(db, tenant, "insurer", "Synthetic Insurer", "insurance_peer", 1,
                                       counterparty_org="insurer")
        loan = ok(client.post("/v1/loans", headers=keyed(closer, "boundary-loan"),
                              json={"external_ref": "SYN-REFINE-BOUNDARY", "terms": loan_terms()}), 201)
        path = f"/v1/loans/{loan['loan_id']}"
        ok(client.post(path + "/tasks", headers=keyed(closer, "boundary-task"),
                       json={"kind": "INSURANCE_BINDER", "assignee_principal_id": insurer["principal_id"]}), 201)

        peer = auth(insurer)
        for forbidden in (path, path + "/audit", path + "/evaluations", path + "/proposals", "/v1/approvals",
                          "/v1/dashboard", "/v1/organization", "/v1/organization/members", "/v1/loans",
                          path + "/correction-preview", path + "/versions/1"):
            response = client.get(forbidden, headers=peer)
            assert response.status_code in (403, 404), (forbidden, response.status_code, response.text)
            assert "SYN-REFINE-BOUNDARY" not in response.text, forbidden
        tasks = ok(client.get("/v1/assigned-tasks", headers=peer))
        assert [item["task_id"] for item in tasks["items"]] and all(
            "assignee_principal_id" in item or item.get("state") for item in tasks["items"])
