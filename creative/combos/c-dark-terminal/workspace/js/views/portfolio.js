/**
 * portfolio.js — Dense sortable/filterable Portfolio Triage view.
 * Implements AgnosticUI TanStack Panel features in zero-build vanilla JS/CSS:
 *   - Global search + status filter chips
 *   - Multi-sort (click = primary sort, Shift+click = secondary sort + badges)
 *   - Column visibility popover
 *   - Density switcher (compact / standard / comfortable)
 *   - Sticky thead + sticky Loan ID first column
 *   - Row selection + Bulk Human Review-Queue dialog (NEVER release)
 *   - CSV export (filtered or selected)
 *   - Page-size selector (2 / 4 / 10) + pagination
 *   - <768px responsive labeled cards
 */

import { store, getCounts, getLoanCureCents, setDensity, queueBulkReview, notify } from "../store.js";
import {
  formatCents,
  formatApr,
  formatDti,
  computeCureBreakdown,
  diffCents,
} from "../format.js";
import { renderStateMark, renderStateLegend, escapeHtml, ALL_STATES } from "../state-marks.js";

const TOGGLEABLE_COLS = [
  { key: "specimen", label: "Specimen" },
  { key: "borrower", label: "Borrower (Synthetic)" },
  { key: "scenario", label: "Scenario" },
  { key: "state", label: "Compliance State" },
  { key: "cureHeld", label: "Cure Held" },
  { key: "aprDti", label: "APR / DTI" },
  { key: "dueDate", label: "Due / SLA" },
];

function getMetricSortValue(loan, key) {
  switch (key) {
    case "id":
      return loan.id;
    case "specimen":
      return loan.specimen;
    case "borrower":
      return loan.borrower;
    case "scenario":
      return loan.scenario;
    case "state":
      return loan.state;
    case "cureHeld":
      return getLoanCureCents(loan);
    case "aprDti":
      return loan.id === "loan-demo-002" ? loan.dti_after_bps : loan.apr_computed_1e4;
    case "dueDate":
      return loan.due_date;
    default:
      return loan.id;
  }
}

