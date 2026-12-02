import { h, mount, money, signedMoney, pill, section, table, titleCase, when, mono, shortHash, toast, dialog, field, kv } from "../../dom.js";
import { errorState, loading } from "../../states.js";
import { newKey } from "../../api.js";
import { classifyFinding, explainFeeDiscrepancies } from "../ledger-model.js";

const PATH_LABEL = {
  cure_credit_minor: "Tolerance cure credit", "disclosures.cd.disclosed.apr_pct": "Disclosed APR",
  "disclosures.cd.disclosed.finance_charge_minor": "Disclosed finance charge", "disclosures.cd.disclosed.amount_financed_minor": "Disclosed amount financed",
};
export function changeLabel(path) {
  if (PATH_LABEL[path]) return PATH_LABEL[path];
  const m = /^disclosures\.cd\.fees\.(\w+)\.amount_minor$/.exec(path);
  return m ? `CD fee · ${titleCase(m[1])}` : path;
}
export function changeValue(path, v) {
  if (v === null || v === undefined) return "—";
  if (path.endsWith("apr_pct")) return `${v}%`;
  if (path.endsWith("_minor")) return money(v);
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

/** Shared server-derived fee discrepancy and cure attribution summary. */
export function discrepancyBreakdown(loan, evaluation) {
  const d = explainFeeDiscrepancies(loan, evaluation);
  if (!d.hasEvaluation) return null;
  const rows = [
    ["Zero-tolerance increases", money(d.zeroToleranceMinor)],
    ["10% bucket excess", money(d.tenPercentExcessMinor)],
    ["Required TRID cure", h("strong", {}, money(d.requiredCureMinor))],
    ["Committed cure credit", money(d.committedCureMinor)],
    ["Remaining shortfall", h("strong", { class: d.shortfallMinor ? "t-block" : "t-ok" }, money(d.shortfallMinor))],
    ["Separate FC understatement", h("strong", { class: d.fcBlocking ? "t-block" : "t-ok" }, money(d.fcUnderstatementMinor))],
  ];
  const notes = [];
  if (d.increasedCount || d.decreasedCount || d.undisclosedOnLeCount) {
    notes.push(`${d.increasedCount} fee increase(s), ${d.decreasedCount} decrease(s)${d.undisclosedOnLeCount ? `, ${d.undisclosedOnLeCount} not disclosed on LE` : ""}.`);
  }
  if (d.cureSatisfied && d.curedCount) {
    notes.push(`Cure credit satisfies the required tolerance cure; ${d.curedCount} underlying fee breach(es) remain recorded as cured non-blocking facts.`);
  }
  notes.push("Finance-charge understatement is a separate disclosure accuracy check and is never netted into the TRID tolerance cure.");

  return h("div", { class: "discrepancy-box" },
    h("h3", { class: "mini" }, "Fee discrepancy & cure attribution"),
    kv(rows),
    h("p", { class: "hint" }, notes.join(" ")));
}

export async function render({ api, me, loan, panel, loanId, reload, setBusy, go }) {
  if (!loan.latest_evaluation_id) {
    const canRun = loan.allowed_actions.includes("RUN_EVALUATION");
    mount(panel, h("div", { class: "state state-empty" },
      h("h2", {}, loan.readiness_reason === "DISCLOSURE_HOLD" ? "Waiting for the latest disclosure" : "No evaluation for the current version"),
      h("p", {}, loan.blocking_reasons[0]?.message || "The deterministic arbiter has not evaluated this version yet."),
      canRun ? h("button", { type: "button", class: "btn btn-primary", onclick: runEval }, `Evaluate version ${loan.version}`) : null));
    return;
  }
  mount(panel, loading("Loading evaluation"));
  let ev, history;
  try {
    [ev, history] = await Promise.all([api.evaluation(loan.latest_evaluation_id), api.evaluations(loanId)]);
  } catch (err) { mount(panel, errorState(err, () => reload())); return; }

  const f = Object.fromEntries(ev.findings.map((x) => [x.rule_id, x]));
  const cure = f.TRID_CURE?.intermediates || {};
  const fc = f.FINANCE_CHARGE;
  const apr = ev.apr || {};
  const canPropose = loan.allowed_actions.includes("PROPOSE_CORRECTION");

  mount(panel,
    h("div", { class: "eval-head" },
      h("div", {}, pill(ev.status), " ", h("span", {}, `Evaluation of version ${ev.loan_version}`), ev.is_current ? null : h("span", { class: "pill pill-warn" }, "Not current")),
      h("div", { class: "hint" }, `Rule pack ${ev.rule_pack_id} · ${ev.engine_version} · as of ${ev.as_of} · result `, mono(shortHash(ev.result_hash, 12), ev.result_hash))),
    h("div", { class: "figures" },
      figure("Required tolerance cure", money(ev.amounts.trid_cure_minor),
        `${money(cure.zero_tolerance_minor)} zero-tolerance + ${money(cure.ten_percent_excess_minor)} ten-percent excess`,
        cure.shortfall_minor ? "block" : "ok", cure.shortfall_minor ? `Shortfall ${money(cure.shortfall_minor)}` : "Fully credited"),
      figure("Finance-charge understatement", money(ev.amounts.finance_charge_understatement_minor),
        "A separate disclosure accuracy issue. It is not part of the tolerance cure.",
        fc?.status === "FAIL" ? "block" : "ok", fc ? titleCase(fc.status) : "—"),
      figure("APR", `${apr.original_pct ?? "—"}% → ${apr.computed_pct ?? "—"}%`,
        `Disclosed vs recomputed · Δ ${apr.delta_pp ?? "—"} pp`, apr.regular_check === "PASS" ? "ok" : "block",
        apr.regular_check ? `Tolerance check ${titleCase(apr.regular_check)}` : "")),
    discrepancyBreakdown(loan, ev),
    h("div", { class: "action-row" },
      canPropose ? h("button", { type: "button", class: "btn btn-primary", onclick: proposeCorrection }, "Prepare correction proposal") : null,
      me.actions.includes("evaluation.run") ? h("button", { type: "button", class: "btn", onclick: runEval }, `Re-evaluate version ${loan.version}`) : null,
      h("p", { class: "hint" }, "All figures come from the deterministic arbiter. Agents and humans can propose corrections; nothing changes until a separate approver approves.")),
    section("Findings", h("div", { class: "findings" }, ev.findings.map(findingCard))),
    section("Evaluation history", table({ caption: "Evaluations", columns: [
      { label: "Evaluation", render: (e) => mono(e.evaluation_id) },
      { label: "Version", render: (e) => `v${e.loan_version}` },
      { label: "Status", render: (e) => pill(e.status) },
      { label: "Result hash", render: (e) => mono(shortHash(e.result_hash, 12), e.result_hash) },
      { label: "At", render: (e) => when(e.created_at) },
    ], rows: history.items })));

  async function runEval() {
    try {
      const r = await api.evaluate(loanId, loan.version);
      toast(`Evaluated version ${r.loan_version}: ${titleCase(r.status)}.`, r.status === "HELD" ? "warn" : "ok");
      reload({ quiet: true });
    } catch (err) { toast(err.code === "STALE_VERSION" ? "The loan changed. Refreshing." : err.message, "block"); reload({ quiet: true }); }
  }

  async function proposeCorrection() {
    setBusy(true);
    let preview;
    try { preview = await api.correctionPreview(loanId); } catch (err) { setBusy(false); toast(err.message, "block"); return; }
    if (!preview.suggested_ops.length) { setBusy(false); toast("The arbiter has no correction to propose for this version.", "info"); return; }
    const reason = h("textarea", { class: "input", rows: "2", maxlength: "300" }, "Apply arbiter-computed cure and corrected disclosed terms.");
    const pp = preview.policy_preview;
    const choice = await dialog({ title: "Correction proposal", wide: true, body: h("div", {},
      h("p", {}, `Bound to version ${preview.expected_version} and evaluation `, mono(preview.evaluation_id), ". It will wait for a separate human approver."),
      changesTable(pp?.changes || []),
      pp && !pp.allowed ? h("div", { class: "notice notice-warn" }, "Policy preview: ", (pp.reasons || []).join(", ")) : null,
      field({ label: "Reason", id: "prop-reason", input: reason })),
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Submit for approval", value: "go", tone: "primary", submit: true }] });
    setBusy(false);
    if (choice !== "go") return;
    try {
      const p = await api.propose(loanId, { action_type: "CORRECTION", expected_version: preview.expected_version, evaluation_id: preview.evaluation_id,
        ops: preview.suggested_ops, reason: reason.value }, newKey("prop"));
      toast(`Proposal ${p.proposal_id} is pending review.`, "ok");
      go(`#/loans/${loanId}/proposals`);
    } catch (err) {
      if (err.code === "POLICY_DENIED") toast(`Blocked by policy: ${(err.details.reasons || []).join(", ")}`, "block");
      else toast(err.message, "block");
      reload({ quiet: true });
    }
  }
}

export function changesTable(changes) {
  return table({ caption: "Proposed changes", columns: [
    { label: "Field", render: (c) => changeLabel(c.path) },
    { label: "Before", num: true, render: (c) => changeValue(c.path, c.before) },
    { label: "After", num: true, render: (c) => h("strong", {}, changeValue(c.path, c.after)) },
    { label: "Change", num: true, render: (c) => c.delta_minor !== undefined ? signedMoney(c.delta_minor)
      : (typeof c.before === "number" && typeof c.after === "number" && c.path.endsWith("_minor")) ? signedMoney(c.after - c.before) : "" },
  ], rows: changes, empty: "No changes." });
}

function figure(label, value, detail, tone, status) {
  return h("div", { class: `figure figure-${tone}` }, h("span", { class: "figure-label" }, label), h("strong", { class: "figure-value" }, value),
    h("span", { class: "figure-detail" }, detail), status ? h("span", { class: "figure-status" }, status) : null);
}

function findingCard(x) {
  const cls = classifyFinding(x);
  return h("details", { class: `finding finding-${cls.tone}` },
    h("summary", {}, pill(x.status), h("strong", {}, x.rule_id), h("span", { class: "finding-summary" }, x.summary),
      x.amount_minor !== null && x.amount_minor !== undefined ? h("span", { class: "finding-amt" }, money(x.amount_minor)) : null,
      cls.badge ? h("span", { class: `pill pill-${cls.tone}` }, cls.badge) : null),
    h("div", { class: "finding-body" },
      kv([["Severity", titleCase(x.severity)], ["State", titleCase(x.state)], ["Applicability", x.applicability?.reason || "—"],
        ["Rule version", x.rule_version], ["Evidence", x.evidence_refs?.length ? x.evidence_refs.join(", ") : "—"]]),
      h("h3", { class: "mini" }, "Inputs"), h("pre", { class: "json" }, JSON.stringify(x.inputs, null, 2)),
      h("h3", { class: "mini" }, "Intermediates"), h("pre", { class: "json" }, JSON.stringify(x.intermediates, null, 2))));
}
