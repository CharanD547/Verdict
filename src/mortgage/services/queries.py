"""Read models for the operational workspace. Every query is tenant-scoped and then
filtered by the principal's loan scope before anything is counted, so an aggregate
never includes a loan the caller could not open."""

from __future__ import annotations

from typing import Any

from sqlalchemy import Connection

from ..db import all_rows, clock, loads, one
from ..errors import NotFound
from ..policy.firewall import Principal, authorize, authorize_loan
from . import audit
from .evaluations import get_evaluation
from .loans import get_loan_row, loan_view
from .proposals import proposal_view
from .tasks import PEER_ROLES, _view as task_view, peer_may_access

MAX_PORTFOLIO = 500


def scoped_loans(conn: Connection, p: Principal) -> list[dict[str, Any]]:
    rows = all_rows(conn, "SELECT * FROM loan WHERE tenant_id = :t ORDER BY loan_id LIMIT :n", t=p.tenant_id, n=MAX_PORTFOLIO)
    return [r for r in rows if p.can_see_loan(r["loan_id"])]


def _current_eval(conn: Connection, tenant_id: str, view: dict[str, Any]) -> dict[str, Any] | None:
    if not view.get("latest_evaluation_id"):
        return None
    return get_evaluation(conn, tenant_id, view["latest_evaluation_id"])


def portfolio_item(conn: Connection, p: Principal, row: dict[str, Any]) -> dict[str, Any]:
    view = loan_view(conn, p, row)
    ver = one(conn, "SELECT snapshot_json FROM loan_version WHERE tenant_id = :t AND loan_id = :l AND version = :v",
              t=p.tenant_id, l=row["loan_id"], v=row["current_version"])
    snap = loads(ver["snapshot_json"]) if ver else {}
    terms = snap.get("loan", {})
    ev = _current_eval(conn, p.tenant_id, view)
    blocking = [f for f in (ev or {}).get("findings", []) if f["blocking"]]
    tasks = all_rows(conn, "SELECT kind, state, expires_at, assignee_principal_id FROM task WHERE tenant_id = :t AND loan_id = :l",
                     t=p.tenant_id, l=row["loan_id"])
    now = clock.iso()
    open_tasks = [t for t in tasks if t["state"] in ("CREATED", "INVITED") and t["expires_at"] > now]
    pending = one(conn, """SELECT COUNT(*) AS n FROM proposal WHERE tenant_id = :t AND loan_id = :l AND status = 'PENDING_REVIEW'
                           AND expires_at > :now""", t=p.tenant_id, l=row["loan_id"], now=now)
    return {
        **view,
        "principal_minor": terms.get("principal_minor"),
        "note_rate_pct": terms.get("note_rate_pct"),
        "term_months": terms.get("term_months"),
        "updated_at": row["updated_at"],
        "evaluation_status": ev["status"] if ev else None,
        "blocking_finding_count": len(blocking),
        "required_cure_minor": (ev or {}).get("amounts", {}).get("trid_cure_minor"),
        "cure_shortfall_minor": (ev or {}).get("amounts", {}).get("trid_cure_shortfall_minor"),
        "finance_charge_understatement_minor": (ev or {}).get("amounts", {}).get("finance_charge_understatement_minor"),
        "cure_credit_minor": snap.get("cure_credit_minor"),
        "open_task_count": len(open_tasks),
        "assigned_counterparties": sorted({t["assignee_principal_id"] for t in open_tasks}),
        "pending_proposal_count": pending["n"] if pending else 0,
    }


def portfolio(conn: Connection, p: Principal) -> dict[str, Any]:
    authorize(p, "loan.read")
    return {"items": [portfolio_item(conn, p, r) for r in scoped_loans(conn, p)], "release_allowed": False}


