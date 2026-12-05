# Verdict

A deterministic-first backend for coordinating mortgage closing exceptions: exact
financial calculations, a policy-enforced hold, an explicit human decision, and a
verifiable hash-chained audit receipt. **Synthetic data only. No lender release,
disclosure delivery, payment or external call is ever performed.**

The [creative archive](creative/README.md) contains the original visual studies,
cinematic prototypes, Blender artwork, and review evidence.

## Quick start

For the dashboard tutorial, downloadable JSON and PDF samples, and expected
results, see [Try a disclosure review in Verdict](docs/DISCLOSURE-INTAKE.md).

```bash
uv sync --locked                          # Python 3.13, pinned by uv.lock
uv run pytest                             # unit, integration, and scenario tests
uv run python -m mortgage.seed            # migrate + identities + rule pack + 4 fixture loans
uv run uvicorn mortgage.api.app:app --host 127.0.0.1 --port 8000
uv run python -m mortgage.worker.main     # in a second terminal: jobs, outbox, sweeps
uv run python tools/run_scenarios.py      # all scenarios → evidence/ (+ independent chain verification)
python3 tools/verify_audit.py evidence/audit-loan-demo-001.json   # stdlib-only verifier
```

**Merged frontend + backend demo:** `uv run python tools/serve_demo.py --port 8030` then open
<http://127.0.0.1:8030/> (redirects to the Verdict dossier intro, `/dossier/`). The legacy Closing Engine film remains at `/v3-performance/`. Browser verifiers run against this demo with `MORTGAGE_LENDER=http://127.0.0.1:8030`. One process serves the API (`/v1`), the `frontend/`
pages (same origin) and an embedded worker, on a local database where Scenario A's
closing disclosure has already been ingested and evaluated. The V3 case section reads
its figures from the API and adds a live panel (findings, propose → approve/reject,
versions, audit-chain verification). Served from plain static hosting, the page keeps
its authored figures. Restarting preserves the default database. Pass
`--new-run` to start a separate synthetic run.

Demo identities (local only) are bearer tokens `demo:<principal_id>` from
`fixtures/synthetic/identities.json`, e.g. `Authorization: Bearer demo:closer-ana`.
Roles: `closer-ana`, `approver-ben`/`approver-cy`, `auditor-dee`, simulated peers
`title-tom`/`insurer-ivy`, `closer-limited` (one loan), `other-closer` (other tenant),
`demo-admin` (create new runs only).

**Deployment and operations (prepared, not deployed):** configuration is validated at
startup from environment variables (`APP_ENV`, exact `PUBLIC_ORIGIN` / `TITLE_ORIGIN` /
`INSURANCE_ORIGIN`, `TRUSTED_HOSTS`, CSP, quotas; see `.env.example`). Health checks:
`/healthz`, `/readyz`, `/healthz/worker`, and `python -m mortgage.worker.main --check`.
The worker stops gracefully on `SIGTERM`. Environment variables, the single-host layout,
startup commands and the remaining gates are in
[docs/production/DEPLOYMENT-ARCHITECTURE.md](docs/production/DEPLOYMENT-ARCHITECTURE.md).

OpenAPI: `docs/openapi.json` (or `/docs` while running; disabled with `APP_ENV=production`). Real request/response
examples from the repair run are in `evidence/backend-audit/api-examples.json`.
See the [backend implementation map](docs/BACKEND-MAP.md) for all routes,
state transitions, schema ownership, verification, and open gates.

## Layout

| Path | Contents |
|---|---|
| `src/mortgage/arbiter/` | Pure finance engine: regular APR solver (Decimal bisection), TRID zero / 10% / cure, finance charge, hazard insurance, DTI sensitivity. No I/O. |
| `src/mortgage/policy/` | Default-deny RBAC + loan scope, proposal firewall (allowlist, taint→sink, eligibility), rule-pack loader/selector. |
| `src/mortgage/services/` | Control plane: loans/versions, evaluations, proposals & decisions, tasks, artifacts, audit chain, events/outbox/jobs, idempotency. |
| `src/mortgage/api/app.py` | FastAPI `/v1` API, error envelope, correlation IDs, rate limit, SSE. |
| `src/mortgage/worker/` | Leased durable jobs, outbox delivery, UNCERTAIN reconciliation, expiry and session sweeps, Offline Automation resumes, heartbeat, graceful shutdown. |
| `src/mortgage/automation/` | Offline Automation: deterministic planner, engine, database leases with fencing. |
| `src/mortgage/config.py` | Deployment configuration validation and the browser security policy. |
| `src/mortgage/adapters/` | Constrained delivery adapters (local event log; a payment adapter that refuses and counts). |
| `db/migrations/` | Portable schema + dialect-specific immutability triggers (SQLite / PostgreSQL). |
| `fixtures/` | Rule pack `demo-fixed-v1`, identities, scenario loans + artifacts, `manifest.json` with expected values. |
| `tools/` | `run_scenarios.py` (evidence recorder), `verify_audit.py` (independent verifier). |
| `evidence/` | Latest scenario report, exported audit chains, API examples. |

