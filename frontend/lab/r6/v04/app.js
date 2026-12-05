/* V04 · Closing Dossier workspace.
 *
 * Hash-routed application over the fixture adapter in fixtures.js. Every screen
 * states what happened, why, and what the operator can do next; every write that
 * can fail is wired to the documented error shapes.
 */

import { createAdapter, money, ROLES, SCENARIOS } from "./fixtures.js";
import {
  el, frag, toast, openDialog, closeDialog, confirmDialog, skeleton, errorPanel,
  readinessBadge, releaseChip, wireTabs, escapeHtml,
} from "./ui.js";

const adapter = createAdapter();
const state = { me: null, role: "closer", scenario: "normal", token: 0, upload: null };
const app = document.getElementById("view");
const roleSelect = document.getElementById("role-select");
const scenarioSelect = document.getElementById("scenario-select");
const whoLabel = document.getElementById("who");

/* ---------------- routing ---------------- */

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [pathPart, queryPart] = raw.split("?");
  return { parts: pathPart.split("/").filter(Boolean), query: new URLSearchParams(queryPart || "") };
}

const ROUTES = [
  { id: "overview", label: "Overview", index: "01" },
  { id: "loans", label: "Loan portfolio", index: "02" },
  { id: "loans/new", label: "New loan", index: "03" },
  { id: "settings", label: "Organisation", index: "04" },
];

const LOAN_TABS = [
  ["", "Case sheet"],
  ["evidence", "Evidence"],
  ["findings", "Findings"],
  ["upload", "Disclosure intake"],
  ["tasks", "Counterparty"],
  ["proposal", "Correction"],
  ["approval", "Approval"],
  ["audit", "Audit"],
  ["agent", "Agent run"],
];

function navMarkup(parts) {
  const current = parts.join("/") || "overview";
  const isLoan = parts[0] === "loans" && parts[1] && parts[1] !== "new";
  return `<span class="label">Dossier index</span>
    ${ROUTES.map((route) => `<a class="tab ${current === route.id ? "active" : ""}" href="#/${route.id}" ${current === route.id ? 'aria-current="page"' : ""}><span class="idx">${route.index}</span>${route.label}</a>`).join("")}
    <div class="divider"></div>
    <span class="label">Case ${isLoan ? escapeHtml(parts[1].replace("loan_", "Nº ")) : ""}</span>
    ${LOAN_TABS.map(([slug, label]) => {
      if (!isLoan) return "";
      const active = (parts[2] || "") === slug;
      return `<a class="tab ${active ? "active" : ""}" href="#/loans/${parts[1]}${slug ? "/" + slug : ""}" ${active ? 'aria-current="page"' : ""}><span class="idx">·</span>${label}</a>`;
    }).join("")}
    ${isLoan ? "" : '<p class="small muted" style="padding:10px 8px 0">Open a loan to see its evidence, findings, approval and audit tabs.</p>'}`;
}

/* ---------------- shell ---------------- */

async function render() {
  const { parts, query } = parseRoute();
  const token = ++state.token;
  document.getElementById("tab-index").innerHTML = navMarkup(parts);
  app.innerHTML = skeleton(4);
  try {
    const me = await adapter.getMe();
    if (token !== state.token) return;
    state.me = me;
    whoLabel.textContent = `${me.display_name} · ${me.role.replace("_", " ")}`;
    const view = await route(parts, query);
    if (token !== state.token) return;
    app.replaceChildren(frag(view.html));
    wireTabs(app);
    if (view.after) view.after(app);
    announce(`${parts.join("/") || "overview"} loaded`);
  } catch (error) {
    if (token !== state.token) return;
    app.innerHTML = errorPanel(error, { retry: true, signIn: true });
    const retry = app.querySelector('[data-action="retry"]');
    if (retry) retry.addEventListener("click", render);
    const signIn = app.querySelector('[data-action="sign-in"]');
    if (signIn) signIn.addEventListener("click", reauth);
  }
}

