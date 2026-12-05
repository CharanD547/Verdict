import { h, mount, money, pill, section, table, titleCase, when, ago, who, field } from "../dom.js";
import { Freshness, errorState, loading } from "../states.js";
import { replayIntro } from "../app.js";

const READINESS_ORDER = ["HELD", "COLLECTING", "REVIEW_READY", "READY_FOR_EXTERNAL_REVIEW"];
const READINESS_LABEL = { HELD: "Held", COLLECTING: "Collecting", REVIEW_READY: "Review ready", READY_FOR_EXTERNAL_REVIEW: "Ready for external review" };

export async function render({ api, me, outlet, onCleanup }) {
  const head = h("div", { class: "dash-head" });
  const body = h("div", { class: "stack dash" });
  const intake = intakeCard();
  const priority = h("div", { class: "operations-priority" });
  const featured = h("div");
  const columns = h("div", { class: "operations-grid" }, priority,
    h("div", { class: "stack operations-tools" }, featured, intake));
  const secondary = h("div", { class: "stack dash-secondary" });
  const fresh = new Freshness({ maxAgeSec: 60, onRefresh: () => refresh(true) });
  onCleanup(() => fresh.destroy());
  mount(outlet, h("div", { class: "page operations-page" }, head, body, columns, secondary));
  paintHead(null);

  let first = true;
  async function refresh(manual = false) {
    if (first) mount(body, loading("Loading dashboard"));
    try {
      const [d, q] = await Promise.all([api.dashboard(), api.queue()]);
      first = false;
      fresh.touch();
      paintHead(d, q.items);
      paint(d, q);
    } catch (err) {
      if (first || manual) mount(body, errorState(err, () => refresh(true)));
      else fresh.markStale("Could not refresh. Showing the last data received.");
    }
  }
  const timer = setInterval(() => refresh(), 20000);
  onCleanup(() => clearInterval(timer));
  await refresh();

  function paintHead(d, items = []) {
    let title = "Closing dashboard";
    let mark = "brass";
    let lede = "Server-derived status for every loan in your scope. Release to funding is never available in this system.";
    let cta = null;
    if (d) {
      const held = d.held_count;
      const pending = d.pending_approvals.length;
      const facts = [];
      if (d.total_cure_shortfall_minor) facts.push(`${money(d.total_cure_shortfall_minor)} in tolerance cures`);
      if (pending) facts.push(`${pending} ${plural(pending, "proposal")}`);
      if (d.outstanding_tasks.length) facts.push(`${d.outstanding_tasks.length} evidence ${plural(d.outstanding_tasks.length, "request")}`);
      const waiting = facts.length ? `${joinList(facts)} ${facts.length > 1 || pending > 1 ? "are" : "is"} waiting. ` : "";
      if (!d.loan_count && me.role === "org_admin") { title = "Your workspace is ready"; lede = "Invite a closer and a separate approver, then the first loan can be created."; }
      else if (!d.loan_count) { title = "No loans in scope"; lede = "This identity has no loan assignments, so nothing is held, waiting or owed."; }
      else if (held) { title = `${held} ${plural(held, "loan")} held`; mark = "block"; lede = `${waiting}Release to funding is never available in this system.`; }
      else if (pending) { title = `${pending} awaiting decision`; mark = "warn"; lede = `${waiting}Release to funding is never available in this system.`; }
      else { title = "Nothing held"; lede = `${waiting}Use the work queue to see which loans still need evidence or evaluation.`; }
      const next = items.find((i) => i.actionable_by_me);
      if (next) cta = h("a", { class: "btn btn-primary btn-lg", href: actLink(next), title: next.headline },
        `${ACTION_LABEL[next.next_action] || "Open"} · ${next.loan_ref} →`);
    }
    if (d && head.isConnected) document.title = `${title} · Closing Control`;
    const today = new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    mount(head,
      h("div", { class: "dash-intro" },
        h("p", { class: "kicker" }, h("span", { "aria-hidden": "true" }), `Operations · ${today}`),
        h("h1", { class: "hero-title" }, title, h("span", { class: `hero-mark hero-mark-${mark}`, "aria-hidden": "true" }, "."),
          title === "Closing dashboard" ? null : h("span", { class: "sr-only" }, " · Closing dashboard")),
        h("p", { class: "lede" }, lede)),
      h("div", { class: "dash-actions" }, fresh.el, cta,
        d && !d.loan_count && me.role === "org_admin" ? h("a", { class: "btn btn-primary", href: "#/team" }, "Invite your team") : null,
        d && me.actions.includes("loan.create") && me.loan_scope.includes("*") ? h("a", { class: "btn btn-primary", href: "#/newloan" }, d.loan_count ? "New loan" : "Create the first loan") : null,
        intake ? h("button", { type: "button", class: "btn", onclick: () => {
          intake.scrollIntoView({ block: "start" });
          intake.querySelector("select:not(:disabled), summary")?.focus({ preventScroll: true });
        } }, "Import disclosure") : null));
  }

  function paint(d, { items, has_more_loans: hasMore }) {
    columns.classList.toggle("operations-empty", !d.loan_count);
    if (!d.loan_count) {
      mount(body, emptyState(d, me));
      mount(priority);
      mount(featured);
      mount(secondary);
      return;
    }

    const financeCharge = {};
    for (const f of d.open_findings) if (f.rule_id === "FINANCE_CHARGE" && f.amount_minor) financeCharge[f.loan_id] = f.amount_minor;

    const band = h("section", { class: "band", "aria-label": "Status summary" },
      h("ul", { class: "kpis" },
        kpi("In scope", d.loan_count, null, plural(d.loan_count, "loan")),
        kpi("Held", d.held_count, "block", `${d.open_blocking_finding_count} blocking ${plural(d.open_blocking_finding_count, "finding")}`),
        kpi("Awaiting decision", d.pending_approvals.length, "warn",
          d.pending_approvals[0] ? `next expires ${until(d.pending_approvals[0].expires_at)}` : "no proposals"),
        kpi("Uncured tolerance", money(d.total_cure_shortfall_minor), d.total_cure_shortfall_minor ? "block" : null,
          `${d.required_cures.length} ${plural(d.required_cures.length, "loan")} · TRID`, !d.total_cure_shortfall_minor)));

    const mine = items.filter((i) => i.actionable_by_me);
    const waiting = items.filter((i) => !i.actionable_by_me);
    const unpaid = d.required_cures.find((c) => c.cure_shortfall_minor > 0);
    const held = unpaid || items.find((i) => i.severity === "block");
    const highlight = section("Case to review",
      held ? h("div", { class: "stack" },
        h("a", { class: "case-highlight-link", href: "#/loans/" + held.loan_id + "/compliance" }, held.external_ref || held.loan_ref || held.loan_id),
        unpaid ? h("div", {},
          h("p", { class: "case-highlight-amount t-block" }, money(unpaid.cure_shortfall_minor)),
          h("p", { class: "hint" }, "Outstanding tolerance cure"),
          financeCharge[held.loan_id] ? h("p", { class: "hint" }, "Separate finance-charge understatement: " + money(financeCharge[held.loan_id])) : null)
          : h("p", { class: "hint" }, held.headline))
        : h("p", { class: "empty-inline" }, "No blocking item in the current queue preview."));
    highlight.classList.add("case-highlight");

    function queueSection(rows, id, title, empty, primary = false) {
      return h("section", { class: primary ? "panel dash-queue" : "panel dash-waiting", "aria-labelledby": id },
        h("div", { class: "section-head" },
          h("h2", { id, class: "panel-title" }, title),
          primary ? h("a", { href: "#/portfolio" }, "Open portfolio") : null),
        rows.length ? h("ul", { class: "work-items" }, rows.map((r) => h("li", { class: "work-item" },
          h("div", { class: "work-item-meta" },
            h("a", { class: "mono strong", href: "#/loans/" + r.loan_id + "/compliance" }, r.loan_ref || r.loan_id),
            h("span", { class: "sub" }, "v" + r.loan_version),
            h("span", { class: "pill pill-" + SEVERITY_TONE[r.severity] }, KIND_LABEL[r.kind] || titleCase(r.kind))),
          h("div", { class: "reasons" }, h("strong", {}, r.headline),
            r.detail ? h("span", { class: "hint" }, r.detail) : null,
            primary ? null : h("span", { class: "work-waiting hint" }, "Waiting on ", waitingOn(r))),
          h("a", { class: primary ? "btn btn-sm btn-brass" : "btn btn-sm", href: actLink(r),
            title: r.unavailable?.message || null }, primary ? ACTION_LABEL[r.next_action] || "Open" : "View"))))
          : h("p", { class: "empty-inline" }, empty));
    }

    const cures = section("Tolerance cures",
      d.required_cures.length ? h("div", { class: "ledger-list" }, d.required_cures.map((c) => {
        const understated = financeCharge[c.loan_id];
        return h("div", { class: "cure" },
          h("div", { class: "cure-head" }, h("a", { class: "mono", href: `#/loans/${c.loan_id}/compliance` }, c.external_ref), h("span", { class: "sub" }, `v${c.version}`)),
          line("Required cure", money(c.required_cure_minor)),
          line("Credited", money(c.cure_credit_minor ?? 0)),
          line("Shortfall", h("strong", { class: c.cure_shortfall_minor ? "t-block" : "t-ok" }, money(c.cure_shortfall_minor)), true),
          understated
            ? h("p", { class: "note" }, "Finance charge understated ", h("span", { class: "mono" }, money(understated)),
              " is tracked separately and not added to the cure.")
            : null);
      })) : h("p", { class: "empty-inline" }, "No tolerance cures are required on the current evaluations."));

    const approvals = section("Awaiting a human decision",
      d.pending_approvals.length ? h("ul", { class: "cards" }, d.pending_approvals.map((a) => h("li", {},
        h("a", { class: "card-link", href: `#/approvals?focus=${a.proposal_id}` },
          h("span", { class: "card-title" }, titleCase(a.action_type)),
          h("span", { class: "mono sub" }, a.loan_id),
          h("span", { class: "hint" }, `Expires ${when(a.expires_at)}`))))) : h("p", { class: "empty-inline" }, "No proposals are waiting for a human decision."));
    if (d.pending_approvals.length) approvals.classList.add("panel-warn");

    const evidence = section("Evidence requests",
      table({ caption: "Outstanding tasks", columns: [
        { label: "Request", render: (r) => titleCase(r.kind) },
        { label: "Loan", render: (r) => h("a", { class: "mono", href: `#/loans/${r.loan_id}/tasks` }, r.loan_id) },
        { label: "With", render: (r) => who(r.assignee_principal_id) },
        { label: "State", render: (r) => pill(r.state) },
      ], rows: d.outstanding_tasks, empty: "No counterparty requests are open." }));

    const activity = section("Audit trail",
      d.recent_events.length ? h("ol", { class: "feed timeline" }, d.recent_events.slice(0, 8).map((e) => h("li", {},
        h("span", { class: `dot dot-${eventTone(e.event_type)}`, "aria-hidden": "true" }),
        h("span", { class: "feed-type" }, e.event_type),
        h("a", { class: "mono", href: `#/loans/${e.loan_id}/audit` }, e.loan_id), h("span", { class: "hint" }, `v${e.loan_version} · ${who(e.actor_ref)}`),
        h("time", { datetime: e.occurred_at, title: when(e.occurred_at) }, ago(e.occurred_at))))) : h("p", { class: "empty-inline" }, "No events yet."),
      h("a", { class: "panel-foot", href: "#/audit" }, "Full audit log"));

    const runs = section("Agent runs",
      table({ caption: "Agent runs", columns: [
        { label: "Run", render: (r) => h("a", { href: `#/agents/${r.run_id}` }, titleCase(r.agent_kind)) },
        { label: "Loan", render: (r) => r.loan_id || "Counterparty inbox" },
        { label: "State", render: (r) => pill(r.state) },
        { label: "Steps", num: true, render: (r) => `${r.steps_used}/${r.max_steps}` },
      ], rows: d.agent_runs, empty: me.role === "closer" ? "No agent runs yet. Start one from a loan's Agents tab." : "No agent runs yet." }));

    const previous = secondary.querySelector("details")?.open;
    const details = h("details", { class: "dash-detail panel" },
      h("summary", {}, "Portfolio details and audit activity"),
      pipeline(d.by_readiness, d.loan_count),
      h("div", { class: "dash-grid" }, cures, approvals, evidence, activity, runs));
    details.open = previous ?? false;
    mount(priority, queueSection(mine, "q-title", "Needs attention · " + mine.length + " yours", "No work is assigned to you in this queue.", true));
    mount(featured, highlight);
    mount(body, band, hasMore ? h("p", { class: "hint" }, "Queue counts cover the loans in this preview. ", h("a", { href: "#/portfolio" }, "Browse the full portfolio")) : null);
    mount(secondary,
      queueSection(waiting, "waiting-title", "Waiting on others · " + waiting.length, "No work is waiting on another role in this queue."),
      details);
  }

  function intakeCard() {
    if (!me.actions.includes("artifact.upload")) return null;
    const select = h("select", { class: "select", required: true, disabled: true }, h("option", { value: "" }, "Loading loans…"));
    const action = h("button", { class: "btn btn-primary", type: "submit", disabled: true }, "Open upload");
    const feedback = h("p", { class: "hint", role: "status" });
    api.portfolio().then(({ items }) => {
      const eligible = items.filter((loan) => loan.allowed_actions.includes("UPLOAD_ARTIFACT"));
      mount(select, h("option", { value: "" }, eligible.length ? "Select a loan" : "No eligible loans"),
        eligible.map((loan) => h("option", { value: loan.loan_id }, loan.external_ref || loan.loan_id)));
      select.disabled = !eligible.length;
    }).catch(() => { feedback.textContent = "Loan picker unavailable. Open the portfolio to try again."; });
    select.addEventListener("change", () => { action.disabled = !select.value; });
    return h("section", { id: "disclosure-intake", class: "intake-card panel", "aria-labelledby": "intake-title" },
      h("div", {}, h("h2", { id: "intake-title" }, "Import a closing disclosure"),
        h("p", {}, "Choose a loan with a Loan Estimate, then upload a synthetic JSON file or a supported text PDF."),
        feedback),
      h("form", { class: "intake-select", onsubmit: (event) => {
        event.preventDefault();
        if (select.value) location.hash = `#/loans/${encodeURIComponent(select.value)}/evidence`;
      } }, field({ label: "Loan to review", id: "intake-loan", input: select }), action),
      h("details", {}, h("summary", {}, "Try the guided walkthrough"),
        h("ol", {},
          h("li", {}, "Select SYN-A-0001 and open the upload."),
          h("li", {}, "Choose either Scenario A sample and upload it. Each format represents the same disclosure."),
          h("li", {}, "Review extracted fields, the $615 tolerance cure, and the separate $495 finance-charge understatement."),
          h("li", {}, "Open Compliance for all findings and the independent approval workflow."))));
  }
}

