// Calibrated Ledger: server-derived closing instrument integrated with the operational workspace.
// Reuses api.js, states.js, dom.js, decide.js, auditpanel.js, and case/compliance.js.
// Integer minor-unit financial display only; server authorization stays authoritative; no funding release.

import {
  h, mount, money, signedMoney, pct, pill, titleCase, when, who, mono, shortHash,
  kv, table, toast, dialog, field, announce,
} from "../dom.js";
import { newKey } from "../api.js";
import { Freshness, errorState, loading, empty } from "../states.js";
import { changesTable, discrepancyBreakdown } from "./case/compliance.js";
import { reviewStepper } from "./case/overview.js";
import { proposalCard } from "./decide.js";
import { auditPanel } from "./auditpanel.js";
import {
  classifyFinding,
  deriveComplianceSummary,
  buildFeeComparisonRows,
  derivePartyDependencies,
  deriveReviewWorkflowSteps,
} from "./ledger-model.js";

const enc = encodeURIComponent;

const SECTIONS = [
  ["ledger-compliance", "Compliance"],
  ["ledger-proposals", "Proposals"],
  ["ledger-parties", "Dependencies"],
  ["ledger-evidence", "Evidence"],
  ["ledger-audit", "Audit"],
];

export async function render({ api, me, outlet, params, query, go, onCleanup }) {
  const body = h("div", { class: "ledger-stack", "aria-live": "off" });
  const staleBar = h("div", { class: "notice notice-warn stale-bar", role: "alert", hidden: true });
  const fresh = new Freshness({ maxAgeSec: 60, onRefresh: () => refresh({ manual: true }) });
  onCleanup(() => fresh.destroy());

  const page = h("div", { class: "page ledger-page" },
    h("div", { class: "page-head ledger-head" },
      h("div", {},
        h("p", { class: "eyebrow" }, "Calibrated Ledger · Synthetic Control Plane"),
        h("h1", { id: "ledger-title", class: "ledger-title" }, "Closing ", h("em", {}, "Ledger")),
        h("p", { class: "lede-sm ledger-lede" }, "Authoritative server compliance, fee lineage, versioned proposals, and cryptographic audit. No model inference; funding is never available.")),
      fresh.el),
    staleBar,
    body);
  mount(outlet, page);

  let busy = false;
  let pendingStale = null;
  let loadSeq = 0;
  let evidenceSeq = 0;
  let activeLoanId = params[0] || query.get("loan") || "";
  let selectedArtifactId = null;
  let streamCtrl = null;
  let streamLoanId = null;
  let streamTimer = null;
  let artifactPollTimer = null;

  onCleanup(() => {
    streamCtrl?.abort();
    clearTimeout(streamTimer);
    clearTimeout(artifactPollTimer);
  });

  function setBusy(v) {
    busy = v;
    if (!v && pendingStale) {
      pendingStale = null;
      staleBar.hidden = true;
      refresh({ quiet: true });
    }
  }

  function startStream(loanId, initialCursor) {
    if (streamLoanId === loanId && streamCtrl && !streamCtrl.signal.aborted) return;
    streamCtrl?.abort();
    clearTimeout(streamTimer);
    const ctrl = new AbortController();
    streamCtrl = ctrl;
    streamLoanId = loanId;
    (async () => {
      let cursor = initialCursor ?? null;
      let backoff = 1200;
      while (!ctrl.signal.aborted) {
        try {
          cursor = await api.stream(loanId, {
            cursor,
            signal: ctrl.signal,
            onEvent: (ev) => {
              fresh.touch();
              if (busy) {
                pendingStale = ev;
                staleBar.hidden = false;
                mount(staleBar,
                  h("span", {}, h("strong", {}, "This loan changed while you were working. "),
                    `${ev.type} at version ${ev.loan_version}. Finish or cancel your open dialog, then refresh.`),
                  h("button", { type: "button", class: "btn btn-sm", onclick: () => refresh({ manual: true }) }, "Refresh now"));
              } else {
                clearTimeout(streamTimer);
                streamTimer = setTimeout(() => {
                  refresh({ quiet: true });
                  announce(`Ledger updated: ${String(ev.type || "event").replace(/\./g, " ")}.`);
                }, 350);
              }
            },
          });
          backoff = 1200;
        } catch (err) {
          if (ctrl.signal.aborted) return;
          fresh.markStale(err.kind === "network" ? "Live stream disconnected. Retrying…" : "Live updates unavailable.");
          await new Promise((r) => setTimeout(r, backoff));
          backoff = Math.min(backoff * 2, 15000);
        }
      }
    })();
  }

  async function refresh({ quiet = false, manual = false } = {}) {
    if (busy) {
      fresh.markStale("Finish current decision, then refresh.");
      return;
    }
    const seq = ++loadSeq;
    clearTimeout(artifactPollTimer);
    if (!body.childElementCount || manual) {
      body.setAttribute("aria-busy", "true");
      if (!body.childElementCount) mount(body, loading("Loading calibrated ledger"));
    }

    try {
      const p = await api.portfolio();
      if (seq !== loadSeq || !body.isConnected) return;
      const portfolio = p.items || [];
      if (!portfolio.length) {
        body.removeAttribute("aria-busy");
        mount(body, empty(
          "No loans in your scope",
          "This identity has no loan assignments. Switch identity from the top bar to inspect synthetic loans in another role.",
          h("a", { class: "btn", href: "#/portfolio" }, "Open portfolio"),
        ));
        fresh.touch();
        return;
      }

      if (!activeLoanId || !portfolio.some((x) => x.loan_id === activeLoanId)) {
        activeLoanId = portfolio[0].loan_id;
      }
      const loanId = activeLoanId;

      const [loan, proposalsRes, tasksRes, artsRes, runsRes, evalsRes] = await Promise.all([
        api.loan(loanId),
        api.proposals(loanId),
        api.loanTasks(loanId),
        api.artifacts(loanId),
        api.agentRuns(loanId).catch(() => ({ items: [] })),
        api.evaluations(loanId).catch(() => ({ items: [] })),
      ]);
      if (seq !== loadSeq || !body.isConnected) return;

      const evaluation = loan.latest_evaluation_id
        ? await api.evaluation(loan.latest_evaluation_id).catch(() => null)
        : null;
      const preview = loan.latest_evaluation_id
        ? await api.correctionPreview(loanId).catch(() => null)
        : null;
      if (seq !== loadSeq || !body.isConnected) return;

      const artifacts = artsRes.items || [];
      const proposals = proposalsRes.items || [];
      const tasks = tasksRes.items || [];
      const runs = runsRes.items || [];
      const evaluations = evalsRes.items || [];

      if (!artifacts.some((a) => a.artifact_id === selectedArtifactId)) {
        selectedArtifactId = artifacts[0]?.artifact_id || null;
      }

      const summary = deriveComplianceSummary(loan, evaluation);
      const currentVersion = loan.version ?? loan.current_version;
      const auditHost = h("div", { class: "ledger-audit-body" });
      const evidenceDetailHost = h("div", { class: "ledger-evidence-detail", "aria-live": "polite" });

      const actions = {
        runEval: async () => {
          try {
            const r = await api.evaluate(loanId, loan.version);
            toast(`Evaluated version ${r.loan_version}: ${titleCase(r.status)}.`, r.status === "HELD" ? "warn" : "ok");
            refresh({ quiet: true });
          } catch (err) {
            toast(err.code === "STALE_VERSION" ? "The loan changed. Refreshing." : err.message, "block");
            refresh({ quiet: true });
          }
        },
        proposeCorrection: async () => {
          setBusy(true);
          let livePreview;
          try { livePreview = await api.correctionPreview(loanId); } catch (err) { setBusy(false); toast(err.message, "block"); return; }
          if (!livePreview.suggested_ops?.length) {
            setBusy(false);
            toast("The arbiter has no correction to propose for this version.", "info");
            return;
          }
          const reason = h("textarea", { class: "input", rows: "2", maxlength: "300" }, "Apply arbiter-computed cure and corrected disclosed terms.");
          const pp = livePreview.policy_preview;
          const choice = await dialog({
            title: "Correction proposal",
            wide: true,
            body: h("div", {},
              h("p", {}, `Bound to version ${livePreview.expected_version} and evaluation `, mono(livePreview.evaluation_id), ". It will wait for a separate human approver."),
              changesTable(pp?.changes || []),
              pp && !pp.allowed ? h("div", { class: "notice notice-warn" }, "Policy preview: ", (pp.reasons || []).join(", ")) : null,
              field({ label: "Reason", id: "ledger-prop-reason", input: reason })),
            actions: [{ label: "Cancel", value: "cancel" }, { label: "Submit for approval", value: "go", tone: "primary", submit: true }],
          });
          setBusy(false);
          if (choice !== "go") return;
          try {
            const created = await api.propose(loanId, {
              action_type: "CORRECTION",
              expected_version: livePreview.expected_version,
              evaluation_id: livePreview.evaluation_id,
              ops: livePreview.suggested_ops,
              reason: reason.value,
            }, newKey("prop"));
            toast(`Proposal ${created.proposal_id} is pending review.`, "ok");
          } catch (err) {
            if (err.code === "POLICY_DENIED") toast(`Blocked by policy: ${(err.details.reasons || []).join(", ")}`, "block");
            else toast(err.message, "block");
          }
          refresh({ quiet: true });
        },
        proposeReady: async () => {
          setBusy(true);
          const reason = h("textarea", { class: "input", rows: "2", maxlength: "300" }, "All blocking findings resolved on the current version.");
          const choice = await dialog({
            title: "Propose ready for external review",
            body: h("div", {},
              h("p", {}, "Bound to version ", mono(String(loan.version)), ". This commits readiness only; funding remains unavailable."),
              field({ label: "Reason", id: "ledger-ready-reason", input: reason })),
            actions: [{ label: "Cancel", value: "cancel" }, { label: "Submit for approval", value: "go", tone: "primary", submit: true }],
          });
          setBusy(false);
          if (choice !== "go") return;
          try {
            await api.propose(loanId, {
              action_type: "READY_FOR_EXTERNAL_REVIEW",
              expected_version: loan.version,
              ops: [],
              reason: reason.value,
            }, newKey("ready"));
            toast("Ready-for-review proposal submitted.", "ok");
          } catch (err) {
            toast(err.code === "POLICY_DENIED" ? `Blocked: ${(err.details.reasons || []).join(", ")}` : err.message, "block");
          }
          refresh({ quiet: true });
        },
      };

      const workflowSteps = deriveReviewWorkflowSteps(loan, { evaluation, proposals, artifacts, tasks });

      mount(body,
        instrumentStrip(portfolio, loan, summary, go),
        sectionJumpNav(),
        reviewStepper(workflowSteps),
        complianceSection(loan, me, summary, evaluation, preview, evaluations, actions),
        proposalSection(api, me, loan, proposals, currentVersion, () => { setBusy(false); refresh({ quiet: true }); }, setBusy, actions),
        dependenciesSection(loan, tasks, proposals, runs, artifacts),
        evidenceSection(loan, artifacts, selectedArtifactId, summary, evidenceDetailHost, (aid) => {
          selectedArtifactId = aid;
          loadArtifactEvidence(aid, evidenceDetailHost);
          announce(`Selected evidence artifact ${aid}.`);
        }),
        h("section", { class: "panel", id: "ledger-audit", "aria-labelledby": "ledger-audit-heading" },
          h("h2", { id: "ledger-audit-heading", class: "panel-title" }, "Cryptographic Audit Chain"),
          auditHost),
        fundingLockSection(loan));

      body.removeAttribute("aria-busy");
      fresh.touch();
      startStream(loanId, loan.event_cursor);

      if (selectedArtifactId) {
        loadArtifactEvidence(selectedArtifactId, evidenceDetailHost);
      }
      if (artifacts.some((a) => a.state === "QUARANTINED" || a.state === "RECEIVED")) {
        artifactPollTimer = setTimeout(() => { if (!busy && body.isConnected) refresh({ quiet: true }); }, 1600);
      }
      await auditPanel(api, loanId, auditHost);
      if (!quiet && manual) announce(`Calibrated ledger refreshed for ${loan.external_ref || loanId}.`);
    } catch (err) {
      if (seq !== loadSeq || !body.isConnected) return;
      body.removeAttribute("aria-busy");
      mount(body, errorState(err, () => refresh({ manual: true })));
    }
  }

  async function loadArtifactEvidence(artifactId, host) {
    const seq = ++evidenceSeq;
    mount(host, loading("Loading extracted field lineage"));
    try {
      const ev = await api.evidence(artifactId);
      if (seq !== evidenceSeq || !host.isConnected) return;
      const fields = ev.fields || [];
      mount(host,
        h("div", { class: "ledger-ev-meta" },
          h("strong", {}, titleCase(ev.kind)),
          pill(ev.processing?.state || "UNKNOWN"),
          ev.processing?.reason ? h("span", { class: "hint" }, ev.processing.reason) : null,
          h("span", { class: "hint" }, "SHA-256 ", mono(shortHash(ev.sha256, 16), ev.sha256))),
        table({
          caption: "Extracted field lineage",
          columns: [
            { label: "Pointer", render: (f) => mono(f.source_region?.json_pointer || "—") },
            { label: "Received text", render: (f) => h("span", { class: f.taint?.sensitivity === "restricted" ? "masked" : "evtext" }, f.display_text_escaped ?? "—") },
            { label: "Normalized", render: (f) => f.normalized_value === null || f.normalized_value === undefined ? h("span", { class: "t-muted" }, "none") : String(f.normalized_value) },
            { label: "Taint", render: (f) => pill(f.taint?.integrity === "untrusted" ? "UNKNOWN" : "PASS", `${titleCase(f.taint?.integrity || "unknown")} · ${titleCase(f.taint?.sensitivity || "unknown")}`) },
            { label: "Source", render: (f) => who(f.taint?.source_identity) },
            { label: "Review", render: (f) => pill(f.review_status || "UNKNOWN") },
          ],
          rows: fields,
          empty: "No extracted fields for this artifact. Unknown is not verified.",
        }));
    } catch (err) {
      if (seq === evidenceSeq && host.isConnected) mount(host, errorState(err, () => loadArtifactEvidence(artifactId, host)));
    }
  }

  await refresh();
}

