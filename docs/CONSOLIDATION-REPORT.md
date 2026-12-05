# Round 24 backend consolidation

One isolated candidate, built from the accepted 343-test Round 24 refinement
(`Verdict-backend-refinement`) with seven backend files, one migration and three test modules taken from the
`Verdict-integrated` line. Nothing in either accepted tree was modified, no active database was opened, and the
reference frontend is used only as the environment the browser drivers run against.

**Frozen.** Every gate in §7 passed on this tree; treat it as the consolidated backend.

## 1. Source inventory

Relative to the accepted baseline, the consolidated candidate differs in exactly:

**Backend (integrated)**

| File | Change |
| --- | --- |
| `src/mortgage/services/loans.py` | `accepted_disclosure()` (newest `APPLIED`); `event_cursor` set in `format_loan` so list and detail carry it |
| `src/mortgage/services/artifacts.py` | supersession compares against the newest **accepted** document with strict `(received_at, artifact_id)` order |
| `src/mortgage/services/tasks.py` | `revoke_access()` (rewritten, see §3), `peer_may_access()` revoked-task gate, submit re-checks revocation under the row lock |
| `src/mortgage/services/events.py` | `task.access_revoked` event type |
| `src/mortgage/services/proposals.py` | one batched `field_id IN :ids` lookup instead of one query per reference |
| `src/mortgage/contracts.py` | `LoanSummary.event_cursor`, `TaskAccessRevoke`, `TaskAccessRevocation` |
| `src/mortgage/api/app.py` | `POST /v1/tasks/{task_id}/access/revoke` |
| `src/mortgage/policy/firewall.py` | `task.revoke_access` action: closing role only, human only |
| `db/migrations/0016_task_access_revocation.sql` | `task.access_revoked_at` |

**Tests (new modules, reconciled with the accepted suite)**

| File | Tests |
| --- | --- |
| `tests/integration/test_task_access_revocation.py` | 6 |
| `tests/integration/test_disclosure_intake_determinism.py` | 7 |
| `tests/integration/test_event_cursor.py` | 4 |

The integrated line's `test_two_different_valid_documents_commit_in_received_order` was folded into the
both-orders test rather than carried twice; the revocation module grew from 4 to 6 cases (authorization split
out, shared-counterparty isolation added). No test was deleted to reach a count.

**Reference frontend and drivers (regression environment only)**

`frontend/`, `peers/`, `tools/acceptance/`, `tools/verify_workspace_integration.py`, `tools/verify_edge_cases.py`,
`tools/serve_workspace.py`, `tools/provision_workspace.py` were taken from the integrated line because the two
browser drivers and their fixtures were written against that reference workspace. It is a testing environment:
no product behaviour was added to it here, and Freebuff's own frontend is untouched.

`tools/migration_check.py` is new (§5). `docs/openapi.json` and `docs/openapi-workspace.json` were regenerated
from the application (§6).

## 2. Revocation authorization (corrected)

The first implementation authorized revocation with `task.read_any`, which the closing role, the approver role
**and the agent service principal** all hold. A consequential mutation must not ride on a read permission, so
the policy firewall now has an explicit action:

| Principal | `task.revoke_access` | Revoke result |
| --- | --- | --- |
| `closer` (human) | yes | 200 |
| `approver` (human) | no | 403 |
| `auditor` (human) | no | 403 |
| `agent` (service) | no — and `HUMAN_ONLY_ACTIONS` refuses service principals regardless of role | 403 |
| `title_peer` / `insurance_peer` (counterparty, or task-scoped) | no | 403 / 404, never a peer action |
| anonymous | — | 401 |

The closing role is the one that creates and invites these requests (`task.create`, `task.invite`), so it is the
role that may end one. Approval authority is deliberately not enough: an approver may read every task on a loan
and still may not terminate a counterparty's access.

