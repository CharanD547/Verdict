import { h, mount, money, pct, pill, table, titleCase, when } from "../dom.js";
import { Freshness, errorState, loading } from "../states.js";

export async function render({ api, me, outlet, onCleanup, query }) {
  const body = h("div");
  const fresh = new Freshness({ maxAgeSec: 60, onRefresh: () => refresh() });
  onCleanup(() => fresh.destroy());
  const search = h("input", { type: "search", class: "input", placeholder: "Filter by loan or reference", "aria-label": "Filter loans",
    value: query.get("q") || "", oninput: () => paint() });
  const readiness = h("select", { class: "select", "aria-label": "Readiness filter", onchange: () => paint() },
    h("option", { value: "" }, "All readiness states"),
    ["HELD", "COLLECTING", "REVIEW_READY", "READY_FOR_EXTERNAL_REVIEW"].map((s) => h("option", { value: s }, titleCase(s))));
  mount(outlet, h("div", { class: "page" },
    h("div", { class: "page-head" },
      h("div", {}, h("p", { class: "eyebrow" }, "Portfolio"), h("h1", {}, "Loans"),
        h("p", { class: "lede-sm" }, "Readiness, blockers and cure exposure for each loan, computed by the server from the committed version.")),
      h("div", { class: "dash-actions" }, fresh.el,
        me.actions.includes("loan.create") && me.loan_scope.includes("*") ? h("a", { class: "btn btn-primary", href: "#/newloan" }, "New loan") : null)),
    h("div", { class: "toolbar" }, search, readiness),
    body));

  const onKey = (e) => { if (e.key === "/" && document.activeElement !== search && !e.target.closest("input,textarea,select")) { e.preventDefault(); search.focus(); } };
  document.addEventListener("keydown", onKey);
  onCleanup(() => document.removeEventListener("keydown", onKey));

  let data = null;
  async function refresh() {
    if (!data) mount(body, loading("Loading portfolio"));
    try { data = await api.portfolio(); fresh.touch(); paint(); } catch (err) { mount(body, errorState(err, refresh)); }
  }
  function paint() {
    if (!data) return;
    const q = search.value.trim().toLowerCase();
    const r = readiness.value;
    const rows = data.items.filter((i) => (!q || i.loan_id.includes(q) || i.external_ref.toLowerCase().includes(q)) && (!r || i.readiness === r));
    if (!data.items.length) {
      mount(body, h("div", { class: "state state-empty" }, h("h2", {}, "No loans yet"),
        me.actions.includes("loan.create") && me.loan_scope.includes("*")
          ? h("div", {}, h("p", {}, "Start with a guided closing file: loan terms, then the Loan Estimate the closing disclosure is measured against."),
              h("a", { class: "btn btn-primary", href: "#/newloan" }, "Create the first loan"))
          : h("p", {}, "This identity is not assigned to any loan. A closer creates the first one.")));
      return;
    }
    mount(body, table({ caption: "Loan portfolio", columns: [
      { label: "Loan", render: (i) => h("span", {}, h("a", { href: `#/loans/${i.loan_id}`, class: "strong" }, i.external_ref), " ", h("a", { href: `#/ledger/${encodeURIComponent(i.loan_id)}`, class: "portfolio-ledger-link" }, "Ledger"), h("span", { class: "sub" }, i.loan_id)) },
      { label: "Readiness", render: (i) => pill(i.readiness) },
      { label: "Principal", num: true, render: (i) => money(i.principal_minor) },
      { label: "Rate", num: true, render: (i) => pct(i.note_rate_pct) },
      { label: "Closing", render: (i) => i.closing_date },
      { label: "Version", num: true, render: (i) => `v${i.version}` },
      { label: "Blockers", num: true, render: (i) => i.blocking_finding_count ? h("strong", { class: "t-block" }, String(i.blocking_finding_count)) : "0" },
      { label: "Cure shortfall", num: true, render: (i) => i.cure_shortfall_minor ? h("strong", { class: "t-block" }, money(i.cure_shortfall_minor)) : money(i.cure_shortfall_minor ?? 0) },
      { label: "Open tasks", num: true, render: (i) => String(i.open_task_count) },
      { label: "Approvals", num: true, render: (i) => i.pending_proposal_count ? h("strong", { class: "t-warn" }, String(i.pending_proposal_count)) : "0" },
      { label: "Updated", render: (i) => when(i.updated_at) },
    ], rows, empty: "No loans match this filter." }));
  }
  await refresh();
}
