/* V04 · fixture adapter.
 *
 * Shaped after the documented workspace contract (docs/PERSISTENT-CLOSING.md and
 * docs/openapi-workspace.json). NOTHING here reaches a backend: every method
 * resolves locally after a short delay so loading states are real, and the UI
 * carries a permanent "Fixture data" banner. Errors use the same shapes the API
 * documents: 401 session expiry, 403 permission, 409 version conflict,
 * 422 validation.
 *
 * Money is held in integer cents and formatted once, so no screen can drift a
 * cent through float arithmetic.
 */

const LATENCY = [140, 320];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const latency = () => LATENCY[0] + Math.round(Math.random() * (LATENCY[1] - LATENCY[0]));

export function money(cents, { sign = false } = {}) {
  const value = Number(cents || 0);
  const formatted = (Math.abs(value) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  if (sign && value > 0) return `+${formatted}`;
  if (value < 0) return `−${formatted}`;
  return formatted;
}

export function apiError(status, code, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, extra);
  return error;
}

export const ROLES = {
  closer: { id: "closer-person", name: "A. Okafor", role: "closer", label: "Closer", tag: "Draft, upload, propose" },
  approver: { id: "approver-person", name: "J. Mbeki", role: "approver", label: "Independent approver", tag: "Decide only" },
  insurer: { id: "insurance-person", name: "P. Sandoval", role: "insurance_peer", label: "Counterparty", tag: "Submit requested evidence" },
  auditor: { id: "auditor-person", name: "L. Chen", role: "auditor", label: "Auditor", tag: "Read and verify" },
};

export const SCENARIOS = {
  normal: "Normal workspace",
  empty: "New organisation (empty)",
  failure: "Document processing failure",
  expired: "Expired session",
};

const ORG = { id: "org_mrd_01", name: "Meridian Closing Office", kind: "closing_office", created: "2026-09-14" };

const ISO = (day, time) => `2026-12-${String(day).padStart(2, "0")}T${time}Z`;

