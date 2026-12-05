/* V03 workspace application: hash router, screens, state, interactions. */
import { createAdapter, fmt, ApiError } from "./fixtures.js";
import {
  el, money, badge, statusLed, field, selectField, notice, loadingPanel,
  readout, table, toast, dialog, tabs, pageHead, skeleton,
} from "./ui.js";

const adapter = createAdapter();
const session = { me: null, expired: false };
const view = document.getElementById("view");
const crumbs = document.getElementById("crumbs");
const orgSlot = document.getElementById("org-slot");
const roleSelect = document.getElementById("role-select");
const navToggle = document.getElementById("nav-toggle");
const sidebar = document.getElementById("sidebar");
const navRoot = document.getElementById("nav");

const NAV = [
  ["Workspace", [["#/overview", "Overview"], ["#/loans", "Loan portfolio"], ["#/loans/new", "New loan"]]],
  ["Loan investigation", [["evidence", "Evidence"], ["findings", "Findings"], ["upload", "Closing Disclosure"], ["tasks", "Counterparty requests"], ["proposal", "Correction proposal"], ["approval", "Independent approval"], ["audit", "Audit history"], ["agent", "Agent investigation"]]],
  ["Organisation", [["#/settings", "Settings"]]],
];

let currentLoanId = null;

function nav(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function statusOf(error) {
  if (error instanceof ApiError) return error;
  return new ApiError(500, "unexpected", error?.message || "Unexpected error");
}

function errorPanel(error, retry) {
  const api = statusOf(error);
  const kind = api.status === 403 ? "bad" : api.status === 409 ? "warn" : "bad";
  return el("div", { class: "panel" },
    el("div", { class: "panel-body" },
      notice({
        kind,
        title: api.status === 403 ? "Permission denied" : api.status === 409 ? "The record changed" : "That request failed",
        body: api.detail || api.code,
        action: el("div", { class: "toolbar", style: "margin-top:12px" },
          retry ? el("button", { class: "btn sm", type: "button", text: "Try again", onclick: retry }) : null,
          el("a", { class: "btn sm ghost", href: "#/loans", text: "Back to portfolio" }),
        ),
      }),
      el("p", { class: "engraved", style: "margin-top:16px", text: `HTTP ${api.status} · ${api.code}` }),
    ),
  );
}

function buildNav() {
  navRoot.innerHTML = "";
  for (const [group, items] of NAV) {
    const list = el("div", { class: "nav-group" },
      el("p", { class: "nav-label engraved", text: group }),
      ...items.map(([href, label]) => {
        const isLoanRoute = !href.startsWith("#");
        const target = isLoanRoute ? (currentLoanId ? `#/loans/${currentLoanId}/${href}` : "#/loans") : href;
        return el("a", { href: target, dataset: { route: isLoanRoute ? href : href.replace("#/", "") } },
          el("span", { class: "dot", "aria-hidden": "true" }), label);
      }),
    );
    navRoot.append(list);
  }
}

function markActive(routeName) {
  const base = routeName.split("/")[0];
  for (const anchor of navRoot.querySelectorAll("a")) {
    const key = anchor.dataset.route;
    const isActive = key === routeName || key === base || (base === "loans" && key === "loans");
    if (isActive) anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  }
}

function setCrumbs(parts) {
  crumbs.innerHTML = "";
  parts.forEach((part, index) => {
    if (index) crumbs.append(el("span", { text: "/", "aria-hidden": "true" }));
    crumbs.append(index === parts.length - 1 ? el("b", { text: part }) : el("span", { text: part }));
  });
}

/* ---------------- screens ---------------- */

async function overviewScreen() {
  const [me, dash] = await Promise.all([adapter.getMe(), adapter.getDashboard()]);
  session.me = me;
  const t = dash.totals;
  return el("div", {},
    pageHead("Overview", `${me.org.name} · ${me.name} · ${me.role}`, [
      el("a", { class: "btn sm ghost", href: "#/loans", text: "Portfolio" }),
      el("a", { class: "btn sm primary", href: "#/loans/new", text: "New loan" }),
    ]),
    el("div", { class: "grid grid-4", style: "margin-bottom:16px" },
      readout({ label: "Loans in workspace", value: t.loans }),
      readout({ label: "Blocked", value: t.blocked, kind: t.blocked ? "alert" : "", note: "release_allowed remains false" }),
      readout({ label: "Open variance", value: money(t.exposure), kind: t.exposure ? "alert" : "ok", note: "largest unreconciled difference per case" }),
      readout({ label: "Ready · external review", value: t.ready, kind: t.ready ? "ok" : "", note: "independent approval recorded" }),
    ),
    el("div", { class: "split" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Queue" }), el("span", { class: "engraved", text: `${dash.queue.length} awaiting action` })),
        dash.queue.length
          ? table({
            columns: [
              { label: "Reference", render: (r) => el("a", { href: `#/loans/${r.loan_id}`, text: r.external_ref }) },
              { label: "Borrower", key: "borrower_name" },
              { label: "Readiness", render: (r) => badge(r.readiness) },
              { label: "Updated", render: (r) => el("span", { class: "num", text: fmt.date(r.updated_at) }) },
            ],
            rows: dash.queue,
          })
          : el("div", { class: "table-empty" }, el("p", { text: "No loan is waiting on you." })),
        el("div", { class: "panel-foot" }, el("span", { class: "engraved", text: "Fixture data · not connected to a live backend" })),
      ),
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Audit stream" })),
        el("div", { class: "panel-body" },
          dash.recent.length
            ? el("ol", { style: "list-style:none;margin:0;padding:0;display:grid;gap:12px" },
              ...dash.recent.map((row) => el("li", { style: "display:grid;gap:2px" },
                el("span", { class: "engraved", text: `${fmt.date(row.at)} · ${row.external_ref}` }),
                el("span", { style: "font-size:13px" }, el("b", { text: row.actor }), ` · ${row.action}`),
                el("span", { class: "num", style: "font-size:11px;color:#5f6a74", text: `${row.hash.slice(0, 12)}…` }),
              )))
            : el("p", { style: "color:#b9b3a5", text: "New organisation — no audit entries yet." }),
        ),
      ),
    ),
  );
}

