# Verdict customer onboarding

This contract is for a lender operating a local synthetic closing workspace. An operator creates the organization and issues its first administrator invitation. The administrator manages staff accounts. Closers and independent approvers operate the closing workflow.

## Bootstrap the organization

Set `APP_ENV=local`, `DEMO_MODE=false`, and an explicit workspace `DATABASE_URL` and `ARTIFACT_DIR` as shown in [Persistent closing workspace](PERSISTENT-CLOSING.md). Start the same loopback API and embedded worker.

```powershell
$organization = uv run --locked python -m mortgage.organizations init 'Synthetic Lender' | ConvertFrom-Json
$admin = uv run --locked python -m mortgage.organizations bootstrap-admin $organization.tenant_id admin-account 'Synthetic Administrator' | ConvertFrom-Json
```

The operator gives the first invitation code and assigned subject to the intended administrator through a trusted channel. A second bootstrap is refused. Use `recover-member <tenant_id> <principal_id>` for operator recovery. Keep administrator and closing roles on separately authorized people. The administrator role has member-management permission and no closing-decision permission.

An administrator manages *staff accounts* only: its role holds `organization.read` and `organization.manage`, so it cannot create a loan, invite a counterparty, or end a counterparty's access. Ending a counterparty's access to one evidence request is `POST /v1/tasks/{task_id}/access/revoke`, which requires the closing role's `task.revoke_access` permission; service principals and counterparty credentials are refused even when they may read the same task.

## Browser and employee contracts

Serve the browser integration and API through the same origin. Cookie-authenticated operations that change state require the browser's `Origin` and the header `X-Verdict-Request: 1`. Use same-origin fetch and let the browser set its own Origin. The service sets `verdict_workspace` as an HTTP-only, SameSite=Strict cookie with an eight-hour maximum and Secure under HTTPS. Plain HTTP works on loopback for local synthetic use. Do not copy the session into browser storage. Passwords are derived on the server using scrypt with per-account salt. [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

| Operation | HTTP contract |
| --- | --- |
| Accept an invitation | `POST /v1/invitations/accept` with `invitation_code` and `passphrase`. The code is one-use, expires after at most 24 hours and is stored only as a digest. Passphrases use 15–128 characters. Acceptance starts a session. |
| Sign in or switch organizations | `POST /v1/session/login` with the selected `tenant_id`, assigned `subject`, and `passphrase`. Memberships are tenant-local. Switching reauthenticates the selected account and invalidates the previous browser session. |
| Inspect identity and permissions | `GET /v1/me` reports the current principal, role, organization, tenant, and allowed actions. `GET /v1/organization` returns the staff member's organization metadata. |
| Invite staff | Administrator calls `POST /v1/organization/invitations` with `subject`, `display_name`, and `role`. Staff roles are `org_admin`, `closer`, `approver`, and `auditor`. The response returns the code once. |
| Manage staff | Administrator lists `GET /v1/organization/members` with keyset parameter `after` and uses `PATCH /v1/organization/members/{principal_id}` for role, activation, and `revoke_sessions`. The final active administrator cannot be removed. |
| Recover an account | Administrator calls `POST /v1/organization/members/{principal_id}/reset`. Acceptance replaces the passphrase and revokes existing sessions. An unused earlier invitation is invalidated when a replacement is issued. |
| Sign out | `POST /v1/session/logout` revokes the browser's session server-side and clears the cookie. Role and activation changes revoke affected sessions. Runs delegated by a revoked session lose their authority. |

The API returns structured errors with `code`, `message`, `details`, and `correlation_id`. Treat `401` as a sign-in or expired-invitation condition, `403` as an authorization or browser-origin failure, and `409` as a state conflict. Preserve unsent form data through a sign-in prompt and re-read case state before retrying a conflicting write.

## Evidence handoffs and closing

A closer uses `POST /v1/loans/{loan_id}/counterparty-invitations` with a stable `Idempotency-Key`, a synthetic display name, and `INSURANCE_BINDER` or `TITLE_FEE_REVISION`. Title revisions require one authorized disclosure fee key. The first response includes a single-use code, the recipient's login subject, the task ID, and an audit receipt. A retry returns the same task and receipt without returning the code. Deliver invitations through a trusted channel. The service performs no outbound delivery.

A recipient accepts the code and submits the requested fields on the assigned task. That session can see the task instructions, approved fields, and task state. Title recipients see only the selected fee key. They cannot browse loan records, financial summaries, organization management, or unrelated tasks. Evidence flows into the existing case provenance and audit chain.

The lender uses the existing closing endpoints for terms, Loan Estimate, Closing Disclosure, processing, evaluation, evidence, correction preview, proposals, decisions, and audit. The loan detail adds a `workflow` object with a stage, the next operation and the role responsible for it, whether the current role may take it, the current blockers and missing inputs, and the version and evaluation identifiers that operation requires. It names only operations the API exposes. Use the current version and evaluation ID when drafting. Approvers act through the existing decision endpoint with the expected version and intent hash. Case readiness does not release any funds.

## Portfolio integration

- `GET /v1/loans` accepts literal `q`, `readiness`, `limit`, and opaque `cursor`. Workspace responses include the full authorized `total_matching` before the cursor.
- `GET /v1/dashboard` counts loans and effective readiness across the full authorized portfolio. Blocking-finding and outstanding cure totals also use full authorized scope. The findings, tasks, approvals, and cure detail arrays are previews identified by `detail_window`.
- `GET /v1/portfolio` pages detailed loan summaries with the same readiness and search filters. `GET /v1/queue` pages lender loans before building and ordering exception items, with optional readiness and `mine=true`. Queue counts describe the returned page. Follow `next_cursor` even when a page contains no matching actionable items.

## Future borrower boundary

A future lender-issued, expiring, revocable grant should bind a verified person to a single borrower-facing case reference. Expose only a small projection such as milestone status, actions explicitly assigned to that person, due dates, receipt status, and the lender contact. Scope authorization server-side for each read. Joint applicants require separately verified grants and individually assigned information.

The borrower projection should omit internal findings, cure amounts, counterparty and employee records, other borrowers, proposals, agent tools, audit internals, unrestricted evidence, and organization search. Delivery of regulated documents, identity verification, approvals, funding, payments, and personalized financial advice require separate policy and acceptance. This round adds no borrower route.

The live API contract is exported in [Workspace OpenAPI](openapi-workspace.json). Local acceptance uses SQLite with synthetic data. PostgreSQL, external identity, and live-model acceptance remain outstanding.
