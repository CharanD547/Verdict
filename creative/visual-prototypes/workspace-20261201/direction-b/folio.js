(function () {
  "use strict";

  const store = window.ClosingControl.createClosingStore("dashboard");
  const fmt = window.ClosingControl.formatUsd;
  const mainEl = document.getElementById("folio-main");
  const margEl = document.getElementById("folio-marginalia");
  const mobSum = document.getElementById("b-mob-summary");
  const liveEl = document.getElementById("b-live");
  const tabs = Array.from(document.querySelectorAll(".ch-tab"));
  let draftText = "";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderMarginalia(snap) {
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
    margEl.innerHTML = `
      <div class="marg-card">
        <div class="marg-title mono">Cure &amp; Disclosure Summary</div>
        <div class="marg-figure mono ${approved ? "ok" : ""}">${fmt(snap.compliance.totalCure)}</div>
        <div class="marg-kv mono"><span>Box A zero-tol breach</span><span>+${fmt(snap.compliance.boxABreach)}</span></div>
        <div class="marg-kv mono"><span>10% bucket excess</span><span>+${fmt(snap.compliance.tenPctExcess)}</span></div>
        <div class="marg-kv mono"><span>Separate FC understatement</span><span>${fmt(snap.compliance.financeChargeUnderstatement)}</span></div>
        <div class="marg-kv mono"><span>APR recalculation</span><span>${snap.compliance.aprInitial.toFixed(4)}% → ${snap.compliance.aprCorrected.toFixed(4)}%</span></div>
        <div class="marg-kv mono"><span>Proposal / Human Gate</span><span>v${snap.proposalVersion} · ${esc(snap.approval.status.replace(/_/g, " "))}</span></div>
        <div class="marg-kv mono"><span>Funding Execution</span><span>NEVER AVAILABLE</span></div>
      </div>

      <div class="marg-card">
        <div class="marg-title mono">Stratum &amp; Datum Section</div>
        ${window.ClosingDiagrams.renderFolioStrataSvg(snap)}
      </div>
    `;
  }

  function renderOverview(snap) {
    const actions = snap.nextActions
      .map(
        (a) => `
        <button type="button" class="folio-action" data-jump="${esc(a.view)}">
          <span class="mono" style="color:var(--brass-dark);font-weight:700;">${esc(a.priority)}</span>
          <span>
            <strong>${esc(a.title)}</strong>
            <small>${esc(a.detail)}</small>
          </span>
          <span class="stamp ${esc(a.state)} mono">${esc(a.state)}</span>
        </button>`
      )
      .join("");

    return `
      <div class="plate-head">
        <div>
          <span class="plate-num mono">Folio Plate I · Fresh-Session Control</span>
          <h1>Closing <em>Overview</em></h1>
        </div>
        <p class="plate-deck">Synthetic snapshot for Specimen M–495. Readiness counts: ${snap.counts.COLLECTING} Collecting, ${snap.counts.HELD} Held, ${snap.counts.READY} Ready, Funding Never Available.</p>
      </div>
      <div class="action-ledger">${actions}</div>
      <div class="note-box">
        <strong>Loan-Scoped Mode (${snap.aiMode === "offline" ? "Offline Deterministic" : "AI-Assisted Draft"}):</strong>
        ${snap.aiMode === "offline"
          ? "Only deterministic TRID & Reg Z rules run on M-495. Toggle AI · M-495 in the header to inspect loan-scoped draft assistance."
          : "AI narrative assistance is scoped strictly to M-495 draft explanation. Deterministic hold and funding lock remain enforced."}
      </div>
    `;
  }

  function renderLedger(snap) {
    const sel = snap.compliance.lines.find((l) => l.id === snap.selectedLineId) || snap.compliance.lines[2];
    const rows = snap.compliance.lines
      .map(
        (l) => `
        <tr class="${l.id === sel.id ? "selected" : ""}">
          <td><button type="button" class="folio-row-btn" data-line="${esc(l.id)}"><span class="mono">${esc(l.code)}</span> ${esc(l.label)}</button></td>
          <td>${esc(l.bucket)}</td>
          <td class="num mono">${fmt(l.initial)}</td>
          <td class="num mono">${fmt(l.final)}</td>
          <td class="num mono">${l.excess > 0 ? "+" + fmt(l.excess) : "$0.00"}</td>
          <td><span class="stamp ${esc(l.state)} mono">${esc(l.state)}</span></td>
        </tr>`
      )
      .join("");

    return `
      <div class="plate-head">
        <div>
          <span class="plate-num mono">Folio Plate II · TRID Tolerance &amp; APR</span>
          <h1>Compliance <em>Ledger</em></h1>
        </div>
        <p class="plate-deck">Total lender cure held: $615.00 ($495.00 Box A + $120.00 10% bucket). Separate $495.00 Finance Charge understatement shifts APR from 7.1163% to 7.1288%.</p>
      </div>
      <table class="folio-table">
        <thead>
          <tr><th>Fee Line</th><th>Bucket</th><th class="num">Initial LE</th><th class="num">Final CD</th><th class="num">Cure</th><th>State</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="note-box alert">
        <strong class="mono">LINE ${esc(sel.code)} · ${esc(sel.label)}:</strong> ${esc(sel.note)}<br>
        <span class="mono">APR 7.1163% → 7.1288% (${esc(snap.compliance.aprDeltaText)}) · Separate FC Understatement: $495.00</span>
      </div>
    `;
  }

  function renderWorkstream(snap) {
    const items = snap.parties
      .map(
        (p) => `
        <div class="folio-action" style="grid-template-columns:1fr auto;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="mono" style="color:var(--brass-dark);font-weight:700;">${esc(p.index)}</span>
              <strong>${esc(p.name)}</strong>
              <span class="stamp ${esc(p.state)} mono">${esc(p.state)}</span>
            </div>
            <small>${esc(p.role)} · <span class="mono">${esc(p.artifact)}</span></small>
            <small>${esc(p.detail)}</small>
          </div>
          <div>
            ${p.id === "title"
              ? `<button type="button" class="btn-folio secondary mono" id="b-toggle-title">${p.state === "COLLECTING" ? "Verify Receipt" : "Set Collecting"}</button>`
              : ""}
          </div>
        </div>`
      )
      .join("");

    return `
      <div class="plate-head">
        <div>
          <span class="plate-num mono">Folio Plate III · Party Dependencies</span>
          <h1>Closing <em>Workstream</em></h1>
        </div>
        <p class="plate-deck">Upstream parties distinguish Collecting vs Ready vs Held; Funding remains permanently unavailable.</p>
      </div>
      <div class="action-ledger">${items}</div>
    `;
  }

  function renderProposal(snap) {
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
    const vers = snap.proposals
      .slice()
      .reverse()
      .map(
        (v) => `
        <div class="note-box ${v.status === "ACTIVE DRAFT" ? "" : ""}" style="margin-top:0;border-left-color:${v.status === "ACTIVE DRAFT" ? "var(--ink)" : "var(--rule)"};">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;" class="mono">
            <strong>Proposal v${v.version} · ${esc(v.status)}</strong>
            <span>Cure ${fmt(v.cure)} · FC ${fmt(v.fc)} · APR ${esc(v.apr)}</span>
          </div>
          <p style="margin-top:4px;">${esc(v.summary)}</p>
        </div>`
      )
      .join("");

    return `
      <div class="plate-head">
        <div>
          <span class="plate-num mono">Folio Plate IV · Versioned Proposal vs Human Sign-Off</span>
          <h1>Proposal <em>v${snap.proposalVersion}</em> &amp; Gate</h1>
        </div>
        <p class="plate-deck">Versioned proposals never self-approve. Explicit human attestation is required below; Funding remains NEVER AVAILABLE.</p>
      </div>
      <div style="display:grid;gap:12px;">
        ${vers}
        <form id="b-draft-form" class="note-box" style="margin-top:4px;display:grid;gap:8px;">
          <strong class="mono">Create Draft Revision v${snap.proposalVersion + 1}</strong>
          <input type="text" class="folio-input" id="b-draft-input" value="${esc(draftText)}" placeholder="Draft note for revision v${snap.proposalVersion + 1}" aria-label="Draft note">
          <div><button type="submit" class="btn-folio secondary mono">Save Draft v${snap.proposalVersion + 1}</button></div>
        </form>

        <section class="note-box ${approved ? "" : "alert"}" style="margin-top:4px;display:grid;gap:10px;" aria-label="Separate Human Approval Gate">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong class="mono">SEPARATE HUMAN APPROVAL · v${snap.proposalVersion}</strong>
            <span class="stamp ${approved ? "READY" : "HELD"} mono">${esc(snap.approval.status.replace(/_/g, " "))}</span>
          </div>
          <label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;cursor:pointer;">
            <input type="checkbox" id="b-attest" ${snap.approval.attestationChecked ? "checked" : ""} style="width:18px;height:18px;margin-top:2px;">
            <span>I confirm the $615.00 cure ($495.00 + $120.00), separate $495.00 Finance Charge understatement, APR 7.1163% → 7.1288%, and that Funding stays NEVER AVAILABLE.</span>
          </label>
          <input type="text" class="folio-input" id="b-officer-note" value="${esc(snap.approval.officerNote)}" placeholder="Closing officer disposition note" aria-label="Officer disposition note">
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn-folio mono" id="b-approve" ${snap.approval.attestationChecked ? "" : "disabled"}>Approve Re-disclosure</button>
            <button type="button" class="btn-folio danger mono" id="b-return" ${snap.approval.attestationChecked ? "" : "disabled"}>Return for Revision</button>
          </div>
        </section>
      </div>
    `;
  }

  function renderAudit(snap) {
    const list = snap.audit
      .map(
        (ev) => `
        <div class="note-box" style="margin-top:0;">
          <div style="display:flex;justify-content:space-between;gap:8px;" class="mono">
            <strong>${esc(ev.seq)} · ${esc(ev.kind)}</strong>
            <span>${esc(ev.time)} · ${esc(ev.actor)}</span>
          </div>
          <p style="margin-top:4px;">${esc(ev.summary)}</p>
        </div>`
      )
      .join("");

    return `
      <div class="plate-head">
        <div>
          <span class="plate-num mono">Folio Plate V · Immutable Record &amp; Evidence</span>
          <h1>Audit <em>Dossier</em></h1>
        </div>
        <p class="plate-deck">Records all state changes, rendered Closing Disclosure plate, and separate regression fixture provenance.</p>
      </div>
      <div style="display:grid;gap:12px;">
        ${list}
        <div class="note-box alert">
          <strong>Separate Regression Fixture (Excluded from M-495 Cure):</strong> ${esc(snap.compliance.regressionFixture)}.
        </div>
        <img class="proof-thumb" src="../../../assets/document-settled.png" alt="Existing Closing Disclosure render plate showing $615.00 cure held" width="720" height="450">
      </div>
    `;
  }

  function render(snap) {
    renderMarginalia(snap);
    liveEl.textContent = snap.lastAnnouncement;
    mobSum.innerHTML = `<span>M-495 · Cure ${fmt(snap.compliance.totalCure)} (${esc(snap.approval.status === "APPROVED_FOR_REDISCLOSURE" ? "Approved" : "HELD")})</span><span>APR 7.1163→7.1288% · No Funding</span>`;

    document.getElementById("b-ai-offline").classList.toggle("active", snap.aiMode === "offline");
    document.getElementById("b-ai-assisted").classList.toggle("active", snap.aiMode === "assisted");

    tabs.forEach((t) => {
      const act = t.dataset.view === snap.activeView;
      t.classList.toggle("active", act);
      t.setAttribute("aria-selected", act ? "true" : "false");
      if (act) mainEl.setAttribute("aria-labelledby", t.id);
    });

    if (snap.activeView === "dashboard") mainEl.innerHTML = renderOverview(snap);
    else if (snap.activeView === "compliance") mainEl.innerHTML = renderLedger(snap);
    else if (snap.activeView === "orchestration") mainEl.innerHTML = renderWorkstream(snap);
    else if (snap.activeView === "proposal") mainEl.innerHTML = renderProposal(snap);
    else mainEl.innerHTML = renderAudit(snap);
  }

  tabs.forEach((t, i) => {
    t.addEventListener("click", () => store.setView(t.dataset.view));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
      if (d !== null) {
        e.preventDefault();
        const target = tabs[(d + tabs.length) % tabs.length];
        target.focus();
        store.setView(target.dataset.view);
      }
    });
  });

  document.getElementById("b-ai-offline").addEventListener("click", () => store.toggleAiMode("offline"));
  document.getElementById("b-ai-assisted").addEventListener("click", () => store.toggleAiMode("assisted"));
  document.getElementById("b-reset").addEventListener("click", () => {
    draftText = "";
    store.resetSnapshot();
  });

  mainEl.addEventListener("click", (e) => {
    const j = e.target.closest("[data-jump]");
    if (j) return store.setView(j.dataset.jump);
    const l = e.target.closest("[data-line]");
    if (l) return store.selectLine(l.dataset.line);
    if (e.target.id === "b-toggle-title") return store.toggleTitleCollection();
    if (e.target.id === "b-approve") return store.recordHumanDecision("APPROVED_FOR_REDISCLOSURE");
    if (e.target.id === "b-return") return store.recordHumanDecision("RETURNED_FOR_REVISION");
  });

  mainEl.addEventListener("change", (e) => {
    if (e.target.id === "b-attest") store.setAttestation(e.target.checked);
  });
  mainEl.addEventListener("input", (e) => {
    if (e.target.id === "b-draft-input") draftText = e.target.value;
    if (e.target.id === "b-officer-note") store.setOfficerNote(e.target.value);
  });
  mainEl.addEventListener("submit", (e) => {
    if (e.target.id === "b-draft-form") {
      e.preventDefault();
      store.draftNewProposalRevision(draftText);
      draftText = "";
    }
  });

  store.subscribe(render);
})();
