/**
 * crypto_chain.js — Browser SHA-256 hash-chain generator & verifier.
 * Produces deterministic UTF-8 canonical JSON byte-for-byte identical to tools/verify_receipt.py.
 */

export const GENESIS_HASH = "0".repeat(64);
const EVENT_DOMAIN = "MORTGAGE-CONTROL-PLANE-AUDIT-V1\n";
const RECEIPT_DOMAIN = "MORTGAGE-CONTROL-PLANE-RECEIPT-V1\n";

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return (
    "{" +
    keys
      .filter((k) => value[k] !== undefined)
      .map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k]))
      .join(",") +
    "}"
  );
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeEventHash(ev) {
  const payload = {
    seq: ev.seq,
    event_id: ev.event_id,
    timestamp_utc: ev.timestamp_utc,
    loan_id: ev.loan_id,
    snapshot_version: ev.snapshot_version,
    actor_id: ev.actor_id,
    actor_role: ev.actor_role,
    action_type: ev.action_type,
    before_state: ev.before_state,
    after_state: ev.after_state,
    proposal_id: ev.proposal_id ?? null,
    intent_hash: ev.intent_hash ?? null,
    amount_cents: ev.amount_cents ?? null,
    release_allowed: ev.release_allowed,
    note: ev.note,
    prev_hash: ev.prev_hash
  };
  return sha256Hex(EVENT_DOMAIN + canonicalJson(payload));
}

export async function buildReceiptFromLoan(loan) {
  const events = loan.audit_events || [];
  const headHash = events.length ? events[events.length - 1].event_hash : GENESIS_HASH;
  const m = loan.metrics;
  const receipt = {
    receipt_version: "1.0",
    synthetic_only: true,
    loan_id: loan.loan_id,
    specimen: loan.specimen,
    snapshot_version: loan.snapshot_version,
    highest_state: loan.highest_reachable_state,
    release_allowed: false,
    generated_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    box_a_breach_cents: m.box_a_breach_cents,
    bucket_10pct_excess_cents: m.bucket_10pct_excess_cents,
    total_cure_held_cents: m.box_a_breach_cents + m.bucket_10pct_excess_cents,
    finance_charge_understatement_cents: m.finance_charge_understatement_cents,
    apr_disclosed: m.apr_disclosed,
    apr_computed: m.apr_computed,
    head_hash: headHash,
    events: events
  };
  const summary = {
    loan_id: receipt.loan_id,
    specimen: receipt.specimen,
    snapshot_version: receipt.snapshot_version,
    highest_state: receipt.highest_state,
    release_allowed: receipt.release_allowed,
    box_a_breach_cents: receipt.box_a_breach_cents,
    bucket_10pct_excess_cents: receipt.bucket_10pct_excess_cents,
    total_cure_held_cents: receipt.total_cure_held_cents,
    finance_charge_understatement_cents: receipt.finance_charge_understatement_cents,
    apr_disclosed: receipt.apr_disclosed,
    apr_computed: receipt.apr_computed,
    head_hash: receipt.head_hash,
    event_count: receipt.events.length
  };
  receipt.receipt_sha256 = await sha256Hex(RECEIPT_DOMAIN + canonicalJson(summary));
  return receipt;
}

export async function verifyReceiptAsync(receipt) {
  const errors = [];
  if (receipt.release_allowed !== false) {
    errors.push("release_allowed must be false");
  }
  if (receipt.box_a_breach_cents + receipt.bucket_10pct_excess_cents !== receipt.total_cure_held_cents) {
    errors.push("Total cure sum invariant mismatch");
  }
  const events = receipt.events || [];
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.seq !== i + 1) errors.push(`Sequence mismatch at index ${i + 1}`);
    if (ev.prev_hash !== expectedPrev) errors.push(`Prev hash break at seq ${ev.seq}`);
    const expectedHash = await computeEventHash(ev);
    if (ev.event_hash !== expectedHash) errors.push(`Hash mismatch at seq ${ev.seq}`);
    expectedPrev = ev.event_hash;
  }
  if (receipt.head_hash !== expectedPrev) {
    errors.push("Head hash mismatch");
  }
  return { ok: errors.length === 0, errors };
}

export async function appendAuditEventAsync(loan, opts) {
  const events = loan.audit_events;
  const seq = events.length + 1;
  const prevHash = events.length ? events[events.length - 1].event_hash : GENESIS_HASH;
  const ev = {
    seq,
    event_id: `EVT-${loan.loan_id.slice(-3)}-${String(seq).padStart(2, "0")}`,
    timestamp_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    loan_id: loan.loan_id,
    snapshot_version: loan.snapshot_version,
    actor_id: opts.actorId,
    actor_role: opts.actorRole,
    action_type: opts.actionType,
    before_state: opts.beforeState,
    after_state: opts.afterState,
    proposal_id: opts.proposalId ?? null,
    intent_hash: opts.intentHash ?? null,
    amount_cents: opts.amountCents ?? null,
    release_allowed: false,
    note: opts.note,
    prev_hash: prevHash
  };
  ev.event_hash = await computeEventHash(ev);
  events.push(ev);
  return ev;
}

export function renderReceiptPlainText(receipt, formatCents) {
  const lines = [
    "========================================================================",
    "MORTGAGE CLOSING CONTROL PLANE - ARCHIVAL AUDIT RECEIPT (SYNTHETIC)",
    "========================================================================",
    `Loan ID           : ${receipt.loan_id} (${receipt.specimen})`,
    `Snapshot Version  : ${receipt.snapshot_version}`,
    `Highest State     : ${receipt.highest_state}`,
    `Release Allowed   : ${String(receipt.release_allowed)} (non-funding control plane)`,
    `Generated UTC     : ${receipt.generated_utc}`,
    "------------------------------------------------------------------------",
    "DETERMINISTIC COMPLIANCE FIGURES (INTEGER CENTS)",
    `  Box A Zero-Tolerance Breach          : ${formatCents(receipt.box_a_breach_cents)}`,
    `  10% Fee Bucket Excess                : ${formatCents(receipt.bucket_10pct_excess_cents)}`,
    `  Total Lender Cure Held (A + 10%)     : ${formatCents(receipt.total_cure_held_cents)}`,
    `  Finance-Charge Understatement (SEP.) : ${formatCents(receipt.finance_charge_understatement_cents)}  [NEVER NETTED]`,
    `  APR Disclosed -> Computed            : ${receipt.apr_disclosed} -> ${receipt.apr_computed}`,
    "------------------------------------------------------------------------",
    `HASH-CHAINED AUDIT LOG (${receipt.events.length} EVENTS)`
  ];
  for (const ev of receipt.events) {
    const amt = Number.isInteger(ev.amount_cents) ? formatCents(ev.amount_cents) : "-";
    lines.push(
      `[${String(ev.seq).padStart(2, "0")}] ${ev.timestamp_utc}  ${ev.event_id}  ${ev.action_type}`,
      `     Actor  : ${ev.actor_id} (${ev.actor_role})`,
      `     State  : ${ev.before_state} -> ${ev.after_state}  |  Amount: ${amt}`,
      `     Intent : ${ev.intent_hash || "-"}`,
      `     Prev   : ${ev.prev_hash}`,
      `     Hash   : ${ev.event_hash}`,
      `     Note   : ${ev.note}`,
      ""
    );
  }
  lines.push(
    "------------------------------------------------------------------------",
    `Chain Head SHA-256 : ${receipt.head_hash}`,
    `Receipt Seal SHA256: ${receipt.receipt_sha256}`,
    "========================================================================"
  );
  return lines.join("\n") + "\n";
}
