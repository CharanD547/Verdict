(function () {
  "use strict";

  const store = window.ClosingControl.createClosingStore("dashboard");
  const fmt = window.ClosingControl.formatUsd;
  const stage = document.getElementById("console-stage");
  const calBay = document.getElementById("calibration-bay");
  const countersEl = document.getElementById("rail-counters");
  const liveStatus = document.getElementById("live-status");
  const tabHint = document.getElementById("tab-prop-hint");
  const mobCalBtn = document.getElementById("mob-cal-toggle");
  const tabButtons = Array.from(document.querySelectorAll(".station-tab"));

  let draftNoteValue = "";

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderCounters(snap) {
    countersEl.innerHTML = `
      <span class="cnt-chip collecting">COLLECTING: ${snap.counts.COLLECTING}</span>
      <span class="cnt-chip held">HELD: ${snap.counts.HELD}</span>
      <span class="cnt-chip ready">READY: ${snap.counts.READY}</span>
      <span class="cnt-chip">FUNDING: NEVER AVAILABLE</span>
    `;
  }

  function renderCalibration(snap) {
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
    calBay.innerHTML = `
      <div class="cal-block">
        <span class="cal-label mono">Specimen M-495 · Cure Boundary</span>
        <div class="cal-big mono ${approved ? '' : 'red'}">${fmt(snap.compliance.totalCure)}</div>
        <p class="cal-note">${approved ? "Approved for re-disclosure preparation; cure credit scheduled." : "Total lender cure HELD pending human authorization."}</p>
        <div class="cal-kv mono"><span>Box A zero-tol breach</span><span>+${fmt(snap.compliance.boxABreach)}</span></div>
        <div class="cal-kv mono"><span>10% bucket excess</span><span>+${fmt(snap.compliance.tenPctExcess)}</span></div>
      </div>

      <div class="cal-block">
        <span class="cal-label mono">Separate Disclosure Finding</span>
        <div class="cal-kv mono"><span>FC understatement</span><span>${fmt(snap.compliance.financeChargeUnderstatement)}</span></div>
        <div class="cal-kv mono"><span>APR shift</span><span>${snap.compliance.aprInitial.toFixed(4)}% → ${snap.compliance.aprCorrected.toFixed(4)}%</span></div>
        <p class="cal-note">Separate from $615.00 cure; not double-counted.</p>
      </div>

      <div class="cal-block">
        <span class="cal-label mono">Proposal &amp; Human Gate</span>
        <div class="cal-kv mono"><span>Active draft</span><span>Proposal v${snap.proposalVersion}</span></div>
        <div class="cal-kv mono"><span>Human approval</span><span>${esc(snap.approval.status.replace(/_/g, " "))}</span></div>
        <div class="cal-kv mono"><span>Loan scope M-495</span><span>${snap.aiMode === "offline" ? "OFFLINE" : "AI ASSISTED"}</span></div>
      </div>

      <div class="cal-block">
        <span class="cal-label mono">Funding Execution</span>
        <span class="state-tag UNAVAILABLE mono">NEVER AVAILABLE</span>
        <p class="cal-note">${esc(snap.fundingRule)}</p>
      </div>
    `;
  }

  function renderDashboard(snap) {
    const actionsHtml = snap.nextActions
      .map(
        (a) => `
        <button type="button" class="action-row" data-jump-view="${esc(a.view)}">
          <span class="act-idx mono">${esc(a.priority)}</span>
          <span>
            <span class="act-title">${esc(a.title)}</span>
            <span class="act-detail">${esc(a.detail)}</span>
          </span>
          <span class="state-tag ${esc(a.state)} mono">${esc(a.state)}</span>
        </button>`
      )
      .join("");

    return `
      <div class="stage-head">
        <div>
          <p class="stage-kicker mono">01 / Instrument Overview · ${esc(snap.snapshotBanner)}</p>
          <h1>Closing Control Telemetry</h1>
        </div>
        <p class="stage-sub">Fresh-session action queue derived deterministically from Specimen M-495. Zero fabricated KPIs or velocity charts.</p>
      </div>
      <div class="dash-grid">
        <div class="dial-frame">${window.ClosingDiagrams.renderConsoleDialSvg(snap)}</div>
        <div>
          <p class="cal-label mono" style="margin-bottom:8px;">Deterministic Next Actions</p>
          <div class="action-stack">${actionsHtml}</div>
        </div>
      </div>
    `;
  }

  function renderCompliance(snap) {
    const selectedLine = snap.compliance.lines.find((l) => l.id === snap.selectedLineId) || snap.compliance.lines[2];
    const rows = snap.compliance.lines
      .map(
        (l) => `
        <tr class="${l.id === selectedLine.id ? "is-selected" : ""}">
          <td><button type="button" class="row-btn" data-line="${esc(l.id)}"><span class="mono">${esc(l.code)}</span> ${esc(l.label)}</button></td>
          <td>${esc(l.bucket)}</td>
          <td class="num mono">${fmt(l.initial)}</td>
          <td class="num mono">${fmt(l.final)}</td>
          <td class="num mono">${l.excess > 0 ? "+" + fmt(l.excess) : "$0.00"}</td>
          <td><span class="state-tag ${esc(l.state)} mono">${esc(l.state)}</span></td>
        </tr>`
      )
      .join("");

    return `
      <div class="stage-head">
        <div>
          <p class="stage-kicker mono">02 / TRID Tolerance &amp; APR Ledger</p>
          <h1>Loan Compliance Breakdown</h1>
        </div>
        <p class="stage-sub">Box A zero-tolerance ($495.00) + 10% bucket excess ($120.00) = $615.00 cure held. Separate $495.00 Finance Charge understatement drives APR 7.1163% → 7.1288%.</p>
      </div>
      <table class="ledger-table">
        <thead>
          <tr>
            <th>Fee Line</th>
            <th>Bucket</th>
            <th class="num">Initial LE</th>
            <th class="num">Final CD</th>
            <th class="num">Cure Due</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="detail-strip">
        <h2 class="mono">LINE ${esc(selectedLine.code)} · ${esc(selectedLine.label.toUpperCase())}</h2>
        <p>${esc(selectedLine.note)}</p>
        <div class="cal-kv mono"><span>APR Reconciliation</span><span>${snap.compliance.aprInitial.toFixed(4)}% → ${snap.compliance.aprCorrected.toFixed(4)}% (${esc(snap.compliance.aprDeltaText)} vs ${esc(snap.compliance.aprThresholdText)})</span></div>
        <div class="cal-kv mono"><span>Separate Finance Charge Understatement</span><span>${fmt(snap.compliance.financeChargeUnderstatement)} (not added to $615.00 cure)</span></div>
      </div>
    `;
  }

  function renderOrchestration(snap) {
    const rows = snap.parties
      .map((p) => {
        const isTitle = p.id === "title";
        return `
          <div class="party-row ${p.id === snap.selectedPartyId ? "selected" : ""}">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="mono" style="color:var(--brass);font-size:11px;">${esc(p.index)}</span>
                <strong>${esc(p.name)}</strong>
                <span class="state-tag ${esc(p.state)} mono">${esc(p.state)}</span>
              </div>
              <div class="party-meta">${esc(p.role)} — <span class="mono">${esc(p.artifact)}</span></div>
              <div class="party-meta">${esc(p.detail)}</div>
            </div>
            <div>
              ${isTitle
                ? `<button type="button" class="btn-console mono" id="toggle-title-btn">${p.state === "COLLECTING" ? "Mark Receipt Verified" : "Revert to Collecting"}</button>`
                : `<button type="button" class="btn-console mono" data-select-party="${esc(p.id)}">Inspect</button>`}
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="stage-head">
        <div>
          <p class="stage-kicker mono">03 / Multi-Party Dependency Queue</p>
          <h1>Orchestration &amp; Readiness</h1>
        </div>
        <p class="stage-sub">Explicitly distinguishes COLLECTING, HELD, READY, and permanently UNAVAILABLE funding. No opaque agent traces.</p>
      </div>
      <div class="party-rail-list">${rows}</div>
    `;
  }

  function renderProposal(snap) {
    const versions = snap.proposals
      .slice()
      .reverse()
      .map(
        (v) => `
        <div class="ver-item ${v.status === "ACTIVE DRAFT" ? "active" : ""}">
          <div class="ver-top mono">
            <strong>PROPOSAL v${v.version} · ${esc(v.status)}</strong>
            <span>Cure ${fmt(v.cure)} · FC ${fmt(v.fc)} · APR ${esc(v.apr)}</span>
          </div>
          <p style="font-size:12.5px;color:var(--muted);">${esc(v.summary)}</p>
          <span class="mono" style="font-size:10.5px;color:var(--brass);">${esc(v.author)}</span>
        </div>`
      )
      .join("");

    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
    return `
      <div class="stage-head">
        <div>
          <p class="stage-kicker mono">04 / Versioned Proposal vs Separate Human Gate</p>
          <h1>Proposal v${snap.proposalVersion} &amp; Authorization</h1>
        </div>
        <p class="stage-sub">Drafting or revising a proposal never grants human approval. Loan M-495 is currently in <strong>${snap.aiMode === "offline" ? "Offline Deterministic" : "AI-Assisted Draft"}</strong> mode.</p>
      </div>
      <div class="proposal-grid">
        <div class="version-list">${versions}</div>

        <form class="detail-strip" id="draft-form">
          <h2 class="mono">Draft New Proposal Revision (v${snap.proposalVersion + 1})</h2>
          <input type="text" class="field-input" id="draft-note-input" value="${esc(draftNoteValue)}" placeholder="Optional revision note (e.g., confirmed CD credit line item)" aria-label="Proposal revision note">
          <div>
            <button type="submit" class="btn-console mono">Save Draft v${snap.proposalVersion + 1} (Remains Unapproved)</button>
          </div>
        </form>

        <section class="gate-box ${approved ? "approved" : ""}" aria-label="Separate Human Approval Gate">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong class="mono">HUMAN APPROVAL GATE · PROPOSAL v${snap.proposalVersion}</strong>
            <span class="state-tag ${approved ? "READY" : "HELD"} mono">${esc(snap.approval.status.replace(/_/g, " "))}</span>
          </div>
          <label class="attest-label">
            <input type="checkbox" id="attest-check" ${snap.approval.attestationChecked ? "checked" : ""}>
            <span>I attest that I reviewed the $615.00 lender cure ($495.00 Box A + $120.00 10% excess), separate $495.00 Finance Charge understatement, and APR 7.1163% → 7.1288%. I acknowledge Funding remains NEVER AVAILABLE.</span>
          </label>
          <input type="text" class="field-input" id="officer-note-input" value="${esc(snap.approval.officerNote)}" placeholder="Officer decision note (recorded in Audit Ledger)" aria-label="Officer decision note">
          <div class="gate-actions">
            <button type="button" class="btn-console mono" id="btn-approve" ${snap.approval.attestationChecked ? "" : "disabled"}>Record Human Approval (Re-disclosure Only)</button>
            <button type="button" class="btn-console danger mono" id="btn-return" ${snap.approval.attestationChecked ? "" : "disabled"}>Return Proposal for Revision</button>
          </div>
        </section>
      </div>
    `;
  }

  function renderAudit(snap) {
    const items = snap.audit
      .map(
        (ev) => `
        <div class="audit-item">
          <div style="display:flex;justify-content:space-between;gap:8px;" class="mono">
            <strong style="color:var(--brass);">${esc(ev.seq)} · ${esc(ev.kind)}</strong>
            <span style="color:var(--muted);">${esc(ev.time)} · ${esc(ev.actor)}</span>
          </div>
          <p>${esc(ev.summary)}</p>
        </div>`
      )
      .join("");

    return `
      <div class="stage-head">
        <div>
          <p class="stage-kicker mono">05 / Audit Ledger &amp; Study Provenance</p>
          <h1>Immutable Event Record</h1>
        </div>
        <p class="stage-sub">Includes live sandbox transitions, existing document render plate, and explicit exclusion of the older regression fixture.</p>
      </div>
      <div class="audit-split">
        <div class="audit-list">${items}</div>
        <aside class="proof-plate">
          <h2 class="mono" style="font-size:12px;color:var(--brass);">EVIDENCE &amp; REGRESSION FIXTURE</h2>
          <img src="../../../assets/document-settled.png" alt="Rendered Closing Disclosure study plate showing $495.00 Box A breach, $120.00 10% bucket excess, and $615.00 lender cure" width="720" height="450">
          <p style="font-size:12px;color:var(--muted);"><strong>Regression Fixture Note:</strong> ${esc(snap.compliance.regressionFixture)}.</p>
        </aside>
      </div>
    `;
  }

  function render(snap) {
    renderCounters(snap);
    renderCalibration(snap);
    liveStatus.textContent = snap.lastAnnouncement;
    tabHint.textContent = "v" + snap.proposalVersion + " · " + (snap.approval.status === "APPROVED_FOR_REDISCLOSURE" ? "Approved" : "Pending");

    document.getElementById("btn-ai-offline").classList.toggle("active", snap.aiMode === "offline");
    document.getElementById("btn-ai-assisted").classList.toggle("active", snap.aiMode === "assisted");

    tabButtons.forEach((btn) => {
      const isAct = btn.dataset.view === snap.activeView;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
      if (isAct) stage.setAttribute("aria-labelledby", btn.id);
    });

    if (snap.activeView === "dashboard") stage.innerHTML = renderDashboard(snap);
    else if (snap.activeView === "compliance") stage.innerHTML = renderCompliance(snap);
    else if (snap.activeView === "orchestration") stage.innerHTML = renderOrchestration(snap);
    else if (snap.activeView === "proposal") stage.innerHTML = renderProposal(snap);
    else stage.innerHTML = renderAudit(snap);
  }

  // Event wiring
  tabButtons.forEach((btn, idx) => {
    btn.addEventListener("click", () => store.setView(btn.dataset.view));
    btn.addEventListener("keydown", (e) => {
      const next = e.key === "ArrowDown" || e.key === "ArrowRight" ? idx + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? idx - 1 : null;
      if (next !== null) {
        e.preventDefault();
        const target = tabButtons[(next + tabButtons.length) % tabButtons.length];
        target.focus();
        store.setView(target.dataset.view);
      }
    });
  });

  document.getElementById("btn-ai-offline").addEventListener("click", () => store.toggleAiMode("offline"));
  document.getElementById("btn-ai-assisted").addEventListener("click", () => store.toggleAiMode("assisted"));
  document.getElementById("btn-reset").addEventListener("click", () => {
    draftNoteValue = "";
    store.resetSnapshot();
  });

  mobCalBtn.addEventListener("click", () => {
    const open = calBay.classList.toggle("open");
    mobCalBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && calBay.classList.contains("open")) {
      calBay.classList.remove("open");
      mobCalBtn.setAttribute("aria-expanded", "false");
      mobCalBtn.focus();
    }
  });

  stage.addEventListener("click", (e) => {
    const jump = e.target.closest("[data-jump-view]");
    if (jump) return store.setView(jump.dataset.jumpView);
    const lineBtn = e.target.closest("[data-line]");
    if (lineBtn) return store.selectLine(lineBtn.dataset.line);
    const partyBtn = e.target.closest("[data-select-party]");
    if (partyBtn) return store.selectParty(partyBtn.dataset.selectParty);
    if (e.target.id === "toggle-title-btn") return store.toggleTitleCollection();
    if (e.target.id === "btn-approve") return store.recordHumanDecision("APPROVED_FOR_REDISCLOSURE");
    if (e.target.id === "btn-return") return store.recordHumanDecision("RETURNED_FOR_REVISION");
  });

  stage.addEventListener("change", (e) => {
    if (e.target.id === "attest-check") store.setAttestation(e.target.checked);
  });

  stage.addEventListener("input", (e) => {
    if (e.target.id === "draft-note-input") draftNoteValue = e.target.value;
    if (e.target.id === "officer-note-input") store.setOfficerNote(e.target.value);
  });

  stage.addEventListener("submit", (e) => {
    if (e.target.id === "draft-form") {
      e.preventDefault();
      store.draftNewProposalRevision(draftNoteValue);
      draftNoteValue = "";
    }
  });

  store.subscribe(render);
})();
