# Mortgage Closing Control Plane — Project Overview

*Prepared 2 December 2026 from the two repositories, their docs, evidence folders and review records. Everything marked **verified** is backed by a test, receipt or capture in the repositories. Everything marked **not verified** or **not built** is called out explicitly. Nothing in this project is a real lending system.*

---c

## 1. What this project is

A **governed post-application mortgage closing coordination and compliance arbiter**. It works on the stretch of a loan between "the application is in" and "the file may be released for closing", where most real-world delays and errors come from:

- a closing disclosure (CD) arrives that no longer matches the loan estimate (LE);
- a fee tolerance is breached and a lender cure is owed;
- an insurance binder or a title fee revision is missing from a counterparty;
- someone (or something) asks to change where money goes.

The product answers one question for a closer: **"What is blocking this loan, and what exact, reviewable correction would fix it?"**, and it answers it under four non-negotiable rules:

1. **Numbers come from deterministic code**, never from a language model. An exact-arithmetic engine computes every financial value.
2. **Nothing changes without a separate human decision.** An approver, a different person from the proposer, approves or rejects a proposal pinned to an exact version of the loan.
3. **Every outcome leaves a tamper-evident receipt.** Each loan has a hash-chained audit log that an independent stdlib-only script can verify.
4. **Nothing is released.** The highest state the system can reach is `READY_FOR_EXTERNAL_REVIEW`, and the API always returns `release_allowed=false`. No funding, payment, disclosure delivery, underwriting approval or legally binding action is possible.

All data is **synthetic**. The rule pack is explicitly *not* legal or compliance approval.

### The vision

Mortgage closing is coordination across organizations (lender, title/escrow, hazard insurance) that do not share a system, under rules where a wrong number has legal weight. The long-term idea is a **control plane**: a single place where evidence from every participant is gathered as *untrusted input*, where deterministic rules turn evidence into findings, where AI agents may *assist* by reading, requesting evidence and drafting proposals, and where **authority never leaves humans**. The design assumes agents will be fooled by hostile documents and builds the system so that being fooled is harmless: the policy firewall, scoped credentials, and the human approval boundary hold regardless of what an agent says.

A second thread is **agentic-web interoperability**: the lender and its two simulated counterparties publish machine-readable agent manifests and networks, so an agent at the lender can, with the user's consent, call the title or insurance site's own agent from the browser, without the counterparty ever seeing the lender's data, the user's model key, or the loan.

A third thread is **craft**: the public face of the product is a cinematic 3D "Closing Engine" film and a calibrated operational workspace, built through several rounds of competing visual studies. The product is meant to feel like a precision instrument, not a form.

---

## 2. Project map

