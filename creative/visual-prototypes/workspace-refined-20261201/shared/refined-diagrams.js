/**
 * State-derived SVG diagram helpers for the Refined Closing Control workspace:
 * - Precision tolerance bar & committed-vs-proposed marker (Direction A lineage)
 * - Spatial participant dependency conduits (Direction C lineage)
 * Dynamically updates for ANY selected loan (M-495, M-512, M-488) — never hardcoded to $615.
 */
(function (global) {
  "use strict";

  function toneFor(stateCode) {
    switch (stateCode) {
      case "READY":
      case "CURRENT":
        return { stroke: "#c9b590", text: "#ebd9b5", bg: "rgba(201, 181, 144, 0.14)" };
      case "REVIEW-READY":
        return { stroke: "#88c2a3", text: "#bce6ce", bg: "rgba(136, 194, 163, 0.16)" };
      case "COLLECTING":
        return { stroke: "#7fa0be", text: "#c7dcf0", bg: "rgba(127, 160, 190, 0.16)" };
      case "HELD":
        return { stroke: "#e34837", text: "#ffb4aa", bg: "rgba(227, 72, 55, 0.16)" };
      default:
        return { stroke: "#5c6672", text: "#b8c1cb", bg: "rgba(92, 102, 114, 0.16)" };
    }
  }

  function renderLoanToleranceSvg(loan) {
    const cure = loan.proposed.totalCure;
    const boxA = loan.proposed.boxABreach;
    const tenPct = loan.proposed.tenPctExcess;
    const approved = loan.approval.status === "APPROVED_FOR_REDISCLOSURE";
    const statusLabel = approved
      ? "APPROVED FOR RE-DISCLOSURE (SYNTHETIC)"
      : loan.stageStatus === "REVIEW-READY"
      ? "REVIEW-READY · AWAITING HUMAN SIGN-OFF"
      : loan.stageStatus === "COLLECTING"
      ? "COLLECTING UPSTREAM EVIDENCE"
      : "ARRESTOR ENGAGED · RELEASE HELD";

    const barMax = Math.max(cure, 1);
    const wA = cure > 0 ? (boxA / barMax) * 320 : 0;
    const wB = cure > 0 ? (tenPct / barMax) * 320 : 0;
    const ringColor = approved ? "#88c2a3" : loan.stageStatus === "HELD" ? "#e34837" : loan.stageStatus === "COLLECTING" ? "#7fa0be" : "#c9b590";

    return `
      <svg viewBox="0 0 380 184" role="img" aria-label="Selected loan ${loan.id} cure and APR calibration graphic: ${statusLabel}" class="cal-svg">
        <defs>
          <pattern id="refLock" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#5c6672" stroke-width="1.5" />
          </pattern>
        </defs>
        <rect x="2" y="2" width="376" height="180" rx="4" fill="#0d1218" stroke="#2a3644" stroke-width="1.2" />
        <line x1="20" y1="34" x2="360" y2="34" stroke="#263240" stroke-width="1" />
        <circle cx="28" cy="18" r="5" fill="${ringColor}" />
        <text x="42" y="22" fill="${ringColor}" font-family="JBMono, monospace" font-size="10.5" font-weight="700">${statusLabel}</text>

        <text x="20" y="60" fill="#b9b4aa" font-family="JBMono, monospace" font-size="10">COMMITTED CURE: $0.00</text>
        <text x="360" y="60" text-anchor="end" fill="#f0ede6" font-family="JBMono, monospace" font-size="10" font-weight="700">PROPOSED v${loan.proposed.version}: $${cure.toFixed(2)}</text>

        <rect x="20" y="72" width="340" height="12" fill="#18212b" stroke="#2c3947" stroke-width="1" />
        ${cure > 0
          ? `<rect x="20" y="72" width="${wA.toFixed(1)}" height="12" fill="#e34837" />
             <rect x="${(20 + wA).toFixed(1)}" y="72" width="${wB.toFixed(1)}" height="12" fill="#c9b590" />`
          : `<rect x="20" y="72" width="340" height="12" fill="rgba(201, 181, 144, 0.25)" />`}

        <text x="20" y="102" fill="#ffb4aa" font-family="JBMono, monospace" font-size="10">BOX A CURE: $${boxA.toFixed(2)}</text>
        <text x="360" y="102" text-anchor="end" fill="#dfc89e" font-family="JBMono, monospace" font-size="10">10% EXCESS: $${tenPct.toFixed(2)}</text>

        <text x="20" y="122" fill="#c7dcf0" font-family="JBMono, monospace" font-size="9.5">SEPARATE FC: $${loan.proposed.financeChargeUnderstatement.toFixed(2)}  ·  APR ${loan.committed.apr.toFixed(4)}% → ${loan.proposed.apr.toFixed(4)}%</text>

        <rect x="20" y="140" width="340" height="24" fill="url(#refLock)" stroke="#5c6672" stroke-width="1" />
        <text x="190" y="156" text-anchor="middle" fill="#f0ede6" font-family="JBMono, monospace" font-size="10" font-weight="700">FUNDING EXECUTION: NEVER AVAILABLE</text>
      </svg>
    `;
  }

  function renderDependencyConduitsSvg(loan) {
    const p = (id) => loan.parties.find((x) => x.id === id);
    const lender = p("lender");
    const title = p("title");
    const hazard = p("hazard");
    const arbiter = p("arbiter");
    const approved = loan.approval.status === "APPROVED_FOR_REDISCLOSURE";

    const strokeOf = (party) => toneFor(party.state).stroke;
    const dashOf = (party) => (party.state === "COLLECTING" ? "6 5" : "none");

    return `
      <svg viewBox="0 0 720 340" preserveAspectRatio="none" aria-hidden="true" class="dep-conduits">
        <path d="M 192 64 C 258 64, 260 156, 314 166" fill="none" stroke="${strokeOf(lender)}" stroke-width="2.5" stroke-dasharray="${dashOf(lender)}" />
        <path d="M 192 170 L 310 170" fill="none" stroke="${strokeOf(title)}" stroke-width="2.5" stroke-dasharray="${dashOf(title)}" />
        <path d="M 192 276 C 258 276, 260 184, 314 174" fill="none" stroke="${strokeOf(hazard)}" stroke-width="2.5" stroke-dasharray="${dashOf(hazard)}" />

        <path d="M 416 154 C 464 150, 474 108, 524 108" fill="none" stroke="${strokeOf(arbiter)}" stroke-width="2.5" />
        <line x1="468" y1="74" x2="468" y2="194" stroke="${approved ? '#88c2a3' : '#e34837'}" stroke-width="3" stroke-dasharray="${approved ? '4 4' : 'none'}" />

        <path d="M 612 146 L 612 224" fill="none" stroke="#5c6672" stroke-width="2" stroke-dasharray="3 5" />
        <line x1="596" y1="186" x2="628" y2="186" stroke="#e34837" stroke-width="2.5" />
      </svg>
    `;
  }

  global.RefinedDiagrams = {
    toneFor,
    renderLoanToleranceSvg,
    renderDependencyConduitsSvg
  };
})(window);
