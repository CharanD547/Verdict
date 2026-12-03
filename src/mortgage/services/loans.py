"""Loans, immutable versions, readiness and server-derived capabilities."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import Connection

from ..canonical import DOMAIN_SNAPSHOT, domain_hash
from ..db import Database, Settings, all_rows, clock, dumps, execute, insert, loads, one
from ..errors import Conflict, NotFound
from ..policy.firewall import Principal, role_allows
from . import audit, events

SYSTEM = Principal("system-worker", "*", "system", "org-system", ("*",), "system worker")
DISCLOSURE_HOLD = "REQUIRED_DISCLOSURE_UNRESOLVED"


@dataclass
class Ctx:
    db: Database
    settings: Settings
    principal: Principal
    correlation_id: str
    # An automation lease (automation.lease.Lease). When set, run writes commit only while it is current.
    fence: Any = None

    @property
    def tenant_id(self) -> str:
        return self.principal.tenant_id


def snapshot_hash(snapshot: dict[str, Any]) -> str:
    return domain_hash(DOMAIN_SNAPSHOT, snapshot)


def lock_loan(conn: Connection, db: Database, tenant_id: str, loan_id: str) -> dict[str, Any]:
    row = one(conn, "SELECT * FROM loan WHERE tenant_id = :t AND loan_id = :l" + db.for_update(), t=tenant_id, l=loan_id)
    if row is None:
        raise NotFound("loan not found")
    return row


def get_loan_row(conn: Connection, tenant_id: str, loan_id: str) -> dict[str, Any]:
    row = one(conn, "SELECT * FROM loan WHERE tenant_id = :t AND loan_id = :l", t=tenant_id, l=loan_id)
    if row is None:
        raise NotFound("loan not found")
    return row


def latest_disclosure(conn: Connection, tenant_id: str, loan_id: str) -> dict[str, Any] | None:
    return one(conn, """SELECT a.artifact_id, p.state FROM artifact a
        JOIN artifact_processing p ON p.tenant_id = a.tenant_id AND p.artifact_id = a.artifact_id
        WHERE a.tenant_id = :t AND a.loan_id = :l AND a.kind = 'closing_disclosure'
        ORDER BY a.received_at DESC, a.artifact_id DESC LIMIT 1""", t=tenant_id, l=loan_id)


def unresolved_disclosure(conn: Connection, tenant_id: str, loan_id: str) -> bool:
    disclosure = latest_disclosure(conn, tenant_id, loan_id)
    return disclosure is not None and disclosure["state"] != "APPLIED"


def get_version(conn: Connection, tenant_id: str, loan_id: str, version: int) -> dict[str, Any]:
    row = one(conn, "SELECT * FROM loan_version WHERE tenant_id = :t AND loan_id = :l AND version = :v", t=tenant_id, l=loan_id, v=version)
    if row is None:
        raise NotFound("loan version not found")
    snap = loads(row["snapshot_json"])
    if snapshot_hash(snap) != row["snapshot_hash"]:
        raise Conflict("snapshot integrity check failed", code="SNAPSHOT_INTEGRITY")
    return {**row, "snapshot": snap}


def create_loan(conn: Connection, ctx: Ctx, snapshot: dict[str, Any], run_id: str) -> dict[str, Any]:
    loan = snapshot["loan"]
    now = clock.iso()
    if one(conn, "SELECT 1 AS x FROM loan WHERE tenant_id = :t AND loan_id = :l", t=ctx.tenant_id, l=loan["loan_id"]):
        raise Conflict("loan already exists", code="LOAN_EXISTS")
    insert(conn, "loan", {
        "tenant_id": ctx.tenant_id, "loan_id": loan["loan_id"], "external_ref": loan["external_ref"],
        "product_type": loan["product_type"], "currency": loan["currency"], "closing_date": loan["closing_date"],
        "current_version": 1, "readiness": "COLLECTING", "readiness_reason": "NO_EVALUATION_FOR_CURRENT_VERSION",
        "latest_evaluation_id": None, "last_event_seq": 0, "run_id": run_id, "created_at": now, "updated_at": now,
    })
    h = snapshot_hash(snapshot)
    insert(conn, "loan_version", {
        "tenant_id": ctx.tenant_id, "loan_id": loan["loan_id"], "version": 1, "snapshot_json": dumps(snapshot),
        "snapshot_hash": h, "cause": "loan.created", "created_by": ctx.principal.ref(), "created_at": now,
    })
    env = audit.append(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan["loan_id"], event_type="loan.created",
                       actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, input_hashes=[h],
                       details={"version": 1, "run_id": run_id, "synthetic": True})
    events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan["loan_id"], event_type="loan.created", loan_version=1,
                actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"],
                payload={"snapshot_hash": h})
    return {"loan_id": loan["loan_id"], "version": 1, "snapshot_hash": h}


def new_version(
    conn: Connection, ctx: Ctx, loan_id: str, snapshot: dict[str, Any], *, cause: str, causation_id: str | None = None,
    actor_ref: str | None = None,
) -> int:
    """Write version N+1. Invalidates readiness and stales pending proposals."""
    loan = lock_loan(conn, ctx.db, ctx.tenant_id, loan_id)
    v = loan["current_version"] + 1
    now = clock.iso()
    h = snapshot_hash(snapshot)
    insert(conn, "loan_version", {
        "tenant_id": ctx.tenant_id, "loan_id": loan_id, "version": v, "snapshot_json": dumps(snapshot), "snapshot_hash": h,
        "cause": cause, "created_by": actor_ref or ctx.principal.ref(), "created_at": now,
    })
    n = execute(conn, """UPDATE loan SET current_version = :v, readiness = 'COLLECTING', readiness_reason = 'NO_EVALUATION_FOR_CURRENT_VERSION',
                latest_evaluation_id = NULL,
                updated_at = :now WHERE tenant_id = :t AND loan_id = :l AND current_version = :prev""",
                v=v, now=now, t=ctx.tenant_id, l=loan_id, prev=loan["current_version"])
    if n != 1:
        raise Conflict("loan version changed concurrently", code="STALE_VERSION")
    stale_pending_proposals(conn, ctx, loan_id, v, f"loan advanced to version {v} ({cause})")
    events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="readiness.changed", loan_version=v,
                actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=causation_id,
                payload={"readiness": "COLLECTING", "cause": cause})
    events.enqueue_job(conn, tenant_id=ctx.tenant_id, kind="evaluate_loan", payload={"loan_id": loan_id, "version": v},
                       dedupe_key=f"evaluate:{ctx.tenant_id}:{loan_id}:{v}", correlation_id=ctx.correlation_id)
    return v


def stale_pending_proposals(conn: Connection, ctx: Ctx, loan_id: str, version: int, reason: str) -> None:
    """Caller holds the loan lock. Keep proposal state and causation in the same transaction."""
    stale = all_rows(conn, """SELECT proposal_id, intent_hash FROM proposal
        WHERE tenant_id = :t AND loan_id = :l AND status = 'PENDING_REVIEW'""", t=ctx.tenant_id, l=loan_id)
    for proposal in stale:
        proposal_id = proposal["proposal_id"]
        if execute(conn, """UPDATE proposal SET status = 'STALE', status_reason = :r, updated_at = :n
            WHERE tenant_id = :t AND proposal_id = :p AND status = 'PENDING_REVIEW'""",
                   r=reason, n=clock.iso(), t=ctx.tenant_id, p=proposal_id) != 1:
            continue
        env = audit.append(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="proposal.stale",
                           actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, intent_hash=proposal["intent_hash"],
                           details={"proposal_id": proposal_id, "loan_version": version, "reason": reason})
        events.emit(conn, ctx.db, tenant_id=ctx.tenant_id, loan_id=loan_id, event_type="proposal.stale", loan_version=version,
                    actor_ref=ctx.principal.ref(), correlation_id=ctx.correlation_id, causation_id=env["event_id"],
                    payload={"proposal_id": proposal_id})


# ----------------------------------------------------------------------------- views


def digest_of(snapshot_hash: str) -> str:
    return f"sha256:{snapshot_hash}"


def state_digest(conn: Connection, tenant_id: str, loan_id: str, version: int) -> str | None:
    """The committed state a client saw: the SHA-256 of the version's canonical snapshot. Approvals may lock to it."""
    row = one(conn, "SELECT snapshot_hash FROM loan_version WHERE tenant_id = :t AND loan_id = :l AND version = :v",
              t=tenant_id, l=loan_id, v=version)
    return digest_of(row["snapshot_hash"]) if row else None


