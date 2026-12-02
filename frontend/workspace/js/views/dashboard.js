import { h, mount, money, pill, section, table, titleCase, when, ago, who } from "../dom.js";
import { Freshness, errorState, loading } from "../states.js";

export async function render({ api, me, outlet, onCleanup }) {
  const body = h("div", { class: "stack" });
  const fresh = new Freshness({ maxAgeSec: 60, onRefresh: () => refresh(true) });
  onCleanup(() => fresh.destroy());
  mount(outlet, h("div", { class: "page" },
    h("div", { class: "page-head" },
      h("div", {}, h("p", { class: "eyebrow" }, "Operations"), h("h1", {}, "Closing dashboard"),
        h("p", { class: "lede-sm" }, "Server-derived status for every loan in your scope. Release to funding is never available in this system.")),
      fresh.el),
    body));

  let first = true;
  async function refresh(manual = false) {
    if (first) mount(body, loading("Loading dashboard"));
    try {
      const d = await api.dashboard();
      first = false;
      fresh.touch();
      paint(d);
    } catch (err) {
      if (first || manual) mount(body, errorState(err, () => refresh(true)));
      else fresh.markStale("Could not refresh. Showing the last data received.");
    }
  }
  const timer = setInterval(() => refresh(), 20000);
  onCleanup(() => clearInterval(timer));
  await refresh();

  function paint(d) {
    if (!d.loan_count) {
      mount(body, h("div", { class: "state state-empty" }, h("h2", {}, "No loans in your scope"),
        h("p", {}, "This identity has no loan assignments. Switch identity or ask an administrator to grant scope.")));
      return;
    }
    const kpis = h("ul", { class: "kpis", "aria-label": "Key figures" },
      kpi("Loans in scope", d.loan_count),
      kpi("Held", d.held_count, d.held_count ? "block" : "ok"),
      kpi("Ready for review", (d.by_readiness.REVIEW_READY || 0) + (d.by_readiness.READY_FOR_EXTERNAL_REVIEW || 0), "ok"),
      kpi("Blocking findings", d.open_blocking_finding_count, d.open_blocking_finding_count ? "block" : "ok"),
      kpi("Pending approvals", d.pending_approvals.length, d.pending_approvals.length ? "warn" : null),
      kpi("Open evidence requests", d.outstanding_tasks.length, d.outstanding_tasks.length ? "warn" : null),
      kpi("Uncured tolerance", money(d.total_cure_shortfall_minor), d.total_cure_shortfall_minor ? "block" : "ok"));

    const byLoan = {};
    for (const f of d.open_findings) (byLoan[f.loan_id] ||= { ref: f.external_ref, items: [] }).items.push(f);

    mount(body, kpis,
      h("div", { class: "grid-2" },
        section("Needs attention",
          table({ caption: "Loans with open findings", columns: [
            { label: "Loan", render: (r) => h("a", { href: `#/loans/${r.id}/compliance` }, r.ref) },
            { label: "Open findings", render: (r) => h("span", { class: "chips" }, r.items.map((f) => pill(f.blocking ? "FAIL" : "PENDING", f.blocking ? f.rule_id : `${f.rule_id} · non-blocking`))) },
            { label: "Amounts", num: true, render: (r) => money(r.items.find((f) => f.rule_id === "TRID_CURE")?.amount_minor ?? null) },
          ], rows: Object.entries(byLoan).map(([id, v]) => ({ id, ...v })), empty: "No open findings. Every loan in scope has a current, clean evaluation or is awaiting evidence." })),
        section("Required tolerance cures",
          table({ caption: "Required cures", columns: [
            { label: "Loan", render: (r) => h("a", { href: `#/loans/${r.loan_id}/compliance` }, r.external_ref) },
            { label: "Required", num: true, render: (r) => money(r.required_cure_minor) },
            { label: "Credited", num: true, render: (r) => money(r.cure_credit_minor) },
            { label: "Shortfall", num: true, render: (r) => h("strong", { class: r.cure_shortfall_minor ? "t-block" : "t-ok" }, money(r.cure_shortfall_minor)) },
          ], rows: d.required_cures, empty: "No tolerance cures are required on the current evaluations." }))),
      h("div", { class: "grid-2" },
        section("Pending approvals",
          table({ caption: "Pending approvals", columns: [
            { label: "Proposal", render: (r) => h("a", { href: `#/approvals?focus=${r.proposal_id}` }, titleCase(r.action_type)) },
            { label: "Loan", render: (r) => h("a", { href: `#/loans/${r.loan_id}/proposals` }, r.loan_id) },
            { label: "Expires", render: (r) => when(r.expires_at) },
          ], rows: d.pending_approvals, empty: "No proposals are waiting for a human decision." })),
        section("Outstanding evidence requests",
          table({ caption: "Outstanding tasks", columns: [
            { label: "Request", render: (r) => titleCase(r.kind) },
            { label: "Loan", render: (r) => h("a", { href: `#/loans/${r.loan_id}/tasks` }, r.loan_id) },
            { label: "Counterparty", render: (r) => who(r.assignee_principal_id) },
            { label: "State", render: (r) => pill(r.state) },
          ], rows: d.outstanding_tasks, empty: "No counterparty requests are open." }))),
      h("div", { class: "grid-2" },
        section("Recent activity",
          d.recent_events.length ? h("ol", { class: "feed" }, d.recent_events.map((e) => h("li", {},
            h("span", { class: "feed-type" }, e.event_type),
            h("a", { href: `#/loans/${e.loan_id}/audit` }, e.loan_id), " · v", e.loan_version, " · ", who(e.actor_ref),
            h("time", { datetime: e.occurred_at, title: when(e.occurred_at) }, ago(e.occurred_at))))) : h("p", { class: "empty-inline" }, "No events yet.")),
        section("Agent runs",
          table({ caption: "Agent runs", columns: [
            { label: "Run", render: (r) => h("a", { href: `#/agents/${r.run_id}` }, titleCase(r.agent_kind)) },
            { label: "Loan", render: (r) => r.loan_id || "Counterparty inbox" },
            { label: "State", render: (r) => pill(r.state) },
            { label: "Steps", num: true, render: (r) => `${r.steps_used}/${r.max_steps}` },
          ], rows: d.agent_runs, empty: me.role === "closer" ? "No agent runs yet. Start one from a loan's Agents tab." : "No agent runs yet." }))));
  }
}

function kpi(label, value, tone) {
  return h("li", { class: `kpi${tone ? ` kpi-${tone}` : ""}` }, h("span", { class: "kpi-value" }, String(value)), h("span", { class: "kpi-label" }, label));
}
