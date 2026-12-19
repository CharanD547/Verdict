// DOM construction helpers. Text is always assigned with textContent: no server or document
// string is ever parsed as HTML.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }
export function mount(el, ...children) { clear(el); append(el, children); return el; }

// ---- formatting --------------------------------------------------------------

export function money(minor) {
  if (minor === null || minor === undefined) return "—";
  const n = Math.trunc(Number(minor));
  if (!Number.isFinite(n)) return "—";
  const neg = n < 0;
  const abs = Math.abs(n);
  const dollars = Math.trunc(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  const grouped = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}$${grouped}.${cents}`;
}
export function signedMoney(minor) {
  if (minor === null || minor === undefined) return "—";
  const n = Math.trunc(Number(minor));
  if (!Number.isFinite(n)) return "—";
  const s = money(Math.abs(n));
  return n < 0 ? `−${s}` : n > 0 ? `+${s}` : s;
}
export function pct(v) { return v === null || v === undefined ? "—" : `${v}%`; }
export function shortHash(hash, n = 10) { return hash ? `${hash.slice(0, n)}…` : "—"; }
export function when(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
export function ago(iso) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(s)) return "";
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
}
export function titleCase(code) {
  return String(code || "").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Strip the per-session suffix from principal ids for display (closer-ana@ses-… → closer-ana). */
export function who(ref) {
  if (!ref) return "—";
  return String(ref).replace(/^principal:/, "").replace(/@ses-[0-9a-f]+/g, "");
}

// ---- small components ---------------------------------------------------------

const TONE = {
  HELD: "block", BLOCKED: "block", FAIL: "block", DENIED: "block", REJECTED: "muted", FAILED: "block", STALE: "warn",
  REVIEW_READY: "ok", READY_FOR_EXTERNAL_REVIEW: "ok", PASS: "ok", APPROVED: "ok", SUCCEEDED: "ok", VALIDATED: "ok", APPLIED: "ok",
  COMPLETED: "ok", COLLECTING: "warn", PENDING_REVIEW: "warn", INVITED: "warn", CREATED: "muted", WAITING_FOR_EVIDENCE: "warn",
  WAITING_FOR_HUMAN: "warn", RUNNING: "info", AUTHORIZED: "info", QUARANTINED: "warn", EVIDENCE_ONLY: "info", UNKNOWN: "warn",
  NOT_APPLICABLE: "muted", CANCELLED: "muted", EXPIRED: "muted", REFUSED: "warn", OPEN: "warn", CLOSED: "muted", SUBMITTED: "info",
};
export function pill(state, label) {
  return h("span", { class: `pill pill-${TONE[state] || "muted"}` }, label || titleCase(state));
}

/** Rows are [label, value] or [label, value, { tech: true }]; technical rows hide in plain mode. */
export function kv(rows) {
  return h("dl", { class: "kv" }, rows.filter(Boolean).map(([k, v, o]) => {
    const cls = o?.tech ? "tech" : null;
    return [h("dt", { class: cls }, k), h("dd", { class: cls }, v)];
  }));
}

/** Mark a node as a technical detail: hidden unless "Show technical details" is on. */
export function tech(node) {
  if (node instanceof Element) node.classList.add("tech");
  return node;
}

export function mono(text, title) { return h("code", { class: "mono", title: title || null }, text); }

export function section(title, ...children) {
  const id = `s-${Math.random().toString(36).slice(2, 8)}`;
  return h("section", { class: "panel", "aria-labelledby": id }, h("h2", { id, class: "panel-title" }, title), ...children);
}

export function table({ caption, columns, rows, empty = "Nothing to show.", rowAttrs }) {
  if (!rows.length) return h("p", { class: "empty-inline" }, empty);
  return h("div", { class: "table-wrap" }, h("table", { class: "data" },
    caption ? h("caption", { class: "sr-only" }, caption) : null,
    h("thead", {}, h("tr", {}, columns.map((c) => h("th", { scope: "col", class: colClass(c) }, c.label)))),
    h("tbody", {}, rows.map((r, i) => h("tr", rowAttrs ? rowAttrs(r, i) : {},
      columns.map((c) => h("td", { "data-label": c.label, class: colClass(c) }, c.render(r))))))));
}

function colClass(c) {
  return [c.num ? "num" : "", c.tech ? "tech" : ""].filter(Boolean).join(" ") || null;
}

let liveEl;
export function announce(message) {
  liveEl ||= document.getElementById("live");
  if (!liveEl) return;
  liveEl.textContent = "";
  setTimeout(() => { liveEl.textContent = message; }, 30);
}

export function toast(message, tone = "info") {
  const host = document.getElementById("toasts");
  if (!host) return;
  const el = h("div", { class: `toast toast-${tone}` }, message);
  host.append(el);
  while (host.children.length > 3) host.firstElementChild.remove();
  host.scrollTop = host.scrollHeight;
  // Use the persistent live region; a second role=status would repeat the announcement.
  announce(message);
  const ttl = tone === "block" ? 9000 : 4800;
  setTimeout(() => el.classList.add("out"), ttl - 600);
  setTimeout(() => el.remove(), ttl);
}

/** Native modal dialog (focus trapping and Escape handled by the browser). Resolves with the closing value. */
export function dialog({ title, body, actions, wide = false, signal = null }) {
  if (signal?.aborted) return Promise.resolve("cancel");
  return new Promise((resolve) => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = `d-${Math.random().toString(36).slice(2, 8)}`;
    const dlg = h("dialog", { class: `dialog${wide ? " wide" : ""}`, "aria-labelledby": id });
    const form = h("form", { method: "dialog" });
    const footer = h("div", { class: "dialog-actions" });
    for (const a of actions) {
      footer.append(h("button", { type: a.submit ? "submit" : "button", class: `btn ${a.tone ? `btn-${a.tone}` : ""}`, value: a.value,
        onclick: a.submit ? null : () => dlg.close(a.value) }, a.label));
    }
    form.append(h("h2", { id, class: "dialog-title" }, title), h("div", { class: "dialog-body" }, body), footer);
    dlg.append(form);
    const onAbort = () => {
      if (dlg.isConnected && typeof dlg.close === "function") dlg.close("cancel");
      else { dlg.remove(); resolve("cancel"); }
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
    dlg.addEventListener("close", () => {
      signal?.removeEventListener?.("abort", onAbort);
      const result = dlg.returnValue || "cancel";
      dlg.remove();
      if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
      resolve(result);
    });
    if (signal?.aborted) { signal?.removeEventListener?.("abort", onAbort); resolve("cancel"); return; }
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function field({ label, id, input, hint }) {
  const hintId = hint ? `${id}-hint` : null;
  if (hintId) input.setAttribute("aria-describedby", hintId);
  input.id = id;
  return h("div", { class: "field" }, h("label", { for: id }, label), input, hint ? h("p", { id: hintId, class: "hint" }, hint) : null);
}
