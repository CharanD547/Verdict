/* The flagship investigation workspace.
 *
 * Everything financial is read from the current evaluation: the server supplies
 * the per-fee baseline, disclosed amount, excess and cure. The browser joins
 * those lines to the loan's fee labels and renders them; it does not recompute
 * a cure, an APR or a tolerance.
 *
 * Instrument composition: findings index | disclosure examination | evidence
 * inspector, three simultaneous panes.
 * Ledger composition: numbered findings register | facing-page disclosure
 * spread, with the evidence and calculation band ruled underneath.
 */
import {
  api, esc, loanBundle, plainMoney, titleCase,
  paint, loading, errorNotice,
  wireRetry, sheet, toast, notice, plural,
  busy,
} from "../core.js";
import { nextActionView } from "../guidance.js";
import { taskName } from "../presentation.js";
import { calcBlock, evidenceBlock, examine, ruleTitle, selectedFinding } from "./investigation-exam.js";
import { frame, TABS } from "./investigation-frame.js";
import { correction, documents, history, requests } from "./investigation-record.js";

const state = { loanId: null, tab: "examine", selected: null, data: null };

const firstFail = (findings) => findings.find((finding) => finding.blocking)?.finding_id || findings.find((finding) => finding.status === "FAIL")?.finding_id || findings[0]?.finding_id || null;

/* Every action control derives from the same server workflow projection as the
 * next-step banner. An evaluation's allowed_actions describe what was possible
 * when it ran, not what is still available on the case. */
function caseActions(data) {
  const next = nextActionView(data.loan.workflow || {});
  const actionable = next.actionable;
  const raw = actionable ? next.raw : "";
  return {
    next,
    raw,
    actionable,
    pending: data.proposals.some((proposal) => String(proposal.status || "").startsWith("PENDING")),
    prepare: raw === "PROPOSE_CORRECTION",
    request: raw === "REQUEST_EVIDENCE",
    reconcile: raw === "RUN_EVALUATION",
    ready: raw === "PROPOSE_READY_FOR_EXTERNAL_REVIEW",
    decide: raw === "DECIDE_PROPOSAL",
  };
}

export async function viewInvestigation(loanId, tab = "examine") {
  paint(loading("Reading the case and its evidence"));
  try {
    const data = await loanBundle(loanId);
    state.loanId = loanId;
    state.data = data;
    state.tab = TABS.some(([id]) => id === tab) ? tab : "examine";
    state.selected = firstFail(data.findings);
    paint(frame(data, state.tab));
    renderBody();
  } catch (error) {
    console.error(error);
    paint(`<div class="page">${errorNotice(error, { retry: "Try again" })}</div>`);
    wireRetry(() => viewInvestigation(loanId, tab));
  }
}

/* ── header ─────────────────────────────────────────────────────────────── */

/* ── body ───────────────────────────────────────────────────────────────── */

function renderBody() {
  const host = document.getElementById("inv-body");
  if (!host) return;
  const { findings } = state.data;
  if (state.tab === "examine" && findings.length && !findings.some((f) => f.finding_id === state.selected)) {
    state.selected = firstFail(findings);
  }
  const actions = caseActions(state.data);
  host.innerHTML = {
    examine: (data) => examine(data, state.selected, actions),
    documents: documents,
    requests: (data) => requests(data, actions),
    correction: (data) => correction(data, actions),
    history: history,
  }[state.tab]?.(state.data) || examine(state.data, state.selected, actions);
  wireBody();
  requestAnimationFrame(markScrollable);
}

function markScrollable() {
  document.querySelectorAll("#inv-body > .exam, #inv-body > .finding-index, #inv-body > .inspect").forEach((pane) => {
    pane.classList.toggle("is-scrollable", pane.scrollHeight > pane.clientHeight + 1);
  });
}

/* ── interaction ────────────────────────────────────────────────────────── */