async function loansScreen(params, query) {
  const q = query.get("q") || "";
  const readiness = query.get("readiness") || "all";
  const cursor = Number(query.get("cursor") || 0);
  const result = await adapter.listLoans({ q, readiness, cursor });

  const search = el("input", { type: "search", value: q, placeholder: "Search reference, borrower, ID", "aria-label": "Search loans" });
  const commit = () => {
    const next = new URLSearchParams();
    if (search.value.trim()) next.set("q", search.value.trim());
    if (readiness !== "all") next.set("readiness", readiness);
    nav(`#/loans${next.toString() ? "?" + next.toString() : ""}`);
  };
  search.addEventListener("keydown", (event) => { if (event.key === "Enter") commit(); });

  const filter = el("select", { "aria-label": "Filter by readiness" },
    ...["all", "BLOCKED", "IN_REVIEW", "READY_FOR_EXTERNAL_REVIEW", "INCOMPLETE"].map((value) =>
      el("option", { value, text: value === "all" ? "All readiness states" : value.replaceAll("_", " ").toLowerCase(), selected: value === readiness ? "selected" : null })),
  );
  filter.addEventListener("change", () => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (filter.value !== "all") next.set("readiness", filter.value);
    nav(`#/loans${next.toString() ? "?" + next.toString() : ""}`);
  });

  return el("div", {},
    pageHead("Loan portfolio", `${result.total} case${result.total === 1 ? "" : "s"} in ${session.me?.org?.name || "this organisation"}`,
      [el("a", { class: "btn sm primary", href: "#/loans/new", text: "New loan" })]),
    el("div", { class: "toolbar", style: "margin-bottom:16px" }, search,
      el("button", { class: "btn sm", type: "button", text: "Search", onclick: commit }), filter),
    el("section", { class: "panel" },
      result.items.length
        ? table({
          columns: [
            { label: "Reference", render: (r) => el("a", { href: `#/loans/${r.loan_id}`, text: r.external_ref }) },
            { label: "Borrower", key: "borrower_name" },
            { label: "Amount", numeric: true, render: (r) => el("span", { class: "num", text: money(r.amount) }) },
            { label: "Version", numeric: true, render: (r) => el("span", { class: "num", text: "v" + r.version }) },
            { label: "Readiness", render: (r) => badge(r.readiness) },
            { label: "Updated", render: (r) => el("span", { class: "num", text: fmt.date(r.updated_at) }) },
          ],
          rows: result.items,
        })
        : el("div", { class: "table-empty" },
          el("p", { style: "font-size:15px;color:#ece7db", text: "Nothing matches this view." }),
          el("p", { style: "margin-top:6px", text: "Clear the search, or create a synthetic loan to start a case." }),
          el("div", { class: "toolbar", style: "justify-content:center;margin-top:16px" },
            el("a", { class: "btn sm ghost", href: "#/loans", text: "Clear filters" }),
            el("a", { class: "btn sm primary", href: "#/loans/new", text: "New loan" }))),
    ),
    el("div", { class: "toolbar", style: "margin-top:16px;justify-content:space-between" },
      el("span", { class: "engraved", text: `Page of ${result.items.length} · total ${result.total}` }),
      result.next_cursor !== null
        ? el("a", { class: "btn sm ghost", href: `#/loans?${new URLSearchParams({ ...(q ? { q } : {}), ...(readiness !== "all" ? { readiness } : {}), cursor: String(result.next_cursor) }).toString()}`, text: "Next page →" })
        : el("span", { class: "engraved", text: "End of results" }),
    ),
  );
}

async function newLoanScreen() {
  const ref = field({ label: "External reference", name: "external_ref", hint: "Synthetic cases must start with SYN-", placeholder: "SYN-2026-0301" });
  const borrower = field({ label: "Borrower name (synthetic)", name: "borrower_name", placeholder: "J. Example" });
  const amount = field({ label: "Loan amount (USD)", name: "amount", type: "text", inputmode: "decimal", placeholder: "350000" });
  const rate = field({ label: "Note rate (%)", name: "rate", inputmode: "decimal", placeholder: "6.375" });
  const cure = field({ label: "Loan Estimate escrow cure (optional)", name: "escrow_cure", inputmode: "decimal", placeholder: "0.00" });
  const errorSlot = el("div", {});
  const submitting = el("span", { class: "engraved", role: "status", "aria-live": "polite" });

  const submit = async () => {
    errorSlot.innerHTML = "";
    for (const f of [ref, borrower, amount, rate]) f.node.classList.remove("invalid"), f.node.querySelector(".error")?.remove();
    submitting.textContent = "Creating loan…";
    try {
      const loan = await adapter.createLoan({
        external_ref: ref.input.value.trim(),
        borrower_name: borrower.input.value.trim(),
        amount: Number(amount.input.value),
        rate: Number(rate.input.value || 6.25),
        loan_estimate: cure.input.value
          ? { version: 1, received: new Date().toISOString(), totals: { a: 0, b: 0, c: 0, escrow_cure: Number(cure.input.value), total: Number(cure.input.value) } }
          : null,
        idempotency_key: "idem_" + Math.random().toString(36).slice(2, 10),
      });
      toast(`${loan.external_ref} created at v1`, "ok");
      nav(`#/loans/${loan.loan_id}`);
    } catch (error) {
      const api = statusOf(error);
      errorSlot.append(notice({ kind: "bad", title: "Loan was not created", body: api.detail || api.code }));
      if (api.code === "external_ref_prefix") ref.node.classList.add("invalid");
      if (api.code === "amount_required") amount.node.classList.add("invalid");
      if (api.code === "duplicate_ref") ref.node.classList.add("invalid");
    } finally {
      submitting.textContent = "";
    }
  };

  return el("div", {},
    pageHead("New synthetic loan", "Creates a case in this organisation. No real borrower data is accepted."),
    el("div", { class: "split" },
      el("form", { class: "panel", onsubmit: (event) => { event.preventDefault(); submit(); } },
        el("div", { class: "panel-head" }, el("h2", { text: "Case terms" })),
        el("div", { class: "panel-body" },
          errorSlot, ref.node, borrower.node,
          el("div", { class: "grid grid-2" }, amount.node, rate.node),
          cure.node,
          el("div", { class: "toolbar" },
            el("button", { class: "btn primary", type: "submit", text: "Create loan" }),
            el("a", { class: "btn ghost", href: "#/loans", text: "Cancel" }), submitting),
          el("p", { class: "hint", style: "margin-top:12px", text: "An Idempotency-Key is generated per attempt so a retry cannot create a second case." }),
        ),
      ),
      el("aside", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "What happens next" })),
          el("div", { class: "panel-body" },
            el("ol", { style: "margin:0;padding-left:18px;display:grid;gap:8px;font-size:13px;color:#b9b3a5" },
              el("li", { text: "The case opens at v1 with no documents." }),
              el("li", { text: "Record a Loan Estimate before any Closing Disclosure upload is accepted." }),
              el("li", { text: "Evaluation writes findings; a correction proposal locks to the current version." }),
              el("li", { text: "An approver who is not the proposer decides. release_allowed stays false." }),
            )),
        ),
        el("div", { class: "panel" }, el("div", { class: "panel-body" },
          notice({ kind: "warn", title: "Fixture adapter", body: "This form resolves against in-memory fixtures shaped like POST /v1/loans. Nothing is persisted outside this tab." }))),
      ),
    ),
  );
}

