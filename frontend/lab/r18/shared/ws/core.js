/* Verdict Round 11 workspace runtime.
 *
 * One functional core: the same API client, session, permission set and
 * contracts as the accepted Round 9 application. What differs between the two
 * candidates is composition, not behaviour.
 *
 * The frontend never recomputes authoritative financial values. Differences,
 * cures and tolerances are read from the evaluation payload; the only
 * arithmetic performed here is presentational layout.
 */
import { api, ApiError } from "../../../r7/core/api.js";
import { store, loadSession, signOut } from "../../../r7/core/state.js";
import { esc } from "../../../r7/core/components.js";
import {
  money, percent, shortDate, dateTime, ago, titleCase, readinessLabel,
} from "../../../r7/core/format.js";

export { api, store, loadSession, signOut, esc };
export { money, percent, shortDate, dateTime, ago, titleCase, readinessLabel };

/* A task receipt is a server record, not a copy kept by the browser. The task
 * list exposes the submission identity; this reads the authorized projection.
 * A fresh session uses the same two reads. */
export async function taskReceipt(taskId, submissionId) {
  let response;
  try {
    response = await fetch(`/v1/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(submissionId)}`, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
  } catch (error) {
    const offline = new ApiError(0, { code: "WORKSPACE_UNAVAILABLE", message: "The local workspace is not reachable on this origin." });
    offline.cause = error;
    throw offline;
  }
  const text = await response.text();
  let payload = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = { message: text }; }
  }
  if (!response.ok) throw new ApiError(response.status, payload);
  return payload;
}

export const comp = document.documentElement.dataset.composition === "ledger" ? "ledger" : "instrument";

export const me = () => store.me || {};
export const role = () => me().role || "";
export const principal = () => me().principal_id || "";
export const actions = () => me().actions || [];
export const can = (action) => actions().includes(action);
export const isPeer = () => Boolean(me().peer) || role() === "counterparty";
export const isAdmin = () => role() === "org_admin";
export const canLoans = () => can("loan.read") || ["closer", "approver", "auditor"].includes(role());
export const canCreateLoan = () => can("loan.create") || role() === "closer";
export const canDecide = () => role() === "approver" || can("proposal.decide");
export const canManage = () => isAdmin() || can("organization.manage");
export const canAudit = () => can("audit.read") || canLoans();

export const roleLabel = () => ({
  org_admin: "Administrator",
  closer: "Closing specialist",
  approver: "Independent approver",
  auditor: "Auditor",
  counterparty: "Counterparty",
}[role()] || titleCase(role() || "Member"));

const NAV = [
  ["overview", "Overview"],
  ["loans", "Loans"],
  ["tasks", "Tasks"],
  ["approvals", "Approvals"],
  ["activity", "Activity"],
  ["settings", "People"],
];

export function nav() {
  if (isPeer()) return [{ id: "task", label: "Evidence request", index: "01" }];
  const allowed = {
    overview: true,
    loans: canLoans(),
    tasks: role() === "closer" || can("task.read_assigned") || can("task.read_any"),
    approvals: canDecide(),
    activity: canAudit(),
    settings: canManage(),
  };
  return NAV.filter(([id]) => allowed[id]).map(([id, label], i) => ({
    id,
    label: id === "overview" && isAdmin() ? "Organisation" : id === "settings" ? "People & access" : label,
    index: String(i + 1).padStart(2, "0"),
  }));
}

const chip = () => {
  if (store.mode === "live") return `<span class="chip chip--live"><i aria-hidden="true"></i>Live</span>`;
  if (store.mode === "unavailable") return `<span class="chip chip--bad">Unavailable</span>`;
  return `<span class="chip">Signed out</span>`;
};

function navMarkup({ rail }) {
  return nav().map((item) => rail
    ? `<a href="#/${item.id}" data-nav="${item.id}" class="rail__item"><span class="rail__index">${item.index}</span><span class="rail__label">${esc(item.label)}</span></a>`
    : `<a href="#/${item.id}" data-nav="${item.id}" class="mast__link"><span aria-hidden="true">${item.index}</span>${esc(item.label)}</a>`).join("");
}

