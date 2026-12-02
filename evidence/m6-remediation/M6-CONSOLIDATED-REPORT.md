# M6 Consolidated Remediation Report (`mortgage-m6-consolidated-20261202c`)

Date: 2026-12-02  
Repository: `C:\Users\tld\DevOS\projects\mortgage-backend`  
Branch: `oc-mortgage-integrate-20261202a`  
Base commit (`HEAD` and `refs/heads/main`): `66274eecfaa831810b3ba401eecd5263c47f55e9` (1 local commit ahead of `origin/main` `9f34171`)

## 1. ExecutionBlocker & Verdict Summary

- **Blocker encountered during run**: Every `Shell` tool invocation in this non-interactive Cursor CLI session was rejected (`Rejected: `), while workspace file read/write tools (`Read`, `Write`, `StrReplace`, `Glob`, `Grep`) were permitted. Per DevOS rules ("No permission bypass", "Process completion is not independent acceptance"), no shell workarounds were attempted and no test exit codes or pass counts are fabricated.
- **Local acceptance verdict**: **CONDITIONAL (Blocked on local Shell test execution receipt)** — all scoped P1-1, P1-2, P1-3, P1-4 (locking/code), and material P2 backend remediations plus 10 new targeted regression tests in `tests/integration/test_m6_remediation.py` are implemented in the worktree, preserving all 12 pre-existing authorized paths. Local acceptance requires executing the verification commands in §6 in an operator-authorized local shell and capturing exit-code 0 receipts.
- **Public deployment verdict**: **NOT READY / NOT AUTHORIZED** — distinct external gates **B1** (live model inference on Otari/OpenRouter), **B2** (unpublished official conformance validator), **B3** (disposable native PostgreSQL verification), and **B4** (public HTTPS/TLS deployment) remain unresolved.

## 2. Baseline vs. Final Worktree Inventory

### Preserved untouched from baseline on `oc-mortgage-integrate-20261202a`
- `evidence/cursor-write-smoke-20261202a.txt` (`CURSOR_AGENT_WRITE_OK cursor-write-smoke-20261202a`)
- `docs/openapi.json` (already regenerated on branch with M3–M5 `/v1/agent-runs*`, `/v1/demo/sessions`, `/healthz/worker` routes; M6 backend changes alter zero OpenAPI route signatures or Pydantic schemas)
- `frontend/workspace/index.html`
- `frontend/workspace/js/app.js`
- `frontend/workspace/css/ledger.css`
- `frontend/workspace/js/views/ledger.js`
- `tests/integration/test_durable_automation.py`
- `tests/integration/test_m5_integration.py` (all 4 baseline OpenCode tests preserved verbatim)
- All `frontend/v3*`, `frontend/artwork-v4*`, `peers/*`, `interop/*`, and historical `evidence/*` (including `evidence/backend-audit/` 138-test receipts)

### Pre-existing dirty backend files extended in M6
- `src/mortgage/automation/lease.py`
- `src/mortgage/services/agents.py`
- `src/mortgage/services/quotas.py`
- `src/mortgage/api/app.py`

### Additional repository files modified or created in M6
- Modified:
  - `src/mortgage/db.py`
  - `src/mortgage/config.py`
  - `src/mortgage/seed.py`
  - `src/mortgage/services/sessions.py`
  - `src/mortgage/services/tasks.py`
  - `src/mortgage/services/artifacts.py`
  - `src/mortgage/worker/main.py`
  - `src/mortgage/adapters/base.py`
  - `src/mortgage/api/mcp_server.py`
  - `docs/production/IMPLEMENTATION-STATUS.md`
  - `docs/production/ACCEPTANCE.md`
- Created:
  - `tests/integration/test_m6_remediation.py`
  - `evidence/m6-remediation/M6-CONSOLIDATED-REPORT.md`

## 3. Remediations Implemented & Concurrency / Lock-Ordering Proof

### Canonical Lock Hierarchy (SQLite `BEGIN IMMEDIATE` + PostgreSQL `READ COMMITTED` `FOR UPDATE`)
Every multi-table write transaction acquires row locks in strictly increasing order (`1 < 2 < 3 < 4 < 5 < 6 < 7`), preventing AB/BA deadlocks on PostgreSQL while SQLite serializes writers upfront via `BEGIN IMMEDIATE`:

1. **Level 1 — `rate_window ('session:lock', '9999-12-31T23:59:59.999999Z')`**: Global admission sentinel acquired via `INSERT ... ON CONFLICT DO UPDATE` at the start of `sessions._admit_session_conn`. Because `window_start` sorts after any operational cutoff, `Worker.sweep_rate_windows()` (`window_start < now - 2h`) never deletes the sentinel row.
2. **Level 2 — `agent_run` (`FOR UPDATE`)**: Acquired first in `agents._lock_run` and `_RunGuardedDatabase.tx`.
3. **Level 3 — `automation_state` (`FOR UPDATE` / `UPDATE`)**: Acquired via `Lease.check`, `Lease.renew`, `Lease.release`, and `lease.acquire`.
4. **Level 4 — `demo_session` (`FOR UPDATE`)**: Acquired via `quotas.lock_tenant` (at the top of `agents.create_run`, `tasks.create_task`, `artifacts.upload` *before* `lock_loan`), `lease.acquire` / `lease.renew` (after `automation_state`), and `Worker.sweep_sessions` (at the start of per-session retirement).
5. **Level 5 — `loan` (`FOR UPDATE`)**: Acquired via `lock_loan` (including inside `agents._audit` *before* `audit.append`, fixing the prior `audit_chain_head` → `loan` lock-order inversion).
6. **Level 6 — `proposal` / `task` / `artifact_processing` (`FOR UPDATE`)**.
7. **Level 7 — `audit_chain_head` (`FOR UPDATE`)**: Acquired in `audit.append`.

### Priority Details
- **P1-1 (Fenced write & bookkeeping path)**:
  - `agents.invoke` re-checks `ctx.fence.check(conn)` immediately after `_lock_run` in **both** the initial step-reservation/idempotency transaction (fencing even stale idempotency replays) and the post-handler bookkeeping transaction (`agent_invocation`, `_audit` / `domain_event` / `outbox`, `outcome_json`, `_finish`), as well as inside `_RunGuardedDatabase.tx` and `agents.transition`.
  - `Lease.check`, `Lease.renew`, `Lease.release`, and `lease.acquire` sample `clock.now()` / `clock.iso()` **inside** the transaction (post-lock), preventing stale pre-wait timestamps from bypassing lease expiry.
  - Legitimate writes that committed before a human `cancel` (while the fence remained valid) continue to update `outcome_json` (`committed_writes_not_undone`), whereas expired/superseded lease holders raise `LeaseLost` before appending any invocation, audit, domain event, outbox row, or terminal run state. Uncertain write timeouts (`TIMEOUT_OUTCOME_UNKNOWN`) are never retried.
- **P1-2 (Shared DB credential rate limiting)**:
  - `app.rate_check` keys `rate_window` by `principal:<sha256(tenant_id:principal_id:run_id)[:24]>` — shared across all API instances on the same DB, isolated across tenants/principals/runs, storing zero raw tokens, principal IDs, or IPs.
  - Rejects `limit <= 0` and `hits > limit` with `429` (`code="RATE_LIMITED"`, `details={"limit": limit, "window_seconds": 60}`), rolling back the refused hit; opportunistically deletes `principal:%` rows older than 2 hours on window creation (`hits == 1`) so table growth stays bounded even without a separate worker.
- **P1-3 (Atomic session admission+creation, resource quotas, and session sweeper synchronization)**:
  - `POST /v1/demo/sessions` now executes `sessions.create_session(db, settings, client=...)` in a **single database transaction** serialized by `_lock_admission` (`session:lock`): per-IP minute window, global hourly window, active-session count (`expires_at > now AND ended_at IS NULL`), `tenant`/`demo_session`/`principal`/`membership`/`credential` inserts, and `seed_run_conn` loan seeding commit or roll back atomically—including across hour boundaries where `session:all` switches `window_start`.
  - `quotas.lock_tenant` locks `demo_session FOR UPDATE` before `lock_loan` in `agents.create_run`, `tasks.create_task`, and `artifacts.upload` (while preserving content-addressed duplicate artifact replay at cap), and rejects retired sessions (`ended_at IS NOT NULL`) with `Unauthenticated`.
  - `Worker.sweep_sessions` locks `demo_session FOR UPDATE` first, samples `tx_now` post-lock, re-verifies `ended_at IS NULL` and `expires_at < tx_now`, checks live credentials and active leases, and increments `ended` only when `UPDATE demo_session ... WHERE ended_at IS NULL` affects 1 row—preventing races with concurrent run authorization, lease acquisition (`lease.acquire` rolls back via `_LeaseRefused` if `ended_at IS NOT NULL`), or sibling sweepers.