def dashboard(conn: Connection, p: Principal) -> dict[str, Any]:
    authorize(p, "loan.read")
    items = [portfolio_item(conn, p, r) for r in scoped_loans(conn, p)]
    ids = {i["loan_id"] for i in items}
    now = clock.iso()
    by_readiness: dict[str, int] = {}
    for i in items:
        by_readiness[i["readiness"]] = by_readiness.get(i["readiness"], 0) + 1
    findings = []
    for i in items:
        if not i["latest_evaluation_id"]:
            continue
        for f in all_rows(conn, """SELECT finding_id, rule_id, status, severity, blocking, amount_minor, state FROM finding
                                   WHERE tenant_id = :t AND evaluation_id = :e AND state IN ('OPEN', 'EVIDENCE_REQUESTED')""",
                          t=p.tenant_id, e=i["latest_evaluation_id"]):
            findings.append({**f, "blocking": bool(f["blocking"]), "loan_id": i["loan_id"], "external_ref": i["external_ref"]})
    tasks = [t for t in all_rows(conn, """SELECT task_id, loan_id, kind, state, expires_at, assignee_principal_id FROM task
                                         WHERE tenant_id = :t AND state IN ('CREATED', 'INVITED') AND expires_at > :now""",
                                 t=p.tenant_id, now=now) if t["loan_id"] in ids]
    approvals = [r for r in all_rows(conn, """SELECT proposal_id, loan_id, action_type, created_at, expires_at FROM proposal
                                             WHERE tenant_id = :t AND status = 'PENDING_REVIEW' AND expires_at > :now ORDER BY created_at""",
                                     t=p.tenant_id, now=now) if r["loan_id"] in ids]
    events = [dict(e, payload=loads(e.pop("payload_json"))) for e in all_rows(conn, """SELECT event_id, loan_id, seq, event_type, loan_version,
                 occurred_at, actor_ref, correlation_id, payload_json FROM domain_event WHERE tenant_id = :t ORDER BY occurred_at DESC LIMIT 200""",
                 t=p.tenant_id) if e["loan_id"] in ids][:25]
    runs = [r for r in all_rows(conn, """SELECT run_id, loan_id, agent_kind, network_name, state, steps_used, max_steps, created_at, updated_at
                                        FROM agent_run WHERE tenant_id = :t ORDER BY created_at DESC LIMIT 50""", t=p.tenant_id)
            if r["loan_id"] is None or r["loan_id"] in ids][:10]
    cures = [{"loan_id": i["loan_id"], "external_ref": i["external_ref"], "required_cure_minor": i["required_cure_minor"],
              "cure_shortfall_minor": i["cure_shortfall_minor"], "cure_credit_minor": i["cure_credit_minor"], "version": i["version"]}
             for i in items if i["required_cure_minor"]]
    return {
        "as_of": now,
        "loan_count": len(items),
        "by_readiness": by_readiness,
        "held_count": by_readiness.get("HELD", 0),
        "review_ready_count": by_readiness.get("REVIEW_READY", 0),
        "open_findings": findings,
        "open_blocking_finding_count": sum(1 for f in findings if f["blocking"]),
        "outstanding_tasks": tasks,
        "pending_approvals": approvals,
        "required_cures": cures,
        "total_cure_shortfall_minor": sum(c["cure_shortfall_minor"] or 0 for c in cures),
        "recent_events": events,
        "agent_runs": runs,
        "release_allowed": False,
        "synthetic": True,
    }


def loan_artifacts(conn: Connection, p: Principal, loan_id: str) -> dict[str, Any]:
    authorize_loan(p, "artifact.read", loan_id)
    get_loan_row(conn, p.tenant_id, loan_id)
    rows = all_rows(conn, """SELECT a.artifact_id, a.kind, a.mime, a.sha256, a.size_bytes, a.source, a.received_by, a.received_at,
                                    pr.state, pr.reason, pr.job_id,
                                    (SELECT COUNT(*) FROM field_evidence f WHERE f.tenant_id = a.tenant_id AND f.artifact_id = a.artifact_id) AS field_count
                             FROM artifact a JOIN artifact_processing pr ON pr.tenant_id = a.tenant_id AND pr.artifact_id = a.artifact_id
                             WHERE a.tenant_id = :t AND a.loan_id = :l ORDER BY a.received_at DESC""", t=p.tenant_id, l=loan_id)
    versions = {r["cause"].split(":", 1)[1]: r["version"] for r in all_rows(
        conn, "SELECT version, cause FROM loan_version WHERE tenant_id = :t AND loan_id = :l AND cause LIKE 'evidence.received:%'",
        t=p.tenant_id, l=loan_id)}
    return {"items": [{**r, "applied_to_version": versions.get(r["artifact_id"])} for r in rows]}


