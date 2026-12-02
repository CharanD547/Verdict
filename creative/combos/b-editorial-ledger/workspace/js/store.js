// Data + local demo state. Fixtures are static JSON (synthetic). Decisions are LOCAL to this browser (localStorage),
// recorded as real hash-chained audit events. release_allowed is false and there is no release path at all.
import { appendEvent, withEvents, intentHash } from "./hash.js";

export const DEMO_CLOCK = "2026-12-02T15:00:00Z";   // fixed so expiry/freshness are deterministic
const KEY = "b-ledger-v1";
const COLUMNS = ["awaiting_evidence", "held", "review_ready", "ready_for_external_review"];
export const COLUMN_LABEL = {
  awaiting_evidence: "Awaiting evidence", held: "Held", review_ready: "Review ready",
  ready_for_external_review: "Ready for external review",
};
export { COLUMNS };

let data = null;
let local = { actor: "closer-ana", decisions: {}, extra: {}, stale: {}, extraProposals: {}, taskCols: {}, versionBump: {}, clock: 0 };
const listeners = new Set();

function persist() { try { localStorage.setItem(KEY, JSON.stringify(local)); } catch { /* storage may be blocked */ } }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { persist(); listeners.forEach((f) => f()); }

export async function init() {
  const [loans, ...rec] = await Promise.all([
    fetch("../data/loans.json").then((r) => r.json()),
    ...["001", "002", "003", "004"].map((n) => fetch(`../data/receipts/loan-demo-${n}.json`).then((r) => r.json())),
  ]);
  data = { ...loans, receipts: Object.fromEntries(rec.map((r) => [r.loan_id, r])) };
  try { const raw = localStorage.getItem(KEY); if (raw) local = { ...local, ...JSON.parse(raw) }; } catch { /* ignore */ }
  return data;
}
export const people = () => data.people;
export const person = (id) => data.people.find((p) => p.id === id) || { id, name: id, role: "Unknown" };
export const actor = () => person(local.actor);
export function setActor(id) { local.actor = id; emit(); }
export function resetDemo() {
  local = { actor: local.actor, decisions: {}, extra: {}, stale: {}, extraProposals: {}, taskCols: {}, versionBump: {}, clock: 0 };
  emit();
}
export const hasLocalChanges = () => Object.keys(local.decisions).length + Object.keys(local.stale).length +
  Object.keys(local.extraProposals).length + Object.keys(local.taskCols).length > 0;

function nextTs() {
  local.clock += 1;
  const base = Date.parse(DEMO_CLOCK) + local.clock * 60000;
  return new Date(base).toISOString().replace(/\.\d{3}Z$/, "Z");
}

// ---- proposals -------------------------------------------------------------------------------------------------
function proposalWithState(p, loan) {
  const dec = local.decisions[p.id];
  let status = p.status, fresh = p.fresh;
  if (local.stale[p.id]) { status = "STALE"; fresh = false; }
  if (dec) status = dec.decision === "approve" ? "AUTHORIZED" : "REJECTED";
  return { ...p, status, fresh, decision: dec || null, loan_id: loan.id };
}
export function proposalsOf(loan) {
  const base = loan.proposals.map((p) => proposalWithState(p, loan));
  const extra = (local.extraProposals[loan.id] || []).map((p) => proposalWithState(p, loan));
  return [...base, ...extra];
}
export const allProposals = () => data.loans.flatMap(proposalsOf);
export const findProposal = (id) => allProposals().find((p) => p.id === id);

export function loanState(loan) {
  const props = proposalsOf(loan);
  if (loan.state === "blocked") return "blocked";
  const executed = props.find((p) => p.status === "AUTHORIZED");
  if (executed) return "executed";
  if (props.some((p) => p.status === "PENDING" && !p.awaiting_evidence)) return "awaiting_authorization";
  if (props.some((p) => p.status === "PENDING" && p.awaiting_evidence)) return "awaiting_evidence";
  if (props.some((p) => p.status === "STALE")) return "observed";
  return props.some((p) => p.status === "REJECTED") ? "observed" : loan.state;
}
export const loanVersion = (loan) => loan.version + (local.versionBump[loan.id] || 0) +
  (proposalsOf(loan).some((p) => p.status === "AUTHORIZED") ? 1 : 0);
export function loanHold(loan) {
  if (loan.hold === "BLOCKED") return "BLOCKED";
  return proposalsOf(loan).some((p) => p.status === "AUTHORIZED") ? "REVIEW_READY" : "HELD";
}
export const pendingCount = () => allProposals().filter((p) => p.status === "PENDING" && !p.awaiting_evidence).length;

/** Client-side gate mirroring the server rules. Returns {ok, reasons[]}. */
export function canDecide(p, who) {
  const reasons = [];
  if (who.role !== "Approver") reasons.push(`Role ${who.role} cannot decide proposals; an Approver is required.`);
  if (who.id === p.proposer.id) reasons.push("Self-approval blocked: the approver must differ from the proposer.");
  if (p.status === "BLOCKED") reasons.push("Blocked by the proposal firewall. No approver can authorize it.");
  if (p.status === "STALE") reasons.push("STALE: new evidence arrived after this proposal was pinned. Re-propose.");
  if (p.awaiting_evidence && p.status === "PENDING") reasons.push("Awaiting evidence: required evidence has not arrived.");
  if (p.decision) reasons.push(`Already decided (${p.decision.decision}) by ${p.decision.by}.`);
  if (Date.parse(p.intent.expires_at) < Date.parse(DEMO_CLOCK)) reasons.push("Expired.");
  return { ok: reasons.length === 0, reasons };
}

