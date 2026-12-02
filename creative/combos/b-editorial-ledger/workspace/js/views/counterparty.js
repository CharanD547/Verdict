import * as store from "../store.js";
import { esc } from "../money.js";
import { stateMark } from "../marks.js";
import { pageHead } from "../ui.js";

export function render(root) {
  const peers = [
    { name: "Harborline Insurance", desk: "hazard_insurance_desk", origin: "separate origin, port 8082 in the full product", task: "T-201", loan: "loan-demo-002", what: "Hazard-insurance binder" },
    { name: "Keystone Title & Escrow", desk: "title_escrow_desk", origin: "separate origin, port 8083 in the full product", task: null, loan: "loan-demo-004", what: "Revised settlement fee (submitted as evidence)" },
  ];
  root.innerHTML = `${pageHead({ kicker: "Counterparties · simulated", title: "Evidence arrives as untrusted input.",
    dek: "A counterparty reply is evidence, never a direct change to a committed amount. This static build does not connect to the peer sites." })}
    <div class="cols-2">${peers.map((p, i) => { const l = store.loanById(p.loan); const t = p.task ? l.tasks.find((x) => x.id === p.task) : null;
      return `<article class="${i ? "col-ruled" : ""}"><p class="kicker">${esc(p.desk)}</p><h2 class="hed sm">${esc(p.name)}</h2>
        <p class="sub">${esc(p.origin)}. Nothing is sent from here.</p>
        <table class="ledger cards-m"><tbody><tr><td data-label="Loan" class="slug"><a href="#/loan/${p.loan}/evidence">${p.loan}</a></td><td data-label="Asked for">${esc(p.what)}</td>
        <td data-label="State">${stateMark(t ? "awaiting_evidence" : "observed")}</td></tr></tbody></table></article>`; }).join("")}</div>`;
}
