/* Pure renders for the investigation record: documents, counterparty requests,
 * corrections and audit history. The screen owns state and event wiring; these
 * tabs receive their data and the already-derived workflow actions. */
import {
  badge, can, comp, dateTime, esc, isStale, plainMoney, percent, plural,
  proposalChanges, shortDate, titleCase, toneFor,
} from "../core.js";
import { taskFields } from "../../../../r7/core/contracts.js";
import { actionLabel, receiptMarkup, taskName } from "../presentation.js";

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

export function documents(data) {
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
  return receiptMarkup(task.submissions, { empty: "No submission has been received for this request." });
}

export function requests(data, actions) {
  return `<section class="reqs">
    <header class="reqs__head">
      <div><p class="kicker">Counterparty evidence</p><h2>Requests scoped to one organisation</h2>
        <p>A counterparty receives one request and the fields the server permits. The code is shown once and is never delivered by Verdict.</p></div>
      ${actions.request ? `<button class="btn btn--primary" type="button" data-action="request">${esc(actionLabel("REQUEST_EVIDENCE"))}</button>` : ""}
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

export function correction(data, actions) {
  const { loan, proposals, evaluation, tasks } = data;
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
        <div><p class="kicker">Correction &amp; authority</p><h2>${pending.length ? "A proposal is awaiting an independent decision" : settled ? "The file is ready for external review" : evidenceOnly ? "The figures are covered; the blocker is evidence" : noCure ? "No fee correction is needed on this version" : `${esc(actionLabel("PROPOSE_CORRECTION"))} against this version`}</h2>
          <p>${pending.length ? "The figures below are proposals, not applied values. A different account must decide." : settled ? "No further action is assigned. The record may move to external review; Verdict does not release funds." : evidenceOnly ? "The server's correction preview changes nothing: the recorded cure credit already equals the required cure. Request the missing evidence instead of proposing a no-op." : noCure ? "The recorded cure credit already equals the required cure. A readiness proposal is the next step; there is no fee operation to propose." : "The server computes the operations. You provide the reason; the approver sees both versions."}</p></div>
        ${(ready || canPrepare || actions.request) && !pending.length ? `<div class="corr__buttons">
          ${ready ? `<button class="btn" type="button" data-action="ready">${esc(actionLabel("PROPOSE_READY_FOR_EXTERNAL_REVIEW"))}</button>` : ""}
          ${actions.request ? `<button class="btn btn--primary" type="button" data-action="request">${esc(actionLabel("REQUEST_EVIDENCE"))}</button>` : noCure ? "" : `<button class="btn btn--primary" type="button" data-action="prepare">${esc(actionLabel("PROPOSE_CORRECTION"))}</button>`}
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
        <p class="fine">${noCure ? (blocking.length ? "The cure credit already covers the required cure. The remaining blocker is evidence, not a fee change." : "The cure credit already covers the required cure. No fee correction is needed; readiness can be proposed instead.") : `Use “${esc(actionLabel("PROPOSE_CORRECTION"))}” when a finding needs a remedy. The proposal is written against the current version and must be approved by another identity.`}</p></div>`}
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

export function history(data) {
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

