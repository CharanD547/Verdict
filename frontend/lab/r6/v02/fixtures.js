// V02 · labelled fixture adapter.
// Shaped after the documented persistent workspace contract
// (docs/PERSISTENT-CLOSING.md, docs/openapi-workspace.json). Nothing here is live:
// every call is a local promise, and the UI states that in a banner.
//
// GET /v1/me · /v1/dashboard · /v1/loans · /v1/loans/{id} · /v1/loans/{id}/audit
// POST /v1/loans · /v1/loans/{id}/artifacts · /v1/loans/{id}/proposals
// POST /v1/proposals/{id}/decisions · /v1/tasks/{id}/submissions · /v1/agent-runs

export class ApiError extends Error {
  constructor(status, code, message, remedy) {
    super(message);
    this.status = status;
    this.code = code;
    this.remedy = remedy;
  }
}

const NOW = "2026-12-04T09:20:00Z";

const ORG = {
  tenant_id: "org-synthetic-closing-office",
  name: "Synthetic Closing Office",
  release_allowed: false,
  members: [
    { id: "closer-person", name: "Synthetic Closer", role: "closer", credential: "active" },
    { id: "approver-person", name: "Synthetic Approver", role: "approver", credential: "active" },
    { id: "insurance-person", name: "Synthetic Insurer", role: "insurance_peer", credential: "active" },
    { id: "auditor-person", name: "Synthetic Auditor", role: "auditor", credential: "active" },
  ],
};

const baseAudit = (ref, extra = []) => [
  { id: "ev-1", at: "2026-12-02T14:02:11Z", actor: "closer-person", kind: "loan.created", detail: `Case ${ref} created with fixed-rate purchase terms.` },
  { id: "ev-2", at: "2026-12-02T14:06:40Z", actor: "closer-person", kind: "artifact.received", detail: "Structured Loan Estimate received and applied." },
  ...extra,
];