function announce(text) {
  let region = document.getElementById("route-status");
  if (!region) {
    region = el("div", { id: "route-status", class: "visually-hidden", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  region.textContent = text;
}

async function reauth() {
  await adapter.signIn();
  scenarioSelect.value = adapter.getScenario() === "expired" ? "normal" : adapter.getScenario();
  adapter.setScenario(scenarioSelect.value);
  toast("Session restored. Nothing was written while it was expired.", "ok");
  render();
}

async function route(parts, query) {
  if (!parts.length) return viewOverview();
  if (parts[0] === "loans") {
    if (parts[1] === "new") return viewNewLoan();
    if (parts[1]) return viewLoan(parts[1], parts[2] || "", query);
    return viewPortfolio(query);
  }
  if (parts[0] === "settings") return viewSettings();
  return viewOverview();
}

/* ---------------- shared fragments ---------------- */

function pageHead(title, { crumbs = [], actions = "", sub = "" } = {}) {
  return `<header class="page-head">
    <div>
      ${crumbs.length ? `<div class="crumbs">${crumbs.map(([label, href], index) => `${index ? " / " : ""}${href ? `<a href="${href}">${label}</a>` : label}`).join("")}</div>` : ""}
      <h1>${title}</h1>
      ${sub ? `<p class="muted" style="margin:6px 0 0">${sub}</p>` : ""}
    </div>
    <div class="row tight">${releaseChip()}${actions}</div>
  </header>`;
}

function notice(kind, title, body, next = "") {
  return `<div class="notice ${kind}">
    <strong>${title}</strong>
    <p>${body}</p>
    ${next ? `<p class="next">${next}</p>` : ""}
  </div>`;
}

function loanCrumbs(loan) {
  return [["Portfolio", "#/loans"], [loan.external_ref, `#/loans/${loan.id}`]];
}

function loanTabs(loan, active) {
  return `<nav class="pill-tabs" aria-label="Case sections">
    ${LOAN_TABS.map(([slug, label]) => `<button type="button" role="tab" aria-selected="${active === slug}" data-goto="#/loans/${loan.id}${slug ? "/" + slug : ""}">${label}</button>`).join("")}
  </nav>`;
}

function wireLoanTabs(scope) {
  scope.querySelectorAll("[data-goto]").forEach((button) => {
    button.addEventListener("click", () => { location.hash = button.dataset.goto; });
  });
}

/* ---------------- overview ---------------- */

async function viewOverview() {
  const data = await adapter.getDashboard();
  const empty = data.counts.loans === 0;
  const metric = (label, value, note) => `<div class="metric"><div class="k">${label}</div><div class="v">${value}</div><div class="n">${note}</div></div>`;
  return {
    html: `
      ${pageHead("Closing desk", { crumbs: [["Workspace", "#/overview"]], sub: `${escapeHtml(data.org.name)} · ${data.counts.loans} case${data.counts.loans === 1 ? "" : "s"} held` })}
      ${empty ? notice("warn", "This organisation holds no cases yet", "The workspace is real but empty: no Loan Estimate, disclosure or finding exists to show. Nothing is pre-filled for you.", "Create the first synthetic loan to start the closing record.") : ""}
      <div class="metrics" style="margin-bottom:24px">
        ${metric("Cases", String(data.counts.loans), "all states")}
        ${metric("Blocked", String(data.counts.blocked), "release not allowed")}
        ${metric("Findings", String(data.counts.findings), "open reconciliation items")}
        ${metric("Ready", String(data.counts.ready), "awaiting external review")}
      </div>
      <div class="sheet">
        <div class="row spread" style="margin-bottom:12px">
          <h2 style="font-size:var(--step-2)">Queue</h2>
          <a class="link small" href="#/loans">Open the portfolio</a>
        </div>
        ${empty ? `<div class="empty-state"><h3>No cases in the queue</h3><p>Every count above is a real zero, not a placeholder. Create a loan to begin.</p><a class="btn" href="#/loans/new">Create a synthetic loan</a></div>` : `
        <table class="ledger">
          <thead><tr><th>Case</th><th>Borrower</th><th class="num">Amount</th><th class="num">Net finding</th><th>Readiness</th></tr></thead>
          <tbody>
            ${data.queue.map((loan) => `<tr>
              <td><a class="link" href="#/loans/${loan.id}">${loan.external_ref}</a></td>
              <td>${escapeHtml(loan.borrower)}</td>
              <td class="num">${money(loan.amount_cents)}</td>
              <td class="num delta ${loan.net_delta_cents < 0 ? "neg" : ""}">${loan.net_delta_cents ? money(loan.net_delta_cents, { sign: true }) : "—"}</td>
              <td>${readinessBadge(loan.readiness)}</td>
            </tr>`).join("")}
          </tbody>
        </table>`}
      </div>
      <div class="sheet" style="margin-top:16px">
        <h2 style="font-size:var(--step-2);margin-bottom:12px">Recent audit events</h2>
        ${data.events.length ? `<ul class="timeline">
          ${data.events.map((event) => `<li>
            <span class="ts">${event.at.replace("T", " ").replace("Z", " UTC")}</span>
            <span class="rail" aria-hidden="true"></span>
            <span><span class="what">${escapeHtml(event.action)} · ${escapeHtml(event.loan_ref)}</span><br><span class="who">${escapeHtml(event.actor)} · ${escapeHtml(event.detail)}</span></span>
          </li>`).join("")}
        </ul>` : `<p class="muted">No events yet. The first write will appear here with its receipt.</p>`}
      </div>`,
  };
}

/* ---------------- portfolio ---------------- */

async function viewPortfolio(query) {
  const q = query.get("q") || "";
  const readiness = query.get("readiness") || "ALL";
  const sort = query.get("sort") || "updated";
  const cursor = Number(query.get("cursor") || 0);
  const page = await adapter.listLoans({ q, readiness, sort, cursor, limit: 3 });
  const canCreate = state.me.role === "closer";
  return {
    html: `
      ${pageHead("Loan portfolio", {
        crumbs: [["Workspace", "#/overview"], ["Portfolio", "#/loans"]],
        actions: canCreate ? '<a class="btn" href="#/loans/new">New loan</a>' : "",
        sub: `${page.total} case${page.total === 1 ? "" : "s"} match this view`,
      })}
      <form class="toolbar" data-form="search" role="search">
        <div class="field grow">
          <label for="q">Search case reference, borrower or id</label>
          <input class="input" id="q" name="q" value="${escapeHtml(q)}" placeholder="SYN-2026-0142" autocomplete="off">
        </div>
        <div class="field">
          <label for="readiness">Readiness</label>
          <select class="select" id="readiness" name="readiness">
            ${["ALL", "BLOCKED", "IN_REVIEW", "INCOMPLETE", "READY_FOR_EXTERNAL_REVIEW"].map((value) => `<option value="${value}" ${value === readiness ? "selected" : ""}>${value === "ALL" ? "All states" : value.replaceAll("_", " ").toLowerCase()}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="sort">Sort</label>
          <select class="select" id="sort" name="sort">
            <option value="updated" ${sort === "updated" ? "selected" : ""}>Recently updated</option>
            <option value="amount" ${sort === "amount" ? "selected" : ""}>Amount, largest first</option>
            <option value="borrower" ${sort === "borrower" ? "selected" : ""}>Borrower A–Z</option>
          </select>
        </div>
        <button class="btn" type="submit">Apply</button>
        ${q || readiness !== "ALL" ? `<a class="btn ghost" href="#/loans">Clear</a>` : ""}
      </form>
      ${page.items.length === 0 ? `<div class="empty-state">
          <h3>${q || readiness !== "ALL" ? "No case matches this filter" : "No cases yet"}</h3>
          <p>${q || readiness !== "ALL" ? "Search is literal across case reference, borrower label and id. Nothing was hidden from you — the filter simply excludes every held case." : "This organisation holds no loans. The backend starts every workspace empty; there are no demonstration cases to fall back on."}</p>
          ${q || readiness !== "ALL" ? '<a class="btn ghost" href="#/loans">Clear the filter</a>' : canCreate ? '<a class="btn" href="#/loans/new">Create the first loan</a>' : '<p class="small muted">Ask a closer to create the first loan.</p>'}
        </div>` : `
      <div class="sheet flush">
        <table class="ledger">
          <caption>${page.total} held case${page.total === 1 ? "" : "s"}</caption>
          <thead><tr><th>Case</th><th>Borrower</th><th class="num">Amount</th><th>Version</th><th class="num">Net finding</th><th>Readiness</th></tr></thead>
          <tbody>
            ${page.items.map((loan) => `<tr>
              <td><a class="link" href="#/loans/${loan.id}">${loan.external_ref}</a><br><span class="mono muted">${loan.id}</span></td>
              <td>${escapeHtml(loan.borrower)}</td>
              <td class="num">${money(loan.amount_cents)}</td>
              <td class="num">v${loan.version}</td>
              <td class="num delta ${loan.net_delta_cents < 0 ? "neg" : ""}">${loan.net_delta_cents ? money(loan.net_delta_cents, { sign: true }) : "—"}</td>
              <td>${readinessBadge(loan.readiness)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
      <div class="row spread" style="margin-top:16px">
        <span class="small muted">Showing ${cursor + 1}–${cursor + page.items.length} of ${page.total}</span>
        <div class="row tight">
          ${cursor > 0 ? `<a class="btn ghost sm" href="#/loans?${new URLSearchParams({ q, readiness, sort, cursor: String(Math.max(0, cursor - 3)) })}">Previous</a>` : ""}
          ${page.next_cursor !== null ? `<a class="btn ghost sm" href="#/loans?${new URLSearchParams({ q, readiness, sort, cursor: String(page.next_cursor) })}">Next</a>` : ""}
        </div>
      </div>`}`,
    after(scope) {
      const form = scope.querySelector('[data-form="search"]');
      if (form) form.addEventListener("submit", (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const params = new URLSearchParams();
        for (const [key, value] of data.entries()) if (value && value !== "ALL") params.set(key, value);
        location.hash = `#/loans${params.toString() ? "?" + params : ""}`;
      });
    },
  };
}

/* ---------------- new loan ---------------- */

async function viewNewLoan() {
  const allowed = state.me.role === "closer";
  if (!allowed) {
    return {
      html: `${pageHead("New loan", { crumbs: loanCrumbs({ external_ref: "Portfolio", id: "" }).slice(0, 1) })}
        ${notice("seal", "Only a closer may create a loan", `You are acting as ${state.me.role.replace("_", " ")}. Loan creation writes the first version of the closing record, so it is limited to the closer role.`, "Switch the acting role to Closer to continue, or ask the organisation owner to grant it.")}`,
    };
  }
  return {
    html: `
      ${pageHead("New loan", { crumbs: [["Portfolio", "#/loans"], ["New", "#/loans/new"]], sub: "Synthetic case only. External reference must start with SYN-." })}
      <form class="sheet" data-form="create" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="external_ref">External reference</label>
            <input class="input" id="external_ref" name="external_ref" value="SYN-2026-" autocomplete="off" aria-describedby="ref-hint">
            <span class="hint" id="ref-hint">Must begin with SYN- so the workspace never confuses a synthetic case with a real one.</span>
          </div>
          <div class="field">
            <label for="borrower">Borrower label</label>
            <input class="input" id="borrower" name="borrower" placeholder="A. Okafor" autocomplete="off">
          </div>
          <div class="field">
            <label for="amount">Loan amount (USD)</label>
            <input class="input" id="amount" name="amount" inputmode="decimal" placeholder="412000.00" autocomplete="off">
          </div>
          <div class="field">
            <label for="rate">Note rate (%)</label>
            <input class="input" id="rate" name="rate" inputmode="decimal" placeholder="6.25" autocomplete="off">
          </div>
          <div class="field full">
            <label for="purpose">Purpose</label>
            <select class="select" id="purpose" name="purpose"><option value="purchase">Purchase</option><option value="refinance">Refinance</option></select>
          </div>
        </div>
        <div id="form-errors" aria-live="assertive"></div>
        <div class="hairline" style="margin:20px 0"></div>
        <p class="small muted">Writes carry an <code>Idempotency-Key</code>. A repeated submit returns the original receipt instead of creating a second case.</p>
        <div class="row" style="margin-top:16px">
          <button class="btn" type="submit">Create loan</button>
          <a class="btn ghost" href="#/loans">Cancel</a>
        </div>
      </form>`,
    after(scope) {
      const form = scope.querySelector('[data-form="create"]');
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const body = {
          external_ref: String(data.get("external_ref") || "").trim(),
          borrower: String(data.get("borrower") || "").trim(),
          amount_cents: Math.round(Number(data.get("amount") || 0) * 100),
          rate: Number(data.get("rate") || 0),
          purpose: data.get("purpose"),
          idempotency_key: `fixture-${Date.now()}`,
        };
        const box = scope.querySelector("#form-errors");
        box.innerHTML = "";
        form.querySelectorAll("[aria-invalid]").forEach((input) => input.removeAttribute("aria-invalid"));
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = "Creating…";
        try {
          const result = await adapter.createLoan(body);
          toast(`Loan ${result.loan.external_ref} created at version 1.`, "ok");
          location.hash = `#/loans/${result.loan.id}`;
        } catch (error) {
          submit.disabled = false;
          submit.textContent = "Create loan";
          if (error.code === "VALIDATION_FAILED" && error.fields) {
            box.innerHTML = `<div class="notice seal" role="alert"><strong>${escapeHtml(error.message)}</strong><p>${escapeHtml(error.detail)}</p>
              <ul class="small">${Object.entries(error.fields).map(([field, message]) => `<li><b>${escapeHtml(field)}</b>: ${escapeHtml(message)}</li>`).join("")}</ul></div>`;
            for (const field of Object.keys(error.fields)) {
              const input = form.querySelector(`[name="${field}"]`);
              if (input) input.setAttribute("aria-invalid", "true");
            }
          } else {
            box.innerHTML = errorPanel(error);
          }
        }
      });
    },
  };
}

/* ---------------- loan case sheet ---------------- */

async function viewLoan(id, section, query) {
  const loan = await adapter.getLoan(id);
  const sections = {
    "": caseSheet,
    evidence: evidenceView,
    findings: findingsView,
    upload: uploadView,
    tasks: tasksView,
    proposal: proposalView,
    approval: approvalView,
    audit: auditView,
    agent: agentView,
  };
  const view = sections[section];
  if (!view) {
    return { html: errorPanel({ status: 404, code: "SCREEN_NOT_FOUND", message: `No case screen named “${section}”.`, detail: "Use the case tabs to move between evidence, findings, approval and audit." }) };
  }
  const body = await view(loan, query);
  return {
    html: `${pageHead(loan.external_ref, { crumbs: loanCrumbs(loan), sub: `${escapeHtml(loan.borrower)} · ${money(loan.amount_cents)} · ${loan.terms.rate}% · version ${loan.version}` })}
      ${loanTabs(loan, section)}
      ${body.html}`,
    after(scope) {
      wireLoanTabs(scope);
      if (body.after) body.after(scope);
    },
  };
}

function caseSheet(loan) {
  const missing = !loan.cd.received;
  return {
    html: `
      ${missing ? notice("warn", "No Closing Disclosure held", "Only the Loan Estimate exists, so there is nothing to reconcile and no finding is possible. The case is incomplete rather than clean.", `<a class="link" href="#/loans/${loan.id}/upload">Record the disclosure</a>`) : ""}
      <div class="sheet">
        <h2 style="font-size:var(--step-2);margin-bottom:16px">Terms and state</h2>
        <dl class="kv">
          <dt>External reference</dt><dd class="mono">${loan.external_ref}</dd>
          <dt>Loan amount</dt><dd class="amount">${money(loan.amount_cents)}</dd>
          <dt>Note rate</dt><dd>${loan.terms.rate}% · ${loan.terms.term_months / 12} years · ${loan.terms.purpose}</dd>
          <dt>Readiness</dt><dd>${readinessBadge(loan.readiness)} <span class="small muted">release_allowed: false</span></dd>
          <dt>State</dt><dd class="mono">${loan.state}</dd>
          <dt>Loan Estimate</dt><dd>${loan.le.received ? `${money(loan.le.total_cents)} · ${loan.le.source}` : "not received"}</dd>
          <dt>Closing Disclosure</dt><dd>${loan.cd.received ? `${money(loan.cd.total_cents)} · ${escapeHtml(loan.cd.filename)} · ${loan.cd.status}` : "not received"}</dd>
        </dl>
      </div>
      <div class="sheet" style="margin-top:16px">
        <h2 style="font-size:var(--step-2);margin-bottom:12px">Versions</h2>
        <div class="versions">
          ${loan.versions.map((version) => `<div class="version">
            <span class="v">v${version.version}</span>
            <span class="t">${escapeHtml(version.label)}<br><span class="small muted">${version.at.replace("T", " ").replace("Z", "")} · ${escapeHtml(version.by)}</span></span>
            <span class="badge ${version.state === "HELD" ? "seal" : version.state === "REVIEW_READY" ? "warn" : version.state === "APPROVED_FOR_EXTERNAL_REVIEW" ? "ok" : ""}">${version.state.replaceAll("_", " ")}</span>
          </div>`).join("")}
        </div>
      </div>
      <div class="sheet" style="margin-top:16px">
        <h2 style="font-size:var(--step-2);margin-bottom:12px">Reconciliation</h2>
        ${loan.findings.length ? ledger(loan) : `<p class="muted">${loan.cd.received ? "No finding on this case. The disclosure matches the estimate line for line." : "Nothing to compare until a disclosure is held."}</p>`}
      </div>`,
  };
}

function ledger(loan) {
  const rows = loan.findings.map((finding) => `<tr>
      <td>${escapeHtml(finding.label)}<br><span class="mono muted">${finding.rule}</span></td>
      <td class="num">${money(finding.le_cents)}</td>
      <td class="num">${money(finding.cd_cents)}</td>
      <td class="num delta ${finding.delta_cents < 0 ? "neg" : "pos"}">${money(finding.delta_cents, { sign: true })}</td>
    </tr>`).join("");
  return `<table class="ledger">
    <caption>Loan Estimate against Closing Disclosure · integer cents</caption>
    <thead><tr><th>Line</th><th class="num">Loan Estimate</th><th class="num">Disclosure</th><th class="num">Delta</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr class="total"><td>Net</td><td class="num"></td><td class="num"></td><td class="num">${money(loan.net_delta_cents, { sign: true })}</td></tr></tfoot>
  </table>`;
}

/* ---------------- evidence ---------------- */

async function evidenceView(loan) {
  if (!loan.documents.length) {
    return {
      html: notice("warn", "No evidence held", "The case has no Loan Estimate or Closing Disclosure artefact, so every field is unsupported.", `<a class="link" href="#/loans/${loan.id}/upload">Upload a disclosure</a>`),
    };
  }
  return {
    html: `<div class="evidence-list">
      ${loan.documents.map((doc) => `<details class="evidence" ${doc.id.endsWith("cd") ? "open" : ""}>
        <summary>
          <span><b>${escapeHtml(doc.filename)}</b><br><span class="small muted">${doc.kind.replaceAll("_", " ")} · ${doc.pages || 0} pages · ${(doc.bytes / 1024).toFixed(1)} kB</span></span>
          <span class="badge ${doc.status === "PARSED" ? "ok" : doc.status === "FAILED" ? "seal" : "warn"}">${doc.status}</span>
        </summary>
        <div class="body">
          ${doc.failure ? `<div class="notice seal"><strong>Processing failed · ${doc.failure.code}</strong><p>${escapeHtml(doc.failure.detail)}</p></div>` : ""}
          ${doc.evidence.length ? `<p class="small muted">Extracted evidence, each field tied to a page and a literal quote. Expand a field to see what the parser actually read.</p>
          ${doc.evidence.map((item) => `<details class="evidence" style="margin-top:8px">
            <summary><span class="mono">${item.field}</span><span class="amount">${item.value}</span></summary>
            <div class="body"><p class="small muted">Page ${item.page} · confidence ${Math.round(item.confidence * 100)}%</p><pre class="quote">${escapeHtml(item.quote)}</pre></div>
          </details>`).join("")}` : `<p class="muted">${doc.status === "PARSING" ? "The parser is still running. Fields appear only after the job returns a receipt; nothing is guessed." : "No fields were extracted from this artefact."}</p>`}
        </div>
      </details>`).join("")}
    </div>`,
  };
}

/* ---------------- findings ---------------- */

async function findingsView(loan) {
  if (!loan.cd.received) {
    return { html: notice("warn", "Findings need a disclosure", "A Loan Estimate alone cannot be reconciled: the comparison is estimate against disclosure.", `<a class="link" href="#/loans/${loan.id}/upload">Record the disclosure</a>`) };
  }
  if (!loan.findings.length) {
    return { html: notice("ok", "No open finding", "The disclosure matches the estimate on every compared line. A clean result is still not a release: release_allowed remains false pending independent approval.", `<a class="link" href="#/loans/${loan.id}/audit">Read the audit receipt</a>`) };
  }
  return {
    html: `
      ${notice("seal", `${loan.findings.length} finding${loan.findings.length === 1 ? "" : "s"} · net ${money(loan.net_delta_cents, { sign: true })}`, "The comparison is deterministic: the same estimate and disclosure always produce this result, with no model in the path.", "A correction proposal must be drafted, then approved by a different person.")}
      <div class="sheet" style="margin-top:16px">${ledger(loan)}</div>
      ${loan.findings.map((finding) => `<div class="sheet" style="margin-top:16px">
        <div class="row spread"><h3 style="font-size:var(--step-1)">${escapeHtml(finding.label)}</h3><span class="badge seal">${finding.rule}</span></div>
        <p style="margin-top:10px">${escapeHtml(finding.note)}</p>
        <dl class="kv" style="margin-top:12px">
          <dt>Estimate</dt><dd class="amount">${money(finding.le_cents)}</dd>
          <dt>Disclosure</dt><dd class="amount">${money(finding.cd_cents)}</dd>
          <dt>Delta</dt><dd class="amount">${money(finding.delta_cents, { sign: true })}</dd>
          <dt>Material</dt><dd>${finding.material ? "yes — blocks readiness" : "no"}</dd>
        </dl>
      </div>`).join("")}`,
  };
}

/* ---------------- upload ---------------- */

async function uploadView(loan) {
  if (!loan.le.received) {
    return { html: notice("seal", "A Loan Estimate must come first", "The workspace refuses a Closing Disclosure without an estimate, because there would be nothing to compare it to. This is a 409 from the contract, not a screen rule.", "Record the structured Loan Estimate for this case, then return here.") };
  }
  return {
    html: `
      ${loan.cd.received ? notice("ok", "A disclosure is already held", `${escapeHtml(loan.cd.filename)} parsed at ${loan.cd.status}. Uploading again creates a new artefact and moves the case to a new version; the previous evidence is kept.`) : ""}
      <form class="sheet" data-form="upload">
        <h2 style="font-size:var(--step-2)">Closing Disclosure intake</h2>
        <p class="muted">Supported here: the restricted synthetic PDF layout and the structured JSON disclosure. A file named <code>corrupt.pdf</code> deliberately demonstrates the processing-failure state.</p>
        <div class="upload-zone" style="margin:16px 0">
          <label for="file" class="mono" style="display:block;margin-bottom:8px">Choose a disclosure file</label>
          <input id="file" name="file" type="file" accept=".pdf,.json,application/pdf,application/json">
          <p class="small muted" style="margin:10px 0 0">Nothing leaves this computer. The adapter reads the file name only.</p>
        </div>
        <div class="progress" aria-hidden="true"><i id="upload-progress"></i></div>
        <p class="small muted" id="upload-status" role="status" aria-live="polite" style="margin-top:8px">Waiting for a file.</p>
        <div id="upload-result" style="margin-top:12px"></div>
        <div class="row" style="margin-top:16px">
          <button class="btn" type="submit">Upload and parse</button>
          <a class="btn ghost" href="#/loans/${loan.id}/evidence">Open evidence</a>
        </div>
      </form>`,
    after(scope) {
      const form = scope.querySelector('[data-form="upload"]');
      const bar = scope.querySelector("#upload-progress");
      const status = scope.querySelector("#upload-status");
      const result = scope.querySelector("#upload-result");
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const input = form.querySelector("#file");
        const file = input.files && input.files[0];
        if (!file) {
          status.textContent = "Choose a file first.";
          input.focus();
          return;
        }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        result.innerHTML = "";
        status.textContent = "Uploading…";
        let value = 0;
        const timer = setInterval(() => {
          value = Math.min(92, value + 12 + Math.random() * 10);
          bar.style.width = `${value}%`;
        }, 120);
        try {
          const response = await adapter.uploadClosingDisclosure(loan.id, { name: file.name, bytes: file.size });
          clearInterval(timer);
          bar.style.width = "100%";
          if (response.job.status === "FAILED") {
            status.textContent = "Processing failed.";
            result.innerHTML = `<div class="notice seal" role="alert"><strong>${escapeHtml(response.job.message)} · ${response.job.code}</strong>
              <p>${escapeHtml(response.job.detail)}</p>
              <p class="next">Try a supported synthetic PDF or the structured JSON disclosure. The loan was not changed by the failed job.</p></div>`;
          } else {
            status.textContent = "Parsed.";
            result.innerHTML = `<div class="notice ok"><strong>${escapeHtml(response.job.filename)} parsed</strong><p>${response.job.pages} pages read. The case moved to a new version; the estimate and disclosure are now comparable.</p>
              <p class="next"><a class="link" href="#/loans/${loan.id}/evidence">Inspect the extracted evidence</a></p></div>`;
            toast("Disclosure parsed and recorded against the case.", "ok");
          }
        } catch (error) {
          clearInterval(timer);
          bar.style.width = "0%";
          status.textContent = "Upload rejected.";
          result.innerHTML = errorPanel(error);
        } finally {
          submit.disabled = false;
        }
      });
    },
  };
}

/* ---------------- tasks ---------------- */

async function tasksView(loan) {
  const role = state.me.role;
  const canRequest = role === "closer";
  const canSubmit = role === "insurance_peer";
  const open = loan.tasks.filter((task) => task.status === "OPEN");
  return {
    html: `
      ${loan.tasks.length ? `<div class="sheet flush"><table class="ledger">
        <caption>Counterparty evidence requests</caption>
        <thead><tr><th>Field</th><th>Assignee</th><th>Status</th><th>Due</th><th></th></tr></thead>
        <tbody>${loan.tasks.map((task) => `<tr>
          <td>${escapeHtml(task.field)}<br><span class="small muted">requested ${task.requested_at.slice(0, 10)}</span></td>
          <td class="mono">${escapeHtml(task.assignee)}</td>
          <td>${task.status === "SUBMITTED" ? '<span class="badge ok">Submitted</span>' : '<span class="badge warn">Open</span>'}${task.submission ? `<br><span class="small muted">${escapeHtml(task.submission.amount)} · ${escapeHtml(task.submission.note)}</span>` : ""}</td>
          <td class="mono">${task.due}</td>
          <td>${canSubmit && task.status === "OPEN" ? `<button class="btn sm" type="button" data-submit="${task.id}">Submit evidence</button>` : ""}</td>
        </tr>`).join("")}</tbody>
      </table></div>` : notice("warn", "No counterparty request", "The closer can request a specific field from a named counterparty; the counterparty submits with their own credential, and the submission is recorded in the audit chain.", "")}
      ${canRequest ? `<form class="sheet" style="margin-top:16px" data-form="task">
        <h2 style="font-size:var(--step-2)">Request counterparty evidence</h2>
        <div class="form-grid" style="margin-top:12px">
          <div class="field"><label for="field">Field to evidence</label><input class="input" id="field" name="field" placeholder="escrow.cure_disbursement"></div>
          <div class="field"><label for="assignee">Named assignee</label><select class="select" id="assignee" name="assignee">${Object.entries(ROLES).filter(([, value]) => value.role === "insurance_peer").map(([key]) => `<option value="${key}">insurance-person · P. Sandoval</option>`).join("")}</select></div>
          <div class="field"><label for="due">Due</label><input class="input" id="due" name="due" type="date" value="2026-12-12"></div>
          <div class="field" style="align-self:end"><button class="btn" type="submit">Send request</button></div>
        </div>
        <div id="task-error" aria-live="assertive"></div>
      </form>` : `<div class="notice" style="margin-top:16px"><strong>Requesting is limited to the closer role</strong><p>You are acting as ${escapeHtml(role.replace("_", " "))}. Counterparty requests create an obligation for another organisation, so they are not available from this seat.</p></div>`}`,
    after(scope) {
      const form = scope.querySelector('[data-form="task"]');
      if (form) form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const data = new FormData(form);
        try {
          await adapter.requestTask(loan.id, { field: data.get("field") || "escrow.cure_disbursement", assignee: "insurance-person", due: data.get("due") });
          toast("Evidence request recorded in the audit chain.", "ok");
          render();
        } catch (error) {
          form.querySelector("#task-error").innerHTML = errorPanel(error);
        }
      });
      scope.querySelectorAll("[data-submit]").forEach((button) => button.addEventListener("click", () => {
        const body = el("div");
        body.innerHTML = `<div class="field"><label for="amount">Evidenced amount</label><input class="input" id="amount" value="$615.00"></div>
          <div class="field" style="margin-top:12px"><label for="note">Note</label><textarea class="textarea" id="note">Cure disbursement confirmed against the binder.</textarea></div>
          <p class="small muted" style="margin-top:10px">Submitting as ${escapeHtml(state.me.display_name)} (counterparty). The submission cannot be edited after it is recorded; a correction is a new submission.</p>`;
        openDialog({
          title: "Submit counterparty evidence",
          body,
          actions: [
            { label: "Cancel", kind: "ghost" },
            { label: "Submit", onSelect: async () => {
              const amount = body.querySelector("#amount").value;
              const note = body.querySelector("#note").value;
              try {
                await adapter.submitTask(button.dataset.submit, { amount, note });
                toast("Submission recorded.", "ok");
                render();
              } catch (error) {
                toast(error.message, "seal");
              }
            } },
          ],
        });
      }));
    },
  };
}