function loan0142() {
  return {
    id: "loan_0142",
    external_ref: "SYN-2026-0142",
    borrower: "A. Okafor",
    amount_cents: 41200000,
    terms: { product: "fixed", rate: 6.25, term_months: 360, purpose: "purchase" },
    readiness: "BLOCKED",
    release_allowed: false,
    version: 3,
    state: "PROPOSAL_AWAITING_APPROVAL",
    created_at: ISO(2, "09:12:00"),
    updated_at: ISO(4, "16:41:00"),
    le: { received: true, total_cents: 61500, received_at: ISO(2, "09:40:00"), source: "structured JSON" },
    cd: { received: true, total_cents: 24000, received_at: ISO(4, "15:02:00"), filename: "CD-0142-v3.pdf", pages: 5, status: "PARSED" },
    findings: [
      {
        id: "f_0142_a",
        label: "Section B — services you cannot shop for",
        rule: "TRID-LE-CD-07",
        le_cents: 61500,
        cd_cents: 12000,
        delta_cents: -49500,
        material: true,
        note: "The cure held on the Loan Estimate is absent from the Closing Disclosure line it must fund.",
      },
      {
        id: "f_0142_b",
        label: "Section E — taxes and other government fees",
        rule: "TRID-TOL-10",
        le_cents: 0,
        cd_cents: 12000,
        delta_cents: 12000,
        material: true,
        note: "The displaced $120.00 lands in a bucket with no tolerance, producing an excess rather than a cure.",
      },
    ],
    net_delta_cents: -37500,
    documents: [
      {
        id: "art_0142_cd", kind: "closing_disclosure", filename: "CD-0142-v3.pdf", status: "PARSED",
        pages: 5, bytes: 284_112, uploaded_at: ISO(4, "15:02:00"), uploaded_by: "closer-person",
        evidence: [
          { field: "cd.section_b_total", value: "$120.00", page: 2, quote: "B. Services You Cannot Shop For ......... $120.00", confidence: 0.99 },
          { field: "cd.section_e_total", value: "$120.00", page: 2, quote: "E. Taxes and Other Government Fees ....... $120.00", confidence: 0.97 },
          { field: "cd.cash_to_close", value: "$18,204.55", page: 1, quote: "Cash to Close ....................... $18,204.55", confidence: 0.98 },
        ],
      },
      {
        id: "art_0142_le", kind: "loan_estimate", filename: "LE-0142.json", status: "PARSED",
        pages: 1, bytes: 12_884, uploaded_at: ISO(2, "09:40:00"), uploaded_by: "closer-person",
        evidence: [
          { field: "le.section_b_total", value: "$615.00", page: 1, quote: "\"section_b_total\": 61500", confidence: 1 },
        ],
      },
    ],
    versions: [
      { version: 1, label: "Loan Estimate v1", at: ISO(2, "09:40:00"), by: "closer-person", state: "RECEIVED" },
      { version: 2, label: "Closing Disclosure v2", at: ISO(4, "11:18:00"), by: "closer-person", state: "HELD" },
      { version: 3, label: "Correction v3", at: ISO(4, "16:41:00"), by: "closer-person", state: "REVIEW_READY" },
    ],
    tasks: [
      { id: "task_0142_1", field: "escrow.cure_disbursement", assignee: "insurance-person", status: "SUBMITTED", requested_at: ISO(4, "15:20:00"), due: "2026-12-08", submission: { amount: "$615.00", note: "Cure disbursement confirmed against binder", at: ISO(4, "15:58:00") } },
      { id: "task_0142_2", field: "tax.certificate", assignee: "insurance-person", status: "OPEN", requested_at: ISO(4, "15:22:00"), due: "2026-12-09" },
    ],
    proposals: [
      {
        id: "prop_0142_3", loan_id: "loan_0142", version: 3, intent_hash: "sha256:9c1f4a7b2e8d0c35",
        proposed_by: "closer-person", proposed_at: ISO(4, "16:41:00"), status: "AWAITING_DECISION",
        adjustments: [
          { field: "cd.section_b_total", from_cents: 12000, to_cents: 61500, reason: "Restore the held cure to the line that funds it" },
          { field: "cd.section_e_total", from_cents: 12000, to_cents: 0, reason: "Remove the displaced amount from a zero-tolerance bucket" },
        ],
        evaluation_delta_cents: 49500,
      },
    ],
    audit: [
      { id: "ev_0142_1", at: ISO(2, "09:12:00"), actor: "closer-person", action: "loan.created", detail: "SYN-2026-0142 · fixed 6.25% · $412,000.00" },
      { id: "ev_0142_2", at: ISO(2, "09:40:00"), actor: "closer-person", action: "loan_estimate.received", detail: "Structured JSON · total $615.00" },
      { id: "ev_0142_3", at: ISO(4, "15:02:00"), actor: "closer-person", action: "artifact.received", detail: "CD-0142-v3.pdf · parsed, 5 pages" },
      { id: "ev_0142_4", at: ISO(4, "15:04:00"), actor: "system", action: "evaluation.completed", detail: "2 findings · net −$375.00 · release not allowed" },
      { id: "ev_0142_5", at: ISO(4, "15:20:00"), actor: "closer-person", action: "task.requested", detail: "escrow.cure_disbursement → insurance-person" },
      { id: "ev_0142_6", at: ISO(4, "15:58:00"), actor: "insurance-person", action: "task.submitted", detail: "Cure disbursement confirmed" },
      { id: "ev_0142_7", at: ISO(4, "16:41:00"), actor: "closer-person", action: "proposal.created", detail: "prop_0142_3 · version 3 · intent sha256:9c1f4a…" },
    ],
    agent_runs: [
      { id: "run_0142_1", objective: "Explain the Section B understatement and request the missing cure evidence", status: "COMPLETED", started_at: ISO(4, "15:10:00"), capabilities: ["read_loan", "read_evidence", "request_evidence"], steps: 4, receipt: "sha256:41be0c9a77d2" },
    ],
  };
}

