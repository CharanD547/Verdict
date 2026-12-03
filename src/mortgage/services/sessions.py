"""Isolated synthetic sessions and hashed bearer credentials.

A session is its own tenant: a private copy of the synthetic identities and the four
fixture loans. Its human identities get random bearer tokens (stored only as SHA-256
digests). Service principals (agents) get no session token; they act only through
run-scoped credentials issued when a human authorizes an agent run.

This is synthetic role switching for a demo sandbox, not identity verification.
"""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta
from hashlib import sha256
from typing import Any

from sqlalchemy import Connection

from ..db import Database, Settings, clock, dumps, execute, insert, loads, new_id, one
from ..errors import RateLimited, Unauthenticated
from ..policy.firewall import Principal
from ..seed import FIXTURES, seed_run_conn

SESSION_TTL = timedelta(hours=24)
TOKEN_PREFIXES = ("sess_", "run_")
SESSION_LOCK_BUCKET = "session:lock"
SESSION_LOCK_WINDOW = "9999-12-31T23:59:59.999999Z"


def token_digest(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def issue_token(conn: Connection, *, prefix: str, kind: str, tenant_id: str, principal_id: str, expires_at: str,
                session_id: str | None = None, run_id: str | None = None, loan_scope: list[str] | None = None) -> str:
    token = prefix + secrets.token_urlsafe(32)
    insert(conn, "credential", {
        "token_hash": token_digest(token), "kind": kind, "tenant_id": tenant_id, "principal_id": principal_id,
        "session_id": session_id, "run_id": run_id, "loan_scope_json": dumps(loan_scope) if loan_scope is not None else None,
        "expires_at": expires_at, "revoked": 0, "created_at": clock.iso(),
    })
    return token


def resolve_token(conn: Connection, token: str) -> Principal:
    """Map a session or agent-run bearer token to its principal. Unknown, revoked and expired fail alike."""
    cred = one(conn, "SELECT * FROM credential WHERE token_hash = :h", h=token_digest(token))
    if cred is None or cred["revoked"] or clock.iso() > cred["expires_at"]:
        raise Unauthenticated("unknown, revoked or expired credential")
    m = one(conn, """SELECT m.*, p.display_name, p.kind FROM membership m JOIN principal p ON p.principal_id = m.principal_id
                     WHERE m.tenant_id = :t AND m.principal_id = :p AND m.active = 1""", t=cred["tenant_id"], p=cred["principal_id"])
    if m is None:
        raise Unauthenticated("unknown or inactive identity")
    scope = loads(cred["loan_scope_json"]) if cred["loan_scope_json"] is not None else loads(m["loan_scope_json"])
    if cred["kind"] == "agent_run":
        run = one(conn, "SELECT state FROM agent_run WHERE tenant_id = :t AND run_id = :r", t=cred["tenant_id"], r=cred["run_id"])
        if run is None:
            raise Unauthenticated("agent run not found")
    return Principal(m["principal_id"], m["tenant_id"], m["role"], m["organization_id"], tuple(scope), m["display_name"],
                     kind=m["kind"], run_id=cred["run_id"] if cred["kind"] == "agent_run" else None)


def run_principal(conn: Connection, tenant_id: str, run_id: str) -> Principal:
    """The principal the run's own token resolves to, for durable resumption without the token
    (which only the authorizing browser tab ever held). Fails once the run's credential is
    revoked (cancel, or the run ended) or expired (the run's deadline), exactly as the token would."""
    cred = one(conn, """SELECT * FROM credential WHERE tenant_id = :t AND run_id = :r AND kind = 'agent_run'
                        ORDER BY created_at DESC LIMIT 1""", t=tenant_id, r=run_id)
    if cred is None or cred["revoked"] or clock.iso() > cred["expires_at"]:
        raise Unauthenticated("the run's credential is revoked or expired")
    m = one(conn, """SELECT m.*, p.display_name, p.kind FROM membership m JOIN principal p ON p.principal_id = m.principal_id
                     WHERE m.tenant_id = :t AND m.principal_id = :p AND m.active = 1""", t=tenant_id, p=cred["principal_id"])
    if m is None:
        raise Unauthenticated("unknown or inactive identity")
    return Principal(m["principal_id"], tenant_id, m["role"], m["organization_id"], tuple(loads(cred["loan_scope_json"]) or []),
                     m["display_name"], kind=m["kind"], run_id=run_id)


def revoke_run_tokens(conn: Connection, tenant_id: str, run_id: str) -> None:
    execute(conn, "UPDATE credential SET revoked = 1 WHERE tenant_id = :t AND run_id = :r", t=tenant_id, r=run_id)


def _lock_admission(conn: Connection) -> None:
    """Serialize session admission and active-session counting across processes and hour boundaries."""
    execute(conn, """INSERT INTO rate_window (bucket, window_start, hits) VALUES (:b, :w, 0)
                     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_window.hits""",
            b=SESSION_LOCK_BUCKET, w=SESSION_LOCK_WINDOW)


def _admit_session_conn(conn: Connection, settings: Settings, client: str) -> datetime:
    _lock_admission(conn)
    now = clock.now()
    minute = clock.iso(now.replace(second=0, microsecond=0))
    hour = clock.iso(now.replace(minute=0, second=0, microsecond=0))
    windows = ((f"session:client:{token_digest(client)[:16]}", minute, settings.session_creation_per_minute, "per minute from this client"),
               ("session:all", hour, settings.sessions_per_hour, "per hour"))
    for bucket, start, limit, label in windows:
        if limit <= 0:
            raise RateLimited(f"too many new sessions {label}; try again shortly", details={"limit": limit})
        execute(conn, """INSERT INTO rate_window (bucket, window_start, hits) VALUES (:b, :w, 1)
                         ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_window.hits + 1""", b=bucket, w=start)
        if one(conn, "SELECT hits FROM rate_window WHERE bucket = :b AND window_start = :w", b=bucket, w=start)["hits"] > limit:
            raise RateLimited(f"too many new sessions {label}; try again shortly", details={"limit": limit})
    active = one(conn, "SELECT COUNT(*) AS n FROM demo_session WHERE expires_at > :n AND ended_at IS NULL", n=clock.iso(now))["n"]
    if active >= settings.max_active_sessions:
        raise RateLimited("the sandbox is at its session capacity; try again later", code="SESSION_CAPACITY",
                          details={"limit": settings.max_active_sessions})
    return now


def admit_session(db: Database, settings: Settings, client: str) -> None:
    """Public session creation limits, counted in the database so every API process shares them:
    per client per minute, for everyone per hour, and the number of unexpired sessions. The client
    address is stored only as a truncated digest. A refused attempt is not counted."""
    with db.tx() as conn:
        _admit_session_conn(conn, settings, client)


def create_session(db: Database, settings: Settings, *, client: str | None = None) -> dict[str, Any]:
    ident = json.loads((FIXTURES / "identities.json").read_text(encoding="utf-8"))
    manifest = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
    session_id = new_id("ses")
    tenant_id = f"tenant-{session_id}"
    identities = []
    with db.tx() as conn:
        now = _admit_session_conn(conn, settings, client) if client is not None else clock.now()
        expires = clock.iso(now + SESSION_TTL)
        insert(conn, "tenant", {"tenant_id": tenant_id, "name": f"Synthetic Lender (session {session_id})", "created_at": clock.iso(now)})
        insert(conn, "demo_session", {"session_id": session_id, "tenant_id": tenant_id, "created_at": clock.iso(now), "expires_at": expires})
        for p in ident["principals"]:
            # Servicing staff are API-only for now: the browser workspace has no servicing views yet.
            if p["tenant_id"] != "tenant-demo" or p["role"] in ("demo_admin", "servicing_specialist"):
                continue
            pid = f"{p['principal_id']}@{session_id}"
            kind = p.get("kind", "human")
            insert(conn, "principal", {"principal_id": pid, "display_name": p["display_name"], "idp_subject": f"session:{pid}",
                                       "kind": kind, "created_at": clock.iso(now)})
            insert(conn, "membership", {"tenant_id": tenant_id, "principal_id": pid, "role": p["role"], "organization_id": p["organization_id"],
                                        "loan_scope_json": dumps(p["loan_scope"]), "active": 1})
            entry = {"principal_id": pid, "base_id": p["principal_id"], "display_name": p["display_name"], "role": p["role"],
                     "organization_id": p["organization_id"], "kind": kind}
            if kind == "human":
                entry["token"] = issue_token(conn, prefix="sess_", kind="session", tenant_id=tenant_id, principal_id=pid,
                                             expires_at=expires, session_id=session_id)
            identities.append(entry)
        seeded = seed_run_conn(conn, db, settings, "default", tenant_id=tenant_id, manifest=manifest)
    return {"session_id": session_id, "tenant_id": tenant_id, "expires_at": expires, "identities": identities,
            "loans": seeded["created"], "synthetic": True,
            "note": "Synthetic sandbox. Tokens are scoped to this session only and are shown once; role switching is not identity verification."}
