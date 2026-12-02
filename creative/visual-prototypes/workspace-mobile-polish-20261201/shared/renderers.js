/**
 * Shared state-derived renderers:
 * - Precision tolerance SVG bar with legible >=12px SVG labels
 * - Port-anchored desktop SVG dependency connectors with directional arrowheads & >=11px edge labels
 * - Warm Parchment readable Closing Disclosure inspection document
 */
(function (global) {
  "use strict";

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toneFor(stateCode) {
    switch (stateCode) {
      case "READY":
      case "CURRENT":
        return { stroke: "#c9b590", text: "#ebd9b5", bg: "#1c1810" };
      case "REVIEW-READY":
      case "APPROVED":
        return { stroke: "#88c2a3", text: "#bce6ce", bg: "#102018" };
      case "COLLECTING":
        return { stroke: "#7fa0be", text: "#c7dcf0", bg: "#111b26" };
      case "HELD":
      case "STALE_EXPIRED":
        return { stroke: "#e34837", text: "#ffb4aa", bg: "#261110" };
      default:
        return { stroke: "#5c6672", text: "#c7d0d9", bg: "#151a20" };
    }
  }

  function renderCalibrationSvg(loan) {
    const cure = loan.proposed.totalCure;
    const boxA = loan.proposed.boxABreach;
    const tenPct = loan.proposed.tenPctExcess;
    const approved = loan.approval.status === "APPROVED_FOR_REDISCLOSURE";
    const stale = loan.approval.status === "STALE_EXPIRED";
    const statusLabel = approved
      ? "APPROVED FOR RE-DISCLOSURE"
      : stale
      ? "APPROVAL STALE · RE-ATTEST"
      : loan.stageStatus === "REVIEW-READY"
      ? "REVIEW-READY · SIGN-OFF PENDING"
      : loan.stageStatus === "COLLECTING"
      ? "COLLECTING UPSTREAM EVIDENCE"
      : "ARRESTOR ENGAGED · RELEASE HELD";

    const maxV = Math.max(cure, 1);
    const wA = cure > 0 ? (boxA / maxV) * 340 : 0;
    const wB = cure > 0 ? (tenPct / maxV) * 340 : 0;
    const accent = approved ? "#88c2a3" : loan.stageStatus === "HELD" ? "#e34837" : loan.stageStatus === "COLLECTING" ? "#7fa0be" : "#c9b590";

    return `
      <svg viewBox="0 0 380 208" role="img" aria-label="${esc(loan.id)} calibration status: ${statusLabel}" class="cal-svg">
        <defs>
          <pattern id="calLock" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#5c6672" stroke-width="1.5" />
          </pattern>
        </defs>
        <rect x="2" y="2" width="376" height="204" rx="4" fill="#0d1218" stroke="#2a3644" stroke-width="1.2" />
        <circle cx="24" cy="23" r="5.5" fill="${accent}" />
        <text x="38" y="27" fill="${accent}" font-family="JBMono, monospace" font-size="12.5" font-weight="700">${statusLabel}</text>
        <line x1="18" y1="40" x2="362" y2="40" stroke="#263240" stroke-width="1" />

        <text x="20" y="61" fill="#c7c2b8" font-family="JBMono, monospace" font-size="12">COMMITTED: $0.00</text>
        <text x="360" y="61" text-anchor="end" fill="#f0ede6" font-family="JBMono, monospace" font-size="12" font-weight="700">PROPOSED v${loan.proposed.version}: $${cure.toFixed(2)}</text>

        <rect x="20" y="71" width="340" height="13" rx="2" fill="#18212b" stroke="#2c3947" stroke-width="1" />
        ${cure > 0
          ? `<rect x="20" y="71" width="${wA.toFixed(1)}" height="13" fill="#e34837" />
             <rect x="${(20 + wA).toFixed(1)}" y="71" width="${wB.toFixed(1)}" height="13" fill="#c9b590" />`
          : `<rect x="20" y="71" width="340" height="13" fill="rgba(201, 181, 144, 0.25)" />`}

        <text x="20" y="103" fill="#ffb4aa" font-family="JBMono, monospace" font-size="12">BOX A: $${boxA.toFixed(2)}</text>
        <text x="360" y="103" text-anchor="end" fill="#dfc89e" font-family="JBMono, monospace" font-size="12">10% EXCESS: $${tenPct.toFixed(2)}</text>

        <text x="20" y="126" fill="#c7dcf0" font-family="JBMono, monospace" font-size="12">SEP. FC UNDERSTATEMENT: $${loan.proposed.financeChargeUnderstatement.toFixed(2)}</text>
        <text x="20" y="145" fill="#d7e6f5" font-family="JBMono, monospace" font-size="12">APR SHIFT: ${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%</text>

        <rect x="20" y="162" width="340" height="28" rx="2" fill="url(#calLock)" stroke="#687482" stroke-width="1" />
        <text x="190" y="180" text-anchor="middle" fill="#f0ede6" font-family="JBMono, monospace" font-size="12" font-weight="700">FUNDING: NEVER AVAILABLE</text>
      </svg>
    `;
  }

  function syncDependencyConnectors(canvasEl, svgEl, loan) {
    if (!canvasEl || !svgEl) return;
    if (window.innerWidth <= 720) {
      svgEl.innerHTML = "";
      return;
    }

    const cr = canvasEl.getBoundingClientRect();
    if (cr.width < 100 || cr.height < 100) return;

    svgEl.setAttribute("viewBox", `0 0 ${cr.width.toFixed(1)} ${cr.height.toFixed(1)}`);

    function port(partyId, side) {
      const node = canvasEl.querySelector(`[data-party="${partyId}"]`);
      if (!node) return null;
      const nr = node.getBoundingClientRect();
      const x = side === "left" ? nr.left - cr.left : side === "right" ? nr.right - cr.left : nr.left - cr.left + nr.width * 0.5;
      const y = side === "top" ? nr.top - cr.top : side === "bottom" ? nr.bottom - cr.top : nr.top - cr.top + nr.height * 0.5;
      return { x, y };
    }

    const pById = Object.fromEntries(loan.parties.map((p) => [p.id, p]));
    const edges = [
      { from: "lender", fromSide: "right", to: "arbiter", toSide: "left", party: pById.lender, yBias: -14 },
      { from: "title", fromSide: "right", to: "arbiter", toSide: "left", party: pById.title, yBias: 0 },
      { from: "hazard", fromSide: "right", to: "arbiter", toSide: "left", party: pById.hazard, yBias: 14 },
      { from: "arbiter", fromSide: "right", to: "human", toSide: "left", party: pById.arbiter, yBias: 0, arrestBar: loan.approval.status !== "APPROVED_FOR_REDISCLOSURE" },
      { from: "human", fromSide: "bottom", to: "funding", toSide: "top", party: pById.funding, yBias: 0, severed: true }
    ];

    const defs = `
      <defs>
        ${["#c9b590", "#7fa0be", "#e34837", "#88c2a3", "#5c6672"]
          .map(
            (col, idx) => `
          <marker id="arr_${idx}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${col}" />
          </marker>`
          )
          .join("")}
      </defs>
    `;

    const colorToMarker = { "#c9b590": "arr_0", "#7fa0be": "arr_1", "#e34837": "arr_2", "#88c2a3": "arr_3", "#5c6672": "arr_4" };

    const markup = edges
      .map((e) => {
        const a = port(e.from, e.fromSide);
        const b = port(e.to, e.toSide);
        if (!a || !b) return "";
        const ty = b.y + e.yBias;
        const tone = toneFor(e.party.state);
        const dash = e.party.state === "COLLECTING" ? "6 4" : e.severed ? "3 5" : "none";
        const marker = colorToMarker[tone.stroke] || "arr_0";

        let pathD;
        let lx, ly;
        if (e.fromSide === "bottom" && e.toSide === "top") {
          pathD = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${ty.toFixed(1)}`;
          lx = a.x;
          ly = (a.y + ty) * 0.5;
        } else {
          const dx = Math.max(24, (b.x - a.x) * 0.45);
          pathD = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)}, ${(b.x - dx).toFixed(1)} ${ty.toFixed(1)}, ${b.x.toFixed(1)} ${ty.toFixed(1)}`;
          lx = (a.x + b.x) * 0.5;
          ly = (a.y + ty) * 0.5;
        }

        const labelText = esc(e.party.edgeLabel || e.party.state);
        const pillW = Math.max(66, labelText.length * 7.2 + 16);
        const extraBar = e.arrestBar
          ? `<line x1="${(lx - 14).toFixed(1)}" y1="${(ly - 24).toFixed(1)}" x2="${(lx - 14).toFixed(1)}" y2="${(ly + 24).toFixed(1)}" stroke="#e34837" stroke-width="3" />`
          : e.severed
          ? `<line x1="${(lx - 18).toFixed(1)}" y1="${(ly - 15).toFixed(1)}" x2="${(lx + 18).toFixed(1)}" y2="${(ly - 15).toFixed(1)}" stroke="#e34837" stroke-width="2.5" />`
          : "";

        return `
          <path d="${pathD}" fill="none" stroke="${tone.stroke}" stroke-width="2.2" stroke-dasharray="${dash}" marker-end="url(#${marker})" />
          <circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="3.5" fill="${tone.stroke}" />
          ${extraBar}
          <rect x="${(lx - pillW * 0.5).toFixed(1)}" y="${(ly - 11).toFixed(1)}" width="${pillW.toFixed(1)}" height="22" rx="3" fill="${tone.bg}" stroke="${tone.stroke}" stroke-width="1" />
          <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" fill="${tone.text}" font-family="JBMono, monospace" font-size="11" font-weight="700">${labelText}</text>
        `;
      })
      .join("");

    svgEl.innerHTML = defs + markup;
  }

  function renderParchmentDocument(loan, fmt) {
    const lineRows = loan.lines
      .map(
        (l) => `
        <tr>
          <td><span class="mono">${esc(l.code)}</span> ${esc(l.name)}<br><small>${esc(l.bucket)}</small></td>
          <td class="num mono">${fmt(l.committed)}</td>
          <td class="num mono">${fmt(l.proposed)}</td>
          <td class="num mono ${l.cure > 0 ? "parch-warn" : ""}">${l.cure > 0 ? "+" + fmt(l.cure) : "$0.00"}</td>
        </tr>`
      )
      .join("");

    const notesHtml = loan.parchmentNotes.map((n) => `<li>${esc(n)}</li>`).join("");

    return `
      <article class="parchment-sheet" aria-label="Warm parchment fixture document inspection for ${esc(loan.id)}">
        <header class="parch-head">
          <div>
            <span class="parch-kicker mono">CLOSING DISCLOSURE COMPARISON PLATE · ${esc(loan.documentRef)}</span>
            <h2>${esc(loan.title)}</h2>
          </div>
          <span class="parch-stamp mono ${esc(loan.stageStatus)}">${esc(loan.stageStatus)}</span>
        </header>

        <div class="parch-summary mono">
          <div><span>Committed Cure</span><strong>${fmt(loan.committed.lenderCure)}</strong></div>
          <div><span>Proposed Cure</span><strong class="${loan.proposed.totalCure > 0 ? "parch-warn" : ""}">${fmt(loan.proposed.totalCure)}</strong></div>
          <div><span>Sep. Finance Charge</span><strong class="${loan.proposed.financeChargeUnderstatement > 0 ? "parch-warn" : ""}">${fmt(loan.proposed.financeChargeUnderstatement)}</strong></div>
          <div><span>APR Shift</span><strong>${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%</strong></div>
        </div>

        <table class="parch-table">
          <thead>
            <tr>
              <th>Disclosed Cost Line</th>
              <th class="num">Committed LE</th>
              <th class="num">Proposed CD</th>
              <th class="num">Cure Due</th>
            </tr>
          </thead>
          <tbody>${lineRows}</tbody>
        </table>

        <section class="parch-explain" aria-label="Fixture calculation breakdown">
          <h3 class="mono">Fixture Calculation Basis (Synthetic Data Only)</h3>
          <ul>${notesHtml}</ul>
          <p class="parch-boundary mono">Human review required before re-disclosure preparation · Funding Execution: NEVER AVAILABLE</p>
        </section>
      </article>
    `;
  }

  global.CalibratedRenderers = {
    esc,
    toneFor,
    renderCalibrationSvg,
    syncDependencyConnectors,
    renderParchmentDocument
  };
})(window);