function wireBody() {
  document.querySelectorAll("[data-finding]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selected = button.dataset.finding;
      renderBody();
      if (window.matchMedia("(max-width: 900px)").matches) {
        requestAnimationFrame(() => document.querySelector(".exam")?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
      }
    });
  });
  document.querySelector("[data-evidence]")?.addEventListener("click", () => {
    const finding = selectedFinding(state.data, state.selected);
    sheet({
      title: ruleTitle(finding.rule_id),
      body: `<div class="evidence-sheet">${evidenceBlock(state.data, finding)}${calcBlock(finding, state.data.evaluation)}</div>`,
      cancel: "Close",
      closeOnly: true,
    });
  });

  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => act(button.dataset.action, button));
  });

  document.querySelectorAll("[data-proposal]").forEach((button) => {
    button.addEventListener("click", async () => {
      const host = button.closest(".prop")?.querySelector(".prop__detail");
      if (!host) return;
      if (!host.hidden) { host.hidden = true; button.textContent = "Inspect intent →"; return; }
      button.disabled = true;
      try {
        const proposal = await api.proposal(button.dataset.proposal);
        host.innerHTML = `<pre class="tech__pre">${esc(JSON.stringify({ intent: proposal.intent, intent_hash: proposal.intent_hash, decision: proposal.decision }, null, 2))}</pre>`;
        host.hidden = false;
        button.textContent = "Hide intent";
      } catch (error) {
        host.innerHTML = errorNotice(error);
        host.hidden = false;
      } finally { button.disabled = false; }
    });
  });

  wireUpload();
}

async function reload(tab = state.tab) {
  const data = await loanBundle(state.loanId);
  state.data = data;
  state.tab = tab;
  paint(frame(data, state.tab));
  renderBody();
}

async function act(action, button) {
  if (action === "reconcile") return reconcile(button);
  if (action === "prepare") return prepareCorrection(button);
  if (action === "ready") return proposeReady(button);
  if (action === "request") return requestEvidence();
  if (action === "verify") return verify(button);
}

async function reconcile(button) {
  const status = document.getElementById("action-status") || document.getElementById("corr-status");
  await busy(button, async () => {
    if (status) status.innerHTML = loading("Running reconciliation on this version");
    try {
      const result = await api.evaluate(state.loanId, { expected_version: state.data.loan.version, rule_pack_id: null });
      if (status) status.innerHTML = notice("Reconciliation complete", `<p>The server returned ${esc(result.status || "an evaluation")} for version ${esc(state.data.loan.version)}. Findings below are the server's result.</p>`, "ok");
      toast("Reconciliation complete", "ok");
      await reload("examine");
    } catch (error) {
      if (status) status.innerHTML = errorNotice(error, { retry: "Reconcile again" });
      wireRetry(() => reconcile(button));
    }
  });
}

