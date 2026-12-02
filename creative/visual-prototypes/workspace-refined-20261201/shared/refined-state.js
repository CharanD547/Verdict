/**
 * Refined Closing Control State Engine (Portfolio + Loan-Level Semantics)
 * + Strictly Isolated Non-Production Servicing UX Hypothesis Concept
 *
 * All data is synthetic demonstration data. Funding is permanently unavailable.
 * No real AI model is invoked in Offline Automation or AI-Assisted Drafting mode.
 */
(function (global) {
  "use strict";

  const INITIAL_LOANS = {
    "M-495": {
      id: "M-495",
      label: "Parcel M-495 · Post-Application TRID Cure",
      stageStatus: "HELD", // CURRENT | COLLECTING | HELD | REVIEW-READY | APPROVED
      exceptionHeadline: "$615.00 lender cure held + $495.00 separate Finance Charge understatement",
      aiMode: "offline", // "offline" | "assisted" (loan-scoped, no model invoked)
      committed: {
        label: "Committed Baseline (Initial LE / Prior CD)",
        apr: 7.1163,
        financeChargeTotal: 192410.0,
        lenderCure: 0.0
      },
      proposed: {
        version: 3,
        label: "Proposed Draft v3 (TRID Cure & Re-disclosure)",
        apr: 7.1288,
        aprDelta: "+0.0125% (+1.25 bps)",
        aprThreshold: "0.1250% Reg Z band",
        boxABreach: 495.0,
        tenPctExcess: 120.0,
        totalCure: 615.0,
        financeChargeUnderstatement: 495.0
      },
      lines: [
        { id: "L1", code: "01", name: "Origination charge", bucket: "Box A · 0% tolerance", committed: 1500.0, proposed: 1500.0, cure: 0.0, state: "CURRENT", note: "Matches committed baseline." },
        { id: "L2", code: "02", name: "Discount points", bucket: "Box A · 0% tolerance", committed: 2000.0, proposed: 2000.0, cure: 0.0, state: "CURRENT", note: "Matches committed baseline." },
        { id: "L3", code: "03", name: "Admin / compliance fee", bucket: "Box A · 0% tolerance", committed: 0.0, proposed: 495.0, cure: 495.0, state: "HELD", note: "Zero-tolerance breach (+$495.00 cure) and separate $495.00 Finance Charge understatement." },
        { id: "L4", code: "04", name: "B/C Title & recording", bucket: "10% bucket (cap $2,860.00)", committed: 2600.0, proposed: 2980.0, cure: 120.0, state: "HELD", note: "+$380.00 delta exceeds $260.00 10% tolerance allowance by $120.00." },
        { id: "L5", code: "05", name: "Prepaid interest (15d)", bucket: "Per-diem · uncapped", committed: 1150.68, proposed: 1150.68, cure: 0.0, state: "CURRENT", note: "Verified against per-diem schedule." }
      ],
      parties: [
        { id: "lender", index: "01", name: "Lender", state: "HELD", role: "Cure funding ($615.00) & corrected CD", artifact: "CD Draft v3 · Box A +$495 / 10% +$120", deps: [] },
        { id: "title", index: "02", name: "Title & Escrow", state: "COLLECTING", role: "County recording receipt", artifact: "B/C Recording ($2,980.00) — clerk stamp pending", deps: [] },
        { id: "hazard", index: "03", name: "Hazard Insurance", state: "READY", role: "HO-3 binder verification", artifact: "Binder #HAZ-495 verified", deps: [] },
        { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "HELD", role: "Deterministic TRID & Reg Z gate", artifact: "Arrestor engaged: $615 cure + $495 FC", deps: ["lender", "title", "hazard"] },
        { id: "human", index: "05", name: "Human Authority", state: "HELD", role: "Officer explicit sign-off", artifact: "Proposal v3 awaiting human review", deps: ["arbiter"] },
        { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", role: "Disbursement gate", artifact: "LOCKED · NEVER AVAILABLE", deps: ["human"] }
      ],
      proposals: [
        { version: 1, status: "SUPERSEDED", summary: "Flagged Box A $495.00 admin fee breach; 10% bucket pending.", cure: 495.0, fc: 495.0, apr: "7.1163% → pending", author: "Offline Automation" },
        { version: 2, status: "SUPERSEDED", summary: "Computed B/C Title 10% bucket excess ($120.00); total cure $615.00.", cure: 615.0, fc: 495.0, apr: "7.1163% → pending", author: "Offline Automation" },
        { version: 3, status: "ACTIVE DRAFT", summary: "Locked $615.00 cure ($495.00 + $120.00), separate $495.00 FC understatement, APR 7.1163% → 7.1288%.", cure: 615.0, fc: 495.0, apr: "7.1163% → 7.1288%", author: "Closing Control · Synthetic" }
      ],
      approval: {
        status: "PENDING_HUMAN_REVIEW",
        attestationChecked: false,
        officerNote: "",
        decidedVersion: null
      },
      audit: [
        { seq: "EV-04", kind: "GATE", actor: "Compliance Arbiter", lineage: "Proposal v3 · M-495", summary: "Policy Arrestor held release: $615.00 cure ($495.00 Box A + $120.00 10% excess) and separate $495.00 Finance Charge understatement (APR 7.1163% → 7.1288%).", time: "Snapshot · T-00" },
        { seq: "EV-03", kind: "PROPOSAL", actor: "Closing Control", lineage: "Proposal v2 → v3", summary: "Drafted Proposal v3 for human review; Funding remains NEVER AVAILABLE.", time: "Snapshot · T-01" },
        { seq: "EV-02", kind: "PARTY", actor: "Title & Escrow", lineage: "Line 04 · $2,980.00", summary: "Marked COLLECTING awaiting county clerk recording receipt.", time: "Snapshot · T-02" },
        { seq: "EV-01", kind: "PARTY", actor: "Hazard Insurance", lineage: "Binder #HAZ-495", summary: "Verified mortgagee clause; party state READY.", time: "Snapshot · T-03" }
      ],
      regressionNote: "$1,261.00 → $800.00 title-fee correction remains a separate historical regression fixture and is NOT added to M-495's $615.00 cure."
    },

    "M-512": {
      id: "M-512",
      label: "Parcel M-512 · Upstream Evidence Collection",
      stageStatus: "COLLECTING",
      exceptionHeadline: "No tolerance breach ($0.00 cure); awaiting Title CPL & Hazard renewal",
      aiMode: "offline",
      committed: { label: "Committed Baseline (Initial LE)", apr: 6.625, financeChargeTotal: 164200.0, lenderCure: 0.0 },
      proposed: {
        version: 2,
        label: "Proposed Draft v2 (Within 10% Tolerance)",
        apr: 6.625,
        aprDelta: "0.0000% (0.00 bps)",
        aprThreshold: "0.1250% Reg Z band",
        boxABreach: 0.0,
        tenPctExcess: 0.0,
        totalCure: 0.0,
        financeChargeUnderstatement: 0.0
      },
      lines: [
        { id: "L1", code: "01", name: "Origination charge", bucket: "Box A · 0% tolerance", committed: 1250.0, proposed: 1250.0, cure: 0.0, state: "CURRENT", note: "Matches committed baseline." },
        { id: "L2", code: "02", name: "Title & closing letter", bucket: "10% bucket (cap $2,145.00)", committed: 1950.0, proposed: 2040.0, cure: 0.0, state: "COLLECTING", note: "+$90.00 delta is within 10% bucket ($195.00 allowance); CPL receipt collecting." },
        { id: "L3", code: "03", name: "Hazard 12-mo policy", bucket: "Escrow / Prepaid", committed: 1280.0, proposed: 1280.0, cure: 0.0, state: "COLLECTING", note: "Awaiting signed renewal declarations page." }
      ],
      parties: [
        { id: "lender", index: "01", name: "Lender", state: "READY", role: "CD figures aligned", artifact: "CD Draft v2 · $0.00 cure required", deps: [] },
        { id: "title", index: "02", name: "Title & Escrow", state: "COLLECTING", role: "Closing protection letter", artifact: "CPL endorsement pending upload", deps: [] },
        { id: "hazard", index: "03", name: "Hazard Insurance", state: "COLLECTING", role: "Renewal binder", artifact: "Policy renewal dec page pending", deps: [] },
        { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "COLLECTING", role: "Deterministic tolerance check", artifact: "0% & 10% buckets clear; waiting on artifacts", deps: ["lender", "title", "hazard"] },
        { id: "human", index: "05", name: "Human Authority", state: "HELD", role: "Officer explicit sign-off", artifact: "Blocked until upstream artifacts finish collecting", deps: ["arbiter"] },
        { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", role: "Disbursement gate", artifact: "LOCKED · NEVER AVAILABLE", deps: ["human"] }
      ],
      proposals: [
        { version: 1, status: "SUPERSEDED", summary: "Initial LE baseline ingested at 6.6250% APR.", cure: 0.0, fc: 0.0, apr: "6.6250%", author: "Offline Automation" },
        { version: 2, status: "ACTIVE DRAFT", summary: "Verified +$90.00 Title variance within 10% bucket ($0.00 cure); waiting on Title CPL & Hazard renewal.", cure: 0.0, fc: 0.0, apr: "6.6250%", author: "Closing Control · Synthetic" }
      ],
      approval: { status: "PENDING_HUMAN_REVIEW", attestationChecked: false, officerNote: "", decidedVersion: null },
      audit: [
        { seq: "EV-02", kind: "PARTY", actor: "Title & Escrow", lineage: "Proposal v2 · M-512", summary: "CPL document marked COLLECTING; 10% bucket within limit ($0.00 cure).", time: "Snapshot · T-00" },
        { seq: "EV-01", kind: "GATE", actor: "Compliance Arbiter", lineage: "Proposal v1 → v2", summary: "Zero tolerance breach detected; awaiting upstream collection.", time: "Snapshot · T-01" }
      ],
      regressionNote: "No regression fixture adjustment applied to M-512."
    },

    "M-488": {
      id: "M-488",
      label: "Parcel M-488 · Review-Ready Verification",
      stageStatus: "REVIEW-READY",
      exceptionHeadline: "All upstream evidence READY ($0.00 cure); awaiting Human Officer sign-off",
      aiMode: "offline",
      committed: { label: "Committed Baseline (Initial LE)", apr: 6.875, financeChargeTotal: 178500.0, lenderCure: 0.0 },
      proposed: {
        version: 2,
        label: "Proposed Draft v2 (Review-Ready)",
        apr: 6.875,
        aprDelta: "0.0000% (0.00 bps)",
        aprThreshold: "0.1250% Reg Z band",
        boxABreach: 0.0,
        tenPctExcess: 0.0,
        totalCure: 0.0,
        financeChargeUnderstatement: 0.0
      },
      lines: [
        { id: "L1", code: "01", name: "Origination charge", bucket: "Box A · 0% tolerance", committed: 1400.0, proposed: 1400.0, cure: 0.0, state: "CURRENT", note: "Matches committed baseline." },
        { id: "L2", code: "02", name: "Appraisal & credit", bucket: "Box B · 0% tolerance", committed: 650.0, proposed: 650.0, cure: 0.0, state: "CURRENT", note: "Invoice verified." },
        { id: "L3", code: "03", name: "Title & recording", bucket: "10% bucket (cap $2,310.00)", committed: 2100.0, proposed: 2185.0, cure: 0.0, state: "READY", note: "+$85.00 within 10% tolerance cap ($2,310.00)." }
      ],
      parties: [
        { id: "lender", index: "01", name: "Lender", state: "READY", role: "Final CD packet verified", artifact: "CD Draft v2 · $0.00 cure", deps: [] },
        { id: "title", index: "02", name: "Title & Escrow", state: "READY", role: "Settlement sheet verified", artifact: "Recording receipt #TR-488 complete", deps: [] },
        { id: "hazard", index: "03", name: "Hazard Insurance", state: "READY", role: "HO-3 binder verified", artifact: "Binder #HAZ-488 complete", deps: [] },
        { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "REVIEW-READY", role: "Deterministic TRID & Reg Z gate", artifact: "All tolerances pass; awaiting human sign-off", deps: ["lender", "title", "hazard"] },
        { id: "human", index: "05", name: "Human Authority", state: "REVIEW-READY", role: "Officer explicit sign-off", artifact: "Ready for Closing Officer disposition", deps: ["arbiter"] },
        { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", role: "Disbursement gate", artifact: "LOCKED · NEVER AVAILABLE", deps: ["human"] }
      ],
      proposals: [
        { version: 1, status: "SUPERSEDED", summary: "Initial CD check completed.", cure: 0.0, fc: 0.0, apr: "6.8750%", author: "Offline Automation" },
        { version: 2, status: "ACTIVE DRAFT", summary: "All three upstream parties READY; 10% bucket within cap ($0.00 cure). Ready for human review.", cure: 0.0, fc: 0.0, apr: "6.8750%", author: "Closing Control · Synthetic" }
      ],
      approval: { status: "PENDING_HUMAN_REVIEW", attestationChecked: false, officerNote: "", decidedVersion: null },
      audit: [
        { seq: "EV-02", kind: "GATE", actor: "Compliance Arbiter", lineage: "Proposal v2 · M-488", summary: "All tolerances passed ($0.00 cure); promoted to REVIEW-READY for separate human sign-off.", time: "Snapshot · T-00" },
        { seq: "EV-01", kind: "PARTY", actor: "Title & Escrow", lineage: "Receipt #TR-488", summary: "Recording receipt verified; party state READY.", time: "Snapshot · T-01" }
      ],
      regressionNote: "No regression fixture adjustment applied to M-488."
    }
  };

  // Strictly isolated non-production optional servicing concept (never connected to Closing Control or backend)
  const INITIAL_SERVICING = {
    conceptBanner: "OPTIONAL SERVICING CONCEPT · UNVALIDATED UX HYPOTHESIS · NOT PRODUCTION · DISCONNECTED FROM CLOSING & BACKEND",
    selectedCaseId: "S-104",
    cases: {
      "S-104": {
        id: "S-104",
        label: "Synthetic Case S-104 · Verified Income-Loss Attestation",
        triggerKind: "Verified Borrower-Reported Income Loss",
        schedule: "$2,418.40 / mo · Next scheduled due Jan 01 (Synthetic)",
        contactPreference: "Email · Morning Window (09:00–12:00 ET) · Authorized by Borrower",
        queueReasons: [
          "Borrower uploaded voluntary income-reduction attestation on synthetic portal.",
          "Borrower explicitly requested proactive payment-option outreach before next due date.",
          "Zero risk scores, zero employer/job-category profiling, and zero demographic proxies used."
        ],
        draftMessage:
          "Hello [Borrower Name],\n\nThank you for sharing your income-change update and selecting morning email contact. Before your Jan 01 scheduled payment of $2,418.40, our servicing specialist can walk through temporary forbearance or repayment schedule options with no change to your credit terms until you review and elect an option.\n\nReply to confirm a 15-minute call window, or let us know if you prefer written options only.",
        reviewStatus: "UNREVIEWED DRAFT (NOT SENT)",
        stagedByHuman: false
      },
      "S-109": {
        id: "S-109",
        label: "Synthetic Case S-109 · Borrower-Requested Assistance Inquiry",
        triggerKind: "Borrower-Requested Help Before Due Date",
        schedule: "$1,890.00 / mo · Next scheduled due Jan 01 (Synthetic)",
        contactPreference: "Phone · Afternoon Window (13:00–17:00 ET) · Authorized by Borrower",
        queueReasons: [
          "Borrower submitted a help request asking about short-term payment cushion options.",
          "Triggered strictly by direct borrower request rather than behavioral scraping or credit profiling.",
          "Human servicing review required before any message could ever be prepared."
        ],
        draftMessage:
          "Hello [Borrower Name],\n\nWe received your request to review payment-assistance options prior to your Jan 01 schedule ($1,890.00). Per your preference for an afternoon phone window (13:00–17:00 ET), a servicing specialist is ready to explain available options. No servicing or credit terms are altered by this outreach.",
        reviewStatus: "UNREVIEWED DRAFT (NOT SENT)",
        stagedByHuman: false
      }
    }
  };

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function formatUsd(val) {
    return "$" + Number(val).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function createRefinedStore() {
    let loans = clone(INITIAL_LOANS);
    let servicing = clone(INITIAL_SERVICING);

    const params = new URLSearchParams(global.location ? global.location.search : "");
    const allowedViews = new Set(["dashboard", "compliance", "orchestration", "proposal", "audit", "servicing-concept"]);
    let activeView = allowedViews.has(params.get("view")) ? params.get("view") : "dashboard";
    let selectedLoanId = loans[params.get("loan")] ? params.get("loan") : "M-495";
    let selectedPartyId = "arbiter";
    let selectedLineId = "L3";
    let lastAnnouncement = "Synthetic portfolio loaded. Selected case M-495 (HELD).";
    const listeners = new Set();

    function getLoan() {
      return loans[selectedLoanId];
    }

    function computeLoanStage(loan) {
      if (loan.approval.status === "APPROVED_FOR_REDISCLOSURE") return "APPROVED";
      const hasHeldLine = loan.lines.some((l) => l.state === "HELD");
      const hasCollecting = loan.parties.some((p) => p.id !== "funding" && p.state === "COLLECTING");
      if (hasHeldLine || loan.approval.status === "RETURNED_FOR_REVISION") return "HELD";
      if (hasCollecting) return "COLLECTING";
      return "REVIEW-READY";
    }

    function recomputeParties(loan) {
      const stage = computeLoanStage(loan);
      loan.stageStatus = stage;
      const lender = loan.parties.find((p) => p.id === "lender");
      const arbiter = loan.parties.find((p) => p.id === "arbiter");
      const human = loan.parties.find((p) => p.id === "human");
      const title = loan.parties.find((p) => p.id === "title");
      const hazard = loan.parties.find((p) => p.id === "hazard");

      if (stage === "APPROVED") {
        lender.state = "READY";
        arbiter.state = "READY";
        human.state = "READY";
      } else if (stage === "REVIEW-READY") {
        lender.state = "READY";
        arbiter.state = "REVIEW-READY";
        human.state = "REVIEW-READY";
      } else if (stage === "COLLECTING") {
        lender.state = loan.proposed.totalCure > 0 ? "HELD" : "READY";
        arbiter.state = "COLLECTING";
        human.state = "HELD";
      } else {
        lender.state = loan.proposed.totalCure > 0 ? "HELD" : "READY";
        arbiter.state = "HELD";
        human.state = "HELD";
      }
      if (title.state === "READY" && hazard.state === "READY" && loan.proposed.totalCure === 0 && stage !== "APPROVED") {
        arbiter.state = "REVIEW-READY";
        human.state = "REVIEW-READY";
        loan.stageStatus = "REVIEW-READY";
      }
    }

    function appendAudit(loan, kind, actor, lineage, summary) {
      const next = loan.audit.length + 1;
      loan.audit.unshift({
        seq: "EV-" + String(next).padStart(2, "0"),
        kind,
        actor,
        lineage,
        summary,
        time: "Session · +" + String(next).padStart(2, "0")
      });
    }

    function getPortfolioSummary() {
      const list = Object.values(loans);
      const priorityRank = { HELD: 0, COLLECTING: 1, "REVIEW-READY": 2, APPROVED: 3 };
      const sorted = list
        .slice()
        .sort((a, b) => (priorityRank[a.stageStatus] ?? 9) - (priorityRank[b.stageStatus] ?? 9));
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
      const loan = getLoan();
      return {
        banner: "SYNTHETIC PROTOTYPE · NOT LIVE DATA · NO REAL TRANSMISSION",
        activeView,
        selectedLoanId,
        selectedPartyId,
        selectedLineId,
        lastAnnouncement,
        fundingAvailable: false,
        fundingStatus: "NEVER AVAILABLE",
        loan: clone(loan),
        portfolio: clone(getPortfolioSummary()),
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
        emit("Switched view to " + view.replace("-", " ") + ".");
      },
      selectLoan(loanId) {
        if (!loans[loanId] || selectedLoanId === loanId) return;
        selectedLoanId = loanId;
        selectedPartyId = "arbiter";
        selectedLineId = loans[loanId].lines[loans[loanId].lines.length > 2 ? 2 : 0].id;
        emit("Selected loan " + loanId + " (" + loans[loanId].stageStatus + ").");
      },
      selectParty(partyId) {
        selectedPartyId = partyId;
        emit("Focused participant " + partyId + " on " + selectedLoanId + ".");
      },
      selectLine(lineId) {
        selectedLineId = lineId;
        emit("Selected fee line " + lineId + " on " + selectedLoanId + ".");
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
          "Automation Mode",
          next === "offline"
            ? "Switched " + loan.id + " to OFFLINE AUTOMATION (deterministic TRID math only)."
            : "Switched " + loan.id + " to AI-ASSISTED DRAFTING (synthetic UI state only; no AI model invoked)."
        );
        emit("Loan " + loan.id + " mode set to " + (next === "offline" ? "Offline Automation" : "AI-Assisted (No Model Invoked)") + ".");
      },
      toggleTitleReceipt() {
        const loan = getLoan();
        const title = loan.parties.find((p) => p.id === "title");
        if (!title) return;
        title.state = title.state === "COLLECTING" ? "READY" : "COLLECTING";
        title.artifact = title.state === "READY"
          ? "Recording receipt verified (Synthetic Sandbox)"
          : "County clerk receipt pending (Collecting)";
        recomputeParties(loan);
        appendAudit(
          loan,
          "PARTY",
          "Title & Escrow",
          "Dependency Update",
          "Updated Title & Escrow on " + loan.id + " to " + title.state + "."
        );
        emit(loan.id + " Title & Escrow set to " + title.state + ".");
      },
      draftProposalRevision(note) {
        const loan = getLoan();
        const clean = (note || "").trim() || "Verified committed vs proposed figures and disclosed tolerances.";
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
          author: loan.aiMode === "assisted" ? "AI-Assisted Draft (No Model Invoked)" : "Officer Manual Draft"
        });
        loan.approval.status = "PENDING_HUMAN_REVIEW";
        loan.approval.attestationChecked = false;
        recomputeParties(loan);
        appendAudit(
          loan,
          "PROPOSAL",
          "Proposal Engine",
          "Proposal v" + (loan.proposed.version - 1) + " → v" + loan.proposed.version,
          "Created Proposal v" + loan.proposed.version + " (" + clean + "). Human sign-off reset to PENDING."
        );
        emit("Saved Proposal v" + loan.proposed.version + " on " + loan.id + ". Separate human approval required.");
      },
      setAttestation(checked) {
        const loan = getLoan();
        loan.approval.attestationChecked = Boolean(checked);
        emit(checked ? "Human attestation checked for " + loan.id + "." : "Human attestation cleared.");
      },
      setOfficerNote(note) {
        getLoan().approval.officerNote = note;
      },
      recordHumanDecision(decision) {
        const loan = getLoan();
        if (!loan.approval.attestationChecked) {
          emit("Explicit attestation checkbox is required before recording a human decision.");
          return false;
        }
        loan.approval.status = decision;
        loan.approval.decidedVersion = loan.proposed.version;
        recomputeParties(loan);
        appendAudit(
          loan,
          "HUMAN_GATE",
          "Closing Officer (Synthetic)",
          "Proposal v" + loan.proposed.version,
          "Recorded synthetic disposition " + decision + " on Proposal v" + loan.proposed.version +
            (loan.approval.officerNote ? " · Note: " + loan.approval.officerNote : "") +
            ". Funding remains NEVER AVAILABLE."
        );
        emit("Recorded synthetic " + decision.replace(/_/g, " ") + " on " + loan.id + ". Funding remains NEVER AVAILABLE.");
        return true;
      },
      // Isolated Servicing Concept methods (never affect closing loans)
      selectServicingCase(caseId) {
        if (!servicing.cases[caseId]) return;
        servicing.selectedCaseId = caseId;
        emit("Selected isolated servicing concept case " + caseId + " (non-production hypothesis).");
      },
      updateServicingDraft(text) {
        const c = servicing.cases[servicing.selectedCaseId];
        if (c) c.draftMessage = text;
      },
      stageServicingDraft() {
        const c = servicing.cases[servicing.selectedCaseId];
        if (!c) return;
        c.stagedByHuman = true;
        c.reviewStatus = "STAGED FOR HUMAN SUPERVISOR REVIEW (SYNTHETIC ONLY · NOT SENT)";
        emit("Staged synthetic outreach draft for " + c.id + " (not sent; no terms changed).");
      },
      resetAll() {
        loans = clone(INITIAL_LOANS);
        servicing = clone(INITIAL_SERVICING);
        selectedLoanId = "M-495";
        selectedPartyId = "arbiter";
        selectedLineId = "L3";
        emit("Reset synthetic portfolio and isolated servicing concept to initial state.");
      }
    };
  }

  global.RefinedClosingControl = {
    createRefinedStore,
    formatUsd
  };
})(window);