function loan0188() {
  return {
    id: "loan_0188",
    external_ref: "SYN-2026-0188",
    borrower: "M. Lindqvist",
    amount_cents: 26850000,
    terms: { product: "fixed", rate: 5.875, term_months: 360, purpose: "purchase" },
    readiness: "READY_FOR_EXTERNAL_REVIEW",
    release_allowed: false,
    version: 4,
    state: "APPROVED_FOR_EXTERNAL_REVIEW",
    created_at: ISO(1, "10:02:00"),
    updated_at: ISO(3, "14:20:00"),
    le: { received: true, total_cents: 124000, received_at: ISO(1, "10:30:00"), source: "structured JSON" },
    cd: { received: true, total_cents: 124000, received_at: ISO(3, "11:00:00"), filename: "CD-0188.pdf", pages: 4, status: "PARSED" },
    findings: [],
    net_delta_cents: 0,
    documents: [
      {
        id: "art_0188_cd", kind: "closing_disclosure", filename: "CD-0188.pdf", status: "PARSED",
        pages: 4, bytes: 244_990, uploaded_at: ISO(3, "11:00:00"), uploaded_by: "closer-person",
        evidence: [{ field: "cd.section_b_total", value: "$1,240.00", page: 2, quote: "B. Services You Cannot Shop For ...... $1,240.00", confidence: 0.99 }],
      },
    ],
    versions: [
      { version: 3, label: "Closing Disclosure v3", at: ISO(3, "11:00:00"), by: "closer-person", state: "RECEIVED" },
      { version: 4, label: "Approval v4", at: ISO(3, "14:20:00"), by: "approver-person", state: "APPROVED_FOR_EXTERNAL_REVIEW" },
    ],
    tasks: [],
    proposals: [
      {
        id: "prop_0188_1", loan_id: "loan_0188", version: 3, intent_hash: "sha256:2ba71e04cd98",
        proposed_by: "closer-person", proposed_at: ISO(3, "11:40:00"), status: "APPROVED",
        adjustments: [], evaluation_delta_cents: 0, decided_by: "approver-person", decided_at: ISO(3, "14:20:00"),
      },
    ],
    audit: [
      { id: "ev_0188_1", at: ISO(1, "10:02:00"), actor: "closer-person", action: "loan.created", detail: "SYN-2026-0188 · fixed 5.875% · $268,500.00" },
      { id: "ev_0188_2", at: ISO(3, "11:00:00"), actor: "closer-person", action: "artifact.received", detail: "CD-0188.pdf · parsed, 4 pages" },
      { id: "ev_0188_3", at: ISO(3, "11:02:00"), actor: "system", action: "evaluation.completed", detail: "0 findings · clean · release not allowed" },
      { id: "ev_0188_4", at: ISO(3, "14:20:00"), actor: "approver-person", action: "proposal.approved", detail: "prop_0188_1 · independent decision" },
    ],
    agent_runs: [],
  };
}

function loan0203() {
  return {
    id: "loan_0203",
    external_ref: "SYN-2026-0203",
    borrower: "R. Castellanos",
    amount_cents: 73500000,
    terms: { product: "fixed", rate: 6.5, term_months: 360, purpose: "purchase" },
    readiness: "IN_REVIEW",
    release_allowed: false,
    version: 2,
    state: "CD_PROCESSING",
    created_at: ISO(3, "08:22:00"),
    updated_at: ISO(4, "17:05:00"),
    le: { received: true, total_cents: 31840, received_at: ISO(3, "08:55:00"), source: "structured JSON" },
    cd: { received: true, total_cents: 23220, received_at: ISO(4, "17:05:00"), filename: "CD-0203.pdf", pages: 6, status: "PARSING" },
    findings: [
      {
        id: "f_0203_a", label: "Section C — services you can shop for", rule: "TRID-LE-CD-11",
        le_cents: 31840, cd_cents: 23220, delta_cents: -8620, material: true,
        note: "Parsing is incomplete; the figure is provisional until the disclosure job finishes.",
      },
    ],
    net_delta_cents: -8620,
    documents: [
      { id: "art_0203_cd", kind: "closing_disclosure", filename: "CD-0203.pdf", status: "PARSING", pages: 6, bytes: 301_884, uploaded_at: ISO(4, "17:05:00"), uploaded_by: "closer-person", evidence: [] },
    ],
    versions: [
      { version: 1, label: "Loan Estimate v1", at: ISO(3, "08:55:00"), by: "closer-person", state: "RECEIVED" },
      { version: 2, label: "Closing Disclosure v2", at: ISO(4, "17:05:00"), by: "closer-person", state: "PROCESSING" },
    ],
    tasks: [],
    proposals: [
      {
        id: "prop_0203_1", loan_id: "loan_0203", version: 1, intent_hash: "sha256:7de2c104b9aa",
        proposed_by: "closer-person", proposed_at: ISO(4, "13:10:00"), status: "AWAITING_DECISION",
        adjustments: [{ field: "cd.section_c_total", from_cents: 23220, to_cents: 31840, reason: "Restore the shoppable-services line to the estimate figure" }],
        evaluation_delta_cents: 8620,
      },
    ],
    audit: [
      { id: "ev_0203_1", at: ISO(3, "08:22:00"), actor: "closer-person", action: "loan.created", detail: "SYN-2026-0203 · $735,000.00" },
      { id: "ev_0203_2", at: ISO(4, "17:05:00"), actor: "closer-person", action: "artifact.received", detail: "CD-0203.pdf · parsing" },
    ],
    agent_runs: [],
  };
}