def _latest_eval(conn: Connection, tenant_id: str, loan: dict[str, Any]) -> dict[str, Any] | None:
    if not loan["latest_evaluation_id"]:
        return None
    row = one(conn, "SELECT * FROM evaluation WHERE tenant_id = :t AND evaluation_id = :e", t=tenant_id, e=loan["latest_evaluation_id"])
    if row and row["loan_version"] == loan["current_version"]:
        return {**row, "result": loads(row["result_json"])}
    return None


def capabilities(conn: Connection, p: Principal, loan: dict[str, Any], ev: dict[str, Any] | None,
                 *, disclosure_hold: bool, can_decide: bool = False) -> tuple[list[str], list[dict[str, Any]]]:
    """Server-derived allowed actions + blocking reasons. The UI only renders these."""
    blocking: list[dict[str, Any]] = []
    if disclosure_hold:
        blocking.append({"code": DISCLOSURE_HOLD, "message": "The latest closing disclosure has not been accepted"})
    elif ev is None:
        blocking.append({"code": "NO_EVALUATION_FOR_CURRENT_VERSION", "message": "Current loan version has not been evaluated"})
    else:
        if ev["result"].get("held_reason") == "POLICY_PACK_UNAVAILABLE":
            blocking.append({"code": "POLICY_PACK_UNAVAILABLE", "message": "No applicable approved rule pack"})
        for f in ev["result"]["findings"]:
            if f["blocking"]:
                blocking.append({"code": f"{f['rule_id']}_{f['status']}", "message": f["summary"], "rule_id": f["rule_id"]})
    actions: list[str] = []
    if role_allows(p, "artifact.upload"):
        actions.append("UPLOAD_ARTIFACT")
    if not disclosure_hold and role_allows(p, "evaluation.run") and ev is None:
        actions.append("RUN_EVALUATION")
    if not disclosure_hold and ev is not None and role_allows(p, "proposal.create"):
        rec = ev["result"].get("recommended_actions", [])
        if "REQUEST_EVIDENCE" in rec:
            actions.append("REQUEST_EVIDENCE")
        if "PROPOSE_CORRECTION" in rec:
            actions.append("PROPOSE_CORRECTION")
        if "PROPOSE_READY_FOR_EXTERNAL_REVIEW" in rec and loan["readiness"] == "REVIEW_READY":
            actions.append("PROPOSE_READY_FOR_EXTERNAL_REVIEW")
    if role_allows(p, "task.create"):
        actions.append("CREATE_TASK")
    if can_decide:
        actions.append("DECIDE_PROPOSAL")
    return actions, blocking