async function prepareCorrection(button) {
  let preview;
  try {
    preview = await api.correctionPreview(state.loanId);
  } catch (error) {
    const status = document.getElementById("action-status") || document.getElementById("corr-status");
    if (status) status.innerHTML = errorNotice(error);
    return;
  }
  const changes = preview.policy_preview?.changes || [];
  const ops = preview.suggested_ops || preview.ops || [];
  const changed = changes.filter((change) => String(change.before) !== String(change.after));
  if ((!ops.length && !changes.length) || (changes.length && !changed.length)) {
    const status = document.getElementById("action-status") || document.getElementById("corr-status");
    const target = status || document.querySelector(".corr__main");
    if (target) target.innerHTML = `<div class="notice notice--warn"><h3>No fee correction is available</h3>
      <p>The server's preview changes nothing on version ${esc(preview.expected_version ?? state.data.loan.version)}. The recorded cure credit already covers the required cure.</p>
      <p><a class="btn" href="#/loans/${esc(state.loanId)}/requests">Request the missing evidence</a></p></div>`;
    return;
  }
  const amounts = state.data.evaluation?.amounts || {};
  const blocking = state.data.findings.filter((finding) => finding.blocking);
  const receipts = (state.data.tasks || []).flatMap((task) => (task.submissions || []).map((submission) => ({ task, submission })));
  const evidence = receipts.length
    ? receipts.map(({ task, submission }) => `<span class="mono">${esc(taskName(task))} · ${esc(submission.submission_id || "receipt")} · ${esc(titleCase(submission.state))}</span>`).join("<br>")
    : "No counterparty submission is attached. The current evaluation and its document provenance are the evidence.";
  sheet({
    title: "Prepare a correction",
    width: "760px",
    body: `<p>The server computed ${esc(plural(ops.length, "operation"))} for version ${esc(preview.expected_version ?? state.data.loan.version)}.
      Nothing has been stored yet. This is a review of the exact proposal an independent approver will receive.</p>
      <dl class="corr-review">
        <div class="corr-review__row"><dt>Existing discrepancy</dt><dd>${blocking.length ? `${esc(plural(blocking.length, "blocking finding"))} on the current evaluation. Required cure <b class="num">${esc(plainMoney(amounts.trid_cure_minor))}</b>; recorded credit <b class="num">${esc(plainMoney(state.data.loan.snapshot?.cure_credit_minor))}</b>; outstanding shortfall <b class="num">${esc(plainMoney(amounts.trid_cure_shortfall_minor ?? 0))}</b>.` : "No blocking finding remains on this evaluation."}</dd></div>
        <div class="corr-review__row"><dt>Proposed correction</dt><dd>${changed.length ? "The server's operations change the following values. Nothing is applied until approval." : "No fee value changes in this proposal."}
          ${changed.length ? `<table class="dt dt--mini"><thead><tr><th>Value</th><th class="num">Before</th><th class="num">After</th></tr></thead>
            <tbody>${changed.map((change) => `<tr><td data-label="Value">${esc(change.path.replace(/_/g, " "))}</td>
              <td data-label="Before" class="num">${esc(change.before)}</td><td data-label="After" class="num">${esc(change.after)}</td></tr>`).join("")}</tbody></table>` : ""}</dd></div>
        <div class="corr-review__row"><dt>Supporting evidence</dt><dd>${evidence}</dd></div>
        <div class="corr-review__row"><dt>Current version</dt><dd>v${esc(state.data.loan.version)} · evaluation <span class="mono">${esc(state.data.evaluation?.evaluation_id || "—")}</span> · calculation <span class="mono">${esc(state.data.evaluation?.calc_receipt_id || "—")}</span></dd></div>
        <div class="corr-review__row"><dt>Independent approval</dt><dd>You are preparing this proposal. A different authorised approver must decide it; the server also refuses a decision from the proposer.</dd></div>
        <div class="corr-review__row"><dt>Resulting state</dt><dd>The proposal enters <b>PENDING_REVIEW</b>. The case does not advance and no figure changes until an independent approval is recorded.</dd></div>
      </dl>
      <label class="field"><span>Reason for the correction</span>
        <input name="reason" value="Zero-tolerance cure credit per reconciliation" maxlength="500"></label>
      <details class="tech"><summary>Server operations</summary><pre>${esc(JSON.stringify(ops, null, 2))}</pre></details>
      <p class="fine">${esc(preview.note || "Preview only; nothing was stored.")}</p>`,
    confirm: "Submit for independent approval",
    onConfirm: async ({ dialog }) => {
      const reason = dialog.querySelector('[name="reason"]').value.trim();
      if (reason.length < 4) throw new Error("Give the approver a reason of at least four characters.");
      const result = await api.createProposal(state.loanId, {
        action_type: "CORRECTION",
        expected_version: preview.expected_version ?? state.data.loan.version,
        evaluation_id: preview.evaluation_id ?? state.data.loan.evaluation_id ?? null,
        ops,
        reason,
      });
      toast(`Proposal ${result.proposal_id || ""} submitted for independent approval`, "ok");
      await reload("correction");
    },
  });
}

async function proposeReady(button) {
  await busy(button, async () => {
    try {
      const current = await api.loan(state.loanId);
      const evaluationId = current.latest_evaluation_id;
      const result = await api.createProposal(state.loanId, {
        action_type: "READY_FOR_EXTERNAL_REVIEW",
        expected_version: current.version,
        evaluation_id: evaluationId || null,
        ops: [],
        reason: "All blocking findings are cleared; requesting independent confirmation of readiness.",
      });
      toast(`Readiness proposal ${result.proposal_id || ""} sent for confirmation`, "ok");
      await reload("correction");
    } catch (error) {
      const status = document.getElementById("corr-status") || document.getElementById("action-status");
      if (status) status.innerHTML = errorNotice(error), void 0;
      else toast(error.message, "bad");
    }
  });
}

