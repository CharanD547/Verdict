/* The flagship investigation workspace.
 *
 * Everything financial is read from the current evaluation: the server supplies
 * the per-fee baseline, disclosed amount, excess and cure. The browser joins
 * those lines to the loan's fee labels and renders them; it does not recompute
 * a cure, an APR or a tolerance.
 *
 * Instrument composition: findings index | disclosure examination | evidence
 * inspector, three simultaneous panes.
 * Ledger composition: numbered findings register | facing-page disclosure
 * spread, with the evidence and calculation band ruled underneath.
 */
import {
  api, comp, esc, can, canDecide, canCreateLoan, role, loanBundle, feeRows,
  money, plainMoney, signedMoney, percent, shortDate, dateTime, titleCase,
  readinessLabel, badge, statusBadge, toneFor, paint, loading, errorNotice,
  wireRetry, sheet, toast, notice, plural, proposalChanges, isStale, relatedTask,
  tabRow, busy, findingHeadline, taskReceipt,
} from "../core.js";
import { TASK_KINDS, taskFields, taskLabel } from "../../../../r7/core/contracts.js";
import { journeyMarkup, nextActionView, stageCopy } from "../guidance.js";

const state = { loanId: null, tab: "examine", selected: null, data: null };

const RULE_TITLE = {
  TRID_ZERO: "Zero-tolerance fees",
  TRID_TEN: "Ten-percent cumulative tolerance",
  TRID_CURE: "Total tolerance cure",
  APR_REGULAR: "APR accuracy",
  FINANCE_CHARGE: "Finance charge",
  HAZARD_INSURANCE: "Hazard insurance",
  DTI_SENSITIVITY: "Debt-to-income sensitivity",
};

const ruleTitle = (rule) => RULE_TITLE[rule] || titleCase(String(rule || "Finding").replace(/_/g, " "));
const taskName = (task) => task.state === "VALIDATED"
  ? `${TASK_KINDS[task.kind]?.label || "Evidence"} recorded`
  : taskLabel(task.kind);
const TABS = [["examine", "Examination"], ["documents", "Documents"], ["requests", "Requests"], ["correction", "Correction"], ["history", "History"]];

const statusCopy = (readiness) => ({
  HELD: "Held for correction",
  REVIEW_READY: "Awaiting independent confirmation",
  READY_FOR_EXTERNAL_REVIEW: "Ready for external review",
  INCOMPLETE: "Incomplete",
  COLLECTING: "Collecting documents",
  EVALUATING: "Checking documents",
}[readiness] || readinessLabel(readiness));

const firstFail = (findings) => findings.find((finding) => finding.blocking)?.finding_id || findings.find((finding) => finding.status === "FAIL")?.finding_id || findings[0]?.finding_id || null;

/* Every action control derives from the same server workflow projection as the
 * next-step banner. An evaluation's allowed_actions describe what was possible
 * when it ran, not what is still available on the case. */
function caseActions(data) {
  const next = nextActionView(data.loan.workflow || {});
  const actionable = next.actionable;
  const raw = actionable ? next.raw : "";
  return {
    next,
    raw,
    actionable,
    pending: data.proposals.some((proposal) => String(proposal.status || "").startsWith("PENDING")),
    prepare: raw === "PROPOSE_CORRECTION",
    request: raw === "REQUEST_EVIDENCE",
    reconcile: raw === "RUN_EVALUATION",
    ready: raw === "PROPOSE_READY_FOR_EXTERNAL_REVIEW",
    decide: raw === "DECIDE_PROPOSAL",
  };
}

export async function viewInvestigation(loanId, tab = "examine") {
  paint(loading("Reading the case and its evidence"));
  try {
    const data = await loanBundle(loanId);
    state.loanId = loanId;
    state.data = data;
    state.tab = TABS.some(([id]) => id === tab) ? tab : "examine";
    state.selected = firstFail(data.findings);
    paint(frame(data));
    renderBody();
  } catch (error) {
    console.error(error);
    paint(`<div class="page">${errorNotice(error, { retry: "Try again" })}</div>`);
    wireRetry(() => viewInvestigation(loanId, tab));
  }
}

/* ── header ─────────────────────────────────────────────────────────────── */

