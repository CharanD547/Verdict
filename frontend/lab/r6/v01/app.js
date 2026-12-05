// V01 · Architectural Intelligence — workspace router and screens.
import {
  el, esc, money, signed, dt, badge, readinessBadge, releaseBadge, announce, skeleton, empty,
  note, openDialog, confirmDialog, toast, stat, panel, kv, tabs, field, progress, html,
} from "./ui.js";
import { createAdapter, FIXTURE_FLAGS } from "./fixtures.js";

const adapter = createAdapter();
const view = document.getElementById("view");
const rail = document.getElementById("rail");
const roleSelect = document.getElementById("role-select");
const crumbSlot = document.getElementById("bar-context");

const state = {
  role: "closer",
  me: null,
  expired: false,
  query: "",
  readiness: "",
  sort: "updated",
  cursor: 0,
  pageSize: 2,
  loanTab: "summary",
};

const ACTOR = { closer: "closer-person", approver: "approver-person", auditor: "auditor-person" };
const ROLE_LABEL = { closer: "Synthetic Closer", approver: "Synthetic Approver", auditor: "Synthetic Auditor" };

const parseRoute = () => {
  const raw = (location.hash || "#/overview").replace(/^#\/?/, "");
  const [path, query] = raw.split("?");
  const seg = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query || "");
  if (!seg.length) return { name: "overview", seg, params };
  if (seg[0] === "loans" && seg.length === 1) return { name: "loans", seg, params };
  if (seg[0] === "loans" && seg[1] === "new") return { name: "loan-new", seg, params };
  if (seg[0] === "loans" && seg.length >= 2) {
    const sub = seg[2] || "summary";
    return { name: "loan-" + sub, loanId: seg[1], seg, params };
  }
  return { name: seg[0], seg, params };
};

const go = (hash, { replace = false } = {}) => {
  if (replace) history.replaceState(null, "", hash);
  else location.hash = hash;
  if (replace) render();
};

const roleBadge = () => badge(state.role, state.role === "closer" ? "warn" : "muted");

/* ------------------------------------------------------------------ shell */
const NAV = [
  { group: "Workspace", items: [
    { id: "overview", label: "Overview", hash: "#/overview" },
    { id: "loans", label: "Loan portfolio", hash: "#/loans" },
    { id: "loan-new", label: "New loan", hash: "#/loans/new" },
  ]},
  { group: "Investigation", items: [
    { id: "loan-evidence", label: "Evidence", hash: null, needsLoan: true },
    { id: "loan-findings", label: "Findings", hash: null, needsLoan: true },
    { id: "loan-tasks", label: "Counterparty", hash: null, needsLoan: true },
    { id: "loan-agent", label: "Agent workspace", hash: null, needsLoan: true },
  ]},
  { group: "Governance", items: [
    { id: "loan-proposal", label: "Proposal", hash: null, needsLoan: true },
    { id: "loan-approval", label: "Approval", hash: null, needsLoan: true },
    { id: "loan-audit", label: "Audit history", hash: null, needsLoan: true },
    { id: "settings", label: "Settings", hash: "#/settings" },
  ]},
];

let currentLoanId = null;

const buildRail = (route) => {
  rail.textContent = "";
  const loanId = route.loanId || currentLoanId;
  for (const group of NAV) {
    const wrap = el("div", { class: "rail-group" }, el("span", { class: "label" }, group.group));
    for (const item of group.items) {
      if (item.needsLoan && !loanId) continue;
      const hash = item.needsLoan ? `#/loans/${loanId}/${item.id.replace("loan-", "")}` : item.hash;
      const active = route.name === item.id || (item.id === "loan-summary" && route.name === "loan-summary");
      const link = el("a", { href: hash, "aria-current": active ? "page" : null }, el("span", {}, item.label));
      if (item.id === "loan-findings" && currentFindings > 0) link.append(el("span", { class: "count" }, String(currentFindings)));
      wrap.append(link);
    }
    if (wrap.querySelectorAll("a").length) rail.append(wrap);
  }
  rail.append(el("div", { class: "rail-note" }, "Release remains disabled in every fixture state. Approval moves a loan to external review only."));
  crumbSlot.textContent = loanId ? loanId.toUpperCase() : "Workspace";
};

let currentFindings = 0;

/* ------------------------------------------------------------------ pieces */
const viewHead = ({ crumb, title, sub, actions = [] }) =>
  el("header", { class: "view-head" },
    el("div", {},
      crumb ? el("nav", { class: "crumbs", "aria-label": "Breadcrumb" }, ...crumb) : null,
      el("h1", { tabindex: "-1" }, title),
      sub ? el("p", { class: "sub" }, sub) : null),
    actions.length ? el("div", { class: "view-actions" }, ...actions) : null);

const fixtureBanner = () =>
  el("details", { class: "banner" },
    el("summary", { style: "display:flex;gap:10px;align-items:center;cursor:pointer;list-style:none" },
      el("span", { class: "dot" }), "Fixture data · not connected to a live backend",
      el("span", { style: "margin-left:8px;color:var(--ink-4)" }, "scenarios")),
    el("div", { style: "margin-top:10px;display:grid;gap:6px;text-transform:none;letter-spacing:0;font-size:11.5px" },
      ...[
        ["expired", "Expire the session (every write answers 401)"],
        ["concurrent", "Arm a concurrent update (next proposal write answers 409)"],
        ["uploadFailure", "Make the next Closing Disclosure parse fail (SYN-2026-0203)"],
        ["agentUnknown", "Next agent invocation reports OUTCOME_UNKNOWN"],
      ].map(([key, label]) => {
        const input = el("input", { type: "checkbox", id: `flag-${key}` });
        input.checked = Boolean(FIXTURE_FLAGS[key]);
        input.addEventListener("change", () => {
          FIXTURE_FLAGS[key] = input.checked;
          if (key === "expired") { state.expired = input.checked; render(); }
          toast(`Fixture scenario “${key}” ${input.checked ? "armed" : "cleared"}.`);
        });
        return el("label", { for: `flag-${key}`, style: "display:flex;gap:8px;align-items:center;min-height:24px" }, input, label);
      })));

const permissionGate = (title, body, action) =>
  el("div", { class: "panel" },
    el("div", { class: "panel-body", style: "display:grid;gap:12px;padding:28px" },
      el("span", { class: "label" }, "Permission restriction"),
      el("h2", { style: "font-family:var(--font-display);font-size:1.9rem;font-weight:500" }, title),
      el("p", { style: "max-width:62ch;color:var(--ink-2)" }, body),
      action || null));

const reauth = () =>
  el("div", { class: "panel" },
    el("div", { class: "panel-body", style: "display:grid;gap:14px;padding:32px;max-width:620px" },
      el("span", { class: "label" }, "401 · Session expired"),
      el("h2", { style: "font-family:var(--font-display);font-size:2rem;font-weight:500" }, "Your session has ended"),
      el("p", { style: "color:var(--ink-2)" }, "The workspace stopped accepting writes because the bearer credential expired. Nothing was submitted and no version changed. Re-authenticate to continue from the same loan version."),
      el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
        el("button", { class: "btn btn-primary", type: "button", onclick: () => { state.expired = false; FIXTURE_FLAGS.expired = false; toast("Session restored from fixture.", "ok"); render(); } }, "Restore session"),
        el("a", { class: "btn", href: "#/overview" }, "Back to overview"))));

