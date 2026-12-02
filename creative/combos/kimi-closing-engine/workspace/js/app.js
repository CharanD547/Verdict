/**
 * app.js — Router, DOM hydration, drawer management, Slide-to-Confirm, and D20 Replay Intro.
 * Zero build step; pure static ES modules.
 */

import { renderReceiptPlainText, verifyReceiptAsync } from "./crypto_chain.js";
import { mountDiagnosticsStrata, mountEngravedCertificate } from "./instruments.js";
import { ALL_STATES, formatCents, statusMarkHtml } from "./money.js";
import {
  approveProposal,
  exportLoanReceipt,
  getAllLoans,
  getBadgeCounts,
  getIdentity,
  initStore,
  markReadyForExternalReview,
  rejectProposal,
  setIdentity,
  simulateNewEvidenceStale,
  store,
  subscribe
} from "./state.js";
import {
  renderApprovalsView,
  renderAuditVaultView,
  renderCalibratedLedgerView,
  renderCounterpartiesView,
  renderLoanCaseView,
  renderPortfolioView,
  renderProposalDecisionPanel
} from "./views.js";

const uiState = {
  search: "",
  filterState: "ALL",
  sortBy: "loan_id",
  sortDir: "asc",
  selectedApprovalKey: "loan-demo-001:PROP-M495-CURE",
  drawerKey: null,
  cleanupInstruments: []
};

const contentEl = document.getElementById("ws-content");
const breadcrumbEl = document.getElementById("ws-breadcrumb");
const identitySelect = document.getElementById("identity-select");
const sidebarLoansEl = document.getElementById("sidebar-loans");
const sidebarLegendEl = document.getElementById("sidebar-legend");
const badgePendingEl = document.getElementById("badge-pending");
const badgeOverdueEl = document.getElementById("badge-overdue");
const replayIntroEl = document.getElementById("btn-replay-intro");
const sidebarEl = document.getElementById("ws-sidebar");
const scrimEl = document.getElementById("ws-scrim");
const drawerEl = document.getElementById("approvals-drawer");
const drawerBodyEl = document.getElementById("drawer-body");

