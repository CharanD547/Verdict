import { api, ApiError, key } from "../api.js";
import { store, saveDraft, clearDraft, applyTheme, applySystem, signOut } from "../state.js";
import {
  esc, qs, qsa, badge, spinner, skeleton, empty, field, select, toast, openDialog,
  tabs, wireTabs, errorPanel,
} from "../components.js";
import {
  money, percent, shortDate, dateTime, ago, titleCase, readinessLabel, toMinor, dollarsInput,
} from "../format.js";
import { viewport } from "../viewport.js";
import { wireRetry, updateCounts } from "../ui.js";
import { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan } from "../permissions.js";

const LOAN_TABS = [
  ["summary", "Summary"], ["documents", "Documents"], ["findings", "Findings"],
  ["requests", "Requests"], ["corrections", "Corrections & approvals"], ["history", "History"],
];

async function viewLoan(loanId, activeTab) {
  viewport.innerHTML = skeleton(5);
  const loan = await api.loan(loanId);
  const [evaluation, tasksPayload, proposalsPayload, auditPayload] = await Promise.all([
    loan.latest_evaluation_id ? api.evaluation(loan.latest_evaluation_id).catch(() => null) : null,
    canTasks() ? api.tasks(loanId).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
    api.proposals(loanId).catch(() => ({ items: [] })),
    api.audit(loanId).catch(() => ({ items: [] })),
  ]);
  const evaluationData = evaluation ? await api.evaluation(loan.latest_evaluation_id).catch(() => evaluation) : null;
  const snapshot = loan.snapshot || {};
  const documents = snapshot.disclosures || {};
  const findings = evaluationData?.findings || [];
  const proposals = proposalsPayload.items || [];
  const tasks = tasksPayload.items || [];
  const workflow = loan.workflow || {};

  viewport.innerHTML = `
    <div class="page-head">
      <div>
        <p class="small muted mono">${esc(loan.loan_id)}</p>
        <h1>${esc(loan.external_ref)}</h1>
        <p>${esc(titleCase(loan.product_type))} · closing ${esc(shortDate(loan.closing_date))} · version ${esc(loan.version)}</p>
      </div>
      <div class="page-head__actions">
        ${badge(readinessLabel(loan.readiness), loan.readiness === "HELD" ? "danger" : loan.readiness === "READY_FOR_EXTERNAL_REVIEW" ? "ok" : "warn")}
        ${badge("Funding outside Verdict", "neutral")}
      </div>
    </div>
    ${nextActionCard(loan, workflow, findings)}
    ${tabs(LOAN_TABS.map(([id, label]) => ({ id, label, count: id === "findings" ? findings.length : id === "requests" ? tasks.length : id === "corrections" ? proposals.length : null })), activeTab, { idPrefix: "loantab" })}
    <div id="loan-panel" role="tabpanel"></div>`;

  const panel = qs("#loan-panel");
  const render = (tab) => {
    panel.setAttribute("aria-labelledby", `loantab-${tab}`);
    panel.innerHTML = loanPanel(tab, { loan, snapshot, documents, findings, tasks, proposals, audit: auditPayload, evaluation: evaluationData });
    if (tab === "history") wireAudit(loanId);
    if (tab === "findings") wireFindings(loanId, loan);
    if (tab === "requests") wireRequests(loanId);
    if (tab === "corrections") wireCorrections(loanId, loan, proposals);
  };
  wireTabs(viewport, (tab) => {
    history.replaceState(null, "", `#/loans/${loanId}/${tab}`);
    render(tab);
  });
  render(activeTab);
}

function nextActionCard(loan, workflow, findings) {
  const blocking = findings.filter((finding) => finding.blocking);
  const action = workflow.next_action;
  const actionable = workflow.actionable_by_me;
  return `<section class="card">
    <div class="card__head">
      <div><h2>${esc(action ? titleCase(action) : "No action needed from you")}</h2>
        <p>${esc(workflow.stage ? titleCase(workflow.stage) : readinessLabel(loan.readiness))}${actionable ? " · waiting on you" : ""}</p></div>
      <div>${badge(loan.readiness === "HELD" ? `${blocking.length} blocking` : readinessLabel(loan.readiness), loan.readiness === "HELD" ? "danger" : "ok")}</div>
    </div>
    ${blocking.length ? `<ul class="small" style="margin:0;padding-left:18px;color:var(--muted)">${blocking.slice(0, 4).map((finding) => `<li>${esc(finding.summary || finding.rule_id)}${finding.amount_minor ? ` — ${esc(money(finding.amount_minor))}` : ""}</li>`).join("")}</ul>
      <p class="small muted" style="margin-top:10px">An independent approver must confirm the correction before this case can proceed. Release stays blocked regardless.</p>` : `<p class="small muted">All blocking findings are cleared. The case can move to external review; funds are never released by this system.</p>`}
  </section>`;
}

