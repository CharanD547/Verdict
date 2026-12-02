/**
 * app.js — Static Workspace Controller & Hash Router (D20 compliant:
 * never auto-plays intro film on workspace routes or deep links).
 */

import {
  store,
  initStore,
  subscribe,
  getCounts,
  getLoan,
  getPrincipal,
  setActivePrincipal,
  togglePrivacyMask,
  emitSimulatedTailTick,
} from "./store.js";
import { renderPortfolioView, exportLoansCsv } from "./views/portfolio.js";
import { renderLoanCaseView } from "./views/loan-case.js";
import { renderHeldSignalView } from "./views/held-signal.js";
import { renderApprovalsView } from "./views/approvals.js";
import { renderLedgerView } from "./views/ledger.js";
import { renderAuditViewer } from "./views/audit-viewer.js";
import { escapeHtml } from "./state-marks.js";

const viewRoot = document.getElementById("ws-view-root");
const crumbEl = document.getElementById("ws-active-route-crumb");
const badgePending = document.getElementById("badge-pending");
const badgeOverdue = document.getElementById("badge-overdue");
const layoutEl = document.getElementById("ws-layout");
const sidebarEl = document.getElementById("ws-sidebar");
const mobileBackdrop = document.getElementById("mobile-drawer-backdrop");
const principalSelect = document.getElementById("principal-select");
const privacyBtn = document.getElementById("btn-privacy-toggle");
const privacyLabel = document.getElementById("privacy-state-label");

function showToast(msg) {
  const region = document.getElementById("ws-toast-region");
  if (!region) return;
  while (region.children.length >= 2) {
    region.firstElementChild.remove();
  }
  const el = document.createElement("div");
  el.className = "ws-toast";
  el.textContent = msg;
  region.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function parseRoute() {
  const raw = (window.location.hash || "#portfolio").replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean);
  const head = parts[0] || "portfolio";
  if (head === "loan") {
    return { view: "loan", loanId: parts[1] || "loan-demo-001", tab: parts[2] || "overview" };
  }
  if (["portfolio", "held", "approvals", "ledger", "audit"].includes(head)) {
    return { view: head };
  }
  return { view: "portfolio" };
}

function updateNavChrome(route) {
  document.querySelectorAll(".sb-link[data-route]").forEach((a) => {
    a.classList.toggle("is-active", a.dataset.route === route.view);
  });
  const counts = getCounts();
  if (badgePending) badgePending.textContent = `${counts.pending} pending`;
  if (badgeOverdue) badgeOverdue.textContent = `${counts.overdue} overdue`;

  const labels = {
    portfolio: "PORTFOLIO TRIAGE",
    loan: `CASE // ${(route.loanId || store.activeLoanId).toUpperCase()} / ${(route.tab || "overview").toUpperCase()}`,
    held: "HELD & BLOCKED SIGNAL BOARD",
    approvals: "APPROVALS INBOX",
    ledger: "CALIBRATED LEDGER",
    audit: "AUDIT LOG VIEWER",
  };
  if (crumbEl) crumbEl.textContent = labels[route.view] || "WORKSPACE";
}

// Bulk Human Review Queue Modal
const bulkBackdrop = document.getElementById("bulk-modal-backdrop");
const bulkBody = document.getElementById("bulk-modal-body");
let pendingBulkConfirm = null;

