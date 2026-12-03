"""HTTP API (FastAPI). The server is authoritative; the browser only renders
server-derived capabilities. Run: uv run uvicorn mortgage.api.app:app --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import re
import threading
import time
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import Any

from fastapi import Depends, FastAPI, Header, Path, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response, StreamingResponse
from sqlalchemy import bindparam, text

from .. import automation, gateway
from ..config import ConfigError, check_frontend_home, describe, inline_script_hashes, page_policy
from ..contracts import (
    AgentRunRequest,
    ArtifactUpload,
    AssistanceCaseRequest,
    AutomationAdvanceRequest,
    CallbackRequest,
    CancelRequest,
    CaseReviewRequest,
    ClosingConfirmedEvent,
    ConsentGrantRequest,
    ConsentRevokeRequest,
    DecisionRequest,
    DemoRunRequest,
    EvaluationRequest,
    HardshipReportRequest,
    InvocationRequest,
    OutreachDraftRequest,
    ProposalRequest,
    RunTransitionRequest,
    SimulateConfirmationRequest,
    SubmissionRequest,
    TaskRequest,
)
from ..db import ROOT, Database, Settings, all_rows, clock, execute, loads, new_id, one
from ..errors import (
    DomainError,
    Forbidden,
    Invalid,
    NotFound,
    RateLimited,
    Unauthenticated,
)
from ..logs import configure_logging, log
from ..metrics import metrics
from ..policy import rule_pack
from ..policy.firewall import Principal, authorize, authorize_loan
from ..seed import bootstrap, seed_run
from ..services import agents, artifacts, audit, boarding, proposals, queries, servicing, sessions, tasks
from ..services.evaluations import get_evaluation, run_evaluation
from ..services.loans import Ctx, get_loan_row, loan_view

CORR_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
MAX_EVENT_CURSOR = 2_147_483_647
# Files other agent sites fetch to discover and run a published network (agentic-web "Static hosting").
PUBLIC_AGENT_FILE_RE = re.compile(r"(/agent-manifest\.json|\.network\.json|/links\.json|/agent-mcp\.json|"
                                  r"/\.well-known/nsdeploy\.json|/\.well-known/nsdeploy-agent\.json)$")
SANDBOX_WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'"
# Everything else an agent does goes through invocations, where capabilities, steps and records are enforced.
RUN_TOKEN_ROUTES = frozenset({"/v1/me", "/v1/capabilities", "/v1/agent-runs/{run_id}", "/v1/agent-runs/{run_id}/invocations",
                              "/v1/agent-runs/{run_id}/transitions", "/v1/agent-runs/{run_id}/cancel",
                              "/v1/agent-runs/{run_id}/automation"})


PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()"


def request_host(raw: str) -> str:
    """The host part of a Host header: `example.com:443` -> example.com, `[::1]:8010` -> ::1."""
    raw = raw.strip().lower()
    if raw.startswith("["):
        return raw[1:raw.find("]")] if "]" in raw else ""
    return raw.rsplit(":", 1)[0] if raw.count(":") == 1 else raw


class EdgeHeaders:
    """Outermost ASGI layer.

    Rejects requests whose Host is not a trusted host (DNS-rebinding and host-header attacks).
    Drops every Cookie header: this API authenticates with bearer tokens only, and the browser
    runtime mirrors BYOK model-provider setups (keys included) into a cookie on loopback hosts,
    which must never reach a route, a log or a stored record. Adds the public CORS header to
    published agent files only, the sandbox CSP to the runtime's worker script, and the page CSP,
    HSTS, Referrer-Policy and Permissions-Policy to everything else.
    """

    def __init__(self, app, settings: Settings | None = None, script_hashes: tuple[str, ...] = ()):
        self.app = app
        self.settings = settings
        self.hosts = {h.lower().strip("[]") for h in settings.effective_trusted_hosts} if settings else None
        self.script_hashes = script_hashes

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        scope = dict(scope)
        host = next((v.decode("latin-1") for k, v in scope.get("headers", []) if k.lower() == b"host"), "")
        if self.hosts is not None and request_host(host) not in self.hosts:
            if scope["type"] == "http":
                await JSONResponse({"code": "UNTRUSTED_HOST", "message": "this host is not served here", "details": {}},
                                   status_code=421)(scope, receive, send)
            return
        scope["headers"] = [(k, v) for k, v in scope.get("headers", []) if k.lower() != b"cookie"]
        path = scope.get("path", "")
        public = bool(PUBLIC_AGENT_FILE_RE.search(path))
        worker = path.endswith("/runtime/sandbox-worker.js")
        s = self.settings

        async def edge_send(message):
            if message["type"] == "http.response.start":
                headers = [(k, v) for k, v in message.get("headers", [])
                           if not (public and k.lower() == b"access-control-allow-origin")]
                if public:
                    headers.append((b"access-control-allow-origin", b"*"))
                if worker:
                    headers.append((b"content-security-policy", SANDBOX_WORKER_CSP.encode()))
                if s is not None:
                    headers.append((b"referrer-policy", b"no-referrer"))
                    headers.append((b"permissions-policy", PERMISSIONS_POLICY.encode()))
                    if s.hsts:
                        headers.append((b"strict-transport-security", b"max-age=31536000"))
                    ctype = next((v for k, v in headers if k.lower() == b"content-type"), b"")
                    if s.csp_mode != "off" and ctype.startswith(b"text/html") and not path.startswith(("/docs", "/redoc")):
                        name = b"content-security-policy" if s.csp_mode == "enforce" else b"content-security-policy-report-only"
                        headers.append((name, page_policy(s, path, self.script_hashes).encode()))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, edge_send)


class State:
    db: Database
    settings: Settings
    store: artifacts.ObjectStore


def create_app(settings: Settings | None = None, db: Database | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    home_errors: list[str] = []
    check_frontend_home(settings.frontend_home, home_errors)
    if home_errors:
        raise ConfigError(home_errors)
    db = db or Database(settings.database_url)
    if settings.demo_mode:
        bootstrap(db)
    else:
        db.migrate()
    configure_logging()
    log.info("configuration", extra={"config": describe(settings)})

    from . import mcp_server

    mcp_hosts = [x for h in settings.effective_trusted_hosts for x in (h.lower(), f"{h.lower()}:*")]
    mcp_state: dict[str, Any] = {"manager": None}

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        # A session manager can run once; build a fresh one per application lifespan.
        mcp_manager = mcp_state["manager"] = mcp_server.build(db, settings, mcp_hosts)
        stop = threading.Event()
        thread = None
        if settings.demo_mode and settings.embed_worker:
            from ..worker.main import Worker
            thread = threading.Thread(target=Worker(db, settings).run_forever, kwargs={"poll_seconds": 0.5, "stop": stop},
                                      name="embedded-worker", daemon=True)
            thread.start()
        try:
            async with mcp_manager.run():
                yield
        finally:
            mcp_state["manager"] = None
            stop.set()
            if thread is not None:
                await asyncio.to_thread(thread.join, 2)

    app = FastAPI(
        lifespan=lifespan,
        title="Mortgage Closing Control Plane (synthetic demo)",
        version="0.1.0",
        description="RFC-001 B0–B2 vertical slice. Synthetic data only. Money = integer minor units; rates = decimal strings "
                    "in percentage points. No lender release, disclosure delivery or payment is ever performed.",
        # The interactive docs load third-party scripts; production serves only /openapi.json.
        docs_url=None if settings.app_env == "production" else "/docs",
        redoc_url=None if settings.app_env == "production" else "/redoc",
    )
    state = State()
    state.db, state.settings, state.store = db, settings, artifacts.open_store(settings)
    app.state.cp = state
    if settings.allowed_cors_origins:
        from fastapi.middleware.cors import CORSMiddleware

        # Bearer tokens only (no cookies), exact origins only: the counterparty agent sites.
        app.add_middleware(CORSMiddleware, allow_origins=list(settings.allowed_cors_origins), allow_credentials=False,
                           allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Correlation-ID"],
                           expose_headers=["X-Correlation-ID"], max_age=600)
    frontend_dirs = [d for d in (settings.frontend_overlay_dir, ROOT / "frontend") if d is not None and d.is_dir()]
    app.add_middleware(EdgeHeaders, settings=settings,
                       script_hashes=tuple(sorted({h for d in frontend_dirs for h in inline_script_hashes(d)})))
    # ------------------------------------------------------------------ middleware / errors

    @app.middleware("http")
    async def correlation(request: Request, call_next):
        cid = request.headers.get("X-Correlation-ID", "")
        request.state.correlation_id = cid if CORR_RE.match(cid) else new_id("corr")
        start = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Correlation-ID"] = request.state.correlation_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        dur = (time.perf_counter() - start) * 1000
        metrics.observe("http_ms", dur)
        route = getattr(request.scope.get("route"), "path", None)
        log.info("request", extra={"correlation_id": request.state.correlation_id, "method": request.method,
                                   "path": route or "(unmatched)", "status": response.status_code, "duration_ms": round(dur, 2)})
        return response

    def error_body(request: Request, code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
        return {"code": code, "message": message, "correlation_id": getattr(request.state, "correlation_id", None), "details": details or {}}

    @app.exception_handler(DomainError)
    async def domain_error(request: Request, exc: DomainError):
        if exc.status == 403:
            metrics.inc("policy_denials" if exc.code == "POLICY_DENIED" else "authz_denials")
        return JSONResponse(error_body(request, exc.code, exc.message, exc.details), status_code=exc.status)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        details = [{"loc": [str(x) for x in e.get("loc", [])], "msg": e.get("msg")} for e in exc.errors()]
        return JSONResponse(error_body(request, "INVALID", "request failed schema validation", {"errors": details}), status_code=422)

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception):  # pragma: no cover - defensive
        log.error("unhandled error (%s)", type(exc).__name__,
                  extra={"correlation_id": getattr(request.state, "correlation_id", None)})
        return JSONResponse(error_body(request, "INTERNAL", "internal error"), status_code=500)

    # ------------------------------------------------------------------ auth

    def rate_check(p: Principal, limit: int) -> None:
        if limit <= 0:
            raise RateLimited("rate limit exceeded", details={"limit": limit, "window_seconds": 60})
        principal_key = f"{p.tenant_id}:{p.principal_id}:{p.run_id or ''}"
        bucket = f"principal:{sessions.token_digest(principal_key)[:24]}"
        with db.tx() as conn:
            now = clock.now()
            window_start = clock.iso(now.replace(second=0, microsecond=0))
            execute(conn, """INSERT INTO rate_window (bucket, window_start, hits) VALUES (:b, :w, 1)
                             ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_window.hits + 1""", b=bucket, w=window_start)
            hits = one(conn, "SELECT hits FROM rate_window WHERE bucket = :b AND window_start = :w", b=bucket, w=window_start)["hits"]
            if hits == 1:
                execute(conn, "DELETE FROM rate_window WHERE bucket LIKE 'principal:%' AND window_start < :c",
                        c=clock.iso(now - timedelta(hours=2)))
            if hits > limit:
                # Roll back this attempt, matching admit_session's "refused attempt is not counted".
                raise RateLimited("rate limit exceeded", details={"limit": limit, "window_seconds": 60})

    def principal(request: Request, authorization: str | None = Header(default=None)) -> Principal:
        if not settings.demo_mode:
            raise Unauthenticated("demo identities are disabled")
        token = (authorization or "").removeprefix("Bearer ").strip() if (authorization or "").startswith("Bearer ") else ""
        if token.startswith(sessions.TOKEN_PREFIXES):
            with db.read() as conn:
                p = sessions.resolve_token(conn, token)
        elif token.startswith("demo:") and settings.static_demo_tokens:
            pid = token.removeprefix("demo:").strip()
            with db.read() as conn:
                m = one(conn, """SELECT m.*, p.display_name, p.kind FROM membership m JOIN principal p ON p.principal_id = m.principal_id
                                 WHERE m.principal_id = :p AND m.active = 1""", p=pid)
            if m is None:
                raise Unauthenticated("unknown or inactive identity")
            p = Principal(pid, m["tenant_id"], m["role"], m["organization_id"], tuple(loads(m["loan_scope_json"])), m["display_name"], kind=m["kind"])
        else:
            raise Unauthenticated("bearer credential required (session token, agent-run token, or local demo:<principal_id>)")
        route = request.scope.get("route")
        if p.run_id and getattr(route, "path", None) not in RUN_TOKEN_ROUTES:
            raise Forbidden("an agent-run credential may only call its run's capability gateway", code="RUN_TOKEN_GATEWAY_ONLY")
        rate_check(p, settings.rate_limit_per_minute)
        return p

    def ctx(request: Request, p: Principal = Depends(principal)) -> Ctx:
        return Ctx(db, settings, p, request.state.correlation_id)

    def json_response(status: int, body: dict[str, Any]) -> JSONResponse:
        return JSONResponse(body, status_code=status)

    # ------------------------------------------------------------------ ops

    @app.get("/healthz", tags=["ops"])
    def healthz() -> dict[str, str]:
        return {"status": "alive"}

    @app.get("/readyz", tags=["ops"])
    def readyz() -> JSONResponse:
        try:
            with db.read() as conn:
                packs = [r["rule_pack_id"] for r in all_rows(conn, "SELECT rule_pack_id FROM rule_pack")]
                ok = settings.demo_mode and bool(packs) and all(rule_pack.get_pack(conn, p) for p in packs)
        except Exception:  # pragma: no cover
            ok, packs = False, []
        return JSONResponse({"status": "ready" if ok else "not_ready", "rule_packs": packs}, status_code=200 if ok else 503)

    @app.get("/healthz/worker", tags=["ops"])
    def worker_healthz() -> JSONResponse:
        """503 unless a worker has reported in recently. Counts only; no job contents or host names."""
        from ..worker.main import worker_health

        try:
            health = worker_health(db)
        except Exception:  # pragma: no cover
            health = {"status": "unavailable"}
        return JSONResponse(health, status_code=200 if health.get("status") == "ok" else 503)

    @app.get("/v1/ops/metrics", tags=["ops"])
    def get_metrics(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        authorize(c.principal, "audit.read")
        return metrics.snapshot()

    @app.get("/metrics", include_in_schema=False)
    def prometheus_metrics(authorization: str | None = Header(default=None)) -> Response:
        """Prometheus scrape. Disabled (404) unless METRICS_TOKEN is set; requires `Authorization: Bearer <token>`.
        Queue gauges come from the shared database, so they include the separate worker process's state."""
        import hmac as _hmac
        if not settings.metrics_token:
            raise NotFound("not found")
        supplied = (authorization or "").removeprefix("Bearer ").strip()
        if not _hmac.compare_digest(supplied.encode(), settings.metrics_token.encode()):
            raise Unauthenticated("metrics token required")
        now = clock.now()
        gauges: dict[str, float] = {}
        with db.read() as conn:
            for state, n in ((r["state"], r["n"]) for r in all_rows(conn, "SELECT state, COUNT(*) AS n FROM job GROUP BY state")):
                gauges[f"jobs_{state.lower()}"] = n
            for state, n in ((r["state"], r["n"]) for r in all_rows(conn, "SELECT state, COUNT(*) AS n FROM outbox GROUP BY state")):
                gauges[f"outbox_{state.lower()}"] = n
            beats = [r["beat_at"] for r in all_rows(conn, "SELECT beat_at FROM worker_heartbeat WHERE state = 'RUNNING'")]
        gauges["workers_running"] = len(beats)
        if beats:
            gauges["worker_heartbeat_age_seconds"] = round((now - clock.parse(max(beats))).total_seconds(), 3)
        return Response(metrics.prometheus(gauges), media_type="text/plain; version=0.0.4; charset=utf-8")

    # ------------------------------------------------------------------ loans

    @app.get("/v1/loans", tags=["loans"])
    def list_loans(c: Ctx = Depends(ctx), cursor: str | None = Query(default=None, max_length=512),
                   limit: int = Query(default=25, ge=1, le=100)) -> dict[str, Any]:
        authorize(c.principal, "loan.read")
        after = ""
        if cursor is not None:
            try:
                after = base64.b64decode(cursor, altchars=b"-_", validate=True).decode("utf-8")
            except (ValueError, binascii.Error) as exc:
                raise Invalid("invalid loan cursor", code="INVALID_CURSOR") from exc
            if not re.fullmatch(r"[A-Za-z0-9._-]{1,255}", after):
                raise Invalid("invalid loan cursor", code="INVALID_CURSOR")
        query = "SELECT * FROM loan WHERE tenant_id = :t AND loan_id > :a"
        params: dict[str, Any] = {"t": c.tenant_id, "a": after, "n": limit + 1}
        if "*" not in c.principal.loan_scope:
            query += " AND loan_id IN :scope"
            params["scope"] = c.principal.loan_scope
        statement = text(query + " ORDER BY loan_id LIMIT :n")
        if "scope" in params:
            statement = statement.bindparams(bindparam("scope", expanding=True))
        with db.read() as conn:
            visible = [dict(row) for row in conn.execute(statement, params).mappings()]
            items = [loan_view(conn, c.principal, r) for r in visible[:limit]]
        nxt = base64.urlsafe_b64encode(visible[limit - 1]["loan_id"].encode()).decode() if len(visible) > limit else None
        return {"items": items, "next_cursor": nxt}

    @app.get("/v1/loans/{loan_id}", tags=["loans"])
    def get_loan(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        authorize_loan(c.principal, "loan.read", loan_id)
        with db.read() as conn:
            return loan_view(conn, c.principal, get_loan_row(conn, c.tenant_id, loan_id), detail=True)

    # ------------------------------------------------------------------ artifacts

    @app.post("/v1/loans/{loan_id}/artifacts", status_code=202, tags=["evidence"])
    def upload_artifact(loan_id: str, body: ArtifactUpload, c: Ctx = Depends(ctx)) -> JSONResponse:
        return json_response(202, artifacts.upload(c, state.store, loan_id, body.model_dump()))

    @app.get("/v1/artifacts/{artifact_id}/evidence", tags=["evidence"])
    def artifact_evidence(artifact_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return artifacts.evidence(c, artifact_id)

    @app.get("/v1/artifacts/{artifact_id}/content", tags=["evidence"])
    def artifact_content(artifact_id: str, exp: int, sig: str, c: Ctx = Depends(ctx)) -> Response:
        data, _mime = artifacts.content(c, state.store, artifact_id, exp, sig)
        return Response(data, media_type="application/octet-stream", headers={
            "Content-Disposition": f'attachment; filename="{artifact_id}.bin"',
            "Content-Security-Policy": "sandbox; default-src 'none'",
        })

    # ------------------------------------------------------------------ evaluations

    @app.post("/v1/loans/{loan_id}/evaluations", tags=["evaluations"])
    def evaluate_loan(loan_id: str, body: EvaluationRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        authorize_loan(c.principal, "evaluation.run", loan_id)
        with db.tx() as conn:
            return run_evaluation(conn, c, loan_id, body.expected_version, body.rule_pack_id)

    @app.get("/v1/evaluations/{evaluation_id}", tags=["evaluations"])
    def read_evaluation(evaluation_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            row = one(conn, "SELECT loan_id FROM evaluation WHERE tenant_id = :t AND evaluation_id = :e", t=c.tenant_id, e=evaluation_id)
            if row is None:
                raise NotFound("evaluation not found")
            authorize_loan(c.principal, "evaluation.read", row["loan_id"])
            return get_evaluation(conn, c.tenant_id, evaluation_id)

    # ------------------------------------------------------------------ proposals / decisions

    @app.get("/v1/loans/{loan_id}/proposals", tags=["proposals"])
    def list_proposals(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        authorize_loan(c.principal, "proposal.read", loan_id)
        with db.read() as conn:
            ids = all_rows(conn, "SELECT proposal_id FROM proposal WHERE tenant_id = :t AND loan_id = :l ORDER BY created_at", t=c.tenant_id, l=loan_id)
            return {"items": [proposals.proposal_view(conn, c.tenant_id, r["proposal_id"]) for r in ids]}

    @app.post("/v1/loans/{loan_id}/proposals", status_code=201, tags=["proposals"])
    def create_proposal(loan_id: str, body: ProposalRequest, c: Ctx = Depends(ctx),
                        idempotency_key: str | None = Header(default=None)) -> JSONResponse:
        status, resp = proposals.create_proposal(c, loan_id, body.as_service_body(), idempotency_key)
        return json_response(status, resp)

    @app.get("/v1/proposals/{proposal_id}", tags=["proposals"])
    def read_proposal(proposal_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return proposals.get_proposal(c, proposal_id)

    @app.post("/v1/proposals/{proposal_id}/decisions", tags=["proposals"])
    def decide(proposal_id: str, body: DecisionRequest, c: Ctx = Depends(ctx),
               idempotency_key: str | None = Header(default=None)) -> JSONResponse:
        status, resp = proposals.decide(c, proposal_id, body.model_dump(exclude_none=True), idempotency_key)
        return json_response(status, resp)

    # ------------------------------------------------------------------ tasks

    @app.post("/v1/loans/{loan_id}/tasks", status_code=201, tags=["tasks"])
    def create_task(loan_id: str, body: TaskRequest, c: Ctx = Depends(ctx)) -> JSONResponse:
        return json_response(201, tasks.create_task(c, loan_id, body.model_dump()))

    @app.get("/v1/tasks/{task_id}", tags=["tasks"])
    def read_task(task_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return tasks.get_task(c, task_id)

    @app.post("/v1/tasks/{task_id}/submissions", status_code=201, tags=["tasks"])
    def submit_task(task_id: str, body: SubmissionRequest, c: Ctx = Depends(ctx),
                    idempotency_key: str | None = Header(default=None)) -> JSONResponse:
        status, resp = tasks.submit(c, task_id, body.model_dump(), idempotency_key)
        return json_response(status, resp)

    # ------------------------------------------------------------------ audit / jobs / events

    @app.get("/v1/loans/{loan_id}/audit", tags=["audit"])
    def audit_log(loan_id: str, c: Ctx = Depends(ctx), cursor: int = Query(default=0, ge=0),
                  limit: int = Query(default=100, ge=1, le=500)) -> dict[str, Any]:
        authorize_loan(c.principal, "audit.read", loan_id)
        with db.read() as conn:
            get_loan_row(conn, c.tenant_id, loan_id)
            rows = all_rows(conn, "SELECT envelope_json FROM audit_event WHERE tenant_id = :t AND chain_id = :ch AND seq > :c ORDER BY seq LIMIT :n",
                            t=c.tenant_id, ch=audit.chain_id_for(c.tenant_id, loan_id), c=cursor, n=limit + 1)
        items = [loads(r["envelope_json"]) for r in rows[:limit]]
        return {"items": items, "next_cursor": items[-1]["seq"] if len(rows) > limit else None,
                "integrity_note": "Hash chain is tamper evidence only; not WORM storage or legal authorization."}

    @app.get("/v1/loans/{loan_id}/audit/verify", tags=["audit"])
    def audit_verify(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        authorize_loan(c.principal, "audit.read", loan_id)
        with db.read() as conn:
            get_loan_row(conn, c.tenant_id, loan_id)
            result = audit.verify_loan_chain(conn, c.tenant_id, loan_id)
        if not result["valid"]:
            metrics.inc("audit_verification_failures")
        return result

    @app.get("/v1/jobs/{job_id}", tags=["jobs"])
    def read_job(job_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            j = one(conn, "SELECT * FROM job WHERE job_id = :j AND tenant_id = :t", j=job_id, t=c.tenant_id)
        if j is None:
            raise NotFound("job not found")
        payload = loads(j["payload_json"])
        authorize_loan(c.principal, "job.read", payload.get("loan_id", ""))
        return {"job_id": j["job_id"], "kind": j["kind"], "state": j["state"], "attempt": j["attempt"], "max_attempts": j["max_attempts"],
                "last_error": j["last_error"], "result": loads(j["checkpoint_json"]), "updated_at": j["updated_at"]}

    @app.get("/v1/loans/{loan_id}/events", tags=["events"])
    async def loan_events(loan_id: str, request: Request, c: Ctx = Depends(ctx),
                          cursor: int | None = Query(default=None, ge=0, le=MAX_EVENT_CURSOR),
                          wait: int = Query(default=25, ge=0, le=60),
                          last_event_id: str | None = Header(default=None)) -> StreamingResponse:
        """Server-sent events. Monotonic per-loan cursor; resume with Last-Event-ID, else refetch state."""
        authorize_loan(c.principal, "events.read", loan_id)
        with db.read() as conn:
            get_loan_row(conn, c.tenant_id, loan_id)
        if cursor is None and last_event_id is not None:
            if not re.fullmatch(r"[0-9]{1,10}", last_event_id) or int(last_event_id) > MAX_EVENT_CURSOR:
                raise Invalid("invalid event cursor", code="INVALID_CURSOR")
            cursor = int(last_event_id)
        start = cursor if cursor is not None else 0

        async def stream():
            pos = start
            deadline = time.monotonic() + wait
            yield "retry: 2000\n\n"
            while True:
                with db.read() as conn:
                    rows = all_rows(conn, """SELECT seq, event_id, event_type, loan_version, occurred_at, correlation_id, causation_id, payload_json
                                             FROM domain_event WHERE tenant_id = :t AND loan_id = :l AND seq > :s ORDER BY seq LIMIT 200""",
                                    t=c.tenant_id, l=loan_id, s=pos)
                for r in rows:
                    data = {k: r[k] for k in ("event_id", "event_type", "loan_version", "occurred_at", "correlation_id", "causation_id")}
                    data["payload"] = loads(r["payload_json"])
                    yield f"id: {r['seq']}\nevent: {r['event_type']}\ndata: {json.dumps(data)}\n\n"
                    pos = r["seq"]
                if rows:
                    continue
                if time.monotonic() >= deadline or await request.is_disconnected():
                    break
                await asyncio.sleep(0.5)

        return StreamingResponse(stream(), media_type="text/event-stream")

    # ------------------------------------------------------------------ workspace read models

    @app.get("/v1/me", tags=["workspace"])
    def me(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return queries.whoami(c.principal)

    @app.get("/v1/dashboard", tags=["workspace"])
    def dashboard(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.dashboard(conn, c.principal)

    @app.get("/v1/queue", tags=["workspace"])
    def work_queue(mine: bool = Query(default=False), c: Ctx = Depends(ctx)) -> dict[str, Any]:
        """Open work in the caller's scope: what is stopped, who it waits on, and whether the caller can act now."""
        with db.read() as conn:
            return queries.work_queue(conn, c.principal, mine=mine)

    @app.get("/v1/portfolio", tags=["workspace"])
    def portfolio(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.portfolio(conn, c.principal)

    @app.get("/v1/loans/{loan_id}/artifacts", tags=["evidence"])
    def list_artifacts(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.loan_artifacts(conn, c.principal, loan_id)

    @app.get("/v1/loans/{loan_id}/tasks", tags=["tasks"])
    def list_loan_tasks(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.loan_tasks(conn, c.principal, loan_id)

    @app.get("/v1/assigned-tasks", tags=["tasks"])
    def list_assigned(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.assigned_tasks(conn, c.principal)

    @app.get("/v1/task-kinds/{kind}", tags=["tasks"])
    def task_kind(kind: str = Path(pattern=r"^[A-Z_]{1,40}$")) -> JSONResponse:
        """Public: the evidence fields a counterparty task kind accepts. Contains no loan data."""
        return JSONResponse(queries.task_requirements(kind), headers={"Access-Control-Allow-Origin": "*"})

    @app.get("/v1/approvals", tags=["proposals"])
    def list_approvals(c: Ctx = Depends(ctx), status: str | None = Query(default=None, pattern=r"^[A-Z_]{1,20}$")) -> dict[str, Any]:
        with db.read() as conn:
            return queries.approvals(conn, c.principal, status)

    @app.get("/v1/loans/{loan_id}/evaluations", tags=["evaluations"])
    def list_evaluations(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.loan_evaluations(conn, c.principal, loan_id)

    @app.get("/v1/loans/{loan_id}/versions/{version}", tags=["loans"])
    def read_version(loan_id: str, version: int, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        from ..services.loans import get_version
        authorize_loan(c.principal, "loan.read", loan_id)
        with db.read() as conn:
            get_loan_row(conn, c.tenant_id, loan_id)
            v = get_version(conn, c.tenant_id, loan_id, version)
        return {"loan_id": loan_id, "version": v["version"], "snapshot_hash": v["snapshot_hash"], "cause": v["cause"],
                "created_by": v["created_by"], "created_at": v["created_at"], "snapshot": v["snapshot"]}

    @app.get("/v1/loans/{loan_id}/correction-preview", tags=["proposals"])
    def correction_preview(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        """Dry run shared with the agent capability `preview_financial_correction`: nothing is stored."""
        return gateway.preview_financial_correction(c, gateway.LoanArgs(loan_id=loan_id))

    @app.get("/v1/loans/{loan_id}/audit/export", tags=["audit"])
    def audit_export(loan_id: str, c: Ctx = Depends(ctx)) -> JSONResponse:
        with db.read() as conn:
            body = queries.audit_export(conn, c.principal, loan_id)
        return JSONResponse(body, headers={"Content-Disposition": f'attachment; filename="audit-{loan_id}.json"'})

    @app.get("/v1/directory", tags=["workspace"])
    def directory(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        with db.read() as conn:
            return queries.directory(conn, c.principal)

    # ------------------------------------------------------------------ capability gateway / agent runs

    @app.get("/v1/capabilities", tags=["agents"])
    def list_capabilities(agent_kind: str | None = Query(default=None, max_length=40)) -> dict[str, Any]:
        caps = gateway.capabilities_for(agent_kind) if agent_kind else list(gateway.CAPABILITIES.values())
        return {"items": [cap.describe() for cap in caps],
                "excluded": ["arbitrary SQL", "shell", "arbitrary HTTP", "secrets", "file access", "payment initiation",
                             "proposal approval or rejection", "direct mutation of committed loan values"]}

    @app.post("/v1/agent-runs", status_code=201, tags=["agents"])
    def create_agent_run(body: AgentRunRequest, c: Ctx = Depends(ctx)) -> JSONResponse:
        return json_response(201, agents.create_run(c, body.model_dump()))

    @app.get("/v1/agent-runs", tags=["agents"])
    def list_agent_runs(c: Ctx = Depends(ctx), loan_id: str | None = Query(default=None, max_length=80)) -> dict[str, Any]:
        return agents.list_runs(c, loan_id)

    @app.get("/v1/agent-runs/{run_id}", tags=["agents"])
    def read_agent_run(run_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return agents.get_run(c, run_id)

    @app.post("/v1/agent-runs/{run_id}/invocations", tags=["agents"])
    def invoke_capability(run_id: str, body: InvocationRequest, c: Ctx = Depends(ctx),
                          idempotency_key: str | None = Header(default=None)) -> dict[str, Any]:
        return agents.invoke(c, run_id, body.model_dump(), idempotency_key)

    @app.post("/v1/agent-runs/{run_id}/transitions", tags=["agents"])
    def transition_agent_run(run_id: str, body: RunTransitionRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return agents.transition(c, run_id, body.model_dump())

    @app.post("/v1/agent-runs/{run_id}/cancel", tags=["agents"])
    def cancel_agent_run(run_id: str, body: CancelRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return agents.cancel(c, run_id, body.reason)

    @app.post("/v1/agent-runs/{run_id}/automation", tags=["agents"])
    def advance_offline_automation(run_id: str, body: AutomationAdvanceRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        """Offline Automation: the deterministic engine advances this run through the capability gateway. No model is called."""
        return automation.advance(c, run_id, body.model_dump())

    @app.get("/v1/agent-runs/{run_id}/automation", tags=["agents"])
    def read_offline_automation(run_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return automation.decisions(c, run_id)

    @app.post("/v1/agent-runs/{run_id}/automation/resume", tags=["agents"])
    def resume_offline_automation(run_id: str, body: AutomationAdvanceRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        """The closer who authorized an offline run continues it (or answers its pending confirmation) from any tab.
        The engine still acts only as the run's agent principal. Run credentials cannot call this route."""
        return automation.resume_as_authorizer(c, run_id, body.model_dump())

    class _MCPEndpoint:
        def _preflight(self, headers: dict[str, str]) -> DomainError | None:
            try:
                p = mcp_server.authenticate_http(db, headers)
                rate_check(p, settings.rate_limit_per_minute)
            except DomainError as exc:
                return exc
            return None

        async def __call__(self, scope, receive, send):
            manager = mcp_state["manager"]
            if manager is None:
                await JSONResponse({"code": "MCP_UNAVAILABLE", "message": "MCP transport is not running", "details": {}},
                                   status_code=503)(scope, receive, send)
                return
            headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
            if not mcp_server.host_allowed(headers.get("host", ""), mcp_hosts):
                await JSONResponse({"code": "UNTRUSTED_HOST", "message": "this host is not served here", "details": {}},
                                   status_code=421)(scope, receive, send)
                return
            err = await asyncio.to_thread(self._preflight, headers)
            if err is not None:
                extra = {"WWW-Authenticate": 'Bearer realm="mcp", error="invalid_token"'} if err.status == 401 else None
                await JSONResponse({"code": err.code, "message": err.message, "details": err.details},
                                   status_code=err.status, headers=extra)(scope, receive, send)
                return
            await manager.handle_request(scope, receive, send)

    from starlette.routing import Route
    app.router.routes.append(Route("/mcp", endpoint=_MCPEndpoint(), methods=["GET", "POST", "DELETE"]))

    # ------------------------------------------------------------------ status, boarding, servicing (PRD §16–§19)

    issuers = boarding.IssuerRegistry.from_settings(settings)

    @app.get("/v1/loans/{loan_id}/status", tags=["loans"])
    def loan_status(loan_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        """Tier R: committed version, state digest, lifecycle stage and the deterministic cure/APR figures."""
        with db.read() as conn:
            return queries.loan_status(conn, c.principal, loan_id)

    @app.get("/v1/capability-tiers", tags=["workspace"])
    def capability_tiers(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        """The nine PRD capabilities with their tier (R read / D draft / C human commit) and whether you may call them."""
        return queries.capability_tiers(c.principal)

    @app.post("/v1/boarding/closing-confirmations", status_code=201, tags=["boarding"])
    def ingest_closing_confirmation(body: ClosingConfirmedEvent, c: Ctx = Depends(ctx)) -> JSONResponse:
        """Verify a signed ClosingConfirmedExternalEvent, reconcile it against committed state, and open a servicing account."""
        status, resp = boarding.ingest(c, issuers, body.model_dump())
        return json_response(status, resp)

    @app.get("/v1/loans/{loan_id}/payment-schedule", tags=["servicing"])
    def payment_schedule(loan_id: str, c: Ctx = Depends(ctx), count: int = Query(default=12, ge=1, le=360)) -> dict[str, Any]:
        return boarding.payment_schedule(c, loan_id, count)

    @app.get("/v1/servicing/accounts", tags=["servicing"])
    def servicing_accounts(c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return boarding.list_accounts(c)

    @app.get("/v1/servicing/accounts/{account_id}", tags=["servicing"])
    def servicing_account(account_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return servicing.get_account(c, account_id)

    @app.post("/v1/servicing/accounts/{account_id}/consents", status_code=201, tags=["servicing"])
    def grant_consent(account_id: str, body: ConsentGrantRequest, c: Ctx = Depends(ctx)) -> JSONResponse:
        return json_response(201, servicing.grant_consent(c, account_id, body.model_dump()))

    @app.post("/v1/servicing/consents/{consent_id}/revocations", tags=["servicing"])
    def revoke_consent(consent_id: str, body: ConsentRevokeRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return servicing.revoke_consent(c, consent_id, body.model_dump())

    @app.post("/v1/servicing/hardship-reports", status_code=201, tags=["servicing"])
    def submit_hardship(body: HardshipReportRequest, c: Ctx = Depends(ctx),
                        idempotency_key: str | None = Header(default=None)) -> JSONResponse:
        return json_response(*servicing.submit_hardship(c, body.model_dump(), idempotency_key))

    @app.post("/v1/servicing/assistance-cases", status_code=201, tags=["servicing"])
    def create_case(body: AssistanceCaseRequest, c: Ctx = Depends(ctx),
                    idempotency_key: str | None = Header(default=None)) -> JSONResponse:
        return json_response(*servicing.create_case(c, body.model_dump(), idempotency_key))

    @app.get("/v1/servicing/assistance-cases/{case_id}", tags=["servicing"])
    def read_case(case_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return servicing.get_case(c, case_id)

    @app.post("/v1/servicing/assistance-cases/{case_id}/reviews", tags=["servicing"])
    def review_case(case_id: str, body: CaseReviewRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
        return servicing.review_case(c, case_id, body.model_dump())

    @app.post("/v1/servicing/callback-requests", status_code=201, tags=["servicing"])
    def request_callback(body: CallbackRequest, c: Ctx = Depends(ctx),
                         idempotency_key: str | None = Header(default=None)) -> JSONResponse:
        return json_response(*servicing.request_callback(c, body.model_dump(), idempotency_key))

    @app.post("/v1/servicing/outreach-drafts", status_code=201, tags=["servicing"])
    def draft_outreach(body: OutreachDraftRequest, c: Ctx = Depends(ctx)) -> JSONResponse:
        return json_response(201, servicing.draft_outreach(c, body.model_dump()))

    # ------------------------------------------------------------------ demo

    SAMPLES = {
        "scenario-a-closing-disclosure": ("closing_disclosure", ROOT / "fixtures" / "synthetic" / "scenario_a" / "closing_disclosure.json"),
        "scenario-a-closing-disclosure-pdf": ("closing_disclosure", ROOT / "fixtures" / "synthetic" / "scenario_a" / "closing_disclosure.pdf"),
        "scenario-c-title-notice": ("title_notice", ROOT / "fixtures" / "synthetic" / "scenario_c" / "title_notice.json"),
    }

    if settings.demo_mode:
        @app.post("/v1/demo/sessions", status_code=201, tags=["demo"])
        def create_demo_session(request: Request) -> JSONResponse:
            """Creates an isolated synthetic tenant with its own loans and role tokens. No credentials required (synthetic sandbox)."""
            # Behind a proxy, run uvicorn with --proxy-headers --forwarded-allow-ips=<proxy> so this is the visitor.
            return json_response(201, sessions.create_session(db, settings, client=request.client.host if request.client else "unknown"))

        @app.post("/v1/demo/settlement-simulator/loans/{loan_id}/confirmations", tags=["demo"])
        def simulate_closing_confirmation(loan_id: str, body: SimulateConfirmationRequest, c: Ctx = Depends(ctx)) -> dict[str, Any]:
            """Synthetic external Settlement Simulator: returns a signed ClosingConfirmedExternalEvent to submit for boarding."""
            return boarding.simulate_confirmation(c, issuers, loan_id, body.model_dump())

        @app.get("/v1/demo/samples", tags=["demo"])
        def list_samples(c: Ctx = Depends(ctx)) -> dict[str, Any]:
            return {"items": [{"sample_id": k, "kind": v[0], "filename": v[1].name, "mime": "application/pdf" if v[1].suffix == ".pdf" else "application/json", "synthetic": True}
                              for k, v in SAMPLES.items()]}

        @app.get("/v1/demo/samples/{sample_id}", tags=["demo"])
        def get_sample(sample_id: str, c: Ctx = Depends(ctx)) -> dict[str, Any]:
            if sample_id not in SAMPLES:
                raise NotFound("sample not found")
            kind, path = SAMPLES[sample_id]
            return {"sample_id": sample_id, "kind": kind, "filename": path.name, "mime": "application/pdf" if path.suffix == ".pdf" else "application/json",
                    "content_base64": base64.b64encode(path.read_bytes()).decode(), "synthetic": True}

    def demo_run(body: DemoRunRequest, c: Ctx = Depends(ctx)) -> JSONResponse:
        """Local synthetic mode only. Creates a fresh run of fixture loans; never deletes history."""
        authorize(c.principal, "demo.seed")
        if body.run_id == "default":
            raise Invalid("use a new run_id")
        return json_response(201, seed_run(db, settings, body.run_id, c.tenant_id))

    if settings.demo_mode:
        app.post("/v1/demo/runs", status_code=201, tags=["demo"])(demo_run)

    # ------------------------------------------------------------------ frontend + embedded worker (local demo)

    frontend_dir = ROOT / "frontend"
    if settings.demo_mode and settings.serve_frontend and frontend_dir.is_dir():
        # Same origin as the API: no CORS, and /v1 routes above take precedence over static paths.
        from fastapi.responses import RedirectResponse
        from fastapi.staticfiles import StaticFiles

        @app.get("/", include_in_schema=False)
        def home() -> RedirectResponse:
            # The site opens on the 3D Closing Engine; the earlier 2D studies index stays at /index.html.
            return RedirectResponse(settings.frontend_home, status_code=307)

        static = StaticFiles(directory=frontend_dir, html=True)
        # Files rendered for this deployment's origins (tools/render_deployment.py) take precedence over the loopback originals.
        static.all_directories = [d for d in frontend_dirs]
        app.mount("/", static, name="frontend")

    return app


def _lazy_app() -> FastAPI:  # pragma: no cover
    return create_app()


class _LazyASGI:  # pragma: no cover - lets `uvicorn mortgage.api.app:app` work without import-time side effects
    _app: FastAPI | None = None

    async def __call__(self, scope, receive, send):
        if self._app is None:
            self._app = _lazy_app()
        await self._app(scope, receive, send)


app = _LazyASGI()
