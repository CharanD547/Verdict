import { h, mount, money, signedMoney, pill, section, table, titleCase, when, who, mono, shortHash, dialog, kv, tech } from "../../dom.js";
import { errorState } from "../../states.js";
import { buildFeeComparisonRows, deriveReviewWorkflowSteps } from "../ledger-model.js";

const ACTION_LINK = {
  UPLOAD_ARTIFACT: ["evidence", "Upload evidence"], RUN_EVALUATION: ["compliance", "Run compliance evaluation"],
  PROPOSE_CORRECTION: ["compliance", "Prepare correction proposal"], REQUEST_EVIDENCE: ["tasks", "Request counterparty evidence"],
  CREATE_TASK: ["tasks", "Create counterparty task"], DECIDE_PROPOSAL: ["proposals", "Review pending proposal"],
  PROPOSE_READY_FOR_EXTERNAL_REVIEW: ["proposals", "Propose ready for external review"],
};

export function reviewStepper(steps) {
  return h("nav", { class: "panel review-stepper", "aria-label": "Case review progression" },
    h("h2", { class: "panel-title" }, "Progress"),
    h("ol", { class: "review-steps" }, steps.map((s) => {
      const inner = [
        h("span", { class: "review-step-num", "aria-hidden": "true" }, String(s.number)),
        h("span", { class: "review-step-body" },
          h("strong", { class: "review-step-label" }, s.label),
          h("span", { class: "review-step-detail" }, s.detail)),
      ];
      return h("li", { class: `review-step is-${s.state}` },
        s.href ? h("a", { href: s.href, class: "review-step-link" }, ...inner)
          : h("div", { class: "review-step-link" }, ...inner));
    })));
}

export async function render({ api, loan, panel, loanId }) {
  const blockers = loan.blocking_reasons;
  const [proposalsRes, artsRes, tasksRes] = await Promise.all([
    api.proposals(loanId).catch(() => ({ items: [] })),
    api.artifacts(loanId).catch(() => ({ items: [] })),
    api.loanTasks(loanId).catch(() => ({ items: [] })),
  ]);
  const steps = deriveReviewWorkflowSteps(loan, {
    proposals: proposalsRes.items || [],
    artifacts: artsRes.items || [],
    tasks: tasksRes.items || [],
  });

  mount(panel,
    reviewStepper(steps),
    h("div", { class: "grid-2" },
      section("Readiness",
        h("p", { class: "readiness-line" }, pill(loan.readiness), " ", tech(h("span", {}, titleCase(loan.readiness_reason || "")))),
        blockers.length
          ? h("ul", { class: "blockers" }, blockers.map((b) => h("li", {}, tech(h("span", { class: "code" }, b.rule_id || b.code)), h("span", {}, b.message))))
          : h("p", { class: "t-ok" }, "No blocking reasons on the current version."),
        h("p", { class: "hint" }, "Release to funding is never available in this system. The furthest state is Ready for external review, which requires a separate human approval.")),
      tech(section("Next actions for you",
        loan.allowed_actions.length
          ? h("ul", { class: "actions-list" }, loan.allowed_actions.map((a) => {
            const [t, label] = ACTION_LINK[a] || ["overview", titleCase(a)];
            return h("li", {}, h("a", { class: "btn btn-block", href: `#/loans/${loanId}/${t}` }, label));
          }))
          : h("p", { class: "empty-inline" }, "Your role has no actions on this loan right now. The server decides which actions are allowed.")))),
    section("Fees: first estimate vs final closing disclosure", feeTable(loan)),
    section("Version history",
      h("p", { class: "hint" }, "Every approved change creates a new version. Earlier versions are kept and can't be edited."),
      table({ caption: "Loan versions", columns: [
        { label: "Version", render: (v) => h("strong", {}, `v${v.version}`) },
        { label: "Cause", render: (v) => describeCause(v.cause) },
        { label: "By", render: (v) => who(v.created_by) },
        { label: "At", render: (v) => when(v.created_at) },
        { label: "Snapshot", tech: true, render: (v) => mono(shortHash(v.snapshot_hash, 12), v.snapshot_hash) },
        { label: "", tech: true, render: (v) => h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: () => showVersion(api, loanId, v.version) }, "Inspect") },
      ], rows: [...loan.versions].reverse() })));
}

const TOLERANCE_PLAIN = { ZERO: "No", TEN_PERCENT: "Up to 10% as a group", UNLIMITED: "Yes" };

function describeCause(cause) {
  if (!cause) return "—";
  if (cause === "loan.created") return "Loan created";
  if (cause.startsWith("evidence.received:")) return "Evidence applied";
  if (cause.startsWith("commit:")) return "Approved proposal committed";
  return cause;
}

export function feeTable(loan) {
  const { hasCd, rows } = buildFeeComparisonRows(loan);
  if (!hasCd) return h("p", { class: "empty-inline" }, "No Closing Disclosure has been applied to this loan yet. Upload one in Evidence.");
  return table({ caption: "Fee comparison", columns: [
    { label: "Fee", render: (r) => r.label },
    { label: "Section", tech: true, render: (r) => r.section },
    { label: "May it go up?", render: (r) => TOLERANCE_PLAIN[r.toleranceCategory] || titleCase(r.toleranceCategory) },
    { label: "First estimate", num: true, render: (r) => r.leMinor === null ? h("span", { class: "t-warn" }, "not disclosed") : money(r.leMinor) },
    { label: "Final", num: true, render: (r) => r.cdMinor === null ? "—" : money(r.cdMinor) },
    { label: "Change", num: true, render: (r) => {
      if (r.deltaMinor === null) return h("span", { class: "t-muted" }, "—");
      return h("span", { class: r.deltaMinor > 0 ? "t-block" : r.deltaMinor < 0 ? "t-ok" : "" }, r.deltaMinor === 0 ? "—" : signedMoney(r.deltaMinor));
    } },
  ], rows, empty: "No fee lines recorded." });
}

async function showVersion(api, loanId, version) {
  const body = h("div", {}, h("p", {}, "Loading…"));
  const p = dialog({ title: `Version ${version}`, wide: true, body, actions: [{ label: "Close", value: "close", submit: true }] });
  async function loadVersion() {
    mount(body, h("p", {}, "Loading…"));
    try {
      const v = await api.loanVersion(loanId, version);
      const s = v.snapshot;
      const disc = s.disclosures?.cd?.disclosed;
      mount(body, kv([
        ["Snapshot hash", mono(v.snapshot_hash)], ["Cause", v.cause], ["Created by", who(v.created_by)], ["Created", when(v.created_at)],
        ["Cure credit", money(s.cure_credit_minor)],
        ["CD APR", disc ? `${disc.apr_pct}%` : "—"], ["CD finance charge", disc ? money(disc.finance_charge_minor) : "—"],
        ["CD amount financed", disc ? money(disc.amount_financed_minor) : "—"],
        ["Payment destination", s.payment_destination ? `${s.payment_destination.ref} (${titleCase(s.payment_destination.verification)})` : "—"],
      ]), h("h3", { class: "mini" }, "Snapshot"), h("pre", { class: "json" }, JSON.stringify(s, null, 2)));
    } catch (err) { mount(body, errorState(err, loadVersion)); }
  }
  await loadVersion();
  await p;
}
