/* V03 fixture adapter.
 *
 * Shaped like the documented persistent-workspace contract
 * (docs/openapi-workspace.json, docs/PERSISTENT-CLOSING.md). Nothing here talks to
 * a network: every method resolves from memory after a short delay, and the UI
 * labels the whole workspace "Fixture data · not connected to a live backend".
 * release_allowed is false for every loan, always.
 */

const DELAY = { min: 140, max: 340 };

export class ApiError extends Error {
  constructor(status, code, detail) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail || null;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const latency = () => wait(DELAY.min + Math.random() * (DELAY.max - DELAY.min));
const clone = (value) => JSON.parse(JSON.stringify(value));
const money = (n) => Number(n).toFixed(2);

function hash(seed) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const text = String(seed);
  for (let i = 0; i < text.length; i += 1) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 = (Math.imul(h2 ^ text.charCodeAt(i), 2654435761) >>> 0);
  }
  return (h1.toString(16) + h2.toString(16)).padEnd(16, "0").slice(0, 16);
}

const ORG = { id: "org_syn_01", name: "Synthetic Closing Office", kind: "closing_office", created_at: "2026-11-02T09:00:00Z" };

const MEMBERS = [
  { principal_id: "closer-person", name: "Dana Reyes", role: "closer", email: "closer@synthetic.test", status: "active", last_seen: "2026-12-03T16:40:00Z" },
  { principal_id: "approver-person", name: "Iris Bell", role: "approver", email: "approver@synthetic.test", status: "active", last_seen: "2026-12-03T15:02:00Z" },
  { principal_id: "insurance-person", name: "Owen Pike", role: "insurance_peer", email: "peer@synthetic.test", status: "active", last_seen: "2026-12-02T11:18:00Z" },
  { principal_id: "auditor-person", name: "Sana Ford", role: "auditor", email: "auditor@synthetic.test", status: "invited", last_seen: null },
];

const ME = {
  principal_id: "closer-person",
  name: "Dana Reyes",
  role: "closer",
  email: "closer@synthetic.test",
  org: ORG,
  capabilities: ["loan:read", "loan:write", "artifact:write", "evaluation:run", "proposal:draft", "task:request", "audit:read"],
  session: { expires_at: "2026-12-03T18:00:00Z", issued_at: "2026-12-03T16:00:00Z" },
};

const FINDING = (id, label, rule, held, disclosed, category) => ({
  id, label, rule, category,
  held: Number(held), disclosed: Number(disclosed),
  delta: Number((held - disclosed).toFixed(2)),
  severity: Math.abs(held - disclosed) >= 100 ? "high" : Math.abs(held - disclosed) > 0 ? "medium" : "none",
});

const AUDIT = (ref, rows) => {
  let prev = "genesis";
  return rows.map((row, index) => {
    const entry = { seq: index + 1, at: row.at, actor: row.actor, action: row.action, detail: row.detail, prev_hash: prev };
    entry.hash = hash(ref + entry.seq + entry.action + entry.at);
    prev = entry.hash;
    return entry;
  });
};

function baseLoan(overrides) {
  return {
    loan_id: overrides.loan_id,
    external_ref: overrides.external_ref,
    borrower_name: overrides.borrower_name,
    property: overrides.property,
    amount: overrides.amount,
    rate: overrides.rate,
    term_months: 360,
    version: overrides.version,
    readiness: overrides.readiness,
    release_allowed: false,
    updated_at: overrides.updated_at,
    stage: overrides.stage,
    ...overrides,
  };
}