/* ---------------- proposal ---------------- */

async function proposalView(loan) {
  const pending = loan.proposals.find((proposal) => proposal.status === "AWAITING_DECISION");
  const canPropose = state.me.role === "closer";
  const stale = pending && pending.version < loan.version;
  return {
    html: `
      ${pending ? `<div class="sheet">
        <div class="row spread"><h2 style="font-size:var(--step-2)">Proposal ${escapeHtml(pending.id)}</h2><span class="badge ${pending.status === "APPROVED" ? "ok" : "warn"}">${pending.status.replaceAll("_", " ")}</span></div>
        <p class="muted" style="margin-top:8px">Written against version ${pending.version}. ${stale ? "The loan has since moved on, so this proposal is stale and cannot be approved." : "The loan has not moved since."}</p>
        <dl class="kv" style="margin-top:12px">
          <dt>Intent hash</dt><dd class="hash">${escapeHtml(pending.intent_hash)}</dd>
          <dt>Proposed by</dt><dd class="mono">${escapeHtml(pending.proposed_by)}</dd>
          <dt>Adjustments</dt><dd>${pending.adjustments.length ? pending.adjustments.map((item) => `${escapeHtml(item.field)}: ${money(item.from_cents)} → ${money(item.to_cents)}`).join("<br>") : "none"}</dd>
        </dl>
        ${stale ? notice("seal", "Stale proposal", "A decision binds to a version and an intent hash. Because the loan is now version " + loan.version + ", approving this would apply a correction nobody reviewed against the current figures.", "Rebase the correction below and create a new proposal.") : `<p class="small muted" style="margin-top:12px">The proposal is decided on the Approval tab by a person who is not the proposer.</p><a class="btn" href="#/loans/${loan.id}/approval">Go to approval</a>`}
      </div>` : ""}
      ${!loan.findings.length ? notice("ok", "Nothing to correct", "This case has no open finding. A proposal without a finding would be a no-op write, so the form is not offered.") : `
      <form class="sheet" data-form="proposal">
        <h2 style="font-size:var(--step-2)">Correction proposal</h2>
        <p class="muted">Every adjustment restores a line to what the estimate evidences. The preview runs the same deterministic comparison the backend will run; it is not a promise of approval.</p>
        <div class="form-grid" style="margin-top:12px">
          ${loan.findings.map((finding) => `<div class="field full">
            <label for="${finding.id}">${escapeHtml(finding.label)} <span class="mono muted">${finding.rule}</span></label>
            <div class="row tight">
              <input class="input" id="${finding.id}" name="${finding.id}" value="${(finding.le_cents / 100).toFixed(2)}" inputmode="decimal" aria-describedby="${finding.id}-hint">
              <span class="small muted">from ${money(finding.cd_cents)} to the estimate figure</span>
            </div>
            <span class="hint" id="${finding.id}-hint">${escapeHtml(finding.note)}</span>
          </div>`).join("")}
          <div class="field full"><label for="note">Reason for the correction</label><textarea class="textarea" id="note" name="note">Restore the held cure to the line that funds it and remove the displaced amount from the zero-tolerance bucket.</textarea></div>
        </div>
        <div id="proposal-error" aria-live="assertive"></div>
        <div class="row" style="margin-top:16px">
          <button class="btn ghost" type="button" data-action="preview">Preview evaluation</button>
          <button class="btn ghost" type="button" data-action="bump" title="Fixture control: another principal edits the case">Simulate a concurrent edit</button>
          ${canPropose ? '<button class="btn" type="submit">Create proposal</button>' : '<span class="badge warn">Proposing requires the closer role</span>'}
        </div>
        <div id="preview" style="margin-top:14px"></div>
      </form>`}`,
    after(scope) {
      const form = scope.querySelector('[data-form="proposal"]');
      if (!form) return;
      const preview = scope.querySelector("#preview");
      scope.querySelector('[data-action="bump"]').addEventListener("click", async () => {
        try {
          const { loan: moved } = await adapter.simulateConcurrentEdit(loan.id);
          preview.innerHTML = notice("seal", "Another closer edited this case", `The loan is now version ${moved.version}; this proposal still targets version ${loan.version}. Submitting now returns 409 rather than applying a correction nobody reviewed.`, "Reload the case and rebase the figures on the current version.");
          toast("Concurrent edit applied (fixture control).", "seal");
        } catch (error) {
          preview.innerHTML = errorPanel(error);
        }
      });
      scope.querySelector('[data-action="preview"]').addEventListener("click", async () => {
        preview.innerHTML = skeleton(2);
        try {
          const result = await adapter.getCorrectionPreview(loan.id);
          preview.innerHTML = `<div class="notice ok"><strong>Deterministic preview · version ${result.version}</strong>
            <p>${result.projected.map((line) => `${escapeHtml(line.field)}: ${money(line.from_cents)} → ${money(line.to_cents)}`).join("<br>")}</p>
            <p class="next">Intent hash ${escapeHtml(result.intent_hash)}. release_allowed stays false after any correction.</p></div>`;
        } catch (error) {
          preview.innerHTML = errorPanel(error);
        }
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const box = scope.querySelector("#proposal-error");
        box.innerHTML = "";
        const adjustments = loan.findings.map((finding) => ({
          field: finding.label,
          from_cents: finding.cd_cents,
          to_cents: Math.round(Number(form.querySelector(`[name="${finding.id}"]`).value || 0) * 100),
          reason: form.querySelector("#note").value,
        }));
        try {
          const result = await adapter.createProposal(loan.id, { expected_version: loan.version, adjustments });
          toast(`Proposal ${result.proposal.id} created at v${result.proposal.version}.`, "ok");
          location.hash = `#/loans/${loan.id}/approval`;
        } catch (error) {
          if (error.status === 409) {
            box.innerHTML = notice("seal", error.message, error.detail, "Reload the case, then rebase the correction on the current version. Your typed figures are still on screen.");
          } else if (error.status === 403) {
            box.innerHTML = errorPanel(error);
          } else {
            box.innerHTML = errorPanel(error);
          }
        }
      });
    },
  };
}

