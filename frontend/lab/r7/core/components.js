// Small DOM toolkit. Everything renders through text nodes or esc(), so values
// coming from the API can never become markup.
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

export function h(html) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

export function qs(selector, root = document) {
  return root.querySelector(selector);
}

export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

export function badge(text, tone = "neutral") {
  return `<span class="badge badge--${esc(tone)}">${esc(text)}</span>`;
}

export function spinner(label = "Loading") {
  return `<div class="loading" role="status" aria-live="polite"><span class="spinner" aria-hidden="true"></span><span>${esc(label)}…</span></div>`;
}

export function skeleton(rows = 3) {
  return `<div class="skeleton" aria-hidden="true">${Array.from({ length: rows }, () => '<span class="skeleton__row"></span>').join("")}</div>`;
}

export function empty({ title, body, action = "", href = "", label = "" }) {
  return `<div class="empty">
    <p class="empty__title">${esc(title)}</p>
    <p class="empty__body">${esc(body)}</p>
    ${action ? `<a class="button button--primary" href="${esc(href)}">${esc(label || action)}</a>` : ""}
  </div>`;
}

export function field({ id, label, hint = "", type = "text", value = "", required = false, error = "", inputmode = "", autocomplete = "off", min = "", max = "", step = "" }) {
  return `<div class="field${error ? " field--error" : ""}">
    <label for="${esc(id)}">${esc(label)}${required ? ' <span class="req" aria-hidden="true">*</span>' : ""}</label>
    <input id="${esc(id)}" name="${esc(id)}" type="${esc(type)}" value="${esc(value)}"
      ${required ? "required" : ""} ${inputmode ? `inputmode="${esc(inputmode)}"` : ""}
      ${min !== "" ? `min="${esc(min)}"` : ""} ${max !== "" ? `max="${esc(max)}"` : ""} ${step !== "" ? `step="${esc(step)}"` : ""}
      autocomplete="${esc(autocomplete)}" aria-describedby="${esc(id)}-hint ${esc(id)}-error" aria-invalid="${error ? "true" : "false"}">
    ${hint ? `<p class="hint" id="${esc(id)}-hint">${esc(hint)}</p>` : `<span id="${esc(id)}-hint" hidden></span>`}
    <p class="error" id="${esc(id)}-error" role="alert">${esc(error)}</p>
  </div>`;
}

export function select({ id, label, options, value = "", hint = "", error = "" }) {
  return `<div class="field${error ? " field--error" : ""}">
    <label for="${esc(id)}">${esc(label)}</label>
    <select id="${esc(id)}" name="${esc(id)}" aria-describedby="${esc(id)}-hint">
      ${options.map(([val, text]) => `<option value="${esc(val)}"${val === value ? " selected" : ""}>${esc(text)}</option>`).join("")}
    </select>
    ${hint ? `<p class="hint" id="${esc(id)}-hint">${esc(hint)}</p>` : `<span id="${esc(id)}-hint" hidden></span>`}
    <p class="error" role="alert">${esc(error)}</p>
  </div>`;
}

let toastTimer = null;
export function toast(message, tone = "info") {
  let node = qs("#toast");
  if (!node) {
    node = h('<div id="toast" class="toast" role="status" aria-live="polite"></div>');
    document.body.appendChild(node);
  }
  node.className = `toast toast--${tone} is-visible`;
  node.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("is-visible"), 4200);
}

// Modal dialog with a focus trap, Escape to close, and focus restored on exit.
export function openDialog({ title, body, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "primary", onConfirm }) {
  const previous = document.activeElement;
  const wrapper = h(`<div class="dialog-backdrop" role="presentation">
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <h2 id="dialog-title">${esc(title)}</h2>
      <div class="dialog__body">${body}</div>
      <div class="dialog__actions">
        <button class="button" data-close>${esc(cancelLabel)}</button>
        <button class="button button--${esc(tone)}" data-confirm>${esc(confirmLabel)}</button>
      </div>
    </div>
  </div>`);
  document.body.appendChild(wrapper);
  const focusables = () => qsa('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', wrapper);
  const close = () => {
    wrapper.remove();
    document.removeEventListener("keydown", onKey);
    if (previous?.focus) previous.focus();
  };
  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); close(); }
    if (event.key !== "Tab") return;
    const items = focusables();
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", onKey);
  wrapper.addEventListener("click", (event) => {
    if (event.target === wrapper) close();
    if (event.target.closest("[data-close]")) close();
    if (event.target.closest("[data-confirm]")) {
      const result = onConfirm?.();
      if (result !== false) close();
    }
  });
  requestAnimationFrame(() => focusables()[0]?.focus());
  return { close };
}

export function tabs(items, activeId, { idPrefix = "tab" } = {}) {
  const list = items.map((item) => `<button role="tab" id="${esc(idPrefix)}-${esc(item.id)}" aria-controls="${esc(idPrefix)}-panel-${esc(item.id)}"
    aria-selected="${item.id === activeId}" tabindex="${item.id === activeId ? "0" : "-1"}" data-tab="${esc(item.id)}">${esc(item.label)}
    ${item.count != null ? `<span class="tab__count">${esc(item.count)}</span>` : ""}</button>`).join("");
  return `<div class="tabs" role="tablist" aria-label="Sections">${list}</div>`;
}

export function wireTabs(root, onChange) {
  const list = qs('[role="tablist"]', root);
  if (!list) return;
  const buttons = qsa('[role="tab"]', list);
  const activate = (button) => {
    buttons.forEach((other) => {
      const selected = other === button;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
    });
    onChange(button.dataset.tab);
  };
  list.addEventListener("click", (event) => {
    const button = event.target.closest('[role="tab"]');
    if (button) activate(button);
  });
  list.addEventListener("keydown", (event) => {
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = buttons[(index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length];
      next.focus();
      activate(next);
    }
  });
}

export function errorPanel(error, { retry = "", action = "" } = {}) {
  const status = error?.status;
  const code = error?.code || "ERROR";
  if (status === 0) {
    return `<div class="notice notice--danger" role="alert">
      <h3>Local workspace unavailable</h3>
      <p>The browser could not reach the workspace API on this origin. Nothing was saved.</p>
      ${retry ? `<button class="button" data-retry>${esc(retry)}</button>` : ""}
    </div>`;
  }
  if (status === 401) {
    return `<div class="notice notice--warn" role="alert">
      <h3>Your session expired</h3>
      <p>You were signed out after inactivity. Sign in again — your unsent form data is still in this tab.</p>
      <a class="button button--primary" href="signin.html?expired=1">Sign in again</a>
    </div>`;
  }
  if (status === 403) {
    return `<div class="notice notice--warn" role="alert">
      <h3>Not available for your role</h3>
      <p>${esc(error.message)} ${error.correlation ? `<span class="mono">(${esc(error.correlation)})</span>` : ""}</p>
      ${action}
    </div>`;
  }
  if (status === 409) {
    return `<div class="notice notice--warn" role="alert">
      <h3>This record changed while you were working</h3>
      <p>The case moved to a newer version, so the action was not applied. Re-read the case and try again.</p>
      ${retry ? `<button class="button" data-retry>${esc(retry)}</button>` : ""}
    </div>`;
  }
  return `<div class="notice notice--danger" role="alert">
    <h3>${esc(code.replace(/_/g, " ").toLowerCase())}</h3>
    <p>${esc(error?.message || "The request failed.")}</p>
    ${retry ? `<button class="button" data-retry>${esc(retry)}</button>` : ""}
  </div>`;
}