function parseHash() {
  const raw = (window.location.hash || "#portfolio").replace(/^#/, "");
  if (raw.includes("=")) {
    const qp = new URLSearchParams(raw);
    const loanId = qp.get("loan");
    const tab = qp.get("tab") || "overview";
    if (loanId) return { view: "loan", loanId, tab };
  }
  const parts = raw.split("/").filter(Boolean);
  if (!parts.length) return { view: "portfolio" };
  if (parts[0] === "loan" && parts[1]) {
    return { view: "loan", loanId: parts[1], tab: parts[2] || "overview" };
  }
  if (parts[0] === "audit") {
    return { view: "audit", loanId: parts[1] || "loan-demo-001" };
  }
  if (["portfolio", "ledger", "approvals", "counterparties"].includes(parts[0])) {
    return { view: parts[0] };
  }
  return { view: "portfolio" };
}

function updateSidebarAndHeader(route) {
  // Badges
  const counts = getBadgeCounts();
  badgePendingEl.textContent = `${counts.pending} pending`;
  badgeOverdueEl.textContent = `${counts.overdue} overdue`;

  // Active nav highlight
  document.querySelectorAll(".ws-nav__item").forEach((el) => {
    const nav = el.getAttribute("data-nav");
    el.classList.toggle("is-active", nav === route.view || (route.view === "loan" && nav === "portfolio"));
  });

  // Quick loans
  sidebarLoansEl.innerHTML = getAllLoans()
    .map(
      (l) => `
      <li>
        <a class="ws-loan-quick__link ${route.loanId === l.loan_id ? "is-active" : ""}" href="#loan/${l.loan_id}/overview">
          <span class="mono">${l.specimen}</span>
          <span class="ws-loan-quick__st mono">${l.status}</span>
        </a>
      </li>
    `
    )
    .join("");

  // Breadcrumb & Replay intro returnTo link (D20)
  if (route.view === "loan") {
    breadcrumbEl.textContent = `LOAN / ${route.loanId.toUpperCase()} / ${route.tab.toUpperCase()}`;
  } else {
    breadcrumbEl.textContent = `${route.view.toUpperCase()} · CLOSING CONTROL`;
  }
  const currentHash = window.location.hash || "#portfolio";
  replayIntroEl.setAttribute("href", `../index.html?returnTo=${encodeURIComponent("workspace/index.html" + currentHash)}`);

  // Identity dropdown
  identitySelect.innerHTML = (store.manifest?.identities || [])
    .map((id) => `<option value="${id.id}" ${id.id === store.currentIdentityId ? "selected" : ""}>${id.label}</option>`)
    .join("");
}

function clearInstrumentCanvases() {
  for (const fn of uiState.cleanupInstruments) {
    try {
      fn();
    } catch (_) {}
  }
  uiState.cleanupInstruments = [];
}

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function wireSlideToConfirm(rootEl) {
  rootEl.querySelectorAll("[data-slide-container]").forEach((box) => {
    const input = box.querySelector(".ws-slide-confirm__input");
    const fill = box.querySelector(".ws-slide-confirm__fill");
    const loanId = box.getAttribute("data-loan-id");
    const propId = box.getAttribute("data-proposal-id");
    if (!input || !fill) return;

    const handleSlide = async () => {
      const val = Number(input.value);
      fill.style.width = `${val}%`;
      if (val >= 90) {
        input.disabled = true;
        try {
          await approveProposal(loanId, propId);
          if (uiState.drawerKey) openDrawer(uiState.drawerKey);
        } catch (err) {
          alert(err.message);
          input.disabled = false;
          input.value = "0";
          fill.style.width = "0%";
        }
      }
    };

    input.addEventListener("input", () => {
      fill.style.width = `${Number(input.value)}%`;
    });
    input.addEventListener("change", handleSlide);
  });
}

function openDrawer(key) {
  uiState.drawerKey = key;
  const [loanId, propId] = key.split(":");
  const loan = store.loans[loanId];
  const proposal = (loan?.proposals || []).find((p) => p.proposal_id === propId);
  if (!loan || !proposal) return;

  drawerBodyEl.innerHTML = renderProposalDecisionPanel(loan, proposal, getIdentity(), true);
  drawerEl.hidden = false;
  wireSlideToConfirm(drawerBodyEl);
}

function closeDrawer() {
  uiState.drawerKey = null;
  drawerEl.hidden = true;
}

async function render() {
  if (!store.manifest) return;
  clearInstrumentCanvases();

  const route = parseHash();
  updateSidebarAndHeader(route);

  let html = "";
  if (route.view === "portfolio") {
    html = renderPortfolioView(uiState);
  } else if (route.view === "ledger") {
    html = renderCalibratedLedgerView();
  } else if (route.view === "approvals") {
    html = renderApprovalsView(uiState.selectedApprovalKey);
  } else if (route.view === "counterparties") {
    html = renderCounterpartiesView();
  } else if (route.view === "audit") {
    const loan = store.loans[route.loanId] || store.loans["loan-demo-001"];
    const receipt = await exportLoanReceipt(loan.loan_id);
    const verify = await verifyReceiptAsync(receipt);
    html = renderAuditVaultView(loan, receipt, verify);
  } else if (route.view === "loan") {
    const loan = store.loans[route.loanId] || store.loans["loan-demo-001"];
    let receipt = null;
    let verify = null;
    if (route.tab === "audit") {
      receipt = await exportLoanReceipt(loan.loan_id);
      verify = await verifyReceiptAsync(receipt);
    }
    html = renderLoanCaseView(loan, route.tab, receipt, verify);
  }

  contentEl.innerHTML = html;

  // Ensure active horizontal tab scrolls into view on mobile 390x844
  const activeTabEl = contentEl.querySelector(".ws-tab.is-active");
  if (activeTabEl && typeof activeTabEl.scrollIntoView === "function") {
    activeTabEl.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
  }

  // Mount ThreeUI Canvas instruments if Evidence tab is active
  const certCanvas = document.getElementById("cert-canvas");
  if (certCanvas) {
    const loan = store.loans[route.loanId] || store.loans["loan-demo-001"];
    uiState.cleanupInstruments.push(
      mountEngravedCertificate(certCanvas, {
        specimen: loan.specimen,
        blocked: loan.status === "Blocked",
        sealText: loan.status === "Blocked" ? "BLOCKED" : loan.snapshot_version.toUpperCase()
      })
    );
  }
  const diagCanvas = document.getElementById("diag-canvas");
  if (diagCanvas) {
    const loan = store.loans[route.loanId] || store.loans["loan-demo-001"];
    uiState.cleanupInstruments.push(
      mountDiagnosticsStrata(diagCanvas, [
        { label: "LE v1", color: "#5ca8c7", status: "OBSERVED" },
        { label: `SNAP ${loan.snapshot_version.toUpperCase()}`, color: "#c9a24b", status: loan.control_state },
        { label: "ARBITER", color: "#e6c77a", status: "INTEGER CENTS" },
        { label: "FIREWALL", color: loan.status === "Blocked" ? "#c94b43" : "#7ab98c", status: loan.status === "Blocked" ? "BLOCKED" : "PASS" },
        { label: "RECEIPT", color: "#7ab98c", status: "SHA-256" }
      ])
    );
  }

  wireSlideToConfirm(contentEl);

  // Refresh open drawer if state updated
  if (uiState.drawerKey && !drawerEl.hidden) {
    openDrawer(uiState.drawerKey);
  }
}

// Delegated workspace interactions
document.addEventListener("click", async (ev) => {
  const filterBtn = ev.target.closest("[data-filter-state]");
  if (filterBtn) {
    uiState.filterState = filterBtn.getAttribute("data-filter-state");
    render();
    return;
  }

  const sortBtn = ev.target.closest("[data-sort]");
  if (sortBtn) {
    const key = sortBtn.getAttribute("data-sort");
    if (uiState.sortBy === key) uiState.sortDir = uiState.sortDir === "asc" ? "desc" : "asc";
    else {
      uiState.sortBy = key;
      uiState.sortDir = "asc";
    }
    render();
    return;
  }

  const drawerBtn = ev.target.closest("[data-open-drawer]");
  if (drawerBtn) {
    openDrawer(drawerBtn.getAttribute("data-open-drawer"));
    return;
  }

  const approvalSel = ev.target.closest("[data-select-approval]");
  if (approvalSel) {
    uiState.selectedApprovalKey = approvalSel.getAttribute("data-select-approval");
    render();
    return;
  }

  const accApprove = ev.target.closest("[data-confirm-approve-accessible]");
  if (accApprove) {
    const [loanId, propId] = accApprove.getAttribute("data-confirm-approve-accessible").split(":");
    try {
      await approveProposal(loanId, propId);
    } catch (err) {
      alert(err.message);
    }
    return;
  }

  const rejBtn = ev.target.closest("[data-reject-proposal]");
  if (rejBtn) {
    const [loanId, propId] = rejBtn.getAttribute("data-reject-proposal").split(":");
    try {
      await rejectProposal(loanId, propId);
    } catch (err) {
      alert(err.message);
    }
    return;
  }

  const extBtn = ev.target.closest("[data-mark-external], #btn-mark-external-review");
  if (extBtn) {
    const loanId = extBtn.getAttribute("data-mark-external") || extBtn.getAttribute("data-loan-id");
    try {
      await markReadyForExternalReview(loanId);
    } catch (err) {
      alert(err.message);
    }
    return;
  }

  const staleBtn = ev.target.closest("#btn-simulate-stale");
  if (staleBtn) {
    await simulateNewEvidenceStale(staleBtn.getAttribute("data-loan-id"));
    return;
  }

  const jsonBtn = ev.target.closest("[data-download-receipt-json]");
  if (jsonBtn) {
    const loanId = jsonBtn.getAttribute("data-download-receipt-json");
    const rec = await exportLoanReceipt(loanId);
    downloadBlob(`audit-receipt-${loanId}.json`, JSON.stringify(rec, null, 2) + "\n", "application/json");
    return;
  }

  const txtBtn = ev.target.closest("[data-download-receipt-txt]");
  if (txtBtn) {
    const loanId = txtBtn.getAttribute("data-download-receipt-txt");
    const rec = await exportLoanReceipt(loanId);
    downloadBlob(`audit-receipt-${loanId}.txt`, renderReceiptPlainText(rec, formatCents), "text/plain");
    return;
  }

  // Close mobile sidebar after navigating on narrow screens
  if (ev.target.closest(".ws-nav__item, .ws-loan-quick__link")) {
    sidebarEl.classList.remove("is-open");
    scrimEl.hidden = true;
  }
});

contentEl.addEventListener("input", (ev) => {
  if (ev.target && ev.target.id === "portfolio-search") {
    uiState.search = ev.target.value;
    const pos = ev.target.selectionStart;
    render().then(() => {
      const inp = document.getElementById("portfolio-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    });
  }
});

identitySelect.addEventListener("change", () => {
  setIdentity(identitySelect.value);
});

document.getElementById("btn-reset-demo").addEventListener("click", async () => {
  closeDrawer();
  await initStore(true);
});

document.getElementById("btn-close-drawer").addEventListener("click", closeDrawer);

document.getElementById("btn-open-nav").addEventListener("click", () => {
  sidebarEl.classList.add("is-open");
  scrimEl.hidden = false;
});

document.getElementById("btn-close-nav").addEventListener("click", () => {
  sidebarEl.classList.remove("is-open");
  scrimEl.hidden = true;
});

scrimEl.addEventListener("click", () => {
  sidebarEl.classList.remove("is-open");
  scrimEl.hidden = true;
});

window.addEventListener("hashchange", () => {
  closeDrawer();
  render();
});

// Populate sidebar 7-state square mark legend once
sidebarLegendEl.innerHTML = ALL_STATES.map((s) => statusMarkHtml(s)).join("");

subscribe(() => {
  render();
});

initStore(false).then(() => {
  render();
});
