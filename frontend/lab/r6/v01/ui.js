// V01 · reusable components. No framework, no build step, no network.

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const money = (cents, opts = {}) => {
  if (cents === null || cents === undefined) return "—";
  const value = Number(cents) / 100;
  return value.toLocaleString("en-US", {
    style: "currency", currency: "USD",
    minimumFractionDigits: opts.cents === false ? 0 : 2,
    maximumFractionDigits: opts.cents === false ? 0 : 2,
  });
};

export const signed = (cents) => (cents > 0 ? "+" : cents < 0 ? "−" : "") + money(Math.abs(cents));

export const dt = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
};

export const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "html") node.innerHTML = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "value") node.value = value;
    else if (key === "checked" || key === "disabled" || key === "open" || key === "selected") node[key] = Boolean(value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(4)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
};

export const html = (markup) => {
  const t = document.createElement("template");
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
};

export const badge = (label, tone = "muted") => el("span", { class: "badge", dataset: { tone } }, label);

const TONE_BY_READINESS = {
  BLOCKED: "alert",
  IN_REVIEW: "warn",
  READY_FOR_EXTERNAL_REVIEW: "ok",
  INCOMPLETE: "muted",
};
export const readinessBadge = (readiness) =>
  badge(String(readiness || "—").replaceAll("_", " "), TONE_BY_READINESS[readiness] || "muted");

export const releaseBadge = () => badge("Release not allowed", "alert");

let liveRegion = null;
export const announce = (message) => {
  if (!liveRegion) {
    liveRegion = el("div", { class: "visually-hidden", "aria-live": "polite", role: "status" });
    document.body.append(liveRegion);
  }
  liveRegion.textContent = "";
  window.setTimeout(() => { liveRegion.textContent = message; }, 30);
};

export const skeleton = (lines = 4) =>
  el("div", { class: "panel-body", "aria-busy": "true", role: "status" },
    el("span", { class: "visually-hidden" }, "Loading"),
    el("div", { class: "skeleton sk-title" }),
    ...Array.from({ length: lines }, () => el("div", { class: "skeleton sk-row", style: `width:${68 + Math.random() * 28}%` })));

export const empty = (title, body, action) =>
  el("div", { class: "empty" },
    el("h3", {}, title),
    el("p", {}, body),
    action || null);

export const note = (title, body, tone = "") =>
  el("div", { class: "note", dataset: tone ? { tone } : undefined },
    title ? el("h3", {}, title) : null,
    el("p", {}, body));

/* ---------- dialog: focus trap, Escape, return focus ---------- */
export const openDialog = ({ title, body, actions = [], onClose }) => {
  const previous = document.activeElement;
  const dialog = el("div", { class: "dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "dlg-title" },
    el("div", { class: "dialog-head" },
      el("h2", { id: "dlg-title" }, title),
      el("button", { class: "icon-btn", type: "button", "aria-label": "Close dialog", onclick: () => close() }, "×")),
    el("div", { class: "dialog-body" }, body),
    actions.length ? el("div", { class: "dialog-foot" }, ...actions) : null);
  const backdrop = el("div", { class: "dialog-backdrop" }, dialog);
  const focusables = () => [...dialog.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter((n) => !n.disabled && n.offsetParent !== null);

  const onKey = (event) => {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const list = focusables();
    if (!list.length) return;
    const first = list[0], last = list[list.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  function close() {
    document.removeEventListener("keydown", onKey, true);
    backdrop.remove();
    if (previous && previous.focus) previous.focus();
    onClose?.();
  }

  document.addEventListener("keydown", onKey, true);
  document.body.append(backdrop);
  (focusables()[0] || dialog).focus?.();
  return { close, dialog };
};

export const confirmDialog = ({ title, body, confirmLabel, tone = "primary" }) =>
  new Promise((resolve) => {
    // Settle before closing: close() fires onClose, which would otherwise resolve false first.
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      dialog.close();
    };
    const dialog = openDialog({
      title, body,
      actions: [
        el("button", { class: "btn", type: "button", onclick: () => finish(false) }, "Cancel"),
        el("button", { class: `btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`, type: "button", onclick: () => finish(true) }, confirmLabel),
      ],
      onClose: () => { if (!settled) { settled = true; resolve(false); } },
    });
    dialog.dialog.addEventListener("click", (event) => {
      if (event.target === dialog.dialog.closest(".dialog-backdrop")) finish(false);
    });
  });

/* ---------- toasts ---------- */
let toastHost = null;
export const toast = (message, tone = "") => {
  if (!toastHost) {
    toastHost = el("div", { class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(toastHost);
  }
  const item = el("div", { class: "toast", dataset: tone ? { tone } : undefined }, message);
  toastHost.append(item);
  window.setTimeout(() => item.remove(), 5200);
};

/* ---------- small composite components ---------- */
export const stat = (label, value, sub, tone) =>
  el("div", { class: "stat", dataset: tone ? { tone } : undefined },
    el("span", { class: "label" }, label),
    el("b", { class: "mono" }, value),
    sub ? el("small", {}, sub) : null);

export const panel = (title, body, actions) =>
  el("section", { class: "panel" },
    el("div", { class: "panel-head" }, el("h2", {}, title), actions || null),
    body);

export const kv = (pairs) =>
  el("dl", { class: "kv" },
    ...pairs.flatMap(([key, value, numeric]) => [
      el("dt", {}, key),
      el("dd", { class: numeric ? "num" : undefined }, value),
    ]));

export const tabs = ({ items, active, onChange, label }) => {
  const bar = el("div", { class: "tabs", role: "tablist", "aria-label": label || "Sections" });
  items.forEach((item, index) => {
    const button = el("button", {
      type: "button", role: "tab", id: `tab-${item.id}`, "aria-selected": String(item.id === active),
      "aria-controls": `panel-${item.id}`, tabindex: item.id === active ? "0" : "-1",
      onclick: () => onChange(item.id),
    }, item.label);
    button.addEventListener("keydown", (event) => {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "ArrowRight" ? (index + 1) % items.length
        : event.key === "ArrowLeft" ? (index - 1 + items.length) % items.length
        : event.key === "Home" ? 0 : items.length - 1;
      onChange(items[next].id);
      requestAnimationFrame(() => bar.querySelector(`#tab-${items[next].id}`)?.focus());
    });
    bar.append(button);
  });
  return bar;
};

export const field = ({ id, label, type = "text", value = "", hint, error, required, attrs = {} }) =>
  el("div", { class: "field", dataset: error ? { invalid: "true" } : undefined },
    el("label", { for: id }, label, required ? el("span", { "aria-hidden": "true" }, " *") : null),
    type === "textarea"
      ? el("textarea", { id, name: id, ...attrs }, value)
      : el("input", { id, name: id, type, value, "aria-describedby": hint ? `${id}-hint` : undefined, "aria-invalid": error ? "true" : undefined, ...attrs }),
    hint ? el("span", { class: "hint", id: `${id}-hint` }, hint) : null,
    error ? el("span", { class: "error", role: "alert" }, error) : null);

export const progress = () => {
  const bar = el("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" },
    el("span"));
  return {
    node: bar,
    set(value) { bar.setAttribute("aria-valuenow", String(Math.round(value))); bar.firstChild.style.width = `${value}%`; },
  };
};