function requestEvidence() {
  const finding = selectedFinding(state.data, state.selected);
  const feeKey = (finding?.intermediates?.lines || [])[0]?.fee_key || "";
  sheet({
    title: "Request counterparty evidence",
    body: `<p>The counterparty receives one request and only the fields the server permits. The invitation code is shown once; Verdict does not deliver it.</p>
      <label class="field"><span>Evidence kind</span>
        <select name="kind">
          <option value="INSURANCE_BINDER">Insurance binder</option>
          <option value="TITLE_FEE_REVISION">Title fee revision</option>
        </select></label>
      <label class="field"><span>Counterparty display name</span>
        <input name="display" value="Synthetic Counterparty" maxlength="80"></label>
      <label class="field"><span>Fee key (title revision only)</span>
        <input name="fee_key" value="${esc(feeKey)}" placeholder="title_lenders_policy"></label>
      <p class="fine">A title revision requires one authorised disclosure fee key. The server validates it against the current case.</p>`,
    confirm: "Create request",
    onConfirm: async ({ dialog }) => {
      const kind = dialog.querySelector('[name="kind"]').value;
      const display_name = dialog.querySelector('[name="display"]').value.trim();
      const key = dialog.querySelector('[name="fee_key"]').value.trim();
      if (!display_name) throw new Error("Name the counterparty organisation.");
      const body = { kind, display_name };
      if (kind === "TITLE_FEE_REVISION") {
        if (!key) throw new Error("A title revision needs a fee key.");
        body.fee_key = key;
      }
      const result = await api.requestTask(state.loanId, body);
      sheet({
        title: "Request created — record the code now",
        body: `<p>Give this single-use code to ${esc(display_name)} through a trusted channel. It is not delivered by the system and will not be shown again in this interface.</p>
          <p class="invite-code mono">${esc(result.invitation_code || "—")}</p>
          <dl class="corr__figs">
            <div><dt>Task</dt><dd class="mono">${esc(result.task_id || "—")}</dd></div>
            <div><dt>Sign in as</dt><dd class="mono">${esc(result.login_subject || "—")}</dd></div>
          </dl>
          <p class="fine">The request grants access to permitted submission fields for this case only.</p>`,
        confirm: "I have recorded the code",
        cancel: "Close",
        onConfirm: async () => { await reload("requests"); },
      });
      return false;
    },
  });
}

async function verify(button) {
  const output = document.getElementById("verify-output");
  await busy(button, async () => {
    if (output) output.innerHTML = loading("Asking the server to verify the chain");
    try {
      const result = await api.verifyAudit(state.loanId);
      if (output) output.innerHTML = notice(
        result.valid ? "Chain verified" : "Chain does not verify",
        `<p>${esc(result.integrity_note || (result.valid ? "Every receipt links to its predecessor." : "A receipt is missing or altered."))}</p>
         <p class="fine">${esc(result.checked ?? 0)} events checked · head ${esc(String(result.head_hash || "").slice(0, 16))}…</p>`,
        result.valid ? "ok" : "bad");
    } catch (error) {
      if (output) output.innerHTML = errorNotice(error, { retry: "Verify again" });
      wireRetry(() => verify(button));
    }
  });
}

