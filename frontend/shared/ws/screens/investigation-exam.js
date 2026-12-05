/* Pure renderers for the examination tab: finding index and scrub, comparison
 * table and server arithmetic panels, evidence/calculation inspector, and the
 * examination composition. The screen owns state, routing and event wiring. */
import {
  badge, canDecide, comp, esc, feeRows, findingHeadline, percent, plainMoney,
  plural, relatedTask, signedMoney, shortDate, titleCase, toneFor,
} from "../core.js";
import { actionLabel, taskName } from "../presentation.js";

const RULE_TITLE = {
  TRID_ZERO: "Zero-tolerance fees",
  TRID_TEN: "Ten-percent cumulative tolerance",
  TRID_CURE: "Total tolerance cure",
  APR_REGULAR: "APR accuracy",
  FINANCE_CHARGE: "Finance charge",
  HAZARD_INSURANCE: "Hazard insurance",
  DTI_SENSITIVITY: "Debt-to-income sensitivity",
};

export const ruleTitle = (rule) => RULE_TITLE[rule] || titleCase(String(rule || "Finding").replace(/_/g, " "));

function findingButton(data, finding, selected) {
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

function findingIndex(data, selected) {
  const current = data.findings;
  const blocking = current.filter((finding) => finding.blocking);
  const openNonBlocking = current.filter((finding) => !finding.blocking && finding.status === "FAIL");
  const clear = current.filter((finding) => !finding.blocking && finding.status !== "FAIL");
  const group = (label, items, tone = "") => `<div class="finding-group${tone ? ` finding-group--${tone}` : ""}"><span>${esc(label)}</span><span>${esc(plural(items.length, "finding"))}</span></div>
    ${items.map((finding) => findingButton(data, finding, selected)).join("")}`;
  return `<div class="finding-index" role="group" aria-label="Findings, grouped by current effect">
    ${blocking.length ? group("Currently blocking", blocking) : `<div class="finding-group"><span>Currently blocking</span><span>None</span></div>`}
    ${openNonBlocking.length ? group("Open, not blocking", openNonBlocking, "history") : ""}
    ${clear.length ? group("Clear on this version", clear) : ""}
  </div>`;
}

/* A compact mobile switcher. It mirrors the full index below the evidence and
 * lets a reader change finding without losing the table's position. */
function findingScrub(data, selected) {
  return `<nav class="finding-scrub" aria-label="Findings in this examination">${data.findings.map((finding, index) => `
    <button type="button"${finding.finding_id === selected ? ' class="is-selected"' : ""} data-finding="${esc(finding.finding_id)}" aria-pressed="${finding.finding_id === selected}">
      <span>${String(index + 1).padStart(2, "0")}</span><b>${esc(ruleTitle(finding.rule_id))}</b><i class="finding-scrub__dot finding-scrub__dot--${esc(String(finding.status).toLowerCase())}" aria-hidden="true"></i>
    </button>`).join("")}</nav>`;
}

export function selectedFinding(data, selected) {
  return data.findings.find((finding) => finding.finding_id === selected) || data.findings[0] || null;
}

function comparisonTable(data, finding) {
  const lines = finding.intermediates?.lines || [];
  const fees = feeRows(data.loan);
  const byKey = new Map(fees.map((fee) => [fee.key, fee]));
  if (!lines.length) return aggregatePanel(finding, data) || regulatoryPanel(data, finding);
  const total = finding.intermediates?.total_excess_minor;
  const leRevision = data.loan.snapshot?.disclosures?.le?.revision;
  const cdRevision = data.loan.snapshot?.disclosures?.cd?.revision;
  const leColumn = leRevision != null ? `LE · rev ${leRevision}` : "Loan Estimate";
  const cdColumn = cdRevision != null ? `CD · rev ${cdRevision}` : "Closing Disclosure";
  return `<div class="compare">
    <table class="dt dt--compare">
      <caption class="sr-only">Loan Estimate against Closing Disclosure for ${esc(ruleTitle(finding.rule_id))}</caption>
      <thead><tr><th>Fee</th><th class="num">${esc(leColumn)}</th><th class="num">${esc(cdColumn)}</th><th class="num">Movement</th><th>Tolerance</th></tr></thead>
      <tbody>${lines.map((line) => {
        const fee = byKey.get(line.fee_key);
        return `<tr${line.excess_minor ? ' class="is-moved"' : ""}>
          <td data-label="Fee"><span class="fee-label">${esc(fee?.label || line.fee_key)}</span>
            <span class="fine mono">${esc(line.fee_key)} · section ${esc(fee?.section || "—")}</span></td>
          <td data-label="${esc(leColumn)}" class="num">${esc(plainMoney(line.baseline_minor))}</td>
          <td data-label="${esc(cdColumn)}" class="num">${esc(plainMoney(line.actual_minor))}</td>
          <td data-label="Movement" class="num ${line.excess_minor ? "num--bad" : "num--ok"}">${esc(line.excess_minor ? signedMoney(line.excess_minor) : "0.00")}</td>
          <td data-label="Tolerance">${esc(fee?.tolerance?.replace(/_/g, " ").toLowerCase() || "—")}</td>
        </tr>`;
      }).join("")}
        <tr class="compare__total"><td data-label="Total">Total excess in this category</td>
          <td class="num" data-label="${esc(leColumn)}">—</td><td class="num" data-label="${esc(cdColumn)}">—</td>
          <td class="num ${total ? "num--bad" : ""}" data-label="Movement">${esc(total ? signedMoney(total) : plainMoney(0))}</td>
          <td data-label="Tolerance">${esc(finding.status === "PASS" ? "Within tolerance" : "Exceeds tolerance")}</td></tr>
      </tbody>
    </table>
    <p class="fine">Both columns, the movement and the category total are server outputs for version ${esc(data.loan.version)}.
      Movement is the excess in this tolerance category; the interface does not recompute it.</p>
  </div>`;
}

/* TRID_TEN is deliberately an aggregate test: the server exposes the baseline,
 * cap, actual and excess, but no per-fee lines. Show that arithmetic rather
 * than a table with nothing in it. */
function aggregatePanel(finding, data) {
  const detail = finding.intermediates || {};
  if (finding.rule_id === "TRID_CURE" && detail.required_cure_minor != null) {
    return `<div class="reg reg--aggregate">
      <div class="reg__head">
        <p class="kicker">Cure arithmetic · ${esc(finding.rule_id)}</p>
        <h2>${esc(ruleTitle(finding.rule_id))}</h2>
        <p>The required cure combines the zero-tolerance and ten-percent excesses on this version.</p>
      </div>
      <dl class="reg__grid">
        <div><dt>Zero-tolerance component</dt><dd class="num">${esc(plainMoney(detail.zero_tolerance_minor))}</dd></div>
        <div><dt>Ten-percent component</dt><dd class="num">${esc(plainMoney(detail.ten_percent_excess_minor))}</dd></div>
        <div><dt>Required cure</dt><dd class="num">${esc(plainMoney(detail.required_cure_minor))}</dd></div>
        <div><dt>Credit recorded</dt><dd class="num">${esc(plainMoney(data?.loan?.snapshot?.cure_credit_minor))}</dd></div>
        <div class="reg__bad"><dt>Outstanding shortfall</dt><dd class="num">${esc(plainMoney(detail.shortfall_minor))}</dd></div>
      </dl>
      <p class="reg__consequence">The recorded cure credit leaves ${esc(plainMoney(detail.shortfall_minor))} outstanding on this version.</p>
      <p class="fine">The server reports the cure as arithmetic; no fee-level breakdown is exposed for this check.</p>
    </div>`;
  }
  if (finding.rule_id !== "TRID_TEN" || detail.actual_total_minor == null) return null;
  const cap = Number(detail.cap_minor_unrounded);
  const tolerance = Number(detail.tolerance);
  return `<div class="reg reg--aggregate">
    <div class="reg__head">
      <p class="kicker">Aggregate test · ${esc(finding.rule_id)}</p>
      <h2>${esc(ruleTitle(finding.rule_id))}</h2>
      <p>Each affected fee is compared together against a ${esc(Number.isFinite(tolerance) ? `${Math.round(tolerance * 100)}%` : "10%")} cumulative cap.</p>
    </div>
    <dl class="reg__grid">
      <div><dt>Baseline total</dt><dd class="num">${esc(plainMoney(detail.baseline_total_minor))}</dd></div>
      <div><dt>Allowed cap</dt><dd class="num">${esc(plainMoney(cap))}</dd></div>
      <div><dt>Disclosed total</dt><dd class="num">${esc(plainMoney(detail.actual_total_minor))}</dd></div>
      <div class="reg__bad"><dt>Excess</dt><dd class="num">${esc(signedMoney(detail.excess_minor))}</dd></div>
    </dl>
    <p class="reg__consequence">Disclosed costs total ${esc(plainMoney(detail.actual_total_minor))} against a ${esc(plainMoney(cap))} cap; the excess is ${esc(signedMoney(detail.excess_minor))}.</p>
    <p class="fine">The server evaluates this category in aggregate and exposes no per-fee lines for it. None are invented here.</p>
  </div>`;
}

function regulatoryPanel(data, finding) {
  const accuracy = data.evaluation?.regulatory_accuracy || {};
  const detail = finding.rule_id === "APR_REGULAR" ? accuracy.apr : finding.rule_id === "FINANCE_CHARGE" ? accuracy.finance_charge : null;
  const summary = detail?.understatement_minor != null
    ? `The disclosed finance charge understates the server's computed amount by ${plainMoney(detail.understatement_minor)}.`
    : finding.summary || "The server reported this check without a fee line calculation.";
  return `<div class="reg">
    <div class="reg__head">
      <p class="kicker">Regulatory check · ${esc(finding.rule_id)}</p>
      <h2>${esc(ruleTitle(finding.rule_id))}</h2>
      <p>${esc(summary)}</p>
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

export function evidenceBlock(data, finding) {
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

export function calcBlock(finding, evaluation) {
  const lines = finding.intermediates?.lines || [];
  return `<section class="inspect__section">
    <h3>Calculation</h3>
    <p class="inspect__applic">${esc(finding.applicability?.reason || "Applicability was not reported.")}</p>
    ${lines.length ? `<details class="calc-expl"><summary>How the server composed this <span>${esc(plural(lines.length, "fee line"))}</span></summary>
      <table class="mini-calc"><thead><tr><th>Fee key</th><th class="num">Baseline</th><th class="num">Actual</th><th class="num">Excess</th></tr></thead>
      <tbody>${lines.map((line) => `<tr><td class="mono">${esc(line.fee_key)}</td><td class="num">${esc(plainMoney(line.baseline_minor))}</td>
        <td class="num">${esc(plainMoney(line.actual_minor))}</td><td class="num">${line.excess_minor ? esc(signedMoney(line.excess_minor)) : "0.00"}</td></tr>`).join("")}</tbody></table></details>` : `<p class="fine">${finding.rule_id === "TRID_TEN" ? "This tolerance is evaluated in aggregate; the server exposes no fee-level breakdown." : finding.rule_id === "TRID_CURE" ? "The server reports the cure as arithmetic; no fee-level breakdown is exposed." : "No fee-level calculation is exposed for this check."}</p>`}
    <details class="tech"><summary>Rule and hashes</summary>
      <dl><dt>Rule</dt><dd class="mono">${esc(finding.rule_id)} v${esc(finding.rule_version || "—")}</dd>
        <dt>State</dt><dd>${esc(finding.state || "—")}</dd>
        <dt>Severity</dt><dd>${esc(finding.severity || "—")}</dd>
        <dt>Result hash</dt><dd class="mono">${esc(evaluation?.result_hash || "—")}</dd>
        <dt>Inputs hash</dt><dd class="mono">${esc(evaluation?.inputs_hash || "—")}</dd></dl>
    </details>
  </section>`;
}

function inspectPanel(data, selected, actions, evaluation) {
  const finding = selectedFinding(data, selected);
  if (!finding) return `<aside class="inspect"><p class="quiet">This case has no findings on the current version. Run reconciliation to check the documents.</p></aside>`;
  const task = relatedTask(data.tasks, finding);
  const cureCovered = Boolean(evaluation?.evaluation_id) && Number(evaluation?.amounts?.trid_cure_shortfall_minor || 0) === 0;

  return `<aside class="inspect" aria-label="Evidence and action for the selected finding">
    <div class="inspect__head">
      <p class="kicker">Selected finding · ${esc(finding.finding_id || "")}</p>
      <h2>${esc(ruleTitle(finding.rule_id))}</h2>
      <div class="inspect__badges">${badge(finding.status, toneFor(finding.status))}${finding.blocking ? badge("Blocking", "bad") : badge("Non-blocking", "mute")}${finding.amount_minor ? `<b class="num">${esc(signedMoney(finding.amount_minor))}</b>` : ""}</div>
      <p>${esc(findingHeadline(finding, data.loan))}</p>
    </div>
    ${evidenceBlock(data, finding)}
    ${calcBlock(finding, evaluation)}
    ${task ? `<section class="inspect__section"><h3>Related request</h3>
      <p><a href="#/loans/${esc(data.loan.loan_id)}/requests">${esc(taskName(task))}</a> · ${badge(titleCase(task.state), toneFor(task.state))}</p>
      <p class="fine">${esc(plural((task.submissions || []).length, "submission"))} · expires ${esc(shortDate(task.expires_at))}</p></section>`
      : `<section class="inspect__section"><h3>Related request</h3><p class="quiet">No counterparty request is attached to this finding.</p></section>`}
    <section class="inspect__section inspect__actions">
      <h3>Next action</h3>
      ${finding.status === "FAIL" && actions.prepare && !cureCovered ? `<button class="btn btn--primary" type="button" data-action="prepare">${esc(actionLabel("PROPOSE_CORRECTION"))}</button>` : ""}
      ${actions.request ? `<button class="btn" type="button" data-action="request">${esc(actionLabel("REQUEST_EVIDENCE"))}</button>` : ""}
      ${actions.ready ? `<button class="btn" type="button" data-action="ready">${esc(actionLabel("PROPOSE_READY_FOR_EXTERNAL_REVIEW"))}</button>` : ""}
      ${actions.decide || actions.pending && canDecide() ? `<a class="btn" href="#/approvals">Open approvals</a>` : ""}
      ${actions.reconcile ? `<button class="btn btn--quiet" type="button" data-action="reconcile">Re-run reconciliation</button>` : ""}
      <div id="action-status" role="status" aria-live="polite"></div>
      <p class="fine">${actions.actionable ? "You may propose. The server refuses a decision from the proposer." : actions.pending ? "A proposal is pending. A different account must decide it." : canDecide() ? "Decisions are made in Approvals against the proposal's own version and hash." : "No action is assigned to this account on this version."}</p>
    </section>
  </aside>`;
}

export function examine(data, selected, actions) {
  if (!data.findings.length) {
    return `<section class="panel quiet quiet--box">
      <p>No findings on version ${esc(data.loan.version)}.</p>
      <p class="fine">${data.loan.readiness === "COLLECTING" ? "Upload the Closing Disclosure to reconcile this case." : "Reconciliation has not produced findings for the current documents."}</p>
      ${actions.reconcile ? `<button class="btn btn--primary" data-action="reconcile">Run reconciliation</button>` : ""}
    </section>`;
  }
  const finding = selectedFinding(data, selected);
  const lineCount = (finding.intermediates?.lines || []).length;
  const ledger = comp === "ledger";
  if (ledger) {
    return `${findingIndex(data, selected)}
      <section class="exam exam--l">
        <header class="exam__head">
          <p class="kicker">Disclosure examination · version ${esc(data.loan.version)}</p>
          <h2>${esc(ruleTitle(finding.rule_id))}</h2>
          <p>${esc(findingHeadline(finding, data.loan))}</p>
        </header>
        ${comparisonTable(data, finding)}
      </section>
      ${inspectPanel(data, selected, actions, data.evaluation)}`;
  }
  return `${findingIndex(data, selected)}
    <section class="exam">
      ${findingScrub(data, finding.finding_id)}
      <header class="exam__head">
        <div><p class="kicker">Disclosure examination · version ${esc(data.loan.version)}</p>
          <h2>${esc(ruleTitle(finding.rule_id))}</h2></div>
        <div class="exam__tools"><span class="fine">${esc(lineCount ? plural(lineCount, "fee line") : finding.rule_id === "TRID_TEN" ? "Aggregate test" : finding.rule_id === "TRID_CURE" ? "Cure arithmetic" : "Regulatory check")}</span>
          <button class="btn btn--quiet exam__evidence" type="button" data-evidence>Evidence &amp; calculation</button></div>
      </header>
      ${comparisonTable(data, finding)}
    </section>
    ${inspectPanel(data, selected, actions, data.evaluation)}`;
}

/* ── documents ──────────────────────────────────────────────────────────── */