async function loanScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  buildNav(); markActive("loans");
  setCrumbs(["Portfolio", loan.external_ref]);
  const delta = loan.findings.length ? Math.max(...loan.findings.map((f) => f.delta)) : 0;

  return el("div", {},
    pageHead(loan.external_ref, `${loan.borrower_name} · ${loan.property} · ${money(loan.amount)} at ${loan.rate}%`, [
      el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/evidence`, text: "Evidence" }),
      el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/audit`, text: "Audit" }),
    ]),
    el("div", { class: "grid grid-4", style: "margin-bottom:16px" },
      readout({ label: "Readiness", value: badge(loan.readiness) , note: `v${loan.version} · release_allowed false` }),
      readout({ label: "Escrow cure · LE", value: loan.le ? money(loan.le.totals.escrow_cure) : "—", note: loan.le ? `recorded ${fmt.date(loan.le.received)}` : "no Loan Estimate" }),
      readout({ label: "Escrow cure · CD", value: loan.cd ? money(loan.cd.totals.escrow_cure) : "—", note: loan.cd ? `received ${fmt.date(loan.cd.received)}` : "no Closing Disclosure" }),
      readout({ label: "Reconciled variance", value: money(delta), kind: delta ? "alert" : "ok", note: delta ? "unreconciled — blocks readiness" : "findings agree" }),
    ),
    el("div", { class: "split" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Loan Estimate against Closing Disclosure" }), el("span", { class: "engraved", text: "exact figures" })),
        el("div", { class: "panel-body" },
          loan.le && loan.cd
            ? el("div", { class: "grid", style: "gap:0" },
              ...[["A · Origination charges", "a"], ["B · Services you cannot shop for", "b"], ["C · Services you can shop for", "c"], ["Escrow cure at closing", "escrow_cure"], ["Total", "total"]].map(([label, key]) => {
                const le = loan.le.totals[key];
                const cd = loan.cd.totals[key];
                const d = Number((le - cd).toFixed(2));
                return el("div", { class: "doc-row", style: "display:grid;grid-template-columns:minmax(0,1fr) 96px 96px 84px;align-items:center;padding:9px 0;border-bottom:1px solid rgba(232,227,215,.08)", class: "doc-row" },
                  el("span", { style: "font-size:13px", text: label }),
                  el("span", { class: "num", style: "text-align:right", text: money(le) }),
                  el("span", { class: "num", style: "text-align:right", text: money(cd) }),
                  el("span", { class: "num", style: `text-align:right;color:${d ? "#ffb3ae" : "#7fb08a"}`, text: d ? (d > 0 ? "+" : "") + money(d) : "0.00" }),
                );
              }))
            : notice({ kind: loan.le ? "warn" : "bad", title: loan.le ? "Closing Disclosure not applied" : "Loan Estimate missing", body: loan.le ? "Upload a Closing Disclosure to produce a comparison and findings." : "Record a Loan Estimate before requesting a Closing Disclosure.",
              action: el("div", { class: "toolbar", style: "margin-top:10px" }, el("a", { class: "btn sm", href: `#/loans/${loan.loan_id}/upload`, text: "Open document intake" })) }),
        ),
        el("div", { class: "panel-foot" },
          el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/findings`, text: "Findings" }),
          el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/proposal`, text: "Correction proposal" }),
          el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/approval`, text: "Approval" }),
        ),
      ),
      el("aside", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Case state" })),
          el("div", { class: "panel-body" },
            el("p", { class: "engraved", text: "Stage" }),
            el("p", { style: "margin:2px 0 12px;font-size:15px", text: loan.stage.replaceAll("_", " ") }),
            el("p", { class: "engraved", text: "Latest proposal" }),
            loan.latest_proposal
              ? el("div", { style: "margin-top:4px" },
                el("p", { style: "font-size:13px" }, el("b", { text: loan.latest_proposal.status.replaceAll("_", " ") }), ` · v${loan.latest_proposal.version}`),
                el("p", { class: "num", style: "font-size:11px;color:#5f6a74", text: "intent " + fmt.shortHash(loan.latest_proposal.intent_hash) }))
              : el("p", { style: "font-size:13px;color:#b9b3a5", text: "No proposal drafted." }),
            el("div", { style: "margin-top:14px" },
              notice({ kind: "warn", title: "Release stays blocked", body: "release_allowed is false until an independent approver decides, and even then stays false in this workspace." })),
          ),
        ),
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Version history" })),
          el("div", { class: "panel-body" },
            el("ol", { style: "list-style:none;margin:0;padding:0;display:grid;gap:10px" },
              ...loan.versions.slice().reverse().map((v) => el("li", {},
                el("span", { class: "num", style: "font-size:11px;color:#e3b672", text: `v${v.version} · ${fmt.date(v.at)}` }),
                el("p", { style: "font-size:13px;color:#b9b3a5", text: v.note }))))),
        ),
      ),
    ),
  );
}

async function evidenceScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Evidence"]);
  const selected = loan.artifacts[0];
  const failed = loan.artifacts.find((a) => a.status === "failed");

  const viewer = el("div", {});
  const showArtifact = (artifact) => {
    viewer.innerHTML = "";
    viewer.append(
      el("div", { class: "panel-head" }, el("h2", { text: artifact.filename }),
        el("span", { class: "badge " + (artifact.status === "parsed" ? "ready" : artifact.status === "failed" ? "blocked" : "review") }, statusLed(artifact.status), artifact.status)),
      el("div", { class: "panel-body" },
        el("div", { class: "doc-sheet", style: "max-width:360px" },
          el("h3", { text: artifact.kind.replaceAll("_", " ") }),
          el("p", { class: "num", style: "font-size:11px;color:#6b6355", text: artifact.artifact_id }),
          el("div", { class: "doc-row" }, el("span", { text: "Pages" }), el("span", { class: "num", text: String(artifact.pages || 0) })),
          el("div", { class: "doc-row" }, el("span", { text: "Bytes" }), el("span", { class: "num", text: String(artifact.bytes) })),
          el("div", { class: "doc-row total" }, el("span", { text: "Escrow cure" }), el("span", { class: "num", text: artifact.kind === "closing_disclosure" ? money(loan.cd?.totals?.escrow_cure ?? 0) : money(loan.le?.totals?.escrow_cure ?? 0) })),
        ),
        el("p", { class: "engraved", style: "margin-top:14px", text: "Extracted fields" }),
        el("div", { class: "grid grid-2", style: "margin-top:8px" },
          el("div", { class: "readout" }, el("div", { class: "engraved", text: "Source of record" }), el("div", { style: "font-size:13px", text: artifact.kind === "evidence" ? "Independent counterparty" : "Lender disclosure" })),
          el("div", { class: "readout" }, el("div", { class: "engraved", text: "Applied to version" }), el("div", { class: "num", text: "v" + loan.version })),
        ),
      ),
    );
  };
  showArtifact(selected);

  return el("div", {},
    pageHead("Evidence", `${loan.external_ref} · ${loan.artifacts.length} artifacts`, [el("a", { class: "btn sm primary", href: `#/loans/${loan.loan_id}/upload`, text: "Upload document" })]),
    failed ? notice({ kind: "bad", title: "Processing failed", body: `${failed.filename} could not be parsed. The case stays blocked until a readable document replaces it.`, action: el("div", { class: "toolbar", style: "margin-top:8px" }, el("a", { class: "btn sm", href: `#/loans/${loan.loan_id}/upload`, text: "Upload replacement" })) }) : null,
    el("div", { class: "split", style: "margin-top:16px" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Artifacts" })),
        loan.artifacts.length
          ? table({
            columns: [
              { label: "File", render: (a) => el("button", { class: "link-btn", type: "button", text: a.filename, onclick: () => showArtifact(a) }) },
              { label: "Kind", render: (a) => a.kind.replaceAll("_", " ") },
              { label: "Status", render: (a) => el("span", { style: "display:inline-flex;gap:6px;align-items:center" }, statusLed(a.status), a.status) },
              { label: "Received", render: (a) => el("span", { class: "num", text: fmt.date(a.received) }) },
            ],
            rows: loan.artifacts,
          })
          : el("div", { class: "table-empty" }, el("p", { text: "No evidence in this case." }), el("p", { class: "engraved", style: "margin-top:8px", text: "missing evidence · request it from the counterparty" })),
      ),
      el("section", { class: "panel" }, viewer),
    ),
  );
}

