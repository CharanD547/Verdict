/* Evidence work.
 *
 * Closer: the requests they have issued, plus their personal queue.
 * Counterparty: exactly one assigned request, the permitted fields, and the
 * server's submission receipt. No portfolio, no other cases. */
import {
  api, comp, esc, isPeer, can, role, shortDate, dateTime, titleCase,
  badge, toneFor, paint, skeleton, loading, errorNotice, wireRetry, notice, toast,
  plural, busy, me,
} from "../core.js";
import { taskFields, taskLabel, TASK_KINDS } from "../../../../r7/core/contracts.js";
import { toMinor } from "../../../../r7/core/format.js";

const state = { receipt: null, submission: null, taskId: null };
const RECEIPT_KEY = "verdict-task-receipts";
function readReceipt(taskId) {
  try { return JSON.parse(sessionStorage.getItem(RECEIPT_KEY) || "{}")[taskId] || null; }
  catch { return null; }
}
function writeReceipt(taskId, submission) {
  try {
    const all = JSON.parse(sessionStorage.getItem(RECEIPT_KEY) || "{}");
    all[taskId] = submission;
    sessionStorage.setItem(RECEIPT_KEY, JSON.stringify(all));
  } catch { /* storage is optional; the server still holds the submission */ }
}

export async function viewTasks() {
  if (isPeer()) return viewTask(null);
  paint(skeleton(4));
  try {
    const [queuePage, loansPage] = await Promise.all([
      api.queue({ mine: true, limit: 12 }).catch(() => ({ items: [] })),
      api.loans({ limit: 8 }),
    ]);
    const loans = (loansPage.items || []).slice(0, 8);
    const pages = await Promise.all(loans.map((loan) => api.tasks(loan.loan_id).catch(() => ({ items: [] }))));
    const requests = pages.flatMap((page, index) => (page.items || []).map((task) => ({
      ...task,
      loanRef: loans[index].external_ref,
      loanId: loans[index].loan_id,
    }))).sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const queue = (queuePage.items || []).filter((item) => item.actionable_by_me);
    paint(comp === "ledger" ? ledger(requests, queue, loans.length) : instrument(requests, queue, loans.length));
  } catch (error) {
    paint(`<div class="page">${errorNotice(error, { retry: "Try again" })}</div>`);
    wireRetry(() => viewTasks());
  }
}

function requestTable(requests, ledger = false) {
  if (!requests.length) {
    return `<div class="quiet quiet--box"><p>No evidence has been requested.</p>
      <p class="fine">Open a case, select a finding, and request only what the counterparty can authoritatively confirm.</p>
      <a class="btn" href="#/loans">Open a case</a></div>`;
  }
  return `<table class="dt${ledger ? " dt--l" : ""}">
    <caption class="sr-only">Evidence requests issued by this organisation</caption>
    <thead><tr><th>Case</th><th>Request</th><th>State</th><th>Submitted</th><th>Expires</th></tr></thead>
    <tbody>${requests.map((task) => `<tr>
      <td data-label="Case"><a href="#/loans/${esc(task.loanId || task.loan_id)}/requests">${esc(task.loanRef || "Case")}</a></td>
      <td data-label="Request">${esc(taskLabel(task.kind))}<span class="fine mono">${esc(task.task_id)}</span></td>
      <td data-label="State">${badge(titleCase(task.state), toneFor(task.state))}</td>
      <td data-label="Submitted">${esc(plural((task.submissions || []).length, "submission"))}</td>
      <td data-label="Expires">${esc(shortDate(task.expires_at))}</td></tr>`).join("")}</tbody></table>`;
}