/* ---------------- approval ---------------- */

async function approvalView(loan) {
  if (state.me.role !== "approver") {
    return {
      html: notice("seal", "Independent approval is a different seat", `You are acting as ${escapeHtml(state.me.role.replace("_", " "))}. The proposer cannot approve their own correction; that control is enforced by the backend, not this screen.`, "Switch the acting role to Independent approver to review the decision.")
        + `<div class="row" style="margin-top:12px"><button class="btn" type="button" data-action="as-approver">Review as J. Mbeki</button><a class="btn ghost" href="#/loans/${loan.id}/audit">Read the audit chain</a></div>`,
    after(scope) {
      const button = scope.querySelector('[data-action="as-approver"]');
      if (button) button.addEventListener("click", () => {
        state.role = "approver";
        adapter.setRole("approver");
        roleSelect.value = "approver";
        render();
      });
    },
    };
  }
  const pending = loan.proposals.find((proposal) => proposal.status === "AWAITING_DECISION");
  const approved = loan.proposals.find((proposal) => proposal.status === "APPROVED");
  if (!pending) {
    return {
      html: approved
        ? `<div class="seal-block"><span class="eyebrow">Decision recorded</span><h2 style="font-size:var(--step-3)">Approved for external review</h2>
            <p class="small">${escapeHtml(approved.id)} · decided by ${escapeHtml(approved.decided_by || "")} · intent ${escapeHtml(approved.intent_hash)}</p>
            <p class="small"><b>release_allowed remains false.</b> Approval opens external review; it does not release funds or deliver documents.</p>
            <a class="btn ghost sm" href="#/loans/${loan.id}/audit">Read the audit chain</a></div>`
        : notice("warn", "No proposal is waiting", "Nothing can be approved until a closer drafts a correction against this version. Approval is a decision on a stored intent, never a free-form action.", `<a class="link" href="#/loans/${loan.id}/proposal">Open the correction editor</a>`),
    };
  }
  const stale = pending.version !== loan.version;
  return {
    html: `
      ${stale ? notice("seal", "Proposal is stale", `The proposal targets version ${pending.version}; the loan is version ${loan.version}. A decision now would bind to an intent nobody reviewed against the current figures.`, "Send it back for rebasing; do not approve.") : ""}
      <div class="sheet">
        <div class="row spread"><h2 style="font-size:var(--step-2)">Decision on ${escapeHtml(pending.id)}</h2><span class="badge warn">Awaiting decision</span></div>
        <dl class="kv" style="margin-top:14px">
          <dt>Proposed by</dt><dd class="mono">${escapeHtml(pending.proposed_by)}</dd>
          <dt>Version bound</dt><dd class="mono">v${pending.version}</dd>
          <dt>Intent hash</dt><dd class="hash">${escapeHtml(pending.intent_hash)}</dd>
          <dt>Adjustments</dt><dd>${pending.adjustments.map((item) => `${escapeHtml(item.field)}: ${money(item.from_cents)} → ${money(item.to_cents)}<br><span class="small muted">${escapeHtml(item.reason)}</span>`).join("<br>")}</dd>
        </dl>
        <p class="small muted" style="margin-top:14px">Approving records your principal id, the intent hash and the version in one receipt. It does not release funds; <code>release_allowed</code> stays false.</p>
        <div id="decision-error" aria-live="assertive"></div>
        <div class="row" style="margin-top:16px">
          <button class="btn brass" type="button" data-decision="APPROVE" ${stale ? "disabled" : ""}>Approve for external review</button>
          <button class="btn ghost" type="button" data-decision="REJECT">Reject and return</button>
          <a class="btn ghost" href="#/loans/${loan.id}/audit">Audit chain</a>
        </div>
      </div>`,
    after(scope) {
      scope.querySelectorAll("[data-decision]").forEach((button) => button.addEventListener("click", () => {
        const decision = button.dataset.decision;
        confirmDialog({
          title: decision === "APPROVE" ? "Approve this correction?" : "Reject this correction?",
          body: `<p class="small">You are deciding as <b>${escapeHtml(state.me.display_name)}</b>. The decision binds to ${escapeHtml(pending.intent_hash)} at version ${pending.version} and cannot be edited afterwards.</p>`,
          confirmLabel: decision === "APPROVE" ? "Record approval" : "Record rejection",
          kind: decision === "APPROVE" ? "brass" : "seal",
          onConfirm: async () => {
            try {
              const result = await adapter.decideProposal(pending.id, { version: pending.version, intent_hash: pending.intent_hash, decision });
              toast(result.proposal.status === "APPROVED" ? "Approval recorded. release_allowed remains false." : "Rejection recorded.", result.proposal.status === "APPROVED" ? "ok" : "seal");
              render();
            } catch (error) {
              const box = scope.querySelector("#decision-error");
              if (box) box.innerHTML = errorPanel(error);
              toast(error.message, "seal");
            }
          },
        });
      }));
    },
  };
}

