/* V06 · app.js — workspace shell, router, screens.
   Fixture-backed. No network. Every state below is rendered from the adapter. */

import { createAdapter } from "./fixtures.js?v=6";
import {
  h, money, esc, badge, dateTime, dateOnly, sheet, toast, announce, confirmDialog,
  loadingBlock, READINESS_TONE, READINESS_LABEL, debounce,
} from "./ui.js?v=6";
import { createRecordScreens } from "./screens.js?v=10";

const adapter = createAdapter();
const state = {
  me: null,
  loan: null,
  expired: false,
  emptyOrg: false,
  filters: { q: "", readiness: "ALL", sort: "updated", page: 1 },
  upload: { busy: false, progress: 0, result: null, error: null },
  agent: { busy: false, result: null, error: null, capability: "evidence:read" },
  verify: null,
  tampered: false,
  reauthBusy: false,
  demoNotice: null,
};

const view = document.getElementById("view");
const spine = document.getElementById("spine-nav");
const mobileStrip = document.getElementById("mobile-strip");
const crumbs = document.getElementById("crumbs");
const roleSelect = document.getElementById("role-select");
const sessionPill = document.getElementById("session-pill");
const orgName = document.getElementById("org-name");
const whoName = document.getElementById("who-name");
const whoDot = document.getElementById("who-dot");

let token = 0;

/* ————————————————————————————————— permissions ——————————————— */

const can = (action, me = state.me) => {
  if (!me) return false;
  const role = me.role;
  if (role === "auditor") return action === "read" || action === "audit:verify";
  if (role === "insurance_peer") return action === "read" || action === "tasks:submit";
  if (role === "approver") return ["read", "decisions:write", "audit:verify"].includes(action);
  if (role === "closer") return ["read", "loans:write", "artifacts:write", "proposals:write", "tasks:write"].includes(action);
  return action === "read";
};

const restriction = (title, message, next) =>
  h("div", { class: "restricted" },
    h("p", { class: "eyebrow" }, "Permission restriction"),
    h("h2", { style: "font-size:var(--step-3);margin-bottom:8px" }, title),
    h("p", { style: "color:var(--text-dim);font-size:13px;max-width:62ch" }, message),
    next ? h("p", { style: "font-size:13px;margin-top:10px" }, next) : null);

/* ————————————————————————————————— shell ——————————————— */

const GLOBAL_NAV = [
  { route: "#/overview", label: "Overview", icon: "01" },
  { route: "#/loans", label: "Portfolio", icon: "02" },
  { route: "#/loans/new", label: "New loan", icon: "03" },
  { route: "#/settings", label: "Settings", icon: "04" },
];

const LOAN_NAV = [
  { suffix: "", label: "Record", icon: "01" },
  { suffix: "/evidence", label: "Evidence", icon: "02" },
  { suffix: "/findings", label: "Findings", icon: "03" },
  { suffix: "/upload", label: "Closing Disclosure", icon: "04" },
  { suffix: "/tasks", label: "Counterparty requests", icon: "05" },
  { suffix: "/proposal", label: "Correction proposal", icon: "06" },
  { suffix: "/approval", label: "Authorization", icon: "07" },
  { suffix: "/audit", label: "Audit history", icon: "08" },
  { suffix: "/agent", label: "Agent run", icon: "09" },
];

function navItem({ route, label, icon, short, flag }, activeRoute) {
  return h("a", {
    href: route,
    "aria-current": activeRoute === route ? "page" : null,
    onclick: () => { if (location.hash === route) route_(); },
  },
  h("i", {}, icon),
  h("span", {}, short || label),
  flag ? h("em", {}, flag) : null);
}