function loan0211() {
  return {
    id: "loan_0211",
    external_ref: "SYN-2026-0211",
    borrower: "T. Brennan",
    amount_cents: 18990000,
    terms: { product: "fixed", rate: 6.75, term_months: 360, purpose: "purchase" },
    readiness: "INCOMPLETE",
    release_allowed: false,
    version: 1,
    state: "DRAFT",
    created_at: ISO(4, "12:30:00"),
    updated_at: ISO(4, "12:30:00"),
    le: { received: false, total_cents: 0 },
    cd: { received: false, total_cents: 0 },
    findings: [],
    net_delta_cents: 0,
    documents: [],
    versions: [{ version: 1, label: "Draft v1", at: ISO(4, "12:30:00"), by: "closer-person", state: "DRAFT" }],
    tasks: [],
    proposals: [],
    audit: [{ id: "ev_0211_1", at: ISO(4, "12:30:00"), actor: "closer-person", action: "loan.created", detail: "SYN-2026-0211 · $189,900.00 · terms only" }],
    agent_runs: [],
  };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

export function createAdapter(options = {}) {
  let scenario = options.scenario || "normal";
  let role = options.role || "closer";
  let expelled = scenario === "expired";
  let loans = scenario === "empty" ? [] : [loan0142(), loan0188(), loan0203(), loan0211()];
  let agentPoll = {};
  let auditTampered = false;

  function guard() {
    if (expelled) {
      throw apiError(401, "SESSION_EXPIRED", "The operator session expired. Sign in again to continue.", {
        detail: "Bearer credential rejected by the workspace. Nothing was written.",
      });
    }
  }

  function find(id) {
    const loan = loans.find((item) => item.id === id || item.external_ref === id);
    if (!loan) throw apiError(404, "LOAN_NOT_FOUND", `No loan matches ${id}.`, { detail: "Check the case reference; the portfolio may have moved on." });
    return loan;
  }

  function requireRole(allowed, action) {
    const current = ROLES[role];
    if (!allowed.includes(current.role)) {
      throw apiError(403, "PERMISSION_DENIED", `${current.label} may not ${action}.`, {
        detail: `This action is limited to ${allowed.map((r) => r.replace("_", " ")).join(", ")}. Ask the organisation owner to change your role if this is wrong.`,
      });
    }
    return current;
  }

  const delay = async () => { await wait(latency()); guard(); };

  return {
    setScenario(next) {
      scenario = next;
      expelled = next === "expired";
      loans = next === "empty" ? [] : [loan0142(), loan0188(), loan0203(), loan0211()];
      agentPoll = {};
      auditTampered = false;
    },
    getScenario: () => scenario,
    setRole(next) { role = next; },
    getRole: () => role,

    async signIn() { expelled = false; await wait(220); return { ...ROLES[role], org: ORG }; },

    async getMe() {
      await delay();
      return { principal_id: ROLES[role].id, display_name: ROLES[role].name, role: ROLES[role].role, org: ORG };
    },

    async getDashboard() {
      await delay();
      const open = loans.filter((loan) => loan.readiness === "BLOCKED").length;
      const review = loans.filter((loan) => ["IN_REVIEW", "INCOMPLETE"].includes(loan.readiness)).length;
      const ready = loans.filter((loan) => loan.readiness === "READY_FOR_EXTERNAL_REVIEW").length;
      const findings = loans.reduce((total, loan) => total + loan.findings.length, 0);
      return {
        org: ORG,
        counts: { loans: loans.length, blocked: open, in_review: review, ready, findings },
        queue: clone(loans.filter((loan) => loan.readiness !== "READY_FOR_EXTERNAL_REVIEW").slice(0, 4)),
        events: clone(loans.flatMap((loan) => loan.audit.map((event) => ({ ...event, loan_ref: loan.external_ref }))).slice(-6).reverse()),
        release_allowed: false,
      };
    },

    async listLoans({ q = "", readiness = "ALL", sort = "updated", cursor = 0, limit = 3 } = {}) {
      await delay();
      const needle = q.trim().toLowerCase();
      let rows = loans.filter((loan) => {
        const hit = !needle || [loan.external_ref, loan.borrower, loan.id].some((field) => String(field).toLowerCase().includes(needle));
        const readyHit = readiness === "ALL" || loan.readiness === readiness;
        return hit && readyHit;
      });
      if (sort === "amount") rows = [...rows].sort((a, b) => b.amount_cents - a.amount_cents);
      if (sort === "borrower") rows = [...rows].sort((a, b) => a.borrower.localeCompare(b.borrower));
      if (sort === "updated") rows = [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      const page = rows.slice(cursor, cursor + limit);
      const next = cursor + limit < rows.length ? cursor + limit : null;
      return { items: clone(page), total: rows.length, next_cursor: next, release_allowed: false };
    },

    async getLoan(id) {
      await delay();
      return clone(find(id));
    },

    async createLoan(body) {
      await delay();
      requireRole(["closer"], "create a loan");
      const errors = {};
      if (!/^SYN-/.test(String(body.external_ref || ""))) errors.external_ref = "External reference must start with SYN-.";
      if (!String(body.borrower || "").trim()) errors.borrower = "Borrower label is required.";
      if (!(Number(body.amount_cents) > 0)) errors.amount = "Loan amount must be greater than zero.";
      if (!(Number(body.rate) > 0 && Number(body.rate) < 25)) errors.rate = "Enter a rate between 0 and 25.";
      if (Object.keys(errors).length) {
        throw apiError(422, "VALIDATION_FAILED", "The loan could not be created.", {
          fields: errors,
          detail: "Nothing was written. Correct the marked fields and submit again with the same Idempotency-Key.",
        });
      }
      const id = `loan_${Math.floor(3000 + Math.random() * 6000)}`;
      const today = new Date().toISOString().replace(/\.\d+Z$/, "Z");
      const loan = {
        id, external_ref: body.external_ref, borrower: body.borrower,
        amount_cents: Math.round(Number(body.amount_cents)),
        terms: { product: "fixed", rate: Number(body.rate), term_months: 360, purpose: body.purpose || "purchase" },
        readiness: "INCOMPLETE", release_allowed: false, version: 1, state: "DRAFT",
        created_at: today, updated_at: today,
        le: { received: false, total_cents: 0 }, cd: { received: false, total_cents: 0 },
        findings: [], net_delta_cents: 0, documents: [], versions: [{ version: 1, label: "Draft v1", at: today, by: ROLES[role].id, state: "DRAFT" }],
        tasks: [], proposals: [], audit: [{ id: `ev_${id}_1`, at: today, actor: ROLES[role].id, action: "loan.created", detail: `${body.external_ref} · $${(body.amount_cents / 100).toLocaleString("en-US")}` }],
        agent_runs: [],
      };
      loans = [loan, ...loans];
      return { loan: clone(loan), receipt: { status: "created", idempotency_key: body.idempotency_key || "fixture-key" } };
    },

    async patchLoan(id, patch, expectedVersion) {
      await delay();
      requireRole(["closer"], "edit a draft loan");
      const loan = find(id);
      if (loan.cd.received) {
        throw apiError(409, "DRAFT_LOCKED", "Draft editing closed when the Closing Disclosure was received.", {
          detail: "Use the governed correction proposal instead of editing terms directly.",
        });
      }
      if (Number(expectedVersion) !== loan.version) {
        throw apiError(409, "VERSION_CONFLICT", "This loan changed while the form was open.", {
          detail: `You edited version ${expectedVersion}; the loan is now version ${loan.version}.`,
          current_version: loan.version,
        });
      }
      Object.assign(loan.terms, patch.terms || {});
      loan.version += 1;
      loan.updated_at = new Date().toISOString().replace(/\.\d+Z$/, "Z");
      return { loan: clone(loan) };
    },

    async uploadClosingDisclosure(id, fileMeta) {
      await delay();
      requireRole(["closer"], "upload a Closing Disclosure");
      const loan = find(id);
      if (!loan.le.received) {
        throw apiError(409, "LOAN_ESTIMATE_REQUIRED", "A Closing Disclosure needs a Loan Estimate first.", {
          detail: "Record the Loan Estimate figures before intake; the comparison has nothing to reconcile without them.",
        });
      }
      if (scenario === "failure" || /corrupt/i.test(fileMeta.name || "")) {
        const failed = {
          id: `job_${loan.id}_${Date.now()}`, status: "FAILED", filename: fileMeta.name,
          code: "PARSE_FAILED", message: "The disclosure could not be parsed.",
          detail: "No text layer was found and the restricted PDF layout was not recognised. Nothing was applied to the loan. Upload a supported synthetic PDF or the structured JSON disclosure.",
        };
        loan.documents = [{ id: `art_${loan.id}_fail`, kind: "closing_disclosure", filename: fileMeta.name, status: "FAILED", pages: 0, bytes: fileMeta.bytes || 0, uploaded_at: new Date().toISOString(), uploaded_by: ROLES[role].id, evidence: [], failure: failed }, ...loan.documents];
        return { job: failed };
      }
      const job = { id: `job_${loan.id}_${Date.now()}`, status: "PARSED", filename: fileMeta.name, pages: 5 };
      loan.documents = [{ id: `art_${loan.id}_cd`, kind: "closing_disclosure", filename: fileMeta.name, status: "PARSED", pages: 5, bytes: fileMeta.bytes || 0, uploaded_at: new Date().toISOString(), uploaded_by: ROLES[role].id, evidence: [{ field: "cd.section_b_total", value: "$120.00", page: 2, quote: "B. Services You Cannot Shop For ......... $120.00", confidence: 0.98 }] }, ...loan.documents];
      loan.cd = { received: true, total_cents: 24000, received_at: new Date().toISOString(), filename: fileMeta.name, pages: 5, status: "PARSED" };
      loan.state = "EVALUATED";
      loan.updated_at = new Date().toISOString();
      return { job };
    },

    /* Fixture-only control: another closer edits the case while a proposal is open,
       so the stale-proposal and 409 paths can be reached on purpose. */
    async simulateConcurrentEdit(id) {
      await wait(180);
      const loan = find(id);
      loan.version += 1;
      loan.updated_at = new Date().toISOString();
      loan.audit.push({ id: `ev_${loan.id}_ce`, at: loan.updated_at, actor: "closer-person", action: "loan.updated", detail: `terms corrected by another principal · now version ${loan.version}` });
      return { loan: clone(loan) };
    },

    async getEvaluation(id) {
      await delay();
      const loan = find(id);
      return { loan_id: loan.id, version: loan.version, findings: clone(loan.findings), net_delta_cents: loan.net_delta_cents, release_allowed: false };
    },

    async getCorrectionPreview(id) {
      await delay();
      const loan = find(id);
      return {
        loan_id: loan.id, version: loan.version, intent_hash: `sha256:${(loan.id + loan.version).padEnd(12, "0").slice(0, 12)}`,
        projected: loan.findings.map((finding) => ({ field: finding.label, from_cents: finding.cd_cents, to_cents: finding.le_cents, delta_cents: finding.le_cents - finding.cd_cents })),
        release_allowed: false,
      };
    },

    async createProposal(id, body) {
      await delay();
      const current = requireRole(["closer"], "propose a correction");
      const loan = find(id);
      if (Number(body.expected_version) !== loan.version) {
        throw apiError(409, "VERSION_CONFLICT", "The proposal was drafted against an older version.", {
          detail: `Proposal targets version ${body.expected_version}; the loan is version ${loan.version}. Rebase the corrections before proposing.`,
          current_version: loan.version,
        });
      }
      if (!body.adjustments || !body.adjustments.length) {
        throw apiError(422, "VALIDATION_FAILED", "A proposal needs at least one adjustment.", { fields: { adjustments: "Add or restore a line before proposing." } });
      }
      const proposal = {
        id: `prop_${loan.id}_${loan.version + 1}`, loan_id: loan.id, version: loan.version,
        intent_hash: `sha256:${Math.random().toString(16).slice(2, 18)}`,
        proposed_by: current.id, proposed_at: new Date().toISOString(), status: "AWAITING_DECISION",
        adjustments: clone(body.adjustments), evaluation_delta_cents: loan.findings.reduce((sum, f) => sum + Math.abs(f.delta_cents), 0),
      };
      loan.proposals = [proposal, ...loan.proposals];
      loan.state = "PROPOSAL_AWAITING_APPROVAL";
      loan.readiness = "BLOCKED";
      loan.audit.push({ id: `ev_${proposal.id}`, at: proposal.proposed_at, actor: current.id, action: "proposal.created", detail: `${proposal.id} · version ${loan.version} · intent ${proposal.intent_hash.slice(0, 18)}` });
      return { proposal: clone(proposal) };
    },

    async decideProposal(proposalId, body) {
      await delay();
      const current = requireRole(["approver"], "decide a proposal");
      const loan = loans.find((item) => item.proposals.some((proposal) => proposal.id === proposalId));
      if (!loan) throw apiError(404, "PROPOSAL_NOT_FOUND", "That proposal no longer exists.");
      const proposal = loan.proposals.find((item) => item.id === proposalId);
      if (proposal.proposed_by === current.id) {
        throw apiError(403, "SEPARATION_OF_DUTIES", "The proposer cannot approve their own correction.", {
          detail: "A different approver must review this proposal. This control is enforced by the backend, not the screen.",
        });
      }
      if (proposal.status !== "AWAITING_DECISION") {
        throw apiError(409, "PROPOSAL_SETTLED", `This proposal is already ${proposal.status.toLowerCase()}.`, { detail: "Open the current proposal for this loan instead." });
      }
      if (Number(body.version) !== loan.version) {
        throw apiError(409, "STALE_PROPOSAL", "The loan moved after this proposal was drafted.", {
          detail: `Proposal was written against version ${proposal.version}; the loan is version ${loan.version}. It must be rebased and re-proposed.`,
          current_version: loan.version,
        });
      }
      if (body.intent_hash !== proposal.intent_hash) {
        throw apiError(409, "INTENT_MISMATCH", "The intent hash does not match the stored proposal.", { detail: "Reload the proposal; the decision must bind to exactly the reviewed intent." });
      }
      proposal.status = body.decision === "APPROVE" ? "APPROVED" : "REJECTED";
      proposal.decided_by = current.id;
      proposal.decided_at = new Date().toISOString();
      if (proposal.status === "APPROVED") {
        loan.readiness = "READY_FOR_EXTERNAL_REVIEW";
        loan.state = "APPROVED_FOR_EXTERNAL_REVIEW";
        loan.release_allowed = false;
        loan.findings = [];
        loan.net_delta_cents = 0;
      }
      loan.audit.push({ id: `ev_${proposal.id}_d`, at: proposal.decided_at, actor: current.id, action: `proposal.${proposal.status.toLowerCase()}`, detail: `${proposal.id} · intent ${proposal.intent_hash.slice(0, 18)}` });
      return { proposal: clone(proposal), loan: clone(loan) };
    },

    async requestTask(id, body) {
      await delay();
      const current = requireRole(["closer"], "request counterparty evidence");
      const loan = find(id);
      const task = { id: `task_${loan.id}_${loan.tasks.length + 1}`, field: body.field, assignee: body.assignee, status: "OPEN", requested_at: new Date().toISOString(), due: body.due || "2026-12-12" };
      loan.tasks.push(task);
      loan.audit.push({ id: `ev_${task.id}`, at: task.requested_at, actor: current.id, action: "task.requested", detail: `${task.field} → ${task.assignee}` });
      return { task: clone(task) };
    },

    async submitTask(taskId, fields) {
      await delay();
      const current = requireRole(["insurance_peer"], "submit counterparty evidence");
      const loan = loans.find((item) => item.tasks.some((task) => task.id === taskId));
      const task = loan && loan.tasks.find((item) => item.id === taskId);
      if (!task) throw apiError(404, "TASK_NOT_FOUND", "That request is no longer assigned to you.");
      if (task.status !== "OPEN") throw apiError(409, "TASK_SETTLED", "This request already has a submission.");
      task.status = "SUBMITTED";
      task.submission = { amount: fields.amount, note: fields.note, at: new Date().toISOString(), by: current.id };
      loan.audit.push({ id: `ev_${task.id}_s`, at: task.submission.at, actor: current.id, action: "task.submitted", detail: `${task.field} · ${fields.amount}` });
      return { task: clone(task) };
    },

    async getAudit(id) {
      await delay();
      const loan = find(id);
      return { loan_id: loan.id, events: clone(loan.audit), head: `sha256:${loan.audit.length}${loan.id.slice(-2)}c9a7` };
    },

    async verifyAudit(id) {
      await delay();
      const loan = find(id);
      if (auditTampered) {
        return { valid: false, events: loan.audit.length, broken_at: "ev_0142_4", detail: "The digest of event 4 does not match its predecessor. The chain is broken and cannot be trusted." };
      }
      return { valid: true, events: loan.audit.length, head: `sha256:${loan.audit.length}${loan.id.slice(-2)}c9a7`, detail: "Every event links to its predecessor. No gaps, no rewritten receipts." };
    },

    tamperAudit() { auditTampered = true; },

    async getVersions(id, version) {
      await delay();
      const loan = find(id);
      const found = loan.versions.find((item) => item.version === Number(version));
      if (!found) throw apiError(404, "VERSION_NOT_FOUND", `Version ${version} is not held for this loan.`);
      return { loan_id: loan.id, version: clone(found), documents: clone(loan.documents), findings: clone(loan.findings) };
    },

    async startAgentRun(loanId, body) {
      await delay();
      const current = requireRole(["closer"], "delegate an agent run");
      const loan = find(loanId);
      const id = `run_${loan.id}_${Date.now()}`;
      agentPoll[id] = 0;
      loan.agent_runs = [{ id, objective: body.objective, status: "RUNNING", started_at: new Date().toISOString(), capabilities: body.capabilities, steps: 0 }, ...loan.agent_runs];
      return { run: clone(loan.agent_runs[0]), granted_by: current.id };
    },

    async getAgentRun(loanId, runId) {
      await delay();
      const loan = find(loanId);
      const run = loan.agent_runs.find((item) => item.id === runId);
      if (!run) throw apiError(404, "RUN_NOT_FOUND", "That run is not held for this loan.");
      agentPoll[runId] = (agentPoll[runId] || 0) + 1;
      if (run.status === "RUNNING" && agentPoll[runId] === 1) {
        run.status = "INVOCATION_OUTCOME_UNKNOWN";
        run.detail = "The delegation was accepted but no completion receipt arrived within the invocation window.";
        return { run: clone(run) };
      }
      if (run.status === "INVOCATION_OUTCOME_UNKNOWN" && agentPoll[runId] > 1) {
        run.status = "COMPLETED";
        run.steps = 4;
        run.receipt = `sha256:${run.id.slice(-6)}b41c`;
        return { run: clone(run) };
      }
      return { run: clone(run) };
    },
  };
}