function loan0142() {
  return {
    id: "SYN-2026-0142",
    external_ref: "SYN-2026-0142",
    borrower: "A. Okafor",
    property: "18 Calder Row, Unit 3",
    amount: 412000,
    rate: 6.375,
    term_months: 360,
    readiness: "BLOCKED",
    state: "AWAITING_APPROVAL",
    version: 7,
    release_allowed: false,
    updated_at: "2026-12-04T08:41:00Z",
    cure_held: 615.0,
    understated_by: 495.0,
    le: { cure_escrow: 615.0, aggregate_adjustment: 0.0, lender_credits: -1200.0, received_at: "2026-12-02T14:06:40Z" },
    cd: { cure_escrow: 120.0, aggregate_adjustment: 120.0, lender_credits: -1200.0, received_at: "2026-12-04T08:39:12Z" },
    artefacts: [
      { id: "art-le-0142", name: "LE-0142-structured.json", kind: "loan_estimate", status: "applied", bytes: 8412, at: "2026-12-02T14:06:40Z" },
      { id: "art-cd-0142", name: "CD-0142-closing-disclosure.pdf", kind: "closing_disclosure", status: "applied", bytes: 184320, at: "2026-12-04T08:39:12Z" },
    ],
    findings: [
      { id: "F-0142-01", field: "Cure escrow withheld (block B)", rule: "TRID-LE-CD-03 · cure tolerance", le: 615.0, cd: 120.0, delta: -495.0, severity: "blocking", status: "OPEN", note: "The cure the borrower was told to expect is understated by $495.00 in the closing disclosure." },
      { id: "F-0142-02", field: "Aggregate adjustment bucket", rule: "BUCKET-EXCESS-11", le: 0.0, cd: 120.0, delta: 120.0, severity: "notice", status: "OPEN", note: "$120.00 sits outside every disclosed tolerance bucket." },
    ],
    tasks: [
      { id: "TSK-0142-01", assignee: "insurance-person", assignee_role: "insurance_peer", request: "Confirm hazard binder premium applied at closing.", status: "submitted", submitted_at: "2026-12-03T16:10:00Z", evidence: "Binder B-771 · premium $1,240.00" },
      { id: "TSK-0142-02", assignee: "insurance-person", assignee_role: "insurance_peer", request: "Confirm escrow cure amount remitted to the servicer.", status: "requested", submitted_at: null, evidence: null },
    ],
    proposal: {
      id: "PROP-0142-07",
      status: "AWAITING_APPROVAL",
      version: 7,
      intent_hash: "sha256:9f2c41a7be0d5c88c1a0f3e7d24b6c9015aa73e0f18c4d2b6e5a0c39d7b1f482",
      author: "closer-person",
      created_at: "2026-12-04T08:44:20Z",
      correction: { cure_escrow: 615.0, aggregate_adjustment: 0.0 },
      evaluation_id: "EVAL-0142-07",
      summary: "Restore the $615.00 cure and remove the $120.00 bucket excess.",
    },
    evaluation: {
      id: "EVAL-0142-07",
      computed_at: "2026-12-04T08:44:19Z",
      deterministic: true,
      cure_held: 615.0,
      understated_by: 495.0,
      release_allowed: false,
      findings: ["F-0142-01", "F-0142-02"],
    },
    versions: [
      { version: 5, at: "2026-12-02T14:06:40Z", label: "Loan Estimate applied", actor: "closer-person" },
      { version: 6, at: "2026-12-04T08:39:12Z", label: "Closing Disclosure applied", actor: "closer-person" },
      { version: 7, at: "2026-12-04T08:44:20Z", label: "Correction proposal drafted", actor: "closer-person" },
    ],
    audit: baseAudit("SYN-2026-0142", [
      { id: "ev-3", at: "2026-12-04T08:39:12Z", actor: "closer-person", kind: "closing_disclosure.applied", detail: "CD parsed; 2 findings raised against the Loan Estimate." },
      { id: "ev-4", at: "2026-12-04T08:44:20Z", actor: "closer-person", kind: "proposal.created", detail: "Proposal PROP-0142-07 pinned to version 7 with intent hash." },
      { id: "ev-5", at: "2026-12-04T09:02:00Z", actor: "system", kind: "agent.run.completed", detail: "Bounded investigation run produced explanation only; no write." },
    ]),
    agent: {
      run_id: "RUN-0142-03",
      status: "COMPLETED",
      capabilities: ["read_loan", "read_evidence", "explain_findings", "request_evidence"],
      steps: [
        { step: 1, task: "read_loan", result: "version 7 · readiness BLOCKED" },
        { step: 2, task: "read_evidence", result: "LE and CD applied; 2 artefacts" },
        { step: 3, task: "explain_findings", result: "F-0142-01 is a cure shortfall of $495.00" },
      ],
      inference: "none · capability handlers only",
    },
  };
}

function loan0188() {
  return {
    id: "SYN-2026-0188", external_ref: "SYN-2026-0188", borrower: "M. Lindqvist", property: "4 Harper Yard",
    amount: 268500, rate: 6.125, term_months: 360, readiness: "READY_FOR_EXTERNAL_REVIEW", state: "READY_FOR_EXTERNAL_REVIEW",
    version: 4, release_allowed: false, updated_at: "2026-12-03T11:10:00Z", cure_held: 1240.0, understated_by: 0.0,
    le: { cure_escrow: 1240.0, aggregate_adjustment: 0.0, lender_credits: -800.0, received_at: "2026-12-01T10:00:00Z" },
    cd: { cure_escrow: 1240.0, aggregate_adjustment: 0.0, lender_credits: -800.0, received_at: "2026-12-03T10:58:00Z" },
    artefacts: [
      { id: "art-le-0188", name: "LE-0188-structured.json", kind: "loan_estimate", status: "applied", bytes: 7920, at: "2026-12-01T10:00:00Z" },
      { id: "art-cd-0188", name: "CD-0188-closing-disclosure.json", kind: "closing_disclosure", status: "applied", bytes: 66120, at: "2026-12-03T10:58:00Z" },
    ],
    findings: [], tasks: [],
    proposal: { id: "PROP-0188-04", status: "APPROVED", version: 4, intent_hash: "sha256:4c1d9ab0e6f27d3c58b1a4f0d92e6c8137ab5d0f92c4e6b18a3f7c2d5e9b0a14", author: "closer-person", created_at: "2026-12-03T11:02:00Z", correction: {}, evaluation_id: "EVAL-0188-04", summary: "No correction required; verified clean." },
    evaluation: { id: "EVAL-0188-04", computed_at: "2026-12-03T11:04:00Z", deterministic: true, cure_held: 1240.0, understated_by: 0.0, release_allowed: false, findings: [] },
    versions: [
      { version: 3, at: "2026-12-01T10:00:00Z", label: "Loan Estimate applied", actor: "closer-person" },
      { version: 4, at: "2026-12-03T11:02:00Z", label: "Independent approval recorded", actor: "approver-person" },
    ],
    audit: baseAudit("SYN-2026-0188", [
      { id: "ev-3", at: "2026-12-03T10:58:00Z", actor: "closer-person", kind: "closing_disclosure.applied", detail: "CD parsed; no findings." },
      { id: "ev-4", at: "2026-12-03T11:09:00Z", actor: "approver-person", kind: "proposal.approved", detail: "Approved by a different principal than the proposer." },
    ]),
    agent: { run_id: null, status: "NOT_STARTED", capabilities: [], steps: [], inference: "none" },
  };
}