function renderSpine(activeRoute, loan) {
  spine.innerHTML = "";
  spine.append(h("div", { class: "spine__label" }, "Workspace"));
  const group = h("div", { class: "spine__group" });
  for (const item of GLOBAL_NAV) group.append(navItem(item, activeRoute));
  spine.append(group);

  if (loan) {
    const record = h("div", { class: "spine__group" });
    record.append(h("div", { class: "spine__label" }, `${loan.external_ref} · v${loan.version}`));
    for (const item of LOAN_NAV) {
      record.append(navItem({
        route: `#/loans/${loan.id}${item.suffix}`,
        label: item.label,
        short: item.label,
        icon: item.icon,
        flag: item.suffix === "" && loan.readiness === "BLOCKED" ? "!" : null,
      }, activeRoute));
    }
    spine.append(record);
  }

  mobileStrip.innerHTML = "";
  const items = loan
    ? [{ route: "#/loans", label: "Portfolio" }, ...LOAN_NAV.filter((item) => item.suffix !== "").map((item) => ({ route: `#/loans/${loan.id}${item.suffix}`, label: item.label.split(" ")[0] }))]
    : GLOBAL_NAV.map((item) => ({ route: item.route, label: item.label }));
  for (const item of items) {
    mobileStrip.append(h("a", {
      href: item.route,
      "aria-current": activeRoute === item.route ? "page" : null,
    }, item.label));
  }
}

function setChrome() {
  const me = state.me;
  orgName.textContent = me.org.name;
  whoName.textContent = `${me.name} · ${me.role.replace("_", " ")}`;
  whoDot.dataset.expired = state.expired ? "true" : "false";
  sessionPill.dataset.tone = state.expired ? "bad" : "ok";
  sessionPill.textContent = state.expired ? "Session expired" : "Session active";
  roleSelect.value = me.role;
}

/* ————————————————————————————————— router ——————————————— */

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean);
  if (!parts.length) return { name: "overview", parts: [] };
  if (parts[0] === "loans" && parts[1] === "new") return { name: "new", parts };
  if (parts[0] === "loans" && parts[1]) {
    return { name: parts[2] || "record", parts, loanId: parts[1] };
  }
  if (parts[0] === "settings") return { name: "settings", parts };
  if (parts[0] === "overview") return { name: "overview", parts };
  if (parts[0] === "loans") return { name: "portfolio", parts };
  return { name: "notfound", parts };
}

const canonical = (route) => {
  if (route.name === "overview") return "#/overview";
  if (route.name === "portfolio") return "#/loans";
  if (route.name === "new") return "#/loans/new";
  if (route.name === "settings") return "#/settings";
  if (route.loanId) {
    const suffix = LOAN_NAV.find((item) => item.suffix.replace("/", "") === route.name);
    return `#/loans/${route.loanId}${suffix ? suffix.suffix : ""}`;
  }
  return "#/overview";
};

async function route_() {
  const mine = ++token;
  const route = parseRoute();
  const activeRoute = canonical(route);
  state.demoNotice = null;
  view.setAttribute("aria-busy", "true");
  view.innerHTML = "";
  view.append(loadingBlock("Reading the record"));

  try {
    state.me = await adapter.getMe();
  } catch (error) {
    if (error.status === 401) {
      state.expired = true;
      renderSpine(activeRoute, null);
      renderSessionExpired();
      return;
    }
    throw error;
  }
  if (mine !== token) return;
  state.expired = false;
  setChrome();

  const needsLoan = Boolean(route.loanId);
  let loan = null;
  if (needsLoan) {
    try {
      loan = await adapter.getLoan(route.loanId);
      state.loan = loan;
    } catch (error) {
      if (error.status === 401) { state.expired = true; renderSessionExpired(); return; }
      renderSpine(activeRoute, null);
      renderError(error, activeRoute);
      view.removeAttribute("aria-busy");
      return;
    }
  }
  if (mine !== token) return;

  renderSpine(activeRoute, loan);
  view.setAttribute("aria-busy", "false");
  view.innerHTML = "";
  setBreadcrumb(loan, route);

  try {
    switch (route.name) {
      case "overview": await screenOverview(); break;
      case "portfolio": await screenPortfolio(); break;
      case "new": await screenNewLoan(); break;
      case "record": await screenRecord(loan); break;
      case "evidence": await screenEvidence(loan); break;
      case "findings": await screenFindings(loan); break;
      case "upload": await screenUpload(loan); break;
      case "tasks": await screenTasks(loan); break;
      case "proposal": await screenProposal(loan); break;
      case "approval": await screenApproval(loan); break;
      case "audit": await screenAudit(loan); break;
      case "agent": await screenAgent(loan); break;
      case "settings": await screenSettings(); break;
      default: screenNotFound();
    }
  } catch (error) {
    renderError(error, activeRoute);
  }
  view.focus({ preventScroll: true });
}

