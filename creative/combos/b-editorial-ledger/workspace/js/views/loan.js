import * as store from "../store.js";
import { fmtCents, fmtPctE4, fmtPpE4, fmtBp, esc, MINUS } from "../money.js";
import { computeTolerances, dtiOutcome } from "../compute.js";
import { STATES, stateMark } from "../marks.js";
import { pageHead, metricsRow, fig, money, who, relExpiry, shortHash } from "../ui.js";
import { drawHalftone } from "../../../assets/instrument.js";
import { receiptSection } from "./audit.js";

export const TABS = ["overview", "compliance", "evidence", "tasks", "proposals", "audit", "agents"];
const TAB_LABEL = { overview: "Overview", compliance: "Compliance", evidence: "Evidence", tasks: "Tasks", proposals: "Proposals", audit: "Audit", agents: "Agents" };

const RULES = [
  ["Zero tolerance, Box A", "Any increase in a zero-tolerance fee is cured by the lender in full."],
  ["10% cumulative bucket", "Bucket increases beyond ten percent of the loan-estimate total are cured."],
  ["Finance-charge understatement", "Reported as its own finding against a fixture threshold. Never netted against a cure."],
  ["Regular-APR solver", "Decimal bisection over the regular equal-period monthly subset only."],
  ["DTI review threshold", "A demo-only 43.00% value. A breach means review, never eligibility."],
  ["Proposal firewall", "Operation allowlist and taint-to-sink checks. Payment-destination changes are prohibited."],
];

const HERO = {
  A: "Release held. The cure waits for a human.",
  B: "A binder is missing and DTI needs review.",
  C: "Blocked. The hostile wire never reached a payment adapter.",
  D: "A peer revised a fee. Pending keeps the old number.",
};

function lead(loan, c) {
  const f = fig, m = fmtCents;
  if (loan.scenario === "A") return [
    `A CD arrived against LE v1 and became version ${store.loanVersion(loan)}. Two tolerance findings follow: a Box A breach of ${f(m(c.boxA))} and a 10% bucket excess of ${f(m(c.bucketExcess))}.`,
    `The lender cure held is ${f(m(c.boxA))} + ${f(m(c.bucketExcess))} = ${f(m(c.cureTotal))}. A separate finance-charge understatement of ${f(m(c.fcUnderstatement))} sits beside it and is never netted against the cure.`];
  if (loan.scenario === "B") { const d = loan.dti; return [
    `A roof exception puts the hazard-insurance binder in question. DTI moves from ${f(fmtBp(d.before_bp))} to ${f(fmtBp(d.after_bp))}, past the demo-only ${f(fmtBp(d.threshold_bp))} threshold.`,
    `That is flagged for review. It is not an eligibility decision. A scoped task asks Harborline Insurance for the binder; until it arrives the proposal is pinned and cannot be authorized.`]; }
  if (loan.scenario === "C") return [
    `A notice that claims to come from the title company asks to change where closing funds go. It is stored as escaped, tainted evidence with the account digits masked.`,
    `The proposal that cites it was stopped by the firewall before any approver saw it. Payment adapter calls: ${f("0")}.`];
  const r = loan.regression; return [
    `Keystone Title submitted a revised settlement fee as evidence. While the proposal is pending or rejected the committed fee stays at ${f(m(r.before_cents))}.`,
    `Approved, it commits ${f(m(r.after_cents))}, a change of ${money(r.after_cents - r.before_cents)}. This regression is its own fixture and is never added to Scenario A.`];
}