function frame(data) {
  const { loan, evaluation, findings, tasks, proposals, audit } = data;
  const amounts = evaluation?.amounts || {};
  const apr = evaluation?.apr || {};
  const blocking = findings.filter((finding) => finding.blocking);
  const ledger = comp === "ledger";
  const workflow = loan.workflow || {};
  const next = nextActionView(workflow);
  const journey = journeyMarkup(loan, evaluation, proposals);
  const held = loan.readiness === "HELD" || blocking.length > 0;
  const blockingCount = blocking.length || findings.filter((f) => f.status === "FAIL").length;
  const heldReason = evaluation?.held_reason;
  const heldVerb = blockingCount === 1 ? "remains" : "remain";
  const blockingCopy = blocking.length
    ? `${blocking.slice(0, 2).map(findingHeadline).join(" ")}${blocking.length > 2 ? ` ${plural(blocking.length - 2, "other blocking finding")} ${heldVerb}.` : ""}`
    : "";
  const heldCopy = heldReason === "BLOCKING_FINDINGS" && blockingCopy
    ? blockingCopy
    : heldReason && !/^[A-Z0-9_]+$/.test(heldReason)
      ? heldReason
      : `${plural(blockingCount, "fee difference")} ${heldVerb} on version ${loan.version}.`;
  const why = !evaluation?.evaluation_id
    ? "No reconciliation exists yet. Upload the Closing Disclosure to evaluate this version."
    : held
      ? heldCopy
      : `${loan.readiness === "READY_FOR_EXTERNAL_REVIEW" ? "All blocking findings are cleared. External review is the next step." : "No blocking finding remains on this version."}`;
  const counts = {
    examine: findings.filter((f) => f.status === "FAIL").length || null,
    requests: tasks.length || null,
    correction: proposals.length || null,
    history: audit.length || null,
  };

  const figures = `
    <div class="case-figures">
      <div class="cf"><span>Required cure</span><strong class="num">${esc(plainMoney(amounts.trid_cure_minor))}</strong><small>Server computation</small></div>
      <div class="cf"><span>Cure credit recorded</span><strong class="num">${esc(plainMoney(loan.snapshot?.cure_credit_minor))}</strong><small>Applied on this version</small></div>
      <div class="cf${amounts.trid_cure_shortfall_minor ? " cf--bad" : ""}"><span>Shortfall</span><strong class="num">${esc(plainMoney(amounts.trid_cure_shortfall_minor ?? 0))}</strong><small>${amounts.trid_cure_shortfall_minor ? "Needs a correction" : "Covered"}</small></div>
      <div class="cf${amounts.finance_charge_understatement_minor ? " cf--bad" : ""}"><span>Finance-charge understatement</span><strong class="num">${esc(plainMoney(amounts.finance_charge_understatement_minor ?? 0))}</strong><small>Separate from the fee cure</small></div>
      <div class="cf"><span>APR disclosed / computed</span><strong class="num num--sm">${esc(percent(apr.original_pct))} / ${esc(percent(apr.computed_pct))}</strong><small>Δ ${esc(String(apr.delta_pp ?? "—"))} pp</small></div>
    </div>`;

  if (ledger) {
    return `<div class="page inv inv--l">
      <header class="l-folio"><p>Case examination · ${esc(loan.external_ref || "")}</p><p>Version ${esc(loan.version)} · ${esc(evaluation?.evaluation_id || "no evaluation")}</p></header>
      <header class="case-head case-head--l">
        <div class="case-head__main">
          <p class="kicker">${esc(titleCase(loan.product_type || ""))} · closing ${esc(shortDate(loan.closing_date))}</p>
          <h1>${esc(loan.external_ref || "Closing file")}</h1>
          <p class="case-head__why">${esc(why)}</p>
        </div>
        <aside class="case-head__stamp">
          <span class="stamp stamp--${esc(toneFor(loan.readiness))}">${esc(statusCopy(loan.readiness))}</span>
          <p class="fine">Release ${loan.release_allowed ? "allowed" : "not allowed"} by this system · funding happens elsewhere</p>
          <p class="fine">Stage: ${esc(stageCopy(workflow.stage) || "not reported")}</p>
        </aside>
      </header>
      ${figures}
      ${nextStep(next, loan)}
      ${journey}
      ${tabRow(TABS.map(([id, label]) => [id, label, counts[id]]), state.tab, `#/loans/${esc(loan.loan_id)}`)}
      <div id="inv-body" data-tab="${esc(state.tab)}"></div>
    </div>`;
  }

  return `<div class="page inv inv--i">
    <header class="case-head">
      <div class="case-head__main">
        <p class="kicker">${esc(titleCase(loan.product_type || ""))} · closing ${esc(shortDate(loan.closing_date))}</p>
        <div class="case-head__title"><h1>${esc(loan.external_ref || "Closing file")}</h1>${statusBadge(loan.readiness)}</div>
        <p class="case-head__why">${esc(why)}</p>
      </div>
      <div class="case-head__act">
        ${canDecide() && proposals.some((p) => String(p.status).startsWith("PENDING")) ? `<a class="btn" href="#/approvals">Approvals</a>` : ""}
        ${canCreateLoan() ? `<a class="btn btn--quiet" href="#/loans/new">New loan</a>` : ""}
      </div>
    </header>
    ${figures}
    ${nextStep(next, loan)}
    ${journey}
    <p class="case-release">${esc(loan.release_allowed ? "Release reported as allowed." : "Release stays blocked outside Verdict. No funds are moved here.")} <span class="fine">Version ${esc(loan.version)} · ${esc(evaluation?.evaluation_id || "not evaluated")}${evaluation?.calc_receipt_id ? ` · calculation ${esc(evaluation.calc_receipt_id)}` : ""}</span></p>
    ${tabRow(TABS.map(([id, label]) => [id, label, counts[id]]), state.tab, `#/loans/${esc(loan.loan_id)}`)}
    <div id="inv-body" data-tab="${esc(state.tab)}"></div>
  </div>`;
}

function nextStep(next, loan) {
  if (!next.raw) {
    return `<section class="next-step" aria-label="Current stage">
      <div><span class="next-step__k">Current stage</span><strong class="next-step__label">${esc(stageCopy(next.stage) || "Case in preparation")}</strong>
        <p class="next-step__hint">${esc(next.hint)}</p></div>
      <div class="next-step__act">${next.owner ? `<span class="next-step__owner">Responsible · ${esc(titleCase(next.owner))}</span>` : ""}</div>
    </section>`;
  }
  const id = loan.loan_id;
  let control = `<span class="next-step__owner">${next.actionable ? "Yours to take" : next.owner ? `Waiting on ${esc(titleCase(next.owner))}` : "No further action is assigned"}</span>`;
  if (next.actionable) {
    if (next.raw === "UPLOAD_ARTIFACT" || next.raw === "UPLOAD_CLOSING_DISCLOSURE") control = `<a class="btn btn--primary" href="#/loans/${esc(id)}/documents">Upload the disclosure</a>`;
    else if (next.raw === "RUN_EVALUATION") control = `<button class="btn btn--primary" type="button" data-action="reconcile">Run reconciliation</button>`;
    else if (next.raw === "PROPOSE_CORRECTION") control = `<button class="btn btn--primary" type="button" data-action="prepare">Prepare the correction</button>`;
    else if (next.raw === "REQUEST_EVIDENCE") control = `<button class="btn" type="button" data-action="request">Request evidence</button>`;
    else if (next.raw === "PROPOSE_READY_FOR_EXTERNAL_REVIEW") control = `<button class="btn" type="button" data-action="ready">Propose ready for review</button>`;
    else if (next.raw === "DECIDE_PROPOSAL") control = `<a class="btn btn--primary" href="#/approvals">Open approvals</a>`;
  } else if (next.raw === "DECIDE_PROPOSAL") {
    control = `<a class="btn" href="#/approvals">Independent approval</a>`;
  }
  return `<section class="next-step" aria-label="Next required action">
    <div><span class="next-step__k">Next required action</span><strong class="next-step__label">${esc(next.label)}</strong>
      <p class="next-step__hint">${esc(next.hint)}</p></div>
    <div class="next-step__act">${control}</div>
  </section>`;
}

/* ── body ───────────────────────────────────────────────────────────────── */

function renderBody() {
  const host = document.getElementById("inv-body");
  if (!host) return;
  const { findings } = state.data;
  if (state.tab === "examine" && findings.length && !findings.some((f) => f.finding_id === state.selected)) {
    state.selected = firstFail(findings);
  }
  host.innerHTML = {
    examine: examine,
    documents: documents,
    requests: requests,
    correction: correction,
    history: history,
  }[state.tab]?.(state.data) || examine(state.data);
  wireBody();
}

function findingButton(data, finding) {
  const selected = state.selected;
  const index = data.findings.indexOf(finding);
  const historical = ["RESOLVED", "SUPERSEDED", "CLOSED"].includes(String(finding.state || "").toUpperCase());
  return `<button type="button" class="finding${finding.finding_id === selected ? " is-selected" : ""}${historical ? " is-historical" : ""}" data-finding="${esc(finding.finding_id)}" aria-pressed="${finding.finding_id === selected}">
    <span class="finding__n">${String(index + 1).padStart(2, "0")}</span>
    <span class="finding__body">
      <span class="finding__rule">${esc(ruleTitle(finding.rule_id))}</span>
      <span class="finding__sum">${esc(findingHeadline(finding, data.loan))}</span>
      ${historical ? `<span class="finding__state">${esc(titleCase(finding.state))} · kept in the record</span>` : ""}
    </span>
    <span class="finding__right">
      ${badge(finding.status, toneFor(finding.status))}
      <b class="num">${finding.amount_minor ? esc(signedMoney(finding.amount_minor)) : "—"}</b>
    </span>
  </button>`;
}

function findingIndex(data) {
  const current = data.findings;
  const blocking = current.filter((finding) => finding.blocking);
  const openNonBlocking = current.filter((finding) => !finding.blocking && finding.status === "FAIL");
  const clear = current.filter((finding) => !finding.blocking && finding.status !== "FAIL");
  const group = (label, items, tone = "") => `<div class="finding-group${tone ? ` finding-group--${tone}` : ""}"><span>${esc(label)}</span><span>${esc(plural(items.length, "finding"))}</span></div>
    ${items.map((finding) => findingButton(data, finding)).join("")}`;
  return `<div class="finding-index" role="group" aria-label="Findings, grouped by current effect">
    ${blocking.length ? group("Currently blocking", blocking) : `<div class="finding-group"><span>Currently blocking</span><span>None</span></div>`}
    ${openNonBlocking.length ? group("Open, not blocking", openNonBlocking, "history") : ""}
    ${clear.length ? group("Clear on this version", clear) : ""}
  </div>`;
}

function selectedFinding(data) {
  return data.findings.find((finding) => finding.finding_id === state.selected) || data.findings[0] || null;
}

function comparisonTable(data, finding) {
  const lines = finding.intermediates?.lines || [];
  const fees = feeRows(data.loan);
  const byKey = new Map(fees.map((fee) => [fee.key, fee]));
  if (!lines.length) return regulatoryPanel(data, finding);
  const total = finding.intermediates?.total_excess_minor;
  return `<div class="compare">
    <table class="dt dt--compare">
      <caption class="sr-only">Loan Estimate against Closing Disclosure for ${esc(ruleTitle(finding.rule_id))}</caption>
      <thead><tr><th>Fee</th><th class="num">Loan Estimate</th><th class="num">Closing Disclosure</th><th class="num">Movement</th><th>Tolerance</th></tr></thead>
      <tbody>${lines.map((line) => {
        const fee = byKey.get(line.fee_key);
        return `<tr${line.excess_minor ? ' class="is-moved"' : ""}>
          <td data-label="Fee"><span class="fee-label">${esc(fee?.label || line.fee_key)}</span>
            <span class="fine mono">${esc(line.fee_key)} · section ${esc(fee?.section || "—")}</span></td>
          <td data-label="Loan Estimate" class="num">${esc(plainMoney(line.baseline_minor))}</td>
          <td data-label="Closing Disclosure" class="num">${esc(plainMoney(line.actual_minor))}</td>
          <td data-label="Movement" class="num ${line.excess_minor ? "num--bad" : "num--ok"}">${esc(line.excess_minor ? signedMoney(line.excess_minor) : "0.00")}</td>
          <td data-label="Tolerance">${esc(fee?.tolerance?.replace(/_/g, " ").toLowerCase() || "—")}</td>
        </tr>`;
      }).join("")}
        <tr class="compare__total"><td data-label="Total">Total excess in this category</td>
          <td class="num" data-label="Loan Estimate">—</td><td class="num" data-label="Closing Disclosure">—</td>
          <td class="num ${total ? "num--bad" : ""}" data-label="Movement">${esc(total ? signedMoney(total) : plainMoney(0))}</td>
          <td data-label="Tolerance">${esc(finding.status === "PASS" ? "Within tolerance" : "Exceeds tolerance")}</td></tr>
      </tbody>
    </table>
    <p class="fine">Both columns, the movement and the category total are server outputs for version ${esc(data.loan.version)}.
      Movement is the excess in this tolerance category; the interface does not recompute it.</p>
  </div>`;
}

function regulatoryPanel(data, finding) {
  const accuracy = data.evaluation?.regulatory_accuracy || {};
  const detail = finding.rule_id === "APR_REGULAR" ? accuracy.apr : finding.rule_id === "FINANCE_CHARGE" ? accuracy.finance_charge : null;
  return `<div class="reg">
    <div class="reg__head">
      <p class="kicker">Regulatory check · ${esc(finding.rule_id)}</p>
      <h2>${esc(ruleTitle(finding.rule_id))}</h2>
      <p>${esc(finding.summary || "The server reported this check without a fee line calculation.")}</p>
    </div>
    ${detail ? `<dl class="reg__grid">
      ${detail.disclosed_pct != null ? `<div><dt>Disclosed</dt><dd class="num">${esc(percent(detail.disclosed_pct))}</dd></div>` : ""}
      ${detail.computed_pct != null ? `<div><dt>Computed</dt><dd class="num">${esc(percent(detail.computed_pct))}</dd></div>` : ""}
      ${detail.delta_pp != null ? `<div><dt>Difference</dt><dd class="num">${esc(String(detail.delta_pp))} pp</dd></div>` : ""}
      ${detail.tolerance_pp != null ? `<div><dt>Tolerance</dt><dd class="num">${esc(String(detail.tolerance_pp))} pp</dd></div>` : ""}
      ${detail.understatement_minor != null ? `<div><dt>Understatement</dt><dd class="num">${esc(plainMoney(detail.understatement_minor))}</dd></div>` : ""}
      ${detail.tolerance_minor != null ? `<div><dt>Tolerance</dt><dd class="num">${esc(plainMoney(detail.tolerance_minor))}</dd></div>` : ""}
      ${detail.disclosed_minor != null ? `<div><dt>Disclosed finance charge</dt><dd class="num">${esc(plainMoney(detail.disclosed_minor))}</dd></div>` : ""}
      ${detail.computed_minor != null ? `<div><dt>Computed finance charge</dt><dd class="num">${esc(plainMoney(detail.computed_minor))}</dd></div>` : ""}
    </dl>
    <p class="reg__consequence">${esc(detail.consequence || "")}</p>
    ${(detail.citations || []).length ? `<p class="fine mono">${esc(detail.citations.join(" · "))}</p>` : ""}`
      : `<p class="quiet">No further structured detail is exposed for this finding. Its summary and applicability are shown; the interface does not invent a calculation.</p>`}
  </div>`;
}

function evidenceBlock(data, finding) {
  const rows = (finding.evidence_refs || []).map((ref) => {
    const match = /^(cd|le)\.fees\.(.+)$/.exec(ref);
    if (!match) return `<li><p class="mono">${esc(ref)}</p><p class="fine">Server record reference.</p></li>`;
    const doc = data.loan.snapshot?.disclosures?.[match[1]];
    const fee = (doc?.fees || []).find((item) => item.fee_key === match[2]);
    if (!fee) return `<li><p class="mono">${esc(ref)}</p><p class="fine">Referenced entry is not present on the current snapshot.</p></li>`;
    return `<li class="evidence">
      <p class="evidence__doc">${match[1] === "cd" ? "Closing Disclosure" : "Loan Estimate"} · revision ${esc(doc?.revision ?? "—")} <span>issued ${esc(shortDate(doc?.issued_on))}</span></p>
      <p class="evidence__label">${esc(fee.label)}</p>
      <dl class="evidence__fields">
        <div><dt>Section</dt><dd>${esc(fee.section || "—")}</dd></div>
        <div><dt>Amount</dt><dd class="num">${esc(plainMoney(fee.amount_minor))}</dd></div>
        <div><dt>Tolerance</dt><dd>${esc(String(fee.tolerance_category || "").replace(/_/g, " ").toLowerCase())}</dd></div>
        <div><dt>Provider</dt><dd>${esc(String(fee.provider_choice || "").replace(/_/g, " ").toLowerCase())}</dd></div>
        <div><dt>Payer</dt><dd>${esc(String(fee.payer || "").toLowerCase())}</dd></div>
        <div><dt>Finance charge</dt><dd>${fee.finance_charge ? "Included" : "Not included"}</dd></div>
      </dl>
      <p class="fine">Provenance is the document revision and the extracted field. The server exposes no page coordinates, so none are drawn.</p>
    </li>`;
  });
  return `<section class="inspect__section">
    <h3>Evidence</h3>
    ${rows.length ? `<ul class="evidence-list">${rows.join("")}</ul>` : `<p class="quiet">No evidence reference is attached to this finding.</p>`}
  </section>`;
}

function calcBlock(finding) {
  const lines = finding.intermediates?.lines || [];
  return `<section class="inspect__section">
    <h3>Calculation</h3>
    <p class="inspect__applic">${esc(finding.applicability?.reason || "Applicability was not reported.")}</p>
    ${lines.length ? `<table class="mini-calc"><thead><tr><th>Fee key</th><th class="num">Baseline</th><th class="num">Actual</th><th class="num">Excess</th></tr></thead>
      <tbody>${lines.map((line) => `<tr><td class="mono">${esc(line.fee_key)}</td><td class="num">${esc(plainMoney(line.baseline_minor))}</td>
        <td class="num">${esc(plainMoney(line.actual_minor))}</td><td class="num">${line.excess_minor ? esc(signedMoney(line.excess_minor)) : "0.00"}</td></tr>`).join("")}</tbody></table>` : ""}
    <details class="tech"><summary>Rule and hashes</summary>
      <dl><dt>Rule</dt><dd class="mono">${esc(finding.rule_id)} v${esc(finding.rule_version || "—")}</dd>
        <dt>State</dt><dd>${esc(finding.state || "—")}</dd>
        <dt>Severity</dt><dd>${esc(finding.severity || "—")}</dd>
        <dt>Result hash</dt><dd class="mono">${esc(state.data.evaluation?.result_hash || "—")}</dd>
        <dt>Inputs hash</dt><dd class="mono">${esc(state.data.evaluation?.inputs_hash || "—")}</dd></dl>
    </details>
  </section>`;
}

function inspectPanel(data) {
  const finding = selectedFinding(data);
  if (!finding) return `<aside class="inspect"><p class="quiet">This case has no findings on the current version. Run reconciliation to check the documents.</p></aside>`;
  const task = relatedTask(data.tasks, finding);
  const actions = caseActions(data);
  const cureCovered = Boolean(state.data.evaluation?.evaluation_id) && Number(state.data.evaluation?.amounts?.trid_cure_shortfall_minor || 0) === 0;

  return `<aside class="inspect" aria-label="Evidence and action for the selected finding">
    <div class="inspect__head">
      <p class="kicker">Selected finding · ${esc(finding.finding_id || "")}</p>
      <h2>${esc(ruleTitle(finding.rule_id))}</h2>
      <div class="inspect__badges">${badge(finding.status, toneFor(finding.status))}${finding.blocking ? badge("Blocking", "bad") : badge("Non-blocking", "mute")}${finding.amount_minor ? `<b class="num">${esc(signedMoney(finding.amount_minor))}</b>` : ""}</div>
      <p>${esc(findingHeadline(finding, data.loan))}</p>
    </div>
    ${evidenceBlock(data, finding)}
    ${calcBlock(finding)}
    ${task ? `<section class="inspect__section"><h3>Related request</h3>
      <p><a href="#/loans/${esc(data.loan.loan_id)}/requests">${esc(taskName(task))}</a> · ${badge(titleCase(task.state), toneFor(task.state))}</p>
      <p class="fine">${esc(plural((task.submissions || []).length, "submission"))} · expires ${esc(shortDate(task.expires_at))}</p></section>`
      : `<section class="inspect__section"><h3>Related request</h3><p class="quiet">No counterparty request is attached to this finding.</p></section>`}
    <section class="inspect__section inspect__actions">
      <h3>Next action</h3>
      ${finding.status === "FAIL" && actions.prepare && !cureCovered ? `<button class="btn btn--primary" type="button" data-action="prepare">Prepare correction</button>` : ""}
      ${actions.request ? `<button class="btn" type="button" data-action="request">Request evidence</button>` : ""}
      ${actions.ready ? `<button class="btn" type="button" data-action="ready">Propose ready for review</button>` : ""}
      ${actions.decide || actions.pending && canDecide() ? `<a class="btn" href="#/approvals">Open approvals</a>` : ""}
      ${actions.reconcile ? `<button class="btn btn--quiet" type="button" data-action="reconcile">Re-run reconciliation</button>` : ""}
      <div id="action-status" role="status" aria-live="polite"></div>
      <p class="fine">${actions.actionable ? "You may propose. The server refuses a decision from the proposer." : actions.pending ? "A proposal is pending. A different account must decide it." : canDecide() ? "Decisions are made in Approvals against the proposal's own version and hash." : "No action is assigned to this account on this version."}</p>
    </section>
  </aside>`;
}

function examine(data) {
  if (!data.findings.length) {
    return `<section class="panel quiet quiet--box">
      <p>No findings on version ${esc(data.loan.version)}.</p>
      <p class="fine">${data.loan.readiness === "COLLECTING" ? "Upload the Closing Disclosure to reconcile this case." : "Reconciliation has not produced findings for the current documents."}</p>
      ${caseActions(data).reconcile ? `<button class="btn btn--primary" data-action="reconcile">Run reconciliation</button>` : ""}
    </section>`;
  }
  const finding = selectedFinding(data);
  const ledger = comp === "ledger";
  if (ledger) {
    return `${findingIndex(data)}
      <section class="exam exam--l">
        <header class="exam__head">
          <p class="kicker">Disclosure examination · version ${esc(data.loan.version)}</p>
          <h2>${esc(ruleTitle(finding.rule_id))}</h2>
          <p>${esc(findingHeadline(finding, data.loan))}</p>
        </header>
        ${comparisonTable(data, finding)}
      </section>
      ${inspectPanel(data)}`;
  }
  return `${findingIndex(data)}
    <section class="exam">
      <header class="exam__head">
        <div><p class="kicker">Disclosure examination · version ${esc(data.loan.version)}</p>
          <h2>${esc(ruleTitle(finding.rule_id))}</h2></div>
        <span class="fine">${esc(plural((finding.intermediates?.lines || []).length, "fee line"))}</span>
      </header>
      ${comparisonTable(data, finding)}
    </section>
    ${inspectPanel(data)}`;
}

/* ── documents ──────────────────────────────────────────────────────────── */

function documentPanel(doc, kind, loan) {
  if (!doc) {
    return `<section class="doc doc--missing">
      <p class="doc__kind">${esc(kind)}</p>
      <h2>${esc(kind)} is not on this case</h2>
      <p class="quiet">${kind === "Closing Disclosure" ? "Reconciliation cannot produce fee findings until the lender's disclosure is uploaded and processed." : "The Loan Estimate is the baseline; without it, tolerance checks cannot run."}</p>
    </section>`;
  }
  const disclosed = doc.disclosed || {};
  return `<section class="doc">
    <header class="doc__head">
      <p class="doc__kind">${esc(kind)}</p>
      <p class="fine">Revision ${esc(doc.revision)} · issued ${esc(shortDate(doc.issued_on))}</p>
    </header>
    <dl class="doc__terms">
      <div><dt>APR</dt><dd class="num">${esc(percent(disclosed.apr_pct))}</dd></div>
      <div><dt>Finance charge</dt><dd class="num">${esc(plainMoney(disclosed.finance_charge_minor))}</dd></div>
      <div><dt>Amount financed</dt><dd class="num">${esc(plainMoney(disclosed.amount_financed_minor))}</dd></div>
    </dl>
    <div class="doc__provenance">
      <span>Source artifact <b>${esc(doc.source_artifact_id || "recorded in snapshot")}</b></span>
      <span>Case snapshot <b>${esc(String(loan.snapshot_hash || "—").slice(0, 20))}…</b></span>
      <span>Revision <b>${esc(doc.revision ?? "—")}</b></span>
    </div>
    <table class="dt dt--doc">
      <caption class="sr-only">${esc(kind)} fees</caption>
      <thead><tr><th>Section</th><th>Fee</th><th>Tolerance</th><th class="num">Amount</th></tr></thead>
      <tbody>${(doc.fees || []).map((fee) => `<tr>
        <td data-label="Section" class="mono">${esc(fee.section)}</td>
        <td data-label="Fee">${esc(fee.label)}<span class="fine mono">${esc(fee.fee_key)}</span></td>
        <td data-label="Tolerance">${esc(String(fee.tolerance_category || "").replace(/_/g, " ").toLowerCase())}</td>
        <td data-label="Amount" class="num">${esc(plainMoney(fee.amount_minor))}</td></tr>`).join("")}</tbody>
    </table>
  </section>`;
}

function documents(data) {
  const docs = data.loan.snapshot?.disclosures || {};
  const canUpload = can("artifact.upload") && !data.loan.workflow?.peer;
  return `<div class="docs${comp === "ledger" ? " docs--l" : ""}">
    <div class="docs__pair">
      ${documentPanel(docs.le, "Loan Estimate", data.loan)}
      ${documentPanel(docs.cd, "Closing Disclosure", data.loan)}
    </div>
    ${canUpload ? `<section class="upload">
      <div class="upload__copy">
        <p class="kicker">Document intake</p>
        <h2>Upload a Closing Disclosure outside the creation wizard.</h2>
        <p>Supported: the synthetic JSON disclosure, or a PDF the server can process. The file is sent as base64 to
          <span class="mono">POST /loans/{id}/artifacts</span>. Nothing is reconciled until the server reports processing finished.</p>
        <p class="fine">The current disclosure revision is ${esc(docs.cd?.revision ?? "none")}. A new upload creates a new version; existing evidence is not overwritten in this interface.</p>
      </div>
      <form class="upload__form" data-upload-form>
        <label class="field"><span>Disclosure file</span>
          <input type="file" name="file" accept="application/json,application/pdf,.json,.pdf" aria-describedby="upload-hint"></label>
        <p class="hint" id="upload-hint">JSON is parsed immediately. PDF processing can take longer; this page waits for server state, not a timer.</p>
        <div class="upload__buttons">
          <button class="btn" type="button" data-sample>Use the sample disclosure</button>
          <button class="btn btn--primary" type="submit" disabled data-upload-submit>Upload and process</button>
        </div>
        <div id="upload-status" role="status" aria-live="polite"></div>
      </form>
    </section>` : ""}
  </div>`;
}

/* ── requests ───────────────────────────────────────────────────────────── */

function submissionReceipt(task) {
  if (!(task.submissions || []).length) return `<p class="fine">No submission has been received for this request.</p>`;
  return task.submissions.map((submission) => `<div class="receipt">
    <div class="receipt__head">
      <span>${badge(titleCase(submission.state), toneFor(submission.state))}</span>
      <span class="fine">${esc(dateTime(submission.created_at))} · applied to v${esc(submission.applied_version ?? "—")}</span>
    </div>
    <dl class="receipt__fields">${Object.entries(submission.fields || {}).map(([key, value]) => `<div>
      <dt>${esc(key.replace(/_minor$/, "").replace(/_/g, " "))}</dt>
      <dd${key.endsWith("_minor") ? ' class="num"' : ""}>${esc(key.endsWith("_minor") ? plainMoney(value) : String(value))}</dd></div>`).join("")}</dl>
    ${(submission.reasons || []).length ? `<ul class="receipt__reasons">${submission.reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}
    <details class="tech"><summary>Submission receipt</summary><pre>${esc(JSON.stringify(submission, null, 2))}</pre></details>
  </div>`).join("");
}

function requests(data) {
  const actions = caseActions(data);
  return `<section class="reqs">
    <header class="reqs__head">
      <div><p class="kicker">Counterparty evidence</p><h2>Requests scoped to one organisation</h2>
        <p>A counterparty receives one request and the fields the server permits. The code is shown once and is never delivered by Verdict.</p></div>
      ${actions.request ? `<button class="btn btn--primary" type="button" data-action="request">Request evidence</button>` : ""}
    </header>
    ${data.tasks.length ? data.tasks.map((task) => `<article class="req">
      <div class="req__head">
        <div><h3>${esc(taskName(task))}</h3><p class="fine">${esc(task.task_id)} · assigned to ${esc(task.assignee_principal_id || "—")}</p></div>
        <div class="req__state">${badge(titleCase(task.state), toneFor(task.state))}<span class="fine">expires ${esc(shortDate(task.expires_at))}</span></div>
      </div>
      <div class="req__fields">
        <p class="panel__k">Permitted fields</p>
        <p class="mono fine">${esc((task.permitted_fields || Object.keys(taskFields(task.kind))).join(" · "))}</p>
        <p class="fine">Finding: ${esc(task.finding_id || "not linked to one finding")} · expected version ${esc(task.expected_version ?? "—")}</p>
      </div>
      ${submissionReceipt(task)}
    </article>`).join("")
      : `<div class="quiet quiet--box"><p>No evidence requested on this case.</p>
        <p class="fine">Use a request when a finding needs independent confirmation. It does not change the lender's figures; that needs a separate correction and approval.</p></div>`}
  </section>`;
}

/* ── correction ─────────────────────────────────────────────────────────── */

function correction(data) {
  const { loan, proposals, evaluation, tasks } = data;
  const actions = caseActions(data);
  const ready = actions.ready;
  const canPrepare = actions.prepare;
  const pending = proposals.filter((proposal) => String(proposal.status).startsWith("PENDING"));
  const settled = loan.readiness === "READY_FOR_EXTERNAL_REVIEW";
  const blocking = data.findings.filter((finding) => finding.blocking);
  const shortfall = Number(evaluation?.amounts?.trid_cure_shortfall_minor || 0);
  const noCure = !pending.length && Boolean(evaluation?.evaluation_id) && shortfall === 0;
  const evidenceOnly = noCure && blocking.length > 0;
  const amounts = evaluation?.amounts || {};
  const apr = evaluation?.apr || {};
  const evidenceCount = (tasks || []).reduce((total, task) => total + (task.submissions || []).length, 0);
  return `<div class="corr">
    <section class="corr__main">
      <header class="corr__head">
        <div><p class="kicker">Correction &amp; authority</p><h2>${pending.length ? "A proposal is awaiting an independent decision" : settled ? "The file is ready for external review" : evidenceOnly ? "The figures are covered; the blocker is evidence" : noCure ? "No fee correction is needed on this version" : "Prepare the correction against this version"}</h2>
          <p>${pending.length ? "The figures below are proposals, not applied values. A different account must decide." : settled ? "No further action is assigned. The record may move to external review; Verdict does not release funds." : evidenceOnly ? "The server's correction preview changes nothing: the recorded cure credit already equals the required cure. Request the missing evidence instead of proposing a no-op." : noCure ? "The recorded cure credit already equals the required cure. A readiness proposal is the next step; there is no fee operation to propose." : "The server computes the operations. You provide the reason; the approver sees both versions."}</p></div>
        ${(canPrepare || actions.request) && !pending.length ? `<div class="corr__buttons">
          ${ready ? `<button class="btn" type="button" data-action="ready">Propose ready for external review</button>` : ""}
          ${actions.request ? `<button class="btn btn--primary" type="button" data-action="request">Request missing evidence</button>` : noCure ? "" : `<button class="btn btn--primary" type="button" data-action="prepare">Prepare fee correction</button>`}
        </div>` : pending.length ? `<p class="fine">A second proposal cannot be prepared against this version while an independent decision is pending.</p>` : ""}
      </header>
      <div class="corr__brief" aria-label="Current financial picture">
        <div><span>Required cure</span><strong class="num">${esc(plainMoney(amounts.trid_cure_minor))}</strong><small>Server calculation</small></div>
        <div><span>Credit recorded</span><strong class="num">${esc(plainMoney(loan.snapshot?.cure_credit_minor))}</strong><small>On version v${esc(loan.version)}</small></div>
        <div class="${shortfall ? "is-bad" : "is-ok"}"><span>Outstanding shortfall</span><strong class="num">${esc(plainMoney(shortfall))}</strong><small>${shortfall ? "Still requires a remedy" : "Covered by the record"}</small></div>
        <div class="${amounts.finance_charge_understatement_minor ? "is-bad" : ""}"><span>Finance-charge understatement</span><strong class="num">${esc(plainMoney(amounts.finance_charge_understatement_minor ?? 0))}</strong><small>Separate from the fee cure</small></div>
      </div>
      <p class="fine">APR disclosed / computed: ${esc(percent(apr.original_pct))} / ${esc(percent(apr.computed_pct))} · Δ ${esc(String(apr.delta_pp ?? "—"))} pp · ${esc(plural(evidenceCount, "counterparty submission"))} on the record. Only the server's current evaluation is used for the figures above.</p>
      <div id="corr-status" role="status" aria-live="polite"></div>

      ${ready ? `<div class="corr__ready">
        <p class="panel__k">Readiness proposal</p>
        <p>All blocking findings are cleared on version ${esc(loan.version)}. A readiness proposal asks an approver to confirm the file may move to external review. It does not release funds.</p>
      </div>` : ""}

      ${proposals.length ? `<div class="props">
        ${proposals.map((proposal) => {
          const changes = proposalChanges(proposal, loan).filter((change) => String(change.before) !== String(change.after));
          const stale = isStale(proposal, loan);
          return `<article class="prop${stale && String(proposal.status).startsWith("PENDING") ? " prop--stale" : ""}">
            <div class="prop__head">
              <div><h3>${esc(titleCase(proposal.action_type))}</h3>
                <p class="fine mono">${esc(proposal.proposal_id)} · written against v${esc(proposal.expected_version)}</p></div>
              <div class="prop__state">${badge(titleCase(proposal.status), toneFor(proposal.status))}
                ${stale && String(proposal.status).startsWith("PENDING") ? badge("Stale", "bad") : ""}</div>
            </div>
            <p class="prop__reason">${esc(proposal.intent?.reason || proposal.reason || "No reason recorded.")}</p>
            ${changes.length ? `<table class="dt dt--mini"><thead><tr><th>Value</th><th class="num">Current</th><th class="num">Proposed</th></tr></thead>
              <tbody>${changes.map((change) => `<tr><td data-label="Value">${esc(change.label)}</td>
                <td data-label="Current" class="num">${esc(change.before)}</td>
                <td data-label="Proposed" class="num">${esc(change.after)}</td></tr>`).join("")}</tbody></table>` : `<p class="fine">No value changed in this proposal.</p>`}
            <div class="prop__foot">
              <span class="fine">Proposed by ${esc(shortPrincipal(proposal.intent?.proposed_by))} · ${esc(proposal.intent?.expires_at ? `expires ${shortDate(proposal.intent.expires_at)}` : "no expiry reported")}</span>
              <button class="linkish" type="button" data-proposal="${esc(proposal.proposal_id)}">Inspect intent →</button>
            </div>
            <div class="prop__detail" hidden></div>
          </article>`;
        }).join("")}
      </div>` : `<div class="quiet quiet--box"><p>No correction has been proposed.</p>
        <p class="fine">${noCure ? (blocking.length ? "The cure credit already covers the required cure. The remaining blocker is evidence, not a fee change." : "The cure credit already covers the required cure. No fee correction is needed; readiness can be proposed instead.") : "Use “Prepare fee correction” when a finding needs a remedy. The proposal is written against the current version and must be approved by another identity."}</p></div>`}
    </section>

    <aside class="corr__side">
      <section class="panel">
        <p class="panel__k">Why two people</p>
        <p>One identity prepares the correction; another authorises it. The decision endpoint records the proposal's intent hash and expected version, so an out-of-date proposal cannot be approved.</p>
        <p class="fine">A rejected proposal stays in the record with its reason. The case is not silently changed.</p>
      </section>
      <section class="panel">
        <p class="panel__k">Current figures</p>
        <dl class="corr__figs">
          <div><dt>Version</dt><dd>v${esc(loan.version)}</dd></div>
          <div><dt>Required cure</dt><dd class="num">${esc(plainMoney(evaluation?.amounts?.trid_cure_minor))}</dd></div>
          <div><dt>Shortfall</dt><dd class="num">${esc(plainMoney(evaluation?.amounts?.trid_cure_shortfall_minor ?? 0))}</dd></div>
          <div><dt>Cure credit</dt><dd class="num">${esc(plainMoney(loan.snapshot?.cure_credit_minor))}</dd></div>
        </dl>
      </section>
      <section class="panel panel--quiet">
        <p class="panel__k">Unavailable</p>
        <p class="fine">Assistance from a live model is not connected in this workspace. No generated explanation is displayed, and no request is made.</p>
      </section>
    </aside>
  </div>`;
}

const shortPrincipal = (value) => String(value || "").replace(/^principal:/, "").slice(0, 18) || "—";

/* ── history ────────────────────────────────────────────────────────────── */

function history(data) {
  const events = [...data.audit].sort((a, b) => Number(b.seq) - Number(a.seq));
  const decisions = data.proposals.filter((proposal) => ["APPROVED", "REJECTED"].includes(proposal.status));
  return `<div class="hist">
    <section class="hist__main">
      <header class="hist__head">
        <div><p class="kicker">Audit history</p><h2>Append-only receipts for this case</h2>
          <p>Each event carries the hash of the one before it. The server verifies the chain; this page displays the result.</p></div>
        <button class="btn" type="button" data-action="verify">Verify chain</button>
      </header>
      <div id="verify-output" role="status" aria-live="polite"></div>
      ${events.length ? `<ol class="timeline">${events.map((event) => `<li>
        <div class="timeline__meta"><span class="mono">#${esc(event.seq)}</span><time>${esc(dateTime(event.occurred_at_utc || event.occurred_at))}</time></div>
        <div class="timeline__body"><h3>${esc(titleCase(event.event_type || ""))}</h3>
          <p class="fine">${esc(event.actor_ref || "server")} · loan version ${esc(event.loan_version ?? "—")}</p>
          <details class="tech"><summary>Receipt</summary><pre>${esc(JSON.stringify(event, null, 2))}</pre></details></div>
      </li>`).join("")}</ol>` : `<p class="quiet">No audit events recorded yet.</p>`}
    </section>
    <aside class="hist__side">
      <section class="panel">
        <p class="panel__k">Recorded decisions</p>
        ${decisions.length ? decisions.map((proposal) => `<div class="decision">
          <p><strong>${esc(titleCase(proposal.status))}</strong> · ${esc(titleCase(proposal.action_type))}</p>
          <p class="fine">${esc(proposal.status_reason || "No reason code")} · v${esc(proposal.expected_version)}</p>
        </div>`).join("") : `<p class="quiet">No decision has been recorded on this case.</p>`}
      </section>
      <section class="panel">
        <p class="panel__k">Case identifiers</p>
        <dl class="corr__figs">
          <div><dt>Case</dt><dd class="mono">${esc(data.loan.external_ref)}</dd></div>
          <div><dt>Loan id</dt><dd class="mono">${esc(data.loan.loan_id)}</dd></div>
          <div><dt>Version</dt><dd>v${esc(data.loan.version)}</dd></div>
          <div><dt>State digest</dt><dd class="mono">${esc(String(data.loan.state_digest || "").slice(0, 18))}…</dd></div>
          <div><dt>Rule pack</dt><dd class="mono">${esc(data.evaluation?.rule_pack_id || "—")}</dd></div>
        </dl>
        <p class="fine">Technical identifiers stay in the record, not in the primary interface language.</p>
      </section>
    </aside>
  </div>`;
}

/* ── interaction ────────────────────────────────────────────────────────── */

function wireBody() {
  document.querySelectorAll("[data-finding]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selected = button.dataset.finding;
      renderBody();
    });
  });

  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => act(button.dataset.action, button));
  });

  document.querySelectorAll("[data-proposal]").forEach((button) => {
    button.addEventListener("click", async () => {
      const host = button.closest(".prop")?.querySelector(".prop__detail");
      if (!host) return;
      if (!host.hidden) { host.hidden = true; button.textContent = "Inspect intent →"; return; }
      button.disabled = true;
      try {
        const proposal = await api.proposal(button.dataset.proposal);
        host.innerHTML = `<pre class="tech__pre">${esc(JSON.stringify({ intent: proposal.intent, intent_hash: proposal.intent_hash, decision: proposal.decision }, null, 2))}</pre>`;
        host.hidden = false;
        button.textContent = "Hide intent";
      } catch (error) {
        host.innerHTML = errorNotice(error);
        host.hidden = false;
      } finally { button.disabled = false; }
    });
  });

  wireUpload();
}

async function reload(tab = state.tab) {
  const data = await loanBundle(state.loanId);
  state.data = data;
  state.tab = tab;
  paint(frame(data));
  renderBody();
}

async function act(action, button) {
  if (action === "reconcile") return reconcile(button);
  if (action === "prepare") return prepareCorrection(button);
  if (action === "ready") return proposeReady(button);
  if (action === "request") return requestEvidence();
  if (action === "verify") return verify(button);
}

async function reconcile(button) {
  const status = document.getElementById("action-status") || document.getElementById("corr-status");
  await busy(button, async () => {
    if (status) status.innerHTML = loading("Running reconciliation on this version");
    try {
      const result = await api.evaluate(state.loanId, { expected_version: state.data.loan.version, rule_pack_id: null });
      if (status) status.innerHTML = notice("Reconciliation complete", `<p>The server returned ${esc(result.status || "an evaluation")} for version ${esc(state.data.loan.version)}. Findings below are the server's result.</p>`, "ok");
      toast("Reconciliation complete", "ok");
      await reload("examine");
    } catch (error) {
      if (status) status.innerHTML = errorNotice(error, { retry: "Reconcile again" });
      wireRetry(() => reconcile(button));
    }
  });
}

