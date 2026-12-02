import { h, mount, toast, dialog, field, mono } from "../../dom.js";
import { errorState, loading } from "../../states.js";
import { proposalCard } from "../decide.js";
import { newKey } from "../../api.js";

export async function render({ api, me, loan, panel, loanId, reload, setBusy }) {
  mount(panel, loading("Loading proposals"));
  let items;
  try { ({ items } = await api.proposals(loanId)); } catch (err) { mount(panel, errorState(err, () => reload())); return; }
  const canReady = loan.allowed_actions.includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW");
  const canProposeCorrection = loan.allowed_actions.includes("PROPOSE_CORRECTION");
  const ordered = [...items].reverse();
  const hasPending = ordered.some((p) => p.status === "PENDING_REVIEW");
  mount(panel,
    canReady ? h("div", { class: "notice notice-ok" },
      h("p", {}, h("strong", {}, "All blocking findings are resolved on version ", String(loan.version), ". "),
        "You can propose marking this loan Ready for external review. A separate approver must confirm it."),
      h("button", { type: "button", class: "btn btn-primary", onclick: proposeReady }, "Propose ready for external review")) : null,
    !hasPending && canProposeCorrection ? h("div", { class: "notice notice-info" },
      h("p", {}, "No proposal is currently pending review on version ", String(loan.version), ". You can prepare a server-previewed correction from Compliance."),
      h("a", { class: "btn btn-sm", href: `#/loans/${loanId}/compliance` }, "Prepare correction in Compliance")) : null,
    ordered.length ? h("div", { class: "stack" }, ordered.map((p) => proposalCard(api, me, p, {
      currentVersion: loan.version, setBusy, onDone: () => reload({ quiet: true }) })))
      : h("div", { class: "state state-empty" }, h("h2", {}, "No proposals on this loan"),
        h("p", {}, "Corrections are proposed from the Compliance tab, by a closer or an authorized agent run.")));

  async function proposeReady() {
    setBusy(true);
    const reason = h("textarea", { class: "input", rows: "2", maxlength: "300" }, "All blocking findings resolved on the current version.");
    const c = await dialog({ title: "Propose ready for external review", body: h("div", {},
      h("p", {}, "Bound to version ", mono(String(loan.version)), ". This is not a closing, funding or disclosure action."),
      field({ label: "Reason", id: "ready-reason", input: reason })),
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Submit for approval", value: "go", tone: "primary", submit: true }] });
    setBusy(false);
    if (c !== "go") return;
    try {
      await api.propose(loanId, { action_type: "READY_FOR_EXTERNAL_REVIEW", expected_version: loan.version, ops: [], reason: reason.value }, newKey("ready"));
      toast("Ready-for-review proposal submitted.", "ok");
    } catch (err) { toast(err.code === "POLICY_DENIED" ? `Blocked: ${(err.details.reasons || []).join(", ")}` : err.message, "block"); }
    reload({ quiet: true });
  }
}
