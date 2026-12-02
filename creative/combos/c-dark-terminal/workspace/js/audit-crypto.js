/**
 * audit-crypto.js — Canonical JSON & WebCrypto SHA-256 hash chain engine.
 * Bit-for-bit aligned with tools/verify_receipt.py.
 */

export const GENESIS_HASH = "GENESIS:MORTGAGE-CONTROL-PLANE:V1";
const AUDIT_DOMAIN_PREFIX = "MORTGAGE_AUDIT_V1|";
const INTENT_DOMAIN_PREFIX = "MORTGAGE_INTENT_V1|";

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`);
  return `{${parts.join(",")}}`;
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function computeEventHash(event) {
  const body = {
    actor: event.actor,
    event_type: event.event_type,
    loan_id: event.loan_id,
    payload: event.payload,
    prev_hash: event.prev_hash,
    seq: event.seq,
    state: event.state,
    timestamp: event.timestamp,
  };
  return sha256Hex(AUDIT_DOMAIN_PREFIX + canonicalJson(body));
}

export async function computeIntentHash(intent) {
  const body = {
    destination: intent.destination,
    evaluation_hash: intent.evaluation_hash,
    expected_version: intent.expected_version,
    expires_at: intent.expires_at,
    loan_id: intent.loan_id,
    ops: intent.ops,
    proposer: intent.proposer,
    required_role: intent.required_role,
    risk: intent.risk,
    rule_pack_digest: intent.rule_pack_digest,
    snapshot_hash: intent.snapshot_hash,
  };
  return sha256Hex(INTENT_DOMAIN_PREFIX + canonicalJson(body));
}

export function buildReceiptFromLoan(loan) {
  const events = loan.audit_events || [];
  const headHash = events.length > 0 ? events[events.length - 1].event_hash : GENESIS_HASH;
  return {
    receipt_id: `rcpt-${loan.id}-v${loan.version}`,
    synthetic_only: true,
    release_allowed: false,
    highest_state: "READY_FOR_EXTERNAL_REVIEW",
    loan_id: loan.id,
    specimen: loan.specimen,
    borrower: loan.borrower,
    declared_event_count: events.length,
    head_hash: headHash,
    pinned_intent: loan.proposals && loan.proposals[0] ? loan.proposals[0] : null,
    events,
  };
}

export async function verifyReceiptInBrowser(receipt) {
  const errors = [];
  if (receipt.synthetic_only !== true) errors.push("Missing synthetic_only=true.");
  if (receipt.release_allowed !== false) errors.push("release_allowed must be false.");
  const events = receipt.events || [];
  if (events.length === 0) {
    errors.push("No audit events present.");
    return { ok: false, errors };
  }
  if (receipt.declared_event_count !== events.length) {
    errors.push(`Truncation detected: declared=${receipt.declared_event_count}, actual=${events.length}`);
  }
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (ev.seq !== i + 1) errors.push(`Event index ${i}: expected seq=${i + 1}, got ${ev.seq}`);
    if (ev.prev_hash !== expectedPrev) errors.push(`Seq ${i + 1}: prev_hash mismatch.`);
    const recomputed = await computeEventHash(ev);
    if (ev.event_hash !== recomputed) errors.push(`Seq ${i + 1}: hash mismatch.`);
    expectedPrev = ev.event_hash;
  }
  if (receipt.head_hash !== events[events.length - 1].event_hash) {
    errors.push("Head hash mismatch.");
  }
  if (receipt.pinned_intent) {
    const recomputedIntent = await computeIntentHash(receipt.pinned_intent);
    if (receipt.pinned_intent.intent_hash !== recomputedIntent) {
      errors.push("Pinned intent_hash mismatch.");
    }
  }
  return { ok: errors.length === 0, errors };
}

export function formatReceiptPlainText(receipt, verification) {
  const lines = [
    "================================================================================",
    "MORTGAGE CLOSING CONTROL PLANE — AUDIT RECEIPT (SYNTHETIC DEMO ONLY)",
    "================================================================================",
    `Receipt ID          : ${receipt.receipt_id}`,
    `Loan ID / Specimen  : ${receipt.loan_id} (${receipt.specimen})`,
    `Borrower (Synthetic): ${receipt.borrower}`,
    `Release Allowed     : ${String(receipt.release_allowed)}`,
    `Max Reachable State : ${receipt.highest_state}`,
    `Declared Events     : ${receipt.declared_event_count}`,
    `Genesis Anchor      : ${GENESIS_HASH}`,
    `Chain Head Hash     : ${receipt.head_hash}`,
  ];
  if (receipt.pinned_intent) {
    lines.push(`Pinned Intent Hash  : ${receipt.pinned_intent.intent_hash}`);
    lines.push(`Proposer            : ${receipt.pinned_intent.proposer}`);
    lines.push(`Required Approver   : ${receipt.pinned_intent.required_role} (must differ from proposer)`);
  }
  lines.push(
    `Verification Status : ${verification.ok ? "VALID (INTACT HASH CHAIN)" : "FAILED"}`
  );
  lines.push("--------------------------------------------------------------------------------");
  lines.push("EVENT CHAIN:");
  for (const ev of receipt.events || []) {
    lines.push(
      `[${String(ev.seq).padStart(2, "0")}] ${ev.timestamp} | ${String(ev.state).padEnd(22)} | ${ev.event_type}`
    );
    lines.push(`     actor     : ${ev.actor}`);
    lines.push(`     prev_hash : ${ev.prev_hash}`);
    lines.push(`     event_hash: ${ev.event_hash}`);
    lines.push(`     payload   : ${canonicalJson(ev.payload || {})}`);
  }
  lines.push("================================================================================");
  return lines.join("\n") + "\n";
}
