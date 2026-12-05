// Audit chain explorer for one loan: server verification, independent in-browser verification, export.

import { h, mount, section, table, when, who, mono, shortHash, toast, kv, announce } from "../dom.js";
import { errorState, loading } from "../states.js";

const GENESIS = "0".repeat(64);
const DOMAIN = "mortgage-cp/audit/v1";

/** Same canonical form as tools/verify_audit.py: sorted keys, no whitespace, UTF-8. */
function canonical(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
}

async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyInBrowser(items) {
  let prev = GENESIS;
  let seq = 1;
  const enc = new TextEncoder();
  for (const e of items) {
    if (e.seq !== seq) return { valid: false, reason: `sequence gap at ${seq}` };
    if (e.prev_hash !== prev) return { valid: false, reason: `prev_hash mismatch at seq ${seq}` };
    const { event_hash: _omit, ...body } = e;
    const payload = new Uint8Array([...enc.encode(DOMAIN), 0, ...enc.encode(canonical(body))]);
    const digest = await sha256Hex(payload);
    if (digest !== e.event_hash) return { valid: false, reason: `event_hash mismatch at seq ${seq}` };
    prev = e.event_hash;
    seq += 1;
  }
  return { valid: true, reason: `${seq - 1} events verified in this browser; head ${shortHash(prev, 16)}` };
}

export async function auditPanel(api, loanId, container) {
  mount(container, loading("Loading audit chain"));
  let items, server;
  try {
    const [log, v] = await Promise.all([api.audit(loanId), api.verifyAudit(loanId)]);
    items = log.items;
    server = v;
  } catch (err) { mount(container, errorState(err, () => auditPanel(api, loanId, container))); return; }

  let selectedSeq = null;
  const local = h("span", { class: "hint" }, "Not run yet");
  const filter = h("select", { class: "select", "aria-label": "Filter by event type", onchange: () => paintRows() },
    h("option", { value: "" }, "All event types"), [...new Set(items.map((e) => e.event_type))].sort().map((t) => h("option", { value: t }, t)));
  const search = h("input", { type: "search", class: "input", placeholder: "Filter by actor, correlation, or hash", "aria-label": "Filter audit events", oninput: () => paintRows() });
  const resetBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm", hidden: true, onclick: () => {
    filter.value = "";
    search.value = "";
    paintRows();
    announce("Audit filters cleared.");
  } }, "Reset filters");
  const rows = h("div");
  const detail = h("div", { "aria-live": "polite" });

  mount(container,
    h("div", { class: "verify-row" },
      h("div", { class: `verify ${server.valid ? "verify-ok" : "verify-bad"}`, role: "status" },
        h("strong", {}, server.valid ? "Chain verified by server" : "Chain verification FAILED"),
        h("span", {}, `${server.checked} events · head `, mono(shortHash(server.head_hash, 16), server.head_hash)),
        server.valid ? null : h("span", {}, `First bad sequence ${server.first_bad_seq}: ${server.reason}`)),
      h("div", { class: "verify" },
        h("strong", {}, "Independent check"), local,
        h("button", { type: "button", class: "btn btn-sm", onclick: async () => {
          mount(local, "Recomputing SHA-256 for every envelope…");
          const r = await verifyInBrowser(items);
          mount(local, h("span", { class: r.valid ? "t-ok" : "t-block" }, r.valid ? "Valid. " : "Invalid. ", r.reason));
          announce(r.valid ? `Audit chain verified: ${r.reason}` : `Audit chain invalid: ${r.reason}`);
        } }, "Verify in this browser")),
      h("div", { class: "verify" },
        h("strong", {}, "Export"), h("span", { class: "hint" }, "Verify offline: python tools/verify_audit.py <file>"),
        h("button", { type: "button", class: "btn btn-sm", onclick: async () => {
          try {
            const exp = await api.auditExport(loanId);
            const blob = new Blob([JSON.stringify(exp, null, 2)], { type: "application/json" });
            const a = h("a", { href: URL.createObjectURL(blob), download: `audit-${loanId}.json` });
            document.body.append(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            toast("Audit export downloaded.", "ok");
          } catch (err) { toast(err.message, "block"); }
        } }, "Download JSON"))),
    h("p", { class: "hint" }, "A per-loan SHA-256 hash chain gives tamper evidence. It is not WORM storage and not a legal record system."),
    h("div", { class: "toolbar" }, filter, search, resetBtn), rows, detail);

  function paintRows() {
    const t = filter.value;
    const q = search.value.trim().toLowerCase();
    resetBtn.hidden = !t && !q;
    const list = items.filter((e) => (!t || e.event_type === t) && (!q
      || String(e.event_type || "").toLowerCase().includes(q)
      || String(e.actor_ref || "").toLowerCase().includes(q)
      || String(e.correlation_id || "").toLowerCase().includes(q)
      || String(e.event_hash || "").toLowerCase().includes(q)));
    mount(rows, table({ caption: "Audit events", columns: [
      { label: "Seq", num: true, render: (e) => String(e.seq) },
      { label: "Event", render: (e) => h("button", { type: "button", class: "linkish", "aria-pressed": String(e.seq === selectedSeq), onclick: () => show(e) }, e.event_type) },
      { label: "Actor", render: (e) => who(e.actor_ref) },
      { label: "At", render: (e) => when(e.occurred_at_utc) },
      { label: "Hash", render: (e) => mono(shortHash(e.event_hash, 12), e.event_hash) },
      { label: "Links to", render: (e) => mono(shortHash(e.prev_hash, 8), e.prev_hash) },
    ], rows: list, rowAttrs: (e) => (e.seq === selectedSeq ? { class: "is-selected" } : {}), empty: "No audit events match the active filter." }));
  }
  function show(e) {
    selectedSeq = e.seq;
    paintRows();
    const sec = section(`Event ${e.seq} · ${e.event_type}`, kv([
      ["Event id", mono(e.event_id)], ["Actor", e.actor_ref], ["Correlation", mono(e.correlation_id || "—")],
      ["Intent hash", e.intent_hash ? mono(e.intent_hash) : "—"], ["Result hash", e.result_hash ? mono(e.result_hash) : "—"],
      ["Policy pack", e.policy_pack_id || "—"], ["Previous hash", mono(e.prev_hash)], ["Event hash", mono(e.event_hash)],
    ]), h("h3", { class: "mini" }, "Details"), h("pre", { class: "json" }, JSON.stringify(e.details, null, 2)));
    mount(detail, sec);
    const heading = sec.querySelector("h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
    detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  paintRows();
}