/* ------------------------------------------------------------------ views */
async function viewOverview() {
  const data = await adapter.getDashboard();
  currentFindings = data.totals.findings;
  return el("div", {},
    viewHead({
      crumb: [el("span", {}, state.me.tenant), el("span", {}, "/"), el("span", {}, "Overview")],
      title: "Closing integrity overview",
      sub: "Every loan is a structure: what was disclosed, what was verified, what is still missing, and who is allowed to move it forward.",
      actions: [
        el("a", { class: "btn", href: "#/loans" }, "Open portfolio"),
        el("a", { class: "btn btn-primary", href: "#/loans/new" }, "Create loan"),
      ],
    }),
    fixtureBanner(),
    el("div", { class: "cards" },
      stat("Loans in workspace", String(data.totals.loans), "Across one synthetic organisation"),
      stat("Blocked", String(data.totals.blocked), "Findings or approval outstanding", data.totals.blocked ? "alert" : undefined),
      stat("Open findings", String(data.totals.findings), "Deterministic rule packs"),
      stat("Cure held", money(data.totals.cure_held), "Release never enabled")),
    el("div", { class: "split" },
      panel("Queue", el("div", { class: "table-wrap" },
        el("table", { class: "data" },
          el("thead", {}, el("tr", {}, ...["Reference", "Borrower", "Readiness", "Stage", "Updated"].map((h) => el("th", {}, h)))),
          el("tbody", {}, ...data.queue.map((row) =>
            el("tr", { "data-clickable": "true", tabindex: "0", role: "link",
              onclick: () => go(`#/loans/${row.id}`),
              onkeydown: (event) => { if (event.key === "Enter") go(`#/loans/${row.id}`); } },
              el("td", { class: "ref" }, row.ref),
              el("td", {}, row.borrower),
              el("td", {}, readinessBadge(row.readiness)),
              el("td", { style: "color:var(--ink-2)" }, row.stage),
              el("td", { class: "num", style: "font-size:11px;color:var(--ink-3)" }, dt(row.updated_at)))))))),
      panel("Recent audit events", el("div", { class: "panel-body" },
        el("ul", { class: "timeline" }, ...data.recent.map((entry) =>
          el("li", { class: "tl-item", dataset: { kind: entry.kind === "approval" ? "approval" : entry.kind === "finding" ? "finding" : undefined } },
            el("span", { class: "tl-time" }, dt(entry.at)),
            el("span", { class: "tl-dot", "aria-hidden": "true" }),
            el("div", { class: "tl-body" },
              el("b", {}, entry.action),
              el("p", {}, `${entry.ref} · ${entry.actor}`),
              el("span", { class: "tl-hash" }, entry.hash)))))))),
    el("div", { style: "margin-top:16px" },
      note("Release stays false", "Approval sets READY_FOR_EXTERNAL_REVIEW. It never allows release: every fixture loan reports release_allowed=false, and the UI shows that wherever readiness is shown.", "alert")));
}

async function viewLoans() {
  const result = await adapter.listLoans({ q: state.query, readiness: state.readiness, sort: state.sort, cursor: state.cursor, pageSize: state.pageSize });
  const search = el("input", { type: "search", placeholder: "Search reference, borrower, id", value: state.query, "aria-label": "Search loans" });
  let timer = null;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.query = search.value; state.cursor = 0; render({ keepFocus: true }); }, 220);
  });

  const chips = ["", "BLOCKED", "IN_REVIEW", "READY_FOR_EXTERNAL_REVIEW", "INCOMPLETE"].map((value) =>
    el("button", { class: "chip", type: "button", "aria-pressed": String(state.readiness === value),
      onclick: () => { state.readiness = value; state.cursor = 0; render(); } },
      value ? value.replaceAll("_", " ") : "All"));

  const sort = el("select", { class: "role-select", "aria-label": "Sort loans" },
    ...[["updated", "Last updated"], ["amount", "Loan amount"], ["ref", "Reference"]].map(([v, label]) =>
      el("option", { value: v, selected: state.sort === v }, label)));
  sort.addEventListener("change", () => { state.sort = sort.value; render(); });

  const body = result.data.length
    ? el("div", { class: "table-wrap" }, el("table", { class: "data" },
      el("thead", {}, el("tr", {}, ...["Reference", "Borrower", "Amount", "Findings", "Readiness", "Version"].map((h) => el("th", { class: h === "Amount" ? "num" : "" }, h)))),
      el("tbody", {}, ...result.data.map((row) =>
        el("tr", { "data-clickable": "true", tabindex: "0", role: "link",
          onclick: () => go(`#/loans/${row.id}`),
          onkeydown: (event) => { if (event.key === "Enter") go(`#/loans/${row.id}`); } },
          el("td", { class: "ref" }, row.external_ref),
          el("td", {}, row.borrower),
          el("td", { class: "num" }, money(row.amount, { cents: false })),
          el("td", { class: "num" }, row.finding_count ? String(row.finding_count) : "—"),
          el("td", {}, readinessBadge(row.readiness)),
          el("td", { class: "num" }, "v" + row.version))))))
    : empty("No loans match this view",
      state.query || state.readiness ? "Nothing in the portfolio matches that search and filter. Clearing them restores the full fixture portfolio." : "This organisation has no loans yet. Create the first synthetic case to begin intake.",
      el("button", { class: "btn btn-primary", type: "button", onclick: () => {
        if (state.query || state.readiness) { state.query = ""; state.readiness = ""; } else { location.hash = "#/loans/new"; return; }
        render();
      } }, state.query || state.readiness ? "Clear search and filters" : "Create the first loan"));

  return el("div", {},
    viewHead({ crumb: [el("a", { href: "#/overview" }, "Overview"), el("span", {}, "/"), el("span", {}, "Portfolio")], title: "Loan portfolio", sub: "Search is literal across reference and borrower; readiness filters compose with it.", actions: [el("a", { class: "btn btn-primary", href: "#/loans/new" }, "New loan")] }),
    fixtureBanner(),
    el("section", { class: "panel" },
      el("div", { class: "toolbar" }, el("div", { class: "search" }, search), ...chips, el("span", { style: "flex:1" }), sort),
      body,
      el("div", { class: "table-foot" },
        el("span", {}, `${result.total} loan${result.total === 1 ? "" : "s"} · showing ${result.data.length} · page size ${state.pageSize}`),
        el("span", { style: "display:flex;gap:6px" },
          el("button", { class: "btn btn-sm", type: "button", disabled: state.cursor === 0, onclick: () => { state.cursor = Math.max(0, state.cursor - state.pageSize); render(); } }, "Previous"),
          el("button", { class: "btn btn-sm", type: "button", disabled: !result.next_cursor, onclick: () => { state.cursor = result.next_cursor; render(); } }, "Next")))));
}

