# Decisions — M3/M4

Each entry records what was decided, why, and what it costs.

**D1. Use the agentify-website skill's runtime, not upstream nsdeploy.** Our lender tools need the skill runtime's `website_*` tools (manifest `actions.agentTools`), and Demo B needs its `confirmsInWindow` partner writes. It also caps partner networks at the caller's model and step limit, and has tighter composition budgets. Upstream nsdeploy `71b5037` has none of these (see `HACKATHON-CONFORMANCE.md`). The runtime is copied unchanged into each site, and the copies must be refreshed together.

**D2. One front coordinator and three specialists.** The specialists are `disclosure_reconciliation`, `counterparty_coordination` and `audit_compliance`. The arbiter stays deterministic backend code, not an agent. No other agents were added. Each peer site has a single desk agent.

**D3. Every financial value comes from a backend tool.** The browser schema converter (`site-actions.js`) only reshapes `/v1/capabilities` schemas. There are no amounts in JavaScript or prompts. The proposal dialog compares the agent's ops with the arbiter's `suggested_ops` by canonical JSON.

**D4. A run token works only at its run's gateway (new this milestone).** A run credential is accepted only on `/v1/me`, `/v1/capabilities` and its own run's view, invocations, transitions, cancel and offline-automation advance (`RUN_TOKEN_ROUTES` in `app.py`). Any other route returns 403 RUN_TOKEN_GATEWAY_ONLY.
  - Before this, a run token could call the REST API as the agent role on its own loan. That bypassed the run's approved capabilities, its step budget and its invocation records.
  - The MCP endpoint authenticates separately and was already gateway-only.

**D5. Peers are separate origins on loopback.**
  - Harborline is served on `127.0.0.1:8082` and opened as `http://localhost:8082`; Keystone is served on `[::1]:8083`.
  - The official `serve_site.mjs` serves both. The lender is `http://127.0.0.1:8010`.
  - Distinct hostnames make these three different browser origins, so storage is isolated and CORS applies, with no extra hosts or certificates.
  - They are simulated companies with synthetic data. No real title or insurer integration.

**D6. Peer sign-in by explicit handoff, not shared storage.** The lender's counterparty view opens the peer site. It posts only that peer identity's session token, only to the peer's exact origin, and only after the peer window says it is ready. No lender token is ever sent to a peer.

**D7. MCP's allowed origins include the peer origins.** `serve_demo.py` passes `cors_origins=PEER_ORIGINS`, which also feeds MCP's `allowed_origins`. We accept this because MCP still requires a run token, and peers never hold one.

**D8. Keep the domain `partner_rules`.** We accept the `build_network.mjs` warning. The template's booking text would weaken the rule against putting amounts, loan ids or tokens in partner requests.

**D9. Deterministic tests use a scripted router that is labelled as not a model.**
  - `tools/scripted_router.py` speaks OpenAI-compatible SSE and reports the model `neuro-san-mock-scripted`. The runtime then marks every span mock and shows its own badge, "LLM ROUTING ERROR — peer used mock".
  - It publishes no manifest, because a router that publishes `mock:true` would be switched away from.
  - It plays the roles of a model only; the browser runtime, consent, peers and backend are all real.
  - It is never presented as live execution. It can't satisfy the live-inference requirement.

**D10. Cancel stops the model request as well as revoking the credential (revised this round).** The runtime has no public turn-abort, but its `LlmClient` honours a fetch `signal`. `Inference.install()` wraps `fetch` for requests to the active router and combines their signals with its own. Cancel, finish and release call `Inference.stop()`, which aborts them and refuses new router requests until the user sends another message. Server-side, cancel still revokes the run token. Capability handlers lock the run before writing and refuse once it is terminal, so a write racing a cancel is either committed before the cancel (and listed as not undone) or refused.

**D11. AI-assisted runs resume only within the open tab.** The run token lives only in the tab's memory, so a reload or a new tab cannot resume a run. Resuming means starting a new run, and the old run stays visible in its history. Offline Automation runs no longer depend on the tab (D19).