async function findingsScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Findings"]);
  let evaluation = null;
  let evalError = null;
  try { evaluation = await adapter.getEvaluation(id); } catch (error) { evalError = statusOf(error); }

  return el("div", {},
    pageHead("Reconciliation findings", `${loan.external_ref} · evaluated at v${loan.version}`, [
      el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/audit`, text: "Audit trail" }),
      loan.findings.some((f) => f.delta !== 0) ? el("a", { class: "btn sm primary", href: `#/loans/${loan.loan_id}/proposal`, text: "Draft correction" }) : null,
    ]),
    evalError ? notice({ kind: "warn", title: "Nothing to evaluate yet", body: evalError.detail || evalError.code }) : null,
    el("section", { class: "panel", style: "margin-top:16px" },
      el("div", { class: "panel-head" }, el("h2", { text: "Findings" }), evaluation ? el("span", { class: "engraved", text: `total delta ${money(evaluation.total_delta)}` }) : null),
      loan.findings.length
        ? table({
          columns: [
            { label: "Finding", key: "label" },
            { label: "Rule", render: (f) => el("span", { class: "num", style: "font-size:11px", text: f.rule }) },
            { label: "Held", numeric: true, render: (f) => el("span", { class: "num", text: money(f.held) }) },
            { label: "Disclosed", numeric: true, render: (f) => el("span", { class: "num", text: money(f.disclosed) }) },
            { label: "Delta", numeric: true, render: (f) => el("span", { class: "num", style: `color:${f.delta ? "#ffb3ae" : "#7fb08a"}`, text: f.delta ? money(f.delta) : "0.00" }) },
            { label: "", render: (f) => el("button", { class: "link-btn", type: "button", text: "Explain", onclick: () => dialog({ title: f.label, body: el("div", {}, el("p", { text: `${f.rule} compares the held amount (${money(f.held)}) with the disclosed amount (${money(f.disclosed)}).` }), el("p", { style: "margin-top:10px;color:#b9b3a5", text: f.delta ? `The difference of ${money(f.delta)} is unreconciled; a correction proposal must state it against the current version.` : "No difference: the figures agree and no correction is required." })) }) }) },
          ],
          rows: loan.findings,
        })
        : el("div", { class: "table-empty" },
          el("p", { text: loan.cd ? "No findings recorded for this version." : "No Closing Disclosure applied, so no findings exist." }),
          el("p", { class: "engraved", style: "margin-top:8px", text: "missing evidence · upload a Closing Disclosure" })),
    ),
    el("div", { class: "grid grid-3", style: "margin-top:16px" },
      readout({ label: "Escrow cure · LE", value: loan.le ? money(loan.le.totals.escrow_cure) : "—" }),
      readout({ label: "Escrow cure · CD", value: loan.cd ? money(loan.cd.totals.escrow_cure) : "—" }),
      readout({ label: "Unreconciled", value: money(loan.findings.length ? Math.max(...loan.findings.map((f) => f.delta)) : 0), kind: "alert", note: "blocks readiness" }),
    ),
  );
}

