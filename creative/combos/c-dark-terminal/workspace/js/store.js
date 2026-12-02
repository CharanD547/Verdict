/**
 * store.js — Reactive synthetic state store for COMBO C Dark Terminal.
 * Loaded strictly from ../data/loans.json. No backend calls required,
 * zero invented product numbers, real WebCrypto SHA-256 chain updates on decisions.
 */

import { computeEventHash, computeIntentHash } from "./audit-crypto.js";
import { sumCents, diffCents } from "./format.js";

const listeners = new Set();

export const store = {
  loaded: false,
  meta: null,
  loans: [],
  activeLoanId: "loan-demo-001",
  activeTab: "overview",
  activePrincipalId: "approver-ben",
  privacyMasked: false, // MUST default OFF
  density: "standard",
  sidebarCollapsed: false,

  // Portfolio table state
  search: "",
  statusFilter: "ALL",
  sorts: [{ key: "id", dir: "asc" }],
  visibleCols: {
    specimen: true,
    borrower: true,
    scenario: true,
    state: true,
    cureHeld: true,
    aprDti: true,
    dueDate: true,
    actions: true,
  },
  selectedLoanIds: new Set(),
  page: 1,
  pageSize: 4,

  // Cure simulator (illustrative what-if on $120.00 bucket, Scenario A)
  simBucketExcessCents: 12000,
  simIncludeBoxA: true,

  // Held signal selection
  heldSelectedLoanId: "loan-demo-001",

  // Approvals selection
  selectedApprovalLoanId: "loan-demo-001",

  // Audit tail viewer
  auditTailPaused: false,
  auditFilterState: "ALL",
  auditSearch: "",
  liveTailTicks: [],
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  listeners.forEach((fn) => fn(store));
}

export async function initStore() {
  if (store.loaded) return store;
  const res = await fetch("../data/loans.json");
  if (!res.ok) throw new Error(`Failed to load loans.json (${res.status})`);
  const data = await res.json();
  store.meta = data.meta;
  store.loans = data.loans;
  store.loaded = true;
  seedInitialTail();
  notify();
  return store;
}

function seedInitialTail() {
  const entries = [];
  for (const loan of store.loans) {
    for (const ev of loan.audit_events || []) {
      entries.push({ ...ev, specimen: loan.specimen });
    }
  }
  entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  store.liveTailTicks = entries;
}

export function getLoan(id) {
  return store.loans.find((l) => l.id === id) || store.loans[0];
}

export function getPrincipal() {
  const list = store.meta?.principals || [];
  return list.find((p) => p.id === store.activePrincipalId) || list[0];
}

export function getCounts() {
  let pending = 0;
  let overdue = 0;
  for (const loan of store.loans) {
    if (loan.overdue) overdue += 1;
    const activeProp = (loan.proposals || []).find(
      (p) => p.state === "Awaiting authorization" || p.state === "Proposed"
    );
    if (activeProp || loan.state === "Awaiting evidence") {
      pending += 1;
    }
  }
  return { pending, overdue };
}

export function getLoanCureCents(loan) {
  return sumCents(loan.box_a_breach_cents || 0, loan.bucket_10_excess_cents || 0);
}

export function setActivePrincipal(id) {
  store.activePrincipalId = id;
  notify();
}

export function togglePrivacyMask() {
  store.privacyMasked = !store.privacyMasked;
  document.documentElement.dataset.privacy = store.privacyMasked ? "masked" : "off";
  notify();
  return store.privacyMasked;
}

export function setDensity(density) {
  store.density = density;
  document.documentElement.dataset.density = density;
  notify();
}

export async function appendAuditEvent(loan, actor, eventType, state, payload) {
  const events = loan.audit_events || [];
  const prevHash =
    events.length > 0 ? events[events.length - 1].event_hash : "GENESIS:MORTGAGE-CONTROL-PLANE:V1";
  const ev = {
    seq: events.length + 1,
    loan_id: loan.id,
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    actor,
    event_type: eventType,
    state,
    payload,
    prev_hash: prevHash,
    event_hash: "",
  };
  ev.event_hash = await computeEventHash(ev);
  events.push(ev);
  loan.audit_head_hash = ev.event_hash;
  store.liveTailTicks.push({ ...ev, specimen: loan.specimen });
  return ev;
}

/**
 * Simulate new evidence arrival -> invalidates active proposal (FRESH -> STALE).
 */
export async function simulateNewEvidence(loanId) {
  const loan = getLoan(loanId);
  if (!loan) return null;
  const prop = loan.proposals && loan.proposals[0];
  if (prop) {
    prop.freshness = "STALE";
    prop.stale_reason = "New evidence ingested after intent_hash pin.";
  }
  loan.evidence.push({
    id: `art-${loan.id}-sup-${loan.evidence.length + 1}`,
    name: "Updated_closing_fee_worksheet_v2b.pdf",
    source: "Counterparty Supplement",
    pointer: "Section B / Supplemental",
    state: "Observed",
    tainted: false,
    sha256: "e81f29a0c74d1b53092a1f4c7e8b9012a345c678d901e234f5678901abcdef12",
    note: "Arrived post-proposal; deterministic freshness guard marked active proposal STALE.",
  });
  await appendAuditEvent(loan, "ingest-worker", "NEW_EVIDENCE_INVALIDATED_PROPOSAL", "Observed", {
    proposal_id: prop ? prop.id : null,
    freshness: "STALE",
    release_allowed: false,
  });
  notify();
  return loan;
}