const L0142 = baseLoan({
  loan_id: "loan_0142",
  external_ref: "SYN-2026-0142",
  borrower_name: "A. Okafor",
  property: "14 Rye Lane, Unit 3 · synthetic",
  amount: 412000,
  rate: 6.375,
  version: 4,
  readiness: "BLOCKED",
  stage: "proposal_awaiting_approval",
  updated_at: "2026-12-03T16:12:00Z",
  le: { version: 1, received: "2026-11-18T10:04:00Z", totals: { a: 2140.0, b: 980.0, c: 1310.0, escrow_cure: 615.0, total: 5045.0 } },
  cd: { version: 2, received: "2026-12-02T14:22:00Z", totals: { a: 2140.0, b: 980.0, c: 1310.0, escrow_cure: 495.0, total: 4925.0 } },
  findings: [
    FINDING("f_142_1", "Escrow cure at closing", "TRID-LE-CD-CURE", 615.0, 495.0, "escrow"),
    FINDING("f_142_2", "Aggregate closing costs", "TRID-TOLERANCE-10", 5045.0, 4925.0, "tolerance"),
    FINDING("f_142_3", "Recording fee allocation", "RULE-RECORDING-SPLIT", 84.0, 84.0, "fees"),
  ],
  artifacts: [
    { artifact_id: "art_142_le", kind: "loan_estimate", filename: "LE-okafor-v1.json", status: "parsed", received: "2026-11-18T10:04:00Z", pages: 3, bytes: 18244 },
    { artifact_id: "art_142_cd", kind: "closing_disclosure", filename: "CD-okafor-v2.pdf", status: "parsed", received: "2026-12-02T14:22:00Z", pages: 5, bytes: 96412 },
    { artifact_id: "art_142_ins", kind: "evidence", filename: "insurance-binder-extract.json", status: "parsed", received: "2026-12-03T09:12:00Z", pages: 1, bytes: 3120 },
  ],
  tasks: [
    { task_id: "task_142_1", kind: "counterparty_evidence", assignee: "Owen Pike", assignee_role: "insurance_peer", fields: ["hazard_binder_verified", "flood_zone"], status: "submitted", requested_at: "2026-12-03T08:40:00Z", submitted_at: "2026-12-03T09:12:00Z", submission: { hazard_binder_verified: true, flood_zone: "X" } },
    { task_id: "task_142_2", kind: "counterparty_evidence", assignee: "Owen Pike", assignee_role: "insurance_peer", fields: ["escrow_credit_confirmation"], status: "open", requested_at: "2026-12-03T16:14:00Z", submitted_at: null, submission: null },
  ],
  proposals: [
    { proposal_id: "prop_142_1", version: 3, expected_version: 4, status: "awaiting_approval", proposed_by: "closer-person", created_at: "2026-12-03T16:12:00Z", intent_hash: hash("prop_142_1"), summary: "Apply $120.00 bucket excess to escrow cure; re-state CD cure at $615.00", correction: { escrow_cure: 615.0, disclosed: 495.0, delta: 120.0 } },
  ],
  versions: [
    { version: 1, at: "2026-11-18T10:04:00Z", actor: "closer-person", note: "Loan created, Loan Estimate recorded" },
    { version: 2, at: "2026-11-24T12:31:00Z", actor: "closer-person", note: "Terms updated after rate lock" },
    { version: 3, at: "2026-12-02T14:22:00Z", actor: "closer-person", note: "Closing Disclosure received and parsed" },
    { version: 4, at: "2026-12-03T16:12:00Z", actor: "closer-person", note: "Correction proposal drafted against v4" },
  ],
  audit: AUDIT("SYN-2026-0142", [
    { at: "2026-11-18T10:04:00Z", actor: "Dana Reyes", action: "loan.created", detail: "SYN-2026-0142 · $412,000.00" },
    { at: "2026-11-18T10:05:00Z", actor: "Dana Reyes", action: "loan_estimate.recorded", detail: "LE v1 · cure $615.00" },
    { at: "2026-12-02T14:22:00Z", actor: "Dana Reyes", action: "artifact.received", detail: "CD-okafor-v2.pdf · parsed" },
    { at: "2026-12-02T14:23:00Z", actor: "system", action: "evaluation.completed", detail: "3 findings · $120.00 delta" },
    { at: "2026-12-03T09:12:00Z", actor: "Owen Pike", action: "task.submitted", detail: "hazard binder verified · flood zone X" },
    { at: "2026-12-03T16:12:00Z", actor: "Dana Reyes", action: "proposal.drafted", detail: "prop_142_1 · intent " + hash("prop_142_1").slice(0, 8) },
  ]),
});