async function uploadScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Document intake"]);
  const fileInput = el("input", { type: "file", accept: ".pdf,.json", "aria-label": "Closing Disclosure file", class: "num" });
  const progress = el("div", { style: "height:6px;background:#1c242d;margin-top:12px;overflow:hidden" }, el("div", { style: "height:100%;width:0;background:#e3b672;transition:width 120ms linear" }));
  const status = el("div", { role: "status", "aria-live": "polite" });
  const failUpload = el("input", { type: "checkbox", id: "fail-upload" });
  const failProcess = el("input", { type: "checkbox", id: "fail-process" });
  failUpload.addEventListener("change", () => adapter.setFailure("upload", failUpload.checked));
  failProcess.addEventListener("change", () => adapter.setFailure("processing", failProcess.checked));

  const run = async () => {
    status.innerHTML = "";
    if (!loan.le) {
      status.append(notice({ kind: "bad", title: "Loan Estimate required", body: "A Closing Disclosure cannot be applied to a case without a recorded Loan Estimate. Record the estimate first." }));
      return;
    }
    const file = fileInput.files[0];
    if (!file) {
      status.append(notice({ kind: "warn", title: "Choose a file", body: "Select a supported synthetic JSON or PDF Closing Disclosure." }));
      return;
    }
    progress.firstChild.style.width = "0%";
    const tick = setInterval(() => {
      const width = parseFloat(progress.firstChild.style.width) || 0;
      progress.firstChild.style.width = Math.min(88, width + 11) + "%";
    }, 120);
    try {
      const result = await adapter.uploadClosingDisclosure(loan.loan_id, { name: file.name, size: file.size });
      clearInterval(tick);
      progress.firstChild.style.width = "100%";
      if (result.artifact.status === "failed") {
        status.append(notice({ kind: "bad", title: "Document stored but not parsed", body: "The case is now at cd_processing_failed. Replace the document or export the evidence and attach it again — the case stays blocked meanwhile.",
          action: el("div", { class: "toolbar", style: "margin-top:8px" }, el("a", { class: "btn sm", href: `#/loans/${loan.loan_id}/evidence`, text: "Open evidence" })) }));
      } else {
        status.append(notice({ kind: "ok", title: "Closing Disclosure applied", body: `Parsed ${result.artifact.pages} pages and applied it at v${result.loan_version}. Findings are ready for review.`,
          action: el("div", { class: "toolbar", style: "margin-top:8px" }, el("a", { class: "btn sm", href: `#/loans/${loan.loan_id}/findings`, text: "Review findings" })) }));
        toast("Closing Disclosure applied", "ok");
      }
      adapter.setFailure("upload", false);
      adapter.setFailure("processing", false);
    } catch (error) {
      clearInterval(tick);
      progress.firstChild.style.width = "0%";
      const api = statusOf(error);
      status.append(notice({ kind: "bad", title: "Upload rejected", body: api.detail || api.code, action: el("button", { class: "btn sm", type: "button", text: "Retry", onclick: run }) }));
    }
  };

  return el("div", {},
    pageHead("Closing Disclosure intake", `${loan.external_ref} · currently v${loan.version}`, [el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/evidence`, text: "Evidence" })]),
    el("div", { class: "split" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Upload" }), el("span", { class: "engraved", text: "POST /v1/loans/{id}/artifacts" })),
        el("div", { class: "panel-body" },
          loan.le ? null : notice({ kind: "bad", title: "Missing evidence", body: "No Loan Estimate is recorded. Intake will refuse the Closing Disclosure until one exists." }),
          el("div", { class: "field" }, el("label", { for: "cd-file", text: "Closing Disclosure file" }), fileInput,
            el("span", { class: "hint", text: "Supported here: synthetic JSON or PDF, base64-encoded through the adapter." })),
          progress,
          el("div", { class: "toolbar", style: "margin-top:14px" }, el("button", { class: "btn primary", type: "button", text: "Upload and parse", onclick: run })),
          el("div", { style: "margin-top:18px" }, status),
        ),
      ),
      el("aside", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Simulate a failure" })),
          el("div", { class: "panel-body" },
            el("label", { for: "fail-upload", style: "display:flex;gap:8px;align-items:center;min-height:40px;font-size:13px" }, failUpload, "Ingest rejects the file (502)"),
            el("label", { for: "fail-process", style: "display:flex;gap:8px;align-items:center;min-height:40px;font-size:13px" }, failProcess, "Document stores but parsing fails"),
            el("p", { class: "hint", style: "margin-top:8px", text: "These switches belong to the fixture adapter only; they exist so the error states are inspectable." }),
          )),
        el("section", { class: "panel" }, el("div", { class: "panel-body" },
          notice({ kind: "info", title: "Draft editing ends here", body: "Once a Closing Disclosure is received, term edits go through the governed exception process rather than PATCH /v1/loans." }))),
      ),
    ),
  );
}

async function tasksScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Counterparty requests"]);
  const fieldSelect = el("select", { "aria-label": "Evidence field" },
    ...["escrow_credit_confirmation", "hazard_binder_verified", "flood_zone", "recording_receipt"].map((f) => el("option", { value: f, text: f })));
  const assignee = el("select", { "aria-label": "Assignee" }, el("option", { value: "insurance-person", text: "Owen Pike · insurance peer" }));

  const request = async () => {
    try {
      await adapter.requestTask(loan.loan_id, { fields: [fieldSelect.value], assignee: "Owen Pike" });
      toast("Evidence request sent to the counterparty", "ok");
      route();
    } catch (error) {
      toast(statusOf(error).detail || "Request failed", "bad");
    }
  };

  const submit = (task) => {
    const value = el("input", { type: "text", value: "true", "aria-label": "Evidence value" });
    const dlg = dialog({
      title: `Submit ${task.fields[0]}`,
      body: el("div", {},
        el("p", { style: "font-size:13px;color:#b9b3a5", text: "Submitted as the assigned counterparty with their own bearer credential and idempotency key." }),
        el("div", { class: "field", style: "margin-top:12px" }, el("label", { text: "Value" }), value)),
      actions: [
        el("button", { class: "btn ghost", type: "button", text: "Cancel", onclick: () => dlg.close() }),
        el("button", { class: "btn primary", type: "button", text: "Submit evidence", onclick: async () => {
          try {
            await adapter.submitTask(task.task_id, { [task.fields[0]]: value.value });
            dlg.close(); toast("Evidence submitted", "ok"); route();
          } catch (error) { toast(statusOf(error).detail || "Submission failed", "bad"); }
        } }),
      ],
    });
  };

  return el("div", {},
    pageHead("Counterparty requests", `${loan.external_ref} · independent evidence`, []),
    el("div", { class: "split" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Requests" })),
        loan.tasks.length
          ? table({
            columns: [
              { label: "Field", render: (t) => el("span", { class: "num", style: "font-size:12px", text: t.fields.join(", ") }) },
              { label: "Assignee", render: (t) => `${t.assignee} · ${t.assignee_role}` },
              { label: "Status", render: (t) => el("span", { style: "display:inline-flex;gap:6px;align-items:center" }, statusLed(t.status), t.status) },
              { label: "Requested", render: (t) => el("span", { class: "num", text: fmt.date(t.requested_at) }) },
              { label: "", render: (t) => t.status === "open" ? el("button", { class: "link-btn", type: "button", text: "Submit as peer", onclick: () => submit(t) }) : el("span", { class: "engraved", text: t.submitted_at ? fmt.date(t.submitted_at) : "" }) },
            ],
            rows: loan.tasks,
          })
          : el("div", { class: "table-empty" }, el("p", { text: "No counterparty evidence requested." }), el("p", { class: "engraved", style: "margin-top:8px", text: "missing evidence · request what the finding depends on" })),
      ),
      el("aside", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Request evidence" })),
        el("div", { class: "panel-body" },
          el("div", { class: "field" }, el("label", { text: "Field" }), fieldSelect),
          el("div", { class: "field" }, el("label", { text: "Eligible assignee" }), assignee),
          el("button", { class: "btn primary", type: "button", text: "Send request", onclick: request }),
          el("p", { class: "hint", style: "margin-top:12px", text: "Only an explicitly eligible assignee may answer. A closer cannot submit on the counterparty's behalf." }),
        )),
    ),
  );
}

async function proposalScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Correction proposal"]);
  let preview = null;
  let previewError = null;
  try { preview = await adapter.getCorrectionPreview(id); } catch (error) { previewError = statusOf(error); }

  const amount = el("input", { type: "text", inputmode: "decimal", value: preview ? String(preview.corrected_escrow_cure) : "", "aria-label": "Corrected escrow cure" });
  const summary = el("textarea", { "aria-label": "Proposal summary" }, preview && preview.delta ? `Apply ${money(preview.delta)} bucket excess to the escrow cure and restate the Closing Disclosure.` : "Confirm the disclosed figures against the current version.");
  const result = el("div", { role: "status", "aria-live": "polite" });
  const versionBadge = el("span", { class: "badge review", text: `drafting against v${loan.version}` });

  const save = async () => {
    result.innerHTML = "";
    try {
      const proposal = await adapter.createProposal(loan.loan_id, {
        expected_version: loan.version,
        correction: { escrow_cure: Number(amount.value), delta: preview?.delta ?? 0 },
        summary: summary.value,
        idempotency_key: "prop_" + Math.random().toString(36).slice(2, 10),
      });
      result.append(notice({ kind: "ok", title: "Proposal locked to this version", body: `Intent ${proposal.intent_hash.slice(0, 12)}… · ${proposal.status.replaceAll("_", " ")}. An approver who is not the proposer must decide.`,
        action: el("div", { class: "toolbar", style: "margin-top:8px" }, el("a", { class: "btn sm primary", href: `#/loans/${loan.loan_id}/approval`, text: "Open approval" })) }));
      toast("Correction proposal drafted", "ok");
    } catch (error) {
      const api = statusOf(error);
      result.append(notice({ kind: "warn", title: api.code === "stale_proposal" ? "Stale proposal" : "Proposal not saved", body: api.detail || api.code,
        action: el("div", { class: "toolbar", style: "margin-top:8px" },
          el("button", { class: "btn sm primary", type: "button", text: `Rebase on v${loan.version}`, onclick: () => route() }),
          el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/audit`, text: "See what changed" })) }));
    }
  };

  const simulateConflict = async () => {
    try {
      await adapter.patchLoan(loan.loan_id, { note: "Concurrent save from another operator" }, loan.version);
      result.innerHTML = "";
      result.append(notice({ kind: "warn", title: "Another operator saved this case", body: `The loan is now v${loan.version + 1}. A proposal still carrying v${loan.version} will be rejected as stale.`,
        action: el("div", { class: "toolbar", style: "margin-top:8px" }, el("button", { class: "btn sm", type: "button", text: "Reload case", onclick: () => route() })) }));
      versionBadge.textContent = `case moved to v${loan.version + 1}`;
      versionBadge.className = "badge blocked";
    } catch (error) {
      toast(statusOf(error).detail || "Concurrent save failed", "bad");
    }
  };

  return el("div", {},
    pageHead("Correction proposal", `${loan.external_ref} · independent approval required`, [el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/findings`, text: "Findings" })]),
    el("div", { class: "split" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Draft correction" }), versionBadge),
        el("div", { class: "panel-body" },
          previewError ? notice({ kind: "warn", title: "No correction can be drafted", body: previewError.detail || previewError.code }) : null,
          preview ? el("div", { class: "grid grid-3", style: "margin-bottom:16px" },
            readout({ label: "Base version", value: "v" + preview.base_version }),
            readout({ label: "Delta to apply", value: money(preview.delta), kind: "alert" }),
            readout({ label: "Corrected cure", value: money(preview.corrected_escrow_cure) })) : null,
          preview ? el("div", {},
            el("div", { class: "field" }, el("label", { text: "Corrected escrow cure (USD)" }), amount,
              el("span", { class: "hint", text: `Rules in play: ${preview.rules.join(", ")}` })),
            el("div", { class: "field" }, el("label", { text: "Summary shown to the approver" }), summary),
            el("div", { class: "toolbar" },
              el("button", { class: "btn primary", type: "button", text: "Lock proposal to v" + loan.version, onclick: save }),
              el("button", { class: "btn ghost", type: "button", text: "Simulate concurrent save", onclick: simulateConflict })),
          ) : null,
          el("div", { style: "margin-top:16px" }, result),
        ),
      ),
      el("aside", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" }, el("div", { class: "panel-body" },
          notice({ kind: "info", title: "What a proposal locks", body: "The proposal stores the intent hash, the version it was drafted against, and the correction itself. Any later change to the loan makes it stale." }))),
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Existing proposals" })),
          el("div", { class: "panel-body" },
            loan.proposals.length
              ? el("ul", { style: "list-style:none;margin:0;padding:0;display:grid;gap:10px" },
                ...loan.proposals.map((p) => el("li", {},
                  el("span", { class: "num", style: "font-size:11px;color:#e3b672", text: `${p.proposal_id} · v${p.version} · ${p.status}` }),
                  el("p", { style: "font-size:13px;color:#b9b3a5", text: p.summary }))))
              : el("p", { style: "font-size:13px;color:#b9b3a5", text: "No proposal drafted yet." })),
        ),
      ),
    ),
  );
}

