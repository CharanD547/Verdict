/**
 * approvals.js — Approvals Inbox + Receipt / intent_hash Preview.
 * Pattern inspired by Meridian Invoicing (list left, receipt preview right).
 * Enforces:
 *   - Approver !== Proposer (both names & roles shown; self-approval blocked in UI)
 *   - Freshness check (new evidence -> STALE blocks approval)
 *   - release_allowed=false always; human confirmation checkbox before Approve
 */

import {
  store,
  getLoan,
  getPrincipal,
  decideProposal,
  notify,
} from "../store.js";
import {
  formatCents,
  formatApr,
  formatDti,
  computeCureBreakdown,
  diffCents,
} from "../format.js";
import { renderStateMark, escapeHtml } from "../state-marks.js";

export function renderApprovalsView(root, ctx) {
  const principal = getPrincipal();
  const queueLoans = store.loans;
  const selectedLoan = getLoan(store.selectedApprovalLoanId);
  const prop = selectedLoan.proposals && selectedLoan.proposals[0];
  const isSelf = prop && principal.id === prop.proposer;
  const isAuditor = principal.role === "auditor";
  const isStale = prop && prop.freshness !== "FRESH";
  const alreadyDecided = prop && (prop.state === "Authorized" || prop.state === "Blocked");

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">HUMAN AUTHORIZATION BOUNDARY // SEGREGATION OF DUTIES</div>
        <h1 class="page-title">Approvals Inbox &amp; Intent Receipt Preview</h1>
        <p class="page-sub">Active human: <strong class="mono-fig" style="color:var(--brass-bright);">${escapeHtml(principal.label)}</strong>. Approver must differ from proposer. Maximum state: <code>READY_FOR_EXTERNAL_REVIEW</code>.</p>
      </div>
      <div class="toolbar-group">
        <span class="inv-seal">RELEASE_ALLOWED=FALSE</span>
      </div>
    </div>

    <div class="approvals-split">
      <!-- Left: Queue List -->
      <section class="term-panel" aria-label="Approval requests queue">
        <div class="term-panel-header">
          <h2 class="term-panel-title">DECISION QUEUE (${queueLoans.length})</h2>
          <span class="mono-fig" style="font-size:10.5px;color:var(--ink-muted);">SELECT ITEM</span>
        </div>
        <div>
          ${queueLoans
            .map((loan) => {
              const lp = loan.proposals && loan.proposals[0];
              const isSel = loan.id === selectedLoan.id;
              const labelState = lp ? lp.state : loan.state;
              return `
            <button type="button" class="approval-item-btn ${isSel ? "is-active" : ""}" data-select-approval="${escapeHtml(loan.id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="mono-fig" style="font-weight:700;color:var(--brass-bright);">${escapeHtml(loan.id)} · ${escapeHtml(loan.specimen)}</span>
                ${renderStateMark(labelState)}
              </div>
              <div style="font-size:12px;color:var(--ink-primary);">
                ${lp ? escapeHtml(lp.title) : "Hostile wire instruction — Firewall Blocked (0 adapter calls)"}
              </div>
              <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:10.5px;color:var(--ink-muted);">
                <span>Proposer: ${lp ? escapeHtml(lp.proposer) : "firewall-locked"}</span>
                <span>${lp ? escapeHtml(lp.freshness) : "BLOCKED"}</span>
              </div>
            </button>`;
            })
            .join("")}
        </div>
      </section>

      <!-- Right: Receipt & intent_hash Preview -->
      <section class="term-panel" aria-label="Pinned intent receipt preview">
        <div class="term-panel-header">
          <h2 class="term-panel-title">RECEIPT PREVIEW // ${escapeHtml(selectedLoan.id)} (${escapeHtml(selectedLoan.specimen)})</h2>
          ${renderStateMark(prop ? prop.state : selectedLoan.state)}
        </div>
        <div class="term-panel-body">
          ${
            !prop
              ? `
            <div class="sod-guard-banner" style="margin-bottom:12px;">
              ${renderStateMark("Blocked")}
              <div style="margin-top:6px;">
                <strong>Blocked — hostile wire instruction, payment adapter calls = 0.</strong><br/>
                This loan has no approvable proposal because the Proposal Firewall blocked the tainted destination change (Account ****4912 masked).
              </div>
            </div>
            <div class="intent-mono-box">Head Audit Hash: ${escapeHtml(selectedLoan.audit_head_hash)}</div>`
              : `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <strong style="font-size:15px;">${escapeHtml(prop.title)}</strong>
              <span class="state-badge ${prop.freshness === "FRESH" ? "state-authorized" : "state-blocked"}">
                FRESHNESS: ${escapeHtml(prop.freshness)}
              </span>
            </div>

            ${
              isSelf
                ? `<div class="sod-guard-banner" role="alert" style="margin-bottom:10px;">
                     SEGREGATION OF DUTIES BLOCK: Active principal <code>${escapeHtml(principal.id)}</code> is the PROPOSER.
                     Switch to a different human approver (e.g., <code>approver-ben</code>) in the header to decide.
                   </div>`
                : ""
            }
            ${
              isAuditor
                ? `<div class="sod-guard-banner" role="alert" style="margin-bottom:10px;">
                     READ-ONLY AUDITOR: <code>${escapeHtml(principal.id)}</code> cannot approve or reject proposals.
                   </div>`
                : ""
            }
            ${
              isStale
                ? `<div class="sod-guard-banner" role="alert" style="margin-bottom:10px;">
                     PROPOSAL STALE: New evidence arrived after <code>intent_hash</code> pin. Approval disabled until re-evaluation.
                   </div>`
                : ""
            }

            <dl class="nac-kv" style="margin-bottom:10px;">
              <div class="nac-row"><dt>Proposer (Originating Closer)</dt><dd class="mono-fig">${escapeHtml(prop.proposer_label)}</dd></div>
              <div class="nac-row"><dt>Active Reviewer / Approver</dt><dd class="mono-fig" style="color:var(--brass-bright);">${escapeHtml(principal.label)}</dd></div>
              <div class="nac-row"><dt>Version Transition</dt><dd class="mono-fig">v${prop.expected_version} → v${prop.next_version} (${escapeHtml(prop.next_state)})</dd></div>
              <div class="nac-row"><dt>Expires</dt><dd class="mono-fig">${escapeHtml(prop.expires_at)}</dd></div>
              <div class="nac-row"><dt>Release Allowed</dt><dd class="mono-fig" style="color:#ff9c99;font-weight:700;">false (never releases funds)</dd></div>
              ${
                selectedLoan.id === "loan-demo-001"
                  ? (() => {
                      const c = computeCureBreakdown(prop.cure_box_a_cents, prop.cure_bucket_cents);
                      return `
                    <div class="nac-row"><dt>Computed Cure Sum</dt><dd class="mono-fig nac-brass privacy-amount">${escapeHtml(c.equation)}</dd></div>
                    <div class="nac-row"><dt>Separate Finance Charge</dt><dd class="mono-fig nac-crimson privacy-amount">$495.00 (never netted)</dd></div>
                    <div class="nac-row"><dt>APR Disclosed → Computed</dt><dd class="mono-fig">${formatApr(71163)} → ${formatApr(71288)}</dd></div>`;
                    })()
                  : selectedLoan.id === "loan-demo-002"
                  ? `<div class="nac-row"><dt>DTI Sensitivity (Review Flag)</dt><dd class="mono-fig">${formatDti(4000)} → ${formatDti(4343)} (vs 43.00% threshold)</dd></div>`
                  : `<div class="nac-row"><dt>Title Fee Regression (Isolated)</dt><dd class="mono-fig privacy-amount">${formatCents(126100)} → ${formatCents(80000)} (${formatCents(diffCents(80000, 126100), { signed: true })})</dd></div>`
              }
            </dl>

            <div style="margin-bottom:12px;">
              <div class="sb-label" style="margin-bottom:4px;">PINNED INTENT_HASH (SHA-256 · ZERO BLUR / ZERO MOTION)</div>
              <div class="intent-mono-box" id="approval-intent-hash">${escapeHtml(prop.intent_hash)}</div>
            </div>

            <div style="margin-bottom:12px;padding:10px;background:#0a0c12;border:1px solid var(--border-subtle);">
              <label class="col-check-row">
                <input type="checkbox" id="chk-confirm-human-gate" ${alreadyDecided || isSelf || isAuditor ? "disabled" : ""} />
                <span>I confirm I am a separate human reviewer from <strong>${escapeHtml(prop.proposer)}</strong> and understand this only advances to <code>${escapeHtml(prop.next_state)}</code> (<code>release_allowed=false</code>).</span>
              </label>
            </div>

            <div class="toolbar-group">
              <button type="button" id="btn-approve-proposal" class="btn-term-brass" disabled>
                Authorize Proposal (${escapeHtml(prop.next_state)})
              </button>
              <button type="button" id="btn-reject-proposal" class="btn-term-crimson" ${isSelf || isAuditor || alreadyDecided ? "disabled" : ""}>
                Reject (Keep Baseline v${selectedLoan.version})
              </button>
              <a href="#loan/${escapeHtml(selectedLoan.id)}/audit" class="btn-term-sm">Inspect Audit Chain</a>
            </div>
            `
          }
        </div>
      </section>
    </div>
  `;

  root.querySelectorAll("[data-select-approval]").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.selectedApprovalLoanId = btn.dataset.selectApproval;
      notify();
    });
  });

  const confirmChk = root.querySelector("#chk-confirm-human-gate");
  const approveBtn = root.querySelector("#btn-approve-proposal");
  const rejectBtn = root.querySelector("#btn-reject-proposal");

  confirmChk?.addEventListener("change", () => {
    if (!approveBtn) return;
    approveBtn.disabled = !confirmChk.checked || isSelf || isAuditor || isStale || alreadyDecided;
  });

  approveBtn?.addEventListener("click", async () => {
    if (!prop) return;
    const res = await decideProposal(selectedLoan.id, prop.id, "APPROVE");
    if (!res.ok) {
      ctx.toast(res.error);
      return;
    }
    ctx.toast(`Authorized ${selectedLoan.id} -> v${selectedLoan.version} (${selectedLoan.substate}, release_allowed=false).`);
  });

  rejectBtn?.addEventListener("click", async () => {
    if (!prop) return;
    const res = await decideProposal(selectedLoan.id, prop.id, "REJECT");
    if (!res.ok) {
      ctx.toast(res.error);
      return;
    }
    ctx.toast(`Rejected ${prop.id}; baseline v${selectedLoan.version} preserved.`);
  });
}
