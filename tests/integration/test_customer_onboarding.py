"""Browser contracts for invite-only organizations and the closing lifecycle."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import base64
import json

from fastapi.testclient import TestClient

from mortgage import organizations
from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, clock, dumps, execute, one
from mortgage.services import accounts
from mortgage.worker.main import Worker

PASSPHRASE = "synthetic closing account"
ORIGIN = {"Origin": "http://127.0.0.1", "X-Verdict-Request": "1"}


def ok(response, status=200):
    assert response.status_code == status, (response.status_code, response.json())
    return response.json()


def browser_headers(client, response, *, accepted=True):
    body = ok(response)
    assert "token" not in body
    attributes = response.headers["set-cookie"].lower()
    assert "httponly" in attributes and "samesite=strict" in attributes
    assert response.headers["cache-control"] == "no-store"
    value = response.cookies[accounts.COOKIE]
    assert ok(client.get("/v1/me"))["principal_id"] == body["principal_id"]
    client.cookies.clear()
    if accepted:
        assert "audit_receipt" in body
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


def setup(tmp_path):
    settings = Settings(f"sqlite:///{tmp_path / 'workspace.db'}", tmp_path / "artifacts", False, b"test-only")
    db = Database(settings.database_url)
    return settings, db


def request_key(headers, key):
    return {**headers, "Idempotency-Key": key}


def test_customer_onboarding_through_independent_approval(tmp_path):
    settings, db = setup(tmp_path)
    sample = ROOT / "fixtures" / "synthetic" / "scenario_a"
    fixture = json.loads((sample / "loan.json").read_bytes())
    cd = json.loads((sample / "closing_disclosure.json").read_bytes())
    cd["loan_external_ref"] = "SYN-BROWSER-495"
    terms = {key: fixture["loan"][key] for key in ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}

    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic lender")["tenant_id"]
        root = accounts.bootstrap_admin(db, tenant, "admin", "Synthetic admin")
        assert client.post("/v1/organization/invitations", json={}).status_code == 401
        assert client.post("/v1/invitations/accept", headers={"Origin": "http://127.0.0.1:9090"}, json={
            "invitation_code": root["invitation_code"], "passphrase": PASSPHRASE,
        }).status_code == 403
        admin = accept(client, root)
        assert ok(client.get("/v1/organization", headers=admin))["tenant_id"] == tenant
        assert client.get("/v1/loans", headers=admin).status_code == 403
        assert client.patch(f"/v1/organization/members/{root['principal_id']}", headers=admin, json={"active": False}).status_code == 409
        assert client.post("/v1/invitations/accept", headers=ORIGIN, json={
            "invitation_code": root["invitation_code"], "passphrase": PASSPHRASE,
        }).status_code == 401
        closer_invite, first_closer = enroll(client, admin, "closer", "closer")
        approver_invite, approver = enroll(client, admin, "approver", "approver")

        outsider_tenant = organizations.initialize(db, "Separate lender")["tenant_id"]
        outsider = accept(client, accounts.bootstrap_admin(db, outsider_tenant, "admin", "Other admin"))
        assert client.patch(f"/v1/organization/members/{closer_invite['principal_id']}", headers=outsider,
                            json={"active": False}).status_code == 404
        assert client.post("/v1/session/login", headers=ORIGIN, json={
            "tenant_id": outsider_tenant, "subject": "closer", "passphrase": PASSPHRASE,
        }).status_code == 401
        closer = browser_headers(client, client.post("/v1/session/login", headers=first_closer, json={
            "tenant_id": tenant, "subject": "CLOSER", "passphrase": PASSPHRASE,
        }), accepted=False)
        assert client.get("/v1/me", headers=first_closer).status_code == 401
        assert ok(client.get("/v1/me", headers=closer))["principal_id"] == closer_invite["principal_id"]
        assert "task.invite" in ok(client.get("/v1/me", headers=closer))["actions"]
        assert client.get("/v1/organization/members", headers=closer).status_code == 403
        payload = {"external_ref": cd["loan_external_ref"], "terms": terms}
        assert client.post("/v1/loans", headers={"Cookie": closer["Cookie"], "Idempotency-Key": "defend"}, json=payload).status_code == 403
        loan = ok(client.post("/v1/loans", headers=request_key(closer, "new-loan"), json=payload), 201)
        path = f"/v1/loans/{loan['loan_id']}"
        assert loan["workflow"]["next_action"] == "ENTER_LOAN_ESTIMATE"
        _, outsider_closer = enroll(client, outsider, "closer", "outside")
        assert client.get(path, headers=outsider_closer).status_code == 404
        edited = ok(client.patch(path, headers=request_key(closer, "estimate"), json={
            "expected_version": 1, "loan_estimate": fixture["disclosures"]["le"],
        }))
        assert edited["workflow"]["next_action"] == "UPLOAD_CLOSING_DISCLOSURE"
        upload = ok(client.post(path + "/artifacts", headers=closer, json={
            "kind": "closing_disclosure", "mime": "application/json", "filename": "synthetic.json",
            "content_base64": base64.b64encode(json.dumps(cd).encode()).decode(),
        }), 202)
        assert ok(client.get(path, headers=closer))["workflow"]["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW"
        assert Worker(db, settings).run_until_idle() > 0
        evidence_path = f"/v1/artifacts/{upload['artifact_id']}/evidence"
        ev = ok(client.get(evidence_path, headers=closer))
        assert ev["processing"]["state"] == "APPLIED" and ev["fields"]
        current = ok(client.get(path, headers=closer))
        evaluated = ok(client.get(f"/v1/evaluations/{current['latest_evaluation_id']}", headers=closer))
        assert evaluated["amounts"]["trid_cure_minor"] == 61500
        assert evaluated["amounts"]["finance_charge_understatement_minor"] == 49500
        assert evaluated["apr"]["original_pct"] == "7.1163"
        assert evaluated["apr"]["computed_pct"] == "7.1288"
        assert ok(client.get("/v1/dashboard", headers=closer))["total_cure_shortfall_minor"] == 61500

        def make_proposal(key):
            current_preview = ok(client.get(path + "/correction-preview", headers=closer))
            return ok(client.post(path + "/proposals", headers=request_key(closer, key), json={
                "action_type": "CORRECTION", "expected_version": current_preview["expected_version"],
                "evaluation_id": current_preview["evaluation_id"], "ops": current_preview["suggested_ops"],
            }), 201)

        stale = make_proposal("original")
        first_fee = fixture["disclosures"]["le"]["fees"][0]["fee_key"]
        title_invite = ok(client.post(path + "/counterparty-invitations", headers=request_key(closer, "title"), json={
            "display_name": "Synthetic title organization", "kind": "TITLE_FEE_REVISION", "fee_key": first_fee,
        }), 201)
        title = accept(client, title_invite)
        title_path = f"/v1/tasks/{title_invite['task_id']}"
        assert ok(client.get(title_path, headers=title))["requested_fee_key"] == first_fee
        declined = client.post(title_path + "/submissions", headers=request_key(title, "wrong-fee"), json={
            "fields": {"fee_key": "unrelated-fee", "amount_minor": 1},
        })
        assert ok(declined, 422)["code"] == "EVIDENCE_SCOPE"
        invite_payload = {"display_name": "Synthetic insurance organization", "kind": "INSURANCE_BINDER"}
        invite_path = path + "/counterparty-invitations"
        with ThreadPoolExecutor(max_workers=2) as pool:
            invites = list(pool.map(lambda _: ok(client.post(invite_path, headers=request_key(closer, "insurer"), json=invite_payload), 201), range(2)))
        assert invites[0]["task_id"] == invites[1]["task_id"]
        issued = [i for i in invites if i.get("invitation_code")]
        assert len(issued) == 1
        invite = issued[0]
        other_invite = ok(client.post(invite_path, headers=request_key(closer, "different-task"), json=invite_payload), 201)
        restricted = accept(client, invite)
        task_path = f"/v1/tasks/{invite['task_id']}"
        task = ok(client.get(task_path, headers=restricted))
        assert "loan_ref" not in task and "loan_id" not in task
        assert [item["task_id"] for item in ok(client.get("/v1/assigned-tasks", headers=restricted))["items"]] == [invite["task_id"]]
        assert client.get(f"/v1/tasks/{other_invite['task_id']}", headers=restricted).status_code == 404
        for denied in (path, evidence_path, "/v1/directory", "/v1/organization", "/v1/organization/members", "/v1/dashboard"):
            assert client.get(denied, headers=restricted).status_code in (403, 404)
        receipt = ok(client.post(task_path + "/submissions", headers=request_key(restricted, "insurer-evidence"), json={
            "fields": {"binder_status": "BOUND", "coverage_amount_minor": 42000000,
                       "annual_premium_minor": 150000, "effective_date": "2026-12-10"},
        }), 201)
        assert receipt["state"] == "VALIDATED" and "evidence_applied_to_version" not in receipt
        assert Worker(db, settings).run_until_idle() > 0
        stale_result = client.post(f"/v1/proposals/{stale['proposal_id']}/decisions", headers=request_key(approver, "stale"),
                                   json={"decision": "APPROVE", "expected_version": stale["expected_version"], "intent_hash": stale["intent_hash"]})
        assert ok(stale_result, 409)["code"] == "PROPOSAL_NOT_PENDING"
        assert ok(client.get(f"/v1/proposals/{stale['proposal_id']}", headers=approver))["status"] == "STALE"

        proposal = make_proposal("current")
        decision_path = f"/v1/proposals/{proposal['proposal_id']}/decisions"
        decision = {"decision": "APPROVE", "expected_version": proposal["expected_version"], "intent_hash": proposal["intent_hash"]}
        assert client.post(decision_path, headers=request_key(closer, "self"), json=decision).status_code == 403
        with ThreadPoolExecutor(max_workers=2) as pool:
            approval = list(pool.map(lambda _: ok(client.post(decision_path, headers=request_key(approver, "approve"), json=decision)), range(2)))
        assert approval[0]["decision_id"] == approval[1]["decision_id"]
        assert sum(bool(response.get("idempotent_replay")) for response in approval) == 1
        Worker(db, settings).run_until_idle()
        updated = ok(client.get(path, headers=closer))
        assert updated["snapshot"]["cure_credit_minor"] == 61500 and updated["release_allowed"] is False
        assert updated["snapshot"]["evidence"]["insurance"]["submission_id"] == receipt["submission_id"]
        assert updated["workflow"]["next_action"] == "PROPOSE_READY_FOR_EXTERNAL_REVIEW"
        ready = ok(client.post(path + "/proposals", headers=request_key(closer, "ready"), json={
            "action_type": "READY_FOR_EXTERNAL_REVIEW", "expected_version": updated["version"], "ops": [],
        }), 201)
        ok(client.post(f"/v1/proposals/{ready['proposal_id']}/decisions", headers=request_key(approver, "accept-ready"),
                       json={"decision": "APPROVE", "expected_version": ready["expected_version"], "intent_hash": ready["intent_hash"]}))
        final = ok(client.get(path, headers=approver))
        assert final["readiness"] == "READY_FOR_EXTERNAL_REVIEW" and final["release_allowed"] is False
        assert ok(client.get(path + "/audit/verify", headers=approver))["valid"]
        assert client.post("/v1/session/logout", headers=approver).status_code == 204
        assert client.get(path, headers=approver).status_code == 401
        run = ok(client.post("/v1/agent-runs", headers=closer, json={
            "agent_kind": "external_mcp", "loan_id": loan["loan_id"], "network_name": "revocation-check",
            "consent": {"granted": True}, "capabilities": ["get_loan_summary"],
        }), 201)
        agent = {"Authorization": f"Bearer {run['run_token']}"}
        invocation = f"/v1/agent-runs/{run['run_id']}/invocations"
        read_args = {"tool": "get_loan_summary", "arguments": {"loan_id": loan["loan_id"]}}
        assert ok(client.post(invocation, headers=agent, json=read_args))["status"] == "SUCCEEDED"
        assert client.post("/v1/session/logout", headers=closer).status_code == 204
        assert client.post(invocation, headers=agent, json=read_args).status_code == 401
        assert approver_invite["principal_id"] != closer_invite["principal_id"]
    db.engine.dispose()


def test_expiry_recovery_and_revocation(tmp_path):
    settings, db = setup(tmp_path)
    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic lender")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Admin"))
        expired = ok(client.post("/v1/organization/invitations", headers=admin, json={
            "subject": "staff", "display_name": "Staff", "role": "closer",
        }), 201)
        with db.tx() as conn:
            execute(conn, "UPDATE workspace_invitation SET expires_at = :n WHERE invitation_id = :i", n=clock.iso(), i=expired["invitation_id"])
        assert client.post("/v1/invitations/accept", headers=ORIGIN, json={
            "invitation_code": expired["invitation_code"], "passphrase": PASSPHRASE,
        }).status_code == 401
        member_path = f"/v1/organization/members/{expired['principal_id']}"
        reissued = ok(client.post(member_path + "/reset", headers=admin), 201)
        data = {"invitation_code": reissued["invitation_code"], "passphrase": PASSPHRASE}
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: client.post("/v1/invitations/accept", headers=ORIGIN, json=data), range(2)))
        assert sorted(r.status_code for r in results) == [200, 401]
        staff = browser_headers(client, next(r for r in results if r.status_code == 200))
        ok(client.patch(member_path, headers=admin, json={"role": "auditor"}))
        assert client.get("/v1/me", headers=staff).status_code == 401
        login = {"tenant_id": tenant, "subject": "staff", "passphrase": PASSPHRASE}
        staff = browser_headers(client, client.post("/v1/session/login", headers=ORIGIN, json=login), accepted=False)
        assert ok(client.get("/v1/me", headers=staff))["role"] == "auditor"
        ok(client.patch(member_path, headers=admin, json={"active": False}))
        assert client.get("/v1/me", headers=staff).status_code == 401
        assert client.post("/v1/session/login", headers=ORIGIN, json=login).status_code == 401
        ok(client.patch(member_path, headers=admin, json={"active": True}))
        assert client.get("/v1/me", headers=staff).status_code == 401
        replacement = ok(client.post(member_path + "/reset", headers=admin), 201)
        new_pass = PASSPHRASE + " restored"
        restored = browser_headers(client, client.post("/v1/invitations/accept", headers=ORIGIN, json={
            "invitation_code": replacement["invitation_code"], "passphrase": new_pass,
        }))
        assert client.post("/v1/session/login", headers=ORIGIN, json=login).status_code == 401
        with db.tx() as conn:
            execute(conn, "UPDATE credential SET expires_at = :n WHERE token_hash = :h",
                    n=clock.iso(), h=accounts.sessions.token_digest(restored["Cookie"].split("=", 1)[1]))
        assert client.get("/v1/me", headers=restored).status_code == 401
        with db.read() as conn:
            assert one(conn, "SELECT COUNT(*) AS n FROM workspace_invitation WHERE token_hash = :x", x=expired["invitation_code"])["n"] == 0
    db.engine.dispose()


def test_portfolio_totals_and_queue_include_loans_beyond_first_500(tmp_path):
    from sqlalchemy import event, text

    settings, db = setup(tmp_path)
    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic portfolio")["tenant_id"]
        alien = organizations.initialize(db, "Foreign portfolio")["tenant_id"]
        employee = organizations.enroll(db, tenant, "closer", "Closer", "closer", 1)
        limited = organizations.enroll(db, tenant, "limited", "Limited", "closer", 1)
        headers = {"Authorization": f"Bearer {employee['token']}"}
        restricted = {"Authorization": f"Bearer {limited['token']}"}
        states = ["COLLECTING"] * 500 + ["HELD"] * 4 + ["REVIEW_READY"]
        now = clock.iso()
        rows = [dict(t=tenant, l=f"loan-{i:04}", r=f"SYN-FLEET-{i:04}", s=state, n=now) for i, state in enumerate(states)]
        rows.append(dict(t=alien, l="loan-0504", r="SYN-FOREIGN", s="HELD", n=now))
        with db.tx() as conn:
            conn.execute(text("""INSERT INTO loan (tenant_id,loan_id,external_ref,product_type,currency,closing_date,current_version,
                       readiness,run_id,created_at,updated_at)
                VALUES (:t,:l,:r,'FIXED_RATE_PURCHASE','USD','2026-12-15',1,:s,'workspace',:n,:n)"""), rows)
            execute(conn, "UPDATE membership SET loan_scope_json = :scope WHERE tenant_id = :t AND principal_id = :p",
                    scope=dumps(["loan-0504"]), t=tenant, p=limited["principal_id"])
        queries = []

        def observe(conn, cursor, statement, *args):
            queries.append(statement)

        event.listen(db.engine, "before_cursor_execute", observe)
        dashboard = ok(client.get("/v1/dashboard", headers=headers))
        assert dashboard["loan_count"] == 505
        assert dashboard["by_readiness"] == {"COLLECTING": 500, "HELD": 4, "REVIEW_READY": 1}
        assert dashboard["detail_window"]["loans_included"] == 500
        assert len(queries) < 22
        page1 = ok(client.get("/v1/loans?readiness=HELD&limit=2", headers=headers))
        assert page1["total_matching"] == 4 and len(page1["items"]) == 2
        page2 = ok(client.get("/v1/loans", params={"readiness": "HELD", "limit": 2, "cursor": page1["next_cursor"]}, headers=headers))
        assert page2["total_matching"] == 4 and page2["next_cursor"] is None
        assert {item["loan_id"] for item in page2["items"]}.isdisjoint({item["loan_id"] for item in page1["items"]})
        assert ok(client.get("/v1/dashboard", headers=restricted))["by_readiness"] == {"REVIEW_READY": 1}
        w = ok(client.get("/v1/queue?limit=1&readiness=HELD&mine=true", headers=headers))
        assert w["counts_scope"] == "page" and w["next_cursor"]
        second = ok(client.get("/v1/queue", params={"readiness": "HELD", "limit": 1, "cursor": w["next_cursor"]}, headers=headers))
        assert w["items"][0]["loan_id"] != second["items"][0]["loan_id"]
        assert ok(client.get("/v1/portfolio?q=0504", headers=restricted))["items"][0]["external_ref"] == "SYN-FLEET-0504"
    db.engine.dispose()


def test_revocation_between_authentication_and_write(tmp_path, monkeypatch):
    from mortgage.services import drafts

    settings, db = setup(tmp_path)
    real_create = drafts.create
    entered, resume = Event(), Event()

    def pause(ctx, request, key):
        entered.set()
        assert resume.wait(5)
        return real_create(ctx, request, key)

    with TestClient(create_app(settings, db), base_url="http://127.0.0.1") as client:
        tenant = organizations.initialize(db, "Synthetic lender")["tenant_id"]
        admin = accept(client, accounts.bootstrap_admin(db, tenant, "admin", "Admin"))
        grant, staff = enroll(client, admin, "closer", "closer")
        monkeypatch.setattr(drafts, "create", pause)
        body = {"external_ref": "SYN-RACE", "terms": {
            "closing_date": "2026-12-12", "principal_minor": 10000000, "note_rate_pct": "6.500",
            "payment_minor": 75000, "term_months": 360,
        }}
        with ThreadPoolExecutor(max_workers=1) as pool:
            in_flight = pool.submit(client.post, "/v1/loans", headers=request_key(staff, "paused"), json=body)
            try:
                assert entered.wait(3)
                ok(client.patch(f"/v1/organization/members/{grant['principal_id']}", headers=admin,
                                json={"revoke_sessions": True}))
            finally:
                resume.set()
            assert in_flight.result().status_code == 401
        with db.read() as conn:
            assert one(conn, "SELECT COUNT(*) AS n FROM loan WHERE tenant_id = :t", t=tenant)["n"] == 0
    db.engine.dispose()
