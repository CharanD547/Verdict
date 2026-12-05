// V02 · Institutional Editorial — case-file workspace.
import { createAdapter, ApiError } from "./fixtures.js?v=4";
import { $, h, money, compact, when, badge, skeletonRows, statePanel, note, dataTable, toast, openSheet, revealRail, field, tabs } from "./ui.js?v=4";

const api = createAdapter();
const view = $("#view");
const rail = $("#rail");
let role = "closer";
let booted = false;
// Guards against a slow fixture response from an earlier route overwriting the
// screen the operator has already navigated to.
let drawSeq = 0;

const ROLES = [
  ["closer", "Closer (you)"],
  ["approver", "Independent approver"],
  ["insurance_peer", "Counterparty · insurer"],
  ["auditor", "Auditor (read-only)"],
];

const NAV = [
  ["#/overview", "Overview"],
  ["#/loans", "Loan portfolio"],
  ["#/loans/new", "New loan"],
  ["#/settings", "Organisation"],
];

const money2 = (value) => money(value);

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [pathPart, queryPart] = raw.split("?");
  return { segments: pathPart.split("/").filter(Boolean), query: new URLSearchParams(queryPart || "") };
}

function setRoute(hash, { replace = false } = {}) {
  if (replace) history.replaceState(null, "", hash);
  else location.hash = hash;
  if (replace) render();
}

function shellNav(active) {
  rail.replaceChildren(
    h("div", { class: "sidebar__section" },
      h("p", { class: "sidebar__title" }, "Sections"),
      h("ul", { class: "navlist" }, ...NAV.map(([href, label]) =>
        h("li", {}, h("a", { href, "aria-current": active === href ? "page" : null }, label)))),
    ),
    h("div", { class: "sidebar__section" },
      h("p", { class: "sidebar__title" }, "Principals"),
      h("p", { class: "small" }, "Closer: closer-person"),
      h("p", { class: "small muted" }, "Approver: approver-person"),
      h("p", { class: "small muted" }, "Separation of duties enforced by the decision endpoint."),
    ),
    h("div", { class: "sidebar__section" },
      h("p", { class: "sidebar__title" }, "Release state"),
      h("p", { class: "small mono" }, "release_allowed: false"),
      h("p", { class: "micro muted" }, "No screen can change this fixture value."),
    ),
  );
}

function loadingShell(title) {
  view.replaceChildren(
    h("p", { class: "kicker" }, "Case file"),
    h("h1", { class: "display", style: "font-size:var(--step-3)" }, title),
    h("div", { class: "mt-5" }, skeletonRows(5)),
  );
}

function errorScreen(error, retry) {
  const expired = error.status === 401;
  view.replaceChildren(statePanel({
    kicker: expired ? "Session" : "Request failed",
    title: expired ? "Your operator session expired" : error.message,
    tone: "error",
    body: [
      `Status ${error.status} · ${error.code || "error"}`,
      error.message,
      error.remedy || "Nothing was applied. Retry or return to the portfolio.",
    ],
    actions: [
      expired
        ? h("button", { class: "btn btn--primary", onclick: () => { window.__v02Simulate.sessionExpired = false; toast("Session restored for this fixture session."); render(); } }, "Sign in again")
        : h("button", { class: "btn btn--primary", onclick: () => render() }, "Retry"),
      h("a", { class: "btn", href: "#/loans" }, "Back to portfolio"),
    ],
  }));
}

async function withState(loader, draw) {
  const mine = drawSeq;
  try {
    const data = await loader();
    if (mine !== drawSeq) return;
    draw(data);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    errorScreen(error);
  }
}

function guardRole(allowed, label) {
  if (allowed.includes(role)) return true;
  view.replaceChildren(statePanel({
    kicker: "Permission",
    title: `The ${role.replace("_", " ")} role cannot open ${label}`,
    body: [
      "Your credential is valid, but this action is limited to a different principal in the organisation.",
      "Role gating mirrors the bearer-token scopes of the workspace contract: a role only sees the screens its credential covers.",
    ],
    actions: [
      h("button", { class: "btn", onclick: () => { role = "closer"; $("#role").value = "closer"; render(); } }, "Switch to closer"),
      h("a", { class: "btn btn--ghost", href: "#/overview" }, "Back to overview"),
    ],
  }));
  return false;
}

// ---------------- overview ----------------
async function screenOverview() {
  shellNav("#/overview");
  loadingShell("Overview");
  await withState(() => api.getDashboard(), (data) => {
    view.replaceChildren(
      h("div", { class: "section-head" }, h("span", { class: "num" }, "01"), h("h2", {}, "Overview")),
      h("p", { class: "lede" }, "Every case in this organisation, ranked by what still prevents an external review."),
      h("dl", { class: "figures mt-5" },
        figure("Cases", data.loans_total), figure("Blocked", data.blocked), figure("Ready", data.ready),
        figure("Cure held", money(data.cure_held)), figure("Open findings", data.findings_open)),
      data.blocked ? note("danger", "One case cannot proceed", "SYN-2026-0142 holds a $495.00 understatement against a $615.00 cure and is awaiting independent approval.", "release_allowed is false for every case, including approved ones.") : null,
      h("div", { class: "section-head mt-6" }, h("span", { class: "num" }, "02"), h("h2", {}, "Queue")),
      dataTable({
        caption: "Cases not yet ready for external review.",
        head: ["Reference", "Borrower", { label: "Amount", num: true }, "Readiness", "Updated"],
        rows: data.queue.map((entry) => h("tr", {},
          h("td", {}, h("a", { href: `#/loans/${entry.id}` }, entry.id)),
          h("td", {}, entry.borrower),
          h("td", { class: "num" }, compact(entry.amount)),
          h("td", {}, badge(entry.readiness)),
          h("td", { class: "mono small" }, when(entry.update).split(",")[0]))),
        empty: "The queue is clear.",
      }),
      h("div", { class: "section-head mt-6" }, h("span", { class: "num" }, "03"), h("h2", {}, "Recent receipts")),
      h("div", { class: "margin-rail" }, ...data.recent.map((event) => h("article", { class: "rail-event" },
        h("time", {}, when(event.at)), h("p", { class: "small" }, h("b", {}, event.kind), ` · ${event.loan}`), h("p", { class: "micro muted" }, event.detail)))),
    );
    revealRail(view);
  });
}