async function approvalScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Approval"]);
  const proposal = loan.latest_proposal;
  const me = await adapter.getMe();
  const isProposer = proposal?.proposed_by === "closer-person" && me.role === "closer";
  const result = el("div", { role: "status", "aria-live": "polite" });

  const decide = async (decision) => {
    const dlg = dialog({
      title: decision === "approve" ? "Approve this correction" : "Reject this correction",
      body: el("div", {},
        el("p", { style: "font-size:13px;color:#b9b3a5", text: proposal.summary }),
        el("p", { class: "num", style: "font-size:11px;margin-top:10px;color:#8b959f", text: `intent ${proposal.intent_hash}` }),
        el("p", { style: "margin-top:10px;font-size:13px", text: decision === "approve" ? "Approval moves readiness to READY_FOR_EXTERNAL_REVIEW. release_allowed stays false." : "Rejection returns the case to BLOCKED and the proposer must draft again." })),
      actions: [
        el("button", { class: "btn ghost", type: "button", text: "Cancel", onclick: () => dlg.close() }),
        el("button", { class: "btn primary", type: "button", text: decision === "approve" ? "Approve" : "Reject", onclick: async () => {
          try {
            const payload = await adapter.decideProposal(proposal.proposal_id, { decision, intent_hash: proposal.intent_hash, expected_version: loan.version, idempotency_key: "dec_" + Math.random().toString(36).slice(2, 10) });
            dlg.close();
            result.innerHTML = "";
            result.append(notice({ kind: decision === "approve" ? "ok" : "warn", title: decision === "approve" ? "Independent approval recorded" : "Correction rejected",
              body: `Case is now ${payload.readiness.replaceAll("_", " ")} at v${payload.loan_version}. release_allowed is ${payload.release_allowed}. The decision is hashed into the audit chain.` }));
            toast("Decision recorded", decision === "approve" ? "ok" : "");
            /* No re-route: the decision notice states the new readiness and must stay
               on screen, and the case data is stale until the operator reopens it. */
          } catch (error) {
            const api = statusOf(error);
            dlg.close();
            result.innerHTML = "";
            result.append(notice({ kind: "bad", title: api.code === "separation_of_duties" ? "Separation of duties" : "Decision refused", body: api.detail || api.code }));
          }
        } }),
      ],
    });
  };

  return el("div", {},
    pageHead("Independent approval", `${loan.external_ref} · ${me.role}`, [el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/audit`, text: "Audit" })]),
    !proposal
      ? notice({ kind: "warn", title: "No proposal to decide", body: "Draft a correction proposal before an approval can be recorded.", action: el("div", { class: "toolbar", style: "margin-top:8px" }, el("a", { class: "btn sm", href: `#/loans/${loan.loan_id}/proposal`, text: "Draft proposal" })) })
      : el("div", { class: "split" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Proposal" }), el("span", { class: "badge " + (proposal.status === "awaiting_approval" ? "review" : proposal.status === "approved" ? "ready" : "blocked"), text: proposal.status.replaceAll("_", " ") })),
          el("div", { class: "panel-body" },
            el("p", { style: "font-size:15px", text: proposal.summary }),
            el("div", { class: "grid grid-3", style: "margin-top:16px" },
              readout({ label: "Drafted against", value: "v" + proposal.expected_version }),
              readout({ label: "Current version", value: "v" + loan.version, kind: proposal.expected_version === loan.version ? "" : "alert" }),
              readout({ label: "Proposer", value: "Dana Reyes" }),
            ),
            el("p", { class: "engraved", style: "margin-top:16px", text: "Stored intent hash" }),
            el("p", { class: "num", style: "font-size:12px;word-break:break-all;color:#b9b3a5", text: proposal.intent_hash }),
            proposal.expected_version !== loan.version
              ? notice({ kind: "warn", title: "Stale proposal", body: `This proposal was drafted against v${proposal.expected_version} but the loan is now v${loan.version}. It cannot be approved until rebased.` })
              : null,
            el("div", { class: "toolbar", style: "margin-top:16px" },
              proposal.status === "awaiting_approval" && !isProposer
                ? [el("button", { class: "btn primary", type: "button", text: "Approve", onclick: () => decide("approve") }),
                  el("button", { class: "btn danger", type: "button", text: "Reject", onclick: () => decide("reject") })]
                : el("span", { class: "engraved", text: proposal.status === "awaiting_approval" ? "switch to the approver role to decide" : `decision: ${proposal.status}` })),
            el("div", { style: "margin-top:16px" }, result),
          ),
        ),
        el("aside", { class: "grid", style: "gap:16px" },
          el("section", { class: "panel" }, el("div", { class: "panel-body" },
            isProposer
              ? notice({ kind: "bad", title: "Separation of duties", body: "You drafted this correction. Role closer may not approve its own proposal. Switch the acting role to approver to record an independent decision." })
              : notice({ kind: "info", title: "Independent decision", body: "The approver sees the stored proposal, its intent hash and the exact version. The decision is written to the audit chain with the approver's identity." }))),
          el("section", { class: "panel" }, el("div", { class: "panel-body" },
            notice({ kind: "warn", title: "Release boundary", body: "Even after approval, release_allowed is false. This workspace never authorizes funding or legally operative delivery." }))),
        ),
      ),
  );
}

async function auditScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Audit history"]);
  const audit = await adapter.getAudit(id);
  const result = el("div", { role: "status", "aria-live": "polite" });

  const verify = async () => {
    result.innerHTML = "";
    const verdict = await adapter.verifyAudit(id);
    result.append(verdict.ok
      ? notice({ kind: "ok", title: "Chain verified", body: `${verdict.checked} entries hash to their predecessor; the head matches the stored receipt.` })
      : notice({ kind: "bad", title: "Chain broken", body: verdict.detail }));
  };

  return el("div", {},
    pageHead("Audit history", `${loan.external_ref} · ${audit.entries.length} entries`, [
      el("button", { class: "btn sm", type: "button", text: "Verify chain", onclick: verify }),
      el("button", { class: "btn sm ghost", type: "button", text: "Simulate tamper", onclick: () => { adapter.tamperAudit(); toast("Fixture altered: entry 3 rewritten", "bad"); route(); } }),
    ]),
    el("section", { class: "panel" },
      el("div", { class: "panel-head" }, el("h2", { text: "Receipts" }), el("span", { class: "engraved", text: "hash-chained" })),
      table({
        columns: [
          { label: "#", numeric: true, render: (r) => el("span", { class: "num", text: r.seq }) },
          { label: "At", render: (r) => el("span", { class: "num", text: fmt.date(r.at) }) },
          { label: "Actor", key: "actor" },
          { label: "Action", render: (r) => el("span", { class: "num", style: "font-size:11px", text: r.action }) },
          { label: "Detail", key: "detail" },
          { label: "Hash", render: (r) => el("span", { class: "num", style: "font-size:11px;color:#5f6a74", text: r.hash.slice(0, 12) + "…" }) },
        ],
        rows: audit.entries,
      }),
      el("div", { class: "panel-foot" }, el("span", { class: "engraved", text: `chain head ${fmt.shortHash(audit.chain_head)}` })),
    ),
    el("div", { style: "margin-top:16px" }, result),
  );
}

