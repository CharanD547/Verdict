(function () {
  "use strict";

  const store = window.CalibratedLedger.createCalibratedStore();
  const fmt = window.CalibratedLedger.formatUsd;
  const R = window.CalibratedRenderers;
  const esc = R.esc;

  // Centralized DOM bindings
  const BIND = {
    brandName: document.getElementById("top-brand-name"),
    brandSub: document.getElementById("top-brand-sub"),
    closingPickerWrap: document.getElementById("closing-picker-wrap"),
    servicingPickerWrap: document.getElementById("servicing-picker-wrap"),
    loanSelect: document.getElementById("loan-select"),
    servicingSelect: document.getElementById("servicing-select"),
    closingAiGroup: document.getElementById("closing-ai-group"),
    btnOffline: document.getElementById("btn-mode-offline"),
    btnAssisted: document.getElementById("btn-mode-assisted"),
    btnReset: document.getElementById("btn-reset-case"),
    btnMobDrawer: document.getElementById("btn-mob-drawer"),
    railFundingLock: document.getElementById("rail-funding-lock"),
    stage: document.getElementById("stage-main"),
    inspector: document.getElementById("inspector-pane"),
    live: document.getElementById("live-region"),
    footRight: document.getElementById("foot-right"),
    tabs: Array.from(document.querySelectorAll(".nav-tab"))
  };

  let draftNote = "";
  let latestSnap = null;

  function renderClosingInspector(snap) {
    const loan = snap.loan;
    BIND.inspector.innerHTML = `
      <div class="ins-block">
        <span class="ins-k mono">Selected File · ${esc(loan.id)}</span>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-family:'HostGrotesk',sans-serif;font-size:17px;">${esc(loan.id)}</strong>
          <span class="status-pill ${esc(loan.stageStatus)} mono">${esc(loan.stageStatus)}</span>
        </div>
        <p style="font-size:13px;color:var(--muted);">${esc(loan.exceptionSummary)}</p>
      </div>

      <div class="ins-block">
        <span class="ins-k mono">Committed vs Proposed (v${loan.proposed.version})</span>
        ${R.renderCalibrationSvg(loan)}
        <div class="ins-kv mono"><span>Committed Cure</span><span>${fmt(loan.committed.lenderCure)}</span></div>
        <div class="ins-kv mono"><span>Proposed Cure</span><span>${fmt(loan.proposed.totalCure)}</span></div>
        <div class="ins-kv mono"><span>Sep. Finance Charge</span><span>${fmt(loan.proposed.financeChargeUnderstatement)}</span></div>
        <div class="ins-kv mono"><span>APR</span><span>${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%</span></div>
      </div>

      <div class="ins-block">
        <span class="ins-k mono">Governance Boundary</span>
        <div class="ins-kv mono"><span>Automation (${esc(loan.id)})</span><span>${loan.aiMode === "offline" ? "OFFLINE" : "AI DRAFT (NO MODEL)"}</span></div>
        <div class="ins-kv mono"><span>Human Gate</span><span>${esc(loan.approval.status.replace(/_/g, " "))}</span></div>
        <div class="ins-kv mono"><span>Disbursement</span><span>NEVER AVAILABLE</span></div>
      </div>
    `;
  }

  function renderServicingInspector(snap) {
    const c = snap.servicing.cases[snap.servicing.selectedCaseId];
    BIND.inspector.innerHTML = `
      <div class="ins-block">
        <span class="ins-k mono">Isolated Servicing Case · ${esc(c.id)}</span>
        <strong style="font-family:'HostGrotesk',sans-serif;font-size:16px;">${esc(c.title)}</strong>
        <p style="font-size:13px;color:var(--muted);">Non-production UX hypothesis isolated from Closing Control loans and backend.</p>
      </div>

      <div class="ins-block">
        <span class="ins-k mono">Intake Boundaries</span>
        <div class="ins-kv mono"><span>Trigger</span><span>Borrower-Initiated</span></div>
        <div class="ins-kv mono"><span>Scoring / Proxies</span><span>None</span></div>
        <div class="ins-kv mono"><span>Relief Commitment</span><span>None</span></div>
        <div class="ins-kv mono"><span>Outreach Status</span><span>${c.stagedForReview ? "Staged (Not Sent)" : "Unreviewed"}</span></div>
      </div>
    `;
  }

  function renderPortfolio(snap) {
    const p = snap.portfolio;
    const loan = snap.loan;

    const queueRows = p.loans
      .map(
        (item) => `
        <button type="button" class="loan-row ${item.id === snap.selectedLoanId ? "selected" : ""}" data-select-loan="${esc(item.id)}">
          <div>
            <div class="loan-row-title">
              <span>${esc(item.title)}</span>
              <span class="status-pill ${esc(item.stageStatus)} mono">${esc(item.stageStatus)}</span>
            </div>
            <div class="loan-row-sub">${esc(item.exceptionSummary)}</div>
          </div>
          <div class="loan-row-nums mono">
            <span>Cure: <strong>${fmt(item.proposed.totalCure)}</strong></span>
            <span>APR: ${item.committed.apr.toFixed(4)}% → ${item.proposed.apr.toFixed(4)}%</span>
          </div>
        </button>`
      )
      .join("");

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">01 · Active Case &amp; Portfolio Exceptions</p>
          <h1>Portfolio <em>Control</em></h1>
        </div>
        <p class="ed-deck">Selected case: <strong>${esc(loan.id)}</strong>. Committed baseline, proposed tolerances, and human gate status update dynamically per file.</p>
      </div>

      <div class="portfolio-flow">
        <section class="active-exception-section" aria-label="Prioritized case queue">
          <div class="loan-queue">${queueRows}</div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;">
            <button type="button" class="btn-action mono" data-jump="proposal">Open ${esc(loan.id)} Approval Gate →</button>
            <button type="button" class="btn-action secondary mono" data-jump="compliance">Inspect ${esc(loan.id)} Compliance →</button>
          </div>
        </section>

        <section class="compare-pair" aria-label="Selected case committed versus proposed values">
          <div class="cp-box">
            <span class="cp-label mono">${esc(loan.id)} · Committed Baseline</span>
            <div class="cp-val mono">${fmt(loan.committed.lenderCure)} cure</div>
            <p class="mono" style="font-size:12.5px;color:var(--muted);">Committed APR ${loan.committed.apr.toFixed(4)}% · Status: CURRENT</p>
          </div>
          <div class="cp-box proposed">
            <span class="cp-label mono">${esc(loan.id)} · Proposed Draft v${loan.proposed.version}</span>
            <div class="cp-val mono" style="color:${loan.proposed.totalCure > 0 ? "var(--red-ink)" : "var(--ink)"};">${fmt(loan.proposed.totalCure)} cure</div>
            <p class="mono" style="font-size:12.5px;color:var(--muted);">Proposed APR ${loan.proposed.apr.toFixed(4)}% · Sep. FC ${fmt(loan.proposed.financeChargeUnderstatement)}</p>
          </div>
        </section>

        <section class="portfolio-strip" aria-label="Portfolio status counts">
          <div class="metric-cell"><span class="mono">Synthetic Cases</span><strong class="mono">${p.total}</strong></div>
          <div class="metric-cell"><span class="mono">Held</span><strong class="mono" style="color:var(--red-ink);">${p.heldCount}</strong></div>
          <div class="metric-cell"><span class="mono">Collecting</span><strong class="mono" style="color:#c7dcf0;">${p.collectingCount}</strong></div>
          <div class="metric-cell"><span class="mono">Review-Ready / Signed</span><strong class="mono" style="color:#bce6ce;">${p.reviewReadyCount + p.approvedCount}</strong></div>
        </section>
      </div>
    `;
  }

  function renderCompliance(snap) {
    const loan = snap.loan;
    const sel = loan.lines.find((l) => l.id === snap.selectedLineId) || loan.lines[0];

    const switchBar = `
      <div class="view-switch" role="group" aria-label="Compliance display format">
        <button type="button" class="vs-btn mono ${!snap.complianceDocMode ? "active" : ""}" id="btn-mode-table">Calibrated Table</button>
        <button type="button" class="vs-btn mono ${snap.complianceDocMode ? "active" : ""}" id="btn-mode-parchment">Warm Parchment Document</button>
      </div>
    `;

    if (snap.complianceDocMode) {
      return `
        <div class="editorial-head">
          <div>
            <p class="ed-kicker mono">02 · ${esc(loan.id)} Document Inspection</p>
            <h1>Disclosure <em>Document</em></h1>
          </div>
          <p class="ed-deck">Readable fixture comparison sheet for ${esc(loan.id)} (${esc(loan.documentRef)}).</p>
        </div>
        ${switchBar}
        ${R.renderParchmentDocument(loan, fmt)}
      `;
    }

    const rows = loan.lines
      .map(
        (l) => `
        <tr class="${l.id === sel.id ? "selected" : ""}">
          <td><button type="button" class="line-btn" data-line="${esc(l.id)}"><span class="mono" style="color:var(--brass);">${esc(l.code)}</span> ${esc(l.name)}</button></td>
          <td>${esc(l.bucket)}</td>
          <td class="num mono">${fmt(l.committed)}</td>
          <td class="num mono">${fmt(l.proposed)}</td>
          <td class="num mono">${l.cure > 0 ? "+" + fmt(l.cure) : "$0.00"}</td>
          <td><span class="status-pill ${esc(l.state)} mono">${esc(l.state)}</span></td>
        </tr>`
      )
      .join("");

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">02 · ${esc(loan.id)} Committed vs. Proposed</p>
          <h1>Compliance <em>Ledger</em></h1>
        </div>
        <p class="ed-deck">${esc(loan.exceptionSummary)}</p>
      </div>
      ${switchBar}
      <table class="ledger-table">
        <thead><tr><th>Fee Line</th><th>Bucket</th><th class="num">Committed</th><th class="num">Proposed</th><th class="num">Cure</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="detail-panel" style="margin-top:14px;">
        <strong class="mono" style="color:var(--brass);font-size:12px;">LINE ${esc(sel.code)} · ${esc(sel.name)} (${esc(sel.artifactId)})</strong>
        <p>${esc(sel.note)}</p>
        <p class="mono" style="font-size:12.5px;color:var(--muted);">APR: ${loan.committed.apr.toFixed(4)}% committed → ${loan.proposed.apr.toFixed(4)}% proposed (${esc(loan.proposed.aprDelta)}) · Separate FC understatement: ${fmt(loan.proposed.financeChargeUnderstatement)}</p>
      </div>
    `;
  }

  function renderDependencies(snap) {
    const loan = snap.loan;
    const party = loan.parties.find((p) => p.id === snap.selectedPartyId) || loan.parties[3];

    function nodeHtml(p) {
      return `
        <button type="button" class="dep-node ${p.id === party.id ? "selected" : ""}" data-party="${esc(p.id)}" aria-pressed="${p.id === party.id ? "true" : "false"}">
          <span class="dep-node-top mono"><span>${esc(p.index)}</span><span class="status-pill ${esc(p.state)}">${esc(p.state)}</span></span>
          <span class="dep-node-name">${esc(p.name)}</span>
          <span class="dep-node-role">${esc(p.role)}</span>
        </button>`;
    }

    const pById = Object.fromEntries(loan.parties.map((p) => [p.id, p]));
    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">03 · ${esc(loan.id)} Dependency Sequence</p>
          <h1>Party <em>Dependencies</em></h1>
        </div>
        <p class="ed-deck">Directional upstream links converge on Compliance Arbiter and Human Authority. Funding remains unavailable.</p>
      </div>

      <div class="dep-stage">
        <div class="dep-canvas" id="dep-canvas">
          <svg class="dep-conduits" id="dep-conduits" aria-hidden="true"></svg>
          ${nodeHtml(pById.lender)}
          ${nodeHtml(pById.title)}
          ${nodeHtml(pById.hazard)}
          <div class="mob-flow-connector mono" aria-hidden="true"><span>↓ Upstream inputs converge</span><span>${esc(pById.arbiter.edgeLabel)}</span></div>
          ${nodeHtml(pById.arbiter)}
          <div class="mob-flow-connector mono" aria-hidden="true"><span>↓ Policy gate</span><span>${esc(pById.human.edgeLabel)}</span></div>
          ${nodeHtml(pById.human)}
          <div class="mob-flow-connector mono" aria-hidden="true"><span>✕ Severed boundary</span><span>NEVER AVAILABLE</span></div>
          ${nodeHtml(pById.funding)}
        </div>
      </div>

      <div class="detail-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>${esc(party.index)} · ${esc(party.name)} (${esc(party.artifactId)})</strong>
          <span class="status-pill ${esc(party.state)} mono">${esc(party.state)}</span>
        </div>
        <p class="mono" style="font-size:12.5px;color:var(--muted);">${esc(party.artifact)}</p>
        ${party.id === "title"
          ? `<div><button type="button" class="btn-action mono" id="btn-toggle-title">${party.state === "COLLECTING" ? "Verify Title Receipt" : "Revert Title to Collecting"}</button></div>`
          : ""}
      </div>
    `;
  }

  function renderProposal(snap) {
    const loan = snap.loan;
    const st = loan.approval.status;
    const approved = st === "APPROVED_FOR_REDISCLOSURE";
    const stale = st === "STALE_EXPIRED";

    const historyRows = loan.proposals
      .slice()
      .reverse()
      .map(
        (v) => `
        <div class="detail-panel" style="border-color:${v.status === "ACTIVE DRAFT" ? "var(--brass)" : "var(--hair)"};">
          <div class="mono" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;">
            <strong>PROPOSAL v${v.version} · ${esc(v.status)}</strong>
            <span>Cure ${fmt(v.cure)} · FC ${fmt(v.fc)} · APR ${esc(v.apr)}</span>
          </div>
          <p style="font-size:13px;color:var(--muted);">${esc(v.summary)}</p>
        </div>`
      )
      .join("");

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">04 · ${esc(loan.id)} Committed vs. Proposed &amp; Human Gate</p>
          <h1>Proposal <em>v${loan.proposed.version}</em> &amp; Approval</h1>
        </div>
        <p class="ed-deck">Active diff and explicit human authorization gate appear first. Revision history is collapsed below.</p>
      </div>

      <section class="compare-pair" aria-label="Committed versus proposed diff" style="margin-bottom:14px;">
        <div class="cp-box">
          <span class="cp-label mono">Committed Baseline</span>
          <div class="cp-val mono">${fmt(loan.committed.lenderCure)} cure</div>
          <p class="mono" style="font-size:12.5px;color:var(--muted);">APR ${loan.committed.apr.toFixed(4)}% · FC delta $0.00</p>
        </div>
        <div class="cp-box proposed">
          <span class="cp-label mono">Proposed Draft v${loan.proposed.version}</span>
          <div class="cp-val mono" style="color:${loan.proposed.totalCure > 0 ? "var(--red-ink)" : "var(--ink)"};">${fmt(loan.proposed.totalCure)} cure</div>
          <p class="mono" style="font-size:12.5px;color:var(--muted);">APR ${loan.proposed.apr.toFixed(4)}% · Sep. FC ${fmt(loan.proposed.financeChargeUnderstatement)}</p>
        </div>
      </section>

      <section class="gate-card ${approved ? "approved" : ""}" aria-label="Independent Human Approval Gate">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong class="mono">HUMAN AUTHORIZATION GATE · ${esc(loan.id)} v${loan.proposed.version}</strong>
          <span class="status-pill ${esc(st)} mono">${esc(st.replace(/_/g, " "))}</span>
        </div>

        ${stale ? `<p class="mono" style="font-size:12.5px;color:var(--red-ink);">Gate invalidated: ${esc(loan.approval.staleReason)}</p>` : ""}

        <label class="attest-label">
          <input type="checkbox" id="attest-check" ${loan.approval.attestationChecked ? "checked" : ""}>
          <span>I confirm I reviewed ${esc(loan.id)}'s committed vs. proposed diff (cure ${fmt(loan.proposed.totalCure)}, separate FC ${fmt(loan.proposed.financeChargeUnderstatement)}, APR ${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%). Funding remains NEVER AVAILABLE.</span>
        </label>

        <input type="text" class="ref-input" id="officer-note-input" value="${esc(loan.approval.officerNote)}" placeholder="Officer disposition note (optional)" aria-label="Officer disposition note">

        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button type="button" class="btn-action mono" id="btn-approve" ${loan.approval.attestationChecked ? "" : "disabled"}>Approve Re-disclosure</button>
          <button type="button" class="btn-action danger mono" id="btn-return" ${loan.approval.attestationChecked ? "" : "disabled"}>Return for Revision</button>
          <button type="button" class="btn-action secondary mono" id="btn-mark-stale">Simulate Stale / Expired</button>
        </div>
      </section>

      <details class="history-disclosure">
        <summary class="mono">Revision History (${loan.proposals.length} versions) &amp; Draft Revision v${loan.proposed.version + 1}</summary>
        <div class="history-body">
          ${historyRows}
          <form id="draft-form" class="detail-panel">
            <strong class="mono" style="font-size:12px;color:var(--brass);">Draft Revision v${loan.proposed.version + 1} (Resets Human Gate)</strong>
            <input type="text" class="ref-input" id="draft-note-input" value="${esc(draftNote)}" placeholder="Revision summary note" aria-label="Revision summary note">
            <div><button type="submit" class="btn-action secondary mono">Save Draft v${loan.proposed.version + 1}</button></div>
          </form>
        </div>
      </details>
    `;
  }

  function renderAudit(snap) {
    const loan = snap.loan;
    const cards = loan.audit
      .map(
        (ev) => `
        <article class="lineage-card">
          <div class="lineage-top mono">
            <strong>${esc(ev.seq)} · ${esc(ev.kind)} · ${esc(ev.version)}</strong>
            <span style="color:var(--muted);">${esc(ev.time)} · ${esc(ev.actor)}</span>
          </div>
          <p>${esc(ev.summary)}</p>
          <div class="lineage-links">
            <button type="button" class="btn-action secondary mono" data-jump="${esc(ev.targetView)}" data-open-doc="${ev.targetView === "compliance" ? "1" : "0"}">
              Inspect Artifact: ${esc(ev.artifactId)} →
            </button>
          </div>
        </article>`
      )
      .join("");

    const regBlock = loan.hasRegressionRef && loan.regressionFixture
      ? `
        <details class="history-disclosure" style="margin-top:16px;">
          <summary class="mono">${esc(loan.regressionFixture.label)}</summary>
          <p style="margin-top:10px;font-size:13px;color:var(--muted);">${esc(loan.regressionFixture.detail)}</p>
        </details>`
      : "";

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">05 · ${esc(loan.id)} Event-to-Artifact Lineage</p>
          <h1>Audit <em>Lineage</em></h1>
        </div>
        <p class="ed-deck">Every ledger transition links directly to its proposal version and inspectable fixture artifact.</p>
      </div>

      <div class="lineage-list">${cards}</div>
      ${regBlock}
    `;
  }

  function renderServicing(snap) {
    const c = snap.servicing.cases[snap.servicing.selectedCaseId];
    const reported = c.reportedFacts.map((f) => `<li>${esc(f)}</li>`).join("");
    const verified = c.verifiedFacts.map((f) => `<li>${esc(f)}</li>`).join("");

    return `
      <div class="concept-banner mono">
        <strong>ISOLATED SERVICING CONCEPT · NON-PRODUCTION UX HYPOTHESIS</strong><br>
        Borrower-initiated intake only · Separate reported vs. verified facts · No risk scores, proxies, or relief promises · Disconnected from Closing Control.
      </div>

      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">Optional UX Hypothesis · ${esc(c.id)}</p>
          <h1>Servicing <em>Intake</em></h1>
        </div>
        <p class="ed-deck">${esc(c.title)} (${esc(c.intakeSource)})</p>
      </div>

      <div style="display:grid;gap:14px;">
        <div class="detail-panel">
          <div class="ins-kv mono"><span>Payment Schedule</span><span>${esc(c.paymentSchedule)}</span></div>
          <div class="ins-kv mono"><span>Authorized Contact</span><span>${esc(c.contactPreference)}</span></div>
        </div>

        <section class="facts-pair" aria-label="Reported versus verified intake facts">
          <div class="facts-box">
            <span class="ins-k mono">Borrower-Reported Facts</span>
            <ul>${reported}</ul>
          </div>
          <div class="facts-box">
            <span class="ins-k mono">Verified System Facts</span>
            <ul>${verified}</ul>
          </div>
        </section>

        <section class="detail-panel" aria-label="Human-reviewed outreach draft">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong class="mono" style="font-size:12px;color:var(--brass);">HUMAN-REVIEWED OUTREACH DRAFT</strong>
            <span class="status-pill ${c.stagedForReview ? "REVIEW-READY" : "COLLECTING"} mono">${esc(c.reviewStatus)}</span>
          </div>
          <textarea id="srv-draft-area" class="ref-textarea" rows="5" aria-label="Outreach draft">${esc(c.draftMessage)}</textarea>
          <div>
            <button type="button" class="btn-action mono" id="btn-stage-srv">Stage Draft for Human Review (Not Sent)</button>
          </div>
        </section>
      </div>
    `;
  }

  function render(snap) {
    latestSnap = snap;
    const isServicing = snap.activeView === "servicing-concept";

    // Header isolation: hide closing controls in Servicing Concept, show servicing picker instead
    BIND.closingPickerWrap.hidden = isServicing;
    BIND.closingAiGroup.hidden = isServicing;
    BIND.servicingPickerWrap.hidden = !isServicing;
    BIND.btnReset.hidden = isServicing;
    BIND.railFundingLock.hidden = isServicing;

    if (isServicing) {
      BIND.brandName.textContent = "Servicing Concept";
      BIND.brandSub.textContent = "ISOLATED UX HYPOTHESIS";
      BIND.btnMobDrawer.textContent = "Case Intake";
      BIND.servicingSelect.innerHTML = Object.values(snap.servicing.cases)
        .map((c) => `<option value="${esc(c.id)}" ${c.id === snap.servicing.selectedCaseId ? "selected" : ""}>${esc(c.id)} · ${esc(c.intakeSource)}</option>`)
        .join("");
      BIND.footRight.textContent = "SERVICING CONCEPT ISOLATED · NO RELIEF PROMISES · NOT SENT";
      renderServicingInspector(snap);
    } else {
      BIND.brandName.textContent = "Calibrated Ledger";
      BIND.brandSub.textContent = "SYNTHETIC SNAPSHOT · " + snap.loan.id;
      BIND.btnMobDrawer.textContent = "Case Ledger";
      BIND.loanSelect.innerHTML = snap.portfolio.loans
        .map((l) => `<option value="${esc(l.id)}" ${l.id === snap.selectedLoanId ? "selected" : ""}>${esc(l.id)} · ${esc(l.stageStatus)} · Cure ${fmt(l.proposed.totalCure)}</option>`)
        .join("");
      BIND.btnOffline.classList.toggle("active", snap.loan.aiMode === "offline");
      BIND.btnAssisted.classList.toggle("active", snap.loan.aiMode === "assisted");
      BIND.footRight.textContent = snap.loan.id + " · FUNDING: NEVER AVAILABLE";
      renderClosingInspector(snap);
    }

    BIND.live.textContent = snap.lastAnnouncement;

    BIND.tabs.forEach((tab) => {
      const act = tab.dataset.view === snap.activeView;
      tab.classList.toggle("active", act);
      tab.setAttribute("aria-selected", act ? "true" : "false");
      if (act) BIND.stage.setAttribute("aria-labelledby", tab.id);
    });

    if (snap.activeView === "dashboard") BIND.stage.innerHTML = renderPortfolio(snap);
    else if (snap.activeView === "compliance") BIND.stage.innerHTML = renderCompliance(snap);
    else if (snap.activeView === "orchestration") {
      BIND.stage.innerHTML = renderDependencies(snap);
      requestAnimationFrame(() => {
        R.syncDependencyConnectors(document.getElementById("dep-canvas"), document.getElementById("dep-conduits"), snap.loan);
      });
    } else if (snap.activeView === "proposal") BIND.stage.innerHTML = renderProposal(snap);
    else if (snap.activeView === "audit") BIND.stage.innerHTML = renderAudit(snap);
    else BIND.stage.innerHTML = renderServicing(snap);
  }

  // Bindings
  BIND.tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => store.setView(tab.dataset.view));
    tab.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? idx + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? idx - 1 : null;
      if (d !== null) {
        e.preventDefault();
        const t = BIND.tabs[(d + BIND.tabs.length) % BIND.tabs.length];
        t.focus();
        store.setView(t.dataset.view);
      }
    });
  });

  BIND.loanSelect.addEventListener("change", (e) => store.selectLoan(e.target.value));
  BIND.servicingSelect.addEventListener("change", (e) => store.selectServicingCase(e.target.value));
  BIND.btnOffline.addEventListener("click", () => store.toggleAiMode("offline"));
  BIND.btnAssisted.addEventListener("click", () => store.toggleAiMode("assisted"));
  BIND.btnReset.addEventListener("click", () => {
    draftNote = "";
    store.resetActiveLoan();
  });

  BIND.btnMobDrawer.addEventListener("click", () => {
    const open = BIND.inspector.classList.toggle("open");
    BIND.btnMobDrawer.setAttribute("aria-expanded", open ? "true" : "false");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && BIND.inspector.classList.contains("open")) {
      BIND.inspector.classList.remove("open");
      BIND.btnMobDrawer.setAttribute("aria-expanded", "false");
      BIND.btnMobDrawer.focus();
    }
  });

  BIND.stage.addEventListener("click", (e) => {
    const sl = e.target.closest("[data-select-loan]");
    if (sl) return store.selectLoan(sl.dataset.selectLoan);
    const jump = e.target.closest("[data-jump]");
    if (jump) {
      if (jump.dataset.openDoc === "1") store.setComplianceDocMode(true);
      return store.setView(jump.dataset.jump);
    }
    const line = e.target.closest("[data-line]");
    if (line) return store.selectLine(line.dataset.line);
    const party = e.target.closest("[data-party]");
    if (party) return store.selectParty(party.dataset.party);
    if (e.target.id === "btn-mode-table") return store.setComplianceDocMode(false);
    if (e.target.id === "btn-mode-parchment") return store.setComplianceDocMode(true);
    if (e.target.id === "btn-toggle-title") return store.toggleTitleReceipt();
    if (e.target.id === "btn-approve") return store.recordHumanDecision("APPROVED_FOR_REDISCLOSURE");
    if (e.target.id === "btn-return") return store.recordHumanDecision("RETURNED_FOR_REVISION");
    if (e.target.id === "btn-mark-stale") return store.markApprovalStale();
    if (e.target.id === "btn-stage-srv") return store.stageServicingDraft();
  });

  BIND.stage.addEventListener("change", (e) => {
    if (e.target.id === "attest-check") store.setAttestation(e.target.checked);
  });
  BIND.stage.addEventListener("input", (e) => {
    if (e.target.id === "draft-note-input") draftNote = e.target.value;
    if (e.target.id === "officer-note-input") store.setOfficerNote(e.target.value);
    if (e.target.id === "srv-draft-area") store.updateServicingDraft(e.target.value);
  });
  BIND.stage.addEventListener("submit", (e) => {
    if (e.target.id === "draft-form") {
      e.preventDefault();
      store.draftProposalRevision(draftNote);
      draftNote = "";
    }
  });

  window.addEventListener("resize", () => {
    if (latestSnap && latestSnap.activeView === "orchestration") {
      R.syncDependencyConnectors(document.getElementById("dep-canvas"), document.getElementById("dep-conduits"), latestSnap.loan);
    }
  });

  store.subscribe(render);
})();
