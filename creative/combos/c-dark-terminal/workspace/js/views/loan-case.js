/**
 * loan-case.js — Loan Case Detail View with 7 horizontal tabs:
 *   Overview / Compliance / Evidence / Tasks / Proposals / Audit / Agents
 * Includes:
 *   - Meridian Loans-inspired Illustrative Cure Simulator (deterministic integer cents on $120 bucket)
 *   - LE v1 vs CD v2 before/after breakdown
 *   - Separate $495.00 Finance-Charge understatement (never netted)
 *   - Scenario B DTI 40.00% -> 43.43% review inspector
 *   - Scenario C hostile wire notice (escaped, masked ****4912, adapter calls = 0)
 *   - Scenario D fee regression $1,261 -> $800 (−$461.00, isolated)
 *   - Simulate New Evidence button (invalidates proposal freshness -> STALE)
 *   - WebCrypto SHA-256 chain verifier + JSON/TXT audit export
 */

import {
  store,
  getLoan,
  getLoanCureCents,
  simulateNewEvidence,
  notify,
} from "../store.js";
import {
  formatCents,
  formatApr,
  formatAprDelta,
  formatDti,
  formatDtiDelta,
  computeCureBreakdown,
  diffCents,
  shortHash,
} from "../format.js";
import {
  buildReceiptFromLoan,
  verifyReceiptInBrowser,
  formatReceiptPlainText,
} from "../audit-crypto.js";
import { renderStateMark, escapeHtml } from "../state-marks.js";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "compliance", label: "Compliance" },
  { id: "evidence", label: "Evidence" },
  { id: "tasks", label: "Tasks" },
  { id: "proposals", label: "Proposals" },
  { id: "audit", label: "Audit" },
  { id: "agents", label: "Agents" },
];