function queueList(queue) {
  if (!queue.length) {
    return `<div class="quiet"><p>No action is assigned to you.</p><p class="fine">Open a case to examine its findings or prepare a correction.</p></div>`;
  }
  return `<div class="rows">${queue.map((item) => `<a class="row" href="#/loans/${esc(item.loan_id)}/examine">
    <span class="row__ref">${esc(item.loan_ref || "Case")}</span>
    <span class="row__what">${esc(item.headline || titleCase(item.next_action || "Review"))}</span>
    <span class="row__meta">${badge(titleCase(item.next_action || item.kind || "Open"), "signal")}</span>
    <span class="row__go" aria-hidden="true">→</span></a>`).join("")}</div>`;
}

function instrument(requests, queue, caseCount) {
  return `<div class="page tasks tasks--i">
    <header class="i-head">
      <div><p class="kicker">Evidence · ${esc(plural(requests.length, "request"))}</p><h1>Tasks</h1>
        <p class="lede">What the counterparties owe this portfolio, and what is assigned to you. A request never changes a lender figure.</p></div>
      <div class="i-head__act"><a class="btn" href="#/loans">Open a case</a></div>
    </header>
    <section class="panel">
      <div class="panel__head"><h2>Evidence requests</h2><span>${esc(plural(caseCount, "case"))} read</span></div>
      ${requestTable(requests)}
    </section>
    <div class="tasks-grid">
      <section class="panel">
        <div class="panel__head"><h2>Your queue</h2><span>${esc(queue.length)}</span></div>
        ${queueList(queue)}
      </section>
      <aside class="panel panel--quiet">
        <p class="panel__k">What a request can do</p>
        <p>It asks one organisation to confirm permitted fields. The submission is validated by the server and attached to the case;
          it does not alter disclosed fees, the cure or the APR. Those require a correction and an independent decision.</p>
      </aside>
    </div>
  </div>`;
}

function ledger(requests, queue, caseCount) {
  return `<div class="page tasks tasks--l">
    <header class="l-folio"><p>Verdict · evidence</p><p>${esc(plural(requests.length, "request"))}</p></header>
    <div class="l-lead l-lead--compact">
      <div class="l-lead__copy"><p class="kicker">Evidence</p><h1>Independent confirmation is a request, not an edit.</h1>
        <p class="deck">A title agent or insurer receives one scoped request. Their submission is evidence on the record;
          the lender's figures still need a separate correction and an independent decision.</p></div>
      <aside class="l-lead__figs"><p><span>Requests</span><strong>${esc(requests.length)}</strong></p>
        <p><span>Cases read</span><strong>${esc(caseCount)}</strong></p>
        <p><span>Yours</span><strong>${esc(queue.length)}</strong></p></aside>
    </div>
    <section class="l-sheet">
      <div class="l-col__head"><h2>Requests issued</h2><span>${esc(plural(requests.length, "request"))}</span></div>
      ${requestTable(requests, true)}
    </section>
    <section class="l-sheet">
      <div class="l-col__head"><h2>On your desk</h2><span>Assigned actions</span></div>
      ${queueList(queue)}
    </section>
  </div>`;
}

/* ── counterparty ───────────────────────────────────────────────────────── */

function fieldMarkup(name, field) {
  const id = `tf-${name}`;
  if (field.type === "enum") {
    return `<label class="field" for="${id}"><span>${esc(field.label)}${field.required ? " *" : ""}</span>
      <select id="${id}" name="${name}" ${field.required ? 'aria-required="true"' : ""}>
        ${(field.options || []).map((option) => `<option value="${esc(option)}">${esc(titleCase(option))}</option>`).join("")}</select></label>`;
  }
  return `<label class="field" for="${id}"><span>${esc(field.label)}${field.required ? " *" : ""}</span>
    <input id="${id}" name="${name}" ${field.type === "money" ? 'inputmode="decimal" placeholder="0.00"' : field.type === "date" ? 'placeholder="YYYY-MM-DD"' : ""} ${field.required ? 'aria-required="true"' : ""}>
    ${field.type === "money" ? `<span class="hint">Dollars and cents, e.g. 1,450.00.</span>` : ""}</label>`;
}

