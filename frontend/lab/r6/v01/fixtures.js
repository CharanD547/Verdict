// V01 · labelled fixture adapter.
// Shapes follow docs/openapi-workspace.json and docs/PERSISTENT-CLOSING.md.
// Nothing here talks to a backend: every call resolves locally after a short delay,
// and the UI always shows "Fixture data · not connected to a live backend".

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const latency = () => 150 + Math.round(Math.random() * 200);
const clone = (value) => JSON.parse(JSON.stringify(value));

export const FIXTURE_FLAGS = {
  expired: false,          // every write answers 401
  concurrent: false,       // the next proposal write hits a version conflict
  uploadFailure: true,     // SYN-2026-0203's CD is unreadable on first try
  agentUnknown: true,      // the first agent invocation reports OUTCOME_UNKNOWN
};

const hash = (seed) => {
  let h = 2166136261;
  const text = String(seed);
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "sha256:" + (h >>> 0).toString(16).padStart(8, "0").repeat(4).slice(0, 40);
};

const event = (seq, kind, actor, action, at, extra = {}) => ({
  seq, kind, actor, action, at, hash: hash(`${seq}:${kind}:${action}`), ...extra,
});

const baseAudit = (ref) => [
  event(1, "intake", "closer-person", "Loan created from structured intake", "2026-11-28T14:02:11Z", { ref }),
  event(2, "evidence", "closer-person", "Loan Estimate stored as v1", "2026-11-28T14:06:44Z"),
  event(3, "evidence", "Synthetic Origination", "Closing Disclosure received from counterparty", "2026-11-30T10:12:03Z"),
  event(4, "evaluation", "system", "Deterministic evaluation completed on v2", "2026-11-30T10:12:09Z"),
];