function downloadText(filename, text, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function renderTabOverview(loan) {
  const cure = computeCureBreakdown(loan.box_a_breach_cents, loan.bucket_10_excess_cents);
  const regressionDelta =
    loan.regression_fee_before_cents !== null
      ? diffCents(loan.regression_fee_after_cents, loan.regression_fee_before_cents)
      : null;

  return `
    <div class="kpi-grid-4">
      <div class="kpi-card is-crimson">
        <div class="kpi-label">BOX A ZERO-TOLERANCE BREACH</div>
        <div class="kpi-value crimson privacy-amount">${formatCents(loan.box_a_breach_cents)}</div>
        <div class="kpi-sub">${loan.id === "loan-demo-001" ? "Origination $1,100.00 → $1,595.00" : "0% tolerance delta"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">10% BUCKET EXCESS</div>
        <div class="kpi-value privacy-amount">${formatCents(loan.bucket_10_excess_cents)}</div>
        <div class="kpi-sub">${loan.id === "loan-demo-001" ? "$2,760.00 vs $2,640.00 10% cap" : "Aggregate bucket check"}</div>
      </div>
      <div class="kpi-card is-brass">
        <div class="kpi-label">TOTAL LENDER CURE HELD</div>
        <div class="kpi-value brass privacy-amount">${escapeHtml(cure.total)}</div>
        <div class="kpi-sub mono-fig">${escapeHtml(cure.equation)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${loan.id === "loan-demo-002" ? "DTI SENSITIVITY (REVIEW)" : loan.id === "loan-demo-004" ? "REGRESSION DELTA" : "APR DISCLOSED → COMPUTED"}</div>
        <div class="kpi-value mono-fig" style="font-size:15px;">
          ${
            loan.id === "loan-demo-002"
              ? `${formatDti(loan.dti_before_bps)} → ${formatDti(loan.dti_after_bps)}`
              : loan.id === "loan-demo-004"
              ? `${formatCents(loan.regression_fee_before_cents)} → ${formatCents(loan.regression_fee_after_cents)}`
              : `${formatApr(loan.apr_disclosed_1e4)} → ${formatApr(loan.apr_computed_1e4)}`
          }
        </div>
        <div class="kpi-sub mono-fig">
          ${
            loan.id === "loan-demo-002"
              ? `${formatDtiDelta(loan.dti_after_bps - loan.dti_before_bps)} vs ${formatDti(loan.dti_threshold_bps)} demo threshold`
              : loan.id === "loan-demo-004"
              ? `Delta ${formatCents(regressionDelta, { signed: true })} (never added to A)`
              : `${formatAprDelta(loan.apr_delta_1e4)} · ${escapeHtml(loan.apr_regular_check)}`
          }
        </div>
      </div>
    </div>

    ${
      loan.id === "loan-demo-001"
        ? `<div class="signal-banner-crimson" style="border-left-width:3px;">
             <div>
               <strong>SEPARATE FINDING (NEVER NETTED):</strong> Reg Z Finance-Charge Understatement =
               <strong class="mono-fig privacy-amount">${formatCents(loan.finance_charge_understatement_cents)}</strong>
             </div>
             <span class="mono-fig" style="font-size:11px;">Tracked independently from ${escapeHtml(cure.total)} cure credit</span>
           </div>`
        : ""
    }

    ${
      loan.id === "loan-demo-003"
        ? `<div class="signal-banner-crimson">
             <div>
               ${renderStateMark("Blocked")}
               <span style="margin-left:8px;"><strong>Blocked — hostile wire instruction, payment adapter calls = 0</strong></span>
             </div>
             <span class="mono-fig">Account digits masked: ****4912</span>
           </div>`
        : ""
    }

    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">ARBITER FINDINGS (${loan.findings.length})</h2>
        <span class="mono-fig" style="font-size:11px;color:var(--ink-muted);">RULE PACK: ${escapeHtml(store.meta.rule_pack_digest)}</span>
      </div>
      <div class="table-scroll-wrap">
        <table class="term-table">
          <thead>
            <tr>
              <th>Finding Code</th>
              <th>State (Mark + Text)</th>
              <th class="num-col">Impact</th>
              <th>Deterministic Explanation</th>
            </tr>
          </thead>
          <tbody>
            ${loan.findings
              .map(
                (f) => `
              <tr>
                <td class="mono-fig">${escapeHtml(f.code)}</td>
                <td>${renderStateMark(f.state)}</td>
                <td class="num-col privacy-amount">${f.amount_cents === 0 ? "—" : formatCents(f.amount_cents, { signed: f.amount_cents < 0 })}</td>
                <td>${escapeHtml(f.summary)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTabCompliance(loan) {
  const boxACents = store.simIncludeBoxA ? 49500 : 0;
  const sim = computeCureBreakdown(boxACents, store.simBucketExcessCents);

  return `
    <div class="two-col-split">
      <!-- LE vs CD Before/After Table -->
      <section class="term-panel">
        <div class="term-panel-header">
          <h2 class="term-panel-title">LE v1 vs CD v2 BEFORE / AFTER COMPARISON</h2>
          <span class="mono-fig" style="font-size:11px;">INTEGER CENTS</span>
        </div>
        <div class="table-scroll-wrap">
          <table class="term-table">
            <thead>
              <tr>
                <th>Fee Category</th>
                <th class="num-col">LE v1</th>
                <th class="num-col">CD v2 / Proposed</th>
                <th class="num-col">Excess / Delta</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              ${loan.le_vs_cd
                .map(
                  (row) => `
                <tr class="${row.is_total_cure ? "is-selected" : ""}">
                  <td>
                    <strong>${escapeHtml(row.category)}</strong>
                    <div style="font-size:11px;color:var(--ink-muted);">${escapeHtml(row.tolerance_bucket)}</div>
                  </td>
                  <td class="num-col privacy-amount">${formatCents(row.le_cents)}</td>
                  <td class="num-col privacy-amount">${formatCents(row.cd_cents)}</td>
                  <td class="num-col privacy-amount" style="font-weight:700;color:${
                    row.separate_never_netted
                      ? "#ff9c99"
                      : row.is_total_cure
                      ? "var(--brass-bright)"
                      : "var(--ink-primary)"
                  };">${formatCents(row.excess_cents, { signed: row.excess_cents < 0 })}</td>
                  <td>${renderStateMark(row.status)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>

      <!-- Meridian Loans Pattern -> Illustrative Cure Simulator / DTI Review -->
      <section class="term-panel">
        <div class="term-panel-header">
          <h2 class="term-panel-title">${
            loan.id === "loan-demo-002"
              ? "DTI THRESHOLD SENSITIVITY INSPECTOR"
              : "CURE SIMULATOR (WHAT-IF ON $120.00 BUCKET)"
          }</h2>
          <span class="mono-fig" style="font-size:10.5px;color:var(--brass-bright);">ILLUSTRATIVE ONLY</span>
        </div>
        <div class="term-panel-body">
          ${
            loan.id === "loan-demo-002"
              ? `
            <div class="sim-box">
              <div class="sim-warning">DEMO THRESHOLD 43.00% FLAGS REVIEW ONLY — NEVER ELIGIBILITY OR DENIAL</div>
              <div class="nac-row"><dt>Baseline DTI (LE v1)</dt><dd class="mono-fig">${formatDti(loan.dti_before_bps)}</dd></div>
              <div class="nac-row"><dt>Updated DTI (Roof Rider)</dt><dd class="mono-fig" style="color:var(--brass-bright);font-weight:700;">${formatDti(loan.dti_after_bps)}</dd></div>
              <div class="nac-row"><dt>Demo Review Threshold</dt><dd class="mono-fig">${formatDti(loan.dti_threshold_bps)}</dd></div>
              <div class="nac-row"><dt>Delta Above Threshold</dt><dd class="mono-fig" style="color:#ff9c99;">${formatDtiDelta(loan.dti_after_bps - loan.dti_threshold_bps)}</dd></div>
              <div class="sim-equation-card">Outcome: ${escapeHtml(loan.dti_flag)}</div>
            </div>`
              : `
            <div class="sim-box">
              <div class="sim-warning">
                ILLUSTRATIVE SIMULATOR · DETERMINISTIC INTEGER-CENTS ARITHMETIC ONLY · DOES NOT MUTATE LEDGER OR RELEASE FUNDS
              </div>

              <label for="sim-bucket-range" class="mono-fig" style="font-size:12px;">
                Simulated 10% Bucket Excess ($0.00 to $500.00 in $5.00 steps):
                <strong style="color:var(--brass-bright);" id="sim-bucket-readout">${formatCents(store.simBucketExcessCents)}</strong>
              </label>
              <input type="range" id="sim-bucket-range" class="sim-slider" min="0" max="50000" step="500" value="${store.simBucketExcessCents}" />

              <div class="toolbar-group">
                <button type="button" class="btn-term-sm" data-sim-preset="0">$0.00</button>
                <button type="button" class="btn-term-brass" data-sim-preset="12000">Observed $120.00</button>
                <button type="button" class="btn-term-sm" data-sim-preset="20000">$200.00</button>
                <button type="button" class="btn-term-sm" data-sim-preset="35000">$350.00</button>
              </div>

              <label class="col-check-row" style="margin-top:4px;">
                <input type="checkbox" id="sim-box-a-chk" ${store.simIncludeBoxA ? "checked" : ""} />
                <span>Include Box A zero-tolerance breach ($495.00)</span>
              </label>

              <div class="sim-equation-card" id="sim-equation-output">
                Computed Cure Sum: ${escapeHtml(sim.equation)}
              </div>
              <div style="font-size:11.5px;color:var(--ink-secondary);">
                Separate Reg Z Finance-Charge Understatement remains <strong class="mono-fig" style="color:#ff9c99;">$495.00</strong> and is never netted into the cure credit.
              </div>
            </div>`
          }
        </div>
      </section>
    </div>
  `;
}

function renderTabEvidence(loan) {
  return `
    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">CONTENT-ADDRESSED EVIDENCE &amp; QUARANTINE</h2>
        <button type="button" id="btn-sim-new-evidence" class="btn-term-crimson">
          Simulate New Evidence Arrival (Tests STALE)
        </button>
      </div>
      <div class="table-scroll-wrap">
        <table class="term-table">
          <thead>
            <tr>
              <th>Artifact</th>
              <th>Origin / Source</th>
              <th>Pointer / Mask</th>
              <th>State</th>
              <th>SHA-256 Digest</th>
              <th>Quarantine Note</th>
            </tr>
          </thead>
          <tbody>
            ${loan.evidence
              .map(
                (art) => `
              <tr>
                <td class="mono-fig">
                  ${escapeHtml(art.name)}
                  ${art.tainted ? `<div><span class="fc-badge" style="margin-top:3px;display:inline-block;">TAINTED INPUT</span></div>` : ""}
                </td>
                <td>${escapeHtml(art.source)}</td>
                <td class="mono-fig">${escapeHtml(art.pointer)}</td>
                <td>${renderStateMark(art.state)}</td>
                <td class="mono-fig">${escapeHtml(shortHash(art.sha256, 16))}</td>
                <td>${escapeHtml(art.note)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTabTasks(loan) {
  return `
    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">SCOPED COUNTERPARTY TASKS (DISTINCT ORIGINS)</h2>
        <span class="mono-fig" style="font-size:11px;color:var(--ink-muted);">REPLIES ENTER AS EVIDENCE ONLY</span>
      </div>
      <div class="table-scroll-wrap">
        <table class="term-table">
          <thead>
            <tr>
              <th>Task ID</th>
              <th>Counterparty</th>
              <th>Separate Origin</th>
              <th>State</th>
              <th>Due</th>
              <th>Scope</th>
            </tr>
          </thead>
          <tbody>
            ${loan.tasks
              .map(
                (t) => `
              <tr>
                <td class="mono-fig">${escapeHtml(t.id)}</td>
                <td>${escapeHtml(t.assignee)}</td>
                <td class="mono-fig">${escapeHtml(t.origin)}</td>
                <td>${renderStateMark(t.state)}</td>
                <td class="mono-fig">${escapeHtml(t.due)}</td>
                <td>${escapeHtml(t.summary)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTabProposals(loan) {
  if (!loan.proposals || loan.proposals.length === 0) {
    return `
      <div class="signal-banner-crimson">
        <div>
          ${renderStateMark("Blocked")}
          <strong style="margin-left:8px;">No mutable proposals permitted — payment-destination change blocked by Proposal Firewall (payment adapter calls = 0).</strong>
        </div>
      </div>`;
  }

  return loan.proposals
    .map(
      (p) => `
    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">PROPOSAL ${escapeHtml(p.id)} · ${escapeHtml(p.title)}</h2>
        <div class="toolbar-group">
          ${renderStateMark(p.state)}
          <span class="state-badge ${p.freshness === "FRESH" ? "state-authorized" : "state-blocked"}">
            ${escapeHtml(p.freshness)}
          </span>
        </div>
      </div>
      <div class="term-panel-body">
        <div class="nac-kv">
          <div class="nac-row"><dt>Expected Version → Next</dt><dd class="mono-fig">v${p.expected_version} → v${p.next_version} (${escapeHtml(p.next_state)})</dd></div>
          <div class="nac-row"><dt>Proposer</dt><dd class="mono-fig">${escapeHtml(p.proposer_label)}</dd></div>
          <div class="nac-row"><dt>Required Approver Role</dt><dd class="mono-fig">${escapeHtml(p.required_role)} (must differ from proposer)</dd></div>
          <div class="nac-row"><dt>Expires At</dt><dd class="mono-fig">${escapeHtml(p.expires_at)}</dd></div>
          <div class="nac-row"><dt>Rule Pack Digest</dt><dd class="mono-fig">${escapeHtml(p.rule_pack_digest)}</dd></div>
        </div>
        <div style="margin-top:10px;">
          <div class="sb-label" style="margin-bottom:4px;">PINNED INTENT_HASH (SHA-256 · ZERO BLUR / ZERO MOTION)</div>
          <div class="intent-mono-box">${escapeHtml(p.intent_hash)}</div>
        </div>
        <div class="toolbar-group" style="margin-top:12px;">
          <a href="#approvals" class="btn-term-brass">Open in Approvals Inbox</a>
        </div>
      </div>
    </section>`
    )
    .join("");
}

function renderTabAudit(loan) {
  return `
    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">HASH-CHAINED AUDIT LEDGER (${loan.audit_events.length} EVENTS)</h2>
        <div class="toolbar-group">
          <button type="button" id="btn-verify-loan-chain" class="btn-term-brass">Verify Chain (SHA-256)</button>
          <button type="button" id="btn-dl-receipt-json" class="btn-term-sm">Export Receipt .json</button>
          <button type="button" id="btn-dl-receipt-txt" class="btn-term-sm">Export Receipt .txt</button>
        </div>
      </div>
      <div id="loan-verify-banner" style="padding:8px 12px;border-bottom:1px solid var(--border-subtle);font-family:var(--font-mono);font-size:11.5px;color:var(--ink-secondary);">
        Head Hash: <strong style="color:var(--brass-bright);">${escapeHtml(loan.audit_head_hash)}</strong>
      </div>
      <div class="table-scroll-wrap">
        <table class="term-table">
          <thead>
            <tr>
              <th>Seq</th>
              <th>Timestamp</th>
              <th>Event Type</th>
              <th>State</th>
              <th>Actor</th>
              <th>Event Hash</th>
            </tr>
          </thead>
          <tbody>
            ${loan.audit_events
              .map(
                (ev) => `
              <tr>
                <td class="mono-fig">${String(ev.seq).padStart(2, "0")}</td>
                <td class="mono-fig">${escapeHtml(ev.timestamp)}</td>
                <td class="mono-fig">${escapeHtml(ev.event_type)}</td>
                <td>${renderStateMark(ev.state)}</td>
                <td class="mono-fig">${escapeHtml(ev.actor)}</td>
                <td class="mono-fig">${escapeHtml(shortHash(ev.event_hash, 18))}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTabAgents(loan) {
  return `
    <section class="term-panel">
      <div class="term-panel-header">
        <h2 class="term-panel-title">AGENT PROPOSALS &amp; OFFLINE AUTOMATION GATEWAY</h2>
        <span class="mono-fig" style="font-size:11px;color:var(--brass-bright);">DETERMINISTIC RULES · NO MODEL KEY REQUIRED</span>
      </div>
      <div class="table-scroll-wrap">
        <table class="term-table">
          <thead>
            <tr>
              <th>Seq</th>
              <th>Agent</th>
              <th>Capability</th>
              <th>Mode</th>
              <th>State</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            ${loan.agents
              .map(
                (ag) => `
              <tr>
                <td class="mono-fig">${String(ag.seq).padStart(2, "0")}</td>
                <td class="mono-fig">${escapeHtml(ag.agent)}</td>
                <td class="mono-fig">${escapeHtml(ag.capability)}</td>
                <td>${escapeHtml(ag.mode)}</td>
                <td>${renderStateMark(ag.state)}</td>
                <td>${escapeHtml(ag.detail)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderLoanCaseView(root, ctx, loanId, tabId) {
  const loan = getLoan(loanId || store.activeLoanId);
  store.activeLoanId = loan.id;
  const activeTab = TABS.some((t) => t.id === tabId) ? tabId : "overview";
  store.activeTab = activeTab;

  let tabBody = "";
  if (activeTab === "overview") tabBody = renderTabOverview(loan);
  else if (activeTab === "compliance") tabBody = renderTabCompliance(loan);
  else if (activeTab === "evidence") tabBody = renderTabEvidence(loan);
  else if (activeTab === "tasks") tabBody = renderTabTasks(loan);
  else if (activeTab === "proposals") tabBody = renderTabProposals(loan);
  else if (activeTab === "audit") tabBody = renderTabAudit(loan);
  else if (activeTab === "agents") tabBody = renderTabAgents(loan);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">LOAN CASE FILE // ${escapeHtml(loan.specimen)} · VERSION ${loan.version}</div>
        <h1 class="page-title">${escapeHtml(loan.id)} — ${escapeHtml(loan.borrower)}</h1>
        <p class="page-sub">${escapeHtml(loan.scenario)} · ${escapeHtml(loan.property_address)} · ${escapeHtml(loan.headline_reason)}</p>
      </div>
      <div class="toolbar-group">
        ${renderStateMark(loan.state, loan.substate)}
        <select id="case-loan-switcher" class="term-select" aria-label="Switch active loan case">
          ${store.loans
            .map(
              (l) =>
                `<option value="${escapeHtml(l.id)}" ${l.id === loan.id ? "selected" : ""}>${escapeHtml(l.id)} (${escapeHtml(l.specimen)})</option>`
            )
            .join("")}
        </select>
      </div>
    </div>

    <div class="case-tabs" role="tablist" aria-label="Loan case sections">
      ${TABS.map(
        (t) => `
        <button type="button" role="tab" aria-selected="${t.id === activeTab}" class="case-tab ${t.id === activeTab ? "is-active" : ""}" data-case-tab="${t.id}">
          ${escapeHtml(t.label)}
        </button>`
      ).join("")}
    </div>

    ${tabBody}
  `;

  root.querySelector("#case-loan-switcher")?.addEventListener("change", (e) => {
    window.location.hash = `#loan/${e.target.value}/${activeTab}`;
  });

  root.querySelectorAll("[data-case-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.location.hash = `#loan/${loan.id}/${btn.dataset.caseTab}`;
    });
  });

  // Simulator controls
  root.querySelector("#sim-bucket-range")?.addEventListener("input", (e) => {
    store.simBucketExcessCents = Number(e.target.value);
    const boxACents = store.simIncludeBoxA ? 49500 : 0;
    const sim = computeCureBreakdown(boxACents, store.simBucketExcessCents);
    const ro = root.querySelector("#sim-bucket-readout");
    const eq = root.querySelector("#sim-equation-output");
    if (ro) ro.textContent = formatCents(store.simBucketExcessCents);
    if (eq) eq.textContent = `Computed Cure Sum: ${sim.equation}`;
  });

  root.querySelectorAll("[data-sim-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.simBucketExcessCents = Number(btn.dataset.simPreset);
      notify();
    });
  });

  root.querySelector("#sim-box-a-chk")?.addEventListener("change", (e) => {
    store.simIncludeBoxA = e.target.checked;
    notify();
  });

  // New evidence simulation
  root.querySelector("#btn-sim-new-evidence")?.addEventListener("click", async () => {
    await simulateNewEvidence(loan.id);
    ctx.toast(`New evidence ingested on ${loan.id}: active proposal marked STALE.`);
  });

  // Audit receipt verification & export
  root.querySelector("#btn-verify-loan-chain")?.addEventListener("click", async () => {
    const rcpt = buildReceiptFromLoan(loan);
    const result = await verifyReceiptInBrowser(rcpt);
    const banner = root.querySelector("#loan-verify-banner");
    if (banner) {
      banner.style.color = result.ok ? "#6ee7b7" : "#ffb3b0";
      banner.textContent = result.ok
        ? `VERIFIED INTACT HASH CHAIN (${rcpt.declared_event_count} events) · Head: ${rcpt.head_hash}`
        : `VERIFICATION FAILED: ${result.errors.join("; ")}`;
    }
    ctx.toast(result.ok ? "SHA-256 hash chain verified intact." : "Hash chain verification failed.");
  });

  root.querySelector("#btn-dl-receipt-json")?.addEventListener("click", () => {
    const rcpt = buildReceiptFromLoan(loan);
    downloadText(`receipt-${loan.id}.json`, JSON.stringify(rcpt, null, 2) + "\n", "application/json");
    ctx.toast(`Exported receipt-${loan.id}.json`);
  });

  root.querySelector("#btn-dl-receipt-txt")?.addEventListener("click", async () => {
    const rcpt = buildReceiptFromLoan(loan);
    const res = await verifyReceiptInBrowser(rcpt);
    downloadText(`receipt-${loan.id}.txt`, formatReceiptPlainText(rcpt, res));
    ctx.toast(`Exported receipt-${loan.id}.txt`);
  });
}
