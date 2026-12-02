# Concise integration contract — mortgage-integration-sprint-20261202s

## Purpose and boundary

Connect an accessible local cinematic landing to the **actual server-backed `Calibrated Ledger` workspace** without modifying the existing cinematic successor or backend worktree. This harness is independent, local-only, read-only for loan/domain data, and **not production**. No paid API, paid inference, installation, download, permission change, publication, deployment, Git commit/push, real counterparty, payment, disclosure delivery, human decision, proposal mutation, or funding is performed. `POST /v1/demo/sessions` creates only an isolated synthetic sandbox session in the selected backend; the harness never sends tokens in URLs and never renders them.

The selected server-backed synthetic loan is **`loan-demo-001`**. The separate static **M-495** scenario is not claimed to be returned by that server. `fixtures/m495-synthetic.json` is explicitly `SYNTHETIC_NOT_SERVER_STATE`. No `M-512`/`M-488` is fabricated; no `$1,261→$800` conversion is included.

## Synthetic M-495 invariants (must survive merge)

- `$495.00 Box A + $120.00 = $615.00 held cure`; `trid_zero_minor=49500`, `ten_percent_excess_minor=12000`, `held_cure_minor=61500`.
- Separate `$495.00` finance-charge understatement; not netted against cure; `finance_charge_understatement_minor=49500`.
- `APR 7.1163% → 7.1288%`; retain exact server strings when server provides computed values.
- `review_status=PENDING_REVIEW`, never `PENDING_HUMAN_REVIEW`; `PENDING_REVIEW` is server-owned.
- `APPROVE`/`REJECT` only by a **separate independent human authorizer** with current authorization; this harness neither approves nor rejects and creates no proposal.
- `intent_hash`, `expected_version`, and `Idempotency-Key` are required for any later authorized proposal/decision flow in the actual workspace; this harness does not synthesize them.
- `release_allowed=false`; `FUNDING: NEVER AVAILABLE`; `payment_allowed=false`; `disclosure_delivery_allowed=false`; no production/funding claim.
- `Calibrated Ledger`; `PENDING_REVIEW`, `APPROVED`, `REJECTED`, `STALE`, `EXPIRED` are the established backend proposal states where applicable. `release_allowed` remains `false`; no `PENDING_HUMAN_REVIEW` prototype compatibility is implied.

## URL contract

- **Cinematic landing** is local `visual-prototypes/cinematic-product-sprint-20261202q/index.html` (or an explicit local `cinematic` override). This sprint does not modify it.
- **Harness** `integration-sprint-20261202s/index.html`.
- **API** `api` query parameter; default `http://127.0.0.1:8000` in launcher; only HTTP(S) **loopback** (`127.0.0.1`, `localhost`, `::1`) or same-origin local URLs. Credentials in URLs, remote origins, non-HTTP(S), and redirects fail closed.
- **Workspace** `workspace` query parameter; default `<api>/workspace/`; actual route appended `#/ledger/loan-demo-001`. The harness adds `?api=<loopback-api>` to the workspace link. No token is added.
- **Cinematic** `cinematic` query parameter. No token, secret, production URL, or remote public endpoint is accepted.
- `window.__MORTGAGE_INTEGRATION__` can provide `apiUrl`, `workspaceUrl`, `cinematicUrl` before `landing.js`; explicit query parameters win. Same local-only validation applies.

## API checks (real responses; no fake fallback)

