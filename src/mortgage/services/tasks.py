"""Counterparty tasks: scoped, expiring, single-recipient evidence requests.

Peers can only see/submit their own tasks. Submissions become *evidence* in a new
loan version; they never change lender-committed fees directly (that needs a
proposal + human approval).
"""

from __future__ import annotations

import copy
import re
from datetime import timedelta
from typing import Any

from ..canonical import DOMAIN_REQUEST, domain_hash
from ..db import clock, dumps, execute, insert, loads, new_id, one
from ..errors import Conflict, Invalid, NotFound
from ..policy.firewall import TASK_KIND_ROLE, authorize, authorize_loan
from . import audit, events, idempotency, quotas
from .loans import Ctx, get_version, lock_loan, new_version

PERMITTED_FIELDS: dict[str, dict[str, type | tuple[type, ...]]] = {
    "INSURANCE_BINDER": {
        "binder_status": str, "coverage_amount_minor": int, "annual_premium_minor": int,
        "effective_date": str, "open_exception": (str, type(None)),
    },
    "TITLE_FEE_REVISION": {"fee_key": str, "amount_minor": int, "reason": str},
}
REQUIRED_FIELDS = {"INSURANCE_BINDER": {"binder_status"}, "TITLE_FEE_REVISION": {"fee_key", "amount_minor"}}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_TTL = 14 * 24 * 3600


def create_task(ctx: Ctx, loan_id: str, body: dict[str, Any], idem_key: str | None = None) -> dict[str, Any]:
    authorize_loan(ctx.principal, "task.create", loan_id)
    request_hash = domain_hash(DOMAIN_REQUEST, {"route": "tasks.create", "loan_id": loan_id, "body": body}) if idem_key else None
    with ctx.db.tx() as conn:
        if idem_key:
            prior = idempotency.lookup(conn, ctx, idem_key, request_hash)
            if prior:
                return prior[1]
        result = create_request(conn, ctx, loan_id, body)
        if idem_key:
            idempotency.store(conn, ctx, idem_key, "tasks.create", request_hash, 201, result)
        return result