async function viewLoanNew() {
  const ref = field({ id: "external_ref", label: "External reference", value: "SYN-2026-0", hint: "Must start with SYN- for synthetic intake.", required: true });
  const borrower = field({ id: "borrower", label: "Borrower", value: "", required: true });
  const amount = field({ id: "amount", label: "Loan amount (USD)", type: "number", value: "", attrs: { min: "1", step: "1000" }, required: true });
  const noteField = field({ id: "note", label: "Intake note", type: "textarea", value: "", hint: "Optional. Stored with the intake event." });
  const errorSlot = el("div", {});
  const submit = el("button", { class: "btn btn-primary", type: "submit" }, "Create synthetic loan");
  const form = el("form", { class: "form-grid", novalidate: true },
    el("div", { class: "span-2" }, el("span", { class: "label" }, "POST /v1/loans · Idempotency-Key generated per submit")),
    ref, borrower, amount, el("div", { class: "span-2" }, noteField), el("div", { class: "span-2" }, errorSlot),
    el("div", { class: "span-2", style: "display:flex;gap:8px;align-items:center" }, submit,
      el("a", { class: "btn btn-ghost", href: "#/loans" }, "Cancel")));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorSlot.textContent = "";
    submit.disabled = true;
    submit.textContent = "Creating…";
    try {
      const body = { external_ref: form.elements.external_ref.value.trim(), borrower: form.elements.borrower.value.trim(), amount: form.elements.amount.value };
      if (!/^SYN-/.test(body.external_ref)) throw Object.assign(new Error("The external reference must start with SYN-."), { field: "external_ref", status: 422 });
      if (!body.borrower) throw Object.assign(new Error("A borrower label is required."), { field: "borrower", status: 422 });
      if (!(Number(body.amount) > 0)) throw Object.assign(new Error("Enter a loan amount above zero."), { field: "amount", status: 422 });
      const loan = await adapter.createLoan(body);
      toast(`Created ${loan.external_ref}`, "ok");
      announce(`Loan ${loan.external_ref} created`);
      view.replaceChildren(el("div", {},
        viewHead({ crumb: [el("a", { href: "#/loans" }, "Portfolio")], title: "Loan created" }),
        fixtureBanner(),
        panel("SYN intake accepted", el("div", { class: "panel-body", style: "display:grid;gap:12px" },
          note("What happened", `${loan.external_ref} exists at v1 with no documents. Readiness is INCOMPLETE until a Loan Estimate is stored.`, "ok"),
          kv([["External reference", loan.external_ref, true], ["Borrower", loan.borrower], ["Amount", money(loan.amount), true], ["Version", "v1", true], ["Release allowed", "false", true]]),
          el("div", { style: "display:flex;gap:8px" },
            el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}` }, "Open the loan"),
            el("a", { class: "btn", href: `#/loans/${loan.id}/upload` }, "Add the Loan Estimate"))))));
    } catch (error) {
      const target = { external_ref: ref, borrower: borrower, amount: amount }[error.field];
      if (target) target.dataset.invalid = "true";
      errorSlot.replaceChildren(note("Validation error", error.message, "alert"));
      announce(error.message);
      submit.disabled = false;
      submit.textContent = "Create synthetic loan";
    }
  });

  return el("div", {},
    viewHead({ crumb: [el("a", { href: "#/loans" }, "Portfolio"), el("span", {}, "/"), el("span", {}, "New")], title: "New synthetic loan", sub: "A loan exists before its documents. The reference must be synthetic, and creation records an intake event in the audit chain." }),
    fixtureBanner(),
    el("div", { class: "split" },
      panel("Intake", el("div", { class: "panel-body" }, form)),
      panel("What the workspace will require", el("div", { class: "panel-body" },
        el("ol", { style: "display:grid;gap:10px;font-size:var(--fs-small);color:var(--ink-2)" },
          el("li", {}, "1 · A structured Loan Estimate, zero-tolerance cure included."),
          el("li", {}, "2 · A Closing Disclosure from the counterparty."),
          el("li", {}, "3 · A deterministic evaluation that names every finding."),
          el("li", {}, "4 · A correction proposal, then an independent approval by someone else."),
          el("li", {}, "5 · An audit chain that verifies end to end.")),
        el("div", { style: "margin-top:14px" }, note("Not a demo loan", "This creates a fresh case in the fixture adapter. Nothing is written to a database and no backend is contacted.")))))); 
}

/* ------------------------------------------------------------------ loan */
const loanCrumbs = (loan) => [
  el("a", { href: "#/loans" }, "Portfolio"),
  el("span", {}, "/"),
  el("a", { href: `#/loans/${loan.id}` }, loan.external_ref),
];

const loanTabs = (loan, active) => tabs({
  label: "Loan sections",
  active,
  items: [
    { id: "summary", label: "Summary" },
    { id: "evidence", label: "Evidence" },
    { id: "findings", label: "Findings" },
    { id: "upload", label: "Upload CD" },
    { id: "tasks", label: "Counterparty" },
    { id: "proposal", label: "Proposal" },
    { id: "approval", label: "Approval" },
    { id: "audit", label: "Audit" },
    { id: "agent", label: "Agent" },
  ],
  onChange: (id) => go(`#/loans/${loan.id}/${id}`),
});

const depGraph = (loan) => {
  const nodes = [
    { id: "le", label: "Loan Estimate", x: 30, y: 46, hot: Boolean(loan.le) },
    { id: "cd", label: "Closing Disclosure", x: 210, y: 46, hot: Boolean(loan.cd) },
    { id: "finding", label: "Finding F-1", x: 390, y: 46, hot: loan.findings.length > 0 },
    { id: "prop", label: "Proposal", x: 300, y: 146, hot: loan.proposals.length > 0 },
    { id: "approval", label: "Approval", x: 470, y: 146, hot: loan.proposals.some((p) => p.status === "APPROVED") },
    { id: "audit", label: "Audit chain", x: 130, y: 146, hot: loan.audit.length > 0 },
  ];
  const links = [["le", "cd"], ["cd", "finding"], ["finding", "prop"], ["prop", "approval"], ["prop", "audit"], ["le", "audit"]];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return html(`<svg class="dep" viewBox="0 0 620 210" role="img" aria-label="Dependency graph: loan estimate and closing disclosure produce findings, which feed a proposal, an independent approval and the audit chain.">
    ${links.map(([a, b]) => `<path class="link ${byId[b].hot ? "hot" : ""}" d="M${byId[a].x + 66} ${byId[a].y + 12} C ${(byId[a].x + byId[b].x) / 2 + 50} ${byId[a].y + 12}, ${(byId[a].x + byId[b].x) / 2 + 10} ${byId[b].y + 12}, ${byId[b].x} ${byId[b].y + 12}"/>`).join("")}
    ${nodes.map((n) => `<g class="node ${n.hot ? "hot" : ""}"><rect x="${n.x}" y="${n.y}" width="132" height="24" rx="1"/><text x="${n.x + 8}" y="${n.y + 16}">${n.label}</text></g>`).join("")}
  </svg>`);
};

async function viewLoanSummary(loanId) {
  const loan = await adapter.getLoan(loanId);
  const versions = await adapter.getVersions(loanId);
  currentLoanId = loan.id;
  currentFindings = loan.findings.length;
  const cd = loan.cd;
  const deltaCure = loan.le && cd?.cure_escrow ? cd.cure_escrow - loan.le.cure_escrow : null;
  const deltaCosts = loan.le && cd?.closing_costs ? cd.closing_costs - loan.le.closing_costs : null;

  const cards = el("div", { class: "cards" },
    stat("Loan amount", money(loan.amount, { cents: false }), loan.borrower),
    stat("Cure held (LE)", loan.le ? money(loan.le.cure_escrow) : "—", loan.le ? "Zero-tolerance line" : "Loan Estimate missing", loan.le ? undefined : "alert"),
    stat("Disclosed (CD)", cd?.cure_escrow ? money(cd.cure_escrow) : "—", cd?.recorded_at ? dt(cd.recorded_at) : "Closing Disclosure not applied"),
    stat("Open findings", String(loan.findings.length), loan.findings.length ? "Blocking readiness" : "None", loan.findings.length ? "alert" : "ok"));

  const evidencePanel = panel("Evidence dependency", el("div", { class: "panel-body" },
    depGraph(loan),
    el("p", { style: "font-size:11.5px;color:var(--ink-3);margin-top:10px" }, "Each node is a stored resource. A proposal cannot exist without a finding; an approval cannot exist without a proposal; nothing moves without the audit chain recording it.")));

  const diffPanel = panel("Loan Estimate versus Closing Disclosure", el("div", { class: "panel-body flush" },
    el("table", { class: "diff" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Line"), el("th", {}, "Loan Estimate"), el("th", {}, "Closing Disclosure"), el("th", {}, "Delta"))),
      el("tbody", {},
        el("tr", { "data-delta": String(Boolean(deltaCure)) },
          el("td", {}, "Cure escrow"),
          el("td", {}, loan.le ? money(loan.le.cure_escrow) : "—"),
          el("td", {}, cd?.cure_escrow ? money(cd.cure_escrow) : "—"),
          el("td", {}, deltaCure === null ? "—" : signed(deltaCure))),
        el("tr", { "data-delta": String(Boolean(deltaCosts)) },
          el("td", {}, "Total closing costs"),
          el("td", {}, loan.le ? money(loan.le.closing_costs) : "—"),
          el("td", {}, cd?.closing_costs ? money(cd.closing_costs) : "—"),
          el("td", {}, deltaCosts === null ? "—" : signed(deltaCosts))),
        el("tr", {},
          el("td", {}, "Affected fees (10% bucket)"),
          el("td", {}, loan.le ? money(loan.le.affected_fees) : "—"),
          el("td", {}, cd?.affected_fees ? money(cd.affected_fees) : "—"),
          el("td", {}, "—"))))));

  const versionsPanel = panel("Version history", el("div", { class: "panel-body" },
    el("ul", { class: "timeline" }, ...versions.map((v) =>
      el("li", { class: "tl-item" },
        el("span", { class: "tl-time" }, "v" + v.version),
        el("span", { class: "tl-dot", "aria-hidden": "true" }),
        el("div", { class: "tl-body" },
          el("b", {}, v.label),
          el("p", {}, `${v.kind} · ${v.author} · ${v.at ? dt(v.at) : "not recorded"}`)))))));

  const factsPanel = panel("Case facts", el("div", { class: "panel-body" },
    kv([
      ["Borrower", loan.borrower],
      ["Organisation", loan.organization],
      ["Version", "v" + loan.version, true],
      ["Readiness", loan.readiness.replaceAll("_", " ")],
      ["Release allowed", String(loan.release_allowed), true],
      ["Artifacts", String(loan.artifacts.length), true],
      ["Proposals", String(loan.proposals.length), true],
    ])));

  const nextBody = loan.findings.length
    ? note("Findings block readiness", "A correction proposal against the current version is required, then approval by a different person.", "alert")
    : loan.le
      ? note("No findings", "The disclosure matches the estimate within tolerance. A verification proposal can be approved.", "ok")
      : note("Missing the Loan Estimate", "Upload a structured Loan Estimate before a Closing Disclosure can be applied.");

  const nextPanel = panel("Next action", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
    nextBody,
    el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
      loan.findings.length
        ? el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/proposal` }, "Draft correction")
        : el("a", { class: "btn", href: `#/loans/${loan.id}/upload` }, "Upload disclosure"),
      el("a", { class: "btn btn-ghost", href: `#/loans/${loan.id}/audit` }, "Audit chain"))));

  return el("div", {},
    viewHead({
      crumb: loanCrumbs(loan),
      title: loan.external_ref,
      sub: loan.stage,
      actions: [
        readinessBadge(loan.readiness),
        releaseBadge(),
        el("a", { class: "btn", href: `#/loans/${loan.id}/evidence` }, "Evidence"),
      ],
    }),
    fixtureBanner(),
    loanTabs(loan, "summary"),
    cards,
    el("div", { class: "split" },
      el("div", { class: "stack" }, evidencePanel, diffPanel, versionsPanel),
      el("div", { class: "stack" }, factsPanel, nextPanel)));
}

async function viewLoanEvidence(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;
  if (!loan.artifacts.length) {
    return el("div", {}, viewHead({ crumb: loanCrumbs(loan), title: "Evidence" }), fixtureBanner(), loanTabs(loan, "evidence"),
      empty("No evidence stored",
        "This loan has no Loan Estimate and no Closing Disclosure, so no evaluation can run. Add a structured estimate first; the disclosure path stays disabled until it exists.",
        el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/upload` }, "Add a document")));
  }
  const selected = el("div", {});
  const list = el("div", {});
  const show = (artifact) => {
    selected.replaceChildren(panel(artifact.filename, el("div", { class: "panel-body", style: "display:grid;gap:12px" },
      kv([["Kind", artifact.kind.replaceAll("_", " ")], ["Status", artifact.status], ["Pages", String(artifact.pages), true], ["Bytes", artifact.bytes.toLocaleString("en-US"), true], ["Source", artifact.source], ["Uploaded", dt(artifact.uploaded_at)]]),
      artifact.status === "failed"
        ? note("Processing failed", `${artifact.error} Nothing was applied to the loan. Re-upload a PDF with a text layer, or request the counterparty's structured JSON.`, "alert")
        : note("Extraction", artifact.kind === "loan_estimate"
          ? "Fields applied: loan amount, cure escrow, total closing costs, affected fees (10% bucket)."
          : "Fields applied: disclosed cure, total closing costs, affected fees. Findings are derived deterministically from these values.", "ok"),
      artifact.status === "failed"
        ? el("button", { class: "btn btn-oxide", type: "button", onclick: () => go(`#/loans/${loan.id}/upload`) }, "Re-upload the disclosure")
        : el("div", { style: "display:flex;gap:8px" },
            el("a", { class: "btn", href: `#/loans/${loan.id}/findings` }, "Open findings"),
            el("a", { class: "btn btn-ghost", href: `#/loans/${loan.id}/audit` }, "Audit receipt")))));
    list.querySelectorAll("button[data-artifact]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.artifact === artifact.id)));
  };
  list.append(el("div", { class: "panel" },
    el("div", { class: "panel-head" }, el("h2", {}, "Stored artifacts")),
    el("div", { class: "panel-body", style: "display:grid;gap:8px" }, ...loan.artifacts.map((artifact) =>
      el("button", { class: "btn", type: "button", "data-artifact": artifact.id, style: "justify-content:space-between;text-align:left",
        onclick: () => show(artifact) },
        el("span", {}, artifact.filename),
        badge(artifact.status, artifact.status === "parsed" ? "ok" : "alert"))))));
  show(loan.artifacts[0]);
  return el("div", {},
    viewHead({ crumb: loanCrumbs(loan), title: "Evidence", sub: "Open an artifact to see what was extracted and what the loan version recorded.", actions: [el("a", { class: "btn", href: `#/loans/${loan.id}/upload` }, "Upload disclosure")] }),
    fixtureBanner(), loanTabs(loan, "evidence"),
    el("div", { class: "split" }, list, selected));
}

async function viewLoanFindings(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id; currentFindings = loan.findings.length;
  const items = loan.findings.map((finding) =>
    el("article", { class: "finding", dataset: { severity: finding.severity } },
      el("div", { class: "finding-head" },
        el("h3", {}, finding.title),
        badge(finding.provisional ? "provisional" : finding.severity, finding.severity === "critical" ? "alert" : "warn")),
      el("p", {}, finding.detail),
      el("div", { class: "finding-amounts" },
        el("div", {}, el("span", {}, "Expected "), el("strong", {}, money(finding.expected))),
        el("div", {}, el("span", {}, "Observed "), el("strong", {}, money(finding.observed))),
        el("div", {}, el("span", {}, "Delta "), el("strong", {}, signed(finding.delta))),
        finding.allowed ? el("div", {}, el("span", {}, "Allowed "), el("strong", {}, money(finding.allowed))) : null),
      el("span", { class: "rule-ref" }, finding.rule)));

  const arithmetic = loan.findings.some((f) => f.id === "F-2")
    ? el("div", { class: "panel-body" },
        el("div", { class: "calc" },
          el("span", { class: "label" }, "Deterministic arithmetic · F-2"),
          el("div", { class: "calc-line" }, el("span", {}, "Affected fees"), el("span", {}, money(loan.le.affected_fees))),
          el("div", { class: "calc-line" }, el("span", {}, "10% cumulative allowance"), el("span", {}, money(9840))),
          el("div", { class: "calc-line" }, el("span", {}, "Disclosed increase"), el("span", {}, money(12000))),
          el("div", { class: "calc-line total" }, el("span", {}, "Outside tolerance"), el("span", {}, money(2160))),
          el("p", { class: "calc-note" }, "The rule pack, not the model, produces this number. The interface only presents it and the evidence behind it.")))
    : el("div", { class: "panel-body" }, note("No findings", "The disclosure matches the estimate. Nothing to correct; a verification proposal can be approved.", "ok"));

  return el("div", {},
    viewHead({ crumb: loanCrumbs(loan), title: "Reconciliation findings", sub: "Every finding names the rule, the expected amount, the observed amount and the delta that must be corrected.", actions: [el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/proposal` }, "Draft correction")] }),
    fixtureBanner(), loanTabs(loan, "findings"),
    el("div", { class: "split" },
      el("div", { class: "stack" }, items.length ? items : empty("No findings on this loan", "Nothing has been reconciled yet, or the disclosure matches the estimate.", null)),
      panel("How the number is derived", arithmetic)));
}

async function viewLoanUpload(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;

  if (!loan.le) {
    return el("div", {},
      viewHead({ crumb: loanCrumbs(loan), title: "Upload Closing Disclosure" }),
      fixtureBanner(),
      loanTabs(loan, "upload"),
      permissionGate("A Loan Estimate is required first",
        "The intake contract refuses a Closing Disclosure for a loan without a structured Loan Estimate: there is nothing to compare it against. Store the estimate, then return here.",
        el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}` }, "Back to the loan")));
  }

  const bar = progress();
  const fileInput = el("input", { type: "file", id: "cd-file", accept: ".pdf,.json", style: "position:absolute;opacity:0;pointer-events:none" });
  const label = el("label", { class: "panel", for: "cd-file", style: "display:grid;gap:10px;padding:32px;place-items:center;border-style:dashed;cursor:pointer;text-align:center" },
    el("span", { class: "label" }, "POST /v1/loans/{id}/artifacts"),
    el("b", { style: "font-family:var(--font-display);font-size:1.4rem;font-weight:500" }, "Drop a Closing Disclosure, or choose a file"),
    el("span", { style: "font-size:11.5px;color:var(--ink-3)" }, "Supported: the restricted JSON shape and text-layer PDF. OCR is outside this implementation."),
    bar.node,
    fileInput);

  const status = el("div", {});
  const steps = el("ol", { class: "steps" },
    ...["Upload", "Parse", "Apply to loan", "Evaluate"].map((step, index) =>
      el("li", { "data-state": index === 0 ? "active" : "" }, el("span", { class: "n" }, String(index + 1)), step)));

  const run = async (file) => {
    status.replaceChildren();
    for (let value = 0; value <= 40; value += 5) {
      bar.set(value);
      await new Promise((resolve) => setTimeout(resolve, 45));
    }
    steps.children[0].dataset.state = "done";
    steps.children[1].dataset.state = "active";
    try {
      for (let value = 45; value <= 80; value += 5) {
        bar.set(value);
        await new Promise((resolve) => setTimeout(resolve, 45));
      }
      const updated = await adapter.uploadClosingDisclosure(loan.id, file);
      bar.set(100);
      steps.children[1].dataset.state = "done";
      steps.children[2].dataset.state = "done";
      steps.children[3].dataset.state = "done";
      status.replaceChildren(
        note("Closing Disclosure applied", `${file.name} parsed and advanced the loan to v${updated.version}. Findings were recomputed; readiness is now ${updated.readiness.replaceAll("_", " ")}. Release remains false.`, "ok"),
        el("div", { style: "display:flex;gap:8px;margin-top:10px" },
          el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/findings` }, "Review findings"),
          el("a", { class: "btn", href: `#/loans/${loan.id}` }, "Back to loan")));
      announce("Closing Disclosure applied");
    } catch (error) {
      bar.set(0);
      steps.children[1].dataset.state = "failed";
      status.replaceChildren(
        note("Processing failed · " + (error.code || error.status || "error"), `${error.message} The loan version did not change and no finding was applied.`, "alert"),
        el("div", { style: "display:flex;gap:8px;margin-top:10px;flex-wrap:wrap" },
          el("button", { class: "btn btn-oxide", type: "button", onclick: () => run(file) }, "Retry this file"),
          el("a", { class: "btn", href: `#/loans/${loan.id}/evidence` }, "Inspect the stored artifact"),
          el("button", { class: "btn btn-ghost", type: "button", onclick: () => go(`#/loans/${loan.id}/tasks`) }, "Request a structured copy")));
      announce("Processing failed");
    }
  };

  fileInput.addEventListener("change", () => { if (fileInput.files[0]) run(fileInput.files[0]); });
  label.addEventListener("dragover", (event) => { event.preventDefault(); label.style.borderColor = "var(--oxide)"; });
  label.addEventListener("dragleave", () => { label.style.borderColor = ""; });
  label.addEventListener("drop", (event) => {
    event.preventDefault();
    label.style.borderColor = "";
    const file = event.dataTransfer.files[0];
    if (file) run(file);
  });

  const pipeline = panel("Processing pipeline", el("div", { class: "panel-body" }, steps));
  const constraints = panel("Constraints", el("div", { class: "panel-body" },
    el("ul", { style: "display:grid;gap:8px;font-size:var(--fs-small);color:var(--ink-2)" },
      el("li", {}, "PDF must carry a text layer; scanned pages fail intake rather than guessing."),
      el("li", {}, "The loan must already hold a Loan Estimate."),
      el("li", {}, "Applying a disclosure ends draft editing; later changes go through the governed exception path."))));

  return el("div", {},
    viewHead({
      crumb: loanCrumbs(loan),
      title: "Upload Closing Disclosure",
      sub: "Intake is synchronous in the fixture: parse, apply, evaluate. A failure leaves the version untouched.",
      actions: [el("a", { class: "btn", href: `#/loans/${loan.id}/evidence` }, "Stored artifacts")],
    }),
    fixtureBanner(),
    loanTabs(loan, "upload"),
    el("div", { class: "split" },
      el("div", { class: "stack" }, label, status),
      el("div", { class: "stack" }, pipeline, constraints)));
}

async function viewLoanTasks(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;
  const fmt = (t) => el("li", { class: "tl-item", style: "grid-template-columns:120px 16px minmax(0,1fr)" },
    el("span", { class: "tl-time" }, t.status),
    el("span", { class: "tl-dot", "aria-hidden": "true" }),
    el("div", { class: "tl-body" },
      el("b", {}, t.title),
      el("p", {}, `${t.assignee} · requested ${dt(t.requested_at)}${t.submitted_at ? " · submitted " + dt(t.submitted_at) : ""}`),
      t.status === "requested"
        ? el("button", { class: "btn btn-sm", type: "button", style: "margin-top:6px", onclick: async () => {
            await adapter.submitTask(t.id);
            toast("Counterparty evidence submitted (fixture).", "ok"); render();
          } }, "Simulate submission")
        : null));

  return el("div", {},
    viewHead({ crumb: loanCrumbs(loan), title: "Counterparty evidence", sub: "A closer requests specific fields from an eligible assignee; the submission arrives under that party's own credential.", actions: [el("button", { class: "btn btn-primary", type: "button", onclick: async () => {
      const title = field({ id: "task-title", label: "Evidence needed", value: "Updated insurance binder" });
      const assignee = field({ id: "task-assignee", label: "Assign to", value: "Synthetic Insurer", hint: "Only eligible assignees in the directory are offered." });
      const dialog = openDialog({ title: "Request counterparty evidence",
        body: el("div", { style: "display:grid;gap:12px" }, title, assignee,
          note("Contract", "POST /v1/loans/{id}/tasks with an explicit eligible assignee. The request is recorded in the audit chain.", "")),
        actions: [
          el("button", { class: "btn", type: "button", onclick: () => dialog.close() }, "Cancel"),
          el("button", { class: "btn btn-primary", type: "button", onclick: async () => {
            await adapter.requestTask(loan.id, { title: title.querySelector("input").value, assignee: assignee.querySelector("input").value, fields: ["binder_number"] });
            dialog.close(); toast("Evidence request sent (fixture).", "ok"); render();
          } }, "Send request"),
        ] });
    } }, "Request evidence")] }),
    fixtureBanner(), loanTabs(loan, "tasks"),
    el("div", { class: "split" },
      panel("Requests", loan.tasks.length ? el("div", { class: "panel-body" }, el("ul", { class: "timeline" }, ...loan.tasks.map(fmt))) : empty("No counterparty requests", "Nothing has been requested from an outside organisation for this loan. Requests are scoped to named fields, not the whole document set.", null)),
      panel("Why it matters", el("div", { class: "panel-body" },
        note("Independent organisations", "Origination, servicing and insurance each contribute evidence. A missing submission is a missing dependency in the structure, so readiness stays blocked until it arrives.", "")))));
}

async function viewLoanProposal(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;
  if (state.role === "approver") {
    return el("div", {}, viewHead({ crumb: loanCrumbs(loan), title: "Correction proposal" }), fixtureBanner(), loanTabs(loan, "proposal"),
      permissionGate("Approvers do not draft corrections",
        "Separation of duties is enforced in the interface and in the contract: the person who drafts a proposal cannot approve it. Switch to the closer identity to edit, or open the approval screen.",
        el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/approval` }, "Open approval")));
  }
  const current = loan.proposals.at(-1);
  const summary = field({ id: "summary", label: "What the correction changes", type: "textarea", value: current?.summary || "Raise the disclosed cure to the $615.00 held, restoring the aggregate within tolerance." });
  const cure = field({ id: "cure", label: "Corrected disclosed cure (USD)", type: "number", value: ((loan.le?.cure_escrow || 0) / 100).toFixed(2), hint: "Must equal the amount held; a cure has zero tolerance." });
  const out = el("div", {});
  const submit = el("button", { class: "btn btn-primary", type: "submit" }, "Preview and draft proposal");

  const form = el("form", { class: "stack", novalidate: true },
    el("div", { class: "panel-body", style: "display:grid;gap:14px" },
      el("div", { class: "note" }, el("h3", {}, `Drafting against v${loan.version}`), el("p", {}, "The proposal is bound to this version. If the loan advances before submission, the contract rejects the write with 409 instead of guessing.")),
      summary, cure, out,
      el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, submit,
        el("button", { class: "btn", type: "button", onclick: () => { FIXTURE_FLAGS.concurrent = true; toast("Concurrent counterparty update armed. Submit to see the 409 state."); } }, "Arm concurrent update (fixture)"))));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true; submit.textContent = "Submitting…";
    try {
      const preview = await adapter.getCorrectionPreview(loan.id);
      out.replaceChildren(note("Preview", `Correcting the cure to ${cure.querySelector("input").value || "—"} resolves ${preview.resulting_findings.length} critical finding(s). Release stays false.`, "ok"));
      const proposal = await adapter.createProposal(loan.id, { expected_version: loan.version, summary: summary.querySelector("textarea").value });
      toast("Proposal drafted and held for independent approval.", "ok");
      view.replaceChildren(el("div", {},
        viewHead({ crumb: loanCrumbs(loan), title: "Proposal held" }),
        fixtureBanner(), loanTabs(loan, "proposal"),
        panel("Proposal " + proposal.id, el("div", { class: "panel-body", style: "display:grid;gap:12px" },
          note("What happened", `A correction was drafted against v${proposal.basis_version} and is held. It cannot take effect until a different person approves it.`, "ok"),
          kv([["Proposal", proposal.id], ["Basis version", "v" + proposal.basis_version, true], ["Status", proposal.status], ["Intent hash", proposal.intent_hash, true], ["Release allowed", "false", true]]),
          el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
            el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/approval` }, "Open approval"),
            el("a", { class: "btn", href: `#/loans/${loan.id}/audit` }, "Audit receipt"))))));
    } catch (error) {
      submit.disabled = false; submit.textContent = "Preview and draft proposal";
      if (error.status === 409) {
        const dialog = openDialog({ title: "Version conflict · 409",
          body: el("div", { style: "display:grid;gap:10px" },
            note("What happened", `Another write advanced this loan to v${error.current_version}. Your proposal was drafted against v${loan.version}.`, "alert"),
            note("Why", "The contract refuses a proposal whose basis no longer matches the loan, so an approval can never attach to the wrong version.", ""),
            note("What next", "Reload the loan, read the new event in the audit chain, and draft again against the current version.", "")),
          actions: [el("button", { class: "btn", type: "button", onclick: () => dialog.close() }, "Stay here"),
            el("button", { class: "btn btn-primary", type: "button", onclick: () => { dialog.close(); go(`#/loans/${loan.id}/proposal`, { replace: true }); } }, "Reload at the current version")] });
        announce("Version conflict: loan advanced");
      } else {
        out.replaceChildren(note("Proposal rejected", error.message, "alert"));
      }
    }
  });

  const staleNote = current && current.basis_version !== loan.version && current.status === "HELD"
    ? note("Stale proposal", `This proposal was drafted against v${current.basis_version}; the loan is now v${loan.version}. It cannot be approved against the current version — draft a new proposal.`, "alert")
    : null;

  return el("div", {},
    viewHead({ crumb: loanCrumbs(loan), title: "Correction proposal", sub: "A proposal is a claim about a specific version. Staleness is a first-class state, not an error to hide.", actions: [badge("held", "warn"), releaseBadge()] }),
    fixtureBanner(), loanTabs(loan, "proposal"),
    el("div", { class: "split" },
      el("div", { class: "stack" }, staleNote, current ? panel("Held proposal " + current.id, el("div", { class: "panel-body", style: "display:grid;gap:10px" },
        kv([["Basis version", "v" + current.basis_version, true], ["Status", current.status], ["Created by", current.created_by], ["Intent hash", current.intent_hash, true]]),
        note(current.status === "HELD" ? "Waiting for a different person" : "Decided", current.status === "HELD" ? "The proposer cannot approve. Switch identity to the approver to decide it." : `Decided by ${current.decided_by}.`, ""))) : null,
        panel("Draft a correction", form)),
      panel("What the proposal may do", el("div", { class: "panel-body" },
        note("Bounded authority", "A proposal can correct disclosed values against the current version. It cannot release funds, waive a finding, or change the rule pack.", ""),
        el("div", { style: "margin-top:12px" }, note("Stale proposals", "If the loan advances while you type, the write is refused and the intent hash is never stored.", ""))))));
}