/* ---------------- audit ---------------- */

async function auditView(loan) {
  const audit = await adapter.getAudit(loan.id);
  return {
    html: `
      ${notice("", "Append-only record", `${audit.events.length} events, each linked to its predecessor by digest. Verification recomputes the chain; it does not trust the display.`, "A broken chain means a receipt was rewritten, and the case cannot be relied on.")}
      <div class="sheet" style="margin-top:16px">
        <div class="row spread" style="margin-bottom:12px">
          <h2 style="font-size:var(--step-2)">Audit chain</h2>
          <div class="row tight">
            <button class="btn sm" type="button" data-action="verify">Verify chain</button>
            <button class="btn ghost sm" type="button" data-action="tamper">Simulate tampered receipt</button>
          </div>
        </div>
        <div id="verify-result" aria-live="polite"></div>
        <ul class="timeline" style="margin-top:16px">
          ${audit.events.map((event) => `<li>
            <span class="ts">${event.at.replace("T", " ").replace("Z", "")}</span>
            <span class="rail" aria-hidden="true"></span>
            <span><span class="what">${escapeHtml(event.action)}</span><br><span class="who">${escapeHtml(event.actor)} · ${escapeHtml(event.detail)}</span></span>
          </li>`).join("")}
        </ul>
        <p class="small muted" style="margin-top:14px">Head ${escapeHtml(audit.head)} · release_allowed false</p>
      </div>`,
    after(scope) {
      const result = scope.querySelector("#verify-result");
      scope.querySelector('[data-action="verify"]').addEventListener("click", async () => {
        result.innerHTML = "<p class=\"small muted\">Recomputing…</p>";
        try {
          const verify = await adapter.verifyAudit(loan.id);
          result.innerHTML = verify.valid
            ? `<div class="notice ok"><strong>Chain valid · ${verify.events} events</strong><p>${escapeHtml(verify.detail)}</p><p class="next">Head ${escapeHtml(verify.head)}</p></div>`
            : `<div class="notice seal"><strong>Chain broken at ${escapeHtml(verify.broken_at)}</strong><p>${escapeHtml(verify.detail)}</p><p class="next">Do not rely on this case until the organisation restores an intact receipt set.</p></div>`;
        } catch (error) {
          result.innerHTML = errorPanel(error);
        }
      });
      scope.querySelector('[data-action="tamper"]').addEventListener("click", () => {
        adapter.tamperAudit();
        toast("Fixture: one receipt digest was altered. Verify to see the chain fail.", "seal");
      });
    },
  };
}

