/**
 * audit-viewer.js — Audit Log Viewer with simulated live tail (from synthetic
 * fixture), pause/resume button, state/severity filters, fixed-height non-shifting
 * mono lines, WebCrypto SHA-256 verification, and JSON/TXT export.
 */

import { store, getLoan, notify } from "../store.js";
import {
  buildReceiptFromLoan,
  verifyReceiptInBrowser,
  formatReceiptPlainText,
} from "../audit-crypto.js";
import { shortHash } from "../format.js";
import { renderStateMark, escapeHtml, ALL_STATES } from "../state-marks.js";

function downloadText(filename, text, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function renderAuditViewer(root, ctx) {
  const q = store.auditSearch.trim().toLowerCase();
  const filtered = store.liveTailTicks
    .filter((ev) => {
      if (store.auditFilterState !== "ALL" && ev.state !== store.auditFilterState) return false;
      if (!q) return true;
      return `${ev.loan_id} ${ev.event_type} ${ev.actor} ${ev.state} ${ev.event_hash}`
        .toLowerCase()
        .includes(q);
    })
    .slice()
    .reverse();

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">TAMPER-EVIDENT AUDIT STREAM // DOMAIN-SEPARATED SHA-256</div>
        <h1 class="page-title">Audit Log Viewer &amp; Live Tail</h1>
        <p class="page-sub">Simulated deterministic fixture stream inside a fixed-height scroll buffer (updates never shift layout or steal focus).</p>
      </div>
      <div class="toolbar-group">
        <button type="button" id="btn-pause-tail" class="${store.auditTailPaused ? "btn-term-brass" : "btn-term-crimson"}">
          ${store.auditTailPaused ? "Resume Live Tail" : "Pause Live Tail"}
        </button>
        <button type="button" id="btn-verify-all-chains" class="btn-term-brass">Verify All Chains</button>
        <button type="button" id="btn-export-rcpt-json" class="btn-term-sm">Export Receipt .json</button>
        <button type="button" id="btn-export-rcpt-txt" class="btn-term-sm">Export Plain-Text .txt</button>
      </div>
    </div>

    <section class="term-panel">
      <div class="grid-toolbar">
        <div class="toolbar-group">
          <input type="search" id="audit-search-input" class="term-input" placeholder="Filter loan, event, actor, hash…" value="${escapeHtml(store.auditSearch)}" aria-label="Filter audit events" />
          <span class="mono-fig" style="font-size:11px;color:${store.auditTailPaused ? "var(--brass-bright)" : "#6ee7b7"};">
            TAIL STATUS: ${store.auditTailPaused ? "PAUSED" : "LIVE (SIMULATED FIXTURE)"} · ${filtered.length} LINES
          </span>
        </div>
        <div class="mono-fig" id="audit-chain-status" style="font-size:11px;color:var(--ink-secondary);">
          stdlib-only verifier: tools/verify_receipt.py
        </div>
      </div>

      <div class="chip-row" role="group" aria-label="Filter audit stream by state">
        <button type="button" class="filter-chip ${store.auditFilterState === "ALL" ? "is-active" : ""}" data-audit-state="ALL">ALL</button>
        ${ALL_STATES.map(
          (st) =>
            `<button type="button" class="filter-chip ${store.auditFilterState === st ? "is-active" : ""}" data-audit-state="${escapeHtml(st)}">${escapeHtml(st)}</button>`
        ).join("")}
      </div>

      <div class="audit-tail-box" role="log" aria-label="Audit log lines">
        ${filtered
          .map(
            (ev) => `
          <div class="audit-tail-line">
            <span style="color:var(--ink-muted);">${escapeHtml(ev.timestamp)}</span>
            <span style="color:var(--brass-bright);font-weight:600;">${escapeHtml(ev.loan_id)}</span>
            <span>${renderStateMark(ev.state)}</span>
            <span style="color:var(--ink-primary);">${escapeHtml(ev.event_type)} <small style="color:var(--ink-muted);">by ${escapeHtml(ev.actor)}</small></span>
            <span style="text-align:right;color:var(--ink-muted);">${escapeHtml(shortHash(ev.event_hash, 14))}</span>
          </div>`
          )
          .join("")}
      </div>
    </section>
  `;

  root.querySelector("#btn-pause-tail")?.addEventListener("click", () => {
    store.auditTailPaused = !store.auditTailPaused;
    notify();
  });

  root.querySelector("#audit-search-input")?.addEventListener("input", (e) => {
    store.auditSearch = e.target.value;
    renderAuditViewer(root, ctx);
    const inp = root.querySelector("#audit-search-input");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  root.querySelectorAll("[data-audit-state]").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.auditFilterState = btn.dataset.auditState;
      notify();
    });
  });

  root.querySelector("#btn-verify-all-chains")?.addEventListener("click", async () => {
    let okCount = 0;
    for (const loan of store.loans) {
      const rcpt = buildReceiptFromLoan(loan);
      const res = await verifyReceiptInBrowser(rcpt);
      if (res.ok) okCount += 1;
    }
    const el = root.querySelector("#audit-chain-status");
    if (el) {
      el.style.color = okCount === store.loans.length ? "#6ee7b7" : "#ffb3b0";
      el.textContent = `VERIFIED ${okCount}/${store.loans.length} LOAN CHAINS (SHA-256 INTACT)`;
    }
    ctx.toast(`Verified ${okCount}/${store.loans.length} loan SHA-256 chains.`);
  });

  root.querySelector("#btn-export-rcpt-json")?.addEventListener("click", () => {
    const l1 = getLoan("loan-demo-001");
    const rcpt = buildReceiptFromLoan(l1);
    downloadText("receipt-loan-demo-001.json", JSON.stringify(rcpt, null, 2) + "\n", "application/json");
    ctx.toast("Downloaded receipt-loan-demo-001.json");
  });

  root.querySelector("#btn-export-rcpt-txt")?.addEventListener("click", async () => {
    const l1 = getLoan("loan-demo-001");
    const rcpt = buildReceiptFromLoan(l1);
    const ver = await verifyReceiptInBrowser(rcpt);
    downloadText("receipt-loan-demo-001.txt", formatReceiptPlainText(rcpt, ver));
    ctx.toast("Downloaded receipt-loan-demo-001.txt");
  });
}