const L0188 = baseLoan({
  loan_id: "loan_0188",
  external_ref: "SYN-2026-0188",
  borrower_name: "M. Lindqvist",
  property: "88 Alder Row · synthetic",
  amount: 268500,
  rate: 6.125,
  version: 6,
  readiness: "READY_FOR_EXTERNAL_REVIEW",
  stage: "approved_for_external_review",
  updated_at: "2026-12-03T11:04:00Z",
  le: { version: 1, received: "2026-11-20T09:10:00Z", totals: { a: 1880.0, b: 640.0, c: 900.0, escrow_cure: 1240.0, total: 4660.0 } },
  cd: { version: 2, received: "2026-11-28T13:02:00Z", totals: { a: 1880.0, b: 640.0, c: 900.0, escrow_cure: 1240.0, total: 4660.0 } },
  findings: [FINDING("f_188_1", "Escrow cure at closing", "TRID-LE-CD-CURE", 1240.0, 1240.0, "escrow")],
  artifacts: [
    { artifact_id: "art_188_le", kind: "loan_estimate", filename: "LE-lindqvist-v1.json", status: "parsed", received: "2026-11-20T09:10:00Z", pages: 3, bytes: 17110 },
    { artifact_id: "art_188_cd", kind: "closing_disclosure", filename: "CD-lindqvist-v2.json", status: "parsed", received: "2026-11-28T13:02:00Z", pages: 4, bytes: 22880 },
  ],
  tasks: [],
  proposals: [
    { proposal_id: "prop_188_1", version: 5, expected_version: 6, status: "approved", proposed_by: "closer-person", decided_by: "approver-person", created_at: "2026-12-02T10:00:00Z", decided_at: "2026-12-03T11:04:00Z", intent_hash: hash("prop_188_1"), summary: "Confirm $0.00 variance and release for external review", correction: { escrow_cure: 1240.0, disclosed: 1240.0, delta: 0 } },
  ],
  versions: [
    { version: 4, at: "2026-11-20T09:10:00Z", actor: "closer-person", note: "Loan created with Loan Estimate" },
    { version: 5, at: "2026-11-28T13:02:00Z", actor: "closer-person", note: "Closing Disclosure parsed · no variance" },
    { version: 6, at: "2026-12-03T11:04:00Z", actor: "Iris Bell", note: "Approved for external review by independent approver" },
  ],
  audit: AUDIT("SYN-2026-0188", [
    { at: "2026-11-20T09:10:00Z", actor: "Dana Reyes", action: "loan.created", detail: "SYN-2026-0188 · $268,500.00" },
    { at: "2026-11-28T13:02:00Z", actor: "Dana Reyes", action: "artifact.received", detail: "CD-lindqvist-v2.json · parsed" },
    { at: "2026-12-02T10:00:00Z", actor: "Dana Reyes", action: "proposal.drafted", detail: "prop_188_1 · $0.00 variance" },
    { at: "2026-12-03T11:04:00Z", actor: "Iris Bell", action: "proposal.approved", detail: "READY_FOR_EXTERNAL_REVIEW · release_allowed false" },
  ]),
});