/* ---------------- agent ---------------- */

async function agentView(loan) {
  const runs = loan.agent_runs || [];
  return {
    html: `
      ${notice("", "Bounded delegation", "A run receives only the capabilities granted here, can read this loan, and must return a receipt for every write. An unknown outcome is not a failure: it means the workspace cannot prove what happened, so you check before writing again.", "")}
      <form class="sheet" style="margin-top:16px" data-form="agent">
        <h2 style="font-size:var(--step-2)">Open an investigation run</h2>
        <div class="field" style="margin-top:12px">
          <label for="objective">Objective</label>
          <textarea class="textarea" id="objective" name="objective">Explain the Section B understatement, then request the missing cure evidence from the counterparty.</textarea>
        </div>
        <fieldset style="border:1px solid var(--rule);margin-top:14px;padding:12px">
          <legend class="mono small">Capabilities</legend>
          <label class="row tight" style="gap:8px"><input type="checkbox" name="cap" value="read_loan" checked> read_loan</label>
          <label class="row tight" style="gap:8px"><input type="checkbox" name="cap" value="read_evidence" checked> read_evidence</label>
          <label class="row tight" style="gap:8px"><input type="checkbox" name="cap" value="request_evidence" checked> request_evidence</label>
          <label class="row tight" style="gap:8px"><input type="checkbox" name="cap" value="propose_correction"> propose_correction</label>
        </fieldset>
        <div class="row" style="margin-top:14px"><button class="btn" type="submit">Start bounded run</button></div>
        <div id="run-panel" style="margin-top:16px" aria-live="polite"></div>
      </form>
      <div class="sheet" style="margin-top:16px">
        <h2 style="font-size:var(--step-2)">Runs on this case</h2>
        ${runs.length ? `<table class="ledger"><thead><tr><th>Run</th><th>Status</th><th>Steps</th><th>Capabilities</th></tr></thead><tbody>
          ${runs.map((run) => `<tr><td class="mono">${escapeHtml(run.id)}<br><span class="small muted">${escapeHtml(run.objective)}</span></td>
            <td><span class="badge ${run.status === "COMPLETED" ? "ok" : run.status === "INVOCATION_OUTCOME_UNKNOWN" ? "warn" : ""}">${run.status.replaceAll("_", " ")}</span></td>
            <td class="num">${run.steps}</td><td class="small">${run.capabilities.join(", ")}</td></tr>`).join("")}
        </tbody></table>` : `<p class="muted">No run has been opened on this case.</p>`}
      </div>`,
    after(scope) {
      const form = scope.querySelector('[data-form="agent"]');
      const panel = scope.querySelector("#run-panel");
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const capabilities = [...form.querySelectorAll('input[name="cap"]:checked')].map((input) => input.value);
        const objective = form.querySelector("#objective").value;
        if (!capabilities.length) {
          panel.innerHTML = notice("seal", "At least one capability is required", "A run with no capabilities cannot read or write anything, so it would spend budget for no receipt.", "Grant read_loan at minimum.");
          return;
        }
        panel.innerHTML = skeleton(2);
        try {
          const { run } = await adapter.startAgentRun(loan.id, { objective, capabilities });
          panel.innerHTML = runPanel(run, loan);
          wireRun(scope, run, loan);
        } catch (error) {
          panel.innerHTML = errorPanel(error);
        }
      });
      scope.querySelectorAll("[data-run]").forEach((button) => button.addEventListener("click", async () => {
        try {
          const { run } = await adapter.getAgentRun(loan.id, button.dataset.run);
          panel.innerHTML = runPanel(run, loan);
          wireRun(scope, run, loan);
        } catch (error) {
          panel.innerHTML = errorPanel(error);
        }
      }));
    },
  };
}