1. `GET /healthz` → expect `{"status":"alive"}` (extra fields allowed).
2. `GET /readyz` → require 2xx; actual backend expects `status=ready`, synthetic/demo mode, at least one valid rule pack. `503/not_ready` fails closed.
3. `GET /healthz/worker` → real worker status. `503/unavailable/not ok` is an **independent warning/blocker**, not silently called healthy; read-only workspace checks continue. No worker is started.
4. `POST /v1/demo/sessions` with `{}` and no cookies/URL credentials → require `201`, `session_id`, `identities`, `synthetic!=false`, and a synthetic human token in memory. Use `base_id=closer-ana` if present else first human with token. Never persist/render token; no `localStorage`; workspace creates/uses its own session under its own contract. No production identity verification is implied.
5. `GET /v1/me` with `Authorization: Bearer <memory-only synthetic token>` → require human `kind`; display no identifiers. Role switching is not identity verification.
6. `GET /v1/portfolio` → require `items` array; reject `release_allowed=true`; require `release_allowed=false` where present; no funding.
7. `GET /v1/loans/loan-demo-001` → require exact `loan_id`, `release_allowed=false`, no `funding_available=true`, no `demo_mode=false`; synthetic only.
8. `GET /v1/loans/loan-demo-001/correction-preview` → read-only dry run. Require no `release_allowed/funding_available=true`. Actual backend may return `422 EVALUATION_REQUIRED` until current evaluation exists: show independent **warn**, no synthetic fallback, no claim that `61500`/M-495 came from server. A later actual-workspace evaluation is separate and not performed by this harness. If successful, preserve server `suggested_ops`, `expected_version`, `intent_hash`, `policy_preview`, `PENDING_REVIEW`, etc.
9. `GET /v1/loans/loan-demo-001/proposals` → require `items` array; count `PENDING_REVIEW` only; no local approval; reject `release_allowed/funding_available=true`.
10. `GET /v1/loans/loan-demo-001/audit/verify` → reject `valid=false`; `valid=true` is tamper evidence, **not WORM, legal authorization, production readiness, or funding**.
- `fetch` uses `Accept: application/json`, `Content-Type` only when body exists, `credentials=omit`, `cache=no-store`, `redirect=error`, `AbortController` 6s timeout, `encodeURIComponent(loan-demo-001)`. Non-2xx, invalid JSON, network, timeout, auth/forbidden, stale/conflict, invalid safety invariant → explicit `role=alert`, `workspaceReady data-state=error`, disabled workspace. No `approve`, `reject`, `propose`, evaluation, artifact upload, task, payment, or delivery call is made.
- **Workspace ready** means only these read-only checks passed and actual workspace link target validated; worker/cure warnings can remain; not `SAFE`, `PRODUCTION`, `PENDING...` mutation, `PASS` for accessibility, independent acceptance, or funding.

## Accessible navigation / failure contract

- Native `<a>`, `<button>`, `<nav>`, `<main>`, `<section>`, `<h1>`; skip link; named navigation; `lang=en`; responsive viewport; `aria-labelledby`; `aria-label`; `aria-disabled`; `aria-live`; `role=status`; `role=alert`; `noscript`.
- Disabled workspace links prevent navigation; no link is enabled until checks succeed. Retry button; no color-only status; `:focus-visible`; `prefers-reduced-motion`; forced-colors support; no autoplay/motion added.
- Failure states are visible and live-region announced; no synthetic data fallback; no secret/token output; no false "connected" state.
- Clearly label `SYNTHETIC`, `ISOLATED FIXTURE`, `NOT REAL SERVICE`, `NOT PRODUCTION`, `NO FUNDING`, and independent worker/cure blockers. Do not call rendered checks independent accessibility/security acceptance.

## Launcher

```powershell
# no backend is started; run supported synthetic backend separately if desired
powershell -NoProfile -File .\launch.ps1 -Port 8787 -ApiUrl http://127.0.0.1:8000 -NoOpen
# or: .\launch.cmd -Port 8787 -ApiUrl http://127.0.0.1:8000 -NoOpen
# read-only preflight:
powershell -NoProfile -File .\launch.ps1 -CheckOnly -NoOpen
```

`launch.ps1` starts only a read-only Python `http.server` on `127.0.0.1`, rooted at the local `mortgage` directory. No installation. It does not start/modify backend, use cookies/secrets, create agent, enroll Cursor, reload tunnel, or change permissions. `-WorkspaceUrl`, `-CinematicUrl`, `-Port`, `-NoOpen` are supported. Backend startup commands are documentation only.

