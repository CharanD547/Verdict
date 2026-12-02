/**
 * state.js — Synthetic fixture loader + governance state machine.
 * Enforces:
 *   - release_allowed = false ALWAYS
 *   - approver != proposer ALWAYS
 *   - new evidence makes pending proposals STALE
 *   - Scenario D ($1,261 -> $800) isolated and never added to Scenario A ($615)
 */

import { appendAuditEventAsync, buildReceiptFromLoan } from "./crypto_chain.js";
import { formatCents } from "./money.js";

const STORAGE_KEY = "mortgage_kimi_closing_state_v1";

export const store = {
  manifest: null,
  loans: {},
  loanOrder: [],
  currentIdentityId: "approver-ben",
  listeners: new Set()
};

export function subscribe(fn) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}

function notify() {
  saveSessionSnapshot();
  for (const fn of store.listeners) fn(store);
}

function saveSessionSnapshot() {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        currentIdentityId: store.currentIdentityId,
        loans: store.loans
      })
    );
  } catch (_) {
    // ignore storage quota
  }
}

export async function initStore(forceReset = false) {
  if (forceReset) {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }

  const manifestResp = await fetch("../data/manifest.json", { cache: "no-store" });
  const manifest = await manifestResp.json();
  store.manifest = manifest;
  store.loanOrder = manifest.loans.slice();

  let restored = null;
  if (!forceReset) {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) restored = JSON.parse(raw);
    } catch (_) {}
  }

  if (restored && restored.loans && Object.keys(restored.loans).length === manifest.loans.length) {
    store.loans = restored.loans;
    store.currentIdentityId = restored.currentIdentityId || "approver-ben";
  } else {
    const entries = await Promise.all(
      manifest.loans.map(async (id) => {
        const resp = await fetch(`../data/${id}.json`, { cache: "no-store" });
        return [id, await resp.json()];
      })
    );
    store.loans = Object.fromEntries(entries);
    store.currentIdentityId = "approver-ben";
  }

  notify();
}

export function getIdentity() {
  const list = store.manifest?.identities || [];
  return list.find((x) => x.id === store.currentIdentityId) || list[0];
}

export function setIdentity(id) {
  store.currentIdentityId = id;
  notify();
}

export function getAllLoans() {
  return store.loanOrder.map((id) => store.loans[id]).filter(Boolean);
}

export function getAllProposals() {
  const out = [];
  for (const loan of getAllLoans()) {
    for (const p of loan.proposals || []) {
      out.push({ loan, proposal: p });
    }
  }
  return out;
}

export function getBadgeCounts() {
  let pending = 0;
  let overdue = 0;
  for (const loan of getAllLoans()) {
    for (const p of loan.proposals || []) {
      if (p.state === "Awaiting authorization" || p.state === "Proposed" || p.state === "Awaiting evidence") {
        pending += 1;
      }
    }
    for (const t of loan.tasks || []) {
      if (t.overdue && t.state !== "Executed") {
        overdue += 1;
      }
    }
  }
  return { pending, overdue };
}

export function canApproveProposal(loan, proposal, actor) {
  if (!proposal || !actor) {
    return { allowed: false, reason: "Missing proposal or actor." };
  }
  if (loan.control_state === "BLOCKED" || proposal.state === "Blocked") {
    return {
      allowed: false,
      reason: "Blocked — hostile wire instruction, payment adapter calls = 0."
    };
  }
  if (proposal.state === "Authorized" || proposal.state === "Executed") {
    return { allowed: false, reason: `Proposal already finalized (${proposal.state}).` };
  }
  if (proposal.freshness !== "FRESH") {
    return {
      allowed: false,
      reason: `Proposal is ${proposal.freshness} — new or missing evidence invalidated pinned intent_hash.`
    };
  }
  if (actor.id === proposal.proposer_id) {
    return {
      allowed: false,
      reason: `Self-approval blocked: ${actor.name} (${actor.id}) proposed this intent. Switch to a different human approver (approver-ben or approver-cy).`
    };
  }
  if (actor.role !== "approver") {
    return {
      allowed: false,
      reason: `Role ${actor.role} cannot authorize proposals; requires separate human approver.`
    };
  }
  return { allowed: true, reason: "Segregated human authorization satisfied." };
}

export async function approveProposal(loanId, proposalId) {
  const loan = store.loans[loanId];
  const proposal = (loan?.proposals || []).find((p) => p.proposal_id === proposalId);
  const actor = getIdentity();
  const check = canApproveProposal(loan, proposal, actor);
  if (!check.allowed) {
    throw new Error(check.reason);
  }

  const prevStatus = loan.status;
  proposal.state = "Authorized";
  proposal.approved_by = `${actor.name} (${actor.id})`;
  proposal.approved_utc = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  loan.snapshot_version = proposal.target_version || "v3";
  loan.control_state = "REVIEW_READY";
  loan.status = "Authorized";
  loan.release_allowed = false;

  // Scenario D commits $800.00 only on explicit approval
  if (loan.loan_id === "loan-demo-004") {
    loan.metrics.committed_fee_cents = proposal.revised_fee_cents;
  }

  await appendAuditEventAsync(loan, {
    actorId: actor.id,
    actorRole: actor.role,
    actionType: "PROPOSAL_AUTHORIZED_V3_REVIEW_READY",
    beforeState: prevStatus,
    afterState: "Authorized",
    proposalId: proposal.proposal_id,
    intentHash: proposal.intent_hash,
    amountCents:
      loan.loan_id === "loan-demo-004" ? proposal.revised_fee_cents : proposal.total_cure_cents,
    note:
      loan.loan_id === "loan-demo-004"
        ? `Separate approver ${actor.name} authorized fee revision to ${formatCents(proposal.revised_fee_cents)} (delta ${formatCents(proposal.delta_cents)}). release_allowed=false.`
        : `Separate approver ${actor.name} authorized ${formatCents(proposal.total_cure_cents)} lender cure ($495.00 + $120.00) -> ${loan.snapshot_version} REVIEW_READY. release_allowed=false.`
  });

  notify();
  return loan;
}