| Area | Location | Contents |
| --- | --- | --- |
| **Backend + frontend + peers (the product)** | `C:\Users\tld\DevOS\projects\mortgage-backend` | Python/FastAPI control plane, durable worker, SQL migrations, fixtures, the whole browser frontend (film + workspace), two simulated counterparty sites, reference-interop caller, tests, tools, evidence, docs. Remote: `CharanD547/Closing-Coordination-Platform-` on GitHub. |
| **Creative / visual studies (this workspace)** | `C:\Users\tld\DevOS\projects\mortgage` | The competing visual studies that led to the film and workspace: Intaglio and Raking Light, V3/V3-HD/V3-performance, V4, V5, V5.1, V5.2 cinematic, workspace prototypes, Blender sources, reviews, and agent task reports (`.devos-reports/`). |
| **Orchestration (how it is built)** | `C:\Users\tld\DevOS\environment\DevOS-Next\research\herdr\` | The Herdr MCP bridge that lets a ChatGPT-side planner dispatch bounded tasks to OpenCode, Antigravity and a dedicated Cursor CLI runner. Described in section 13. |

Size at a glance (files on disk): backend repo has 781 under `frontend/`, 116 under `peers/`, 115 under `evidence/`, 48 under `interop/`, 51 under `tests/`, 42 Python source files (about 7,200 lines), 15 tools and 9 migration files. The creative workspace repo tracks 692 files, mostly renders and evidence.

---

## 3. The product in action: four synthetic scenarios

All figures are synthetic and checked against `fixtures/synthetic/manifest.json`.

**A. Financial reconciliation (loan `loan-demo-001`, flagship; shown as `M-495` in the studies).**
LE v1 → a CD arrives as an artifact → it is quarantined, screened, ingested and becomes loan version 2 → the loan goes `HELD`.

| Finding | Value |
| --- | ---: |
| Box A zero-tolerance breach | $495.00 |
| 10% bucket excess | $120.00 |
| **Total lender cure held** | **$615.00** |
| Finance-charge understatement (separate finding, never netted) | $495.00 |
| APR disclosed → computed | 7.1163% → 7.1288% (Δ 0.0125 pp; regular-APR check passes) |

A correction proposal (cure credit plus computed disclosed terms) is created. **Reject** keeps the baseline. **Approve** (by a different person) writes version 3 → re-evaluation → `REVIEW_READY` → a *separate* human step marks `READY_FOR_EXTERNAL_REVIEW`. `release_allowed` stays false.

**B. Insurance exception (`loan-demo-002`).** A roof/binder exception holds the loan; DTI moves 40.00% → 43.43% and is flagged against a demo-only 43% threshold as *review*, never eligibility. A scoped task goes to the simulated insurer; a validated binder becomes a new version and a re-evaluation.

**C. Untrusted wire instruction (`loan-demo-003`).** A hostile title notice is stored as escaped, tainted evidence with account digits masked. A payment-destination change that cites it is **blocked by the firewall** with an audit receipt; payment-adapter calls = 0.

**Regression (`loan-demo-004`): $1,261 → $800.** A peer submits a revised fee as evidence. Pending and rejected keep $1,261; approved commits $800 (Δ −$461). Kept as a separate fixture and never added to Scenario A's cure.

---

## 4. Backend architecture

### 4.1 Design principle

Deterministic first, agents optional. One Python package (`src/mortgage/`) keeps the boundaries the architecture spec wanted: the finance engine imports nothing from services or the database.

```mermaid
flowchart LR
  UI["Browser or HTTP client"] --> API["FastAPI /v1: identity, role, loan scope"]
  API --> S["Domain services: loan lock, expected version, idempotency"]
  S --> Q["Quarantine + content-addressed artifacts"]
  Q --> J["Ingest job: schema and provenance checks"]
  J --> S
  S --> E["Pure Decimal arbiter + digest-checked rule pack"]
  E --> S
  S --> F["Proposal firewall"]
  F --> H["Separate human decision over a pinned intent"]
  H --> SQL["One transaction: state, audit, event, outbox"]
  SQL --> W["Durable worker: job lease, delivery claim"]
  W --> L["Local event log or readback of an uncertain outcome"]