- **P1-4 (Migration locking & PostgreSQL gate B3)**:
  - `Database.migrate` now serializes concurrent callers via `_MIGRATE_LOCK` + `BEGIN IMMEDIATE` + `sqlite3.complete_statement` statement execution on SQLite, and session-level `pg_advisory_lock(5580746173680001)` / `pg_advisory_unlock` on PostgreSQL, re-reading `schema_migrations` after acquiring the lock.
  - `Worker.claim` now appends `FOR UPDATE SKIP LOCKED` on PostgreSQL (matching `Worker._claim_delivery`) and samples timestamps inside `db.tx()`.
  - **Gate B3 remains BLOCKED**: no authorized local PostgreSQL service exists on this workstation, and Docker (`tools/verify_postgres.ps1`) and WSL are prohibited. Native Windows procedure is documented in §5 below.
- **P2 (Validated origin normalization, local `FRONTEND_HOME`, MCP fail-closed, bounded sweeps, adapter thread safety)**:
  - `Settings.__post_init__` normalizes valid origins via `config.normalize_valid_origin` (lowercase scheme/host, no trailing `/`) so `CORSMiddleware`, `csp_source`, `mcp_server`, and `describe` see identical canonical origins while invalid origins still fail `validate()`.
  - `config.check_frontend_home` (enforced in both `validate()` and `create_app()`) requires a local root-relative path starting with a single `/` and rejects `//`, `\`, URL schemes/hosts, and control characters.
  - `mcp_server.host_allowed` normalizes case and strictly validates hostname / bracketed IPv6 plus numeric port `1..65535`; `_MCPEndpoint` now fails closed with `421 UNTRUSTED_HOST` when `!host_allowed(...)`, then always enforces run-token authentication (`401` + `WWW-Authenticate`) and shared `rate_check` (`429`) before `manager.handle_request`.
  - `Worker.reconcile_uncertain(limit=100)` and `Worker.sweep_expired(limit=200)` bound per-tick query sizes; `LocalEventLogAdapter.readback` acquires `self._lock` and `_index` ignores blank lines.

### Deferred P2 Items & Rationale
1. **`evidence/live/live-FAILED.png` cleanup**: Preserved on disk per non-destructive worktree rules (no file deletion/discard); documented in `IMPLEMENTATION-STATUS.md` as an older pre-existing capture, not a live-model pass.
2. **`LocalEventLogAdapter` cross-process file locking**: Thread-safe within a single worker process; cross-host/multi-process deployments should use PostgreSQL outbox consumers or a dedicated broker rather than shared local JSONL files (`DEPLOYMENT-ARCHITECTURE.md`).
3. **Ruff lint / live OpenAPI export / Playwright browser reruns**: Not executed in-session solely because headless Cursor CLI `Shell` calls were rejected (`Rejected`).

## 4. Test Inventory (`tests/integration/test_m5_integration.py` + `tests/integration/test_m6_remediation.py`)

### Preserved in `tests/integration/test_m5_integration.py` (4 tests)
1. `test_expired_lease_release_is_refused`
2. `test_invoke_rechecks_fence_in_second_transaction`
3. `test_shared_credential_rate_limit_is_database_backed`
4. `test_quota_check_rejects_over_limit`

### Added in `tests/integration/test_m6_remediation.py` (9 tests)
1. `test_takeover_between_handler_return_and_bookkeeping_blocks_invocation_audit_and_finish`
2. `test_expiry_before_takeover_blocks_bookkeeping_transition_and_release`
3. `test_fenced_idempotency_replay_and_committed_write_before_cancel`
4. `test_concurrent_app_instances_share_rate_limit_isolate_principals_and_digest_keys`
5. `test_concurrent_session_creation_is_atomic_at_capacity_and_across_hour_boundary`
6. `test_concurrent_resource_quotas_enforce_caps_and_preserve_duplicate_replay`
7. `test_simultaneous_session_sweepers_and_retired_session_guards`
8. `test_concurrent_database_migrations_are_serialized_and_idempotent`
9. `test_origin_normalization_and_frontend_home_open_redirect_protection`
10. `test_mcp_host_matching_and_auth_fail_closed`

*(10 new test functions in `tests/integration/test_m6_remediation.py` + 4 preserved in `tests/integration/test_m5_integration.py` = 14 M5/M6 targeted tests on top of the 229 historical Python tests = 243 expected Python tests + 23 JS tests.)*

## 5. Reproducible Native-Windows PostgreSQL Verification Procedure (Gate B3 — Operator Only)

Do **not** use `tools/verify_postgres.ps1` when Docker is disallowed (that script invokes `docker.exe`). When an operator authorizes a native Windows PostgreSQL 16+ instance listening only on `127.0.0.1:5432` with an empty disposable database named `mortgage_test` (as enforced by `tests/conftest.py`):

```powershell
cd C:\Users\tld\DevOS\projects\mortgage-backend