function figure(label, value) {
  return h("div", { class: "figure-cell" }, h("dt", {}, label), h("dd", {}, value));
}

// ---------------- portfolio ----------------
async function screenLoans(query) {
  shellNav("#/loans");
  const q = query.get("q") || "";
  const readiness = query.get("readiness") || "ALL";
  const cursor = Number(query.get("cursor") || 0);
  loadingShell("Loan portfolio");
  await withState(() => api.listLoans({ q, readiness, cursor, pageSize: 3 }), (data) => {
    const search = h("input", { class: "input", id: "search", type: "search", value: q, placeholder: "Search reference, borrower or property", "aria-label": "Search cases" });
    let timer = null;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => setRoute(`#/loans?q=${encodeURIComponent(search.value)}&readiness=${readiness}`, { replace: true }), 220);
    });
    const chips = ["ALL", "BLOCKED", "IN_REVIEW", "READY_FOR_EXTERNAL_REVIEW", "INCOMPLETE"].map((option) =>
      h("button", {
        class: "btn btn--sm" + (option === readiness ? " btn--primary" : " btn--ghost"),
        type: "button", "aria-pressed": String(option === readiness),
        onclick: () => setRoute(`#/loans?q=${encodeURIComponent(q)}&readiness=${option}`),
      }, option === "ALL" ? "All" : option.replaceAll("_", " ").toLowerCase()));

    view.replaceChildren(
      h("div", { class: "section-head" }, h("span", { class: "num" }, "01"), h("h2", {}, "Loan portfolio")),
      h("div", { class: "row row--between" }, h("div", { style: "flex:1 1 320px" }, search), h("div", { class: "row" }, ...chips)),
      h("p", { class: "micro muted mt-2" }, h("span", { class: "mono" }, `${data.total} case${data.total === 1 ? "" : "s"}`), " · fixture adapter, GET /v1/loans"),
      h("div", { class: "mt-4" }, dataTable({
        caption: q || readiness !== "ALL" ? `Filtered view · ${q ? `“${q}” · ` : ""}${readiness.replaceAll("_", " ")}` : "All cases in this organisation.",
        head: ["Reference", "Borrower", { label: "Amount", num: true }, { label: "Cure", num: true }, "Readiness", ""],
        rows: data.items.map((loan) => h("tr", {},
          h("td", { class: "mono small" }, loan.id),
          h("td", {}, loan.borrower),
          h("td", { class: "num" }, compact(loan.amount)),
          h("td", { class: "num" }, money2(loan.cure_held)),
          h("td", {}, badge(loan.readiness)),
          h("td", {}, h("a", { href: `#/loans/${loan.id}` }, "Open case →")))),
        empty: "No case matches this search. Clear the filters, or create a new synthetic case.",
      })),
      h("div", { class: "row row--between mt-4" },
        h("button", { class: "btn btn--ghost", disabled: cursor === 0, onclick: () => setRoute(`#/loans?q=${encodeURIComponent(q)}&readiness=${readiness}&cursor=${Math.max(0, cursor - 3)}`) }, "← Previous"),
        h("button", { class: "btn btn--ghost", disabled: data.next_cursor == null, onclick: () => setRoute(`#/loans?q=${encodeURIComponent(q)}&readiness=${readiness}&cursor=${data.next_cursor}`) }, "Next →")),
    );
  });
}

