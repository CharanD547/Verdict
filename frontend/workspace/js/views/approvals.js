import { h, mount, titleCase } from "../dom.js";
import { Freshness, errorState, loading } from "../states.js";
import { proposalCard } from "./decide.js";
import { evaluateDecisionEligibility } from "./ledger-model.js";

const STATUSES = ["PENDING_REVIEW", "APPROVED", "REJECTED", "STALE", "EXPIRED", ""];

export async function render({ api, me, outlet, query, onCleanup }) {
  const status = query.get("status") ?? "PENDING_REVIEW";
  const summary = h("div");
  const body = h("div", { class: "stack" });
  let busy = false;
  const fresh = new Freshness({ maxAgeSec: 45, onRefresh: () => refresh() });
  onCleanup(() => fresh.destroy());
  const filter = h("div", { class: "segmented", role: "group", "aria-label": "Status" }, STATUSES.map((s) =>
    h("a", { href: `#/approvals?status=${s}`, class: "seg", "aria-current": s === status ? "true" : null }, s ? titleCase(s) : "All")));
  mount(outlet, h("div", { class: "page" },
    h("div", { class: "page-head" },
      h("div", {}, h("p", { class: "eyebrow" }, "Human approval"), h("h1", {}, me.actions.includes("proposal.decide") ? "Approval inbox" : "Approvals"),
        h("p", { class: "lede-sm" }, "Every committed change passes through a separate human approver. Agents and creators cannot approve their own proposals.")),
      fresh.el),
    filter, summary, body));

  async function refresh() {
    if (busy) { fresh.markStale("New data may be available. Finish your decision, then refresh."); return; }
    if (!body.childElementCount) mount(body, loading("Loading approvals"));
    try {
      const { items } = await api.approvals(status || undefined);
      fresh.touch();
      paintSummary(items);
      if (!items.length) {
        mount(body, h("div", { class: "state state-empty" }, h("h2", {}, status === "PENDING_REVIEW" ? "Inbox zero" : "Nothing here"),
          h("p", {}, status === "PENDING_REVIEW" ? "No proposals are waiting for a decision in your scope." : "No proposals with this status.")));
        return;
      }
      mount(body, items.map((p) => proposalCard(api, me, p, { decisionSheet: true, fresh: p.is_fresh, canDecide: p.can_decide,
        setBusy: (b) => { busy = b; }, onDone: () => refresh() })));
      const focus = query.get("focus");
      if (focus) document.getElementById(`p-${focus}`)?.scrollIntoView({ block: "start" });
    } catch (err) { mount(summary); mount(body, errorState(err, refresh)); }
  }

  function paintSummary(items) {
    if (!items.length) { mount(summary); return; }
    const pending = items.filter((p) => p.status === "PENDING_REVIEW");
    if (!pending.length) { mount(summary); return; }
    const evals = pending.map((p) => evaluateDecisionEligibility(p, me));
    const actionable = evals.filter((e) => e.canDecide).length;
    const sameActor = evals.filter((e) => e.isProposer).length;
    const stale = evals.filter((e) => !e.isFresh).length;
    mount(summary, h("ul", { class: "kpis approval-kpis", "aria-label": "Approval queue summary" },
      h("li", { class: "kpi kpi-warn" }, h("span", { class: "kpi-value" }, String(pending.length)), h("span", { class: "kpi-label" }, "Pending review")),
      h("li", { class: `kpi ${actionable ? "kpi-ok" : ""}` }, h("span", { class: "kpi-value" }, String(actionable)), h("span", { class: "kpi-label" }, "Actionable by you")),
      sameActor ? h("li", { class: "kpi kpi-block" }, h("span", { class: "kpi-value" }, String(sameActor)), h("span", { class: "kpi-label" }, "Same-actor blocked")) : null,
      stale ? h("li", { class: "kpi kpi-warn" }, h("span", { class: "kpi-value" }, String(stale)), h("span", { class: "kpi-label" }, "Stale version")) : null));
  }

  const timer = setInterval(() => { if (!busy) refresh(); }, 30000);
  onCleanup(() => clearInterval(timer));
  await refresh();
}