export function mountShell() {
  const org = store.organization?.name || "Verdict workspace";
  const rail = `
    <aside class="rail" aria-label="Workspace">
      <a class="rail__brand" href="#/overview"><span>V</span><b>Verdict</b></a>
      <nav class="rail__nav">${navMarkup({ rail: true })}</nav>
      <div class="rail__foot">
        <span class="rail__who">${esc(me().display_name || "Member")}</span>
        <span class="rail__role">${esc(roleLabel())}</span>
        <button type="button" class="linkish" data-signout>Sign out</button>
      </div>
    </aside>`;
  const strip = `
    <header class="strip">
      <div class="strip__left">
        <span class="strip__org">${esc(org)}</span>
        <span class="strip__rule" aria-hidden="true"></span>
        <span class="strip__role">${esc(roleLabel())}</span>
      </div>
      <div class="strip__right">${chip()}<span class="strip__user">${esc(me().display_name || "")}</span><button type="button" class="linkish strip__signout" data-signout>Sign out</button></div>
    </header>`;
  const masthead = `
    <header class="mast">
      <div class="mast__top">
        <a class="mast__brand" href="#/overview"><b>Verdict</b><span>Closing integrity</span></a>
        <p class="mast__org">${esc(org)}<br><span>${esc(roleLabel())}</span></p>
        <div class="mast__account">${chip()}<button type="button" class="linkish" data-signout>Sign out</button></div>
      </div>
      <nav class="mast__nav" aria-label="Workspace">${navMarkup({ rail: false })}</nav>
    </header>`;
  const colophon = `<footer class="colophon"><span>Local synthetic workspace</span><span>No funds are released by Verdict</span><span>Every decision is receipted</span></footer>`;

  const root = document.getElementById("app");
  root.innerHTML = `
    <div class="app app--${comp}${isPeer() ? " app--peer" : ""}">
      ${comp === "ledger" ? masthead : rail}
      <div class="stage">
        ${comp === "instrument" ? strip : ""}
        <main class="view" id="view" tabindex="-1"></main>
        ${comp === "ledger" ? colophon : ""}
      </div>
    </div>`;

  document.querySelectorAll("[data-signout]").forEach((button) => button.addEventListener("click", () => {
    sheet({
      title: "Sign out of this workspace?",
      body: `<p>The server revokes this browser session. Unsent form data in this tab is discarded.</p>`,
      confirm: "Sign out",
      tone: "danger",
      onConfirm: async () => {
        await signOut();
        location.href = "signin.html?signedout=1";
        return false;
      },
    });
  }));
}

export const view = () => document.getElementById("view");

export function paint(html) {
  const node = view();
  if (node) node.innerHTML = html;
}

const ROUTE_TITLES = {
  overview: "Overview", loans: "Loans", tasks: "Tasks", approvals: "Approvals",
  activity: "Activity", settings: "People & access", task: "Evidence request", newloan: "New loan",
};

