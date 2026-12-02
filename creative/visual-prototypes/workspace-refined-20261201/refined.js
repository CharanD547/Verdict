(function () {
  "use strict";

  const store = window.RefinedClosingControl.createRefinedStore();
  const fmt = window.RefinedClosingControl.formatUsd;
  const stageEl = document.getElementById("stage-main");
  const inspectorEl = document.getElementById("inspector-pane");
  const loanSelect = document.getElementById("loan-select");
  const liveEl = document.getElementById("live-region");
  const mobBtn = document.getElementById("btn-mob-inspector");
  const navTabs = Array.from(document.querySelectorAll(".nav-tab"));

  let draftNote = "";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderInspector(snap) {
    const loan = snap.loan;
    const approved = loan.approval.status === "APPROVED_FOR_REDISCLOSURE";
    inspectorEl.innerHTML = `
      <div class="ins-block">
        <span class="ins-k mono">Active File · ${esc(loan.id)}</span>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-family:'HostGrotesk',sans-serif;font-size:17px;">${esc(loan.id)}</strong>
          <span class="status-pill ${esc(loan.stageStatus)} mono">${esc(loan.stageStatus)}</span>
        </div>
        <p style="font-size:12.5px;color:var(--muted);">${esc(loan.exceptionHeadline)}</p>
      </div>

      <div class="ins-block">
        <span class="ins-k mono">Committed vs Proposed (v${loan.proposed.version})</span>
        ${window.RefinedDiagrams.renderLoanToleranceSvg(loan)}
        <div class="ins-kv mono"><span>Committed Cure</span><span>${fmt(loan.committed.lenderCure)}</span></div>
        <div class="ins-kv mono"><span>Proposed Cure</span><span>${fmt(loan.proposed.totalCure)}</span></div>
        <div class="ins-kv mono"><span>Separate FC Understatement</span><span>${fmt(loan.proposed.financeChargeUnderstatement)}</span></div>
        <div class="ins-kv mono"><span>Committed → Proposed APR</span><span>${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%</span></div>
      </div>

      <div class="ins-block">
        <span class="ins-k mono">Automation &amp; Human Gate</span>
        <div class="ins-kv mono"><span>Scope (${esc(loan.id)})</span><span>${loan.aiMode === "offline" ? "OFFLINE AUTOMATION" : "AI-ASSISTED (NO MODEL)"}</span></div>
        <div class="ins-kv mono"><span>Human Approval</span><span>${approved ? "APPROVED (SYNTHETIC)" : esc(loan.approval.status.replace(/_/g, " "))}</span></div>
        <div class="ins-kv mono"><span>Funding Execution</span><span>NEVER AVAILABLE</span></div>
      </div>
    `;
  }

  function renderDashboard(snap) {
    const p = snap.portfolio;
    const loan = snap.loan;

    const rows = p.loans
      .map(
        (item) => `
        <button type="button" class="loan-row ${item.id === snap.selectedLoanId ? "selected" : ""}" data-select-loan="${esc(item.id)}">
          <div>
            <div class="loan-row-title">
              <span>${esc(item.label)}</span>
              <span class="status-pill ${esc(item.stageStatus)} mono">${esc(item.stageStatus)}</span>
            </div>
            <div class="loan-row-sub">${esc(item.exceptionHeadline)}</div>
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
          <p class="ed-kicker mono">01 · Synthetic Portfolio &amp; Exception Queue</p>
          <h1>Portfolio <em>Control</em></h1>
        </div>
        <p class="ed-deck">Select any synthetic loan below to inspect committed vs. proposed values, upstream dependencies, and separate human sign-off. No hardcoded single-case totals.</p>
      </div>

      <div class="portfolio-grid">
        <div class="portfolio-strip">
          <div class="metric-cell"><span class="mono">Synthetic Files</span><strong class="mono">${p.total}</strong></div>
          <div class="metric-cell"><span class="mono">Held (Cure / Gate)</span><strong class="mono" style="color:var(--red-ink);">${p.heldCount}</strong></div>
          <div class="metric-cell"><span class="mono">Collecting Evidence</span><strong class="mono" style="color:#c7dcf0;">${p.collectingCount}</strong></div>
          <div class="metric-cell"><span class="mono">Review-Ready / Signed</span><strong class="mono" style="color:#bce6ce;">${p.reviewReadyCount + p.approvedCount}</strong></div>
        </div>

        <section aria-label="Prioritized synthetic loan exceptions">
          <p class="ins-k mono" style="margin-bottom:8px;">Prioritized Exception Queue (Click to Switch Active Loan)</p>
          <div class="loan-queue">${rows}</div>
        </section>

        <section class="compare-pair" aria-label="Selected loan committed versus proposed snapshot">
          <div class="cp-box">
            <span class="cp-label mono">${esc(loan.id)} · Committed Baseline</span>
            <div class="cp-val mono">${fmt(loan.committed.lenderCure)} cure</div>
            <p class="mono" style="font-size:12px;color:var(--muted);">Committed APR ${loan.committed.apr.toFixed(4)}% · Status: CURRENT</p>
          </div>
          <div class="cp-box proposed">
            <span class="cp-label mono">${esc(loan.id)} · Proposed Draft v${loan.proposed.version}</span>
            <div class="cp-val mono" style="color:${loan.proposed.totalCure > 0 ? "var(--red-ink)" : "var(--ink)"};">${fmt(loan.proposed.totalCure)} cure</div>
            <p class="mono" style="font-size:12px;color:var(--muted);">Proposed APR ${loan.proposed.apr.toFixed(4)}% (${esc(loan.proposed.aprDelta)}) · FC ${fmt(loan.proposed.financeChargeUnderstatement)}</p>
          </div>
        </section>

        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button type="button" class="btn-ref mono" data-jump="compliance">Inspect ${esc(loan.id)} Compliance Ledger →</button>
          <button type="button" class="btn-ref mono" data-jump="orchestration">Inspect Party Dependencies →</button>
          <button type="button" class="btn-ref mono" data-jump="proposal">Review Proposal v${loan.proposed.version} &amp; Gate →</button>
        </div>
      </div>
    `;
  }

  function renderCompliance(snap) {
    const loan = snap.loan;
    const sel = loan.lines.find((l) => l.id === snap.selectedLineId) || loan.lines[0];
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
          <p class="ed-kicker mono">02 · ${esc(loan.id)} Committed vs. Proposed Ledger</p>
          <h1>Compliance <em>Ledger</em></h1>
        </div>
        <p class="ed-deck">${esc(loan.exceptionHeadline)}</p>
      </div>

      <table class="ledger-table">
        <thead>
          <tr><th>Fee Line</th><th>Bucket</th><th class="num">Committed</th><th class="num">Proposed</th><th class="num">Cure</th><th>Status</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="detail-panel">
        <strong class="mono" style="color:var(--brass);font-size:12px;">LINE ${esc(sel.code)} · ${esc(sel.name.toUpperCase())}</strong>
        <p style="font-size:13px;">${esc(sel.note)}</p>
        <p class="mono" style="font-size:12px;color:var(--muted);">APR: ${loan.committed.apr.toFixed(4)}% committed → ${loan.proposed.apr.toFixed(4)}% proposed (${esc(loan.proposed.aprDelta)} vs ${esc(loan.proposed.aprThreshold)}) · Separate FC Understatement: ${fmt(loan.proposed.financeChargeUnderstatement)}</p>
      </div>
    `;
  }

  function renderOrchestration(snap) {
    const loan = snap.loan;
    const party = loan.parties.find((p) => p.id === snap.selectedPartyId) || loan.parties[3];
    const nodes = loan.parties
      .map(
        (p) => `
        <button type="button" class="dep-node ${p.id === party.id ? "selected" : ""}" data-party="${esc(p.id)}" aria-pressed="${p.id === party.id ? "true" : "false"}">
          <span class="dep-node-top mono"><span>${esc(p.index)}</span><span class="status-pill ${esc(p.state)}">${esc(p.state)}</span></span>
          <span class="dep-node-name">${esc(p.name)}</span>
          <span class="dep-node-role">${esc(p.role)}</span>
        </button>`
      )
      .join("");

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">03 · ${esc(loan.id)} Participant Dependency Map</p>
          <h1>Closing <em>Dependencies</em></h1>
        </div>
        <p class="ed-deck">Upstream parties converge on the deterministic Compliance Arbiter and separate Human Authority. Funding remains permanently unavailable.</p>
      </div>

      <div class="dep-stage">
        <div class="dep-canvas">
          ${window.RefinedDiagrams.renderDependencyConduitsSvg(loan)}
          ${nodes}
        </div>
      </div>

      <div class="detail-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>${esc(party.index)} · ${esc(party.name)}</strong>
          <span class="status-pill ${esc(party.state)} mono">${esc(party.state)}</span>
        </div>
        <p class="mono" style="font-size:12px;color:var(--muted);">Artifact: ${esc(party.artifact)}</p>
        ${party.id === "title"
          ? `<div><button type="button" class="btn-ref mono" id="btn-toggle-title">${party.state === "COLLECTING" ? "Verify Title Receipt (Synthetic Sandbox)" : "Revert Title to Collecting"}</button></div>`
          : ""}
      </div>
    `;
  }

  function renderProposal(snap) {
    const loan = snap.loan;
    const approved = loan.approval.status === "APPROVED_FOR_REDISCLOSURE";
    const vers = loan.proposals
      .slice()
      .reverse()
      .map(
        (v) => `
        <div class="detail-panel" style="margin-top:0;border-color:${v.status === "ACTIVE DRAFT" ? "var(--brass)" : "var(--hair)"};">
          <div class="mono" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;">
            <strong>PROPOSAL v${v.version} · ${esc(v.status)}</strong>
            <span>Cure ${fmt(v.cure)} · FC ${fmt(v.fc)} · APR ${esc(v.apr)}</span>
          </div>
          <p style="font-size:13px;color:var(--muted);">${esc(v.summary)}</p>
          <span class="mono" style="font-size:11px;color:var(--brass);">${esc(v.author)}</span>
        </div>`
      )
      .join("");

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">04 · ${esc(loan.id)} Versioned Proposal &amp; Human Gate</p>
          <h1>Proposal <em>v${loan.proposed.version}</em> &amp; Sign-Off</h1>
        </div>
        <p class="ed-deck">Proposals never self-approve. Mode for ${esc(loan.id)}: <strong>${loan.aiMode === "offline" ? "Offline Automation (Deterministic)" : "AI-Assisted (Synthetic Only · No Model Invoked)"}</strong>.</p>
      </div>

      <div style="display:grid;gap:10px;">${vers}</div>

      <form id="draft-form" class="detail-panel" style="gap:10px;">
        <strong class="mono" style="font-size:12px;color:var(--brass);">CREATE DRAFT REVISION v${loan.proposed.version + 1} (REMAINS UNAPPROVED)</strong>
        <input type="text" class="ref-input" id="draft-note-input" value="${esc(draftNote)}" placeholder="Optional revision note for Proposal v${loan.proposed.version + 1}" aria-label="Revision note">
        <div><button type="submit" class="btn-ref mono">Save Synthetic Draft v${loan.proposed.version + 1}</button></div>
      </form>

      <section class="gate-card ${approved ? "approved" : ""}" aria-label="Separate Human Approval Gate">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong class="mono">HUMAN APPROVAL GATE · ${esc(loan.id)} v${loan.proposed.version} (SYNTHETIC)</strong>
          <span class="status-pill ${approved ? "APPROVED" : "HELD"} mono">${esc(loan.approval.status.replace(/_/g, " "))}</span>
        </div>
        <label style="display:flex;gap:10px;align-items:flex-start;font-size:13px;cursor:pointer;">
          <input type="checkbox" id="attest-check" ${loan.approval.attestationChecked ? "checked" : ""} style="width:18px;height:18px;margin-top:2px;">
          <span>I confirm I reviewed ${esc(loan.id)}'s committed vs. proposed values (cure ${fmt(loan.proposed.totalCure)}, separate FC ${fmt(loan.proposed.financeChargeUnderstatement)}, APR ${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%). This synthetic sign-off does not release funds; Funding remains NEVER AVAILABLE.</span>
        </label>
        <input type="text" class="ref-input" id="officer-note-input" value="${esc(loan.approval.officerNote)}" placeholder="Officer audit note" aria-label="Officer audit note">
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button type="button" class="btn-ref mono" id="btn-approve" ${loan.approval.attestationChecked ? "" : "disabled"}>Record Synthetic Human Approval</button>
          <button type="button" class="btn-ref danger mono" id="btn-return" ${loan.approval.attestationChecked ? "" : "disabled"}>Return for Revision</button>
        </div>
      </section>
    `;
  }

  function renderAudit(snap) {
    const loan = snap.loan;
    const events = loan.audit
      .map(
        (ev) => `
        <div class="detail-panel" style="margin-top:0;">
          <div class="mono" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--brass);">
            <strong>${esc(ev.seq)} · ${esc(ev.kind)} · ${esc(ev.lineage)}</strong>
            <span style="color:var(--muted);">${esc(ev.time)} · ${esc(ev.actor)}</span>
          </div>
          <p style="font-size:13px;">${esc(ev.summary)}</p>
        </div>`
      )
      .join("");

    return `
      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">05 · ${esc(loan.id)} Audit Lineage &amp; Visual Evidence</p>
          <h1>Evidence <em>&amp;</em> Audit</h1>
        </div>
        <p class="ed-deck">Every state transition, proposal revision, and synthetic officer disposition is linked to its artifact lineage.</p>
      </div>

      <div class="audit-split-wrap">
        <div style="display:grid;gap:10px;">${events}</div>
        <div class="detail-panel" style="margin-top:0;">
          <strong class="mono" style="font-size:11.5px;color:var(--brass);">REGRESSION FIXTURE &amp; RENDER PLATE</strong>
          <img class="proof-img" src="../../assets/document-settled.png" alt="Existing Closing Disclosure render plate showing Box A $495.00 breach and $615.00 total cure" width="720" height="450">
          <p style="font-size:12.5px;color:var(--muted);">${esc(loan.regressionNote)}</p>
        </div>
      </div>
    `;
  }

  function renderServicingConcept(snap) {
    const srv = snap.servicing;
    const c = srv.cases[srv.selectedCaseId];
    const buttons = Object.values(srv.cases)
      .map(
        (item) => `
        <button type="button" class="btn-ref mono" data-srv-case="${esc(item.id)}" style="${item.id === c.id ? "background:var(--brass);color:#0a0c0e;" : ""}">${esc(item.id)} · ${esc(item.triggerKind)}</button>`
      )
      .join("");

    const reasons = c.queueReasons.map((r) => `<li>${esc(r)}</li>`).join("");

    return `
      <div class="concept-banner mono">
        <strong>${esc(srv.conceptBanner)}</strong><br>
        Zero risk scores · Zero employer/job-category profiling · Zero demographic proxies · Zero scraping or PII · No real messages sent · No changes to credit terms or servicing decisions.
      </div>

      <div class="editorial-head">
        <div>
          <p class="ed-kicker mono">Optional UX Hypothesis · Proactive Hardship Assistance</p>
          <h1>Servicing <em>Concept</em></h1>
        </div>
        <p class="ed-deck">Isolated exploration of borrower-initiated assistance outreach with transparent queue reasons and mandatory human review.</p>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">${buttons}</div>

      <div class="concept-grid">
        <div class="concept-box">
          <span class="ins-k mono">Synthetic Borrower-Reported Context</span>
          <strong>${esc(c.label)}</strong>
          <div class="ins-kv mono"><span>Payment Schedule</span><span>${esc(c.schedule)}</span></div>
          <div class="ins-kv mono"><span>Authorized Contact Preference</span><span>${esc(c.contactPreference)}</span></div>
        </div>

        <div class="concept-box">
          <span class="ins-k mono">Transparent Assistance Queue Reasons</span>
          <ul style="padding-left:18px;font-size:13px;color:var(--muted);display:grid;gap:4px;">${reasons}</ul>
        </div>

        <div class="concept-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="ins-k mono">Human-Reviewed Outreach Draft (Synthetic)</span>
            <span class="status-pill ${c.stagedByHuman ? "REVIEW-READY" : "COLLECTING"} mono">${esc(c.reviewStatus)}</span>
          </div>
          <textarea id="srv-draft-area" class="ref-textarea" rows="6" aria-label="Human-reviewed synthetic outreach draft">${esc(c.draftMessage)}</textarea>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <button type="button" class="btn-ref mono" id="btn-stage-srv">Stage Synthetic Draft for Human Review (Not Sent)</button>
            <span class="mono" style="font-size:11px;color:var(--muted);">No external transmission · Credit terms unchanged</span>
          </div>
        </div>
      </div>
    `;
  }

  function render(snap) {
    // Sync loan selector dropdown
    loanSelect.innerHTML = snap.portfolio.loans
      .map((l) => `<option value="${esc(l.id)}" ${l.id === snap.selectedLoanId ? "selected" : ""}>${esc(l.id)} · ${esc(l.stageStatus)} · Cure ${fmt(l.proposed.totalCure)}</option>`)
      .join("");

    document.getElementById("btn-mode-offline").classList.toggle("active", snap.loan.aiMode === "offline");
    document.getElementById("btn-mode-assisted").classList.toggle("active", snap.loan.aiMode === "assisted");
    liveEl.textContent = snap.lastAnnouncement;

    navTabs.forEach((tab) => {
      const act = tab.dataset.view === snap.activeView;
      tab.classList.toggle("active", act);
      tab.setAttribute("aria-selected", act ? "true" : "false");
      if (act) stageEl.setAttribute("aria-labelledby", tab.id);
    });

    renderInspector(snap);

    if (snap.activeView === "dashboard") stageEl.innerHTML = renderDashboard(snap);
    else if (snap.activeView === "compliance") stageEl.innerHTML = renderCompliance(snap);
    else if (snap.activeView === "orchestration") stageEl.innerHTML = renderOrchestration(snap);
    else if (snap.activeView === "proposal") stageEl.innerHTML = renderProposal(snap);
    else if (snap.activeView === "audit") stageEl.innerHTML = renderAudit(snap);
    else stageEl.innerHTML = renderServicingConcept(snap);
  }

  // Event bindings
  navTabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => store.setView(tab.dataset.view));
    tab.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? idx + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? idx - 1 : null;
      if (d !== null) {
        e.preventDefault();
        const t = navTabs[(d + navTabs.length) % navTabs.length];
        t.focus();
        store.setView(t.dataset.view);
      }
    });
  });

  loanSelect.addEventListener("change", (e) => store.selectLoan(e.target.value));
  document.getElementById("btn-mode-offline").addEventListener("click", () => store.toggleAiMode("offline"));
  document.getElementById("btn-mode-assisted").addEventListener("click", () => store.toggleAiMode("assisted"));
  document.getElementById("btn-reset-all").addEventListener("click", () => {
    draftNote = "";
    store.resetAll();
  });

  mobBtn.addEventListener("click", () => {
    const open = inspectorEl.classList.toggle("open");
    mobBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && inspectorEl.classList.contains("open")) {
      inspectorEl.classList.remove("open");
      mobBtn.setAttribute("aria-expanded", "false");
      mobBtn.focus();
    }
  });

  stageEl.addEventListener("click", (e) => {
    const sl = e.target.closest("[data-select-loan]");
    if (sl) return store.selectLoan(sl.dataset.selectLoan);
    const jump = e.target.closest("[data-jump]");
    if (jump) return store.setView(jump.dataset.jump);
    const line = e.target.closest("[data-line]");
    if (line) return store.selectLine(line.dataset.line);
    const party = e.target.closest("[data-party]");
    if (party) return store.selectParty(party.dataset.party);
    const srvCase = e.target.closest("[data-srv-case]");
    if (srvCase) return store.selectServicingCase(srvCase.dataset.srvCase);
    if (e.target.id === "btn-toggle-title") return store.toggleTitleReceipt();
    if (e.target.id === "btn-approve") return store.recordHumanDecision("APPROVED_FOR_REDISCLOSURE");
    if (e.target.id === "btn-return") return store.recordHumanDecision("RETURNED_FOR_REVISION");
    if (e.target.id === "btn-stage-srv") return store.stageServicingDraft();
  });

  stageEl.addEventListener("change", (e) => {
    if (e.target.id === "attest-check") store.setAttestation(e.target.checked);
  });
  stageEl.addEventListener("input", (e) => {
    if (e.target.id === "draft-note-input") draftNote = e.target.value;
    if (e.target.id === "officer-note-input") store.setOfficerNote(e.target.value);
    if (e.target.id === "srv-draft-area") store.updateServicingDraft(e.target.value);
  });
  stageEl.addEventListener("submit", (e) => {
    if (e.target.id === "draft-form") {
      e.preventDefault();
      store.draftProposalRevision(draftNote);
      draftNote = "";
    }
  });

  store.subscribe(render);
})();
