/* V04 · reusable components. No framework, no build step. */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "html") node.innerHTML = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "dataset") Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function frag(html) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content;
}

export const badge = (text, kind = "") => `<span class="badge ${kind}">${text}</span>`;

export function readinessBadge(readiness) {
  const map = {
    BLOCKED: ["seal", "Blocked"],
    IN_REVIEW: ["warn", "In review"],
    INCOMPLETE: ["", "Incomplete"],
    READY_FOR_EXTERNAL_REVIEW: ["ok", "Ready for external review"],
  };
  const [kind, label] = map[readiness] || ["", readiness || "Unknown"];
  return `<span class="badge ${kind}">${label}</span>`;
}

export function skeleton(lines = 4) {
  return `<div class="sheet" aria-busy="true" aria-live="polite">
    <div class="skel line w40"></div>
    <div class="skel line w90"></div>
    <div class="skel line w70"></div>
    ${Array.from({ length: Math.max(0, lines - 3) }, () => '<div class="skel line w90"></div>').join("")}
    <div class="skel block" style="margin-top:18px"></div>
    <p class="mono" style="margin-top:16px">Loading workspace…</p>
  </div>`;
}

let toastTimer = null;
export function toast(message, kind = "") {
  let region = document.querySelector(".toast-region");
  if (!region) {
    region = el("div", { class: "toast-region", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  const node = el("div", { class: `toast ${kind}`.trim(), text: message });
  region.append(node);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.remove(), 4200);
}

/* Dialogs: one at a time, focus trapped, Escape closes, focus returned. */
let lastFocused = null;
export function openDialog({ title, body, actions = [] }) {
  const previous = document.querySelector("dialog.sheet-dialog");
  if (previous) previous.remove();
  lastFocused = document.activeElement;
  const dialog = el("dialog", { class: "sheet-dialog", "aria-modal": "true" });
  const sheet = el("div", { class: "sheet" });
  sheet.append(el("h2", { text: title }));
  const content = el("div", { class: "dialog-body" });
  if (typeof body === "string") content.innerHTML = body;
  else if (body) content.append(body);
  sheet.append(content);
  const row = el("div", { class: "dialog-actions" });
  for (const action of actions) {
    row.append(el("button", {
      class: `btn ${action.kind || ""}`.trim(),
      type: "button",
      text: action.label,
      onclick: () => {
        if (action.onSelect) action.onSelect(dialog);
        if (action.close !== false) closeDialog(dialog);
      },
    }));
  }
  sheet.append(row);
  dialog.append(sheet);
  document.body.append(dialog);
  dialog.showModal();

  const focusable = () => [...dialog.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((n) => !n.disabled);
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closeDialog(dialog); return; }
    if (event.key !== "Tab") return;
    const nodes = focusable();
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  const target = dialog.querySelector("input, select, textarea, button");
  if (target) target.focus();
  return dialog;
}

export function closeDialog(dialog) {
  const node = dialog || document.querySelector("dialog.sheet-dialog");
  if (!node) return;
  if (node.open) node.close();
  node.remove();
  if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
}

export function confirmDialog({ title, body, confirmLabel = "Continue", kind = "seal", onConfirm }) {
  openDialog({
    title,
    body,
    actions: [
      { label: "Cancel", kind: "ghost" },
      { label: confirmLabel, kind, onSelect: () => onConfirm && onConfirm() },
    ],
  });
}

/* Arrow-key support for any [role="tablist"] with [role="tab"] children. */
export function wireTabs(root) {
  root.querySelectorAll('[role="tablist"]').forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    tabs.forEach((tab, index) => {
      tab.addEventListener("keydown", (event) => {
        const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!delta) return;
        event.preventDefault();
        const next = tabs[(index + delta + tabs.length) % tabs.length];
        next.focus();
        next.click();
      });
    });
  });
}

export function releaseChip() {
  return `<span class="badge seal" title="release_allowed is false for every loan, in every state">Release not allowed</span>`;
}

export function errorPanel(error, { retry, signIn } = {}) {
  const status = error && error.status;
  const code = (error && error.code) || "REQUEST_FAILED";
  const message = (error && error.message) || "The request could not be completed.";
  const detail = (error && error.detail) || "No further detail was returned.";
  const titles = {
    401: "Session expired",
    403: "Permission denied",
    404: "Not found",
    409: "Conflict",
    422: "Validation failed",
  };
  return `<section class="sheet role-gate" role="alert" aria-live="assertive">
    <p class="eyebrow">${code.replaceAll("_", " ")}</p>
    <h2>${titles[status] || "Something went wrong"}</h2>
    <p>${escapeHtml(message)}</p>
    <div class="notice"><strong>Why this happened</strong><p>${escapeHtml(detail)}</p></div>
    <p class="small muted" style="margin-top:16px">What you can do next</p>
    <div class="row">
      ${status === 401 && signIn ? `<button class="btn" type="button" data-action="sign-in">Sign in again</button>` : ""}
      ${retry ? `<button class="btn ghost" type="button" data-action="retry">Retry the request</button>` : ""}
      <a class="btn ghost" href="#/loans">Back to the portfolio</a>
    </div>
  </section>`;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