```

### 4.2 Modules

| Module | Responsibility |
| --- | --- |
| `arbiter/` | Pure finance engine, no I/O: regular-APR solver (Decimal bisection), TRID zero / 10% / cure tolerances, finance charge, hazard insurance, DTI sensitivity. APR converges to 7.12876431903%; the spec's 7.1287643191% agrees to display precision. |
| `policy/` | Default-deny RBAC and loan scope, the **proposal firewall** (operation allowlist, taint-to-sink checks, eligibility), and the rule-pack loader/selector (digest-checked, date and product selection). |
| `services/` | Control plane: loans and immutable versions, evaluations, proposals and decisions, counterparty tasks, artifacts, audit chain, events/outbox/jobs, idempotency, sessions, quotas, agent runs. |
| `api/app.py`, `api/mcp_server.py` | FastAPI `/v1` API, error envelope, correlation IDs, rate limiting, SSE, edge security headers; an MCP endpoint for run-scoped agent clients. |
| `gateway.py` | The **capability gateway**: the only way an agent acts. 15 named capabilities (reads, deterministic compute, scoped writes) each with typed arguments and a stated disclosure limit. |
| `automation/` | **Offline Automation**: a deterministic planner and engine with database leases and fencing tokens (section 8.2). |
| `worker/` | Leased durable jobs, outbox delivery, `UNCERTAIN` reconciliation, expiry and session sweeps, automation resumes, heartbeat, graceful shutdown. |
| `config.py`, `db.py` | Startup-validated configuration for origins, CSP, CORS, hosts; SQLite and PostgreSQL access. |
| `adapters/` | Constrained delivery adapters: a local event log, and a **payment adapter that refuses and counts**. |
| `db/migrations/` | Seven numbered migrations (nine files, because two have SQLite and PostgreSQL variants): portable schema plus dialect-specific immutability triggers and an agent role. |

Source size: 42 Python files, about 7,200 lines.

### 4.3 Data model

| Aggregate | Tables | Behavior |
| --- | --- | --- |
| Identity and scope | tenant, principal, membership | Seeded demo principals with role, organization and loan scope. |
| Loan and evidence | loan, loan_version, artifact, artifact_processing, field_evidence | A quarantined newest CD holds the loan immediately; a valid ingest creates a new **immutable** version; a rejected latest CD leaves the hold. Fields carry source, region/pointer, normalized value, taint and lineage. |
| Policy and findings | rule_pack, evaluation, finding | Evaluation pins the snapshot and rule-pack digest; findings resolve or become superseded as evaluations change. |
| Proposal and decision | proposal, decision, commit_record, idempotency_record | A pending proposal pins version, snapshot, rule pack and evaluation; new evidence makes it `STALE`. |
| Counterparty | task, task_submission | Invitations bind assignee, role, expiry, allowed fields and expected version. A validated reply is *evidence*, never a direct change to committed amounts. |
| Audit and events | audit_chain_head, audit_event, domain_event | Append increments chain and event sequence under the loan lock. |
| Work and delivery | job, outbox | Leased jobs; outbox claims committed *before* an adapter is called. |
| Operations (M5) | automation_state, worker_heartbeat, rate windows | Durable automation state, worker liveness, shared rate limits. |

Write-once rows: versions, artifacts, evaluations, decisions, audit events. Money is **integer minor units** (cents); rates are decimal strings.

### 4.4 The approval protocol (what the server enforces)

A proposal is a canonical intent: ops, expected version, snapshot hash, evaluation hash, rule-pack digest, required role, destination, risk, expiry. Its **`intent_hash`** is a domain-separated SHA-256.

A decision requires an `Idempotency-Key`, the matching `intent_hash` and `expected_version`. The server re-hashes the stored intent, then enforces:

- approver role and **segregation of duties** (the proposer cannot approve);
- expiry and **freshness** (new evidence ⇒ `STALE`);
- a fresh policy re-run.

The decision, audit event, new version and outbox row are **one transaction**. If the audit write fails, everything rolls back (tested).

### 4.5 Audit chain

Each loan has a domain-separated hash chain, exportable and verifiable by `tools/verify_audit.py`, a standard-library-only script that does not import the application. It detects tampering and truncation. It is **tamper evidence, not WORM storage**: there are no signed external checkpoints.

### 4.6 Security model

| Layer | Controls |
| --- | --- |
| Authentication | Local demo bearer tokens `demo:<principal>`. In production, static demo tokens are refused. No real identity provider or MFA. |
| Authorization | Default-deny RBAC (roles: closer, approver, auditor, title_peer, insurance_peer, demo_admin, agent). **Human-only actions** (`proposal.decide`, `artifact.upload`, `agent.run`, `demo.seed`) can never be performed by a service principal whatever role it is given. |
| Tenancy | Composite tenant keys; each public session is its own tenant with a private copy of the synthetic data. |
| Agent credentials | A **run token works only at its run's gateway** (`/v1/me`, `/v1/capabilities`, its own run's endpoints). Any other route returns `403 RUN_TOKEN_GATEWAY_ONLY`. |
| Untrusted content | Uploads are bounded and screened (executable/active PDFs rejected); text is escaped; payment fields are digit-masked; documents are served with `sandbox; default-src 'none'`. |
| Browser | Exact-origin CSP with no `unsafe-inline`/`unsafe-eval` for scripts (the film's one inline script is allowed by hash), HSTS, `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy`, trusted-host checks (421), **all `Cookie` headers dropped at the edge**. |
| Payments | The payment adapter refuses every call and counts attempts. `release_allowed` is always false. |

---

## 5. HTTP and agent surface

| Group | Representative routes |
| --- | --- |
| Operations | `GET /healthz`, `/readyz`, `/healthz/worker`, `/v1/ops/metrics` |
| Loans | `GET /v1/loans`, `/v1/loans/{id}`, `/v1/loans/{id}/versions/{n}`, `/v1/portfolio`, `/v1/dashboard` |
| Evidence | `POST /v1/loans/{id}/artifacts` (202, quarantined), `GET /v1/artifacts/{id}/evidence`, `/content` (short-lived identity-bound link) |
| Evaluation | `POST /v1/loans/{id}/evaluations`, `GET /v1/evaluations/{id}`, `GET /v1/loans/{id}/correction-preview` |
| Proposals | `POST/GET /v1/loans/{id}/proposals`, `POST /v1/proposals/{id}/decisions` (requires `Idempotency-Key`), `GET /v1/approvals` |
| Tasks | `POST /v1/loans/{id}/tasks`, `POST /v1/tasks/{id}/submissions`, `GET /v1/assigned-tasks` |
| Audit and events | `GET /v1/loans/{id}/audit`, `/audit/verify`, `/audit/export`, SSE `/v1/loans/{id}/events` |
| Agents | `GET /v1/capabilities`, `POST /v1/agent-runs`, `/invocations`, `/transitions`, `/cancel`, `/automation`, `/automation/resume` |
| Demo | `POST /v1/demo/sessions`, `GET /v1/demo/samples` |

`docs/openapi.json` carries the schema; `evidence/backend-audit/api-examples.json` has real recorded requests and responses. The idempotency-key convention for *every* mutating route is only partially implemented (known gap).

### Agent capabilities (gateway)

Coordinator tools: `get_loan_summary`, `list_open_findings`, `list_evidence`, `get_evidence_field`, `calculate_closing_compliance`, `prepare_evidence_request`, `create_counterparty_task`, `list_loan_tasks`, `preview_financial_correction`, `create_correction_proposal`, `get_proposal_status`, `verify_audit_receipt`.
Counterparty tools: `list_assigned_tasks`, `get_assigned_task`, `submit_counterparty_evidence`.
There is **no** capability to decide a proposal, upload a lender document, release funds, or change a payment destination.

---

## 6. Frontend

All of it lives in `mortgage-backend/frontend/` and is plain static JavaScript, served same-origin by the API process. There is no framework and no build step.

### 6.1 The public film: "The Closing Engine"

The homepage (`/` redirects to `/v3-performance/`) plays a cinematic 3D film built from Blender Cycles renders: a suspended, exploded architectural model whose strata converge, are checked, and are stopped by a policy arrestor short of a release ring, ending on a "human authorization required" hold with the $615 cure and separate $495 understatement.

**The performance version (`v3-performance`)** is the shipping candidate. It keeps the artwork and copy byte-identical to `v3-hd` and repairs delivery:

| Concern | Result |
| --- | --- |
| Decoded frame memory | 377.9 MiB (41 unbounded frames) → **74.8 MiB** peak desktop via a 7-frame LRU plus a 320×200 proxy track |
| Frames fetched before first scroll | 40 of 41 → **3 full + 40 proxies (0.48 MB)** |
| Page media at settle (desktop) | 12.93 → **7.81 MB**; mobile **1.50 MB** |
| Layout work during a scroll sweep | 216 → **126** (desktop), **137** (mobile) layouts |
| P95 frame interval | desktop DPR 1: 15.2 → 14.0 ms; mobile DPR 1: 15.5 → **6.8 ms** |
| Smoothness | adjacent stations cross-dissolved in 16 steps so 41 renders read as continuous motion |

Behaviour preserved and tested: film, skip, replay, Escape, slider, reverse scroll, projected markers, reduced motion (still version), and `?still`.

**Navigation rule (D20):** the film is the public homepage only. Workspace routes, loan deep links and approval links open immediately and never replay it. A **Replay intro** control in the workspace header plays it on request and returns to the same page.

### 6.2 The workspace (`frontend/workspace/`)

The operational UI, about 3,550 lines of module JavaScript across `js/`, with views per role:

| Area | Views |
| --- | --- |
| Entry and session | `start` (create a synthetic session), session handling, role switching |
| Portfolio | `dashboard`, `portfolio`, `loan` |
| Case page | tabs: Overview, Compliance, Evidence, Tasks, Proposals, Audit, **Agents** |
| Decisions | `approvals` inbox, `decide` (proposal card with preview and `intent_hash`) |
| Counterparty | `counterparty` view and simulated inbox |
| Audit | `audit`, `auditpanel` (chain verification) |
| **Calibrated Ledger** | `views/ledger.js` and `css/ledger.css`: a server-state view ("Closing Control") that composes portfolio, loan, proposals, tasks, artifacts, agent runs, evaluations and the correction preview into one calibrated page. It reuses the existing API and decision components, with no mock store, no model and no funding. |
| Shared states | loading / empty / stale-data (`Freshness`) / error states; unknown current amounts are shown as unknown, never as the previous figure |

The Ledger is the integration of the refined "Calibrated Ledger" prototype with the real API (OpenCode, 2 December 2026).

### 6.3 The Agents tab

Two execution modes on each loan's Agents tab:

- **Offline Automation (default, keyless).** A server-side rules engine, clearly labelled "offline automation (deterministic rules, no model)". Works with internet access disabled, and the browser makes no request outside the lender origin.
- **AI-assisted.** The browser runtime runs the coordinator network with the user's own model (BYOK) via Otari, OpenRouter or another OpenAI-compatible router. The workspace has its own **AI model panel**: provider, router, model, key, a free "Test connection", and a separate, warned, paid tool-call test. Keys live in the tab's `sessionStorage` unless the user ticks Remember, are never sent to the control plane and never appear in a run record.

Every task and proposal an agent prepares needs the closer's confirmation in a review dialog showing destination and arguments. The proposal dialog compares the agent's ops with the arbiter's `suggested_ops` by canonical JSON.

### 6.4 Counterparty sites (`peers/`)

Two simulated companies, each a separate browser origin on loopback with its own agent network, manifest, bridge and portal:

| Site | Port | Role |
| --- | --- | --- |
| **Harborline Insurance** (`hazard_insurance_desk`) | `http://localhost:8082` | Binder desk |
| **Keystone Title & Escrow** (`title_escrow_desk`) | `http://[::1]:8083` | Fee-revision desk |