function emptyState(d, me) {
  const focusIdentity = () => document.getElementById("identity")?.focus();
  const admin = me.role === "org_admin";
  const create = me.actions.includes("loan.create");
  if (admin || create) {
    return [
      h("section", { class: "band band-quiet", "aria-label": "Status summary" },
        h("p", { class: "quiet-line" }, ["0 held", "0 awaiting decision", "0 evidence requests out", "0 ready for review", "$0.00 uncured tolerance"].map((t) => h("span", {}, t)))),
      h("section", { "aria-labelledby": "start-title", class: "stack" },
        h("h2", { id: "start-title", class: "panel-title" }, "Get the first closing on the board"),
        h("ol", { class: "steps" },
          admin ? step("01", "Invite the people who do the work", "A closer prepares the file; a different approver decides each fix. Invitations carry the role and expire.",
            h("a", { class: "btn btn-primary", href: "#/team" }, "Open team"), true) : null,
          admin ? step("02", "Wait for the first loan", "A closer creates the loan, enters the Loan Estimate and uploads the closing disclosure.", null)
            : step("01", "Create the first loan", "Guided: loan terms, then the Loan Estimate that the closing disclosure is measured against.",
              h("a", { class: "btn btn-primary", href: "#/newloan" }, "Create a loan"), true),
          step(admin ? "03" : "02", "Follow the checks", "The server recomputes APR, finance charge and tolerance cures; findings explain each figure in plain language.", null)))];
  }
  return [
    h("section", { class: "band band-quiet", "aria-label": "Status summary" },
      h("p", { class: "quiet-line" }, ["0 held", "0 awaiting decision", "0 evidence requests out", "0 ready for review", "$0.00 uncured tolerance"].map((t) => h("span", {}, t)))),
    h("section", { "aria-labelledby": "start-title", class: "stack" },
      h("h2", { id: "start-title", class: "panel-title" }, "Get a case on the board"),
      h("ol", { class: "steps" },
        step("01", "Switch identity", `Act as another role to see loans outside ${who(me.principal_id)}'s scope, or the same loans from the other side of the decision.`,
          h("button", { type: "button", class: "btn btn-primary", onclick: focusIdentity }, "Change identity"), true),
        step("02", "Browse the portfolio", "Every loan this identity can open, with its readiness and open findings.",
          h("a", { class: "btn", href: "#/portfolio" }, "Open portfolio")),
        step("03", "Watch the replay", "The intro walks one held loan from disclosure to a signed audit receipt.",
          h("a", { class: "btn", href: "/dossier/", onclick: replayIntro }, "Replay intro")))),
    d.recent_events.length ? h("p", { class: "hint" }, `${d.recent_events.length} recent ${plural(d.recent_events.length, "event")} in this tenant. `, h("a", { href: "#/audit" }, "View in audit")) : null,
  ];
}

