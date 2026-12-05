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

let loanQuery = { q: "", readiness: "", cursor: "" };

async function viewLoans() {
  viewport.innerHTML = `
    <div class="page-head"><div><h1>Loans</h1><p>Every case this organisation holds, newest first.</p></div>
      <div class="page-head__actions">${canCreateLoan() ? `<a class="button button--primary" href="#/loans/new">New loan</a>` : ""}</div></div>
    <form class="filters" role="search" data-filters>
      <div class="field"><label for="q">Search</label><input id="q" name="q" type="search" placeholder="Case reference or loan id" value="${esc(loanQuery.q)}"></div>
      <div class="field"><label for="readiness">Readiness</label><select id="readiness" name="readiness">
        ${[["", "All"], ["HELD", "Held"], ["READY_FOR_EXTERNAL_REVIEW", "Ready for external review"], ["IN_REVIEW", "In review"], ["INCOMPLETE", "Incomplete"]]
          .map(([v, t]) => `<option value="${v}" ${loanQuery.readiness === v ? "selected" : ""}>${t}</option>`).join("")}
      </select></div>
      <button class="button" type="submit">Apply</button>
    </form>
    <div id="loan-results">${skeleton(4)}</div>`;

  qs("[data-filters]").addEventListener("submit", (event) => {
    event.preventDefault();
    loanQuery = { q: qs("#q").value.trim(), readiness: qs("#readiness").value, cursor: "" };
    loadLoanResults();
  });
  await loadLoanResults();
}

async function loadLoanResults() {
  const results = qs("#loan-results");
  if (!results) return;
  results.innerHTML = skeleton(4);
  try {
    const page = await api.loans({ ...loanQuery, limit: 12 });
    const items = page.items || [];
    results.innerHTML = items.length ? `
      <table class="table">
        <thead><tr><th>Case</th><th>Closing</th><th>Version</th><th>Status</th><th class="num">Action</th></tr></thead>
        <tbody>${items.map((loan) => `
          <tr>
            <td><a href="#/loans/${esc(loan.loan_id)}">${esc(loan.external_ref)}</a><div class="small muted">${esc(loan.loan_id)}</div></td>
            <td>${esc(shortDate(loan.closing_date))}</td>
            <td class="mono">v${esc(loan.version)}</td>
            <td>${badge(readinessLabel(loan.readiness), loan.readiness === "HELD" ? "danger" : loan.readiness === "READY_FOR_EXTERNAL_REVIEW" ? "ok" : "warn")}</td>
            <td class="num"><a href="#/loans/${esc(loan.loan_id)}">${esc(titleCase((loan.allowed_actions || [])[0] || "Open"))}</a></td>
          </tr>`).join("")}</tbody>
      </table>
      <p class="small muted" style="margin-top:14px">${esc(page.total_matching ?? items.length)} matching · page size ${esc(page.items?.length || 0)}${page.next_cursor ? ' · more available' : ""}</p>
      ${page.next_cursor ? `<button class="button" data-more>Load more</button>` : ""}`
      : empty({ title: "Create your first loan", body: "A loan starts with terms and a Loan Estimate. Upload the Closing Disclosure once the lender issues it, then reconcile.", action: "New loan", href: "#/loans/new" });

    if (page.next_cursor) {
      qs("[data-more]")?.addEventListener("click", async () => {
        const next = await api.loans({ ...loanQuery, cursor: page.next_cursor, limit: 12 });
        const rows = (next.items || []).map((loan) => `
          <tr><td><a href="#/loans/${esc(loan.loan_id)}">${esc(loan.external_ref)}</a></td><td>${esc(shortDate(loan.closing_date))}</td>
          <td class="mono">v${esc(loan.version)}</td><td>${badge(readinessLabel(loan.readiness), "warn")}</td>
          <td class="num"><a href="#/loans/${esc(loan.loan_id)}">Open</a></td></tr>`).join("");
        qs("tbody", results).insertAdjacentHTML("beforeend", rows);
        qs("[data-more]")?.remove();
      });
    }
  } catch (error) {
    results.innerHTML = errorPanel(error, { retry: "Retry" });
    wireRetry(loadLoanResults);
  }
}

export { viewLoans, loadLoanResults, loanQuery };
