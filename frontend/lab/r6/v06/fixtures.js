/* V06 · fixtures.js — the only data source.
 *
 * Labelled fixture adapter. Shapes follow docs/PERSISTENT-CLOSING.md and the
 * workspace OpenAPI (GET /v1/me, /v1/dashboard, /v1/loans, /v1/loans/{id},
 * /v1/loans/{id}/audit[/verify], /v1/proposals/{id}/decisions, …).
 * Nothing here performs network I/O and nothing here is a live backend.
 */

const ORG = {
  id: "org_syn_closing",
  tenant_id: "tnt_syn_01",
  name: "Synthetic Closing Office",
  initialized_at: "2026-11-02T09:14:00Z",
  environment: "local · synthetic",
};

const MEMBERS = [
  { principal_id: "closer-person", name: "Synthetic Closer", role: "closer", status: "active", enrolled_at: "2026-11-02T09:20:00Z" },
  { principal_id: "approver-person", name: "Synthetic Approver", role: "approver", status: "active", enrolled_at: "2026-11-02T09:21:00Z" },
  { principal_id: "auditor-person", name: "Synthetic Auditor", role: "auditor", status: "active", enrolled_at: "2026-11-02T09:22:00Z" },
  { principal_id: "insurance-person", name: "Northline Mutual (synthetic)", role: "insurance_peer", status: "active", enrolled_at: "2026-11-02T09:24:00Z" },
];

const hash = (seed) => {
  let value = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    value ^= seed.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(16).padStart(8, "0").repeat(4).slice(0, 24);
};

const chain = (events) => {
  let previous = "000000000000000000000000";
  return events.map((event, index) => {
    const body = `${previous}|${event.action}|${event.actor}|${event.at}|${event.object}`;
    const next = hash(body);
    const entry = { ...event, seq: index + 1, prev: previous, hash: next };
    previous = next;
    return entry;
  });
};

const L1_AUDIT = chain([
  { at: "2026-11-24T14:02:11Z", actor: "closer-person", action: "loan.created", object: "SYN-2026-0142 · $412,000" },
  { at: "2026-11-24T14:06:40Z", actor: "closer-person", action: "loan_estimate.received", object: "LE v3" },
  { at: "2026-11-30T09:18:02Z", actor: "closer-person", action: "closing_disclosure.received", object: "CD v2" },
  { at: "2026-11-30T09:18:07Z", actor: "worker", action: "evaluation.completed", object: "eval_0142_3 · 2 findings" },
  { at: "2026-12-01T11:41:55Z", actor: "insurance-person", action: "task.submitted", object: "task_018 · declarations page" },
  { at: "2026-12-02T08:05:19Z", actor: "closer-person", action: "proposal.created", object: "prop_0142_2 · intent 8c41…" },
]);

const L2_AUDIT = chain([
  { at: "2026-11-18T10:00:00Z", actor: "closer-person", action: "loan.created", object: "SYN-2026-0188 · $268,500" },
  { at: "2026-11-19T16:22:00Z", actor: "closer-person", action: "closing_disclosure.received", object: "CD v1" },
  { at: "2026-11-19T16:22:04Z", actor: "worker", action: "evaluation.completed", object: "eval_0188_1 · 0 findings" },
  { at: "2026-11-20T09:12:00Z", actor: "approver-person", action: "readiness.confirmed", object: "READY_FOR_EXTERNAL_REVIEW" },
]);

