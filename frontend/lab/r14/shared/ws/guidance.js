/* Human-facing next steps and the case journey.
 *
 * These are labels over the server's workflow projection; they never decide
 * whether an action is allowed. `workflow.actionable_by_me` remains the
 * authority for the button, and the server checks the write again. */

const NEXT = {
  ENTER_LOAN_ESTIMATE: ["Enter the Loan Estimate", "Record the agreed terms and the estimate that will be the tolerance baseline."],
  UPLOAD_ARTIFACT: ["Upload the Closing Disclosure", "The previous upload was refused. Upload the lender's current disclosure for this case."],
  UPLOAD_CLOSING_DISCLOSURE: ["Upload the Closing Disclosure", "The estimate is on the case. Intake the lender's disclosure and let the server process it."],
  RUN_EVALUATION: ["Reconcile the documents", "Ask the server to compare the Closing Disclosure against the Loan Estimate."],
  REQUEST_EVIDENCE: ["Request scoped evidence", "Ask a counterparty to confirm only the fields this case permits."],
  PROPOSE_CORRECTION: ["Prepare the correction", "Review the server-computed cure and propose the correction against this version."],
  DECIDE_PROPOSAL: ["Independent decision required", "A different account must approve or reject the pending proposal."],
  PROPOSE_READY_FOR_EXTERNAL_REVIEW: ["Request readiness confirmation", "No blocking finding remains. Ask an independent approver to confirm external review."],
  UPLOAD_ARTIFACT_RECOVERY: ["Upload the accepted disclosure again", "The server will identify the accepted record and restore its place in the case."],
};

export function nextActionView(workflow = {}) {
  const raw = workflow.next_action || workflow.next_action_for_role || "";
  const [label, hint] = NEXT[raw] || [
    raw ? raw.replace(/_/g, " ").toLowerCase() : "No action is assigned",
    workflow.stage === "INDEPENDENT_APPROVAL"
      ? "The file is with an independent approver. The closer cannot decide it."
      : workflow.stage === "EXTERNAL_REVIEW_READY"
        ? "The file may move to external review. Verdict does not release funds."
        : "Read the current record before taking the next step.",
  ];
  return {
    raw,
    label,
    hint,
    actionable: Boolean(workflow.actionable_by_me && raw),
    owner: workflow.responsible_role || "closer",
    stage: workflow.stage || "",
  };
}

export function journeySteps(loan = {}, evaluation = null, proposals = []) {
  const docs = loan.snapshot?.disclosures || {};
  const disclosureState = loan.workflow?.disclosure_state || null;
  const disclosureHold = ["QUARANTINED", "EVIDENCE_ONLY", "REJECTED"].includes(disclosureState)
    && Boolean(loan.readiness_reason);
  const hasEstimate = Boolean(docs.le);
  const hasDisclosure = Boolean(docs.cd);
  const hasEvaluation = Boolean(evaluation?.evaluation_id || loan.latest_evaluation_id);
  const pending = proposals.filter((proposal) => String(proposal.status || "").startsWith("PENDING"));
  const ready = loan.readiness === "READY_FOR_EXTERNAL_REVIEW";
  const steps = [
    { id: "baseline", label: "Baseline", detail: hasEstimate ? "Loan Estimate recorded" : "Terms and estimate" },
    { id: "disclosure", label: "Disclosure", detail: hasDisclosure ? (disclosureHold ? "Intake refused" : "Closing Disclosure on record") : "Lender disclosure" },
    { id: "reconcile", label: "Reconcile", detail: hasEvaluation ? "Server findings recorded" : "Tolerance comparison" },
    { id: "authority", label: "Authorise", detail: ready ? "External review confirmed" : pending.length ? "Independent decision pending" : "Correction or readiness" },
  ];
  let current = null;
  if (!hasEstimate) current = "baseline";
  else if (!hasDisclosure || disclosureHold) current = "disclosure";
  else if (!hasEvaluation) current = "reconcile";
  else if (!ready) current = "authority";
  const done = {
    baseline: hasEstimate,
    disclosure: hasDisclosure && !disclosureHold,
    reconcile: hasEvaluation,
    authority: ready,
  };
  return steps.map((step) => ({ ...step, state: done[step.id] ? "done" : step.id === current ? "current" : "ahead" }));
}

export function journeyMarkup(loan, evaluation, proposals = []) {
  const steps = journeySteps(loan, evaluation, proposals);
  const current = steps.find((step) => step.state === "current");
  return `<nav class="journey" aria-label="Case journey${current ? `; current step: ${current.label}` : ""}">
    <ol class="journey__list">
      ${steps.map((step, index) => `<li class="journey__step is-${step.state}">
        <span class="journey__n">${String(index + 1).padStart(2, "0")}</span>
        <span class="journey__body"><b>${step.label}</b><small>${step.detail}</small></span>
        <span class="journey__mark" aria-hidden="true">${step.state === "done" ? "✓" : step.state === "current" ? "•" : ""}</span>
      </li>`).join("")}
    </ol>
  </nav>`;
}

export function stageCopy(stage) {
  return {
    DISCLOSURE_PROCESSING_OR_REVIEW: "Disclosure intake",
    LOAN_ESTIMATE_REQUIRED: "Loan Estimate required",
    CLOSING_DISCLOSURE_REQUIRED: "Closing Disclosure required",
    RECONCILIATION_REQUIRED: "Reconciliation required",
    EXCEPTION_REVIEW: "Exception review",
    REVIEW_READY: "Ready for independent confirmation",
    INDEPENDENT_APPROVAL: "Independent approval",
    EXTERNAL_REVIEW_READY: "External review ready",
  }[stage] || String(stage || "").replace(/_/g, " ").toLowerCase();
}