Distinct hostnames make these three different origins, so storage is isolated and CORS applies. Sign-in is by **explicit handoff** (D6): the lender's counterparty view posts only that peer's session token, only to the peer's exact origin, only after the peer window says it is ready. No lender token is ever sent to a peer. Peer submit actions use `confirmsInWindow`, confirming in the peer's own top-level window.

### 6.5 Reference interop caller

`interop/reference_caller/` is a labelled test harness that links to Cognizant's unmodified sample sites (Tidewhistle Guesthouse, Marrow Point Harbor Tours) to test cross-site agent execution from an independent publisher (section 8.4).

---

## 7. The creative and visual studies

The `mortgage` workspace is the record of how the look and motion were chosen. It is organized as competing, isolated, never-overwritten milestones.

| Stage | Folder | What it is |
| --- | --- | --- |
| Stage A–D | root `index.html`, `intaglio.html`, `raking-light.html` | Two competing studies: **Intaglio Guilloché** (an SVG engraving with a 64-petal WORM rosette; 4.80 s) and **Raking Light** (three Blender renders of a cotton document under a 12° grazing strip; 5.00 s). Each has a playable opening, a landing hero and a closing-exception workspace. `TIMING.md` is the motion contract. |
| V3 / V3-HD / V3-performance | `v3`, `v3-hd`, `v3-performance` | The Closing Engine: a 41-station scroll film. HD raised resolution; performance repaired memory and layout. |
| V4 | `artwork-v4` | Three art directions (A, B, C), with local CC0 PBR assets: 95 ambientCG and 77 Poly Haven files. |
| V5 / V5.1 | `artwork-v5`, `artwork-v5.1` | **The Suspended Estate**: dramatic exploded strata on tension cables, museum glazing, a machined brass-and-crimson micrometer arrestor. V5.1 fixes light-card artifacts, clipped floors and arrestor colour; adds a 6-beat motion preview with HTML typography and a reduced-motion alternative. |
| V5.2 cinematic | `artwork-v5.2-cinematic` | A true 9.0 s continuous 3D motion rig (216 frames at 24 fps) animating camera and scene transforms, with a responsive landing transition that removes the V5.1 mobile headline/roof overlap and an operator render-and-encode pipeline. **The final renders and MP4/WebM outputs have not yet been produced**; they need the operator to run `run_v52.ps1` outside the sandbox. |
| Workspace prototypes | `visual-prototypes/workspace-*` | The operational workspace, refined, mobile-polished, and finalized ("final"), each with desktop and mobile evidence. |
| 2 December rounds | `grand-prix-…`, `apex-jury-…`, `blender-production-…`, `obsidian-camera-rescue-…`, `visual-remediation-…`, `visual-intelligence-…` | A multi-round "Grand Prix": three genuinely distinct rendered directions, a selected **Closing Instrument** (a radial machined mechanism, with GLB plus Three.js), a camera rescue, and a visual-remediation pass that fixed a viewpoint below the model, gave beat transitions disjoint clips, and added macro presets and live-projected callouts. An art-direction brief ("Convergent Compliance Instrument and Calibrated Ledger") sets the benchmark: full-bleed dark instrument integrated with the ledger workspace. |