**D13. Our own AI model panel in the Agents tab.** It replaces the runtime's settings panel there. It offers Otari, Otari EU, OpenRouter and other OpenAI-compatible routers.
  - "Test connection" makes only free requests (`GET /models` with and without the key, plus OpenRouter's `GET /key`).
  - The tool-call test is a separate button that warns it uses inference.
  - The key is kept in this tab's sessionStorage unless the user ticks "Remember". It is never shown again, never sent to the control plane, and never part of a run record. Applying a setup is refused while a run is bound, because the reload would lose the run's credential.

**D14. Block the runtime's key cookie on every site we publish.** The runtime's loopback cookie mirror makes the key readable by every app on the same host. The lender and both peers block that cookie before the runtime loads. Cost: "remembered" setups don't follow the user across our local ports. They stay per origin, which is the point.

**D15. Close runtime spec gaps in our page, not in the runtime.** The runtime accepts duplicate agents, a mismatched front agent and undeclared executable agents, and it follows cross-origin redirects for partner files. `js/agent/spec-guard.js` closes these on the lender page, and the runtime copy stays byte-identical to the skill's (D1). Cost: same-origin redirects for partner files are refused too, which is stricter than the spec requires. The peers don't install the guard, because they load no other site's network.

**D16. The live-model gate is opt-in and strict.**
  - `tools/verify_live_inference.py` makes only free checks unless `--accept-inference-costs` is given.
  - It confirms a correction only if the dialog says it matches the arbiter, and declines otherwise.
  - It counts a model that never proposes as a failure.
  - It scans every record, storage area and non-router request for the key.
  - `--self-test` runs the same procedure on the scripted router so the harness itself can be checked without a key. It inverts the real-model assertion and writes a separate evidence file.

**D17. Reference interop uses Cognizant's unmodified sites and the runtime's built-in mock.** We serve their pinned files with their `serve_site.mjs`. Our lab caller is a separate, labelled test harness, so the lender's closed peer policy stays unchanged. We do not edit their allowlists to make them call us; that would no longer test their site.

**D12. Inference metadata is labels only.** `_clean_inference` keeps `router`, `model`, `provider` and `mode`, and rejects anything that looks like a credential, in keys or values. Cookies are stripped at the edge, because the runtime mirrors BYOK profiles into a cookie on loopback hosts.

**D18. Offline Automation is the keyless default: a deterministic rules engine on the control plane, never presented as a model.**
  - **Where it runs.** `src/mortgage/automation/` runs server-side. `POST /v1/agent-runs/{run_id}/automation` takes only the run's own token. The engine calls `agents.invoke` under that run, so scope, approved capabilities, the step budget, the deadline, cancellation, the policy firewall, idempotency and audit are the same gateway the AI runtime and MCP clients use. It cannot decide proposals: `decide_proposal` is not a capability.
  - **How it chooses.** `planner.plan(World)` is a pure function of what the run has read: the loan summary, evidence, findings, tasks, the arbiter's preview and proposal statuses. It returns one step: a read, a write, a wait, finish or hand-off. After every tool result the engine updates that state and plans again. Its memory comes only from the run's recorded invocations, so a new advance resumes from server records, not from the browser. No step, amount or outcome is scripted per scenario. Corrections use the arbiter's exact `suggested_ops`.
  - **Workflows.** Disclosure reconciliation (waits on a missing or quarantined CD), evidence collection and counterparty coordination (binder and fee-revision requests to the simulated inbox; reissued when rejected, expired or left behind by a new version; escalated after 3 requests or 2 expiries), financial correction, adversarial evidence (payment instructions or directives are flagged, the audit chain is verified, nothing is acted on), and external-review readiness.
  - **Human control.** Every task and proposal needs the closer's confirmation. The confirmation is a digest over the tool, arguments, rule, rationale and loan version, so a confirmation for an older version is never executed. Confirmed writes use the idempotency key `auto-<digest>`, so a retry writes once. A rejected proposal is not resubmitted, and a write with an unknown outcome hands off to a person.
  - **Labelling.** The run's inference label is `{"mode": "offline automation (deterministic rules, no model)", "provider": "none", "model": "none"}`. The Agents tab, the run page ("Execution mode") and every review dialog say there is no AI model. Rationales are fixed templates filled with recorded values. The browser never loads the model runtime in this mode and makes no request outside the lender origin.
  - **Cost.** A waiting run is resumed by the worker only when the loan's event log moves past the event it last observed (D19), so waiting uses no run steps. A write re-reads only what that write can change; every advance starts with a full read.
  - **AI-assisted stays.** The mode switch keeps the coordinator network, the browser runtime and the provider panel unchanged. A tab that already holds a model key opens in AI-assisted mode. The live-model gate (D16) is separate and still requires a real model.

**D19. Waiting Offline Automation runs are resumed by the durable worker, under a database lease with a fencing token (M5).**
  - **State.** `automation_state` (migration 0007) records where each run stopped: its status, the pending confirmation, what it waits for and the last loan event it observed.
  - **Exclusion.** A process advances a run only while it holds an unexpired lease. Every acquisition increments `fence`, and the gateway re-checks the fence inside the same transaction as each write, so a process whose lease expired cannot commit anything for the run. This replaces the per-process lock.
  - **Wake-up.** The worker's `wake_automation` pass queues one `advance_automation` job per waiting run whose loan has a newer event, deduplicated on `automation:{tenant}:{run}:{fence}`, so duplicate events queue nothing extra. Jobs retry at most 4 times and then become dead letters; a run is resumed by the worker at most 25 times.
  - **Human boundary.** The worker never confirms anything. A pending confirmation waits for the closer who authorized the run, who can answer from any tab or after a restart through `POST /v1/agent-runs/{id}/automation/resume`. Cancellation, the step budget, scope and idempotency are unchanged, because every step still goes through the run's gateway.
  - **Cost.** A worker process must be running (embedded for local SQLite use, separate with PostgreSQL).

**D20. The Verdict dossier intro is the public homepage (M5; consolidated in round 1).** `/` redirects to `/dossier/`. Workspace routes, loan deep links and approval links open immediately, and reloading an operational page never replays the intro. **Replay intro** in the workspace header opens the dossier with `?next=` set to the current page and returns there afterwards; the dossier only honours a `/workspace/` path, and its "Open the workspace" links carry that page back. Under reduced motion the dossier shows its settled still and the same link returns to the page. The legacy Closing Engine film stays reachable at `/v3-performance/` but is no longer an introduction path. The artwork and timing are unchanged.

**D21. Configuration is validated at startup and drives every origin-dependent policy (M5).** `src/mortgage/config.py` normalizes each origin exactly (scheme, host, port; no path, wildcard or credentials) and refuses to start on an inconsistent production configuration: missing origins, non-HTTPS origins, IPv6 literals, counterparties sharing the lender's site, static demo tokens, a short or file-only view-URL secret, or a public host outside `TRUSTED_HOSTS`. The Content-Security-Policy, CORS list, MCP host and origin allowlists, trusted-host check and HSTS all derive from that configuration. The browser files carry loopback origins in the repository; `tools/render_deployment.py` writes HTTPS copies for a deployment and refuses anything left pointing at loopback. Cost: Chrome cannot express an IPv6 literal in a CSP source, so local Keystone (`[::1]:8083`) appears as `http://*:8083`; production refuses IPv6 literals entirely.