def loan_tasks(conn: Connection, p: Principal, loan_id: str) -> dict[str, Any]:
    authorize_loan(p, "task.read_any", loan_id)
    get_loan_row(conn, p.tenant_id, loan_id)
    ids = all_rows(conn, "SELECT task_id FROM task WHERE tenant_id = :t AND loan_id = :l ORDER BY created_at DESC", t=p.tenant_id, l=loan_id)
    return {"items": [_task_with_submissions(conn, p.tenant_id, r["task_id"], peer=False) for r in ids]}


def _task_with_submissions(conn: Connection, tenant_id: str, task_id: str, *, peer: bool) -> dict[str, Any]:
    view = task_view(conn, tenant_id, task_id, peer=peer)
    row = one(conn, "SELECT created_at, expected_version, created_by FROM task WHERE tenant_id = :t AND task_id = :k", t=tenant_id, k=task_id)
    view["created_at"] = row["created_at"]
    view["expected_version"] = row["expected_version"]
    if not peer:
        view["created_by"] = row["created_by"]
    view["submissions"] = [
        {"submission_id": s["submission_id"], "state": s["state"], "reasons": loads(s["reasons_json"]), "submitted_by": s["submitted_by"],
         "applied_version": s["applied_version"], "created_at": s["created_at"], **({} if peer else {"fields": loads(s["fields_json"])})}
        for s in all_rows(conn, "SELECT * FROM task_submission WHERE tenant_id = :t AND task_id = :k ORDER BY created_at", t=tenant_id, k=task_id)
    ]
    return view


def assigned_tasks(conn: Connection, p: Principal) -> dict[str, Any]:
    authorize(p, "task.read_assigned")
    rows = all_rows(conn, "SELECT task_id, assignee_principal_id, kind FROM task WHERE tenant_id = :t ORDER BY created_at DESC LIMIT 200", t=p.tenant_id)
    items = []
    from ..policy.firewall import TASK_KIND_ROLE
    for r in rows:
        if TASK_KIND_ROLE.get(r["kind"]) == p.role and peer_may_access(conn, p, r["assignee_principal_id"]):
            items.append(_task_with_submissions(conn, p.tenant_id, r["task_id"], peer=True))
    return {"items": items, "organization_id": p.organization_id, "note": "Counterparties see only tasks assigned to their organization."}


TASK_REQUIREMENTS = {
    "INSURANCE_BINDER": {
        "binder_status": {"type": "string", "required": True, "enum": ["BOUND", "EXCEPTION", "PENDING", "CANCELLED"],
                          "description": "Binder state reported by the insurer."},
        "coverage_amount_minor": {"type": "integer", "required": False, "description": "Dwelling coverage in cents. Required when BOUND."},
        "annual_premium_minor": {"type": "integer", "required": False, "description": "Annual premium in cents."},
        "effective_date": {"type": "string", "required": False, "description": "Policy effective date, YYYY-MM-DD."},
        "open_exception": {"type": "string|null", "required": False, "description": "Open underwriting exception code, or null if none."},
    },
    "TITLE_FEE_REVISION": {
        "fee_key": {"type": "string", "required": True, "description": "Fee key exactly as it appears on the current closing disclosure."},
        "amount_minor": {"type": "integer", "required": True, "description": "Revised fee amount in cents."},
        "reason": {"type": "string", "required": False, "description": "Why the fee changed (invoice correction, etc.)."},
    },
}


def task_requirements(kind: str) -> dict[str, Any]:
    if kind not in TASK_REQUIREMENTS:
        raise NotFound("unknown task kind")
    return {"kind": kind, "fields": TASK_REQUIREMENTS[kind]}