// ---------------- new loan ----------------
async function screenNewLoan() {
  shellNav("#/loans/new");
  if (!guardRole(["closer", "approver"], "loan creation")) return;
  const key = "idem-" + Math.random().toString(16).slice(2, 10);
  const errors = {};
  const values = { external_ref: "SYN-2026-", borrower: "", amount: "", rate: "6.375" };
  const form = h("form", { novalidate: true });
  const errorSlot = h("div", { role: "alert", "aria-live": "polite" });
  const status = h("div", { class: "mt-4" });

  function draw() {
    form.replaceChildren(
      field({ id: "ref", label: "External reference", value: values.external_ref, hint: "Must start with SYN- · supplied as external_ref", error: errors.external_ref, required: true }),
      field({ id: "borrower", label: "Borrower (synthetic)", value: values.borrower, hint: "Names in this fixture are invented.", error: errors.borrower, required: true }),
      field({ id: "amount", label: "Loan amount (USD)", type: "number", min: "1", step: "0.01", value: values.amount, error: errors.amount, required: true }),
      field({ id: "rate", label: "Note rate (%)", type: "number", step: "0.001", value: values.rate, error: errors.rate }),
      h("p", { class: "field__hint" }, `Idempotency-Key: ${key} · a retry with this key returns the original receipt.`),
      h("div", { class: "row mt-4" },
        h("button", { class: "btn btn--primary", type: "submit" }, "Create synthetic case"),
        h("a", { class: "btn btn--ghost", href: "#/loans" }, "Cancel")),
    );
    form.querySelectorAll("input").forEach((input) => input.addEventListener("input", () => { values[input.id === "ref" ? "external_ref" : input.id] = input.value; }));
  }
  draw();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorSlot.replaceChildren(); status.replaceChildren();
    Object.keys(errors).forEach((k) => delete errors[k]);
    if (!/^SYN-/.test(values.external_ref)) errors.external_ref = "Reference must start with SYN-.";
    if (!values.borrower.trim()) errors.borrower = "Borrower is required.";
    if (!(Number(values.amount) > 0)) errors.amount = "Enter an amount greater than zero.";
    draw();
    if (Object.keys(errors).length) {
      errorSlot.replaceChildren(note("danger", "The case was not created", "Validation runs before any write; nothing was sent."));
      return;
    }
    status.replaceChildren(skeletonRows(2));
    try {
      const result = await api.createLoan({ ...values, amount: Number(values.amount), idempotency_key: key });
      status.replaceChildren(note("ok", "Case created", `${result.loan.external_ref} · version ${result.loan.version} · receipt ${result.receipt.idempotency_key}.`, "No Loan Estimate exists yet, so the case reports INCOMPLETE."),
        h("p", { class: "mt-3" }, h("a", { class: "btn btn--primary", href: `#/loans/${result.loan.id}` }, "Open the case →")));
      toast("Synthetic case created.");
    } catch (error) {
      status.replaceChildren(statePanel({ kicker: "Create failed", title: error.message, body: [error.remedy || "Nothing was applied."], actions: [h("button", { class: "btn", onclick: () => form.requestSubmit() }, "Retry")] }));
    }
  });

  view.replaceChildren(
    h("div", { class: "section-head" }, h("span", { class: "num" }, "01"), h("h2", {}, "New synthetic loan")),
    h("p", { class: "lede" }, "Intake creates the case only. Terms and the Loan Estimate are versioned from here."),
    h("div", { class: "two-col mt-5" },
      h("div", {}, form, errorSlot, status),
      h("aside", { class: "margin-rail" },
        h("h3", {}, "Contract"),
        h("p", { class: "small" }, "POST /v1/loans"),
        h("p", { class: "small muted" }, "Fixed-rate USD monthly purchase terms. Send Idempotency-Key; the server replays the original receipt on retry."),
        h("p", { class: "small muted mt-3" }, "Draft editing ends when a Closing Disclosure is received; the governed exception process applies after intake."),
      )),
  );
}

// ---------------- loan shell ----------------
function loanHeader(loan, section) {
  const tabsList = [
    ["", "Summary"], ["/evidence", "Evidence"], ["/findings", "Findings"], ["/upload", "Upload CD"],
    ["/tasks", "Counterparty"], ["/proposal", "Correction"], ["/approval", "Approval"], ["/audit", "Audit"], ["/agent", "Agent"],
  ];
  return h("div", {},
    h("div", { class: "case-head" },
      h("div", {},
        h("p", { class: "ref" }, loan.external_ref, " · version ", String(loan.version)),
        h("h1", {}, loan.borrower),
        h("p", { class: "small muted" }, loan.property, " · ", compact(loan.amount), " at ", loan.rate, "%")),
      h("div", { class: "row" }, badge(loan.readiness), h("span", { class: "badge badge--quiet" }, "release_allowed: false"))),
    h("nav", { class: "demo__tabs mt-4", "aria-label": "Case sections" }, ...tabsList.map(([suffix, label]) =>
      h("a", {
        class: "demo__tab", href: `#/loans/${loan.id}${suffix}`,
        "aria-current": suffix === section ? "page" : null,
        style: suffix === section ? "background:var(--ink);color:var(--paper)" : "",
      }, label))),
  );
}

function loanRail(loan) {
  return h("aside", { class: "margin-rail" },
    h("h3", {}, "Audit margin"),
    ...loan.audit.slice().reverse().map((event) => h("article", { class: "rail-event" },
      h("time", {}, when(event.at)),
      h("p", { class: "small" }, h("b", {}, event.kind)),
      h("p", { class: "micro muted" }, event.actor, " · ", event.detail))),
  );
}

async function loadLoan(id) {
  return api.getLoan(id);
}

