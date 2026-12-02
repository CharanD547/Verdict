import * as store from "../store.js";
import { verifyReceipt, receiptToText } from "../hash.js";
import { esc } from "../money.js";
import { pageHead, shortHash } from "../ui.js";
import { stateMark } from "../marks.js";

const TYPE_STATE = {
  "loan.created": "observed", "artifact.quarantined": "observed", "artifact.ingested": "observed", "evidence.received": "observed",
  "evaluation.completed": "observed", "task.created": "proposed", "proposal.created": "awaiting_authorization",
  "firewall.blocked": "blocked", "decision.approved": "authorized", "decision.rejected": "observed", "commit.version_written": "executed",
};

/** Parchment receipt. Stays parchment in the dark workspace ("the paper in the dark room"). */
export async function receiptSection(el, loanId, opts = {}) {
  let receipt = await store.receiptOf(loanId);
  let tampered = false;
  const draw = async () => {
    const shown = tampered ? tamper(receipt) : receipt;
    const v = await verifyReceipt(shown);
    const base = store.baseReceipt(loanId).events.length;
    el.innerHTML = `<article class="receipt" aria-label="Audit receipt for ${loanId}">
      <header class="receipt-head"><p class="kicker">Audit receipt · synthetic · release_allowed=false</p>
        <h2 class="hed receipt-hed">${loanId}</h2>
        <p class="dek">Each event commits to the one before it. Change a letter anywhere and every hash after it breaks.</p></header>
      <hr class="rule-3">
      <table class="ledger receipt-table cards-m"><caption class="sr-only">Hash-chained events</caption>
        <thead><tr><th class="num">#</th><th>Time (UTC)</th><th>Event</th><th>Actor</th><th>Note</th></tr></thead>
        <tbody>${shown.events.map((e) => `<tr class="${v.bad.has(e.seq) ? "bad" : ""}">
          <td data-label="#" class="num"><span class="fig">${String(e.seq).padStart(2, "0")}</span></td>
          <td data-label="Time" class="slug">${esc(e.ts.slice(0, 19).replace("T", " "))}</td>
          <td data-label="Event">${stateMark(TYPE_STATE[e.type] || "observed", { label: e.type })}${e.seq > base ? ' <span class="slug local">LOCAL</span>' : ""}</td>
          <td data-label="Actor">${esc(e.actor)}<span class="role">${esc(e.role)}</span></td>
          <td data-label="Note"><div class="note-body">${esc(e.summary)}
            <div class="hashline"><span class="k">prev</span><span class="stamp">${esc(e.prev_hash)}</span></div>
            <div class="hashline"><span class="k">hash</span><span class="stamp">${esc(e.hash)}</span></div>
            ${e.data && e.data.intent_hash ? `<div class="hashline"><span class="k">intent_hash</span><span class="stamp stamp-intent">${esc(e.data.intent_hash)}</span></div>` : ""}</div></td></tr>`).join("")}
        </tbody></table>
      <div class="receipt-bar mono" role="status" data-verify="${v.ok ? "ok" : "fail"}">
        <span>RECEIPT</span><span>${loanId}</span><span>${shown.events.length} events</span>
        <span>head <span class="stamp">${esc(shortHash(shown.chain_head))}</span></span>
        <span class="verdict">${v.ok ? "CHAIN VERIFIED (sha-256, in browser)" : "CHAIN BROKEN"}</span><span>release_allowed=false</span></div>
      ${v.ok ? "" : `<ul class="problems">${v.problems.map((p) => `<li class="neg">${esc(p)}</li>`).join("")}</ul>`}
      <div class="receipt-actions">
        <button class="btn" type="button" data-act="json">Download receipt (JSON)</button>
        <button class="btn" type="button" data-act="text">Download plain text</button>
        <button class="btn" type="button" data-act="tamper">${tampered ? "Undo tamper test" : "Tamper test (local copy)"}</button>
        <span class="sub">Independent check: <span class="slug">python tools/verify_receipt.py loan.json</span> (stdlib only)</span></div>
    </article>`;
    el.querySelector('[data-act="json"]').onclick = () => dl(`${loanId}.receipt.json`, JSON.stringify(shown, null, 2) + "\n", "application/json");
    el.querySelector('[data-act="text"]').onclick = () => dl(`${loanId}.receipt.txt`, receiptToText(shown), "text/plain");
    el.querySelector('[data-act="tamper"]').onclick = () => { tampered = !tampered; draw(); };
  };
  await draw();
}

function tamper(r) {
  const c = JSON.parse(JSON.stringify(r));
  const i = Math.min(3, c.events.length - 1);
  c.events[i].summary += " (edited after the fact)";
  return c;
}
function dl(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export async function render(root, loanId) {
  const loans = store.loans();
  root.innerHTML = `${pageHead({ kicker: "Audit · hash-chained receipts", title: "The receipt, in order.",
    dek: "Tamper evidence, not WORM storage: there are no signed external checkpoints." })}
    <nav class="subtabs" aria-label="Loan receipts">${loans.map((l) => `<a href="#/audit/${l.id}" ${l.id === loanId ? 'aria-current="page"' : ""}><span class="slug">${l.id}</span></a>`).join("")}</nav>
    <div id="receipt-host"></div>`;
  await receiptSection(root.querySelector("#receipt-host"), loanId);
}