def approvals(conn: Connection, p: Principal, status: str | None = None) -> dict[str, Any]:
    authorize(p, "proposal.read")
    rows = all_rows(conn, "SELECT proposal_id, loan_id, status FROM proposal WHERE tenant_id = :t ORDER BY created_at DESC LIMIT 300", t=p.tenant_id)
    out = []
    for r in rows:
        if not p.can_see_loan(r["loan_id"]):
            continue
        view = proposal_view(conn, p.tenant_id, r["proposal_id"])
        if status and view["status"] != status:
            continue
        loan = one(conn, "SELECT external_ref, current_version FROM loan WHERE tenant_id = :t AND loan_id = :l", t=p.tenant_id, l=r["loan_id"])
        view["external_ref"] = loan["external_ref"]
        view["loan_current_version"] = loan["current_version"]
        view["is_fresh"] = view["status"] == "PENDING_REVIEW" and loan["current_version"] == view["expected_version"]
        view["can_decide"] = (view["status"] == "PENDING_REVIEW" and view["is_fresh"] and view["created_by"] != p.principal_id
                              and "proposal.decide" in _actions(p))
        out.append(view)
    return {"items": out}


def _actions(p: Principal) -> set[str]:
    from ..policy.firewall import ROLE_ACTIONS, role_allows
    return {a for a in ROLE_ACTIONS.get(p.role, ()) if role_allows(p, a)}


def loan_evaluations(conn: Connection, p: Principal, loan_id: str) -> dict[str, Any]:
    authorize_loan(p, "evaluation.read", loan_id)
    get_loan_row(conn, p.tenant_id, loan_id)
    rows = all_rows(conn, """SELECT evaluation_id, loan_version, status, rule_pack_id, result_hash, created_at, created_by FROM evaluation
                             WHERE tenant_id = :t AND loan_id = :l ORDER BY created_at DESC""", t=p.tenant_id, l=loan_id)
    return {"items": rows}


def audit_export(conn: Connection, p: Principal, loan_id: str) -> dict[str, Any]:
    authorize_loan(p, "audit.read", loan_id)
    loan = get_loan_row(conn, p.tenant_id, loan_id)
    chain = audit.load_chain(conn, p.tenant_id, loan_id)
    verification = audit.verify_loan_chain(conn, p.tenant_id, loan_id)
    head = one(conn, "SELECT last_seq, last_hash FROM audit_chain_head WHERE chain_id = :c", c=audit.chain_id_for(p.tenant_id, loan_id))
    return {
        "format": "mortgage-cp/audit-export/v1",
        "loan_id": loan_id, "external_ref": loan["external_ref"], "current_version": loan["current_version"],
        "exported_at": clock.iso(), "exported_by": p.ref(),
        "head": head, "verification": verification, "items": chain,
        "verify_with": "python tools/verify_audit.py <this file>",
        "integrity_note": "Hash chain is tamper evidence only; not WORM storage, not a signed checkpoint, not legal authorization.",
        "synthetic": True, "release_allowed": False,
    }


def directory(conn: Connection, p: Principal) -> dict[str, Any]:
    authorize(p, "directory.read")
    rows = all_rows(conn, """SELECT m.principal_id, m.role, m.organization_id, p.display_name, p.kind FROM membership m
                             JOIN principal p ON p.principal_id = m.principal_id
                             WHERE m.tenant_id = :t AND m.active = 1 AND m.role IN ('title_peer', 'insurance_peer') AND p.kind = 'human'
                             ORDER BY m.role, m.principal_id""", t=p.tenant_id)
    return {"counterparties": rows, "simulated": True}


def whoami(p: Principal) -> dict[str, Any]:
    return {"principal_id": p.principal_id, "tenant_id": p.tenant_id, "role": p.role, "organization_id": p.organization_id,
            "display_name": p.display_name, "kind": p.kind, "run_id": p.run_id, "loan_scope": list(p.loan_scope),
            "actions": sorted(_actions(p)), "peer": p.role in PEER_ROLES}
