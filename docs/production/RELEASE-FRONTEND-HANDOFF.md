# Release handoff — r18 frontend

Date: 2026-12-05
Frontend root: `frontend/lab/r18` (the only authoritative frontend for this release)
Backend: `Verdict-consolidated` (consolidated tree, API on `127.0.0.1:8095`)
Status: **uncommitted**. The backend agent owns the unified commit; nothing here was pushed or published.

## What this release is

`frontend/lab/r18` is self-contained and portable: `lib/`, `fonts/` and `media/film/` are vendored inside it,
every import is relative to its file's depth, and the API base is configurable (`window.VERDICT_CONFIG.apiOrigin`
or `<meta name="verdict-api-origin">`, default same-origin `/v1`). No absolute Windows paths remain in the
product files (checked with grep over `frontend/lab/r18/**/*.{js,html,css}`).

The original production dossier film is the only introduction. `index.html` plays one film
(`media/film/mobile.mp4` / `desktop.mp4`, poster `desktop-settled.jpg`) and offers one primary control:
"Enter the instrument", or "Continue to the workspace" with the film paused when a session already exists.
No alternate films and no experiment launcher appear in ordinary product navigation; the experiment
directories (`frontend/lab/r13-cinema`, `frontend/lab/r14`, `frontend/lab/r8-cinema`, …) are untouched.

## Changed files

### New (untracked)

| Path | Purpose |
| --- | --- |
| `frontend/lab/r18/config.js` | Deploy-time API origin override (`window.VERDICT_CONFIG`). |
| `frontend/lab/r18/lib/` | Vendored runtime dependencies (no CDN, no build step). |
| `frontend/lab/r18/fonts/` | Runtime fonts + `fonts.css`. |
| `frontend/lab/r18/media/` | The production film: mobile/desktop MP4, poster, stills. |
| `frontend/lab/r18/shared/ws/live.js` | `createLiveStream` (manual SSE reconnect at last event id, jittered backoff, `event_cursor`) and `pollUntil`. |
| `frontend/lab/intros.html` | Development-only index of the retained experiment films. Not linked from product navigation. |

### Modified — product surfaces

| Path | Change |
| --- | --- |
| `frontend/lab/r18/index.html`, `landing.js` | Film-only landing; single entry control; authenticated variant pauses and relabels. |
| `frontend/lab/r18/app.html`, `auth.js`, `signin.html`, `access.css` | Session bootstrap without the experiment links; small token/session corrections. |
| `frontend/lab/r18/shared/ws/app.js`, `core.js`, `presentation.js` | Case loader (`tasks`, `proposals`, `artifacts`, `event_cursor`), capability-driven actions, shared task/receipt vocabulary. |
| `frontend/lab/r18/shared/ws/guidance.js` | Reason-based disclosure gate (`DISCLOSURE_HOLD_REASON`): a refused attempt blocks only when the server holds the case or no applied document is of record. |
| `frontend/lab/r18/shared/ws/screens/investigation.js` | Live subscription, debounced re-read on events, retry on refresh failure, correction/evidence gating from `workflow.available_operations`, single-dialog `requestEvidence`. |
| `frontend/lab/r18/shared/ws/screens/investigation-record.js` | Intake authority panel (attempt vs document of record, per-upload server state/reason), revocation control + confirmation + server-scope result, preserved receipts. |
| `frontend/lab/r18/shared/ws/screens/investigation-exam.js`, `investigation-frame.js`, `investigation-summary.js` | Dense financial examination at the top of the viewport, numeric alignment, evidence navigation, live chip. |
| `frontend/lab/r18/shared/ws/screens/tasks.js` | Counterparty receipt discovery from the task, revoked/ended request page, retry route. |
| `frontend/lab/r18/shared/ws/screens/approvals.js` | Queue lists `PENDING` and `STALE`; stale proposals cannot be decided. |
| `frontend/lab/r18/shared/ws/screens/newloan.js`, `overview.js` | Copy/contract alignment with the consolidated API. |
| `frontend/lab/r18/ops.css` | Density, sticky financial header, mobile targets (≥44px), revocation and intake styles. |

### Modified — shared tooling and earlier rounds (review before committing)

These were already modified in the working tree and are **not** part of the r18 frontend round; they are listed
so the unified commit is deliberate:

- `tools/lab_server.py` — relays `text/event-stream` incrementally and proxies `/v1/*` to `VERDICT_API_PORT`.
- `frontend/workspace/js/api.js`, `tests/js/api_stream_auth.test.mjs` — cookie sessions stream without a
  `Bearer null` header.
- `frontend/lab/r14/shared/ws/guidance.js`, `frontend/lab/r14/shared/ws/screens/investigation.js` — earlier
  disclosure-gate wording kept in step with the lab precedent.
- `Dockerfile`, `deploy/compose.prod.yml`, `docs/production/ROUND-18-21-LEDGER.md` — infrastructure/ledger.

## Server contracts used

- `GET /v1/loans/{id}` — `version`, `readiness`, `readiness_reason`, `workflow.*`, `event_cursor`, `release_allowed`.
- `GET /v1/loans/{id}/tasks` — each task carries `access_revoked`, `access_revoked_at` and its `submissions`
  (receipts are discovered from the task, not from browser storage).
- `GET /v1/loans/{id}/events?wait=&cursor=` — SSE; frames carry `id:`, `event:`, `retry:`.
- `POST /v1/tasks/{task_id}/access/revoke` — returns `revoked, already_revoked, state, membership_deactivated,
  sessions_revoked, invitations_revoked, submissions_preserved, access_revoked_at, audit_receipt`.
