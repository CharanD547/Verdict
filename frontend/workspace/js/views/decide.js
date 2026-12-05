// Proposal card + human decision flow shared by the case Proposals tab, Approval inbox, and Calibrated Ledger.

import { h, pill, titleCase, when, who, mono, shortHash, toast, dialog, field, kv, tech } from "../dom.js";
import { changesTable } from "./case/compliance.js";
import { evaluateDecisionEligibility } from "./ledger-model.js";
import { newKey } from "../api.js";

const ACTION_PLAIN = { CORRECTION: "Fix proposed", READY_FOR_EXTERNAL_REVIEW: "Request: mark ready for external review",
  CHANGE_PAYMENT_DESTINATION: "Request: change where money is sent" };

const REASONS = {
  APPROVE: [["VERIFIED_CORRECTION", "Verified correction"], ["READY_CONFIRMED", "Ready for external review confirmed"], ["OTHER", "Other"]],
  REJECT: [["EVIDENCE_INSUFFICIENT", "Evidence insufficient"], ["POLICY_CONCERN", "Policy concern"], ["OTHER", "Other"]],
};

export function proposalCard(api, me, p, { currentVersion, fresh, canDecide, onDone, decisionSheet = false, setBusy = () => {} }) {
  const elig = evaluateDecisionEligibility({ ...p, is_fresh: fresh ?? p.is_fresh, can_decide: canDecide ?? p.can_decide }, me, currentVersion);
  const { isFresh, isPending, isAgentCreated, canDecide: decideAllowed, reason: why, proposer, viewer } = elig;

  let approveBtn = null;
  let rejectBtn = null;
  let decideRow = null;
  if (decideAllowed) {
    approveBtn = h("button", { type: "button", class: "btn btn-primary", onclick: () => decide("APPROVE") }, "Approve");
    rejectBtn = h("button", { type: "button", class: "btn btn-danger", onclick: () => decide("REJECT") }, "Reject");
    decideRow = h("div", { class: "decide-row" }, approveBtn, rejectBtn);
  }

  const authorityStrip = isPending
    ? h("div", { class: `authority-strip${decideAllowed ? " is-eligible" : ""}` },
      h("span", { class: "authority-item" }, h("span", { class: "authority-label" }, "Proposer"), h("strong", {}, proposer || "—")),
      h("span", { class: "authority-sep", "aria-hidden": "true" }, "→"),
      h("span", { class: "authority-item" }, h("span", { class: "authority-label" }, "Reviewing as"), h("strong", {}, viewer || "—")),
      h("span", { class: "authority-badge" },
        decideAllowed ? pill("PASS", "Independent sign-off ready")
          : elig.isProposer ? pill("BLOCKED", "Same-actor blocked")
            : !isFresh ? pill("STALE", "Stale version")
              : pill("INFO", "Approver required")))
    : null;

  const context = kv([
      ["Proposed by", h("span", {}, proposer, isAgentCreated ? [" ", h("span", { class: "pill pill-info" }, "Agent")] : null)],
      decisionSheet ? ["Loan version", String(p.expected_version)] : null,
      ["Bound to", `version ${p.expected_version} · evaluation ${p.evaluation_id || "—"}`, { tech: true }],
      ["Intent hash", mono(shortHash(p.intent_hash, 16), p.intent_hash), { tech: true }],
      ["Risk", titleCase(p.intent?.risk || ""), { tech: true }],
      ["Who can approve", "A different person with the approver role"],
      ["Expires", when(p.expires_at)],
      ["Reason", p.intent?.reason || "—"],
      p.decision ? ["Decision", `${titleCase(p.decision.disposition || p.status)} by ${who(p.decision.actor_principal_id)} · ${titleCase(p.status_reason || "")} · ${when(p.decision.created_at)}`
        + (p.status === "APPROVED" && p.decision.resulting_version ? ` · committed version ${p.decision.resulting_version}` : p.status === "REJECTED" ? " · no change committed" : "")] : null,
      !p.decision && p.status_reason ? ["Status reason", titleCase(p.status_reason)] : null,
    ]);
  const changes = p.action_type === "READY_FOR_EXTERNAL_REVIEW"
      ? h("p", {}, "Marks the loan Ready for external review. It does not release funds, deliver disclosures or close the loan.")
      : changesTable(p.preview?.changes || []);

  return h("article", { class: `proposal proposal-${p.status.toLowerCase()}${decisionSheet ? " decision-sheet" : ""}`, id: `p-${p.proposal_id}` },
    h("header", { class: "proposal-head" },
      h("div", {},
        h("h3", {}, ACTION_PLAIN[p.action_type] || titleCase(p.action_type)),
        h("p", { class: "hint" },
          tech(mono(p.proposal_id)), " loan ",
          h("a", { href: `#/loans/${p.loan_id}/proposals` }, p.external_ref ? `${p.external_ref} (${p.loan_id})` : p.loan_id),
          tech(h("span", {}, " · ", h("a", { href: `#/ledger/${encodeURIComponent(p.loan_id)}` }, "Open in Calibrated Ledger"))))),
      h("div", { class: "proposal-status" }, pill(p.status), isPending ? (isFresh ? tech(pill("PASS", "Fresh")) : pill("STALE", "Out of date")) : null)),
    decisionSheet ? h("section", { class: "decision-changes" },
      h("h4", {}, "What approval changes"), changes) : null,
    authorityStrip,
    context,
    decisionSheet ? null : changes,
    h("p", { class: "hint" }, "Approving saves a new version of the loan. It never releases money."),
    decideRow || (why ? h("p", { class: "notice notice-info" }, why) : null));

  async function decide(decision) {
    setBusy(true);
    const reason = h("select", { class: "select" }, REASONS[decision].map(([v, l]) =>
      h("option", { value: v, selected: (p.action_type === "READY_FOR_EXTERNAL_REVIEW" ? v === "READY_CONFIRMED" : v === REASONS[decision][0][0]) }, l)));
    const confirmBox = h("input", { type: "checkbox", required: true, id: "dec-confirm" });
    const summaryBlock = p.action_type === "READY_FOR_EXTERNAL_REVIEW"
      ? h("p", { class: "notice notice-ok" }, "Marks the loan Ready for external review on version ", String(p.expected_version), ". Release to funding remains permanently unavailable.")
      : changesTable(p.preview?.changes || []);
    const choice = await dialog({
      title: `${decision === "APPROVE" ? "Approve" : "Reject"} ${titleCase(p.action_type).toLowerCase()}`,
      wide: true,
      body: h("div", {},
        h("p", {}, "Check the before and after values below. Before saving, Verdict re-checks that the loan hasn't changed, the request hasn't expired, and that you didn't propose it yourself."),
        kv([
          ["Intent hash", mono(p.intent_hash), { tech: true }],
          ["Expected version", String(p.expected_version), { tech: true }],
          ["Proposed by", proposer],
          ["Deciding as", viewer],
        ]),
        summaryBlock,
        tech(field({ label: "Reason code", id: "dec-reason", input: reason })),
        h("label", { class: "check" }, confirmBox, decision === "APPROVE"
          ? " I reviewed the before and after values. This commits a new loan version; it does not release funds."
          : " I reviewed this proposal. Rejecting leaves committed values unchanged.")),
      actions: [
        { label: "Cancel", value: "cancel" },
        { label: decision === "APPROVE" ? "Approve and commit" : "Reject", value: "go", tone: decision === "APPROVE" ? "primary" : "danger", submit: true },
      ],
    });
    if (choice !== "go") { setBusy(false); return; }

    if (approveBtn) approveBtn.disabled = true;
    if (rejectBtn) rejectBtn.disabled = true;
    if (decideRow) decideRow.setAttribute("aria-busy", "true");
    try {
      const r = await api.decide(p.proposal_id, { decision, expected_version: p.expected_version, intent_hash: p.intent_hash, reason_code: reason.value }, newKey("dec"));
      toast(decision === "REJECT" ? "Rejected. Committed values are unchanged."
        : p.action_type === "READY_FOR_EXTERNAL_REVIEW" ? "Approved. The loan is ready for external review; nothing was released."
          : `Approved. Loan is now version ${r.loan_version}; re-evaluation is queued.`, "ok");
    } catch (err) {
      const msg = {
        SEGREGATION_OF_DUTIES: "Segregation of duties: a different approver must decide.",
        PROPOSAL_STALE: "The loan changed; this proposal is stale.",
        PROPOSAL_EXPIRED: "This proposal expired.",
        PROPOSAL_NOT_PENDING: "Already decided by someone else.",
        INTENT_MISMATCH: "The intent no longer matches.",
      }[err.code];
      toast(msg || err.message, "block");
    } finally {
      if (approveBtn) approveBtn.disabled = false;
      if (rejectBtn) rejectBtn.disabled = false;
      if (decideRow) decideRow.removeAttribute("aria-busy");
      setBusy(false);
    }
    onDone?.();
  }
}
