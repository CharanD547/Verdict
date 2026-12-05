# Round 6 · six complete identities — build contract

Every identity is a **working browser prototype**, not a mockup. It must run from the
existing loopback lab server (`http://127.0.0.1:8765/lab/r6/<id>/`) with no build step,
no network calls, no installs.

## Files each identity owns (`frontend/lab/r6/<id>/`)

```
index.html      public experience: cinematic intro, landing, product explanation,
                interactive workflow demo, reconciliation example, entry to the app
app.html        workspace: hash-routed screens, real forms, dialogs, filters, states
tokens.css      design tokens (colour, type scale, spacing, motion, radius, elevation)
app.css         layout + components
ui.js           reusable components (button, field, dialog, table, tabs, badge, toast, drawer)
fixtures.js     labelled fixture adapter — the ONLY data source
app.js          router, state, interactions
report.json     completion matrix (see below)
shots/          desktop.png 1440x900, wide.png 1280x800, tablet.png 768x1024, mobile.png 390x844
```

No files outside your own directory. Never touch `frontend/dossier/`, `frontend/workspace/`,
`src/`, `peers/`, `docs/`, or another identity's folder.

## Data: labelled fixture adapter

`fixtures.js` exports `createAdapter()` with async methods shaped exactly like the documented
contracts (see `docs/PERSISTENT-CLOSING.md` and `docs/openapi-workspace.json`), and a banner
in the UI states **"Fixture data · not connected to a live backend"**. Never present a fixture
response as live execution; never invent an endpoint that is not in that document.

Methods (all resolve after 150–400 ms so loading states are real):

```
getMe()                         GET /v1/me
getDashboard()                  GET /v1/dashboard
listLoans({q, readiness, cursor}) GET /v1/loans
getLoan(id)                     GET /v1/loans/{id}
createLoan(body)                POST /v1/loans            (external_ref must start SYN-)
patchLoan(id, body, expectedVersion) PATCH /v1/loans/{id}
uploadClosingDisclosure(id, file)    POST /v1/loans/{id}/artifacts
getEvaluation(id)               GET /v1/evaluations/{id}
getCorrectionPreview(id)        GET /v1/loans/{id}/correction-preview
createProposal(id, body)        POST /v1/loans/{id}/proposals
decideProposal(pid, body)       POST /v1/proposals/{pid}/decisions
requestTask(id, body)           POST /v1/loans/{id}/tasks
submitTask(taskId, body)        POST /v1/tasks/{id}/submissions  (counterparty)
getAudit(id) / verifyAudit(id)  GET /v1/loans/{id}/audit[/verify]
getVersions(id)                 GET /v1/loans/{id}/versions/{version}
```

### Shared synthetic portfolio (vary presentation, not the numbers)

| Ref | Borrower | Loan | Cure held | Understated by | State | Readiness |
|---|---|---|---|---|---|---|
| SYN-2026-0142 | A. Okafor | $412,000 | $615.00 | $495.00 | proposal awaiting approval | `BLOCKED` (`release_allowed: false`) |
| SYN-2026-0188 | M. Lindqvist | $268,500 | $1,240.00 | $0.00 | verified clean | `READY_FOR_EXTERNAL_REVIEW` |
| SYN-2026-0203 | R. Castellanos | $735,000 | $318.40 | $86.20 | CD processing | `IN_REVIEW` |
| SYN-2026-0211 | T. Brennan | $189,900 | $0.00 | $0.00 | draft, no documents | `INCOMPLETE` |
| — empty portfolio | — | — | — | — | new organisation | `—` |

Borrower names are synthetic. Never show a real person's data. `release_allowed` is false on
every loan, in every screen, always.

## Screens — all required, all routed

Public (`index.html`): intro (skippable, honours reduced motion), landing, how it works,
interactive workflow demo (step through evidence → finding → correction → approval),
reconciliation example with real arithmetic on the fixture numbers, CTA into `app.html`.

Application (`app.html`, hash routes, back/forward must work):