export function createAdapter() {
  const loans = [
    {
      id: "loan_0142",
      external_ref: "SYN-2026-0142",
      borrower: "A. Okafor",
      amount: 41200000,
      version: 3,
      readiness: "BLOCKED",
      stage: "Correction proposal awaiting independent approval",
      release_allowed: false,
      updated_at: "2026-12-03T17:42:00Z",
      organization: "Synthetic Closing Office",
      le: { version: 1, cure_escrow: 61500, closing_costs: 984000, affected_fees: 98400, recorded_at: "2026-11-28T14:06:44Z" },
      cd: { version: 2, cure_escrow: 12000, closing_costs: 996000, affected_fees: 98400, recorded_at: "2026-11-30T10:12:03Z" },
      findings: [
        {
          id: "F-1", severity: "critical", title: "Cure escrow understated on the Closing Disclosure",
          detail: "The Loan Estimate held $615.00 for the cure. The Closing Disclosure discloses $120.00. A cure is not a tolerance category: the disclosed amount must match what is held.",
          expected: 61500, observed: 12000, delta: -49500,
          rule: "12 CFR 1026.19(e)(3)(ii) · zero tolerance",
        },
        {
          id: "F-2", severity: "excess", title: "Aggregate closing costs exceed the 10% cumulative tolerance",
          detail: "Affected fees total $984.00, so a $98.40 increase was allowed. The disclosed increase is $120.00, leaving $21.60 outside tolerance.",
          expected: 98400, observed: 99600, delta: 1200, allowed: 9840,
          rule: "12 CFR 1026.19(e)(3)(ii) · 10% cumulative",
        },
      ],
      artifacts: [
        { id: "art_0142_le", kind: "loan_estimate", filename: "SYN-2026-0142-LE.json", status: "parsed", pages: 3, bytes: 48120, uploaded_at: "2026-11-28T14:06:44Z", source: "Synthetic Origination" },
        { id: "art_0142_cd", kind: "closing_disclosure", filename: "SYN-2026-0142-CD.pdf", status: "parsed", pages: 5, bytes: 184220, uploaded_at: "2026-11-30T10:12:03Z", source: "Synthetic Origination" },
      ],
      tasks: [
        { id: "task_0142_a", title: "Insurance binder for the cure escrow", assignee: "Synthetic Insurer", status: "submitted", requested_at: "2026-11-29T09:20:00Z", fields: ["binder_number", "coverage_amount"] },
      ],
      proposals: [
        { id: "prop_0142_a", basis_version: 2, status: "HELD", intent_hash: hash("prop_0142_a"), created_by: "closer-person", created_at: "2026-12-02T16:10:00Z", summary: "Raise the disclosed cure to the $615.00 held, restoring the aggregate." },
      ],
      audit: [
        ...baseAudit("SYN-2026-0142"),
        event(5, "finding", "system", "F-1 cure escrow understated by $495.00", "2026-11-30T10:12:09Z"),
        event(6, "finding", "system", "F-2 aggregate tolerance exceeded by $21.60", "2026-11-30T10:12:09Z"),
        event(7, "proposal", "closer-person", "Correction proposal drafted against v2", "2026-12-02T16:10:00Z"),
      ],
      agentRuns: [
        { id: "run_0142_a", status: "completed", objective: "Explain F-1 and F-2 and request the missing binder evidence", capabilities: ["read_loan", "read_evidence", "request_task"], steps: ["read loan v2", "read artifact art_0142_cd", "compare rule pack", "request binder task"], created_at: "2026-11-30T11:02:00Z" },
      ],
    },
    {
      id: "loan_0188",
      external_ref: "SYN-2026-0188",
      borrower: "M. Lindqvist",
      amount: 26850000,
      version: 2,
      readiness: "READY_FOR_EXTERNAL_REVIEW",
      stage: "Independently approved · external review pending",
      release_allowed: false,
      updated_at: "2026-12-02T09:15:00Z",
      organization: "Synthetic Closing Office",
      le: { version: 1, cure_escrow: 124000, closing_costs: 742000, affected_fees: 74200, recorded_at: "2026-11-26T08:40:00Z" },
      cd: { version: 2, cure_escrow: 124000, closing_costs: 742000, affected_fees: 74200, recorded_at: "2026-11-29T15:22:00Z" },
      findings: [],
      artifacts: [
        { id: "art_0188_le", kind: "loan_estimate", filename: "SYN-2026-0188-LE.json", status: "parsed", pages: 3, bytes: 43990, uploaded_at: "2026-11-26T08:40:00Z", source: "Synthetic Origination" },
        { id: "art_0188_cd", kind: "closing_disclosure", filename: "SYN-2026-0188-CD.json", status: "parsed", pages: 4, bytes: 51240, uploaded_at: "2026-11-29T15:22:00Z", source: "Synthetic Origination" },
      ],
      tasks: [],
      proposals: [
        { id: "prop_0188_a", basis_version: 2, status: "APPROVED", intent_hash: hash("prop_0188_a"), created_by: "closer-person", created_at: "2026-11-30T09:00:00Z", decided_by: "approver-person", decided_at: "2026-11-30T13:28:00Z", summary: "No correction required; record verified against source evidence." },
      ],
      audit: [
        ...baseAudit("SYN-2026-0188"),
        event(5, "proposal", "closer-person", "Verification proposal drafted", "2026-11-30T09:00:00Z"),
        event(6, "approval", "approver-person", "Independently approved proposal prop_0188_a", "2026-11-30T13:28:00Z"),
        event(7, "readiness", "system", "Readiness set to READY_FOR_EXTERNAL_REVIEW; release remains false", "2026-11-30T13:28:02Z"),
      ],
      agentRuns: [],
    },
    {
      id: "loan_0203",
      external_ref: "SYN-2026-0203",
      borrower: "R. Castellanos",
      amount: 73500000,
      version: 2,
      readiness: "IN_REVIEW",
      stage: "Closing Disclosure processing",
      release_allowed: false,
      updated_at: "2026-12-03T12:05:00Z",
      organization: "Synthetic Closing Office",
      le: { version: 1, cure_escrow: 31840, closing_costs: 1180400, affected_fees: 118040, recorded_at: "2026-12-01T09:10:00Z" },
      cd: { version: null, cure_escrow: 23220, closing_costs: 1189000, affected_fees: 118040, recorded_at: null },
      findings: [
        {
          id: "F-3", severity: "excess", title: "Provisional difference in the cure line, pending a readable disclosure",
          detail: "The intake extract suggests $232.20 against $318.40 held. This is provisional: the document itself could not be parsed, so no finding is binding.",
          expected: 31840, observed: 23220, delta: -8620, provisional: true,
          rule: "Pending intake parse · fixture",
        },
      ],
      artifacts: [
        { id: "art_0203_le", kind: "loan_estimate", filename: "SYN-2026-0203-LE.json", status: "parsed", pages: 3, bytes: 46210, uploaded_at: "2026-12-01T09:10:00Z", source: "Synthetic Origination" },
        { id: "art_0203_cd", kind: "closing_disclosure", filename: "SYN-2026-0203-CD.pdf", status: "failed", pages: 2, bytes: 120044, uploaded_at: "2026-12-03T12:05:00Z", source: "Synthetic Servicing", error: "Page 2 is unreadable: text layer missing and the scan contrast is below the intake threshold." },
      ],
      tasks: [],
      proposals: [],
      audit: [
        ...baseAudit("SYN-2026-0203"),
        event(5, "artifact", "system", "Closing Disclosure processing failed: unreadable page 2", "2026-12-03T12:05:04Z"),
      ],
      agentRuns: [],
    },
    {
      id: "loan_0211",
      external_ref: "SYN-2026-0211",
      borrower: "T. Brennan",
      amount: 18990000,
      version: 1,
      readiness: "INCOMPLETE",
      stage: "Draft · awaiting a Loan Estimate",
      release_allowed: false,
      updated_at: "2026-12-03T08:11:00Z",
      organization: "Synthetic Closing Office",
      le: null,
      cd: null,
      findings: [],
      artifacts: [],
      tasks: [],
      proposals: [],
      audit: [event(1, "intake", "closer-person", "Loan created from structured intake", "2026-12-03T08:11:00Z", { ref: "SYN-2026-0211" })],
      agentRuns: [],
    },
  ];

  const me = { principal_id: "closer-person", display_name: "Synthetic Closer", tenant: "Synthetic Closing Office", tenant_id: "org_synthetic", roles: ["closer", "approver", "auditor"], capabilities: ["read", "write", "evaluate", "propose", "approve", "audit"] };

  const find = (id) => loans.find((loan) => loan.id === id || loan.external_ref === id);

  const guard = () => {
    if (FIXTURE_FLAGS.expired) {
      const error = new Error("Session expired. Sign in again to continue.");
      error.status = 401;
      throw error;
    }
  };

  return {
    flags: FIXTURE_FLAGS,
    reset() {
      Object.assign(FIXTURE_FLAGS, { expired: false, concurrent: false, uploadFailure: true, agentUnknown: true });
    },
    async getMe() { await wait(latency()); guard(); return clone(me); },

    async getDashboard() {
      await wait(latency()); guard();
      const blocked = loans.filter((l) => l.readiness === "BLOCKED").length;
      return {
        totals: {
          loans: loans.length,
          blocked,
          findings: loans.reduce((n, l) => n + l.findings.length, 0),
          cure_held: loans.filter((l) => l.le).reduce((n, l) => n + (l.le?.cure_escrow || 0), 0),
        },
        queue: loans.filter((l) => l.readiness !== "READY_FOR_EXTERNAL_REVIEW").map((l) => ({ id: l.id, ref: l.external_ref, borrower: l.borrower, readiness: l.readiness, stage: l.stage, updated_at: l.updated_at })),
        recent: [...loans.flatMap((l) => l.audit.map((a) => ({ ...a, ref: l.external_ref, loan_id: l.id })))]
          .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6),
      };
    },

    async listLoans({ q = "", readiness = "", sort = "updated", cursor = 0, pageSize = 2 } = {}) {
      await wait(latency()); guard();
      const needle = q.trim().toLowerCase();
      let rows = loans.filter((loan) => {
        const hit = !needle || [loan.external_ref, loan.borrower, loan.id, loan.organization].join(" ").toLowerCase().includes(needle);
        const ready = !readiness || loan.readiness === readiness;
        return hit && ready;
      });
      rows = [...rows].sort((a, b) => sort === "amount" ? b.amount - a.amount : sort === "ref" ? a.external_ref.localeCompare(b.external_ref) : b.updated_at.localeCompare(a.updated_at));
      const total = rows.length;
      const page = rows.slice(cursor, cursor + pageSize);
      return {
        data: page.map(({ id, external_ref, borrower, amount, readiness: r, stage, updated_at, version, findings, release_allowed }) =>
          ({ id, external_ref, borrower, amount, readiness: r, stage, updated_at, version, finding_count: findings.length, release_allowed })),
        total, next_cursor: cursor + pageSize < total ? cursor + pageSize : null,
      };
    },

    async getLoan(id) {
      await wait(latency()); guard();
      const loan = find(id);
      if (!loan) { const e = new Error("Loan not found in this workspace"); e.status = 404; throw e; }
      return clone(loan);
    },

    async createLoan(body) {
      await wait(latency()); guard();
      if (!/^SYN-/.test(body.external_ref || "")) { const e = new Error("external_ref must start with SYN-"); e.status = 422; e.field = "external_ref"; throw e; }
      if (loans.some((l) => l.external_ref === body.external_ref)) { const e = new Error("A loan with that external reference already exists"); e.status = 409; e.field = "external_ref"; throw e; }
      const loan = {
        id: "loan_" + Math.random().toString(16).slice(2, 6), external_ref: body.external_ref, borrower: body.borrower,
        amount: Math.round(Number(body.amount) * 100), version: 1, readiness: "INCOMPLETE", stage: "Draft · awaiting a Loan Estimate",
        release_allowed: false, updated_at: new Date().toISOString(), organization: "Synthetic Closing Office",
        le: null, cd: null, findings: [], artifacts: [], tasks: [], proposals: [],
        audit: [event(1, "intake", "closer-person", "Loan created from structured intake", new Date().toISOString(), { ref: body.external_ref })],
        agentRuns: [],
      };
      loans.unshift(loan);
      return clone(loan);
    },

    async patchLoan(id, patch, expectedVersion) {
      await wait(latency()); guard();
      const loan = find(id);
      if (loan.version !== expectedVersion) { const e = new Error("Version conflict"); e.status = 409; e.current_version = loan.version; throw e; }
      Object.assign(loan, patch, { version: loan.version + 1, updated_at: new Date().toISOString() });
      loan.audit.push(event(loan.audit.length + 1, "edit", "closer-person", `Loan updated to v${loan.version}`, new Date().toISOString()));
      return clone(loan);
    },

    async uploadClosingDisclosure(id) {
      await wait(320); guard();
      const loan = find(id);
      if (!loan.le) { const e = new Error("A Loan Estimate is required before a Closing Disclosure"); e.status = 422; throw e; }
      if (FIXTURE_FLAGS.uploadFailure && loan.id === "loan_0203") {
        FIXTURE_FLAGS.uploadFailure = false;
        const e = new Error("Page 2 is unreadable: text layer missing and the scan contrast is below the intake threshold.");
        e.status = 422; e.code = "ARTIFACT_PARSE_FAILED"; throw e;
      }
      loan.artifacts.push({ id: "art_" + Math.random().toString(16).slice(2, 7), kind: "closing_disclosure", filename: `SYN-${loan.external_ref.slice(4)}-CD.pdf`, status: "parsed", pages: 5, bytes: 180220, uploaded_at: new Date().toISOString(), source: "Synthetic Origination" });
      loan.version += 1; loan.updated_at = new Date().toISOString();
      loan.readiness = "IN_REVIEW"; loan.stage = "Closing Disclosure parsed · evaluation pending";
      loan.audit.push(event(loan.audit.length + 1, "evidence", "closer-person", "Closing Disclosure uploaded and parsed", new Date().toISOString()));
      return clone(loan);
    },

    async getEvaluation(id) {
      await wait(latency()); guard();
      const loan = find(id);
      return clone({ evaluation_id: "eval_" + loan.id, loan_version: loan.version, release_allowed: false, findings: loan.findings, totals: { cure_held: loan.le?.cure_escrow ?? 0, disclosed: loan.cd?.cure_escrow ?? null } });
    },

    async getCorrectionPreview(id) {
      await wait(latency()); guard();
      const loan = find(id);
      return clone({ loan_version: loan.version, release_allowed: false, proposed: { cure_escrow: loan.le?.cure_escrow ?? 0 }, resulting_findings: loan.findings.filter((f) => f.severity === "critical") });
    },

    async createProposal(id, body) {
      await wait(latency()); guard();
      const loan = find(id);
      if (FIXTURE_FLAGS.concurrent || body.expected_version !== loan.version) {
        FIXTURE_FLAGS.concurrent = false;
        loan.version += 1; loan.updated_at = new Date().toISOString();
        loan.audit.push(event(loan.audit.length + 1, "conflict", "Synthetic Insurer", "Counterparty submission advanced the loan to v" + loan.version, new Date().toISOString()));
        const e = new Error(`Proposal rejected: loan is at v${loan.version}, you drafted against v${body.expected_version}.`);
        e.status = 409; e.current_version = loan.version; throw e;
      }
      const proposal = { id: "prop_" + Math.random().toString(16).slice(2, 7), basis_version: loan.version, status: "HELD", intent_hash: hash("proposal:" + loan.version + ":" + Math.random()), created_by: "closer-person", created_at: new Date().toISOString(), summary: body.summary || "Correction proposal" };
      loan.proposals.push(proposal);
      loan.audit.push(event(loan.audit.length + 1, "proposal", "closer-person", `Correction proposal drafted against v${loan.version}`, new Date().toISOString()));
      return clone(proposal);
    },

    async decideProposal(pid, body) {
      await wait(latency()); guard();
      const loan = loans.find((l) => l.proposals.some((p) => p.id === pid));
      const proposal = loan?.proposals.find((p) => p.id === pid);
      if (!proposal) { const e = new Error("Proposal not found"); e.status = 404; throw e; }
      if (body.decision === "reject") {
        proposal.status = "REJECTED"; proposal.decided_by = "approver-person"; proposal.decided_at = new Date().toISOString();
        loan.audit.push(event(loan.audit.length + 1, "approval", "approver-person", `Proposal ${pid} rejected: ${body.reason}`, new Date().toISOString()));
        return clone(proposal);
      }
      if (proposal.created_by === body.actor) { const e = new Error("Independent approval requires a different person from the proposer"); e.status = 403; throw e; }
      proposal.status = "APPROVED"; proposal.decided_by = body.actor; proposal.decided_at = new Date().toISOString();
      loan.readiness = "READY_FOR_EXTERNAL_REVIEW";
      loan.stage = "Independently approved · external review pending";
      loan.updated_at = new Date().toISOString();
      loan.audit.push(event(loan.audit.length + 1, "approval", body.actor, `Independently approved ${pid} against v${proposal.basis_version}; release remains false`, new Date().toISOString()));
      return clone(proposal);
    },

    async requestTask(id, body) {
      await wait(latency()); guard();
      const loan = find(id);
      const task = { id: "task_" + Math.random().toString(16).slice(2, 7), title: body.title, assignee: body.assignee, status: "requested", requested_at: new Date().toISOString(), fields: body.fields || [] };
      loan.tasks.push(task);
      loan.audit.push(event(loan.audit.length + 1, "task", "closer-person", `Evidence requested from ${body.assignee}`, new Date().toISOString()));
      return clone(task);
    },

    async submitTask(taskId) {
      await wait(latency()); guard();
      const loan = loans.find((l) => l.tasks.some((t) => t.id === taskId));
      const task = loan?.tasks.find((t) => t.id === taskId);
      task.status = "submitted"; task.submitted_at = new Date().toISOString();
      loan.audit.push(event(loan.audit.length + 1, "evidence", task.assignee, `Counterparty evidence submitted for ${taskId}`, new Date().toISOString()));
      return clone(task);
    },

    async getAudit(id) {
      await wait(latency()); guard();
      return clone(find(id).audit);
    },

    async verifyAudit(id) {
      await wait(520); guard();
      const audit = find(id).audit;
      const broken = audit.some((entry, index) => index > 0 && entry.seq !== audit[index - 1].seq + 1);
      return { verified: !broken, entries: audit.length, head: audit.at(-1)?.hash, checked_at: new Date().toISOString() };
    },

    async getVersions(id) {
      await wait(latency()); guard();
      const loan = find(id);
      return clone([
        { version: 1, kind: "lease", label: "Loan Estimate intake", at: loan.le?.recorded_at || null, author: "closer-person" },
        { version: 2, kind: "cd", label: loan.cd?.recorded_at ? "Closing Disclosure applied" : "Closing Disclosure pending", at: loan.cd?.recorded_at || null, author: "system" },
        { version: loan.version, kind: "current", label: loan.stage, at: loan.updated_at, author: "system" },
      ]);
    },

    async startAgentRun(id) {
      await wait(latency()); guard();
      const loan = find(id);
      const run = { id: "run_" + Math.random().toString(16).slice(2, 7), status: "running", objective: "Explain the findings and identify missing evidence", capabilities: ["read_loan", "read_evidence", "explain"], steps: ["read loan", "read evidence"], created_at: new Date().toISOString() };
      loan.agentRuns.push(run);
      if (FIXTURE_FLAGS.agentUnknown) {
        run.status = "INVOCATION_OUTCOME_UNKNOWN";
        return clone(run);
      }
      run.status = "completed"; run.steps.push("compare rule pack", "write explanation receipt");
      return clone(run);
    },

    async getAgentRun(id, runId) {
      await wait(380); guard();
      const run = find(id).agentRuns.find((r) => r.id === runId);
      if (run && run.status === "INVOCATION_OUTCOME_UNKNOWN") {
        run.status = "completed";
        run.receipt = hash("receipt:" + run.id);
        run.steps.push("reconciled after unknown outcome", "receipt written");
      }
      return clone(run);
    },
  };
}