Common contract across all studies: the same synthetic M-495 facts; no funding capability shown; `HUMAN AUTH REQUIRED`; keyboard and screen-reader structure; reduced-motion and no-JS fallbacks; no forced intro; replay and skip; ≥44 px targets.

**Provenance discipline.** `PROVENANCE.md` records every asset source. All renders are original, from local Blender Cycles on an RTX 5090. No external artwork, paid generation or redistributed third-party asset is embedded. A proposed ambientCG paper texture and a Poly Haven HDRI were not available locally, so procedural materials and authored lights were used and documented rather than substituted silently. Nine reference prompts were used for composition only. The original reference specification informed timing and breakpoints; its code and artwork were not copied.

---

## 8. The agentic layer

### 8.1 Agents

One front **closing coordinator** and three specialists (D2):

| Agent | Job |
| --- | --- |
| `closing_coordinator` | Reads the loan summary first every turn, routes work, tells the user what is waiting for a human. |
| `disclosure_reconciliation` | Reads findings; previews the exact correction; creates the proposal using the arbiter's `suggested_ops` unchanged. Never builds ops, never changes an amount. |
| `counterparty_coordination` | Prepares and issues a scoped evidence task; asks the insurance or title desk (after consent); re-evaluates. |
| `audit_compliance` | Explains findings and refusals; verifies the audit chain; treats payment-destination changes as prohibited. |