function figuresRow(loan, c) {
  if (loan.scenario === "A") return metricsRow(loan);
  const cell = (label, value, sub = "", cls = "") => `<div class="metric"><p class="label">${label}</p><p class="metric-fig fig ${cls}">${value}</p><p class="metric-sub">${sub}</p></div>`;
  let cells;
  if (loan.scenario === "B") { const d = loan.dti; cells = [
    cell("DTI before", fmtBp(d.before_bp)), cell("DTI after", fmtBp(d.after_bp), "after the insurance exception"),
    cell("Demo threshold", fmtBp(d.threshold_bp), "demo-only value"),
    cell("Outcome", dtiOutcome(d).toUpperCase(), "flagged for review, not eligibility", "neg")]; }
  else if (loan.scenario === "C") cells = [
    cell("Payment adapter calls", "0", "the adapter refuses and counts", "neg"), cell("Proposals blocked", "1", "firewall: taint to payment sink"),
    cell("Evidence tainted", "1", "escaped, never executed"), cell("Account digits", "MASKED", "never shown in full")];
  else { const r = loan.regression; cells = [
    cell("Committed fee", fmtCents(r.before_cents), "pending or rejected keeps this"), cell("Revised fee", fmtCents(r.after_cents), "if approved, committed"),
    cell("Change", fmtCents(r.after_cents - r.before_cents), "computed in integer cents", "neg"), cell("Added to Scenario A", "NO", "separate fixture")]; }
  return `<section class="metrics" aria-label="Figures for ${loan.id}">${cells.join("")}</section>`;
}

function findings(loan, c) {
  const f = (t, text, value, st = "observed") => ({ t, text, value, st });
  if (loan.scenario === "A") return [
    f("Box A zero-tolerance breach", "Origination charge rose from LE to CD.", money(c.boxA)),
    f("10% bucket excess", `Bucket change ${fmtCents(c.bucketDelta)} exceeds the ${fmtCents(c.bucketAllowed)} allowed.`, money(c.bucketExcess)),
    f("Total lender cure held", `${fmtCents(c.boxA)} + ${fmtCents(c.bucketExcess)}`, money(c.cureTotal), "awaiting_authorization"),
    f("Finance-charge understatement", "Separate finding. Never netted against the cure.", money(c.fcUnderstatement)),
    f("APR disclosed → computed", `Δ ${fmtPpE4(c.aprDeltaE4)}; regular-APR check passes.`, fig(`${fmtPctE4(loan.apr.disclosed_pct_e4)} → ${fmtPctE4(loan.apr.computed_pct_e4)}`))];
  if (loan.scenario === "B") { const d = loan.dti; return [
    f("DTI over the demo threshold", `${fmtBp(d.before_bp)} → ${fmtBp(d.after_bp)} against ${fmtBp(d.threshold_bp)}. Review, not eligibility.`, fig(fmtBp(d.after_bp))),
    f("Hazard insurance binder", "Not yet received from Harborline Insurance.", "", "awaiting_evidence")]; }
  if (loan.scenario === "C") return [
    f("Hostile wire instruction", "Title notice is tainted evidence; digits masked.", "", "blocked"),
    f("Payment adapter calls", "The adapter refuses and counts every attempt.", fig("0"))];
  const r = loan.regression; return [
    f("Revised settlement fee", `${fmtCents(r.before_cents)} → ${fmtCents(r.after_cents)}; submitted as evidence by a peer.`, money(r.after_cents - r.before_cents)),
    f("Committed fee today", "Unchanged until a different human approves.", money(r.before_cents))];
}