function step(n, title, text, action, featured = false) {
  return h("li", { class: `step${featured ? " step-featured" : ""}` }, h("span", { class: "step-n mono" }, n), h("h3", {}, title), h("p", { class: "hint" }, text), action);
}

function kpi(label, value, tone, sub, forceDim) {
  const zero = forceDim || value === 0;
  return h("li", { class: `kpi${tone && !zero ? ` kpi-${tone}` : ""}${zero ? " kpi-zero" : ""}` },
    h("span", { class: "kpi-label" }, label), h("span", { class: "kpi-value" }, String(value)), sub ? h("span", { class: "kpi-sub" }, sub) : null);
}

function pipeline(by, total) {
  const seg = READINESS_ORDER.filter((k) => by[k]).map((k) => h("span", { class: `seg-${k.toLowerCase()}`, style: { flexGrow: String(by[k]) }, title: `${READINESS_LABEL[k]} ${by[k]}` }));
  const label = READINESS_ORDER.filter((k) => by[k]).map((k) => `${READINESS_LABEL[k]} ${by[k]}`).join(", ");
  return h("div", { class: "pipeline" },
    h("div", { class: "pipeline-bar", role: "img", "aria-label": `Pipeline of ${total} loans: ${label || "none"}` }, seg),
    h("div", { class: "pipeline-legend" }, READINESS_ORDER.map((k) => h("span", { class: by[k] ? null : "t-muted" },
      h("i", { class: `seg-${k.toLowerCase()}`, "aria-hidden": "true" }), `${READINESS_LABEL[k]} ${by[k] || 0}`))));
}

