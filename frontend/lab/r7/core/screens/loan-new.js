import { api, ApiError, key } from "../api.js";
import { store, saveDraft, clearDraft, applyTheme, applySystem, signOut } from "../state.js";
import {
  esc, qs, qsa, badge, spinner, skeleton, empty, field, select, toast, openDialog,
  tabs, wireTabs, errorPanel,
} from "../components.js";
import {
  money, percent, shortDate, dateTime, ago, titleCase, readinessLabel, toMinor, dollarsInput,
} from "../format.js";
import { viewport } from "../viewport.js";
import { wireRetry, updateCounts } from "../ui.js";
import { role, actions, can, canLoans, canTasks, canApprovals, canAudit, canOrg, canCreateLoan } from "../permissions.js";
import { LE_FEE_TEMPLATE, assertFee } from "../contracts.js";



const wizard = {
  step: 1,
  loanId: null,
  values: {
    reference: `SYN-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
    principal: "412000.00", rate: "6.875", payment: "2706.90", term: "360", closing: "2026-12-18",
    apr: "7.000", financeCharge: "567629.68", revision: "1", issued: new Date().toISOString().slice(0, 10),
  },
  fees: LE_FEE_TEMPLATE.map((fee) => ({ ...fee })),
  errors: {},
  returning: false,
};

async function viewLoanNew() {
  viewport.innerHTML = `
    <div class="page-head"><div><h1>New loan</h1><p>Four steps. Nothing is submitted until the Loan Estimate is complete.</p></div>
      <div class="page-head__actions"><a class="button button--ghost" href="#/loans">Cancel</a></div></div>
    <div class="wizard">
      <ol class="wizard__steps" aria-label="Progress">
        ${["Loan information", "Loan Estimate", "Closing Disclosure", "Reconciliation"].map((label, index) => `
          <li id="wstep-${index + 1}" ${wizard.step === index + 1 ? 'aria-current="step"' : ""} class="${wizard.step > index + 1 ? "done" : ""}">${esc(label)}</li>`).join("")}
      </ol>
      <div id="wizard-body"></div>
    </div>`;
  renderWizardStep();
}

function setStep(step) {
  wizard.step = step;
  qsa(".wizard__steps li").forEach((node, index) => {
    node.toggleAttribute("aria-current", index + 1 === step);
    if (index + 1 === step) node.setAttribute("aria-current", "step"); else node.removeAttribute("aria-current");
    node.classList.toggle("done", index + 1 < step);
  });
  renderWizardStep();
}

function fieldError(id) {
  return wizard.errors[id] ? `<span class="field-error">${esc(wizard.errors[id])}</span>` : "";
}

function numberField(id, label, value, hint = "", error = "") {
  return `<div class="field${error ? " field--error" : ""}">
    <label for="${id}">${label}</label>
    <input id="${id}" name="${id}" type="text" inputmode="decimal" value="${esc(value)}" aria-describedby="${id}-hint ${id}-error">
    <p class="hint" id="${id}-hint">${esc(hint)}</p>
    <p class="error" id="${id}-error" role="alert">${esc(error)}</p>
  </div>`;
}

function renderWizardStep() {
  const body = qs("#wizard-body");
  if (!body) return;
  const v = wizard.values;
  if (wizard.step === 1) {
    body.innerHTML = `
      <form class="card" novalidate data-step1>
        <div class="card__head"><div><h2>Loan information</h2><p>Terms as agreed with the borrower. Amounts in dollars.</p></div></div>
        ${numberField("reference", "Case reference", v.reference, "Must start with SYN-. It is the reference your team will search for.", wizard.errors.reference)}
        <div class="grid-2">
          ${numberField("principal", "Loan amount", v.principal, "Principal before fees.", wizard.errors.principal)}
          ${numberField("rate", "Note rate (%)", v.rate, "e.g. 6.875", wizard.errors.rate)}
          ${numberField("payment", "Monthly payment", v.payment, "Principal and interest.", wizard.errors.payment)}
          ${numberField("term", "Term (months)", v.term, "360 for a 30-year fixed rate.", wizard.errors.term)}
        </div>
        <div class="grid-2">${numberField("closing", "Scheduled closing date", v.closing, "YYYY-MM-DD", wizard.errors.closing)}</div>
        <div class="page-head__actions"><button class="button button--primary" type="submit">Continue to Loan Estimate</button></div>
      </form>`;
    qs("[data-step1]").addEventListener("submit", (event) => { event.preventDefault(); validateStep1(); });
    return;
  }
  if (wizard.step === 2) {
    body.innerHTML = `
      <form class="card" novalidate data-step2>
        <div class="card__head"><div><h2>Loan Estimate</h2><p>What the borrower was first offered. These figures become the baseline for tolerance checks.</p></div></div>
        <div class="grid-3">
          ${numberField("issued", "Issued on", v.issued, "", wizard.errors.issued)}
          ${numberField("apr", "APR (%)", v.apr, "Disclosed APR.", wizard.errors.apr)}
          ${numberField("financeCharge", "Finance charge", v.financeCharge, "Total finance charge in dollars.", wizard.errors.financeCharge)}
        </div>
        <table class="table table--compact" aria-label="Loan Estimate fees">
          <thead><tr><th>Fee</th><th>Section</th><th>Tolerance</th><th class="num">Amount</th></tr></thead>
          <tbody>${wizard.fees.map((fee, index) => `
            <tr>
              <td>${esc(fee.label)}</td><td class="mono">${esc(fee.section)}</td><td>${esc(titleCase(fee.tolerance_category))}</td>
              <td class="num"><input aria-label="${esc(fee.label)} amount" data-fee="${index}" value="${esc(fee.amount)}" inputmode="decimal" style="max-width:130px;text-align:right;min-height:38px;border:1px solid var(--line-strong);background:var(--surface);padding:6px 8px;font-family:var(--font-mono)"></td>
            </tr>`).join("")}</tbody>
        </table>
        <div class="page-head__actions" style="margin-top:18px">
          <button class="button" type="button" data-back>Back</button>
          <button class="button button--primary" type="submit">Create loan</button>
        </div>
      </form>`;
    qsa("[data-fee]").forEach((input) => input.addEventListener("input", () => {
      wizard.fees[Number(input.dataset.fee)].amount = input.value.trim();
    }));
    qs("[data-back]").addEventListener("click", () => setStep(1));
    qs("[data-step2]").addEventListener("submit", (event) => { event.preventDefault(); validateStep2(); });
    return;
  }
  if (wizard.step === 3) {
    body.innerHTML = `
      <section class="card">
        <div class="card__head"><div><h2>Closing Disclosure</h2><p>Once issued by the lender. A supported synthetic JSON or PDF only.</p></div></div>
        <p class="small muted">Disclosed ${esc(money(toMinor(v.financeCharge)))} finance charge, ${esc(percent(v.apr))} APR, ${esc(money(toMinor(v.principal)))} loan amount.</p>
        <div class="field"><label for="cd-file">Closing Disclosure file</label>
          <input id="cd-file" type="file" accept="application/json,application/pdf,.json,.pdf" aria-describedby="cd-hint">
          <p class="hint" id="cd-hint">JSON disclosures are parsed immediately; PDFs take a moment while the worker processes them.</p>
        </div>
        <div id="upload-status" role="status" aria-live="polite"></div>
        <div class="page-head__actions">
          <button class="button" data-back>Back</button>
          <button class="button" type="button" data-sample>Use the sample disclosure</button>
          <button class="button button--primary" data-upload disabled>Upload and continue</button>
        </div>
      </section>`;
    let payload = null;
    const status = qs("#upload-status");
    const uploadButton = qs("[data-upload]");

    async function chooseSample() {
      status.innerHTML = spinner("Loading sample disclosure");
      const response = await fetch("samples/closing_disclosure.json");
      const sample = await response.json();
      // The sample is a reusable template; the lender's own reference is stamped on
      // it here so the server accepts the disclosure for this case and no other.
      sample.loan_external_ref = wizard.values.reference;
      const text = JSON.stringify(sample, null, 2);
      payload = { name: "sample-closing-disclosure.json", mime: "application/json", base64: btoa(unescape(encodeURIComponent(text))) };
      status.innerHTML = `<p class="small muted">Sample disclosure loaded (${Math.round(text.length / 1024)} KB).</p>`;
      uploadButton.disabled = false;
    }
    qs("[data-sample]").addEventListener("click", chooseSample);
    qs("#cd-file").addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const buffer = await file.arrayBuffer();
      let binary = "";
      new Uint8Array(buffer).forEach((byte) => { binary += String.fromCharCode(byte); });
      payload = { name: file.name, mime: file.type || "application/octet-stream", base64: btoa(binary) };
      uploadButton.disabled = false;
      status.innerHTML = `<p class="small muted">${esc(file.name)} ready to upload (${Math.round(file.size / 1024)} KB).</p>`;
    });
    qs("[data-back]").addEventListener("click", () => setStep(2));
    uploadButton.addEventListener("click", async () => {
      if (!payload) return;
      uploadButton.disabled = true;
      status.innerHTML = spinner("Uploading and processing");
      try {
        await api.uploadArtifact(wizard.loanId, { kind: "closing_disclosure", mime: payload.mime, content_base64: payload.base64, filename: payload.name });
        status.innerHTML = `<div class="notice notice--ok"><h3>Disclosure accepted</h3><p>The disclosure was received and queued for parsing. Continue to reconcile against the latest version.</p></div>`;
        setTimeout(() => setStep(4), 700);
      } catch (error) {
        status.innerHTML = errorPanel(error, { retry: "Try again" });
        uploadButton.disabled = false;
        wireRetry(chooseSample);
      }
    });
    return;
  }
  body.innerHTML = `<section class="card"><div class="card__head"><div><h2>Reconciliation</h2><p>Comparing the Closing Disclosure with the Loan Estimate.</p></div></div><div id="recon-status">${spinner("Requesting evaluation")}</div></section>`;
  runReconciliation();
}

function validateStep1() {
  const read = (id) => qs(`#${id}`).value.trim();
  wizard.values.reference = read("reference");
  wizard.values.principal = read("principal");
  wizard.values.rate = read("rate");
  wizard.values.payment = read("payment");
  wizard.values.term = read("term");
  wizard.values.closing = read("closing");
  wizard.errors = {};
  if (!/^SYN-[A-Za-z0-9-]{3,}$/.test(wizard.values.reference)) wizard.errors.reference = "Use a reference that starts with SYN-.";
  if (toMinor(wizard.values.principal) <= 0) wizard.errors.principal = "Enter the loan amount.";
  if (!Number(wizard.values.rate) || Number(wizard.values.rate) > 30) wizard.errors.rate = "Enter a rate between 0 and 30.";
  if (toMinor(wizard.values.payment) <= 0) wizard.errors.payment = "Enter the monthly payment.";
  if (!/^\d{3,4}$/.test(wizard.values.term)) wizard.errors.term = "Term is a number of months, e.g. 360.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wizard.values.closing)) wizard.errors.closing = "Use YYYY-MM-DD.";
  if (Object.keys(wizard.errors).length) {
    saveDraft("loan", wizard.values);
    renderWizardStep();
    qs(`#${Object.keys(wizard.errors)[0]}`)?.focus();
    return;
  }
  setStep(2);
}

async function validateStep2() {
  const read = (id) => qs(`#${id}`).value.trim();
  wizard.values.issued = read("issued");
  wizard.values.apr = read("apr");
  wizard.values.financeCharge = read("financeCharge");
  wizard.errors = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wizard.values.issued)) wizard.errors.issued = "Use YYYY-MM-DD.";
  if (!Number(wizard.values.apr)) wizard.errors.apr = "Enter the disclosed APR.";
  if (toMinor(wizard.values.financeCharge) <= 0) wizard.errors.financeCharge = "Enter the finance charge.";
  wizard.fees.forEach((fee, index) => {
    if (toMinor(fee.amount) < 0) wizard.errors[`fee-${index}`] = "Amount cannot be negative.";
  });
  if (Object.keys(wizard.errors).length) {
    saveDraft("loan", wizard.values);
    renderWizardStep();
    return;
  }
  qs("[data-step2] .page-head__actions").insertAdjacentHTML("beforeend", spinner("Creating the loan"));
  try {
    const body = {
      external_ref: wizard.values.reference,
      terms: {
        principal_minor: toMinor(wizard.values.principal),
        note_rate_pct: wizard.values.rate,
        payment_minor: toMinor(wizard.values.payment),
        term_months: Number(wizard.values.term),
        closing_date: wizard.values.closing,
      },
      loan_estimate: {
        revision: Number(wizard.values.revision || 1),
        issued_on: wizard.values.issued,
        disclosed: {
          amount_financed_minor: toMinor(wizard.values.principal),
          apr_pct: wizard.values.apr,
          finance_charge_minor: toMinor(wizard.values.financeCharge),
        },
        fees: wizard.fees.map((fee) => assertFee({
          fee_key: fee.fee_key,
          label: fee.label,
          section: fee.section,
          amount_minor: toMinor(fee.amount),
          tolerance_category: fee.tolerance_category,
          provider_choice: fee.provider_choice,
          payer: fee.payer,
          finance_charge: fee.finance_charge,
        })),
      },
    };
    const loan = await api.createLoan(body);
    wizard.loanId = loan.loan_id || loan.id;
    clearDraft("loan");
    toast(`Loan ${wizard.values.reference} created`, "info");
    setStep(3);
  } catch (error) {
    const body = qs("[data-step2]");
    body.insertAdjacentHTML("afterbegin", errorPanel(error, { retry: "" }));
    if (error.status === 409) {
      toast("That case reference already exists — change it and try again.", "danger");
    }
    qsa("[data-step2] .loading").forEach((node) => node.remove());
  }
}