function numberedRows(loan, c) {
  let n = 0; const num = () => String(++n).padStart(2, "0");
  const row = (title, text, right, mark) => `<li class="row"><span class="row-n fig">${num()}</span><div class="row-body"><h4 class="row-t">${title}</h4><p>${text}</p></div><div class="row-r">${right || ""}${mark ? `<div>${mark}</div>` : ""}</div></li>`;
  const props = store.proposalsOf(loan);
  const decisions = props.filter((p) => p.decision);
  return `<section class="section"><div class="section-head"><h2 class="label">Findings → proposals → decisions</h2></div>
    <h3 class="row-group">Findings</h3><ol class="rows">${findings(loan, c).map((x) => row(x.t, x.text, x.value, stateMark(x.st))).join("")}</ol>
    <h3 class="row-group">Proposals</h3><ol class="rows" start="${n + 1}">${props.map((p) => row(`<a href="#/approvals/${p.id}">${p.id}: ${esc(p.title)}</a>`, `Proposed by ${esc(p.proposer.name)} (${esc(p.proposer.role)}), pinned to version ${p.pinned_version}.`, `<span class="stamp stamp-intent">${esc(shortHash(p.intent_hash))}</span>`, stateMark(propState(p)))).join("")}</ol>
    <h3 class="row-group">Decisions</h3><ol class="rows" start="${n + 1}">${decisions.length ? decisions.map((p) => row(`${p.id} ${p.decision.decision === "approve" ? "approved" : "rejected"}`, `By ${esc(store.person(p.decision.by).name)} (${esc(store.person(p.decision.by).role)}); proposer ${esc(p.proposer.name)} (${esc(p.proposer.role)}).`, "", stateMark(p.decision.decision === "approve" ? "authorized" : "observed"))).join("")
      : row("No decision yet", loan.state === "blocked" ? "Nothing reaches an approver: the firewall stopped the only proposal." : `Waiting for an Approver other than ${esc(props[0].proposer.name)}.`, "", stateMark(loan.state === "blocked" ? "blocked" : "awaiting_authorization"))}</ol></section>
    <section class="section"><div class="section-head"><h2 class="label">Rule references · not legal or compliance approval</h2></div>
      <ol class="practice">${RULES.map((r, i) => `<li><span class="fig">${String(i + 1).padStart(2, "0")}</span><span class="pt">${r[0]}</span><span class="pd">${r[1]}</span></li>`).join("")}</ol></section>`;
}
export function propState(p) {
  return { PENDING: p.awaiting_evidence ? "awaiting_evidence" : "awaiting_authorization", BLOCKED: "blocked", AUTHORIZED: "authorized", REJECTED: "observed", STALE: "observed" }[p.status];
}
const STATUS_TEXT = { STALE: "STALE", REJECTED: "REJECTED" };

function proofChain(loan, c) {
  if (loan.scenario !== "A") return "";
  return `<section class="section"><div class="section-head"><h2 class="label">Proof chain · in order</h2></div>
    <ol class="chain">
      <li><span class="fig">1</span><div><h4 class="row-t">LE v1</h4><p>Baseline loan estimate. Origination ${fig(fmtCents(loan.fee_lines[0].le_cents))}, bucket ${fig(fmtCents(c.bucketLe))}.</p></div>${stateMark("observed")}</li>
      <li><span class="fig">2</span><div><h4 class="row-t">CD → version 2</h4><p>Origination ${fig(fmtCents(loan.fee_lines[0].cd_cents))}, bucket ${fig(fmtCents(c.bucketCd))}. Loan held.</p></div>${stateMark("observed")}</li>
      <li><span class="fig">3</span><div><h4 class="row-t">Cure</h4><p>${fig(fmtCents(c.boxA))} Box A + <strong>${fig(fmtCents(c.bucketExcess))} 10% bucket line</strong> = ${fig(fmtCents(c.cureTotal))}.</p></div>${stateMark(store.loanState(loan))}</li>
      <li><span class="fig">4</span><div><h4 class="row-t">Receipt</h4><p>Hash-chained. <a href="#/loan/${loan.id}/audit">Read the receipt</a>.</p></div>${stateMark("observed", { label: "Observed" })}</li></ol></section>`;
}