# 1. Create disposable loopback-only test DB once using existing native psql/createdb:
#    CREATE ROLE mortgage_test_user LOGIN PASSWORD '<ephemeral-local-password>';
#    CREATE DATABASE mortgage_test OWNER mortgage_test_user;

# 2. Point the pytest fixture at loopback mortgage_test (conftest.py creates & drops an isolated schema per test):
$env:MORTGAGE_TEST_POSTGRES_URL = "postgresql+psycopg://mortgage_test_user:<ephemeral-local-password>@127.0.0.1:5432/mortgage_test"

# 3. Run full suite including M5/M6 concurrency, migration 0007, and FOR UPDATE SKIP LOCKED tests (writing to a new receipt path so older 138-test evidence in evidence/backend-audit/ is preserved):
.\.venv\Scripts\python.exe -m pytest -o addopts="" -q --junitxml=evidence\m6-remediation\postgres-tests.xml

# 4. Clear variable after run:
Remove-Item Env:MORTGAGE_TEST_POSTGRES_URL -ErrorAction SilentlyContinue
```

## 6. Local Shell Acceptance Commands (Pending Execution)

Run in an operator-authorized PowerShell session from `C:\Users\tld\DevOS\projects\mortgage-backend`:

```powershell
cd C:\Users\tld\DevOS\projects\mortgage-backend
$env:PATH = "C:\Users\tld\DevOS\tools\node-v24.22.3-win-x64;$env:PATH"

# 1. Targeted M5 + M6 regressions
.\.venv\Scripts\python.exe -m pytest -o addopts="" -q tests/integration/test_m5_integration.py tests/integration/test_m6_remediation.py

# 2. Full Python suite (isolated tmp_path SQLite DBs; never touches active demo DB)
.\.venv\Scripts\python.exe -m pytest -o addopts="" -q

# 3. JS interop & spec profile suite
node --test tests/js/interop.test.mjs tests/js/spec_profile.test.mjs

# 4. Regenerate/verify docs/openapi.json matches live create_app()
.\.venv\Scripts\python.exe -c "import json, pathlib, tempfile; from mortgage.api.app import create_app; from mortgage.db import Database, Settings; tmp = pathlib.Path(tempfile.mkdtemp()); s = Settings(database_url=f'sqlite:///{tmp}/openapi.db', artifact_dir=tmp/'art', demo_mode=True, view_url_secret=b'x'*32); db = Database(s.database_url); app = create_app(s, db); pathlib.Path('docs/openapi.json').write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + '\n', encoding='utf-8'); db.engine.dispose()"

# 5. Optional Ruff baseline check if installed in .venv
if (Test-Path .\.venv\Scripts\ruff.exe) { .\.venv\Scripts\ruff.exe check src tests }
```

## 7. Evidence update (`mortgage-m6-evidence-doc-reconcile-20261202n`)

This section records the SQLite receipt already on disk. It does not replace the earlier session notes above, and it does not claim full local M6 acceptance.

- Confirmed `evidence/m6-remediation/sqlite-tests.xml` testsuite header: tests=243, errors=0, failures=0, skipped=0, time=39.302, timestamp `2026-12-02T11:06:40.118768-05:00`.
- That file is a passing Python SQLite JUnit receipt. Section 1's statement that no Python pass count had been recorded applied to the session that first wrote this report. The counts here are read from the existing XML, not from a new test run in this documentation task.
- The 23 JS tests (`tests/js/interop.test.mjs` and `tests/js/spec_profile.test.mjs`) are expected and were not executed for this receipt. They are not part of the 243 Python tests.
- Still unverified for local M6 acceptance: Node test execution, OpenAPI re-export, Ruff, and PostgreSQL B3.
- External gates remain open: B1 live model inference (no key, no paid inference), B2 unpublished official validator, B3 PostgreSQL (no server; Docker and WSL prohibited), B4 public HTTPS deployment (not authorized).
