import { api, ApiError } from "../api.js";
import { esc, qs, badge, spinner, empty, toast, errorPanel } from "../components.js";
import { money, shortDate, titleCase, toMinor } from "../format.js";
import { viewport } from "../viewport.js";
import { wireRetry } from "../ui.js";
import { taskFields, taskLabel, TASK_KINDS } from "../contracts.js";
import { canTaskSubmit } from "../permissions.js";

/* The counterparty's entire workspace: one assigned request, the fields the
 * server accepts, and the receipt. No lender portfolio, no other cases. */
async function viewTask(taskId) {
  viewport.innerHTML = spinner("Loading your assigned request");
  let task = null;
  let scopeNote = "";
  try {
    if (taskId) {
      task = await api.task(taskId);
    } else {
      const page = await api.assignedTasks();
      task = (page.items || [])[0] || null;
      if (!task) scopeNote = "No evidence request is assigned to this account.";
    }
  } catch (error) {
    viewport.innerHTML = errorPanel(error, { retry: "Reload" });
    wireRetry(() => viewTask(taskId));
    return;
  }
  if (!task) {
    viewport.innerHTML = `<div class="page-head"><div><h1>Evidence request</h1><p>${esc(scopeNote || "Nothing assigned.")}</p></div></div>
      ${empty({ title: "Nothing to submit", body: "An evidence request appears here when a closing specialist assigns one to your organisation." })}`;
    return;
  }

  const kind = task.kind;
  const spec = TASK_KINDS[kind] ? taskFields(kind) : {};
  const usable = ["INVITED", "REJECTED"].includes(task.state);
  viewport.innerHTML = `
    <div class="page-head">
      <div>
        <p class="small muted mono">${esc(task.task_id)}</p>
        <h1>${esc(taskLabel(kind))}</h1>
        <p>Requested by the closing team · due ${esc(shortDate(task.expires_at))}</p>
      </div>
      <div class="page-head__actions">${badge(titleCase(task.state), task.state === "VALIDATED" ? "ok" : task.state === "REJECTED" ? "danger" : "warn")}</div>
    </div>
    <div class="split">
      <section class="card">
        <div class="card__head"><div><h2>What to provide</h2><p>Only these fields are accepted. Anything else is refused by the server.</p></div></div>
        ${task.instructions ? `<p>${esc(task.instructions)}</p>` : ""}
        <form id="task-form" novalidate>
          ${Object.entries(spec).map(([name, field]) => renderField(name, field)).join("")}
          <div id="task-error" role="alert"></div>
          <div class="page-head__actions" style="margin-top:18px">
            <button class="button button--primary" type="submit" ${usable ? "" : "disabled"}>Submit evidence</button>
          </div>
        </form>
        <div id="task-receipt" role="status" aria-live="polite"></div>
      </section>
      <aside class="card">
        <div class="card__head"><div><h2>Request history</h2></div></div>
        <div class="list-row"><div class="list-row__main"><strong>Assigned</strong><span>${esc(task.state === "INVITED" ? "Waiting for your submission" : "Submission received")}</span></div>${badge(titleCase(task.state), task.state === "VALIDATED" ? "ok" : "warn")}</div>
        <p class="small muted">This request is scoped to one case. Submitting it adds evidence; it does not change the lender's figures, which need a separate human correction.</p>
        <details class="tech"><summary>Technical detail</summary>
          <dl><dt>Task</dt><dd>${esc(task.task_id)}</dd><dt>Kind</dt><dd>${esc(kind)}</dd><dt>Loan</dt><dd>${esc(task.loan_id || "—")}</dd></dl>
        </details>
      </aside>
    </div>`;

  const form = qs("#task-form");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const output = qs("#task-receipt");
    const errors = qs("#task-error");
    errors.innerHTML = "";
    const fields = {};
    let invalid = false;
    for (const [name, field] of Object.entries(spec)) {
      const node = qs(`[name="${name}"]`);
      const raw = (node?.value || "").trim();
      if (field.required && !raw) { invalid = true; node?.setAttribute("aria-invalid", "true"); continue; }
      node?.removeAttribute("aria-invalid");
      if (!raw) continue;
      if (field.type === "money") fields[name] = toMinor(raw);
      else fields[name] = raw;
    }
    if (invalid) {
      errors.innerHTML = `<p class="field-error" role="alert">Complete the required fields marked below.</p>`;
      return;
    }
    output.innerHTML = spinner("Submitting to the closing team");
    try {
      const result = await api.submitTask(task.task_id, { fields });
      const ok = result.state === "VALIDATED";
      output.innerHTML = `<div class="notice ${ok ? "notice--ok" : "notice--warn"}">
        <h3>${ok ? "Evidence accepted" : "Evidence received, needs attention"}</h3>
        <p>${ok ? "The closing team can see this on their case." : "The closing team will review the reasons below."}</p>
        ${(result.reasons || []).length ? `<ul class="small">${result.reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}
        <details class="tech"><summary>Submission receipt</summary><pre>${esc(JSON.stringify(result, null, 2))}</pre></details>
      </div>`;
      toast(ok ? "Evidence submitted" : "Submitted with findings", ok ? "info" : "danger");
      await viewTask(task.task_id);
    } catch (error) {
      output.innerHTML = errorPanel(error, { retry: "Try again" });
      wireRetry(() => form.requestSubmit());
    }
  });
}

function renderField(name, field) {
  const id = `task-${name}`;
  const common = `id="${id}" name="${name}" ${field.required ? 'aria-required="true"' : ""}`;
  if (!canTaskSubmit()) return "";
  if (field.type === "enum") {
    return `<div class="field"><label for="${id}">${esc(field.label)}</label>
      <select ${common}>${field.options.map((option) => `<option value="${esc(option)}">${esc(titleCase(option))}</option>`).join("")}</select></div>`;
  }
  const inputmode = field.type === "money" ? 'inputmode="decimal"' : field.type === "date" ? "" : "";
  const placeholder = field.type === "money" ? 'placeholder="0.00"' : field.type === "date" ? 'placeholder="YYYY-MM-DD"' : "";
  return `<div class="field"><label for="${id}">${esc(field.label)}${field.required ? " *" : ""}</label>
    <input ${common} type="text" ${inputmode} ${placeholder}>
    ${field.type === "money" ? `<p class="hint">Dollars and cents, e.g. ${esc(money(125000))}.</p>` : ""}</div>`;
}

export { viewTask };