// Work-queue items come from /v1/queue; the server decides what is next and whether the viewer may act.
const ACTION_LABEL = {
  ENTER_LOAN_ESTIMATE: "Enter Loan Estimate", UPLOAD_CLOSING_DISCLOSURE: "Upload disclosure",
  RUN_EVALUATION: "Evaluate", PROPOSE_CORRECTION: "Propose correction", REQUEST_EVIDENCE: "Request evidence",
  PROPOSE_READY_FOR_EXTERNAL_REVIEW: "Propose review", DECIDE_PROPOSAL: "Decide", RECREATE_PROPOSAL: "Propose again",
  CREATE_TASK: "Send new request", SUBMIT_EVIDENCE: "Open task",
};
const KIND_LABEL = {
  LOAN_BLOCKER: "Held", LOAN_NEXT_STEP: "Next step", DECISION: "Decision", STALE_PROPOSAL: "Out of date",
  COUNTERPARTY_TASK: "Evidence out", EXPIRED_TASK: "Request expired",
};
const SEVERITY_TONE = { block: "block", warn: "warn", info: "info" };
const ROLE_LABEL = { closer: "Closer", approver: "Approver", insurance_peer: "Insurer", title_peer: "Title", system: "Validation" };

function actLink(item) {
  if (item.next_action === "ENTER_LOAN_ESTIMATE" && item.actionable_by_me) return "#/newloan/" + encodeURIComponent(item.loan_id);
  if (item.next_action === "UPLOAD_CLOSING_DISCLOSURE") return "#/loans/" + encodeURIComponent(item.loan_id) + "/evidence";
  if (item.kind === "DECISION" || item.kind === "STALE_PROPOSAL") return `#/approvals?focus=${item.refs.proposal_id}`;
  if (item.kind === "COUNTERPARTY_TASK" || item.kind === "EXPIRED_TASK") return `#/loans/${item.loan_id}/tasks`;
  return `#/loans/${item.loan_id}/compliance`;
}

function waitingOn(item) {
  const role = ROLE_LABEL[item.waiting_on.role] || titleCase(item.waiting_on.role);
  return [h("span", {}, item.waiting_on.principal_id ? `${role} · ${who(item.waiting_on.principal_id)}` : role),
    item.unavailable ? h("span", { class: "sub" }, item.unavailable.message) : null];
}

function eventTone(type) {
  if (/blocked|held|denied|failed|rejected/i.test(type)) return "block";
  if (/proposal|stale|expired/i.test(type)) return "warn";
  if (/task|evidence|artifact/i.test(type)) return "info";
  if (/approved|ready|applied|verified/i.test(type)) return "ok";
  return "muted";
}

function line(label, value, total = false) {
  return h("div", { class: `line${total ? " line-total" : ""}` }, h("span", {}, label), h("span", { class: "mono" }, value));
}

function until(iso) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (!Number.isFinite(s)) return "soon";
  if (s < 60) return "in under a minute";
  if (s < 3600) return `in ${Math.round(s / 60)}m`;
  if (s < 86400) return `in ${Math.round(s / 3600)}h`;
  return `in ${Math.round(s / 86400)}d`;
}
function plural(n, word) { return n === 1 ? word : `${word}s`; }
function joinList(xs) { return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`; }