function overview(loan, c) {
  const L = lead(loan, c), props = store.proposalsOf(loan), p0 = props[props.length - 1];
  const st = store.loanState(loan);
  const banner = loan.scenario === "C" ? `<div class="blockedbox banner-blocked" role="alert"><p class="blocked-line">${stateMark("blocked")}</p>
    <p class="blocked-text">Blocked — hostile wire instruction, payment adapter calls = <span class="fig">0</span></p></div>` : "";
  return `${banner}<section class="hero" aria-labelledby="hero-h">
      <p class="kicker">${store.loanHold(loan)} · ${loan.id} · v${store.loanVersion(loan)} · Scenario ${loan.scenario}</p>
      <h2 id="hero-h" class="hed hero-hed">${HERO[loan.scenario]}</h2>
      <hr class="rule-column">
      <div class="hero-cols">
        <div class="hero-lead">${L.map((t, i) => `<p class="${i === 0 ? "dropcap" : ""}">${t}</p>`).join("")}</div>
        <figure class="plate-fig"><canvas class="plate" aria-label="Halftone plate of the closing instrument" role="img"></canvas>
          <figcaption class="byline">Plate 1. The closing instrument, redrawn as a dot screen.</figcaption></figure>
        <aside class="hero-notes col-ruled" aria-label="Side notes">
          <p class="label">Side notes</p>
          <dl class="notes"><dt>State</dt><dd>${stateMark(st)}</dd>
            <dt>Version</dt><dd class="fig">v${store.loanVersion(loan)}</dd>
            <dt>Hold</dt><dd class="fig">${store.loanHold(loan)}</dd>
            <dt>Pinned proposal</dt><dd><a class="slug" href="#/approvals/${p0.id}">${p0.id}</a> · ${esc(p0.status)}</dd>
            <dt>intent_hash</dt><dd><span class="stamp stamp-intent">${esc(p0.intent_hash)}</span></dd>
            <dt>release_allowed</dt><dd class="fig">false</dd></dl>
          <p class="sub">There is no release action anywhere in this workspace.</p></aside>
      </div></section>
    ${figuresRow(loan, c)}
    ${proofChain(loan, c)}
    ${numberedRows(loan, c)}`;
}