export function setRoute(name) {
  document.querySelectorAll("[data-nav]").forEach((link) => {
    const id = link.dataset.nav;
    const active = id === name || (name === "loan" && id === "loans") || (name === "newloan" && id === "loans") || (name === "task" && id === "task");
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const title = name === "loan" ? "Loan workspace" : ROUTE_TITLES[name] || "Workspace";
  document.title = `${title} · ${comp === "ledger" ? "Verdict Plumb" : "Verdict Blackglass"}`;
}

export function focusView() {
  const node = view();
  if (node) node.focus({ preventScroll: true });
}

/* ── formatting ─────────────────────────────────────────────────────────── */

export const signedMoney = (minor) => {
  if (minor == null || Number.isNaN(Number(minor))) return "—";
  const n = Number(minor);
  if (n === 0) return money(0);
  return `${n > 0 ? "+" : "−"}${money(Math.abs(n))}`;
};

export const plainMoney = (minor) => (minor == null ? "—" : money(minor));

export const toneFor = (status) => ({
  FAIL: "bad", PASS: "ok", NOT_APPLICABLE: "mute", UNKNOWN: "mute",
  APPROVED: "ok", REJECTED: "bad", VALIDATED: "ok", EXPIRED: "mute",
  HELD: "bad", READY_FOR_EXTERNAL_REVIEW: "ok", REVIEW_READY: "warn",
  INCOMPLETE: "warn", COLLECTING: "warn", EVALUATING: "warn", IN_REVIEW: "warn",
}[status] || (String(status).startsWith("PENDING") ? "warn" : "mute"));

export const badge = (text, tone = "mute") => `<span class="badge badge--${esc(tone)}">${esc(text)}</span>`;

export const statusBadge = (status) => badge(readinessLabel(status), toneFor(status));

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ── data ───────────────────────────────────────────────────────────────── */

export async function loanBundle(id) {
  const loan = await api.loan(id);
  const [evaluation, tasksPage, proposalsPage, auditPage] = await Promise.all([
    loan.latest_evaluation_id ? api.evaluation(loan.latest_evaluation_id).catch(() => null) : Promise.resolve(null),
    api.tasks(id).catch(() => ({ items: [] })),
    api.proposals(id).catch(() => ({ items: [] })),
    api.audit(id).catch(() => ({ items: [] })),
  ]);
  return {
    loan,
    evaluation,
    findings: evaluation?.findings || [],
    tasks: tasksPage.items || [],
    proposals: proposalsPage.items || [],
    audit: auditPage.items || [],
  };
}

export function feeRows(loan) {
  const documents = loan.snapshot?.disclosures || {};
  const rows = new Map();
  for (const doc of ["le", "cd"]) {
    for (const fee of documents[doc]?.fees || []) {
      const row = rows.get(fee.fee_key) || {
        key: fee.fee_key,
        label: fee.label,
        section: fee.section,
        tolerance: fee.tolerance_category,
        provider: fee.provider_choice,
        payer: fee.payer,
      };
      row[doc] = fee;
      rows.set(fee.fee_key, row);
    }
  }
  return [...rows.values()];
}

/** The server's own per-fee calculation, keyed by fee_key. */
export function movementIndex(evaluation) {
  const index = new Map();
  for (const finding of evaluation?.findings || []) {
    for (const line of finding.intermediates?.lines || []) {
      if (!index.has(line.fee_key)) index.set(line.fee_key, { ...line, rule_id: finding.rule_id, finding_id: finding.finding_id });
    }
  }
  return index;
}

export const isStale = (proposal, loan) => Number(proposal?.expected_version) !== Number(loan?.version);

export function proposalChanges(proposal, loan) {
  const cd = loan?.snapshot?.disclosures?.cd || {};
  const disclosed = cd.disclosed || {};
  const fees = feeRows(loan);
  return (proposal?.intent?.ops || []).map((op) => {
    if (op.op === "set_cure_credit") {
      return { label: "Recorded tolerance cure credit", before: plainMoney(loan?.snapshot?.cure_credit_minor), after: plainMoney(op.amount_minor) };
    }
    if (op.op === "set_disclosed_terms") {
      return [
        { label: "Disclosed finance charge", before: plainMoney(disclosed.finance_charge_minor), after: plainMoney(op.finance_charge_minor) },
        { label: "Disclosed APR", before: percent(disclosed.apr_pct), after: percent(op.apr_pct) },
        { label: "Amount financed", before: plainMoney(disclosed.amount_financed_minor), after: plainMoney(op.amount_financed_minor) },
      ];
    }
    if (op.op === "set_fee_amount") {
      const row = fees.find((fee) => fee.key === op.fee_key);
      return { label: row?.label || op.fee_key, before: plainMoney(row?.cd?.amount_minor), after: plainMoney(op.amount_minor) };
    }
    return { label: op.op.replace(/_/g, " "), before: "—", after: "—" };
  }).flat();
}

export function relatedTask(tasks, finding) {
  return tasks.find((task) => task.finding_id && task.finding_id === finding.finding_id) || null;
}

/** A plain-language line for a finding, built only from the server's own
 * per-fee lines. It never replaces the server summary, which stays available. */
export function findingHeadline(finding, loan) {
  const moved = (finding.intermediates?.lines || []).filter((line) => line.excess_minor);
  if (moved.length === 1) {
    const fee = feeRows(loan).find((row) => row.key === moved[0].fee_key);
    return `${fee?.label || moved[0].fee_key} moved ${signedMoney(moved[0].excess_minor)} between the estimate and the disclosure`;
  }
  if (moved.length > 1) {
    return `${moved.length} fees moved ${signedMoney(finding.amount_minor)} in total in this category`;
  }
  const aggregate = finding.intermediates?.excess_minor;
  if (finding.rule_id === "TRID_TEN" && aggregate) {
    return `The ten-percent aggregate exceeded its cap by ${plainMoney(aggregate)}`;
  }
  if (finding.rule_id === "TRID_CURE") {
    const shortfall = finding.intermediates?.shortfall_minor ?? 0;
    const required = finding.intermediates?.required_cure_minor;
    return shortfall
      ? `A cure shortfall of ${plainMoney(shortfall)} remains against ${plainMoney(required)} required`
      : `The recorded credit covers the ${plainMoney(required)} required cure`;
  }
  if (finding.rule_id === "APR_REGULAR") return finding.status === "PASS" ? "APR is within the permitted tolerance" : "APR is outside the permitted tolerance";
  if (finding.rule_id === "FINANCE_CHARGE") return finding.status === "PASS" ? "Finance-charge understatement is within tolerance" : "Finance charge is understated beyond tolerance";
  if (finding.rule_id === "HAZARD_INSURANCE") {
    return finding.status === "PASS"
      ? "Hazard insurance evidence on file"
      : "Hazard insurance evidence is missing from this version";
  }
  if (finding.rule_id === "DTI_SENSITIVITY") return "Debt-to-income check does not apply to this file";
  return finding.summary || titleCase(String(finding.rule_id || "finding").replace(/_/g, " "));
}

/* ── chrome utilities ───────────────────────────────────────────────────── */

let toastTimer = null;
export function toast(message, tone = "info") {
  let node = document.getElementById("ws-toast");
  if (!node) {
    node = document.createElement("div");
    node.id = "ws-toast";
    node.className = "toast";
    node.setAttribute("role", "status");
    node.setAttribute("aria-live", "polite");
    document.body.appendChild(node);
  }
  node.className = `toast is-visible toast--${tone}`;
  node.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("is-visible"), 4800);
}

export function notice(title, body, tone = "info", extra = "") {
  return `<div class="notice notice--${esc(tone)}" role="${tone === "bad" ? "alert" : "status"}">
    <p class="notice__title">${esc(title)}</p><div class="notice__body">${body}</div>${extra}</div>`;
}

export function errorNotice(error, { retry = "" } = {}) {
  const status = error?.status;
  if (status === 0) {
    return notice("Workspace unavailable", "<p>The browser could not reach the API on this origin. Nothing was saved.</p>", "bad", retry ? `<button class="btn" type="button" data-retry>${esc(retry)}</button>` : "");
  }
  if (status === 401) {
    return notice("Session ended", "<p>The server ended this session. Sign in again; unsent fields in this page are kept until you leave.</p>", "warn", `<a class="btn" href="signin.html?expired=1">Sign in again</a>`);
  }
  if (status === 403) {
    return notice("Not permitted for this account", `<p>${esc(error.message)}</p><p class="fine">The server refused the operation; it is not hidden by this interface.</p>`, "warn");
  }
  if (status === 409) {
    return notice("The case moved while you were working", "<p>This action was written against an older version, so the server did not apply it. Re-read the case before deciding again.</p>", "warn", retry ? `<button class="btn" type="button" data-retry>${esc(retry)}</button>` : "");
  }
  return notice("That request did not complete", `<p>${esc(error?.message || "The server returned an error.")}</p>${error?.correlation ? `<p class="fine">Reference ${esc(error.correlation)}</p>` : ""}`, "bad", retry ? `<button class="btn" type="button" data-retry>${esc(retry)}</button>` : "");
}

export function wireRetry(fn) {
  document.querySelectorAll("[data-retry]").forEach((button) => {
    button.addEventListener("click", () => fn(), { once: true });
  });
}

export function loading(label = "Reading the case") {
  return `<div class="loading" role="status" aria-live="polite"><span class="spinner" aria-hidden="true"></span>${esc(label)}</div>`;
}

export function skeleton(rows = 4) {
  return `<div class="skeletons" aria-hidden="true">${Array.from({ length: rows }, () => `<span class="skeleton"></span>`).join("")}</div>`;
}

/* A small modal that awaits the confirm handler and reports failures inline.
 * Core's dialog closes optimistically; approval and submission must not. */
export function sheet({ title, body, confirm = "Confirm", cancel = "Cancel", tone = "primary", onConfirm, onCancel, width = "", closeOnly = false }) {
  const previous = document.activeElement;
  const wrapper = document.createElement("div");
  wrapper.className = "sheet-backdrop";
  wrapper.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"${width ? ` style="--sheet-w:${esc(width)}"` : ""}>
      <div class="sheet__head"><p class="kicker">Verdict</p><h2 id="sheet-title">${esc(title)}</h2></div>
      <div class="sheet__body">${body}</div>
      <div class="sheet__foot">
        ${closeOnly
          ? `<button class="btn btn--${esc(tone)}" type="button" data-close>${esc(cancel)}</button>`
          : `<button class="btn" type="button" data-close>${esc(cancel)}</button>
             <button class="btn btn--${esc(tone)}" type="button" data-confirm>${esc(confirm)}</button>`}
      </div>
    </div>`;
  document.body.appendChild(wrapper);
  const dialog = wrapper.querySelector(".sheet");
  const focusables = () => [...wrapper.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')];
  const close = (reason = "dismiss") => {
    wrapper.remove();
    document.removeEventListener("keydown", onKey);
    if (previous?.focus) previous.focus();
    if (reason === "cancel") onCancel?.();
  };
  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); close("cancel"); }
    if (event.key !== "Tab") return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", onKey);
  wrapper.addEventListener("click", (event) => {
    if (event.target === wrapper) close("cancel");
    if (event.target.closest("[data-close]")) close("cancel");
    if (event.target.closest("[data-confirm]")) submit();
  });
  async function submit() {
    const button = wrapper.querySelector("[data-confirm]");
    if (!button || button.disabled) return;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const label = button.textContent;
    button.textContent = "Working…";
    try {
      const result = await onConfirm?.({ dialog, close });
      if (result !== false) close();
    } catch (error) {
      const box = dialog.querySelector(".sheet__error") || document.createElement("div");
      box.className = "sheet__error";
      box.innerHTML = errorNotice(error);
      dialog.querySelector(".sheet__body").appendChild(box);
      button.disabled = false;
      button.textContent = label;
    }
  }
  requestAnimationFrame(() => {
    const first = wrapper.querySelector("input, select, textarea, [data-confirm], [data-close]");
    first?.focus();
  });
  return { close, dialog };
}

/* Retained for callers that only need a confirmation with no write. */
export function confirmSheet(title, body, confirm, onConfirm) {
  return sheet({ title, body: `<p>${esc(body)}</p>`, confirm, onConfirm });
}

export function tabRow(items, active, hrefBase) {
  return `<nav class="tabs" aria-label="Sections">${items.map(([id, label, count]) => `
    <a href="${hrefBase}/${id}" class="tab"${id === active ? ' aria-current="page"' : ""}>${esc(label)}${count != null ? `<span class="tab__n">${esc(count)}</span>` : ""}</a>`).join("")}</nav>`;
}

export async function busy(button, work) {
  if (!button || button.disabled) return;
  const label = button.textContent;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.textContent = "Working…";
  try { return await work(); }
  finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = label;
  }
}

export const debounce = (fn, ms = 240) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};
/* Round 14 unified product candidate. The accepted Round 11 core is copied here; edits stay isolated. */