async function viewLoanApproval(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;
  const proposal = loan.proposals.at(-1);

  if (state.role === "closer") {
    return el("div", {},
      viewHead({ crumb: loanCrumbs(loan), title: "Independent approval" }),
      fixtureBanner(),
      loanTabs(loan, "approval"),
      permissionGate("Approval requires a different identity",
        "You are acting as the closer who drafted this proposal. Separation of duties blocks the decision here, and the contract would refuse it as well. Switch identity to the approver to decide it.",
        el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
          el("button", { class: "btn btn-primary", type: "button", onclick: () => { state.role = "approver"; roleSelect.value = "approver"; render(); } }, "Switch to approver"),
          el("a", { class: "btn", href: `#/loans/${loan.id}/proposal` }, "Back to proposal"))));
  }

  if (!proposal) {
    return el("div", {},
      viewHead({ crumb: loanCrumbs(loan), title: "Independent approval" }),
      fixtureBanner(),
      loanTabs(loan, "approval"),
      empty("Nothing to approve", "No proposal exists on this loan. Approvals only attach to a held proposal and a specific basis version.", null));
  }

  const status = el("div", {});

  const decide = async (decision) => {
    if (decision === "approve") {
      const ok = await confirmDialog({
        title: "Approve " + proposal.id + "?",
        body: el("div", { style: "display:grid;gap:10px" },
          note("You are confirming", `Intent hash ${proposal.intent_hash} against v${proposal.basis_version}.`, ""),
          note("What approval does", "Sets readiness to READY_FOR_EXTERNAL_REVIEW. It does not release funds; release_allowed stays false.", "alert")),
        confirmLabel: "Approve independently",
      });
      if (!ok) return;
    }
    try {
      await adapter.decideProposal(proposal.id, {
        decision,
        actor: ACTOR[state.role],
        reason: decision === "reject" ? "Evidence does not support the corrected cure." : undefined,
      });
      const refreshed = await adapter.getLoan(loan.id);
      status.replaceChildren(panel(
        decision === "approve" ? "Independently approved" : "Proposal rejected",
        el("div", { class: "panel-body", style: "display:grid;gap:12px" },
          note("What happened",
            decision === "approve"
              ? `${proposal.id} was approved by ${ACTOR[state.role]}, a different person from the proposer. The loan is now ${refreshed.readiness.replaceAll("_", " ")}. Release remains false.`
              : `The proposal was rejected and the loan stays at ${refreshed.readiness.replaceAll("_", " ")}. A new proposal is required.`,
            decision === "approve" ? "ok" : "alert"),
          kv([
            ["Readiness", refreshed.readiness.replaceAll("_", " ")],
            ["Version", "v" + refreshed.version, true],
            ["Release allowed", String(refreshed.release_allowed), true],
          ]),
          el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
            el("a", { class: "btn btn-primary", href: `#/loans/${loan.id}/audit` }, "Verify the audit chain"),
            el("a", { class: "btn", href: `#/loans/${loan.id}` }, "Back to loan")))));
      const headerBadge = view.querySelector(".view-actions .badge");
      if (headerBadge) {
        headerBadge.textContent = proposal.status;
        headerBadge.dataset.tone = decision === "approve" ? "ok" : "alert";
      }
      toast(decision === "approve" ? "Independently approved." : "Proposal rejected.", decision === "approve" ? "ok" : "");
      announce("Decision recorded");
    } catch (error) {
      status.replaceChildren(note("Decision refused", error.message + " Nothing changed; the proposal stays held.", "alert"));
    }
  };

  const proposalPanel = panel("Proposal under review", el("div", { class: "panel-body", style: "display:grid;gap:12px" },
    kv([
      ["Proposal", proposal.id],
      ["Basis version", "v" + proposal.basis_version, true],
      ["Proposed by", proposal.created_by],
      ["Intent hash", proposal.intent_hash, true],
      ["Status", proposal.status],
    ]),
    el("p", { style: "font-size:var(--fs-small);color:var(--ink-2)" }, proposal.summary),
    proposal.status === "HELD"
      ? el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
          el("button", { class: "btn btn-primary", type: "button", onclick: () => decide("approve") }, "Approve"),
          el("button", { class: "btn btn-danger", type: "button", onclick: () => decide("reject") }, "Reject"))
      : note("Decided", `Recorded by ${proposal.decided_by || "—"} at ${dt(proposal.decided_at)}.`, "")));

  const conditions = panel("Decision conditions", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
    note("Different person", "The contract refuses approval when the approver equals the proposer.", ""),
    note("Bound version", "The decision names the basis version and the intent hash, so it cannot drift onto a later edit.", ""),
    note("Bounded outcome", "Approval moves readiness to external review. It never sets release_allowed to true.", "alert")));

  return el("div", {},
    viewHead({
      crumb: loanCrumbs(loan),
      title: "Independent approval",
      sub: "The approver reads the stored proposal, confirms the intent hash and the basis version, then decides. The proposer can never be the approver.",
      actions: [badge(proposal.status, proposal.status === "APPROVED" ? "ok" : "warn")],
    }),
    fixtureBanner(),
    loanTabs(loan, "approval"),
    el("div", { class: "split" },
      el("div", { class: "stack" }, status, proposalPanel),
      conditions));
}