function setBreadcrumb(loan, route) {
  crumbs.innerHTML = "";
  crumbs.append(h("a", { href: "#/loans" }, "Portfolio"));
  crumbs.append(h("span", {}, "/"));
  if (loan) {
    crumbs.append(h("a", { href: `#/loans/${loan.id}` }, loan.external_ref));
    const label = LOAN_NAV.find((item) => item.suffix.replace("/", "") === route.name)?.label;
    if (label) { crumbs.append(h("span", {}, "/")); crumbs.append(h("span", { style: "color:var(--text)" }, label)); }
  } else {
    crumbs.append(h("span", { style: "color:var(--text)" },
      route.name === "new" ? "New loan" : route.name === "settings" ? "Settings" : route.name === "overview" ? "Overview" : "Portfolio"));
  }
}

function renderError(error, activeRoute) {
  view.innerHTML = "";
  view.append(h("div", { class: "state-block" },
    h("p", { class: "eyebrow" }, error.status ? `HTTP ${error.status} · ${error.code}` : "Unexpected state"),
    h("h2", {}, error.status === 404 ? "This record is not available" : "The workspace could not complete that request"),
    h("p", {}, error.message || "Unknown error."),
    error.detail ? h("p", { class: "mono", style: "font-size:12px" }, error.detail) : null,
    h("div", { class: "actions" },
      h("button", { class: "btn btn--primary", type: "button", onclick: () => route_() }, "Try again"),
      h("a", { class: "btn", href: activeRoute === "#/overview" ? "#/loans" : "#/overview" }, "Back to safety"))));
}

function renderSessionExpired() {
  view.innerHTML = "";
  view.append(h("div", { class: "state-block" },
    h("p", { class: "eyebrow" }, "HTTP 401 · SESSION_EXPIRED"),
    h("h2", {}, "Your session expired"),
    h("p", {}, "The bearer token is no longer accepted. Nothing you typed was saved. Re-authenticate to reopen the record you were on — the workspace will return to the same route."),
    h("div", { class: "actions" },
      h("button", {
        class: "btn btn--primary", type: "button",
        onclick: async () => {
          adapter.expireSession(false);
          state.expired = false;
          toast("Session restored", "Fixture re-authentication applied for this tab.", "ok");
          await route_();
        },
      }, "Re-authenticate (fixture)"),
      h("a", { class: "btn", href: "index.html" }, "Leave the workspace"))));
}

function screenNotFound() {
  view.append(h("div", { class: "state-block" },
    h("p", { class: "eyebrow" }, "404"),
    h("h2", {}, "No screen at this address"),
    h("p", {}, "The route does not exist in this prototype. Use the record spine, or return to the portfolio."),
    h("div", { class: "actions" }, h("a", { class: "btn btn--primary", href: "#/overview" }, "Go to overview"))));
}

/* ————————————————————————————————— shared fragments ——————————————— */

const pageHead = (eyebrow, title, lede, actions = []) =>
  h("div", { class: "page-head" },
    h("div", {}, h("p", { class: "eyebrow" }, eyebrow), h("h1", {}, title), lede ? h("p", {}, lede) : null),
    actions.length ? h("div", { class: "page-actions" }, ...actions) : null);

const stat = (label, value, tone, note) =>
  h("dl", { class: "stat", "data-tone": tone || null },
    h("dt", {}, label), h("dd", {}, value), note ? h("small", {}, note) : null);

const readinessBadge = (loan) =>
  badge(READINESS_LABEL[loan.readiness] || loan.readiness, READINESS_TONE[loan.readiness] || "neutral");

const releaseBadge = () => badge("release_allowed: false", "bad");

const emptyState = (eyebrow, title, message, actions) =>
  h("div", { class: "state-block" },
    h("p", { class: "eyebrow" }, eyebrow),
    h("h2", {}, title),
    h("p", {}, message),
    actions ? h("div", { class: "actions" }, ...actions) : null);

/* ————————————————————————————————— 01 overview ——————————————— */

