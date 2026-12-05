// V02 · reusable editorial components. No framework, no dependencies.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "html") el.innerHTML = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (key === "dataset") Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

export const money = (value, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2 }).format(Number(value || 0));

export const compact = (value) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(value || 0));

export const when = (iso) => {
  const date = new Date(iso);
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export function badge(readiness) {
  const map = {
    BLOCKED: ["blocked", "Blocked"],
    READY_FOR_EXTERNAL_REVIEW: ["ready", "Ready for review"],
    IN_REVIEW: ["review", "In review"],
    INCOMPLETE: ["incomplete", "Incomplete"],
  };
  const [kind, label] = map[readiness] || ["quiet", readiness || "—"];
  return h("span", { class: `badge badge--${kind}` }, label);
}

export function skeletonRows(count = 4) {
  const wrap = h("div", { role: "status", "aria-live": "polite", "aria-label": "Loading content" });
  for (let i = 0; i < count; i += 1) wrap.append(h("div", { class: "skeleton skeleton--row", style: "width:" + (100 - i * 8) + "%" }));
  wrap.append(h("span", { class: "sr-only" }, "Loading"));
  return wrap;
}

export function statePanel({ kicker, title, body, actions = [], tone = "" }) {
  return h("section", { class: `state-panel ${tone}`, role: tone === "error" ? "alert" : undefined },
    kicker && h("p", { class: "kicker" }, kicker),
    h("h2", {}, title),
    ...body.map((line) => h("p", { class: "small mt-2" }, line)),
    actions.length ? h("div", { class: "state-panel__actions" }, ...actions) : null,
  );
}

export function note(kind, title, ...lines) {
  return h("div", { class: `note note--${kind}` }, h("h4", {}, title), ...lines.map((line) => h("p", {}, line)));
}

export function dataTable({ caption, head, rows, empty = "No records." }) {
  if (!rows.length) return h("p", { class: "muted small" }, empty);
  return h("div", { class: "table-wrap" },
    h("table", { class: "data" },
      caption && h("caption", {}, caption),
      h("thead", {}, h("tr", {}, ...head.map((cell) => h("th", { class: typeof cell === "object" && cell.num ? "num" : "", scope: "col" }, typeof cell === "object" ? cell.label : cell)))),
      h("tbody", {}, ...rows),
    ),
  );
}

let toastTimer = null;
export function toast(message) {
  let node = $("#toast");
  if (!node) {
    node = h("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite" });
    document.body.append(node);
  }
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3800);
}

// Focus-trapped dialog on top of <dialog>, so Escape and Tab behave.
export function openSheet({ title, body, footer, onClose }) {
  const dialog = h("dialog", { class: "sheet" });
  const closeBtn = h("button", { class: "btn btn--ghost btn--sm", type: "button", "aria-label": "Close" }, "Close");
  const sheet = h("div", {},
    h("div", { class: "sheet__head" }, h("h2", {}, title), closeBtn),
    h("div", { class: "sheet__body" }, body),
    footer ? h("div", { class: "sheet__foot" }, footer) : null,
  );
  dialog.append(sheet);
  document.body.append(dialog);
  const close = () => { dialog.close(); dialog.remove(); onClose?.(); };
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', dialog).filter((el) => !el.disabled);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  dialog.showModal();
  closeBtn.focus();
  return { dialog, close };
}

export function revealRail(root = document) {
  const items = $$(".rail-event", root);
  if (!items.length) return;
  items.forEach((item) => item.classList.remove("is-pending"));
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  // Only items that start below the fold are held back, so a capture or a failed
  // observer never hides a receipt that is already on screen.
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.remove("is-pending"); observer.unobserve(entry.target); } });
  }, { rootMargin: "0px 0px -10% 0px" });
  items.forEach((item) => {
    if (item.getBoundingClientRect().top > window.innerHeight) item.classList.add("is-pending");
    observer.observe(item);
  });
}

export function field({ id, label, hint, error, ...attrs }) {
  const input = attrs.tag === "textarea"
    ? h("textarea", { class: "textarea", id, "aria-invalid": error ? "true" : null, "aria-describedby": `${id}-hint ${id}-error`, ...attrs })
    : attrs.tag === "select"
      ? h("select", { class: "select", id, ...attrs }, ...(attrs.options || []).map((option) => h("option", { value: option }, option)))
      : h("input", { class: "input", id, "aria-invalid": error ? "true" : null, "aria-describedby": `${id}-hint ${id}-error`, ...attrs });
  return h("div", { class: "field" },
    h("label", { for: id }, label),
    input,
    hint ? h("p", { class: "field__hint", id: `${id}-hint` }, hint) : null,
    error ? h("p", { class: "field__error", id: `${id}-error`, role: "alert" }, error) : null,
  );
}

export function tabs(items, activeId, onSelect) {
  const list = h("div", { class: "demo__tabs", role: "tablist", "aria-label": "Sections" });
  items.forEach((item) => {
    list.append(h("button", {
      class: "demo__tab", role: "tab", type: "button",
      "aria-selected": String(item.id === activeId),
      tabindex: item.id === activeId ? "0" : "-1",
      onclick: () => onSelect(item.id),
      onkeydown: (event) => {
        const index = items.findIndex((entry) => entry.id === item.id);
        if (event.key === "ArrowRight") onSelect(items[(index + 1) % items.length].id);
        if (event.key === "ArrowLeft") onSelect(items[(index - 1 + items.length) % items.length].id);
      },
    }, item.label));
  });
  return list;
}