async function viewLoanAudit(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;
  const entries = await adapter.getAudit(loan.id);
  const out = el("div", {});
  const verifyBtn = el("button", { class: "btn btn-primary", type: "button" }, "Verify chain");

  verifyBtn.addEventListener("click", async () => {
    verifyBtn.disabled = true;
    verifyBtn.textContent = "Verifying…";
    out.replaceChildren(skeleton(2));
    const result = await adapter.verifyAudit(loan.id);
    out.replaceChildren(note(
      result.verified ? "Chain verified" : "Chain broken",
      result.verified
        ? `${result.entries} receipts hash-link end to end. Head ${result.head}. Checked ${dt(result.checked_at)}.`
        : "A sequence gap was found. Treat the record as tampered and escalate before any decision.",
      result.verified ? "ok" : "alert"));
    verifyBtn.disabled = false;
    verifyBtn.textContent = "Verify chain again";
    announce(result.verified ? "Audit chain verified" : "Audit chain broken");
  });

  const receipts = panel(`Receipts · ${entries.length}`, el("div", { class: "panel-body" },
    el("ul", { class: "timeline" }, ...entries.map((entry) =>
      el("li", {
        class: "tl-item",
        dataset: {
          kind: entry.kind === "approval" ? "approval" : entry.kind === "finding" ? "finding" : entry.kind === "conflict" ? "conflict" : undefined,
        },
      },
        el("span", { class: "tl-time" }, dt(entry.at)),
        el("span", { class: "tl-dot", "aria-hidden": "true" }),
        el("div", { class: "tl-body" },
          el("b", {}, entry.action),
          el("p", {}, `${entry.actor} · seq ${entry.seq}`),
          el("span", { class: "tl-hash" }, entry.hash)))))));

  const verification = panel("Verification", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
    out,
    note("What verification proves", "That the stored receipts have not been edited or reordered. It does not prove the underlying business decision was correct.", "")));

  const exportPanel = panel("Export", el("div", { class: "panel-body" },
    note("Read-only", "GET /v1/loans/{id}/audit/export returns the same receipts for an auditor. The fixture exports nothing to disk.", "")));

  return el("div", {},
    viewHead({
      crumb: loanCrumbs(loan),
      title: "Audit history",
      sub: "Every write is a receipt: actor, action, time and hash. Verification recomputes the chain rather than trusting the list.",
      actions: [verifyBtn],
    }),
    fixtureBanner(),
    loanTabs(loan, "audit"),
    el("div", { class: "split" },
      receipts,
      el("div", { class: "stack" }, verification, exportPanel)));
}

