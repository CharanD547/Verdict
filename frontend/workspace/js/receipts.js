import { h, mount, dialog, kv, mono, pill, when, who } from "./dom.js";

// Every submission has a server-side receipt. The browser does not keep a copy: it fetches
// GET /v1/tasks/{task_id}/submissions/{submission_id}, which stays readable after the task expires, after a
// sign-out and in a different browser, for the people the task authorises.
export async function showReceipt(api, taskId, submissionId) {
  const body = h("div", { class: "stack" }, h("p", { class: "hint", role: "status" }, "Fetching the server record…"));
  const done = dialog({ title: "Submission receipt", wide: true, body, actions: [{ label: "Close", value: "close", submit: true }] });
  try {
    const r = await api.receipt(taskId, submissionId);
    mount(body,
      h("p", { class: "hint" }, "This is the lender's record of your submission, read from the server just now. It is not stored in this browser."),
      kv([
        ["Receipt", mono(r.submission_id)],
        ["State", pill(r.state)],
        ["Received", when(r.received_at)],
        ["Submitted by", who(r.submitted_by)],
        ["Request", `${r.kind} · ${r.task_state}`],
        ["Applied to loan version", r.applied_to_version ? `v${r.applied_to_version}` : "not applied"],
        ["Source", mono(r.receipt_source)],
      ]),
      r.reasons?.length ? h("div", {}, h("h3", { class: "mini" }, "Why it was not applied"), h("ul", {}, r.reasons.map((x) => h("li", {}, x)))) : null,
      h("h3", { class: "mini" }, "Submitted fields"),
      h("pre", { class: "json" }, JSON.stringify(r.fields, null, 2)));
  } catch (err) {
    mount(body, h("p", { class: "t-block", role: "alert" },
      err.kind === "forbidden" || err.kind === "not_found"
        ? "This receipt is not available to this identity. Only the counterparty that submitted it and the lender's staff can read it."
        : err.message));
  }
  return done;
}

export function receiptButton(api, taskId, submissionId, label = "Receipt") {
  return h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => showReceipt(api, taskId, submissionId) }, label);
}