/** First-viewport calibrated instrument bar: loan picker + live authoritative facts. */
function instrumentStrip(portfolio, loan, summary, go) {
  const terms = loan.snapshot?.loan || {};
  const shortfallTone = summary.shortfallMinor === null ? "" : summary.shortfallMinor > 0 ? "t-block" : "t-ok";

  return h("section", { class: "panel ledger-instrument", "aria-label": "Active loan summary" },
    h("div", { class: "ledger-instrument-top" },
      h("div", { class: "ledger-picker-wrap" },
        h("label", { for: "ledger-loan", class: "ledger-picker-label" }, "Loan"),
        h("select", {
          id: "ledger-loan",
          class: "select ledger-picker",
          onchange: (e) => {
            announce(`Switching ledger to ${e.target.selectedOptions[0]?.textContent || e.target.value}`);
            go(`#/ledger/${enc(e.target.value)}`);
          },
        }, portfolio.map((l) => h("option", { value: l.loan_id, selected: l.loan_id === loan.loan_id },
          `${l.external_ref || l.loan_id} · v${l.version} · ${titleCase(l.readiness)}`)))),
      h("div", { class: "ledger-instrument-badges" },
        pill(loan.readiness),
        h("span", { class: "version", title: `Snapshot ${loan.snapshot_hash || "unknown"}` }, `v${loan.version}`),
        h("a", { class: "btn btn-ghost btn-sm", href: `#/loans/${enc(loan.loan_id)}/overview` }, "Full case"))),
    h("ul", { class: "facts ledger-facts", "aria-label": "Committed loan facts" },
      h("li", {}, h("span", {}, "Principal"), h("strong", {}, money(terms.principal_minor))),
      h("li", {}, h("span", {}, "Committed cure"), h("strong", {}, money(summary.committedCureMinor))),
      h("li", {}, h("span", {}, "Required cure"), h("strong", { class: shortfallTone }, summary.hasEvaluation ? money(summary.tridCureMinor) : "Not evaluated")),
      h("li", {}, h("span", {}, "Cure shortfall"), h("strong", { class: shortfallTone }, summary.hasEvaluation ? money(summary.shortfallMinor) : "—")),
      h("li", {}, h("span", {}, "Blockers"), h("strong", { class: summary.blockingCount ? "t-block" : "t-ok" }, String(summary.blockingCount))),
      h("li", { class: "release" }, h("span", {}, "Funding"), h("strong", { class: "t-block" }, "NEVER AVAILABLE"))));
}

