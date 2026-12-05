/* V05 reusable components. Plain ES5-safe globals: no bundler, no modules. */
(function () {
  "use strict";

  const money = (n) => (n === null || n === undefined || n === "" || Number.isNaN(Number(n)))
    ? "—"
    : Number(n).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
  const date = (iso) => iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  const esc = (s) => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function badge(text, tone) {
    return `<span class="badge ${tone || ""}">${esc(text)}</span>`;
  }

  function readinessBadge(loan) {
    const map = {
      BLOCKED: ["block", "Blocked · release_allowed false"],
      READY_FOR_EXTERNAL_REVIEW: ["ok", "Ready · release_allowed false"],
      IN_REVIEW: ["warn", "In review"],
      INCOMPLETE: ["info", "Incomplete"]
    };
    const entry = map[loan.readiness] || ["info", loan.readiness];
    return badge(entry[1], entry[0]);
  }

  function field(opts) {
    const id = opts.id;
    const err = opts.error ? `<span class="err" role="alert">${esc(opts.error)}</span>` : "";
    const hint = opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : "";
    const invalid = opts.error ? ' aria-invalid="true" aria-describedby="' + id + '-hint"' : "";
    const control = opts.type === "select"
      ? `<select id="${id}"${invalid}${opts.required ? " required" : ""}>${opts.options.map((o) => `<option value="${esc(o[0])}"${o[0] === opts.value ? " selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`
      : opts.type === "textarea"
        ? `<textarea id="${id}" rows="${opts.rows || 3}"${invalid}>${esc(opts.value || "")}</textarea>`
        : `<input id="${id}" type="${opts.type || "text"}" value="${esc(opts.value || "")}"${invalid}${opts.placeholder ? ` placeholder="${esc(opts.placeholder)}"` : ""}${opts.required ? " required" : ""}${opts.step ? ` step="${opts.step}"` : ""}>`;
    return `<div class="field">${opts.label ? `<label for="${id}">${esc(opts.label)}</label>` : ""}${control}${hint}${err}</div>`;
  }

  function stateBlock(opts) {
    return `<div class="state ${opts.tone || ""}" role="${opts.tone === "error" ? "alert" : "status"}">
      <h3>${esc(opts.title)}</h3>
      <p>${esc(opts.body)}</p>
      ${opts.actions ? `<div class="actions">${opts.actions}</div>` : ""}
    </div>`;
  }

  function skeletonRows(n) {
    let out = '<div class="stack" aria-busy="true" aria-label="Loading">';
    for (let i = 0; i < (n || 4); i += 1) {
      out += `<div class="skeleton" style="width:${68 + (i % 3) * 9}%"></div>`;
    }
    return out + "</div>";
  }

  function toast(message, tone) {
    const el = document.createElement("div");
    el.className = "toast" + (tone === "error" ? " error" : "");
    el.setAttribute("role", tone === "error" ? "alert" : "status");
    el.innerHTML = `<strong>${tone === "error" ? "Not applied" : "Recorded"}</strong><div class="dim" style="margin-top:4px">${esc(message)}</div>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 5200);
  }

  function dialog(title, bodyHtml, actions, onMount) {
    const el = document.createElement("dialog");
    el.innerHTML = `<div class="dlg-h">${esc(title)}</div><div class="dlg-b">${bodyHtml}</div><div class="dlg-f">${actions}</div>`;
    document.body.appendChild(el);
    const close = () => { el.close(); el.remove(); };
    el.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
    el.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
    el.showModal();
    const focusable = el.querySelector("input, select, textarea, button");
    if (focusable) focusable.focus();
    if (onMount) onMount(el, close);
    return { el, close };
  }

  function tabs(items, activeId, onSelect) {
    const wrap = document.createElement("div");
    wrap.className = "tabs";
    wrap.setAttribute("role", "tablist");
    items.forEach((item, index) => {
      const b = document.createElement("button");
      b.setAttribute("role", "tab");
      b.type = "button";
      b.textContent = item.label;
      b.setAttribute("aria-selected", String(item.id === activeId));
      b.tabIndex = item.id === activeId ? 0 : -1;
      b.addEventListener("click", () => onSelect(item.id));
      b.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const next = items[(index + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length];
        onSelect(next.id);
        wrap.querySelector('[aria-selected="true"]').focus();
      });
      wrap.appendChild(b);
    });
    return wrap;
  }

  function errorCopy(err) {
    const map = {
      SESSION_EXPIRED: { title: "Session expired", body: "Your session ended at 09:41. Nothing was submitted. Sign in again to continue; your draft stays in this tab." },
      FORBIDDEN: { title: "Your role cannot do this", body: "This action belongs to another role in the organisation. An independent approver decides proposals; a closer can propose but not approve." },
      VERSION_CONFLICT: { title: "The loan changed while you edited", body: "Someone saved a newer version. Reload the latest version and re-apply your change; nothing was overwritten." },
      PROPOSAL_STALE: { title: "This proposal targets an older version", body: "The proposal was written against v3 and the loan is now at v4. Withdraw it and propose again against the current version." },
      MISSING_EVIDENCE: { title: "Evidence is missing", body: "The fee schedule has not been submitted by the counterparty. Request it, then run the evaluation again." },
      PROCESSING_FAILED: { title: "Extraction failed", body: "Page 2 could not be parsed. The artifact is stored; retry extraction or upload a corrected disclosure." },
      OUTCOME_UNKNOWN: { title: "The agent outcome is unknown", body: "The invocation returned INVOCATION_OUTCOME_UNKNOWN. Check the run and the loan's tasks, proposals and audit receipts before authorising another write." },
      VALIDATION: { title: "Check the highlighted fields", body: err0(err) },
      LE_REQUIRED: { title: "Loan Estimate required first", body: "A Closing Disclosure can only be applied after a Loan Estimate exists for this loan." },
      NOT_FOUND: { title: "Not found", body: "That record is not in this workspace." }
    };
    function err0(e) { return (e && e.message) || ""; }
    const entry = map[err.code] || { title: "Request failed", body: (err && err.message) || "Unknown error." };
    return entry;
  }

  window.V05UI = { money, date, esc, badge, readinessBadge, field, stateBlock, skeletonRows, toast, dialog, tabs, errorCopy };
})();