function loan0203() {
  return {
    id: "SYN-2026-0203", external_ref: "SYN-2026-0203", borrower: "R. Castellanos", property: "902 Wells Bend",
    amount: 735000, rate: 6.5, term_months: 360, readiness: "IN_REVIEW", state: "PROCESSING", version: 3, release_allowed: false,
    updated_at: "2026-12-04T07:58:00Z", cure_held: 318.4, understated_by: 86.2,
    le: { cure_escrow: 318.4, aggregate_adjustment: 0.0, lender_credits: -2400.0, received_at: "2026-12-03T09:12:00Z" },
    cd: { cure_escrow: 232.2, aggregate_adjustment: 0.0, lender_credits: -2400.0, received_at: null },
    artefacts: [
      { id: "art-le-0203", name: "LE-0203-structured.json", kind: "loan_estimate", status: "applied", bytes: 8104, at: "2026-12-03T09:12:00Z" },
      { id: "art-cd-0203", name: "CD-0203-closing-disclosure.pdf", kind: "closing_disclosure", status: "processing", bytes: 201984, at: "2026-12-04T07:58:00Z" },
    ],
    findings: [
      { id: "F-0203-01", field: "Cure escrow withheld (block B)", rule: "TRID-LE-CD-03 · cure tolerance", le: 318.4, cd: 232.2, delta: -86.2, severity: "blocking", status: "PENDING", note: "Provisional: extraction is still running, figures may move." },
    ],
    tasks: [],
    proposal: null,
    evaluation: { id: "EVAL-0203-02", computed_at: "2026-12-04T07:58:30Z", deterministic: true, cure_held: 318.4, understated_by: 86.2, release_allowed: false, findings: ["F-0203-01"] },
    versions: [{ version: 3, at: "2026-12-04T07:58:00Z", label: "Closing Disclosure received, processing", actor: "closer-person" }],
    audit: baseAudit("SYN-2026-0203", [
      { id: "ev-3", at: "2026-12-04T07:58:00Z", actor: "closer-person", kind: "artifact.received", detail: "CD received; extraction job queued." },
      { id: "ev-4", at: "2026-12-04T07:58:30Z", actor: "system", kind: "evaluation.provisional", detail: "Provisional findings written while extraction runs." },
    ]),
    agent: { run_id: null, status: "NOT_STARTED", capabilities: [], steps: [], inference: "none" },
  };
}

function loan0211() {
  return {
    id: "SYN-2026-0211", external_ref: "SYN-2026-0211", borrower: "T. Brennan", property: "77 Ash Gate",
    amount: 189900, rate: 6.75, term_months: 360, readiness: "INCOMPLETE", state: "DRAFT", version: 1, release_allowed: false,
    updated_at: "2026-12-04T06:20:00Z", cure_held: 0, understated_by: 0,
    le: null, cd: null, artefacts: [], findings: [], tasks: [], proposal: null,
    evaluation: null,
    versions: [{ version: 1, at: "2026-12-04T06:20:00Z", label: "Draft created", actor: "closer-person" }],
    audit: [{ id: "ev-1", at: "2026-12-04T06:20:00Z", actor: "closer-person", kind: "loan.created", detail: "Draft case created; no documents yet." }],
    agent: { run_id: null, status: "NOT_STARTED", capabilities: [], steps: [], inference: "none" },
  };
}

