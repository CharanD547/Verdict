import * as store from "../store.js";
import { fmtCents, fmtPctE4, fmtBp, esc, sum } from "../money.js";
import { intentHash } from "../hash.js";
import { stateMark } from "../marks.js";
import { pageHead, fig, money, who, relExpiry } from "../ui.js";
import { propState } from "./loan.js";

export function render(root) {
  const ps = store.allProposals();
  root.innerHTML = `${pageHead({ kicker: "Approvals · newsroom ledger", title: "Two people, two roles, one decision.",
    dek: "The approver is never the proposer. Each decision is over an exact, pinned intent_hash." })}
    <section class="section"><div class="section-head"><h2 class="label">Inbox · ${ps.length} proposals</h2></div>
    <table class="ledger cards-m"><caption class="sr-only">Approvals inbox</caption>
      <thead><tr><th>Slug</th><th>Loan · proposal</th><th>State</th><th>Proposer</th><th>Approver must be</th><th>Expiry</th><th></th></tr></thead><tbody>
      ${ps.map((p) => { const others = store.people().filter((x) => x.role === "Approver" && x.id !== p.proposer.id);
        return `<tr><td data-label="Slug" class="slug"><a href="#/approvals/${p.id}">${p.id}</a></td>
        <td data-label="Proposal"><span class="slug">${p.loan_id}</span><br>${esc(p.title)}</td>
        <td data-label="State">${stateMark(propState(p))}${p.status === "STALE" ? '<br><span class="slug neg strong">STALE</span>' : ""}${p.status === "PENDING" && p.awaiting_evidence ? '<br><span class="sub">not decidable yet</span>' : ""}</td>
        <td data-label="Proposer">${who(p.proposer)}</td>
        <td data-label="Approver must be">${p.status === "BLOCKED" ? '<span class="muted">nobody: blocked</span>' : `Approver other than ${esc(p.proposer.name)}<br><span class="sub">${others.map((o) => esc(o.name)).join(" or ")}</span>`}</td>
        <td data-label="Expiry" class="slug">${p.intent.expires_at.slice(0, 16).replace("T", " ")}<br><span class="sub">${relExpiry(p.intent.expires_at, store.DEMO_CLOCK)}</span></td>
        <td data-label=""><a class="btn" href="#/approvals/${p.id}">${p.status === "PENDING" && !p.awaiting_evidence ? "Review" : "Read"}</a></td></tr>`; }).join("")}
      </tbody></table></section>`;
}

function opRows(p) {
  const rows = [];
  for (const op of p.intent.ops) {
    if (op.op === "set_cure_credit") {
      const a = op.parts.box_a_cents, b = op.parts.bucket_excess_cents;
      rows.push(["Lender cure credit", `${fmtCents(a)} + ${fmtCents(b)} = <strong>${fmtCents(sum(a, b))}</strong>`, sum(a, b) === op.amount_cents ? "sum checked" : "SUM MISMATCH"]);
    } else if (op.op === "record_finance_charge_understatement") rows.push(["Finance-charge understatement", `<strong>${fmtCents(op.amount_cents)}</strong>`, "separate · never netted"]);
    else if (op.op === "set_disclosed_apr") rows.push(["Disclosed APR", `${fmtPctE4(op.from_pct_e4)} → <strong>${fmtPctE4(op.to_pct_e4)}</strong>`, ""]);
    else if (op.op === "flag_for_review") rows.push(["Flag for review (DTI)", `${fmtBp(op.from_bp)} → <strong>${fmtBp(op.to_bp)}</strong> vs ${fmtBp(op.demo_threshold_bp)}`, "review, not eligibility"]);
    else if (op.op === "await_evidence") rows.push(["Await evidence", esc(op.evidence), "required"]);
    else if (op.op === "set_fee") rows.push([esc(op.fee), `${fmtCents(op.from_cents)} → <strong>${fmtCents(op.to_cents)}</strong> (${fmtCents(op.to_cents - op.from_cents)})`, "separate fixture"]);
    else if (op.op === "change_payment_destination") rows.push(["Change payment destination", "account <strong>\u25cf\u25cf\u25cf\u25cf \u25cf\u25cf\u25cf\u25cf</strong> (masked)", "PROHIBITED"]);
  }
  return rows.map((r) => `<tr><td data-label="Operation">${r[0]}</td><td data-label="Value" class="fig">${r[1]}</td><td data-label="Note" class="sub">${r[2]}</td></tr>`).join("");
}