async function runReconciliation() {
  const status = qs("#recon-status");
  try {
    const loan = await api.loan(wizard.loanId);
    await api.evaluate(wizard.loanId, { expected_version: loan.version, rule_pack_id: null });
    const refreshed = await api.loan(wizard.loanId);
    const evaluation = refreshed.latest_evaluation_id ? await api.evaluation(refreshed.latest_evaluation_id) : null;
    const findings = evaluation?.findings || [];
    status.innerHTML = `
      <div class="notice ${refreshed.readiness === "READY_FOR_EXTERNAL_REVIEW" ? "notice--ok" : "notice--warn"}">
        <h3>${esc(readinessLabel(refreshed.readiness))}</h3>
        <p>${findings.length} finding${findings.length === 1 ? "" : "s"} on version ${esc(refreshed.version)}. ${refreshed.release_allowed ? "" : "Release remains blocked."}</p>
      </div>
      ${findings.length ? `<table class="table table--compact"><thead><tr><th>Rule</th><th>Status</th><th>Why</th><th class="num">Amount</th></tr></thead>
        <tbody>${findings.map((finding) => `<tr><td class="mono">${esc(finding.rule_id)}</td>
          <td>${badge(finding.status, finding.status === "FAIL" ? "danger" : "ok")}</td>
          <td>${esc(finding.summary || "")}</td><td class="num">${finding.amount_minor == null ? "—" : esc(money(finding.amount_minor))}</td></tr>`).join("")}</tbody></table>` : ""}
      <div class="page-head__actions" style="margin-top:20px">
        <a class="button button--primary" href="#/loans/${esc(wizard.loanId)}">Open the loan workspace</a>
        <a class="button" href="#/loans">Back to loans</a>
      </div>`;
  } catch (error) {
    status.innerHTML = errorPanel(error, { retry: "Retry reconciliation" });
    wireRetry(runReconciliation);
  }
}

export { viewLoanNew };