const L0203 = baseLoan({
  loan_id: "loan_0203",
  external_ref: "SYN-2026-0203",
  borrower_name: "R. Castellanos",
  property: "2200 Quarry Bend · synthetic",
  amount: 735000,
  rate: 6.5,
  version: 2,
  readiness: "IN_REVIEW",
  stage: "cd_processing",
  updated_at: "2026-12-03T15:48:00Z",
  le: { version: 1, received: "2026-11-25T08:30:00Z", totals: { a: 3320.0, b: 1490.0, c: 2010.0, escrow_cure: 318.4, total: 7138.4 } },
  cd: null,
  findings: [],
  artifacts: [
    { artifact_id: "art_203_le", kind: "loan_estimate", filename: "LE-castellanos-v1.json", status: "parsed", received: "2026-11-25T08:30:00Z", pages: 3, bytes: 20112 },
    { artifact_id: "art_203_cd", kind: "closing_disclosure", filename: "CD-castellanos-v1.pdf", status: "processing", received: "2026-12-03T15:48:00Z", pages: 0, bytes: 118402 },
  ],
  tasks: [],
  proposals: [],
  versions: [
    { version: 1, at: "2026-11-25T08:30:00Z", actor: "closer-person", note: "Loan created with Loan Estimate" },
    { version: 2, at: "2026-12-03T15:48:00Z", actor: "closer-person", note: "Closing Disclosure uploaded · processing" },
  ],
  audit: AUDIT("SYN-2026-0203", [
    { at: "2026-11-25T08:30:00Z", actor: "Dana Reyes", action: "loan.created", detail: "SYN-2026-0203 · $735,000.00" },
    { at: "2026-12-03T15:48:00Z", actor: "Dana Reyes", action: "artifact.received", detail: "CD-castellanos-v1.pdf · processing" },
  ]),
});

const L0211 = baseLoan({
  loan_id: "loan_0211",
  external_ref: "SYN-2026-0211",
  borrower_name: "T. Brennan",
  property: "5 Marlowe Court · synthetic",
  amount: 189900,
  rate: 6.25,
  version: 1,
  readiness: "INCOMPLETE",
  stage: "draft",
  updated_at: "2026-12-03T09:02:00Z",
  le: null,
  cd: null,
  findings: [],
  artifacts: [],
  tasks: [],
  proposals: [],
  versions: [{ version: 1, at: "2026-12-03T09:02:00Z", actor: "closer-person", note: "Loan created · no Loan Estimate recorded" }],
  audit: AUDIT("SYN-2026-0211", [
    { at: "2026-12-03T09:02:00Z", actor: "Dana Reyes", action: "loan.created", detail: "SYN-2026-0211 · $189,900.00" },
  ]),
});

function seed() {
  return {
    org: ORG,
    me: ME,
    members: MEMBERS,
    loans: [L0142, L0188, L0203, L0211],
    agentRuns: [
      {
        run_id: "run_0142_a",
        loan_id: "loan_0142",
        agent_kind: "investigator",
        objective: "Explain the $120.00 escrow cure variance and request missing counterparty evidence",
        status: "running",
        capabilities: ["loan:read", "evidence:read", "task:request"],
        max_steps: 6,
        steps: [
          { seq: 1, at: "2026-12-03T16:20:04Z", action: "evidence.read", detail: "CD-okafor-v2.pdf · escrow section" },
          { seq: 2, at: "2026-12-03T16:20:11Z", action: "evaluation.read", detail: "3 findings · $120.00 delta" },
          { seq: 3, at: "2026-12-03T16:20:19Z", action: "task.requested", detail: "escrow_credit_confirmation → Owen Pike" },
        ],
        outcome: null,
      },
      {
        run_id: "run_0188_b",
        loan_id: "loan_0188",
        agent_kind: "investigator",
        objective: "Confirm no variance before external review",
        status: "completed",
        capabilities: ["loan:read", "evidence:read"],
        max_steps: 4,
        steps: [
          { seq: 1, at: "2026-12-02T09:58:02Z", action: "evidence.read", detail: "LE v1 and CD v2 compared" },
          { seq: 2, at: "2026-12-02T09:58:09Z", action: "evaluation.read", detail: "$0.00 variance" },
        ],
        outcome: "completed",
      },
    ],
    tampered: false,
    sessionExpired: false,
    emptyPortfolio: false,
    failures: { upload: false, processing: false },
  };
}

