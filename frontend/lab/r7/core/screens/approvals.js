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

async function viewApprovals() {
  viewport.innerHTML = skeleton(3);
  const page = await api.approvals();
  const items = (page.items || []).filter((item) => String(item.status || "").startsWith("PENDING"));
  viewport.innerHTML = `
    <div class="page-head"><div><h1>Approvals</h1><p>Proposals that need an independent decision. You cannot approve your own proposal.</p></div></div>
    ${items.length ? `<table class="table"><thead><tr><th>Proposal</th><th>Loan</th><th>Type</th><th class="num">Version</th><th></th></tr></thead>
      <tbody>${items.map((item) => `<tr><td class="mono">${esc(item.proposal_id)}</td>
        <td><a href="#/loans/${esc(item.loan_id)}/corrections">${esc(item.loan_id)}</a></td>
        <td>${esc(titleCase(item.action_type))}</td><td class="num">v${esc(item.expected_version)}</td>
        <td class="num"><button class="button button--sm button--primary" data-approve="${esc(item.proposal_id)}">Review</button></td></tr>`).join("")}</tbody></table>`
      : empty({ title: "Nothing awaiting approval", body: "A proposal appears here once a closer submits a correction against the current version." })}
    <p class="small muted" style="margin-top:16px">Decisions are recorded in the audit chain with the proposal's intent hash and expected version.</p>`;

  qsa("[data-approve]").forEach((button) => button.addEventListener("click", async () => {
    const proposal = await api.proposal(button.dataset.approve);
    const current = await api.loan(proposal.loan_id);
    const stale = Number(current.version) !== Number(proposal.expected_version);
    openDialog({
      title: stale ? "This proposal is no longer current" : "Approve this correction?",
      body: stale
        ? `<p>The case advanced to version ${esc(current.version)}; the proposal was written against version ${esc(proposal.expected_version)}. It cannot be approved.</p>`
        : `<p><strong>${esc(titleCase(proposal.action_type))}</strong> against version ${esc(proposal.expected_version)}.</p>
           <pre class="mono" style="background:var(--surface-2);padding:12px;overflow:auto">${esc(JSON.stringify(proposal.intent?.ops || [], null, 2))}</pre>
           <p class="small muted">Intent hash <span class="mono">${esc(proposal.intent_hash || "")}</span></p>`,
      confirmLabel: stale ? "Close" : "Approve",
      cancelLabel: stale ? "Back" : "Reject instead",
      onConfirm: async () => {
        if (stale) return true;
        try {
          await api.decide(proposal.proposal_id, {
            decision: "APPROVE",
            expected_version: proposal.expected_version,
            intent_hash: proposal.intent_hash,
            expected_state_digest: proposal.expected_state_digest || null,
            reason_code: "VERIFIED_CORRECTION",
          });
          toast("Correction approved", "info");
          await viewApprovals();
        } catch (error) {
          toast(error.status === 409 ? "The case moved; re-read before deciding." : error.message, "danger");
        }
        return true;
      },
    });
  }));
}

export { viewApprovals };
