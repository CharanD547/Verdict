/* Shared presentation vocabulary for tasks and receipts.
 *
 * The server remains the source of the values. These helpers only decide how a
 * task name and a submission receipt read in the interface, so investigation,
 * tasks and activity cannot drift into three different vocabularies. */
import { badge, dateTime, esc, plainMoney, titleCase, toneFor } from "./core.js";
import { TASK_KINDS, taskLabel } from "../../../r7/core/contracts.js";

export function taskName(task) {
  const base = TASK_KINDS[task.kind]?.label || "Evidence";
  return task.state === "VALIDATED" ? `${base} recorded` : taskLabel(task.kind);
}

export function requestLabel(task) {
  const base = TASK_KINDS[task.kind]?.label || "Evidence";
  return task.state === "VALIDATED" ? `${base} recorded` : `${base} requested`;
}

export function requestPhrase(task) {
  if (task.kind === "INSURANCE_BINDER") return "insurance-binder evidence";
  return `a ${(TASK_KINDS[task.kind]?.label || "evidence").toLowerCase()}`;
}

/* One vocabulary for workflow actions. The summary, inspector and ledger all
 * name the same server action the same way. */
export const ACTION_LABEL = {
  UPLOAD_ARTIFACT: "Upload the disclosure",
  UPLOAD_CLOSING_DISCLOSURE: "Upload the disclosure",
  UPLOAD_ARTIFACT_RECOVERY: "Upload the accepted disclosure again",
  RUN_EVALUATION: "Run reconciliation",
  PROPOSE_CORRECTION: "Prepare correction",
  REQUEST_EVIDENCE: "Request evidence",
  PROPOSE_READY_FOR_EXTERNAL_REVIEW: "Propose ready for review",
  DECIDE_PROPOSAL: "Open approvals",
};

export function actionLabel(raw, fallback = "Review the current record") {
  return ACTION_LABEL[raw] || fallback;
}

const fieldLabel = (key) => key
  .replace(/_minor$/, "")
  .replace(/_/g, " ")
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

/* One receipt renderer for the peer page and the investigation request panel.
 * The receipt is always a server projection; `receipt_source` is shown when the
 * server supplies it and the local route is still labelled as server-read. */
export function receiptMarkup(input, { empty = "No submission has been received.", detail = true } = {}) {
  const submissions = Array.isArray(input) ? input : input?.submissions || [];
  if (!submissions.length) return `<p class="fine">${esc(empty)}</p>`;
  return submissions.map((submission) => {
    const received = submission.received_at || submission.created_at;
    const applied = submission.applied_to_version ?? submission.applied_version;
    const source = submission.receipt_source === "SERVER_RECORD"
      ? "Read from the server receipt record"
      : "Server-recorded submission";
    return `<div class="receipt receipt--server">
      <div class="receipt__head">
        <span>${badge(titleCase(submission.state || ""), toneFor(submission.state))}</span>
        <span class="fine">${received ? esc(dateTime(received)) : "Server timestamp unavailable"}${applied != null ? ` · applied to v${esc(applied)}` : ""}</span>
      </div>
      <p class="receipt__source">${esc(source)}</p>
      <dl class="receipt__fields">${Object.entries(submission.fields || {}).map(([key, value]) => `<div>
        <dt>${esc(fieldLabel(key))}</dt>
        <dd${key.endsWith("_minor") ? ' class="num"' : ""}>${esc(key.endsWith("_minor") ? plainMoney(value) : String(value))}</dd>
      </div>`).join("")}</dl>
      ${(submission.reasons || []).length ? `<ul class="receipt__reasons">${submission.reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}
      <p class="fine mono">Receipt ${esc(submission.submission_id || "")}</p>
      ${detail ? `<details class="tech"><summary>Full submission receipt</summary><pre>${esc(JSON.stringify(submission, null, 2))}</pre></details>` : ""}
    </div>`;
  }).join("");
}
