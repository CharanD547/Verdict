/**
 * views.js — Pure static HTML renderers for every Combo A workspace view & tab.
 * All monetary figures derive from integer cents via formatCents/sumCents.
 * Zero animation inside the ledger; zero blur/glass over figures, Blocked, or intent_hash.
 */

import { renderDtiDitherChart, renderToleranceDitherChart } from "./dither.js";
import { ALL_STATES, escapeHtml, formatCents, statusMarkHtml, sumCents } from "./money.js";
import { canApproveProposal, getAllLoans, getAllProposals, getIdentity, store } from "./state.js";

function shortHash(h) {
  if (!h) return "—";
  return h.slice(0, 12) + "…" + h.slice(-8);
}

/* ==========================================================================
   1. Portfolio Triage View
   ========================================================================== */
export function renderPortfolioView(uiState) {
  const loans = getAllLoans();
  const m495 = store.loans["loan-demo-001"];
  const m = m495.metrics;
  const computedTotal = sumCents([m.box_a_breach_cents, m.bucket_10pct_excess_cents]);

  const query = (uiState.search || "").trim().toLowerCase();
  const filterState = uiState.filterState || "ALL";
  const sortBy = uiState.sortBy || "loan_id";
  const sortDir = uiState.sortDir || "asc";

  let filtered = loans.filter((l) => {
    const matchesState = filterState === "ALL" || l.status === filterState;
    const hay = `${l.loan_id} ${l.specimen} ${l.borrower} ${l.status} ${l.scenario_title}`.toLowerCase();
    const matchesQ = !query || hay.includes(query);
    return matchesState && matchesQ;
  });

  filtered.sort((a, b) => {
    let cmp = 0;
    if (sortBy === "cure") {
      cmp = a.metrics.total_cure_held_cents - b.metrics.total_cure_held_cents;
    } else if (sortBy === "state") {
      cmp = a.status.localeCompare(b.status);
    } else if (sortBy === "due") {
      cmp = a.due_utc.localeCompare(b.due_utc);
    } else {
      cmp = a.loan_id.localeCompare(b.loan_id);
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  const filterChips = ["ALL", ...ALL_STATES]
    .map((st) => {
      const active = filterState === st;
      const count = st === "ALL" ? loans.length : loans.filter((l) => l.status === st).length;
      return `
        <button type="button" class="ws-chip ${active ? "is-active" : ""}" data-filter-state="${escapeHtml(st)}">
          <span>${st === "ALL" ? "All" : escapeHtml(st)}</span>
          <span class="mono ws-chip__count">${count}</span>
        </button>
      `;
    })
    .join("");

  const desktopRows = filtered
    .map((l) => {
      const cure = l.metrics.total_cure_held_cents;
      const aprDelta = l.metrics.apr_delta_pp;
      const isBlocked = l.status === "Blocked";
      const dueStr = l.due_utc.slice(0, 16).replace("T", " ") + "Z";
      return `
        <tr class="ws-table__row ${isBlocked ? "is-blocked-row" : ""}" data-open-loan="${escapeHtml(l.loan_id)}">
          <td class="mono ws-nowrap">
            <a class="ws-link" href="#loan/${escapeHtml(l.loan_id)}/overview">
              <strong>${escapeHtml(l.loan_id)}</strong>
            </a>
            <div class="ws-cell-sub mono">${escapeHtml(l.specimen)} · ${escapeHtml(l.snapshot_version)}</div>
          </td>
          <td>
            <div class="ws-cell-main">${escapeHtml(l.borrower)}</div>
            <div class="ws-cell-sub">${escapeHtml(l.scenario_title)}</div>
          </td>
          <td>
            ${statusMarkHtml(l.status)}
            ${isBlocked ? `<div class="ws-blocked-inline mono">Blocked — hostile wire instruction, payment adapter calls = 0</div>` : ""}
          </td>
          <td class="mono ws-num ${cure > 0 ? "ws-num--brass" : ""}" data-figure>
            ${cure > 0 ? escapeHtml(formatCents(cure)) : (l.loan_id === "loan-demo-004" ? escapeHtml(formatCents(l.metrics.committed_fee_cents || l.metrics.baseline_fee_cents)) + " (iso.)" : escapeHtml(formatCents(0)))}
          </td>
          <td class="mono ws-num" data-figure>${escapeHtml(aprDelta)}</td>
          <td class="mono ws-num">
            <span>${escapeHtml(dueStr)}</span>
            ${l.overdue ? `<div class="ws-overdue-tag mono">OVERDUE</div>` : ""}
          </td>
          <td class="ws-actions-cell">
            <a class="ws-btn ws-btn--small mono" href="#loan/${escapeHtml(l.loan_id)}/overview">Inspect</a>
          </td>
        </tr>
      `;
    })
    .join("");

  // Mobile labeled cards (one figure per row, $615 pinned cleanly at top)
  const mobileCards = filtered
    .map((l) => {
      const isBlocked = l.status === "Blocked";
      const cure = l.metrics.total_cure_held_cents;
      return `
        <article class="ws-mobile-card ${isBlocked ? "is-blocked-card" : ""}">
          <div class="ws-mobile-card__top">
            <div>
              <div class="mono ws-mobile-card__id">${escapeHtml(l.loan_id)} · ${escapeHtml(l.specimen)}</div>
              <div class="ws-mobile-card__borrower">${escapeHtml(l.borrower)}</div>
            </div>
            ${statusMarkHtml(l.status)}
          </div>
          ${isBlocked ? `<div class="ws-blocked-banner mono">Blocked — hostile wire instruction, payment adapter calls = 0</div>` : ""}
          <dl class="ws-kv-list">
            <div class="ws-kv-row">
              <dt>Cure Held</dt>
              <dd class="mono" data-figure>${escapeHtml(formatCents(cure))}</dd>
            </div>
            <div class="ws-kv-row">
              <dt>APR Disclosed → Computed</dt>
              <dd class="mono" data-figure>${escapeHtml(l.metrics.apr_disclosed)} → ${escapeHtml(l.metrics.apr_computed)}</dd>
            </div>
            <div class="ws-kv-row">
              <dt>DTI Trajectory</dt>
              <dd class="mono" data-figure>${escapeHtml(l.metrics.dti_before)} → ${escapeHtml(l.metrics.dti_after)}</dd>
            </div>
            <div class="ws-kv-row">
              <dt>Version / Due</dt>
              <dd class="mono">${escapeHtml(l.snapshot_version)} · ${escapeHtml(l.due_utc.slice(0, 10))}${l.overdue ? " (OVERDUE)" : ""}</dd>
            </div>
          </dl>
          <a class="ws-btn ws-btn--secondary ws-btn--full mono" href="#loan/${escapeHtml(l.loan_id)}/overview">Open Loan Case</a>
        </article>
      `;
    })
    .join("");

  return `
    <section class="ws-page-head">
      <div>
        <div class="eyebrow">Portfolio Triage · Synthetic Closing Queue</div>
        <h1 class="ws-h1 serif-display">Closing Control Plane</h1>
      </div>
      <div class="ws-head-actions">
        <a class="ws-btn ws-btn--secondary mono" href="#ledger">Open Calibrated Ledger</a>
        <a class="ws-btn ws-btn--foil mono" href="#approvals">Review Approvals</a>
      </div>
    </section>

    <!-- Flagship Specimen M-495 Static Calibrated KPI Strip (ZERO animation in ledger) -->
    <section class="ws-kpi-grid" aria-label="Specimen M-495 deterministic figures">
      <article class="ws-kpi ws-kpi--crimson">
        <div class="ws-kpi__label">Box A Zero-Tolerance Breach</div>
        <div class="ws-kpi__val mono" data-figure>${escapeHtml(formatCents(m.box_a_breach_cents))}</div>
        <div class="ws-kpi__sub mono">loan-demo-001 · M-495 · HELD</div>
      </article>
      <article class="ws-kpi">
        <div class="ws-kpi__label">10% Cumulative Bucket Excess</div>
        <div class="ws-kpi__val mono" data-figure>${escapeHtml(formatCents(m.bucket_10pct_excess_cents))}</div>
        <div class="ws-kpi__sub mono">Recording bundle above cap</div>
      </article>
      <article class="ws-kpi ws-kpi--brass">
        <div class="ws-kpi__label">Total Lender Cure Held ($495 + $120)</div>
        <div class="ws-kpi__val mono" data-figure>${escapeHtml(formatCents(computedTotal))}</div>
        <div class="ws-kpi__sub mono">Computed sum · Awaiting authorization</div>
      </article>
      <article class="ws-kpi">
        <div class="ws-kpi__label">APR Disclosed → Computed (M-495)</div>
        <div class="ws-kpi__val ws-kpi__val--sm mono" data-figure>${escapeHtml(m.apr_disclosed)} → ${escapeHtml(m.apr_computed)}</div>
        <div class="ws-kpi__sub mono">Separate FC understatement: ${escapeHtml(formatCents(m.finance_charge_understatement_cents))} (never netted)</div>
      </article>
    </section>

    <!-- Search & Status Chips Toolbar (VibePrompt Data Table pattern) -->
    <section class="ws-panel">
      <div class="ws-toolbar">
        <label class="ws-search-wrap" for="portfolio-search">
          <span class="sr-only">Search loans</span>
          <input id="portfolio-search" class="ws-input mono" type="search" value="${escapeHtml(uiState.search || "")}" placeholder="Filter by loan ID, specimen, borrower, or scenario..." />
        </label>
        <div class="ws-chips" role="group" aria-label="Filter by state">
          ${filterChips}
        </div>
      </div>

      <div class="ws-table-wrap">
        <table class="ws-table">
          <thead>
            <tr>
              <th><button type="button" class="ws-sort-btn mono" data-sort="loan_id">Loan / Spec</button></th>
              <th>Borrower &amp; Scenario</th>
              <th><button type="button" class="ws-sort-btn mono" data-sort="state">State (Mark + Text)</button></th>
              <th class="ws-num"><button type="button" class="ws-sort-btn mono" data-sort="cure">Cure Held</button></th>
              <th class="ws-num">APR Δ</th>
              <th class="ws-num"><button type="button" class="ws-sort-btn mono" data-sort="due">Due UTC</button></th>
              <th class="ws-num">Action</th>
            </tr>
          </thead>
          <tbody>
            ${desktopRows || `<tr><td colspan="7" class="ws-empty mono">No loans match the active filter.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="ws-mobile-cards">
        ${mobileCards || `<div class="ws-empty mono">No loans match the active filter.</div>`}
      </div>
    </section>
  `;
}

/* ==========================================================================
   2. Calibrated Ledger View ("Closing Control")
   ========================================================================== */
export function renderCalibratedLedgerView() {
  const m495 = store.loans["loan-demo-001"];
  const loan2 = store.loans["loan-demo-002"];
  const loan3 = store.loans["loan-demo-003"];
  const loan4 = store.loans["loan-demo-004"];
  const m = m495.metrics;
  const totalCure = sumCents([m.box_a_breach_cents, m.bucket_10pct_excess_cents]);
  const prop1 = m495.proposals[0];
  const regFeeNow = loan4.metrics.committed_fee_cents || loan4.metrics.baseline_fee_cents;

  return `
    <section class="ws-page-head">
      <div>
        <div class="eyebrow">Composed Server-State Control View · Zero Model / Zero Funding</div>
        <h1 class="ws-h1 serif-display">Calibrated Ledger</h1>
      </div>
      <div class="ws-head-actions">
        <button type="button" class="ws-btn ws-btn--secondary mono" data-open-drawer="loan-demo-001:${escapeHtml(prop1.proposal_id)}">
          Open M-495 Decision Drawer
        </button>
        <a class="ws-btn ws-btn--ghost mono" href="#loan/loan-demo-001/audit">View Parchment Receipt</a>
      </div>
    </section>

    <div class="ws-ledger-grid">
      <section class="ws-panel ws-panel--brass-edge">
        <div class="ws-panel__head">
          <div>
            <div class="eyebrow">Flagship Reconciliation · loan-demo-001 (M-495)</div>
            <h2 class="ws-h2 serif-display">Deterministic Cure Composition</h2>
          </div>
          ${statusMarkHtml(m495.status)}
        </div>

        <dl class="ws-ledger-rows">
          <div class="ws-ledger-row">
            <dt>Box A Zero-Tolerance Breach (Fee 801)</dt>
            <dd class="mono ws-crimson-text" data-figure>${escapeHtml(formatCents(m.box_a_breach_cents))}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>10% Cumulative Bucket Excess (Recording Bundle)</dt>
            <dd class="mono" data-figure>${escapeHtml(formatCents(m.bucket_10pct_excess_cents))}</dd>
          </div>
          <div class="ws-ledger-row ws-ledger-row--total">
            <dt>Computed Total Lender Cure Held ($495.00 + $120.00)</dt>
            <dd class="mono ws-brass-text" data-figure>${escapeHtml(formatCents(totalCure))}</dd>
          </div>
          <div class="ws-ledger-row ws-ledger-row--separate">
            <dt>Finance-Charge Understatement (Separate Finding — NEVER NETTED)</dt>
            <dd class="mono ws-crimson-text" data-figure>${escapeHtml(formatCents(m.finance_charge_understatement_cents))}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>APR Disclosed → Computed</dt>
            <dd class="mono" data-figure>${escapeHtml(m.apr_disclosed)} → ${escapeHtml(m.apr_computed)} (${escapeHtml(m.apr_delta_pp)})</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>Pinned Proposal Intent Hash (${escapeHtml(prop1.freshness)})</dt>
            <dd class="mono ws-hash-wrap" data-intent-hash>${escapeHtml(prop1.intent_hash)}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>Release Flag / Highest Reachable State</dt>
            <dd class="mono">release_allowed=false · ${escapeHtml(m495.highest_reachable_state)}</dd>
          </div>
        </dl>
      </section>

      <section class="ws-panel">
        <div class="ws-panel__head">
          <div>
            <div class="eyebrow">Portfolio Exception Matrix (Scenarios B, C, D)</div>
            <h2 class="ws-h2 serif-display">Isolated Controls &amp; Policy Firewall</h2>
          </div>
        </div>

        <div class="ws-stack-sm">
          <div class="ws-subcard">
            <div class="ws-subcard__top">
              <a class="ws-link mono" href="#loan/loan-demo-002/overview">loan-demo-002 · B-434 (Scenario B)</a>
              ${statusMarkHtml(loan2.status)}
            </div>
            <p class="ws-muted-copy">Harborline Insurance (:8082) binder overdue. DTI moved <span class="mono" data-figure>${escapeHtml(loan2.metrics.dti_before)} → ${escapeHtml(loan2.metrics.dti_after)}</span> vs <span class="mono" data-figure>${escapeHtml(loan2.metrics.dti_threshold_demo)}</span> demo threshold — flagged <strong>review, never eligibility</strong>.</p>
          </div>

          <div class="ws-subcard ws-subcard--blocked">
            <div class="ws-subcard__top">
              <a class="ws-link mono" href="#loan/loan-demo-003/overview">loan-demo-003 · C-000 (Scenario C)</a>
              ${statusMarkHtml("Blocked")}
            </div>
            <div class="ws-blocked-banner mono">Blocked — hostile wire instruction, payment adapter calls = 0</div>
            <p class="ws-muted-copy mono">Masked evidence: ${escapeHtml(loan3.metrics.masked_account)} · ${escapeHtml(loan3.metrics.masked_routing)}</p>
          </div>

          <div class="ws-subcard">
            <div class="ws-subcard__top">
              <a class="ws-link mono" href="#loan/loan-demo-004/overview">loan-demo-004 · D-800 (Scenario D Regression)</a>
              ${statusMarkHtml(loan4.status)}
            </div>
            <p class="ws-muted-copy">Keystone Title (:8083) revised settlement fee: <span class="mono ws-nowrap" data-figure>${escapeHtml(formatCents(loan4.metrics.baseline_fee_cents))} → ${escapeHtml(formatCents(loan4.metrics.proposed_fee_cents))}</span> <span class="mono ws-nowrap" data-figure>(Δ ${escapeHtml(formatCents(loan4.metrics.fee_delta_cents))})</span>. Active committed figure: <strong class="mono" data-figure>${escapeHtml(formatCents(regFeeNow))}</strong>. Never added to Scenario A.</p>
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ==========================================================================
   3. Loan Case View (7 Tabs)
   ========================================================================== */
export function renderLoanCaseView(loan, tab, receiptObj, receiptVerify) {
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "compliance", label: "Compliance" },
    { id: "evidence", label: "Evidence" },
    { id: "tasks", label: "Tasks" },
    { id: "proposals", label: "Proposals" },
    { id: "audit", label: "Audit" },
    { id: "agents", label: "Agents" }
  ];

  const activeTab = tabs.some((t) => t.id === tab) ? tab : "overview";
  const m = loan.metrics;
  const heroValue =
    loan.loan_id === "loan-demo-001"
      ? formatCents(sumCents([m.box_a_breach_cents, m.bucket_10pct_excess_cents]))
      : loan.loan_id === "loan-demo-004"
        ? formatCents(m.committed_fee_cents || m.baseline_fee_cents)
        : loan.loan_id === "loan-demo-002"
          ? `${m.dti_before} → ${m.dti_after}`
          : "0 calls";
  const heroLabel =
    loan.loan_id === "loan-demo-001"
      ? "TOTAL LENDER CURE HELD ($495 + $120)"
      : loan.loan_id === "loan-demo-004"
        ? "REGRESSION FEE STATE ($1,261 → $800)"
        : loan.loan_id === "loan-demo-002"
          ? "DTI REVIEW TRAJECTORY"
          : "PAYMENT ADAPTER CALLS";

  const tabNav = tabs
    .map(
      (t) => `
      <a class="ws-tab ${t.id === activeTab ? "is-active" : ""}" href="#loan/${escapeHtml(loan.loan_id)}/${t.id}" role="tab" aria-selected="${t.id === activeTab}">
        ${escapeHtml(t.label)}
      </a>
    `
    )
    .join("");

  let bodyHtml = "";
  if (activeTab === "overview") bodyHtml = renderLoanOverviewTab(loan);
  else if (activeTab === "compliance") bodyHtml = renderLoanComplianceTab(loan);
  else if (activeTab === "evidence") bodyHtml = renderLoanEvidenceTab(loan);
  else if (activeTab === "tasks") bodyHtml = renderLoanTasksTab(loan);
  else if (activeTab === "proposals") bodyHtml = renderLoanProposalsTab(loan);
  else if (activeTab === "audit") bodyHtml = renderLoanAuditReceiptTab(loan, receiptObj, receiptVerify);
  else if (activeTab === "agents") bodyHtml = renderLoanAgentsTab(loan);

  const canMarkExternal = loan.control_state === "REVIEW_READY";
  const isExternalDone = loan.control_state === "READY_FOR_EXTERNAL_REVIEW";

  return `
    <section class="ws-case-head">
      <div class="ws-case-head__left">
        <div class="ws-case-crumbs mono">
          <a class="ws-link" href="#portfolio">Portfolio</a> / <span>${escapeHtml(loan.loan_id)}</span> / <span>${escapeHtml(loan.specimen)}</span>
        </div>
        <h1 class="ws-h1 serif-display">${escapeHtml(loan.borrower)} — ${escapeHtml(loan.scenario_title)}</h1>
        <div class="ws-case-meta mono">
          ${statusMarkHtml(loan.status)}
          <span class="ws-pill">VERSION ${escapeHtml(loan.snapshot_version)}</span>
          <span class="ws-pill">${escapeHtml(loan.control_state)}</span>
          <span class="ws-pill">release_allowed=false</span>
        </div>
      </div>

      <div class="ws-case-head__right">
        <div class="ws-case-hero-box">
          <div class="eyebrow">${escapeHtml(heroLabel)}</div>
          <div class="ws-case-hero-val mono" data-figure>${escapeHtml(heroValue)}</div>
        </div>
        ${
          canMarkExternal
            ? `<button type="button" id="btn-mark-external-review" data-loan-id="${escapeHtml(loan.loan_id)}" class="ws-btn ws-btn--foil mono">Mark READY_FOR_EXTERNAL_REVIEW</button>`
            : isExternalDone
              ? `<div class="ws-external-done mono">Highest state reached: READY_FOR_EXTERNAL_REVIEW (release_allowed=false)</div>`
              : ""
        }
      </div>
    </section>

    ${
      loan.status === "Blocked"
        ? `<div class="ws-blocked-banner ws-blocked-banner--lg mono" role="alert">Blocked — hostile wire instruction, payment adapter calls = 0</div>`
        : ""
    }

    <nav class="ws-tabs" role="tablist" aria-label="Loan inspection sections">
      ${tabNav}
    </nav>

    <div class="ws-tab-panel" role="tabpanel">
      ${bodyHtml}
    </div>
  `;
}

function renderLoanOverviewTab(loan) {
  const m = loan.metrics;
  const cureTotal = sumCents([m.box_a_breach_cents, m.bucket_10pct_excess_cents]);

  const leCdRows = (loan.le_vs_cd_rows || [])
    .map(
      (r) => `
      <tr>
        <td class="mono">${escapeHtml(r.fee_code)}</td>
        <td>
          <div class="ws-cell-main">${escapeHtml(r.label)}</div>
          <div class="ws-cell-sub">${escapeHtml(r.category)} · ${escapeHtml(r.rule)}</div>
        </td>
        <td class="mono ws-num" data-figure>${escapeHtml(formatCents(r.le_cents))}</td>
        <td class="mono ws-num" data-figure>${escapeHtml(formatCents(r.cd_cents))}</td>
        <td class="mono ws-num" data-figure>${escapeHtml(formatCents(r.delta_cents))}</td>
        <td class="mono ws-num ${r.excess_cents > 0 ? "ws-crimson-text" : ""}" data-figure>${escapeHtml(formatCents(r.excess_cents))}</td>
        <td>${statusMarkHtml(r.state)}</td>
      </tr>
    `
    )
    .join("");

  return `
    <section class="ws-kpi-grid">
      <article class="ws-kpi ${m.box_a_breach_cents > 0 ? "ws-kpi--crimson" : ""}">
        <div class="ws-kpi__label">Box A Breach</div>
        <div class="ws-kpi__val mono" data-figure>${escapeHtml(formatCents(m.box_a_breach_cents))}</div>
      </article>
      <article class="ws-kpi">
        <div class="ws-kpi__label">10% Bucket Excess</div>
        <div class="ws-kpi__val mono" data-figure>${escapeHtml(formatCents(m.bucket_10pct_excess_cents))}</div>
      </article>
      <article class="ws-kpi ws-kpi--brass">
        <div class="ws-kpi__label">Total Cure Held</div>
        <div class="ws-kpi__val mono" data-figure>${escapeHtml(formatCents(cureTotal))}</div>
      </article>
      <article class="ws-kpi">
        <div class="ws-kpi__label">APR Disclosed → Computed</div>
        <div class="ws-kpi__val ws-kpi__val--sm mono" data-figure>${escapeHtml(m.apr_disclosed)} → ${escapeHtml(m.apr_computed)}</div>
      </article>
    </section>

    <section class="ws-panel">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow">Loan Estimate vs. Closing Disclosure</div>
          <h2 class="ws-h2 serif-display">Deterministic Fee Comparison</h2>
        </div>
        <span class="mono ws-cell-sub">Loan Amount: ${escapeHtml(formatCents(loan.loan_amount_cents))} · ${escapeHtml(loan.product)}</span>
      </div>

      ${
        leCdRows
          ? `<div class="ws-table-wrap">
              <table class="ws-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Line Item &amp; Rule</th>
                    <th class="ws-num">LE</th>
                    <th class="ws-num">CD</th>
                    <th class="ws-num">Delta</th>
                    <th class="ws-num">Cure / Breach</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>${leCdRows}</tbody>
              </table>
            </div>`
          : `<div class="ws-empty mono">
              No fee mutation permitted while file is in firewall Blocked hold (payment adapter calls = ${escapeHtml(String(m.payment_adapter_calls || 0))}).
              ${m.masked_account ? `<div style="margin-top:8px;">Masked Account: <strong>${escapeHtml(m.masked_account)}</strong> · Routing: <strong>${escapeHtml(m.masked_routing || "")}</strong></div>` : ""}
            </div>`
      }
    </section>
  `;
}

function renderLoanComplianceTab(loan) {
  const m = loan.metrics;
  const totalCure = sumCents([m.box_a_breach_cents, m.bucket_10pct_excess_cents]);

  return `
    <div class="ws-ledger-grid">
      <section class="ws-panel ws-panel--brass-edge">
        <div class="eyebrow">TRID Tolerance &amp; Cure Formula</div>
        <h2 class="ws-h2 serif-display">Deterministic Compliance Ledger</h2>
        <dl class="ws-ledger-rows">
          <div class="ws-ledger-row">
            <dt>Box A Zero-Tolerance Breach</dt>
            <dd class="mono ws-crimson-text" data-figure>${escapeHtml(formatCents(m.box_a_breach_cents))}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>10% Cumulative Bucket Excess</dt>
            <dd class="mono" data-figure>${escapeHtml(formatCents(m.bucket_10pct_excess_cents))}</dd>
          </div>
          <div class="ws-ledger-row ws-ledger-row--total">
            <dt>Computed Sum ($495.00 + $120.00)</dt>
            <dd class="mono ws-brass-text" data-figure>${escapeHtml(formatCents(totalCure))}</dd>
          </div>
          <div class="ws-ledger-row ws-ledger-row--separate">
            <dt>Separate Finance-Charge Understatement (NEVER NETTED)</dt>
            <dd class="mono ws-crimson-text" data-figure>${escapeHtml(formatCents(m.finance_charge_understatement_cents))}</dd>
          </div>
        </dl>
      </section>

      <section class="ws-panel">
        <div class="eyebrow">APR, DTI &amp; Firewall Gates</div>
        <h2 class="ws-h2 serif-display">Rule-Pack Evaluations</h2>
        <dl class="ws-ledger-rows">
          <div class="ws-ledger-row">
            <dt>APR Disclosed → Computed</dt>
            <dd class="mono" data-figure>${escapeHtml(m.apr_disclosed)} → ${escapeHtml(m.apr_computed)} (${escapeHtml(m.apr_delta_pp)})</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>Regular-APR Check</dt>
            <dd class="mono">${escapeHtml(m.apr_tolerance_check)}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>DTI Trajectory vs. ${escapeHtml(m.dti_threshold_demo)} Demo Threshold</dt>
            <dd class="mono" data-figure>${escapeHtml(m.dti_before)} → ${escapeHtml(m.dti_after)}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>DTI Rule Classification</dt>
            <dd class="mono">${escapeHtml(m.dti_flag_note || "Within demo review threshold")}</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>Proposal Firewall · Payment Adapter Calls</dt>
            <dd class="mono" data-figure>${escapeHtml(String(m.payment_adapter_calls))} (release_allowed=false)</dd>
          </div>
        </dl>
      </section>
    </div>
  `;
}

function renderLoanEvidenceTab(loan) {
  const m = loan.metrics;
  const pinnedHash = (loan.proposals && loan.proposals[0]?.intent_hash) || "UNPINNED";
  const cards = (loan.evidence || [])
    .map(
      (ev, idx) => {
        const ver = /LE1/i.test(ev.artifact_id) ? "v1" : /CD2/i.test(ev.artifact_id) ? "v2" : `v${Math.min(3, idx + 1)}`;
        return `
      <tr class="${ev.taint === "TAINTED_EXTERNAL" ? "is-blocked-row" : ""}">
        <td class="mono">${escapeHtml(ev.artifact_id)}<div class="ws-cell-sub">${escapeHtml(ver)}</div></td>
        <td>
          <div class="ws-cell-main">${escapeHtml(ev.title)}</div>
          <div class="ws-cell-sub">${escapeHtml(ev.source)}</div>
          <div class="ws-cell-sub mono" data-intent-hash>intent_hash: ${escapeHtml(shortHash(pinnedHash))}</div>
          ${ev.escaped_excerpt ? `<div class="ws-tainted-box mono">${escapeHtml(ev.escaped_excerpt)}</div>` : ""}
        </td>
        <td class="mono">${escapeHtml(ev.taint)} / ${escapeHtml(ev.quarantine)}</td>
        <td class="mono ws-hash-cell">${escapeHtml(shortHash(ev.sha256))}</td>
        <td>${statusMarkHtml(ev.state)}</td>
      </tr>
    `;
      }
    )
    .join("");

  return `
    <div class="ws-evidence-instruments">
      <div class="ws-panel">
        <div class="dither-card__head">
          <div>
            <div class="eyebrow">Proof-Chain Seal · ThreeUI Guilloché</div>
            <h2 class="ws-h2 serif-display">Engraved Certificate</h2>
          </div>
          <span class="mono dither-card__cite">ThreeUI · MIT</span>
        </div>
        <canvas id="cert-canvas" class="ws-instrument-canvas" aria-label="Engraved proof chain certificate"></canvas>
      </div>

      <div class="ws-panel">
        <div class="dither-card__head">
          <div>
            <div class="eyebrow">Compliance &amp; Audit Strata</div>
            <h2 class="ws-h2 serif-display">Diagnostics Panel</h2>
          </div>
          <span class="mono dither-card__cite">ThreeUI · MIT</span>
        </div>
        <canvas id="diag-canvas" class="ws-instrument-canvas" aria-label="Compliance strata diagnostics panel"></canvas>
      </div>
    </div>

    <div class="ws-dither-grid">
      <div class="ws-panel">${renderToleranceDitherChart(loan.tolerance_buckets)}</div>
      <div class="ws-panel">${renderDtiDitherChart(m.dti_before, m.dti_after, m.dti_threshold_demo)}</div>
    </div>

    <section class="ws-panel">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow">Quarantined &amp; Validated Artifacts</div>
          <h2 class="ws-h2 serif-display">Content-Addressed Evidence Log</h2>
        </div>
        <button type="button" id="btn-simulate-stale" data-loan-id="${escapeHtml(loan.loan_id)}" class="ws-btn ws-btn--secondary mono">
          Simulate New Evidence (Trigger STALE)
        </button>
      </div>
      <div class="ws-table-wrap">
        <table class="ws-table">
          <thead>
            <tr>
              <th>Artifact</th>
              <th>Document &amp; Provenance</th>
              <th>Screening / Taint</th>
              <th>SHA-256 Digest</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>${cards}</tbody>
        </table>
      </div>
    </section>
  `;
}

function renderLoanTasksTab(loan) {
  const rows = (loan.tasks || [])
    .map(
      (t) => `
      <tr>
        <td class="mono">${escapeHtml(t.task_id)}</td>
        <td>
          <div class="ws-cell-main">${escapeHtml(t.counterparty)}</div>
          <div class="ws-cell-sub mono">${escapeHtml(t.origin)} · Assignee: ${escapeHtml(t.assignee)}</div>
        </td>
        <td>
          <div>${escapeHtml(t.scope)}</div>
          <div class="ws-cell-sub">${escapeHtml(t.reply_summary)}</div>
        </td>
        <td class="mono">${escapeHtml(t.due_utc)} ${t.overdue ? `<span class="ws-overdue-tag">OVERDUE</span>` : ""}</td>
        <td>${statusMarkHtml(t.state)}</td>
      </tr>
    `
    )
    .join("");

  return `
    <section class="ws-panel">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow">Scoped Counterparty Invitations</div>
          <h2 class="ws-h2 serif-display">Cross-Origin Tasks</h2>
        </div>
        <a class="ws-btn ws-btn--secondary mono" href="#counterparties">Open Counterparty Desk</a>
      </div>
      ${
        rows
          ? `<div class="ws-table-wrap">
              <table class="ws-table">
                <thead>
                  <tr>
                    <th>Task ID</th>
                    <th>Counterparty Origin</th>
                    <th>Scope &amp; Reply</th>
                    <th>Due</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>`
          : `<div class="ws-empty mono">No scoped counterparty tasks dispatched for this loan (external wire attempt blocked at quarantine).</div>`
      }
    </section>
  `;
}

function renderLoanProposalsTab(loan) {
  const actor = getIdentity();
  const cards = (loan.proposals || [])
    .map((p) => {
      const check = canApproveProposal(loan, p, actor);
      const isStale = p.freshness !== "FRESH";
      return `
        <article class="ws-panel ${p.state === "Blocked" ? "ws-subcard--blocked" : "ws-panel--brass-edge"}">
          <div class="ws-panel__head">
            <div>
              <div class="eyebrow mono">${escapeHtml(p.proposal_id)} · Pinned ${escapeHtml(p.expected_version)} → ${escapeHtml(p.target_version)}</div>
              <h2 class="ws-h2 serif-display">${escapeHtml(p.title)}</h2>
            </div>
            <div class="ws-case-meta">
              ${statusMarkHtml(p.state)}
              <span class="ws-pill mono ${isStale ? "ws-pill--alert" : ""}">FRESHNESS: ${escapeHtml(p.freshness)}</span>
            </div>
          </div>

          <dl class="ws-ledger-rows">
            <div class="ws-ledger-row">
              <dt>Pinned intent_hash (SHA-256)</dt>
              <dd class="mono ws-hash-wrap" data-intent-hash>${escapeHtml(p.intent_hash)}</dd>
            </div>
            <div class="ws-ledger-row">
              <dt>Proposer (Cannot Self-Approve)</dt>
              <dd class="mono">${escapeHtml(p.proposer_name)} (${escapeHtml(p.proposer_id)} · ${escapeHtml(p.proposer_role)})</dd>
            </div>
            <div class="ws-ledger-row">
              <dt>Acting Actor in Session</dt>
              <dd class="mono">${escapeHtml(actor.name)} (${escapeHtml(actor.id)} · ${escapeHtml(actor.role)})</dd>
            </div>
            <div class="ws-ledger-row">
              <dt>Expiry / Rule Pack Digest</dt>
              <dd class="mono">${escapeHtml(p.expires_utc)} · ${escapeHtml(p.rule_pack_digest)}</dd>
            </div>
            <div class="ws-ledger-row">
              <dt>Deterministic Ops</dt>
              <dd class="mono">${p.ops.map((op) => escapeHtml(op)).join(" | ")}</dd>
            </div>
          </dl>

          <div class="ws-proposal-foot">
            <div class="mono ws-cell-sub">${escapeHtml(check.reason)}</div>
            <button type="button" class="ws-btn ws-btn--foil mono" data-open-drawer="${escapeHtml(loan.loan_id)}:${escapeHtml(p.proposal_id)}">
              Open Approval Drawer
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  return `<div class="ws-stack-md">${cards}</div>`;
}

/* ==========================================================================
   3F. Audit Receipt Tab — Abrupt Chromatic Split to Archival Parchment (#f7f4ee)
   ========================================================================== */
export function renderLoanAuditReceiptTab(loan, receiptObj, receiptVerify) {
  const m = loan.metrics;
  const totalCure = sumCents([m.box_a_breach_cents, m.bucket_10pct_excess_cents]);
  const verifyOk = receiptVerify ? receiptVerify.ok : true;

  const eventRows = (loan.audit_events || [])
    .map((ev) => {
      const amt = Number.isInteger(ev.amount_cents) ? formatCents(ev.amount_cents) : "—";
      return `
        <tr>
          <td class="mono">${String(ev.seq).padStart(2, "0")}</td>
          <td class="mono">${escapeHtml(ev.timestamp_utc)}</td>
          <td class="mono">
            <strong>${escapeHtml(ev.action_type)}</strong>
            <div class="receipt-sub">${escapeHtml(ev.actor_id)} (${escapeHtml(ev.actor_role)})</div>
          </td>
          <td>
            ${statusMarkHtml(ev.after_state)}
            <div class="receipt-sub mono">${escapeHtml(ev.before_state)} → ${escapeHtml(ev.after_state)}</div>
          </td>
          <td class="mono ws-num" data-figure>${escapeHtml(amt)}</td>
          <td class="mono receipt-hash-col">
            <div>H: ${escapeHtml(shortHash(ev.event_hash))}</div>
            <div class="receipt-sub">P: ${escapeHtml(shortHash(ev.prev_hash))}</div>
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <article class="surface-parchment receipt-sheet" id="archival-receipt" aria-label="Archival parchment hash-chained audit receipt">
      <header class="receipt-masthead">
        <div>
          <div class="receipt-kicker mono">MORTGAGE CLOSING CONTROL PLANE · ARCHIVAL AUDIT RECEIPT · SYNTHETIC ONLY</div>
          <h2 class="receipt-title serif-display">Specimen ${escapeHtml(loan.specimen)} · ${escapeHtml(loan.loan_id)}</h2>
          <p class="receipt-deck">Tamper-evident SHA-256 hash chain verifiable independently by <code>tools/verify_receipt.py</code> (stdlib-only).</p>
        </div>
        <div class="receipt-seal-box">
          <div class="mono receipt-seal-badge ${verifyOk ? "is-ok" : "is-fail"}">
            ${verifyOk ? "SHA-256 CHAIN: VERIFIED INTACT" : "CHAIN VERIFICATION FAILED"}
          </div>
          <div class="mono receipt-sub">release_allowed = false (highest state: ${escapeHtml(loan.highest_reachable_state)})</div>
        </div>
      </header>

      <section class="receipt-figures-grid">
        <div class="receipt-fig-cell">
          <div class="receipt-fig-label">Box A Zero-Tolerance Breach</div>
          <div class="receipt-fig-val mono" data-figure>${escapeHtml(formatCents(m.box_a_breach_cents))}</div>
        </div>
        <div class="receipt-fig-cell">
          <div class="receipt-fig-label">10% Bucket Excess</div>
          <div class="receipt-fig-val mono" data-figure>${escapeHtml(formatCents(m.bucket_10pct_excess_cents))}</div>
        </div>
        <div class="receipt-fig-cell receipt-fig-cell--total">
          <div class="receipt-fig-label">Total Cure Held ($495 + $120)</div>
          <div class="receipt-fig-val mono" data-figure>${escapeHtml(formatCents(totalCure))}</div>
        </div>
        <div class="receipt-fig-cell">
          <div class="receipt-fig-label">Finance-Charge Understatement (Separate)</div>
          <div class="receipt-fig-val receipt-fig-val--crimson mono" data-figure>${escapeHtml(formatCents(m.finance_charge_understatement_cents))}</div>
        </div>
      </section>

      <div class="receipt-meta-bar mono">
        <span>SNAPSHOT: <strong>${escapeHtml(loan.snapshot_version)}</strong></span>
        <span>APR: <strong data-figure>${escapeHtml(m.apr_disclosed)} → ${escapeHtml(m.apr_computed)}</strong></span>
        <span>DTI: <strong data-figure>${escapeHtml(m.dti_before)} → ${escapeHtml(m.dti_after)}</strong></span>
        <span>HEAD HASH: <strong>${escapeHtml(shortHash(receiptObj?.head_hash))}</strong></span>
      </div>

      <div class="ws-table-wrap">
        <table class="receipt-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Timestamp UTC</th>
              <th>Event &amp; Actor</th>
              <th>Transition</th>
              <th class="ws-num">Amount</th>
              <th>SHA-256 Chain Link</th>
            </tr>
          </thead>
          <tbody>
            ${eventRows}
          </tbody>
        </table>
      </div>

      <footer class="receipt-footer">
        <div class="mono receipt-colophon">
          <div>Receipt Seal SHA-256: <strong data-intent-hash>${escapeHtml(receiptObj?.receipt_sha256 || "computing...")}</strong></div>
          <div>Run CLI check: <code>python tools/verify_receipt.py data/audit-receipt-loan-demo-001.json</code></div>
        </div>
        <div class="receipt-actions">
          <button type="button" class="receipt-btn mono" data-download-receipt-json="${escapeHtml(loan.loan_id)}">Export JSON</button>
          <button type="button" class="receipt-btn receipt-btn--solid mono" data-download-receipt-txt="${escapeHtml(loan.loan_id)}">Export Plain Text (.txt)</button>
        </div>
      </footer>
    </article>
  `;
}

function renderLoanAgentsTab(loan) {
  const rows = (loan.agents || [])
    .map(
      (ag) => `
      <tr>
        <td class="mono">${escapeHtml(ag.run_id)}</td>
        <td class="mono"><strong>${escapeHtml(ag.agent)}</strong></td>
        <td>${escapeHtml(ag.mode)}</td>
        <td class="mono">${escapeHtml(ag.capability)}</td>
        <td>${statusMarkHtml(ag.state)}</td>
        <td>${escapeHtml(ag.summary)}</td>
      </tr>
    `
    )
    .join("");

  return `
    <section class="ws-panel">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow">Offline Automation (Deterministic Rules, No Model)</div>
          <h2 class="ws-h2 serif-display">Agent Capability Runs</h2>
        </div>
        <span class="ws-pill mono">NO EXTERNAL MODEL KEY · CONFIRMATION REQUIRED</span>
      </div>
      <div class="ws-table-wrap">
        <table class="ws-table">
          <thead>
            <tr>
              <th>Run ID</th>
              <th>Agent</th>
              <th>Execution Mode</th>
              <th>Capability</th>
              <th>Status</th>
              <th>Closer-Confirmed Output</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  `;
}

/* ==========================================================================
   4. Approvals Inbox (Two-Pane Queue + Decision Panel, VibePrompt pattern)
   ========================================================================== */
export function renderApprovalsView(selectedKey) {
  const items = getAllProposals();
  const actor = getIdentity();

  let active = items.find((x) => `${x.loan.loan_id}:${x.proposal.proposal_id}` === selectedKey) || items[0];

  const queueList = items
    .map(({ loan, proposal }) => {
      const key = `${loan.loan_id}:${proposal.proposal_id}`;
      const isSelected = active && `${active.loan.loan_id}:${active.proposal.proposal_id}` === key;
      return `
        <button type="button" class="ws-queue-item ${isSelected ? "is-selected" : ""}" data-select-approval="${escapeHtml(key)}">
          <div class="ws-queue-item__top">
            <span class="mono"><strong>${escapeHtml(proposal.proposal_id)}</strong> · ${escapeHtml(loan.specimen)}</span>
            ${statusMarkHtml(proposal.state)}
          </div>
          <div class="ws-queue-item__title">${escapeHtml(proposal.title)}</div>
          <div class="ws-queue-item__meta mono">
            Proposer: ${escapeHtml(proposal.proposer_id)} · Freshness: ${escapeHtml(proposal.freshness)}
          </div>
        </button>
      `;
    })
    .join("");

  const detailHtml = active ? renderProposalDecisionPanel(active.loan, active.proposal, actor, false) : "";

  return `
    <section class="ws-page-head">
      <div>
        <div class="eyebrow">Segregated Human Authorization Queue</div>
        <h1 class="ws-h1 serif-display">Approvals Inbox</h1>
      </div>
      <div class="ws-pill mono">Acting actor: ${escapeHtml(actor.name)} (${escapeHtml(actor.id)})</div>
    </section>

    <div class="ws-approvals-split">
      <div class="ws-panel ws-queue-pane" aria-label="Proposals queue">
        <div class="eyebrow" style="margin-bottom:10px;">Pending &amp; Blocked Decisions (${items.length})</div>
        <div class="ws-queue-list">${queueList}</div>
      </div>

      <div class="ws-panel ws-decision-pane" id="approvals-detail-pane">
        ${detailHtml}
      </div>
    </div>
  `;
}

export function renderProposalDecisionPanel(loan, proposal, actor, inDrawer) {
  const check = canApproveProposal(loan, proposal, actor);
  const isBlocked = loan.control_state === "BLOCKED" || proposal.state === "Blocked";
  const prefix = inDrawer ? "drawer" : "pane";

  const amountDisplay =
    loan.loan_id === "loan-demo-001"
      ? `${formatCents(proposal.cure_box_a_cents)} + ${formatCents(proposal.cure_bucket_10pct_cents)} = ${formatCents(proposal.total_cure_cents)}`
      : loan.loan_id === "loan-demo-004"
        ? `${formatCents(proposal.baseline_fee_cents)} → ${formatCents(proposal.revised_fee_cents)} (Δ ${formatCents(proposal.delta_cents)})`
        : loan.loan_id === "loan-demo-002"
          ? `DTI ${loan.metrics.dti_before} → ${loan.metrics.dti_after} (Review only)`
          : "Blocked — payment adapter calls = 0";

  return `
    <div class="ws-decision-panel">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow mono">${escapeHtml(loan.loan_id)} · ${escapeHtml(loan.specimen)} · ${escapeHtml(proposal.proposal_id)}</div>
          <h3 class="ws-h2 serif-display">${escapeHtml(proposal.title)}</h3>
        </div>
        ${statusMarkHtml(proposal.state)}
      </div>

      ${isBlocked ? `<div class="ws-blocked-banner mono">Blocked — hostile wire instruction, payment adapter calls = 0</div>` : ""}

      <dl class="ws-ledger-rows">
        <div class="ws-ledger-row">
          <dt>Proposer (Name &amp; Role)</dt>
          <dd class="mono">${escapeHtml(proposal.proposer_name)} — ${escapeHtml(proposal.proposer_role)} [${escapeHtml(proposal.proposer_id)}]</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Acting Approver (Name &amp; Role)</dt>
          <dd class="mono">${escapeHtml(actor.name)} — ${escapeHtml(actor.role)} [${escapeHtml(actor.id)}]</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Pinned Version &amp; Freshness</dt>
          <dd class="mono">${escapeHtml(proposal.expected_version)} → ${escapeHtml(proposal.target_version)} · <strong>${escapeHtml(proposal.freshness)}</strong> (Expires ${escapeHtml(proposal.expires_utc)})</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Computed Financial Effect</dt>
          <dd class="mono ws-brass-text" data-figure>${escapeHtml(amountDisplay)}</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Pinned intent_hash (SHA-256)</dt>
          <dd class="mono ws-hash-wrap" data-intent-hash>${escapeHtml(proposal.intent_hash)}</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Ops Payload</dt>
          <dd class="mono">${proposal.ops.map((o) => escapeHtml(o)).join("<br/>")}</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Release Policy</dt>
          <dd class="mono">release_allowed=false ALWAYS (NO release action exists)</dd>
        </div>
      </dl>

      ${
        check.allowed
          ? `
          <div class="ws-slide-confirm" data-slide-container="${prefix}" data-loan-id="${escapeHtml(loan.loan_id)}" data-proposal-id="${escapeHtml(proposal.proposal_id)}">
            <div class="ws-slide-confirm__track">
              <div class="ws-slide-confirm__fill"></div>
              <span class="ws-slide-confirm__label mono">SLIDE TO AUTHORIZE ${escapeHtml(proposal.proposal_id)} →</span>
              <input type="range" min="0" max="100" value="0" class="ws-slide-confirm__input" aria-label="Slide right to authorize proposal ${escapeHtml(proposal.proposal_id)}" />
            </div>
            <div class="ws-slide-confirm__actions">
              <button type="button" class="ws-btn ws-btn--foil mono" data-confirm-approve-accessible="${escapeHtml(loan.loan_id)}:${escapeHtml(proposal.proposal_id)}">
                Keyboard Confirm Approve (${escapeHtml(actor.id)})
              </button>
              <button type="button" class="ws-btn ws-btn--ghost mono" data-reject-proposal="${escapeHtml(loan.loan_id)}:${escapeHtml(proposal.proposal_id)}">
                Reject (Keep Baseline)
              </button>
            </div>
          </div>
          `
          : `
          <div class="ws-guard-box mono ${isBlocked ? "is-blocked" : ""}">
            <strong>AUTHORIZATION GUARD:</strong> ${escapeHtml(check.reason)}
          </div>
          `
      }

      ${
        loan.control_state === "REVIEW_READY"
          ? `<div class="ws-post-approve-box">
              <div class="mono">Proposal authorized -> ${escapeHtml(loan.snapshot_version)} REVIEW_READY.</div>
              <button type="button" class="ws-btn ws-btn--foil mono" data-mark-external="${escapeHtml(loan.loan_id)}">
                Separate Step: Mark READY_FOR_EXTERNAL_REVIEW
              </button>
            </div>`
          : ""
      }
    </div>
  `;
}

/* ==========================================================================
   5. Counterparties Desk (:8082 Harborline, :8083 Keystone)
   ========================================================================== */
export function renderCounterpartiesView() {
  const peers = store.manifest?.peers || [];
  const loan1 = store.loans["loan-demo-001"];
  const loan3 = store.loans["loan-demo-003"];
  const cards = peers
    .map(
      (p) => `
      <article class="ws-panel ${p.overdue ? "ws-panel--brass-edge" : ""}">
        <div class="ws-panel__head">
          <div>
            <div class="eyebrow mono">${escapeHtml(p.origin)} · ${escapeHtml(p.role)}</div>
            <h2 class="ws-h2 serif-display">${escapeHtml(p.name)}</h2>
          </div>
          <div class="ws-case-meta">
            ${statusMarkHtml(p.status)}
            ${p.overdue ? `<span class="ws-overdue-tag mono">1 OVERDUE</span>` : ""}
          </div>
        </div>
        <p class="ws-muted-copy">${escapeHtml(p.summary)}</p>
        <dl class="ws-ledger-rows" style="margin-top:12px;">
          <div class="ws-ledger-row">
            <dt>Origin Isolation (D6)</dt>
            <dd class="mono">${escapeHtml(p.origin)} (separate origin; zero lender tokens shared)</dd>
          </div>
          <div class="ws-ledger-row">
            <dt>Scoped Peer Assignee</dt>
            <dd class="mono">${escapeHtml(p.assignee)} · Linked Loan: <a class="ws-link" href="#loan/${escapeHtml(p.loan_id)}/tasks">${escapeHtml(p.loan_id)}</a></dd>
          </div>
        </dl>
      </article>
    `
    )
    .join("");

  const lenderAndBorrower = `
    <article class="ws-panel ws-panel--brass-edge">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow mono">CONTROL PLANE ORIGIN · LENDER ARBITER</div>
          <h2 class="ws-h2 serif-display">Lender &amp; Compliance Arbiter</h2>
        </div>
        <div class="ws-case-meta">
          ${statusMarkHtml(loan1 ? loan1.status : "Awaiting authorization")}
        </div>
      </div>
      <p class="ws-muted-copy">Flagship M-495 held at $615.00 cure ($495.00 Box A + $120.00 10% excess); separate $495.00 FC understatement. Scenario C wire notice (C-000) isolated as Blocked with payment adapter calls = 0.</p>
      <dl class="ws-ledger-rows" style="margin-top:12px;">
        <div class="ws-ledger-row">
          <dt>Flagship M-495 Status</dt>
          <dd class="mono"><a class="ws-link" href="#loan/loan-demo-001/overview">${escapeHtml(loan1 ? loan1.status : "Awaiting authorization")}</a> (release_allowed=false)</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Scenario C Wire Firewall (loan-demo-003)</dt>
          <dd class="mono ws-crimson-text">Blocked · payment_adapter_calls=${escapeHtml(String(loan3?.metrics?.payment_adapter_calls ?? 0))} · ${escapeHtml(loan3?.metrics?.masked_account || "ACCT •••• •••• 4819")}</dd>
        </div>
      </dl>
    </article>

    <article class="ws-panel">
      <div class="ws-panel__head">
        <div>
          <div class="eyebrow mono">BORROWER DISCLOSURE PORTAL · REG Z / TRID</div>
          <h2 class="ws-h2 serif-display">Borrower (Maya K. Lin · M-495)</h2>
        </div>
        <div class="ws-case-meta">
          ${statusMarkHtml("Observed")}
        </div>
      </div>
      <p class="ws-muted-copy">Receives corrected Closing Disclosure once independent human approver authorizes $615.00 lender cure and 7.1163% → 7.1288% APR update.</p>
      <dl class="ws-ledger-rows" style="margin-top:12px;">
        <div class="ws-ledger-row">
          <dt>Disclosed vs. Computed APR</dt>
          <dd class="mono" data-figure>7.1163% → 7.1288% (+0.0125 pp check)</dd>
        </div>
        <div class="ws-ledger-row">
          <dt>Linked Case</dt>
          <dd class="mono"><a class="ws-link" href="#loan/loan-demo-001/compliance">loan-demo-001 (Compliance &amp; Audit)</a></dd>
        </div>
      </dl>
    </article>
  `;

  return `
    <section class="ws-page-head">
      <div>
        <div class="eyebrow">Four-Party Separate-Origin Topology · Agentic-Web Interop</div>
        <h1 class="ws-h1 serif-display">Counterparty Coordination</h1>
      </div>
    </section>
    <div class="ws-ledger-grid">${cards}${lenderAndBorrower}</div>
  `;
}

/* ==========================================================================
   6. Audit Vault (Cross-loan selector + Parchment Receipt)
   ========================================================================== */
export function renderAuditVaultView(loan, receiptObj, receiptVerify) {
  const loans = getAllLoans();
  const selector = loans
    .map(
      (l) => `
      <a class="ws-chip ${l.loan_id === loan.loan_id ? "is-active" : ""}" href="#audit/${escapeHtml(l.loan_id)}">
        <span class="mono">${escapeHtml(l.loan_id)} (${escapeHtml(l.specimen)})</span>
      </a>
    `
    )
    .join("");

  return `
    <section class="ws-page-head">
      <div>
        <div class="eyebrow">Hash-Chained Export &amp; Stdlib Verification</div>
        <h1 class="ws-h1 serif-display">Audit Vault</h1>
      </div>
      <div class="ws-chips">${selector}</div>
    </section>
    ${renderLoanAuditReceiptTab(loan, receiptObj, receiptVerify)}
  `;
}