function openBulkReviewModal(loanIds, onConfirm) {
  const principal = getPrincipal();
  const loans = loanIds.map((id) => getLoan(id)).filter(Boolean);
  pendingBulkConfirm = async () => {
    await onConfirm(loanIds);
    closeBulkModal();
  };
  bulkBody.innerHTML = `
    <div class="sim-warning">
      REVIEW-QUEUE ACTION ONLY — THIS NEVER RELEASES FUNDS OR AUTHORIZES CLOSING (<code>release_allowed=false</code>)
    </div>
    <div style="font-size:12.5px;color:var(--ink-secondary);">
      Active Queue Operator: <strong class="mono-fig" style="color:var(--brass-bright);">${escapeHtml(principal.label)}</strong><br/>
      Selected Loans (${loans.length}): <span class="mono-fig">${loans.map((l) => escapeHtml(l.id)).join(", ")}</span>
    </div>
    <div class="table-scroll-wrap" style="max-height:190px;">
      <table class="term-table">
        <thead><tr><th>Loan</th><th>Proposer</th><th>Required Separate Approver</th></tr></thead>
        <tbody>
          ${loans
            .map((l) => {
              const p = l.proposals && l.proposals[0];
              return `<tr>
                <td class="mono-fig">${escapeHtml(l.id)}</td>
                <td class="mono-fig">${p ? escapeHtml(p.proposer) : "firewall-locked"}</td>
                <td class="mono-fig">${p ? `${escapeHtml(p.default_approver)} (≠ ${escapeHtml(p.proposer)})` : "Non-approvable (Blocked)"}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>
    <div class="toolbar-group" style="justify-content:flex-end;">
      <button type="button" id="btn-bulk-cancel" class="btn-term-sm">Cancel</button>
      <button type="button" id="btn-bulk-submit" class="btn-term-brass">Queue for Human Review</button>
    </div>
  `;
  bulkBackdrop.hidden = false;
  bulkBody.querySelector("#btn-bulk-cancel")?.addEventListener("click", closeBulkModal);
  bulkBody.querySelector("#btn-bulk-submit")?.addEventListener("click", () => pendingBulkConfirm?.());
}

function closeBulkModal() {
  bulkBackdrop.hidden = true;
  pendingBulkConfirm = null;
}
document.getElementById("bulk-modal-close")?.addEventListener("click", closeBulkModal);

// Command Palette (⌘K / Ctrl+K)
const cmdkBackdrop = document.getElementById("cmdk-backdrop");
const cmdkInput = document.getElementById("cmdk-input");
const cmdkResults = document.getElementById("cmdk-results");
let cmdkIndex = 0;

function getCommands() {
  return [
    { label: "Go to Portfolio Triage", hint: "#portfolio", run: () => (window.location.hash = "#portfolio") },
    { label: "Inspect Loan loan-demo-001 (M-495 · $615 Cure)", hint: "#loan/loan-demo-001/compliance", run: () => (window.location.hash = "#loan/loan-demo-001/compliance") },
    { label: "Inspect Loan loan-demo-002 (M-512 · DTI 43.43%)", hint: "#loan/loan-demo-002/compliance", run: () => (window.location.hash = "#loan/loan-demo-002/compliance") },
    { label: "Inspect Loan loan-demo-003 (M-519 · Blocked Wire)", hint: "#loan/loan-demo-003/evidence", run: () => (window.location.hash = "#loan/loan-demo-003/evidence") },
    { label: "Inspect Loan loan-demo-004 (M-524 · $1,261→$800)", hint: "#loan/loan-demo-004/overview", run: () => (window.location.hash = "#loan/loan-demo-004/overview") },
    { label: "Open Held & Blocked Signal Board", hint: "#held", run: () => (window.location.hash = "#held") },
    { label: "Open Approvals Inbox & Intent Hash Preview", hint: "#approvals", run: () => (window.location.hash = "#approvals") },
    { label: "Open Calibrated Ledger", hint: "#ledger", run: () => (window.location.hash = "#ledger") },
    { label: "Open Audit Log Viewer (Live Tail)", hint: "#audit", run: () => (window.location.hash = "#audit") },
    {
      label: `Toggle Privacy Mask (currently ${store.privacyMasked ? "ON" : "OFF"})`,
      hint: "ACTION",
      run: () => {
        const next = togglePrivacyMask();
        syncPrivacyButton();
        showToast(`Privacy mask ${next ? "ON" : "OFF"}`);
      },
    },
    {
      label: "Export All Loans as CSV",
      hint: "ACTION",
      run: () => {
        exportLoansCsv(store.loans);
        showToast("Exported portfolio CSV.");
      },
    },
    {
      label: "Switch Human Role -> closer-ana (Tests Self-Approval Block)",
      hint: "ROLE",
      run: () => {
        setActivePrincipal("closer-ana");
        if (principalSelect) principalSelect.value = "closer-ana";
        showToast("Switched active principal to closer-ana (Proposer).");
      },
    },
    {
      label: "Switch Human Role -> approver-ben (Marcus Cole)",
      hint: "ROLE",
      run: () => {
        setActivePrincipal("approver-ben");
        if (principalSelect) principalSelect.value = "approver-ben";
        showToast("Switched active principal to approver-ben.");
      },
    },
    { label: "Replay Intro Film (The Closing Engine)", hint: "../index.html?replay=1", run: () => (window.location.href = "../index.html?replay=1") },
  ];
}

function renderCmdkList() {
  const q = (cmdkInput?.value || "").trim().toLowerCase();
  const items = getCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
  if (cmdkIndex >= items.length) cmdkIndex = Math.max(0, items.length - 1);
  cmdkResults.innerHTML = items.length
    ? items
        .map(
          (item, i) => `
      <button type="button" class="cmdk-item ${i === cmdkIndex ? "is-selected" : ""}" data-cmd-idx="${i}">
        <span>${escapeHtml(item.label)}</span>
        <span class="mono-fig" style="font-size:11px;color:var(--ink-muted);">${escapeHtml(item.hint)}</span>
      </button>`
        )
        .join("")
    : `<div style="padding:14px;font-family:var(--font-mono);font-size:12px;color:var(--ink-muted);">No matching commands.</div>`;

  cmdkResults.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = items[Number(btn.dataset.cmdIdx)];
      closeCmdk();
      chosen?.run();
    });
  });
  return items;
}

function openCmdk() {
  cmdkBackdrop.hidden = false;
  cmdkIndex = 0;
  cmdkInput.value = "";
  renderCmdkList();
  cmdkInput.focus();
}

function closeCmdk() {
  cmdkBackdrop.hidden = true;
}

document.getElementById("btn-cmdk")?.addEventListener("click", openCmdk);
document.getElementById("cmdk-close")?.addEventListener("click", closeCmdk);
cmdkBackdrop?.addEventListener("click", (e) => {
  if (e.target === cmdkBackdrop) closeCmdk();
});
cmdkInput?.addEventListener("input", () => {
  cmdkIndex = 0;
  renderCmdkList();
});
cmdkInput?.addEventListener("keydown", (e) => {
  const items = renderCmdkList();
  if (e.key === "ArrowDown") {
    e.preventDefault();
    cmdkIndex = Math.min(items.length - 1, cmdkIndex + 1);
    renderCmdkList();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    cmdkIndex = Math.max(0, cmdkIndex - 1);
    renderCmdkList();
  } else if (e.key === "Enter" && items[cmdkIndex]) {
    e.preventDefault();
    closeCmdk();
    items[cmdkIndex].run();
  }
});

window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (cmdkBackdrop.hidden) openCmdk();
    else closeCmdk();
  } else if (e.key === "Escape") {
    if (!cmdkBackdrop.hidden) closeCmdk();
    if (!bulkBackdrop.hidden) closeBulkModal();
    closeMobileSidebar();
  }
});

// Privacy Toggle (default OFF)
function syncPrivacyButton() {
  if (!privacyBtn || !privacyLabel) return;
  privacyBtn.setAttribute("aria-pressed", String(store.privacyMasked));
  privacyLabel.textContent = store.privacyMasked ? "ON" : "OFF";
}
privacyBtn?.addEventListener("click", () => {
  const state = togglePrivacyMask();
  syncPrivacyButton();
  showToast(state ? "Privacy mask ON (amounts blurred)." : "Privacy mask OFF (full legibility).");
});

// Role Switcher
principalSelect?.addEventListener("change", (e) => {
  setActivePrincipal(e.target.value);
  showToast(`Active principal switched to ${e.target.value}`);
});

// Sidebar Collapse & Mobile Drawer
const collapseBtn = document.getElementById("btn-toggle-sidebar");
collapseBtn?.addEventListener("click", () => {
  store.sidebarCollapsed = !store.sidebarCollapsed;
  layoutEl.classList.toggle("is-collapsed", store.sidebarCollapsed);
  collapseBtn.setAttribute("aria-expanded", String(!store.sidebarCollapsed));
});

const mobileNavBtn = document.getElementById("btn-mobile-nav");
function closeMobileSidebar() {
  sidebarEl.classList.remove("is-mobile-open");
  mobileBackdrop.hidden = true;
  mobileNavBtn?.setAttribute("aria-expanded", "false");
}
mobileNavBtn?.addEventListener("click", () => {
  const open = !sidebarEl.classList.contains("is-mobile-open");
  sidebarEl.classList.toggle("is-mobile-open", open);
  mobileBackdrop.hidden = !open;
  mobileNavBtn.setAttribute("aria-expanded", String(open));
});
mobileBackdrop?.addEventListener("click", closeMobileSidebar);

function renderRoute() {
  if (!store.loaded) return;
  const route = parseRoute();
  updateNavChrome(route);
  closeMobileSidebar();
  const ctx = { toast: showToast, openBulkReviewModal };
  if (route.view === "portfolio") renderPortfolioView(viewRoot, ctx);
  else if (route.view === "loan") renderLoanCaseView(viewRoot, ctx, route.loanId, route.tab);
  else if (route.view === "held") renderHeldSignalView(viewRoot, ctx);
  else if (route.view === "approvals") renderApprovalsView(viewRoot, ctx);
  else if (route.view === "ledger") renderLedgerView(viewRoot, ctx);
  else if (route.view === "audit") renderAuditViewer(viewRoot, ctx);
}

window.addEventListener("hashchange", renderRoute);
subscribe(renderRoute);

// Live Tail Tick ONLY when user is actively on #audit and tail is not paused
setInterval(() => {
  const route = parseRoute();
  if (route.view === "audit" && !store.auditTailPaused) {
    emitSimulatedTailTick();
  }
}, 2800);

// Boot
syncPrivacyButton();
initStore().then(renderRoute).catch((err) => {
  viewRoot.innerHTML = `<div class="sod-guard-banner">Failed to initialize workspace fixtures: ${escapeHtml(err.message)}</div>`;
});