/* ── upload ─────────────────────────────────────────────────────────────── */

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function wireUpload() {
  const form = document.querySelector("[data-upload-form]");
  if (!form) return;
  const input = form.querySelector('input[type="file"]');
  const submit = form.querySelector("[data-upload-submit]");
  const status = document.getElementById("upload-status");
  let payload = null;

  input?.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      status.innerHTML = notice("That file is too large", "<p>The server accepts up to 1 MB of base64 content. Choose a smaller disclosure.</p>", "bad");
      submit.disabled = true;
      return;
    }
    payload = {
      filename: file.name,
      mime: file.type || (file.name.endsWith(".json") ? "application/json" : "application/pdf"),
      content_base64: toBase64(await file.arrayBuffer()),
    };
    submit.disabled = false;
    status.innerHTML = `<p class="fine">${esc(file.name)} ready · ${Math.round(file.size / 1024)} KB</p>`;
  });

  form.querySelector("[data-sample]")?.addEventListener("click", async () => {
    status.innerHTML = loading("Loading the synthetic disclosure");
    try {
      const response = await fetch("samples/closing_disclosure.json", { cache: "no-store" });
      if (!response.ok) throw new Error("The sample disclosure is not available from this route.");
      const sample = await response.json();
      sample.loan_external_ref = state.data.loan.external_ref;
      const text = JSON.stringify(sample, null, 2);
      payload = { filename: "sample-closing-disclosure.json", mime: "application/json", content_base64: btoa(unescape(encodeURIComponent(text))) };
      submit.disabled = false;
      status.innerHTML = `<p class="fine">Sample loaded for ${esc(state.data.loan.external_ref)} · ${Math.round(text.length / 1024)} KB</p>`;
    } catch (error) {
      status.innerHTML = errorNotice(error);
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!payload) return;
    const previous = state.data.loan.snapshot?.disclosures?.cd?.revision ?? 0;
    submit.disabled = true;
    status.innerHTML = loading("Uploading the disclosure");
    let artifact;
    try {
      artifact = await api.uploadArtifact(state.loanId, { kind: "closing_disclosure", ...payload });
    } catch (error) {
      status.innerHTML = errorNotice(error, { retry: "Re-read the case" });
      submit.disabled = false;
      wireRetry(() => reload("documents"));
      return;
    }

    status.innerHTML = notice("Upload accepted", `<p>The server received the file${artifact?.state ? ` and reports state <span class="mono">${esc(artifact.state)}</span>` : ""}. Waiting for the case to show the processed disclosure.</p>
      <p class="fine">No percentage is invented. This waits on actual case state.</p>`, "info");

    let fresh = null;
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      await sleep(1200);
      try {
        const candidate = await api.loan(state.loanId);
        if ((candidate.snapshot?.disclosures?.cd?.revision ?? 0) !== previous) { fresh = candidate; break; }
      } catch { /* transient read errors do not claim success */ }
      status.innerHTML = notice("Processing", `<p>Waited ${attempt * 1.2}s of 12s. The case does not yet show a new disclosure revision.</p>
        <p class="fine">The upload was accepted; processing may still be running.</p>`, "info");
    }

    if (fresh) {
      // The upload advanced the case. Re-read before offering reconciliation so
      // the next write carries the server's current expected_version.
      await reload("documents");
      const currentStatus = document.getElementById("upload-status");
      const alreadyEvaluated = Boolean(fresh.latest_evaluation_id);
      if (currentStatus) {
        currentStatus.innerHTML = notice("Disclosure processed", `<p>The case now shows Closing Disclosure revision ${esc(fresh.snapshot?.disclosures?.cd?.revision)} on version ${esc(fresh.version)}. ${alreadyEvaluated ? "The server has already reconciled this version." : "Reconcile to compare it with the Loan Estimate."}</p>`, "ok",
          alreadyEvaluated
            ? `<a class="btn btn--primary" href="#/loans/${esc(state.loanId)}/examine">Open the examination</a>`
            : `<button class="btn btn--primary" type="button" data-action="reconcile">Reconcile now</button>`);
        currentStatus.querySelector('[data-action="reconcile"]')?.addEventListener("click", (event) => reconcile(event.currentTarget));
      }
    } else {
      status.innerHTML = notice("Received, processing not finished", `<p>The upload was accepted, but the case has not shown a new disclosure revision within 12 seconds. This page will not claim completion.</p>`, "warn",
        `<button class="btn" type="button" data-action="reread">Re-read the case</button>`);
      document.querySelector('[data-action="reread"]')?.addEventListener("click", () => reload("documents"), { once: true });
      submit.disabled = false;
    }
  });
}