async function prepareCorrection(button) {
  let preview;
  try {
    preview = await api.correctionPreview(state.loanId);
  } catch (error) {
    const status = document.getElementById("action-status") || document.getElementById("corr-status");
    if (status) status.innerHTML = errorNotice(error);
    return;
  }
  const changes = preview.policy_preview?.changes || [];
  const ops = preview.suggested_ops || preview.ops || [];
  const changed = changes.filter((change) => String(change.before) !== String(change.after));
  if ((!ops.length && !changes.length) || (changes.length && !changed.length)) {
    const status = document.getElementById("action-status") || document.getElementById("corr-status");
    const target = status || document.querySelector(".corr__main");
    if (target) target.innerHTML = `<div class="notice notice--warn"><h3>No fee correction is available</h3>
      <p>The server's preview changes nothing on version ${esc(preview.expected_version ?? state.data.loan.version)}. The recorded cure credit already covers the required cure.</p>
      <p><a class="btn" href="#/loans/${esc(state.loanId)}/requests">Request the missing evidence</a></p></div>`;
    return;
  }
  const amounts = state.data.evaluation?.amounts || {};
  const blocking = state.data.findings.filter((finding) => finding.blocking);
  const receipts = (state.data.tasks || []).flatMap((task) => (task.submissions || []).map((submission) => ({ task, submission })));
  const evidence = receipts.length
    ? receipts.map(({ task, submission }) => `<span class="mono">${esc(taskName(task))} · ${esc(submission.submission_id || "receipt")} · ${esc(titleCase(submission.state))}</span>`).join("<br>")
    : "No counterparty submission is attached. The current evaluation and its document provenance are the evidence.";
  sheet({
    title: "Prepare a correction",
    width: "760px",
    body: `<p>The server computed ${esc(plural(ops.length, "operation"))} for version ${esc(preview.expected_version ?? state.data.loan.version)}.
      Nothing has been stored yet. This is a review of the exact proposal an independent approver will receive.</p>
      <dl class="corr-review">
        <div class="corr-review__row"><dt>Existing discrepancy</dt><dd>${blocking.length ? `${esc(plural(blocking.length, "blocking finding"))} on the current evaluation. Required cure <b class="num">${esc(plainMoney(amounts.trid_cure_minor))}</b>; recorded credit <b class="num">${esc(plainMoney(state.data.loan.snapshot?.cure_credit_minor))}</b>; outstanding shortfall <b class="num">${esc(plainMoney(amounts.trid_cure_shortfall_minor ?? 0))}</b>.` : "No blocking finding remains on this evaluation."}</dd></div>
        <div class="corr-review__row"><dt>Proposed correction</dt><dd>${changed.length ? "The server's operations change the following values. Nothing is applied until approval." : "No fee value changes in this proposal."}
          ${changed.length ? `<table class="dt dt--mini"><thead><tr><th>Value</th><th class="num">Before</th><th class="num">After</th></tr></thead>
            <tbody>${changed.map((change) => `<tr><td data-label="Value">${esc(change.path.replace(/_/g, " "))}</td>
              <td data-label="Before" class="num">${esc(change.before)}</td><td data-label="After" class="num">${esc(change.after)}</td></tr>`).join("")}</tbody></table>` : ""}</dd></div>
        <div class="corr-review__row"><dt>Supporting evidence</dt><dd>${evidence}</dd></div>
        <div class="corr-review__row"><dt>Current version</dt><dd>v${esc(state.data.loan.version)} · evaluation <span class="mono">${esc(state.data.evaluation?.evaluation_id || "—")}</span> · calculation <span class="mono">${esc(state.data.evaluation?.calc_receipt_id || "—")}</span></dd></div>
        <div class="corr-review__row"><dt>Independent approval</dt><dd>You are preparing this proposal. A different authorised approver must decide it; the server also refuses a decision from the proposer.</dd></div>
        <div class="corr-review__row"><dt>Resulting state</dt><dd>The proposal enters <b>PENDING_REVIEW</b>. The case does not advance and no figure changes until an independent approval is recorded.</dd></div>
      </dl>
      <label class="field"><span>Reason for the correction</span>
        <input name="reason" value="Zero-tolerance cure credit per reconciliation" maxlength="500"></label>
      <details class="tech"><summary>Server operations</summary><pre>${esc(JSON.stringify(ops, null, 2))}</pre></details>
      <p class="fine">${esc(preview.note || "Preview only; nothing was stored.")}</p>`,
    confirm: "Submit for independent approval",
    onConfirm: async ({ dialog }) => {
      const reason = dialog.querySelector('[name="reason"]').value.trim();
      if (reason.length < 4) throw new Error("Give the approver a reason of at least four characters.");
      const result = await api.createProposal(state.loanId, {
        action_type: "CORRECTION",
        expected_version: preview.expected_version ?? state.data.loan.version,
        evaluation_id: preview.evaluation_id ?? state.data.loan.evaluation_id ?? null,
        ops,
        reason,
      });
      toast(`Proposal ${result.proposal_id || ""} submitted for independent approval`, "ok");
      await reload("correction");
    },
  });
}

