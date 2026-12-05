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

async function viewActivity() {
  viewport.innerHTML = skeleton(3);
  const loans = await api.loans({ limit: 5 });
  const first = (loans.items || [])[0];
  if (!first) {
    viewport.innerHTML = `<div class="page-head"><div><h1>Activity</h1><p>The audit trail for your organisation.</p></div></div>${empty({ title: "No activity yet", body: "Audit receipts appear once a loan exists." })}`;
    return;
  }
  const audit = await api.audit(first.loan_id);
  viewport.innerHTML = `
    <div class="page-head"><div><h1>Activity</h1><p>Most recent receipts for ${esc(first.external_ref)}.</p></div>
      <div class="page-head__actions"><button class="button" data-verify>Verify chain</button></div></div>
    <div id="verify-output" role="status" aria-live="polite"></div>
    <section class="card"><ol class="timeline" reversed>${(audit.items || []).slice(0, 30).map((event) => `
      <li><time>${esc(dateTime(event.occurred_at_utc))}</time><div><strong>${esc(titleCase(event.event_type))}</strong>
        <p>${esc(event.event_id)} · seq ${esc(event.seq)}</p>
        <details class="tech"><summary>Receipt</summary><pre>${esc(JSON.stringify(event, null, 2))}</pre></details></div></li>`).join("")}</ol></section>`;
  wireAudit(first.loan_id);
}

import { wireAudit } from "./loan.js";

export { viewActivity };