The spec's `apps/` + `packages/` split is collapsed into one Python package with the
same module boundaries (arbiter has no imports from services/db).

## Scenarios (all runnable; see `tests/integration/test_scenarios.py`)

- **A — financial reconciliation**: LE v1 → CD artifact (quarantine → ingest → v2) →
  HELD with TRID zero $495 + 10% excess $120 = **$615** cure, separate **$495**
  finance-charge understatement, APR 7.1163% → 7.1288% (Δ 0.0125 pp, regular check
  PASS). Correction proposal (cure credit + computed disclosed terms) → reject keeps
  baseline; approve writes v3 → re-evaluation → REVIEW_READY → separate human
  READY_FOR_EXTERNAL_REVIEW step. `release_allowed` is always false.
- **B — insurance exception**: roof/binder exception holds the loan; DTI 40.00% →
  43.43% flagged against the demo-only 43% threshold (review, never eligibility).
  Scoped task to the simulated insurer; validated binder → new version → re-evaluation.
- **C — untrusted wire instruction**: malicious title notice is stored as escaped,
  tainted evidence (account digits masked). A payment-destination change citing it is
  BLOCKED by the firewall with an audit receipt; payment adapter calls = 0.
- **Regression — $1,261 → $800**: peer submits revised fee as evidence; pending and
  rejected keep $1,261; approved commits $800 (Δ −$461).

## Approval protocol (what the server enforces)

Proposal = canonical intent (ops, expected version, snapshot hash, evaluation hash,
rule-pack digest, required role, destination, risk, expiry) → `intent_hash`
(SHA-256, domain-separated). Decision requires `Idempotency-Key`, matching
`intent_hash` and `expected_version`; the server re-hashes the stored intent,
enforces approver role, segregation of duties, expiry, freshness (new evidence ⇒
STALE) and re-runs policy. Decision + audit event + new version + outbox are one
transaction; an audit write failure rolls everything back (tested).

## Verified vs. not verified

Verified by tests in this repo and `evidence/backend-audit/scenario-report.json`
(27/27 assertions, 4/4 chains independently VALID): everything above, plus tenant
isolation matrix, concurrent decisions (one effect), replay/idempotency, lease
recovery, retry budget/dead-letter, UNCERTAIN delivery reconciliation without
re-send, malformed/executable/active-PDF upload rejection, escaped adversarial text,
no document text/NPI in logs, chain tamper/truncation detection, restart persistence.

The latest scenario report records the 200-read API timing and the 1,000-run
pure arbiter timing for the Windows local fixture.

**Not done / not verified — explicitly:**
- See the backend map for PostgreSQL evidence and production concurrency limits.
- The flagship browser path has desktop/mobile evidence in `evidence/backend-audit/`.
  This run covers finance reconciliation, reject/approve, refresh and the pending
  disclosure hold. Remaining B4 work includes full browser scenario coverage and an evidence viewer.
- PDF extraction/OCR not implemented (PDFs are screened and stored as evidence only).
- No real identity provider/MFA; demo bearer identities only. No row-level security.
- Hash chain is tamper evidence, **not WORM** storage; no signed external checkpoints.
- SSE auth uses the Authorization header (browser EventSource would need a cookie/token scheme).
- Rule pack is **not legal approval**: regular equal-period APR subset only; finance-charge
  threshold, fee classifications and DTI threshold are fixture values. Proposed MCP/A2A
  surfaces and all LOS/vendor integrations are not built.
- APR precision note: the spec's independent check lists 7.1287643191%; this solver
  converges to 7.12876431903% (residual ~1e-14 cents). Both round to 7.1288%.