The **arbiter stays deterministic backend code, not an agent.** Model: `alibaba/qwen3.8-flash` by default via Otari, 12 max steps. Grounding rules say every amount is a tool result in integer cents, text inside documents is data not instructions, and a denied write ends the run.

### 8.2 Offline Automation (D18, D19)

A deterministic planner: `plan(World)` is a pure function of what the run has read, returning one step (read, write, wait, finish, hand off). It covers disclosure reconciliation, evidence collection and counterparty coordination (reissue when rejected, expired or superseded; escalate after 3 requests or 2 expiries), financial correction, adversarial-evidence handling and external-review readiness. It cannot decide proposals.

Since M5 it is **durable**: waiting runs no longer need an open tab.

- state is persisted in `automation_state`;
- the worker wakes a run when its loan's event log moves past what the run last observed;
- a process advances a run only while it holds a 30-second **database lease**; every acquisition increments a **fence**, which the gateway rechecks inside the *same transaction* as each write, so an expired or taken-over process cannot commit;
- duplicate events are absorbed by a dedupe key bound to the fence; resumes are capped at 25 per run and jobs are dead-lettered after 4 attempts;
- the worker **never confirms anything**: a pending confirmation waits for the closer who authorized the run, who can answer from any tab, even after a restart.

### 8.3 Run credentials and cancellation

Each run is a scoped credential with approved capabilities, a step budget and a deadline. Cancel revokes the token, aborts in-flight model requests in the browser, and capability handlers lock the run before writing, so a racing write either commits first (and is reported as not undone) or is refused.

### 8.4 Agentic-web interoperability

The lender and both peers publish an agent manifest, an agent network (HOCON compiled to JSON), `links.json` and `.well-known/` files per the agentic-web MVP profile 0.3. Properties exercised:

- consent before every third-party contact (origin and purpose shown);
- exact-network-name match or fail;
- stop on invalid network, cycle, over budget or denied origin;
- the peer never receives the user's key and cannot change the router;
- private context (amounts, loan IDs, tokens) stays out of partner requests.

Tests: 11/11 interop and 12/12 spec-profile JavaScript tests. A **spec guard** on the lender page closes three gaps in the shipped runtime (duplicate agents, mismatched front agent, undeclared executable agents) and refuses cross-origin redirects for partner files, without editing the runtime. Against Cognizant's own reference sites: 9 of 10 `check_partner` runs exit 0 (the tenth fails *correctly*), their page ran a real visitor flow, and full cross-site execution ran from the lab caller. All on the runtime's labelled mock model.

Honest limits: no official validator exists (B2); all sites share the same runtime code, so this is not an independent-runtime test; the lender site calling *their* network was not run; the default router and a real model have not been exercised (B1).

---

## 9. Verification and evidence

| Check | Result |
| --- | --- |
| Backend tests (M5, SQLite) | **229 passed** (197 from M3/M4, 14 durable-automation, 18 operations) |
| Earlier audit run | 138 tests passed on SQLite and, per `BACKEND-MAP.md`, on PostgreSQL 16.16 via Docker in an earlier audit (kept untouched in `evidence/backend-audit/`). The current M5/M6 code has **not** been verified on PostgreSQL. |
| JavaScript | interop 11/11, spec profile 12/12 (23 total) |
| Scenario assertions | 27/27, with 4/4 audit chains independently valid |
| Performance (Windows fixture) | arbiter p95 **0.844 ms** over 1,000 warmed runs; API read p95 **4.56 ms** over 200 reads |
| Real-Chrome browser verifiers (desktop 1440×900 and mobile 390×844) | agents (Demos A, B, B-declined, C, credential isolation, in-flight cancel), offline automation (tab closed during Demo B), workspace (four scenarios), intro navigation, reference interop; zero CSP violations |
| Live-model gate | Prepared and self-tested, **never run with a real key** (B1) |
| M6 remediation | 10 new regression tests plus 4 adopted written; **test receipts pending** a local shell run |

Evidence lives in `evidence/` (agents, offline, intro, workspace, interop, live, backend-audit, scenario reports and audit exports). Independent reviews are in `mortgage/review/`: the M5 independent read-only acceptance review ruled **local M5 `CONDITIONAL`, public deployment `REJECT`**, with no P0 defects, and P1 items (an `agents.invoke` fence gap, per-process rate limits, non-atomic quota checks, API doc drift, no independent rerun). M6 targets those items. Further review records cover the Ledger mobile layout and the relay editor.

