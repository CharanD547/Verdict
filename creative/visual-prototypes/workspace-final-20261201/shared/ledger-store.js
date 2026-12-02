/**
 * Calibrated Ledger Centralized State Store (Synthetic Snapshot Only)
 *
 * - Zero case bleed: all labels, inspector values, announcements, and actions derive strictly from selectedLoanId.
 * - Independent Servicing Concept namespace: completely isolated from Closing Control loans.
 * - Explicit human approval states: PENDING_HUMAN_REVIEW, APPROVED_FOR_REDISCLOSURE, RETURNED_FOR_REVISION, STALE_EXPIRED.
 * - Invariant: Funding Execution is permanently NEVER AVAILABLE.
 */
(function (global) {
  "use strict";

  const INITIAL_LOANS = {
    "M-495": {
      id: "M-495",
      title: "Parcel M-495 · TRID Tolerance & APR Exception",
      documentRef: "CD-M495-REV3",
      stageStatus: "HELD",
      exceptionSummary: "$615.00 lender cure held ($495.00 Box A + $120.00 10% excess); separate $495.00 finance charge understatement.",
      aiMode: "offline",
      committed: {
        label: "Committed Baseline (Initial LE)",
        apr: 7.1163,
        lenderCure: 0.0,
        financeChargeDelta: 0.0
      },
      proposed: {
        version: 3,
        label: "Proposed Draft v3",
        apr: 7.1288,
        aprDelta: "+0.0125% (+1.25 bps)",
        aprBand: "0.1250% band",
        boxABreach: 495.0,
        tenPctExcess: 120.0,
        totalCure: 615.0,
        financeChargeUnderstatement: 495.0
      },
      parchmentNotes: [
        "Box A zero-tolerance breach: Admin / compliance fee increased from $0.00 on Initial LE to $495.00 on Final CD (+$495.00 lender cure).",
        "10% tolerance bucket: B/C Title & recording moved from $2,600.00 to $2,980.00 (+$380.00), exceeding the $2,860.00 10% cap by $120.00.",
        "Combined lender cure held: $495.00 + $120.00 = $615.00.",
        "Separate finance charge understatement: $495.00 unrevealed fee shifts disclosed APR from 7.1163% to 7.1288%. Reported separately and not added to the $615.00 tolerance cure."
      ],
      lines: [
        { id: "L1", code: "01", name: "Origination charge", bucket: "Box A · 0%", committed: 1500.0, proposed: 1500.0, cure: 0.0, state: "CURRENT", artifactId: "LE-BOXA-01", note: "Matches committed Initial LE." },
        { id: "L2", code: "02", name: "Discount points", bucket: "Box A · 0%", committed: 2000.0, proposed: 2000.0, cure: 0.0, state: "CURRENT", artifactId: "LE-BOXA-02", note: "Matches committed Initial LE." },
        { id: "L3", code: "03", name: "Admin / compliance fee", bucket: "Box A · 0%", committed: 0.0, proposed: 495.0, cure: 495.0, state: "HELD", artifactId: "CD-BOXA-03", note: "Zero-tolerance breach (+$495.00) and separate $495.00 finance charge understatement." },
        { id: "L4", code: "04", name: "B/C Title & recording", bucket: "10% cap $2,860", committed: 2600.0, proposed: 2980.0, cure: 120.0, state: "HELD", artifactId: "CD-TITLE-04", note: "+$380.00 delta exceeds 10% bucket allowance ($260.00) by $120.00." },
        { id: "L5", code: "05", name: "Prepaid interest (15d)", bucket: "Per-diem", committed: 1150.68, proposed: 1150.68, cure: 0.0, state: "CURRENT", artifactId: "CD-INT-05", note: "Verified against per-diem schedule." }
      ],
      parties: [
        { id: "lender", index: "01", name: "Lender", state: "HELD", edgeLabel: "CURE HELD $615", role: "Cure credit & corrected CD", artifactId: "CD-M495-REV3", artifact: "CD Draft v3 · Box A +$495 / 10% +$120", deps: [] },
        { id: "title", index: "02", name: "Title & Escrow", state: "COLLECTING", edgeLabel: "COLLECTING", role: "County recording receipt", artifactId: "REC-M495-04", artifact: "Recording receipt ($2,980.00) pending clerk stamp", deps: [] },
        { id: "hazard", index: "03", name: "Hazard Insurance", state: "READY", edgeLabel: "READY", role: "HO-3 binder", artifactId: "HAZ-M495-03", artifact: "Binder #HAZ-495 verified", deps: [] },
        { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "HELD", edgeLabel: "STOPPED", role: "Deterministic TRID & APR gate", artifactId: "ARB-M495-HOLD", artifact: "Arrestor engaged: $615 cure + $495 FC", deps: ["lender", "title", "hazard"] },
        { id: "human", index: "05", name: "Human Authority", state: "HELD", edgeLabel: "LOCKED", role: "Closing Officer sign-off", artifactId: "GATE-M495-V3", artifact: "Proposal v3 awaiting explicit disposition", deps: ["arbiter"] },
        { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", edgeLabel: "NEVER AVAILABLE", role: "Disbursement boundary", artifactId: "LOCK-FUNDING", artifact: "Permanently disabled in Closing Control", deps: ["human"] }
      ],
      proposals: [
        { version: 1, status: "SUPERSEDED", summary: "Flagged Box A $495.00 admin fee breach on CD ingest; 10% bucket pending.", cure: 495.0, fc: 495.0, apr: "7.1163% → pending", author: "Offline Automation" },
        { version: 2, status: "SUPERSEDED", summary: "Added B/C Title 10% bucket excess ($120.00); total lender cure $615.00.", cure: 615.0, fc: 495.0, apr: "7.1163% → pending", author: "Offline Automation" },
        { version: 3, status: "ACTIVE DRAFT", summary: "Locked $615.00 cure ($495.00 + $120.00), separate $495.00 FC understatement, and APR 7.1163% → 7.1288%.", cure: 615.0, fc: 495.0, apr: "7.1163% → 7.1288%", author: "Calibrated Ledger" }
      ],
      approval: {
        status: "PENDING_HUMAN_REVIEW", // PENDING_HUMAN_REVIEW | APPROVED_FOR_REDISCLOSURE | RETURNED_FOR_REVISION | STALE_EXPIRED
        attestationChecked: false,
        officerNote: "",
        decidedVersion: null,
        staleReason: ""
      },
      audit: [
        { seq: "EV-04", kind: "GATE", actor: "Compliance Arbiter", version: "v3", artifactId: "ARB-M495-HOLD", targetView: "compliance", summary: "Arrestor engaged for $615.00 lender cure ($495.00 Box A + $120.00 10% excess) and separate $495.00 FC understatement (APR 7.1163% → 7.1288%).", time: "Snapshot · 04" },
        { seq: "EV-03", kind: "PROPOSAL", actor: "Proposal Engine", version: "v3", artifactId: "CD-M495-REV3", targetView: "proposal", summary: "Drafted Proposal v3 awaiting human review; funding remains unavailable.", time: "Snapshot · 03" },
        { seq: "EV-02", kind: "PARTY", actor: "Title & Escrow", version: "v2", artifactId: "REC-M495-04", targetView: "orchestration", summary: "Recording receipt ($2,980.00) marked COLLECTING.", time: "Snapshot · 02" },
        { seq: "EV-01", kind: "PARTY", actor: "Hazard Insurance", version: "v1", artifactId: "HAZ-M495-03", targetView: "orchestration", summary: "Binder #HAZ-495 verified; party READY.", time: "Snapshot · 01" }
      ],
      hasRegressionRef: true,
      regressionFixture: {
        label: "Historical Regression Fixture (Excluded from M-495)",
        detail: "Prior title-fee correction ($1,261.00 → $800.00) is retained strictly as an isolated historical regression fixture and is not added to M-495's $615.00 cure."
      }
    },

    "M-512": {
      id: "M-512",
      title: "Parcel M-512 · Upstream Evidence Collection",
      documentRef: "CD-M512-REV2",
      stageStatus: "COLLECTING",
      exceptionSummary: "$0.00 tolerance breach; awaiting Title Closing Protection Letter & Hazard renewal.",
      aiMode: "offline",
      committed: { label: "Committed Baseline (Initial LE)", apr: 6.625, lenderCure: 0.0, financeChargeDelta: 0.0 },
      proposed: {
        version: 2,
        label: "Proposed Draft v2",
        apr: 6.625,
        aprDelta: "0.0000% (0.00 bps)",
        aprBand: "0.1250% band",
        boxABreach: 0.0,
        tenPctExcess: 0.0,
        totalCure: 0.0,
        financeChargeUnderstatement: 0.0
      },
      parchmentNotes: [
        "Origination charge remains unchanged at $1,250.00 (0% tolerance clear).",
        "Title & closing letter moved from $1,950.00 to $2,040.00 (+$90.00), staying inside the $2,145.00 10% bucket cap ($0.00 cure).",
        "Case remains COLLECTING while Title CPL endorsement and Hazard renewal declarations page are pending."
      ],
      lines: [
        { id: "L1", code: "01", name: "Origination charge", bucket: "Box A · 0%", committed: 1250.0, proposed: 1250.0, cure: 0.0, state: "CURRENT", artifactId: "LE-512-01", note: "Matches committed Initial LE." },
        { id: "L2", code: "02", name: "Title & closing letter", bucket: "10% cap $2,145", committed: 1950.0, proposed: 2040.0, cure: 0.0, state: "COLLECTING", artifactId: "CPL-512-02", note: "+$90.00 within 10% bucket; CPL endorsement collecting." },
        { id: "L3", code: "03", name: "Hazard 12-mo policy", bucket: "Escrow / Prepaid", committed: 1280.0, proposed: 1280.0, cure: 0.0, state: "COLLECTING", artifactId: "HAZ-512-03", note: "Awaiting signed renewal declarations page." }
      ],
      parties: [
        { id: "lender", index: "01", name: "Lender", state: "READY", edgeLabel: "READY", role: "CD figures aligned", artifactId: "CD-M512-REV2", artifact: "CD Draft v2 · $0.00 cure", deps: [] },
        { id: "title", index: "02", name: "Title & Escrow", state: "COLLECTING", edgeLabel: "COLLECTING", role: "Closing protection letter", artifactId: "CPL-512-02", artifact: "CPL endorsement pending", deps: [] },
        { id: "hazard", index: "03", name: "Hazard Insurance", state: "COLLECTING", edgeLabel: "COLLECTING", role: "Renewal binder", artifactId: "HAZ-512-03", artifact: "Renewal declarations page pending", deps: [] },
        { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "COLLECTING", edgeLabel: "WAITING", role: "Tolerance verification", artifactId: "ARB-M512-WAIT", artifact: "Buckets clear ($0.00 cure); waiting on artifacts", deps: ["lender", "title", "hazard"] },
        { id: "human", index: "05", name: "Human Authority", state: "HELD", edgeLabel: "LOCKED", role: "Closing Officer sign-off", artifactId: "GATE-M512-V2", artifact: "Blocked until collection completes", deps: ["arbiter"] },
        { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", edgeLabel: "NEVER AVAILABLE", role: "Disbursement boundary", artifactId: "LOCK-FUNDING", artifact: "Permanently disabled in Closing Control", deps: ["human"] }
      ],
      proposals: [
        { version: 1, status: "SUPERSEDED", summary: "Initial LE baseline ingested at 6.6250% APR.", cure: 0.0, fc: 0.0, apr: "6.6250%", author: "Offline Automation" },
        { version: 2, status: "ACTIVE DRAFT", summary: "Confirmed +$90.00 Title variance within 10% bucket ($0.00 cure); awaiting CPL & Hazard renewal.", cure: 0.0, fc: 0.0, apr: "6.6250%", author: "Calibrated Ledger" }
      ],
      approval: { status: "PENDING_HUMAN_REVIEW", attestationChecked: false, officerNote: "", decidedVersion: null, staleReason: "" },
      audit: [
        { seq: "EV-02", kind: "PARTY", actor: "Title & Escrow", version: "v2", artifactId: "CPL-512-02", targetView: "orchestration", summary: "CPL endorsement marked COLLECTING; 10% bucket within cap ($0.00 cure).", time: "Snapshot · 02" },
        { seq: "EV-01", kind: "GATE", actor: "Compliance Arbiter", version: "v1", artifactId: "ARB-M512-WAIT", targetView: "compliance", summary: "Zero tolerance breach; holding gate until upstream collection completes.", time: "Snapshot · 01" }
      ],
      hasRegressionRef: false,
      regressionFixture: null
    },

    "M-488": {
      id: "M-488",
      title: "Parcel M-488 · Review-Ready Verification",
      documentRef: "CD-M488-REV2",
      stageStatus: "REVIEW-READY",
      exceptionSummary: "All tolerances pass ($0.00 cure) and all parties READY; awaiting explicit Human Authority review.",
      aiMode: "offline",
      committed: { label: "Committed Baseline (Initial LE)", apr: 6.875, lenderCure: 0.0, financeChargeDelta: 0.0 },
      proposed: {
        version: 2,
        label: "Proposed Draft v2",
        apr: 6.875,
        aprDelta: "0.0000% (0.00 bps)",
        aprBand: "0.1250% band",
        boxABreach: 0.0,
        tenPctExcess: 0.0,
        totalCure: 0.0,
        financeChargeUnderstatement: 0.0
      },
      parchmentNotes: [
        "Origination ($1,400.00) and Appraisal/Credit ($650.00) match Initial LE.",
        "Title & recording moved from $2,100.00 to $2,185.00 (+$85.00), within the $2,310.00 10% tolerance cap ($0.00 cure).",
        "All upstream artifacts verified READY; case is REVIEW-READY pending separate human sign-off."
      ],
      lines: [
        { id: "L1", code: "01", name: "Origination charge", bucket: "Box A · 0%", committed: 1400.0, proposed: 1400.0, cure: 0.0, state: "CURRENT", artifactId: "LE-488-01", note: "Matches committed Initial LE." },
        { id: "L2", code: "02", name: "Appraisal & credit", bucket: "Box B · 0%", committed: 650.0, proposed: 650.0, cure: 0.0, state: "CURRENT", artifactId: "INV-488-02", note: "Invoice verified." },
        { id: "L3", code: "03", name: "Title & recording", bucket: "10% cap $2,310", committed: 2100.0, proposed: 2185.0, cure: 0.0, state: "READY", artifactId: "TR-488-03", note: "+$85.00 within 10% bucket cap." }
      ],
      parties: [
        { id: "lender", index: "01", name: "Lender", state: "READY", edgeLabel: "READY", role: "Final CD packet", artifactId: "CD-M488-REV2", artifact: "CD Draft v2 · $0.00 cure", deps: [] },
        { id: "title", index: "02", name: "Title & Escrow", state: "READY", edgeLabel: "READY", role: "Settlement sheet", artifactId: "TR-488-03", artifact: "Recording receipt #TR-488 complete", deps: [] },
        { id: "hazard", index: "03", name: "Hazard Insurance", state: "READY", edgeLabel: "READY", role: "HO-3 binder", artifactId: "HAZ-488-03", artifact: "Binder #HAZ-488 complete", deps: [] },
        { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "REVIEW-READY", edgeLabel: "PASS", role: "Deterministic gate", artifactId: "ARB-M488-PASS", artifact: "All tolerances pass ($0.00 cure)", deps: ["lender", "title", "hazard"] },
        { id: "human", index: "05", name: "Human Authority", state: "REVIEW-READY", edgeLabel: "AWAITING SIGN-OFF", role: "Closing Officer sign-off", artifactId: "GATE-M488-V2", artifact: "Ready for human disposition", deps: ["arbiter"] },
        { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", edgeLabel: "NEVER AVAILABLE", role: "Disbursement boundary", artifactId: "LOCK-FUNDING", artifact: "Permanently disabled in Closing Control", deps: ["human"] }
      ],
      proposals: [
        { version: 1, status: "SUPERSEDED", summary: "Initial CD check completed.", cure: 0.0, fc: 0.0, apr: "6.8750%", author: "Offline Automation" },
        { version: 2, status: "ACTIVE DRAFT", summary: "All three upstream parties READY; $0.00 cure. Ready for explicit human review.", cure: 0.0, fc: 0.0, apr: "6.8750%", author: "Calibrated Ledger" }
      ],
      approval: { status: "PENDING_HUMAN_REVIEW", attestationChecked: false, officerNote: "", decidedVersion: null, staleReason: "" },
      audit: [
        { seq: "EV-02", kind: "GATE", actor: "Compliance Arbiter", version: "v2", artifactId: "ARB-M488-PASS", targetView: "proposal", summary: "All tolerances cleared ($0.00 cure); promoted to REVIEW-READY.", time: "Snapshot · 02" },
        { seq: "EV-01", kind: "PARTY", actor: "Title & Escrow", version: "v1", artifactId: "TR-488-03", targetView: "orchestration", summary: "Recording receipt #TR-488 verified READY.", time: "Snapshot · 01" }
      ],
      hasRegressionRef: false,
      regressionFixture: null
    }
  };

  const INITIAL_SERVICING = {
    selectedCaseId: "S-104",
    cases: {
      "S-104": {
        id: "S-104",
        title: "Case S-104 · Voluntary Income-Reduction Intake",
        intakeSource: "Borrower-Initiated Portal Submission",
        paymentSchedule: "$2,418.40 / mo · Next due Jan 01",
        contactPreference: "Email · Morning Window (09:00–12:00 ET)",
        reportedFacts: [
          "Borrower self-reported a household income reduction via portal intake form.",
          "Borrower explicitly requested proactive payment-option outreach prior to Jan 01."
        ],
        verifiedFacts: [
          "Portal submission timestamp and authorized email channel preference confirmed.",
          "Underlying income-change documentation has NOT yet been verified by servicing specialist."
        ],
        draftMessage:
          "Hello [Borrower Name],\n\nWe received your borrower-initiated request to discuss payment options before your Jan 01 due date ($2,418.40) using your preferred morning email window.\n\nA servicing specialist can review available options once your intake details are confirmed. No credit terms or servicing obligations are changed by this outreach.",
        reviewStatus: "UNREVIEWED DRAFT (NOT SENT)",
        stagedForReview: false
      },
      "S-109": {
        id: "S-109",
        title: "Case S-109 · Borrower-Requested Payment Inquiry",
        intakeSource: "Borrower-Initiated Phone Callback Request",
        paymentSchedule: "$1,890.00 / mo · Next due Jan 01",
        contactPreference: "Phone · Afternoon Window (13:00–17:00 ET)",
        reportedFacts: [
          "Borrower requested information regarding temporary payment-timing flexibility.",
          "Borrower selected afternoon phone contact (13:00–17:00 ET)."
        ],
        verifiedFacts: [
          "Authorized phone contact preference confirmed on account profile.",
          "No hardship eligibility determination or relief commitment has been made."
        ],
        draftMessage:
          "Hello [Borrower Name],\n\nPer your callback request for the afternoon window (13:00–17:00 ET), a servicing specialist is available to walk through standard payment questions ahead of your Jan 01 schedule ($1,890.00). No terms are altered by this call.",
        reviewStatus: "UNREVIEWED DRAFT (NOT SENT)",
        stagedForReview: false
      }
    }
  };

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function formatUsd(val) {
    return "$" + Number(val).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function createCalibratedStore() {
    let loans = clone(INITIAL_LOANS);
    let servicing = clone(INITIAL_SERVICING);

    const params = new URLSearchParams(global.location ? global.location.search : "");
    const allowedViews = new Set(["dashboard", "compliance", "orchestration", "proposal", "audit", "servicing-concept"]);
    let activeView = allowedViews.has(params.get("view")) ? params.get("view") : "dashboard";
    let selectedLoanId = loans[params.get("loan")] ? params.get("loan") : "M-495";
    let complianceDocMode = params.get("doc") === "1";
    let selectedPartyId = "arbiter";
    let selectedLineId = loans[selectedLoanId].lines[loans[selectedLoanId].lines.length > 2 ? 2 : 0].id;

    // Derive initial announcement strictly from active context (no M-495 bleed when M-512 is loaded!)
    let lastAnnouncement =
      activeView === "servicing-concept"
        ? "Loaded isolated Servicing Concept (" + servicing.selectedCaseId + ")."
        : "Loaded " + selectedLoanId + " (" + loans[selectedLoanId].stageStatus + ").";

    const listeners = new Set();

    function getLoan() {
      return loans[selectedLoanId];
    }

    function recomputeLoan(loan) {
      const hasHeldLine = loan.lines.some((l) => l.state === "HELD");
      const title = loan.parties.find((p) => p.id === "title");
      const hazard = loan.parties.find((p) => p.id === "hazard");
      const lender = loan.parties.find((p) => p.id === "lender");
      const arbiter = loan.parties.find((p) => p.id === "arbiter");
      const human = loan.parties.find((p) => p.id === "human");
      const anyCollecting = [title, hazard].some((p) => p && p.state === "COLLECTING");

      if (loan.approval.status === "APPROVED_FOR_REDISCLOSURE") {
        loan.stageStatus = "APPROVED";
        lender.state = "READY";
        lender.edgeLabel = "CURE SCHEDULED";
        arbiter.state = "READY";
        arbiter.edgeLabel = "CLEARED";
        human.state = "READY";
        human.edgeLabel = "SIGNED";
      } else if (loan.approval.status === "STALE_EXPIRED") {
        loan.stageStatus = "HELD";
        lender.state = loan.proposed.totalCure > 0 ? "HELD" : "READY";
        arbiter.state = "HELD";
        arbiter.edgeLabel = "STALE";
        human.state = "HELD";
        human.edgeLabel = "RE-ATTEST";
      } else if (hasHeldLine || loan.approval.status === "RETURNED_FOR_REVISION") {
        loan.stageStatus = "HELD";
        lender.state = loan.proposed.totalCure > 0 ? "HELD" : "READY";
        arbiter.state = "HELD";
        arbiter.edgeLabel = "STOPPED";
        human.state = "HELD";
        human.edgeLabel = loan.approval.status === "RETURNED_FOR_REVISION" ? "RETURNED" : "LOCKED";
      } else if (anyCollecting) {
        loan.stageStatus = "COLLECTING";
        lender.state = "READY";
        arbiter.state = "COLLECTING";
        arbiter.edgeLabel = "WAITING";
        human.state = "HELD";
        human.edgeLabel = "LOCKED";
      } else {
        loan.stageStatus = "REVIEW-READY";
        lender.state = "READY";
        arbiter.state = "REVIEW-READY";
        arbiter.edgeLabel = "PASS";
        human.state = "REVIEW-READY";
        human.edgeLabel = "AWAITING SIGN-OFF";
      }
      if (title) title.edgeLabel = title.state;
      if (hazard) hazard.edgeLabel = hazard.state;
    }

    function appendAudit(loan, kind, actor, artifactId, targetView, summary) {
      const next = loan.audit.length + 1;
      loan.audit.unshift({
        seq: "EV-" + String(next).padStart(2, "0"),
        kind,
        actor,
        version: "v" + loan.proposed.version,
        artifactId,
        targetView,
        summary,
        time: "Session · +" + String(next).padStart(2, "0")
      });
    }

    function getPortfolio() {
      const list = Object.values(loans);
      const rank = { HELD: 0, COLLECTING: 1, "REVIEW-READY": 2, APPROVED: 3 };
      const sorted = list.slice().sort((a, b) => (rank[a.stageStatus] ?? 9) - (rank[b.stageStatus] ?? 9));
      return {
        total: list.length,
        heldCount: list.filter((l) => l.stageStatus === "HELD").length,
        collectingCount: list.filter((l) => l.stageStatus === "COLLECTING").length,
        reviewReadyCount: list.filter((l) => l.stageStatus === "REVIEW-READY").length,
        approvedCount: list.filter((l) => l.stageStatus === "APPROVED").length,
        loans: sorted
      };
    }

    function getSnapshot() {
      return {
        activeView,
        selectedLoanId,
        complianceDocMode,
        selectedPartyId,
        selectedLineId,
        lastAnnouncement,
        fundingAvailable: false,
        fundingStatus: "NEVER AVAILABLE",
        loan: clone(getLoan()),
        portfolio: clone(getPortfolio()),
        servicing: clone(servicing)
      };
    }

    function emit(msg) {
      if (msg) lastAnnouncement = msg;
      const snap = getSnapshot();
      listeners.forEach((fn) => fn(snap));
    }

    return {
      subscribe(fn) {
        listeners.add(fn);
        fn(getSnapshot());
        return () => listeners.delete(fn);
      },
      formatUsd,
      setView(view) {
        if (!allowedViews.has(view) || activeView === view) return;
        activeView = view;
        if (view === "servicing-concept") {
          emit("Entered isolated Servicing Concept (" + servicing.selectedCaseId + "). Closing controls hidden.");
        } else {
          emit(selectedLoanId + " · " + view.replace("-", " ") + " view.");
        }
      },
      selectLoan(loanId) {
        if (!loans[loanId] || selectedLoanId === loanId) return;
        selectedLoanId = loanId;
        selectedPartyId = "arbiter";
        selectedLineId = loans[loanId].lines[loans[loanId].lines.length > 2 ? 2 : 0].id;
        emit("Selected " + loanId + " (" + loans[loanId].stageStatus + ").");
      },
      setComplianceDocMode(enabled) {
        complianceDocMode = Boolean(enabled);
        emit(selectedLoanId + (complianceDocMode ? " switched to Warm Parchment document view." : " switched to Calibrated Ledger table."));
      },
      selectParty(partyId) {
        selectedPartyId = partyId;
        emit(selectedLoanId + " focused participant " + partyId + ".");
      },
      selectLine(lineId) {
        selectedLineId = lineId;
        emit(selectedLoanId + " selected line " + lineId + ".");
      },
      toggleAiMode(mode) {
        const loan = getLoan();
        const next = mode || (loan.aiMode === "offline" ? "assisted" : "offline");
        if (loan.aiMode === next) return;
        loan.aiMode = next;
        appendAudit(
          loan,
          "MODE",
          "Loan Scope " + loan.id,
          loan.documentRef,
          "proposal",
          next === "offline"
            ? "Switched " + loan.id + " to Offline Automation (deterministic TRID rules only)."
            : "Switched " + loan.id + " to AI-Assisted Drafting (synthetic preview; no model invoked)."
        );
        emit(loan.id + " automation mode: " + (next === "offline" ? "Offline Automation" : "AI-Assisted (No Model)") + ".");
      },
      toggleTitleReceipt() {
        const loan = getLoan();
        const title = loan.parties.find((p) => p.id === "title");
        if (!title) return;
        const wasApproved = loan.approval.status === "APPROVED_FOR_REDISCLOSURE";
        title.state = title.state === "COLLECTING" ? "READY" : "COLLECTING";
        title.artifact = title.state === "READY" ? "Recording receipt verified" : "Recording receipt pending clerk stamp";
        if (wasApproved) {
          loan.approval.status = "STALE_EXPIRED";
          loan.approval.attestationChecked = false;
          loan.approval.staleReason = "Upstream Title & Escrow state changed after sign-off.";
        }
        recomputeLoan(loan);
        appendAudit(
          loan,
          "PARTY",
          "Title & Escrow",
          title.artifactId,
          "orchestration",
          "Updated Title & Escrow to " + title.state + (wasApproved ? "; prior approval invalidated (STALE / EXPIRED)." : ".")
        );
        emit(loan.id + " Title & Escrow set to " + title.state + (wasApproved ? "; approval marked STALE." : "."));
      },
      markApprovalStale() {
        const loan = getLoan();
        loan.approval.status = "STALE_EXPIRED";
        loan.approval.attestationChecked = false;
        loan.approval.staleReason = "Committed CD timestamp or tolerance input superseded; prior sign-off expired.";
        recomputeLoan(loan);
        appendAudit(loan, "GATE", "Policy Monitor", "GATE-" + loan.id, "proposal", "Prior approval marked STALE / EXPIRED; fresh human attestation required.");
        emit(loan.id + " approval marked STALE / EXPIRED.");
      },
      draftProposalRevision(note) {
        const loan = getLoan();
        const clean = (note || "").trim() || "Updated committed vs proposed review packet.";
        loan.proposals.forEach((p) => {
          if (p.status === "ACTIVE DRAFT") p.status = "SUPERSEDED";
        });
        loan.proposed.version += 1;
        loan.proposals.push({
          version: loan.proposed.version,
          status: "ACTIVE DRAFT",
          summary: clean,
          cure: loan.proposed.totalCure,
          fc: loan.proposed.financeChargeUnderstatement,
          apr: loan.committed.apr.toFixed(4) + "% → " + loan.proposed.apr.toFixed(4) + "%",
          author: loan.aiMode === "assisted" ? "AI-Assisted Draft (No Model)" : "Officer Manual Draft"
        });
        loan.approval.status = "PENDING_HUMAN_REVIEW";
        loan.approval.attestationChecked = false;
        loan.approval.staleReason = "";
        recomputeLoan(loan);
        appendAudit(loan, "PROPOSAL", "Proposal Engine", loan.documentRef, "proposal", "Created Proposal v" + loan.proposed.version + " (" + clean + "); approval reset to PENDING.");
        emit(loan.id + " saved Proposal v" + loan.proposed.version + " (unapproved).");
      },
      setAttestation(checked) {
        getLoan().approval.attestationChecked = Boolean(checked);
        emit(getLoan().id + (checked ? " human attestation confirmed." : " human attestation cleared."));
      },
      setOfficerNote(note) {
        getLoan().approval.officerNote = note;
      },
      recordHumanDecision(decision) {
        const loan = getLoan();
        if (!loan.approval.attestationChecked) {
          emit("Check the explicit attestation box before recording a decision.");
          return false;
        }
        loan.approval.status = decision;
        loan.approval.decidedVersion = loan.proposed.version;
        loan.approval.staleReason = "";
        recomputeLoan(loan);
        appendAudit(
          loan,
          "HUMAN_GATE",
          "Closing Officer",
          "GATE-" + loan.id + "-V" + loan.proposed.version,
          "proposal",
          "Recorded synthetic " + decision + " on Proposal v" + loan.proposed.version +
            (loan.approval.officerNote ? " · Note: " + loan.approval.officerNote : "") +
            ". Funding remains NEVER AVAILABLE."
        );
        emit(loan.id + " recorded " + decision.replace(/_/g, " ") + ". Funding NEVER AVAILABLE.");
        return true;
      },
      // Isolated Servicing Concept
      selectServicingCase(caseId) {
        if (!servicing.cases[caseId]) return;
        servicing.selectedCaseId = caseId;
        emit("Selected Servicing Concept " + caseId + " (isolated non-production hypothesis).");
      },
      updateServicingDraft(text) {
        const c = servicing.cases[servicing.selectedCaseId];
        if (c) c.draftMessage = text;
      },
      stageServicingDraft() {
        const c = servicing.cases[servicing.selectedCaseId];
        if (!c) return;
        c.stagedForReview = true;
        c.reviewStatus = "STAGED FOR HUMAN REVIEW (SYNTHETIC · NOT SENT)";
        emit("Servicing draft for " + c.id + " staged for human review (not sent).");
      },
      resetActiveLoan() {
        loans[selectedLoanId] = clone(INITIAL_LOANS[selectedLoanId]);
        selectedPartyId = "arbiter";
        selectedLineId = loans[selectedLoanId].lines[loans[selectedLoanId].lines.length > 2 ? 2 : 0].id;
        emit("Reset " + selectedLoanId + " to initial synthetic snapshot.");
      }
    };
  }

  global.CalibratedLedger = {
    createCalibratedStore,
    formatUsd
  };
})(window);