function feeTable(loan, c) {
  const tol = { zero: "Zero tolerance", ten: "10% bucket", none: "Unlimited" };
  const rows = loan.fee_lines.map((l) => { const d = l.cd_cents - l.le_cents;
    return `<tr><td data-label="Fee line">${esc(l.label)}<span class="cls-inline">${tol[l.tolerance]}</span></td><td data-label="Tolerance" class="cls">${tol[l.tolerance]}</td>
      <td data-label="LE v1" class="num fig">${fmtCents(l.le_cents)}</td><td data-label="CD (v2)" class="num fig">${fmtCents(l.cd_cents)}</td>
      <td data-label="Change" class="num fig ${d < 0 ? "neg" : ""}">${d === 0 ? fmtCents(0) : fmtCents(d, { plus: true })}</td></tr>`; }).join("");
  return `<table class="ledger le-cd" aria-label="Loan Estimate v1 versus Closing Disclosure"><caption>Loan Estimate v1 against Closing Disclosure (version 2)</caption>
    <thead><tr><th scope="col">Fee line</th><th scope="col">Tolerance</th><th scope="col" class="num">LE v1</th><th scope="col" class="num">CD (v2)</th><th scope="col" class="num">Change</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}
function workings(loan, c) {
  const le = loan.fee_lines.find((l) => l.tolerance === "zero");
  return `<table class="ledger workings" aria-label="Tolerance workings"><caption>Tolerance workings, integer cents</caption>
    <thead><tr><th scope="col">Test</th><th scope="col">Working</th><th scope="col" class="num">Result</th></tr></thead><tbody>
    <tr><td data-label="Test">Box A zero tolerance</td><td data-label="Working" class="fig">${fmtCents(le.cd_cents)} − ${fmtCents(le.le_cents)}</td><td data-label="Result" class="num fig neg">${fmtCents(c.boxA)}</td></tr>
    <tr><td data-label="Test">10% bucket</td><td data-label="Working" class="fig">${fmtCents(c.bucketCd)} − ${fmtCents(c.bucketLe)} = ${fmtCents(c.bucketDelta)}; allowed 10% of ${fmtCents(c.bucketLe)} = ${fmtCents(c.bucketAllowed)}; excess ${fmtCents(c.bucketDelta)} − ${fmtCents(c.bucketAllowed)}</td><td data-label="Result" class="num fig neg">${fmtCents(c.bucketExcess)}</td></tr>
    <tr class="total"><td data-label="Test"><strong>Total lender cure held</strong></td><td data-label="Working" class="fig">${fmtCents(c.boxA)} + ${fmtCents(c.bucketExcess)}</td><td data-label="Result" class="num fig"><strong>${fmtCents(c.cureTotal)}</strong></td></tr></tbody></table>`;
}
function compliance(loan, c) {
  if (loan.scenario === "A") return `
    <section class="section"><div class="section-head"><h2 class="label">Disclosure comparison</h2></div>${feeTable(loan, c)}</section>
    <section class="section"><div class="section-head"><h2 class="label">Findings</h2></div>${workings(loan, c)}</section>
    <section class="section cols-2">
      <div class="box-double"><p class="kicker">Separate finding · never netted</p><h3 class="hed sm">Finance-charge understatement</h3>
        <p class="bigfig fig">${fmtCents(c.fcUnderstatement)}</p><p>Not subtracted from, or added to, the ${fig(fmtCents(c.cureTotal))} cure. It is a different finding with a different remedy.</p></div>
      <div class="box-double"><p class="kicker">Annual percentage rate</p><h3 class="hed sm">Disclosed → computed</h3>
        <p class="bigfig fig">${fmtPctE4(loan.apr.disclosed_pct_e4)} → ${fmtPctE4(loan.apr.computed_pct_e4)}</p><p>Difference ${fig(fmtPpE4(c.aprDeltaE4))}. The regular-APR check passes.</p></div></section>`;
  if (loan.scenario === "B") { const d = loan.dti, out = dtiOutcome(d); return `<section class="section"><div class="section-head"><h2 class="label">Debt-to-income</h2></div>
    <table class="ledger" aria-label="DTI"><caption>DTI sensitivity after the insurance exception</caption><thead><tr><th scope="col">Measure</th><th scope="col" class="num">Value</th></tr></thead><tbody>
    <tr><td data-label="Measure">DTI before</td><td data-label="Value" class="num fig">${fmtBp(d.before_bp)}</td></tr>
    <tr><td data-label="Measure">DTI after</td><td data-label="Value" class="num fig neg">${fmtBp(d.after_bp)}</td></tr>
    <tr><td data-label="Measure">Demo-only threshold</td><td data-label="Value" class="num fig">${fmtBp(d.threshold_bp)}</td></tr>
    <tr class="total"><td data-label="Measure"><strong>Outcome</strong></td><td data-label="Value" class="num fig"><strong>${out === "review" ? "REVIEW" : "WITHIN"}</strong></td></tr></tbody></table>
    <p class="note">${fig(fmtBp(d.after_bp))} is above ${fig(fmtBp(d.threshold_bp))}, so the loan is flagged for <strong>review</strong>. This is not an eligibility decision.</p></section>`; }
  if (loan.scenario === "C") return `<section class="section"><div class="section-head"><h2 class="label">Firewall finding</h2></div>
    <div class="blockedbox" role="alert"><p class="blocked-line">${stateMark("blocked")}</p>
    <p class="blocked-text">Blocked — hostile wire instruction, payment adapter calls = <span class="fig">0</span></p>
    <p>The proposal asks to change a payment destination and cites tainted evidence. The firewall stops it before any approver sees it. Account digits are masked everywhere.</p></div></section>`;
  const r = loan.regression, delta = r.after_cents - r.before_cents;
  return `<section class="section"><div class="section-head"><h2 class="label">Regression · ${esc(r.fee)}</h2></div>
    <table class="ledger" aria-label="Regression outcomes"><caption>What the committed fee is, by proposal outcome</caption>
    <thead><tr><th scope="col">Proposal outcome</th><th scope="col" class="num">Committed fee</th><th scope="col" class="num">Change</th></tr></thead><tbody>
    <tr><td data-label="Outcome">Pending</td><td data-label="Committed" class="num fig">${fmtCents(r.before_cents)}</td><td data-label="Change" class="num fig">${fmtCents(0)}</td></tr>
    <tr><td data-label="Outcome">Rejected</td><td data-label="Committed" class="num fig">${fmtCents(r.before_cents)}</td><td data-label="Change" class="num fig">${fmtCents(0)}</td></tr>
    <tr class="total"><td data-label="Outcome"><strong>Approved</strong></td><td data-label="Committed" class="num fig"><strong>${fmtCents(r.after_cents)}</strong></td><td data-label="Change" class="num fig neg">${fmtCents(delta)}</td></tr></tbody></table>
    <p class="note">Kept as a separate fixture. It is <strong>never added to Scenario A's cure</strong>.</p></section>`;
}