function loanPanel(tab, data) {
  const { loan, snapshot, documents, findings, tasks, proposals, audit } = data;
  if (tab === "documents") return documentsPanel(documents);
  if (tab === "findings") return findingsPanel(findings, data.evaluation);
  if (tab === "requests") return requestsPanel(tasks);
  if (tab === "corrections") return correctionsPanel(loan, proposals);
  if (tab === "history") return historyPanel(audit, loan);
  return summaryPanel(loan, snapshot);
}

function summaryPanel(loan, snapshot) {
  const terms = snapshot.loan || {};
  const amounts = loan.latest_evaluation_id ? "" : "";
  return `<div class="split">
    <section class="card">
      <div class="card__head"><div><h2>Case summary</h2><p>What is blocking progress and how much money is involved.</p></div></div>
      <div class="summary-list">
        <div><span>Principal</span><strong class="amount">${esc(money(terms.principal_minor ?? 0))}</strong></div>
        <div><span>Note rate</span><strong class="amount">${esc(percent(terms.note_rate_pct ?? "—"))}</strong></div>
        <div><span>Monthly payment</span><strong class="amount">${esc(money(terms.payment_minor ?? 0))}</strong></div>
        <div><span>Closing</span><strong>${esc(shortDate(loan.closing_date))}</strong></div>
      </div>
      ${(loan.blocking_reasons || []).length ? `<h3 style="margin-top:8px">Blocking reasons</h3>
        <ul class="small muted">${loan.blocking_reasons.map((reason) => `<li><span class="mono">${esc(reason.rule_id)}</span> — ${esc(reason.message)}</li>`).join("")}</ul>` : `<p class="small muted">No blocking reasons on the current version.</p>`}
      <details class="tech"><summary>Technical detail · versions, digests, actions</summary>
        <dl>
          <dt>Loan id</dt><dd>${esc(loan.loan_id)}</dd>
          <dt>Current version</dt><dd>${esc(loan.version)}</dd>
          <dt>Latest evaluation</dt><dd>${esc(loan.latest_evaluation_id || "—")}</dd>
          <dt>State digest</dt><dd>${esc(loan.state_digest || "—")}</dd>
          <dt>Allowed actions</dt><dd>${esc((loan.allowed_actions || []).join(", ") || "—")}</dd>
          <dt>release_allowed</dt><dd>${esc(String(loan.release_allowed))}</dd>
          <dt>Unavailable</dt><dd>${esc((loan.unavailable_actions || []).join(", ") || "—")}</dd>
        </dl>
      </details>
    </section>
    <aside class="card">
      <div class="card__head"><div><h2>Who acts next</h2></div></div>
      <p class="small muted">${esc(loan.workflow?.next_action ? `${titleCase(loan.workflow.next_action)} is available to ${loan.workflow.actionable_by_me ? "you" : "another role"}.` : "No role is currently blocked on an action from this workspace.")}</p>
      <div class="list-row"><div class="list-row__main"><strong>Closer</strong><span>Prepares the correction</span></div>${badge("Closer", "neutral")}</div>
      <div class="list-row"><div class="list-row__main"><strong>Independent approver</strong><span>Decides the proposal</span></div>${badge("Approver", "neutral")}</div>
      <p class="small muted" style="margin-top:14px">The system never lets one person propose and approve the same correction.</p>
    </aside>
  </div>`;
}

