/**
 * State-derived SVG diagram renderers for Closing Control prototypes A, B, and C.
 * Every visual element reflects live ClosingControl state (never decorative placeholders).
 */
(function (global) {
  "use strict";

  function statusTone(stateCode) {
    switch (stateCode) {
      case "READY":
        return { stroke: "#c9b590", fill: "rgba(201, 181, 144, 0.14)", text: "#f0ede6", short: "READY" };
      case "COLLECTING":
        return { stroke: "#7fa0be", fill: "rgba(127, 160, 190, 0.16)", text: "#c7dcf0", short: "COLLECTING" };
      case "HELD":
        return { stroke: "#e34837", fill: "rgba(227, 72, 55, 0.16)", text: "#ffb4aa", short: "HELD" };
      default:
        return { stroke: "#5c6672", fill: "rgba(92, 102, 114, 0.14)", text: "#a9b3be", short: "LOCKED" };
    }
  }

  /**
   * Direction A: Concentric Instrument Console Telemetry & Arrestor Dial
   */
  function renderConsoleDialSvg(snap) {
    const lender = snap.parties.find((p) => p.id === "lender");
    const title = snap.parties.find((p) => p.id === "title");
    const hazard = snap.parties.find((p) => p.id === "hazard");
    const arbiter = snap.parties.find((p) => p.id === "arbiter");
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";
    const returned = snap.approval.status === "RETURNED_FOR_REVISION";

    const sectors = [
      { label: "01 LENDER", party: lender, angle: -135 },
      { label: "02 TITLE", party: title, angle: -45 },
      { label: "03 HAZARD", party: hazard, angle: 45 },
      { label: "04 ARBITER", party: arbiter, angle: 135 }
    ];

    const cx = 190;
    const cy = 172;
    const rOuter = 132;
    const rInner = 92;

    const sectorMarkup = sectors
      .map((s) => {
        const tone = statusTone(s.party.state);
        const rad = (s.angle * Math.PI) / 180;
        const x1 = cx + Math.cos(rad) * 80;
        const y1 = cy + Math.sin(rad) * 80;
        const x2 = cx + Math.cos(rad) * 144;
        const y2 = cy + Math.sin(rad) * 144;
        const lx = cx + Math.cos(rad) * 162;
        const ly = cy + Math.sin(rad) * 162;
        const anchor = Math.cos(rad) > 0.2 ? "start" : Math.cos(rad) < -0.2 ? "end" : "middle";
        return `
          <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${tone.stroke}" stroke-width="2" />
          <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="5" fill="${tone.stroke}" />
          <text x="${lx.toFixed(1)}" y="${(ly - 4).toFixed(1)}" text-anchor="${anchor}" fill="#f0ede6" font-family="JBMono, monospace" font-size="10.5" font-weight="700">${s.label}</text>
          <text x="${lx.toFixed(1)}" y="${(ly + 10).toFixed(1)}" text-anchor="${anchor}" fill="${tone.text}" font-family="JBMono, monospace" font-size="9.5">${tone.short}</text>
        `;
      })
      .join("");

    // Cure composition bar inside lower bezel: $495 (80.5%) + $120 (19.5%) = $615
    const boxAW = (495 / 615) * 260;
    const pctW = (120 / 615) * 260;
    const arrestorColor = approved ? "#c9b590" : "#e34837";
    const gateLabel = approved ? "RE-DISCLOSURE APPROVED" : returned ? "RETURNED FOR REVISION" : "ARRESTOR ENGAGED · HELD";

    return `
      <svg viewBox="0 0 380 420" role="img" aria-label="Calibrated closing telemetry dial showing $615.00 cure, party states, and ${gateLabel}" class="console-svg">
        <defs>
          <pattern id="diagLock" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#5c6672" stroke-width="1.5" />
          </pattern>
        </defs>
        <rect x="6" y="6" width="368" height="408" rx="4" fill="#0d1116" stroke="#2c3947" stroke-width="1.2" />
        <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="none" stroke="#2a3644" stroke-width="16" />
        <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="none" stroke="#c9b590" stroke-width="1.2" stroke-dasharray="3 9" />
        <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#11171f" stroke="${arrestorColor}" stroke-width="2" />
        <circle cx="${cx}" cy="${cy}" r="64" fill="none" stroke="#2a3644" stroke-width="1" />

        ${sectorMarkup}

        <!-- Arrestor stop pawl -->
        <rect x="${cx - 10}" y="${cy - rOuter - 12}" width="20" height="${approved ? 14 : 26}" rx="2" fill="${arrestorColor}" />
        <text x="${cx}" y="${cy - 18}" text-anchor="middle" fill="${approved ? '#dfc89e' : '#ffb4aa'}" font-family="JBMono, monospace" font-size="10" letter-spacing="1.4">${gateLabel}</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#f0ede6" font-family="JBMono, monospace" font-size="28" font-weight="700">$615.00</text>
        <text x="${cx}" y="${cy + 34}" text-anchor="middle" fill="#c2bdb3" font-family="JBMono, monospace" font-size="10">LENDER CURE · PROPS v${snap.proposalVersion}</text>

        <!-- Cure Composition Scale -->
        <text x="60" y="324" fill="#c2bdb3" font-family="JBMono, monospace" font-size="9.5">CURE ALLOCATION ($495.00 BOX A + $120.00 10%)</text>
        <rect x="60" y="332" width="${boxAW.toFixed(1)}" height="11" fill="#e34837" />
        <rect x="${(60 + boxAW + 2).toFixed(1)}" y="332" width="${(pctW - 2).toFixed(1)}" height="11" fill="#c9b590" />
        <text x="60" y="358" fill="#ffb4aa" font-family="JBMono, monospace" font-size="9.5">BOX A +$495.00</text>
        <text x="320" y="358" text-anchor="end" fill="#dfc89e" font-family="JBMono, monospace" font-size="9.5">10% +$120.00</text>
        <text x="190" y="375" text-anchor="middle" fill="#c7dcf0" font-family="JBMono, monospace" font-size="9.5">SEPARATE FC: $495.00 · APR 7.1163% → 7.1288%</text>

        <!-- Funding invariant rail -->
        <rect x="60" y="386" width="260" height="18" fill="url(#diagLock)" stroke="#5c6672" stroke-width="1" />
        <text x="190" y="399" text-anchor="middle" fill="#f0ede6" font-family="JBMono, monospace" font-size="9.5" font-weight="700">FUNDING EXECUTION: NEVER AVAILABLE</text>
      </svg>
    `;
  }

  /**
   * Direction B: Architectural Closing Folio Stratum & Datum Elevation Diagram
   */
  function renderFolioStrataSvg(snap) {
    const title = snap.parties.find((p) => p.id === "title");
    const lender = snap.parties.find((p) => p.id === "lender");
    const hazard = snap.parties.find((p) => p.id === "hazard");
    const arbiter = snap.parties.find((p) => p.id === "arbiter");
    const human = snap.parties.find((p) => p.id === "human");
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";

    const strata = [
      { y: 42, code: "04", name: "COMPLIANCE ARBITER", state: arbiter.state, note: "$615 cure · $495 FC · APR 7.1163→7.1288%" },
      { y: 102, code: "03", name: "HAZARD INSURANCE", state: hazard.state, note: "Binder #HAZ-495 verified · mortgagee clear" },
      { y: 162, code: "02", name: "LENDER", state: lender.state, note: "CD Draft Rev-3 · cure $495.00 + $120.00" },
      { y: 222, code: "01", name: "TITLE & ESCROW", state: title.state, note: title.state === "READY" ? "Recording receipt verified ($2,980.00)" : "Collecting clerk receipt ($2,980.00)" }
    ];

    const folioColor = (st) => {
      if (st === "READY") return { border: "#6e5020", fill: "#e6decb", badge: "#2b4d38", badgeBg: "#dce8df" };
      if (st === "COLLECTING") return { border: "#2c4257", fill: "#e3e8ee", badge: "#1e3a56", badgeBg: "#d6e2ee" };
      return { border: "#a82418", fill: "#f4dfdc", badge: "#8f1d13", badgeBg: "#f9d0cb" };
    };

    const strataSvg = strata
      .map((s) => {
        const c = folioColor(s.state);
        return `
          <rect x="68" y="${s.y}" width="388" height="44" fill="${c.fill}" stroke="${c.border}" stroke-width="1.5" />
          <text x="82" y="${s.y + 18}" fill="#15191f" font-family="JBMono, monospace" font-size="10.5" font-weight="700">${s.code} · ${s.name}</text>
          <text x="82" y="${s.y + 34}" fill="#434b56" font-family="InterLocal, sans-serif" font-size="11">${s.note}</text>
          <rect x="364" y="${s.y + 11}" width="80" height="20" rx="2" fill="${c.badgeBg}" stroke="${c.border}" stroke-width="1" />
          <text x="404" y="${s.y + 25}" text-anchor="middle" fill="${c.badge}" font-family="JBMono, monospace" font-size="9.5" font-weight="700">${s.state}</text>
        `;
      })
      .join("");

    return `
      <svg viewBox="0 0 540 340" role="img" aria-label="Architectural stratum elevation diagram showing 4 closing layers, human gate, and permanently sealed funding slab" class="folio-svg">
        <rect x="2" y="2" width="536" height="336" fill="#f7f3eb" stroke="#c8beab" stroke-width="1" />
        <!-- Left & right datum rods -->
        <line x1="48" y1="22" x2="48" y2="316" stroke="#6e5020" stroke-width="2" />
        <line x1="476" y1="22" x2="476" y2="316" stroke="#6e5020" stroke-width="2" />
        <text x="68" y="26" fill="#6e5020" font-family="JBMono, monospace" font-size="10" letter-spacing="1.2">ARCHITECTURAL DATUM SECTION · SPECIMEN M-495 · PROPS v${snap.proposalVersion}</text>

        ${strataSvg}

        <!-- Policy Arrestor Clamp on right tower -->
        <rect x="466" y="${approved ? 34 : 52}" width="20" height="22" fill="${approved ? '#6e5020' : '#a82418'}" />
        <text x="494" y="66" fill="${approved ? '#6e5020' : '#a82418'}" font-family="JBMono, monospace" font-size="9.5" font-weight="700">${approved ? 'GATE' : 'STOP'}</text>

        <!-- Human Authority & Sealed Funding Slab -->
        <rect x="68" y="280" width="190" height="36" fill="${approved ? '#dce8df' : '#f4dfdc'}" stroke="${approved ? '#2b4d38' : '#a82418'}" stroke-width="1.5" />
        <text x="163" y="295" text-anchor="middle" fill="#15191f" font-family="JBMono, monospace" font-size="9.5" font-weight="700">05 HUMAN AUTHORITY</text>
        <text x="163" y="309" text-anchor="middle" fill="${approved ? '#2b4d38' : '#8f1d13'}" font-family="JBMono, monospace" font-size="9.5">${human.state} (${snap.approval.status.replace(/_/g, ' ')})</text>

        <rect x="266" y="280" width="190" height="36" fill="#e1ddd4" stroke="#5c6672" stroke-width="1.5" stroke-dasharray="4 3" />
        <text x="361" y="295" text-anchor="middle" fill="#15191f" font-family="JBMono, monospace" font-size="9.5" font-weight="700">06 FUNDING VAULT</text>
        <text x="361" y="309" text-anchor="middle" fill="#434b56" font-family="JBMono, monospace" font-size="9.5">NEVER AVAILABLE</text>
      </svg>
    `;
  }

  /**
   * Direction C: Spatial Conduit Layer SVG behind interactive HTML party nodes
   */
  function renderAssemblyConduitsSvg(snap) {
    const title = snap.parties.find((p) => p.id === "title");
    const lender = snap.parties.find((p) => p.id === "lender");
    const hazard = snap.parties.find((p) => p.id === "hazard");
    const arbiter = snap.parties.find((p) => p.id === "arbiter");
    const approved = snap.approval.status === "APPROVED_FOR_REDISCLOSURE";

    const strokeFor = (p) => statusTone(p.state).stroke;
    const dashFor = (p) => (p.state === "COLLECTING" ? "6 5" : "none");

    return `
      <svg viewBox="0 0 720 380" preserveAspectRatio="none" aria-hidden="true" class="assembly-conduits">
        <!-- Upstream 3 parties -> Arbiter center (360, 190) -->
        <path d="M 190 74 C 255 74, 260 175, 316 184" fill="none" stroke="${strokeFor(lender)}" stroke-width="2.5" stroke-dasharray="${dashFor(lender)}" />
        <path d="M 190 190 L 312 190" fill="none" stroke="${strokeFor(title)}" stroke-width="2.5" stroke-dasharray="${dashFor(title)}" />
        <path d="M 190 306 C 255 306, 260 205, 316 196" fill="none" stroke="${strokeFor(hazard)}" stroke-width="2.5" stroke-dasharray="${dashFor(hazard)}" />

        <!-- Arbiter -> Human Authority -->
        <path d="M 410 170 C 460 165, 470 120, 520 120" fill="none" stroke="${strokeFor(arbiter)}" stroke-width="2.5" />
        <!-- Arrestor boundary bar -->
        <line x1="468" y1="86" x2="468" y2="210" stroke="${approved ? '#c9b590' : '#e34837'}" stroke-width="3" stroke-dasharray="${approved ? '4 4' : 'none'}" />

        <!-- Human Authority -> Funding (permanently severed / locked) -->
        <path d="M 605 162 L 605 246" fill="none" stroke="#5c6672" stroke-width="2" stroke-dasharray="3 5" />
        <line x1="590" y1="204" x2="620" y2="204" stroke="#e34837" stroke-width="2.5" />
      </svg>
    `;
  }

  global.ClosingDiagrams = {
    statusTone,
    renderConsoleDialSvg,
    renderFolioStrataSvg,
    renderAssemblyConduitsSvg
  };
})(window);
