"""Hash-chained audit log (tamper evidence, not legal authorization, not WORM).

Envelope (RFC-001 §10): event_id, tenant_id, loan_id, chain_id, seq, event_type,
actor_ref, auth_context_ref, occurred_at_utc, policy_pack_id, input_hashes,
intent_hash, result_hash, correlation_id, prev_hash, event_hash, schema_version.

event_hash = SHA-256( "mortgage-cp/audit/v1" || 0x00 || canonical(envelope minus event_hash) ).
Appends are serialized per chain by locking the chain head row.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import Connection

from ..canonical import DOMAIN_AUDIT, domain_hash
from ..db import Database, all_rows, clock, dumps, execute, insert, loads, new_id, one
from ..errors import Conflict

GENESIS = "0" * 64
SCHEMA_VERSION = 1


class AuditWriteError(RuntimeError):
    pass


def chain_id_for(tenant_id: str, loan_id: str) -> str:
    return f"chain:{tenant_id}:{loan_id}"


def compute_event_hash(envelope: dict[str, Any]) -> str:
    body = {k: v for k, v in envelope.items() if k != "event_hash"}
    return domain_hash(DOMAIN_AUDIT, body)


def append(
    conn: Connection,
    db: Database,
    *,
    tenant_id: str,
    loan_id: str,
    event_type: str,
    actor_ref: str,
    correlation_id: str,
    auth_context_ref: str | None = None,
    policy_pack_id: str | None = None,
    input_hashes: list[str] | None = None,
    intent_hash: str | None = None,
    result_hash: str | None = None,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    chain_id = chain_id_for(tenant_id, loan_id)
    head = one(conn, "SELECT last_seq, last_hash FROM audit_chain_head WHERE chain_id = :c" + db.for_update(), c=chain_id)
    if head is None:
        # Two concurrent first appends to one chain must not race on the primary key: the loser
        # re-reads the row the winner created, under the lock, instead of surfacing an integrity error.
        execute(conn, """INSERT INTO audit_chain_head (chain_id, tenant_id, last_seq, last_hash) VALUES (:c, :t, 0, :h)
                         ON CONFLICT (chain_id) DO NOTHING""", c=chain_id, t=tenant_id, h=GENESIS)
        head = one(conn, "SELECT last_seq, last_hash FROM audit_chain_head WHERE chain_id = :c" + db.for_update(), c=chain_id)
        if head is None:  # pragma: no cover - defensive
            raise Conflict("audit chain head unavailable", code="AUDIT_CHAIN_CONFLICT")
    seq = head["last_seq"] + 1
    envelope = {
        "event_id": new_id("aud"),
        "tenant_id": tenant_id,
        "loan_id": loan_id,
        "chain_id": chain_id,
        "seq": seq,
        "event_type": event_type,
        "actor_ref": actor_ref,
        "auth_context_ref": auth_context_ref,
        "occurred_at_utc": clock.iso(),
        "policy_pack_id": policy_pack_id,
        "input_hashes": list(input_hashes or []),
        "intent_hash": intent_hash,
        "result_hash": result_hash,
        "correlation_id": correlation_id,
        "prev_hash": head["last_hash"],
        "schema_version": SCHEMA_VERSION,
        # Sanitized, non-sensitive summary only. Raw documents / NPI never go here.
        "details": details or {},
    }
    envelope["event_hash"] = compute_event_hash(envelope)
    updated = execute(
        conn,
        "UPDATE audit_chain_head SET last_seq = :s, last_hash = :h WHERE chain_id = :c AND last_seq = :prev",
        s=seq, h=envelope["event_hash"], c=chain_id, prev=head["last_seq"],
    )
    if updated != 1:
        raise Conflict("concurrent audit append detected", code="AUDIT_CHAIN_CONFLICT")
    insert(conn, "audit_event", {
        "tenant_id": tenant_id, "event_id": envelope["event_id"], "loan_id": loan_id, "chain_id": chain_id,
        "seq": seq, "event_type": event_type, "envelope_json": dumps(envelope), "prev_hash": envelope["prev_hash"],
        "event_hash": envelope["event_hash"], "occurred_at": envelope["occurred_at_utc"],
    })
    return envelope


def receipt(envelope: dict[str, Any]) -> dict[str, Any]:
    return {k: envelope[k] for k in ("event_id", "chain_id", "seq", "event_type", "event_hash", "prev_hash", "occurred_at_utc")}


def verify_envelopes(envelopes: list[dict[str, Any]], trusted_checkpoint: dict[str, Any] | None = None) -> dict[str, Any]:
    """Verify a chain from genesis. Optionally confirm it reaches a trusted checkpoint {seq, event_hash}."""
    prev = GENESIS
    expected_seq = 1
    for env in envelopes:
        if env.get("seq") != expected_seq:
            return {"valid": False, "checked": expected_seq - 1, "first_bad_seq": env.get("seq"), "reason": "SEQUENCE_GAP"}
        if env.get("prev_hash") != prev:
            return {"valid": False, "checked": expected_seq - 1, "first_bad_seq": expected_seq, "reason": "PREV_HASH_MISMATCH"}
        if compute_event_hash(env) != env.get("event_hash"):
            return {"valid": False, "checked": expected_seq - 1, "first_bad_seq": expected_seq, "reason": "EVENT_HASH_MISMATCH"}
        prev = env["event_hash"]
        expected_seq += 1
    out = {"valid": True, "checked": expected_seq - 1, "head_hash": prev, "first_bad_seq": None, "reason": None}
    if trusted_checkpoint:
        match = next((e for e in envelopes if e["seq"] == trusted_checkpoint["seq"]), None)
        if not match or match["event_hash"] != trusted_checkpoint["event_hash"]:
            out.update(valid=False, reason="CHECKPOINT_MISMATCH")
    return out


def load_chain(conn: Connection, tenant_id: str, loan_id: str) -> list[dict[str, Any]]:
    rows = all_rows(
        conn,
        "SELECT envelope_json, event_hash, prev_hash, seq FROM audit_event WHERE tenant_id = :t AND chain_id = :c ORDER BY seq",
        t=tenant_id, c=chain_id_for(tenant_id, loan_id),
    )
    out = []
    for r in rows:
        env = loads(r["envelope_json"])
        # Column copies participate in verification so tampering with either is caught.
        if env.get("event_hash") != r["event_hash"] or env.get("prev_hash") != r["prev_hash"] or env.get("seq") != r["seq"]:
            env = {**env, "event_hash": r["event_hash"] + ":column-mismatch"}
        out.append(env)
    return out


def verify_loan_chain(conn: Connection, tenant_id: str, loan_id: str) -> dict[str, Any]:
    chain = load_chain(conn, tenant_id, loan_id)
    result = verify_envelopes(chain)
    head = one(conn, "SELECT last_seq, last_hash FROM audit_chain_head WHERE chain_id = :c", c=chain_id_for(tenant_id, loan_id))
    if result["valid"] and head and (head["last_seq"] != result["checked"] or head["last_hash"] != result["head_hash"]):
        result.update(valid=False, reason="HEAD_MISMATCH")
    return result