```
#/overview            dashboard: readiness, queue, findings, recent audit events
#/loans               portfolio: search, readiness filter, sort, pagination, empty state
#/loans/new           create loan form: validation, idempotency note, success → detail
#/loans/:id           loan workspace: summary, versions, LE vs CD, findings, evidence
#/loans/:id/evidence  document + evidence viewer, artefact processing status
#/loans/:id/findings  reconciliation findings, amounts, rule references
#/loans/:id/upload    Closing Disclosure upload (LE required first), progress, failure
#/loans/:id/tasks     counterparty evidence requests + submissions
#/loans/:id/proposal  correction proposal editor, stale/concurrent-version conflicts
#/loans/:id/approval  independent approval: intent hash, approve/reject, separation of duties
#/loans/:id/audit     audit history + verify chain, tamper evidence
#/loans/:id/agent     agent investigation workspace: bounded run, capabilities, unknown outcome
#/settings            organisation, members, roles, session expiry, permissions
```

## States that must actually render (not just be described)

empty · loading (skeleton or spinner with announced status) · success · validation error ·
permission restriction (role-gated screen/action) · missing evidence · processing failure ·
stale proposal (`expected_version` behind) · concurrent version conflict (409) ·
expired session (401 → reauth panel) · uncertain agent outcome (`INVOCATION_OUTCOME_UNKNOWN`
with "check run and loan before another write") · successful independent approval.

Each explains **what happened, why, and what the operator can do next**.

## Art direction per identity

- **V01 Architectural Intelligence** — sectional drawings, layered plates, engineered grid,
  dependency lines between evidence and structure; restrained motion; graphite + plaster.
- **V02 Institutional Editorial** — Swiss typography, print texture, hairline rules, animated
  annotations and marginalia; strong hierarchy; deliberately 2D, must beat 3D candidates.
- **V03 Precision Examination** — instrument controls, loupe/optics imagery, measured overlays,
  engraved numerals, exact financial visualisation; macro photography feel.
- **V04 Physical Closing Dossier** — paper construction, page motion, credible materials,
  cinematic camera choreography, evolved workspace (not a recolour).
- **V05 Computational Evidence Network** — spatial relationships between organisations,
  deterministic calculation, governed approval; structured data visualisation, no neural blobs.
- **V06 Unconventional Premium** — an original direction unlike the other five (e.g. ledger
  light-table, risograph slip system, radial file index). Still serious for mortgage tech.

Use Chrome-free techniques for the app: CSS, SVG, canvas 2D at most. WebGL is allowed on the
public page only, behind a still fallback and `prefers-reduced-motion`.

## Quality gates (all verified before you report)

1. `index.html` and every hash route render with **zero console errors**.
2. Keyboard: skip link, visible focus, dialogs trap focus and close on Escape, tabs arrow-key.
3. Reduced motion: `prefers-reduced-motion: reduce` removes transforms/marquee/3D.
4. Responsive at 1440×900, 1280×800, 768×1024, 390×844 — no horizontal overflow, readable type
   (≥12 px body, ≥11 px labels), tap targets ≥ 40 px.
5. No request to any host other than the page's own origin.
6. Screenshots: `tools/lab_shots.py --out frontend/lab/r6/<id>/shots --page lab/r6/<id>/index.html`… note the
   tool appends a trailing slash, so build `index.html` as a directory route or pass `--page` for
   `lab/r6/<id>` and `lab/r6/<id>/app` with an `app/index.html` shim that redirects to `app.html`.

## report.json

```json
{
  "id": "v01",
  "name": "Architectural Intelligence",
  "screens": {"#/overview": "implemented", "#/loans": "implemented", "...": "implemented"},
  "states": {"empty": "implemented", "...": "implemented"},
  "interactions": ["search filters portfolio", "approval rejects own proposal", "..."],
  "screenshots": {"desktop": "shots/desktop.png", "...": "..."},
  "console_errors": 0,
  "limitations": ["no live backend", "..."],
  "fixture_banner": true
}
```
