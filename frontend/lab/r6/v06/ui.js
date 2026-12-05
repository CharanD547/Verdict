/* V06 · ui.js — tiny component + interaction kit, no framework, no network. */

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "html") el.innerHTML = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (key === "dataset") Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(4)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

export const money = (value, { cents = true } = {}) => {
  const n = Number(value || 0);
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
};

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const badge = (text, tone = "neutral") => h("span", { class: "badge", "data-tone": tone }, text);

export const READINESS_TONE = {
  BLOCKED: "bad",
  READY_FOR_EXTERNAL_REVIEW: "ok",
  IN_REVIEW: "info",
  INCOMPLETE: "warn",
};

export const READINESS_LABEL = {
  BLOCKED: "Blocked",
  READY_FOR_EXTERNAL_REVIEW: "Ready for external review",
  IN_REVIEW: "In review",
  INCOMPLETE: "Incomplete",
};

export const dateTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
};

export const dateOnly = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
};

export function skeleton(lines = 3) {
  const box = h("div", { class: "skeleton", "aria-hidden": "true" });
  for (let i = 0; i < lines; i += 1) box.append(h("span"));
  return box;
}

export function loadingBlock(label = "Loading record") {
  return h(
    "div",
    { class: "grid", role: "status", "aria-live": "polite" },
    h("p", { class: "eyebrow" }, label + " …"),
    h("div", { class: "grid grid-2" }, h("div", { class: "skeleton--card" }), h("div", { class: "skeleton--card" })),
    h("div", { class: "card" }, skeleton(3)),
  );
}

export function announce(message) {
  let region = document.getElementById("live-region");
  if (!region) {
    region = h("div", { id: "live-region", class: "visually-hidden", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  region.textContent = "";
  window.setTimeout(() => {
    region.textContent = message;
  }, 30);
}

const toastRoot = () => {
  let root = document.getElementById("toasts");
  if (!root) {
    root = h("div", { id: "toasts", class: "toasts" });
    document.body.append(root);
  }
  return root;
};

export function toast(title, message = "", tone = "neutral", ttl = 6000) {
  const node = h("div", { class: "toast", "data-tone": tone, role: "status" },
    h("div", {}, h("b", {}, title), message ? h("span", {}, message) : null));
  toastRoot().append(node);
  window.setTimeout(() => {
    node.style.opacity = "0";
    node.style.transition = "opacity 300ms";
    window.setTimeout(() => node.remove(), 320);
  }, ttl);
}

/**
 * Native <dialog> gives us Escape, focus containment and a backdrop.
 * Returns the dialog element so callers can close it after an async action.
 */
export function sheet({ title, body, actions = [], size = null }) {
  const dialog = h("dialog", { class: "sheet" });
  const head = h("div", { class: "sheet__head" },
    h("div", {}, h("p", { class: "eyebrow" }, "Confirmation"), h("h2", {}, title)),
    h("button", { class: "iconbtn", type: "button", "aria-label": "Close dialog", onclick: () => dialog.close() }, "✕"));
  const bodyNode = h("div", { class: "sheet__body" });
  if (typeof body === "string") bodyNode.innerHTML = body;
  else if (body) bodyNode.append(body);

  const foot = h("div", { class: "sheet__foot" });
  for (const action of actions) {
    const btn = h("button", {
      class: `btn ${action.primary ? "btn--primary" : ""} ${action.danger ? "btn--danger" : ""}`,
      type: "button",
      onclick: async () => {
        if (action.onClick) {
          const keep = await action.onClick(dialog);
          if (keep === false) return;
        }
        dialog.close();
      },
    }, action.label);
    foot.append(btn);
  }
  if (!actions.length) foot.append(h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, "Close"));

  dialog.append(head, bodyNode, foot);
  document.body.append(dialog);
  if (size) dialog.style.width = size;
  dialog.addEventListener("close", () => {
    const restore = dialog.dataset.returnFocus;
    dialog.remove();
    if (restore) document.getElementById(restore)?.focus();
  });
  dialog.showModal();
  const focusTarget = dialog.querySelector("input, select, textarea, .btn--primary, button");
  focusTarget?.focus();
  return dialog;
}

export function confirmDialog({ title, body, confirmLabel = "Confirm", danger = false, onConfirm }) {
  return sheet({
    title,
    body,
    actions: [
      { label: "Cancel" },
      { label: confirmLabel, primary: !danger, danger, onClick: onConfirm },
    ],
  });
}

export function tabs(items, activeId, onSelect) {
  const list = h("div", { class: "tabs", role: "tablist" });
  for (const item of items) {
    const tab = h("button", {
      role: "tab",
      type: "button",
      id: `tab-${item.id}`,
      "aria-selected": item.id === activeId ? "true" : "false",
      "aria-controls": `panel-${item.id}`,
      tabindex: item.id === activeId ? "0" : "-1",
      onclick: () => onSelect(item.id),
      onkeydown: (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const nodes = [...list.querySelectorAll('[role="tab"]')];
        const index = nodes.indexOf(event.currentTarget);
        const next = nodes[(index + (event.key === "ArrowRight" ? 1 : -1) + nodes.length) % nodes.length];
        next.focus();
        next.click();
      },
    }, item.label);
    list.append(tab);
  }
  return list;
}

export function debounce(fn, wait = 180) {
  let timer;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

export function notFound(title, message, action) {
  return h("div", { class: "state-block" },
    h("p", { class: "eyebrow" }, "Record not found"),
    h("h2", {}, title),
    h("p", {}, message),
    action || null);
}
