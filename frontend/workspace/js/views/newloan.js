import { h, mount, money, toast, field } from "../dom.js";
import { errorState, loading } from "../states.js";
import { newKey } from "../api.js";

// Guided creation: terms first, then the Loan Estimate that the tolerance checks compare against. The numbers
// below match the synthetic Scenario A fixture so the deterministic arbiter has a conventional baseline; an
// operator can change any of them, and the server recomputes every figure from whatever is entered.
const FEES = [
  { key: "origination_fee", label: "Origination fee", section: "A", tolerance: "ZERO", choice: "NOT_SHOPPABLE", financeCharge: true, amount: "3500.00" },
  { key: "underwriting_fee", label: "Underwriting fee", section: "A", tolerance: "ZERO", choice: "NOT_SHOPPABLE", financeCharge: true, amount: "1150.68" },
  { key: "appraisal_fee", label: "Appraisal fee", section: "B", tolerance: "ZERO", choice: "NOT_SHOPPABLE", financeCharge: false, amount: "650.00" },
  { key: "recording_fee", label: "Recording fees", section: "E", tolerance: "TEN_PERCENT", choice: "NOT_SHOPPABLE", financeCharge: false, amount: "200.00" },
  { key: "title_lenders_policy", label: "Title – lender's title policy", section: "C", tolerance: "TEN_PERCENT", choice: "SHOPPED_FROM_LIST", financeCharge: false, amount: "1500.00" },
  { key: "title_settlement_fee", label: "Title – settlement agent fee", section: "C", tolerance: "TEN_PERCENT", choice: "SHOPPED_FROM_LIST", financeCharge: false, amount: "900.00" },
  { key: "homeowners_insurance_premium", label: "Homeowner's insurance premium (12 mo)", section: "F", tolerance: "UNLIMITED", choice: "BORROWER_SELECTED", financeCharge: false, amount: "1500.00" },
];
const TOLERANCE_TEXT = { ZERO: "no increase", TEN_PERCENT: "up to 10% as a group", UNLIMITED: "may change" };