async function viewLoanAgent(loanId) {
  const loan = await adapter.getLoan(loanId);
  currentLoanId = loan.id;
  const runs = loan.agentRuns;
  const out = el("div", {});
  const runBtn = el("button", { class: "btn btn-primary", type: "button" }, "Start bounded run");

  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    runBtn.textContent = "Running…";
    out.replaceChildren(skeleton(2));
    const run = await adapter.startAgentRun(loan.id);
    if (run.status === "INVOCATION_OUTCOME_UNKNOWN") {
      out.replaceChildren(panel("Outcome unknown", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
        note("What happened", "INVOCATION_OUTCOME_UNKNOWN: the invocation crossed the network boundary but no receipt came back. The run may or may not have written.", "alert"),
        note("Why it matters", "Retrying blindly could duplicate a request or a proposal. The bounded capability set makes the possible writes knowable.", ""),
        note("What next", "Check the run, then the loan's tasks, proposals and audit receipts. Authorise another write only after that check.", ""),
        el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
          el("button", { class: "btn btn-oxide", type: "button", onclick: async () => {
            const resolved = await adapter.getAgentRun(loan.id, run.id);
            out.replaceChildren(panel("Run reconciled", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
              note("Resolved", `Run ${resolved.id} completed. Receipt ${resolved.receipt || "—"} was found in the audit chain; no duplicate write was made.`, "ok"),
              kv([
                ["Status", resolved.status],
                ["Steps", resolved.steps.join(" → ")],
                ["Receipt", resolved.receipt || "—", true],
              ]))));
            toast("Run reconciled after unknown outcome.", "ok");
          } }, "Check the run and the loan"),
          el("button", { class: "btn btn-ghost", type: "button", onclick: () => go(`#/loans/${loan.id}/audit`) }, "Open audit receipts")))));
      announce("Agent outcome unknown");
    } else {
      out.replaceChildren(panel("Run completed", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
        note("What happened", `Run ${run.id} completed with capabilities ${run.capabilities.join(", ")}. It explained findings and requested nothing it was not granted.`, "ok"),
        kv([
          ["Run", run.id],
          ["Status", run.status],
          ["Steps", run.steps.join(" → ")],
        ]))));
      toast("Bounded run completed.", "ok");
    }
    runBtn.disabled = false;
    runBtn.textContent = "Start bounded run";
  });

  const history = panel("Run history", runs.length
    ? el("div", { class: "panel-body" }, el("ul", { class: "timeline" }, ...runs.map((run) =>
        el("li", { class: "tl-item" },
          el("span", { class: "tl-time" }, dt(run.created_at)),
          el("span", { class: "tl-dot", "aria-hidden": "true" }),
          el("div", { class: "tl-body" }, el("b", {}, run.objective), el("p", {}, `${run.status} · ${run.capabilities.join(", ")}`))))))
    : empty("No runs yet", "A run is bounded by an explicit capability grant and writes with an idempotency key. Start one to see its steps.", null));

  const grant = panel("Capability grant", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
    kv([
      ["read_loan", "granted"],
      ["read_evidence", "granted"],
      ["explain", "granted"],
      ["request_task", "granted"],
      ["propose_correction", "not granted"],
      ["approve", "never"],
    ]),
    note("No model inference in this fixture", "The steps and receipts are fixture data. No model is called, and no write leaves the browser.", "alert")));

  return el("div", {},
    viewHead({
      crumb: loanCrumbs(loan),
      title: "Agent investigation",
      sub: "The agent runs under a bounded capability grant. It may read, explain and request evidence; it may not approve, release or exceed its grant.",
      actions: [runBtn],
    }),
    fixtureBanner(),
    loanTabs(loan, "agent"),
    el("div", { class: "split" },
      el("div", { class: "stack" }, out, history),
      grant));
}

