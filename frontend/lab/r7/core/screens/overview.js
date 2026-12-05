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
import { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan, primaryLoanAction } from "../permissions.js";

async function viewOverview() {
  viewport.innerHTML = skeleton(5);
  if (!canLoans()) return viewOrganizationOverview();
  const [dashboard, queue] = await Promise.all([api.dashboard(), api.queue({ limit: 6 })]);
  const held = dashboard.by_readiness?.HELD ?? 0;
  const ready = dashboard.by_readiness?.READY_FOR_EXTERNAL_REVIEW ?? 0;
  const shortfall = dashboard.total_cure_shortfall_minor ?? 0;
  const blockingFindings = dashboard.open_blocking_finding_count ?? 0;

  viewport.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Overview</h1>
        <p>${dashboard.loan_count ?? 0} loan${dashboard.loan_count === 1 ? "" : "s"} in this organisation · updated ${esc(ago(dashboard.as_of))}</p>
      </div>
      <div class="page-head__actions">
        ${canCreateLoan() ? `<a class="button" href="#/loans">All loans</a>` : ""}
        ${primaryLoanAction()}
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><span>Held loans</span><strong>${held}</strong><small>Blocking findings: ${blockingFindings}</small></div>
      <div class="kpi"><span>Ready for review</span><strong>${ready}</strong><small>Awaiting external review</small></div>
      <div class="kpi"><span>Cure shortfall</span><strong>${esc(money(shortfall))}</strong><small>Across the portfolio</small></div>
      <div class="kpi"><span>Funding</span><strong>Outside Verdict</strong><small>No money is released by this system</small></div>
    </div>
    ${roleFirstScreen()}
    <div class="split">
      <section class="card">
        <div class="card__head"><div><h2>What needs you next</h2><p>Only actions assigned to you.</p></div></div>
        ${queue.items?.filter((item) => item.actionable_by_me).length ? `<table class="table">
          <thead><tr><th>Loan</th><th>Action</th><th>Waiting on</th><th></th></tr></thead>
          <tbody>${queue.items.filter((item) => item.actionable_by_me).map((item) => `
            <tr>
              <td><a href="#/loans/${esc(item.loan_id)}">${esc(item.loan_ref || item.loan_id)}</a><div class="small muted">${esc(item.headline || "")}</div></td>
              <td>${esc(titleCase(item.next_action || item.kind))}</td>
              <td><span class="badge ${item.actionable_by_me ? "badge--accent" : ""}">${esc(item.actionable_by_me ? "You" : titleCase(item.waiting_on?.role || "—"))}</span></td>
              <td class="num"><a href="#/loans/${esc(item.loan_id)}">Open</a></td>
            </tr>`).join("")}</tbody>
        </table>` : empty({ title: "Nothing is waiting on you", body: "Actions assigned to other people are not shown here. Open Loans to see every case this organisation holds.", action: "All loans", href: "#/loans" })}
      </section>
      <aside class="card">
        <div class="card__head"><div><h2>Readiness</h2><p>Computed from the latest evaluation of each loan.</p></div></div>
        ${Object.entries(dashboard.by_readiness || {}).map(([state, count]) => `
          <div class="list-row"><div class="list-row__main"><strong>${esc(readinessLabel(state))}</strong><span>${esc(state === "HELD" ? "Needs correction" : state === "READY_FOR_EXTERNAL_REVIEW" ? "Awaiting external review" : "In progress")}</span></div><span class="amount">${count}</span></div>`).join("") || `<p class="muted small">No readiness data yet.</p>`}
        <p class="small muted" style="margin-top:16px">${esc(dashboard.integrity_note || "Readiness describes the case, not funding. Funds move outside Verdict; nothing here disburses money.")}</p>
      </aside>
    </div>`;
  updateCounts();
}

async function viewOrganizationOverview() {
  const organization = store.organization || {};
  let members = null;
  try { members = await api.members(); } catch { members = null; }
  const items = members?.items || [];
  const active = items.filter((member) => member.active !== false);
  const byRole = active.reduce((acc, member) => { acc[member.role] = (acc[member.role] || 0) + 1; return acc; }, {});
  viewport.innerHTML = `
    <div class="page-head"><div><h1>${esc(organization.name || "Your organisation")}</h1><p>Administrator workspace · people and access</p></div>
      <div class="page-head__actions"><a class="button button--primary" href="#/settings">Manage access</a></div></div>
    <div class="kpis">
      <div class="kpi"><span>Active people</span><strong>${active.length}</strong><small>${items.length - active.length} inactive</small></div>
      <div class="kpi"><span>Closers</span><strong>${byRole.closer || 0}</strong><small>Create and prepare cases</small></div>
      <div class="kpi"><span>Approvers</span><strong>${byRole.approver || 0}</strong><small>Decide corrections</small></div>
      <div class="kpi"><span>Auditors</span><strong>${byRole.auditor || 0}</strong><small>Read and verify</small></div>
    </div>
    <section class="card">
      <div class="card__head"><div><h2>Your access</h2><p>What this account may do, as reported by the server.</p></div>
        ${badge(titleCase(role()), "neutral")}</div>
      <p class="small muted">This role manages people and settings, not closing decisions. A closer or approver account is a separate person with a separate invitation.</p>
      <details class="tech"><summary>Technical detail · granted actions</summary><pre>${esc(JSON.stringify(actions(), null, 2))}</pre></details>
    </section>`;
}

function roleFirstScreen() {
  if (role() === "approver") {
    return `<section class="card role-open">
      <div class="card__head"><div><h2>Independent approvals</h2><p>You decide corrections; you never draft them.</p></div>
        <a class="button button--primary" href="#/approvals">Open the approval queue</a></div>
      <p class="small muted">Each proposal shows its financial effect, the evidence behind it and the version it was written against. A proposal from an older version is not actionable.</p>
    </section>`;
  }
  if (role() === "auditor") {
    return `<section class="card role-open">
      <div class="card__head"><div><h2>Read and verify</h2><p>Audit access is read-only by design.</p></div>
        <a class="button button--primary" href="#/activity">Open the audit trail</a></div>
      <p class="small muted">Search authorised cases, inspect past decisions and re-verify chain integrity. No correction or approval action is available to this role.</p>
    </section>`;
  }
  if (canCreateLoan()) {
    return `<section class="card role-open">
      <div class="card__head"><div><h2>Start or continue a case</h2><p>A case needs terms, a Loan Estimate, then the Closing Disclosure.</p></div>
        <a class="button button--primary" href="#/loans/new">Create a loan</a></div>
      <ol class="role-open__steps small muted">
        <li>Enter the terms and the Loan Estimate the borrower was given.</li>
        <li>Upload the Closing Disclosure when the lender issues it.</li>
        <li>Review the findings, request evidence, prepare the correction.</li>
        <li>An independent approver decides; you cannot approve your own proposal.</li>
      </ol>
    </section>`;
  }
  return `<section class="card role-open"><div class="card__head"><div><h2>Read-only access</h2><p>This account has no closing actions.</p></div></div>
    <p class="small muted">An administrator can grant a closer, approver or auditor role from Settings.</p></section>`;
}

export { viewOverview, viewOrganizationOverview, roleFirstScreen };
