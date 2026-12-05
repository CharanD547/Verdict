/* V05 · Computational Evidence Network — application shell */
(function () {
  "use strict";
  const FX = window.V05FX.api;
  const U = window.V05UI;
  const esc = U.esc;

  const view = document.getElementById("view");
  const rail = document.getElementById("rail");
  const ctxRole = document.getElementById("role");
  const ctxScenario = document.getElementById("scenario");

  const NAV = [
    {
      label: "Workspace",
      items: [
        ["#/overview", "Overview", "read"],
        ["#/loans", "Loans", "read"],
        ["#/loans/new", "New loan", "closer"]
      ]
    },
    {
      label: "Case work",
      items: [
        ["#/loans/loan-0142/evidence", "Evidence", "read"],
        ["#/loans/loan-0142/findings", "Findings", "read"],
        ["#/loans/loan-0142/proposal", "Proposal", "closer"],
        ["#/loans/loan-0142/approval", "Approval", "approver"],
        ["#/loans/loan-0142/tasks", "Counterparty", "read"],
        ["#/loans/loan-0142/agent", "Agent run", "read"],
        ["#/loans/loan-0142/audit", "Audit", "read"]
      ]
    },
    { label: "Organisation", items: [["#/settings", "Settings & members", "read"]] }
  ];

  const READINESS = [["", "All readiness"], ["BLOCKED", "Blocked"], ["READY_FOR_EXTERNAL_REVIEW", "Ready for external review"], ["IN_REVIEW", "In review"], ["INCOMPLETE", "Incomplete"]];

  const state = { loans: [], q: "", readiness: "", role: "closer", scenario: "normal", loading: true, renderId: 0 };

  /* A slower view must never paint over a newer route: each render bumps the id and
     every async view checks it after its awaits before touching the DOM. */
  function superseded(id) { return id !== state.renderId; }

  function route() {
    const raw = (location.hash || "#/overview").slice(1);
    const parts = raw.split("/").filter(Boolean);
    return { parts, path: raw };
  }

  function link(href, label, extra) {
    return `<a href="${href}" ${extra || ""}>${label}</a>`;
  }

  function head(title, sub, actions) {
    return `<div class="page-head"><div><h1>${esc(title)}</h1><div class="sub">${sub || ""}</div></div>${actions ? `<div class="actions">${actions}</div>` : ""}</div>`;
  }

  function brand() {
    return `<a class="brand" href="#/overview" aria-label="Verdict evidence network home">
      <svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="#6fe3c4" stroke-width="1.3"><circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="6" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="12" cy="12" r="2.6" stroke="#ecf1f7"/><path d="M7 7l3 3M17 7l-3 3M7 17l3-3"/></g></svg>
      <span>Verdict <span class="faint" style="font-weight:400">/ evidence network</span></span></a>`;
  }

  function renderRail() {
    const role = state.role;
    rail.innerHTML = NAV.map((group) => {
      const items = group.items.filter((item) => {
        if (item[2] === "closer") return role === "closer" || role === "approver";
        if (item[2] === "approver") return role === "approver" || role === "auditor";
        return true;
      });
      return `<div class="rail-group"><span class="label">${esc(group.label)}</span>${items.map(([href, label]) => {
        const active = location.hash === href || (href.includes("/loans/loan-0142/") && location.hash.startsWith(href));
        return `<a href="${href}"${active ? ' aria-current="page"' : ""}>${esc(label)}</a>`;
      }).join("")}</div>`;
    }).join("");
  }

  function renderChrome() {
    ctxRole.value = state.role;
    ctxScenario.value = state.scenario;
    renderRail();
  }

  function fail(err, retry) {
    const copy = U.errorCopy(err);
    view.innerHTML = `<div class="card"><div class="card-b">
      ${U.stateBlock({ title: copy.title, body: copy.body, tone: "error", actions: `<button class="btn" id="retry">Try again</button><a class="btn ghost" href="#/overview">Back to overview</a>` })}
      ${err && err.detail ? `<p class="mono faint" style="margin-top:12px;font-size:11px">${esc(err.detail)}</p>` : ""}
    </div></div>`;
    const btn = document.getElementById("retry");
    if (btn) btn.addEventListener("click", () => (retry ? retry() : render()));
  }

  async function loadLoans() {
    const res = await FX.listLoans({ q: state.q, readiness: state.readiness });
    state.loans = res.items;
    return res;
  }

  /* ---------------- public-ish shared pieces ---------------- */

  function networkSvg(loan, opts) {
    const compact = opts && opts.compact;
    const w = 900, h = compact ? 300 : 560;
    const centre = { x: 450, y: compact ? 150 : 250 };
    const nodes = [
      { id: "org-orig", x: 130, y: 70, label: "Meridian Origination", kind: "origination", role: "origination", ev: 2 },
      { id: "org-serv", x: 770, y: 70, label: "Halcyon Servicing", kind: "servicing", role: "servicing", ev: 1 },
      { id: "org-tax", x: 130, y: compact ? 230 : 430, label: "Cedar County Tax", kind: "tax", role: "tax", ev: 1 },
      { id: "org-ins", x: 770, y: compact ? 230 : 430, label: "Northline Insurance", kind: "insurance", role: "insurance", ev: 1 }
    ];
    const edges = [
      { from: "org-orig", label: "closing disclosure v2" },
      { from: "org-serv", label: "fee schedule" },
      { from: "org-tax", label: "tax certificate" },
      { from: "org-ins", label: "binder · pending" }
    ];
    const nodeById = (id) => nodes.find((n) => n.id === id);
    const edgeLines = edges.map((e) => {
      const n = nodeById(e.from);
      const midX = (n.x + centre.x) / 2;
      const midY = (n.y + centre.y) / 2;
      const labelX = n.x + (centre.x - n.x) * 0.3;
      const labelY = n.y + (centre.y - n.y) * 0.3 - 10;
      return `<path class="edge" d="M${n.x + 84} ${n.y} C ${midX + 40} ${n.y}, ${midX - 40} ${centre.y}, ${centre.x - 70} ${centre.y}" />
        <text class="edge-label" x="${labelX}" y="${labelY}">${esc(e.label)}</text>`;
    }).join("");

    const nodeMarkup = nodes.map((n) => `
      <g class="node" tabindex="0" role="button" aria-label="${esc(n.label)} — ${n.ev} evidence items" data-node="${n.id}">
        <rect x="${n.x - 84}" y="${n.y - 21}" width="168" height="42" rx="4" />
        <rect x="${n.x - 84}" y="${n.y - 21}" width="3" height="42" fill="var(--node-${n.kind})" />
        <text x="${n.x - 74}" y="${n.y - 4}">${esc(n.label)}</text>
        <text class="nid" x="${n.x - 74}" y="${n.y + 11}">${esc(n.role)} · ${n.ev} evidence</text>
      </g>`).join("");

    const gateY = compact ? 250 : 470;
    return `<div class="network">
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Evidence network: four organisations feed one loan; a governed gate blocks release">
        <defs><marker id="arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#33506f"/></marker></defs>
        ${edgeLines}
        <rect x="${centre.x - 92}" y="${centre.y - 46}" width="184" height="92" rx="6" fill="#0f1a26" stroke="#33506f" />
        <text x="${centre.x - 78}" y="${centre.y - 22}" fill="#9fb0c4" font-family="var(--font-mono)" font-size="9.5" letter-spacing=".08em">LOAN</text>
        <text x="${centre.x - 78}" y="${centre.y - 2}" fill="#ecf1f7" font-size="13">${esc(loan ? loan.ref : "SYN-2026-0142")}</text>
        <text x="${centre.x - 78}" y="${centre.y + 16}" fill="#9fb0c4" font-family="var(--font-mono)" font-size="10">v${loan ? loan.version : 3} · ${esc(loan ? loan.readiness : "BLOCKED")}</text>
        <text x="${centre.x - 78}" y="${centre.y + 32}" fill="#ffb3b3" font-family="var(--font-mono)" font-size="9.5">release_allowed false</text>
        ${nodeMarkup}
        <path class="edge blocked" d="M${centre.x} ${centre.y + 46} L${centre.x} ${gateY - 22}" marker-end="url(#arrow)" />
        <rect class="gate" x="${centre.x - 86}" y="${gateY - 20}" width="172" height="44" rx="4" />
        <text class="gate-label" x="${centre.x - 74}" y="${gateY - 3}">GOVERNED GATE</text>
        <text x="${centre.x - 74}" y="${gateY + 12}" fill="#ffd7c2" font-size="11">independent approval required</text>
      </svg>
    </div>`;
  }

  function pipeline(active, onPick) {
    const steps = [
      { id: "inputs", label: "01 · Inputs", value: "LE v1 + CD v2", note: "4 Section B lines" },
      { id: "rules", label: "02 · Rule pack", value: "RP-2026.4", note: "§4.2 tolerance, §5.1 aggregate" },
      { id: "result", label: "03 · Result", value: "−$120.00", note: "cure shortfall, held" }
    ];
    return `<div class="pipeline" role="group" aria-label="Deterministic calculation pipeline">
      ${steps.map((s) => `<button class="step" type="button" aria-pressed="${s.id === active}" data-step="${s.id}">
        <span class="label">${esc(s.label)}</span><h4>${esc(s.value)}</h4><span class="dim" style="font-size:12px">${esc(s.note)}</span>
      </button>`).join("")}
    </div>`;
  }

  function loanTabs(loan, path) {
    const items = [
      ["", "Case"], ["/evidence", "Evidence"], ["/findings", "Findings"], ["/upload", "Upload CD"],
      ["/tasks", "Counterparty"], ["/proposal", "Proposal"], ["/approval", "Approval"], ["/audit", "Audit"], ["/agent", "Agent"]
    ];
    return `<div class="tabs" role="tablist" aria-label="Loan sections" style="margin-bottom:16px">
      ${items.map(([suffix, label]) => {
        const href = "#/loans/" + loan.id + suffix;
        const active = (suffix === "" && path === "/loans/" + loan.id) || (suffix && path === "/loans/" + loan.id + suffix);
        return `<a role="tab" aria-selected="${active}" href="${href}" style="text-decoration:none">${esc(label)}</a>`;
      }).join("")}
    </div>`;
  }

  /* ---------------- views ---------------- */

  async function vOverview() {
    const rid = state.renderId;
    view.innerHTML = U.skeletonRows(5);
    const [me, dash] = await Promise.all([FX.me(), FX.dashboard()]);
    const loans = (await FX.listLoans({})).items;
    if (superseded(rid)) return;
    const blocked = dash.counts.blocked;
    view.innerHTML = `
      ${head("Closing network", `Signed in as <b>${esc(me.principal)}</b> · ${esc(me.organisation.name)} · roles: ${esc(me.roles.join(", "))}`,
        `<a class="btn" href="#/loans">All loans</a><a class="btn primary" href="#/loans/new">Open a case</a>`)}
      ${blocked ? `<div class="card" style="border-color:rgba(255,107,107,.35);margin-bottom:16px"><div class="card-b row" style="gap:12px">
        <span class="badge block">Blocked</span>
        <span><b>${blocked} case${blocked === 1 ? "" : "s"}</b> cannot reach external review: an independent approval is missing or a tolerance finding is open.</span>
        <a class="grow"></a><a class="btn sm" href="#/loans/loan-0142/approval">Review approval</a>
      </div></div>` : ""}
      <div class="kpis" style="margin-bottom:16px">
        <div class="kpi"><span class="label">Loans</span><div class="v">${dash.counts.total}</div><div class="n">${dash.counts.reviewing} in review · ${dash.counts.incomplete} incomplete</div></div>
        <div class="kpi"><span class="label">Open findings</span><div class="v neg">${dash.open_findings}</div><div class="n">deterministic, rule-pack referenced</div></div>
        <div class="kpi"><span class="label">Awaiting approval</span><div class="v" style="color:#f0c674">${dash.awaiting_approval}</div><div class="n">proposer ≠ approver enforced</div></div>
        <div class="kpi"><span class="label">Ready for external review</span><div class="v pos">${dash.counts.ready}</div><div class="n">release_allowed remains false</div></div>
      </div>
      <div class="split">
        <div class="stack">
          <div class="card"><div class="card-h"><h2>Evidence network · SYN-2026-0142</h2><div class="right"><span class="badge info">4 organisations</span></div></div>
            <div class="card-b" style="padding:0">${networkSvg(loans.find((l) => l.ref === "SYN-2026-0142"))}</div>
            <div class="card-b" style="border-top:1px solid var(--line-soft)"><p class="dim" style="font-size:12.5px">Nodes are fixed and typed: an edge exists only where an organisation actually contributed evidence. The gate below the loan is the release boundary — it is closed because an approval is outstanding.</p></div>
          </div>
          <div class="card"><div class="card-h"><h2>Queue</h2><div class="right"><a class="btn sm ghost" href="#/loans">Open portfolio</a></div></div>
            <div class="table-wrap"><table>
              <thead><tr><th>Ref</th><th>Borrower</th><th style="text-align:right">Amount</th><th>Readiness</th><th style="text-align:right">Cure held</th></tr></thead>
              <tbody>${loans.slice(0, 4).map((l) => `<tr class="clickable" data-loan="${l.id}" tabindex="0">
                <td class="mono">${esc(l.ref)}</td><td>${esc(l.borrower)}</td><td class="num" style="text-align:right">${U.money(l.amount)}</td>
                <td>${U.readinessBadge(l)}</td><td class="num" style="text-align:right">${U.money(l.cure_held)}</td></tr>`).join("")}</tbody>
            </table></div>
          </div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><h3>Recent audit events</h3></div><div class="card-b stack" style="gap:10px">
            ${dash.events.map((e) => `<div class="row" style="gap:8px;align-items:flex-start"><span class="mono" style="font-size:10.5px;color:var(--text-faint);min-width:42px">#${e.seq}</span><div><div style="font-size:12.5px">${esc(e.action)}</div><div class="faint" style="font-size:11px">${esc(e.ref)} · ${esc(e.actor)} · ${U.date(e.at)}</div></div></div>`).join("") || "<p class='dim'>No events yet.</p>"}
          </div></div>
          <div class="card"><div class="card-h"><h3>What the network proves</h3></div><div class="card-b stack" style="gap:8px">
            <p class="dim" style="font-size:12.5px">Every finding is reproducible: inputs, rule pack and result are addressable, and each acceptance is bound to a version and an intent hash.</p>
            <p class="faint" style="font-size:11.5px">release_allowed is false everywhere in this workspace. Approval prepares external review; it does not release funds.</p>
          </div></div>
        </div>
      </div>`;
    view.querySelectorAll("[data-loan]").forEach((row) => {
      const go = () => { location.hash = "#/loans/" + row.getAttribute("data-loan"); };
      row.addEventListener("click", go);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    });
    view.querySelectorAll(".node").forEach((node) => {
      node.addEventListener("focus", () => inspectNode(node.getAttribute("data-node")));
      node.addEventListener("click", () => inspectNode(node.getAttribute("data-node")));
      node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inspectNode(node.getAttribute("data-node")); } });
    });
  }

  function inspectNode(id) {
    const map = {
      "org-orig": ["Meridian Origination", "origination", "Contributed the Loan Estimate (v1) and Closing Disclosure (v2). 2 evidence items, both parsed."],
      "org-serv": ["Halcyon Servicing", "servicing", "Fee schedule submitted under task-1. The Section B discrepancy sits in this contribution."],
      "org-tax": ["Cedar County Tax", "tax", "Tax certificate parsed; Section E differs by $120.00 between estimate and disclosure."],
      "org-ins": ["Northline Insurance", "insurance", "Binder declaration pending — trust status unverified, no edge is counted as applied."]
    };
    const entry = map[id];
    if (!entry) return;
    let panel = document.getElementById("node-inspector");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "node-inspector";
      panel.className = "inspector card";
      panel.style.marginTop = "12px";
      const host = view.querySelector(".network").parentElement;
      host.appendChild(panel);
    }
    panel.innerHTML = `<div class="card-b"><span class="label">${esc(entry[1])} · organisation</span>
      <h4 style="margin:6px 0 4px">${esc(entry[0])}</h4>
      <p class="dim" style="font-size:12.5px">${esc(entry[2])}</p>
      <a class="btn sm ghost" style="margin-top:10px" href="#/loans/loan-0142/evidence">Open its evidence</a></div>`;
  }

  async function vLoans() {
    const rid = state.renderId;
    view.innerHTML = U.skeletonRows(4);
    const res = await loadLoans();
    if (superseded(rid)) return;
    view.innerHTML = `
      ${head("Portfolio", `${res.total} synthetic loans in this workspace · search is literal across reference, borrower and property`,
        `<a class="btn primary" href="#/loans/new">New loan</a>`)}
      <div class="card"><div class="card-h">
        <input id="q" type="search" placeholder="Search reference, borrower, property" value="${esc(state.q)}" aria-label="Search loans" style="min-width:260px">
        <select id="readiness" aria-label="Filter by readiness">${READINESS.map(([v, l]) => `<option value="${v}"${v === state.readiness ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <div class="right"><span class="label" id="count">${res.total} results</span></div>
      </div>
      ${res.items.length === 0 ? `<div class="card-b">${U.stateBlock({
        title: state.q || state.readiness ? "No loans match this filter" : "This organisation has no loans yet",
        body: state.q || state.readiness ? "Clear the search or choose another readiness to see the rest of the portfolio." : "Open the first synthetic case to begin. A Loan Estimate is required before a Closing Disclosure can be applied.",
        actions: `<a class="btn primary" href="#/loans/new">Open a case</a><button class="btn ghost" id="clear">Clear filters</button>`
      })}</div>` : `<div class="table-wrap"><table>
        <thead><tr><th>Reference</th><th>Borrower</th><th>Property</th><th style="text-align:right">Amount</th><th>Readiness</th><th style="text-align:right">Understated by</th><th>Updated</th></tr></thead>
        <tbody>${res.items.map((l) => `<tr class="clickable" data-loan="${l.id}" tabindex="0">
          <td class="mono">${esc(l.ref)}<div class="faint" style="font-size:10.5px">v${l.version}</div></td>
          <td>${esc(l.borrower)}</td><td class="dim">${esc(l.property)}</td>
          <td class="num" style="text-align:right">${U.money(l.amount)}</td>
          <td>${U.readinessBadge(l)}</td>
          <td class="num ${l.understated_by ? "neg" : ""}" style="text-align:right">${l.understated_by ? U.money(l.understated_by) : "—"}</td>
          <td class="mono faint" style="font-size:11px">${U.date(l.updated)}</td></tr>`).join("")}</tbody>
      </table></div>`}
      </div>`;
    const q = document.getElementById("q");
    const readiness = document.getElementById("readiness");
    let timer = null;
    q.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = q.value; vLoans(); }, 220);
    });
    readiness.addEventListener("change", () => { state.readiness = readiness.value; vLoans(); });
    const clear = document.getElementById("clear");
    if (clear) clear.addEventListener("click", () => { state.q = ""; state.readiness = ""; vLoans(); });
    view.querySelectorAll("[data-loan]").forEach((row) => {
      const go = () => { location.hash = "#/loans/" + row.getAttribute("data-loan"); };
      row.addEventListener("click", go);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    });
  }

  async function vNewLoan() {
    view.innerHTML = `
      ${head("Open a synthetic case", "POST /v1/loans · an Idempotency-Key is sent with every write · external_ref must start with SYN-")}
      <div class="card" style="max-width:760px"><div class="card-b">
        <form id="new-loan" novalidate>
          <div class="form-grid">
            ${U.field({ id: "ref", label: "External reference", value: "SYN-2026-0", hint: "SYN- prefix required", required: true })}
            ${U.field({ id: "borrower", label: "Borrower (synthetic)", value: "Synthetic Borrower", required: true })}
            ${U.field({ id: "property", label: "Property", value: "Synthetic Property" })}
            ${U.field({ id: "amount", label: "Loan amount USD", type: "number", value: "412000", step: "100", required: true })}
            ${U.field({ id: "rate", label: "Note rate %", type: "number", value: "6.25", step: "0.125" })}
            ${U.field({ id: "terms", label: "Terms", type: "select", value: "fixed", options: [["fixed", "Fixed rate · 360 months · purchase"], ["arm", "Adjustable · not supported in this demo"]] })}
          </div>
          <p class="faint" style="font-size:11.5px;margin-top:14px">Terms are persisted against version 1. A Closing Disclosure can only be applied after a Loan Estimate exists.</p>
          <div class="row" style="margin-top:16px"><button class="btn primary" type="submit">Create case</button><a class="btn ghost" href="#/loans">Cancel</a></div>
        </form>
      </div></div>`;
    document.getElementById("new-loan").addEventListener("submit", async (e) => {
      e.preventDefault();
      const ref = document.getElementById("ref");
      const amount = document.getElementById("amount");
      const refErr = !/^SYN-/.test(ref.value) ? "external_ref must start with SYN-." : "";
      const amtErr = Number(amount.value) < 1000 ? "Loan amount must be at least 1,000." : "";
      document.querySelectorAll(".field .err").forEach((n) => n.remove());
      ref.setAttribute("aria-invalid", String(Boolean(refErr)));
      amount.setAttribute("aria-invalid", String(Boolean(amtErr)));
      if (refErr) ref.insertAdjacentHTML("afterend", `<span class="err" role="alert">${esc(refErr)}</span>`);
      if (amtErr) amount.insertAdjacentHTML("afterend", `<span class="err" role="alert">${esc(amtErr)}</span>`);
      if (refErr || amtErr) return;
      const submit = e.target.querySelector("button[type=submit]");
      submit.disabled = true;
      submit.textContent = "Creating…";
      try {
        const loan = await FX.createLoan({ external_ref: ref.value.trim(), borrower: document.getElementById("borrower").value, property: document.getElementById("property").value, amount: Number(amount.value), rate: Number(document.getElementById("rate").value) });
        U.toast(`${loan.ref} created at v1. Upload a Loan Estimate next.`);
        location.hash = "#/loans/" + loan.id;
      } catch (err) {
        fail(err, () => vNewLoan());
      }
    });
  }

  async function vLoan(id, path) {
    const rid = state.renderId;
    view.innerHTML = U.skeletonRows(4);
    const loan = await FX.loan(id);
    if (superseded(rid)) return;
    const suffix = path.replace("/loans/" + id, "");
    if (suffix === "") return caseOverview(loan);
    if (suffix === "/evidence") return caseEvidence(loan);
    if (suffix === "/findings") return caseFindings(loan);
    if (suffix === "/upload") return caseUpload(loan);
    if (suffix === "/tasks") return caseTasks(loan);
    if (suffix === "/proposal") return caseProposal(loan);
    if (suffix === "/approval") return caseApproval(loan);
    if (suffix === "/audit") return caseAudit(loan);
    if (suffix === "/agent") return caseAgent(loan);
    return caseOverview(loan);
  }

  function caseHeader(loan, path) {
    return `${head(`${loan.ref} · ${loan.borrower}`, `${esc(loan.property)} · ${U.money(loan.amount)} · ${loan.rate}% · v${loan.version} · ${U.readinessBadge(loan)}`,
      `<a class="btn" href="#/loans">Portfolio</a><a class="btn ghost" href="#/loans/${loan.id}/audit">Audit</a>`)}
      ${loanTabs(loan, path)}`;
  }

  function caseOverview(loan) {
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id)}
      <div class="grid-2">
        <div class="stack">
          <div class="card"><div class="card-h"><h2>Loan Estimate vs Closing Disclosure</h2><div class="right">${U.badge(loan.cd ? loan.cd.version : "no CD", loan.cd ? "warn" : "info")}</div></div>
            <div class="card-b" style="padding:0">
              <table><thead><tr><th>Line</th><th>Estimate</th><th>Disclosure</th><th style="text-align:right">Δ</th></tr></thead>
              <tbody>${(loan.le ? loan.le.lines : []).map((line) => {
                const cd = loan.cd && loan.cd.lines.find((c) => c.code === line.code);
                const delta = cd ? cd.amount - line.amount : null;
                return `<tr><td><span class="mono faint">${esc(line.code)}</span> ${esc(line.label)}</td>
                  <td class="num">${U.money(line.amount)}</td><td class="num">${cd ? U.money(cd.amount) : "—"}</td>
                  <td class="num ${delta ? "neg" : ""}" style="text-align:right">${delta === null ? "—" : U.money(delta)}</td></tr>`;
              }).join("") || `<tr><td colspan="4" class="dim">No Loan Estimate applied yet.</td></tr>`}</tbody></table>
            </div>
            <div class="card-b" style="border-top:1px solid var(--line-soft)">
              <div class="row"><span class="label">cure held</span><span class="num">${U.money(loan.cure_held)}</span>
              <span class="label" style="margin-left:16px">understated by</span><span class="num neg">${loan.understated_by ? U.money(loan.understated_by) : "—"}</span>
              <span class="label" style="margin-left:16px">release_allowed</span><span class="badge block">false</span></div>
            </div>
          </div>
          <div class="card"><div class="card-h"><h2>Deterministic result</h2></div><div class="card-b stack">
            ${pipeline("rules", () => {})}
            <p class="dim" style="font-size:12.5px">The result is recomputable from the stored inputs and the rule pack version. Nothing here is model-generated.</p>
            <a class="btn sm" href="#/loans/${loan.id}/findings">Inspect findings</a>
          </div></div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><h3>Version history</h3></div><div class="card-b stack" style="gap:10px">
            ${loan.versions.slice().reverse().map((v) => `<div class="row" style="align-items:flex-start"><span class="mono" style="font-size:10.5px;color:var(--text-faint);min-width:30px">v${v.version}</span>
              <div><div style="font-size:12.5px">${esc(v.state)}</div><div class="faint" style="font-size:11px">${esc(v.note)} · ${U.date(v.at)}</div></div></div>`).join("")}
          </div></div>
          <div class="card"><div class="card-h"><h3>Evidence</h3><div class="right"><a class="btn sm ghost" href="#/loans/${loan.id}/evidence">View all</a></div></div>
            <div class="card-b stack" style="gap:8px">${loan.evidence.slice(0, 3).map((e) => `<div class="evidence-item" data-state="${esc(e.status)}"><span class="badge ${e.status === "parsed" || e.status === "applied" ? "ok" : "warn"}">${esc(e.status)}</span><span style="font-size:12.5px">${esc(e.label)}</span></div>`).join("") || "<p class='dim'>No evidence yet.</p>"}</div>
          </div>
        </div>
      </div>`;
    view.querySelectorAll(".pipeline .step").forEach((b) => b.addEventListener("click", () => {
      view.querySelectorAll(".pipeline .step").forEach((x) => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", "true");
    }));
  }

  function caseEvidence(loan) {
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/evidence")}
      ${loan.evidence.length === 0 ? `<div class="card"><div class="card-b">${U.stateBlock({ title: "No evidence has arrived", body: "This case has a Loan Estimate request but no documents yet. Upload a Closing Disclosure or request counterparty evidence.", actions: `<a class="btn primary" href="#/loans/${loan.id}/upload">Upload CD</a><a class="btn ghost" href="#/loans/${loan.id}/tasks">Request evidence</a>` })}</div></div>` : `
      <div class="split">
        <div class="card"><div class="card-h"><h2>Documents and extracted evidence</h2><div class="right"><span class="label">${loan.evidence.length} artifacts</span></div></div>
          <div class="card-b stack" style="gap:10px">
            ${loan.evidence.map((e, i) => `<div class="evidence-item" data-state="${esc(e.status)}" style="align-items:flex-start;flex-direction:column">
              <div class="row" style="width:100%"><span class="mono faint" style="font-size:10.5px">${esc(e.id)}</span>
                <span class="badge ${e.status === "parsed" || e.status === "applied" ? "ok" : e.status === "processing" ? "warn" : "info"}">${esc(e.status)}</span>
                <span class="grow"></span><span class="faint mono" style="font-size:10.5px">${esc(e.kind)}</span></div>
              <div style="font-size:13px;margin-top:2px">${esc(e.label)}</div>
              <div class="faint" style="font-size:11.5px">${esc(e.by)} · ${U.date(e.at)} · ${e.pages ? e.pages + " pages" : "structured"} · sha ${esc(e.checksum)}</div>
              <details style="margin-top:6px"><summary style="cursor:pointer;font-size:12px;color:var(--text-dim)">Extracted fields</summary>
                <div class="mono" style="font-size:11.5px;color:var(--text-dim);margin-top:6px">${e.kind === "closing_disclosure" ? "section_b.total = 495.00<br>section_e.total = 2480.00<br>closing_date = 2026-12-01" : e.kind === "loan_estimate" ? "section_b.total = 495.00<br>issued = 2026-10-28" : "fields pending extraction"}</div>
              </details>
            </div>`).join("")}
          </div>
        </div>
        <div class="card"><div class="card-h"><h3>Processing</h3></div><div class="card-b stack" style="gap:10px">
          <p class="dim" style="font-size:12.5px">Extraction is deterministic for the supported synthetic JSON and PDF formats. OCR is out of scope for this workspace.</p>
          <div class="row"><span class="badge ok">parsed</span><span style="font-size:12px" class="dim">ev-1 · 3 pages</span></div>
          <div class="row"><span class="badge warn">pending</span><span style="font-size:12px" class="dim">ev-4 · trust unverified</span></div>
          <a class="btn sm" href="#/loans/${loan.id}/upload">Upload another document</a>
        </div></div>
      </div>`}`;
  }

  async function caseFindings(loan) {
    const rid = state.renderId;
    view.innerHTML = U.skeletonRows(3);
    let evaluation = null;
    let error = null;
    try { evaluation = await FX.evaluation(loan.id); } catch (err) { error = err; }
    if (superseded(rid)) return;
    if (error) return fail(error, () => caseFindings(loan));
    const total = evaluation.findings.reduce((n, f) => n + Math.abs(f.delta), 0);
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/findings")}
      <div class="grid-2">
        <div class="card"><div class="card-h"><h2>Findings · ${esc(evaluation.rule_pack)}</h2><div class="right">${U.badge(evaluation.findings.length + " open", evaluation.findings.length ? "block" : "ok")}</div></div>
          <div class="card-b stack" style="gap:14px">
            ${evaluation.findings.length === 0 ? `<div class="finding ok"><div class="row"><span class="badge ok">verified clean</span><span class="mono faint">${esc(evaluation.rule_pack)}</span></div><p class="dim" style="margin-top:6px;font-size:12.5px">Every tolerance line reconciles. The case can proceed to external review once an independent approval is recorded.</p></div>` : evaluation.findings.map((f) => `<div class="finding">
              <div class="row"><span class="mono faint" style="font-size:10.5px">${esc(f.id)}</span>${U.badge(f.rule, "info")}<span class="grow"></span><span class="num neg">${U.money(f.delta)}</span></div>
              <div style="margin-top:4px;font-size:13.5px">${esc(f.title)}</div>
              <div class="faint" style="font-size:11.5px">disclosed ${U.money(f.disclosed)} · required ${U.money(f.required)} · contributed by ${esc(f.organisation)}</div>
            </div>`).join("")}
            <hr class="hr">
            <div class="row"><span class="label">total exposure</span><span class="num neg" style="font-size:18px">${U.money(total)}</span></div>
          </div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><h3>Calculation</h3></div><div class="card-b stack">
            ${pipeline("result")}
            <div id="pipe-detail" class="dim" style="font-size:12.5px">Step 03: the Section B line is $120.00 below the cure held, and the aggregate adjustment was never applied. Both findings cite RP-2026.4.</div>
          </div></div>
          <div class="card"><div class="card-h"><h3>Bar comparison</h3></div><div class="card-b">
            <svg viewBox="0 0 260 120" width="100%" height="120" role="img" aria-label="Disclosed 495 dollars against required 615 dollars">
              <g font-family="var(--font-mono)" font-size="9" fill="#9fb0c4">
                <text x="0" y="12">disclosed</text><rect x="0" y="18" width="198" height="22" fill="#f0c674" rx="2"/><text x="206" y="34">$495</text>
                <text x="0" y="66">required</text><rect x="0" y="72" width="246" height="22" fill="#ff6b6b" rx="2"/><text x="252" y="88" fill="#ffb3b3">$615</text>
                <text x="0" y="112" fill="#ffb3b3">shortfall $120.00</text>
              </g>
            </svg>
          </div></div>
        </div>
      </div>`;
    view.querySelectorAll(".pipeline .step").forEach((b) => b.addEventListener("click", () => {
      const notes = {
        inputs: "Step 01: Loan Estimate v1 and Closing Disclosure v2, Section A–E lines. Inputs are content-addressed and cannot be edited in place.",
        rules: "Step 02: rule pack RP-2026.4 — §4.2 zero-tolerance services, §5.1 aggregate adjustment. The pack version is recorded on the evaluation.",
        result: "Step 03: discrepancy −$120.00 against a $615.00 cure. The result is deterministic and re-runs identically."
      };
      document.getElementById("pipe-detail").textContent = notes[b.getAttribute("data-step")];
      view.querySelectorAll(".pipeline .step").forEach((x) => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", "true");
    }));
  }

  function caseUpload(loan) {
    const noLe = !loan.le;
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/upload")}
      <div class="card" style="max-width:720px"><div class="card-b stack">
        ${noLe ? U.stateBlock({ title: "Loan Estimate required first", body: "A Closing Disclosure can only be applied after a Loan Estimate exists for this loan. Add the estimate, then return here.", actions: `<a class="btn" href="#/loans/${loan.id}">Back to case</a>` }) : `
        <h2 style="font-size:15px">Upload a Closing Disclosure</h2>
        <p class="dim" style="font-size:12.5px">Accepted: the restricted synthetic JSON format or a supported PDF. Files are stored as artifacts and parsed deterministically.</p>
        <form id="upload-form" class="stack" style="gap:12px">
          <div class="field"><label for="file">Document</label><input id="file" type="file" accept=".pdf,.json" required></div>
          <div class="field"><label for="kind">Kind</label><select id="kind"><option value="closing_disclosure">closing_disclosure</option></select></div>
          <div id="progress" hidden><div class="skeleton" style="width:100%;height:8px"></div><p class="faint" style="font-size:11.5px;margin-top:6px" id="progress-text">Uploading…</p></div>
          <div class="row"><button class="btn primary" type="submit">Upload and parse</button><a class="btn ghost" href="#/loans/${loan.id}/evidence">View evidence</a></div>
        </form>`}
      </div></div>`;
    if (noLe) return;
    document.getElementById("upload-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById("file");
      if (!fileInput.files.length) { U.toast("Choose a file first.", "error"); return; }
      const progress = document.getElementById("progress");
      const text = document.getElementById("progress-text");
      progress.hidden = false;
      text.textContent = "Uploading 0%";
      let pct = 0;
      const tick = setInterval(() => { pct = Math.min(90, pct + 18); text.textContent = `Uploading ${pct}%`; }, 160);
      try {
        const res = await FX.uploadClosingDisclosure(loan.id, fileInput.files[0]);
        clearInterval(tick);
        text.textContent = "Parsed. Applying to the case…";
        U.toast(`${res.artifact.label} parsed and applied at v${res.loan.version}. Findings were re-evaluated.`);
        location.hash = "#/loans/" + loan.id + "/findings";
      } catch (err) {
        clearInterval(tick);
        progress.hidden = true;
        fail(err, () => caseUpload(loan));
      }
    });
  }

  function caseTasks(loan) {
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/tasks")}
      <div class="split">
        <div class="card"><div class="card-h"><h2>Counterparty evidence requests</h2><div class="right">${state.role === "closer" ? `<button class="btn sm" id="new-task">Request evidence</button>` : ""}</div></div>
          <div class="card-b">
            ${loan.tasks.length === 0 ? U.stateBlock({ title: "No requests open", body: "Every evidence request has been answered or none was needed. Requests are scoped to an eligible assignee.", actions: state.role === "closer" ? `<button class="btn" id="new-task2">Request evidence</button>` : "" }) : `<table>
              <thead><tr><th>Task</th><th>Assignee</th><th>Fields</th><th>State</th><th>Due</th></tr></thead>
              <tbody>${loan.tasks.map((t) => `<tr><td>${esc(t.title)}<div class="faint mono" style="font-size:10.5px">${esc(t.id)}</div></td>
                <td>${esc(t.assignee)}</td><td class="mono" style="font-size:11.5px">${esc(t.fields.join(", "))}</td>
                <td>${U.badge(t.state, t.state === "submitted" ? "ok" : "warn")}</td><td class="mono faint" style="font-size:11.5px">${esc(t.due)}</td></tr>`).join("")}</tbody></table>`}
          </div>
        </div>
        <div class="card"><div class="card-h"><h3>As the counterparty</h3></div><div class="card-b stack">
          <p class="dim" style="font-size:12.5px">A counterparty submits only the requested fields, with their own bearer and idempotency key.</p>
          <button class="btn sm" id="submit-task" ${loan.tasks.some((t) => t.state !== "submitted") ? "" : "disabled"}>Submit requested evidence</button>
          <p class="faint" style="font-size:11.5px">Role in this session: ${esc(state.role)}</p>
        </div></div>
      </div>`;
    const open = () => {
      U.dialog("Request counterparty evidence",
        `<div class="stack" style="gap:12px">
          ${U.field({ id: "t-title", label: "What is needed", value: "Confirm Section B fee schedule" })}
          ${U.field({ id: "t-assignee", label: "Eligible assignee", type: "select", value: "org-halcyon", options: [["org-halcyon", "Halcyon Servicing"], ["org-northline", "Northline Insurance"], ["org-cedar", "Cedar County Tax"]] })}
          ${U.field({ id: "t-fields", label: "Fields", value: "fee_schedule, effective_date", hint: "Comma separated" })}
          <p class="faint" style="font-size:11.5px">POST /v1/loans/{id}/tasks · scoped to this loan and assignee.</p>
        </div>`,
        `<button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="t-save">Send request</button>`,
        (dlg, close) => {
          dlg.querySelector("#t-save").addEventListener("click", async () => {
            try {
              await FX.requestTask(loan.id, { title: dlg.querySelector("#t-title").value, assignee: dlg.querySelector("#t-assignee").value, fields: dlg.querySelector("#t-fields").value.split(",").map((s) => s.trim()) });
              close(); U.toast("Evidence request sent."); caseTasks(loan);
            } catch (err) { close(); fail(err, () => caseTasks(loan)); }
          });
        });
    };
    ["new-task", "new-task2"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", open); });
    const submit = document.getElementById("submit-task");
    if (submit) submit.addEventListener("click", async () => {
      const task = loan.tasks.find((t) => t.state !== "submitted");
      if (!task) return;
      try { await FX.submitTask(task.id, { fee_schedule: "615.00", effective_date: "2026-12-01" }); U.toast(`${task.id} submitted by the counterparty.`); caseTasks(await FX.loan(loan.id)); }
      catch (err) { fail(err, () => caseTasks(loan)); }
    });
  }

  async function caseProposal(loan) {
    const rid = state.renderId;
    view.innerHTML = U.skeletonRows(3);
    let preview = null;
    try { preview = await FX.correctionPreview(loan.id); } catch (err) { if (!superseded(rid)) fail(err, () => caseProposal(loan)); return; }
    if (superseded(rid)) return;
    const proposal = loan.proposals[0];
    const isProposer = proposal && proposal.proposer === FX.principal();
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/proposal")}
      <div class="grid-2">
        <div class="card"><div class="card-h"><h2>Correction proposal</h2><div class="right">${proposal ? U.badge(proposal.status, proposal.status === "awaiting_approval" ? "warn" : "ok") : U.badge("none", "info")}</div></div>
          <div class="card-b stack">
            ${proposal ? `
              <div class="row"><span class="mono faint" style="font-size:11px">${esc(proposal.id)}</span><span class="grow"></span><span class="faint" style="font-size:11.5px">expected v${proposal.expected_version} · current v${proposal.current_version}</span></div>
              <table><thead><tr><th>Field</th><th style="text-align:right">From</th><th style="text-align:right">To</th></tr></thead>
                <tbody>${proposal.changes.map((c) => `<tr><td>${esc(c.label)}</td><td class="num">${U.money(c.from)}</td><td class="num pos">${U.money(c.to)}</td></tr>`).join("")}</tbody></table>
              <div class="row"><span class="label">intent hash</span><span class="mono" style="font-size:11px">${esc(proposal.intent_hash)}</span></div>
              <div class="row"><span class="label">proposer</span><span style="font-size:12.5px">${esc(proposal.proposer)}</span>${isProposer ? `<span class="badge info">you</span>` : ""}</div>
              <p class="faint" style="font-size:11.5px">A proposal locks to the version it was written against. If the loan moves, the proposal is stale and must be re-issued.</p>
              <div class="row"><a class="btn ${proposal.status === "awaiting_approval" ? "" : "ghost"}" href="#/loans/${loan.id}/approval">Go to approval</a></div>
            ` : `<p class="dim" style="font-size:12.5px">No proposal exists. The preview below recomputes the corrected figures without writing anything.</p>`}
          </div>
        </div>
        <div class="card"><div class="card-h"><h3>Preview · recalculated</h3></div><div class="card-b stack">
          <div class="calc">
            <div class="line head"><span>field</span><span>before</span><span>after</span></div>
            ${preview.proposed.map((p) => `<div class="line"><span>${esc(p.label)}</span><span class="dim">${U.money(p.from)}</span><span class="pos">${U.money(p.to)}</span></div>`).join("")}
            <div class="line total"><span>release_allowed</span><span>false</span><span>false</span></div>
          </div>
          <p class="faint" style="font-size:11.5px">${esc(preview.note)}</p>
          <button class="btn primary" id="create-proposal" ${proposal ? "disabled" : ""}>Create proposal against v${loan.version}</button>
          ${proposal ? `<p class="faint" style="font-size:11.5px">A proposal is already open; it must be decided or withdrawn first.</p>` : ""}
        </div></div>
      </div>`;
    const btn = document.getElementById("create-proposal");
    if (btn) btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "Writing proposal…";
      try {
        await FX.createProposal(loan.id, { changes: preview.proposed });
        U.toast("Proposal created and locked to v" + loan.version + ". An independent approver must decide it.");
        caseProposal(await FX.loan(loan.id));
      } catch (err) { fail(err, () => caseProposal(loan)); }
    });
  }

  async function caseApproval(loan) {
    view.innerHTML = U.skeletonRows(3);
    const proposal = loan.proposals[0];
    const isProposer = proposal && proposal.proposer === FX.principal();
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/approval")}
      <div class="split">
        <div class="card"><div class="card-h"><h2>Independent approval</h2><div class="right">${proposal ? U.badge(proposal.status, proposal.status === "awaiting_approval" ? "warn" : "ok") : U.badge("no proposal", "info")}</div></div>
          <div class="card-b stack">
            ${!proposal ? U.stateBlock({ title: "Nothing awaits approval", body: "A correction proposal must exist before an approver can decide it. Proposals are written by a closer.", actions: `<a class="btn" href="#/loans/${loan.id}/proposal">Open proposal editor</a>` }) : `
            <div class="row"><span class="label">proposal</span><span class="mono" style="font-size:12px">${esc(proposal.id)}</span>
              <span class="label" style="margin-left:16px">version</span><span class="mono" style="font-size:12px">v${proposal.current_version}</span>
              <span class="label" style="margin-left:16px">amount</span><span class="num">+${U.money(proposal.amount_delta)}</span></div>
            <div class="row"><span class="label">intent hash</span><span class="mono" style="font-size:11px">${esc(proposal.intent_hash)}</span></div>
            <hr class="hr">
            <div class="row"><span class="badge ${isProposer ? "block" : "ok"}">${isProposer ? "separation of duties: you proposed this" : "independent approver eligible"}</span></div>
            <div class="row" style="margin-top:8px">
              <button class="btn primary" id="approve" ${isProposer ? "disabled" : ""}>Approve against v${proposal.current_version}</button>
              <button class="btn danger" id="reject" ${isProposer ? "disabled" : ""}>Reject</button>
            </div>
            ${isProposer ? `<p class="faint" style="font-size:11.5px">You proposed this correction, so you cannot decide it. Switch role to the independent approver to continue.</p>` : `<p class="faint" style="font-size:11.5px">Approval prepares external review. release_allowed stays false.</p>`}
            `}
          </div>
        </div>
        <div class="card"><div class="card-h"><h3>What the gate enforces</h3></div><div class="card-b stack" style="gap:10px">
          <p class="dim" style="font-size:12.5px">The gate is bound to a specific proposal and version. If either moves, the intent hash no longer matches and the decision is refused.</p>
          <div class="row"><span class="badge block">release_allowed false</span><span class="faint" style="font-size:11.5px">unchanged by approval</span></div>
          <div class="row"><span class="badge info">audit event</span><span class="faint" style="font-size:11.5px">written on every decision</span></div>
        </div></div>
      </div>`;
    const decide = async (decision) => {
      try {
        const res = await FX.decideProposal(proposal.id, { decision, intent_hash: proposal.intent_hash, expected_version: proposal.current_version });
        U.toast(decision === "approve" ? `Approved at v${res.loan.version}. release_allowed remains false.` : "Proposal rejected. The case returns to the closer.");
        location.hash = "#/loans/" + loan.id + "/audit";
      } catch (err) { fail(err, () => caseApproval(loan)); }
    };
    const approve = document.getElementById("approve");
    const reject = document.getElementById("reject");
    if (approve) approve.addEventListener("click", () => decide("approve"));
    if (reject) reject.addEventListener("click", () => decide("reject"));
  }

  async function caseAudit(loan) {
    const rid = state.renderId;
    view.innerHTML = U.skeletonRows(3);
    const events = await FX.audit(loan.id);
    if (superseded(rid)) return;
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/audit")}
      <div class="split">
        <div class="card"><div class="card-h"><h2>Audit history</h2><div class="right"><button class="btn sm" id="verify">Verify chain</button></div></div>
          <div class="card-b" style="padding:0"><div class="table-wrap"><table>
            <thead><tr><th>Seq</th><th>When</th><th>Actor</th><th>Action</th><th>Digest</th></tr></thead>
            <tbody>${events.map((e) => `<tr><td class="mono">#${e.seq}</td><td class="mono faint" style="font-size:11px">${U.date(e.at)}</td>
              <td>${esc(e.actor)}</td><td class="mono" style="font-size:12px">${esc(e.action)}</td><td class="mono faint" style="font-size:11px">${esc(e.digest)}</td></tr>`).join("")}</tbody>
          </table></div></div>
          <div class="card-b" style="border-top:1px solid var(--line-soft)" id="verify-out"><p class="faint" style="font-size:11.5px">Verification recomputes the hash chain and names the first broken link, if any.</p></div>
        </div>
        <div class="card"><div class="card-h"><h3>Audit properties</h3></div><div class="card-b stack">
          <p class="dim" style="font-size:12.5px">Events are append-only and ordered. Each record carries the digest of the previous one, so removing or reordering a row is detectable.</p>
          <a class="btn sm" href="#/loans/${loan.id}/approval">Back to approval</a>
        </div></div>
      </div>`;
    document.getElementById("verify").addEventListener("click", async () => {
      const out = document.getElementById("verify-out");
      out.innerHTML = U.skeletonRows(1);
      try {
        const res = await FX.verifyAudit(loan.id);
        out.innerHTML = `<div class="row"><span class="badge ${res.intact ? "ok" : "block"}">${res.intact ? "chain intact" : "broken link"}</span>
          <span class="mono" style="font-size:11.5px">${res.links} links · head ${esc(res.head)}</span></div>
          <p class="faint" style="font-size:11.5px;margin-top:6px">checked ${U.date(res.checked_at)}</p>`;
      } catch (err) { fail(err, () => caseAudit(loan)); }
    });
  }

  async function caseAgent(loan) {
    view.innerHTML = U.skeletonRows(3);
    view.innerHTML = `
      ${caseHeader(loan, "/loans/" + loan.id + "/agent")}
      <div class="split">
        <div class="card"><div class="card-h"><h2>Agent investigation</h2><div class="right">${loan.agent ? U.badge(loan.agent.state, "warn") : U.badge("no run", "info")}</div></div>
          <div class="card-b stack">
            ${loan.agent ? `
              <div class="row"><span class="label">run</span><span class="mono" style="font-size:12px">${esc(loan.agent.run)}</span></div>
              <p class="dim" style="font-size:12.5px">${esc(loan.agent.objective)}</p>
              <div class="stack" style="gap:6px">${loan.agent.steps.map((s) => `<div class="row"><span class="mono faint" style="font-size:11px;min-width:52px">${esc(s.at)}</span><span class="badge ok">${esc(s.state)}</span><span style="font-size:12.5px">${esc(s.label)}</span></div>`).join("")}</div>
              <hr class="hr">
              <div class="row"><span class="label">capability grant</span>${loan.agent.capabilities.map((c) => `<span class="badge info">${esc(c)}</span>`).join("")}</div>
            ` : U.stateBlock({ title: "No agent has run on this case", body: "A run is granted a bounded capability set by the closer. It can read the loan, inspect evidence, explain findings and propose. It cannot decide an approval.", actions: `<button class="btn primary" id="start-run">Start a bounded run</button>` })}
            <div class="row" style="margin-top:8px"><button class="btn sm" id="check-run">Check run state</button></div>
          </div>
        </div>
        <div class="card"><div class="card-h"><h3>Outcome handling</h3></div><div class="card-b stack">
          <p class="dim" style="font-size:12.5px">If an invocation returns <span class="mono">INVOCATION_OUTCOME_UNKNOWN</span>, the run and the loan&rsquo;s tasks, proposals and audit receipts must be checked before another write is authorised.</p>
          <button class="btn sm ghost" id="simulate-unknown">Simulate unknown outcome</button>
        </div></div>
      </div>`;
    const start = document.getElementById("start-run");
    if (start) start.addEventListener("click", async () => {
      try { await FX.agentRun(loan.id); U.toast("Bounded run started with read + explain + propose capabilities."); }
      catch (err) { fail(err, () => caseAgent(loan)); }
    });
    document.getElementById("check-run").addEventListener("click", async () => {
      try {
        const run = await FX.agentRun(loan.id);
        U.toast(run.state === "AWAITING_DECISION" ? "Run awaits a human decision; no write is in flight." : "Run state: " + run.state);
      } catch (err) { fail(err, () => caseAgent(loan)); }
    });
    document.getElementById("simulate-unknown").addEventListener("click", async () => {
      const previous = state.scenario;
      FX.setScenario("unknown");
      try { await FX.agentRun(loan.id); } catch (err) { fail(err, () => caseAgent(loan)); }
      FX.setScenario(previous);
    });
  }

  function vSettings() {
    view.innerHTML = `
      ${head("Organisation and access", "Members, roles and the session that governs writes",
        `<a class="btn ghost" href="#/overview">Back to overview</a>`)}
      <div class="grid-2">
        <div class="card"><div class="card-h"><h2>Members</h2><div class="right"><span class="badge info">synthetic</span></div></div>
          <div class="card-b" style="padding:0"><table>
            <thead><tr><th>Principal</th><th>Role</th><th>Status</th><th>Last seen</th></tr></thead>
            <tbody>${FX.members().map((m) => `<tr><td class="mono">${esc(m.id)}<div class="faint" style="font-size:11px">${esc(m.name)}</div></td>
              <td>${esc(m.role)}</td><td>${U.badge(m.status, m.status === "active" ? "ok" : "info")}</td><td class="mono faint" style="font-size:11px">${U.date(m.last)}</td></tr>`).join("")}</tbody>
          </table></div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><h3>Session</h3></div><div class="card-b stack">
            <div class="row"><span class="label">principal</span><span class="mono" style="font-size:12px">${esc(FX.principal())}</span></div>
            <div class="row"><span class="label">role</span><span class="mono" style="font-size:12px">${esc(FX.role())}</span></div>
            <div class="row"><span class="label">expires</span><span class="mono" style="font-size:12px">${U.date(new Date(FX.sessionExpiry()).toISOString())}</span></div>
            <button class="btn sm danger" id="expire">Expire this session (fixture)</button>
          </div></div>
          <div class="card"><div class="card-h"><h3>Connected organisations</h3></div><div class="card-b stack" style="gap:8px">
            ${FX.orgs().map((o) => `<div class="row"><span class="badge ${o.trust === "verified" ? "ok" : "warn"}">${esc(o.trust)}</span><span style="font-size:12.5px">${esc(o.name)}</span><span class="grow"></span><span class="faint mono" style="font-size:10.5px">${esc(o.role)}</span></div>`).join("")}
          </div></div>
        </div>
      </div>`;
    document.getElementById("expire").addEventListener("click", () => {
      state.scenario = "session";
      FX.setScenario("session");
      ctxScenario.value = "session";
      fail({ code: "SESSION_EXPIRED", detail: "GET /v1/me → 401" }, render);
    });
  }

  /* ---------------- router ---------------- */
  async function render() {
    state.renderId += 1;
    renderChrome();
    const { parts, path } = route();
    try {
      if (parts.length === 0 || parts[0] === "overview") return await vOverview();
      if (parts[0] === "loans" && parts[1] === "new") return await vNewLoan();
      if (parts[0] === "loans" && parts.length >= 2) {
        state.scenario = FX.scenario();
        return await vLoan(parts[1], "/" + parts.join("/"));
      }
      if (parts[0] === "loans") return await vLoans();
      if (parts[0] === "settings") return vSettings();
      return await vOverview();
    } catch (err) {
      if (err && err.code === "SESSION_EXPIRED") {
        view.innerHTML = `<div class="card"><div class="card-b">
          ${U.stateBlock({ title: "Session expired", body: "Your session ended. Nothing was submitted. Sign in again to continue; your unsaved draft stays in this tab.", tone: "error", actions: `<button class="btn primary" id="reauth">Sign in again</button>` })}
        </div></div>`;
        document.getElementById("reauth").addEventListener("click", () => {
          state.scenario = "normal"; FX.setScenario("normal"); ctxScenario.value = "normal"; render();
        });
        return;
      }
      fail(err, render);
    }
  }

  ctxRole.addEventListener("change", () => {
    state.role = ctxRole.value;
    FX.setRole(state.role);
    U.toast("Viewing as " + state.role.replace("_", " ") + ".");
    render();
  });
  ctxScenario.addEventListener("change", () => {
    state.scenario = ctxScenario.value;
    FX.setScenario(state.scenario);
    render();
  });
  window.addEventListener("hashchange", render);

  FX.setRole("closer");
  render();
})();