function documentsPanel(documents) {
  const le = documents.le;
  const cd = documents.cd;
  const feeRows = (fees = [], tone = "") => fees.map((fee) => `
    <tr><td>${esc(fee.label)}<div class="small muted mono">${esc(fee.fee_key)}</div></td>
      <td class="mono">${esc(fee.section)}</td><td>${esc(titleCase(fee.tolerance_category || ""))}</td>
      <td class="num ${tone}">${esc(money(fee.amount_minor))}</td></tr>`).join("");
  return `<div class="split">
    <section class="card">
      <div class="card__head"><div><h2>Loan Estimate</h2><p>${le ? `Issued ${esc(shortDate(le.issued_on))} · revision ${esc(le.revision)}` : "No Loan Estimate on file."}</p></div></div>
      ${le ? `<table class="table table--compact"><thead><tr><th>Fee</th><th>Section</th><th>Tolerance</th><th class="num">Amount</th></tr></thead><tbody>${feeRows(le.fees)}</tbody></table>` : empty({ title: "Loan Estimate missing", body: "A Closing Disclosure cannot be reconciled without the Loan Estimate that preceded it." })}
    </section>
    <section class="card">
      <div class="card__head"><div><h2>Closing Disclosure</h2><p>${cd ? `Issued ${esc(shortDate(cd.issued_on))} · revision ${esc(cd.revision)}` : "Not received yet."}</p></div></div>
      ${cd ? `<table class="table table--compact"><thead><tr><th>Fee</th><th>Section</th><th>Tolerance</th><th class="num">Amount</th></tr></thead><tbody>${feeRows(cd.fees)}</tbody></table>` : `<div class="notice notice--warn"><h3>Upload required</h3><p>The case cannot be reconciled until the lender's Closing Disclosure is uploaded.</p></div>`}
    </section>
  </div>`;
}

function wireFindings(loanId, loan) {
  const button = qs("[data-reconcile]");
  if (!button) return;
  button.addEventListener("click", async () => {
    const output = qs("#reconcile-output");
    output.innerHTML = spinner("Reconciling the current version");
    try {
      await api.evaluate(loanId, { expected_version: loan.version, rule_pack_id: null });
      toast("Reconciliation complete", "info");
      await viewLoan(loanId, "findings");
    } catch (error) {
      output.innerHTML = errorPanel(error, { retry: "Reconcile again" });
      wireRetry(() => button.click());
    }
  });
}

function findingsPanel(findings, evaluation) {
  const reconcile = `<button class="button button--sm" data-reconcile>Re-run reconciliation</button>`;
  if (!findings.length) return `<section class="card"><div class="card__head"><div><h2>No findings on this version</h2><p>Run reconciliation to check the current documents.</p></div>${reconcile}</div><div id="reconcile-output" role="status" aria-live="polite"></div></section>`;
  return `<section class="card">
    <div class="card__head"><div><h2>Reconciliation findings</h2><p>Rule outcomes on the current version, blocking first.</p></div>
      <div style="display:flex;gap:8px;align-items:center">${reconcile}${evaluation ? badge(`Evaluation ${evaluation.status}`, evaluation.status === "REVIEW_READY" ? "ok" : "warn") : ""}</div></div>
    <div id="reconcile-output" role="status" aria-live="polite"></div>
    <table class="table">
      <thead><tr><th>Rule</th><th>Status</th><th>Finding</th><th class="num">Amount</th></tr></thead>
      <tbody>${findings.map((finding) => `
        <tr>
          <td class="mono">${esc(finding.rule_id)}<div class="small muted">${esc(finding.finding_id || "")}</div></td>
          <td>${badge(finding.status, finding.status === "FAIL" ? "danger" : "ok")}${finding.blocking ? `<div>${badge("Blocking", "danger")}</div>` : ""}</td>
          <td>${esc(finding.summary || "")}<details class="tech"><summary>Evidence and rule detail</summary>
            <pre>${esc(JSON.stringify({ applicability: finding.applicability, state: finding.state, amount_minor: finding.amount_minor }, null, 2))}</pre></details></td>
          <td class="num ${finding.blocking ? "delta--bad" : ""}">${finding.amount_minor == null ? "—" : esc(money(finding.amount_minor))}</td>
        </tr>`).join("")}</tbody>
    </table>
  </section>`;
}

function requestsPanel(tasks) {
  return `<section class="card">
    <div class="card__head"><div><h2>Counterparty evidence</h2><p>Requests sent to independent organisations.</p></div>
      <button class="button button--primary" data-new-task>Request evidence</button></div>
    ${tasks.length ? `<table class="table"><thead><tr><th>Request</th><th>Kind</th><th>State</th><th>Expires</th></tr></thead>
      <tbody>${tasks.map((task) => `<tr><td class="mono">${esc(task.task_id)}</td><td>${esc(titleCase(task.kind))}</td>
        <td>${badge(titleCase(task.state), task.state === "VALIDATED" ? "ok" : "warn")}</td><td>${esc(shortDate(task.expires_at))}</td></tr>`).join("")}</tbody></table>`
      : empty({ title: "No evidence requested", body: "Request a binder or title revision when a finding needs independent confirmation." })}
    <div id="task-output" role="status" aria-live="polite" style="margin-top:16px"></div>
  </section>`;
}

function wireRequests(loanId) {
  const button = qs("[data-new-task]");
  if (!button) return;
  button.addEventListener("click", () => {
    openDialog({
      title: "Request counterparty evidence",
      body: `<p>Choose what the independent organisation must confirm. The invitation code is shown once.</p>
        <div class="field"><label for="task-kind">Evidence kind</label><select id="task-kind">
          <option value="INSURANCE_BINDER">Insurance binder</option>
          <option value="TITLE_FEE_REVISION">Title fee revision</option></select></div>
        <div class="field"><label for="task-name">Organisation display name</label><input id="task-name" value="Synthetic Insurer"></div>`,
      confirmLabel: "Create request",
      onConfirm: async () => {
        const kind = qs("#task-kind")?.value;
        const display = qs("#task-name")?.value || "Synthetic counterparty";
        const output = qs("#task-output");
        if (!kind) { toast("Choose an evidence kind.", "danger"); return false; }
        try {
          const result = await api.requestTask(loanId, { kind, display_name: display });
          output.innerHTML = `<div class="notice notice--ok"><h3>Request created</h3>
            <p>Give this single-use code to ${esc(display)} through a trusted channel. It is not delivered by the system.</p>
            <p class="mono" style="font-size:1rem">${esc(result.invitation_code || "—")}</p>
            <p class="small muted">Task ${esc(result.task_id || "")} · sign in as ${esc(result.login_subject || "—")}</p></div>`;
          toast("Evidence request created", "info");
        } catch (error) {
          output.innerHTML = errorPanel(error);
        }
        return true;
      },
    });
  });
}

function readyAvailable(loan) {
  return loan.readiness === "REVIEW_READY" || (loan.allowed_actions || []).includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW");
}

function correctionsPanel(loan, proposals) {
  return `<section class="card">
    <div class="card__head"><div><h2>Corrections and approvals</h2><p>A closer proposes; an independent approver decides.</p></div>
      ${can("proposal.create") || role() === "closer" ? `<button class="button button--primary" data-new-proposal>Prepare correction</button>` : ""}${readyAvailable(loan) ? `<button class="button" data-ready-proposal>Propose ready for external review</button>` : ""}</div>
    ${proposals.length ? `<table class="table"><thead><tr><th>Proposal</th><th>Type</th><th>Status</th><th class="num">Against version</th><th></th></tr></thead>
      <tbody>${proposals.map((proposal) => `<tr>
        <td class="mono">${esc(proposal.proposal_id)}<div class="small muted">${esc(proposal.intent?.expires_at ? `expires ${shortDate(proposal.intent.expires_at)}` : "")}</div></td>
        <td>${esc(titleCase(proposal.action_type))}</td>
        <td>${badge(titleCase(proposal.status), proposal.status === "APPROVED" ? "ok" : String(proposal.status).startsWith("PENDING") ? "warn" : "danger")}</td>
        <td class="num">v${esc(proposal.expected_version)}</td>
        <td class="num"><button class="button button--sm" data-proposal="${esc(proposal.proposal_id)}">Inspect</button></td></tr>`).join("")}</tbody></table>`
      : empty({ title: "No correction proposed", body: "When findings require a cure credit or fee correction, prepare a proposal here for independent approval." })}
    <div id="proposal-output" role="status" aria-live="polite" style="margin-top:16px"></div>
    <details class="tech"><summary>Why a proposal cannot be approved by its author</summary><p class="small muted">The decision endpoint requires an approver session and the proposal's own intent hash. The closer's role is refused by the server, not hidden by this page.</p></details>
  </section>`;
}

function wireCorrections(loanId, loan, proposals) {
  qsa("[data-proposal]").forEach((button) => button.addEventListener("click", async () => {
    const payload = await api.proposal(button.dataset.proposal);
    const output = qs("#proposal-output");
    output.innerHTML = `<section class="card"><h3 class="mono">${esc(payload.proposal_id)}</h3>
      <p class="small muted">Status ${esc(titleCase(payload.status))} · expected version ${esc(payload.expected_version)}</p>
      <pre class="mono" style="background:var(--surface-2);padding:12px;overflow:auto">${esc(JSON.stringify(payload.intent?.ops || [], null, 2))}</pre>
      <p class="small muted">Intent hash <span class="mono">${esc(payload.intent_hash || payload.intent?.evaluation_result_hash || "—")}</span></p></section>`;
  }));

  const ready = qs("[data-ready-proposal]");
  if (ready) ready.addEventListener("click", async () => {
    try {
      const current = await api.loan(loanId);
      const result = await api.createProposal(loanId, {
        action_type: "READY_FOR_EXTERNAL_REVIEW",
        expected_version: current.version,
        evaluation_id: current.latest_evaluation_id || null,
        ops: [],
        reason: "All blocking findings cleared; requesting independent confirmation of readiness.",
      });
      toast(`Proposal ${result.proposal_id} sent for independent confirmation`, "info");
      await viewLoan(loanId, "corrections");
    } catch (error) {
      qs("#proposal-output").innerHTML = errorPanel(error);
    }
  });

  const prepare = qs("[data-new-proposal]");
  if (!prepare) return;
  prepare.addEventListener("click", async () => {
    let preview;
    try { preview = await api.correctionPreview(loanId); } catch (error) { qs("#proposal-output").innerHTML = errorPanel(error); return; }
    openDialog({
      title: "Prepare a correction",
      body: `<p>The server computed these operations for version ${esc(preview.expected_version ?? loan.version)}. They are proposed unchanged.</p>
        <pre class="mono" style="background:var(--surface-2);padding:12px;overflow:auto">${esc(JSON.stringify(preview.suggested_ops || preview.ops || [], null, 2))}</pre>
        <div class="field"><label for="proposal-reason">Reason for the correction</label><input id="proposal-reason" value="Zero-tolerance cure credit per reconciliation"></div>`,
      confirmLabel: "Submit proposal",
      onConfirm: async () => {
        try {
          const result = await api.createProposal(loanId, {
            action_type: "CORRECTION",
            expected_version: preview.expected_version ?? loan.version,
            evaluation_id: preview.evaluation_id ?? loan.latest_evaluation_id,
            ops: preview.suggested_ops || preview.ops || [],
            reason: qs("#proposal-reason")?.value || "Correction per reconciliation",
          });
          toast(`Proposal ${result.proposal_id} submitted for approval`, "info");
          await viewLoan(loanId, "corrections");
        } catch (error) {
          qs("#proposal-output").innerHTML = errorPanel(error);
          if (error.status === 409) toast("The case changed. Re-read it before proposing again.", "danger");
        }
        return true;
      },
    });
  });
}

function historyPanel(audit, loan) {
  const items = audit.items || [];
  return `<section class="card">
    <div class="card__head"><div><h2>Audit history</h2><p>Append-only receipts for this loan. Every event carries the hash of the one before it.</p></div>
      <button class="button" data-verify>Verify chain</button></div>
    <div id="verify-output" role="status" aria-live="polite"></div>
    ${items.length ? `<ol class="timeline" reversed>${items.slice(0, 40).map((event) => `
      <li><time>${esc(dateTime(event.occurred_at_utc))}</time>
        <div><strong>${esc(titleCase(event.event_type))}</strong>${event.actor_ref ? `<span class="small muted mono"> · ${esc(event.actor_ref)}</span>` : ""}
          <p>seq ${esc(event.seq)} · ${esc(event.event_id)}</p>
          <details class="tech"><summary>Receipt</summary><pre>${esc(JSON.stringify(event, null, 2))}</pre></details>
        </div></li>`).join("")}</ol>` : `<p class="small muted">No audit events yet.</p>`}
  </section>`;
}

function wireAudit(loanId) {
  const button = qs("[data-verify]");
  if (!button) return;
  button.addEventListener("click", async () => {
    const output = qs("#verify-output");
    output.innerHTML = spinner("Verifying the chain");
    try {
      const result = await api.verifyAudit(loanId);
      output.innerHTML = `<div class="notice ${result.valid ? "notice--ok" : "notice--danger"}">
        <h3>${result.valid ? "Chain verified" : "Chain does not verify"}</h3>
        <p>${esc(result.integrity_note || (result.valid ? "Every receipt links to its predecessor." : "A receipt is missing or altered."))}</p>
        <details class="tech"><summary>Verification receipt</summary><pre>${esc(JSON.stringify(result, null, 2))}</pre></details></div>`;
    } catch (error) {
      output.innerHTML = errorPanel(error, { retry: "Verify again" });
      wireRetry(() => button.click());
    }
  });
}

export { viewLoan, wireAudit };