def create_request(conn, ctx: Ctx, loan_id: str, body: dict[str, Any], *, invited_fee_key: str | None = None) -> dict:
    authorize_loan(ctx.principal, "task.create", loan_id)
    kind = body.get("kind")
    assignee = body.get("assignee_principal_id")
    ttl = body.get("expires_in_seconds", 72 * 3600)
    if kind not in PERMITTED_FIELDS or not isinstance(assignee, str):
        raise Invalid(f"kind must be one of {sorted(PERMITTED_FIELDS)} and assignee_principal_id is required")
    if not isinstance(ttl, int) or not 60 <= ttl <= MAX_TTL:
        raise Invalid("expires_in_seconds must be 60..1209600")
    quotas.lock_tenant(conn, ctx.tenant_id)
    loan = lock_loan(conn, ctx.db, ctx.tenant_id, loan_id)
    member = one(conn, "SELECT role, task_scope_id FROM membership WHERE tenant_id = :t AND principal_id = :p AND active = 1", t=ctx.tenant_id, p=assignee)
    if member is None or member["role"] != TASK_KIND_ROLE[kind] or member["task_scope_id"] is not None:
        raise Invalid(f"assignee must be an active {TASK_KIND_ROLE[kind]} in this tenant", code="INVALID_ASSIGNEE")
    if invited_fee_key is not None:
        snapshot = get_version(conn, ctx.tenant_id, loan_id, loan["current_version"])["snapshot"]
        fees = ((snapshot.get("disclosures") or {}).get("cd") or {}).get("fees", [])
        if invited_fee_key not in {fee["fee_key"] for fee in fees}:
            raise Invalid("the selected fee is unavailable on this disclosure", code="INVALID_TASK_FEE")
    finding_id = body.get("finding_id")
    if finding_id is not None:
        f = one(conn, "SELECT state FROM finding WHERE tenant_id = :t AND finding_id = :f AND loan_id = :l", t=ctx.tenant_id, f=finding_id, l=loan_id)
        if f is None:
            raise NotFound("finding not found")
        if f["state"] == "OPEN":
            execute(conn, "UPDATE finding SET state = 'EVIDENCE_REQUESTED', updated_at = :n WHERE tenant_id = :t AND finding_id = :f",
                    n=clock.iso(), t=ctx.tenant_id, f=finding_id)
    quotas.check(conn, ctx.settings, ctx.tenant_id, "task")
    task_id = new_id("task")
    now = clock.now()
    insert(conn, "task", {
        "tenant_id": ctx.tenant_id, "task_id": task_id, "loan_id": loan_id, "kind": kind, "assignee_principal_id": assignee,
        "permitted_fields_json": dumps(sorted(PERMITTED_FIELDS[kind])), "finding_id": finding_id,
        "expected_version": loan["current_version"],
        "instructions": str(body.get("instructions", ""))[:1000], "state": "CREATED",
        "expires_at": clock.iso(now + timedelta(seconds=ttl)), "created_by": ctx.principal.principal_id,
        "invited_fee_key": invited_fee_key,
        "created_at": clock.iso(now), "updated_at": clock.iso(now),
    })
    for ev in ("task.created", "task.invited"):
        env = audit.append(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type=ev, actor_ref=ctx.principal.ref(),
                           correlation_id=ctx.correlation_id, details={"task_id": task_id, "kind": kind, "assignee": assignee,
                                                                       "invitation": "SIMULATED (no message sent)" if ev == "task.invited" else None})
        events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type=ev, loan_version=loan["current_version"],
                    actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"], payload={"task_id": task_id})
    execute(conn, "UPDATE task SET state = 'INVITED' WHERE tenant_id = :t AND task_id = :k", t=ctx.tenant_id, k=task_id)
    return _view(conn, ctx.tenant_id, task_id, peer=False)


def _view(conn, tenant_id: str, task_id: str, *, peer: bool, restricted: bool = False) -> dict[str, Any]:
    t = one(conn, "SELECT * FROM task WHERE tenant_id = :t AND task_id = :k", t=tenant_id, k=task_id)
    loan = None if restricted else one(conn, "SELECT external_ref FROM loan WHERE tenant_id = :t AND loan_id = :l", t=tenant_id, l=t["loan_id"])
    state = "EXPIRED" if t["state"] in ("CREATED", "INVITED") and clock.iso() > t["expires_at"] else t["state"]
    view = {
        "task_id": t["task_id"], "kind": t["kind"], "state": state, "permitted_fields": loads(t["permitted_fields_json"]),
        "instructions": t["instructions"], "expires_at": t["expires_at"],
        "simulated_counterparty": True,
    }
    if loan is not None:
        view["loan_ref"] = loan["external_ref"]
    if restricted and t["invited_fee_key"] is not None:
        view["requested_fee_key"] = t["invited_fee_key"]
    if not peer:
        view.update({"loan_id": t["loan_id"], "assignee_principal_id": t["assignee_principal_id"], "finding_id": t["finding_id"]})
    return view


PEER_ROLES = ("title_peer", "insurance_peer")


def peer_may_access(conn, principal, assignee_principal_id: str, *, task_id: str | None = None) -> bool:
    """A counterparty task belongs to the assignee's organization: its people and its agents, same peer role only."""
    if principal.role not in PEER_ROLES:
        return False
    if principal.task_scope_id is not None:
        return task_id == principal.task_scope_id and assignee_principal_id == principal.principal_id
    if assignee_principal_id == principal.principal_id:
        return True
    m = one(conn, "SELECT role, organization_id FROM membership WHERE tenant_id = :t AND principal_id = :p AND active = 1",
            t=principal.tenant_id, p=assignee_principal_id)
    return m is not None and m["role"] == principal.role and m["organization_id"] == principal.organization_id