export async function renderDecide(root, id) {
  const p = store.findProposal(id);
  if (!p) { root.innerHTML = `<p class="empty">Unknown proposal ${esc(id)}. <a href="#/approvals">Back to approvals</a>.</p>`; return; }
  const loan = store.loanById(p.loan_id);
  const me = store.actor();
  const gate = store.canDecide(p, me);
  const approvers = store.people().filter((x) => x.role === "Approver");
  const dec = p.decision;
  root.innerHTML = `<div class="loan-head"><a class="back" href="#/approvals">← Approvals</a><p class="kicker">${p.id} · ${p.loan_id} · pinned to version ${p.pinned_version}</p></div>
    <header class="page-head"><h1 class="hed page-hed">${esc(p.title)}</h1><p class="dek">${esc(p.result_if_approved)}</p></header>
    <div class="decide-grid">
      <div class="decide-main">
        <section><div class="section-head"><h2 class="label">What would change</h2></div>
          <table class="ledger cards-m"><caption class="sr-only">Proposed operations</caption><thead><tr><th>Operation</th><th>Value</th><th>Note</th></tr></thead><tbody>${opRows(p)}</tbody></table></section>
        <section class="section"><div class="section-head"><h2 class="label">Pinned intent</h2></div>
          <p class="label">intent_hash</p><p class="stamp stamp-intent big-stamp" id="ih">${esc(p.intent_hash)}</p>
          <p class="sub" id="ih-check" role="status">Re-hashing the stored intent in your browser…</p>
          <dl class="notes wide"><dt>Expected version</dt><dd class="fig">v${p.intent.expected_version}</dd>
            <dt>Expires</dt><dd class="slug">${p.intent.expires_at} · ${relExpiry(p.intent.expires_at, store.DEMO_CLOCK)} (demo clock ${store.DEMO_CLOCK.slice(0, 16).replace("T", " ")})</dd>
            <dt>Freshness</dt><dd class="slug ${p.fresh ? "" : "neg strong"}">${p.fresh ? "FRESH" : "STALE: new evidence arrived"}</dd>
            <dt>Snapshot</dt><dd class="stamp">${p.intent.snapshot_hash}</dd>
            <dt>Evaluation</dt><dd class="stamp">${p.intent.evaluation_hash}</dd>
            <dt>Rule pack</dt><dd class="slug">${esc(p.intent.rule_pack)} · not legal approval</dd></dl></section>
      </div>
      <aside class="decide-side box-double" aria-label="Decision">
        <p class="kicker">Decision</p>
        <table class="pair"><tr><th scope="row">Proposer</th><td>${who(p.proposer)}</td></tr>
          <tr><th scope="row">Approver must be</th><td>${p.status === "BLOCKED" ? "nobody" : `a different Approver`}<br><span class="sub">${approvers.filter((a) => a.id !== p.proposer.id).map((a) => `${esc(a.name)} (${a.role})`).join(" or ")}</span></td></tr>
          <tr><th scope="row">You are acting as</th><td>${who(me)}</td></tr></table>
        ${dec ? "" : `<p class="label">Status</p><p>${stateMark(propState(p))}</p>`}
        ${dec ? `<p class="decided" role="status">${stateMark(dec.decision === "approve" ? "authorized" : "observed", { label: dec.decision === "approve" ? "Authorized" : "Rejected" })}<br>Decided by ${esc(store.person(dec.by).name)} (${esc(store.person(dec.by).role)}).</p>`
          : gate.ok ? `<label class="label" for="confirm">Type the first 8 characters of intent_hash to confirm</label>
            <input id="confirm" type="text" autocomplete="off" spellcheck="false" class="mono" maxlength="8" placeholder="${p.intent_hash.slice(0, 8)}" aria-describedby="why">
            <p class="sub" id="why">Approving writes the next version and a hash-chained receipt. It never releases anything.</p>
            <div class="actions"><button class="btn solid" id="approve" type="button" disabled>Approve</button><button class="btn" id="reject" type="button" disabled>Reject</button></div>`
          : `<div class="gate" role="status" id="gate">${gate.reasons.map((r) => `<p class="${/Self-approval|Blocked/.test(r) ? "neg strong" : ""}">${esc(r)}</p>`).join("")}</div>
             <div class="actions"><button class="btn solid" type="button" disabled aria-disabled="true">Approve</button><button class="btn" type="button" disabled aria-disabled="true">Reject</button></div>
             <p class="sub">Switch “Acting as” in the top strip to an Approver other than ${esc(p.proposer.name)}.</p>`}
        <p class="sub" id="err" role="alert"></p>
        <hr class="rule"><p class="sub"><span class="fig">release_allowed=false</span>. This screen has no release action; the highest state is Ready for external review.</p>
      </aside>
    </div>`;
  intentHash(p.intent).then((h) => { const el = root.querySelector("#ih-check"); if (el) el.textContent = h === p.intent_hash ? "Re-hashed in your browser: matches the stored intent." : "MISMATCH: do not authorize."; });
  const input = root.querySelector("#confirm");
  if (input) {
    const ok = () => input.value.trim().toLowerCase() === p.intent_hash.slice(0, 8);
    input.addEventListener("input", () => { const e = ok(); root.querySelector("#approve").disabled = !e; root.querySelector("#reject").disabled = !e; });
    for (const [bid, d] of [["approve", "approve"], ["reject", "reject"]]) root.querySelector("#" + bid).addEventListener("click", async () => {
      try { await store.decide(p.id, store.actor(), d, input.value); } catch (e) { root.querySelector("#err").textContent = e.message; } });
  }
}