async function proposeReady(button) {
  await busy(button, async () => {
    try {
      const current = await api.loan(state.loanId);
      const evaluationId = current.latest_evaluation_id;
      const result = await api.createProposal(state.loanId, {
        action_type: "READY_FOR_EXTERNAL_REVIEW",
        expected_version: current.version,
        evaluation_id: evaluationId || null,
        ops: [],
        reason: "All blocking findings are cleared; requesting independent confirmation of readiness.",
      });
      toast(`Readiness proposal ${result.proposal_id || ""} sent for confirmation`, "ok");
      await reload("correction");
    } catch (error) {
      const status = document.getElementById("corr-status") || document.getElementById("action-status");
      if (status) status.innerHTML = errorNotice(error), void 0;
      else toast(error.message, "bad");
    }
  });
}

function requestEvidence() {
  const finding = selectedFinding(state.data);
  const feeKey = (finding?.intermediates?.lines || [])[0]?.fee_key || "";
  sheet({
    title: "Request counterparty evidence",
    body: `<p>The counterparty receives one request and only the fields the server permits. The invitation code is shown once; Verdict does not deliver it.</p>
      <label class="field"><span>Evidence kind</span>
        <select name="kind">
          <option value="INSURANCE_BINDER">Insurance binder</option>
          <option value="TITLE_FEE_REVISION">Title fee revision</option>
        </select></label>
      <label class="field"><span>Counterparty display name</span>
        <input name="display" value="Synthetic Counterparty" maxlength="80"></label>
      <label class="field"><span>Fee key (title revision only)</span>
        <input name="fee_key" value="${esc(feeKey)}" placeholder="title_lenders_policy"></label>
      <p class="fine">A title revision requires one authorised disclosure fee key. The server validates it against the current case.</p>`,
    confirm: "Create request",
    onConfirm: async ({ dialog }) => {
      const kind = dialog.querySelector('[name="kind"]').value;
      const display_name = dialog.querySelector('[name="display"]').value.trim();
      const key = dialog.querySelector('[name="fee_key"]').value.trim();
      if (!display_name) throw new Error("Name the counterparty organisation.");
      const body = { kind, display_name };
      if (kind === "TITLE_FEE_REVISION") {
        if (!key) throw new Error("A title revision needs a fee key.");
        body.fee_key = key;
      }
      const result = await api.requestTask(state.loanId, body);
      sheet({
        title: "Request created — record the code now",
        body: `<p>Give this single-use code to ${esc(display_name)} through a trusted channel. It is not delivered by the system and will not be shown again in this interface.</p>
          <p class="invite-code mono">${esc(result.invitation_code || "—")}</p>
          <dl class="corr__figs">
            <div><dt>Task</dt><dd class="mono">${esc(result.task_id || "—")}</dd></div>
            <div><dt>Sign in as</dt><dd class="mono">${esc(result.login_subject || "—")}</dd></div>
          </dl>
          <p class="fine">The request grants access to permitted submission fields for this case only.</p>`,
        confirm: "I have recorded the code",
        cancel: "Close",
        onConfirm: async () => { await reload("requests"); },
      });
      return false;
    },
  });
}