async function screenOverview() {
  const dashboard = await adapter.getDashboard();

  if (state.emptyOrg) {
    view.append(
      pageHead("Overview", "A new organisation", "Nothing has been filed yet. A workspace starts empty; loans and evidence arrive from the operating roles."),
      h("div", { class: "grid grid-3" },
        stat("Loans", "0", null, "no records yet"),
        stat("Cure held", money(0), null, "nothing to hold"),
        stat("Readiness", "—", null, "no case in review")),
      emptyState("Empty portfolio", "This organisation has no loans",
        "Create a synthetic loan to start the evidence chain, or return to the populated fixture organisation in Settings.",
        [h("a", { class: "btn btn--primary", href: "#/loans/new" }, "Create a loan"),
         h("a", { class: "btn", href: "#/settings" }, "Open settings")]));
    return;
  }

  view.append(pageHead("Overview", `${dashboard.organisation.name}`,
    "Internal readiness only. Every record stays at release_allowed=false; readiness is not funding, delivery or legal effect.",
    [h("a", { class: "btn btn--primary", href: "#/loans/new" }, "New synthetic loan")]));

  view.append(h("div", { class: "grid grid-4" },
    stat("Records", String(dashboard.counts.total), null, "visible to this principal"),
    stat("Blocked", String(dashboard.counts.blocked), dashboard.counts.blocked ? "bad" : "ok", "cure or evidence outstanding"),
    stat("Cure held", money(dashboard.cure_held), dashboard.cure_held ? "bad" : "ok", "sum of open findings"),
    stat("Ready for review", String(dashboard.counts.ready), "ok", "internal state only")));

  const queue = h("tbody");
  for (const row of dashboard.queue) {
    const loan = await adapter.getLoan(row.id);
    queue.append(h("tr", {},
      h("td", {}, h("a", { href: `#/loans/${row.id}`, class: "mono" }, row.external_ref)),
      h("td", {}, row.borrower),
      h("td", { class: "num" }, money(row.amount, { cents: false })),
      h("td", {}, readinessBadge(loan)),
      h("td", { class: "num" }, money(loan.evaluation?.cure_held || 0))));
  }

  const recent = h("ol", { class: "timeline" });
  for (const event of dashboard.recent.slice(0, 5)) {
    recent.append(h("li", {},
      h("span"),
      h("span", { class: "pip" }, "·"),
      h("span", {}, h("b", {}, event.action.replaceAll(".", " · ")), h("small", {}, `${event.actor} · ${event.external_ref}`)),
      h("time", {}, dateTime(event.at))));
  }

  view.append(h("div", { class: "split", style: "margin-top:16px" },
    h("section", { class: "card" },
      h("div", { class: "actions", style: "justify-content:space-between;margin-bottom:12px" },
        h("h2", {}, "Needs attention"),
        h("a", { href: "#/loans", class: "mono", style: "font-size:11px" }, "All records →")),
      h("div", { class: "table-wrap" },
        h("table", { class: "data" },
          h("thead", {}, h("tr", {}, h("th", {}, "Case"), h("th", {}, "Borrower"), h("th", { class: "num" }, "Amount"), h("th", {}, "Readiness"), h("th", { class: "num" }, "Cure"))),
          queue))),
    h("aside", { class: "grid" },
      h("div", { class: "card" },
        h("h2", {}, "Recent receipts"),
        h("p", { style: "font-size:12px;color:var(--text-faint);margin:6px 0 12px" }, "Newest audit events across the portfolio."),
        recent),
      h("div", { class: "note", "data-tone": "bad" },
        h("i", {}, "!"),
        h("div", {}, h("strong", {}, "Release is never allowed here"),
          "The workspace records readiness for external review. It does not authorize funding, delivery or a legally operative release.")))));
}

/* ————————————————————————————————— 02 portfolio ——————————————— */