**Documentation reconciled.** `docs/CUSTOMER-ONBOARDING.md` said the administrator "manages staff accounts"; it
now states explicitly that `org_admin` holds `organization.read`/`organization.manage` only, so it cannot create
loans, invite counterparties, or revoke task access, and that `task.revoke_access` is a closing-role permission.

## 3. Revocation scope (corrected)

The first implementation deactivated the assignee's whole membership and revoked every session. That is correct
only for a membership created for this request alone; it silently ends unrelated work for an organization-level
counterparty that holds several requests. The consolidated rule:

| Membership | Revocation effect |
| --- | --- |
| `task_scope_id` = this task (invitation guest) | task `EXPIRED` + `access_revoked_at`; membership deactivated; its sessions revoked; its unaccepted invitation withdrawn |
| `task_scope_id` null (organization-level peer, possibly several tasks) | task `EXPIRED` + `access_revoked_at` only; membership stays active, sessions stay valid, other tasks keep working |

Access to a revoked task is denied by `peer_may_access`, which now refuses any task whose `access_revoked_at`
is set — on task read, submission, receipt and every list projection — independently of credentials. Submissions,
the loan version history and the audit chain are untouched and remain readable to lender staff. Locks are taken
in `submit`'s order (loan → task → membership), and `submit` re-reads `access_revoked_at` under the task row lock,
so a racing submission either commits before the revocation or is refused; it cannot land in a half state.

Response contract (`TaskAccessRevocation`, also in both OpenAPI documents):

```json
{"task_id":"task-…","principal_id":"usr-…","state":"EXPIRED","access_revoked_at":"2026-…Z",
 "revoked":true,"already_revoked":false,"membership_deactivated":false,"sessions_revoked":0,
 "invitations_revoked":0,"submissions_preserved":1,"reason":"…","audit_receipt":{…}}
```

Repeating the call returns `already_revoked: true`, zero counters and no second audit entry.

## 4. Disclosure authority (verified, not changed further)

Three reads are preserved and kept distinct:

* `latest_disclosure` — the newest **attempted** upload, whatever became of it.
* `document_of_record` — the newest **not refused** upload; the only artifact that may govern the loan (BE-01).
* `accepted_disclosure` — the newest **accepted** (`APPLIED`) upload; the only one that may supersede another.

Both completion orders were exercised with two valid disclosures (a baseline accepted disclosure first, then a
pending correction, then both uploads, then intake driven explicitly in each order):

| Order | Completions | Version history | Authority | Newest attempted | Newest not refused | Proposal |
| --- | --- | --- | --- | --- | --- | --- |
| arrival (first, second) | APPLIED, APPLIED | `1 → 2 → 3 → 4` | second upload | APPLIED | APPLIED | `STALE` once |
| reversed (second, first) | APPLIED, REJECTED | `1 → 2 → 3` | second upload | APPLIED | APPLIED | `STALE` once |

The version histories are **not** identical, and the report does not claim they are: a completion that lands
after a newer document was accepted is refused as superseded. What is identical is which document governs (the
second upload in both orders), that the refusal leaves it in force, and that the upload — not the ingest —
stales the pending correction exactly once. Audit counts were recorded separately per order
(`proposal.created=1`, `proposal.stale=1`, `evidence.received≥3`).