export async function viewTask(taskId) {
  if (state.taskId !== taskId) { state.receipt = null; state.taskId = taskId; state.submission = readReceipt(taskId); }
  paint(loading("Reading your assigned request"));
  let task = null;
  try {
    if (taskId) task = await api.task(taskId);
    else {
      const page = await api.assignedTasks();
      task = (page.items || [])[0] || null;
    }
  } catch (error) {
    paint(`<div class="page">${errorNotice(error, { retry: "Reload" })}</div>`);
    wireRetry(() => viewTask(taskId));
    return;
  }
  if (!task) {
    paint(`<div class="page peer">
      <header class="peer__head"><p class="kicker">Evidence request</p><h1>Nothing is assigned to this account.</h1>
        <p class="lede">A request appears here when a closing team assigns one to your organisation. It is scoped to one case.</p></header>
      ${me().peer ? "" : `<a class="btn" href="#/overview">Back to the workspace</a>`}
    </div>`);
    return;
  }
  paint(peer(task));
  wirePeer(task);
}

function receiptBlock(task) {
  const submissions = task.submissions || [];
  if (!submissions.length) return `<p class="fine">No submission has been received yet.</p>`;
  return submissions.map((submission) => `<div class="receipt">
    <div class="receipt__head"><span>${badge(titleCase(submission.state), toneFor(submission.state))}</span>
      <span class="fine">${submission.created_at ? esc(dateTime(submission.created_at)) : ""}${submission.applied_version != null ? ` · applied to v${esc(submission.applied_version)}` : ""}</span></div>
    <dl class="receipt__fields">${Object.entries(submission.fields || {}).map(([key, value]) => `<div>
      <dt>${esc(key.replace(/_minor$/, "").replace(/_/g, " "))}</dt>
      <dd${key.endsWith("_minor") ? ' class="num"' : ""}>${esc(key.endsWith("_minor") ? `$${(Number(value) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : String(value))}</dd></div>`).join("")}</dl>
    ${(submission.reasons || []).length ? `<ul class="receipt__reasons">${submission.reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}
    <p class="fine mono">Receipt ${esc(submission.submission_id || "")}</p>
    <details class="tech"><summary>Full submission receipt</summary><pre>${esc(JSON.stringify(submission, null, 2))}</pre></details>
  </div>`).join("");
}

function peer(task) {
  const spec = taskFields(task.kind);
  const permitted = task.permitted_fields?.length ? new Set(task.permitted_fields) : null;
  const fields = Object.entries(spec).filter(([name]) => !permitted || permitted.has(name));
  const usable = ["INVITED", "REJECTED"].includes(task.state);
  const latest = state.submission || (task.submissions || [])[0];
  const validated = task.state === "VALIDATED";
  const hasReceipt = Boolean(latest);
  const ledger = comp === "ledger";

  return `<div class="page peer${ledger ? " peer--l" : ""}">
    <header class="peer__head">
      <p class="kicker">Evidence request · scoped to one case</p>
      <h1>${esc(taskLabel(task.kind))}</h1>
      <p class="lede">${validated ? (hasReceipt ? "Your submission was received and validated. This is your receipt."
        : "This request is validated. No submission copy is saved on this device.")
        : usable ? "Provide only the fields below. The server refuses anything outside this request."
          : "This request is not open for submission."}</p>
      <div class="peer__meta">
        <span>${badge(titleCase(task.state), toneFor(task.state))}</span>
        <span>${task.loan_ref ? `Case ${esc(task.loan_ref)}` : "One case, scoped by invitation"}</span>
        <span>Due ${esc(shortDate(task.expires_at))}</span>
      </div>
    </header>

    ${state.receipt ? `<div class="peer__receipt">${state.receipt}</div>` : ""}

    <div class="peer__grid">
      <section class="panel peer__form">
        <div class="panel__head"><h2>${validated ? "Submitted evidence" : "What to provide"}</h2><span>${fields.length} permitted fields</span></div>
        ${task.instructions ? `<p>${esc(task.instructions)}</p>` : ""}
        ${usable ? `<form data-task-form novalidate>
          ${fields.map(([name, field]) => fieldMarkup(name, field)).join("")}
          <p class="fine">Required fields are marked *. Amounts are entered in dollars; the server stores integer minor units.
            This submission is evidence only; it does not change the lender's disclosed figures.</p>
          <div id="task-error" role="alert"></div>
          <button class="btn btn--primary" type="submit">Submit evidence</button>
        </form>`
          : latest ? receiptBlock({ submissions: [latest] }) : `<p class="quiet">${validated ? "The server records this request as validated, but this device has no saved copy of the fields. Sign in on the device that submitted it to read the receipt." : "The request cannot be submitted in its current state."}</p>`}
      </section>
      <aside class="peer__side">
        <section class="panel">
          <p class="panel__k">What this request is for</p>
          <p>${esc(TASK_KINDS[task.kind]?.plain || "Evidence for the closing team.")}</p>
          <p class="fine">Requested by the closing team${task.expected_version != null ? ` · version ${esc(task.expected_version)}` : ""} · task ${esc(task.task_id)}</p>
        </section>
        <section class="panel panel--quiet">
          <p class="panel__k">Confirmation</p>
          <p>After submission, the server validates the fields and returns a receipt with its state and the fields the closing team can see.</p>
          <p class="fine">You cannot see other cases, lender figures or decisions from this account.</p>
        </section>
        ${latest && usable ? `<section class="panel"><p class="panel__k">Previous submission</p>${receiptBlock({ submissions: [latest] })}</section>` : ""}
      </aside>
    </div>
  </div>`;
}

function wirePeer(task) {
  const form = document.querySelector("[data-task-form]");
  if (!form) return;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const errorBox = document.getElementById("task-error");
    const spec = taskFields(task.kind);
    const permitted = task.permitted_fields?.length ? new Set(task.permitted_fields) : null;
    const fields = {};
    let invalid = false;
    errorBox.innerHTML = "";
    for (const [name, field] of Object.entries(spec)) {
      if (permitted && !permitted.has(name)) continue;
      const node = form.querySelector(`[name="${name}"]`);
      const raw = (node?.value || "").trim();
      node?.removeAttribute("aria-invalid");
      if (field.required && !raw) {
        node?.setAttribute("aria-invalid", "true");
        invalid = true;
        continue;
      }
      if (!raw) continue;
      fields[name] = field.type === "money" ? toMinor(raw) : raw;
    }
    if (invalid) {
      errorBox.innerHTML = notice("Complete the required fields", "<p>The fields marked * are required by this request.</p>", "bad");
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    const button = form.querySelector("[type=submit]");
    await busy(button, async () => {
      try {
        const result = await api.submitTask(task.task_id, { fields });
        state.submission = {
          state: result.state,
          applied_version: result.applied_version ?? result.submission?.applied_version ?? null,
          submission_id: result.submission_id ?? null,
          created_at: result.created_at ?? null,
          reasons: result.reasons || [],
          fields,
        };
        writeReceipt(task.task_id, state.submission);
        state.receipt = notice(
          result.state === "VALIDATED" ? "Evidence accepted by the server" : "Evidence received — needs attention",
          `<p>${result.state === "VALIDATED" ? "The closing team can see this on the case." : "The server returned reasons; the closing team will review them."}</p>
           <p class="fine">State ${esc(result.state || "—")}${result.applied_version != null ? ` · applied to v${esc(result.applied_version)}` : ""}</p>`,
          result.state === "VALIDATED" ? "ok" : "warn");
        toast(result.state === "VALIDATED" ? "Evidence submitted" : "Submitted with reasons", result.state === "VALIDATED" ? "ok" : "warn");
        await viewTask(task.task_id);
      } catch (error) {
        errorBox.innerHTML = errorNotice(error, { retry: "Try again" });
        wireRetry(() => form.requestSubmit());
      }
    });
  });
}
