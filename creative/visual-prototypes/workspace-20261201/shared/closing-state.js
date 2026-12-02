/**
 * Shared synthetic Closing Control state & deterministic domain engine
 * Specimen M-495 — derived from existing mortgage visual study evidence.
 * All figures are synthetic demonstration data; funding is never available.
 */
(function (global) {
  "use strict";

  const BASE_SNAPSHOT = {
    snapshotBanner: "SYNTHETIC SNAPSHOT · SPECIMEN M-495 · NOT LIVE DATA",
    loanId: "M-495",
    borrowerMask: "Synthetic Household File · Post-Application TRID Review",
    aiMode: "offline", // "offline" | "assisted" (loan-scoped to M-495 only)
    fundingAvailable: false, // invariant: never available
    fundingStatus: "NEVER AVAILABLE",
    fundingRule: "Funding execution is permanently disabled in Closing Control. Human authorization approves cure and re-disclosure preparation only.",
    compliance: {
      boxABreach: 495.0,
      tenPctExcess: 120.0,
      totalCure: 615.0,
      financeChargeUnderstatement: 495.0,
      aprInitial: 7.1163,
      aprCorrected: 7.1288,
      aprDeltaText: "+0.0125% (+1.25 bps)",
      aprThresholdText: "0.1250% Reg Z tolerance",
      regressionFixture: "$1,261.00 → $800.00 title-fee correction (separate regression fixture; NOT added to M-495 $615.00 cure)",
      lines: [
        { id: "L1", code: "01", label: "Origination charge", bucket: "Box A · 0% tolerance", initial: 1500.0, final: 1500.0, excess: 0.0, state: "READY", note: "Matched Initial LE" },
        { id: "L2", code: "02", label: "Discount points", bucket: "Box A · 0% tolerance", initial: 2000.0, final: 2000.0, excess: 0.0, state: "READY", note: "Matched Initial LE" },
        { id: "L3", code: "03", label: "Admin / compliance fee", bucket: "Box A · 0% tolerance", initial: 0.0, final: 495.0, excess: 495.0, state: "HELD", note: "Zero-tolerance breach (+$495.00); also understates Finance Charge by $495.00" },
        { id: "L4", code: "04", label: "B/C Title & recording", bucket: "10% tolerance bucket (max $2,860.00)", initial: 2600.0, final: 2980.0, excess: 120.0, state: "HELD", note: "+$380.00 delta exceeds 10% cap ($260.00) by $120.00" },
        { id: "L5", code: "05", label: "Prepaid interest (15d)", bucket: "Per-diem · uncapped", initial: 1150.68, final: 1150.68, excess: 0.0, state: "READY", note: "Verified against per-diem schedule" }
      ]
    },
    parties: [
      { id: "lender", index: "01", name: "Lender", state: "HELD", role: "Cure commitment ($615.00) & corrected CD issuer", artifact: "CD Draft Rev-3 · Box A +$495.00 / 10% +$120.00", detail: "Must fund $615.00 lender cure credit and issue corrected APR 7.1288% disclosure.", deps: [] },
      { id: "title", index: "02", name: "Title & Escrow", state: "COLLECTING", role: "Recording receipt & settlement verification", artifact: "B/C Title & Recording ($2,980.00) — final clerk receipt pending", detail: "Collecting county recording stamp to close 10% bucket documentation.", deps: [] },
      { id: "hazard", index: "03", name: "Hazard Insurance", state: "READY", role: "HO-3 binder & mortgagee clause", artifact: "Policy Binder #HAZ-495 · Mortgagee clause verified", detail: "Ready for closing packet; no tolerance impact.", deps: [] },
      { id: "arbiter", index: "04", name: "Compliance Arbiter", state: "HELD", role: "Deterministic TRID & Reg Z arrestor", artifact: "Arrestor engaged: $615.00 cure + $495.00 FC understatement", detail: "Deterministic math stops release boundary regardless of AI mode.", deps: ["lender", "title", "hazard"] },
      { id: "human", index: "05", name: "Human Authority", state: "HELD", role: "Closing Officer explicit sign-off", artifact: "Proposal v3 awaiting explicit disposition", detail: "Draft proposals never self-approve. Explicit human action required.", deps: ["arbiter"] },
      { id: "funding", index: "06", name: "Funding Execution", state: "UNAVAILABLE", role: "Disbursement & wire gate", artifact: "LOCKED · NEVER AVAILABLE", detail: "Permanently unavailable in Closing Control stage.", deps: ["human"] }
    ],
    proposalVersion: 3,
    proposals: [
      { version: 1, status: "SUPERSEDED", summary: "Flagged Box A $495.00 admin fee breach on CD ingest; 10% bucket uncomputed.", cure: 495.0, fc: 495.0, apr: "7.1163% → pending", author: "Deterministic Ingest" },
      { version: 2, status: "SUPERSEDED", summary: "Added B/C Title & recording 10% bucket excess ($120.00) for $615.00 total lender cure.", cure: 615.0, fc: 495.0, apr: "7.1163% → pending", author: "Compliance Arbiter" },
      { version: 3, status: "ACTIVE DRAFT", summary: "Locked $615.00 cure ($495.00 + $120.00), separate $495.00 Finance Charge understatement, and APR 7.1163% → 7.1288% re-disclosure.", cure: 615.0, fc: 495.0, apr: "7.1163% → 7.1288%", author: "Closing Control · M-495" }
    ],
    approval: {
      status: "PENDING_HUMAN_REVIEW", // "PENDING_HUMAN_REVIEW" | "APPROVED_FOR_REDISCLOSURE" | "RETURNED_FOR_REVISION"
      attestationChecked: false,
      officerNote: "",
      decidedAt: null,
      decidedVersion: null
    },
    audit: [
      { seq: "EV-04", kind: "GATE", actor: "Compliance Arbiter", summary: "Policy Arrestor engaged: $615.00 lender cure held ($495.00 Box A + $120.00 10% bucket) and separate $495.00 Finance Charge understatement (APR 7.1163% → 7.1288%).", time: "Snapshot · 04" },
      { seq: "EV-03", kind: "PROPOSAL", actor: "Closing Control", summary: "Proposal v3 drafted for human review. Funding execution remains NEVER AVAILABLE.", time: "Snapshot · 03" },
      { seq: "EV-02", kind: "PARTY", actor: "Title & Escrow", summary: "Status set to COLLECTING pending final county recording receipt ($2,980.00).", time: "Snapshot · 02" },
      { seq: "EV-01", kind: "PARTY", actor: "Hazard Insurance", summary: "Binder #HAZ-495 verified; party state READY.", time: "Snapshot · 01" }
    ]
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function formatUsd(amount) {
    return "$" + Number(amount).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function createClosingStore(initialView) {
    let state = clone(BASE_SNAPSHOT);
    const params = new URLSearchParams(global.location ? global.location.search : "");
    const allowedViews = new Set(["dashboard", "compliance", "orchestration", "proposal", "audit"]);
    const paramView = params.get("view");
    let activeView = allowedViews.has(paramView) ? paramView : (initialView || "dashboard"); // dashboard | compliance | orchestration | proposal | audit
    let selectedPartyId = "arbiter";
    let selectedLineId = "L3";
    let lastAnnouncement = "Loaded synthetic snapshot for Specimen M-495. Release is HELD.";
    const listeners = new Set();

    function emit(msg) {
      if (msg) lastAnnouncement = msg;
      const snap = getState();
      listeners.forEach((fn) => fn(snap));
    }

    function appendAudit(kind, actor, summary) {
      const nextNum = state.audit.length + 1;
      const seq = "EV-" + String(nextNum).padStart(2, "0");
      state.audit.unshift({
        seq,
        kind,
        actor,
        summary,
        time: "Session · +" + String(nextNum - 4).padStart(2, "0")
      });
    }

    function recomputePartyStates() {
      const title = state.parties.find((p) => p.id === "title");
      const lender = state.parties.find((p) => p.id === "lender");
      const arbiter = state.parties.find((p) => p.id === "arbiter");
      const human = state.parties.find((p) => p.id === "human");

      if (state.approval.status === "APPROVED_FOR_REDISCLOSURE") {
        lender.state = "READY";
        arbiter.state = title.state === "READY" ? "READY" : "COLLECTING";
        human.state = "READY";
      } else if (state.approval.status === "RETURNED_FOR_REVISION") {
        lender.state = "HELD";
        arbiter.state = "HELD";
        human.state = "HELD";
      } else {
        lender.state = "HELD";
        arbiter.state = "HELD";
        human.state = "HELD";
      }
    }

    function getCounts() {
      const counts = { COLLECTING: 0, HELD: 0, READY: 0, UNAVAILABLE: 0 };
      state.parties.forEach((p) => {
        counts[p.state] = (counts[p.state] || 0) + 1;
      });
      return counts;
    }

    function getNextActions() {
      const title = state.parties.find((p) => p.id === "title");
      const actions = [];

      actions.push({
        id: "act-compliance",
        priority: "01",
        view: "compliance",
        state: "HELD",
        title: "Verify $615.00 lender cure & separate $495.00 Finance Charge understatement",
        detail: "Confirm Box A (+$495.00), 10% bucket excess (+$120.00), and APR 7.1163% → 7.1288%."
      });

      if (title.state === "COLLECTING") {
        actions.push({
          id: "act-title",
          priority: "02",
          view: "orchestration",
          state: "COLLECTING",
          title: "Resolve Title & Escrow collecting item",
          detail: "County clerk recording receipt for $2,980.00 is still COLLECTING while Hazard Insurance is READY."
        });
      } else {
        actions.push({
          id: "act-title-done",
          priority: "02",
          view: "orchestration",
          state: "READY",
          title: "Inspect all upstream party dependencies",
          detail: "Title & Escrow and Hazard Insurance are READY; deterministic arbiter awaits human approval."
        });
      }

      if (state.approval.status === "PENDING_HUMAN_REVIEW") {
        actions.push({
          id: "act-approval",
          priority: "03",
          view: "proposal",
          state: "HELD",
          title: "Review Proposal v" + state.proposalVersion + " & record separate Human Approval",
          detail: "Draft proposal does not self-approve. Funding remains NEVER AVAILABLE regardless of sign-off."
        });
      } else {
        actions.push({
          id: "act-audit",
          priority: "03",
          view: "audit",
          state: "READY",
          title: "Inspect updated Audit Ledger & provenance",
          detail: "Human disposition (" + state.approval.status.replace(/_/g, " ") + ") recorded for Proposal v" + state.proposalVersion + "."
        });
      }

      actions.push({
        id: "act-ai-mode",
        priority: "04",
        view: "proposal",
        state: state.aiMode === "offline" ? "READY" : "COLLECTING",
        title: state.aiMode === "offline"
          ? "Loan M-495 is Offline / Deterministic Only"
          : "Loan M-495 is AI-Assisted (draft narrative only)",
        detail: "Loan-scoped toggle: switch between Offline Deterministic and AI-Assisted drafting without changing global state."
      });

      return actions;
    }

    function getState() {
      return {
        ...clone(state),
        activeView,
        selectedPartyId,
        selectedLineId,
        lastAnnouncement,
        counts: getCounts(),
        nextActions: getNextActions()
      };
    }

    return {
      subscribe(fn) {
        listeners.add(fn);
        fn(getState());
        return () => listeners.delete(fn);
      },
      getState,
      formatUsd,
      setView(view) {
        if (activeView === view) return;
        activeView = view;
        emit("Switched workspace view to " + view + ".");
      },
      selectParty(partyId) {
        selectedPartyId = partyId;
        const p = state.parties.find((item) => item.id === partyId);
        emit("Selected " + (p ? p.name : partyId) + " in assembly inspector.");
      },
      selectLine(lineId) {
        selectedLineId = lineId;
        emit("Selected compliance line " + lineId + ".");
      },
      toggleAiMode(mode) {
        const next = mode || (state.aiMode === "offline" ? "assisted" : "offline");
        if (state.aiMode === next) return;
        state.aiMode = next;
        appendAudit(
          "MODE",
          "Loan Scope M-495",
          next === "offline"
            ? "Loan M-495 switched to OFFLINE / DETERMINISTIC ONLY. AI drafting disabled; deterministic math unchanged."
            : "Loan M-495 switched to AI-ASSISTED (draft explanation only). Deterministic hold and funding lock remain enforced."
        );
        emit("Loan M-495 mode set to " + next + ".");
      },
      toggleTitleCollection() {
        const title = state.parties.find((p) => p.id === "title");
        title.state = title.state === "COLLECTING" ? "READY" : "COLLECTING";
        title.artifact = title.state === "READY"
          ? "B/C Title & Recording ($2,980.00) — recording receipt verified"
          : "B/C Title & Recording ($2,980.00) — final clerk receipt pending";
        recomputePartyStates();
        appendAudit(
          "PARTY",
          "Title & Escrow",
          "Title & Escrow state updated to " + title.state + " (synthetic sandbox action)."
        );
        emit("Title & Escrow updated to " + title.state + ".");
      },
      draftNewProposalRevision(note) {
        const cleanNote = (note || "").trim() || "Re-verified $615.00 cure allocation and APR 7.1163% → 7.1288% disclosure packet.";
        state.proposals.forEach((p) => {
          if (p.status === "ACTIVE DRAFT") p.status = "SUPERSEDED";
        });
        state.proposalVersion += 1;
        state.proposals.push({
          version: state.proposalVersion,
          status: "ACTIVE DRAFT",
          summary: cleanNote,
          cure: 615.0,
          fc: 495.0,
          apr: "7.1163% → 7.1288%",
          author: state.aiMode === "assisted" ? "AI-Assisted Draft (M-495) · Unapproved" : "Officer Manual Draft · Unapproved"
        });
        state.approval.status = "PENDING_HUMAN_REVIEW";
        state.approval.attestationChecked = false;
        recomputePartyStates();
        appendAudit(
          "PROPOSAL",
          "Proposal Engine",
          "Created Proposal v" + state.proposalVersion + " (" + cleanNote + "). Human approval reset to PENDING."
        );
        emit("Created Proposal v" + state.proposalVersion + ". Separate human approval remains required.");
      },
      setAttestation(checked) {
        state.approval.attestationChecked = Boolean(checked);
        emit(checked ? "Human attestation confirmed." : "Human attestation cleared.");
      },
      setOfficerNote(note) {
        state.approval.officerNote = note;
      },
      recordHumanDecision(decision) {
        if (!state.approval.attestationChecked) {
          emit("Explicit attestation checkbox is required before recording a human decision.");
          return false;
        }
        state.approval.status = decision; // "APPROVED_FOR_REDISCLOSURE" | "RETURNED_FOR_REVISION"
        state.approval.decidedAt = "Synthetic Session · Proposal v" + state.proposalVersion;
        state.approval.decidedVersion = state.proposalVersion;
        recomputePartyStates();
        appendAudit(
          "HUMAN_GATE",
          "Closing Officer",
          "Recorded human disposition " + decision + " on Proposal v" + state.proposalVersion +
            (state.approval.officerNote ? " — Note: " + state.approval.officerNote : "") +
            ". Funding remains NEVER AVAILABLE."
        );
        emit("Recorded " + decision.replace(/_/g, " ") + " for Proposal v" + state.proposalVersion + ". Funding remains NEVER AVAILABLE.");
        return true;
      },
      resetSnapshot() {
        state = clone(BASE_SNAPSHOT);
        selectedPartyId = "arbiter";
        selectedLineId = "L3";
        emit("Reset to clean synthetic Specimen M-495 snapshot.");
      }
    };
  }

  global.ClosingControl = {
    createClosingStore,
    formatUsd
  };
})(window);