async function viewSettings() {
  const me = await adapter.getMe();

  const members = panel("Members", el("div", { class: "panel-body flush" },
    el("div", { class: "table-wrap" },
      el("table", { class: "data", style: "min-width:460px" },
        el("thead", {}, el("tr", {}, el("th", {}, "Principal"), el("th", {}, "Role"), el("th", {}, "Credentials"))),
        el("tbody", {}, ...me.roles.map((role) =>
          el("tr", {},
            el("td", { class: "ref" }, `${role}-person`),
            el("td", {}, badge(role, role === "approver" ? "ok" : "muted")),
            el("td", { style: "color:var(--ink-3);font-size:11.5px" }, "digest stored · printed once at enrolment"))))))));

  const permissionRows = ["Create loan", "Upload disclosure", "Draft correction", "Approve proposal", "Verify audit"]
    .map((action, index) => el("tr", {},
      el("td", {}, action),
      el("td", {}, index <= 2 ? "yes" : "read"),
      el("td", {}, index === 3 || index === 4 ? "yes" : "read"),
      el("td", {}, index === 4 ? "yes" : "read")));

  const permissions = panel("Permissions", el("div", { class: "panel-body" },
    el("div", { class: "table-wrap" },
      el("table", { class: "data", style: "min-width:460px" },
        el("thead", {}, el("tr", {}, ...["Action", "Closer", "Approver", "Auditor"].map((heading) => el("th", {}, heading)))),
        el("tbody", {}, ...permissionRows)))));

  const organisation = panel("Organisation", el("div", { class: "panel-body" },
    kv([
      ["Tenant", me.tenant],
      ["Tenant id", me.tenant_id, true],
      ["Environment", "local · synthetic"],
      ["Release policy", "never allowed in this workspace", true],
    ])));

  const session = panel("Session", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
    kv([
      ["Acting as", ROLE_LABEL[state.role]],
      ["Principal", me.principal_id, true],
      ["Status", state.expired ? "expired" : "active"],
    ]),
    el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
      el("button", { class: "btn btn-danger", type: "button", onclick: () => { state.expired = true; FIXTURE_FLAGS.expired = true; toast("Session expired (fixture)."); render(); } }, "Expire session"),
      el("button", { class: "btn", type: "button", onclick: () => { state.expired = false; FIXTURE_FLAGS.expired = false; toast("Session restored.", "ok"); render(); } }, "Restore session"))));

  const governance = panel("Governance", el("div", { class: "panel-body", style: "display:grid;gap:10px" },
    note("Who may approve", "Any enrolled approver except the person who drafted the proposal. The check is enforced twice: in the interface and in the decision contract.", ""),
    note("What cannot be undone", "An approved proposal cannot be edited. A later correction needs a new proposal against the new version.", ""),
    note("Fixture boundary", "This prototype never contacts a backend and never writes a database.", "alert")));

  return el("div", {},
    viewHead({
      crumb: [el("a", { href: "#/overview" }, "Workspace"), el("span", {}, "/"), el("span", {}, "Settings")],
      title: "Organisation and access",
      sub: "Access is scoped by role. The interface mirrors the contract: an approver reads, a closer writes, an auditor verifies.",
    }),
    fixtureBanner(),
    el("div", { class: "split" },
      el("div", { class: "stack" }, organisation, members, permissions),
      el("div", { class: "stack" }, session, governance)));
}