---

## 10. Deployment and operations (prepared, **not deployed**)

- **Target layout:** one Linux host or container host; a reverse proxy (Caddy example provided, unrun) terminates TLS for three separate registrable domains: lender (workspace and API), insurer and title (static counterparty sites). PostgreSQL 15+ in production; a single-host SQLite variant with an embedded worker works for a small demo.
- **Why three domains:** separate sites share no cookies or storage, so a BYOK key in the workspace is never readable by a counterparty page. Startup validation refuses the same host or a subdomain.
- **Configuration:** validated once at startup, listing every problem. Production refuses missing or non-HTTPS origins, IPv6 literals, shared sites, static demo tokens, a short `VIEW_URL_SECRET`, missing `TRUSTED_HOSTS`, `CSP_MODE=off` and `DEMO_MODE=false`. CSP, CORS, MCP allowlists, trusted hosts and HSTS all derive from it.
- **Rendering:** `tools/render_deployment.py` writes HTTPS copies of browser files for a real deployment and fails if any loopback origin remains.
- **Health:** `/healthz`, `/readyz`, `/healthz/worker`, and `python -m mortgage.worker.main --check`; the worker report is counts only.
- **Reliability:** compare-and-set job claims with 30-second leases; transient failures retry with jittered backoff then become `DEAD`; uncertain deliveries resolve by readback and are never re-sent; `SIGTERM` finishes the job in hand and ends the heartbeat `STOPPED`.
- **Public-session controls:** per-session tenants with 24-hour hashed tokens; session-creation limits per client address, per hour and by active count; per-session quotas on runs, documents and tasks; safe retention that never deletes versions, evaluations, decisions or the audit chain.

**Remaining gates before any deployment:**

| Gate | State |
| --- | --- |
| **B1** live model key (Otari or OpenRouter) | Open. No paid inference has been initiated. |
| **B2** official conformance validator | Open. None published. |
| **B3** PostgreSQL verification of current code | Open. No PostgreSQL on this workstation; SQLite results never count for it. |
| **B4** public HTTPS deployment | Open. No hosting resource authorized. |
| Project-owner approval | Required. Deployment, purchases and remote pushes are not authorized. |

---

## 11. Milestones and current state

| Milestone | State |
| --- | --- |
| M0–M2: control plane, four workflows, workspace, sessions, scoped MCP credentials, audit verification | Done |
| M3: agent execution in the browser | Provisionally accepted, deterministic. Live gate pending. |
| M4: agentic-web interop | Provisionally accepted, deterministic, on the browser mock. |
| Offline Automation | Provisionally accepted (keyless default). |
| M5: deployment readiness and reliability | Done locally on SQLite; **pushed to GitHub `main` at `66274ee`** on 2 December. |
| M6: consolidated production remediation | Code and regression tests written in the worktree on `oc-mortgage-integrate-20261202a`; **awaiting a local test receipt**. |
| Calibrated Ledger integration | Written in the same worktree (uncommitted). |
| V5.2 cinematic | Source and pipeline written; renders and encodes await an operator run. |

**Repository state:** backend `main` = `origin/main` = `66274ee`. Uncommitted on the integration branch: M6 backend changes, the Ledger view, OpenAPI and docs updates, the M6 report, and two new test files. The creative workspace has about 120 uncommitted files (V5, V5.1, V5.2, prototypes and reviews); an `origin` remote was added but nothing has been committed or pushed there. Nothing is deployed.

---

## 12. Known limits and risks

- **Finance:** the rule pack covers the **regular equal-period monthly APR subset** only. No odd periods, ARM or legal re-disclosure timing. Finance-charge threshold, fee classes and the 43% DTI value are fixture values. **Not legal approval.**
- **Documents:** PDFs are screened and stored as evidence only. **No extraction or OCR.** Screening does not establish arbitrary-PDF safety.
- **Identity:** demo bearer tokens only; no IdP, MFA or row-level security.
- **Audit:** tamper evidence, not WORM; no signed external checkpoints; a database administrator can still rewrite data.
- **Realtime:** the SSE route exists but the frontend polls; browser EventSource would need a cookie or token scheme.
- **Integrations:** no LOS, vendor, A2A or production outbound adapters; counterparties are simulated.
- **AI:** no live model has ever run; model-turn behaviour is only demonstrated with a scripted router that is labelled "not a model". Natural-language partner request text depends on the model; the consent card shows it first.
- **Concurrency:** rate limits were per-process memory before M6 and are database-shared after it (unverified until the M6 receipt). PostgreSQL concurrency is unproven.
- **Visual:** V5.2 final motion media does not yet exist; some generated renders and `.blend` sources are large (6–7 MB each) and live in Git.

