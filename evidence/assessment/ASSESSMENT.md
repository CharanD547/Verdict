# Verdict assessment and improvement record · 2026-12-18

Base: public main `1d8a3226e684cceef27ca514a23c237c85b558bc` (cloned, not pushed).

## State of the product (measured here)

| Check | Result |
| --- | --- |
| `uv sync --locked` (Python 3.13.18 via uv, Linux) | pass |
| `uv run pytest` before changes | 529 passed |
| `uv run pytest` after changes | 534 passed (5 new offer-economics cases) |
| `node --test tests/js/*.test.mjs` before changes | 63 passed |
| `node --test tests/js/*.test.mjs` after changes | 70 passed (clipboard + dashboard access-denied tests added) |
| `uv run python -m compileall -q src tools` | pass |
| `git diff --check` | pass |
| Real browser, `/workspace/` (disposable SQLite, seeded org) | admin invitation, dashboard denial, invitation copy failure, mobile 390×844: all pass (see report below) |
| Real browser, `tools/serve.py --demo` (`/signin.html` → `app.html`) | desktop 1440×900 and mobile 390×844: no console errors beyond known noise, no horizontal overflow, every control has an accessible name |
| Not run in this environment | `tools/verify_release.py` and the other full acceptance drivers (they use CSP-sensitive string waits and a Windows Chrome path); Windows/Safari/Firefox; PostgreSQL; S3 |

Notes found during assessment:
- README quotes 389 pytest tests; the tree actually collects 534 after these changes (529 before). The documentation count is stale, not a test failure.
- The `/workspace/` UI is called a testing fixture in `README.md`, but `tools/serve_demo.py`, `tools/verify_edge_cases.py` and `tools/verify_workspace_integration.py` present it as the operational workspace, and the VPS work targets it. It was treated as a real user surface.
- The invite-only product (`app.html`, `frontend/shared/ws/`) looked sound in the browser at desktop and mobile. No cosmetic changes were made there.

## Divergence reference (`vps-divergence.patch`, `vps-summary.txt`)

The patch base matches public main byte-for-byte on the touched files (`frontend/workspace/`, `offer_economics.py`, `app.py`), so the divergence is genuinely new work. Ported only what fixes real defects:

1. **Offer break-even (engine correctness)** — ported. `compare_offers` passed the higher-rate offer's upfront cost with the wrong sign, so the result depended on argument order; and `break_even_months` returned a number even when the break-even fell after the loan term. Both are real finance errors in the deterministic engine. Tests added (order symmetry, break-even inside/after term, zero-upfront edges).
2. **Clipboard false success** — ported. `agentruns.js` toasted "copied" after an unhandled `navigator.clipboard.writeText` rejection, and `team.js` set "Copied" even when the write failed. Added `clipboard.js` (awaits the write; legacy fallback; never reports false success), wired both screens, added Node tests.
3. **Dashboard permission-denied hardening** — ported the core. An `org_admin` has no `loan.read`, so every administrator landing on `/workspace/#/dashboard` hit a bare denial that showed raw error details/correlation, could keep the intake picker populated, and kept polling every 20 s. Now: a curated "Loan access is restricted" state with an administrator hint; raw server message/code/correlation are never shown; polling stops and in-flight requests abort; navigation badges clear and stop fetching; a masked loan 404 is a permission denial while a plain 404 is not; stale requests cannot repaint. Added Node tests for guidance, `ApiError` classification and real rendered views.
4. **`GET /v1/ops/version`** — not ported. It returns a hard-coded `"1.0.0"` that disagrees with the package version (`0.1.0`) and nothing uses it. Low value, and a fake version string is a correctness risk.
5. **Remaining VPS view-by-view denial plumbing** (`loan.js`, `ledger.js`, `portfolio.js`, `audit.js`, `approvals.js`, `case/*`) — not ported in full. The dashboard, team screen and shell now fail closed on denial; case-level masked 404s already classify correctly through the updated `ApiError`. Porting every view's abort/staleness handling is a sensible next step if the team keeps developing `/workspace/`.

## Prioritised improvement plan

Done in this change:
- P0 Engine: correct and test offer break-even (order and term).
- P0 Trust: clipboard never claims success without an accepted write.
- P0 Error state / accessibility: curated, non-leaking dashboard access-denied state; stops polling; clears badges; works at 390 px.

Next (not done):
- P1 Run the existing full acceptance drivers on Linux CI (they currently assume Windows Chrome paths) so release evidence is reproducible here.
- P1 Update `README.md` / `KNOWN-LIMITATIONS.md` test counts and decide whether `/workspace/` or `app.html` is the canonical product workspace; two workspaces double the QA surface.
- P1 Extend fail-closed denial handling to the remaining `/workspace/` case tabs (loan, ledger, approvals, audit, portfolio, team already done) with masked-404 tests.
- P2 Add real-time contrast/zoom checks (200% zoom) to the browser driver; current smoke checks cover overflow and accessible names only.
- P2 Reconcile the invite-only workspace's `APP_ENV=production` + `DEMO_MODE` conflict before any hosted deploy (owner decision).

## Files changed

- `src/mortgage/services/offer_economics.py`, `tests/unit/test_offer_economics.py`
- `frontend/workspace/js/api.js`, `app.js`, `dom.js`, `states.js`, `clipboard.js` (new)
- `frontend/workspace/js/views/dashboard.js`, `ledger-model.js`, `team.js`, `agentruns.js`
- `tests/js/clipboard.test.mjs` (new), `tests/js/dashboard_access_denied.test.mjs` (new)
- `tools/verify_workspace_changes.py` (browser verification + captioned video)
- `evidence/assessment/` (report JSON, screenshots, demo video)

## Browser evidence

- `evidence/assessment/workspace-changes-report.json` — assertions from the run: denial replaces data, only one dashboard request (no polling after 3.2 s), title `Closing Control`, copy button becomes `Copy failed`, mobile width 390 has no overflow.
- `workspace-dashboard-denied.png`, `workspace-dashboard-denied-mobile.png`, `workspace-copy-failed.png`, `workspace-admin-team.png`
- `workspace-improvements.webm` — captioned Playwright recording (mp4 if produced alongside)
- `home-desktop.png`, `home-mobile.png`, `signin-desktop.png`, `signin-mobile.png`, `workspace-start.png` — product smoke screenshots