def get_task(ctx: Ctx, task_id: str) -> dict[str, Any]:
    with ctx.db.read() as conn:
        t = one(conn, "SELECT loan_id, assignee_principal_id FROM task WHERE tenant_id = :t AND task_id = :k", t=ctx.tenant_id, k=task_id)
        if t is None:
            raise NotFound("task not found")
        if ctx.principal.role in PEER_ROLES:
            if not peer_may_access(conn, ctx.principal, t["assignee_principal_id"], task_id=task_id):
                raise NotFound("task not found")
            authorize(ctx.principal, "task.read_assigned")
            return _view(conn, ctx.tenant_id, task_id, peer=True, restricted=ctx.principal.task_scope_id is not None)
        authorize_loan(ctx.principal, "task.read_any", t["loan_id"])
        return _view(conn, ctx.tenant_id, task_id, peer=False)


def _schema_check(kind: str, fields: Any) -> dict[str, Any]:
    if not isinstance(fields, dict):
        raise Invalid("fields must be an object")
    allowed = PERMITTED_FIELDS[kind]
    extra = sorted(set(fields) - set(allowed))
    if extra:
        raise Invalid("fields outside task scope", code="SCOPE_VIOLATION", details={"fields": extra})
    missing = sorted(REQUIRED_FIELDS[kind] - set(fields))
    if missing:
        raise Invalid("required fields missing", details={"fields": missing})
    for k, v in fields.items():
        typ = allowed[k]
        if isinstance(v, bool) or not isinstance(v, typ):
            raise Invalid(f"field {k} has wrong type", details={"field": k})
    return fields


def _semantic_check(kind: str, fields: dict[str, Any], snapshot: dict[str, Any]) -> list[str]:
    reasons = []
    for k, v in fields.items():
        if k.endswith("_minor") and v < 0:
            reasons.append(f"{k} must not be negative")
    if kind == "INSURANCE_BINDER":
        if fields["binder_status"] not in {"BOUND", "EXCEPTION", "PENDING", "CANCELLED"}:
            reasons.append("binder_status not recognized")
        if "effective_date" in fields and not DATE_RE.match(fields["effective_date"]):
            reasons.append("effective_date must be YYYY-MM-DD")
        if fields["binder_status"] == "BOUND" and "coverage_amount_minor" not in fields:
            reasons.append("bound binder requires coverage_amount_minor")
    if kind == "TITLE_FEE_REVISION":
        cd = (snapshot.get("disclosures") or {}).get("cd") or {}
        if fields["fee_key"] not in {f["fee_key"] for f in cd.get("fees", [])}:
            reasons.append("fee_key is not a fee on the current closing disclosure")
    return reasons


