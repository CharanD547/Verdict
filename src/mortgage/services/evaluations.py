"""Evaluation: pin an immutable snapshot, run the pure arbiter, persist findings."""

from __future__ import annotations

from typing import Any

from sqlalchemy import Connection

from ..arbiter.engine import evaluate
from ..db import all_rows, clock, dumps, execute, insert, loads, new_id, one
from ..errors import Conflict, NotFound
from ..policy import rule_pack as packs
from . import audit, events
from .loans import Ctx, DISCLOSURE_HOLD, get_version, lock_loan, stale_pending_proposals, unresolved_disclosure


def run_evaluation(conn: Connection, ctx: Ctx, loan_id: str, expected_version: int, rule_pack_id: str | None = None) -> dict[str, Any]:
    loan = lock_loan(conn, ctx.db, ctx.tenant_id, loan_id)
    if loan["current_version"] != expected_version:
        raise Conflict("expected_version is stale", code="STALE_VERSION",
                       details={"expected_version": expected_version, "current_version": loan["current_version"]})
    if unresolved_disclosure(conn, ctx.tenant_id, loan_id):
        raise Conflict("the latest closing disclosure has not been accepted", code=DISCLOSURE_HOLD)
    ver = get_version(conn, ctx.tenant_id, loan_id, expected_version)
    pack = packs.select_pack(conn, loan["product_type"], loan["closing_date"], rule_pack_id)
    as_of = clock.now().date().isoformat()
    out = evaluate(ver["snapshot"], pack, as_of)
    inputs_hash = out["inputs_hash"] or f"non-canonical:{out['result_hash']}"
    existing = one(conn, "SELECT evaluation_id FROM evaluation WHERE tenant_id = :t AND loan_id = :l AND loan_version = :v AND inputs_hash = :h",
                   t=ctx.tenant_id, l=loan_id, v=expected_version, h=inputs_hash)
    if existing and existing["evaluation_id"] == loan["latest_evaluation_id"]:
        return get_evaluation(conn, ctx.tenant_id, existing["evaluation_id"])

    eval_id = existing["evaluation_id"] if existing else new_id("eval")
    now = clock.iso()
    result = out["result"]
    if not existing:
        insert(conn, "evaluation", {
            "tenant_id": ctx.tenant_id, "evaluation_id": eval_id, "loan_id": loan_id, "loan_version": expected_version,
            "rule_pack_id": pack["rule_pack_id"] if pack else None, "as_of": as_of,
            "inputs_hash": inputs_hash, "result_hash": out["result_hash"],
            "status": result["status"], "result_json": dumps(result), "created_by": ctx.principal.ref(), "created_at": now,
        })

    # Lifecycle of earlier findings for this loan: resolved if now passing, else superseded.
    new_status = {f["rule_id"]: f["status"] for f in result["findings"]}
    for old in all_rows(conn, """SELECT finding_id, rule_id FROM finding WHERE tenant_id = :t AND loan_id = :l
                                 AND evaluation_id != :e AND state IN ('OPEN', 'EVIDENCE_REQUESTED', 'DISPUTED')""",
                        t=ctx.tenant_id, l=loan_id, e=eval_id):
        state = "RESOLVED" if new_status.get(old["rule_id"]) in ("PASS", "NOT_APPLICABLE") else "SUPERSEDED"
        execute(conn, "UPDATE finding SET state = :s, updated_at = :n WHERE tenant_id = :t AND finding_id = :f",
                s=state, n=now, t=ctx.tenant_id, f=old["finding_id"])

    if existing:
        execute(conn, """UPDATE finding SET state = CASE WHEN status IN ('FAIL', 'UNKNOWN') THEN 'OPEN' ELSE 'CLOSED' END,
            updated_at = :n WHERE tenant_id = :t AND evaluation_id = :e""", n=now, t=ctx.tenant_id, e=eval_id)
    else:
        for f in result["findings"]:
            actionable = f["status"] in ("FAIL", "UNKNOWN")
            insert(conn, "finding", {
                "tenant_id": ctx.tenant_id, "finding_id": new_id("fnd"), "evaluation_id": eval_id, "loan_id": loan_id,
                "rule_id": f["rule_id"], "rule_version": f["rule_version"], "status": f["status"], "severity": f["severity"],
                "blocking": 1 if f["blocking"] else 0, "amount_minor": f["amount_minor"], "evidence_refs_json": dumps(f["evidence_refs"]),
                "state": "OPEN" if actionable else "CLOSED", "updated_at": now,
            })

    readiness = result["status"]  # HELD | REVIEW_READY
    reason = result.get("held_reason")
    execute(conn, """UPDATE loan SET readiness = :r, readiness_reason = :rr, latest_evaluation_id = :e, updated_at = :n
                     WHERE tenant_id = :t AND loan_id = :l""", r=readiness, rr=reason, e=eval_id, n=now, t=ctx.tenant_id, l=loan_id)
    stale_pending_proposals(conn, ctx, loan_id, expected_version, "loan was re-evaluated")
    env = audit.append(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="evaluation.completed",
                       actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id,
                       policy_pack_id=pack["rule_pack_id"] if pack else None,
                       input_hashes=[ver["snapshot_hash"], inputs_hash], result_hash=out["result_hash"],
                       details={"evaluation_id": eval_id, "loan_version": expected_version, "status": result["status"],
                                "reused": bool(existing),
                                "failing_rules": [f["rule_id"] for f in result["findings"] if f["status"] in ("FAIL", "UNKNOWN")]})
    events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="evaluation.completed", loan_version=expected_version,
                actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"],
                payload={"evaluation_id": eval_id, "status": result["status"]})
    blocking = [f["rule_id"] for f in result["findings"] if f["blocking"]]
    if blocking:
        events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="finding.created", loan_version=expected_version,
                    actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"],
                    payload={"evaluation_id": eval_id, "blocking_rules": blocking})
    events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="readiness.changed", loan_version=expected_version,
                actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"],
                payload={"readiness": readiness})
    return get_evaluation(conn, ctx.tenant_id, eval_id)