async function agentScreen(id) {
  const loan = await adapter.getLoan(id);
  currentLoanId = loan.loan_id;
  setCrumbs([loan.external_ref, "Agent investigation"]);
  const runs = await adapter.getAgentRuns(id);
  const me = await adapter.getMe();
  const result = el("div", { role: "status", "aria-live": "polite" });
  const active = runs[runs.length - 1] || null;

  const start = async () => {
    try {
      await adapter.startAgentRun(id);
      toast("Bounded run started · loan:read, evidence:read", "ok");
      route();
    } catch (error) { toast(statusOf(error).detail || "Run refused", "bad"); }
  };

  return el("div", {},
    pageHead("Agent investigation", `${loan.external_ref} · bounded capabilities`, [
      el("button", { class: "btn sm primary", type: "button", text: "Start bounded run", onclick: start, disabled: active && active.status === "outcome_unknown" }),
    ]),
    notice({ kind: "info", title: "What the agent may do", body: "A run receives only the capabilities the closer grants: read the loan, read evidence and findings, explain deterministic results, request evidence. It cannot approve, release, or edit terms beyond its grant." }),
    el("div", { class: "split", style: "margin-top:16px" },
      el("section", { class: "panel" },
        el("div", { class: "panel-head" }, el("h2", { text: "Runs" })),
        runs.length ? table({
          columns: [
            { label: "Run", render: (r) => el("span", { class: "num", style: "font-size:11px", text: r.run_id }) },
            { label: "Status", render: (r) => el("span", { style: "display:inline-flex;gap:6px;align-items:center" }, statusLed(r.status), r.status.replaceAll("_", " ")) },
            { label: "Steps", numeric: true, render: (r) => el("span", { class: "num", text: `${r.steps.length}/${r.max_steps}` }) },
            { label: "Capabilities", render: (r) => el("span", { class: "num", style: "font-size:11px", text: r.capabilities.join(", ") }) },
          ],
          rows: runs,
        }) : el("div", { class: "table-empty" }, el("p", { text: "No agent run has been started for this case." })),
      ),
      el("aside", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Transitions" })),
          el("div", { class: "panel-body" },
            active
              ? el("ol", { style: "list-style:none;margin:0;padding:0;display:grid;gap:12px" },
                ...active.steps.map((s) => el("li", {},
                  el("span", { class: "num", style: "font-size:11px;color:#e3b672", text: `step ${s.seq} · ${fmt.date(s.at)}` }),
                  el("p", { style: "font-size:13px" }, el("b", { text: s.action }), " · " + s.detail))))
              : el("p", { style: "font-size:13px;color:#b9b3a5", text: "No steps yet." }),
            active && active.status === "running"
              ? el("button", { class: "btn sm ghost", type: "button", style: "margin-top:12px", text: "Cancel run", onclick: async () => { await adapter.cancelAgentRun(active.run_id); toast("Run cancelled", ""); route(); } })
              : null),
        ),
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Outcome unknown" })),
          el("div", { class: "panel-body" },
            el("p", { style: "font-size:13px;color:#b9b3a5", text: "When an invocation times out after it left the gateway, the client cannot know whether the write landed. Check the run and the loan before authorizing another write." }),
            el("button", { class: "btn sm danger", type: "button", style: "margin-top:10px", text: "Simulate unknown outcome", disabled: !active, onclick: async () => {
              try {
                await adapter.simulateUnknownOutcome(active.run_id);
                result.innerHTML = "";
                result.append(notice({ kind: "bad", title: "INVOCATION_OUTCOME_UNKNOWN", body: "The run timed out after the request left the gateway. A task or proposal may already exist. Inspect the loan's tasks, proposals and audit receipts before retrying — do not send the write again.",
                  action: el("div", { class: "toolbar", style: "margin-top:8px" },
                    el("a", { class: "btn sm", href: `#/loans/${loan.loan_id}/tasks`, text: "Check tasks" }),
                    el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/proposal`, text: "Check proposals" }),
                    el("a", { class: "btn sm ghost", href: `#/loans/${loan.loan_id}/audit`, text: "Check audit" })) }));
                /* Keep the guidance visible: re-routing here would erase the only
                   explanation of what the unknown outcome means. */
              } catch (error) { toast(statusOf(error).detail || "Simulation failed", "bad"); }
            } }),
          )),
      ),
    ),
    el("div", { style: "margin-top:16px" }, result),
  );
}

async function settingsScreen() {
  const [{ org, members }, me] = await Promise.all([adapter.getOrg(), adapter.getMe()]);
  currentRoleLabel = me.role;
  const state = adapter.expiryState();
  const membersTable = table({
    columns: [
      { label: "Member", key: "name" },
      { label: "Role", render: (m) => el("span", { class: "num", style: "font-size:11px", text: m.role }) },
      { label: "Status", render: (m) => el("span", { style: "display:inline-flex;gap:6px;align-items:center" }, statusLed(m.status === "active" ? "parsed" : "processing"), m.status) },
      { label: "Last seen", render: (m) => el("span", { class: "num", text: m.last_seen ? fmt.date(m.last_seen) : "never" }) },
    ],
    rows: members,
  });
  const emptyToggle = el("input", { type: "checkbox", id: "empty-org", checked: state.emptyPortfolio ? "checked" : null });
  emptyToggle.addEventListener("change", () => { adapter.setEmptyPortfolio(emptyToggle.checked); toast(emptyToggle.checked ? "Portfolio emptied" : "Portfolio restored", ""); });

  return el("div", {},
    pageHead("Settings and organisation", `${org.name} · ${members.length} members`),
    el("div", { class: "split" },
      el("div", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Organisation" })),
          el("div", { class: "panel-body" },
            el("div", { class: "grid grid-2" },
              readout({ label: "Organisation", value: el("span", { style: "font-size:15px", text: org.name }) }),
              readout({ label: "Kind", value: el("span", { style: "font-size:15px", text: org.kind.replaceAll("_", " ") }) }),
            ),
            el("p", { class: "hint", style: "margin-top:12px", text: "Identity enrolment is controlled by the database operator. Each operator receives only their own credential; the CLI stores digests, never secrets." }),
          )),
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Members and roles" })),
          membersTable,
        ),
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Permissions in this role" })),
          el("div", { class: "panel-body" },
            el("ul", { class: "num", style: "margin:0;padding-left:18px;font-size:12px;color:#b9b3a5;display:grid;gap:4px" },
              ...(me.capabilities || []).map((c) => el("li", { text: c }))),
            el("p", { class: "hint", style: "margin-top:10px", text: "A role that lacks a capability never sees the action as enabled; the API would answer 403 regardless of the interface." }),
          )),
      ),
      el("aside", { class: "grid", style: "gap:16px" },
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Session" })),
          el("div", { class: "panel-body" },
            el("p", { class: "engraved", text: "Issued" }),
            el("p", { class: "num", style: "font-size:13px", text: fmt.date(me.session.issued_at) }),
            el("p", { class: "engraved", style: "margin-top:10px", text: "Expires" }),
            el("p", { class: "num", style: "font-size:13px", text: fmt.date(me.session.expires_at) }),
            el("button", { class: "btn sm danger", type: "button", style: "margin-top:12px", text: "Expire this session", onclick: () => { adapter.expireSession(); route(); } }),
          )),
        el("section", { class: "panel" },
          el("div", { class: "panel-head" }, el("h2", { text: "Fixture controls" })),
          el("div", { class: "panel-body" },
            el("label", { for: "empty-org", style: "display:flex;gap:8px;align-items:center;min-height:40px;font-size:13px" }, emptyToggle, "Simulate a newly created organisation"),
            el("p", { class: "hint", text: "Switches the portfolio to zero loans so empty states are inspectable. No data leaves this tab." }),
          )),
      ),
    ),
  );
}