A genuine **closing disclosure** now exercises unresolved-then-refused without any title notice: an unsupported
CD PDF is recorded `EVIDENCE_ONLY` (reason names the PDF limitation, no version change, case held at
`DISCLOSURE_PROCESSING_OR_REVIEW`), then a CD for another loan is `REJECTED` ("artifact refers to a different
loan"); the evidence-only intake stays the document of record, the case stays held on its own terms, and the CD
slot stays empty. The original BE-01 correction is untouched: a refusal after an accepted disclosure leaves the
loan usable (`test_round13_disclosure_recovery.py`, still passing).

Determinism stays pinned: 30 isolated databases, identical bytes → `APPLIED` 30/30 with one version bump; a
foreign document is still refused; five concurrent identical uploads commit one artifact and one version.

## 5. Migration evidence (disposable copy)

`tools/migration_check.py` copies the previously accepted SQLite database into a temporary directory, opens the
copy with this candidate and asserts the upgrade, then re-opens it:

```json
{"source":"Verdict/var/demo-runs/run-22c2edfb10ed9f14/demo.db",
 "schema_before":["0001_init",…,"0014_workspace_accounts"],
 "migrations_applied":["0015_disclosure_hold_derived.sqlite.sql","0016_task_access_revocation.sql"],
 "reopen_applied":[],"task_columns_added":["access_revoked_at"],
 "rows_preserved":true,
 "row_counts_before":{"loan":4,"loan_version":5,"artifact":1,"audit_event":7,"domain_event":11,"membership":13,"task":0}}
```

Report: `evidence/consolidation/migrations.json`. The accepted file itself was never opened in place.

## 6. Contracts

`docs/openapi.json` (demo mode) and `docs/openapi-workspace.json` (workspace mode) were regenerated from
`create_app(...).openapi()` with `tools/export_openapi.py`, and `--check` reports them current. Both documents
carry the new route and the revocation/task fields, including `membership_deactivated` and `event_cursor`.

## 7. Results

* Full suite on the consolidated source tree: **360 passed, 0 failed** (343 accepted + 17 new/reconciled),
  `uv run --locked --with pytest --with httpx --with pypdf pytest tests -q`.
* Migration check: exit 0, report above.
* OpenAPI: regenerated, `--check` clean.
* Browser drivers: see below.

Both independent browser drivers ran against this candidate's API and the reference workspace, each starting its
own loopback instance and disposable SQLite database:

| Driver | Result | Evidence |
| --- | --- | --- |
| `tools/verify_workspace_integration.py` | exit 0 — "Integrated workspace acceptance passed" | `evidence/integration/` (30 screenshots, `workspace-integration.json`) |
| `tools/verify_edge_cases.py` | exit 0 — "Edge-case acceptance passed" | `evidence/edge-cases/` (8 screenshots, `workspace-edge-cases.json`) |

The edge driver's case A exercises unresolved-then-refused through an external **title notice** in the browser;
the closing-disclosure variant (unsupported CD PDF → `EVIDENCE_ONLY`, foreign CD → `REJECTED`) is the backend
regression `test_closing_disclosure_evidence_only_then_refused`. Its case D note now reads that the revocation
route exists as an API contract (`task.revoke_access`, closing role only) while the reference workspace renders
no control for it.

The two-order disclosure observation used by §4 is saved verbatim from the test run in
`evidence/consolidation/disclosure-ordering.txt` (one `ORDERING {...}` line with both orders).

## 8. Limitations

* The reference workspace still renders no revocation control; the route is an API contract.
* A shared counterparty's session stays valid after a revocation, by design; the task, not the session, is the
  boundary. An operator who wants the person signed out entirely still deactivates the membership through the
  organization admin surface.
* Two valid concurrent disclosures can differ in version history by completion order (§4); the governing
  document does not.
* Migrations were verified on SQLite only; the PostgreSQL variants exist but were not exercised here.

## 9. Freebuff handoff

1. **Permission:** add `task.revoke_access` to your closing role only, and list it in your human-only actions.
   Do not grant it to approvers, auditors or any service principal.
2. **Route:** `POST /v1/tasks/{task_id}/access/revoke` with optional `{"reason"}`; handle the response fields in
   §3 and treat `already_revoked` as success.
3. **Scope:** revoke the task, not the organization-level membership. Deactivate a membership only when it was
   created for that one task.
4. **Reads:** adopt `event_cursor` from any loan read model before subscribing to the event stream.
5. **Data:** apply `0016` (`ALTER TABLE task ADD COLUMN access_revoked_at TEXT`); existing `EXPIRED` means
   "lapsed", `access_revoked_at IS NOT NULL` means "revoked".
