import { h, mount, money, pct, pill, titleCase, announce, mono, shortHash } from "../dom.js";
import { Freshness, errorState, loading } from "../states.js";

const TABS = [
  ["overview", "Overview"], ["evidence", "Evidence"], ["compliance", "Compliance"], ["proposals", "Proposals"],
  ["tasks", "Counterparties"], ["audit", "Audit"], ["agents", "Agents"],
];
const TAB_MODULES = {
  overview: () => import("./case/overview.js"), evidence: () => import("./case/evidence.js"), compliance: () => import("./case/compliance.js"),
  proposals: () => import("./case/proposals.js"), tasks: () => import("./case/tasks.js"), audit: () => import("./case/audit.js"),
  agents: () => import("./case/agents.js"),
};

export async function render(ctx) {
  const { api, outlet, params, onCleanup, go } = ctx;
  const loanId = params[0];
  const tab = TABS.some(([k]) => k === params[1]) ? params[1] : "overview";
  if (!loanId) return go("#/portfolio");

  mount(outlet, loading("Loading case"));
  let loan;
  try { loan = await api.loan(loanId); } catch (err) { mount(outlet, errorState(err, () => render(ctx))); return; }

  const state = { loan, busy: false, pendingStale: null };
  const head = h("div", { class: "case-head" });
  const panel = h("div", { id: "tabpanel", role: "tabpanel", class: "tabpanel", tabindex: "-1", "aria-labelledby": `tab-${tab}` });
  const fresh = new Freshness({ maxAgeSec: 120, onRefresh: () => reload() });
  const staleBar = h("div", { class: "notice notice-warn stale-bar", role: "alert", hidden: true });
  onCleanup(() => fresh.destroy());

  const tablist = h("div", { class: "tabs", role: "tablist", "aria-label": "Case sections", onkeydown: onTabKey },
    TABS.map(([k, label]) => h("a", { role: "tab", id: `tab-${k}`, href: `#/loans/${loanId}/${k}`, "aria-selected": String(k === tab),
      "aria-controls": "tabpanel", tabindex: k === tab ? "0" : "-1", class: "tab" }, label)));

  function onTabKey(e) {
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length
      : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  }

  mount(outlet, h("div", { class: "page" }, h("nav", { class: "crumbs", "aria-label": "Breadcrumb" },
    h("a", { href: "#/portfolio" }, "Portfolio"), h("span", { "aria-hidden": "true" }, " / "), h("span", { "aria-current": "page" }, loan.external_ref)),
  head, staleBar, tablist, panel));

  function paintHead() {
    const l = state.loan;
    const terms = l.snapshot?.loan || {};
    mount(head,
      h("div", { class: "case-title" },
        h("div", {}, h("p", { class: "eyebrow" }, titleCase(l.product_type), " · closes ", l.closing_date),
          h("h1", {}, l.external_ref, h("span", { class: "sub" }, l.loan_id))),
        h("div", { class: "case-status" },
          pill(l.readiness),
          h("span", { class: "version", title: `Snapshot ${l.snapshot_hash}` }, `Version ${l.version}`),
          h("a", { class: "btn btn-ghost btn-sm", href: `#/ledger/${encodeURIComponent(l.loan_id)}` }, "Calibrated Ledger"),
          fresh.el)),
      h("ul", { class: "facts" },
        h("li", {}, h("span", {}, "Principal"), h("strong", {}, money(terms.principal_minor))),
        h("li", {}, h("span", {}, "Note rate"), h("strong", {}, pct(terms.note_rate_pct))),
        h("li", {}, h("span", {}, "Term"), h("strong", {}, `${terms.term_months} months`)),
        h("li", {}, h("span", {}, "Payment"), h("strong", {}, money(terms.payment_minor))),
        h("li", {}, h("span", {}, "Cure credit"), h("strong", {}, money(l.snapshot?.cure_credit_minor))),
        h("li", {}, h("span", {}, "Snapshot"), mono(shortHash(l.snapshot_hash, 12), l.snapshot_hash)),
        h("li", { class: "release" }, h("span", {}, "Release to funding"), h("strong", { class: "t-block" }, "Not available"))));
  }
  paintHead();

  async function reload({ quiet = false } = {}) {
    try {
      state.loan = await api.loan(loanId);
      state.pendingStale = null;
      staleBar.hidden = true;
      fresh.touch();
      paintHead();
      await paintTab();
      if (!quiet) announce("Case refreshed.");
    } catch (err) {
      fresh.markStale("Could not refresh this case.");
      if (err.permissionDenied) mount(panel, errorState(err));
      else if (err.kind === "conflict") mount(panel, errorState(err, () => reload()));
    }
  }

  const tabCtx = {
    ...ctx, loanId, get loan() { return state.loan; }, reload, panel,
    /** While a decision dialog is open we must not swap data underneath the user. */
    setBusy(b) { state.busy = b; if (!b && state.pendingStale) reload(); },
  };

  let tabCleanup = [];
  let painted = null; // a tab that returned {refresh} keeps its DOM when the case changes
  async function paintTab() {
    if (painted?.refresh) { await painted.refresh(state.loan); return; }
    for (const fn of tabCleanup.splice(0)) fn();
    mount(panel, loading());
    const mod = await TAB_MODULES[tab]();
    painted = (await mod.render({ ...tabCtx, onCleanup: (fn) => tabCleanup.push(fn) })) || null;
  }
  onCleanup(() => tabCleanup.forEach((fn) => fn()));
  await paintTab();

  // Live updates: per-loan event stream. New versions or decisions elsewhere refresh the case, or mark it stale while busy.
  const ctrl = new AbortController();
  onCleanup(() => ctrl.abort());
  (async () => {
    let cursor = state.loan.event_cursor ?? null;
    let backoff = 1000;
    while (!ctrl.signal.aborted) {
      try {
        cursor = await api.stream(loanId, { cursor, signal: ctrl.signal, onEvent: (ev) => {
          fresh.touch();
          if (state.busy) {
            state.pendingStale = ev;
            staleBar.hidden = false;
            mount(staleBar,
              h("span", {}, h("strong", {}, "This case changed while you were working. "),
                `${ev.type} at version ${ev.loan_version}. Your open action will be checked against the current version by the server; refresh before deciding.`),
              h("button", { type: "button", class: "btn btn-sm", onclick: () => reload() }, "Refresh now"));
          } else {
            scheduleReload(ev);
          }
        } });
        backoff = 1000;
      } catch (err) {
        if (ctrl.signal.aborted) return;
        fresh.markStale(err.kind === "network" ? "Live updates disconnected. Retrying…" : "Live updates unavailable.");
        await new Promise((r) => setTimeout(r, backoff));
        backoff = Math.min(backoff * 2, 15000);
      }
    }
  })();

  let pending = null;
  function scheduleReload(ev) {
    clearTimeout(pending);
    pending = setTimeout(() => { reload({ quiet: true }); announce(`Case updated: ${ev.type.replace(/\./g, " ")}.`); }, 350);
  }
  onCleanup(() => clearTimeout(pending));
}