function runPanel(run, loan) {
  const status = run.status;
  if (status === "RUNNING") {
    return `<div class="notice"><strong>Run ${escapeHtml(run.id)} is running</strong><p>The workspace has accepted the delegation and is waiting for a completion receipt.</p>
      <p class="next"><button class="btn ghost sm" type="button" data-run="${run.id}">Check run status</button></p></div>`;
  }
  if (status === "INVOCATION_OUTCOME_UNKNOWN") {
    return `<div class="notice warn"><strong>Invocation outcome unknown · ${escapeHtml(run.id)}</strong>
      <p>${escapeHtml(run.detail)} The workspace cannot prove whether the run wrote anything.</p>
      <p class="next">Check the run and this loan's tasks, proposals and audit receipts before authorising another write. A completed replay returns the original receipt.</p>
      <p><button class="btn sm" type="button" data-run="${run.id}">Re-read the run</button>
      <a class="btn ghost sm" href="#/loans/${loan.id}/audit">Check audit first</a></p></div>`;
  }
  return `<div class="notice ok"><strong>Run ${escapeHtml(run.id)} completed · ${run.steps} steps</strong>
    <p>Receipt <span class="hash">${escapeHtml(run.receipt || "")}</span>. Capabilities used: ${run.capabilities.join(", ")}.</p>
    <p class="next">A replay with the same idempotency key returns this receipt rather than writing again.</p></div>`;
}