function sectionJumpNav() {
  const nav = h("nav", { class: "ledger-jump", "aria-label": "Ledger sections", onkeydown: onJumpKey },
    SECTIONS.map(([id, label], idx) => h("a", {
      href: `#${id}`,
      class: "ledger-jump-link",
      tabindex: idx === 0 ? "0" : "-1",
      onclick: (e) => {
        e.preventDefault();
        const target = document.getElementById(id);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          const heading = target.querySelector("h2") || target;
          if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
          heading.focus({ preventScroll: true });
        }
      },
    }, label)));

  function onJumpKey(e) {
    const links = [...nav.querySelectorAll("a")];
    const i = links.indexOf(document.activeElement);
    if (i < 0) return;
    const next = e.key === "ArrowRight" ? (i + 1) % links.length
      : e.key === "ArrowLeft" ? (i - 1 + links.length) % links.length
        : e.key === "Home" ? 0
          : e.key === "End" ? links.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    links.forEach((a, idx) => a.setAttribute("tabindex", idx === next ? "0" : "-1"));
    links[next].focus();
  }
  return nav;
}

function complianceSection(loan, me, summary, evaluation, preview, evaluations, actions) {
  const canRunEval = loan.allowed_actions?.includes("RUN_EVALUATION") || me.actions?.includes("evaluation.run");
  const canProposeCorrection = loan.allowed_actions?.includes("PROPOSE_CORRECTION");
  const fees = buildFeeComparisonRows(loan);

  const figuresNode = summary.hasEvaluation
    ? h("div", { class: "figures" },
      figureCard(
        "Required tolerance cure",
        money(summary.tridCureMinor),
        `${money(summary.zeroToleranceMinor)} zero-tolerance + ${money(summary.tenPercentExcessMinor)} ten-percent excess`,
        summary.shortfallMinor ? "block" : "ok",
        summary.shortfallMinor ? `Shortfall ${money(summary.shortfallMinor)}` : "Fully credited",
      ),
      figureCard(
        "Finance-charge understatement",
        money(summary.fcUnderstatementMinor),
        "Separate disclosure accuracy issue; not part of the TRID tolerance cure.",
        summary.fcStatus === "FAIL" ? "block" : summary.fcStatus === "PASS" ? "ok" : "warn",
        summary.fcStatus ? titleCase(summary.fcStatus) : "—",
      ),
      figureCard(
        "APR (disclosed → recomputed)",
        `${pct(summary.apr.originalPct)} → ${pct(summary.apr.computedPct)}`,
        `Δ ${summary.apr.deltaPp ?? "—"} pp`,
        summary.apr.regularCheck === "PASS" ? "ok" : summary.apr.regularCheck ? "block" : "warn",
        summary.apr.regularCheck ? `Tolerance check ${titleCase(summary.apr.regularCheck)}` : "Not evaluated",
      ))
    : h("div", { class: "state state-empty" },
      h("h3", {}, loan.readiness_reason === "DISCLOSURE_HOLD" ? "Waiting for Closing Disclosure" : "No compliance evaluation yet"),
      h("p", {}, loan.blocking_reasons?.[0]?.message || "Run the deterministic server arbiter to compute TRID tolerance cure, finance-charge accuracy, and APR."));

  const actionRow = h("div", { class: "action-row" },
    canProposeCorrection
      ? h("button", { type: "button", class: "btn btn-primary", onclick: actions.proposeCorrection }, "Prepare correction proposal")
      : null,
    canRunEval
      ? h("button", { type: "button", class: "btn", onclick: actions.runEval }, summary.hasEvaluation ? `Re-evaluate version ${loan.version}` : `Evaluate version ${loan.version}`)
      : null,
    h("p", { class: "hint" }, summary.hasEvaluation
      ? `Deterministic server arbiter · evaluation ${summary.evaluationId} · rule pack ${summary.rulePackId || "—"} · result ${shortHash(summary.resultHash, 12)}`
      : "All figures are computed by the server arbiter in integer minor units, never in browser JS."));

  const feeComparison = !fees.hasCd
    ? h("p", { class: "empty-inline" }, "No Closing Disclosure has been applied to this loan yet. Unknown fees are never treated as $0.")
    : table({
      caption: "Loan Estimate vs Closing Disclosure fee comparison",
      columns: [
        { label: "Fee", render: (r) => r.label },
        { label: "Section", render: (r) => r.section },
        { label: "Tolerance", render: (r) => titleCase(r.toleranceCategory) },
        { label: "Loan Estimate", num: true, render: (r) => r.leMinor === null ? h("span", { class: "t-warn" }, "Not disclosed") : money(r.leMinor) },
        { label: "Closing Disclosure", num: true, render: (r) => r.cdMinor === null ? "—" : money(r.cdMinor) },
        {
          label: "Delta",
          num: true,
          render: (r) => {
            if (r.deltaMinor === null) return h("span", { class: "t-muted" }, "—");
            return h("span", { class: r.deltaMinor > 0 ? "t-block" : r.deltaMinor < 0 ? "t-ok" : "" },
              r.deltaMinor === 0 ? "—" : signedMoney(r.deltaMinor));
          },
        },
      ],
      rows: fees.rows,
      empty: "No disclosure fee lines recorded.",
    });

  const findingsNode = summary.findings.length
    ? h("div", { class: "findings" }, summary.findings.map((x) => {
      const cls = classifyFinding(x);
      return h("details", { class: `finding finding-${cls.tone}` },
        h("summary", {},
          pill(x.status),
          h("strong", {}, x.rule_id),
          h("span", { class: "finding-summary" }, x.summary),
          x.amount_minor !== null && x.amount_minor !== undefined ? h("span", { class: "finding-amt" }, money(x.amount_minor)) : null,
          cls.badge ? h("span", { class: `pill pill-${cls.tone}` }, cls.badge) : null),
        h("div", { class: "finding-body" },
          kv([
            ["Severity", titleCase(x.severity)],
            ["State", titleCase(x.state)],
            ["Rule version", x.rule_version || "—"],
            ["Evidence refs", x.evidence_refs?.length ? x.evidence_refs.join(", ") : "—"],
          ]),
          h("h4", { class: "mini" }, "Intermediates"),
          h("pre", { class: "json" }, JSON.stringify(x.intermediates, null, 2))));
    }))
    : h("p", { class: "empty-inline" }, "No current findings recorded. Absence of findings is not proof of $0 cure.");

  const previewChanges = preview?.policy_preview?.changes || [];
  const previewBlock = previewChanges.length
    ? h("div", { class: "ledger-subblock" },
      h("h3", { class: "mini" }, `Arbiter correction preview (bound to v${preview.expected_version})`),
      changesTable(previewChanges),
      h("p", { class: "hint" }, "Preview only. Nothing commits until proposed and approved by a separate human approver."))
    : null;

  return h("section", { class: "panel ledger-section", id: "ledger-compliance", "aria-labelledby": "ledger-compliance-heading" },
    h("div", { class: "ledger-sec-head" },
      h("h2", { id: "ledger-compliance-heading", class: "panel-title" }, "Compliance Ledger"),
      h("span", { class: "hint" }, `${evaluations.length} evaluation(s) recorded`)),
    figuresNode,
    discrepancyBreakdown(loan, evaluation),
    actionRow,
    h("h3", { class: "mini" }, "Fee comparison (Loan Estimate vs Closing Disclosure)"),
    feeComparison,
    h("h3", { class: "mini" }, "Rule findings"),
    findingsNode,
    previewBlock);
}