Separate supported synthetic backend (run in the other worktree by operator; **not run by this harness**; existing isolated local DB only; no paid model):

```powershell
# in mortgage-backend, using its already-installed environment; no uv sync/install
uv run --no-sync python -m mortgage.seed
uv run --no-sync uvicorn mortgage.api.app:app --host 127.0.0.1 --port 8000
# optional worker in another local terminal; not started here:
uv run --no-sync python -m mortgage.worker.main
```

## Browser smoke (isolated fixture + real Chrome/Edge)

```powershell
node .\smoke-browser.mjs
```

No package install, download, browser profile outside harness, remote service, or production. Uses installed Chrome/Edge (`MORTGAGE_BROWSER` may point to an existing binary). It starts an isolated synthetic API fixture, verifies rendered ready/failure states, synthetic invariants, accessible navigation, no token rendering, retries/failure behavior; **not real backend**, visual screenshot certification, screen-reader testing, or independent acceptance. `node --check` is syntax only. `launch.ps1 -CheckOnly` is config preflight only.

## Bridge merge requirements

This sprint does not modify `bridge-poc`. Before merging, use the supported **promoted bridge** commands and verify `cursor_runner.py` SHA-256 `f5d4c7e04398c0da7c1fb8331c6a111c2e1c0f5374411ea91b61e151a934255e`, supported args, `Prepare-Cursor-Target.ps1 -Target cursor-visual -TerminalName cursor-visual-runner` (not `cursor-visual`, which is refused), and `Replace-Mortgage-Tunnel.ps1` guards. `-Plan` is read-only and still performs prerequisites/readiness checks; **not** a substitute for actual reload verification. No `Prepare-Cursor-Target` non-Plan run, `agent create-chat`, `hc`, `cursor-activate`, `herdr_mcp.py` activation, `Replace-Mortgage-Tunnel` non-Plan, `CONTROL_PLANE_*` secret read, operator-only smoke, tunnel reload, or live claim in this sprint. Exact minimal operator commands/prerequisites are in `receipts/mortgage-integration-sprint-20261202s.json` and `README.md`.

## Merge order for two active sprints

1. Preserve both existing worktrees; merge only after each sprint's own tests and blockers are resolved; no rewrite of earlier artifacts/rounds/receipts.
2. Keep independent local harness vs production backend, cinematic prototype vs `Calibrated Ledger`, `M-495` vs `loan-demo-001`, synthetic fixture vs real service labels.
3. Keep loopback-only local auth; never merge synthetic session tokens into production; backend remains server-authoritative for `PENDING_REVIEW`, `intent_hash`, `expected_version`, `APPROVE/REJECT`, `release_allowed=false`, `FUNDING NEVER`, no real title/insurance/live model, no payment/delivery/funding.
4. Reconcile `PENDING_REVIEW` vs prototype `PENDING_HUMAN_REVIEW`, `APPROVED/REJECTED/STALE/EXPIRED`, `APPROVE/REJECT`, human independence, `Idempotency-Key`, `POSTGRESQL` vs SQLite tests, `B1-B4`, original PRD/RFC-001, real counterparties, and production approval separately; do not self-accept.
5. Keep visual evidence `NOT ACCEPTED`/no `90+` without rendered image input and independent Jury; `EXT_meshopt_compression` consumer-decoder dependent; `NOT SAFE TO PROMOTE` residuals unresolved; `DEVELOPMENT_CODE_PROMOTED_UNIT_TESTS_PASS` is not live promotion/tunnel reload/production/safe project permissions.
6. Re-run this harness `node .\smoke-browser.mjs`, backend supported local tests in its own isolated worktree with no installs, and bridge read-only `-Plan` checks; emit separate `PASS`/`FAIL`/`UNRESOLVED`, no fake green; sanitize receipts.