export function createAdapter(options = {}) {
  const state = seed();
  if (options.emptyPortfolio) state.emptyPortfolio = true;

  const requireSession = () => {
    if (state.sessionExpired) throw new ApiError(401, "session_expired", "The session credential has expired. Sign in again to continue.");
  };
  const requireRole = (roles) => {
    if (!roles.includes(state.me.role)) {
      throw new ApiError(403, "permission_denied", `Role ${state.me.role} may not perform this action. Ask an approver or the organisation owner.`);
    }
  };
  const loanById = (id) => {
    const loan = state.loans.find((l) => l.loan_id === id || l.external_ref === id);
    if (!loan) throw new ApiError(404, "loan_not_found", "No loan matches that reference in this organisation.");
    return loan;
  };

  return {
    /* --- introspection the UI uses to label the fixture boundary --- */
    isFixture: true,
    async setRole(role) {
      if (!MEMBERS.some((m) => m.role === role)) throw new ApiError(400, "unknown_role", "No member holds that role.");
      state.me = { ...state.me, role, capabilities: role === "approver"
        ? ["loan:read", "audit:read", "proposal:decide"]
        : role === "insurance_peer" ? ["task:submit"] : role === "auditor" ? ["loan:read", "audit:read"] : ME.capabilities };
      await latency();
      return clone(state.me);
    },
    currentRole: () => state.me.role,
    expiryState: () => ({ expired: state.sessionExpired, emptyPortfolio: state.emptyPortfolio, failures: { ...state.failures } }),
    expireSession() { state.sessionExpired = true; },
    restoreSession() { state.sessionExpired = false; },
    setEmptyPortfolio(value) { state.emptyPortfolio = Boolean(value); },
    setFailure(kind, value) { state.failures[kind] = Boolean(value); },
    tamperAudit() { state.tampered = true; },

    async getMe() {
      await latency();
      requireSession();
      return clone({ ...state.me, org: state.org });
    },

    async getDashboard() {
      await latency();
      requireSession();
      const loans = state.loans;
      return clone({
        totals: {
          loans: state.emptyPortfolio ? 0 : loans.length,
          blocked: state.emptyPortfolio ? 0 : loans.filter((l) => l.readiness === "BLOCKED").length,
          ready: state.emptyPortfolio ? 0 : loans.filter((l) => l.readiness === "READY_FOR_EXTERNAL_REVIEW").length,
          in_review: state.emptyPortfolio ? 0 : loans.filter((l) => l.readiness === "IN_REVIEW").length,
          open_findings: state.emptyPortfolio ? 0 : loans.reduce((n, l) => n + l.findings.filter((f) => f.delta !== 0).length, 0),
          /* A loan's variance is its largest unreconciled difference, not the sum of
             restatements: the aggregate-tolerance finding restates the escrow one. */
          exposure: state.emptyPortfolio ? 0 : loans.reduce((n, l) => {
            const deltas = l.findings.map((f) => f.delta);
            return n + (deltas.length ? Math.max(0, ...deltas) : 0);
          }, 0),
        },
        queue: state.emptyPortfolio ? [] : loans.filter((l) => l.readiness !== "READY_FOR_EXTERNAL_REVIEW").map((l) => ({ loan_id: l.loan_id, external_ref: l.external_ref, borrower_name: l.borrower_name, readiness: l.readiness, stage: l.stage, updated_at: l.updated_at })),
        recent: state.emptyPortfolio ? [] : state.loans.flatMap((l) => l.audit.map((a) => ({ ...a, external_ref: l.external_ref, loan_id: l.loan_id }))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 6),
      });
    },

    async listLoans({ q = "", readiness = "all", cursor = 0, pageSize = 3 } = {}) {
      await latency();
      requireSession();
      if (state.emptyPortfolio) return clone({ items: [], total: 0, next_cursor: null });
      const needle = q.trim().toLowerCase();
      let items = state.loans.filter((l) => (readiness === "all" ? true : l.readiness === readiness));
      if (needle) {
        items = items.filter((l) => [l.external_ref, l.borrower_name, l.loan_id].join(" ").toLowerCase().includes(needle));
      }
      const total = items.length;
      const slice = items.slice(Number(cursor), Number(cursor) + pageSize);
      return clone({ items: slice, total, next_cursor: Number(cursor) + pageSize < total ? Number(cursor) + pageSize : null });
    },

    async getLoan(id) {
      await latency();
      requireSession();
      const loan = loanById(id);
      const proposal = loan.proposals[loan.proposals.length - 1] || null;
      return clone({ ...loan, latest_proposal: proposal, release_allowed: false });
    },

    async createLoan(body) {
      await latency();
      requireSession();
      requireRole(["closer"]);
      if (!String(body.external_ref || "").startsWith("SYN-")) {
        throw new ApiError(422, "external_ref_prefix", "external_ref must start with SYN- for synthetic cases.");
      }
      if (state.loans.some((l) => l.external_ref === body.external_ref)) {
        throw new ApiError(409, "duplicate_ref", "A loan with that external reference already exists in this organisation.");
      }
      if (!body.amount || body.amount <= 0) throw new ApiError(422, "amount_required", "Loan amount must be greater than zero.");
      const created = baseLoan({
        loan_id: "loan_" + Date.now().toString(36),
        external_ref: body.external_ref,
        borrower_name: body.borrower_name || "Unnamed borrower",
        property: body.property || "Synthetic property",
        amount: Number(body.amount),
        rate: Number(body.rate || 6.25),
        version: 1,
        readiness: "INCOMPLETE",
        stage: "draft",
        updated_at: new Date().toISOString(),
        le: body.loan_estimate || null,
        cd: null,
        findings: [],
        artifacts: [],
        tasks: [],
        proposals: [],
        versions: [{ version: 1, at: new Date().toISOString(), actor: "closer-person", note: "Loan created" }],
        audit: [],
      });
      state.loans.unshift(created);
      return clone(created);
    },

    async patchLoan(id, body, expectedVersion) {
      await latency();
      requireSession();
      requireRole(["closer"]);
      const loan = loanById(id);
      if (Number(expectedVersion) !== loan.version) {
        throw new ApiError(409, "version_conflict", `This loan moved to v${loan.version} after you opened it. Reload the latest version before saving.`);
      }
      loan.version += 1;
      Object.assign(loan, body, { version: loan.version, updated_at: new Date().toISOString() });
      loan.versions.push({ version: loan.version, at: loan.updated_at, actor: "Dana Reyes", note: "Loan Estimate edited" });
      return clone(loan);
    },

    async uploadClosingDisclosure(id, file) {
      await latency();
      requireSession();
      requireRole(["closer"]);
      const loan = loanById(id);
      if (!loan.le) throw new ApiError(422, "loan_estimate_required", "Record a Loan Estimate before uploading a Closing Disclosure.");
      if (state.failures.upload) throw new ApiError(502, "artifact_ingest_failed", "The document store rejected the upload. Retry, or export the evidence and attach it again.");
      const artifact = {
        artifact_id: "art_" + Date.now().toString(36),
        kind: "closing_disclosure",
        filename: file?.name || "CD-upload.pdf",
        status: state.failures.processing ? "failed" : "parsed",
        received: new Date().toISOString(),
        pages: state.failures.processing ? 0 : 5,
        bytes: file?.size || 88422,
      };
      loan.artifacts.push(artifact);
      loan.version += 1;
      if (artifact.status === "failed") {
        loan.stage = "cd_processing_failed";
        loan.readiness = "IN_REVIEW";
      } else {
        loan.cd = { version: 1, received: artifact.received, totals: loan.le.totals };
        loan.stage = "cd_received";
        loan.readiness = "IN_REVIEW";
      }
      return clone({ artifact, loan_version: loan.version });
    },

    async getEvaluation(id) {
      await latency();
      requireSession();
      const loan = loanById(id);
      if (!loan.cd) throw new ApiError(409, "no_closing_disclosure", "No Closing Disclosure has been applied yet, so there is nothing to evaluate.");
      return clone({ loan_id: loan.loan_id, version: loan.version, findings: loan.findings, total_delta: loan.findings.reduce((n, f) => n + f.delta, 0), evaluated_at: loan.updated_at });
    },

    async getCorrectionPreview(id) {
      await latency();
      requireSession();
      const loan = loanById(id);
      if (!loan.findings.length) throw new ApiError(409, "no_findings", "This loan has no findings to correct.");
      const delta = loan.findings.reduce((n, f) => n + f.delta, 0);
      const corrected = (loan.cd?.totals?.escrow_cure ?? loan.le?.totals?.escrow_cure ?? 0) + delta;
      return clone({ loan_id: loan.loan_id, base_version: loan.version, delta, corrected_escrow_cure: Number(corrected.toFixed(2)), rules: loan.findings.map((f) => f.rule) });
    },

    async createProposal(id, body) {
      await latency();
      requireSession();
      requireRole(["closer"]);
      const loan = loanById(id);
      if (Number(body.expected_version) !== loan.version) {
        throw new ApiError(409, "stale_proposal", `The proposal was drafted against v${body.expected_version} but the loan is now v${loan.version}. Rebase the correction on the current version.`);
      }
      const proposal = {
        proposal_id: "prop_" + Date.now().toString(36),
        version: loan.version,
        expected_version: body.expected_version,
        status: "awaiting_approval",
        proposed_by: "closer-person",
        created_at: new Date().toISOString(),
        intent_hash: hash("prop" + loan.loan_id + loan.version + Date.now()),
        summary: body.summary || "Correction proposal",
        correction: body.correction || {},
      };
      loan.proposals.push(proposal);
      loan.stage = "proposal_awaiting_approval";
      loan.readiness = "BLOCKED";
      return clone(proposal);
    },

    async decideProposal(pid, body) {
      await latency();
      requireSession();
      requireRole(["approver"]);
      const loan = state.loans.find((l) => l.proposals.some((p) => p.proposal_id === pid));
      const proposal = loan?.proposals.find((p) => p.proposal_id === pid);
      if (!proposal) throw new ApiError(404, "proposal_not_found", "That proposal is not in this organisation.");
      if (proposal.proposed_by === "closer-person" && state.me.role === "closer") {
        throw new ApiError(403, "separation_of_duties", "The proposer cannot approve their own correction.");
      }
      if (proposal.status !== "awaiting_approval") {
        throw new ApiError(409, "proposal_not_open", `This proposal is already ${proposal.status}.`);
      }
      if (body.intent_hash && body.intent_hash !== proposal.intent_hash) {
        throw new ApiError(409, "intent_mismatch", "The intent hash no longer matches the stored proposal. Reload before deciding.");
      }
      proposal.status = body.decision === "approve" ? "approved" : "rejected";
      proposal.decided_by = "approver-person";
      proposal.decided_at = new Date().toISOString();
      if (body.decision === "approve") {
        loan.readiness = "READY_FOR_EXTERNAL_REVIEW";
        loan.stage = "approved_for_external_review";
        loan.version += 1;
      } else {
        loan.stage = "proposal_rejected";
        loan.readiness = "BLOCKED";
      }
      return clone({ proposal, loan_version: loan.version, readiness: loan.readiness, release_allowed: false });
    },

    async requestTask(id, body) {
      await latency();
      requireSession();
      requireRole(["closer"]);
      const loan = loanById(id);
      if (!body.fields?.length) throw new ApiError(422, "fields_required", "Name at least one evidence field to request.");
      const task = { task_id: "task_" + Date.now().toString(36), kind: "counterparty_evidence", assignee: body.assignee || "Owen Pike", assignee_role: "insurance_peer", fields: body.fields, status: "open", requested_at: new Date().toISOString(), submitted_at: null, submission: null };
      loan.tasks.push(task);
      return clone(task);
    },

    async submitTask(taskId, body) {
      await latency();
      requireSession();
      requireRole(["insurance_peer", "closer", "approver"]);
      const loan = state.loans.find((l) => l.tasks.some((t) => t.task_id === taskId));
      const task = loan?.tasks.find((t) => t.task_id === taskId);
      if (!task) throw new ApiError(404, "task_not_found", "That evidence request is not in this organisation.");
      task.status = "submitted";
      task.submitted_at = new Date().toISOString();
      task.submission = body;
      return clone(task);
    },

    async getAudit(id) {
      await latency();
      requireSession();
      const loan = loanById(id);
      const entries = clone(loan.audit);
      if (state.tampered && entries[2]) entries[2].detail += " · altered";
      return clone({ loan_id: loan.loan_id, entries, chain_head: entries[entries.length - 1]?.hash || null });
    },

    async verifyAudit(id) {
      await latency();
      requireSession();
      const loan = loanById(id);
      const entries = clone(loan.audit);
      if (state.tampered && entries[2]) {
        entries[2].detail += " · altered";
        return clone({ ok: false, checked: entries.length, broken_at: 3, detail: "Entry 3 no longer hashes to entry 2's head. The record was altered after receipt." });
      }
      return clone({ ok: true, checked: entries.length, broken_at: null, detail: "All entries hash to their predecessor; the chain head matches the stored receipt." });
    },

    async getVersions(id) {
      await latency();
      requireSession();
      return clone(loanById(id).versions);
    },

    async getAgentRuns(id) {
      await latency();
      requireSession();
      return clone(state.agentRuns.filter((r) => !id || r.loan_id === id));
    },

    async cancelAgentRun(runId) {
      await latency();
      requireSession();
      const run = state.agentRuns.find((r) => r.run_id === runId);
      if (!run) throw new ApiError(404, "run_not_found", "That agent run is not in this organisation.");
      run.status = "cancelled";
      run.outcome = "cancelled";
      return clone(run);
    },

    async startAgentRun(id) {
      await latency();
      requireSession();
      const loan = loanById(id);
      const run = { run_id: "run_" + Date.now().toString(36), loan_id: loan.loan_id, agent_kind: "investigator", objective: "Investigate variance and list missing evidence", status: "running", capabilities: ["loan:read", "evidence:read"], max_steps: 6, steps: [{ seq: 1, at: new Date().toISOString(), action: "evidence.read", detail: "CD and LE opened" }], outcome: null };
      state.agentRuns.push(run);
      return clone(run);
    },

    /* Invocation outcome is deliberately unknowable: the UI must not retry a write. */
    async simulateUnknownOutcome(runId) {
      await latency();
      requireSession();
      const run = state.agentRuns.find((r) => r.run_id === runId);
      if (!run) throw new ApiError(404, "run_not_found", "That agent run is not in this organisation.");
      run.status = "outcome_unknown";
      run.outcome = "INVOCATION_OUTCOME_UNKNOWN";
      run.error = "The invocation timed out after the request left the gateway. The task or proposal may already exist.";
      return clone(run);
    },

    async getOrg() {
      await latency();
      requireSession();
      return clone({ org: state.org, members: state.members });
    },
  };
}

export const fmt = {
  money: (n) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  compact: (n) => "$" + Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 }),
  date: (iso) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"),
  shortHash: (h) => (h ? h.slice(0, 8) : "—"),
  money,
};
