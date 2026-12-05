# Round 7 · first-user experience rebuild — build contract

One functional application core, three visual identities. Not three apps.

```
frontend/lab/r7/
  index.html          public homepage (three questions answered above the fold)
  signin.html         sign in · invitation acceptance · expired invitation · invalid credentials
  app.html            authenticated workspace (hash routes)
  invite.html         counterparty invitation acceptance + assigned evidence task only
  core/api.js         API client: same-origin /v1, cookies, X-Verdict-Request
  core/state.js       session, permissions, route guard, unsaved-form preservation
  core/components.js  reusable UI (dialog, field, table, tabs, badge, toast, panel, skeleton)
  core/format.js      cents → money, dates, percentages (no float arithmetic in views)
  themes/editorial.css · themes/architectural.css · themes/precision.css
  app.css             shared layout, driven only by tokens
  app.js              router + screens + interactions
  fixtures.js         labelled fixture adapter (demo mode only, never auto-created)
  report.json         honest completion matrix
  shots/              1440x900 · 1280x800 · 768x1024 · 390x844
```

## Authentication (never faked)

- The only credentials the browser holds is the server's HTTP-only `verdict_workspace` cookie.
  Nothing about identity goes into `localStorage` or `sessionStorage`.
- Writes send `X-Verdict-Request: 1` and rely on the browser's own `Origin`.
- `core/api.js` calls the documented endpoints and nothing else:
  `POST /v1/session/login` `{tenant_id, subject, passphrase}`,
  `POST /v1/session/logout`, `POST /v1/invitations/accept` `{invitation_code, passphrase}`,
  `GET /v1/me`, `GET /v1/organization`, `GET /v1/dashboard`, `GET /v1/loans`,
  `POST /v1/loans`, `GET/PATCH /v1/loans/{id}`, `POST /v1/loans/{id}/artifacts`,
  `POST /v1/loans/{id}/evaluations`, `GET /v1/loans/{id}/correction-preview`,
  `POST /v1/loans/{id}/proposals`, `POST /v1/proposals/{id}/decisions`,
  `POST /v1/loans/{id}/counterparty-invitations`, `POST /v1/tasks/{id}/submissions`,
  `GET /v1/loans/{id}/audit`, `GET /v1/loans/{id}/audit/verify`,
  `GET /v1/organization/members`, `POST /v1/organization/invitations`,
  `PATCH /v1/organization/members/{principal_id}`.
- `api.js` exposes `probe()` → `live | unavailable`. When `/v1/me` answers 401 the sign-in screen
  is shown; a network failure shows **"Local workspace unavailable"** with retry — never a fake
  identity. A visible chip states the mode: `Connected · 127.0.0.1` or `Fixture data · not live`.
- Demo mode is explicit, opt-in from the homepage (`?demo=1`), banner-labelled, and never
  auto-created on entering the app.

## Screens

Public `index.html`: hero answering *what / who / how to start* in the first screen; three entry
paths (sign in, accept invitation, explore the labelled demonstration); product explanation;
interactive workflow demonstration; financial reconciliation example with real arithmetic;
footer stating the boundary (synthetic local workspace, no funding).

`signin.html`: tabs Sign in / Accept invitation; tenant field with explanation ("from your
invitation"), subject, passphrase (15–128); inline validation; invalid credentials; expired
invitation; locked-out after repeated failures; unsent form data preserved through a session
expiry prompt; sign-out confirmation.

`app.html` primary destinations (permission-dependent, nothing else):

```
#/overview     readiness counts, blocking cure, queue preview, next actions
#/loans        search (q), readiness filter, keyset pagination, empty state → Create your first loan
#/loans/new    4-step guided flow: loan → Loan Estimate → Closing Disclosure → review
#/loans/:id    Summary · Documents · Findings · Requests · Corrections & approvals · History
#/tasks        assigned evidence requests (closer + counterparty scope)
#/approvals    proposals awaiting independent decision (approver only)
#/activity     audit events for the organization, expandable technical receipts
#/settings     organization, members, invitations, roles, session (org_admin only)
```

`invite.html`: counterparty-only view — task, permitted fields, instructions, status, submission
receipt. No navigation into loan records, financial summaries or organization management.

## States (each explains what happened, why, and what to do next)

empty · loading · success · validation error (inline, field-level, data preserved) ·
403 permission boundary · missing evidence · processing failure · stale proposal (not
actionable) · 409 concurrent version conflict (re-read before retry) · expired session
(re-auth, form preserved) · `INVOCATION_OUTCOME_UNKNOWN` (check run and loan before another
write) · successful independent approval · backend unavailable.

## Identity themes

Same DOM and behaviour; only tokens, typography, texture, artwork and motion differ.

- **editorial** — Swiss grid, serif display, hairline rules, marginal annotations (V02 lineage).
- **architectural** — graphite/plaster, engineered grid, sectional line art, dependency marks (V01).
- **precision** — dark machined instrument, engraved numerals, measurement ticks, loupe detail (V03).

Theme switch is a control in Settings (and `?theme=`), persisted only in a cookie-less URL param.

## Quality gates

Zero console errors on every route; keyboard reachable (skip link, focus visible, dialog focus
trap + Escape, tabs arrow keys); `prefers-reduced-motion` removes all non-essential motion;
no horizontal overflow at 1440×900, 1280×800, 768×1024, 390×844; body text ≥ 15 px and labels
≥ 12 px; tap targets ≥ 40 px; no request outside the page origin except `/v1` on the same origin.

## report.json

Per-screen status: `implemented` | `fixture-only` | `live-verified` | `unavailable`; plus states,
interactions, captures, console count, and limitations. Never mark live-verified without an
actual request and response.
