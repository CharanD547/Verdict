import { h, mount, toast, dialog, field, mono } from "../../dom.js";
import { errorState, loading } from "../../states.js";
import { proposalCard } from "../decide.js";
import { newKey } from "../../api.js";

export async function render({ api, me, loan, panel, loanId, reload, setBusy }) {
  mount(panel, loading("Loading proposals"));
  let items;
  try { ({ items } = await api.proposals(loanId)); } catch (err) { mount(panel, errorState(err, () => reload())); return; }
  const decisionSheet = me.actions.includes("proposal.decide");
  const canReady = loan.allowed_actions.includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW");
  const canProposeCorrection = loan.allowed_actions.includes("PROPOSE_CORRECTION");
  const ordered = [...items].reverse();
  const hasPending = ordered.some((p) => p.status === "PENDING_REVIEW");
  mount(panel,
    canReady ? h("div", { class: "notice notice-ok" },
      h("p", {}, h("strong", {}, "All checks pass on version ", String(loan.version), ". "),
        "You can ask to mark this loan ready for external review. A different person must approve it."),
      h("button", { type: "button", class: "btn btn-primary", onclick: proposeReady }, "Ask to mark ready for external review")) : null,
    !hasPending && canProposeCorrection ? h("div", { class: "notice notice-info" },
      h("p", {}, "Nothing is waiting for approval on version ", String(loan.version), ". Verdict has a fix ready on the Checks tab."),
      h("a", { class: "btn btn-sm", href: `#/loans/${loanId}/compliance` }, "Go to Checks")) : null,
    ordered.length ? h("div", { class: "stack" }, ordered.map((p) => proposalCard(api, me, p, {
      decisionSheet, currentVersion: loan.version, setBusy, onDone: () => reload({ quiet: true }) })))
      : h("div", { class: "state state-empty" }, h("h2", {}, "No fixes proposed yet"),
        h("p", {}, "When the checks find a problem, the closer proposes the fix from the Checks tab. It then appears here for approval.")));

  async function proposeReady() {
    setBusy(true);
    const reason = h("textarea", { class: "input", rows: "2", maxlength: "300" }, "All blocking findings resolved on the current version.");
    const c = await dialog({ title: "Ask to mark ready for external review", body: h("div", {},
      h("p", {}, "This asks an approver to confirm the loan is ready for external review (version ", mono(String(loan.version)), "). It does not close the loan or move any money."),
      field({ label: "Reason", id: "ready-reason", input: reason })),
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Submit for approval", value: "go", tone: "primary", submit: true }] });
    setBusy(false);
    if (c !== "go") return;
    try {
      await api.propose(loanId, { action_type: "READY_FOR_EXTERNAL_REVIEW", expected_version: loan.version, ops: [], reason: reason.value }, newKey("ready"));
      toast("Request sent. It now waits for a different person to approve it.", "ok");
    } catch (err) { toast(err.code === "POLICY_DENIED" ? `Blocked: ${(err.details.reasons || []).join(", ")}` : err.message, "block"); }
    reload({ quiet: true });
  }
}