async function screenPortfolio() {
  const me = state.me;
  if (me.role === "insurance_peer") {
    const result = await adapter.listLoans({ pageSize: 50 });
    view.append(pageHead("Portfolio", "Your assigned cases",
      "You are enrolled as a counterparty. Only cases with a request assigned to you are visible."));
    const list = h("div", { class: "grid" });
    for (const item of result.items) {
      const loan = await adapter.getLoan(item.id);
      const task = loan.tasks.find((entry) => entry.assignee === "insurance-person");
      list.append(h("div", { class: "card" },
        h("div", { class: "actions", style: "justify-content:space-between" },
          h("div", {}, h("p", { class: "eyebrow" }, loan.external_ref), h("h3", {}, loan.borrower)),
          badge(task?.state || "NO TASK", task?.state === "SUBMITTED" ? "ok" : "warn")),
        h("p", { style: "font-size:13px;color:var(--text-dim)" }, task ? task.title : "No open request."),
        h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/tasks` }, "Open request")));
    }
    view.append(list);
    return;
  }

  const filters = state.filters;
  const results = await adapter.listLoans(filters);

  const search = h("input", {
    type: "search", value: filters.q, placeholder: "Reference, borrower or address", "aria-label": "Search loans",
    oninput: debounce((event) => { state.filters.q = event.target.value; state.filters.page = 1; route_(); }, 260),
  });
  const readiness = h("select", {
    "aria-label": "Filter by readiness",
    onchange: (event) => { state.filters.readiness = event.target.value; state.filters.page = 1; route_(); },
  }, ...[["ALL", "All readiness"], ["BLOCKED", "Blocked"], ["IN_REVIEW", "In review"], ["INCOMPLETE", "Incomplete"], ["READY_FOR_EXTERNAL_REVIEW", "Ready for review"]]
    .map(([value, label]) => h("option", { value, selected: filters.readiness === value ? true : null }, label)));

  const sort = h("select", {
    "aria-label": "Sort loans",
    onchange: (event) => { state.filters.sort = event.target.value; route_(); },
  }, ...[["updated", "Recently updated"], ["amount", "Largest amount"], ["borrower", "Borrower A–Z"]]
    .map(([value, label]) => h("option", { value, selected: filters.sort === value ? true : null }, label)));

  view.append(pageHead("Portfolio", "Records under reconciliation",
    "Search and filter are literal: references, borrower names and addresses. Pagination follows the workspace cursor shape.",
    [
      h("a", { class: "btn", href: "#/settings" }, state.emptyOrg ? "Fixture organisation" : "Empty organisation"),
      h("a", { class: "btn btn--primary", href: "#/loans/new" }, "New synthetic loan"),
    ]));

  view.append(h("div", { class: "toolbar" },
    h("div", { class: "field", style: "flex:1 1 260px" }, h("label", { for: "loan-search" }, "Search"), search),
    h("div", { class: "field" }, h("label", { for: "readiness" }, "Readiness"), readiness),
    h("div", { class: "field" }, h("label", { for: "sort" }, "Sort"), sort),
    h("button", { class: "btn btn--sm", type: "button", onclick: () => { state.filters = { q: "", readiness: "ALL", sort: "updated", page: 1 }; route_(); } }, "Reset")));
  search.id = "loan-search";

  if (results.empty) {
    view.append(emptyState(
      state.emptyOrg ? "Empty organisation" : "No matches",
      state.emptyOrg ? "No loans have been filed in this organisation" : "No record matches those filters",
      state.emptyOrg
        ? "A new workspace starts with an empty collection. Create a synthetic loan, or switch back to the populated fixture organisation."
        : "Clear the search and filters, or check the reference format (SYN-YYYY-NNNN).",
      [h("button", { class: "btn", type: "button", onclick: () => { state.filters = { q: "", readiness: "ALL", sort: "updated", page: 1 }; route_(); } }, "Clear filters"),
       h("a", { class: "btn btn--primary", href: "#/loans/new" }, "Create a loan")]));
    return;
  }

  const body = h("tbody");
  for (const item of results.items) {
    const loan = await adapter.getLoan(item.id);
    body.append(h("tr", {},
      h("td", {}, h("a", { href: `#/loans/${item.id}`, class: "mono" }, item.external_ref)),
      h("td", {}, h("div", {}, item.borrower), h("div", { style: "font-size:11.5px;color:var(--text-faint)" }, loan.property)),
      h("td", { class: "num" }, money(item.amount, { cents: false })),
      h("td", {}, readinessBadge(loan)),
      h("td", { class: "num" }, item.findings ? String(item.findings) : "0"),
      h("td", { class: "num" }, money(item.cure_held)),
      h("td", { class: "num", style: "color:var(--text-faint);font-size:11.5px" }, dateOnly(item.updated_at))));
  }

  view.append(h("div", { class: "table-wrap" },
    h("table", { class: "data" },
      h("thead", {}, h("tr", {},
        h("th", {}, "Case"), h("th", {}, "Borrower / property"), h("th", { class: "num" }, "Amount"),
        h("th", {}, "Readiness"), h("th", { class: "num" }, "Findings"), h("th", { class: "num" }, "Cure held"), h("th", { class: "num" }, "Updated"))),
      body)));

  const pager = h("div", { class: "actions", style: "justify-content:space-between;margin-top:12px" },
    h("span", { class: "mono", style: "font-size:11px;color:var(--text-faint)" },
      `${results.total} record${results.total === 1 ? "" : "s"} · page ${results.page} of ${results.pages}`),
    h("div", { class: "actions" },
      h("button", {
        class: "btn btn--sm", type: "button", disabled: results.page <= 1 ? true : null,
        onclick: () => { state.filters.page = Math.max(1, results.page - 1); route_(); },
      }, "← Previous"),
      h("button", {
        class: "btn btn--sm", type: "button", disabled: results.page >= results.pages ? true : null,
        onclick: () => { state.filters.page = Math.min(results.pages, results.page + 1); route_(); },
      }, "Next →")));
  view.append(pager);
}

/* ————————————————————————————————— 03 new loan ——————————————— */

async function screenNewLoan() {
  if (!can("loans:write")) {
    view.append(pageHead("New loan", "Create a synthetic loan", "Intake is restricted to the closer principal."),
      restriction("Your principal cannot create loans",
        `You are acting as ${state.me.role.replace("_", " ")}. Only a closer may open a case; an approver, auditor or counterparty cannot.`,
        "Switch principal to Synthetic Closer in the header, then return to this screen."));
    return;
  }

  const fields = {
    external_ref: h("input", { id: "ref", name: "external_ref", placeholder: "SYN-2026-0301", autocomplete: "off" }),
    borrower: h("input", { id: "borrower", name: "borrower", placeholder: "Synthetic Borrower", autocomplete: "off" }),
    amount: h("input", { id: "amount", name: "amount", type: "number", min: "1000", step: "100", placeholder: "350000" }),
    rate: h("input", { id: "rate", name: "rate", type: "number", min: "0", max: "15", step: "0.125", value: "6.5" }),
    property: h("input", { id: "property", name: "property", placeholder: "1 Example Street, Columbus, OH", autocomplete: "off" }),
  };
  const errors = {};
  const errorFor = (name) => {
    const node = h("p", { class: "field__error", id: `err-${name}`, role: "alert" });
    errors[name] = node;
    return node;
  };
  const field = (name, label, control, hint) =>
    h("div", { class: "field", id: `field-${name}` },
      h("label", { for: control.id }, label), control, hint ? h("p", { class: "field__hint" }, hint) : null, errorFor(name));

  const form = h("form", { class: "grid", novalidate: true },
    h("div", { class: "grid grid-2" },
      field("external_ref", "Synthetic case reference", fields.external_ref, "Must start with SYN-."),
      field("borrower", "Borrower (synthetic)", fields.borrower)),
    h("div", { class: "grid grid-3" },
      field("amount", "Loan amount (USD)", fields.amount),
      field("rate", "Note rate (%)", fields.rate),
      field("property", "Property", fields.property)),
    h("div", { class: "note", "data-tone": "info" },
      h("i", {}, "i"),
      h("div", {}, h("strong", {}, "Idempotency"),
        h("span", { class: "mono" }, "POST /v1/loans"), " is sent with an idempotency key so a retried submit returns the original receipt instead of a second loan.")),
    h("div", { class: "actions" },
      h("button", { class: "btn btn--primary", type: "submit" }, "Create loan"),
      h("a", { class: "btn", href: "#/loans" }, "Cancel")));

  const setError = (name, message) => {
    const node = errors[name];
    node.textContent = message || "";
    document.getElementById(`field-${name}`).dataset.invalid = message ? "true" : "false";
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    Object.keys(errors).forEach((name) => setError(name, ""));
    const payload = {
      external_ref: fields.external_ref.value.trim(),
      borrower: fields.borrower.value.trim(),
      amount: Number(fields.amount.value),
      rate: Number(fields.rate.value),
      property: fields.property.value.trim(),
    };
    let valid = true;
    if (!/^SYN-[A-Za-z0-9-]{3,}$/.test(payload.external_ref)) { setError("external_ref", "Begin with SYN- and at least four characters."); valid = false; }
    if (payload.borrower.length < 2) { setError("borrower", "A synthetic borrower label is required."); valid = false; }
    if (!(payload.amount >= 1000)) { setError("amount", "Enter an amount of at least $1,000."); valid = false; }
    if (!(payload.rate >= 0 && payload.rate <= 15)) { setError("rate", "Enter a rate between 0 and 15%."); valid = false; }
    if (!valid) {
      toast("Nothing was submitted", "Correct the highlighted fields; the contract validates before intake.", "bad");
      form.querySelector("[data-invalid='true'] input")?.focus();
      return;
    }
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    submit.textContent = "Creating…";
    try {
      const created = await adapter.createLoan(payload);
      toast("Loan created", `${created.external_ref} · version ${created.version} · idempotency ${created.idempotency_key}`, "ok", 7000);
      location.hash = `#/loans/${created.id}`;
    } catch (error) {
      submit.disabled = false;
      submit.textContent = "Create loan";
      if (error.code === "DUPLICATE_REFERENCE") {
        setError("external_ref", error.message);
        announce(error.message);
      } else if (error.status === 401) {
        state.expired = true;
        renderSessionExpired();
      } else {
        toast("The loan was not created", error.message, "bad");
      }
    }
  });

  view.append(pageHead("New loan", "Open a synthetic case",
    "A loan starts as a draft with no evidence. The Loan Estimate is entered next; the Closing Disclosure is rejected until it exists."),
    h("div", { class: "split" }, h("div", { class: "card" }, form),
      h("aside", { class: "grid" },
        h("div", { class: "card" }, h("h2", {}, "What the contract enforces"),
          h("ul", { style: "padding-left:18px;font-size:13px;color:var(--text-dim);display:grid;gap:8px;margin-top:10px" },
            h("li", {}, "external_ref must begin with SYN-."),
            h("li", {}, "Idempotency-Key is required on create."),
            h("li", {}, "A duplicate reference returns 409, not a second case."),
            h("li", {}, "Readiness begins INCOMPLETE; release_allowed begins false."))),
        h("div", { class: "note", "data-tone": "info" }, h("i", {}, "i"),
          h("div", {}, h("strong", {}, "Fixture adapter"), "This form writes to the in-memory fixture collection only. Nothing leaves the browser.")))));
}