def submit(ctx: Ctx, task_id: str, body: dict[str, Any], idem_key: str | None) -> tuple[int, dict[str, Any]]:
    authorize(ctx.principal, "task.submit")
    req_hash = domain_hash(DOMAIN_REQUEST, {"route": "tasks.submit", "task_id": task_id, "body": body})
    expired = False
    with ctx.db.tx() as conn:
        if idem_key:
            prior = idempotency.lookup(conn, ctx, idem_key, req_hash)
            if prior:
                return prior
        head = one(conn, "SELECT loan_id, assignee_principal_id FROM task WHERE tenant_id = :t AND task_id = :k",
                   t=ctx.tenant_id, k=task_id)
        if head is None or not peer_may_access(conn, ctx.principal, head["assignee_principal_id"], task_id=task_id):
            raise NotFound("task not found")
        loan = lock_loan(conn, ctx.db, ctx.tenant_id, head["loan_id"])
        t = one(conn, "SELECT * FROM task WHERE tenant_id = :t AND task_id = :k" + ctx.db.for_update(), t=ctx.tenant_id, k=task_id)
        if t["state"] != "INVITED":
            raise Conflict(f"task is {t['state']}; duplicate or late submission ignored", code="TASK_NOT_OPEN", details={"state": t["state"]})
        fields = _schema_check(t["kind"], body.get("fields"))
        if t["invited_fee_key"] is not None and fields.get("fee_key") != t["invited_fee_key"]:
            raise Invalid("submit evidence for the fee named on this request", code="EVIDENCE_SCOPE")
        now = clock.iso()
        if now > t["expires_at"]:
            execute(conn, "UPDATE task SET state = 'EXPIRED', updated_at = :n WHERE tenant_id = :t AND task_id = :k", n=now, t=ctx.tenant_id, k=task_id)
            audit.append(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=t["loan_id"], event_type="task.expired", actor_ref=ctx.principal.ref(),
                         correlation_id=ctx.correlation_id, details={"task_id": task_id})
            events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=t["loan_id"], event_type="task.expired", loan_version=loan["current_version"],
                        actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, payload={"task_id": task_id})
            expired = True
        else:
            if t["expected_version"] != loan["current_version"]:
                raise Conflict("task must be reissued for the current loan version", code="TASK_STALE")
            ver = get_version(conn, ctx.tenant_id, t["loan_id"], loan["current_version"])
            reasons = _semantic_check(t["kind"], fields, ver["snapshot"])
            sub_id = new_id("sub")
            state = "REJECTED" if reasons else "VALIDATED"
            env = audit.append(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=t["loan_id"], event_type=f"task.{state.lower()}",
                               actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id,
                               input_hashes=[domain_hash(DOMAIN_REQUEST, fields)],
                               details={"task_id": task_id, "submission_id": sub_id, "transitions": ["SUBMITTED", state], "reasons": reasons})
            applied_version = None
            if state == "VALIDATED":
                snap = copy.deepcopy(ver["snapshot"])
                evidence = snap.setdefault("evidence", {})
                record = {"source_ref": f"submission:{sub_id}", "submission_id": sub_id, "task_id": task_id,
                          "source_identity": f"{ctx.principal.principal_id} (SIMULATED {ctx.principal.role})",
                          "integrity": "untrusted", "sensitivity": "internal", "fields": fields, "received_at": now}
                if t["kind"] == "INSURANCE_BINDER":
                    evidence["insurance"] = record
                else:
                    evidence.setdefault("fee_revisions", {})[fields["fee_key"]] = record
                applied_version = new_version(conn, ctx, t["loan_id"], snap, cause=f"evidence.received:{sub_id}", causation_id=env["event_id"])
            insert(conn, "task_submission", {"tenant_id": ctx.tenant_id, "submission_id": sub_id, "task_id": task_id,
                                             "submitted_by": ctx.principal.principal_id, "fields_json": dumps(fields), "state": state,
                                             "reasons_json": dumps(reasons), "applied_version": applied_version, "created_at": now})
            execute(conn, "UPDATE task SET state = :s, updated_at = :n WHERE tenant_id = :t AND task_id = :k", s=state, n=now, t=ctx.tenant_id, k=task_id)
            v = applied_version or loan["current_version"]
            for ev in ("task.submitted", f"task.{state.lower()}") + (("evidence.received",) if applied_version else ()):
                events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=t["loan_id"], event_type=ev, loan_version=v,
                            actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"],
                            payload={"task_id": task_id, "submission_id": sub_id})
            response = {"submission_id": sub_id, "task_id": task_id, "state": state, "reasons": reasons,
                        "evidence_applied_to_version": applied_version, "committed_state_changed": False}
            if ctx.principal.task_scope_id is not None:
                response.pop("evidence_applied_to_version")
            if idem_key:
                idempotency.store(conn, ctx, idem_key, "tasks.submit", req_hash, 201, response)
            return 201, response
    assert expired
    raise Conflict("task expired", code="TASK_EXPIRED")