function getFilteredAndSortedLoans() {
  const q = store.search.trim().toLowerCase();
  const status = store.statusFilter;

  const filtered = store.loans.filter((loan) => {
    if (status !== "ALL" && loan.state !== status) return false;
    if (!q) return true;
    const hay = [
      loan.id,
      loan.specimen,
      loan.borrower,
      loan.scenario,
      loan.state,
      loan.substate,
      loan.headline_reason,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const sorts = store.sorts.length ? store.sorts : [{ key: "id", dir: "asc" }];
  filtered.sort((a, b) => {
    for (const s of sorts) {
      const va = getMetricSortValue(a, s.key);
      const vb = getMetricSortValue(b, s.key);
      let cmp = 0;
      if (typeof va === "number" && typeof vb === "number") {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      if (cmp !== 0) return s.dir === "desc" ? -cmp : cmp;
    }
    return 0;
  });

  return filtered;
}

function formatAprOrDtiCell(loan) {
  if (loan.id === "loan-demo-001") {
    return `${formatApr(loan.apr_disclosed_1e4)}→${formatApr(loan.apr_computed_1e4)}`;
  }
  if (loan.id === "loan-demo-002") {
    return `DTI ${formatDti(loan.dti_before_bps)}→${formatDti(loan.dti_after_bps)}`;
  }
  if (loan.id === "loan-demo-003") {
    return `Wire calls: ${loan.payment_adapter_calls}`;
  }
  const delta = diffCents(loan.regression_fee_after_cents, loan.regression_fee_before_cents);
  return `${formatCents(loan.regression_fee_before_cents)}→${formatCents(loan.regression_fee_after_cents)} (${formatCents(delta, { signed: true })})`;
}

function shortScenarioLabel(loan) {
  if (loan.id === "loan-demo-001") return "A · Recon ($615)";
  if (loan.id === "loan-demo-002") return "B · Ins / DTI";
  if (loan.id === "loan-demo-003") return "C · Wire Blocked";
  return "D · Fee Regression";
}

function formatCureCell(loan) {
  const cure = getLoanCureCents(loan);
  if (loan.id === "loan-demo-001") {
    return `<div class="privacy-amount" style="color:var(--brass-bright);font-weight:700;">${formatCents(cure)}</div><div style="font-size:10px;color:var(--ink-muted)">${formatCents(loan.box_a_breach_cents)}+${formatCents(loan.bucket_10_excess_cents)}</div>`;
  }
  return `<span class="privacy-amount">${formatCents(cure)}</span>`;
}

function csvEscape(v) {
  const s = String(v ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportLoansCsv(loansToExport, filename = "mortgage-closing-portfolio.csv") {
  const header = [
    "loan_id",
    "specimen",
    "borrower",
    "scenario",
    "state",
    "version",
    "box_a_breach",
    "bucket_10_excess",
    "total_cure_held",
    "finance_charge_separate",
    "apr_or_dti",
    "due_date",
    "release_allowed",
  ];
  const rows = loansToExport.map((l) => [
    l.id,
    l.specimen,
    l.borrower,
    l.scenario,
    l.state,
    `v${l.version}`,
    formatCents(l.box_a_breach_cents),
    formatCents(l.bucket_10_excess_cents),
    formatCents(getLoanCureCents(l)),
    formatCents(l.finance_charge_understatement_cents),
    formatAprOrDtiCell(l),
    l.due_date,
    "false",
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function renderPortfolioView(root, ctx) {
  const counts = getCounts();
  const flagship = store.loans.find((l) => l.id === "loan-demo-001") || store.loans[0];
  const cure = flagship
    ? computeCureBreakdown(flagship.box_a_breach_cents, flagship.bucket_10_excess_cents)
    : computeCureBreakdown(49500, 12000);

  const allFiltered = getFilteredAndSortedLoans();
  const totalPages = Math.max(1, Math.ceil(allFiltered.length / store.pageSize));
  if (store.page > totalPages) store.page = totalPages;
  const startIdx = (store.page - 1) * store.pageSize;
  const pageLoans = allFiltered.slice(startIdx, startIdx + store.pageSize);
  const selectedInPage = pageLoans.filter((l) => store.selectedLoanIds.has(l.id));
  const allVisibleSelected = pageLoans.length > 0 && selectedInPage.length === pageLoans.length;

  function sortBadge(key) {
    const idx = store.sorts.findIndex((s) => s.key === key);
    if (idx === -1) return "";
    const s = store.sorts[idx];
    const arrow = s.dir === "asc" ? "▲" : "▼";
    const order = store.sorts.length > 1 ? `<span class="sort-order">${idx + 1}</span>` : "";
    return `<span class="sort-ind">${arrow}</span>${order}`;
  }

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">CONTROL PLANE // PORTFOLIO TRIAGE</div>
        <h1 class="page-title">Closing Portfolio &amp; Exception Queue</h1>
        <p class="page-sub">Deterministic post-application compliance arbiter. Shift+click headers for multi-sort. Click any row to inspect LE vs CD, simulator, or audit receipt.</p>
      </div>
      <div class="toolbar-group">
        <a href="#held" class="btn-term-crimson">Held Signal Board (${counts.overdue} overdue)</a>
        <a href="#approvals" class="btn-term-brass">Approvals Inbox (${counts.pending} pending)</a>
      </div>
    </div>

    <div class="kpi-grid-4">
      <div class="kpi-card is-brass">
        <div class="kpi-label">SCENARIO A TOTAL CURE HELD</div>
        <div class="kpi-value brass privacy-amount">${escapeHtml(cure.total)}</div>
        <div class="kpi-sub mono-fig">${escapeHtml(cure.equation)}</div>
      </div>
      <div class="kpi-card is-crimson">
        <div class="kpi-label">FINANCE CHARGE (SEPARATE)</div>
        <div class="kpi-value crimson privacy-amount">${formatCents(flagship.finance_charge_understatement_cents)}</div>
        <div class="kpi-sub">Reg Z understatement · never netted</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">APR / DTI / FIREWALL</div>
        <div class="kpi-value mono-fig" style="font-size:15px;">7.1163% → 7.1288%</div>
        <div class="kpi-sub mono-fig">DTI 40.00% → 43.43% (review) · Wire 0 calls</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">REGRESSION (LOAN-DEMO-004)</div>
        <div class="kpi-value mono-fig privacy-amount" style="font-size:16px;">$1,261.00 → $800.00</div>
        <div class="kpi-sub mono-fig">Delta ${formatCents(diffCents(80000, 126100), { signed: true })} · isolated from Scenario A</div>
      </div>
    </div>

    ${renderStateLegend()}

    <section class="term-panel" aria-label="Portfolio Data Grid">
      <div class="grid-toolbar">
        <div class="toolbar-group">
          <input type="search" id="grid-search" class="term-input" placeholder="Search loan, borrower, state…" value="${escapeHtml(store.search)}" aria-label="Search portfolio loans" />
          <label class="hdr-role-wrap">
            <span class="hdr-role-lbl">DENSITY:</span>
            <select id="density-select" class="term-select" aria-label="Table row density">
              <option value="compact" ${store.density === "compact" ? "selected" : ""}>Compact (28px)</option>
              <option value="standard" ${store.density === "standard" ? "selected" : ""}>Standard (36px)</option>
              <option value="comfortable" ${store.density === "comfortable" ? "selected" : ""}>Comfortable (44px)</option>
            </select>
          </label>
        </div>

        <div class="toolbar-group">
          <div class="col-menu-wrap">
            <button type="button" id="btn-cols-menu" class="btn-term-sm" aria-expanded="false">Columns ▾</button>
            <div class="col-menu-popover" id="cols-menu-popover" hidden>
              <div class="sb-label" style="margin-bottom:4px;">VISIBLE COLUMNS</div>
              ${TOGGLEABLE_COLS.map(
                (col) => `
                <label class="col-check-row">
                  <input type="checkbox" data-col-toggle="${col.key}" ${store.visibleCols[col.key] ? "checked" : ""} />
                  <span>${escapeHtml(col.label)}</span>
                </label>`
              ).join("")}
            </div>
          </div>
          <button type="button" id="btn-export-csv" class="btn-term-sm">Export CSV</button>
        </div>
      </div>

      <div class="chip-row" role="group" aria-label="Filter by compliance state">
        <button type="button" class="filter-chip ${store.statusFilter === "ALL" ? "is-active" : ""}" data-status-chip="ALL">All (${store.loans.length})</button>
        ${ALL_STATES.map((st) => {
          const cnt = store.loans.filter((l) => l.state === st).length;
          return `<button type="button" class="filter-chip ${store.statusFilter === st ? "is-active" : ""}" data-status-chip="${escapeHtml(st)}">${escapeHtml(st)} (${cnt})</button>`;
        }).join("")}
      </div>

      <div class="bulk-bar" id="bulk-action-bar" ${store.selectedLoanIds.size === 0 ? "hidden" : ""}>
        <div class="mono-fig" style="font-size:12px;">
          <strong>${store.selectedLoanIds.size}</strong> loan(s) selected · <span style="color:var(--ink-muted)">Human review queue only (release_allowed=false)</span>
        </div>
        <div class="toolbar-group">
          <button type="button" id="btn-bulk-queue" class="btn-term-brass">Queue for Human Approval</button>
          <button type="button" id="btn-bulk-csv" class="btn-term-sm">Export Selected CSV</button>
          <button type="button" id="btn-bulk-clear" class="btn-term-sm">Clear</button>
        </div>
      </div>

      ${
        pageLoans.length === 0
          ? `<div class="term-panel-body" style="text-align:center;padding:32px;">
               <p style="margin:0 0 8px;font-family:var(--font-mono);font-weight:700;">No loans match active filters.</p>
               <button type="button" id="btn-reset-filters" class="btn-term-sm">Reset search &amp; filters</button>
             </div>`
          : `
      <div class="table-scroll-wrap portfolio-table-wrap">
        <table class="term-table" aria-label="Mortgage closing triage table">
          <thead>
            <tr>
              <th class="sticky-col-select">
                <input type="checkbox" id="chk-select-all" ${allVisibleSelected ? "checked" : ""} aria-label="Select all visible rows" />
              </th>
              <th class="sticky-col-loan is-sortable" data-sort-col="id">Loan ID ${sortBadge("id")}</th>
              ${store.visibleCols.specimen ? `<th class="is-sortable" data-sort-col="specimen">Specimen ${sortBadge("specimen")}</th>` : ""}
              ${store.visibleCols.borrower ? `<th class="is-sortable" data-sort-col="borrower">Borrower ${sortBadge("borrower")}</th>` : ""}
              ${store.visibleCols.scenario ? `<th class="is-sortable" data-sort-col="scenario">Scenario ${sortBadge("scenario")}</th>` : ""}
              ${store.visibleCols.state ? `<th class="is-sortable" data-sort-col="state">State (Mark + Text) ${sortBadge("state")}</th>` : ""}
              ${store.visibleCols.cureHeld ? `<th class="num-col is-sortable" data-sort-col="cureHeld">Cure Held ${sortBadge("cureHeld")}</th>` : ""}
              ${store.visibleCols.aprDti ? `<th class="num-col is-sortable" data-sort-col="aprDti">APR / DTI / Delta ${sortBadge("aprDti")}</th>` : ""}
              ${store.visibleCols.dueDate ? `<th class="is-sortable" data-sort-col="dueDate">Due / SLA ${sortBadge("dueDate")}</th>` : ""}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${pageLoans
              .map((loan) => {
                const isSel = store.selectedLoanIds.has(loan.id);
                return `
              <tr class="${isSel ? "is-selected" : ""}">
                <td class="sticky-col-select">
                  <input type="checkbox" data-row-select="${escapeHtml(loan.id)}" ${isSel ? "checked" : ""} aria-label="Select ${escapeHtml(loan.id)}" />
                </td>
                <td class="sticky-col-loan mono-fig" style="white-space:nowrap;">
                  <a href="#loan/${escapeHtml(loan.id)}/overview" style="color:var(--brass-bright);font-weight:700;text-decoration:none;">${escapeHtml(loan.id)}</a>
                  <div style="font-size:10px;color:var(--ink-muted);">v${loan.version} · release=false</div>
                </td>
                ${store.visibleCols.specimen ? `<td class="mono-fig" style="white-space:nowrap;">${escapeHtml(loan.specimen)}</td>` : ""}
                ${store.visibleCols.borrower ? `<td style="white-space:nowrap;">${escapeHtml(loan.borrower.replace(" (Synthetic)", ""))}</td>` : ""}
                ${store.visibleCols.scenario ? `<td title="${escapeHtml(loan.scenario)}" style="white-space:nowrap;">${escapeHtml(shortScenarioLabel(loan))}</td>` : ""}
                ${store.visibleCols.state ? `<td>${renderStateMark(loan.state)}</td>` : ""}
                ${store.visibleCols.cureHeld ? `<td class="num-col">${formatCureCell(loan)}</td>` : ""}
                ${store.visibleCols.aprDti ? `<td class="num-col">${escapeHtml(formatAprOrDtiCell(loan))}</td>` : ""}
                ${
                  store.visibleCols.dueDate
                    ? `<td class="mono-fig" style="white-space:nowrap;">${escapeHtml(loan.due_date)}${
                        loan.overdue ? ` <span style="color:#ff9c99;font-weight:700;">OVERDUE</span>` : ""
                      }</td>`
                    : ""
                }
                <td>
                  <div class="toolbar-group" style="flex-wrap:nowrap;">
                    <a href="#loan/${escapeHtml(loan.id)}/compliance" class="btn-term-sm">Inspect</a>
                    ${
                      loan.state === "Blocked"
                        ? `<a href="#held" class="btn-term-crimson">Signal</a>`
                        : `<a href="#approvals" class="btn-term-sm">Review</a>`
                    }
                  </div>
                </td>
              </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>

      <!-- Mobile <768px Card Layout -->
      <div class="mobile-cards-list" aria-label="Mobile portfolio cards">
        ${pageLoans
          .map(
            (loan) => `
          <article class="mobile-loan-card ${loan.state === "Blocked" ? "is-blocked" : ""}">
            <div class="mlc-head">
              <div>
                <a href="#loan/${escapeHtml(loan.id)}/overview" class="mono-fig" style="color:var(--brass-bright);font-weight:700;text-decoration:none;">${escapeHtml(loan.id)} · ${escapeHtml(loan.specimen)}</a>
                <div style="font-size:11.5px;color:var(--ink-secondary);">${escapeHtml(loan.borrower)}</div>
              </div>
              ${renderStateMark(loan.state)}
            </div>
            <div class="mlc-row"><span class="mlc-label">SCENARIO</span><span>${escapeHtml(loan.scenario)}</span></div>
            <div class="mlc-row"><span class="mlc-label">CURE HELD</span><span class="mono-fig">${formatCureCell(loan)}</span></div>
            <div class="mlc-row"><span class="mlc-label">KEY METRIC</span><span class="mono-fig">${escapeHtml(formatAprOrDtiCell(loan))}</span></div>
            <div class="mlc-row"><span class="mlc-label">DUE / SLA</span><span class="mono-fig">${escapeHtml(loan.due_date)}${loan.overdue ? " · OVERDUE" : ""}</span></div>
            <div class="toolbar-group" style="margin-top:4px;">
              <a href="#loan/${escapeHtml(loan.id)}/compliance" class="btn-term-sm" style="flex:1;">Open Case</a>
              ${
                loan.state === "Blocked"
                  ? `<a href="#held" class="btn-term-crimson" style="flex:1;">Held Signal</a>`
                  : `<a href="#approvals" class="btn-term-brass" style="flex:1;">Approvals</a>`
              }
            </div>
          </article>`
          )
          .join("")}
      </div>`
      }

      <div class="grid-footer">
        <div class="toolbar-group">
          <label class="hdr-role-wrap">
            <span class="hdr-role-lbl">ROWS / PAGE:</span>
            <select id="page-size-select" class="term-select" aria-label="Rows per page">
              <option value="2" ${store.pageSize === 2 ? "selected" : ""}>2 / page</option>
              <option value="4" ${store.pageSize === 4 ? "selected" : ""}>4 / page</option>
              <option value="10" ${store.pageSize === 10 ? "selected" : ""}>10 / page</option>
            </select>
          </label>
          <span class="mono-fig" style="font-size:11.5px;color:var(--ink-secondary);">
            Showing ${allFiltered.length === 0 ? 0 : startIdx + 1}–${Math.min(startIdx + store.pageSize, allFiltered.length)} of ${allFiltered.length}
          </span>
        </div>

        <div class="pagination-btns" role="navigation" aria-label="Pagination">
          <button type="button" class="page-btn" id="btn-prev-page" ${store.page <= 1 ? "disabled" : ""}>Prev</button>
          ${Array.from({ length: totalPages }, (_, i) => i + 1)
            .map(
              (p) =>
                `<button type="button" class="page-btn ${p === store.page ? "is-active" : ""}" data-goto-page="${p}">${p}</button>`
            )
            .join("")}
          <button type="button" class="page-btn" id="btn-next-page" ${store.page >= totalPages ? "disabled" : ""}>Next</button>
        </div>
      </div>
    </section>
  `;

  // Bindings
  root.querySelector("#grid-search")?.addEventListener("input", (e) => {
    store.search = e.target.value;
    store.page = 1;
    renderPortfolioView(root, ctx);
    const input = root.querySelector("#grid-search");
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });

  root.querySelector("#density-select")?.addEventListener("change", (e) => {
    setDensity(e.target.value);
  });

  root.querySelector("#page-size-select")?.addEventListener("change", (e) => {
    store.pageSize = Number(e.target.value);
    store.page = 1;
    notify();
  });

  root.querySelectorAll("[data-status-chip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.statusFilter = btn.dataset.statusChip;
      store.page = 1;
      notify();
    });
  });

  root.querySelectorAll("[data-sort-col]").forEach((th) => {
    th.addEventListener("click", (e) => {
      const key = th.dataset.sortCol;
      const existing = store.sorts.find((s) => s.key === key);
      if (e.shiftKey) {
        if (existing) {
          existing.dir = existing.dir === "asc" ? "desc" : "asc";
        } else {
          store.sorts.push({ key, dir: "asc" });
        }
      } else {
        if (existing && store.sorts.length === 1) {
          existing.dir = existing.dir === "asc" ? "desc" : "asc";
        } else {
          store.sorts = [{ key, dir: "asc" }];
        }
      }
      notify();
    });
  });

  const colsBtn = root.querySelector("#btn-cols-menu");
  const colsMenu = root.querySelector("#cols-menu-popover");
  colsBtn?.addEventListener("click", () => {
    const open = colsMenu.hidden;
    colsMenu.hidden = !open;
    colsBtn.setAttribute("aria-expanded", String(open));
  });

  root.querySelectorAll("[data-col-toggle]").forEach((chk) => {
    chk.addEventListener("change", () => {
      store.visibleCols[chk.dataset.colToggle] = chk.checked;
      notify();
    });
  });

  root.querySelector("#chk-select-all")?.addEventListener("change", (e) => {
    if (e.target.checked) {
      pageLoans.forEach((l) => store.selectedLoanIds.add(l.id));
    } else {
      pageLoans.forEach((l) => store.selectedLoanIds.delete(l.id));
    }
    notify();
  });

  root.querySelectorAll("[data-row-select]").forEach((chk) => {
    chk.addEventListener("change", () => {
      const id = chk.dataset.rowSelect;
      if (chk.checked) store.selectedLoanIds.add(id);
      else store.selectedLoanIds.delete(id);
      notify();
    });
  });

  root.querySelector("#btn-bulk-clear")?.addEventListener("click", () => {
    store.selectedLoanIds.clear();
    notify();
  });

  root.querySelector("#btn-export-csv")?.addEventListener("click", () => {
    exportLoansCsv(allFiltered, "mortgage-closing-filtered.csv");
    ctx.toast(`Exported ${allFiltered.length} loan row(s) to CSV.`);
  });

  root.querySelector("#btn-bulk-csv")?.addEventListener("click", () => {
    const chosen = store.loans.filter((l) => store.selectedLoanIds.has(l.id));
    exportLoansCsv(chosen, "mortgage-closing-selected.csv");
    ctx.toast(`Exported ${chosen.length} selected row(s) to CSV.`);
  });

  root.querySelector("#btn-bulk-queue")?.addEventListener("click", () => {
    ctx.openBulkReviewModal(Array.from(store.selectedLoanIds), async (ids) => {
      await queueBulkReview(ids);
      ctx.toast(`Queued ${ids.length} loan(s) for separate human approval review (release_allowed=false).`);
    });
  });

  root.querySelector("#btn-prev-page")?.addEventListener("click", () => {
    if (store.page > 1) {
      store.page -= 1;
      notify();
    }
  });
  root.querySelector("#btn-next-page")?.addEventListener("click", () => {
    if (store.page < totalPages) {
      store.page += 1;
      notify();
    }
  });
  root.querySelectorAll("[data-goto-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.page = Number(btn.dataset.gotoPage);
      notify();
    });
  });
  root.querySelector("#btn-reset-filters")?.addEventListener("click", () => {
    store.search = "";
    store.statusFilter = "ALL";
    store.page = 1;
    notify();
  });
}