async function verify(button) {
  const output = document.getElementById("verify-output");
  await busy(button, async () => {
    if (output) output.innerHTML = loading("Asking the server to verify the chain");
    try {
      const result = await api.verifyAudit(state.loanId);
      if (output) output.innerHTML = notice(
        result.valid ? "Chain verified" : "Chain does not verify",
        `<p>${esc(result.integrity_note || (result.valid ? "Every receipt links to its predecessor." : "A receipt is missing or altered."))}</p>
         <p class="fine">${esc(result.checked ?? 0)} events checked · head ${esc(String(result.head_hash || "").slice(0, 16))}…</p>`,
        result.valid ? "ok" : "bad");
    } catch (error) {
      if (output) output.innerHTML = errorNotice(error, { retry: "Verify again" });
      wireRetry(() => verify(button));
    }
  });
}

/* ── upload ─────────────────────────────────────────────────────────────── */

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function wireUpload() {
  const form = document.querySelector("[data-upload-form]");
  if (!form) return;
  const input = form.querySelector('input[type="file"]');
  const submit = form.querySelector("[data-upload-submit]");
  const status = document.getElementById("upload-status");
  let payload = null;

  input?.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      status.innerHTML = notice("That file is too large", "<p>The server accepts up to 1 MB of base64 content. Choose a smaller disclosure.</p>", "bad");
      submit.disabled = true;
      return;
    }
    payload = {
      filename: file.name,
      mime: file.type || (file.name.endsWith(".json") ? "application/json" : "application/pdf"),
      content_base64: toBase64(await file.arrayBuffer()),
    };
    submit.disabled = false;
    status.innerHTML = `<p class="fine">${esc(file.name)} ready · ${Math.round(file.size / 1024)} KB</p>`;
  });

  form.querySelector("[data-sample]")?.addEventListener("click", async () => {
    status.innerHTML = loading("Loading the synthetic disclosure");
    try {
      const response = await fetch("samples/closing_disclosure.json", { cache: "no-store" });
      if (!response.ok) throw new Error("The sample disclosure is not available from this route.");
      const sample = await response.json();
      sample.loan_external_ref = state.data.loan.external_ref;
      const text = JSON.stringify(sample, null, 2);
      payload = { filename: "sample-closing-disclosure.json", mime: "application/json", content_base64: btoa(unescape(encodeURIComponent(text))) };
      submit.disabled = false;
      status.innerHTML = `<p class="fine">Sample loaded for ${esc(state.data.loan.external_ref)} · ${Math.round(text.length / 1024)} KB</p>`;
    } catch (error) {
      status.innerHTML = errorNotice(error);
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!payload) return;
    const previous = state.data.loan.snapshot?.disclosures?.cd?.revision ?? 0;
    submit.disabled = true;
    status.innerHTML = loading("Uploading the disclosure");
    let artifact;
    try {
      artifact = await api.uploadArtifact(state.loanId, { kind: "closing_disclosure", ...payload });
    } catch (error) {
      status.innerHTML = errorNotice(error, { retry: "Re-read the case" });
      submit.disabled = false;
      wireRetry(() => reload("documents"));
      return;
    }

    status.innerHTML = notice("Upload accepted", `<p>The server received the file${artifact?.state ? ` and reports state <span class="mono">${esc(artifact.state)}</span>` : ""}. Waiting for the case to show the processed disclosure.</p>
      <p class="fine">No percentage is invented. This waits on actual case state.</p>`, "info");

    let fresh = null;
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      await sleep(1200);
      try {
        const candidate = await api.loan(state.loanId);
        if ((candidate.snapshot?.disclosures?.cd?.revision ?? 0) !== previous) { fresh = candidate; break; }
      } catch { /* transient read errors do not claim success */ }
      status.innerHTML = notice("Processing", `<p>Waited ${attempt * 1.2}s of 12s. The case does not yet show a new disclosure revision.</p>
        <p class="fine">The upload was accepted; processing may still be running.</p>`, "info");
    }

    if (fresh) {
      // The upload advanced the case. Re-read before offering reconciliation so
      // the next write carries the server's current expected_version.
      await reload("documents");
      const currentStatus = document.getElementById("upload-status");
      const alreadyEvaluated = Boolean(fresh.latest_evaluation_id);
      if (currentStatus) {
        currentStatus.innerHTML = notice("Disclosure processed", `<p>The case now shows Closing Disclosure revision ${esc(fresh.snapshot?.disclosures?.cd?.revision)} on version ${esc(fresh.version)}. ${alreadyEvaluated ? "The server has already reconciled this version." : "Reconcile to compare it with the Loan Estimate."}</p>`, "ok",
          alreadyEvaluated
            ? `<a class="btn btn--primary" href="#/loans/${esc(state.loanId)}/examine">Open the examination</a>`
            : `<button class="btn btn--primary" type="button" data-action="reconcile">Reconcile now</button>`);
        currentStatus.querySelector('[data-action="reconcile"]')?.addEventListener("click", (event) => reconcile(event.currentTarget));
      }
    } else {
      status.innerHTML = notice("Received, processing not finished", `<p>The upload was accepted, but the case has not shown a new disclosure revision within 12 seconds. This page will not claim completion.</p>`, "warn",
        `<button class="btn" type="button" data-action="reread">Re-read the case</button>`);
      document.querySelector('[data-action="reread"]')?.addEventListener("click", () => reload("documents"), { once: true });
      submit.disabled = false;
    }
  });
}