function proposalSection(api, me, loan, proposals, currentVersion, onDone, setBusy, actions) {
  const canReady = loan.allowed_actions?.includes("PROPOSE_READY_FOR_EXTERNAL_REVIEW");
  const ordered = proposals.slice().reverse();

  return h("section", { class: "panel ledger-section", id: "ledger-proposals", "aria-labelledby": "ledger-proposals-heading" },
    h("div", { class: "ledger-sec-head" },
      h("h2", { id: "ledger-proposals-heading", class: "panel-title" }, "Versioned Proposals & Independent Human Gate"),
      h("a", { class: "btn btn-ghost btn-sm", href: "#/approvals" }, "Approval inbox")),
    h("p", { class: "hint" }, `Current committed version v${currentVersion}. Decisions require a separate approver, matching expected_version, intent_hash, and Idempotency-Key.`),
    canReady ? h("div", { class: "notice notice-ok" },
      h("p", {}, h("strong", {}, `All blocking findings are resolved on version ${loan.version}. `),
        "You can propose marking this loan Ready for external review. A separate approver must confirm it."),
      h("button", { type: "button", class: "btn btn-primary", onclick: actions.proposeReady }, "Propose ready for external review")) : null,
    ordered.length
      ? h("div", { class: "stack" }, ordered.map((p) => proposalCard(api, me, p, {
        currentVersion,
        fresh: p.is_fresh ?? currentVersion === p.expected_version,
        canDecide: p.can_decide,
        setBusy,
        onDone,
      })))
      : empty("No proposals on this loan", "Corrections and readiness proposals appear here once prepared by a closer or authorized agent run."));
}