const seed = () => ({ loans: [loan0142(), loan0188(), loan0203(), loan0211()], org: structuredClone(ORG) });

export function createAdapter() {
  const state = seed();
  // Fault switches the UI can flip to exercise real states.
  window.__v02Simulate = {
    sessionExpired: false,
    conflict: false,
    processingFailure: false,
    agentUnknown: false,
    emptyPortfolio: false,
    staleProposal: false,
  };
  const wait = (min = 160, max = 380) => new Promise((resolve) => setTimeout(resolve, min + Math.random() * (max - min)));
  const sim = () => window.__v02Simulate;

  function guard() {
    if (sim().sessionExpired) {
      throw new ApiError(401, "session_expired", "The operator session has expired. No request was applied.", "Sign in again with the same operator credential.");
    }
  }

  return {
    org: () => structuredClone(state.org),
    loans: () => (sim().emptyPortfolio ? [] : structuredClone(state.loans)),
    async getMe() {
      await wait(); guard();
      return { principal_id: "closer-person", role: "closer", org: structuredClone(state.org), release_allowed: false };
    },
    async getDashboard() {
      await wait(); guard();
      const loans = sim().emptyPortfolio ? [] : state.loans;
      return {
        loans_total: loans.length,
        blocked: loans.filter((loan) => loan.readiness === "BLOCKED").length,
        ready: loans.filter((loan) => loan.readiness === "READY_FOR_EXTERNAL_REVIEW").length,
        in_review: loans.filter((loan) => loan.readiness === "IN_REVIEW").length,
        cure_held: loans.reduce((sum, loan) => sum + loan.cure_held, 0),
        findings_open: loans.reduce((sum, loan) => sum + loan.findings.filter((f) => f.status !== "RESOLVED").length, 0),
        queue: loans.filter((loan) => loan.readiness !== "READY_FOR_EXTERNAL_REVIEW").map((loan) => ({ id: loan.id, borrower: loan.borrower, readiness: loan.readiness, amount: loan.amount, update: loan.updated_at })),
        recent: state.loans.flatMap((loan) => loan.audit.slice(-1).map((event) => ({ ...event, loan: loan.id }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5),
        release_allowed: false,
      };
    },
    async listLoans({ q = "", readiness = "ALL", cursor = 0, pageSize = 3 } = {}) {
      await wait(); guard();
      const all = (sim().emptyPortfolio ? [] : state.loans).filter((loan) => {
        const matches = q.trim() === "" || `${loan.external_ref} ${loan.borrower} ${loan.property}`.toLowerCase().includes(q.toLowerCase());
        return matches && (readiness === "ALL" || loan.readiness === readiness);
      });
      const start = Number(cursor) || 0;
      return { items: structuredClone(all.slice(start, start + pageSize)), total: all.length, next_cursor: start + pageSize < all.length ? start + pageSize : null };
    },
    async getLoan(id) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "No case with that reference in this organisation.", "Return to the portfolio and search again.");
      return structuredClone(loan);
    },
    async createLoan(body) {
      await wait(); guard();
      if (!/^SYN-/.test(body.external_ref)) throw new ApiError(422, "validation", "external_ref must start with SYN- (synthetic workspace).", "Prefix the reference, e.g. SYN-2026-0220.");
      if (!(body.amount > 0)) throw new ApiError(422, "validation", "Loan amount must be greater than zero.", "Enter the note amount.");
      const loan = {
        ...loan0211(), id: body.external_ref, external_ref: body.external_ref, borrower: body.borrower,
        amount: Number(body.amount), readiness: "INCOMPLETE", version: 1,
        audit: [{ id: "ev-new", at: NOW, actor: "closer-person", kind: "loan.created", detail: `Case ${body.external_ref} created via the intake form.` }],
      };
      state.loans.unshift(loan);
      return { loan: structuredClone(loan), receipt: { idempotency_key: body.idempotency_key, replayed: false } };
    },
    async patchLoan(id, body, expectedVersion) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      if (Number(expectedVersion) !== loan.version) throw new ApiError(409, "version_conflict", `Expected version ${expectedVersion}, case is at ${loan.version}.`, "Reload the case and re-apply the edit.");
      Object.assign(loan, body, { version: loan.version + 1 });
      return { loan: structuredClone(loan) };
    },
    async uploadClosingDisclosure(id, file) {
      await wait(320, 460); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      if (!loan.le) throw new ApiError(409, "loan_estimate_required", "A Loan Estimate must be applied before a Closing Disclosure.", "Upload the Loan Estimate first.");
      if (!/\.(json|pdf)$/i.test(file.name)) throw new ApiError(415, "unsupported_media", "Only the restricted JSON or PDF Closing Disclosure formats are accepted.", "Convert the file and retry.");
      if (sim().processingFailure) throw new ApiError(502, "extraction_failed", "Extraction failed after receiving the document; nothing was applied.", "Retry the upload, or request the document again from the counterparty.");
      loan.cd = { ...(loan.cd || { cure_escrow: 0, aggregate_adjustment: 0, lender_credits: 0 }), received_at: NOW };
      loan.artefacts.push({ id: `art-cd-${Date.now()}`, name: file.name, kind: "closing_disclosure", status: "applied", bytes: file.size || 10240, at: NOW });
      loan.state = "IN_REVIEW";
      loan.version += 1;
      loan.audit.push({ id: `ev-${Date.now()}`, at: NOW, actor: "closer-person", kind: "closing_disclosure.applied", detail: `${file.name} applied; findings recomputed.` });
      return { artifact: structuredClone(loan.artefacts.at(-1)), version: loan.version };
    },
    async getEvaluation(id) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan?.evaluation) throw new ApiError(404, "no_evaluation", "No evaluation exists for this case yet.", "Apply a Closing Disclosure first.");
      return structuredClone(loan.evaluation);
    },
    async getCorrectionPreview(id) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      return {
        loan_id: loan.id, version: loan.version, findings_closed: loan.findings.length,
        cure_restored: loan.cure_held, understated_by_after: 0, release_allowed: false,
        preview_hash: "sha256:preview-" + loan.version,
      };
    },
    async createProposal(id, body) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      if (sim().conflict || Number(body.expected_version) !== loan.version) {
        throw new ApiError(409, "version_conflict", `The case moved to version ${loan.version + 1} while you were editing (pinned to ${body.expected_version}).`, "Reload the case and redraft the proposal against the current version.");
      }
      if (body.author_role === "approver") throw new ApiError(403, "separation_of_duties", "An approver cannot author a correction proposal.", "Ask a closer to draft the proposal; approve it with a different principal.");
      const proposal = {
        id: `PROP-${loan.id.slice(-4)}-${loan.version + 1}`, status: "AWAITING_APPROVAL", version: loan.version,
        intent_hash: "sha256:" + Math.random().toString(16).slice(2).padEnd(48, "0").slice(0, 48),
        author: "closer-person", created_at: NOW, correction: body.correction || {}, evaluation_id: `EVAL-${loan.id.slice(-4)}-${loan.version}`,
        summary: `Restore ${loan.cure_held.toFixed(2)} cure and clear the bucket excess.`,
      };
      if (sim().staleProposal) proposal.version = Math.max(1, loan.version - 1);
      loan.proposal = proposal;
      loan.audit.push({ id: `ev-${Date.now()}`, at: NOW, actor: "closer-person", kind: "proposal.created", detail: `Proposal ${proposal.id} pinned to version ${proposal.version}.` });
      return { proposal: structuredClone(proposal) };
    },
    async decideProposal(pid, body) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === pid.loanId || entry.proposal?.id === pid);
      if (!loan?.proposal) throw new ApiError(404, "not_found", "No proposal with that identifier.", "Reload the case.");
      if (body.decision === "approve" && body.decided_by === loan.proposal.author) {
        throw new ApiError(403, "separation_of_duties", "The proposer cannot approve their own correction.", "Ask a second principal with the approver role to decide.");
      }
      if (Number(body.expected_version) !== loan.version) throw new ApiError(409, "version_conflict", `Proposal is pinned to version ${loan.proposal.version}; the case is at ${loan.version}.`, "Re-evaluate the case and draft a fresh proposal.");
      loan.proposal.status = body.decision === "approve" ? "APPROVED" : "REJECTED";
      loan.readiness = body.decision === "approve" ? "READY_FOR_EXTERNAL_REVIEW" : "BLOCKED";
      loan.version += 1;
      loan.audit.push({ id: `ev-${Date.now()}`, at: NOW, actor: body.decided_by || "approver-person", kind: `proposal.${body.decision}d`, detail: `${loan.proposal.id} ${body.decision === "approve" ? "approved" : "rejected"} by an independent principal. release_allowed remains false.` });
      return { proposal: structuredClone(loan.proposal), readiness: loan.readiness, release_allowed: false };
    },
    async requestTask(id, body) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      const task = { id: `TSK-${Date.now()}`, assignee: body.assignee, assignee_role: body.assignee_role, request: body.request, status: "requested", submitted_at: null, evidence: null };
      loan.tasks.push(task);
      return { task: structuredClone(task) };
    },
    async submitTask(taskId, body) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.tasks.some((task) => task.id === taskId));
      const task = loan?.tasks.find((entry) => entry.id === taskId);
      if (!task) throw new ApiError(404, "not_found", "No assigned task with that identifier.", "Reload the counterparty queue.");
      task.status = "submitted";
      task.submitted_at = NOW;
      task.evidence = body.evidence;
      return { task: structuredClone(task) };
    },
    async getAudit(id) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      return { events: structuredClone(loan.audit), chain_version: 1 };
    },
    async verifyAudit(id) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      const tampered = loan.audit.some((event) => event.kind === "TAMPERED");
      return { verified: !tampered, events: loan.audit.length, chain_version: 1, first_broken_event: tampered ? loan.audit.find((event) => event.kind === "TAMPERED").id : null, release_allowed: false };
    },
    async getVersions(id) {
      await wait(); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      return { versions: structuredClone(loan.versions) };
    },
    async startAgentRun(id) {
      await wait(360, 460); guard();
      const loan = state.loans.find((entry) => entry.id === id);
      if (!loan) throw new ApiError(404, "not_found", "Case not found.", "Reload the portfolio.");
      if (sim().agentUnknown) {
        const error = new ApiError(504, "INVOCATION_OUTCOME_UNKNOWN", "The run ended without a definitive outcome. A write may or may not have been applied.", "Inspect the run, then the case's tasks, proposals and audit receipts before authorizing another write.");
        error.run = { run_id: "RUN-" + id.slice(-4) + "-04", status: "INVOCATION_OUTCOME_UNKNOWN", capabilities: ["read_loan", "read_evidence"], steps: [{ step: 1, task: "read_loan", result: "completed" }, { step: 2, task: "explain_findings", result: "no response" }] };
        throw error;
      }
      loan.agent = {
        run_id: "RUN-" + id.slice(-4) + "-05", status: "COMPLETED",
        capabilities: ["read_loan", "read_evidence", "explain_findings", "request_evidence"],
        steps: [
          { step: 1, task: "read_loan", result: `version ${loan.version} · readiness ${loan.readiness}` },
          { step: 2, task: "read_evidence", result: `${loan.artefacts.length} artefacts inspected` },
          { step: 3, task: "explain_findings", result: loan.findings.length ? `${loan.findings.length} findings explained; no write performed` : "no findings; nothing to explain" },
        ],
        inference: "none · capability handlers only",
      };
      loan.audit.push({ id: `ev-${Date.now()}`, at: NOW, actor: "agent-run", kind: "agent.run.completed", detail: `${loan.agent.run_id} completed with read-only capabilities.` });
      return { run: structuredClone(loan.agent) };
    },
    // Used by the audit screen to demonstrate tamper detection without touching data.
    tamper(id) {
      const loan = state.loans.find((entry) => entry.id === id);
      loan.audit.splice(1, 0, { id: "ev-tamper", at: NOW, actor: "unknown", kind: "TAMPERED", detail: "Event inserted outside the receipt chain." });
    },
    reset: () => { Object.assign(state, seed()); },
  };
}
