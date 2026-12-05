/* V03 component layer: small DOM helpers plus the controls every screen reuses. */

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "html") node.innerHTML = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (key === "checked" || key === "disabled" || key === "open" || key === "required") node[key] = Boolean(value);
    else node.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const money = (n) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function badge(readiness) {
  const map = {
    BLOCKED: ["blocked", "Blocked"],
    READY_FOR_EXTERNAL_REVIEW: ["ready", "Ready · external review"],
    IN_REVIEW: ["review", "In review"],
    INCOMPLETE: ["incomplete", "Incomplete"],
  };
  const [mod, label] = map[readiness] || ["incomplete", readiness || "Unknown"];
  return el("span", { class: `badge ${mod}`, text: label });
}

export function statusLed(status) {
  const mod = status === "parsed" || status === "approved" || status === "completed" ? "on"
    : status === "processing" || status === "running" || status === "awaiting_approval" ? "warn"
      : status === "failed" || status === "outcome_unknown" || status === "rejected" ? "bad" : "";
  return el("span", { class: `led ${mod}`, "aria-hidden": "true" });
}

export function field({ label, name, value = "", type = "text", hint, error, placeholder, inputmode, oninput, required }) {
  const input = el("input", { id: name, name, type, value, placeholder, inputmode, required, autocomplete: "off", oninput });
  const control = type === "select" ? null : input;
  const wrap = el("div", { class: "field" + (error ? " invalid" : "") },
    el("label", { for: name, text: label }),
    control,
    hint ? el("span", { class: "hint", text: hint }) : null,
    error ? el("span", { class: "error", role: "alert", text: error }) : null,
  );
  return { node: wrap, input };
}

export function selectField({ label, name, options, value, hint, onchange }) {
  const select = el("select", { id: name, name, onchange },
    ...options.map(([val, text]) => el("option", { value: val, text, selected: val === value ? "selected" : null })),
  );
  const wrap = el("div", { class: "field" },
    el("label", { for: name, text: label }),
    select,
    hint ? el("span", { class: "hint", text: hint }) : null,
  );
  return { node: wrap, select };
}

export function notice({ kind = "info", title, body, action }) {
  return el("div", { class: `notice ${kind === "info" ? "" : kind}`, role: kind === "bad" ? "alert" : "status" },
    el("div", {},
      el("h4", { text: title }),
      el("p", { text: body }),
      action || null,
    ),
  );
}

export function skeleton(lines = 3) {
  return el("div", { class: "grid", "aria-hidden": "true" },
    ...Array.from({ length: lines }, (_, i) => el("div", { class: "skeleton", style: `width:${90 - i * 12}%` })),
  );
}

export function loadingPanel(label = "Loading") {
  return el("div", { class: "panel" },
    el("div", { class: "panel-body", role: "status", "aria-live": "polite" },
      el("div", { class: "toolbar" }, el("span", { class: "spinner", "aria-hidden": "true" }), el("span", { class: "engraved", text: label })),
      el("div", { style: "margin-top:16px" }, skeleton(4)),
    ),
  );
}

export function readout({ label, value, note, kind = "" }) {
  return el("div", { class: `readout ${kind}` },
    el("div", { class: "engraved readout-label", text: label }),
    el("div", { class: "readout-value" }, value),
    note ? el("div", { class: "hint", style: "margin-top:6px", text: note }) : null,
  );
}

export function table({ columns, rows, empty = "No records", caption }) {
  if (!rows.length) return el("div", { class: "table-empty" }, el("p", { text: empty }));
  return el("div", { class: "table-wrap" },
    el("table", {},
      caption ? el("caption", { class: "engraved", style: "text-align:left;padding:8px 12px", text: caption }) : null,
      el("thead", {}, el("tr", {}, ...columns.map((c) => el("th", { scope: "col", text: c.label })))),
      el("tbody", {}, ...rows.map((row) => el("tr", {}, ...columns.map((c) => el("td", { class: c.numeric ? "num" : null }, c.render ? c.render(row) : row[c.key]))))),
    ),
  );
}

let toastRoot = null;
export function toast(message, kind = "") {
  if (!toastRoot) {
    toastRoot = el("div", { class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(toastRoot);
  }
  const node = el("div", { class: `toast ${kind}`, text: message });
  toastRoot.append(node);
  setTimeout(() => node.remove(), 5200);
}

/* Accessible modal dialog with focus trap and Escape handling. */
export function dialog({ title, body, actions = [], onClose }) {
  const node = el("dialog", { class: "dlg", "aria-labelledby": "dlg-title" });
  const close = () => {
    node.close();
    node.remove();
    if (onClose) onClose();
  };
  const head = el("div", { class: "dlg-head" },
    el("h3", { id: "dlg-title", style: "font-size:15px", text: title }),
    el("button", { class: "btn ghost sm", type: "button", "aria-label": "Close dialog", onclick: close, text: "✕" }),
  );
  const foot = actions.length ? el("div", { class: "dlg-foot" }, ...actions) : null;
  node.append(head, el("div", { class: "dlg-body" }, body), ...(foot ? [foot] : []));
  node.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  node.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const focusable = [...node.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((n) => !n.disabled);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  document.body.append(node);
  node.showModal();
  (node.querySelector("input, select, textarea, button") || node).focus();
  return { node, close };
}

/* Tabs with arrow-key navigation. */
export function tabs({ items, active = 0, onChange }) {
  const list = el("div", { class: "toolbar", role: "tablist", style: "gap:4px" });
  const buttons = items.map((item, index) => {
    const button = el("button", {
      type: "button", role: "tab", class: "btn sm" + (index === active ? " primary" : " ghost"),
      "aria-selected": index === active ? "true" : "false",
      tabindex: index === active ? "0" : "-1",
      text: item.label,
      onclick: () => { onChange(index); },
      onkeydown: (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next = (index + (event.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
        onChange(next);
        setTimeout(() => list.querySelectorAll("[role=tab]")[next]?.focus(), 0);
      },
    });
    return button;
  });
  list.append(...buttons);
  return list;
}

export function pageHead(title, sub, actions = []) {
  return el("div", { class: "view-head" },
    el("div", {},
      el("h1", { class: "view-title", tabindex: "-1", text: title }),
      sub ? el("p", { class: "view-sub", text: sub }) : null,
    ),
    actions.length ? el("div", { class: "toolbar" }, ...actions) : null,
  );
}