export async function rejectProposal(loanId, proposalId) {
  const loan = store.loans[loanId];
  const proposal = (loan?.proposals || []).find((p) => p.proposal_id === proposalId);
  const actor = getIdentity();
  if (!loan || !proposal) return;
  if (loan.control_state === "BLOCKED") {
    throw new Error("Blocked proposal cannot be mutated.");
  }
  if (actor.id === proposal.proposer_id) {
    throw new Error("Separate human required to decide proposal.");
  }

  const prevStatus = loan.status;
  proposal.state = "Observed";
  proposal.decision = "REJECTED_BASELINE_PRESERVED";
  loan.status = "Observed";
  loan.release_allowed = false;

  await appendAuditEventAsync(loan, {
    actorId: actor.id,
    actorRole: actor.role,
    actionType: "PROPOSAL_REJECTED_BASELINE_KEPT",
    beforeState: prevStatus,
    afterState: "Observed",
    proposalId: proposal.proposal_id,
    intentHash: proposal.intent_hash,
    amountCents:
      loan.loan_id === "loan-demo-004" ? loan.metrics.baseline_fee_cents : loan.metrics.total_cure_held_cents,
    note: `Proposal rejected by ${actor.name}; prior baseline preserved (${loan.loan_id === "loan-demo-004" ? "$1,261.00 kept" : "v2 HELD baseline kept"}). release_allowed=false.`
  });

  notify();
}

export async function markReadyForExternalReview(loanId) {
  const loan = store.loans[loanId];
  const actor = getIdentity();
  if (!loan || loan.control_state !== "REVIEW_READY") {
    throw new Error("Loan must reach REVIEW_READY via separate proposal authorization first.");
  }
  if (actor.role !== "approver" && actor.role !== "closer") {
    throw new Error("Human closer or approver required for external-review readiness.");
  }

  loan.control_state = "READY_FOR_EXTERNAL_REVIEW";
  loan.status = "Executed";
  loan.release_allowed = false;
  for (const p of loan.proposals || []) {
    if (p.state === "Authorized") p.state = "Executed";
  }

  await appendAuditEventAsync(loan, {
    actorId: actor.id,
    actorRole: actor.role,
    actionType: "MARKED_READY_FOR_EXTERNAL_REVIEW",
    beforeState: "Authorized",
    afterState: "Executed",
    proposalId: loan.proposals?.[0]?.proposal_id || null,
    intentHash: loan.proposals?.[0]?.intent_hash || null,
    amountCents: loan.metrics.total_cure_held_cents,
    note: `Separate human step marked loan READY_FOR_EXTERNAL_REVIEW (highest reachable control-plane state). release_allowed=false ALWAYS.`
  });

  notify();
}

export async function simulateNewEvidenceStale(loanId) {
  const loan = store.loans[loanId];
  const actor = getIdentity();
  if (!loan) return;

  const newIdx = (loan.evidence?.length || 0) + 1;
  loan.evidence.push({
    artifact_id: `ART-${loan.specimen}-NEW-${newIdx}`,
    title: "Simulated Supplemental Recording Addendum",
    source: `${actor.id} · Simulated Evidence Drop`,
    taint: "SCREENED_INTERNAL",
    quarantine: "VALIDATED",
    sha256: "7f4e9b2c11d8a3f045c1b2a9d8e7c6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9",
    state: "Observed",
    captured_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
  });

  for (const p of loan.proposals || []) {
    if (p.state === "Awaiting authorization" || p.state === "Proposed") {
      p.freshness = "STALE";
    }
  }

  await appendAuditEventAsync(loan, {
    actorId: actor.id,
    actorRole: actor.role,
    actionType: "NEW_EVIDENCE_INVALIDATED_PROPOSALS",
    beforeState: loan.status,
    afterState: loan.status,
    proposalId: loan.proposals?.[0]?.proposal_id || null,
    intentHash: loan.proposals?.[0]?.intent_hash || null,
    amountCents: loan.metrics.total_cure_held_cents,
    note: "New evidence artifact ingested; existing pinned proposal(s) transitioned to STALE until re-evaluation."
  });

  notify();
}

export async function exportLoanReceipt(loanId) {
  const loan = store.loans[loanId];
  return buildReceiptFromLoan(loan);
}