/* ---------------- auth wall ---------------- */

function authWall() {
  view.innerHTML = "";
  const button = el("button", { class: "btn primary", type: "button", text: "Sign in again", onclick: async () => {
    adapter.restoreSession();
    route();
  } });
  view.append(el("div", { class: "panel", style: "max-width:520px;margin:8vh auto" },
    el("div", { class: "panel-body" },
      el("p", { class: "eyebrow engraved", text: "Session ended" }),
      el("h1", { class: "view-title", text: "Your session expired" }),
      el("p", { style: "color:#b9b3a5;margin-top:8px", text: "The workspace credential is no longer valid, so no loan data is shown. Sign in again to resume — nothing was lost, and the case version has not changed." }),
      el("div", { class: "toolbar", style: "margin-top:16px" }, button),
      el("p", { class: "engraved", style: "margin-top:16px", text: "HTTP 401 · session_expired" }),
    )));
}

/* ---------------- router ---------------- */

let currentRoleLabel = "closer";

function parse() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [pathPart, queryPart] = raw.split("?");
  const segments = pathPart.split("/").filter(Boolean);
  return { segments, query: new URLSearchParams(queryPart || "") };
}

function renderErrorState(error) {
  view.innerHTML = "";
  if (statusOf(error).status === 401) { authWall(); return; }
  view.append(errorPanel(error, () => route()));
}

async function route() {
  const { segments, query } = parse();
  const name = segments[0] || "overview";
  const id = segments[1];
  buildNav();
  sidebar.classList.remove("open");
  navToggle.setAttribute("aria-expanded", "false");
  view.setAttribute("aria-busy", "true");

  try {
    await adapter.getMe();
    session.expired = false;
  } catch (error) {
    view.setAttribute("aria-busy", "false");
    if (statusOf(error).status === 401) { authWall(); return; }
    renderErrorState(error);
    return;
  }

  view.innerHTML = "";
  view.append(loadingPanel("Reading workspace"));

  try {
    let node;
    if (name === "overview") { setCrumbs(["Overview"]); markActive("overview"); node = await overviewScreen(); }
    else if (name === "loans" && !id) { setCrumbs(["Loan portfolio"]); markActive("loans"); node = await loansScreen(null, query); }
    else if (name === "loans" && id === "new") { setCrumbs(["Loan portfolio", "New loan"]); markActive("loans"); node = await newLoanScreen(); }
    else if (name === "loans" && id) {
      const rest = segments[2] || "";
      markActive(rest || "loans");
      if (!rest) node = await loanScreen(id);
      else if (rest === "evidence") { markActive("evidence"); node = await evidenceScreen(id); }
      else if (rest === "findings") { markActive("findings"); node = await findingsScreen(id); }
      else if (rest === "upload") { markActive("upload"); node = await uploadScreen(id); }
      else if (rest === "tasks") { markActive("tasks"); node = await tasksScreen(id); }
      else if (rest === "proposal") { markActive("proposal"); node = await proposalScreen(id); }
      else if (rest === "approval") { markActive("approval"); node = await approvalScreen(id); }
      else if (rest === "audit") { markActive("audit"); node = await auditScreen(id); }
      else if (rest === "agent") { markActive("agent"); node = await agentScreen(id); }
    } else if (name === "settings") { setCrumbs(["Organisation", "Settings"]); markActive("settings"); node = await settingsScreen(); }

    view.innerHTML = "";
    if (node) {
      view.append(node);
      const title = view.querySelector(".view-title");
      if (title) { title.setAttribute("tabindex", "-1"); title.focus({ preventScroll: true }); }
    } else {
      view.append(el("div", { class: "panel" }, el("div", { class: "panel-body" },
        el("h1", { class: "view-title", text: "Route not found" }),
        el("p", { style: "margin-top:8px;color:#b9b3a5" }, "The route ", el("code", { text: location.hash }), " does not exist in this workspace."),
        el("a", { class: "btn sm", style: "margin-top:12px", href: "#/overview", text: "Back to overview" }))));
    }
    view.setAttribute("aria-busy", "false");
  } catch (error) {
    view.setAttribute("aria-busy", "false");
    renderErrorState(error);
  }
}

/* ---------------- chrome ---------------- */

async function bootChrome() {
  try {
    const me = await adapter.getMe();
    session.me = me;
    orgSlot.textContent = me.org.name;
    roleSelect.value = me.role;
  } catch {
    orgSlot.textContent = "Synthetic Closing Office";
  }
  roleSelect.addEventListener("change", async () => {
    try {
      await adapter.setRole(roleSelect.value);
      toast(`Acting as ${roleSelect.value.replaceAll("_", " ")}`, "");
      route();
    } catch (error) {
      toast(statusOf(error).detail || "Role switch refused", "bad");
      roleSelect.value = "closer";
    }
  });
  navToggle.addEventListener("click", () => {
    const open = sidebar.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  window.addEventListener("hashchange", route);
  route();
}

bootChrome();