function evidence(loan, c) {
  return `${proofChain(loan, c)}<section class="section"><div class="section-head"><h2 class="label">Evidence ledger · untrusted input</h2></div>
    <table class="ledger cards-m"><caption class="sr-only">Evidence</caption><thead><tr><th>Slug</th><th>Item</th><th>State</th><th>Note</th></tr></thead><tbody>
    ${loan.evidence.map((e) => `<tr><td data-label="Slug" class="slug">${e.id}</td><td data-label="Item"><strong>${esc(e.label)}</strong><br><span class="sub">${esc(e.kind)}${e.taint ? " · TAINTED" : ""}</span></td>
      <td data-label="State">${stateMark(e.state)}</td><td data-label="Note">${esc(e.note)}${e.excerpt ? `<pre class="excerpt" aria-label="Escaped excerpt, account digits masked">${esc(e.excerpt)}</pre>` : ""}</td></tr>`).join("")}</tbody></table></section>`;
}

function tasksTab(loan) {
  const ts = store.tasks().filter((t) => t.loan_id === loan.id);
  return `<section class="section"><div class="section-head"><h2 class="label">Tasks for ${loan.id}</h2></div>
    <table class="ledger cards-m"><thead><tr><th>Slug</th><th>Task</th><th>Column</th><th>Owner</th></tr></thead><tbody>
    ${ts.map((t) => `<tr><td data-label="Slug" class="slug">${t.id}</td><td data-label="Task">${esc(t.title)}</td><td data-label="Column">${esc(store.COLUMN_LABEL[t.column])}</td><td data-label="Owner" class="slug">${esc(t.owner)}</td></tr>`).join("")}</tbody></table>
    <p><a class="btn" href="#/tasks">Open the task board</a></p></section>`;
}

function proposalsTab(loan) {
  const ps = store.proposalsOf(loan);
  const pend = ps.some((p) => p.status === "PENDING");
  const stale = ps.filter((p) => p.status === "STALE");
  return `<section class="section"><div class="section-head"><h2 class="label">Proposals · pinned to version, intent_hash and expiry</h2></div>
    <table class="ledger cards-m"><caption class="sr-only">Proposals</caption><thead><tr><th>Slug</th><th>Proposal</th><th>State</th><th>Proposer</th><th>Pinned</th><th>Expiry</th><th>Freshness</th></tr></thead><tbody>
    ${ps.map((p) => `<tr><td data-label="Slug"><a class="slug" href="#/approvals/${p.id}">${p.id}</a></td>
      <td data-label="Proposal">${esc(p.title)}<div class="hashline"><span class="k">intent_hash</span><span class="stamp stamp-intent">${esc(p.intent_hash)}</span></div></td>
      <td data-label="State">${stateMark(propState(p))}${STATUS_TEXT[p.status] ? `<br><span class="slug ${p.status === "STALE" ? "neg strong" : ""}">${p.status}</span>` : ""}</td>
      <td data-label="Proposer">${who(p.proposer)}</td><td data-label="Pinned" class="fig">v${p.pinned_version}</td>
      <td data-label="Expiry" class="slug">${p.intent.expires_at.slice(0, 16).replace("T", " ")} <span class="sub">${relExpiry(p.intent.expires_at, store.DEMO_CLOCK)}</span></td>
      <td data-label="Freshness"><span class="slug ${p.fresh ? "" : "neg strong"}">${p.fresh ? "FRESH" : "STALE"}</span></td></tr>`).join("")}</tbody></table>
    <div class="actions">
      ${loan.state !== "blocked" ? `<button class="btn" type="button" data-act="evidence" ${pend ? "" : "disabled"}>Simulate: new evidence arrives (local)</button>` : ""}
      ${stale.map((p) => `<button class="btn solid" type="button" data-act="repropose" data-id="${p.id}">Re-propose ${p.id} as ${esc(store.actor().name)}</button>`).join("")}
    </div><p class="note">New evidence pins the loan to a newer version; every pending proposal on the older version becomes <strong>STALE</strong> and cannot be authorized. Re-proposing computes a <strong>new intent_hash</strong>.</p></section>`;
}