// ---------------- loan summary ----------------
async function screenLoanSummary(id) {
  shellNav("#/loans");
  loadingShell("Case file");
  await withState(() => loadLoan(id), (loan) => {
    view.replaceChildren(
      loanHeader(loan, ""),
      h("div", { class: "case-grid" },
        h("div", {},
          h("dl", { class: "figures" },
            figure("Cure held", money(loan.cure_held)),
            figure("Understated by", money(loan.understated_by)),
            figure("Open findings", String(loan.findings.length)),
            figure("Documents", String(loan.artefacts.length))),
          loan.readiness === "BLOCKED" ? h("div", { class: "mt-4" }, note("danger", "Blocked from external review", `A $${loan.understated_by.toFixed(2)} understatement remains against the disclosed cure.`, "Draft a correction, then obtain an independent decision. release_allowed stays false.")) : null,
          loan.readiness === "READY_FOR_EXTERNAL_REVIEW" ? h("div", { class: "mt-4" }, note("ok", "Ready for external review", "An independent principal approved the correction against the pinned version.", "This is readiness inside Verdict, not a release authorisation.")) : null,
          h("div", { class: "section-head mt-6" }, h("span", { class: "num" }, "01"), h("h2", {}, "Loan Estimate → Closing Disclosure")),
          dataTable({
            caption: "Amounts in USD. Differences are computed deterministically by the rule pack, not by the interface.",
            head: ["Line", { label: "Loan Estimate", num: true }, { label: "Closing Disclosure", num: true }, { label: "Delta", num: true }],
            rows: [
              ["Cure escrow withheld", loan.le?.cure_escrow, loan.cd?.cure_escrow],
              ["Aggregate adjustment", loan.le?.aggregate_adjustment, loan.cd?.aggregate_adjustment],
              ["Lender credits", loan.le?.lender_credits, loan.cd?.lender_credits],
            ].map(([label, le, cd]) => {
              const delta = (Number(cd ?? 0) - Number(le ?? 0));
              return h("tr", {},
                h("td", {}, label),
                h("td", { class: "num" }, le == null ? "—" : money2(le)),
                h("td", { class: "num" }, cd == null ? "—" : money2(cd)),
                h("td", { class: "num", style: delta ? "color:var(--oxblood);font-weight:600" : "" }, le == null || cd == null ? "—" : (delta > 0 ? "+" : "") + money2(delta)));
            }),
          }),
          loan.artefacts.length ? h("div", { class: "mt-5" }, h("div", { class: "section-head" }, h("span", { class: "num" }, "02"), h("h2", {}, "Documents")),
            dataTable({ head: ["Document", "Kind", "Status", "Received"], rows: loan.artefacts.map((art) => h("tr", {},
              h("td", {}, h("a", { href: `#/loans/${loan.id}/evidence` }, art.name)),
              h("td", { class: "mono small" }, art.kind),
              h("td", {}, art.status),
              h("td", { class: "mono small" }, when(art.at)))) })) : null,
        ),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

// ---------------- evidence ----------------
async function screenEvidence(id) {
  loadingShell("Evidence");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    if (!guardRole(["closer", "approver", "auditor"], "evidence review")) return;
    view.replaceChildren(
      loanHeader(loan, "/evidence"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("p", { class: "lede" }, "Every finding traces to a line in a stored document. The viewer shows the applied values, not a screenshot."),
          loan.artefacts.length === 0 ? statePanel({
            kicker: "Missing evidence", title: "No documents have been received",
            body: ["This case has no Loan Estimate, so a Closing Disclosure cannot be accepted yet.", "Upload the Loan Estimate through intake, then return here."],
            actions: [h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/upload` }, "Go to upload")],
          }) : h("div", { class: "mt-5" }, ...loan.artefacts.map((art) => h("article", { class: "stack", style: "border-top:1px solid var(--rule);padding-top:var(--s-4);margin-bottom:var(--s-5)" },
            h("div", { class: "row row--between" },
              h("div", {}, h("p", { class: "kicker" }, art.kind.replaceAll("_", " ")), h("h3", { style: "font:400 var(--step-1)/1.3 var(--serif)" }, art.name)),
              h("span", { class: `badge badge--${art.status === "applied" ? "ready" : art.status === "processing" ? "review" : "blocked"}` }, art.status)),
            h("p", { class: "micro muted mono" }, `${art.id} · ${art.bytes.toLocaleString()} bytes · received ${when(art.at)}`),
            art.status === "processing" ? note("warn", "Extraction running", "Values below are provisional and may move while the job finishes.", "The case reports IN_REVIEW until the artefact is applied.") : null,
            art.kind === "loan_estimate" && loan.le ? evidenceTable("Loan Estimate", loan.le) : null,
            art.kind === "closing_disclosure" && loan.cd ? evidenceTable("Closing Disclosure", loan.cd) : null,
          ))),
          h("div", { class: "row mt-4" },
            h("button", { class: "btn btn--ghost", onclick: () => { window.__v02Simulate.processingFailure = true; toast("Next upload will fail extraction (fixture fault armed)."); } }, "Arm processing failure"),
            h("button", { class: "btn btn--ghost", onclick: () => { window.__v02Simulate.processingFailure = false; toast("Extraction fault cleared."); } }, "Clear fault")),
        ),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

function evidenceTable(label, values) {
  const rows = [
    ["Cure escrow withheld", values.cure_escrow],
    ["Aggregate adjustment", values.aggregate_adjustment],
    ["Lender credits", values.lender_credits],
  ];
  return dataTable({
    caption: `${label} · applied values`,
    head: ["Field", { label: "Amount", num: true }],
    rows: rows.map(([name, amount]) => h("tr", {}, h("td", {}, name), h("td", { class: "num" }, amount == null ? "—" : money2(amount)))),
  });
}

// ---------------- findings ----------------
async function screenFindings(id) {
  loadingShell("Findings");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    view.replaceChildren(
      loanHeader(loan, "/findings"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("p", { class: "lede" }, "Findings are produced by the deterministic rule pack and stored against the case version."),
          loan.findings.length === 0 ? statePanel({ kicker: "Clear", title: "No findings on this version", body: ["The applied Closing Disclosure is within every disclosed tolerance.", "An independent principal still has to approve before the case is ready for external review."] }) :
            h("div", { class: "stack mt-5" }, ...loan.findings.map((finding) => h("article", { style: "border-top:1px solid var(--ink);padding-top:var(--s-3)" },
              h("div", { class: "row row--between" }, h("span", { class: "mono small" }, finding.id, " · ", finding.severity), h("span", { class: "badge badge--quiet" }, finding.status)),
              h("h3", { style: "font:400 var(--step-1)/1.3 var(--serif);margin-top:0.3rem" }, finding.field),
              h("p", { class: "small muted" }, finding.rule),
              h("dl", { class: "figures mt-3" }, figure("Loan Estimate", money2(finding.le)), figure("Closing Disclosure", money2(finding.cd)), figure("Delta", (finding.delta > 0 ? "+" : "") + money2(finding.delta))),
              h("details", { class: "mt-3" }, h("summary", { class: "small" }, "Why this finding exists"), h("p", { class: "small muted mt-2" }, finding.note)),
              h("p", { class: "mt-3" }, h("a", { class: "btn btn--sm", href: `#/loans/${loan.id}/proposal` }, "Draft the correction →")))))),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

// ---------------- upload ----------------
async function screenUpload(id) {
  loadingShell("Upload Closing Disclosure");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    if (!guardRole(["closer"], "document upload")) return;
    const progress = h("div", { class: "mt-4", role: "status", "aria-live": "polite" });
    const result = h("div", { class: "mt-4" });
    const input = h("input", { class: "input", id: "cd-file", type: "file", accept: ".json,.pdf" });

    async function submit(file) {
      result.replaceChildren();
      progress.replaceChildren(
        h("p", { class: "small" }, "Uploading · ", file.name),
        h("div", { style: "height:6px;background:var(--paper-3);border:1px solid var(--rule-strong)" }, h("div", { id: "bar", style: "height:100%;width:8%;background:var(--oxblood);transition:width 600ms linear" })),
      );
      const bar = progress.querySelector("#bar");
      const setBar = (width) => { if (bar && bar.isConnected) bar.style.width = width; };
      requestAnimationFrame(() => setBar("72%"));
      try {
        const response = await api.uploadClosingDisclosure(loan.id, file);
        setBar("100%");
        progress.replaceChildren();
        result.replaceChildren(note("ok", "Closing Disclosure applied", `${file.name} was parsed and applied at version ${response.version}.`, "Findings were recomputed; release_allowed remains false."),
          h("p", { class: "mt-3" }, h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/findings` }, "Review findings →")));
        toast("Document applied.");
      } catch (error) {
        progress.replaceChildren();
        result.replaceChildren(statePanel({
          kicker: "Upload rejected", title: error.message, tone: "error",
          body: [error.remedy || "Nothing was applied."],
          actions: [h("button", { class: "btn", onclick: () => input.click() }, "Choose another file"),
            h("a", { class: "btn btn--ghost", href: `#/loans/${loan.id}/evidence` }, "Inspect stored evidence")],
        }));
      }
    }

    input.addEventListener("change", () => { if (input.files[0]) submit(input.files[0]); });

    view.replaceChildren(
      loanHeader(loan, "/upload"),
      h("div", { class: "two-col" },
        h("div", {},
          h("p", { class: "lede" }, "A Closing Disclosure can only be applied after a Loan Estimate exists."),
          loan.le ? null : note("danger", "Loan Estimate required", "This case has no applied Loan Estimate, so the upload endpoint returns 409.", "Create the estimate through intake before uploading a disclosure."),
          h("div", { class: "mt-4" }, h("label", { class: "label", for: "cd-file" }, "Closing Disclosure (.json or .pdf)"), input),
          h("p", { class: "field__hint mt-2" }, "Restricted synthetic formats only · OCR and arbitrary lender PDFs are out of scope."),
          h("div", { class: "row mt-4" },
            h("button", { class: "btn btn--primary", onclick: () => { const file = new File([JSON.stringify({ synthetic: true })], "CD-0142-fixture.json", { type: "application/json" }); submit(file); } }, "Use a synthetic fixture file"),
            h("button", { class: "btn btn--ghost", onclick: () => submit(new File(["x"], "CD-0142.csv", { type: "text/csv" })) }, "Try an unsupported format")),
          progress, result),
        h("aside", { class: "margin-rail" }, h("h3", {}, "Processing"), h("p", { class: "small" }, "POST /v1/loans/{id}/artifacts"), h("p", { class: "small muted" }, "The artefact evidence resource reports parsing and application separately; a failed extraction applies nothing.")),
      ),
    );
  });
}

// ---------------- tasks ----------------
async function screenTasks(id) {
  loadingShell("Counterparty");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    if (!guardRole(["closer", "approver", "insurance_peer"], "counterparty requests")) return;
    const isPeer = role === "insurance_peer";
    const mine = loan.tasks.filter((task) => isPeer ? task.assignee === "insurance-person" : true);
    view.replaceChildren(
      loanHeader(loan, "/tasks"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("p", { class: "lede" }, "Evidence is requested from the organisation that holds it, and submitted under that organisation's own credential."),
          mine.length === 0 ? statePanel({ kicker: "Empty", title: "No counterparty requests yet", body: ["A scoped request names the assignee and the exact field needed.", "The counterparty sees only the task, never the whole case."] }) :
            h("div", { class: "stack mt-5" }, ...mine.map((task) => h("article", { style: "border-top:1px solid var(--rule);padding-top:var(--s-3)" },
              h("div", { class: "row row--between" }, h("span", { class: "mono small" }, task.id), h("span", { class: "badge badge--quiet" }, task.status)),
              h("p", { class: "mt-2" }, task.request),
              h("p", { class: "micro muted" }, "Assignee: ", task.assignee_role, " · ", task.assignee),
              task.evidence ? h("p", { class: "small mt-2" }, h("b", {}, "Submitted evidence: "), task.evidence) : null,
              isPeer && task.status === "requested" ? h("form", { class: "mt-3", onsubmit: async (event) => {
                event.preventDefault();
                const value = new FormData(event.target).get("evidence");
                try { await api.submitTask(task.id, { evidence: value }); toast("Evidence submitted."); render(); }
                catch (error) { toast(error.message); }
              } }, h("label", { class: "label", for: `ev-${task.id}` }, "Evidence reference"), h("input", { class: "input mt-2", id: `ev-${task.id}`, name: "evidence", required: true, placeholder: "Binder reference and amount" }), h("button", { class: "btn btn--primary mt-2", type: "submit" }, "Submit evidence")) : null,
            ))),
          !isPeer ? h("div", { class: "mt-5" }, h("button", { class: "btn", onclick: () => requestTaskDialog(loan) }, "Request counterparty evidence")) : null,
        ),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

function requestTaskDialog(loan) {
  const form = h("form", { id: "task-form" },
    field({ id: "task-request", label: "What evidence is needed", tag: "textarea", placeholder: "Confirm the escrow cure remitted to the servicer" }),
    field({ id: "task-assignee", label: "Assignee", tag: "select", options: ["insurance-person", "servicer-person"] }),
    field({ id: "task-role", label: "Eligible role", tag: "select", options: ["insurance_peer", "servicing_peer"] }),
  );
  const sheet = openSheet({
    title: "Request counterparty evidence",
    body: h("div", {}, h("p", { class: "small muted" }, "Scoped to this case and this assignee. No other case is visible to them."), form),
    footer: [h("button", { class: "btn", type: "button", onclick: () => sheet.close() }, "Cancel"),
      h("button", { class: "btn btn--primary", type: "submit", form: "task-form" }, "Send request")],
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api.requestTask(loan.id, { request: $("#task-request").value, assignee: $("#task-assignee").value, assignee_role: $("#task-role").value });
      sheet.close();
      toast("Request recorded.");
      render();
    } catch (error) { toast(error.message); }
  });
}

// ---------------- proposal ----------------
async function screenProposal(id) {
  loadingShell("Correction proposal");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    if (!guardRole(["closer"], "the correction editor")) return;
    const stale = loan.proposal && loan.proposal.version !== loan.version;
    const result = h("div", { class: "mt-4" });
    const preview = h("div", { class: "mt-4" });
    const form = h("form", { id: "proposal-form" },
      field({ id: "cure", label: "Cure escrow withheld", type: "number", step: "0.01", value: String(loan.cure_held) }),
      field({ id: "bucket", label: "Aggregate adjustment bucket", type: "number", step: "0.01", value: "0.00" }),
      h("p", { class: "field__hint" }, `Pinned to version ${loan.version}. A write at any other version returns 409.`),
      h("div", { class: "row mt-3" },
        h("button", { class: "btn", type: "button", onclick: async () => {
          try { const data = await api.getCorrectionPreview(loan.id); preview.replaceChildren(note("ok", "Preview computed", `${data.findings_closed} finding(s) close · understatement after correction ${money2(data.understated_by_after)}.`, `Preview hash ${data.preview_hash} · release_allowed: false`)); }
          catch (error) { preview.replaceChildren(note("danger", "Preview failed", error.message)); }
        } }, "Preview evaluation"),
        h("button", { class: "btn btn--primary", type: "submit" }, "Create proposal")),
    );

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      result.replaceChildren();
      try {
        const response = await api.createProposal(loan.id, {
          expected_version: loan.version,
          author_role: role,
          correction: { cure_escrow: Number($("#cure").value), aggregate_adjustment: Number($("#bucket").value) },
        });
        result.replaceChildren(note("ok", "Proposal created", `${response.proposal.id} pinned to version ${response.proposal.version}.`, "An independent approver must now decide; the proposer cannot approve it."),
          h("p", { class: "mt-3" }, h("a", { class: "btn btn--primary", href: `#/loans/${loan.id}/approval` }, "Go to approval →")));
        toast("Proposal recorded.");
      } catch (error) {
        result.replaceChildren(statePanel({
          kicker: error.status === 409 ? "Concurrent version conflict" : "Proposal rejected",
          title: error.message, tone: "error",
          body: [error.remedy || "Nothing was written."],
          actions: [h("button", { class: "btn", onclick: () => render() }, "Reload the case")],
        }));
      }
    });

    view.replaceChildren(
      loanHeader(loan, "/proposal"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("div", { class: "section-head" }, h("span", { class: "num" }, "01"), h("h2", {}, "Correction proposal")),
          h("p", { class: "lede" }, "A correction is drafted against one immutable version and previewed before it is stored."),
          stale ? note("warn", "This proposal is stale", `It is pinned to version ${loan.proposal.version}; the case moved to version ${loan.version}.`, "Draft a fresh proposal against the current version.") : null,
          loan.proposal ? h("div", { class: "mt-4" }, note("warn", "Proposal awaiting decision", `${loan.proposal.id} · ${loan.proposal.summary}`, `Intent hash ${loan.proposal.intent_hash.slice(0, 28)}…`)) : null,
          h("div", { class: "mt-4" }, form),
          h("div", { class: "row mt-4" },
            h("button", { class: "btn btn--ghost", onclick: () => { window.__v02Simulate.conflict = true; toast("A concurrent edit is armed: the next proposal write returns 409."); } }, "Simulate concurrent edit"),
            h("button", { class: "btn btn--ghost", onclick: () => { window.__v02Simulate.conflict = false; toast("Concurrent edit cleared."); } }, "Clear")),
          preview, result),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

// ---------------- approval ----------------
async function screenApproval(id) {
  loadingShell("Approval");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    if (!loan.proposal) {
      view.replaceChildren(loanHeader(loan, "/approval"), statePanel({ kicker: "Nothing to decide", title: "No proposal is awaiting a decision", body: ["Approval acts on a stored proposal pinned to a version.", "Draft one from the correction editor first."], actions: [h("a", { class: "btn", href: `#/loans/${loan.id}/proposal` }, "Open correction editor")] }));
      return;
    }
    const isAuthor = role === "closer";
    const decided = loan.proposal.status !== "AWAITING_APPROVAL";
    const confirm = h("input", { type: "checkbox", id: "confirm" });
    const result = h("div", { class: "mt-4" });

    async function decide(decision) {
      result.replaceChildren(skeletonRows(2));
      try {
        const response = await api.decideProposal(loan.proposal.id, {
          loanId: loan.id, decision, decided_by: role === "closer" ? "closer-person" : "approver-person",
          expected_version: loan.version, intent_hash: loan.proposal.intent_hash,
        });
        result.replaceChildren(note("ok", decision === "approve" ? "Independent approval recorded" : "Proposal rejected",
          `${response.proposal.id} · readiness ${response.readiness} · release_allowed ${response.release_allowed}.`,
          decision === "approve" ? "The case is ready for external review, not released. release_allowed remains false." : "The case returns to BLOCKED; a fresh correction can be drafted."));
        toast(decision === "approve" ? "Approved by an independent principal." : "Proposal rejected.");
      } catch (error) {
        result.replaceChildren(statePanel({ kicker: "Decision refused", title: error.message, tone: "error", body: [error.remedy || "No decision was stored."] }));
      }
    }

    view.replaceChildren(
      loanHeader(loan, "/approval"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("p", { class: "lede" }, "The decision binds to the proposal's intent hash and the current case version."),
          h("dl", { class: "figures mt-5" }, figure("Proposal", loan.proposal.id), figure("Pinned version", String(loan.proposal.version)), figure("Author", loan.proposal.author), figure("Status", loan.proposal.status)),
          h("p", { class: "small mono mt-4", style: "overflow-wrap:anywhere" }, "intent_hash ", loan.proposal.intent_hash),
          h("div", { class: "mt-4" }, note("warn", "Separation of duties", "The proposer is closer-person. An approval from closer-person is refused by the decision endpoint with 403.", "Sign in as approver-person to decide.")),
          decided ? h("div", { class: "mt-4" }, note("ok", "Decision already stored", `${loan.proposal.status} · no further decision is accepted for this proposal.`)) : h("div", { class: "mt-5" },
            h("label", { class: "row small", for: "confirm", style: "align-items:flex-start" }, confirm, h("span", {}, "I have reviewed the stored proposal and understand this records readiness, not release.")),
            h("div", { class: "row mt-3" },
              h("button", { class: "btn btn--primary", disabled: isAuthor, onclick: () => decide("approve") }, "Approve as independent principal"),
              h("button", { class: "btn", disabled: isAuthor, onclick: () => decide("reject") }, "Reject")),
            isAuthor ? h("p", { class: "field__error mt-2" }, "Disabled: you authored this proposal. Switch role to approver to decide.") : null,
          ),
          result),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

// ---------------- audit ----------------
async function screenAudit(id) {
  loadingShell("Audit");
  await withState(() => api.getAudit(id), async (data) => {
    const loan = await loadLoan(id);
    shellNav("#/loans");
    const verifySlot = h("div", { class: "mt-4", role: "status", "aria-live": "polite" });
    view.replaceChildren(
      loanHeader(loan, "/audit"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("p", { class: "lede" }, "Every mutation leaves a receipt. The chain can be verified without exposing document content."),
          h("div", { class: "row mt-4" },
            h("button", { class: "btn btn--primary", onclick: async () => {
              verifySlot.replaceChildren(skeletonRows(1));
              try {
                const check = await api.verifyAudit(id);
                verifySlot.replaceChildren(check.verified
                  ? note("ok", "Chain verified", `${check.events} receipts verified against chain version ${check.chain_version}.`, "release_allowed: false")
                  : note("danger", "Chain broken", `First broken event ${check.first_broken_event}.`, "The case cannot be treated as auditable until the receipt chain is repaired by the operator."));
              } catch (error) { verifySlot.replaceChildren(note("danger", "Verification failed", error.message)); }
            } }, "Verify chain"),
            h("button", { class: "btn btn--ghost", onclick: () => { api.tamper(id); toast("A receipt was inserted outside the chain (fixture demonstration)."); render(); } }, "Simulate tamper")),
          verifySlot,
          h("div", { class: "margin-rail mt-5" }, ...data.events.slice().reverse().map((event) => h("article", { class: "rail-event is-in" },
            h("time", {}, when(event.at)), h("p", { class: "small" }, h("b", {}, event.kind), " · ", event.actor), h("p", { class: "micro muted" }, event.detail)))),
        ),
        loanRail(loan),
      ),
    );
  });
}

// ---------------- agent ----------------
async function screenAgent(id) {
  loadingShell("Agent workspace");
  await withState(() => loadLoan(id), (loan) => {
    shellNav("#/loans");
    if (!guardRole(["closer", "approver", "auditor"], "the agent workspace")) return;
    const body = h("div", { class: "mt-4" }, agentBody(loan.agent));
    view.replaceChildren(
      loanHeader(loan, "/agent"),
      h("div", { class: "case-grid" },
        h("div", {},
          h("p", { class: "lede" }, "A bounded run holds only the capabilities granted for this case. It explains; it does not decide."),
          h("p", { class: "small muted mt-2" }, "Inference: none. The fixture exercises capability handlers only."),
          h("div", { class: "row mt-4" },
            h("button", { class: "btn btn--primary", onclick: async () => {
              body.replaceChildren(skeletonRows(3));
              try { const response = await api.startAgentRun(id); body.replaceChildren(agentBody(response.run)); toast("Run completed."); }
              catch (error) {
                if (error.code === "INVOCATION_OUTCOME_UNKNOWN") {
                  body.replaceChildren(statePanel({
                    kicker: "Uncertain outcome", title: "The run ended without a definite result", tone: "error",
                    body: ["INVOCATION_OUTCOME_UNKNOWN means a write may or may not have been applied.", "Inspect the run, then the case's tasks, proposals and audit receipts before authorizing another write.", "A completed replay returns the original receipt instead of writing twice."],
                    actions: [h("a", { class: "btn", href: `#/loans/${id}/audit` }, "Check audit receipts"), h("a", { class: "btn btn--ghost", href: `#/loans/${id}/proposal` }, "Check proposals")],
                  }));
                } else body.replaceChildren(note("danger", "Run failed", error.message));
              }
            } }, "Start bounded run"),
            h("button", { class: "btn btn--ghost", onclick: () => { window.__v02Simulate.agentUnknown = true; toast("Next run will end with an unknown outcome."); } }, "Arm unknown outcome")),
          body),
        loanRail(loan),
      ),
    );
    revealRail(view);
  });
}

function agentBody(run) {
  if (!run || run.status === "NOT_STARTED") return statePanel({ kicker: "Idle", title: "No run has been started for this case", body: ["Starting a run grants read capabilities only, for a bounded number of steps."] });
  return h("div", {},
    h("div", { class: "row row--between" }, h("span", { class: "mono small" }, run.run_id), h("span", { class: "badge badge--quiet" }, run.status)),
    h("p", { class: "micro muted mt-2" }, "Capabilities: ", run.capabilities.join(" · ")),
    h("ol", { class: "mt-4", style: "padding-left:1.1rem" }, ...run.steps.map((step) => h("li", { class: "small", style: "margin-bottom:0.5rem" }, h("b", {}, step.task), " — ", step.result))),
    h("p", { class: "micro muted" }, run.inference),
  );
}

// ---------------- settings ----------------
async function screenSettings() {
  shellNav("#/settings");
  const org = api.org();
  const sim = window.__v02Simulate;
  const toggleRow = (key, label, description) => {
    const input = h("input", { type: "checkbox", id: key, checked: sim[key] });
    input.addEventListener("change", () => { sim[key] = input.checked; toast(`${label} ${input.checked ? "on" : "off"} for the fixture adapter.`); });
    return h("div", { class: "row", style: "align-items:flex-start;padding:0.6rem 0;border-bottom:1px solid var(--rule)" },
      input, h("label", { for: key, class: "small" }, h("b", {}, label), h("span", { class: "muted" }, " — ", description)));
  };

  view.replaceChildren(
    h("div", { class: "section-head" }, h("span", { class: "num" }, "01"), h("h2", {}, "Organisation")),
    h("dl", { class: "figures" }, figure("Tenant", org.tenant_id), figure("Members", String(org.members.length)), figure("Release", "false")),
    h("div", { class: "section-head mt-6" }, h("span", { class: "num" }, "02"), h("h2", {}, "Members and credentials")),
    dataTable({ head: ["Principal", "Role", "Credential"], rows: org.members.map((member) => h("tr", {}, h("td", {}, member.name, h("span", { class: "micro muted mono" }, " · ", member.id)), h("td", {}, member.role), h("td", {}, member.credential))), caption: "Enrollment is performed by the database operator; this interface only reads the directory." }),
    h("div", { class: "section-head mt-6" }, h("span", { class: "num" }, "03"), h("h2", {}, "Session")),
    role === "auditor" ? note("warn", "Read-only credential", "The auditor role can read cases and verify the audit chain; it cannot upload, propose or decide.") : null,
    h("div", { class: "mt-3" }, h("button", { class: "btn", onclick: () => { window.__v02Simulate.sessionExpired = true; toast("Session expired; the next request returns 401."); } }, "Simulate session expiry")),
    h("div", { class: "section-head mt-6" }, h("span", { class: "num" }, "04"), h("h2", {}, "Fixture fault panel")),
    h("p", { class: "small muted" }, "These switches only change local fixture behaviour. No backend endpoint exists for them."),
    h("div", { class: "mt-3" },
      toggleRow("emptyPortfolio", "Empty portfolio", "renders the new-organisation empty state across overview and portfolio"),
      toggleRow("sessionExpired", "Expired session", "every request returns 401 until reset"),
      toggleRow("processingFailure", "Extraction failure", "the next Closing Disclosure upload fails with 502"),
      toggleRow("agentUnknown", "Uncertain agent outcome", "the next run ends INVOCATION_OUTCOME_UNKNOWN"),
      toggleRow("conflict", "Concurrent edit", "armed for demonstration of 409 handling"),
      toggleRow("staleProposal", "Stale proposal", "a new proposal is pinned one version behind, so the stale banner renders")),
    h("div", { class: "row mt-4" }, h("button", { class: "btn btn--ghost", onclick: () => { api.reset(); Object.assign(window.__v02Simulate, { sessionExpired: false, conflict: false, processingFailure: false, agentUnknown: false, emptyPortfolio: false }); toast("Fixture data reset."); render(); } }, "Reset fixture data")),
  );
}

// ---------------- router ----------------
function render() {
  drawSeq += 1;
  const { segments, query } = parseHash();
  const root = segments[0] || "overview";
  $("#view").setAttribute("tabindex", "-1");
  if (root === "loans" && segments[1] === "new") return screenNewLoan();
  if (root === "loans" && segments[1]) {
    const id = segments[1];
    const section = segments[2] || "";
    if (section === "evidence") return screenEvidence(id);
    if (section === "findings") return screenFindings(id);
    if (section === "upload") return screenUpload(id);
    if (section === "tasks") return screenTasks(id);
    if (section === "proposal") return screenProposal(id);
    if (section === "approval") return screenApproval(id);
    if (section === "audit") return screenAudit(id);
    if (section === "agent") return screenAgent(id);
    return screenLoanSummary(id);
  }
  if (root === "loans") return screenLoans(query);
  if (root === "settings") return screenSettings();
  return screenOverview();
}

async function boot() {
  if (booted) return;
  booted = true;
  $("#role").addEventListener("change", (event) => {
    role = event.target.value;
    $("#role-label").textContent = ROLES.find(([id]) => id === role)[1];
    render();
  });
  window.addEventListener("hashchange", render);
  const params = new URLSearchParams(location.search);
  const preset = params.get("state");
  if (preset === "empty") window.__v02Simulate.emptyPortfolio = true;
  if (preset === "expired") window.__v02Simulate.sessionExpired = true;
  if (preset === "agent-unknown") window.__v02Simulate.agentUnknown = true;
  if (preset === "failure") window.__v02Simulate.processingFailure = true;
  setInterval(() => {
    document.documentElement.dataset.sw = document.documentElement.scrollWidth;
    document.documentElement.dataset.iw = window.innerWidth;
  }, 400);
  try {
    const me = await api.getMe();
    $("#org-name").textContent = me.org.name;
  } catch { /* the screens surface the session state themselves */ }
  render();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

export { render };
