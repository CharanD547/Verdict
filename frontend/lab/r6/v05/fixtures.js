/* V05 fixture adapter — labelled synthetic data.
   Shapes follow docs/PERSISTENT-CLOSING.md and docs/openapi-workspace.json.
   Nothing here talks to a network; every call resolves on a timer so loading
   states are real. Never present this as live execution. */
(function () {
  "use strict";

  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (v) => JSON.parse(JSON.stringify(v));

  class ApiError extends Error {
    constructor(code, message, detail) {
      super(message);
      this.code = code;
      this.detail = detail || null;
    }
  }

  const ORGS = [
    { id: "org-meridian", name: "Meridian Origination", role: "origination", trust: "verified", joined: "2026-02-11" },
    { id: "org-halcyon", name: "Halcyon Servicing", role: "servicing", trust: "verified", joined: "2026-03-04" },
    { id: "org-cedar", name: "Cedar County Tax", role: "tax", trust: "verified", joined: "2026-04-19" },
    { id: "org-northline", name: "Northline Insurance", role: "insurance", trust: "pending", joined: "2026-11-30" }
  ];

  const MEMBERS = [
    { id: "closer-person", name: "Synthetic Closer", role: "closer", status: "active", last: "2026-12-04T09:12:00Z" },
    { id: "approver-person", name: "Synthetic Approver", role: "approver", status: "active", last: "2026-12-03T17:41:00Z" },
    { id: "insurance-person", name: "Synthetic Insurer", role: "insurance_peer", status: "active", last: "2026-12-02T11:05:00Z" },
    { id: "auditor-person", name: "Synthetic Auditor", role: "auditor", status: "invited", last: null }
  ];

  function finding(id, title, rule, disclosed, required, delta, organisation, status) {
    return { id, title, rule, disclosed, required, delta, organisation, status };
  }

  const LOANS = [
    {
      id: "loan-0142",
      ref: "SYN-2026-0142",
      borrower: "A. Okafor",
      property: "14 Aldergrove Way",
      amount: 412000,
      rate: 6.25,
      term: 360,
      status: "PROPOSAL_OPEN",
      readiness: "BLOCKED",
      release_allowed: false,
      version: 3,
      updated: "2026-12-04T08:55:00Z",
      cure_held: 615.0,
      understated_by: 495.0,
      bucket_excess: 120.0,
      le: {
        issued: "2026-10-28",
        version: "LE v1",
        lines: [
          { code: "A", label: "Origination charges", amount: 4820.0 },
          { code: "B", label: "Services you cannot shop for", amount: 495.0 },
          { code: "C", label: "Services you can shop for", amount: 1120.0 },
          { code: "E", label: "Taxes and other government fees", amount: 2360.0 }
        ]
      },
      cd: {
        received: "2026-12-01",
        version: "CD v2",
        lines: [
          { code: "A", label: "Origination charges", amount: 4820.0 },
          { code: "B", label: "Services you cannot shop for", amount: 495.0 },
          { code: "C", label: "Services you can shop for", amount: 1120.0 },
          { code: "E", label: "Taxes and other government fees", amount: 2480.0 }
        ]
      },
      findings: [
        finding("F-01", "Section B understated against the cure held", "RP-2026.4 §4.2", 495.0, 615.0, -120.0, "org-halcyon", "open"),
        finding("F-02", "Aggregate adjustment not applied to the tolerance bucket", "RP-2026.4 §5.1", 0.0, 120.0, -120.0, "org-meridian", "open")
      ],
      evidence: [
        { id: "ev-1", kind: "closing_disclosure", label: "Closing Disclosure v2 (synthetic PDF)", by: "org-meridian", at: "2026-12-01T15:02:00Z", status: "parsed", pages: 3, checksum: "9f3c…a71d" },
        { id: "ev-2", kind: "loan_estimate", label: "Loan Estimate v1 (structured JSON)", by: "org-meridian", at: "2026-10-28T10:14:00Z", status: "applied", pages: null, checksum: "41ab…0c92" },
        { id: "ev-3", kind: "tax_certificate", label: "Cedar County tax certificate", by: "org-cedar", at: "2026-11-19T09:30:00Z", status: "parsed", pages: 1, checksum: "c8de…5510" },
        { id: "ev-4", kind: "insurance_binder", label: "Northline binder declaration", by: "org-northline", at: "2026-12-03T16:44:00Z", status: "pending", pages: 2, checksum: "—" }
      ],
      tasks: [
        { id: "task-1", title: "Confirm Section B fee schedule", assignee: "org-halcyon", state: "submitted", due: "2026-12-05", fields: ["fee_schedule", "effective_date"] },
        { id: "task-2", title: "Bind insurance declaration page", assignee: "org-northline", state: "open", due: "2026-12-06", fields: ["binder_number", "coverage_amount"] }
      ],
      proposals: [
        {
          id: "prop-77",
          version: 3,
          status: "awaiting_approval",
          proposer: "closer-person",
          intent_hash: "sha256:3a91c4…ee07",
          created: "2026-12-04T08:55:00Z",
          expected_version: 3,
          current_version: 3,
          changes: [
            { label: "Section B services", from: 495.0, to: 615.0 },
            { label: "Aggregate adjustment", from: null, to: 120.0 }
          ],
          amount_delta: 120.0
        }
      ],
      versions: [
        { version: 1, at: "2026-10-28T10:14:00Z", actor: "closer-person", state: "LE_RECEIVED", note: "Loan Estimate v1 applied" },
        { version: 2, at: "2026-12-01T15:04:00Z", actor: "system", state: "CD_RECEIVED", note: "Closing Disclosure parsed, findings raised" },
        { version: 3, at: "2026-12-04T08:55:00Z", actor: "closer-person", state: "PROPOSAL_OPEN", note: "Correction proposed against v3" }
      ],
      audit: [
        { seq: 1, at: "2026-10-28T10:14:00Z", actor: "closer-person", action: "loan.created", digest: "b1e0…9a44" },
        { seq: 2, at: "2026-10-28T10:14:00Z", actor: "closer-person", action: "estimate.applied", digest: "77cd…10f2" },
        { seq: 3, at: "2026-12-01T15:04:00Z", actor: "system", action: "disclosure.parsed", digest: "0a94…bb31" },
        { seq: 4, at: "2026-12-01T15:04:00Z", actor: "system", action: "evaluation.completed", digest: "5d2f…7c08" },
        { seq: 5, at: "2026-12-04T08:55:00Z", actor: "closer-person", action: "proposal.created", digest: "e6b7…4419" }
      ],
      agent: {
        run: "run-9f21",
        state: "AWAITING_DECISION",
        objective: "Reconcile Section B fees against the cure held and prepare a correction proposal.",
        capabilities: ["read:loan", "read:evidence", "explain:findings", "propose:correction"],
        steps: [
          { at: "08:51:02", label: "read loan v3", state: "done" },
          { at: "08:51:04", label: "read evidence ev-1…ev-3", state: "done" },
          { at: "08:51:11", label: "ran rule pack RP-2026.4", state: "done" },
          { at: "08:51:18", label: "drafted proposal prop-77", state: "done" }
        ]
      }
    },
    {
      id: "loan-0188",
      ref: "SYN-2026-0188",
      borrower: "M. Lindqvist",
      property: "2209 Kestrel Lane",
      amount: 268500,
      rate: 5.875,
      term: 360,
      status: "READY_FOR_EXTERNAL_REVIEW",
      readiness: "READY_FOR_EXTERNAL_REVIEW",
      release_allowed: false,
      version: 4,
      updated: "2026-12-03T14:20:00Z",
      cure_held: 1240.0,
      understated_by: 0.0,
      bucket_excess: 0.0,
      le: { issued: "2026-11-02", version: "LE v2", lines: [{ code: "A", label: "Origination charges", amount: 3105.0 }, { code: "B", label: "Services you cannot shop for", amount: 1240.0 }, { code: "C", label: "Services you can shop for", amount: 870.0 }] },
      cd: { received: "2026-11-27", version: "CD v1", lines: [{ code: "A", label: "Origination charges", amount: 3105.0 }, { code: "B", label: "Services you cannot shop for", amount: 1240.0 }, { code: "C", label: "Services you can shop for", amount: 870.0 }] },
      findings: [],
      evidence: [
        { id: "ev-11", kind: "closing_disclosure", label: "Closing Disclosure v1 (synthetic PDF)", by: "org-meridian", at: "2026-11-27T12:00:00Z", status: "parsed", pages: 3, checksum: "2c4a…88e1" },
        { id: "ev-12", kind: "loan_estimate", label: "Loan Estimate v2 (structured JSON)", by: "org-meridian", at: "2026-11-02T09:22:00Z", status: "applied", pages: null, checksum: "8bd1…33a7" }
      ],
      tasks: [],
      proposals: [],
      versions: [
        { version: 1, at: "2026-11-02T09:22:00Z", actor: "closer-person", state: "LE_RECEIVED", note: "Loan Estimate v2 applied" },
        { version: 4, at: "2026-12-03T14:20:00Z", actor: "approver-person", state: "READY_FOR_EXTERNAL_REVIEW", note: "Independent approval recorded" }
      ],
      audit: [
        { seq: 1, at: "2026-11-27T12:01:00Z", actor: "system", action: "evaluation.completed", digest: "aa17…5b02" },
        { seq: 2, at: "2026-12-03T14:20:00Z", actor: "approver-person", action: "proposal.approved", digest: "31cd…9e6f" }
      ],
      agent: null
    },
    {
      id: "loan-0203",
      ref: "SYN-2026-0203",
      borrower: "R. Castellanos",
      property: "88 Weybridge Terrace",
      amount: 735000,
      rate: 6.5,
      term: 360,
      status: "CD_PROCESSING",
      readiness: "IN_REVIEW",
      release_allowed: false,
      version: 2,
      updated: "2026-12-04T07:31:00Z",
      cure_held: 318.4,
      understated_by: 86.2,
      bucket_excess: 0,
      le: { issued: "2026-11-14", version: "LE v1", lines: [{ code: "A", label: "Origination charges", amount: 6210.0 }, { code: "B", label: "Services you cannot shop for", amount: 318.4 }, { code: "C", label: "Services you can shop for", amount: 1450.0 }] },
      cd: { received: "2026-12-04", version: "CD v1", lines: [{ code: "A", label: "Origination charges", amount: 6210.0 }, { code: "B", label: "Services you cannot shop for", amount: 232.2 }, { code: "C", label: "Services you can shop for", amount: 1450.0 }] },
      findings: [finding("F-07", "Section B lower on the Closing Disclosure than the cure held", "RP-2026.4 §4.2", 232.2, 318.4, -86.2, "org-meridian", "open")],
      evidence: [
        { id: "ev-21", kind: "closing_disclosure", label: "Closing Disclosure v1 (synthetic PDF)", by: "org-meridian", at: "2026-12-04T07:30:00Z", status: "processing", pages: null, checksum: "—" }
      ],
      tasks: [],
      proposals: [],
      versions: [{ version: 1, at: "2026-11-14T11:00:00Z", actor: "closer-person", state: "LE_RECEIVED", note: "Loan Estimate v1 applied" }, { version: 2, at: "2026-12-04T07:31:00Z", actor: "system", state: "CD_PROCESSING", note: "Extraction in progress" }],
      audit: [{ seq: 1, at: "2026-11-14T11:00:00Z", actor: "closer-person", action: "loan.created", digest: "7f10…22ab" }, { seq: 2, at: "2026-12-04T07:31:00Z", actor: "system", action: "artifact.received", digest: "d0c3…4be8" }],
      agent: null
    },
    {
      id: "loan-0211",
      ref: "SYN-2026-0211",
      borrower: "T. Brennan",
      property: "5 Marlow Court",
      amount: 189900,
      rate: 6.75,
      term: 360,
      status: "DRAFT",
      readiness: "INCOMPLETE",
      release_allowed: false,
      version: 1,
      updated: "2026-12-04T06:02:00Z",
      cure_held: 0,
      understated_by: 0,
      bucket_excess: 0,
      le: null,
      cd: null,
      findings: [],
      evidence: [],
      tasks: [],
      proposals: [],
      versions: [{ version: 1, at: "2026-12-04T06:02:00Z", actor: "closer-person", state: "DRAFT", note: "Case opened, no Loan Estimate yet" }],
      audit: [{ seq: 1, at: "2026-12-04T06:02:00Z", actor: "closer-person", action: "loan.created", digest: "1c9a…6d40" }],
      agent: null
    },
    {
      id: "loan-0219",
      ref: "SYN-2026-0219",
      borrower: "K. Adeyemi",
      property: "901 Larkspur Bend",
      amount: 1020000,
      rate: 6.125,
      term: 360,
      status: "READY_FOR_EXTERNAL_REVIEW",
      readiness: "READY_FOR_EXTERNAL_REVIEW",
      release_allowed: false,
      version: 5,
      updated: "2026-12-02T16:10:00Z",
      cure_held: 0,
      understated_by: 0,
      bucket_excess: 0,
      le: { issued: "2026-10-09", version: "LE v1", lines: [{ code: "A", label: "Origination charges", amount: 8940.0 }, { code: "B", label: "Services you cannot shop for", amount: 0.0 }] },
      cd: { received: "2026-11-21", version: "CD v1", lines: [{ code: "A", label: "Origination charges", amount: 8940.0 }, { code: "B", label: "Services you cannot shop for", amount: 0.0 }] },
      findings: [],
      evidence: [{ id: "ev-31", kind: "closing_disclosure", label: "Closing Disclosure v1 (synthetic PDF)", by: "org-meridian", at: "2026-11-21T10:00:00Z", status: "parsed", pages: 3, checksum: "55ad…0e19" }],
      tasks: [],
      proposals: [],
      versions: [{ version: 1, at: "2026-10-09T08:00:00Z", actor: "closer-person", state: "LE_RECEIVED", note: "Loan Estimate v1 applied" }, { version: 5, at: "2026-12-02T16:10:00Z", actor: "approver-person", state: "READY_FOR_EXTERNAL_REVIEW", note: "Independent approval recorded" }],
      audit: [{ seq: 1, at: "2026-10-09T08:00:00Z", actor: "closer-person", action: "loan.created", digest: "9e42…1177" }, { seq: 2, at: "2026-12-02T16:10:00Z", actor: "approver-person", action: "proposal.approved", digest: "c41f…8d20" }],
      agent: null
    }
  ];

  const state = {
    scenario: "normal",
    role: "closer",
    session: { principal: "closer-person", name: "Synthetic Closer", expires: Date.now() + 1000 * 60 * 42 },
    loans: clone(LOANS),
    drafts: {}
  };

  const SCENARIOS = [
    ["normal", "Normal"],
    ["empty", "Empty organisation"],
    ["loading", "Slow network"],
    ["session", "Expired session"],
    ["conflict", "Concurrent version conflict"],
    ["stale", "Stale proposal"],
    ["permission", "Permission restriction"],
    ["missing", "Missing evidence"],
    ["processing", "Processing failure"],
    ["unknown", "Agent outcome unknown"],
    ["approve", "Independent approval"]
  ];

  function guard(kind) {
    if (state.scenario === "session") throw new ApiError("SESSION_EXPIRED", "The session expired at 09:41.", "GET /v1/me → 401");
    if (state.scenario === "permission" && kind !== "read") throw new ApiError("FORBIDDEN", "Your role cannot perform this action.", "403 · role " + state.role);
    if (state.scenario === "conflict" && (kind === "write" || kind === "upload")) throw new ApiError("VERSION_CONFLICT", "The loan moved to v4 while you were editing.", "409 · expected_version 3, current 4");
    if (state.scenario === "stale" && kind === "decide") throw new ApiError("PROPOSAL_STALE", "This proposal targets v3, the loan is at v4.", "409 · proposal expected_version 3");
    if (state.scenario === "missing" && kind === "evaluate") throw new ApiError("MISSING_EVIDENCE", "Section B cannot be reconciled without the fee schedule.", "task-1 not submitted");
    if (state.scenario === "processing" && kind === "upload") throw new ApiError("PROCESSING_FAILED", "Extraction failed on page 2.", "artifact ev-21 · retry available");
    if (state.scenario === "unknown" && kind === "agent") throw new ApiError("OUTCOME_UNKNOWN", "The agent invocation outcome is unknown.", "INVOCATION_OUTCOME_UNKNOWN — check the run and the loan before another write");
  }

  async function call(kind, ms, fn) {
    await delay(state.scenario === "loading" ? ms + 1400 : ms);
    guard(kind);
    return fn();
  }

  const loanById = (id) => state.loans.find((l) => l.id === id) || state.loans.find((l) => l.ref === id);

  const api = {
    scenario: () => state.scenario,
    setScenario(name) { state.scenario = name; },
    setRole(role) { state.role = role; state.session.principal = role === "approver" ? "approver-person" : role === "insurance_peer" ? "insurance-person" : role === "auditor" ? "auditor-person" : "closer-person"; },
    role: () => state.role,
    principal: () => state.session.principal,
    sessionExpiry: () => state.session.expires,
    orgs: () => clone(ORGS),
    members: () => clone(MEMBERS),
    scenarios: () => SCENARIOS.map((s) => ({ id: s[0], label: s[1] })),
    async me() {
      return call("read", 160, () => ({
        principal: state.session.principal,
        organisation: { id: "org-meridian", name: "Meridian Origination", tier: "persistent_closing" },
        roles: [state.role],
        capabilities: state.role === "closer" ? ["loan:create", "loan:edit", "artifact:upload", "proposal:create", "task:request"] : state.role === "approver" ? ["proposal:decide", "audit:read", "loan:read"] : state.role === "auditor" ? ["audit:read", "loan:read"] : ["task:submit", "loan:read:assigned"]
      }));
    },
    async dashboard() {
      return call("read", 240, () => {
        const loans = state.scenario === "empty" ? [] : state.loans;
        return {
          counts: {
            total: loans.length,
            blocked: loans.filter((l) => l.readiness === "BLOCKED").length,
            ready: loans.filter((l) => l.readiness === "READY_FOR_EXTERNAL_REVIEW").length,
            reviewing: loans.filter((l) => l.readiness === "IN_REVIEW").length,
            incomplete: loans.filter((l) => l.readiness === "INCOMPLETE").length
          },
          open_findings: loans.reduce((n, l) => n + l.findings.filter((f) => f.status === "open").length, 0),
          awaiting_approval: loans.reduce((n, l) => n + l.proposals.filter((p) => p.status === "awaiting_approval").length, 0),
          events: loans.flatMap((l) => l.audit.map((a) => ({ ...a, ref: l.ref, loan: l.id }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6)
        };
      });
    },
    async listLoans(query) {
      const q = (query && query.q ? query.q : "").toLowerCase();
      const readiness = query && query.readiness ? query.readiness : "";
      return call("read", 220, () => {
        if (state.scenario === "empty") return { items: [], next_cursor: null, total: 0 };
        const items = state.loans.filter((l) => {
          const hit = !q || [l.ref, l.borrower, l.property].some((v) => v.toLowerCase().includes(q));
          return hit && (!readiness || l.readiness === readiness);
        });
        return { items: clone(items), next_cursor: null, total: items.length };
      });
    },
    async loan(id) {
      return call("read", 200, () => {
        const loan = loanById(id);
        if (!loan) throw new ApiError("NOT_FOUND", "No such loan.", "404");
        return clone(loan);
      });
    },
    async createLoan(body) {
      return call("write", 420, () => {
        if (!/^SYN-/.test(body.external_ref || "")) throw new ApiError("VALIDATION", "external_ref must start with SYN-.", "422 · external_ref");
        if (!body.amount || body.amount < 1000) throw new ApiError("VALIDATION", "Loan amount must be at least 1,000.", "422 · amount");
        const loan = {
          id: "loan-" + (2100 + state.loans.length),
          ref: body.external_ref,
          borrower: body.borrower || "Synthetic Borrower",
          property: body.property || "Synthetic Property",
          amount: Number(body.amount),
          rate: Number(body.rate || 6.25),
          term: 360,
          status: "DRAFT",
          readiness: "INCOMPLETE",
          release_allowed: false,
          version: 1,
          updated: new Date().toISOString(),
          cure_held: 0,
          understated_by: 0,
          bucket_excess: 0,
          le: body.amount ? { issued: new Date().toISOString().slice(0, 10), version: "LE v1", lines: [] } : null,
          cd: null,
          findings: [],
          evidence: [],
          tasks: [],
          proposals: [],
          versions: [{ version: 1, at: new Date().toISOString(), actor: state.session.principal, state: "DRAFT", note: "Case opened" }],
          audit: [{ seq: 1, at: new Date().toISOString(), actor: state.session.principal, action: "loan.created", digest: "new…" }],
          agent: null
        };
        state.loans.unshift(loan);
        return clone(loan);
      });
    },
    async patchLoan(id, body, expectedVersion) {
      return call("write", 380, () => {
        const loan = loanById(id);
        if (Number(expectedVersion) !== loan.version) throw new ApiError("VERSION_CONFLICT", "expected_version " + expectedVersion + " does not match current version " + loan.version + ".", "409");
        loan.version += 1;
        Object.assign(loan, body);
        loan.updated = new Date().toISOString();
        loan.audit.push({ seq: loan.audit.length + 1, at: loan.updated, actor: state.session.principal, action: "loan.updated", digest: "u…" });
        loan.versions.push({ version: loan.version, at: loan.updated, actor: state.session.principal, state: loan.status, note: "Terms updated" });
        return clone(loan);
      });
    },
    async uploadClosingDisclosure(id, file) {
      return call("upload", 900, () => {
        const loan = loanById(id);
        if (!loan.le) throw new ApiError("LE_REQUIRED", "Upload a Loan Estimate before the Closing Disclosure.", "422 · le missing");
        const artifact = { id: "ev-" + Math.floor(Math.random() * 900 + 100), kind: "closing_disclosure", label: file.name || "Closing Disclosure.pdf", by: "org-meridian", at: new Date().toISOString(), status: "parsed", pages: 3, checksum: "new…" };
        loan.evidence.unshift(artifact);
        loan.status = "CD_RECEIVED";
        loan.version += 1;
        loan.audit.push({ seq: loan.audit.length + 1, at: artifact.at, actor: state.session.principal, action: "disclosure.parsed", digest: "p…" });
        return { artifact, loan: clone(loan) };
      });
    },
    async evaluation(id) {
      return call("evaluate", 500, () => {
        const loan = loanById(id);
        return {
          id: "eval-" + loan.id,
          loan: loan.id,
          rule_pack: "RP-2026.4",
          computed_at: loan.updated,
          cure_held: loan.cure_held,
          understated_by: loan.understated_by,
          bucket_excess: loan.bucket_excess,
          findings: clone(loan.findings),
          tolerance_bucket: { limit: 615.0, disclosed: 495.0, delta: -120.0 }
        };
      });
    },
    async correctionPreview(id) {
      return call("read", 380, () => {
        const loan = loanById(id);
        return {
          loan: loan.id,
          expected_version: loan.version,
          proposed: [{ label: "Section B services", from: 495.0, to: 615.0, delta: 120.0 }],
          recalculated: { cure_held: 615.0, understated_by: 0.0, release_allowed: false },
          note: "Preview only. release_allowed stays false until independent approval."
        };
      });
    },
    async createProposal(id, body) {
      return call("write", 460, () => {
        const loan = loanById(id);
        if (state.role === "approver") throw new ApiError("FORBIDDEN", "An approver cannot propose the correction they will decide.", "403 · separation of duties");
        const proposal = { id: "prop-" + Math.floor(Math.random() * 90 + 100), version: loan.version + 1, status: "awaiting_approval", proposer: state.session.principal, intent_hash: "sha256:new…", created: new Date().toISOString(), expected_version: loan.version, current_version: loan.version, changes: body.changes || [], amount_delta: 120 };
        loan.proposals.push(proposal);
        loan.version += 1;
        loan.status = "PROPOSAL_OPEN";
        loan.versions.push({ version: loan.version, at: proposal.created, actor: state.session.principal, state: "PROPOSAL_OPEN", note: "Correction proposed" });
        return clone(proposal);
      });
    },
    async decideProposal(pid, decision) {
      return call("decide", 520, () => {
        const loan = state.loans.find((l) => l.proposals.some((p) => p.id === pid));
        const proposal = loan.proposals.find((p) => p.id === pid);
        if (!proposal) throw new ApiError("NOT_FOUND", "No such proposal.", "404");
        if (proposal.proposer === state.session.principal) throw new ApiError("FORBIDDEN", "You proposed this correction; an independent approver must decide it.", "403 · separation of duties");
        if (decision.decision === "approve") {
          proposal.status = "approved";
          loan.status = "READY_FOR_EXTERNAL_REVIEW";
          loan.readiness = "READY_FOR_EXTERNAL_REVIEW";
          loan.release_allowed = false;
          loan.version += 1;
          loan.audit.push({ seq: loan.audit.length + 1, at: new Date().toISOString(), actor: state.session.principal, action: "proposal.approved", digest: "a…" });
          loan.versions.push({ version: loan.version, at: new Date().toISOString(), actor: state.session.principal, state: "READY_FOR_EXTERNAL_REVIEW", note: "Independent approval recorded; release_allowed false" });
        } else {
          proposal.status = "rejected";
          loan.status = "PROPOSAL_REJECTED";
        }
        return { proposal: clone(proposal), loan: clone(loan) };
      });
    },
    async requestTask(id, body) {
      return call("write", 380, () => {
        const loan = loanById(id);
        const task = { id: "task-" + Math.floor(Math.random() * 80 + 100), title: body.title, assignee: body.assignee, state: "open", due: body.due || "2026-12-08", fields: body.fields || [] };
        loan.tasks.push(task);
        return clone(task);
      });
    },
    async submitTask(taskId, body) {
      return call("write", 360, () => {
        const loan = state.loans.find((l) => l.tasks.some((t) => t.id === taskId));
        const task = loan.tasks.find((t) => t.id === taskId);
        task.state = "submitted";
        task.submitted = body;
        return clone(task);
      });
    },
    async audit(id) {
      return call("read", 300, () => clone(loanById(id).audit));
    },
    async verifyAudit(id) {
      return call("read", 520, () => {
        const loan = loanById(id);
        return { loan: loan.id, links: loan.audit.length, intact: true, checked_at: new Date().toISOString(), head: "sha256:" + loan.audit[loan.audit.length - 1].digest };
      });
    },
    async agentRun(id) {
      return call("agent", 700, () => clone(loanById(id).agent || { state: "NONE" }));
    },
    async versions(id) {
      return call("read", 260, () => clone(loanById(id).versions));
    }
  };

  window.V05FX = { api, ApiError, LOANS: clone(LOANS), ORGS: clone(ORGS), MEMBERS: clone(MEMBERS), SCENARIOS };
})();
