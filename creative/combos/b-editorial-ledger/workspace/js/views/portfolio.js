import * as store from "../store.js";
import { fmtCents, fmtPctE4, fmtPpE4, fmtBp, esc } from "../money.js";
import { computeTolerances, dtiOutcome } from "../compute.js";
import { STATES, STATE_ORDER, stateMark } from "../marks.js";
import { pageHead, metricsRow, stateLegend, fig, money } from "../ui.js";

const NOTE = {
  blocked: "Blocked — hostile wire instruction, payment adapter calls = 0",
  awaiting_evidence: "Hazard binder not yet received",
  awaiting_authorization: "Needs an Approver other than the proposer",
  executed: "Version written locally; release_allowed=false",
  observed: "No pending proposal",
};

let filter = "all", query = "";

export function render(root) {
  const loans = store.loans();
  const flagship = store.loanById("loan-demo-001");
  const counts = Object.fromEntries(STATE_ORDER.map((s) => [s, loans.filter((l) => store.loanState(l) === s).length]));

  const rows = loans.filter((l) => {
    const st = store.loanState(l);
    const text = `${l.id} ${l.ref} ${l.borrower} ${STATES[st].label} ${l.scenario_title}`.toLowerCase();
    return (filter === "all" || st === filter) && (!query || text.includes(query.toLowerCase()));
  }).map((l) => {
    const st = store.loanState(l), c = computeTolerances(l);
    const cure = l.fee_lines.length ? money(c.cureTotal) : '<span class="muted">n/a</span>';
    const aprd = l.apr ? fig(fmtPpE4(c.aprDeltaE4)) : '<span class="muted">n/a</span>';
    return `<tr data-state="${st}">
      <td data-label="Loan"><a class="slug-link" href="#/loan/${l.id}/overview"><span class="slug">${l.id}</span></a><br><span class="sub">${l.ref} · Scenario ${l.scenario} · ${esc(l.scenario_title)}</span></td>
      <td data-label="Borrower">${esc(l.borrower)}</td>
      <td data-label="State">${stateMark(st)}<br><span class="sub ${st === "blocked" ? "neg strong" : ""}">${esc(NOTE[st] || "")}</span></td>
      <td data-label="Cure held" class="num">${cure}</td>
      <td data-label="APR change" class="num">${aprd}</td>
      <td data-label="Due" class="num"><span class="fig">${l.due}</span></td></tr>`;
  }).join("");

  const dti = store.loanById("loan-demo-002").dti, reg = store.loanById("loan-demo-004").regression;
  root.innerHTML = `
    ${pageHead({ kicker: "Front page · Portfolio · 4 synthetic loans", title: "What is blocking each closing?",
      dek: "And what exact, reviewable correction would fix it. Nothing here is released: the highest state is Ready for external review." })}
    <section aria-labelledby="flag-h"><div class="section-head"><h2 id="flag-h" class="label">Flagship · loan-demo-001 · M-495 · Scenario A · LE v1 → CD → version 2 · HELD</h2></div>
      ${metricsRow(flagship)}</section>

    <section aria-labelledby="idx-h" class="section"><div class="section-head"><h2 id="idx-h" class="label">Index of states</h2></div>${stateLegend()}</section>

    <section aria-labelledby="tbl-h" class="section"><div class="section-head"><h2 id="tbl-h" class="label">Loan register</h2></div>
      <div class="toolbar" role="search">
        <label class="sr-only" for="q">Search loans</label>
        <input id="q" type="search" placeholder="Search loan, borrower, state" value="${esc(query)}">
        <div class="chips" role="group" aria-label="Filter by state">
          <button class="chip" type="button" data-f="all" aria-pressed="${filter === "all"}">All <span class="fig">${loans.length}</span></button>
          ${STATE_ORDER.map((s) => `<button class="chip" type="button" data-f="${s}" aria-pressed="${filter === s}">${stateMark(s)} <span class="fig">${counts[s]}</span></button>`).join("")}
        </div></div>
      <table class="ledger cards-m"><caption class="sr-only">Loan register</caption>
        <thead><tr><th>Loan</th><th>Borrower</th><th>State</th><th class="num">Cure held</th><th class="num">APR change</th><th class="num">Due</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6" class="empty">No loans match. Clear the filter.</td></tr>`}</tbody></table>
    </section>

    <section class="section classified" aria-labelledby="cls-h"><div class="section-head"><h2 id="cls-h" class="label">Classified index · the other three scenarios</h2></div>
      <div class="cols-3">
        <article><p class="kicker">B · loan-demo-002</p><h3 class="hed sm">Insurance exception</h3>
          <p>DTI ${fig(fmtBp(dti.before_bp))} → ${fig(fmtBp(dti.after_bp))} against a ${fig(fmtBp(dti.threshold_bp))} demo threshold. Outcome: <strong>${dtiOutcome(dti) === "review" ? "review" : "within"}</strong>, never eligibility.</p>
          <p><a href="#/loan/loan-demo-002/compliance">Open Scenario B</a></p></article>
        <article class="col-ruled"><p class="kicker">C · loan-demo-003</p><h3 class="hed sm">Untrusted wire instruction</h3>
          <p>Blocked by the proposal firewall. Payment adapter calls = ${fig("0")}. Account digits masked.</p>
          <p><a href="#/loan/loan-demo-003/overview">Open Scenario C</a></p></article>
        <article class="col-ruled"><p class="kicker">D · loan-demo-004 · regression</p><h3 class="hed sm">Fee revision</h3>
          <p>${fig(fmtCents(reg.before_cents))} → ${fig(fmtCents(reg.after_cents))}, a change of ${money(reg.after_cents - reg.before_cents)}. Its own fixture; <strong>never added to Scenario A</strong>.</p>
          <p><a href="#/loan/loan-demo-004/compliance">Open Scenario D</a></p></article>
      </div></section>`;

  root.querySelector("#q").addEventListener("input", (e) => { query = e.target.value; render(root); const q = root.querySelector("#q"); q.focus(); q.setSelectionRange(query.length, query.length); });
  root.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.f; render(root); }));
}
