(function () {
  "use strict";

  const store = window.ClosingControl.createClosingStore("dashboard");
  const fmt = window.ClosingControl.formatUsd;
  const mapEl = document.getElementById("c-spatial-map");
  const paneEl = document.getElementById("c-view-pane");
  const insEl = document.getElementById("c-inspector");
  const liveEl = document.getElementById("c-live");
  const tabs = Array.from(document.querySelectorAll(".asm-tab"));
  let draftNote = "";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderSpatialMap(snap) {
    const nodesHtml = snap.parties
      .map((p) => {
        const sel = p.id === snap.selectedPartyId ? "selected" : "";
        return `
          <button type="button" class="sp-node ${esc(p.state)} ${sel}" data-node="${esc(p.id)}" aria-pressed="${p.id === snap.selectedPartyId ? "true" : "false"}">
            <span class="sp-top mono"><span>${esc(p.index)}</span><span class="pill ${esc(p.state)}">${esc(p.state)}</span></span>
            <span class="sp-name">${esc(p.name)}</span>
            <span class="sp-sub">${esc(p.role)}</span>
          </button>`;
      })
      .join("");

    mapEl.innerHTML = `
      <div class="spatial-head mono">
        <span>SPATIAL DEPENDENCY ASSEMBLY · CLICK OR TAB NODES TO INSPECT</span>
        <span>${snap.counts.COLLECTING} COLLECTING · ${snap.counts.HELD} HELD · ${snap.counts.READY} READY</span>
      </div>
      <div class="spatial-canvas">
        ${window.ClosingDiagrams.renderAssemblyConduitsSvg(snap)}
        ${nodesHtml}
      </div>
    `;
  }

  function renderInspector(snap) {
    const party = snap.parties.find((p) => p.id === snap.selectedPartyId) || snap.parties[3];
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
    const depNames = party.deps.length
      ? party.deps.map((id) => (snap.parties.find((x) => x.id === id) || {}).name || id).join(", ")
      : "Upstream source";

    insEl.innerHTML = `
      <div class="ins-card">
        <span class="ins-label mono">Selected Node · ${esc(party.index)}</span>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-size:17px;">${esc(party.name)}</strong>
          <span class="pill ${esc(party.state)} mono">${esc(party.state)}</span>
        </div>
        <p style="font-size:12.5px;color:var(--muted);">${esc(party.detail)}</p>
        <div class="ins-kv mono"><span>Artifact</span><span>${esc(party.artifact)}</span></div>
        <div class="ins-kv mono"><span>Depends on</span><span>${esc(depNames)}</span></div>
        ${party.id === "title"
          ? `<button type="button" class="btn-asm mono" id="c-toggle-title">${party.state === "COLLECTING" ? "Verify Title Receipt (Sandbox)" : "Revert Title to Collecting"}</button>`
          : ""}
      </div>

      <div class="ins-card">
        <span class="ins-label mono">Financial &amp; Decision Boundary</span>
        <div class="ins-big mono ${approved ? "ok" : ""}">${fmt(snap.compliance.totalCure)}</div>
        <div class="ins-kv mono"><span>Box A breach</span><span>+${fmt(snap.compliance.boxABreach)}</span></div>
        <div class="ins-kv mono"><span>10% bucket excess</span><span>+${fmt(snap.compliance.tenPctExcess)}</span></div>
        <div class="ins-kv mono"><span>Separate FC understatement</span><span>${fmt(snap.compliance.financeChargeUnderstatement)}</span></div>
        <div class="ins-kv mono"><span>APR shift</span><span>${snap.compliance.aprInitial.toFixed(4)}% → ${snap.compliance.aprCorrected.toFixed(4)}%</span></div>
        <div class="ins-kv mono"><span>Proposal / Human Gate</span><span>v${snap.proposalVersion} · ${esc(snap.approval.status.replace(/_/g, " "))}</span></div>
        <div class="ins-kv mono"><span>Loan scope M-495</span><span>${snap.aiMode === "offline" ? "OFFLINE" : "AI ASSISTED"}</span></div>
      </div>

      <div class="ins-card">
        <span class="ins-label mono">Exploded Assembly Anchor</span>
        <img class="ins-img" src="../../../v3-performance/media/section-40.webp" alt="V3 Performance exploded assembly showing 4 carriages around the compliance optical well" width="640" height="400">
        <span class="pill UNAVAILABLE mono" style="width:fit-content;">FUNDING: NEVER AVAILABLE</span>
      </div>
    `;
  }

  function renderPane(snap) {
    if (snap.activeView === "dashboard") {
      const actions = snap.nextActions
        .map(
          (a) => `
          <button type="button" class="asm-action" data-jump="${esc(a.view)}">
            <span class="mono" style="color:var(--brass);font-size:11px;">${esc(a.priority)}</span>
            <span><strong>${esc(a.title)}</strong><small>${esc(a.detail)}</small></span>
            <span class="pill ${esc(a.state)} mono">${esc(a.state)}</span>
          </button>`
        )
        .join("");

      paneEl.innerHTML = `
        <div class="pane-head">
          <div>
            <h1>Dashboard · Next Actions</h1>
            <p>Deterministic fresh-session priorities derived from M-495 assembly state.</p>
          </div>
        </div>
        <div class="asm-list">${actions}</div>
      `;
      return;
    }

    if (snap.activeView === "compliance") {
      const rows = snap.compliance.lines
        .map(
          (l) => `
          <tr class="${l.id === snap.selectedLineId ? "selected" : ""}">
            <td><button type="button" data-line="${esc(l.id)}" style="font-weight:600;text-align:left;"><span class="mono">${esc(l.code)}</span> ${esc(l.label)}</button></td>
            <td>${esc(l.bucket)}</td>
            <td class="num mono">${fmt(l.initial)}</td>
            <td class="num mono">${fmt(l.final)}</td>
            <td class="num mono">${l.excess > 0 ? "+" + fmt(l.excess) : "$0.00"}</td>
            <td><span class="pill ${esc(l.state)} mono">${esc(l.state)}</span></td>
          </tr>`
        )
        .join("");

      paneEl.innerHTML = `
        <div class="pane-head">
          <div>
            <h1>Loan Compliance · TRID &amp; APR</h1>
            <p>$615.00 cure ($495.00 + $120.00) · Separate $495.00 FC understatement · APR 7.1163% → 7.1288%</p>
          </div>
        </div>
        <table class="asm-table">
          <thead><tr><th>Fee Line</th><th>Bucket</th><th class="num">LE</th><th class="num">CD</th><th class="num">Cure</th><th>State</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
      return;
    }

    if (snap.activeView === "orchestration") {
      const items = snap.parties
        .map(
          (p) => `
          <div class="asm-action" style="grid-template-columns:1fr auto;">
            <div>
              <strong>${esc(p.index)} · ${esc(p.name)} <span class="pill ${esc(p.state)} mono">${esc(p.state)}</span></strong>
              <small>${esc(p.artifact)}</small>
            </div>
            <button type="button" class="btn-asm mono" data-node="${esc(p.id)}">Focus Node</button>
          </div>`
        )
        .join("");

      paneEl.innerHTML = `
        <div class="pane-head">
          <div>
            <h1>Orchestration · Party Dependencies</h1>
            <p>Select any node to inspect upstream blockers; Title &amp; Escrow can be toggled in the inspector.</p>
          </div>
        </div>
        <div class="asm-list">${items}</div>
      `;
      return;
    }

    if (snap.activeView === "proposal") {
      const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
      const vers = snap.proposals
        .slice()
        .reverse()
        .map(
          (v) => `
          <div style="border:1px solid var(--hair);padding:10px 12px;background:${v.status === "ACTIVE DRAFT" ? "var(--steel)" : "transparent"};">
            <div class="mono" style="display:flex;justify-content:space-between;font-size:11px;">
              <strong>PROPOSAL v${v.version} · ${esc(v.status)}</strong>
              <span>Cure ${fmt(v.cure)} · FC ${fmt(v.fc)}</span>
            </div>
            <p style="font-size:12.5px;color:var(--muted);margin-top:3px;">${esc(v.summary)}</p>
          </div>`
        )
        .join("");

      paneEl.innerHTML = `
        <div class="pane-head">
          <div>
            <h1>Proposal v${snap.proposalVersion} &amp; Human Gate</h1>
            <p>Drafting is separate from human sign-off; Funding remains NEVER AVAILABLE.</p>
          </div>
        </div>
        <div style="display:grid;gap:8px;">${vers}</div>
        <form id="c-draft-form" style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="text" class="asm-input" id="c-draft-input" value="${esc(draftNote)}" placeholder="Optional note for Proposal v${snap.proposalVersion + 1}" aria-label="Proposal revision note" style="flex:1;min-width:200px;">
          <button type="submit" class="btn-asm mono">Draft v${snap.proposalVersion + 1}</button>
        </form>
        <div style="border:1px solid ${approved ? "var(--brass)" : "var(--red)"};padding:12px;display:grid;gap:9px;background:rgba(227,72,55,0.06);">
          <div class="mono" style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
            <strong>HUMAN AUTHORIZATION GATE</strong>
            <span class="pill ${approved ? "READY" : "HELD"}">${esc(snap.approval.status.replace(/_/g, " "))}</span>
          </div>
          <label style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;cursor:pointer;">
            <input type="checkbox" id="c-attest" ${snap.approval.attestationChecked ? "checked" : ""} style="width:18px;height:18px;margin-top:2px;">
            <span>I confirm $615.00 cure ($495.00 + $120.00), separate $495.00 FC understatement, APR 7.1163% → 7.1288%, and that Funding remains NEVER AVAILABLE.</span>
          </label>
          <input type="text" class="asm-input" id="c-officer-note" value="${esc(snap.approval.officerNote)}" placeholder="Officer audit note" aria-label="Officer audit note">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn-asm mono" id="c-approve" ${snap.approval.attestationChecked ? "" : "disabled"}>Approve Re-disclosure</button>
            <button type="button" class="btn-asm danger mono" id="c-return" ${snap.approval.attestationChecked ? "" : "disabled"}>Return for Revision</button>
          </div>
        </div>
      `;
      return;
    }

    const logs = snap.audit
      .map(
        (ev) => `
        <div style="border:1px solid var(--hair);padding:9px 11px;">
          <div class="mono" style="display:flex;justify-content:space-between;font-size:11px;color:var(--brass);">
            <strong>${esc(ev.seq)} · ${esc(ev.kind)}</strong><span>${esc(ev.time)} · ${esc(ev.actor)}</span>
          </div>
          <p style="font-size:12.5px;margin-top:3px;">${esc(ev.summary)}</p>
        </div>`
      )
      .join("");

    paneEl.innerHTML = `
      <div class="pane-head">
        <div>
          <h1>Audit Ledger &amp; Provenance</h1>
          <p>Separate regression fixture: ${esc(snap.compliance.regressionFixture)}</p>
        </div>
      </div>
      <div style="display:grid;gap:8px;">${logs}</div>
    `;
  }

  function render(snap) {
    renderSpatialMap(snap);
    renderPane(snap);
    renderInspector(snap);
    liveEl.textContent = snap.lastAnnouncement;

    document.getElementById("c-ai-offline").classList.toggle("active", snap.aiMode === "offline");
    document.getElementById("c-ai-assisted").classList.toggle("active", snap.aiMode === "assisted");

    tabs.forEach((t) => {
      const act = t.dataset.view === snap.activeView;
      t.classList.toggle("active", act);
      t.setAttribute("aria-selected", act ? "true" : "false");
    });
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

  document.getElementById("c-ai-offline").addEventListener("click", () => store.toggleAiMode("offline"));
  document.getElementById("c-ai-assisted").addEventListener("click", () => store.toggleAiMode("assisted"));
  document.getElementById("c-reset").addEventListener("click", () => {
    draftNote = "";
    store.resetSnapshot();
  });

  document.getElementById("c-workspace").addEventListener("click", (e) => {
    const node = e.target.closest("[data-node]");
    if (node) return store.selectParty(node.dataset.node);
    const jump = e.target.closest("[data-jump]");
    if (jump) return store.setView(jump.dataset.jump);
    const line = e.target.closest("[data-line]");
    if (line) return store.selectLine(line.dataset.line);
    if (e.target.id === "c-toggle-title") return store.toggleTitleCollection();
    if (e.target.id === "c-approve") return store.recordHumanDecision("APPROVED_FOR_REDISCLOSURE");
    if (e.target.id === "c-return") return store.recordHumanDecision("RETURNED_FOR_REVISION");
  });

  paneEl.addEventListener("change", (e) => {
    if (e.target.id === "c-attest") store.setAttestation(e.target.checked);
  });
  paneEl.addEventListener("input", (e) => {
    if (e.target.id === "c-draft-input") draftNote = e.target.value;
    if (e.target.id === "c-officer-note") store.setOfficerNote(e.target.value);
  });
  paneEl.addEventListener("submit", (e) => {
    if (e.target.id === "c-draft-form") {
      e.preventDefault();
      store.draftNewProposalRevision(draftNote);
      draftNote = "";
    }
  });

  store.subscribe(render);
})();