function dependenciesSection(loan, tasks, proposals, runs, artifacts) {
  const parties = derivePartyDependencies(loan, tasks, proposals, runs, artifacts);
  return h("section", { class: "panel ledger-section", id: "ledger-parties", "aria-labelledby": "ledger-parties-heading" },
    h("h2", { id: "ledger-parties-heading", class: "panel-title" }, "Party Dependencies & Scope Boundaries"),
    h("ul", { class: "ledger-parties" }, parties.map((p) =>
      h("li", { class: `ledger-party${p.id === "funding" ? " is-funding" : ""}` },
        h("div", { class: "ledger-party-head" },
          p.href ? h("a", { href: p.href, class: "ledger-party-name" }, p.name) : h("strong", { class: "ledger-party-name" }, p.name),
          pill(p.state, p.label || undefined)),
        h("p", { class: "hint ledger-party-role" }, p.role),
        h("p", { class: "ledger-party-detail" }, p.detail)))),
    h("p", { class: "hint" }, "Counterparty peers submit untrusted evidence via scoped tasks only; lender records are never exposed to peers."));
}

function evidenceSection(loan, artifacts, selectedId, summary, detailHost, onSelect) {
  const buttons = [];
  const selector = artifacts.length
    ? h("div", { class: "ledger-art-list", role: "group", "aria-label": "Loan evidence artifacts" },
      artifacts.map((a) => {
        const active = a.artifact_id === selectedId;
        const btn = h("button", {
          type: "button",
          class: `ledger-art-btn${active ? " is-active" : ""}`,
          "aria-pressed": String(active),
          onclick: () => {
            buttons.forEach((b) => { b.classList.remove("is-active"); b.setAttribute("aria-pressed", "false"); });
            btn.classList.add("is-active");
            btn.setAttribute("aria-pressed", "true");
            onSelect(a.artifact_id);
          },
        },
        h("span", { class: "ledger-art-title" }, titleCase(a.kind)),
        pill(a.state),
        h("span", { class: "sub" }, `${shortHash(a.sha256, 10)} · ${a.field_count} field(s) · ${when(a.received_at)}`));
        buttons.push(btn);
        return btn;
      }))
    : empty("No evidence artifacts uploaded", "Upload a Closing Disclosure or Title Notice from the loan's Evidence tab.",
      h("a", { class: "btn btn-sm", href: `#/loans/${enc(loan.loan_id)}/evidence` }, "Open Evidence tab"));

  return h("section", { class: "panel ledger-section", id: "ledger-evidence", "aria-labelledby": "ledger-evidence-heading" },
    h("div", { class: "ledger-sec-head" },
      h("h2", { id: "ledger-evidence-heading", class: "panel-title" }, "Evidence Lineage"),
      h("a", { class: "btn btn-ghost btn-sm", href: `#/loans/${enc(loan.loan_id)}/evidence` }, "Manage evidence")),
    h("p", { class: "hint" },
      `Artifacts: ${artifacts.length} · Snapshot: `, mono(shortHash(loan.snapshot_hash, 12), loan.snapshot_hash),
      summary.evaluationId ? [" · Evaluation: ", mono(summary.evaluationId), " · Result: ", mono(shortHash(summary.resultHash, 12), summary.resultHash)] : null),
    selector,
    artifacts.length ? detailHost : null,
    h("p", { class: "hint" }, "Untrusted evidence never directly alters committed values. Restricted fields are masked with no normalized value; PDF/OCR is not supported."));
}

function fundingLockSection(loan) {
  return h("section", { class: "panel funding-lock", "aria-label": "Funding permanently unavailable" },
    h("div", { class: "funding-lock-head" },
      h("h2", { class: "panel-title" }, "Funding & Disbursement Gate"),
      pill("BLOCKED", "NEVER AVAILABLE")),
    h("p", {}, "Human approval commits an immutable loan version or marks the loan Ready for external review. ",
      h("strong", { class: "t-block" }, `release_allowed=${String(loan.release_allowed ?? false)}`), "."),
    h("p", { class: "hint" }, "No wire initiation, payment adapter call, or borrower disclosure delivery is possible in this control plane."));
}

function figureCard(label, value, detail, tone, status) {
  return h("div", { class: `figure figure-${tone}` },
    h("span", { class: "figure-label" }, label),
    h("strong", { class: "figure-value" }, value),
    h("span", { class: "figure-detail" }, detail),
    status ? h("span", { class: "figure-status" }, status) : null);
}