export async function render({ api, me, outlet, go, onCleanup }) {
  if (!me.actions.includes("loan.create")) {
    mount(outlet, h("div", { class: "page" }, h("div", { class: "state state-denied" }, h("h2", {}, "A closer creates loans"),
      h("p", {}, "Your role cannot create a loan. Ask a closer to create it; approvals and evidence requests happen after that."),
      h("a", { class: "btn", href: "#/portfolio" }, "Back to loans"))));
    return;
  }
  onCleanup(() => {});

  const ref = text("SYN-2026-001", "e.g. SYN-2026-001");
  const closing = date("2026-12-15");
  const principal = moneyInput("400000.00");
  const rate = text("7.000", "7.000");
  const payment = moneyInput("2661.21");
  const term = numberInput("360", 1, 600);

  const issued = date("2026-10-20");
  const apr = text("7.1163", "7.1163");
  const financeCharge = moneyInput("562686.28");
  const amountFinanced = moneyInput("395349.32");
  const feeInputs = FEES.map((f) => ({ ...f, input: moneyInput(f.amount) }));

  const out = h("div", { "aria-live": "polite" });
  const submit = h("button", { class: "btn btn-primary btn-lg", type: "submit" }, "Create loan");
  const form = h("form", { class: "stack", onsubmit: create },
    h("section", { class: "panel" }, h("h2", { class: "panel-title" }, "1 · Loan terms"),
      h("p", { class: "hint" }, "Synthetic only. Nothing here is funded, recorded or reported anywhere."),
      h("div", { class: "form-grid" },
        field({ label: "Loan reference", id: "nl-ref", input: ref, hint: "Uppercase letters, digits and dashes, starting SYN-." }),
        field({ label: "Closing date", id: "nl-closing", input: closing }),
        field({ label: "Principal (USD)", id: "nl-principal", input: principal }),
        field({ label: "Note rate (%)", id: "nl-rate", input: rate, hint: "Percentage points, e.g. 7.000." }),
        field({ label: "Monthly payment (USD)", id: "nl-payment", input: payment }),
        field({ label: "Term (months)", id: "nl-term", input: term }))),
    h("section", { class: "panel" }, h("h2", { class: "panel-title" }, "2 · Loan Estimate"),
      h("p", { class: "hint" }, "The first estimate the borrower received. The checks compare the later Closing Disclosure against these figures and these tolerance groups."),
      h("div", { class: "form-grid" },
        field({ label: "Issued on", id: "nl-issued", input: issued }),
        field({ label: "APR (%)", id: "nl-apr", input: apr }),
        field({ label: "Finance charge (USD)", id: "nl-fc", input: financeCharge }),
        field({ label: "Amount financed (USD)", id: "nl-af", input: amountFinanced })),
      h("div", { class: "table-wrap" }, h("table", { class: "data" },
        h("caption", { class: "sr-only" }, "Estimated fees"),
        h("thead", {}, h("tr", {}, ["Fee", "Section", "May it increase?", "Amount (USD)"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, feeInputs.map((f) => h("tr", {},
          h("td", { "data-label": "Fee" }, f.label),
          h("td", { "data-label": "Section" }, f.section),
          h("td", { "data-label": "May it increase?" }, TOLERANCE_TEXT[f.tolerance]),
          h("td", { "data-label": "Amount (USD)", class: "num" }, f.input)),
        )))),
      h("p", { class: "hint" }, "Zero-tolerance fees may not increase at all; the 10% group is measured in total; insurance and similar items may change.")),
    h("div", { class: "form-actions" }, submit,
      h("a", { class: "btn btn-ghost", href: "#/portfolio" }, "Cancel")), out);

  mount(outlet, h("div", { class: "page" },
    h("nav", { class: "crumbs", "aria-label": "Breadcrumb" }, h("a", { href: "#/portfolio" }, "Loans"), " / ", "New loan"),
    h("div", { class: "page-head" }, h("div", {},
      h("p", { class: "eyebrow" }, "Guided setup"), h("h1", {}, "Create a closing file"),
      h("p", { class: "lede-sm" }, "Two steps: the loan terms, then the Loan Estimate that the later Closing Disclosure is measured against."))),
    form));

  async function create(e) {
    e.preventDefault();
    submit.disabled = true;
    mount(out);
    try {
      const body = {
        external_ref: ref.value.trim().toUpperCase(),
        terms: {
          closing_date: closing.value, principal_minor: toMinor(principal.value), note_rate_pct: rate.value.trim(),
          payment_minor: toMinor(payment.value), term_months: Number(term.value),
        },
        loan_estimate: {
          revision: 1, issued_on: issued.value,
          fees: feeInputs.map((f) => ({ fee_key: f.key, label: f.label, section: f.section, amount_minor: toMinor(f.input.value),
            tolerance_category: f.tolerance, payer: "BORROWER", provider_choice: f.choice, finance_charge: f.financeCharge })),
          disclosed: { apr_pct: apr.value.trim(), finance_charge_minor: toMinor(financeCharge.value), amount_financed_minor: toMinor(amountFinanced.value) },
        },
      };
      const loan = await api.createLoan(body, newKey("loan"));
      toast(`Loan ${loan.external_ref} created at version ${loan.version}.`, "ok");
      go(`#/loans/${loan.loan_id}`);
    } catch (err) {
      mount(out, errorState(err, () => mount(out)));
      submit.disabled = false;
    }
  }
}

function text(value, placeholder) { return h("input", { class: "input", value, placeholder, required: true, maxlength: "60" }); }
function date(value) { return h("input", { class: "input", type: "date", value, required: true }); }
function numberInput(value, min, max) { return h("input", { class: "input", type: "number", value, min: String(min), max: String(max), step: "1", required: true }); }
function moneyInput(value) {
  return h("input", { class: "input", inputmode: "decimal", pattern: "^\\d+(\\.\\d{1,2})?$", value, required: true,
    onblur: (e) => { if (e.target.value) e.target.value = Number(e.target.value).toFixed(2); } });
}
/** Dollars to integer minor units without floating-point drift. */
function toMinor(value) {
  const [d, c = ""] = String(value).trim().split(".");
  return Number(d) * 100 + Number((c + "00").slice(0, 2));
}