- `GET /v1/me` — `actions` decide whether the revocation control is offered (`task.revoke_access`).
  Authorization itself is the server's: the UI never decides who may revoke.

The confirmation names the request id and states that historical evidence is preserved; the result sheet reports
the server's own scope (`Sessions revoked`, `Submissions preserved`).

## Acceptance run

Command (from the repository root):

```bash
source var/r17/r18-env.sh
# backend, in Verdict-consolidated:
uv run --locked python -m uvicorn mortgage.api.app:app --host 127.0.0.1 --port 8095
uv run --locked python -m mortgage.worker.main
# static + proxy:
VERDICT_API_PORT=8095 python tools/lab_server.py --port 8769 --directory frontend/lab/r18
# a fresh revocable counterparty request (the run consumes the previous one):
python var/r17/r18_revoke_fixture.py
R18_API_PID=<pid listening on 8095> node var/r17/r18-release.mjs
```

Result: **43 passed, 0 failed**, exit code 0, 2026-12-05T22:14:42Z. Report: `var/r17/r18-acceptance.json`.

| # | Check | # | Check |
| --- | --- | --- | --- |
| 1 | introduction: one film, no experimental launcher | 23 | audit: the server verifies the hash chain |
| 2 | introduction: media is served from the product itself | 24 | no funds: `release_allowed` stays false |
| 3 | introduction: primary control enters the product | 25 | disclosure: latest attempt refused, record applied |
| 4 | sign-in: authenticated session reaches the workspace | 26 | disclosure: refused with no document of record |
| 5 | loan creation: the new case opens on its documents | 27 | disclosure: evidence-only intake still of record after refusal |
| 6 | disclosure: empty intake is reported, not invented | 28 | disclosure: recovery through a valid document |
| 7 | document intake: the server applies the disclosure | 29 | revocation: counterparty opens its request beforehand |
| 8 | disclosure: applied document of record is shown | 30 | revocation: unrelated request exists for a second counterparty |
| 9 | examination: financial work is above the fold | 31 | revocation: authorised closer is offered the control |
| 10 | examination: live stream is connected | 32 | revocation: confirmation names request and preserved evidence |
| 11 | layout: no horizontal overflow at 1440 | 33 | revocation: server reports the scope |
| 12 | mobile: no horizontal overflow and 44px targets | 34 | revocation: request, submissions and receipt stay readable |
| 13 | counterparty evidence: a scoped request is issued | 35 | revocation: preserved receipt opens from the server route |
| 14 | invitation acceptance: peer lands on the assigned request | 36 | revocation: revoked counterparty loses the request |
| 15 | peer submission: server receipt shown as a server record | 37 | revocation: submission from the revoked account refused |
| 16 | SSE delivery: the open case updates without reload | 38 | revocation: fresh sign-in by the revoked account refused |
| 17 | receipt discovery: fresh browser reads the receipt | 39 | revocation: unrelated request keeps working |
| 18 | correction: permitted correction beside evidence request | 40 | stale proposal: refused as a decision, shown stale |
| 19 | correction: proposal pending, not applied | 41 | API restart: the case reports the lost stream |
| 20 | approval: queue lists the prepared proposal | 42 | API restart: stream reconnects and case re-reads |
| 21 | approval: a different identity may decide | 43 | console: no uncaught errors on authenticated surfaces |
| 22 | approval: server records the decision | | |

Measured in the run (recorded in `var/r17/r18-acceptance.json`): 7 findings, financial figures top at 90px,
`scrollWidth == clientWidth` at 1440 and 390, toolbar tab height ≥ 44px, live state `live` before and after
the induced API restart. Renders were captured at 1440×900, 1280×800, 768×1024 and 390×844.

Two harness notes, so the result is read correctly:

- The console check excludes only model-less 5xx entries on `/v1/loans/*/events?wait=` — the 502 the lab proxy
  returns while the restart test has deliberately killed the API. Every other console error or HTTP failure
  still fails the check.
- The restart test kills the API process it was given; restart the API afterwards
  (`source var/r17/r18-env.sh && uv run --locked python -m uvicorn … --port 8095` in `Verdict-consolidated`).

Screenshots: `var/r17/screens-r18/` (28 images, all written by this run):

`01-introduction-1440`, `02-signin-390`, `03-overview-1440`, `04-documents-before-upload-1440`,
`05-documents-applied-1280`, `06-examination-1440`, `07-examination-1280`, `08-examination-768`,
`09-examination-390`, `10-peer-submitted-390`, `11-peer-fresh-signin-1280`, `11b-correction-review-1440`,
`12-approval-1440`, `13-approval-recorded-1440`, `14-disclosure-{after_refused,refused_held,unresolved_held,refused_without_record}-1280`,
`15-disclosure-{…}-390`, `16-revocation-confirm-1440`, `17-revocation-result-1440`,
`17b-revocation-preserved-1440`, `18-stale-proposal-1280`, `19-after-api-restart-1440`.

## Known limits

- The product has no organisation-level counterparty invitation, so "an unrelated task keeps working" is shown
  with a second counterparty on the same case. Shared-membership revocation is covered by
  `Verdict-consolidated/tests/integration/test_task_access_revocation.py`.
- The `peer_b` account in `var/r17/r18-accounts.json` (`peer-9ef565a1e288dc59`) returns 401 on login; the driver
  creates its own second invitation instead of reusing that account.
- The acceptance fixtures are synthetic and live in the disposable database at
  `C:/Users/tld/AppData/Local/Temp/verdict-r18/verdict.db` (`var/` is not part of the release).
- Nothing here is a screenshot-only demo: every state above was driven through real sessions and server writes.
