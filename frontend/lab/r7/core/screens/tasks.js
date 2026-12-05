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

async function viewTasks() {
  viewport.innerHTML = skeleton(3);
  const queue = await api.queue({ limit: 20 });
  const items = (queue.items || []).filter((item) => item.kind === "COUNTERPARTY_TASK");
  viewport.innerHTML = `
    <div class="page-head"><div><h1>Tasks</h1><p>Evidence requests waiting on an independent organisation.</p></div></div>
    ${items.length ? `<table class="table"><thead><tr><th>Loan</th><th>Request</th><th>Waiting on</th><th>Due</th></tr></thead>
      <tbody>${items.map((item) => `<tr><td><a href="#/loans/${esc(item.loan_id)}">${esc(item.loan_ref || item.loan_id)}</a></td>
        <td>${esc(item.headline || titleCase(item.kind))}</td>
        <td>${badge(titleCase(item.waiting_on?.role || "counterparty"), "warn")}</td>
        <td>${esc(shortDate(item.due_at))}</td></tr>`).join("")}</tbody></table>`
      : empty({ title: "No outstanding requests", body: "Requests for binder or title evidence appear here once a closer sends them." })}`;
}

export { viewTasks };