function wireRun(scope, run, loan) {
  const button = scope.querySelector(`[data-run="${run.id}"]`);
  if (!button) return;
  button.addEventListener("click", async () => {
    const panel = scope.querySelector("#run-panel");
    try {
      const response = await adapter.getAgentRun(loan.id, run.id);
      panel.innerHTML = runPanel(response.run, loan);
      wireRun(scope, response.run, loan);
    } catch (error) {
      panel.innerHTML = errorPanel(error);
    }
  });
}

/* ---------------- settings ---------------- */

async function viewSettings() {
  const me = await adapter.getMe();
  const members = Object.values(ROLES).map((role) => ({ ...role, self: role.id === me.principal_id }));
  return {
    html: `
      ${pageHead("Organisation", { crumbs: [["Workspace", "#/overview"], ["Organisation", "#/settings"]], sub: escapeHtml(me.org.name) })}
      <div class="sheet">
        <h2 style="font-size:var(--step-2);margin-bottom:12px">Members and roles</h2>
        <table class="ledger">
          <thead><tr><th>Person</th><th>Principal</th><th>Role</th><th>May</th></tr></thead>
          <tbody>${members.map((member) => `<tr>
            <td>${escapeHtml(member.name)}${member.self ? ' <span class="badge plain">you</span>' : ""}</td>
            <td class="mono small">${escapeHtml(member.id)}</td>
            <td>${escapeHtml(member.label)}</td>
            <td class="small">${escapeHtml(member.tag)}</td>
          </tr>`).join("")}</tbody>
        </table>
        <p class="small muted" style="margin-top:12px">The database operator enrolls and revokes principals. A closer and an approver must be different people; the workspace enforces this on the decision route, not just in the interface.</p>
      </div>
      <div class="sheet" style="margin-top:16px">
        <h2 style="font-size:var(--step-2);margin-bottom:12px">Session</h2>
        <p class="muted">Credentials are held by the operator. Expiring this session demonstrates the 401 path: every read and write is refused until you sign in again, and nothing partial is written.</p>
        <div class="row" style="margin-top:12px">
          <button class="btn ghost" type="button" data-action="expire">Expire this session</button>
          <button class="btn ghost" type="button" data-action="reset">Reset fixture data</button>
        </div>
        <div id="settings-status" aria-live="polite"></div>
      </div>
      <div class="sheet" style="margin-top:16px">
        <h2 style="font-size:var(--step-2);margin-bottom:12px">Boundaries</h2>
        <ul class="small muted" style="margin:0;padding-left:18px">
          <li>Fixture data only; no request leaves this page and no live workspace is contacted.</li>
          <li>release_allowed is false on every case, in every state, including after approval.</li>
          <li>Funding, payment, OCR of arbitrary lender PDFs and operative delivery are outside this implementation.</li>
        </ul>
      </div>`,
    after(scope) {
      scope.querySelector('[data-action="expire"]').addEventListener("click", () => {
        scenarioSelect.value = "expired";
        adapter.setScenario("expired");
        toast("Session expired. Next request returns 401.", "seal");
        render();
      });
      scope.querySelector('[data-action="reset"]').addEventListener("click", () => {
        scenarioSelect.value = "normal";
        adapter.setScenario("normal");
        toast("Fixture data reset to the shared portfolio.", "ok");
        render();
      });
    },
  };
}

/* ---------------- boot ---------------- */

roleSelect.addEventListener("change", () => {
  state.role = roleSelect.value;
  adapter.setRole(state.role);
  toast(`Now acting as ${ROLES[state.role].label}.`, "");
  render();
});

scenarioSelect.addEventListener("change", () => {
  state.scenario = scenarioSelect.value;
  adapter.setScenario(state.scenario);
  const bar = document.querySelector(".fixture-bar span");
  if (bar) bar.textContent = `Fixture scenario: ${SCENARIOS[state.scenario]}. No live backend is contacted.`;
  render();
});

window.addEventListener("hashchange", render);
/* Review affordance: ?as=approver opens the workspace in another seat without
   changing any data. The header select stays the primary control. */
const requestedRole = new URLSearchParams(location.search).get("as");
if (requestedRole && ROLES[requestedRole]) {
  state.role = requestedRole;
  adapter.setRole(requestedRole);
}
roleSelect.value = state.role;
scenarioSelect.value = state.scenario;
render();