/* ————————————————————————————————— 04 settings ——————————————— */

async function screenSettings() {
  const me = state.me;
  const members = h("tbody");
  for (const member of adapter._state.members) {
    members.append(h("tr", {},
      h("td", {}, member.name),
      h("td", {}, h("span", { class: "mono", style: "font-size:11.5px" }, member.principal_id)),
      h("td", {}, badge(member.role.replace("_", " "), member.role === "approver" ? "info" : "neutral")),
      h("td", {}, member.role === me.role ? badge("this principal", "warn") : badge("active", "ok"))));
  }

  view.append(pageHead("Settings", "Organisation and access",
    "Identity is enrolled by the database operator, not by the application. Roles are independent: the approver is a different person from the closer."));

  view.append(h("div", { class: "grid grid-2" },
    h("section", { class: "card" },
      h("h2", {}, "Organisation"),
      h("dl", { class: "kv", style: "margin-top:14px" },
        h("dt", {}, "Name"), h("dd", {}, me.org.name),
        h("dt", {}, "Tenant"), h("dd", {}, h("span", { class: "mono" }, me.org.tenant_id)),
        h("dt", {}, "Environment"), h("dd", {}, h("span", { class: "mono" }, me.org.environment)),
        h("dt", {}, "Initialised"), h("dd", {}, dateOnly(me.org.initialized_at))),
      h("div", { class: "actions", style: "margin-top:16px" },
        h("button", {
          class: "btn btn--sm", type: "button",
          onclick: async () => {
            state.emptyOrg = !state.emptyOrg;
            adapter.setEmptyOrg(state.emptyOrg);
            toast(state.emptyOrg ? "Switched to an empty organisation" : "Back to the populated fixture",
              state.emptyOrg ? "Every list renders its empty state." : "Four synthetic loans are visible again.", "ok");
            await route_();
          },
        }, state.emptyOrg ? "Return to populated organisation" : "View an empty organisation"),
        h("button", {
          class: "btn btn--sm btn--danger", type: "button",
          onclick: async () => { adapter.expireSession(true); state.expired = true; await route_(); },
        }, "Expire this session"))),
    h("section", { class: "card" },
      h("h2", {}, "Session"),
      h("dl", { class: "kv", style: "margin-top:14px" },
        h("dt", {}, "Principal"), h("dd", {}, h("span", { class: "mono" }, me.principal_id)),
        h("dt", {}, "Capabilities"), h("dd", {}, h("div", { class: "actions" }, ...me.capabilities.map((cap) => badge(cap, "neutral")))),
        h("dt", {}, "Expires"), h("dd", {}, dateTime(me.session.expires_at)),
        h("dt", {}, "State"), h("dd", {}, badge(me.session.state, me.session.state === "active" ? "ok" : "bad"))),
      h("p", { style: "font-size:12.5px;color:var(--text-faint);margin-top:14px" },
        "Expiring the session makes every read return 401 until you re-authenticate from the guard panel — the same path a stale tab takes.")))
  );

  view.append(h("section", { class: "card", style: "margin-top:16px" },
    h("h2", {}, "Members"),
    h("p", { style: "font-size:12.5px;color:var(--text-dim);margin:6px 0 14px" },
      "Propose and approve are separate capabilities. Switching principal in the header re-evaluates every screen."),
    h("div", { class: "table-wrap" },
      h("table", { class: "data" },
        h("thead", {}, h("tr", {}, h("th", {}, "Name"), h("th", {}, "Principal"), h("th", {}, "Role"), h("th", {}, "Status"))),
        members))));

  view.append(h("section", { class: "card", style: "margin-top:16px" },
    h("h2", {}, "State lab"),
    h("p", { style: "font-size:12.5px;color:var(--text-dim);margin:6px 0 14px" }, "Each state is reachable from its natural action; these shortcuts exist so a reviewer can reach them quickly."),
    h("div", { class: "actions" },
      h("a", { class: "btn btn--sm", href: "#/loans" }, "Empty portfolio"),
      h("a", { class: "btn btn--sm", href: "#/loans/new" }, "Validation errors"),
      h("a", { class: "btn btn--sm", href: "#/loans/loan_0211/upload" }, "Missing evidence"),
      h("a", { class: "btn btn--sm", href: "#/loans/loan_0203/evidence" }, "Processing"),
      h("a", { class: "btn btn--sm", href: "#/loans/loan_0142/proposal" }, "Stale proposal · 409"),
      h("a", { class: "btn btn--sm", href: "#/loans/loan_0142/agent" }, "Uncertain agent outcome"),
      h("a", { class: "btn btn--sm", href: "#/loans/loan_0142/audit" }, "Tampered audit chain"),
      h("a", { class: "btn btn--sm", href: "#/loans/loan_0188/findings" }, "Clean record"))));
}