/**
 * Human decision on a proposal (enforces approver !== proposer, freshness === 'FRESH', release_allowed=false).
 */
export async function decideProposal(loanId, proposalId, decision) {
  const loan = getLoan(loanId);
  const principal = getPrincipal();
  const prop = (loan.proposals || []).find((p) => p.id === proposalId);
  if (!loan || !prop) return { ok: false, error: "Proposal not found." };

  if (principal.role === "auditor") {
    return { ok: false, error: "Read-only auditor cannot decide proposals." };
  }
  if (principal.id === prop.proposer) {
    return {
      ok: false,
      error: `Segregation-of-duties violation: proposer ${prop.proposer} cannot approve or reject own proposal.`,
    };
  }
  if (decision === "APPROVE" && prop.freshness !== "FRESH") {
    return {
      ok: false,
      error: "Proposal is STALE due to new evidence. Re-evaluate before authorizing.",
    };
  }

  if (decision === "APPROVE") {
    prop.state = "Authorized";
    prop.approved_by = principal.label;
    loan.version = prop.next_version;
    loan.state = "Authorized";
    loan.substate = prop.next_state || "REVIEW_READY";
    loan.pending_action = false;
    loan.overdue = false;
    if (loan.id === "loan-demo-004") {
      // Scenario D regression: commits $800 upon approval (never added to A)
      loan.regression_committed_cents = loan.regression_fee_after_cents;
      loan.substate = "READY_FOR_EXTERNAL_REVIEW";
    }
    await appendAuditEvent(loan, principal.id, "PROPOSAL_APPROVED_BY_HUMAN", "Authorized", {
      proposal_id: prop.id,
      intent_hash: prop.intent_hash,
      proposer: prop.proposer,
      approver: principal.id,
      new_version: loan.version,
      next_state: loan.substate,
      release_allowed: false,
    });
  } else {
    prop.state = "Blocked";
    prop.rejected_by = principal.label;
    loan.pending_action = false;
    await appendAuditEvent(loan, principal.id, "PROPOSAL_REJECTED_BASELINE_KEPT", "Blocked", {
      proposal_id: prop.id,
      intent_hash: prop.intent_hash,
      proposer: prop.proposer,
      reviewer: principal.id,
      baseline_version: loan.version,
      release_allowed: false,
    });
  }
  notify();
  return { ok: true };
}

/**
 * Bulk review-queue action (queues selected eligible items for human approver review — NEVER releases).
 */
export async function queueBulkReview(loanIds) {
  const principal = getPrincipal();
  const queued = [];
  for (const id of loanIds) {
    const loan = getLoan(id);
    if (!loan) continue;
    await appendAuditEvent(loan, principal.id, "QUEUED_FOR_HUMAN_REVIEW", loan.state, {
      queued_by: principal.id,
      release_allowed: false,
    });
    queued.push(id);
  }
  store.selectedLoanIds.clear();
  notify();
  return queued;
}

/**
 * Advance one simulated deterministic tail event (from fixture history replay).
 */
let tailCursor = 0;
export function emitSimulatedTailTick() {
  if (store.auditTailPaused || store.loans.length === 0) return;
  const loan = store.loans[tailCursor % store.loans.length];
  tailCursor += 1;
  let spec = null;
  if (loan.id === "loan-demo-001") {
    spec = {
      type: "ARBITER_FRESHNESS_CHECK",
      state: loan.state,
      payload: { cure_cents: getLoanCureCents(loan), release_allowed: false },
    };
  } else if (loan.id === "loan-demo-002") {
    spec = {
      type: "PEER_ORIGIN_POLL",
      state: loan.state,
      payload: { peer: "harborline:8082", dti_bps: loan.dti_after_bps },
    };
  } else if (loan.id === "loan-demo-003") {
    spec = {
      type: "FIREWALL_INVARIANT_PROBE",
      state: "Blocked",
      payload: { payment_adapter_calls: 0, taint_blocked: true },
    };
  } else if (loan.id === "loan-demo-004") {
    spec = {
      type: "REGRESSION_ISOLATION_ASSERT",
      state: loan.state,
      payload: {
        before_cents: loan.regression_fee_before_cents,
        after_cents: loan.regression_fee_after_cents,
        delta_cents: diffCents(loan.regression_fee_after_cents, loan.regression_fee_before_cents),
      },
    };
  }
  if (!spec) return;
  const prev = store.liveTailTicks[store.liveTailTicks.length - 1];
  store.liveTailTicks.push({
    seq: store.liveTailTicks.length + 1,
    loan_id: loan.id,
    specimen: loan.specimen,
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    actor: "audit-tail-monitor",
    event_type: spec.type,
    state: spec.state,
    payload: spec.payload,
    prev_hash: prev ? prev.event_hash : "GENESIS",
    event_hash: loan.audit_head_hash,
  });
  if (store.liveTailTicks.length > 80) {
    store.liveTailTicks.shift();
  }
  notify();
}