const LOANS = [
  {
    id: "loan_0142",
    external_ref: "SYN-2026-0142",
    borrower: "A. Okafor",
    property: "14 Wren Court, Columbus, OH 43206",
    amount: 412000,
    terms: { product: "30-year fixed", rate: 6.375, term_months: 360, monthly_pi: 2571.44, escrow_monthly: 341.67 },
    status: "REVIEW_READY",
    readiness: "BLOCKED",
    release_allowed: false,
    version: 3,
    updated_at: "2026-12-02T08:05:19Z",
    owner: "closer-person",
    documents: {
      le: { received_at: "2026-11-24T14:06:40Z", label: "LE v3", status: "parsed", artefact: "art_le_0142_3" },
      cd: { received_at: "2026-11-30T09:18:02Z", label: "CD v2", status: "parsed", artefact: "art_cd_0142_2" },
    },
    evaluation: {
      id: "eval_0142_3",
      run_at: "2026-11-30T09:18:07Z",
      cure_held: 615.0,
      understated: 495.0,
      bucket_excess: 120.0,
      tolerance: "10% aggregate",
      findings: [
        {
          code: "ESC-01",
          title: "Property tax escrow understated",
          detail: "The Closing Disclosure monthly escrow for county tax is below the Loan Estimate by the amount architecture shown. The cure is held, not released.",
          le_amount: 302.08,
          cd_amount: 343.33,
          delta: 495.0,
          basis: "annual tax $3,625.00 → $4,120.00",
          rule: "12 CFR 1026.19(e)(3)(i) · good faith",
          severity: "high",
        },
        {
          code: "AGG-04",
          title: "Aggregate escrow adjustment exceeds the 10% bucket",
          detail: "The aggregate increase across escrow items is outside the 10% tolerance and is tracked as bucket excess pending cure.",
          le_amount: 0,
          cd_amount: 120.0,
          delta: 120.0,
          basis: "aggregate $4,120.00 vs $3,625.00",
          rule: "12 CFR 1026.19(e)(3)(ii) · aggregate tolerance",
          severity: "medium",
        },
      ],
    },
    proposals: [
      {
        id: "prop_0142_2",
        state: "AWAITING_APPROVAL",
        expected_version: 3,
        created_by: "closer-person",
        created_at: "2026-12-02T08:05:19Z",
        intent_hash: "sha256:8c41d9a0b7f2e615",
        correction: { escrow_monthly: 341.67, cure_amount: 615.0, note: "Hold $615.00 cure; correct escrow to $341.67 and resubmit CD v3." },
        preview: { cure_after: 0, findings_after: 0, readiness_after: "READY_FOR_EXTERNAL_REVIEW", release_allowed: false },
        decided_by: null,
        decided_at: null,
      },
    ],
    tasks: [
      {
        id: "task_018",
        title: "Insurance binder — declarations page",
        detail: "Requested the current declarations page from the insurance counterparty.",
        assignee: "insurance-person",
        state: "SUBMITTED",
        requested_at: "2026-12-01T09:02:00Z",
        submitted_at: "2026-12-01T11:41:55Z",
        fields: { carrier: "Northline Mutual", policy: "NM-4471-882", coverage: "HO-3 dwelling $412,000" },
      },
    ],
    versions: [
      { version: 1, label: "LE v1", at: "2026-11-24T14:06:40Z", state: "superseded" },
      { version: 2, label: "CD v2", at: "2026-11-30T09:18:02Z", state: "HELD" },
      { version: 3, label: "REVIEW_READY", at: "2026-12-02T08:05:19Z", state: "current" },
    ],
    audit: L1_AUDIT,
  },
  {
    id: "loan_0188",
    external_ref: "SYN-2026-0188",
    borrower: "M. Lindqvist",
    property: "908 Alder Street, Unit 3B, Seattle, WA 98104",
    amount: 268500,
    terms: { product: "15-year fixed", rate: 5.875, term_months: 180, monthly_pi: 2249.18, escrow_monthly: 214.4 },
    status: "READY_FOR_EXTERNAL_REVIEW",
    readiness: "READY_FOR_EXTERNAL_REVIEW",
    release_allowed: false,
    version: 1,
    updated_at: "2026-11-20T09:12:00Z",
    owner: "closer-person",
    documents: {
      le: { received_at: "2026-11-14T10:02:00Z", label: "LE v1", status: "parsed", artefact: "art_le_0188_1" },
      cd: { received_at: "2026-11-19T16:22:00Z", label: "CD v1", status: "parsed", artefact: "art_cd_0188_1" },
    },
    evaluation: { id: "eval_0188_1", run_at: "2026-11-19T16:22:04Z", cure_held: 0, understated: 0, bucket_excess: 0, tolerance: "10% aggregate", findings: [] },
    proposals: [],
    tasks: [],
    versions: [
      { version: 1, label: "CD v1", at: "2026-11-19T16:22:00Z", state: "current" },
    ],
    audit: L2_AUDIT,
  },
  {
    id: "loan_0203",
    external_ref: "SYN-2026-0203",
    borrower: "R. Castellanos",
    property: "77 Kestrel Bend, Austin, TX 78701",
    amount: 735000,
    terms: { product: "30-year fixed", rate: 6.625, term_months: 360, monthly_pi: 4707.62, escrow_monthly: 618.2 },
    status: "IN_REVIEW",
    readiness: "IN_REVIEW",
    release_allowed: false,
    version: 2,
    updated_at: "2026-12-03T07:40:00Z",
    owner: "closer-person",
    documents: {
      le: { received_at: "2026-11-26T12:10:00Z", label: "LE v2", status: "parsed", artefact: "art_le_0203_2" },
      cd: { received_at: "2026-12-03T07:39:00Z", label: "CD v1", status: "processing", artefact: "art_cd_0203_1" },
    },
    evaluation: {
      id: "eval_0203_2",
      run_at: "2026-12-03T07:39:30Z",
      cure_held: 318.4,
      understated: 86.2,
      bucket_excess: 232.2,
      tolerance: "10% aggregate",
      findings: [
        {
          code: "ESC-07",
          title: "Hazard insurance escrow understated",
          detail: "Twelve-month hazard premium rose after the Loan Estimate; the difference is below the good-faith threshold but is tracked.",
          le_amount: 142.5,
          cd_amount: 149.68,
          delta: 86.2,
          basis: "annual hazard $1,710.00 → $1,796.20",
          rule: "12 CFR 1026.19(e)(3)(i) · good faith",
          severity: "medium",
        },
        {
          code: "AGG-02",
          title: "Aggregate bucket excess carried forward",
          detail: "Bucket excess is held pending the corrected Closing Disclosure.",
          le_amount: 0,
          cd_amount: 232.2,
          delta: 232.2,
          basis: "aggregate $7,418.40 vs $7,100.00",
          rule: "12 CFR 1026.19(e)(3)(ii) · aggregate tolerance",
          severity: "medium",
        },
      ],
    },
    proposals: [],
    tasks: [
      {
        id: "task_021",
        title: "Flood certification — panel number",
        detail: "Awaiting the flood determination from the vendor counterparty.",
        assignee: "insurance-person",
        state: "REQUESTED",
        requested_at: "2026-12-03T07:42:00Z",
        submitted_at: null,
        fields: {},
      },
    ],
    versions: [
      { version: 1, label: "LE v2", at: "2026-11-26T12:10:00Z", state: "superseded" },
      { version: 2, label: "CD v1 · processing", at: "2026-12-03T07:39:00Z", state: "current" },
    ],
    audit: chain([
      { at: "2026-11-26T12:05:00Z", actor: "closer-person", action: "loan.created", object: "SYN-2026-0203 · $735,000" },
      { at: "2026-11-26T12:10:00Z", actor: "closer-person", action: "loan_estimate.received", object: "LE v2" },
      { at: "2026-12-03T07:39:00Z", actor: "closer-person", action: "closing_disclosure.received", object: "CD v1" },
      { at: "2026-12-03T07:42:00Z", actor: "closer-person", action: "task.requested", object: "task_021 · flood certification" },
    ]),
  },
  {
    id: "loan_0211",
    external_ref: "SYN-2026-0211",
    borrower: "T. Brennan",
    property: "5 Marlow Lane, Portland, ME 04101",
    amount: 189900,
    terms: { product: "30-year fixed", rate: 6.5, term_months: 360, monthly_pi: 1200.55, escrow_monthly: 0 },
    status: "DRAFT",
    readiness: "INCOMPLETE",
    release_allowed: false,
    version: 1,
    updated_at: "2026-12-03T15:12:00Z",
    owner: "closer-person",
    documents: {},
    evaluation: null,
    proposals: [],
    tasks: [],
    versions: [{ version: 1, label: "DRAFT", at: "2026-12-03T15:12:00Z", state: "current" }],
    audit: chain([{ at: "2026-12-03T15:12:00Z", actor: "closer-person", action: "loan.created", object: "SYN-2026-0211 · $189,900" }]),
  },
];

