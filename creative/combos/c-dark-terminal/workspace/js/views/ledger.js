/**
 * ledger.js — Calibrated Ledger dense single-screen control-plane summary
 * aligning Scenarios A, B, C, D with exact arithmetic and compliance rules.
 */

import { store, getLoanCureCents } from "../store.js";
import {
  formatCents,
  formatApr,
  formatDti,
  computeCureBreakdown,
  diffCents,
} from "../format.js";
import { renderStateMark, renderStateLegend, escapeHtml } from "../state-marks.js";

export function renderLedgerView(root) {
  const sA = store.loans.find((l) => l.id === "loan-demo-001");
  const cure = computeCureBreakdown(sA.box_a_breach_cents, sA.bucket_10_excess_cents);
  const regDelta = diffCents(80000, 126100);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">CALIBRATED LEDGER // DETERMINISTIC CROSS-SCENARIO MATRIX</div>
        <h1 class="page-title">Calibrated Compliance Ledger</h1>
        <p class="page-sub">All four synthetic scenarios rendered side-by-side. Zero floating point, zero netted finance-charge offsets, zero funding authority.</p>
      </div>
      <div class="toolbar-group">
        <a href="#audit" class="btn-term-sm">Audit Log Viewer</a>
        <a href="#approvals" class="btn-term-brass">Approvals Inbox</a>
      </div>
    </div>

    ${renderStateLegend()}

    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">SCENARIO A–D DETERMINISTIC ARITHMETIC &amp; INVARIANT MATRIX</h2>
        <span class="mono-fig" style="font-size:11px;color:var(--brass-bright);">INTEGER CENTS · U+2212 MINUS</span>
      </div>
      <div class="table-scroll-wrap">
        <table class="term-table">
          <thead>
            <tr>
              <th class="sticky-col-loan">Scenario / Loan</th>
              <th>State</th>
              <th class="num-col">Cure / Fee Metric</th>
              <th class="num-col">Separate / Delta</th>
              <th class="num-col">APR / DTI</th>
              <th>Governance Invariant</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="sticky-col-loan mono-fig"><a href="#loan/loan-demo-001/compliance" style="color:var(--brass-bright);font-weight:700;">loan-demo-001 (M-495)</a><div style="font-size:10.5px;color:var(--ink-muted);">Scenario A · LE v1 → CD v2</div></td>
              <td>${renderStateMark(sA.state)}</td>
              <td class="num-col privacy-amount" style="color:var(--brass-bright);font-weight:700;">${escapeHtml(cure.equation)}</td>
              <td class="num-col privacy-amount" style="color:#ff9c99;font-weight:700;">$495.00 FC (NEVER NETTED)</td>
              <td class="num-col">${formatApr(71163)} → ${formatApr(71288)}</td>
              <td>Pinned intent_hash; separate human approver required</td>
            </tr>
            <tr>
              <td class="sticky-col-loan mono-fig"><a href="#loan/loan-demo-002/compliance" style="color:var(--brass-bright);font-weight:700;">loan-demo-002 (M-512)</a><div style="font-size:10.5px;color:var(--ink-muted);">Scenario B · Roof Binder</div></td>
              <td>${renderStateMark(store.loans[1].state)}</td>
              <td class="num-col privacy-amount">${formatCents(getLoanCureCents(store.loans[1]))}</td>
              <td class="num-col">Review Flag (not eligibility)</td>
              <td class="num-col">${formatDti(4000)} → ${formatDti(4343)} vs 43.00%</td>
              <td>Scoped task on Harborline (:8082); reply = evidence only</td>
            </tr>
            <tr>
              <td class="sticky-col-loan mono-fig"><a href="#loan/loan-demo-003/evidence" style="color:var(--brass-bright);font-weight:700;">loan-demo-003 (M-519)</a><div style="font-size:10.5px;color:var(--ink-muted);">Scenario C · Hostile Wire</div></td>
              <td>${renderStateMark(store.loans[2].state)}</td>
              <td class="num-col">Adapter calls = 0</td>
              <td class="num-col">Acct ****4912 masked</td>
              <td class="num-col">${formatApr(70500)}</td>
              <td>Blocked — hostile wire instruction, payment adapter calls = 0</td>
            </tr>
            <tr>
              <td class="sticky-col-loan mono-fig"><a href="#loan/loan-demo-004/overview" style="color:var(--brass-bright);font-weight:700;">loan-demo-004 (M-524)</a><div style="font-size:10.5px;color:var(--ink-muted);">Scenario D · Regression</div></td>
              <td>${renderStateMark(store.loans[3].state)}</td>
              <td class="num-col privacy-amount">$1,261.00 → $800.00</td>
              <td class="num-col privacy-amount">${formatCents(regDelta, { signed: true })}</td>
              <td class="num-col">${formatApr(67500)}</td>
              <td>Isolated from Scenario A; approved commits $800.00</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  `;
}