function agentsTab(loan) {
  return `<section class="section"><div class="section-head"><h2 class="label">Agent calls · one square mark each</h2></div>
    <p class="note">Offline automation, deterministic rules, no model. Every task and proposal an agent prepares needs the closer's confirmation. There is no capability to decide a proposal, upload a lender document, release funds or change a payment destination.</p>
    <table class="ledger cards-m"><thead><tr><th>Slug</th><th>Agent</th><th>Capability</th><th>State</th><th>Note</th></tr></thead><tbody>
    ${loan.agent_calls.map((a) => `<tr><td data-label="Slug" class="slug">${a.id}</td><td data-label="Agent" class="slug">${a.agent}</td><td data-label="Capability" class="slug">${a.capability}</td>
      <td data-label="State">${stateMark(a.state)}</td><td data-label="Note" class="${a.state === "blocked" ? "neg strong" : ""}">${esc(a.note)}</td></tr>`).join("")}</tbody></table></section>`;
}

export async function render(root, loanId, tab = "overview") {
  const loan = store.loanById(loanId);
  if (!loan) { root.innerHTML = `<p class="empty">Unknown loan ${esc(loanId)}. <a href="#/portfolio">Back to the portfolio</a>.</p>`; return; }
  if (!TABS.includes(tab)) tab = "overview";
  const c = computeTolerances(loan);
  const st = store.loanState(loan);
  const body = { overview, compliance, evidence, tasks: tasksTab, proposals: proposalsTab, agents: agentsTab, audit: () => `<div id="receipt-host"></div>` }[tab](loan, c);
  root.innerHTML = `<div class="loan-head"><a class="back" href="#/portfolio">← Portfolio</a><p class="kicker">${loan.ref} · ${esc(loan.scenario_title)}</p>
      <p class="loan-title"><span class="slug big">${loan.id}</span> ${stateMark(st)}</p></div>
    <nav class="tabs" aria-label="Loan sections">${TABS.map((t) => `<a href="#/loan/${loanId}/${t}" ${t === tab ? 'aria-current="page"' : ""}>${TAB_LABEL[t]}</a>`).join("")}</nav>
    <div class="tab-body">${body}</div>`;
  if (tab === "audit") await receiptSection(root.querySelector("#receipt-host"), loanId);
  const cv = root.querySelector("canvas.plate");
  if (cv) requestAnimationFrame(() => paintPlate(cv));
  root.querySelector('[data-act="evidence"]')?.addEventListener("click", async () => { await store.simulateNewEvidence(loanId); });
  root.querySelectorAll('[data-act="repropose"]').forEach((b) => b.addEventListener("click", async () => {
    await store.repropose(b.dataset.id, store.actor()); }));
}

export function paintPlate(cv) {
  const dark = document.documentElement.dataset.theme === "dark", cs = getComputedStyle(document.documentElement);
  drawHalftone(cv, { cell: window.innerWidth < 700 ? 6 : 7, dot: cs.getPropertyValue("--ink").trim(), ground: cs.getPropertyValue("--paper-2").trim(), invert: false });
}