DECIDE_BLOCKER_MESSAGES = {
    "NOT_APPROVER": "Only an approver can decide this proposal.",
    "SAME_ACTOR": "You created this proposal; a different approver must decide it.",
    "PROPOSAL_EXPIRED": "The approval window has elapsed; the proposal must be created again.",
    "PROPOSAL_STALE": "The loan or its evaluation changed after this proposal; re-evaluate and propose again.",
}


def decide_blocker(p: Principal, prop: dict[str, Any], loan: dict[str, Any], *, disclosure_hold: bool, now: str) -> str | None:
    """Why `p` cannot decide a PENDING_REVIEW proposal right now, or None if the decision would be accepted.

    Mirrors the checks in proposals.decide (role, segregation of duties, expiry, freshness) so the UI never
    offers a decision the server will refuse. The decision endpoint stays the authority."""
    if not role_allows(p, "proposal.decide"):
        return "NOT_APPROVER"
    if prop["created_by"] == p.principal_id:
        return "SAME_ACTOR"
    if now > prop["expires_at"]:
        return "PROPOSAL_EXPIRED"
    if disclosure_hold or loan["current_version"] != prop["expected_version"] or loan["latest_evaluation_id"] != prop["evaluation_id"]:
        return "PROPOSAL_STALE"
    return None