/* ————————————————————————————————— record screens, wired ——————————————— */

const recordScreens = createRecordScreens({
  adapter, state, view, can, h, money, badge, dateTime, dateOnly, sheet, toast, announce,
  confirmDialog, pageHead, stat, readinessBadge, releaseBadge, emptyState, restriction, refresh: route_,
});

const {
  screenRecord, screenEvidence, screenFindings, screenUpload, screenTasks,
  screenProposal, screenApproval, screenAudit, screenAgent,
} = recordScreens;

/* ————————————————————————————————— boot ——————————————— */

roleSelect.addEventListener("change", async (event) => {
  adapter.setRole(event.target.value);
  state.me = null;
  state.verify = null;
  toast("Principal changed", `Acting as ${event.target.value.replace("_", " ")}. Every screen re-evaluates its permissions.`, "warn");
  await route_();
});

window.addEventListener("hashchange", () => {
  state.verify = null;
  route_();
});

// Deep links may name a principal, e.g. app.html?role=approver#/loans/loan_0142/approval.
const initialRole = new URLSearchParams(location.search).get("role");
if (["closer", "approver", "auditor", "insurance_peer"].includes(initialRole || "")) {
  adapter.setRole(initialRole);
}

if (!location.hash) location.replace("#/overview");
route_();