/* ------------------------------------------------------------------ router */
const ROUTES = {
  overview: () => viewOverview(),
  loans: () => viewLoans(),
  "loan-new": () => viewLoanNew(),
  settings: () => viewSettings(),
};

async function render({ keepFocus = false } = {}) {
  const route = parseRoute();
  const token = (render.token = (render.token || 0) + 1);
  document.title = "V01 · " + (route.name === "overview" ? "Overview" : route.name.replaceAll("-", " ")) + " · Verdict lab";
  buildRail(route);

  if (state.expired) {
    view.replaceChildren(el("div", {}, viewHead({ title: "Session expired" }), fixtureBanner(), reauth()));
    return;
  }

  view.replaceChildren(el("div", { class: "panel", "aria-busy": "true" }, skeleton(5)));
  try {
    let node;
    if (ROUTES[route.name]) node = await ROUTES[route.name]();
    else if (route.name.startsWith("loan-")) {
      const map = {
        "loan-summary": viewLoanSummary, "loan-evidence": viewLoanEvidence, "loan-findings": viewLoanFindings,
        "loan-upload": viewLoanUpload, "loan-tasks": viewLoanTasks, "loan-proposal": viewLoanProposal,
        "loan-approval": viewLoanApproval, "loan-audit": viewLoanAudit, "loan-agent": viewLoanAgent,
      };
      node = await map[route.name](route.loanId);
    } else {
      node = el("div", {}, viewHead({ title: "Not found" }), empty("That route does not exist", "The workspace has no screen at this address.", el("a", { class: "btn", href: "#/overview" }, "Back to overview")));
    }
    if (token !== render.token) return;
    view.replaceChildren(node);
    if (!keepFocus) {
      view.querySelector("h1")?.focus?.({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    }
    buildRail(route);
    roleSelect.setAttribute("aria-label", `Acting identity: ${ROLE_LABEL[state.role]}`);
  } catch (error) {
    if (token !== render.token) return;
    if (error.status === 401) { state.expired = true; view.replaceChildren(reauth()); return; }
    view.replaceChildren(el("div", {},
      viewHead({ title: error.status === 404 ? "Loan not found" : "Something went wrong" }),
      el("div", { class: "panel" }, el("div", { class: "panel-body", style: "display:grid;gap:12px" },
        note(error.status === 404 ? "Missing resource" : "Request failed", `${error.message} No state changed.`, "alert"),
        el("div", { style: "display:flex;gap:8px" },
          el("button", { class: "btn", type: "button", onclick: () => render() }, "Retry"),
          el("a", { class: "btn btn-ghost", href: "#/loans" }, "Back to portfolio"))))));
  }
}

roleSelect.addEventListener("change", () => {
  state.role = roleSelect.value;
  toast(`Acting as ${ROLE_LABEL[state.role]} (fixture identity).`);
  render();
});

document.getElementById("menu-btn").addEventListener("click", () => {
  const open = rail.dataset.open === "true";
  rail.dataset.open = String(!open);
  document.getElementById("menu-btn").setAttribute("aria-expanded", String(!open));
});

window.addEventListener("hashchange", () => render());
window.addEventListener("DOMContentLoaded", () => {});

try {
  state.me = await adapter.getMe();
} catch (error) {
  if (error.status === 401) state.expired = true;
}
render();
