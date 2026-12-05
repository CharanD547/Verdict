import { h, mount, pill } from "../dom.js";
import { errorState, loading } from "../states.js";
import { auditPanel } from "./auditpanel.js";

export async function render({ api, outlet, params, go }) {
  const body = h("div");
  const picker = h("div", { class: "toolbar" });
  mount(outlet, h("div", { class: "page" },
    h("div", { class: "page-head" }, h("div", {}, h("p", { class: "eyebrow" }, "Audit"), h("h1", {}, "Audit explorer"),
      h("p", { class: "lede-sm" }, "Hash-chained audit events per loan: uploads, evaluations, proposals, policy blocks, decisions, commits and agent tool calls."))),
    picker, body));
  mount(body, loading("Loading loans"));
  let items;
  try { ({ items } = await api.portfolio()); } catch (err) { mount(body, errorState(err, () => render({ api, outlet, params, go }))); return; }
  if (!items.length) { mount(body, h("div", { class: "state state-empty" }, h("h2", {}, "No loans in your scope"))); return; }
  const loanId = params[0] || items[0].loan_id;
  const sel = h("select", { class: "select", "aria-label": "Loan", onchange: (e) => go(`#/audit/${e.target.value}`) },
    items.map((i) => h("option", { value: i.loan_id, selected: i.loan_id === loanId }, `${i.external_ref} · ${i.loan_id}`)));
  const current = items.find((i) => i.loan_id === loanId);
  mount(picker, h("label", { for: "audit-loan", class: "identity-label" }, "Loan"), Object.assign(sel, { id: "audit-loan" }),
    current ? pill(current.readiness) : null,
    h("a", { href: `#/loans/${loanId}`, class: "btn btn-ghost btn-sm" }, "Open case"),
    h("a", { href: `#/ledger/${encodeURIComponent(loanId)}`, class: "btn btn-ghost btn-sm" }, "Calibrated Ledger"));
  await auditPanel(api, loanId, body);
}
