// SHA-256 hash chain: byte-for-byte the same canonical JSON as tools/verify_receipt.py.
export const GENESIS = "0".repeat(64);
const HASH_DOMAIN = "mortgage-audit-v1";
const INTENT_DOMAIN = "mortgage-intent-v1";

export function canon(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
}
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const intentHash = (intent) => sha256Hex(INTENT_DOMAIN + "\n" + canon(intent));
export const eventHash = (prev, body) => sha256Hex(HASH_DOMAIN + "\n" + prev + "\n" + canon(body));

export async function appendEvent(receipt, ev) {
  const prev = receipt.events.length ? receipt.events[receipt.events.length - 1].hash : GENESIS;
  const body = { seq: receipt.events.length + 1, ...ev, loan_id: receipt.loan_id };
  const hash = await eventHash(prev, body);
  const full = { ...body, prev_hash: prev, hash };
  return full;
}
export function withEvents(receipt, events) {
  const all = [...receipt.events, ...events];
  return { ...receipt, events: all, event_count: all.length, chain_head: all[all.length - 1].hash };
}

/** Returns { ok, problems[], bad: Set<seq> } */
export async function verifyReceipt(r) {
  const problems = [], bad = new Set();
  if (r.release_allowed !== false) problems.push("release_allowed must be false");
  let prev = GENESIS;
  for (let i = 0; i < r.events.length; i++) {
    const e = r.events[i], n = i + 1;
    if (e.seq !== n) { problems.push(`event #${n}: seq is ${e.seq}, expected ${n}`); bad.add(n); }
    if (e.prev_hash !== prev) { problems.push(`event #${n}: prev_hash does not match the previous event`); bad.add(n); }
    const body = {}; for (const k of Object.keys(e)) if (k !== "prev_hash" && k !== "hash") body[k] = e[k];
    if (e.hash !== await eventHash(e.prev_hash, body)) { problems.push(`event #${n} (${e.type}): hash mismatch, content was altered`); bad.add(n); }
    if (e.type === "proposal.created" && e.data.intent_hash !== await intentHash(e.data.intent)) {
      problems.push(`event #${n}: intent_hash does not match the intent it pins`); bad.add(n);
    }
    prev = e.hash;
  }
  if (r.event_count !== r.events.length) problems.push(`header event_count ${r.event_count} != ${r.events.length} events`);
  if (r.chain_head !== prev) problems.push("header chain_head does not match the last event hash");
  return { ok: problems.length === 0, problems, bad };
}

export function receiptToText(r) {
  const L = [
    "MORTGAGE CLOSING CONTROL PLANE -- AUDIT RECEIPT (SYNTHETIC DATA, NOT A REAL LOAN)",
    `loan_id       : ${r.loan_id}`, `format        : ${r.format}`, "release_allowed: false",
    `event_count   : ${r.event_count}`, `chain_head    : ${r.chain_head}`, `hash_rule     : ${r.hash_rule}`, "-".repeat(78),
  ];
  for (const e of r.events) L.push(
    `#${String(e.seq).padEnd(3)} ${e.ts}  ${e.type}`, `     actor : ${e.actor} (${e.role})`, `     note  : ${e.summary}`,
    `     data  : ${canon(e.data)}`, `     prev  : ${e.prev_hash}`, `     hash  : ${e.hash}`);
  L.push("-".repeat(78), "Tamper evidence, not WORM storage. Verify with tools/verify_receipt.py (stdlib only).");
  return L.join("\n") + "\n";
}
