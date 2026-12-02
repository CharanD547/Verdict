/**
 * held-signal.js — Held / Blocked Signalling Screen.
 * Pattern inspired by NightMarquee Junction Board (single-line block signalling,
 * grey-normal vs crimson held lock, delay cost -> cure held, bottom timeline),
 * implemented cleanly in original static SVG + vanilla JS/CSS.
 */

import { store, getLoan, getLoanCureCents, notify } from "../store.js";
import { formatCents, computeCureBreakdown } from "../format.js";
import { renderStateMark, escapeHtml } from "../state-marks.js";

export function renderHeldSignalView(root) {
  const focusLoan = getLoan(store.heldSelectedLoanId);
  const flagship = getLoan("loan-demo-001");
  const cure = computeCureBreakdown(flagship.box_a_breach_cents, flagship.bucket_10_excess_cents);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">INTERLOCK SIGNALLING // CONTROL RAIL</div>
        <h1 class="page-title">Held &amp; Blocked Signal Board</h1>
        <p class="page-sub">Single-line closing dispatch interlock. Grey-normal tracks clear; crimson blocks lock release until human authorization or firewall clearance.</p>
      </div>
      <div class="toolbar-group">
        ${renderStateMark(focusLoan.state, focusLoan.substate)}
        <a href="#loan/${escapeHtml(focusLoan.id)}/compliance" class="btn-term-brass">Open ${escapeHtml(focusLoan.specimen)} Case</a>
      </div>
    </div>

    <!-- High-Contrast Blocked / Held Signal Banner (Readable at 1440x900 and 390x844, zero blur) -->
    <div class="signal-banner-crimson" role="alert">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        ${renderStateMark("Blocked")}
        <strong style="font-size:14px;">
          ${
            focusLoan.id === "loan-demo-003"
              ? "Blocked — hostile wire instruction, payment adapter calls = 0 (Account ****4912 masked)"
              : `${escapeHtml(focusLoan.id)} (${escapeHtml(focusLoan.specimen)}) — ${escapeHtml(focusLoan.headline_reason)}`
          }
        </strong>
      </div>
      <div class="mono-fig" style="font-size:12px;color:#ffb3b0;">release_allowed=false</div>
    </div>

    <div class="kpi-grid-4">
      <div class="kpi-card is-crimson">
        <div class="kpi-label">HELD CURE (SCENARIO A)</div>
        <div class="kpi-value crimson privacy-amount">${escapeHtml(cure.total)}</div>
        <div class="kpi-sub mono-fig">${escapeHtml(cure.equation)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">SEPARATE FC UNDERSTATEMENT</div>
        <div class="kpi-value mono-fig privacy-amount" style="color:#ff9c99;">$495.00</div>
        <div class="kpi-sub">Never netted against $615.00 cure</div>
      </div>
      <div class="kpi-card is-crimson">
        <div class="kpi-label">FIREWALL PAYMENT CALLS</div>
        <div class="kpi-value crimson mono-fig">0</div>
        <div class="kpi-sub">loan-demo-003 taint-to-sink blocked</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">DTI REVIEW FLAG (SCENARIO B)</div>
        <div class="kpi-value mono-fig" style="font-size:16px;">40.00% → 43.43%</div>
        <div class="kpi-sub">vs 43.00% demo threshold (review)</div>
      </div>
    </div>

    <!-- Track Interlock SVG Diagram -->
    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">CLOSING INTERLOCK TRACK SCHEMATIC (CLICK BLOCK TO INSPECT)</h2>
        <span class="mono-fig" style="font-size:11px;color:var(--ink-muted);">MAX BLOCK: READY_FOR_EXTERNAL_REVIEW</span>
      </div>
      <div class="signal-track-wrap">
        <svg viewBox="0 0 980 225" width="100%" style="min-width:640px;display:block;" role="img" aria-label="Mortgage closing block signalling diagram">
          <!-- Main Grey-Normal Corridor Lines -->
          <line x1="35" y1="54" x2="945" y2="54" stroke="#3c4359" stroke-width="4"/>
          <line x1="35" y1="104" x2="945" y2="104" stroke="#3c4359" stroke-width="4"/>
          <line x1="35" y1="154" x2="945" y2="154" stroke="#3c4359" stroke-width="4"/>
          <line x1="35" y1="196" x2="945" y2="196" stroke="#3c4359" stroke-width="4"/>

          <!-- Arrestor Gate Vertical Wall (blocks release ring) -->
          <line x1="745" y1="22" x2="745" y2="210" stroke="#e5383b" stroke-width="2.5" stroke-dasharray="6 4"/>
          <text x="755" y="34" fill="#ff9c99" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="700">ARRESTOR · release=false</text>

          ${store.loans
            .map((loan, i) => {
              const y = [54, 104, 154, 196][i];
              const isBlocked = loan.state === "Blocked";
              const isSel = loan.id === focusLoan.id;
              const fill = isBlocked ? "#2a1215" : loan.state === "Authorized" ? "#10241d" : "#1c1810";
              const stroke = isBlocked ? "#e5383b" : loan.state === "Authorized" ? "#34d399" : "#c8a253";
              const cureAmt = getLoanCureCents(loan);
              return `
            <g class="signal-node-btn" data-signal-loan="${escapeHtml(loan.id)}">
              <line x1="35" y1="${y}" x2="520" y2="${y}" stroke="${stroke}" stroke-width="4"/>
              <rect x="35" y="${y - 16}" width="490" height="32" fill="${fill}" stroke="${isSel ? "#ffffff" : stroke}" stroke-width="${isSel ? 2 : 1.2}"/>
              <text x="48" y="${y + 4}" fill="#e8eaf2" font-family="IBM Plex Mono, monospace" font-size="12" font-weight="700">
                ${escapeHtml(loan.id)} (${escapeHtml(loan.specimen)}) · ${escapeHtml(loan.state.toUpperCase())}
              </text>
              <text x="512" y="${y + 4}" text-anchor="end" fill="${isBlocked ? "#ffb3b0" : "#d8b86f"}" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="700">
                ${
                  loan.id === "loan-demo-001"
                    ? `CURE HELD ${formatCents(cureAmt)}`
                    : loan.id === "loan-demo-002"
                    ? "DTI 43.43% REVIEW"
                    : loan.id === "loan-demo-003"
                    ? "ADAPTER CALLS = 0"
                    : "FEE $1,261→$800"
                }
              </text>
              <circle cx="548" cy="${y}" r="8" fill="${stroke}"/>
              <text x="566" y="${y + 4}" fill="#b4b9cc" font-family="IBM Plex Mono, monospace" font-size="11">
                ${isBlocked ? "LOCKED AT ARBITER" : "AWAITING HUMAN GATE"}
              </text>
            </g>`;
            })
            .join("")}
        </svg>
      </div>

      <!-- Audit Timeline Along Bottom -->
      <div class="signal-timeline-strip" aria-label="Selected loan signal timeline">
        ${(focusLoan.timeline || [])
          .map(
            (step) => `
          <div class="st-step ${step.state === "Blocked" ? "is-held" : ""}">
            <div class="mono-fig" style="font-weight:700;margin-bottom:4px;">${escapeHtml(step.step)} · ${escapeHtml(step.label)}</div>
            <div style="margin-bottom:4px;">${renderStateMark(step.state)}</div>
            <div style="color:var(--ink-secondary);">${escapeHtml(step.detail)}</div>
          </div>`
          )
          .join("")}
      </div>
    </section>
  `;

  root.querySelectorAll("[data-signal-loan]").forEach((g) => {
    g.addEventListener("click", () => {
      store.heldSelectedLoanId = g.dataset.signalLoan;
      notify();
    });
  });
}