const clone = (value) => JSON.parse(JSON.stringify(value));

export function createAdapter(options = {}) {
  const state = {
    org: clone(ORG),
    members: clone(MEMBERS),
    loans: clone(LOANS),
    role: options.role || "closer",
    emptyOrg: false,
    expired: false,
    tampered: false,
    versionBump: 0,
    log: [],
  };

  const wait = (min = 170, max = 380) =>
    new Promise((resolve) => window.setTimeout(resolve, min + Math.random() * (max - min)));

  const fail = (status, code, message, detail) => {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    error.detail = detail || null;
    return error;
  };

  const requireSession = () => {
    if (state.expired) {
      throw fail(401, "SESSION_EXPIRED", "Your session expired. Re-authenticate to continue.", "The bearer token is no longer accepted by the workspace.");
    }
  };

  const me = () => {
    const member = state.members.find((item) => item.role === state.role) || state.members[0];
    return {
      principal_id: member.principal_id,
      name: member.name,
      role: member.role,
      org: state.emptyOrg ? { ...state.org, name: "New Organisation (uninitialised)" } : state.org,
      capabilities: [
        "loans:read",
        "loans:write",
        ...(member.role === "closer" ? ["proposals:write", "artifacts:write", "tasks:write"] : []),
        ...(member.role === "approver" ? ["decisions:write", "audit:verify"] : []),
        ...(member.role === "auditor" ? ["audit:verify"] : []),
        ...(member.role === "insurance_peer" ? ["tasks:submit"] : []),
      ],
      session: { expires_at: "2026-12-04T18:00:00Z", state: state.expired ? "expired" : "active" },
    };
  };

  const visibleLoans = () => {
    if (state.emptyOrg) return [];
    if (state.role === "insurance_peer") {
      return state.loans.filter((loan) => loan.tasks.some((task) => task.assignee === "insurance-person"));
    }
    return state.loans;
  };

  const findLoan = (id) => {
    const loan = visibleLoans().find((item) => item.id === id || item.external_ref === id);
    if (!loan) throw fail(404, "LOAN_NOT_FOUND", "That loan is not visible to this principal.", "Check the reference, or switch principal in Settings.");
    return loan;
  };

  const pushAudit = (loan, action, object) => {
    const last = loan.audit[loan.audit.length - 1];
    const at = new Date().toISOString();
    const body = `${last ? last.hash : "0".repeat(24)}|${action}|${me().principal_id}|${at}|${object}`;
    loan.audit.push({
      seq: loan.audit.length + 1,
      at,
      actor: me().principal_id,
      action,
      object,
      prev: last ? last.hash : "0".repeat(24),
      hash: hash(body),
    });
  };

  return {
    /** fixture controls used by the State lab, never by production code */
    _state: state,
    setRole(role) {
      state.role = role;
    },
    setEmptyOrg(value) {
      state.emptyOrg = Boolean(value);
    },
    expireSession(value = true) {
      state.expired = Boolean(value);
    },
    bumpVersion(loanId) {
      const loan = findLoan(loanId);
      loan.version += 1;
      loan.updated_at = new Date().toISOString();
      state.versionBump += 1;
      pushAudit(loan, "loan.version.bumped", `v${loan.version} (concurrent edit)`);
    },
    tamper(loanId) {
      const loan = findLoan(loanId);
      state.tampered = !state.tampered;
      if (state.tampered) loan.audit[2] = { ...loan.audit[2], actor: "unknown-actor" };
    },
    lastLatency: () => 220,

    async getMe() {
      await wait(120, 220);
      requireSession();
      return me();
    },

    async getDashboard() {
      await wait();
      requireSession();
      const loans = visibleLoans();
      const blocked = loans.filter((loan) => loan.readiness === "BLOCKED");
      const ready = loans.filter((loan) => loan.readiness === "READY_FOR_EXTERNAL_REVIEW");
      const cure = loans.reduce((sum, loan) => sum + (loan.evaluation?.cure_held || 0), 0);
      return {
        organisation: me().org,
        counts: { total: loans.length, blocked: blocked.length, ready: ready.length, in_review: loans.filter((l) => l.readiness === "IN_REVIEW").length },
        cure_held: Number(cure.toFixed(2)),
        release_allowed: false,
        queue: loans
          .filter((loan) => loan.readiness !== "READY_FOR_EXTERNAL_REVIEW")
          .map((loan) => ({ id: loan.id, external_ref: loan.external_ref, borrower: loan.borrower, readiness: loan.readiness, amount: loan.amount })),
        recent: loans
          .flatMap((loan) => loan.audit.slice(-2).map((event) => ({ ...event, loan_id: loan.id, external_ref: loan.external_ref })))
          .sort((a, b) => (a.at < b.at ? 1 : -1))
          .slice(0, 6),
      };
    },

    async listLoans({ q = "", readiness = "ALL", sort = "updated", page = 1, pageSize = 3 } = {}) {
      await wait();
      requireSession();
      let rows = visibleLoans().slice();
      if (q.trim()) {
        const needle = q.trim().toLowerCase();
        rows = rows.filter((loan) =>
          [loan.external_ref, loan.borrower, loan.property].join(" ").toLowerCase().includes(needle));
      }
      if (readiness !== "ALL") rows = rows.filter((loan) => loan.readiness === readiness);
      rows.sort((a, b) => {
        if (sort === "amount") return b.amount - a.amount;
        if (sort === "borrower") return a.borrower.localeCompare(b.borrower);
        return a.updated_at < b.updated_at ? 1 : -1;
      });
      const total = rows.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      const current = Math.min(page, pages);
      return {
        items: rows.slice((current - 1) * pageSize, current * pageSize).map((loan) => ({
          id: loan.id, external_ref: loan.external_ref, borrower: loan.borrower, amount: loan.amount,
          readiness: loan.readiness, updated_at: loan.updated_at, cure_held: loan.evaluation?.cure_held || 0,
          findings: loan.evaluation?.findings.length || 0,
        })),
        page: current, pages, total, pageSize, empty: total === 0,
      };
    },

    async getLoan(id) {
      await wait();
      requireSession();
      return clone(findLoan(id));
    },

    async createLoan(body) {
      await wait(280, 460);
      requireSession();
      if (!/^SYN-/.test(body.external_ref || "")) {
        throw fail(422, "VALIDATION", "external_ref must start with SYN-", "The workspace only admits synthetic references.");
      }
      if (visibleLoans().some((loan) => loan.external_ref === body.external_ref)) {
        throw fail(409, "DUPLICATE_REFERENCE", "That case reference already exists.", "Use a new synthetic reference.");
      }
      const id = `loan_${Math.floor(1000 + Math.random() * 8999)}`;
      const loan = {
        id,
        external_ref: body.external_ref,
        borrower: body.borrower,
        property: body.property || "Synthetic address",
        amount: Number(body.amount),
        terms: { product: "30-year fixed", rate: Number(body.rate || 6.5), term_months: 360, monthly_pi: 0, escrow_monthly: 0 },
        status: "DRAFT",
        readiness: "INCOMPLETE",
        release_allowed: false,
        version: 1,
        updated_at: new Date().toISOString(),
        owner: me().principal_id,
        documents: {},
        evaluation: null,
        proposals: [],
        tasks: [],
        versions: [{ version: 1, label: "DRAFT", at: new Date().toISOString(), state: "current" }],
        audit: chain([{ at: new Date().toISOString(), actor: me().principal_id, action: "loan.created", object: `${body.external_ref} · $${Number(body.amount).toLocaleString("en-US")}` }]),
      };
      state.loans.unshift(loan);
      return { id, external_ref: loan.external_ref, version: 1, idempotency_key: `idem_${Math.random().toString(36).slice(2, 10)}` };
    },

    async patchLoan(id, body, expectedVersion) {
      await wait();
      requireSession();
      const loan = findLoan(id);
      if (Number(expectedVersion) !== loan.version) {
        throw fail(409, "VERSION_CONFLICT", "The loan changed while you were editing.", `Expected version ${expectedVersion}, current version ${loan.version}. Reload and reapply your edit.`);
      }
      Object.assign(loan, body);
      loan.version += 1;
      loan.updated_at = new Date().toISOString();
      pushAudit(loan, "loan.updated", `v${loan.version}`);
      return clone(loan);
    },

    async uploadClosingDisclosure(id, file) {
      await wait(320, 520);
      requireSession();
      const loan = findLoan(id);
      if (!loan.documents.le) {
        throw fail(412, "LE_REQUIRED", "A Loan Estimate must be on file before a Closing Disclosure.", "Enter the Loan Estimate first; the contract rejects CD intake without it.");
      }
      if (!/\.(pdf|json)$/i.test(file.name)) {
        throw fail(415, "UNSUPPORTED_DOCUMENT", "This file could not be parsed.", "Only the restricted synthetic JSON and PDF Closing Disclosure formats are accepted. Nothing was stored.");
      }
      loan.documents.cd = { received_at: new Date().toISOString(), label: file.name, status: "parsed", artefact: `art_${Math.random().toString(36).slice(2, 8)}` };
      loan.version += 1;
      pushAudit(loan, "closing_disclosure.received", file.name);
      return { artifact_id: loan.documents.cd.artefact, status: "parsed", version: loan.version };
    },

    async getEvaluation(id) {
      await wait();
      requireSession();
      return clone(findLoan(id).evaluation);
    },

    async getCorrectionPreview(id) {
      await wait();
      requireSession();
      const loan = findLoan(id);
      const cure = loan.evaluation?.cure_held || 0;
      return {
        loan_id: loan.id,
        version: loan.version,
        before: { readiness: loan.readiness, cure_held: cure, findings: loan.evaluation?.findings.length || 0 },
        after: { readiness: "READY_FOR_EXTERNAL_REVIEW", cure_held: 0, findings: 0 },
        release_allowed: false,
        note: "Preview only. Approval by a second principal is required before readiness changes.",
      };
    },

    async createProposal(id, body) {
      await wait(260, 420);
      requireSession();
      const loan = findLoan(id);
      if (me().role !== "closer") throw fail(403, "ROLE_FORBIDDEN", "Only a closer may draft a correction proposal.", "Switch principal to Synthetic Closer.");
      if (Number(body.expected_version) !== loan.version) {
        throw fail(409, "STALE_PROPOSAL", "This proposal was drafted against an older version.", `Version ${body.expected_version} is behind the current version ${loan.version}. Reopen the editor from the latest version.`);
      }
      const proposal = {
        id: `prop_${loan.id.slice(-4)}_${loan.proposals.length + 1}`,
        state: "AWAITING_APPROVAL",
        expected_version: loan.version,
        created_by: me().principal_id,
        created_at: new Date().toISOString(),
        intent_hash: `sha256:${hash(JSON.stringify(body)).slice(0, 16)}`,
        correction: body.correction,
        preview: { cure_after: 0, findings_after: 0, readiness_after: "READY_FOR_EXTERNAL_REVIEW", release_allowed: false },
        decided_by: null,
        decided_at: null,
      };
      loan.proposals.unshift(proposal);
      loan.status = "REVIEW_READY";
      pushAudit(loan, "proposal.created", `${proposal.id} · intent ${proposal.intent_hash.slice(-8)}`);
      return clone(proposal);
    },

    async decideProposal(proposalId, body) {
      await wait(300, 500);
      requireSession();
      if (me().role !== "approver") throw fail(403, "ROLE_FORBIDDEN", "Only an independent approver may decide a proposal.", "The proposer cannot approve their own correction.");
      const loan = state.loans.find((item) => item.proposals.some((proposal) => proposal.id === proposalId));
      const proposal = loan?.proposals.find((item) => item.id === proposalId);
      if (!loan || !proposal) throw fail(404, "PROPOSAL_NOT_FOUND", "That proposal no longer exists.", "Reload the loan and open the current proposal.");
      if (proposal.created_by === me().principal_id) {
        throw fail(403, "SEPARATION_OF_DUTIES", "You proposed this correction; you cannot approve it.", "A different principal must approve. Switch principal to Synthetic Approver.");
      }
      if (body.intent_hash !== proposal.intent_hash) {
        throw fail(409, "INTENT_MISMATCH", "The intent hash does not match this proposal.", "The approval must bind to the exact proposal text. Reload and copy the hash.");
      }
      if (Number(body.expected_version) !== loan.version) {
        throw fail(409, "VERSION_CONFLICT", "The loan changed after this proposal was written.", `Current version ${loan.version}. The proposal must be re-drafted before approval.`);
      }
      proposal.state = body.decision === "approve" ? "APPROVED" : "REJECTED";
      proposal.decided_by = me().principal_id;
      proposal.decided_at = new Date().toISOString();
      if (body.decision === "approve") {
        loan.readiness = "READY_FOR_EXTERNAL_REVIEW";
        loan.status = "READY_FOR_EXTERNAL_REVIEW";
        pushAudit(loan, "proposal.approved", `${proposal.id} · readiness READY_FOR_EXTERNAL_REVIEW`);
      } else {
        pushAudit(loan, "proposal.rejected", `${proposal.id} · ${body.reason || "no reason recorded"}`);
      }
      return { proposal: clone(proposal), loan: clone(loan), release_allowed: false };
    },

    async requestTask(id, body) {
      await wait();
      requireSession();
      const loan = findLoan(id);
      if (me().role !== "closer") throw fail(403, "ROLE_FORBIDDEN", "Only a closer may request counterparty evidence.", "Switch principal to Synthetic Closer.");
      const task = {
        id: `task_${String(loan.tasks.length + 30).padStart(3, "0")}`,
        title: body.title,
        detail: body.detail || "",
        assignee: body.assignee || "insurance-person",
        state: "REQUESTED",
        requested_at: new Date().toISOString(),
        submitted_at: null,
        fields: {},
      };
      loan.tasks.unshift(task);
      pushAudit(loan, "task.requested", `${task.id} · ${task.title}`);
      return clone(task);
    },

    async submitTask(taskId, body) {
      await wait();
      requireSession();
      const loan = state.loans.find((item) => item.tasks.some((task) => task.id === taskId));
      if (!loan) throw fail(404, "TASK_NOT_FOUND", "That request is not visible.", "Check the assigned tasks list.");
      const task = loan.tasks.find((item) => item.id === taskId);
      if (me().role !== "insurance_peer") throw fail(403, "ROLE_FORBIDDEN", "Only the assigned counterparty may submit this evidence.", "Switch principal to Northline Mutual.");
      task.state = "SUBMITTED";
      task.submitted_at = new Date().toISOString();
      task.fields = body.fields || {};
      pushAudit(loan, "task.submitted", `${task.id} · counterparty evidence`);
      return clone(task);
    },

    async getAudit(id) {
      await wait();
      requireSession();
      const loan = findLoan(id);
      return { loan_id: loan.id, events: clone(loan.audit), release_allowed: false };
    },

    async verifyAudit(id) {
      await wait(260, 420);
      requireSession();
      const loan = findLoan(id);
      let previous = "0".repeat(24);
      const checks = loan.audit.map((event) => {
        const expected = hash(`${previous}|${event.action}|${event.actor}|${event.at}|${event.object}`);
        const ok = expected === event.hash;
        previous = event.hash;
        return { seq: event.seq, action: event.action, ok, hash: event.hash, expected };
      });
      return {
        loan_id: loan.id,
        verified: checks.every((check) => check.ok),
        checked: checks.length,
        broken_at: checks.find((check) => !check.ok)?.seq || null,
        checks,
        note: "Chain verified against stored receipts. Synthetic fixture, not a live ledger.",
      };
    },

    async getVersions(id) {
      await wait(140, 260);
      requireSession();
      return clone(findLoan(id).versions);
    },

    async runAgent(id, { capability = "evidence:read", unknown = false } = {}) {
      await wait(420, 700);
      requireSession();
      const loan = findLoan(id);
      if (unknown) {
        throw fail(504, "INVOCATION_OUTCOME_UNKNOWN", "The agent run did not report an outcome.", "Before authorizing another write, check the run and this loan's tasks, proposals and audit receipts. A completed replay returns the original receipt.");
      }
      return {
        run_id: `run_${hash(id + capability).slice(0, 8)}`,
        loan_id: loan.id,
        capability,
        state: "COMPLETED",
        steps: [
          { step: 1, action: "evidence.read", target: "art_cd_0142_2", result: "2 findings, 1 task" },
          { step: 2, action: "evaluation.explain", target: loan.evaluation?.id || "none", result: "deterministic, no inference" },
        ],
        result: "Bounded run completed inside the granted capability. No write was performed.",
        receipt: `rcpt_${hash("receipt" + loan.id).slice(0, 10)}`,
      };
    },
  };
}