export async function decide(proposalId, who, decision, typed) {
  const p = findProposal(proposalId);
  const gate = canDecide(p, who);
  if (!gate.ok) throw new Error(gate.reasons[0]);
  if ((typed || "").trim().toLowerCase() !== p.intent_hash.slice(0, 8)) throw new Error("intent_hash confirmation does not match.");
  if (await intentHash(p.intent) !== p.intent_hash) throw new Error("intent_hash does not match the stored intent.");
  const loan = loanById(p.loan_id);
  let receipt = await receiptOf(loan.id);
  const evs = [];
  const base = { actor: who.id, role: who.role };
  const e1 = await appendEvent(receipt, { ts: nextTs(), ...base, type: decision === "approve" ? "decision.approved" : "decision.rejected",
    summary: `${p.id} ${decision === "approve" ? "approved" : "rejected"} by ${who.name} (${who.role}); proposer ${p.proposer.name} (${p.proposer.role})`,
    data: { proposal_id: p.id, intent_hash: p.intent_hash, expected_version: p.intent.expected_version,
            proposer: p.proposer.id, approver: who.id } });
  evs.push(e1); receipt = withEvents(receipt, [e1]);
  if (decision === "approve") {
    const e2 = await appendEvent(receipt, { ts: nextTs(), actor: "system", role: "System", type: "commit.version_written",
      summary: `Version ${p.intent.expected_version + 1} written; re-evaluation REVIEW_READY. release_allowed=false`,
      data: { proposal_id: p.id, new_version: p.intent.expected_version + 1, hold: "REVIEW_READY", release_allowed: false } });
    evs.push(e2);
  }
  local.extra[loan.id] = [...(local.extra[loan.id] || []), ...evs];
  local.decisions[p.id] = { decision, by: who.id, ts: evs[0].ts };
  emit();
}

/** New evidence arrives -> every PENDING proposal on the loan is pinned to an older version => STALE. */
export async function simulateNewEvidence(loanId) {
  const loan = loanById(loanId);
  const pend = proposalsOf(loan).filter((p) => p.status === "PENDING");
  if (!pend.length) return;
  const receipt = await receiptOf(loanId);
  const e = await appendEvent(receipt, { ts: nextTs(), actor: "title-tom", role: "Title peer", type: "evidence.received",
    summary: "New evidence received; pending proposals pinned to the previous version are STALE",
    data: { new_version: loanVersion(loan) + 1, stale: pend.map((p) => p.id) } });
  local.extra[loanId] = [...(local.extra[loanId] || []), e];
  pend.forEach((p) => { local.stale[p.id] = true; });
  local.versionBump[loanId] = (local.versionBump[loanId] || 0) + 1;
  emit();
}

/** Re-propose a STALE proposal: same ops, new pinned version, NEW intent_hash. */
export async function repropose(proposalId, who) {
  const p = findProposal(proposalId);
  const loan = loanById(p.loan_id);
  const n = (local.extraProposals[loan.id] || []).length + 1;
  const intent = { ...p.intent, proposal_id: `${p.id}-r${n}`, expected_version: loanVersion(loan) };
  const hash = await intentHash(intent);
  const np = { ...p, id: intent.proposal_id, status: "PENDING", fresh: true, pinned_version: intent.expected_version, intent,
    intent_hash: hash, proposer: { id: who.id, name: who.name, role: who.role } };
  const receipt = await receiptOf(loan.id);
  const e = await appendEvent(receipt, { ts: nextTs(), actor: who.id, role: who.role, type: "proposal.created",
    summary: `${np.id} re-proposed, pinned to version ${np.pinned_version}`,
    data: { proposal_id: np.id, intent, intent_hash: hash } });
  local.extra[loan.id] = [...(local.extra[loan.id] || []), e];
  local.extraProposals[loan.id] = [...(local.extraProposals[loan.id] || []), np];
  emit();
}

// ---- loans / receipts / tasks ----------------------------------------------------------------------------------
export const loans = () => data.loans;
export const loanById = (id) => data.loans.find((l) => l.id === id);
export async function receiptOf(loanId) {
  const base = data.receipts[loanId];
  const extra = local.extra[loanId] || [];
  return extra.length ? withEvents(base, extra) : base;
}
export const baseReceipt = (loanId) => data.receipts[loanId];

export function tasks() {
  return data.loans.flatMap((l) => l.tasks.map((t) => ({ ...t, loan_id: l.id, column: local.taskCols[t.id] || t.column })));
}
export function moveTask(taskId, column) {
  const t = tasks().find((x) => x.id === taskId);
  if (!t) return { ok: false, reason: "Unknown task." };
  if (!COLUMNS.includes(column)) return { ok: false, reason: "Unknown column." };
  const loan = loanById(t.loan_id);
  const idxTo = COLUMNS.indexOf(column);
  if (loanState(loan) === "blocked" && idxTo > COLUMNS.indexOf("held"))
    return { ok: false, reason: `${loan.id} is Blocked by the firewall; its tasks cannot advance past Held.` };
  if (column === "ready_for_external_review" && !["executed"].includes(loanState(loan)))
    return { ok: false, reason: `${loan.id} has no authorized proposal yet; Ready for external review needs a separate human decision first.` };
  local.taskCols[taskId] = column; emit();
  return { ok: true };
}