def pending_proposals(conn: Connection, tenant_id: str, loan_id: str) -> list[dict[str, Any]]:
    return all_rows(conn, """SELECT proposal_id, loan_id, action_type, created_by, created_at, expires_at, expected_version, evaluation_id
                             FROM proposal WHERE tenant_id = :t AND loan_id = :l AND status = 'PENDING_REVIEW' ORDER BY created_at""",
                    t=tenant_id, l=loan_id)


def decidable_proposals(conn: Connection, p: Principal, loan: dict[str, Any], *,
                        disclosure_hold: bool) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split this loan's pending proposals into (decidable by p, not decidable with a reason)."""
    if not role_allows(p, "proposal.read"):
        return [], []
    now = clock.iso()
    ok, blocked = [], []
    for prop in pending_proposals(conn, p.tenant_id, loan["loan_id"]):
        code = decide_blocker(p, prop, loan, disclosure_hold=disclosure_hold, now=now)
        if code is None:
            ok.append(prop)
        else:
            blocked.append({"action": "DECIDE_PROPOSAL", "proposal_id": prop["proposal_id"], "reason": code,
                            "message": DECIDE_BLOCKER_MESSAGES[code]})
    return ok, blocked


def loan_view(conn: Connection, p: Principal, loan: dict[str, Any], *, detail: bool = False) -> dict[str, Any]:
    disclosure_hold = unresolved_disclosure(conn, p.tenant_id, loan["loan_id"])
    ev = None if disclosure_hold else _latest_eval(conn, p.tenant_id, loan)
    decidable, undecidable = decidable_proposals(conn, p, loan, disclosure_hold=disclosure_hold)
    actions, blocking = capabilities(conn, p, loan, ev, disclosure_hold=disclosure_hold, can_decide=bool(decidable))
    view = {
        "loan_id": loan["loan_id"],
        "external_ref": loan["external_ref"],
        "product_type": loan["product_type"],
        "currency": loan["currency"],
        "closing_date": loan["closing_date"],
        "version": loan["current_version"],
        "readiness": "HELD" if disclosure_hold else loan["readiness"],
        "readiness_reason": DISCLOSURE_HOLD if disclosure_hold else loan["readiness_reason"],
        "latest_evaluation_id": ev["evaluation_id"] if ev else None,
        "allowed_actions": actions,
        "unavailable_actions": undecidable,
        "blocking_reasons": blocking,
        "release_allowed": False,
        "demo_mode": True,
        "run_id": loan["run_id"],
    }
    view["state_digest"] = state_digest(conn, p.tenant_id, loan["loan_id"], loan["current_version"])
    if detail:
        ver = get_version(conn, p.tenant_id, loan["loan_id"], loan["current_version"])
        view["event_cursor"] = loan["last_event_seq"]
        view["snapshot_hash"] = ver["snapshot_hash"]
        view["snapshot"] = ver["snapshot"]
        view["versions"] = [
            {"version": r["version"], "cause": r["cause"], "snapshot_hash": r["snapshot_hash"], "created_by": r["created_by"], "created_at": r["created_at"]}
            for r in all_rows(conn, "SELECT version, cause, snapshot_hash, created_by, created_at FROM loan_version WHERE tenant_id = :t AND loan_id = :l ORDER BY version",
                              t=p.tenant_id, l=loan["loan_id"])
        ]
    return view