def get_evaluation(conn: Connection, tenant_id: str, evaluation_id: str) -> dict[str, Any]:
    row = one(conn, "SELECT * FROM evaluation WHERE tenant_id = :t AND evaluation_id = :e", t=tenant_id, e=evaluation_id)
    if row is None:
        raise NotFound("evaluation not found")
    result = loads(row["result_json"])
    finding_rows = {r["rule_id"]: r for r in all_rows(conn, "SELECT * FROM finding WHERE tenant_id = :t AND evaluation_id = :e",
                                                         t=tenant_id, e=evaluation_id)}
    findings = []
    for f in result["findings"]:
        fr = finding_rows.get(f["rule_id"])
        findings.append({**f, "finding_id": fr["finding_id"] if fr else None, "state": fr["state"] if fr else None})
    loan = one(conn, "SELECT current_version, latest_evaluation_id FROM loan WHERE tenant_id = :t AND loan_id = :l",
               t=tenant_id, l=row["loan_id"])
    is_current = (loan is not None and loan["current_version"] == row["loan_version"]
                  and loan["latest_evaluation_id"] == evaluation_id
                  and not unresolved_disclosure(conn, tenant_id, row["loan_id"]))
    return {
        "evaluation_id": row["evaluation_id"],
        "loan_id": row["loan_id"],
        "loan_version": row["loan_version"],
        "is_current": is_current,
        "as_of": row["as_of"],
        "rule_pack_id": row["rule_pack_id"],
        "status": result["status"],
        "held_reason": result.get("held_reason"),
        "currency": "USD",
        "amounts": result["amounts"],
        "apr": result["apr"],
        "computed": result["computed"],
        "findings": findings,
        "allowed_actions": result["recommended_actions"] if is_current else [],
        "release_allowed": False,
        "demo_mode": True,
        "inputs_hash": row["inputs_hash"],
        "result_hash": row["result_hash"],
        "engine_version": result["engine_version"],
        "created_at": row["created_at"],
    }