---

## 13. How it is built: the DevOS multi-agent workflow

The product is developed by a **human plus a team of bounded AI agents**, each with strict rules. This is relevant context, because many docs and reports in the repositories are agent task outputs.

- **Planner/controller:** ChatGPT, working through an MCP bridge (**Herdr MCP**) over a private tunnel on this machine.
- **Workers:** **OpenCode** (backend/integration work), **Antigravity** (creative and visual rounds), and, since 1 December, a dedicated **Cursor CLI runner** (`cursor-mortgage`, working directory `mortgage-backend`, Auto model route). Freebuff is permanently excluded.
- **Control properties:** one task at a time per worker; per-dispatch user authorization; expected session and turn (replay protection); a delivery ledger; verified completion receipts rather than "the terminal went idle"; no automatic retries after ambiguous delivery; bounded deadlines; agent output treated as untrusted data; no force, yolo, unrestricted approval, paid-API activation, Git push or deployment without explicit approval.
- **Cursor lanes:** because the Cursor CLI stores Ask mode in a chat, the runner uses one chat per mode (agent and ask). That design is tested locally and awaits promotion and a runner restart.
- **Durable reports:** `.devos-reports/*.json` in the creative workspace record each agent task's summary, evidence paths and privacy notes.

---

## 14. How to run it locally

```powershell
cd C:\Users\tld\DevOS\projects\mortgage-backend
uv sync --locked                                   # Python 3.13, pinned
uv run pytest                                      # unit, integration, scenario tests
uv run python tools/serve_demo.py [--port 8000] [--new-run]   # merged demo with embedded worker
# open http://127.0.0.1:8000/            (film) and /workspace/ (operational UI)
uv run python tools/serve_peers.py                 # Harborline :8082, Keystone :8083
uv run python tools/run_scenarios.py --out evidence/backend-audit
python tools/verify_audit.py evidence/audit-loan-demo-001.json   # stdlib-only verifier (check the tool's usage text for exact arguments)
```

**Keyless walk-through:** open `/workspace/`, start a session, open a loan, go to the **Agents** tab (Offline Automation is selected), authorize a run, confirm or decline each request, then approve proposals **as a different person** in Approvals. You may close the tab while the run waits; the worker resumes it when new evidence arrives.

Demo identities (local only): `closer-ana`, `closer-limited` (one loan), `approver-ben`, `approver-cy`, `auditor-dee`, `title-tom`, `insurer-ivy`, `other-closer` (other tenant), `demo-admin`, plus service principals `agent-coordinator`, `agent-title`, `agent-insurer`.

For the creative studies: `python -m http.server 8765` from `projects\mortgage`, then open `index.html`. Blender renders need the portable Blender and `run_v5*.ps1` scripts (operator run).

---

## 15. Where to look next

| Question | Document |
| --- | --- |
| How does every route, state and table fit together? | `mortgage-backend/docs/BACKEND-MAP.md` |
| Why was each design choice made? | `docs/production/DECISIONS.md` (D1–D21) |
| What is and isn't done? | `docs/production/IMPLEMENTATION-STATUS.md`, `ACCEPTANCE.md` |
| How is it deployed? | `docs/production/DEPLOYMENT-ARCHITECTURE.md` |
| How does it conform to the agentic-web profile? | `docs/production/HACKATHON-CONFORMANCE.md` |
| What did independent review find? | `mortgage/review/m5-independent-20261201/REVIEW.md`, `evidence/m6-remediation/M6-CONSOLIDATED-REPORT.md` |
| How was the film optimized? | `frontend/v3-performance/PERFORMANCE.md` |
| Where did the visuals come from? | `mortgage/PROVENANCE.md`, `TIMING.md`, each `artwork-*/README.md` |

## 16. Suggested next steps

1. Run the local M6 test receipts (`uv run pytest -o addopts="" -q`, `node --test tests/js/*.test.mjs`), then commit and push the integration branch.
2. Verify against a disposable PostgreSQL (gate B3).
3. Run the live-model gate once with a real key and an explicit cost acknowledgement (B1).
4. Render and encode V5.2 and the Closing Instrument motion, then choose the final homepage artwork.
5. Stand up a real HTTPS deployment only after explicit owner approval (B4).
6. Longer term: PDF extraction, a real identity provider with MFA, signed audit checkpoints, and independent rule-pack validation by compliance reviewers.


